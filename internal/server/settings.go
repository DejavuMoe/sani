package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/DejavuMoe/sani/internal/config"
	"github.com/DejavuMoe/sani/internal/meta"
	"github.com/DejavuMoe/sani/internal/store"
)

type MetaMode string

const (
	MetaModeOff         MetaMode = "off"
	MetaModeDirect      MetaMode = "direct"
	MetaModeProxy       MetaMode = "proxy"
	MetaModeEnvironment MetaMode = "environment"
)

func (m MetaMode) validStored() bool {
	return m == MetaModeOff || m == MetaModeDirect || m == MetaModeProxy
}

type SettingSource string

const (
	SourceDefault  SettingSource = "default"
	SourceSettings SettingSource = "settings"
	SourceEnv      SettingSource = "env"
)

type BaseSource string

const (
	BaseSourceEnv     BaseSource = "env"
	BaseSourceSetting BaseSource = "setting"
	BaseSourceRequest BaseSource = "request"
)

type creationSettings struct {
	Version           int            `json:"version,omitempty"`
	SlugLength        *int           `json:"slugLength,omitempty"`
	TextSlugLength    *int           `json:"textSlugLength,omitempty"`
	FileSlugLength    *int           `json:"fileSlugLength,omitempty"`
	ExcludeConfusable *bool          `json:"excludeConfusable,omitempty"`
	MaxFileSize       *int64         `json:"maxFileSize,omitempty"`
	MetaMode          *MetaMode      `json:"metaMode,omitempty"`
	MetaProxy         *metadataProxy `json:"metaProxy,omitempty"`
}

type runtimeSettings struct {
	stored            creationSettings
	proxy             *metadataProxy
	proxyFetcher      *meta.Fetcher
	slugLength        int
	textSlugLength    int
	fileSlugLength    int
	excludeConfusable bool
	maxFileSize       int64
	metaMode          MetaMode
	sources           map[string]SettingSource
}

func (s *Server) settingsFor(v creationSettings) (*runtimeSettings, error) {
	c := &runtimeSettings{stored: v, slugLength: s.opt.SlugLength, textSlugLength: s.opt.TextSlugLength, fileSlugLength: s.opt.FileSlugLength, excludeConfusable: !s.opt.IncludeConfusable, maxFileSize: s.opt.MaxFileBytes, metaMode: MetaModeOff, sources: map[string]SettingSource{}}
	c.proxy = v.MetaProxy
	c.proxyFetcher = s.proxyFetcher
	if s.opt.MetaProxy != "" {
		c.proxy = environmentMetadataProxy(s.opt.MetaProxy)
	} else if c.proxy != nil {
		if old := s.settings.Load(); old != nil && old.proxy != nil && *old.proxy == *c.proxy {
			c.proxyFetcher = old.proxyFetcher
		} else {
			var err error
			c.proxyFetcher, err = meta.NewProxy(c.proxy.url())
			if err != nil {
				return nil, errors.New("invalid stored metadata proxy")
			}
		}
	}
	if s.opt.FetchMeta {
		c.metaMode = MetaModeDirect
		if s.fetcher.EnvironmentProxyConfigured() {
			c.metaMode = MetaModeEnvironment
		}
		if c.proxyFetcher != nil {
			c.metaMode = MetaModeProxy
		}
	}
	for _, key := range []string{"slugLength", "textSlugLength", "fileSlugLength", "excludeConfusable", "maxFileSize", "metaMode", "metaProxy"} {
		c.sources[key] = SourceDefault
	}
	if v.SlugLength != nil {
		c.slugLength = *v.SlugLength
		c.sources["slugLength"] = SourceSettings
	}
	if v.TextSlugLength != nil {
		c.textSlugLength = *v.TextSlugLength
		c.sources["textSlugLength"] = SourceSettings
	}
	if v.FileSlugLength != nil {
		c.fileSlugLength = *v.FileSlugLength
		c.sources["fileSlugLength"] = SourceSettings
	}
	if v.ExcludeConfusable != nil {
		c.excludeConfusable = *v.ExcludeConfusable
		c.sources["excludeConfusable"] = SourceSettings
	}
	if v.MaxFileSize != nil {
		c.maxFileSize = *v.MaxFileSize
		c.sources["maxFileSize"] = SourceSettings
	}
	if v.MetaMode != nil {
		c.metaMode = *v.MetaMode
		c.sources["metaMode"] = SourceSettings
	}
	if s.opt.SlugLengthFromEnv {
		c.slugLength = s.opt.SlugLength
		c.sources["slugLength"] = SourceEnv
	}
	if s.opt.TextSlugLengthFromEnv {
		c.textSlugLength = s.opt.TextSlugLength
		c.sources["textSlugLength"] = SourceEnv
	}
	if s.opt.FileSlugLengthFromEnv {
		c.fileSlugLength = s.opt.FileSlugLength
		c.sources["fileSlugLength"] = SourceEnv
	}
	if s.opt.ExcludeConfusableFromEnv {
		c.excludeConfusable = !s.opt.IncludeConfusable
		c.sources["excludeConfusable"] = SourceEnv
	}
	if s.opt.MaxFileFromEnv {
		c.maxFileSize = s.opt.MaxFileBytes
		c.sources["maxFileSize"] = SourceEnv
	}
	if s.opt.FetchMetaFromEnv {
		c.metaMode = MetaModeOff
		if s.opt.FetchMeta {
			c.metaMode = MetaModeDirect
			if s.fetcher.EnvironmentProxyConfigured() {
				c.metaMode = MetaModeEnvironment
			}
			if c.proxyFetcher != nil {
				c.metaMode = MetaModeProxy
			}
		}
		c.sources["metaMode"] = SourceEnv
	}
	if v.MetaProxy != nil {
		c.sources["metaProxy"] = SourceSettings
	}
	if s.opt.MetaProxy != "" {
		c.sources["metaProxy"] = SourceEnv
	}
	return c, nil
}

func (s *Server) loadSettings() error {
	var v creationSettings
	raw, err := s.store.Setting(context.Background(), store.SettingCreation)
	if err != nil && !errors.Is(err, store.ErrNotFound) {
		return err
	}
	if raw != "" {
		if err := json.Unmarshal([]byte(raw), &v); err != nil {
			return fmt.Errorf("read creation settings: %w", err)
		}
	}
	if !validCreation(v) {
		return errors.New("invalid stored creation settings")
	}
	migrate := v.Version == 0
	if migrate {
		// Freeze the old effective length even under a new share env override,
		// so removing the override cannot make shares follow URL settings again.
		n := s.opt.SlugLength
		if v.SlugLength != nil && !s.opt.SlugLengthFromEnv {
			n = *v.SlugLength
		}
		n = max(10, n)
		if v.TextSlugLength == nil {
			v.TextSlugLength = &n
		}
		if v.FileSlugLength == nil {
			v.FileSlugLength = &n
		}
		v.Version = 1
	}
	next, err := s.settingsFor(v)
	if err != nil {
		return err
	}
	if migrate {
		b, _ := json.Marshal(v)
		if err := s.store.SetSetting(context.Background(), store.SettingCreation, string(b)); err != nil {
			return fmt.Errorf("initialize independent slug lengths: %w", err)
		}
	}
	s.replaceSettings(next)
	return nil
}

func validCreation(v creationSettings) bool {
	return v.Version >= 0 && v.Version <= 1 &&
		(v.SlugLength == nil || *v.SlugLength >= 3 && *v.SlugLength <= 32) &&
		(v.TextSlugLength == nil || *v.TextSlugLength >= 3 && *v.TextSlugLength <= 32) &&
		(v.FileSlugLength == nil || *v.FileSlugLength >= 3 && *v.FileSlugLength <= 32) &&
		(v.MaxFileSize == nil || *v.MaxFileSize >= 1_000_000 && *v.MaxFileSize <= 4_096_000_000 && *v.MaxFileSize%1_000_000 == 0) &&
		(v.MetaProxy == nil || v.MetaProxy.valid()) &&
		(v.MetaMode == nil || v.MetaMode.validStored())
}

func (s *Server) metadataFetcher() *meta.Fetcher {
	cfg := s.settings.Load()
	switch cfg.metaMode {
	case MetaModeDirect:
		if cfg.stored.MetaMode == nil {
			return s.fetcher
		}
		return s.directFetcher
	case MetaModeEnvironment:
		return s.fetcher
	case MetaModeProxy:
		return cfg.proxyFetcher
	default:
		return nil
	}
}

func (s *Server) patchConfig(w http.ResponseWriter, r *http.Request) {
	var in struct {
		BaseURL nullable[string] `json:"baseUrl"`
		creationSettings
		MetaProxy *metadataProxyInput `json:"metaProxy"`
	}
	if !decodeJSONMax(w, r, &in, 4096) {
		return
	}
	s.settingsMu.Lock()
	defer s.settingsMu.Unlock()
	current := s.settings.Load()
	v := current.stored
	values := map[string]string{}
	base := ""
	if in.BaseURL.Set {
		if s.opt.BaseURL != "" {
			writeError(w, http.StatusConflict, "base_url_env", "the base URL is fixed by SANI_BASE_URL")
			return
		}
		if !in.BaseURL.Null && strings.TrimSpace(in.BaseURL.Value) != "" {
			var ok bool
			base, ok = config.Origin(in.BaseURL.Value)
			if !ok || s.filesHost != "" && config.Hostname(base) == config.Hostname(s.opt.FilesURL) {
				writeError(w, http.StatusBadRequest, "base_url_invalid", "use an origin such as https://s.example.com")
				return
			}
		}
		values[store.SettingBaseURL] = base
	}
	for key, set := range map[string]bool{"slugLength": in.SlugLength != nil, "textSlugLength": in.TextSlugLength != nil, "fileSlugLength": in.FileSlugLength != nil, "excludeConfusable": in.ExcludeConfusable != nil, "maxFileSize": in.MaxFileSize != nil, "metaMode": in.MetaMode != nil} {
		if set && current.sources[key] == SourceEnv {
			writeError(w, http.StatusConflict, "config_env", "this setting is fixed by an environment variable")
			return
		}
	}
	if in.SlugLength != nil {
		v.SlugLength = in.SlugLength
	}
	if in.TextSlugLength != nil {
		v.TextSlugLength = in.TextSlugLength
	}
	if in.FileSlugLength != nil {
		v.FileSlugLength = in.FileSlugLength
	}
	if in.ExcludeConfusable != nil {
		v.ExcludeConfusable = in.ExcludeConfusable
	}
	if in.MaxFileSize != nil {
		v.MaxFileSize = in.MaxFileSize
	}
	if in.MetaMode != nil {
		v.MetaMode = in.MetaMode
	}
	if in.MetaProxy != nil {
		if current.sources["metaProxy"] == SourceEnv || current.sources["metaMode"] == SourceEnv {
			writeError(w, http.StatusConflict, "config_env", "this setting is fixed by an environment variable")
			return
		}
		var inputErr *inputError
		v.MetaProxy, inputErr = mergeMetadataProxy(*in.MetaProxy, v.MetaProxy)
		if inputErr != nil {
			writeError(w, inputErr.status, inputErr.code, inputErr.msg)
			return
		}
	}
	if !validCreation(v) {
		writeError(w, http.StatusBadRequest, "config_invalid", "invalid creation settings")
		return
	}
	if in.MetaMode != nil && *in.MetaMode == MetaModeProxy && s.proxyFetcher == nil && v.MetaProxy == nil {
		writeError(w, http.StatusConflict, "proxy_missing", "configure a metadata proxy first")
		return
	}
	next, err := s.settingsFor(v)
	if err != nil {
		writeError(w, http.StatusBadRequest, "config_invalid", "invalid proxy configuration")
		return
	}
	b, _ := json.Marshal(v)
	values[store.SettingCreation] = string(b)
	if err := s.store.SetSettings(r.Context(), values); err != nil {
		if next.proxyFetcher != nil && next.proxyFetcher != current.proxyFetcher {
			next.proxyFetcher.CloseIdleConnections()
		}
		s.internalError(w, r, err)
		return
	}
	if in.BaseURL.Set {
		s.storedBase.Store(&base)
	}
	s.replaceSettings(next)
	s.getConfig(w, r)
}

func (s *Server) replaceSettings(next *runtimeSettings) {
	old := s.settings.Swap(next)
	if old != nil && old.proxyFetcher != nil && old.proxyFetcher != next.proxyFetcher {
		old.proxyFetcher.CloseIdleConnections()
	}
}

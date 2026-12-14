package server

import (
	"net/http"
	"strings"
	"time"

	"github.com/DejavuMoe/sani/internal/links"
	"github.com/DejavuMoe/sani/internal/meta"
)

var (
	cacheTemporary = []string{"private, max-age=0"}
	cachePermanent = []string{"public, max-age=86400"}
	cacheLimited   = []string{"no-store"}
)

// redirect resolves /{slug}. It is the hot path: a cache hit costs a map
// lookup, and counting a click is an in-memory increment.
func (s *Server) redirect(w http.ResponseWriter, r *http.Request) {
	// POST only answers a password form; it is refused below for any link
	// without one.
	if r.Method != http.MethodGet && r.Method != http.MethodHead && r.Method != http.MethodPost {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	// The path is empty for a request line such as "GET http://host HTTP/1.1".
	slug := strings.TrimSuffix(strings.TrimPrefix(r.URL.Path, "/"), "/")
	if !links.Plausible(slug) {
		s.pages.render(w, r, pageNotFound, slug)
		return
	}
	e, err := s.cache.Get(r.Context(), links.Key(slug))
	if err != nil {
		if r.Context().Err() == nil {
			s.log.Error("resolve link", "slug", slug, "err", err)
		}
		s.pages.render(w, r, pageError, slug)
		return
	}
	// Texts and files open under /p/, not here.
	if e == nil || !e.IsURL() {
		s.pages.render(w, r, pageNotFound, slug)
		return
	}

	now := time.Now()
	count := s.countable(r)
	if e.Password != "" {
		// The form shows nothing about the link, so an unavailable one says so
		// first. A correct password is a visit like any other.
		if !s.admit(e, false, r, now) {
			s.pages.render(w, r, pageGone, slug)
			return
		}
		if s.guard(w, r, e, slug) != unlockProceed {
			return
		}
		// The form's own page is the Referer; it says nothing about where
		// the visitor came from.
		r.Header.Del("Referer")
		count = s.countableVisit(r)
	} else if r.Method == http.MethodPost {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !s.admit(e, count, r, now) {
		s.pages.render(w, r, pageGone, slug)
		return
	}

	h := w.Header()
	if s.opt.ForwardQuery && r.URL.RawQuery != "" {
		h["Location"] = []string{mergeQuery(e.Location, r.URL.RawQuery)}
	} else if len(e.LocationHdr) > 0 {
		h["Location"] = e.LocationHdr
	} else {
		h["Location"] = []string{e.Location}
	}
	if r.Method == http.MethodPost {
		h["Cache-Control"] = cacheLimited
		w.WriteHeader(http.StatusSeeOther)
		return
	}
	if e.ExpiresAt != 0 || e.MaxClicks > 0 {
		h["Cache-Control"] = cacheLimited
	} else if e.Code == http.StatusMovedPermanently || e.Code == http.StatusPermanentRedirect {
		h["Cache-Control"] = cachePermanent
	} else {
		h["Cache-Control"] = cacheTemporary
	}
	w.WriteHeader(e.Code)
}

// countable reports whether a request looks like a person following the
// link: not a HEAD, prefetch, crawler, link preview or the owner testing
// the link from the dashboard.
func (s *Server) countable(r *http.Request) bool {
	return r.Method == http.MethodGet && s.countableVisit(r)
}

// firstHeader reads an already-canonicalized header directly from the map to
// skip textproto.CanonicalMIMEHeaderKey on the redirect hot path.
func firstHeader(h http.Header, canonical string) string {
	if v := h[canonical]; len(v) > 0 {
		return v[0]
	}
	return ""
}

// countableVisit is countable without the method check, for the password
// form's POST, which is the visit itself.
func (s *Server) countableVisit(r *http.Request) bool {
	h := r.Header
	if p := firstHeader(h, "Sec-Purpose"); p != "" && strings.Contains(p, "prefetch") {
		return false
	}
	if p := firstHeader(h, "Purpose"); p != "" && strings.Contains(p, "prefetch") {
		return false
	}
	if firstHeader(h, meta.PreviewHeader) != "" {
		return false
	}
	if isBot(firstHeader(h, "User-Agent")) {
		return false
	}
	if ref := firstHeader(h, "Referer"); ref != "" && fromAdmin(ref, r.Host) {
		return false
	}
	return true
}

type botMarker struct {
	b1   byte   // second byte (lowercase ASCII letter)
	rest string // marker[2:]
	n    int    // total marker length
}

var botByFirst [26][]botMarker

func init() {
	markers := []string{
		"bot", "spider", "crawl", "slurp", "preview",
		"facebookexternalhit", "meta-externalagent", "embedly", "whatsapp",
		"vkshare", "skypeuripreview", "headless", "lighthouse", "pingdom",
		"uptime", "monitor", "curl/", "wget/", "python", "go-http-client",
		"okhttp", "java/", "libwww", "httpclient", "axios/", "node-fetch",
		"scrapy", "feedfetcher", "mastodon", "pleroma", "misskey",
	}
	for _, m := range markers {
		idx := m[0] - 'a'
		botByFirst[idx] = append(botByFirst[idx], botMarker{b1: m[1], rest: m[2:], n: len(m)})
	}
}

func matchLowerASCII(s, lower string) bool {
	for i := 0; i < len(lower); i++ {
		c := s[i]
		if c >= 'A' && c <= 'Z' {
			c += 'a' - 'A'
		}
		if c != lower[i] {
			return false
		}
	}
	return true
}

func isBot(ua string) bool {
	n := len(ua)
	if n == 0 {
		return true
	}
	if n > 512 {
		n = 512
	}
	for i := 0; i < n-2; i++ {
		c := ua[i] | 0x20
		if c < 'a' || c > 'z' {
			continue
		}
		ms := botByFirst[c-'a']
		if len(ms) == 0 {
			continue
		}
		c1 := ua[i+1] | 0x20
		for _, m := range ms {
			if c1 != m.b1 {
				continue
			}
			if i+m.n <= n && matchLowerASCII(ua[i+2:i+m.n], m.rest) {
				return true
			}
		}
	}
	return false
}

// referrerHost reduces a Referer to its host, without "www.". Slicing keeps
// this allocation-free for the common already-lowercase case.
func referrerHost(ref string) string {
	i := strings.Index(ref, "://")
	if i < 0 {
		return ""
	}
	h := ref[i+3:]
	if end := strings.IndexAny(h, "/?#"); end >= 0 {
		h = h[:end]
	}
	if at := strings.LastIndexByte(h, '@'); at >= 0 {
		h = h[at+1:]
	}
	if c := strings.LastIndexByte(h, ':'); c >= 0 && !strings.HasSuffix(h, "]") {
		h = h[:c]
	}
	if len(h) == 0 || len(h) > 253 {
		return ""
	}
	upper := false
	for i := 0; i < len(h); i++ {
		c := h[i]
		if c >= 'A' && c <= 'Z' {
			upper = true
		} else if !(c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '.' || c == '-' || c == '_' || c == '[' || c == ']' || c == ':') {
			return ""
		}
	}
	if upper {
		h = strings.ToLower(h)
	}
	return strings.TrimPrefix(h, "www.")
}

// fromAdmin reports whether a Referer is this server's own dashboard.
func fromAdmin(ref, host string) bool {
	i := strings.Index(ref, "://")
	if i < 0 {
		return false
	}
	rest := ref[i+3:]
	return strings.HasPrefix(rest, host+"/admin")
}

// mergeQuery appends the visitor's query string to the destination, before
// any fragment. The separator keeps query out of the saved scheme and authority.
func mergeQuery(loc, query string) string {
	frag := ""
	if i := strings.IndexByte(loc, '#'); i >= 0 {
		loc, frag = loc[:i], loc[i:]
	}
	sep := "?"
	if strings.IndexByte(loc, '?') >= 0 {
		sep = "&"
		if strings.HasSuffix(loc, "?") || strings.HasSuffix(loc, "&") {
			sep = ""
		}
	}
	return loc + sep + query + frag
}

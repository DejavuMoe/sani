package server

// Links can carry an access password. Visitors see a form instead of the
// share or the redirect; the form posts back to the same path. A text or
// file share then sets a cookie scoped to that one path, and its raw bytes
// on the files origin need a short-lived token in the query, because the
// cookie never reaches that origin. A redirect is followed straight after a
// correct password and remembers nothing.
//
// Both proofs are HMACs over the link ID, its current password and an
// expiry, keyed by a secret made at startup: changing the password, or
// restarting the server, asks for the password again.

import (
	"bytes"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"fmt"
	"html/template"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/DejavuMoe/sani/internal/cache"
	"github.com/DejavuMoe/sani/internal/links"
)

const (
	unlockCookie   = "sani_unlock"
	unlockLifetime = 12 * time.Hour // how long an unlocked share stays open in a browser
	rawLifetime    = time.Hour      // how long a raw or download link from an unlocked page works
	maxUnlockBody  = 4 << 10
)

func newUnlockSecret() []byte {
	k := make([]byte, 32)
	rand.Read(k)
	return k
}

func (s *Server) proof(purpose string, e *cache.Entry, expires int64) string {
	m := hmac.New(sha256.New, s.unlockKey)
	m.Write([]byte(purpose))
	var b [16]byte
	binary.BigEndian.PutUint64(b[:8], uint64(e.ID))
	binary.BigEndian.PutUint64(b[8:], uint64(expires))
	m.Write(b[:])
	m.Write([]byte(e.Password))
	out := binary.BigEndian.AppendUint64(nil, uint64(expires))
	return base64.RawURLEncoding.EncodeToString(m.Sum(out))
}

func (s *Server) validProof(purpose, token string, e *cache.Entry, now time.Time) bool {
	raw, err := base64.RawURLEncoding.DecodeString(token)
	if err != nil || len(raw) != 8+sha256.Size {
		return false
	}
	expires := int64(binary.BigEndian.Uint64(raw[:8]))
	if now.UnixMilli() >= expires {
		return false
	}
	return hmac.Equal([]byte(token), []byte(s.proof(purpose, e, expires)))
}

// unlocked reports whether the request may see a protected share.
func (s *Server) unlocked(r *http.Request, e *cache.Entry) bool {
	if e.Password == "" {
		return true
	}
	c, err := r.Cookie(unlockCookie)
	return err == nil && s.validProof("share", c.Value, e, time.Now())
}

// rawToken is appended to raw and download links on an unlocked page.
func (s *Server) rawToken(e *cache.Entry) string {
	return s.proof("raw", e, time.Now().Add(rawLifetime).UnixMilli())
}

type unlockProblem uint8

const (
	unlockNone unlockProblem = iota
	unlockEmpty
	unlockWrong
	unlockRateLimited
)

type unlockAction uint8

const (
	unlockRenderForm unlockAction = iota
	unlockRedirectShare
	unlockProceed
)

func decideUnlock(method string, isURL, blocked bool, attempt, stored string) (unlockAction, unlockProblem, int) {
	if method != http.MethodPost {
		return unlockRenderForm, unlockNone, http.StatusOK
	}
	if blocked {
		return unlockRenderForm, unlockRateLimited, http.StatusTooManyRequests
	}
	if strings.TrimSpace(attempt) == "" {
		return unlockRenderForm, unlockEmpty, http.StatusBadRequest
	}
	if !links.SamePassword(attempt, stored) {
		return unlockRenderForm, unlockWrong, http.StatusForbidden
	}
	if !isURL {
		return unlockRedirectShare, unlockNone, http.StatusSeeOther
	}
	return unlockProceed, unlockNone, http.StatusOK
}

// guard answers a request for a protected link that has not been unlocked:
// the form for GET and HEAD, the password check for POST. It returns
// unlockProceed when the caller may go on (a redirect after a right password).
func (s *Server) guard(w http.ResponseWriter, r *http.Request, e *cache.Entry, shown string) unlockAction {
	now := time.Now()
	var key string
	var blocked bool
	var wait time.Duration
	var attempt string
	if r.Method == http.MethodPost {
		key = s.clientIP(r) + "\x00" + strconv.FormatInt(e.ID, 10)
		blocked, wait = s.unlocks.Blocked(key, now)
		if !blocked {
			r.Body = http.MaxBytesReader(w, r.Body, maxUnlockBody)
			if err := r.ParseForm(); err == nil {
				attempt = r.PostForm.Get("password")
			}
		}
	}
	action, problem, status := decideUnlock(r.Method, e.IsURL(), blocked, attempt, e.Password)
	switch action {
	case unlockRenderForm:
		if problem == unlockRateLimited {
			w.Header().Set("Retry-After", strconv.Itoa(int(wait.Seconds())+1))
		} else if problem == unlockWrong {
			s.unlocks.Fail(key, now)
		}
		s.renderUnlock(w, r, shown, formTarget(e), problem, status)
	case unlockRedirectShare:
		s.unlocks.Reset(key)
		path := strings.TrimSuffix(r.URL.EscapedPath(), "/")
		http.SetCookie(w, &http.Cookie{
			Name:     unlockCookie,
			Value:    s.proof("share", e, now.Add(unlockLifetime).UnixMilli()),
			Path:     path,
			MaxAge:   int(unlockLifetime.Seconds()),
			HttpOnly: true,
			Secure:   s.isHTTPS(r),
			SameSite: http.SameSiteLaxMode,
		})
		w.Header().Set("Cache-Control", "no-store")
		http.Redirect(w, r, path, status)
	case unlockProceed:
		s.unlocks.Reset(key)
	}
	return action
}

type unlockText struct {
	Title, Label, Submit, Empty, Wrong, Rate string
}

var unlockCopy = map[string]unlockText{
	"zh": {Title: "输入访问密码", Label: "访问密码", Submit: "继续", Empty: "请输入访问密码", Wrong: "密码不正确", Rate: "尝试次数过多，请 1 分钟后再试"},
	"en": {Title: "Enter the password", Label: "Password", Submit: "Continue", Empty: "Enter the password to continue", Wrong: "Incorrect password", Rate: "Too many attempts. Try again in a minute."},
}

const unlockCSP = "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'%s; frame-ancestors 'none'; base-uri 'none'"

// formTarget is the extra form-action sources a short link's form needs:
// browsers check form-action against every redirect after the submission,
// so the 303 to the destination must be allowed, and so must wherever the
// destination redirects next. Naming the destination would also tell
// visitors where the link leads before they give the password, so any web
// address is allowed instead, plus the destination's scheme when it is not
// a web one. Shares redirect to themselves and need nothing.
func formTarget(e *cache.Entry) string {
	if !e.IsURL() {
		return ""
	}
	target := " https: http:"
	// Location is already normalized: its scheme is lowercase ASCII.
	if u, err := url.Parse(e.Location); err == nil && u.Scheme != "" && u.Scheme != "https" && u.Scheme != "http" {
		target += " " + u.Scheme + ":"
	}
	return target
}

// The form posts to the page's own URL, so it works without script.
const unlockPage = `<!doctype html>
<html lang="{{.Lang}}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<title>{{.L.Title}}</title>
<style>
` + visitorTokens + `
body{display:grid;min-height:100vh;min-height:100dvh;place-items:center;padding:24px 16px}
main{width:min(100%,320px);text-align:center}
.mark{display:grid;width:40px;height:40px;margin:0 auto 16px;place-items:center;border-radius:10px;background:var(--soft);color:var(--fg2)}
h1{margin:0;font-size:16px;font-weight:600;line-height:1.5}
.where{margin:4px 0 0;color:var(--fg2);font-size:12px;overflow-wrap:anywhere}
form{display:grid;gap:8px;margin-top:24px;text-align:left}
input{width:100%;height:40px;padding:0 12px;border:0;border-radius:8px;box-shadow:inset 0 0 0 .5px var(--line2);background:var(--surface);
color:var(--fg);font:16px/1 var(--mono);letter-spacing:.04em;outline:none}
input:focus,input:focus-visible{outline:none;box-shadow:inset 0 0 0 .5px var(--focus),0 0 0 2px var(--ring)}
input[aria-invalid=true]{box-shadow:inset 0 0 0 .5px var(--danger-line)}
input[aria-invalid=true]:focus{box-shadow:inset 0 0 0 .5px var(--danger-line),0 0 0 2px var(--danger-ring)}
.error{margin:0;color:var(--danger);font-size:12px}
button{height:40px;border:0;border-radius:8px;background:var(--solid);color:#fff;font:inherit;font-weight:500;cursor:pointer}
button:hover{background:var(--solid-hover)}
button:disabled{cursor:default}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
</style>
</head>
<body>
<main>
<div class="mark"><svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="10" height="6.5" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg></div>
<h1>{{.L.Title}}</h1>
<p class="where mono">{{.Where}}</p>
<form method="post" novalidate>
<label class="sr" for="password">{{.L.Label}}</label>
<input id="password" name="password" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="64" autofocus{{if .Error}} aria-invalid="true" aria-describedby="error"{{end}}>
{{if .Error}}<p class="error" id="error" role="alert">{{.Error}}</p>
{{end}}<button type="submit"{{if .Blocked}} disabled{{end}}>{{.L.Submit}}</button>
</form>
</main>
</body>
</html>
`

var unlockTemplate = template.Must(template.New("unlock").Parse(unlockPage))

func (s *Server) renderUnlock(w http.ResponseWriter, r *http.Request, shown, target string, problem unlockProblem, status int) {
	lang := pageLang(r)
	l := unlockCopy[lang]
	var msg string
	switch problem {
	case unlockEmpty:
		msg = l.Empty
	case unlockWrong:
		msg = l.Wrong
	case unlockRateLimited:
		msg = l.Rate
	}
	var buf bytes.Buffer
	unlockTemplate.Execute(&buf, map[string]any{
		"Lang": htmlLang[lang], "L": l, "Error": msg, "Blocked": problem == unlockRateLimited,
		"Where": r.Host + "/" + truncate(shown, 256),
	})
	h := w.Header()
	h.Set("Content-Type", "text/html; charset=utf-8")
	h.Set("Content-Security-Policy", fmt.Sprintf(unlockCSP, target))
	h.Set("Cache-Control", "no-store")
	h.Set("X-Robots-Tag", "noindex")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("X-Frame-Options", "DENY")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("Content-Language", htmlLang[lang])
	h.Set("Vary", "Accept-Language")
	h.Set("Content-Length", strconv.Itoa(buf.Len()))
	w.WriteHeader(status)
	if r.Method != http.MethodHead {
		w.Write(buf.Bytes())
	}
}

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return strings.ToValidUTF8(s[:n], "")
}

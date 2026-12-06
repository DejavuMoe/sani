package server

import (
	"database/sql"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"strings"
	"testing"
	"testing/fstest"
)

// TestSecurityInvariants asserts the core architectural and security
// boundaries documented for Sani.
func TestSecurityInvariants(t *testing.T) {
	t.Run("session cookie scoped to /api/", func(t *testing.T) {
		e := newEnv(t, Options{})
		e.signIn()
		req := httptest.NewRequest(http.MethodPost, "https://s.test/api/admin/v1/session",
			strings.NewReader(`{"password":"correct horse"}`))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		e.srv.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("login status = %d: %s", rec.Code, rec.Body.String())
		}
		var found *http.Cookie
		for _, c := range rec.Result().Cookies() {
			if c.Name == sessionCookie {
				found = c
				break
			}
		}
		if found == nil {
			t.Fatal("missing session cookie")
		}
		if found.Path != "/api/" {
			t.Fatalf("session cookie Path = %q, want /api/", found.Path)
		}
		if !found.HttpOnly {
			t.Fatal("session cookie must be HttpOnly")
		}
		if found.SameSite != http.SameSiteStrictMode {
			t.Fatalf("session cookie SameSite = %v, want Strict", found.SameSite)
		}
	})

	t.Run("admin CSP script-src allows only self and sha256 hashes", func(t *testing.T) {
		ui := fstest.MapFS{
			"index.html": {Data: []byte(`<!doctype html><html><head><script>window.__BOOT__=1</script></head><body></body></html>`)},
		}
		app, err := newWebApp(ui)
		if err != nil {
			t.Fatal(err)
		}
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "http://s.test/admin/", nil)
		app.serveApp(rec, req)
		csp := rec.Header().Get("Content-Security-Policy")
		if csp == "" {
			t.Fatal("missing admin Content-Security-Policy")
		}
		var scriptSrc string
		for _, dir := range strings.Split(csp, ";") {
			dir = strings.TrimSpace(dir)
			if strings.HasPrefix(dir, "script-src ") {
				scriptSrc = dir
				break
			}
		}
		if scriptSrc == "" {
			t.Fatalf("missing script-src directive in CSP: %q", csp)
		}
		if strings.Contains(scriptSrc, "unsafe-inline") || strings.Contains(scriptSrc, "unsafe-eval") {
			t.Fatalf("unsafe script-src directive: %q", scriptSrc)
		}
		hashRe := regexp.MustCompile(`^'sha256-[A-Za-z0-9+/=]+'$`)
		tokens := strings.Fields(strings.TrimPrefix(scriptSrc, "script-src "))
		hasHash := false
		for _, tok := range tokens {
			if tok == "'self'" {
				continue
			}
			if !hashRe.MatchString(tok) {
				t.Fatalf("unexpected script-src token %q in %q", tok, scriptSrc)
			}
			hasHash = true
		}
		if !hasHash {
			t.Fatalf("expected inline script sha256 hash in %q", scriptSrc)
		}
	})

	t.Run("CrossOriginProtection rejects cross-site state changes", func(t *testing.T) {
		e := newEnv(t, Options{})
		e.signIn()
		for _, path := range []string{"/api/admin/v1/links", "/api/v1/links"} {
			req := httptest.NewRequest(http.MethodPost, "http://s.test"+path, strings.NewReader(`{"url":"https://example.com"}`))
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("Origin", "https://evil.example")
			req.Header.Set("Sec-Fetch-Site", "cross-site")
			rec := httptest.NewRecorder()
			e.srv.ServeHTTP(rec, req)
			if rec.Code != http.StatusForbidden {
				t.Fatalf("POST %s cross-site status = %d, want 403", path, rec.Code)
			}
			if !strings.Contains(rec.Body.String(), `"cross_origin"`) {
				t.Fatalf("POST %s cross-site body = %s, want cross_origin", path, rec.Body.String())
			}
		}
	})

	t.Run("files origin enforces sandbox headers", func(t *testing.T) {
		e := newEnv(t, Options{FilesURL: "https://files.test", FilesDir: t.TempDir()})
		req := httptest.NewRequest(http.MethodGet, "https://files.test/nonexistent", nil)
		rec := httptest.NewRecorder()
		e.srv.ServeHTTP(rec, req)
		h := rec.Header()
		want := map[string]string{
			"Content-Security-Policy":      "default-src 'none'; sandbox",
			"X-Content-Type-Options":       "nosniff",
			"Cross-Origin-Resource-Policy": "same-origin",
			"X-Frame-Options":              "DENY",
		}
		for k, v := range want {
			if got := h.Get(k); got != v {
				t.Errorf("files origin header %s = %q, want %q", k, got, v)
			}
		}
	})

	t.Run("no cgo SQLite driver in go.mod and distroless digest pin in Dockerfile", func(t *testing.T) {
		root := filepath.Join("..", "..")
		modBytes, err := os.ReadFile(filepath.Join(root, "go.mod"))
		if err != nil {
			t.Fatalf("read go.mod: %v", err)
		}
		mod := string(modBytes)
		if !strings.Contains(mod, "modernc.org/sqlite") {
			t.Fatal("go.mod must require pure-Go modernc.org/sqlite")
		}
		if strings.Contains(mod, "mattn/go-sqlite3") {
			t.Fatal("go.mod must not depend on cgo mattn/go-sqlite3")
		}

		dockerBytes, err := os.ReadFile(filepath.Join(root, "Dockerfile"))
		if err != nil {
			t.Fatalf("read Dockerfile: %v", err)
		}
		pinRe := regexp.MustCompile(`(?m)^FROM\s+gcr\.io/distroless/static-debian13:nonroot@sha256:[0-9a-f]{64}\s*$`)
		if !pinRe.Match(dockerBytes) {
			t.Fatal("Dockerfile must pin gcr.io/distroless/static-debian13:nonroot by sha256 digest")
		}
	})
}

// TestLinksTableExportSchemaCoverage ensures every column in the SQLite links
// table is either carried by exportLink (Sani JSON export/import) or explicitly
// classified as internal-only. Prevents silent data loss when adding new link
// columns.
func TestLinksTableExportSchemaCoverage(t *testing.T) {
	e := newEnv(t, Options{})
	db := e.openDB()

	exported := map[string]bool{}
	rt := reflect.TypeOf(exportLink{})
	for i := range rt.NumField() {
		tag := strings.Split(rt.Field(i).Tag.Get("json"), ",")[0]
		if tag == "" || tag == "-" {
			continue
		}
		// Normalize camelCase JSON tags (e.g. expiresAt) to snake_case SQLite names.
		var b strings.Builder
		for _, r := range tag {
			if r >= 'A' && r <= 'Z' {
				b.WriteByte('_')
				b.WriteRune(r + ('a' - 'A'))
			} else {
				b.WriteRune(r)
			}
		}
		exported[b.String()] = true
	}

	// Columns intentionally excluded from portable Sani JSON link export.
	internalOnly := map[string]bool{
		"id":            true,
		"kind":          true,
		"slug_key":      true,
		"host":          true,
		"meta":          true,
		"icon":          true,
		"last_click_at": true,
		"updated_at":    true,
		"deleted_at":    true,
	}

	rows, err := db.Query("PRAGMA table_info(links)")
	if err != nil {
		t.Fatalf("PRAGMA table_info(links): %v", err)
	}
	defer rows.Close()

	for rows.Next() {
		var cid, notnull, pk int
		var name, ctype string
		var dflt sql.NullString
		if err := rows.Scan(&cid, &name, &ctype, &notnull, &dflt, &pk); err != nil {
			t.Fatalf("scan table_info: %v", err)
		}
		if !exported[name] && !internalOnly[name] {
			t.Errorf("links.%s is neither in exportLink nor allowlisted as internalOnly; wire it into export/import or classify it explicitly", name)
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("iterate table_info: %v", err)
	}
}

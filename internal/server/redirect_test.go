package server

import (
	"bufio"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

// A request line may name an absolute URI without a path, which net/http
// passes on as an empty r.URL.Path.
func TestPathlessAbsoluteURIIsNotFound(t *testing.T) {
	e := newEnv(t, Options{})
	addr := e.ts.Listener.Addr().String()
	for _, method := range []string{http.MethodGet, http.MethodHead, http.MethodPost} {
		conn, err := net.Dial("tcp", addr)
		if err != nil {
			t.Fatal(err)
		}
		defer conn.Close()
		conn.SetDeadline(time.Now().Add(5 * time.Second))
		fmt.Fprintf(conn, "%s http://%s HTTP/1.1\r\nHost: %s\r\nConnection: close\r\n\r\n", method, addr, addr)
		// A handler that panics has its connection closed without an answer.
		resp, err := http.ReadResponse(bufio.NewReader(conn), &http.Request{Method: method})
		if err != nil {
			t.Fatalf("%s http://%s: no response: %v", method, addr, err)
		}
		resp.Body.Close()
		if resp.StatusCode != http.StatusNotFound {
			t.Errorf("%s http://%s = %d, want 404", method, addr, resp.StatusCode)
		}
	}
}

// TestRedirectCacheHitNoDB proves that once a slug is cached, serving its
// redirect performs zero database calls and never waits on a write.
func TestRedirectCacheHitNoDB(t *testing.T) {
	e := newEnv(t, Options{})
	e.signIn()
	r := e.req("POST", "/api/admin/v1/links", `{"url":"https://example.com/cached","slug":"cached"}`)
	if r.status != http.StatusCreated {
		t.Fatalf("create link: %d %s", r.status, r.body)
	}

	// Warm the redirect cache with one request.
	req := httptest.NewRequest(http.MethodGet, "http://s.test/cached", nil)
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
	rec := httptest.NewRecorder()
	e.srv.ServeHTTP(rec, req)
	if rec.Code != http.StatusFound || rec.Header().Get("Location") != "https://example.com/cached" {
		t.Fatalf("warm redirect: %d %q", rec.Code, rec.Header().Get("Location"))
	}

	// Close the underlying SQLite pools so any DB call would fail.
	if err := e.srv.store.Close(); err != nil {
		t.Fatalf("close store: %v", err)
	}

	// Subsequent redirects for the cached slug must succeed with 0 DB calls.
	for range 3 {
		rec = httptest.NewRecorder()
		e.srv.ServeHTTP(rec, req)
		if rec.Code != http.StatusFound {
			t.Fatalf("cached redirect with closed DB: status %d, want 302", rec.Code)
		}
		if loc := rec.Header().Get("Location"); loc != "https://example.com/cached" {
			t.Fatalf("cached redirect Location = %q, want https://example.com/cached", loc)
		}
	}
}

func TestIsBotMatcher(t *testing.T) {
	cases := []struct {
		ua   string
		want bool
	}{
		{"", true},
		{"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36", false},
		{"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15", false},
		{"Googlebot/2.1 (+http://www.google.com/bot.html)", true},
		{"curl/8.7.1", true},
		{"CURL/8.7.1", true},
		{"Go-http-client/2.0", true},
		{"facebookexternalhit/1.1", true},
		{"WhatsApp/2.24.1", true},
		{"HeadlessChrome/120.0", true},
		{"Mastodon/4.2.0", true},
		{"bo", false},
		{"BoT", true},
	}
	for _, tc := range cases {
		if got := isBot(tc.ua); got != tc.want {
			t.Errorf("isBot(%q) = %v, want %v", tc.ua, got, tc.want)
		}
	}
}

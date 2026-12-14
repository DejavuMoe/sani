package cache

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"
)

func TestHitMissInvalidate(t *testing.T) {
	var loads atomic.Int32
	db := map[string]string{"a": "https://a.example"}
	var mu sync.Mutex
	c := New(1000, func(ctx context.Context, key string) (*Entry, error) {
		loads.Add(1)
		mu.Lock()
		defer mu.Unlock()
		if u, ok := db[key]; ok {
			return &Entry{Location: u, Code: 302, Enabled: true}, nil
		}
		return nil, nil
	})
	ctx := context.Background()

	for range 3 {
		e, err := c.Get(ctx, "a")
		if err != nil || e == nil || e.Location != "https://a.example" {
			t.Fatalf("Get(a) = %+v, %v", e, err)
		}
	}
	for range 3 {
		if e, _ := c.Get(ctx, "b"); e != nil {
			t.Fatal("Get(b) should miss")
		}
	}
	if n := loads.Load(); n != 2 {
		t.Fatalf("%d loads, want one per key", n)
	}

	mu.Lock()
	db["b"] = "https://b.example"
	mu.Unlock()
	c.Invalidate("b")
	if e, _ := c.Get(ctx, "b"); e == nil || e.Location != "https://b.example" {
		t.Fatal("a created link must be visible after invalidation")
	}
}

func TestConcurrentMissesShareOneLoad(t *testing.T) {
	var loads atomic.Int32
	release := make(chan struct{})
	c := New(1000, func(ctx context.Context, key string) (*Entry, error) {
		loads.Add(1)
		<-release
		return &Entry{Location: key}, nil
	})
	var wg sync.WaitGroup
	for range 50 {
		wg.Go(func() {
			if e, err := c.Get(context.Background(), "k"); err != nil || e.Location != "k" {
				t.Errorf("Get = %+v, %v", e, err)
			}
		})
	}
	time.Sleep(20 * time.Millisecond)
	close(release)
	wg.Wait()
	if n := loads.Load(); n != 1 {
		t.Fatalf("%d loads for one key, want 1", n)
	}
}

// A load that started before a write must not cache what it read.
func TestLoadRacingWriteIsNotCached(t *testing.T) {
	started, finish := make(chan struct{}), make(chan struct{})
	var version atomic.Int32
	c := New(1000, func(ctx context.Context, key string) (*Entry, error) {
		v := version.Load()
		if v == 0 {
			close(started)
			<-finish
		}
		return &Entry{Location: fmt.Sprint("v", v)}, nil
	})
	done := make(chan *Entry)
	go func() {
		e, _ := c.Get(context.Background(), "k")
		done <- e
	}()
	<-started
	version.Store(1)  // the write commits...
	c.Invalidate("k") // ...and invalidates while the stale load is in flight
	close(finish)
	if e := <-done; e.Location != "v0" {
		t.Fatalf("in-flight request got %q", e.Location)
	}
	if e, _ := c.Get(context.Background(), "k"); e.Location != "v1" {
		t.Fatalf("stale entry was cached: %q", e.Location)
	}
}

func TestInvalidationDoesNotJoinOldFlight(t *testing.T) {
	old, fresh := &Entry{Location: "old"}, &Entry{Location: "fresh"}
	for _, tc := range []struct {
		name       string
		old, fresh *Entry
	}{
		{"update", old, fresh},
		{"create", nil, fresh},
		{"delete", old, nil},
	} {
		for _, order := range []string{"old-first", "new-first"} {
			t.Run(tc.name+"/"+order, func(t *testing.T) {
				synctest.Test(t, func(t *testing.T) {
					oldRelease, newRelease := make(chan struct{}), make(chan struct{})
					finishOld := sync.OnceFunc(func() { close(oldRelease) })
					finishNew := sync.OnceFunc(func() { close(newRelease) })
					defer finishOld()
					defer finishNew()
					var loads atomic.Int32
					c := New(1000, func(context.Context, string) (*Entry, error) {
						if loads.Add(1) == 1 {
							<-oldRelease
							return tc.old, nil
						}
						<-newRelease
						return tc.fresh, nil
					})
					get := func(want *Entry) <-chan struct{} {
						done := make(chan struct{})
						go func() {
							defer close(done)
							if e, err := c.Get(context.Background(), "k"); e != want || err != nil {
								t.Errorf("Get = %v, %v; want %v, nil", e, err, want)
							}
						}()
						return done
					}
					oldDone := get(tc.old)
					synctest.Wait()
					oldWaiter := get(tc.old)
					synctest.Wait()
					c.Invalidate("k")
					newDone := get(tc.fresh)
					synctest.Wait()
					if n := loads.Load(); n != 2 {
						t.Fatalf("%d loads after invalidation; want 2", n)
					}
					c.flightMu.Lock()
					replacement := c.flight["k"]
					c.flightMu.Unlock()
					if order == "old-first" {
						finishOld()
						<-oldDone
						<-oldWaiter
						c.flightMu.Lock()
						current := c.flight["k"]
						c.flightMu.Unlock()
						if current != replacement {
							t.Fatal("old flight removed its replacement")
						}
					}
					newWaiter := get(tc.fresh)
					synctest.Wait()
					if n := loads.Load(); n != 2 {
						t.Fatalf("%d loads; new waiters must share the replacement", n)
					}
					finishNew()
					<-newDone
					<-newWaiter
					finishOld()
					<-oldDone
					<-oldWaiter
					<-get(tc.fresh)
					if n := loads.Load(); n != 2 {
						t.Fatalf("%d loads; want the replacement to remain cached", n)
					}
					if len(c.flight) != 0 {
						t.Fatal("completed flights were not removed")
					}
				})
			})
		}
	}
}

// However many keys pass through, the cache keeps as many targets and known
// misses as it has room for and no more, and misses never evict a target.
func TestBounded(t *testing.T) {
	const size, keys = shardCount * 8, 10000
	errUncached := errors.New("not cached")
	probing := false
	c := New(size, func(ctx context.Context, key string) (*Entry, error) {
		switch {
		case probing:
			return nil, errUncached // a failed load is not cached, so probing changes nothing
		case strings.HasPrefix(key, "link"):
			return &Entry{Location: key}, nil
		}
		return nil, nil
	})
	ctx := context.Background()
	request := func(prefix string) {
		for i := range keys {
			c.Get(ctx, prefix+strconv.Itoa(i))
		}
	}
	// cached counts the keys the cache answers without loading them.
	cached := func(prefix string) (n int) {
		probing = true
		defer func() { probing = false }()
		for i := range keys {
			if _, err := c.Get(ctx, prefix+strconv.Itoa(i)); err == nil {
				n++
			}
		}
		return n
	}

	request("link")
	if n := cached("link"); n != size {
		t.Fatalf("cache kept %d of %d targets, want its capacity of %d", n, keys, size)
	}
	request("miss")
	if n := cached("miss"); n != size/4 {
		t.Fatalf("cache kept %d of %d misses, want its capacity of %d", n, keys, size/4)
	}
	if n := cached("link"); n != size {
		t.Fatalf("%d of %d cached targets survived a flood of misses", n, size)
	}
}

func BenchmarkGetHit(b *testing.B) {
	c := New(1000, func(ctx context.Context, key string) (*Entry, error) {
		return &Entry{Location: "https://example.com"}, nil
	})
	ctx := context.Background()
	c.Get(ctx, "hello")
	b.ReportAllocs()
	b.RunParallel(func(pb *testing.PB) {
		for pb.Next() {
			c.Get(ctx, "hello")
		}
	})
}

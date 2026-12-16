package githubcache

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"sync/atomic"
	"testing"
	"time"

	ghstore "github.com/kuberik/environment-controller/pkg/githubcache"
)

// A restarted dashboard on the same Valkey asks GitHub conditionally (a free 304)
// instead of paying for a full answer again. Needs VALKEY_ADDR=host:port.
func TestValkeyStoreSurvivesRestart(t *testing.T) {
	addr := os.Getenv("VALKEY_ADDR")
	if addr == "" {
		t.Skip("VALKEY_ADDR not set")
	}
	var full, revalidated atomic.Int32
	gh := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("ETag", `"e1"`)
		w.Header().Set("Vary", "Accept, Authorization, Cookie")
		w.Header().Set("Cache-Control", "private, max-age=60")
		if r.Header.Get("If-None-Match") == `"e1"` {
			revalidated.Add(1)
			w.WriteHeader(http.StatusNotModified)
			return
		}
		full.Add(1)
		_, _ = io.WriteString(w, `{"login":"ada"}`)
	}))
	defer gh.Close()
	prefix := fmt.Sprintf("test:dash:%d", time.Now().UnixNano())
	process := func() *http.Client {
		s, err := ghstore.New(ghstore.Config{Backend: ghstore.BackendValkey, ValkeyAddrs: []string{addr}, KeyPrefix: prefix, TTL: time.Minute})
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(s.Close)
		return &http.Client{Transport: New(nil, Options{Store: s})}
	}
	get := func(c *http.Client) string {
		req, _ := http.NewRequest("GET", gh.URL+"/user", nil)
		req.Header.Set("Authorization", "Bearer user-token")
		resp, err := c.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		return string(b)
	}
	if got := get(process()); got != `{"login":"ada"}` {
		t.Fatalf("first: %q", got)
	}
	if got := get(process()); got != `{"login":"ada"}` { // a new process: empty memory, same Valkey
		t.Fatalf("after restart: %q", got)
	}
	if full.Load() != 1 || revalidated.Load() != 1 {
		t.Fatalf("want 1 full answer and 1 free revalidation, got %d full and %d revalidated", full.Load(), revalidated.Load())
	}
}

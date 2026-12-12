package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestUnknownAPIPathIs404JSON_SPAFallbackKept(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte("<html>spa</html>"), 0o644); err != nil {
		t.Fatal(err)
	}
	t.Setenv("KO_DATA_PATH", dir)
	h := ClusterPathRewriteHandler(setupRouter())

	for _, p := range []string{"/api/nope", "/api/rollouts/x/y/nope", "/api/clusters/spoke-a/nope", "/api"} {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, p, nil))
		if w.Code != http.StatusNotFound {
			t.Errorf("%s: code %d, want 404", p, w.Code)
		}
		if ct := w.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
			t.Errorf("%s: content-type %q", p, ct)
		}
		if got := strings.TrimSpace(w.Body.String()); got != `{"error":"not found"}` {
			t.Errorf("%s: body %q", p, got)
		}
	}

	for _, p := range []string{"/", "/rollouts/foo", "/apiary"} {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, p, nil))
		if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "spa") {
			t.Errorf("%s: code %d body %q, want SPA index", p, w.Code, w.Body.String())
		}
	}
}

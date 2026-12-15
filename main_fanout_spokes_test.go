package main

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func TestParseSpokeURLs(t *testing.T) {
	cases := []struct {
		name string
		raw  string
		want []string
	}{
		{
			name: "empty",
			raw:  "",
			want: nil,
		},
		{
			name: "whitespace and empty entries only",
			raw:  " ,  , \t , \n ",
			want: nil,
		},
		{
			name: "trims normalizes trailing slashes paths casing and deduplicates",
			raw: strings.Join([]string{
				"  https://kuberik.opencode-dark-dev.caffeinelabs.io/  ",
				"",
				"HTTPS://KUBERIK.OPENCODE-DARK-DEV.CAFFEINELABS.IO/rollouts/ns/app",
				"http://127.0.0.1:8080///",
				"https://kuberik.opencode-dark-prod.caffeinelabs.io",
				"http://127.0.0.1:8080",
				"http://[::1]:9090/",
			}, ","),
			want: []string{
				"https://kuberik.opencode-dark-dev.caffeinelabs.io",
				"http://127.0.0.1:8080",
				"https://kuberik.opencode-dark-prod.caffeinelabs.io",
				"http://[::1]:9090",
			},
		},
		{
			name: "rejects non-http schemes missing host and userinfo",
			raw: strings.Join([]string{
				"ftp://spoke.example.com",
				"javascript:alert(1)",
				"kuberik.no-scheme.example.com",
				"//protocol-relative.example.com",
				"https://",
				"http://:8080",
				"https://user:pass@creds.example.com",
				"https://bad host.example.com",
				"https://valid.example.com:8443/path?x=1#frag",
			}, ","),
			want: []string{"https://valid.example.com:8443"},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := parseSpokeURLs(tc.raw)
			if !reflect.DeepEqual(got, tc.want) {
				t.Fatalf("parseSpokeURLs(%q) = %#v, want %#v", tc.raw, got, tc.want)
			}
		})
	}
}

func TestExtractSpokeURLs_StaticOnlyAndNilEnvs(t *testing.T) {
	t.Setenv("DASHBOARD_URL", "https://kuberik.caffeinelabs.io/")
	t.Setenv("SPOKE_URLS", strings.Join([]string{
		"https://kuberik.caffeinelabs.io",
		" https://kuberik.opencode-dark-dev.caffeinelabs.io/ ",
		"https://kuberik.opencode-dark-prod.caffeinelabs.io",
	}, ","))

	got := extractSpokeURLs(nil, []string{"http://hub.internal:8080"})
	want := []string{
		"https://kuberik.opencode-dark-dev.caffeinelabs.io",
		"https://kuberik.opencode-dark-prod.caffeinelabs.io",
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("extractSpokeURLs(nil, ...) = %#v, want %#v", got, want)
	}
}

func TestExtractSpokeURLs_MergesDynamicAndStaticWithDedupAndSelfExclusion(t *testing.T) {
	t.Setenv("DASHBOARD_URL", "https://kuberik.caffeinelabs.io")
	t.Setenv("SPOKE_URLS", strings.Join([]string{
		"https://kuberik.dev.caffeinelabs.io/",
		"https://kuberik.opencode-dark-dev.caffeinelabs.io/",
		"HTTPS://KUBERIK.CAFFEINELABS.IO/",
		"https://kuberik.local-env-self.example/",
		"https://kuberik.opencode-dark-prod.caffeinelabs.io",
	}, ","))

	raw := json.RawMessage(`{"items":[{
		"spec":{"environment":"prod"},
		"status":{"environmentInfos":[
			{"environment":"prod","environmentUrl":"https://kuberik.local-env-self.example/rollouts/ns/app"},
			{"environment":"dev","environmentUrl":"https://kuberik.dev.caffeinelabs.io/rollouts/ns/app"},
			{"environment":"prod-eu","environmentUrl":"https://kuberik.prod-eu-1.caffeinelabs.io/rollouts/ns/app"}
		]}
	}]}`)
	envs := parseEnvironments(raw)
	selfURLs := append([]string{"https://kuberik.caffeinelabs.io"}, localDashboardURLsFromEnvironments(envs)...)

	got := extractSpokeURLs(envs, selfURLs)
	want := []string{
		"https://kuberik.dev.caffeinelabs.io",
		"https://kuberik.prod-eu-1.caffeinelabs.io",
		"https://kuberik.opencode-dark-dev.caffeinelabs.io",
		"https://kuberik.opencode-dark-prod.caffeinelabs.io",
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("extractSpokeURLs(...) = %#v, want %#v", got, want)
	}
}

// End-to-end verification that a statically configured spoke (with zero
// Environment CRs on the hub) works across /api/clusters, /api/rollouts,
// /api/health-checks, /api/fleet/clusters, /api/events/stream, and both
// SpokeProxyMiddleware forms (/api/clusters/<cluster>/* and ?cluster=<name>).
func TestStaticSpokeURLs_AllHubPathsWithoutSharedEnvironments(t *testing.T) {
	gin.SetMode(gin.TestMode)
	fleetIsolation(t)
	swapFanoutState(t, 2*time.Second)
	registry.put(nil)
	deprecatedClusterQueryAliasOnce = sync.Once{}

	t.Setenv("CLUSTER_NAME", "prod")
	t.Setenv("DASHBOARD_URL", "https://kuberik.caffeinelabs.io")

	var mu sync.Mutex
	var proxiedPaths []string

	spoke := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/cluster":
			_, _ = w.Write([]byte(`{"name":"opencode-dark-dev","url":"https://kuberik.opencode-dark-dev.caffeinelabs.io"}`))
		case "/api/rollouts":
			if r.Header.Get(fanoutHeader) == "" {
				mu.Lock()
				proxiedPaths = append(proxiedPaths, r.URL.Path)
				mu.Unlock()
			}
			_, _ = w.Write([]byte(`{"rollouts":{"items":[{"metadata":{"namespace":"sandbox","name":"opencode-sandbox-cluster"}}]}}`))
		case "/api/health-checks":
			_, _ = w.Write([]byte(`{"rolloutHealthChecks":{"items":[{"metadata":{"namespace":"sandbox","name":"opencode-sandbox-cluster"},"healthChecks":[{"metadata":{"name":"hc-dark"}}]}]}}`))
		case "/api/fleet/clusters":
			_, _ = w.Write([]byte(`{"fleetClusters":{"items":[{"metadata":{},"k8s":"v1.31.2","kuberik":"0.10.0","nodes":4}]}}`))
		case "/api/events/stream":
			if r.Header.Get(fanoutHeader) == "" {
				t.Errorf("spoke /api/events/stream called without %s header", fanoutHeader)
			}
			w.Header().Set("Content-Type", "text/event-stream")
			w.WriteHeader(http.StatusOK)
			flusher, _ := w.(http.Flusher)
			_, _ = fmt.Fprint(w, "event: changes\ndata: [{\"kind\":\"Rollout\",\"namespace\":\"sandbox\",\"name\":\"opencode-sandbox-cluster\",\"cluster\":\"opencode-dark-dev\",\"op\":\"update\"}]\n\n")
			if flusher != nil {
				flusher.Flush()
			}
			<-r.Context().Done()
		default:
			http.NotFound(w, r)
		}
	}))
	defer spoke.Close()

	// Include self URL alongside the static spoke to verify self-exclusion end-to-end.
	t.Setenv("SPOKE_URLS", " https://kuberik.caffeinelabs.io/ , "+spoke.URL+"/ ")

	// Hub has a local rollout and NO Environment CRs at all.
	withHCReadClient(t, nil, deliveryRollout("hub-ns", "hub-app", "prod"))
	handler := ClusterPathRewriteHandler(setupRouter())

	// 1. Cold proxy via /api/clusters/<cluster>/* (before any list call warmed registry).
	{
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/clusters/opencode-dark-dev/rollouts", nil))
		if w.Code != http.StatusOK {
			t.Fatalf("path-form proxy status = %d, want 200 (body: %s)", w.Code, w.Body.String())
		}
		if !strings.Contains(w.Body.String(), "opencode-sandbox-cluster") {
			t.Fatalf("path-form proxy missing spoke rollout: %s", w.Body.String())
		}
	}

	// 2. Proxy via legacy ?cluster=<name> query parameter (after clearing registry to verify on-demand discovery).
	{
		registry.put(nil)
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/rollouts?cluster=opencode-dark-dev", nil))
		if w.Code != http.StatusOK {
			t.Fatalf("query-form proxy status = %d, want 200 (body: %s)", w.Code, w.Body.String())
		}
		if !strings.Contains(w.Body.String(), "opencode-sandbox-cluster") {
			t.Fatalf("query-form proxy missing spoke rollout: %s", w.Body.String())
		}
		mu.Lock()
		gotProxied := len(proxiedPaths)
		mu.Unlock()
		if gotProxied != 2 {
			t.Fatalf("expected 2 direct proxy calls to spoke /api/rollouts, got %d", gotProxied)
		}
	}

	// 3. GET /api/clusters returns hub + static spoke.
	{
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/clusters", nil))
		if w.Code != http.StatusOK {
			t.Fatalf("/api/clusters status = %d: %s", w.Code, w.Body.String())
		}
		var resp struct {
			Clusters []ClusterInfo `json:"clusters"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
			t.Fatalf("unmarshal /api/clusters: %v", err)
		}
		if len(resp.Clusters) != 2 || resp.Clusters[0].Name != "prod" || resp.Clusters[1].Name != "opencode-dark-dev" {
			t.Fatalf("/api/clusters = %+v, want [prod, opencode-dark-dev]", resp.Clusters)
		}
	}

	// 4. GET /api/rollouts fans out to static spoke and merges rollouts.
	{
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/rollouts", nil))
		if w.Code != http.StatusOK {
			t.Fatalf("/api/rollouts status = %d: %s", w.Code, w.Body.String())
		}
		body := w.Body.String()
		if !strings.Contains(body, "hub-app") || !strings.Contains(body, "opencode-sandbox-cluster") {
			t.Fatalf("/api/rollouts missing merged rollouts: %s", body)
		}
	}

	// 5. GET /api/health-checks fans out to static spoke and merges health checks.
	{
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/health-checks", nil))
		if w.Code != http.StatusOK {
			t.Fatalf("/api/health-checks status = %d: %s", w.Code, w.Body.String())
		}
		if !strings.Contains(w.Body.String(), "hc-dark") {
			t.Fatalf("/api/health-checks missing spoke check: %s", w.Body.String())
		}
	}

	// 6. GET /api/fleet/clusters fans out to static spoke and returns its facts.
	{
		code, fleet, raw := getFleet(t, nil)
		if code != http.StatusOK {
			t.Fatalf("/api/fleet/clusters status = %d: %s", code, raw)
		}
		if len(fleet.Clusters) != 2 || fleet.Clusters[0].Name != "prod" || fleet.Clusters[1].Name != "opencode-dark-dev" {
			t.Fatalf("/api/fleet/clusters = %+v, want [prod, opencode-dark-dev]", fleet.Clusters)
		}
		if fleet.Clusters[1].K8s != "v1.31.2" {
			t.Fatalf("spoke fleet k8s = %q, want v1.31.2", fleet.Clusters[1].K8s)
		}
	}

	// 7. GET /api/events/stream subscribes to static spoke and relays its events.
	{
		hubSrv := httptest.NewServer(handler)
		defer hubSrv.Close()

		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, hubSrv.URL+"/api/events/stream", nil)
		if err != nil {
			t.Fatalf("new stream request: %v", err)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatalf("stream connect: %v", err)
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			t.Fatalf("stream status = %d, want 200", resp.StatusCode)
		}

		scanner := bufio.NewScanner(resp.Body)
		var sawSpokeCluster, sawSpokeEvent bool
		for scanner.Scan() {
			line := scanner.Text()
			if strings.Contains(line, `"opencode-dark-dev":true`) {
				sawSpokeCluster = true
			}
			if strings.Contains(line, `"opencode-sandbox-cluster"`) {
				sawSpokeEvent = true
			}
			if sawSpokeCluster && sawSpokeEvent {
				cancel()
				break
			}
		}
		if !sawSpokeCluster || !sawSpokeEvent {
			t.Fatalf("events/stream missing static spoke data (sawSpokeCluster=%v, sawSpokeEvent=%v)", sawSpokeCluster, sawSpokeEvent)
		}
	}

	// 8. A fan-out leg (X-Kuberik-Fanout: 1) must not fan out to SPOKE_URLS.
	{
		var spokeCalls atomic.Int32
		loopSpoke := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			spokeCalls.Add(1)
			w.WriteHeader(http.StatusOK)
		}))
		defer loopSpoke.Close()
		t.Setenv("SPOKE_URLS", loopSpoke.URL)

		for _, path := range []string{"/api/rollouts", "/api/health-checks", "/api/fleet/clusters"} {
			req := httptest.NewRequest(http.MethodGet, path, nil)
			req.Header.Set(fanoutHeader, "1")
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, req)
			if w.Code != http.StatusOK {
				t.Fatalf("leg %s status = %d: %s", path, w.Code, w.Body.String())
			}
		}
		if got := spokeCalls.Load(); got != 0 {
			t.Fatalf("fan-out legs contacted static spoke %d times, want 0", got)
		}
	}
}

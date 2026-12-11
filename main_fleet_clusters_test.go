package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/kuberik/rollout-dashboard/pkg/kubernetes"
)

type fleetBody struct {
	Clusters []fleetClusterOut `json:"clusters"`
}

func getFleet(t *testing.T, hdr map[string]string) (int, fleetBody, string) {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, "/api/fleet/clusters", nil)
	for k, v := range hdr {
		req.Header.Set(k, v)
	}
	w := httptest.NewRecorder()
	ClusterPathRewriteHandler(setupRouter()).ServeHTTP(w, req)
	var b fleetBody
	if w.Code == http.StatusOK {
		if err := json.Unmarshal(w.Body.Bytes(), &b); err != nil {
			t.Fatalf("unmarshal: %v (%s)", err, w.Body.String())
		}
	}
	return w.Code, b, w.Body.String()
}

func fleetIsolation(t *testing.T) {
	t.Helper()
	hcIsolation(t)
	localFleetFacts = &factsCache{}
	prev := spokeFleetCache
	spokeFleetCache = newSWRCache[map[string]json.RawMessage](spokeDataTTL, 2*time.Second, 4*time.Second)
	t.Cleanup(func() { waitForFanoutBackground(); spokeFleetCache = prev; localFleetFacts = &factsCache{} })
}

// The fake client has no clientset (no discovery, no nodes): those facts are
// omitted and named in unavailable, the rest of the answer stands.
func TestFleetClusters_DegradesWhenNodesAndDiscoveryAreUnreadable(t *testing.T) {
	fleetIsolation(t)
	withHCReadClient(t, nil, deliveryRollout("app-dev", "web", "dev"))
	code, b, raw := getFleet(t, nil)
	if code != http.StatusOK {
		t.Fatalf("status %d: %s", code, raw)
	}
	if len(b.Clusters) != 1 || b.Clusters[0].Name != "hub1" {
		t.Fatalf("clusters = %+v, want just hub1", b.Clusters)
	}
	c := b.Clusters[0]
	if c.K8s != "" || c.Nodes != nil || c.Region != "" {
		t.Fatalf("invented facts: %+v", c)
	}
	if c.FluxSuspended == nil || *c.FluxSuspended {
		t.Fatalf("fluxSuspended = %v, want false (readable, none suspended)", c.FluxSuspended)
	}
	want := map[string]bool{"k8s": true, "nodes": true, "kuberik": true, "flux": true}
	for _, u := range c.Unavailable {
		delete(want, u)
	}
	if len(want) != 0 {
		t.Fatalf("unavailable = %v, missing %v", c.Unavailable, want)
	}
	if c.LastContact == "" {
		t.Fatalf("lastContact empty though the Kustomization read answered")
	}
}

func TestFleetClusters_HiddenFromACallerWhoSeesNothing(t *testing.T) {
	fleetIsolation(t)
	withHCReadClient(t, nil, deliveryRollout("team-a", "web", "dev"))
	t.Cleanup(kubernetes.SetListRolloutsPermissionCheckForTest(func(_ *gin.Context, _ string) (bool, error) { return false, nil }))
	withSignIn(t)
	code, b, raw := getFleet(t, map[string]string{"Authorization": "Bearer tok-none"})
	if code != http.StatusOK {
		t.Fatalf("status %d: %s", code, raw)
	}
	if len(b.Clusters) != 0 {
		t.Fatalf("clusters = %+v, want none", b.Clusters)
	}
}

func TestFleetClusters_CachesForAMinute(t *testing.T) {
	fc := &factsCache{}
	n := 0
	read := func() kubernetes.FleetFacts { n++; return kubernetes.FleetFacts{K8s: "v1"} }
	t0 := time.Now()
	fc.get(t0, read)
	fc.get(t0.Add(59*time.Second), read)
	if n != 1 {
		t.Fatalf("reads within TTL = %d, want 1", n)
	}
	fc.get(t0.Add(61*time.Second), read)
	if n != 2 {
		t.Fatalf("reads after TTL = %d, want 2", n)
	}
}

func TestFleetClustersFromMerged_LatestOnlyForSemver(t *testing.T) {
	item := func(name, ver string) string {
		return `{"metadata":{"annotations":{"` + sourceClusterAnnotation + `":"` + name + `"}},"kuberik":"` + ver + `"}`
	}
	semver := fleetClustersFromMerged(json.RawMessage(`{"items":[` + item("hub", "0.10.0") + `,` + item("spoke-b", "0.9.2") + `,` + item("spoke-a", "0.10.0") + `]}`))
	if len(semver) != 3 || semver[0].Name != "hub" || semver[1].Name != "spoke-a" || semver[2].Name != "spoke-b" {
		t.Fatalf("order = %+v", semver)
	}
	for _, c := range semver {
		if c.KuberikLatest != "0.10.0" {
			t.Fatalf("%s latest = %q, want 0.10.0", c.Name, c.KuberikLatest)
		}
	}
	hashes := fleetClustersFromMerged(json.RawMessage(`{"items":[` + item("hub", "37630ea-1795783129") + `]}`))
	if hashes[0].KuberikLatest != "" {
		t.Fatalf("latest %q invented from a non-version tag", hashes[0].KuberikLatest)
	}
}

// pathSpoke answers /api/cluster and one data path like a spoke dashboard.
func pathSpoke(t *testing.T, name, path, body string) *httptest.Server {
	t.Helper()
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/cluster":
			_, _ = w.Write([]byte(`{"name":"` + name + `"}`))
		case path:
			if r.Header.Get(fanoutHeader) == "" {
				t.Errorf("hub called %s without the fan-out header", path)
			}
			_, _ = w.Write([]byte(body))
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(s.Close)
	return s
}

// The hub lists itself first, then each answering spoke under its own name;
// a dead spoke is in clusterErrors, not in clusters.
func TestFleetClusters_HubMergesSpokes(t *testing.T) {
	fleetIsolation(t)
	spoke := pathSpoke(t, "dev", "/api/fleet/clusters", `{"fleetClusters":{"items":[{"metadata":{},"k8s":"v1.30.1","kuberik":"0.9.2","nodes":3,"fluxSuspended":true}]}}`)
	dead := deadSpokeURL(t)
	withHCReadClient(t, nil, deliveryRollout("web-prod", "web", "prod"), envObj("web-prod", "https://kuberik.hub1.example", spoke.URL, dead))
	code, b, raw := getFleet(t, nil)
	if code != http.StatusOK {
		t.Fatalf("status %d: %s", code, raw)
	}
	if len(b.Clusters) != 2 || b.Clusters[0].Name != "hub1" || b.Clusters[1].Name != "dev" {
		t.Fatalf("clusters = %+v", b.Clusters)
	}
	d := b.Clusters[1]
	if d.K8s != "v1.30.1" || d.Nodes == nil || *d.Nodes != 3 || d.FluxSuspended == nil || !*d.FluxSuspended {
		t.Fatalf("spoke facts = %+v", d)
	}
	var full struct {
		ClusterErrors []ClusterError `json:"clusterErrors"`
	}
	_ = json.Unmarshal([]byte(raw), &full)
	if len(full.ClusterErrors) != 1 || full.ClusterErrors[0].URL != dead {
		t.Fatalf("clusterErrors = %+v, want the dead spoke", full.ClusterErrors)
	}
}

// Delivery events from a spoke are counted with the hub's, and the spoke's
// truncated history narrows the window.
func TestDeliveryStats_HubMergesSpokeEvents(t *testing.T) {
	hcIsolation(t)
	prev := spokeDeliveryCache
	spokeDeliveryCache = newSWRCache[map[string]json.RawMessage](spokeDataTTL, 2*time.Second, 4*time.Second)
	t.Cleanup(func() { waitForFanoutBackground(); spokeDeliveryCache = prev })
	now := time.Now()
	covered := now.Add(-3 * time.Hour).UnixMilli()
	body := fmt.Sprintf(`{"deliveryEvents":{"items":[
		{"metadata":{},"t":%d,"env":"dev"},{"metadata":{},"t":%d,"env":"dev","failed":true},
		{"metadata":{},"coverage":{"fromMs":%d,"envs":["dev"]}}]}}`, now.Add(-time.Hour).UnixMilli(), now.Add(-2*time.Hour).UnixMilli(), covered)
	spoke := pathSpoke(t, "dev", "/api/stats/delivery", body)
	withHCReadClient(t, nil, deliveryRollout("web-prod", "web", "prod", histEntry(time.Hour, "Succeeded", "Automatic", 0)), envObj("web-prod", "https://kuberik.hub1.example", spoke.URL))
	code, st, _, raw := getDelivery(t, "/api/stats/delivery?days=7", nil)
	if code != http.StatusOK {
		t.Fatalf("status %d: %s", code, raw)
	}
	if got := deliveryDeploys(st); got != 3 {
		t.Fatalf("deploys = %d, want 3 (1 hub + 2 spoke)", got)
	}
	if len(st.Envs) != 2 || st.Envs[0] != "dev" || st.Envs[1] != "prod" {
		t.Fatalf("envs = %v", st.Envs)
	}
	from, _ := time.Parse(time.RFC3339, st.From)
	if now.Sub(from) > 4*time.Hour {
		t.Fatalf("from %s not narrowed to the spoke's coverage", st.From)
	}
}

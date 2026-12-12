package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	rolloutv1alpha1 "github.com/kuberik/rollout-controller/api/v1alpha1"
	"github.com/kuberik/rollout-dashboard/pkg/delivery"
	"github.com/kuberik/rollout-dashboard/pkg/kubernetes"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"sigs.k8s.io/controller-runtime/pkg/client"
)

func histEntry(ago time.Duration, bake string, kind rolloutv1alpha1.DeployKind, bakeEnd time.Duration) rolloutv1alpha1.DeploymentHistoryEntry {
	ts := time.Now().Add(-ago)
	h := rolloutv1alpha1.DeploymentHistoryEntry{
		Version:    rolloutv1alpha1.VersionInfo{Tag: "v1"},
		Timestamp:  metav1.NewTime(ts),
		BakeStatus: &bake,
		DeployKind: kind,
	}
	if bakeEnd > 0 {
		end := metav1.NewTime(ts.Add(bakeEnd))
		h.BakeEndTime = &end
	}
	return h
}

func deliveryRollout(ns, name, env string, hist ...rolloutv1alpha1.DeploymentHistoryEntry) *rolloutv1alpha1.Rollout {
	r := rolloutObj(ns, name)
	r.Labels = map[string]string{"environment": env}
	r.Status.History = hist
	return r
}

func getDelivery(t *testing.T, path string, hdr map[string]string) (int, delivery.Stats, map[string]json.RawMessage, string) {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, path, nil)
	for k, v := range hdr {
		req.Header.Set(k, v)
	}
	w := httptest.NewRecorder()
	ClusterPathRewriteHandler(setupRouter()).ServeHTTP(w, req)
	var st delivery.Stats
	var raw map[string]json.RawMessage
	if w.Code == http.StatusOK {
		if err := json.Unmarshal(w.Body.Bytes(), &st); err != nil {
			t.Fatalf("unmarshal: %v (%s)", err, w.Body.String())
		}
		_ = json.Unmarshal(w.Body.Bytes(), &raw)
	}
	return w.Code, st, raw, w.Body.String()
}

func deliveryDeploys(st delivery.Stats) int {
	n := 0
	for _, d := range st.Days {
		n += d.Deploys
	}
	return n
}

func TestDeliveryStats_CountsPerEnvDayAndSlot(t *testing.T) {
	hcIsolation(t)
	objs := []client.Object{
		deliveryRollout("app-dev", "web", "dev",
			histEntry(1*time.Hour, "Succeeded", "Automatic", 20*time.Minute),
			histEntry(2*time.Hour, "Failed", "Automatic", 0),
			histEntry(3*time.Hour, "Succeeded", "Automatic", 0)),
		deliveryRollout("app-prod-eu-west", "web", "prod-eu-west",
			histEntry(4*time.Hour, "Succeeded", "AutoRollback", 0)),
		// outside a 2-day window
		deliveryRollout("app-staging", "web", "staging", histEntry(10*24*time.Hour, "Succeeded", "Automatic", 0)),
	}
	withHCReadClient(t, nil, objs...)
	code, st, raw, body := getDelivery(t, "/api/stats/delivery?days=2", nil)
	if code != http.StatusOK {
		t.Fatalf("status %d: %s", code, body)
	}
	if len(st.Days) != 2 || len(st.Slots) != 8 {
		t.Fatalf("days=%d slots=%d, want 2 and 8", len(st.Days), len(st.Slots))
	}
	if got := deliveryDeploys(st); got != 4 {
		t.Fatalf("deploys in window = %d, want 4 (the 10-day-old entry is outside)", got)
	}
	slots := 0
	failed, rolled := 0, 0
	for _, s := range st.Slots {
		slots += s.Deploys
		failed += s.Failed
		rolled += s.RolledBack
	}
	if slots != 4 || failed != 1 || rolled != 1 {
		t.Fatalf("slots deploys=%d failed=%d rolledBack=%d, want 4/1/1", slots, failed, rolled)
	}
	// prod-eu-west folds into prod; the staging rollout has no entry in window but its tier is still listed
	if want := []string{"dev", "staging", "prod"}; len(st.Envs) != 3 || st.Envs[0] != want[0] || st.Envs[1] != want[1] || st.Envs[2] != want[2] {
		t.Fatalf("envs = %v, want %v", st.Envs, want)
	}
	today := st.Days[len(st.Days)-1]
	yday := st.Days[0]
	if today.ByEnv["dev"].Deploys+yday.ByEnv["dev"].Deploys != 3 {
		t.Fatalf("dev deploys = %+v / %+v", today.ByEnv["dev"], yday.ByEnv["dev"])
	}
	// the failed entry (2h ago) is fixed by the Succeeded one 1h ago: recovered in ~60m
	var rec *float64
	for _, d := range st.Days {
		if d.RecoverMinutes != nil {
			rec = d.RecoverMinutes
		}
	}
	if rec == nil || *rec < 59 || *rec > 61 {
		t.Fatalf("recoverMinutes = %v, want ~60", rec)
	}
	// lead time is never served without GitHub data
	for _, d := range st.Days {
		if d.LeadMinutes != nil {
			t.Fatalf("leadMinutes %v served without GitHub data", *d.LeadMinutes)
		}
	}
	var days []map[string]json.RawMessage
	_ = json.Unmarshal(raw["days"], &days)
	if _, has := days[0]["leadMinutes"]; has {
		t.Fatalf("leadMinutes key present, want omitted")
	}
	if _, err := time.Parse(time.RFC3339, st.From); err != nil {
		t.Fatalf("from %q: %v", st.From, err)
	}
}

// A rollout whose history was cut by versionHistoryLimit only covers the
// window from its oldest kept entry: from moves up to it.
func TestDeliveryStats_PartialHistoryShrinksWindow(t *testing.T) {
	hcIsolation(t)
	limit := int32(2)
	r := deliveryRollout("app-dev", "web", "dev",
		histEntry(1*time.Hour, "Succeeded", "Automatic", 0),
		histEntry(5*time.Hour, "Succeeded", "Automatic", 0))
	r.Spec.VersionHistoryLimit = &limit
	withHCReadClient(t, nil, r)
	code, st, _, body := getDelivery(t, "/api/stats/delivery?days=7", nil)
	if code != http.StatusOK {
		t.Fatalf("status %d: %s", code, body)
	}
	from, _ := time.Parse(time.RFC3339, st.From)
	to, _ := time.Parse(time.RFC3339, st.To)
	if span := to.Sub(from); span < 4*time.Hour || span > 6*time.Hour {
		t.Fatalf("window %s .. %s = %s, want ~5h", st.From, st.To, span)
	}
}

func TestDeliveryStats_UntruncatedHistoryCoversTheWindow(t *testing.T) {
	hcIsolation(t)
	withHCReadClient(t, nil, deliveryRollout("app-dev", "web", "dev", histEntry(time.Hour, "Succeeded", "Automatic", 0)))
	_, st, _, _ := getDelivery(t, "/api/stats/delivery?days=7", nil)
	from, _ := time.Parse(time.RFC3339, st.From)
	to, _ := time.Parse(time.RFC3339, st.To)
	if to.Sub(from) < 6*24*time.Hour {
		t.Fatalf("window %s .. %s shorter than 6 days with untruncated history", st.From, st.To)
	}
}

func TestDeliveryStats_Visibility(t *testing.T) {
	objs := []client.Object{
		deliveryRollout("team-a", "web", "dev", histEntry(time.Hour, "Succeeded", "Automatic", 0)),
		deliveryRollout("team-b", "web", "dev", histEntry(time.Hour, "Succeeded", "Automatic", 0), histEntry(2*time.Hour, "Failed", "Automatic", 0)),
	}
	cases := []struct {
		name    string
		token   string
		allowed map[string]bool
		want    int
	}{
		{"no token sees all", "", nil, 3},
		{"token limited to team-a", "tok-a", map[string]bool{"team-a": true}, 1},
		{"token that sees nothing", "tok-none", map[string]bool{}, 0},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			hcIsolation(t)
			withHCReadClient(t, nil, objs...)
			t.Cleanup(kubernetes.SetListRolloutsPermissionCheckForTest(func(_ *gin.Context, ns string) (bool, error) { return tc.allowed[ns], nil }))
			hdr := map[string]string{}
			if tc.token != "" {
				withSignIn(t)
				hdr["Authorization"] = "Bearer " + tc.token
			}
			code, st, _, body := getDelivery(t, "/api/stats/delivery?days=3", hdr)
			if code != http.StatusOK {
				t.Fatalf("status %d: %s", code, body)
			}
			if got := deliveryDeploys(st); got != tc.want {
				t.Fatalf("deploys = %d, want %d", got, tc.want)
			}
		})
	}
}

func TestDeliveryStats_BadDays(t *testing.T) {
	hcIsolation(t)
	withHCReadClient(t, nil)
	for _, q := range []string{"days=0", "days=abc", "days=-3"} {
		if code, _, _, _ := getDelivery(t, "/api/stats/delivery?"+q, nil); code != http.StatusBadRequest {
			t.Fatalf("%s: status %d, want 400", q, code)
		}
	}
	if code, st, _, _ := getDelivery(t, "/api/stats/delivery?days=500", nil); code != http.StatusOK || len(st.Days) != 60 {
		t.Fatalf("days=500: status %d days %d, want 200 and 60", code, len(st.Days))
	}
}

func TestDeliveryCompute_SlotsAlignToUTC(t *testing.T) {
	now := time.Date(2026, 12, 5, 14, 0, 0, 0, time.UTC)
	ev := []delivery.Event{{T: time.Date(2026, 12, 5, 12, 30, 0, 0, time.UTC), Env: "prod"}, {T: time.Date(2026, 12, 5, 11, 59, 0, 0, time.UTC), Env: "prod"}}
	st := delivery.Compute(ev, []string{"prod"}, time.Time{}, now, 1)
	if len(st.Slots) != 4 || st.Slots[2].Deploys != 1 || st.Slots[1].Deploys != 1 {
		t.Fatalf("slots %+v", st.Slots)
	}
	if st.Slots[2].StartMs != time.Date(2026, 12, 5, 12, 0, 0, 0, time.UTC).UnixMilli() {
		t.Fatalf("slot 2 starts %d", st.Slots[2].StartMs)
	}
}

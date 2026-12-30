package kubernetes

import (
	"encoding/json"
	"os"
	"testing"
	"time"

	rolloutv1alpha1 "github.com/kuberik/rollout-controller/api/v1alpha1"
	"github.com/kuberik/rollout-controller/pkg/bake"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

// The dashboard mirrors pkg/bake.Evaluate in TypeScript (frontend/src/lib/view-models/bake-evaluate.ts).
// Both read ONE fixture, so the two cannot drift: this test runs the controller's own Evaluate and
// Length over the cases the TS suite runs its mirror over.
const bakeCasesFile = "../../frontend/src/lib/view-models/testdata/bake-cases.json"

type bakeCases struct {
	Evaluate []struct {
		Name   string `json:"name"`
		Status struct {
			Status            string `json:"status"`
			LastChangeTime    *int64 `json:"lastChangeTime"`
			HealthySince      *int64 `json:"healthySince"`
			LastEvaluatedTime *int64 `json:"lastEvaluatedTime"`
			LastErrorTime     *int64 `json:"lastErrorTime"`
			ObservedCount     *int32 `json:"observedCount"`
			ObservedFilledAt  *int64 `json:"observedFilledAt"`
			Message           string `json:"message"`
			ObservedRollouts  []struct {
				Namespace    string `json:"namespace"`
				Name         string `json:"name"`
				DeploymentID int64  `json:"deploymentId"`
				Attempt      int64  `json:"attempt"`
			} `json:"observedRollouts"`
		} `json:"status"`
		Reader *struct {
			Namespace    string `json:"namespace"`
			Name         string `json:"name"`
			DeploymentID int64  `json:"deploymentId"`
			Attempt      int64  `json:"attempt"`
		} `json:"reader"`
		Spec     *bakeSpecMs `json:"spec"`
		Percent  *int32      `json:"percent"`
		CutoffMs int64       `json:"cutoffMs"`
		NowMs    int64       `json:"nowMs"`
		Want     struct {
			Baked         bool   `json:"baked"`
			Failed        bool   `json:"failed"`
			NotApplicable bool   `json:"notApplicable"`
			Reason        string `json:"reason"`
			RemainingMs   int64  `json:"remainingMs"`
			LengthMs      int64  `json:"lengthMs"`
		} `json:"want"`
	} `json:"evaluate"`
	Length []struct {
		Name    string      `json:"name"`
		Spec    *bakeSpecMs `json:"spec"`
		Percent *int32      `json:"percent"`
		WantMs  int64       `json:"wantMs"`
	} `json:"length"`
}

type bakeSpecMs struct {
	Time    *int64 `json:"time"`
	MinTime *int64 `json:"minTime"`
	Timeout *int64 `json:"timeout"`
}

var bakeT0 = time.Date(2026, 12, 22, 12, 0, 0, 0, time.UTC)

func msAt(v int64) time.Time { return bakeT0.Add(time.Duration(v) * time.Millisecond) }
func msTime(v *int64) *metav1.Time {
	if v == nil {
		return nil
	}
	t := metav1.NewTime(msAt(*v))
	return &t
}
func msDur(v *int64) *metav1.Duration {
	if v == nil {
		return nil
	}
	return &metav1.Duration{Duration: time.Duration(*v) * time.Millisecond}
}
func (s *bakeSpecMs) spec() *rolloutv1alpha1.BakeSpec {
	if s == nil {
		return nil
	}
	return &rolloutv1alpha1.BakeSpec{Time: msDur(s.Time), MinTime: msDur(s.MinTime), Timeout: msDur(s.Timeout)}
}

func loadBakeCases(t *testing.T) bakeCases {
	t.Helper()
	b, err := os.ReadFile(bakeCasesFile)
	if err != nil {
		t.Fatal(err)
	}
	var c bakeCases
	if err := json.Unmarshal(b, &c); err != nil {
		t.Fatal(err)
	}
	if len(c.Evaluate) == 0 || len(c.Length) == 0 {
		t.Fatal("empty fixture")
	}
	return c
}

func TestBakeCasesFixtureMatchesEvaluate(t *testing.T) {
	for _, c := range loadBakeCases(t).Evaluate {
		t.Run(c.Name, func(t *testing.T) {
			st := rolloutv1alpha1.HealthCheckStatus{
				Status:            rolloutv1alpha1.HealthStatus(c.Status.Status),
				LastChangeTime:    msTime(c.Status.LastChangeTime),
				HealthySince:      msTime(c.Status.HealthySince),
				LastEvaluatedTime: msTime(c.Status.LastEvaluatedTime),
				LastErrorTime:     msTime(c.Status.LastErrorTime),
			}
			if c.Status.ObservedCount != nil {
				st.Observed = &rolloutv1alpha1.HealthCheckObserved{Count: *c.Status.ObservedCount, FilledAt: msTime(c.Status.ObservedFilledAt)}
			}
			if c.Status.Message != "" {
				st.Message = &c.Status.Message
			}
			for _, e := range c.Status.ObservedRollouts {
				st.ObservedRollouts = append(st.ObservedRollouts, rolloutv1alpha1.ObservedRollout{Namespace: e.Namespace, Name: e.Name, DeploymentID: e.DeploymentID, Attempt: e.Attempt})
			}
			var reader *bake.Reader
			if c.Reader != nil {
				reader = &bake.Reader{Namespace: c.Reader.Namespace, Name: c.Reader.Name, DeploymentID: c.Reader.DeploymentID, Attempt: c.Reader.Attempt}
			}
			got := bake.EvaluateFor(st, c.Spec.spec(), msAt(c.CutoffMs), reader, c.Percent, msAt(c.NowMs))
			w := c.Want
			if got.Baked != w.Baked || got.Failed != w.Failed || got.NotApplicable != w.NotApplicable || got.Reason != w.Reason ||
				got.Remaining != time.Duration(w.RemainingMs)*time.Millisecond ||
				(w.LengthMs != 0 && got.Length != time.Duration(w.LengthMs)*time.Millisecond) {
				t.Fatalf("got %+v, fixture says %+v", got, w)
			}
		})
	}
}

func TestBakeCasesFixtureMatchesLength(t *testing.T) {
	for _, c := range loadBakeCases(t).Length {
		if got := bake.Length(c.Spec.spec(), c.Percent); got != time.Duration(c.WantMs)*time.Millisecond {
			t.Errorf("%s: %v, want %dms", c.Name, got, c.WantMs)
		}
	}
}

// The health history, spec.bake, spec.sourceRef, spec.patches.bakePercent and history[].attempt reach the
// frontend untouched: the API embeds the controller's types whole.
func TestHealthCheckAndRolloutJSONCarryBakeFields(t *testing.T) {
	since := metav1.NewTime(bakeT0)
	hc := rolloutv1alpha1.HealthCheck{
		Spec: rolloutv1alpha1.HealthCheckSpec{
			SourceRef: &rolloutv1alpha1.HealthCheckSourceRef{APIVersion: "kuberik.com/v1alpha1", Kind: "ResourceHealthCheck", Name: "pods"},
			Bake:      &rolloutv1alpha1.BakeSpec{Time: &metav1.Duration{Duration: 10 * time.Minute}},
		},
		Status: rolloutv1alpha1.HealthCheckStatus{
			HealthySince: &since, LastEvaluatedTime: &since,
			Observed: &rolloutv1alpha1.HealthCheckObserved{Hash: "h", Count: 1, Since: since},
		},
	}
	pct := int32(25)
	ro := rolloutv1alpha1.Rollout{
		Spec: rolloutv1alpha1.RolloutSpec{Patches: &rolloutv1alpha1.PatchRollout{BakePercent: &pct}},
		Status: rolloutv1alpha1.RolloutStatus{History: []rolloutv1alpha1.DeploymentHistoryEntry{{
			Attempt: 3, Version: rolloutv1alpha1.VersionInfo{Patches: "1.2.0"},
		}}},
	}
	for name, v := range map[string]any{"healthcheck": hc, "rollout": ro} {
		b, err := json.Marshal(v)
		if err != nil {
			t.Fatal(err)
		}
		var raw map[string]any
		if err := json.Unmarshal(b, &raw); err != nil {
			t.Fatal(err)
		}
		switch name {
		case "healthcheck":
			st := raw["status"].(map[string]any)
			for _, k := range []string{"healthySince", "observed", "lastEvaluatedTime"} {
				if st[k] == nil {
					t.Errorf("status.%s dropped", k)
				}
			}
			sp := raw["spec"].(map[string]any)
			if sp["bake"] == nil || sp["sourceRef"] == nil {
				t.Errorf("spec lost bake or sourceRef: %v", sp)
			}
		case "rollout":
			if raw["spec"].(map[string]any)["patches"].(map[string]any)["bakePercent"] != float64(25) {
				t.Error("spec.patches.bakePercent dropped")
			}
			h := raw["status"].(map[string]any)["history"].([]any)[0].(map[string]any)
			if h["attempt"] != float64(3) || h["version"].(map[string]any)["patches"] != "1.2.0" {
				t.Errorf("history entry lost attempt or version.patches: %v", h)
			}
		}
	}
}

package kubernetes

import (
	"encoding/json"
	"testing"

	rolloutv1alpha1 "github.com/kuberik/rollout-controller/api/v1alpha1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

// Rollout metadata.labels must reach the dashboard in the list JSON: the
// frontend groups and filters rollouts by them (every key, tool-written ones too).
func TestRolloutListWithGateKinds_KeepsMetadataLabels(t *testing.T) {
	want := map[string]string{"team": "payments", "tier": "backend", "app.kubernetes.io/managed-by": "Helm"}
	list := &rolloutv1alpha1.RolloutList{Items: []rolloutv1alpha1.Rollout{{
		ObjectMeta: metav1.ObjectMeta{Namespace: "ns", Name: "app", Labels: want},
	}}}
	b, err := json.Marshal(RolloutListWithGateKinds{RolloutList: list, Kinds: NewGateKindIndex(nil)})
	if err != nil {
		t.Fatal(err)
	}
	var out struct {
		Items []struct {
			Metadata struct {
				Labels map[string]string `json:"labels"`
			} `json:"metadata"`
		} `json:"items"`
	}
	if err := json.Unmarshal(b, &out); err != nil {
		t.Fatal(err)
	}
	got := out.Items[0].Metadata.Labels
	if len(got) != len(want) {
		t.Fatalf("labels = %v, want %v", got, want)
	}
	for k, v := range want {
		if got[k] != v {
			t.Errorf("label %s = %q, want %q", k, got[k], v)
		}
	}
}

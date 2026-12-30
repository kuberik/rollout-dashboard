package main

import (
	"context"
	"encoding/json"
	"sort"

	rolloutv1alpha1 "github.com/kuberik/rollout-controller/api/v1alpha1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

// healthCheckLookup reads the HealthChecks a selector names in a namespace
// (`(*kubernetes.Client).GetHealthChecksBySelector`).
type healthCheckLookup func(ctx context.Context, namespace string, selector *rolloutv1alpha1.HealthCheckSelectorConfig) ([]rolloutv1alpha1.HealthCheck, error)

// stepHealthChecksFor resolves the `stepSelector` query values of
// GET /rollouts/:ns/:name/health-checks: each is a JSON LabelSelector (the page asks for
// the checks generated for the RolloutStepChecks of its Kruise Rollouts). The union of the
// HealthChecks they select in the Rollout's namespace is returned, sorted by name.
// An unparsable or empty selector selects nothing. A failed read is returned, never answered as
// "no step checks".
func stepHealthChecksFor(ctx context.Context, lookup healthCheckLookup, namespace string, selectors []string) ([]rolloutv1alpha1.HealthCheck, error) {
	seen := map[string]bool{}
	out := []rolloutv1alpha1.HealthCheck{}
	for _, raw := range selectors {
		var ls metav1.LabelSelector
		if err := json.Unmarshal([]byte(raw), &ls); err != nil || (len(ls.MatchLabels) == 0 && len(ls.MatchExpressions) == 0) {
			continue
		}
		hcs, err := lookup(ctx, namespace, &rolloutv1alpha1.HealthCheckSelectorConfig{Selector: &ls})
		if err != nil {
			return nil, err
		}
		for _, hc := range hcs {
			if k := hc.Namespace + "/" + hc.Name; !seen[k] {
				seen[k] = true
				out = append(out, hc)
			}
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out, nil
}

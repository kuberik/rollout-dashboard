package main

import (
	"context"
	"errors"
	"testing"

	rolloutv1alpha1 "github.com/kuberik/rollout-controller/api/v1alpha1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

func hcNamed(ns, name string) rolloutv1alpha1.HealthCheck {
	return rolloutv1alpha1.HealthCheck{ObjectMeta: metav1.ObjectMeta{Namespace: ns, Name: name}}
}

// An unparsable or empty step selector selects nothing (and never reaches the cluster).
func TestStepHealthChecksForInvalidSelectors(t *testing.T) {
	got, err := stepHealthChecksFor(context.Background(), nil, "prod", []string{"{not json", "{}", ""})
	if err != nil {
		t.Fatal(err)
	}
	if got == nil || len(got) != 0 {
		t.Fatalf("want an empty, non-nil list, got %#v", got)
	}
}

// The union of what the selectors select, each check once, sorted by name.
func TestStepHealthChecksForUnionSortedOnce(t *testing.T) {
	lookup := func(_ context.Context, _ string, sel *rolloutv1alpha1.HealthCheckSelectorConfig) ([]rolloutv1alpha1.HealthCheck, error) {
		if sel.Selector.MatchLabels["set"] == "a" {
			return []rolloutv1alpha1.HealthCheck{hcNamed("prod", "pods"), hcNamed("prod", "alert")}, nil
		}
		return []rolloutv1alpha1.HealthCheck{hcNamed("prod", "pods"), hcNamed("prod", "kust")}, nil
	}
	got, err := stepHealthChecksFor(context.Background(), lookup, "prod", []string{`{"matchLabels":{"set":"a"}}`, `{"matchLabels":{"set":"b"}}`})
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, hc := range got {
		names = append(names, hc.Name)
	}
	if len(names) != 3 || names[0] != "alert" || names[1] != "kust" || names[2] != "pods" {
		t.Fatalf("want [alert kust pods], got %v", names)
	}
}

// A failed read is an error, not an empty list of step checks.
func TestStepHealthChecksForReturnsLookupError(t *testing.T) {
	boom := errors.New("apiserver unavailable")
	lookup := func(context.Context, string, *rolloutv1alpha1.HealthCheckSelectorConfig) ([]rolloutv1alpha1.HealthCheck, error) {
		return nil, boom
	}
	got, err := stepHealthChecksFor(context.Background(), lookup, "prod", []string{`{"matchLabels":{"set":"a"}}`})
	if !errors.Is(err, boom) {
		t.Fatalf("want the lookup error, got %v (checks %v)", err, got)
	}
}

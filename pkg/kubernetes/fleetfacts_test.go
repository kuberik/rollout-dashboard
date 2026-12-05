package kubernetes

import (
	"context"
	"errors"
	"testing"
	"time"

	kustomizev1 "github.com/fluxcd/kustomize-controller/api/v1"
	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/version"
	fakediscovery "k8s.io/client-go/discovery/fake"
	k8sfake "k8s.io/client-go/kubernetes/fake"
	k8stesting "k8s.io/client-go/testing"
	"sigs.k8s.io/controller-runtime/pkg/client"
)

func deployment(ns, name string, lbls map[string]string, image string) *appsv1.Deployment {
	d := &appsv1.Deployment{ObjectMeta: metav1.ObjectMeta{Namespace: ns, Name: name, Labels: lbls}}
	d.Spec.Template.Spec.Containers = []corev1.Container{{Name: "c", Image: image}}
	return d
}

func fleetTestClient(t *testing.T, cs *k8sfake.Clientset, objs ...client.Object) *Client {
	t.Helper()
	c, err := NewTestClient(objs...)
	if err != nil {
		t.Fatal(err)
	}
	if cs != nil {
		c.clientset = cs
	}
	return c
}

func TestReadFleetFacts_ReadsEverythingTheClusterCanSay(t *testing.T) {
	cs := k8sfake.NewSimpleClientset(
		&corev1.Node{ObjectMeta: metav1.ObjectMeta{Name: "n1", Labels: map[string]string{"topology.kubernetes.io/region": "eu-west-1"}}, Spec: corev1.NodeSpec{ProviderID: "aws:///eu-west-1a/i-1"}},
		&corev1.Node{ObjectMeta: metav1.ObjectMeta{Name: "n2"}},
	)
	cs.Discovery().(*fakediscovery.FakeDiscovery).FakedServerVersion = &version.Info{GitVersion: "v1.31.4"}
	c := fleetTestClient(t, cs,
		deployment("kuberik-system", "rollout-controller-controller-manager", map[string]string{"app.kubernetes.io/name": "rollout-controller"}, "ghcr.io/kuberik/rolloutcontroller:0.10.0@sha256:abc"),
		deployment("flux-system", "kustomize-controller", map[string]string{"app.kubernetes.io/part-of": "flux", "app.kubernetes.io/version": "v2.4.0"}, "ghcr.io/fluxcd/kustomize-controller:v2.4.0"),
		&kustomizev1.Kustomization{ObjectMeta: metav1.ObjectMeta{Namespace: "a", Name: "ok"}},
		&kustomizev1.Kustomization{ObjectMeta: metav1.ObjectMeta{Namespace: "a", Name: "paused"}, Spec: kustomizev1.KustomizationSpec{Suspend: true}},
	)
	now := time.Date(2026, 12, 5, 10, 0, 0, 0, time.UTC)
	f := c.ReadFleetFacts(context.Background(), now)
	if f.K8s != "v1.31.4" || f.Kuberik != "0.10.0" || f.Flux != "v2.4.0" || f.Region != "eu-west-1" || f.Provider != "aws" {
		t.Fatalf("facts = %+v", f)
	}
	if f.Nodes == nil || *f.Nodes != 2 {
		t.Fatalf("nodes = %v, want 2", f.Nodes)
	}
	if f.FluxSuspended == nil || !*f.FluxSuspended {
		t.Fatalf("fluxSuspended = %v, want true", f.FluxSuspended)
	}
	if len(f.Unavailable) != 0 || f.LastContact != "2026-12-05T10:00:00Z" {
		t.Fatalf("unavailable=%v lastContact=%q", f.Unavailable, f.LastContact)
	}
}

// RBAC denied on nodes and discovery: those facts are omitted and named, the
// others still answer.
func TestReadFleetFacts_DeniedReadsAreOmittedNotInvented(t *testing.T) {
	cs := k8sfake.NewSimpleClientset()
	cs.PrependReactor("list", "nodes", func(k8stesting.Action) (bool, runtime.Object, error) {
		return true, nil, errors.New("nodes is forbidden")
	})
	cs.Discovery().(*fakediscovery.FakeDiscovery).FakedServerVersion = &version.Info{}
	c := fleetTestClient(t, cs, deployment("kuberik-system", "rc", map[string]string{"app.kubernetes.io/name": "rollout-controller"}, "img:1.2.3"))
	f := c.ReadFleetFacts(context.Background(), time.Now())
	if f.K8s != "" || f.Nodes != nil || f.Region != "" {
		t.Fatalf("invented facts: %+v", f)
	}
	if f.Kuberik != "1.2.3" {
		t.Fatalf("kuberik = %q", f.Kuberik)
	}
	got := map[string]bool{}
	for _, u := range f.Unavailable {
		got[u] = true
	}
	for _, w := range []string{"k8s", "nodes", "flux"} {
		if !got[w] {
			t.Fatalf("unavailable %v lacks %q", f.Unavailable, w)
		}
	}
	if got["kuberik"] || got["kustomizations"] {
		t.Fatalf("unavailable %v names a fact that was read", f.Unavailable)
	}
	if f.LastContact == "" {
		t.Fatalf("lastContact empty though some reads succeeded")
	}
}

func TestImageTagAndNewestSemver(t *testing.T) {
	for in, want := range map[string]string{"a/b:1.2": "1.2", "a/b": "", "localhost:5000/b": "", "localhost:5000/b:v3@sha256:x": "v3", "b@sha256:x": ""} {
		if got := imageTag(in); got != want {
			t.Errorf("imageTag(%q) = %q, want %q", in, got, want)
		}
	}
	if got := NewestSemver([]string{"0.9.2", "v0.10.0", "0.10.0-rc1"}); got != "v0.10.0" && got != "0.10.0-rc1" {
		t.Errorf("newest = %q", got)
	}
	if got := NewestSemver([]string{"0.9.2", "37630ea-1795783129"}); got != "" {
		t.Errorf("newest of a non-version = %q, want empty", got)
	}
}

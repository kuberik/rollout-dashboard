package kubernetes

import (
	"context"
	"testing"

	rolloutv1alpha1 "github.com/kuberik/rollout-controller/api/v1alpha1"
	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/client/fake"
)

// A Secret, Namespace or Pod read on the read client must go to the
// apiserver, never to the informer cache: the cache would start a
// cluster-wide informer for the kind and keep every object of it in memory
// (2026-12-11, 19.7 GB on caffeine-prod from the pull-secret GET).
func TestCachedKindsReader_RoutesOnlyCachedKindsToCache(t *testing.T) {
	scheme, err := buildScheme()
	if err != nil {
		t.Fatal(err)
	}
	// Each backend holds an object only it knows about, so a read that
	// succeeds proves which backend served it.
	cacheBackend := fake.NewClientBuilder().WithScheme(scheme).WithObjects(
		&rolloutv1alpha1.Rollout{ObjectMeta: metav1.ObjectMeta{Namespace: "ns", Name: "from-cache"}},
		&appsv1.Deployment{ObjectMeta: metav1.ObjectMeta{Namespace: "ns", Name: "from-cache"}},
	).Build()
	liveBackend := fake.NewClientBuilder().WithScheme(scheme).WithObjects(
		&corev1.Secret{ObjectMeta: metav1.ObjectMeta{Namespace: "ns", Name: "pull"}},
		&corev1.Namespace{ObjectMeta: metav1.ObjectMeta{Name: "ns"}},
		&corev1.Pod{ObjectMeta: metav1.ObjectMeta{Namespace: "ns", Name: "p"}},
	).Build()

	r, err := newCachedKindsReader(cacheBackend, liveBackend, scheme, cachedKinds())
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()

	if err := r.Get(ctx, client.ObjectKey{Namespace: "ns", Name: "from-cache"}, &rolloutv1alpha1.Rollout{}); err != nil {
		t.Errorf("Rollout should be read from the cache: %v", err)
	}
	rollouts := &rolloutv1alpha1.RolloutList{}
	if err := r.List(ctx, rollouts); err != nil || len(rollouts.Items) != 1 {
		t.Errorf("RolloutList should be read from the cache: items=%d err=%v", len(rollouts.Items), err)
	}
	deployments := &appsv1.DeploymentList{}
	if err := r.List(ctx, deployments); err != nil || len(deployments.Items) != 1 {
		t.Errorf("DeploymentList should be read from the cache: items=%d err=%v", len(deployments.Items), err)
	}

	if err := r.Get(ctx, client.ObjectKey{Namespace: "ns", Name: "pull"}, &corev1.Secret{}); err != nil {
		t.Errorf("Secret should be read live, not from the cache: %v", err)
	}
	namespaces := &corev1.NamespaceList{}
	if err := r.List(ctx, namespaces); err != nil || len(namespaces.Items) != 1 {
		t.Errorf("NamespaceList should be read live: items=%d err=%v", len(namespaces.Items), err)
	}
	pods := &corev1.PodList{}
	if err := r.List(ctx, pods, client.InNamespace("ns")); err != nil || len(pods.Items) != 1 {
		t.Errorf("PodList should be read live: items=%d err=%v", len(pods.Items), err)
	}
}

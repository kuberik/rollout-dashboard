package kubernetes

import (
	"context"
	"sync"
	"testing"

	kustomizev1 "github.com/fluxcd/kustomize-controller/api/v1"
	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/client/interceptor"
)

// kindRecorder records the kind of every unstructured List/Get that reaches
// the API, i.e. every read that would hit an inventory kind the informer
// cache does not hold.
type kindRecorder struct {
	mu    sync.Mutex
	kinds []string
}

func (r *kindRecorder) funcs() interceptor.Funcs {
	return interceptor.Funcs{
		List: func(ctx context.Context, cl client.WithWatch, list client.ObjectList, opts ...client.ListOption) error {
			if u, ok := list.(*unstructured.UnstructuredList); ok {
				r.add(u.GetKind())
			}
			return cl.List(ctx, list, opts...)
		},
		Get: func(ctx context.Context, cl client.WithWatch, key client.ObjectKey, obj client.Object, opts ...client.GetOption) error {
			if u, ok := obj.(*unstructured.Unstructured); ok {
				r.add(u.GetKind())
			}
			return cl.Get(ctx, key, obj, opts...)
		},
	}
}

func (r *kindRecorder) add(kind string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.kinds = append(r.kinds, kind)
}

// Callers that only use Deployments (rollout events, log pod discovery) must
// not list or get any other inventory kind, or a service account with rules
// for named kinds only is denied on every page load.
func TestGetKustomizationDeployments_NeverReadsOtherKinds(t *testing.T) {
	dep := &appsv1.Deployment{ObjectMeta: metav1.ObjectMeta{Namespace: "team-a", Name: "web"}}
	hr := helmRelease("team-a", "cart", nil, nil, map[string]interface{}{
		"inventory": inventory("team-a_cart-web_apps_Deployment", "team-a_cart-monitor_datadoghq.com_DatadogMonitor"),
	})
	cartDep := &appsv1.Deployment{ObjectMeta: metav1.ObjectMeta{Namespace: "team-a", Name: "cart-web"}}
	k := &kustomizev1.Kustomization{
		ObjectMeta: metav1.ObjectMeta{Namespace: "team-a", Name: "app"},
		Status: kustomizev1.KustomizationStatus{Inventory: &kustomizev1.ResourceInventory{Entries: []kustomizev1.ResourceRef{
			{ID: inventoryEntryID("team-a", "web", "apps", "Deployment"), Version: "v1"},
			{ID: inventoryEntryID("team-a", "settings", "", "ConfigMap"), Version: "v1"},
			{ID: inventoryEntryID("team-a", "web-monitor", "datadoghq.com", "DatadogMonitor"), Version: "v1alpha1"},
			{ID: inventoryEntryID("team-a", "cart", "helm.toolkit.fluxcd.io", "HelmRelease"), Version: "v2"},
		}}},
	}
	rec := &kindRecorder{}
	c, err := NewTestClientWithInterceptor(rec.funcs(), dep, cartDep, hr, k, &corev1.ConfigMap{ObjectMeta: metav1.ObjectMeta{Namespace: "team-a", Name: "settings"}})
	if err != nil {
		t.Fatal(err)
	}

	got, err := c.GetKustomizationDeployments(context.Background(), "team-a", "app")
	if err != nil {
		t.Fatal(err)
	}

	deployments := map[string]string{}
	for _, r := range got {
		if r.GroupVersionKind == "apps/v1/Deployment" {
			deployments[r.Name] = r.HelmRelease
		}
	}
	if len(deployments) != 2 || deployments["web"] != "" || deployments["cart-web"] != "team-a/cart" {
		t.Fatalf("want the Kustomization's Deployment and the HelmRelease's, got %+v", got)
	}
	for _, kind := range rec.kinds {
		if kind != "HelmReleaseList" && kind != "HelmRelease" {
			t.Errorf("read an inventory kind other than Deployments/HelmReleases: %s (all: %v)", kind, rec.kinds)
		}
	}

	// the unfiltered path still resolves every kind
	rec.kinds = nil
	if _, err := c.GetKustomizationManagedResources(context.Background(), "team-a", "app"); err != nil {
		t.Fatal(err)
	}
	seen := map[string]bool{}
	for _, kind := range rec.kinds {
		seen[kind] = true
	}
	if !seen["DatadogMonitorList"] || !seen["ConfigMapList"] {
		t.Errorf("GetKustomizationManagedResources should still list every kind, saw %v", rec.kinds)
	}
}

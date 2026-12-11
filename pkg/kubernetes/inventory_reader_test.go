package kubernetes

import (
	"context"
	"testing"

	kustomizev1 "github.com/fluxcd/kustomize-controller/api/v1"
	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime/schema"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/client/interceptor"
)

func inventoryFixture() *kustomizev1.Kustomization {
	return &kustomizev1.Kustomization{
		ObjectMeta: metav1.ObjectMeta{Namespace: "team-a", Name: "app"},
		Status: kustomizev1.KustomizationStatus{
			Inventory: &kustomizev1.ResourceInventory{
				Entries: []kustomizev1.ResourceRef{
					{ID: inventoryEntryID("team-a", "settings", "", "ConfigMap"), Version: "v1"},
				},
			},
		},
	}
}

// forbidAll answers every List and Get as Forbidden, like a service account
// without a rule for the kind.
var forbidAll = interceptor.Funcs{
	List: func(ctx context.Context, cl client.WithWatch, list client.ObjectList, opts ...client.ListOption) error {
		return apierrors.NewForbidden(schema.GroupResource{Resource: "configmaps"}, "", nil)
	},
	Get: func(ctx context.Context, cl client.WithWatch, key client.ObjectKey, obj client.Object, opts ...client.GetOption) error {
		if _, ok := obj.(*kustomizev1.Kustomization); ok {
			return cl.Get(ctx, key, obj, opts...)
		}
		return apierrors.NewForbidden(schema.GroupResource{Resource: "configmaps"}, key.Name, nil)
	},
}

// The service account may not read the kind: the entry says so instead of
// claiming the object is missing.
func TestInventory_ForbiddenIsUnknownNotMissing(t *testing.T) {
	sa, err := NewTestClientWithInterceptor(forbidAll, inventoryFixture())
	if err != nil {
		t.Fatal(err)
	}
	got, err := sa.GetKustomizationManagedResources(context.Background(), "team-a", "app")
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0].Status != "Unknown" {
		t.Fatalf("got %+v, want one Unknown entry", got)
	}
}

// With an inventory reader (the signed-in user's client), arbitrary kinds are
// read through it while the Kustomization itself still comes from the
// service account's client.
func TestInventory_ReadsArbitraryKindsAsUser(t *testing.T) {
	sa, err := NewTestClientWithInterceptor(forbidAll, inventoryFixture())
	if err != nil {
		t.Fatal(err)
	}
	user, err := NewTestClient(&corev1.ConfigMap{ObjectMeta: metav1.ObjectMeta{Namespace: "team-a", Name: "settings"}})
	if err != nil {
		t.Fatal(err)
	}
	got, err := sa.WithInventoryReader(user).GetKustomizationManagedResources(context.Background(), "team-a", "app")
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0].Status != "Current" || got[0].Object == nil {
		t.Fatalf("got %+v, want the ConfigMap read as the user", got)
	}
	if sa.inventoryReader != nil {
		t.Error("WithInventoryReader changed the shared client")
	}
}

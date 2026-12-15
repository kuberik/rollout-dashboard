package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/kuberik/rollout-dashboard/pkg/auth"
	"github.com/kuberik/rollout-dashboard/pkg/kubernetes"
	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime/schema"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/client/interceptor"
)

// saWithoutSecrets is a service-account client that may not read Secrets.
func saWithoutSecrets(t *testing.T) *kubernetes.Client {
	t.Helper()
	rc, err := kubernetes.NewTestClientWithInterceptor(interceptor.Funcs{
		Get: func(ctx context.Context, cl client.WithWatch, key client.ObjectKey, obj client.Object, opts ...client.GetOption) error {
			return apierrors.NewForbidden(schema.GroupResource{Resource: "secrets"}, key.Name, nil)
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	return rc
}

func pullSecret() *corev1.Secret {
	return &corev1.Secret{
		ObjectMeta: metav1.ObjectMeta{Namespace: "team-a", Name: "pull"},
		Data:       map[string][]byte{".dockerconfigjson": []byte(`{"auths":{}}`)},
	}
}

// Without sign-in a Secret the service account may not read is a 403 that
// names the chart value to set.
func TestRegistrySecret_ForbiddenSaysWhatToGrant(t *testing.T) {
	gin.SetMode(gin.TestMode)
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodGet, "/", nil)
	if _, ok := getRegistrySecret(c, saWithoutSecrets(t), "team-a", "pull"); ok {
		t.Fatal("got a secret the service account may not read")
	}
	if w.Code != http.StatusForbidden || !strings.Contains(w.Body.String(), "rollout-dashboard-registry-secrets") {
		t.Errorf("got %d %s, want 403 naming rollout-dashboard-registry-secrets", w.Code, w.Body.String())
	}
}

// With sign-in, a Secret the service account may not read is read as the
// signed-in user.
func TestRegistrySecret_FallsBackToSignedInUser(t *testing.T) {
	gin.SetMode(gin.TestMode)
	user, err := kubernetes.NewTestClient(pullSecret())
	if err != nil {
		t.Fatal(err)
	}
	prev := registrySecretClientFn
	var asUser string
	registrySecretClientFn = func(id auth.Identity) (*kubernetes.Client, error) { asUser = id.Username; return user, nil }
	t.Cleanup(func() { registrySecretClientFn = prev })

	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodGet, "/", nil)
	c.Set(auth.IdentityContextKey, &auth.Identity{Username: "alice"})
	secret, ok := getRegistrySecret(c, saWithoutSecrets(t), "team-a", "pull")
	if !ok || secret == nil || asUser != "alice" {
		t.Fatalf("ok=%v secret=%v user=%q (%s), want the secret read as alice", ok, secret, asUser, w.Body.String())
	}
}

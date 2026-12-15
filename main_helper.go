package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"strings"

	"github.com/gin-gonic/gin"
	rolloutv1alpha1 "github.com/kuberik/rollout-controller/api/v1alpha1"
	"github.com/kuberik/rollout-dashboard/pkg/auth"
	"github.com/kuberik/rollout-dashboard/pkg/kubernetes"
	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
)

// getK8sReadClient is the handler-side helper for the shared, long-lived read
// client (see pkg/kubernetes/context.go for the read/write split). Use this
// for every LIST/GET route. It never carries the caller's own RBAC — pair it
// with requireRolloutVisibility (main_visibility.go) for any namespaced,
// per-user-authenticated response.
//
// Returns a 503 (not a 500) while the informer cache is still doing its
// startup sync (kubernetes.ErrCacheWarming, see pkg/kubernetes/cache.go) —
// that's an expected, bounded, self-clearing state right after a fresh pod
// starts serving, not an error.
func getK8sReadClient(c *gin.Context) (*kubernetes.Client, bool) {
	k8sClient, err := kubernetes.GetReadClient(c)
	if err != nil {
		if errors.Is(err, kubernetes.ErrCacheWarming) {
			c.JSON(http.StatusServiceUnavailable, gin.H{
				"error":   "Kubernetes read cache is still warming up",
				"details": err.Error(),
			})
			return nil, false
		}
		log.Printf("Failed to get Kubernetes read client: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{
			"error":   "Failed to initialize Kubernetes client",
			"details": err.Error(),
		})
		return nil, false
	}
	return k8sClient, true
}

// writeClientFn is the write-client constructor; tests swap it for a fake.
var writeClientFn = kubernetes.GetWriteClient

// getK8sWriteClient is the handler-side helper for a per-request client
// authorized as the actual signed-in operator (their impersonated identity). Use
// this for every mutating route — never downgrade these to getK8sReadClient's
// shared service-account identity.
//
// Without sign-in the dashboard is read-only: the request is refused with 403
// before any client is built, unless anonymous writes were allowed
// (ALLOW_ANONYMOUS_WRITES=true). SelfSubjectAccessReviews use
// getK8sAccessReviewClient instead, which never refuses.
func getK8sWriteClient(c *gin.Context) (*kubernetes.Client, bool) {
	if auth.ReadOnly(auth.GetIdentityFromContext(c)) {
		writeReadOnly(c)
		return nil, false
	}
	return getK8sAccessReviewClient(c)
}

// writeReadOnly answers a mutation refused because the dashboard runs
// without sign-in and anonymous writes are off.
func writeReadOnly(c *gin.Context) {
	c.JSON(http.StatusForbidden, gin.H{
		"error":    "This dashboard is read-only",
		"details":  auth.ErrAnonymousWritesDisabled.Error(),
		"readOnly": true,
	})
}

// getK8sAccessReviewClient is the per-request identity for a
// SelfSubjectAccessReview (and, behind getK8sWriteClient, for a mutation).
func getK8sAccessReviewClient(c *gin.Context) (*kubernetes.Client, bool) {
	k8sClient, err := writeClientFn(c)
	if err != nil {
		if errors.Is(err, auth.ErrUnauthenticated) {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized", "details": err.Error()})
			return nil, false
		}
		log.Printf("Failed to get Kubernetes write client: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{
			"error":   "Failed to initialize Kubernetes client",
			"details": err.Error(),
		})
		return nil, false
	}
	return k8sClient, true
}

// inventoryClientFn builds the signed-in user's client for inventory reads;
// tests swap it.
var inventoryClientFn = kubernetes.NewClientImpersonating

// inventoryClient returns the read client to resolve a Flux inventory with.
// With sign-in, the arbitrary kinds an inventory names are read as the
// signed-in user (their RBAC decides; the service account only reads a fixed
// set of kinds). Without sign-in, or if the user's client cannot be built,
// the service account reads them.
func inventoryClient(c *gin.Context, rc *kubernetes.Client) *kubernetes.Client {
	id := auth.GetIdentityFromContext(c)
	if id == nil {
		return rc
	}
	uc, err := inventoryClientFn(*id)
	if err != nil {
		log.Printf("inventory reads fall back to the service account: %v", err)
		return rc
	}
	return rc.WithInventoryReader(uc)
}

// registrySecretClientFn builds the signed-in user's client for a registry
// pull Secret the service account may not read; tests swap it.
var registrySecretClientFn = kubernetes.NewClientImpersonating

// getRegistrySecret reads a release source's registry pull Secret. The
// service account may get any Secret (chart ClusterRole
// rollout-dashboard-registry-secrets). If an install narrows that and a user
// is signed in, the Secret is read as that user, so whoever may read it in
// their own namespace still sees private tags. Otherwise the answer is a 403 that says
// what to grant.
func getRegistrySecret(c *gin.Context, rc *kubernetes.Client, namespace, name string) (*corev1.Secret, bool) {
	secret, err := rc.GetSecret(c.Request.Context(), namespace, name)
	if apierrors.IsForbidden(err) {
		if id := auth.GetIdentityFromContext(c); id != nil {
			if uc, uerr := registrySecretClientFn(*id); uerr == nil {
				secret, err = uc.GetSecret(c.Request.Context(), namespace, name)
			}
		}
	}
	if err != nil {
		log.Printf("Error fetching registry secret %s/%s: %v", namespace, name, err)
		msg := "Failed to read the registry pull secret"
		if apierrors.IsForbidden(err) {
			msg = fmt.Sprintf("The dashboard may not read the registry pull secret %q: grant its service account get on it (chart ClusterRole rollout-dashboard-registry-secrets)", name)
		}
		writeUpstreamError(c, msg, err)
		return nil, false
	}
	return secret, true
}

// localDashboardURL returns the external base URL of this dashboard.
// Prefers the DASHBOARD_URL env var (typically set from the kuberik-cluster-info ConfigMap)
// so that self-exclusion during multi-cluster fan-out works behind reverse proxies that
// don't forward Host headers. Falls back to reconstructing from request headers.
func localDashboardURL(c *gin.Context) string {
	if envURL := os.Getenv("DASHBOARD_URL"); envURL != "" {
		return envURL
	}
	scheme := "https"
	if proto := c.GetHeader("X-Forwarded-Proto"); proto != "" {
		scheme = proto
	} else if c.Request.TLS == nil {
		scheme = "http"
	}
	host := c.GetHeader("X-Forwarded-Host")
	if host == "" {
		host = c.Request.Host
	}
	return scheme + "://" + host
}

// marshalToRaw JSON-encodes v and returns the result as json.RawMessage.
// Returns nil if v is nil or marshaling fails.
func marshalToRaw(v interface{}) json.RawMessage {
	if v == nil {
		return nil
	}
	b, err := json.Marshal(v)
	if err != nil {
		return nil
	}
	return b
}

// redirectToHubMiddleware sends a 302 to hubURL+path for every non-/api request,
// keeping the spoke as a pure API backend while the hub owns the user-facing UI.
// Self-redirect (hubURL points back to this instance) is skipped to avoid loops.
func redirectToHubMiddleware(hubURL string) gin.HandlerFunc {
	hubBase := strings.TrimRight(hubURL, "/")
	return func(c *gin.Context) {
		path := c.Request.URL.Path
		if strings.HasPrefix(path, "/api/") || path == "/api" {
			c.Next()
			return
		}
		// Guard against a misconfigured HUB_URL pointing at ourselves.
		if selfBase := localDashboardURL(c); hubBase == strings.TrimRight(selfBase, "/") {
			c.Next()
			return
		}
		c.Redirect(http.StatusFound, hubBase+c.Request.URL.RequestURI())
		c.Abort()
	}
}

// writeUpstreamError answers a failed upstream call (apiserver, OCI, GitHub) with the HTTP status the
// frontend keys its wording on. An apiserver Forbidden is the
// operator's own RBAC saying no (403, "You don't have access to this"), a
// NotFound is a stale page (404), a Conflict is a lost update race (409);
// only a genuinely unexpected failure stays a 500. The body shape is the
// one every handler already used: {"error": message, "details": err}.
func writeUpstreamError(c *gin.Context, message string, err error) {
	status := http.StatusInternalServerError
	switch {
	case apierrors.IsUnauthorized(err):
		status = http.StatusUnauthorized
	case apierrors.IsForbidden(err):
		status = http.StatusForbidden
	case apierrors.IsNotFound(err):
		status = http.StatusNotFound
	case apierrors.IsConflict(err):
		status = http.StatusConflict
	}
	c.JSON(status, gin.H{"error": message, "details": err.Error()})
}

// rolloutWithGateKinds wraps a Rollout returned by a mutation handler so its
// status.gates[] carry "kind" exactly like the read endpoints do.
//
// The gate lookup always goes through the shared informer-cache read client,
// never the operator's write client: that would be a live cross-namespace LIST
// under the user's RBAC. If the read client is unavailable every kind is
// "unknown" (field still present).
func rolloutWithGateKinds(c *gin.Context, r *rolloutv1alpha1.Rollout) interface{} {
	if r == nil {
		return r
	}
	kinds := kubernetes.GateKindIndex{}
	if rc, err := kubernetes.GetReadClient(c); err == nil {
		kinds = rc.GateKindIndex(c.Request.Context())
	}
	return kubernetes.RolloutWithGateKinds{Rollout: r, Kinds: kinds}
}

// writeReleaseImageError answers a failed release-image resolution: a rollout
// without a (resolvable) release source is the caller's 404/422, not a 500.
func writeReleaseImageError(c *gin.Context, err error) {
	if status, ok := kubernetes.IsReleaseImageUnresolvable(err); ok {
		c.JSON(status, gin.H{"error": "Rollout release source is not resolvable", "details": err.Error()})
		return
	}
	writeUpstreamError(c, "Failed to resolve release image repository", err)
}

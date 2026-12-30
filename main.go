package main

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	releasev1alpha1 "github.com/kuberik/rollout-dashboard/pkg/apis/release/v1alpha1"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"bytes"

	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"
	"k8s.io/klog/v2"
	ctrl "sigs.k8s.io/controller-runtime"

	"sync"

	"github.com/docker/cli/cli/config"
	"github.com/docker/cli/cli/config/configfile"
	kustomizev1 "github.com/fluxcd/kustomize-controller/api/v1"
	sourcev1 "github.com/fluxcd/source-controller/api/v1"
	"github.com/gin-contrib/gzip"
	"github.com/gin-contrib/sse"
	"github.com/gin-contrib/static"
	"github.com/gin-gonic/gin"
	"github.com/google/go-containerregistry/pkg/authn"
	"github.com/google/go-containerregistry/pkg/crane"
	"github.com/google/go-github/v88/github"
	envv1alpha1 "github.com/kuberik/environment-controller/api/v1alpha1"
	openkruisev1alpha1 "github.com/kuberik/openkruise-controller/api/v1alpha1"
	rolloutv1alpha1 "github.com/kuberik/rollout-controller/api/v1alpha1"
	"github.com/kuberik/rollout-dashboard/pkg/auth"
	"github.com/kuberik/rollout-dashboard/pkg/githubapp"
	"github.com/kuberik/rollout-dashboard/pkg/githubcache"
	"github.com/kuberik/rollout-dashboard/pkg/kubernetes"
	"github.com/kuberik/rollout-dashboard/pkg/logs"
	"github.com/kuberik/rollout-dashboard/pkg/oci"
	kruiserolloutv1beta1 "github.com/openkruise/kruise-rollout-api/rollouts/v1beta1"
	"golang.org/x/sync/errgroup"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/util/retry"
)

// dockerConfigKeychain implements authn.Keychain interface for Docker config JSON
type dockerConfigKeychain struct {
	config *configfile.ConfigFile
}

func (k *dockerConfigKeychain) Resolve(resource authn.Resource) (authn.Authenticator, error) {
	// Find the registry in our config
	for registry, auth := range k.config.AuthConfigs {
		if resource.RegistryStr() == registry {
			return authn.FromConfig(authn.AuthConfig{
				Username: auth.Username,
				Password: auth.Password,
			}), nil
		}
	}
	// Return anonymous authenticator if no match found
	return authn.Anonymous, nil
}

// identityVerifier checks user tokens when sign-in is configured.
var identityVerifier auth.TokenVerifier

func main() {
	configureLogging()

	// Build the shared read-side informer cache in the background (PERF-2026-09-04
	// slice 2) — non-blocking so the server below starts accepting connections
	// immediately; read routes 503 (kubernetes.ErrCacheWarming) until the initial
	// sync completes or this timeout elapses, whichever is first. See
	// pkg/kubernetes/cache.go for the exact resource set and the missing-CRD
	// degradation story.
	go kubernetes.InitReadCache(context.Background(), 15*time.Second)

	oidcConfig, err := auth.ConfigFromEnv()
	if err != nil {
		log.Fatalf("auth config: %v", err)
	}
	if oidcConfig != nil {
		auth.SetEnabled(true)
		identityVerifier = auth.NewVerifier(*oidcConfig)
		log.Printf("auth: sign-in on, issuer %s, username claim %q, groups claim %q; Kubernetes calls impersonate the user", oidcConfig.IssuerURL, oidcConfig.UsernameClaim, oidcConfig.GroupsClaim)
	} else {
		auth.SetAnonymousWritesAllowed(auth.AnonymousWritesFromEnv())
		if auth.AnonymousWritesAllowed() {
			log.Printf("auth: no AUTH_OIDC_ISSUER_URL; every request runs as the dashboard service account, and %s=true lets anyone who reaches the dashboard change rollouts", auth.AnonymousWritesEnv)
		} else {
			log.Printf("auth: no AUTH_OIDC_ISSUER_URL; read-only, every request runs as the dashboard service account (set %s=true to allow actions without sign-in)", auth.AnonymousWritesEnv)
		}
	}

	r := setupRouter()

	// Start server. PORT overrides the default so the binary can be run locally
	// against a kubeconfig context while the dev cluster already holds :8080.
	addr := ":8080"
	if port := os.Getenv("PORT"); port != "" {
		addr = ":" + port
	}
	// Wrap with ClusterPathRewriteHandler (main_proxy.go) rather than
	// r.Run(addr) directly: it rewrites the path form of cluster-scoped
	// routes (/api/clusters/:cluster/<rest>) into the query form gin already
	// routes correctly, ahead of gin's own single dispatch — see its doc
	// comment for why that has to happen outside gin's router rather than
	// via a registered route or gin.Context.HandleContext.
	if err := http.ListenAndServe(addr, ClusterPathRewriteHandler(r)); err != nil {
		log.Printf("Failed to start server: %v", err)
		os.Exit(1)
	}
}

// setupRouter builds the full route table (every handler under /api, plus
// static frontend serving) without starting the HTTP server or the informer
// cache — split out from main() (PERF-2026-09-04 §D) so handler-level tests
// (main_list_order_test.go) can exercise the real production route/handler
// wiring end-to-end against a fake Kubernetes client, instead of a
// reimplementation of the routes that could drift from what actually ships.
func setupRouter() *gin.Engine {
	r := gin.Default()

	// Compress JSON responses. Excludes the SSE pod-logs stream and the
	// change-events stream (PERF-2026-09-04 §C.6, /api/events/stream) — gzip
	// buffers/wraps the ResponseWriter, which would break either handler's
	// per-message sse.Encode+Flush streaming.
	r.Use(gzip.Gzip(gzip.DefaultCompression, gzip.WithExcludedPathsRegexs([]string{`/pods/logs$`, `/events/stream$`})))

	// Apply token extraction middleware to all routes
	r.Use(auth.ExtractTokenMiddleware())

	// If HUB_URL is set, this instance is a spoke — redirect all non-/api requests
	// to the hub so there's one canonical entry point for the UI. /api requests
	// are still served locally so the hub can proxy to us.
	if hubURL := os.Getenv("HUB_URL"); hubURL != "" {
		r.Use(redirectToHubMiddleware(hubURL))
	}

	// API routes under /api prefix
	api := r.Group("/api")
	// With sign-in configured, verify every /api caller's OIDC token here and
	// refuse the rest, before the spoke proxy forwards anything. Spokes verify
	// the forwarded token again themselves.
	if auth.Enabled() {
		api.Use(auth.RequireIdentityMiddleware(identityVerifier, "/api/health"))
	}
	// Spoke proxy middleware: any request carrying ?dashboard=<url> that points to
	// a remote dashboard is transparently forwarded there. Local-only endpoints
	// (no ?dashboard param) fall through unchanged. Covers all current and future
	// rollout endpoints without per-handler proxy plumbing.
	api.Use(SpokeProxyMiddleware())
	{
		api.GET("/health", func(c *gin.Context) {
			c.JSON(http.StatusOK, gin.H{
				"status": "ok",
			})
		})

		// --- GitHub App user-authorization (act on behalf of the viewing user) ---
		// The dashboard fetches commit data as the logged-in user, not as the app
		// installation, so users only ever see history they can see on GitHub.
		// The user token lives in an httpOnly cookie; the backend stays stateless.

		// GET /api/auth/github/login — start the user-authorization flow.
		api.GET("/auth/github/login", func(c *gin.Context) {
			if !githubapp.Configured() {
				c.JSON(http.StatusServiceUnavailable, gin.H{"error": "GitHub integration not configured"})
				return
			}
			state := randomToken()
			returnTo := sanitizeReturnPath(c.Query("return_to"))
			// Short-lived, httpOnly cookies for CSRF state + post-login redirect target.
			c.SetCookie(githubStateCookie, state, 600, "/", "", true, true)
			c.SetCookie(githubReturnCookie, returnTo, 600, "/", "", true, true)
			redirectURI := localDashboardURL(c) + "/api/auth/github/callback"
			c.Redirect(http.StatusFound, githubapp.AuthorizeURL(redirectURI, state))
		})

		// GET /api/auth/github/callback — exchange the code, store the user token.
		api.GET("/auth/github/callback", func(c *gin.Context) {
			returnTo := sanitizeReturnPath(readCookie(c, githubReturnCookie))
			// Clear the transient cookies regardless of outcome.
			c.SetCookie(githubStateCookie, "", -1, "/", "", true, true)
			c.SetCookie(githubReturnCookie, "", -1, "/", "", true, true)

			wantState := readCookie(c, githubStateCookie)
			gotState := c.Query("state")
			if wantState == "" || gotState == "" || !secureCompare(wantState, gotState) {
				c.JSON(http.StatusBadRequest, gin.H{"error": "invalid oauth state"})
				return
			}
			code := c.Query("code")
			if code == "" {
				c.JSON(http.StatusBadRequest, gin.H{"error": "missing authorization code"})
				return
			}
			redirectURI := localDashboardURL(c) + "/api/auth/github/callback"
			tokens, err := githubapp.ExchangeCode(c.Request.Context(), code, redirectURI)
			if err != nil {
				log.Printf("GitHub code exchange failed: %v", err)
				c.JSON(http.StatusBadGateway, gin.H{"error": "GitHub authorization failed", "details": err.Error()})
				return
			}
			// httpOnly so client JS can't read them. Non-expiring tokens get a ~1yr
			// maxAge as a client-side hint only; expiring ones also carry the
			// refresh token and are renewed by githubUserToken.
			setGitHubTokenCookies(c, tokens)
			c.Redirect(http.StatusFound, returnTo)
		})

		// GET /api/auth/github/status — is the current user connected to GitHub?
		api.GET("/auth/github/status", func(c *gin.Context) {
			if !githubapp.Configured() {
				c.JSON(http.StatusOK, gin.H{"configured": false, "connected": false})
				return
			}
			token := githubUserToken(c)
			if token == "" {
				c.JSON(http.StatusOK, gin.H{"configured": true, "connected": false})
				return
			}
			user, err := githubapp.CurrentUser(c.Request.Context(), token)
			if err != nil {
				// Token invalid/revoked — drop it so the UI prompts to reconnect.
				clearGitHubTokenCookies(c)
				c.JSON(http.StatusOK, gin.H{"configured": true, "connected": false})
				return
			}
			c.JSON(http.StatusOK, gin.H{
				"configured": true,
				"connected":  true,
				"login":      user.Login,
				"avatarUrl":  user.AvatarURL,
			})
		})

		// POST /api/auth/github/logout — disconnect (clear the user token).
		api.POST("/auth/github/logout", func(c *gin.Context) {
			clearGitHubTokenCookies(c)
			c.JSON(http.StatusOK, gin.H{"connected": false})
		})

		// GET /api/cluster — returns the name and URL of this dashboard instance.
		// Name and URL come from CLUSTER_NAME / DASHBOARD_URL env vars (typically
		// populated via the optional kuberik-cluster-info ConfigMap). Both fall back
		// to URL parsing of the incoming request.
		api.GET("/cluster", func(c *gin.Context) {
			localURL := localDashboardURL(c)
			name := os.Getenv("CLUSTER_NAME")
			if name == "" {
				name = ClusterNameFromURL(localURL)
			}
			c.JSON(http.StatusOK, ClusterInfo{URL: localURL, Name: name})
		})

		// GET /api/clusters — the local cluster plus all discovered spokes, as
		// {name,url} pairs. Powers the frontend cluster switcher and warms the
		// name→url registry used by the proxy.
		api.GET("/clusters", func(c *gin.Context) {
			k8sClient, ok := getK8sReadClient(c)
			if !ok {
				return
			}
			localURL := localDashboardURL(c)

			// Discovering spokes is best-effort — a single-cluster dashboard just
			// returns itself. Static SPOKE_URLS still apply even if listing
			// Environments fails.
			var envsJSON json.RawMessage
			envs, err := k8sClient.GetEnvironmentsAllNamespaces(c.Request.Context())
			if err == nil {
				envsJSON = marshalToRaw(envs)
			}
			spokes := discoverClusters(c.Request.Context(), envsJSON, localURL, auth.GetTokenFromContext(c))
			if err == nil || len(spokes) > 0 {
				registry.put(spokes)
			}
			c.JSON(http.StatusOK, gin.H{"clusters": withLocalCluster(spokes, localURL)})
		})

		// GET /api/github/pulls/:owner/:repo/:number — see
		// handleGitHubPullRequest (main_github_pulls.go) for the full
		// contract: merge state + the set of commit shas on the base branch
		// since merge, plus checks (check-runs summary) scoped to repos this
		// cluster's visible rollouts actually deploy.
		api.GET("/github/pulls/:owner/:repo/:number", handleGitHubPullRequest)

		// GET /api/github/pulls/mine?days=30 — see handleGitHubPullsMine
		// (main_github_pulls_mine.go): every PR the viewing user authored
		// across this cluster's visible source repos, via one Search API
		// call (batched past 20 repos).
		api.GET("/github/pulls/mine", handleGitHubPullsMine)

		// GET /api/github/repos/:owner/:repo/commits/:sha/pulls — see
		// handleGitHubCommitPulls (main_github_commit_pulls.go): the PRs
		// that landed a given commit, for the revisions/build page to show a
		// PR title behind a sha.
		api.GET("/github/repos/:owner/:repo/commits/:sha/pulls", handleGitHubCommitPulls)

		// GET /api/github/repos/:owner/:repo/commits/:sha — see
		// handleGitHubCommit (main_github_commit.go): the commit itself
		// (subject, author, committed date, html url), for the changes page
		// to print a title and subtitle behind a BARE sha that landed with
		// no PR the change feed can attach it to.
		api.GET("/github/repos/:owner/:repo/commits/:sha", handleGitHubCommit)

		// GET /api/github/changes?days=30&repo=<owner/repo> — see
		// handleGitHubChanges (main_github_changes.go): every merged PR plus
		// every PR-less base-branch commit ("did my changes land"), across
		// this cluster's visible source repos. The frontend joins this list
		// to rollouts/builds in memory; this endpoint only lists changes.
		api.GET("/github/changes", handleGitHubChanges)

		api.GET("/rollouts", func(c *gin.Context) {
			k8sClient, ok := getK8sReadClient(c)
			if !ok {
				return
			}

			namespace := c.DefaultQuery("namespace", "all")
			allNamespaces := namespace == "all" || namespace == "*" || namespace == ""

			var (
				rollouts            *rolloutv1alpha1.RolloutList
				kustomizations      *kustomizev1.KustomizationList
				environments        *envv1alpha1.EnvironmentList
				kruiseRollouts      *kruiserolloutv1beta1.RolloutList
				rolloutTests        *openkruisev1alpha1.RolloutTestList
				rolloutDependencies *rolloutv1alpha1.RolloutDependencyList
				releaseSources      *unstructured.UnstructuredList
				releaseSlices       *releasev1alpha1.ReleaseSliceList
				// Set only when the list failed for a reason other than the CRD
				// being absent; reported in partialReads below. Each is written
				// by exactly one goroutine and read after g.Wait().
				releaseSourcesFailed bool
				releaseSlicesFailed  bool
				rolloutsErr          error
			)

			// Fan out the 5 cluster LISTs in parallel. Only rollouts is fatal —
			// the rest log on failure and return partial data (matches prior behavior).
			//
			// ImagePolicies, ImageRepositories, and OCIRepositories used to be
			// fetched here too (8 LISTs total), but RolloutsListResponse in
			// frontend/src/lib/api/rollouts.ts never declares those fields — the
			// frontend silently dropped them. Dropped from this handler entirely;
			// nothing else in this closure reads them.
			g, gctx := errgroup.WithContext(c.Request.Context())
			g.Go(func() error {
				var err error
				if allNamespaces {
					rollouts, err = k8sClient.GetRolloutsAllNamespaces(gctx)
				} else {
					rollouts, err = k8sClient.GetRollouts(gctx, namespace)
				}
				if err != nil {
					rolloutsErr = err
				}
				return nil
			})
			g.Go(func() error {
				var err error
				if allNamespaces {
					kustomizations, err = k8sClient.GetKustomizationsAllNamespaces(gctx)
				} else {
					kustomizations, err = k8sClient.GetKustomizations(gctx, namespace)
				}
				if err != nil {
					log.Printf("Error fetching kustomizations: %v", err)
				}
				return nil
			})
			g.Go(func() error {
				var err error
				if allNamespaces {
					environments, err = k8sClient.GetEnvironmentsAllNamespaces(gctx)
				} else {
					environments, err = k8sClient.GetEnvironments(gctx, namespace)
				}
				if err != nil {
					log.Printf("Error fetching environments: %v", err)
				}
				return nil
			})
			g.Go(func() error {
				var err error
				if allNamespaces {
					kruiseRollouts, err = k8sClient.GetKruiseRolloutsAllNamespaces(gctx)
				} else {
					kruiseRollouts, err = k8sClient.GetKruiseRollouts(gctx, namespace)
				}
				if err != nil {
					log.Printf("Error fetching kruise rollouts: %v", err)
				}
				return nil
			})
			// RolloutTests (informer-cached): a canary step a RolloutTest owns is paused until its test passes, so the frontend
			// reads that step as testing, not as a pause that waits for a person (`stepPausedOf`). Non-fatal like the
			// other optional lists: nil on a failed read.
			g.Go(func() error {
				ns := namespace
				if allNamespaces {
					ns = ""
				}
				var err error
				rolloutTests, err = k8sClient.GetRolloutTests(gctx, ns)
				if err != nil {
					log.Printf("Error fetching rollout tests: %v", err)
					rolloutTests = nil
				}
				return nil
			})
			g.Go(func() error {
				var err error
				if allNamespaces {
					rolloutDependencies, err = k8sClient.GetRolloutDependenciesAllNamespaces(gctx)
				} else {
					rolloutDependencies, err = k8sClient.GetRolloutDependencies(gctx, namespace)
				}
				if err != nil {
					// Non-fatal by design: a cluster that has not installed the
					// RolloutDependency CRD fails here with a RESTMapper "no matches
					// for kind" error, and must still be able to serve its rollouts.
					log.Printf("Error fetching rollout dependencies: %v", err)
					rolloutDependencies = nil
				} else {
					// GetRolloutDependencies/AllNamespaces live in
					// pkg/kubernetes/rolloutdependency.go, which doesn't sort its own
					// List result — sort here instead of there so every list this
					// handler assembles ends up in the same deterministic
					// (namespace, name) order (PERF-2026-09-04 §D).
					kubernetes.SortByNamespaceName(rolloutDependencies.Items)
				}
				return nil
			})
			// release-controller's catalogue (ReleaseSource/ReleaseSlice). Same
			// optional-CRD contract as rolloutDependencies: an absent CRD is the
			// ordinary answer on a cluster without release-controller and yields
			// null. Unlike rolloutDependencies, a REAL failure is distinguished
			// and named in partialReads, so the client does not read "could not
			// list" as "no catalogue" and drop to the legacy status fields.
			g.Go(func() error {
				var err error
				if allNamespaces {
					releaseSources, err = k8sClient.ListReleaseSources(gctx, "")
				} else {
					releaseSources, err = k8sClient.ListReleaseSources(gctx, namespace)
				}
				if err != nil {
					releaseSources = nil
					if !kubernetes.IsCRDNotInstalled(err) {
						log.Printf("Error fetching release sources: %v", err)
						releaseSourcesFailed = true
					}
				}
				return nil
			})
			g.Go(func() error {
				var err error
				if allNamespaces {
					releaseSlices, err = k8sClient.GetReleaseSlicesAllNamespaces(gctx)
				} else {
					releaseSlices, err = k8sClient.GetReleaseSlices(gctx, namespace)
				}
				if err != nil {
					releaseSlices = nil
					if !kubernetes.IsCRDNotInstalled(err) {
						log.Printf("Error fetching release slices: %v", err)
						releaseSlicesFailed = true
					}
				} else {
					kubernetes.SortByNamespaceName(releaseSlices.Items)
				}
				return nil
			})
			_ = g.Wait()

			// ⭐ WHICH SUPPORTING LISTS DID NOT ANSWER, NAMED RATHER THAN
			// SILENTLY EMPTY.
			//
			// Each LIST above logs its error and leaves its variable nil. nil
			// marshals to `null`, which the frontend reads as an EMPTY list —
			// indistinguishable from "this cluster has none of these". That is
			// the unknown-as-observation trap, and here is what it costs:
			// `derivePipeline` reads an empty `kruiseRollouts` (or an empty
			// `kustomizations`, which is what resolves them) as "this rollout
			// has no canary pipeline" and redraws the card from its real 14
			// stages down to the 3-stage fallback. One unlucky poll flips the
			// card; the next flips it back. Reported as "sometimes it doesn't
			// display all the stages and it moves back and forth between
			// showing all the stages and the simplified version".
			//
			// nil here means exactly "the List call failed": every one of these
			// is assigned on success even when the cluster genuinely has none,
			// in which case it is an empty-but-non-nil list. So the test is a
			// nil check and needs no extra bookkeeping in the goroutines.
			//
			// ⚠️ `rolloutDependencies` is deliberately NOT included. Its own
			// fetch comments that a nil there is the ordinary, expected answer
			// on a cluster that has not installed the CRD — reporting that as a
			// failed read would be the same false claim in the other direction.
			//
			// Naming these does not repair them; it lets the client tell "could
			// not read" from "there are none", which is the only way it can
			// refuse to redraw. Same shape as the `clusterErrors` this response
			// already carries for a spoke that did not answer.
			var partialReads []string
			if kustomizations == nil {
				partialReads = append(partialReads, "kustomizations")
			}
			if releaseSourcesFailed {
				partialReads = append(partialReads, "releaseSources")
			}
			if releaseSlicesFailed {
				partialReads = append(partialReads, "releaseSlices")
			}
			if environments == nil {
				partialReads = append(partialReads, "environments")
			}
			if kruiseRollouts == nil {
				partialReads = append(partialReads, "kruiseRollouts")
			}

			if rolloutsErr != nil {
				log.Printf("Error fetching rollouts: %v", rolloutsErr)
				c.JSON(http.StatusInternalServerError, gin.H{
					"error":   "Failed to fetch rollouts",
					"details": rolloutsErr.Error(),
				})
				return
			}

			// Per-user visibility: everything above was read through the shared
			// read client (the dashboard's own service-account identity), which
			// sees every namespace. Trim the results down to the namespaces the
			// signed-in operator may themselves `list rollouts` in — a no-op when
			// the request carries no verified identity (service-account mode). See
			// pkg/kubernetes/context.go and visibility.go for the RBAC boundary.
			{
				nsSet := map[string]struct{}{}
				for _, r := range rollouts.Items {
					nsSet[r.Namespace] = struct{}{}
				}
				if kustomizations != nil {
					for _, k := range kustomizations.Items {
						nsSet[k.Namespace] = struct{}{}
					}
				}
				if environments != nil {
					for _, e := range environments.Items {
						nsSet[e.Namespace] = struct{}{}
					}
				}
				if kruiseRollouts != nil {
					for _, kr := range kruiseRollouts.Items {
						nsSet[kr.Namespace] = struct{}{}
					}
				}
				if rolloutTests != nil {
					for _, t := range rolloutTests.Items {
						nsSet[t.Namespace] = struct{}{}
					}
				}
				if rolloutDependencies != nil {
					for _, d := range rolloutDependencies.Items {
						nsSet[d.Namespace] = struct{}{}
					}
				}
				if releaseSources != nil {
					for _, rs := range releaseSources.Items {
						nsSet[rs.GetNamespace()] = struct{}{}
					}
				}
				if releaseSlices != nil {
					for _, rs := range releaseSlices.Items {
						nsSet[rs.Namespace] = struct{}{}
					}
				}
				namespaces := make([]string, 0, len(nsSet))
				for ns := range nsSet {
					namespaces = append(namespaces, ns)
				}

				allowedNS, err := kubernetes.AllowedNamespaces(c, namespaces)
				if err != nil {
					log.Printf("Error checking namespace visibility: %v", err)
					writeUpstreamError(c, "Failed to check namespace visibility", err)
					return
				}

				rollouts.Items = kubernetes.FilterByNamespace(rollouts.Items, func(r rolloutv1alpha1.Rollout) string { return r.Namespace }, allowedNS)
				if kustomizations != nil {
					kustomizations.Items = kubernetes.FilterByNamespace(kustomizations.Items, func(k kustomizev1.Kustomization) string { return k.Namespace }, allowedNS)
				}
				if environments != nil {
					environments.Items = kubernetes.FilterByNamespace(environments.Items, func(e envv1alpha1.Environment) string { return e.Namespace }, allowedNS)
				}
				if kruiseRollouts != nil {
					kruiseRollouts.Items = kubernetes.FilterByNamespace(kruiseRollouts.Items, func(kr kruiserolloutv1beta1.Rollout) string { return kr.Namespace }, allowedNS)
				}
				if rolloutTests != nil {
					rolloutTests.Items = kubernetes.FilterByNamespace(rolloutTests.Items, func(t openkruisev1alpha1.RolloutTest) string { return t.Namespace }, allowedNS)
				}
				if rolloutDependencies != nil {
					rolloutDependencies.Items = kubernetes.FilterByNamespace(rolloutDependencies.Items, func(d rolloutv1alpha1.RolloutDependency) string { return d.Namespace }, allowedNS)
				}
				if releaseSources != nil {
					releaseSources.Items = kubernetes.FilterByNamespace(releaseSources.Items, func(rs unstructured.Unstructured) string { return rs.GetNamespace() }, allowedNS)
				}
				if releaseSlices != nil {
					releaseSlices.Items = kubernetes.FilterByNamespace(releaseSlices.Items, func(rs releasev1alpha1.ReleaseSlice) string { return rs.Namespace }, allowedNS)
				}

				// Seeing rollouts in a namespace does not entitle the caller to the
				// related objects read next to them with the service account: each
				// kind is also trimmed to the namespaces the caller may list it in
				// (omitted, never a failed page). No-op without an identity.
				var kg errgroup.Group
				if kustomizations != nil {
					kg.Go(func() error {
						kustomizations.Items = kubernetes.FilterListByKind(c, kubernetes.KindKustomization, kustomizations.Items, func(k kustomizev1.Kustomization) string { return k.Namespace })
						return nil
					})
				}
				if environments != nil {
					kg.Go(func() error {
						environments.Items = kubernetes.FilterListByKind(c, kubernetes.KindEnvironment, environments.Items, func(e envv1alpha1.Environment) string { return e.Namespace })
						return nil
					})
				}
				if kruiseRollouts != nil {
					kg.Go(func() error {
						kruiseRollouts.Items = kubernetes.FilterListByKind(c, kubernetes.KindKruiseRollout, kruiseRollouts.Items, func(kr kruiserolloutv1beta1.Rollout) string { return kr.Namespace })
						return nil
					})
				}
				if rolloutTests != nil {
					kg.Go(func() error {
						rolloutTests.Items = kubernetes.FilterListByKind(c, kubernetes.KindRolloutTest, rolloutTests.Items, func(t openkruisev1alpha1.RolloutTest) string { return t.Namespace })
						return nil
					})
				}
				if rolloutDependencies != nil {
					kg.Go(func() error {
						rolloutDependencies.Items = kubernetes.FilterListByKind(c, kubernetes.KindRolloutDependency, rolloutDependencies.Items, func(d rolloutv1alpha1.RolloutDependency) string { return d.Namespace })
						return nil
					})
				}
				if releaseSources != nil {
					kg.Go(func() error {
						releaseSources.Items = kubernetes.FilterSourcesByKindAccess(c, releaseSources.Items)
						return nil
					})
				}
				if releaseSlices != nil {
					kg.Go(func() error {
						releaseSlices.Items = kubernetes.FilterListByKind(c, kubernetes.KindReleaseSlice, releaseSlices.Items, func(rs releasev1alpha1.ReleaseSlice) string { return rs.Namespace })
						return nil
					})
				}
				_ = kg.Wait()
			}

			// If we're already serving a fan-out leg (header set by the calling hub),
			// return local data only — fanning out again would create a cycle.
			// Every gate summary (status.gates[]) carries its kind, derived from
			// the RolloutGate in the informer cache; spoke legs do it too, so the
			// hub's merged list has the field from every cluster.
			gateKinds := k8sClient.GateKindIndex(c.Request.Context())
			var rolloutsOut interface{} = rollouts
			if rollouts != nil {
				rolloutsOut = kubernetes.RolloutListWithGateKinds{RolloutList: rollouts, Kinds: gateKinds}
			}

			if c.GetHeader(fanoutHeader) != "" {
				leg := gin.H{
					"rollouts":            rolloutsOut,
					"kustomizations":      kustomizations,
					"environments":        environments,
					"kruiseRollouts":      kruiseRollouts,
					"rolloutTests":        rolloutTests,
					"rolloutDependencies": rolloutDependencies,
					"releaseSources":      releaseSources,
					"releaseSlices":       releaseSlices,
				}
				// A spoke's own partial read has to reach the hub, or the hub
				// merges a silently-short list and reports it as complete.
				if len(partialReads) > 0 {
					leg["partialReads"] = partialReads
				}
				c.JSON(http.StatusOK, leg)
				return
			}

			// Fan out to discovered spoke dashboards and merge results.
			localData := map[string]json.RawMessage{
				"rollouts":            marshalToRaw(rolloutsOut),
				"environments":        marshalToRaw(environments),
				"kustomizations":      marshalToRaw(kustomizations),
				"kruiseRollouts":      marshalToRaw(kruiseRollouts),
				"rolloutTests":        marshalToRaw(rolloutTests),
				"rolloutDependencies": marshalToRaw(rolloutDependencies),
				"releaseSources":      marshalToRaw(releaseSources),
				"releaseSlices":       marshalToRaw(releaseSlices),
			}
			localURL := localDashboardURL(c)
			token := auth.GetTokenFromContext(c)
			merged, clusters, clusterErrors, spokePartialReads := fanOutRolloutsWithPartials(c.Request.Context(), localData, localURL, token)

			response := gin.H{
				"rollouts":            merged["rollouts"],
				"kustomizations":      merged["kustomizations"],
				"environments":        merged["environments"],
				"kruiseRollouts":      merged["kruiseRollouts"],
				"rolloutTests":        merged["rolloutTests"],
				"rolloutDependencies": merged["rolloutDependencies"],
				"releaseSources":      merged["releaseSources"],
				"releaseSlices":       merged["releaseSlices"],
			}
			// The hub's own cluster leads the list, named exactly as its
			// rollouts are stamped (sourceClusterAnnotation), so a client joins
			// rollouts to a cluster by name. Spokes follow.
			response["clusters"] = withLocalCluster(clusters, localURL)
			if len(clusterErrors) > 0 {
				response["clusterErrors"] = clusterErrors
			}
			// Hub's own bare keys plus each spoke's, qualified "<cluster>/<key>":
			// a spoke whose list failed must not look like an empty list.
			partialReads = append(partialReads, spokePartialReads...)
			if len(partialReads) > 0 {
				response["partialReads"] = partialReads
			}
			writeJSONWithETag(c, http.StatusOK, response)
		})

		// GET /api/health-checks — every visible rollout's selected
		// HealthChecks, fleet-wide (main_health_checks.go).
		api.GET("/health-checks", handleFleetHealthChecks)

		// GET /api/stats/delivery — deploy / failure / rollback / time-to-healthy
		// figures per env, per day and per 6h slot (main_stats_delivery.go).
		api.GET("/stats/delivery", handleDeliveryStats)

		// GET /api/fleet/clusters — per-cluster facts: k8s, Flux, kuberik
		// controller, nodes, region (main_fleet_clusters.go).
		api.GET("/fleet/clusters", handleFleetClusters)

		api.GET("/rollouts/:namespace/:name", func(c *gin.Context) {
			k8sClient, ok := getK8sReadClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			if !requireRolloutVisibility(c, namespace) {
				return
			}
			name := c.Param("name")

			// Related objects are read with the service account; the caller sees
			// only the kinds they may list themselves (field stays null otherwise).
			can := kubernetes.ReadableKinds(c, "list", namespace,
				kubernetes.KindKustomization, kubernetes.KindOCIRepository, kubernetes.KindHelmRelease,
				kubernetes.KindRolloutGate, kubernetes.KindEnvironment, kubernetes.KindKruiseRollout,
				kubernetes.KindRolloutTest, kubernetes.KindOCIReleaseSource, kubernetes.KindHTTPReleaseSource, kubernetes.KindReleaseSource)

			var (
				rollout           *rolloutv1alpha1.Rollout
				rolloutErr        error
				kustomizationsRaw *kustomizev1.KustomizationList
				ociRepositories   *sourcev1.OCIRepositoryList
				kustomizations    interface{}
				helmReleasesRaw   *unstructured.UnstructuredList
				helmReleases      interface{}
				rolloutGates      interface{}
				environment       interface{}
				kruiseRollout     interface{}
				rolloutTests      interface{}
				imageRepoScanTime string
			)

			// Fan out: rollout fetch is fatal (returns 500 below); the rest log-and-continue.
			// ImagePolicy → ImageRepository chain is sequenced inside the rollout goroutine since
			// it depends on the rollout's release source.
			g, gctx := errgroup.WithContext(c.Request.Context())
			g.Go(func() error {
				r, err := k8sClient.GetRollout(gctx, namespace, name)
				if err != nil {
					rolloutErr = err
					return nil
				}
				rollout = r
				if can[kubernetes.KindOCIRepository] && can[kubernetes.KindRefForSource(kubernetes.RolloutSourceKind(r))] {
					if ri, err := k8sClient.ResolveReleaseImage(gctx, r); err == nil {
						imageRepoScanTime = ri.LastSync
					}
				}
				return nil
			})
			g.Go(func() error {
				if !can[kubernetes.KindKustomization] {
					return nil
				}
				res, err := k8sClient.GetKustomizations(gctx, namespace)
				if err != nil {
					log.Printf("Error fetching kustomizations: %v", err)
					return nil
				}
				kustomizationsRaw = res
				return nil
			})
			g.Go(func() error {
				if !can[kubernetes.KindOCIRepository] {
					return nil
				}
				res, err := k8sClient.GetOCIRepositoriesByRolloutAnnotation(gctx, namespace, name)
				if err != nil {
					log.Printf("Error fetching OCI repositories: %v", err)
					return nil
				}
				ociRepositories = res
				return nil
			})
			g.Go(func() error {
				if !can[kubernetes.KindHelmRelease] {
					return nil
				}
				// A cluster without the HelmRelease CRD answers with an empty list.
				res, err := k8sClient.ListHelmReleases(gctx, namespace)
				if err != nil {
					log.Printf("Error fetching helmreleases: %v", err)
					return nil
				}
				helmReleasesRaw = res
				return nil
			})
			g.Go(func() error {
				if !can[kubernetes.KindRolloutGate] {
					return nil
				}
				res, err := k8sClient.GetRolloutGatesByRolloutReference(gctx, namespace, name)
				if err != nil {
					log.Printf("Error fetching rollout gates: %v", err)
					return nil
				}
				rolloutGates = res
				return nil
			})
			g.Go(func() error {
				if !can[kubernetes.KindEnvironment] {
					return nil
				}
				res, err := k8sClient.GetEnvironmentByRolloutReference(gctx, namespace, name)
				if err != nil {
					log.Printf("Error fetching environment: %v", err)
					return nil
				}
				environment = res
				return nil
			})
			g.Go(func() error {
				if !can[kubernetes.KindKruiseRollout] {
					return nil
				}
				res, err := k8sClient.GetKruiseRollout(gctx, namespace, name)
				if err != nil {
					// KruiseRollout might not exist, that's okay
					return nil
				}
				kruiseRollout = res
				return nil
			})
			g.Go(func() error {
				if !can[kubernetes.KindRolloutTest] {
					return nil
				}
				res, err := k8sClient.GetAllRolloutTests(gctx, namespace)
				if err != nil {
					log.Printf("Error fetching rollout tests: %v", err)
					return nil
				}
				rolloutTests = res
				return nil
			})
			_ = g.Wait()

			if rolloutErr != nil {
				log.Printf("Error fetching rollout: %v", rolloutErr)
				writeUpstreamError(c, "Failed to fetch rollout", rolloutErr)
				return
			}

			// Filter the raw Kustomization list against the OCIRepositories list
			// fetched above — one namespace-scoped OCIRepositories LIST feeds both
			// the "ociRepositories" response field and this filter, instead of the
			// previous two independent LISTs of the same resource (one nested
			// inside GetKustomizationsByRolloutAnnotation, one standalone).
			if kustomizationsRaw != nil {
				oci := ociRepositories
				if oci == nil {
					// OCIRepositories fetch failed independently; still filter by
					// the direct rollout-substitute annotation so the page degrades
					// gracefully instead of losing kustomizations entirely.
					oci = &sourcev1.OCIRepositoryList{}
				}
				filtered := kubernetes.FilterKustomizationsByRolloutAnnotation(kustomizationsRaw, oci, name)
				kustomizations = filtered
				if helmReleasesRaw != nil {
					helmReleases = k8sClient.ResolveHelmReleasesForRollout(c.Request.Context(), helmReleasesRaw, oci, filtered, name)
				}
			} else if helmReleasesRaw != nil {
				helmReleases = k8sClient.ResolveHelmReleasesForRollout(c.Request.Context(), helmReleasesRaw, ociRepositories, nil, name)
			}

			var rolloutOut interface{} = rollout
			if rollout != nil {
				// Stamp the rollout with its source like the list does, on a copy (the cached object is shared).
				stamped := rollout.DeepCopy()
				if stamped.Annotations == nil {
					stamped.Annotations = map[string]string{}
				}
				for k, v := range sourceAnnotations(localDashboardURL(c), localClusterName(c)) {
					stamped.Annotations[k] = v
				}
				rolloutOut = kubernetes.RolloutWithGateKinds{Rollout: stamped, Kinds: k8sClient.GateKindIndex(c.Request.Context())}
			}
			writeJSONWithETag(c, http.StatusOK, gin.H{
				"rollout":           rolloutOut,
				"kustomizations":    kustomizations,
				"helmReleases":      helmReleases,
				"ociRepositories":   ociRepositories,
				"rolloutGates":      rolloutGates,
				"environment":       environment,
				"kruiseRollout":     kruiseRollout,
				"rolloutTests":      rolloutTests,
				"imageRepoScanTime": imageRepoScanTime,
			})
		})

		api.GET("/rollouts/:namespace/:name/environments", func(c *gin.Context) {
			k8sClient, ok := getK8sReadClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			if !requireRolloutVisibility(c, namespace) {
				return
			}

			if !requireKindRead(c, kubernetes.KindEnvironment, "list", namespace) {
				return
			}

			// Get all Environments in the namespace
			environments, err := k8sClient.GetEnvironments(context.Background(), namespace)
			if err != nil {
				log.Printf("Error fetching environments: %v", err)
				writeUpstreamError(c, "Failed to fetch environments", err)
				return
			}

			c.JSON(http.StatusOK, gin.H{
				"environments": environments,
			})
		})

		// Get RolloutTests for a KruiseRollout
		api.GET("/rollouts/:namespace/:name/rollout-tests", func(c *gin.Context) {
			k8sClient, ok := getK8sReadClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			if !requireRolloutVisibility(c, namespace) {
				return
			}
			name := c.Param("name")

			if !requireKindRead(c, kubernetes.KindRolloutTest, "list", namespace) ||
				!requireKindRead(c, kubernetes.KindKruiseRollout, "get", namespace) {
				return
			}

			// Get RolloutTests that reference this KruiseRollout
			rolloutTests, err := k8sClient.GetRolloutTestsByRolloutName(context.Background(), namespace, name)
			if err != nil {
				log.Printf("Error fetching rollout tests: %v", err)
				writeUpstreamError(c, "Failed to fetch rollout tests", err)
				return
			}

			// Try to get the KruiseRollout to get current step info
			// Note: We use interface{} since we don't import kruiserolloutv1beta1 in main.go
			var kruiseRollout interface{}
			kruiseRolloutObj, err := k8sClient.GetKruiseRollout(context.Background(), namespace, name)
			if err != nil {
				// KruiseRollout might not exist, that's okay
				kruiseRollout = nil
			} else {
				kruiseRollout = kruiseRolloutObj
			}

			c.JSON(http.StatusOK, gin.H{
				"rolloutTests":  rolloutTests,
				"kruiseRollout": kruiseRollout,
			})
		})

		registerApprovalRoutes(api)

		api.POST("/rollouts/:namespace/:name/pin", func(c *gin.Context) {
			k8sClient, ok := getK8sWriteClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			name := c.Param("name")

			var pinRequest struct {
				Version     *string `json:"version"`
				Explanation string  `json:"explanation"`
			}
			if err := c.ShouldBindJSON(&pinRequest); err != nil {
				c.JSON(http.StatusBadRequest, gin.H{
					"error":   "Invalid request body",
					"details": err.Error(),
				})
				return
			}

			// Set default explanation if not provided
			explanation := pinRequest.Explanation
			if explanation == "" {
				if pinRequest.Version != nil {
					explanation = fmt.Sprintf("Pinned to version %s", *pinRequest.Version)
				} else {
					explanation = "Cleared version pin"
				}
			}

			// Update the rollout with the new version and explanation
			updatedRollout, err := k8sClient.UpdateRolloutVersion(c.Request.Context(), namespace, name, pinRequest.Version, explanation)
			if err != nil {
				log.Printf("Error updating rollout: %v", err)
				writeUpstreamError(c, "Failed to update rollout version", err)
				return
			}

			c.JSON(http.StatusOK, gin.H{
				"rollout": rolloutWithGateKinds(c, updatedRollout),
			})
		})

		// Add force-deploy annotation to rollout
		api.POST("/rollouts/:namespace/:name/force-deploy", func(c *gin.Context) {
			k8sClient, ok := getK8sWriteClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			name := c.Param("name")

			var forceDeployRequest struct {
				Version string `json:"version" binding:"required"`
				Message string `json:"message"`
			}
			if err := c.ShouldBindJSON(&forceDeployRequest); err != nil {
				c.JSON(http.StatusBadRequest, gin.H{
					"error":   "Invalid request body",
					"details": err.Error(),
				})
				return
			}

			// Set default message if not provided
			message := forceDeployRequest.Message
			if message == "" {
				message = fmt.Sprintf("Force deploy version %s", forceDeployRequest.Version)
			}

			// Add the force-deploy annotation with the specific version and optional message
			updatedRollout, err := k8sClient.AddForceDeployAnnotation(c.Request.Context(), namespace, name, forceDeployRequest.Version, message)
			if err != nil {
				log.Printf("Error adding force-deploy annotation: %v", err)
				writeUpstreamError(c, "Failed to add force-deploy annotation", err)
				return
			}

			c.JSON(http.StatusOK, gin.H{
				"rollout": rolloutWithGateKinds(c, updatedRollout),
			})
		})

		// Add bypass-gates annotation to rollout
		api.POST("/rollouts/:namespace/:name/bypass-gates", func(c *gin.Context) {
			k8sClient, ok := getK8sWriteClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			name := c.Param("name")

			var bypassRequest kubernetes.BypassRequest
			if err := c.ShouldBindJSON(&bypassRequest); err != nil {
				c.JSON(http.StatusBadRequest, gin.H{
					"error":   "Invalid request body",
					"details": err.Error(),
				})
				return
			}

			ctx := c.Request.Context()
			// Read the rollout live with the operator's token so the
			// resourceVersion we lock on is current; list the gates through the
			// shared read client (a read; the write is the patch below).
			gateReader := k8sClient
			if rc, rerr := kubernetes.GetReadClient(c); rerr == nil {
				gateReader = rc
			}
			// The patch locks on resourceVersion, and the controller's status
			// writes bump it too: on a conflict, re-read, re-resolve and re-patch
			// (so the accumulate/union decision is made against the live state)
			// instead of reporting a race as "not a candidate".
			var (
				plan           *kubernetes.BypassPlan
				updatedRollout *rolloutv1alpha1.Rollout
				failMsg        string
			)
			err := retry.RetryOnConflict(retry.DefaultRetry, func() error {
				rollout, err := k8sClient.GetRollout(ctx, namespace, name)
				if err != nil {
					failMsg = "Failed to read rollout"
					return err
				}
				gates, err := gateReader.ListRolloutGates(ctx, namespace)
				if err != nil {
					failMsg = "Failed to list rollout gates"
					return err
				}
				plan, err = kubernetes.ResolveBypass(gates, rollout, bypassRequest)
				if err != nil {
					failMsg = "Failed to resolve bypass"
					return err
				}
				updatedRollout, err = k8sClient.PatchRolloutAnnotations(ctx, rollout, plan.Annotations)
				if err != nil {
					failMsg = "Failed to add bypass-gates annotation"
				}
				return err
			})
			if err != nil {
				var be *kubernetes.BypassError
				if errors.As(err, &be) {
					c.JSON(be.Status, gin.H{"error": be.Message})
					return
				}
				log.Printf("bypass-gates %s/%s: %s: %v", namespace, name, failMsg, err)
				writeUpstreamError(c, failMsg, err)
				return
			}

			c.JSON(http.StatusOK, gin.H{
				"rollout": rolloutWithGateKinds(c, updatedRollout),
				"version": plan.Version,
				"gates":   plan.Gates,
				"scope":   plan.Scope,
			})
		})

		// Change version (pin or unpin + force-deploy) atomically
		api.POST("/rollouts/:namespace/:name/change-version", func(c *gin.Context) {
			k8sClient, ok := getK8sWriteClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			name := c.Param("name")

			var req struct {
				Version string `json:"version" binding:"required"`
				Pin     bool   `json:"pin"`
				Message string `json:"message"`
			}
			if err := c.ShouldBindJSON(&req); err != nil {
				c.JSON(http.StatusBadRequest, gin.H{
					"error":   "Invalid request body",
					"details": err.Error(),
				})
				return
			}

			// Set default message if not provided
			message := req.Message
			if message == "" {
				if req.Pin {
					message = "Pinned version"
				} else {
					message = "Force deploy"
				}
			}

			updatedRollout, err := k8sClient.ChangeVersion(c.Request.Context(), namespace, name, req.Version, req.Pin, message)
			if err != nil {
				log.Printf("Error changing version: %v", err)
				writeUpstreamError(c, "Failed to change version", err)
				return
			}

			c.JSON(http.StatusOK, gin.H{
				"rollout": rolloutWithGateKinds(c, updatedRollout),
			})
		})

		// Add unblock-failed annotation to rollout
		api.POST("/rollouts/:namespace/:name/unblock-failed", func(c *gin.Context) {
			k8sClient, ok := getK8sWriteClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			name := c.Param("name")

			// Add the unblock-failed annotation
			updatedRollout, err := k8sClient.AddUnblockFailedAnnotation(context.Background(), namespace, name)
			if err != nil {
				log.Printf("Error adding unblock-failed annotation: %v", err)
				writeUpstreamError(c, "Failed to add unblock-failed annotation", err)
				return
			}

			c.JSON(http.StatusOK, gin.H{
				"rollout": rolloutWithGateKinds(c, updatedRollout),
			})
		})

		// Mark deployment as successful
		api.POST("/rollouts/:namespace/:name/mark-successful", func(c *gin.Context) {
			k8sClient, ok := getK8sWriteClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			name := c.Param("name")

			var markSuccessfulRequest struct {
				Message string `json:"message"`
			}
			if err := c.ShouldBindJSON(&markSuccessfulRequest); err != nil {
				c.JSON(http.StatusBadRequest, gin.H{
					"error":   "Invalid request body",
					"details": err.Error(),
				})
				return
			}

			// Mark the deployment as successful
			updatedRollout, err := k8sClient.MarkDeploymentSuccessful(context.Background(), namespace, name, markSuccessfulRequest.Message)
			if err != nil {
				log.Printf("Error marking deployment as successful: %v", err)
				writeUpstreamError(c, "Failed to mark deployment as successful", err)
				return
			}

			c.JSON(http.StatusOK, gin.H{
				"rollout": rolloutWithGateKinds(c, updatedRollout),
			})
		})

		// Reconcile all associated Flux resources for a rollout
		api.POST("/rollouts/:namespace/:name/reconcile", func(c *gin.Context) {
			k8sClient, ok := getK8sWriteClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			name := c.Param("name")

			// Reconcile all associated Flux resources
			previousScanTime, err := k8sClient.ReconcileAllFluxResources(context.Background(), namespace, name)
			if err != nil {
				log.Printf("Error reconciling Flux resources: %v", err)
				writeUpstreamError(c, "Failed to reconcile Flux resources", err)
				return
			}

			c.JSON(http.StatusOK, gin.H{
				"message":          "Successfully triggered reconciliation of all associated Flux resources",
				"previousScanTime": previousScanTime,
			})
		})

		// Continue OpenKruise rollout
		api.POST("/rollouts/:namespace/:name/continue", func(c *gin.Context) {
			k8sClient, ok := getK8sWriteClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			kruiseRolloutName := c.Param("name")

			// Parse request body to get Kuberik rollout name
			var req struct {
				KuberikRolloutName string `json:"kuberikRolloutName"`
			}
			if err := c.ShouldBindJSON(&req); err != nil {
				log.Printf("Error parsing continue request body: %v", err)
				c.JSON(http.StatusBadRequest, gin.H{
					"error":   "Invalid request body",
					"details": err.Error(),
				})
				return
			}

			// A new attempt on the Kuberik rollout (the same write as its retry annotation:
			// lastRetryTimestamp and the attempt). HealthChecks are never touched: the
			// earlier failure stays on record and no longer counts.
			if req.KuberikRolloutName != "" {
				_, err := k8sClient.ResetBakeStatusToDeploying(context.Background(), namespace, req.KuberikRolloutName)
				if err != nil {
					log.Printf("Error resetting bake status: %v", err)
					writeUpstreamError(c, "Failed to reset bake status", err)
					return
				}
			}

			// Continue the OpenKruise rollout
			updatedRollout, err := k8sClient.ContinueKruiseRollout(context.Background(), namespace, kruiseRolloutName)
			if err != nil {
				log.Printf("Error continuing kruise rollout: %v", err)
				writeUpstreamError(c, "Failed to continue kruise rollout", err)
				return
			}

			c.JSON(http.StatusOK, gin.H{
				"rollout": updatedRollout,
			})
		})

		// Retry or skip a failed deployment by setting the rollout.kuberik.com/retry
		// annotation on the kuberik Rollout. The annotation value carries the mode:
		//   "retry" (default): re-run failed RolloutTests
		//   "skip":             mark failed RolloutTests as Skipped (treated as passing)
		// The controllers handle the cascade — no direct Kruise patching needed.
		// kruiseRolloutName in the body is legacy and ignored.
		api.POST("/rollouts/:namespace/:name/retry", func(c *gin.Context) {
			k8sClient, ok := getK8sWriteClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			kuberikRolloutName := c.Param("name")

			var req struct {
				KruiseRolloutName string `json:"kruiseRolloutName"`
				TestAction        string `json:"testAction"`
			}
			if err := c.ShouldBindJSON(&req); err != nil {
				c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid request body", "details": err.Error()})
				return
			}

			mode := openkruisev1alpha1.RetryModeRetry
			if req.TestAction == openkruisev1alpha1.RetryModeSkip {
				mode = openkruisev1alpha1.RetryModeSkip
			}

			if err := k8sClient.SetRetryAnnotation(context.Background(), namespace, kuberikRolloutName, mode); err != nil {
				writeUpstreamError(c, "Failed to trigger retry", err)
				return
			}
			c.JSON(http.StatusOK, gin.H{"status": "ok", "action": mode})
		})

		api.GET("/rollouts/:namespace/:name/manifest/:version", func(c *gin.Context) {
			k8sClient, ok := getK8sReadClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			if !requireRolloutVisibility(c, namespace) {
				return
			}
			name := c.Param("name")
			version := c.Param("version")

			// Get Rollout to get the image policy reference
			rollout, err := k8sClient.GetRollout(context.Background(), namespace, name)
			if err != nil {
				log.Printf("Error fetching rollout: %v", err)
				writeUpstreamError(c, "Failed to fetch rollout", err)
				return
			}

			// Resolve the image repository from the rollout's release source
			releaseImage, err := k8sClient.ResolveReleaseImage(context.Background(), rollout)
			if err != nil {
				log.Printf("Error resolving release image: %v", err)
				writeReleaseImageError(c, err)
				return
			}

			var opts []crane.Option
			if releaseImage.SecretName != "" {
				secret, ok := getRegistrySecret(c, k8sClient, namespace, releaseImage.SecretName)
				if !ok {
					return
				}

				// Parse Docker config JSON using the same approach as crane
				reader := bytes.NewReader(secret.Data[".dockerconfigjson"])
				configFile, err := config.LoadFromReader(reader)
				if err != nil {
					log.Printf("Error loading Docker config: %v", err)
					c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to parse Docker config"})
					return
				}

				// Create a keychain that can resolve authentication for any registry
				keychain := &dockerConfigKeychain{config: configFile}
				opts = append(opts, crane.WithAuthFromKeychain(keychain))
			}

			// Get the image contents
			files, err := oci.GetImageContents(
				context.Background(),
				releaseImage.Image,
				version,
				opts...,
			)
			switch {
			case errors.Is(err, oci.ErrNotManifestArtifact):
				// A container image, not manifests: nothing to diff. 404 so the
				// frontend reads it as "no manifests" and offers no diff.
				c.JSON(http.StatusNotFound, gin.H{"error": "This build is not a manifests artifact"})
				return
			case errors.Is(err, oci.ErrManifestTooLarge):
				c.JSON(http.StatusUnprocessableEntity, gin.H{"error": "This build's manifests are too large to show"})
				return
			case err != nil:
				log.Printf("Error fetching image contents: %v", err)
				writeUpstreamError(c, "Failed to fetch image contents", err)
				return
			}

			// Convert files to a map for JSON response
			contents := make(map[string]string)
			for _, file := range files {
				contents[file.Name] = string(file.Content)
			}

			c.JSON(http.StatusOK, gin.H{
				"files": contents,
			})
		})

		// GET /api/rollouts/:namespace/:name/commits?base=<rev>&head=<rev>
		// Returns the commit range between two revisions in the rollout's source
		// repo, via the GitHub App installation (see pkg/githubapp). Requires the
		// rollout's status.source to be a github.com repo URL.
		//
		// ⭐ CACHING, AND THE ONE DISTINCTION IT TURNS ON. Every GitHub call
		// underneath is already conditional (`pkg/githubcache`), so a repeat
		// costs a `304` and no rate-limit budget. This handler adds the second
		// half: when BOTH refs are commit shas the answer is fixed for all time
		// — a range between two immutable objects — so the browser is told it
		// may reuse it. Anything else (a branch name, a tag) is `no-store`,
		// because a cache that serves a stale answer for mutable data is worse
		// than no cache. `private` throughout: this response is scoped to the
		// viewing user's GitHub access and must never land in a shared cache.
		api.GET("/rollouts/:namespace/:name/commits", func(c *gin.Context) {
			k8sClient, ok := getK8sReadClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			if !requireRolloutVisibility(c, namespace) {
				return
			}
			name := c.Param("name")
			base := c.Query("base")
			head := c.Query("head")
			if base == "" || head == "" {
				c.JSON(http.StatusBadRequest, gin.H{"error": "base and head query params are required"})
				return
			}

			rollout, err := k8sClient.GetRollout(context.Background(), namespace, name)
			if err != nil {
				log.Printf("Error fetching rollout: %v", err)
				writeUpstreamError(c, "Failed to fetch rollout", err)
				return
			}

			if rollout.Status.Source == nil {
				c.JSON(http.StatusUnprocessableEntity, gin.H{"error": "Rollout has no source repository"})
				return
			}

			owner, repo, ok := githubapp.ParseRepoURL(*rollout.Status.Source)
			if !ok {
				c.JSON(http.StatusUnprocessableEntity, gin.H{"error": "Rollout source is not a GitHub repository"})
				return
			}

			// Both refs fixed objects => this body can never change.
			immutableRange := githubcache.IsCommitSHA(base) && githubcache.IsCommitSHA(head)
			setCommitsCacheHeaders := func() {
				if immutableRange {
					c.Header("Cache-Control", "private, max-age=600")
				} else {
					c.Header("Cache-Control", "no-store")
				}
			}

			if base == head {
				setCommitsCacheHeaders()
				c.JSON(http.StatusOK, gin.H{"ahead": 0, "behind": 0, "commits": []gin.H{}, "additions": 0, "deletions": 0, "changedFiles": 0})
				return
			}

			// Act on behalf of the viewing user, not the app installation, so the
			// commit range is scoped to what this user can see on GitHub.
			token := githubUserToken(c)
			if token == "" {
				c.JSON(http.StatusUnauthorized, gin.H{"error": "github_not_connected"})
				return
			}
			ghClient, err := githubapp.UserClient(token)
			if err != nil {
				writeUpstreamError(c, "Failed to build GitHub client", err)
				return
			}

			compare := func(b, h string) (*github.CommitsComparison, error) {
				cmp, _, cerr := ghClient.Repositories.CompareCommits(context.Background(), owner, repo, b, h, nil)
				return cmp, cerr
			}

			comparison, err := compare(base, head)
			if err != nil {
				// A user who can't see the repo gets 404/403 from GitHub — surface
				// that as "no access" rather than a generic upstream error.
				var ghErr *github.ErrorResponse
				if errors.As(err, &ghErr) && ghErr.Response != nil {
					switch ghErr.Response.StatusCode {
					case http.StatusNotFound, http.StatusForbidden:
						c.JSON(http.StatusForbidden, gin.H{"error": "github_no_access"})
						return
					case http.StatusUnauthorized:
						// Token revoked — drop it so the UI reconnects.
						clearGitHubTokenCookies(c)
						c.JSON(http.StatusUnauthorized, gin.H{"error": "github_not_connected"})
						return
					}
				}
				log.Printf("Error comparing commits %s...%s in %s/%s: %v", base, head, owner, repo, err)
				c.JSON(http.StatusBadGateway, gin.H{
					"error":   "Failed to fetch commit range from GitHub",
					"details": err.Error(),
				})
				return
			}

			// Direction is inferred from the comparison so every caller (forward
			// deploys AND rollbacks) works with a single base→head convention.
			// When head is *behind* base (a rollback to an older revision), the
			// forward range has no commits; re-fetch the swapped range so we can
			// list the commits that were reverted.
			direction := "same"
			active := comparison
			if comparison.GetAheadBy() > 0 {
				direction = "forward"
			} else if comparison.GetBehindBy() > 0 {
				direction = "rollback"
				if swapped, serr := compare(head, base); serr == nil {
					active = swapped
				}
			}

			commits := make([]gin.H, 0, len(active.Commits))
			for _, commit := range active.Commits {
				var authorLogin, authorURL, avatarURL string
				if commit.Author != nil {
					authorLogin = commit.Author.GetLogin()
					authorURL = commit.Author.GetHTMLURL()
					avatarURL = commit.Author.GetAvatarURL()
				}
				if authorLogin == "" && commit.Commit != nil && commit.Commit.Author != nil {
					authorLogin = commit.Commit.Author.GetName()
				}
				var commitDate string
				if commit.Commit != nil && commit.Commit.Author != nil && commit.Commit.Author.Date != nil {
					commitDate = commit.Commit.Author.Date.Format(time.RFC3339)
				}
				var message string
				if commit.Commit != nil {
					message = commit.Commit.GetMessage()
				}
				commits = append(commits, gin.H{
					"sha":        commit.GetSHA(),
					"message":    message,
					"author":     authorLogin,
					"authorUrl":  authorURL,
					"avatarUrl":  avatarURL,
					"commitDate": commitDate,
					"url":        commit.GetHTMLURL(),
				})
			}

			// Aggregate line stats come free with the comparison (no per-commit
			// fetch), powering compact "+X / −Y · N files" summaries.
			var additions, deletions int
			for _, f := range active.Files {
				additions += f.GetAdditions()
				deletions += f.GetDeletions()
			}

			setCommitsCacheHeaders()
			c.JSON(http.StatusOK, gin.H{
				"direction":    direction,
				"ahead":        comparison.GetAheadBy(),
				"behind":       comparison.GetBehindBy(),
				"commits":      commits,
				"additions":    additions,
				"deletions":    deletions,
				"changedFiles": len(active.Files),
			})
		})

		// New endpoint to fetch the media type for a given version
		api.GET("/rollouts/:namespace/:name/mediatype/:version", func(c *gin.Context) {
			k8sClient, ok := getK8sReadClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			if !requireRolloutVisibility(c, namespace) {
				return
			}
			name := c.Param("name")
			version := c.Param("version")

			rollout, err := k8sClient.GetRollout(context.Background(), namespace, name)
			if err != nil {
				log.Printf("Error fetching rollout: %v", err)
				writeUpstreamError(c, "Failed to fetch rollout", err)
				return
			}

			releaseImage, err := k8sClient.ResolveReleaseImage(context.Background(), rollout)
			if err != nil {
				log.Printf("Error resolving release image: %v", err)
				writeReleaseImageError(c, err)
				return
			}

			var opts []crane.Option
			if releaseImage.SecretName != "" {
				secret, ok := getRegistrySecret(c, k8sClient, namespace, releaseImage.SecretName)
				if !ok {
					return
				}

				// Parse Docker config JSON using the same approach as crane
				reader := bytes.NewReader(secret.Data[".dockerconfigjson"])
				configFile, err := config.LoadFromReader(reader)
				if err != nil {
					log.Printf("Error loading Docker config: %v", err)
					c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to parse Docker config"})
					return
				}

				// Create a keychain that can resolve authentication for any registry
				keychain := &dockerConfigKeychain{config: configFile}
				opts = append(opts, crane.WithAuthFromKeychain(keychain))
			}

			mediaType, err := oci.GetArtifactType(context.Background(), releaseImage.Image, version, opts...)
			if err != nil {
				log.Printf("Error fetching media type: %v", err)
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch media type"})
				return
			}

			c.JSON(http.StatusOK, gin.H{"mediaType": mediaType})
		})

		api.GET("/rollouts/:namespace/:name/annotations/:version", func(c *gin.Context) {
			k8sClient, ok := getK8sReadClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			if !requireRolloutVisibility(c, namespace) {
				return
			}
			name := c.Param("name")
			version := c.Param("version")

			// Get Rollout to get the image policy reference
			rollout, err := k8sClient.GetRollout(context.Background(), namespace, name)
			if err != nil {
				log.Printf("Error fetching rollout: %v", err)
				writeUpstreamError(c, "Failed to fetch rollout", err)
				return
			}

			// Resolve the image repository from the rollout's release source
			releaseImage, err := k8sClient.ResolveReleaseImage(context.Background(), rollout)
			if err != nil {
				log.Printf("Error resolving release image: %v", err)
				writeReleaseImageError(c, err)
				return
			}

			var opts []crane.Option
			if releaseImage.SecretName != "" {
				secret, ok := getRegistrySecret(c, k8sClient, namespace, releaseImage.SecretName)
				if !ok {
					return
				}

				// Parse Docker config JSON using the same approach as crane
				reader := bytes.NewReader(secret.Data[".dockerconfigjson"])
				configFile, err := config.LoadFromReader(reader)
				if err != nil {
					log.Printf("Error loading Docker config: %v", err)
					c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to parse Docker config"})
					return
				}

				// Create a keychain that can resolve authentication for any registry
				keychain := &dockerConfigKeychain{config: configFile}
				opts = append(opts, crane.WithAuthFromKeychain(keychain))
			}

			annotations, err := oci.GetImageAnnotations(context.Background(), releaseImage.Image, version, opts...)
			if err != nil {
				log.Printf("Error fetching annotations: %v", err)
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch annotations"})
				return
			}

			c.JSON(http.StatusOK, gin.H{"annotations": annotations})
		})

		// New endpoint to fetch all available tags from a repository
		api.GET("/rollouts/:namespace/:name/tags", func(c *gin.Context) {
			k8sClient, ok := getK8sReadClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			if !requireRolloutVisibility(c, namespace) {
				return
			}
			name := c.Param("name")

			// Get Rollout to get the image policy reference
			rollout, err := k8sClient.GetRollout(context.Background(), namespace, name)
			if err != nil {
				log.Printf("Error fetching rollout: %v", err)
				writeUpstreamError(c, "Failed to fetch rollout", err)
				return
			}

			// Resolve the image repository from the rollout's release source
			releaseImage, err := k8sClient.ResolveReleaseImage(context.Background(), rollout)
			if err != nil {
				log.Printf("Error resolving release image: %v", err)
				writeReleaseImageError(c, err)
				return
			}

			var opts []crane.Option
			if releaseImage.SecretName != "" {
				secret, ok := getRegistrySecret(c, k8sClient, namespace, releaseImage.SecretName)
				if !ok {
					return
				}

				// Parse Docker config JSON using the same approach as crane
				reader := bytes.NewReader(secret.Data[".dockerconfigjson"])
				configFile, err := config.LoadFromReader(reader)
				if err != nil {
					log.Printf("Error loading Docker config: %v", err)
					c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to parse Docker config"})
					return
				}

				// Create a keychain that can resolve authentication for any registry
				keychain := &dockerConfigKeychain{config: configFile}
				opts = append(opts, crane.WithAuthFromKeychain(keychain))
			}

			// Get all tags from the repository
			tags, err := oci.ListRepositoryTags(context.Background(), releaseImage.Image, opts...)
			if err != nil {
				log.Printf("Error fetching repository tags: %v", err)
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch repository tags"})
				return
			}

			c.JSON(http.StatusOK, gin.H{"tags": tags})
		})

		api.GET("/kustomizations/:namespace/:name/managed-resources", func(c *gin.Context) {
			k8sClient, ok := getK8sReadClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			if !requireRolloutVisibility(c, namespace) {
				return
			}
			name := c.Param("name")
			if !requireKindRead(c, kubernetes.KindKustomization, "get", namespace) {
				return
			}

			// Get managed resources for the Kustomization. This used to be
			// preceded by its own k8sClient.GetKustomization call, made only to
			// build a "debug" response block (dropped below — the frontend never
			// reads it) — GetKustomizationManagedResources already does its own
			// Get of the same Kustomization internally, so that first call was a
			// second GET of the identical object on every request. Its "does the
			// kustomization exist" error case is still covered:
			// GetKustomizationManagedResources returns the same
			// "failed to get kustomization: %w" error, surfaced below.
			managedResources, err := inventoryClient(c, k8sClient).GetKustomizationManagedResources(context.Background(), namespace, name)
			if err != nil {
				log.Printf("Error fetching managed resources: %v", err)
				writeUpstreamError(c, "Failed to fetch managed resources", err)
				return
			}

			// The "object" field on each ManagedResourceStatus IS the full
			// unstructured manifest, and IS read by the frontend — not just for
			// display fields but cast whole (`resource.object as KruiseRollout`,
			// `resource.object as RolloutTest` in
			// frontend/src/routes/rollouts/[cluster]/[namespace]/[name]/+page.svelte
			// and .../history/+page.svelte, plus `.status.readyReplicas`/
			// `.status.replicas` for Deployments and `.spec.hostnames` for
			// HTTPRoutes). Per this task's own instruction, it stays.
			//
			// The "debug" block (hasInventory + every inventory entry ID) is
			// different: grepped every consumer of this endpoint
			// (ResourcesCard.svelte's callers in rollout detail, the history tab,
			// and apps/[name]) and none reads response.debug — only
			// response.managedResources. Dropped; managedResources is untouched.
			response := gin.H{
				"managedResources": managedResources,
			}

			c.JSON(http.StatusOK, response)
		})

		// GET /api/helmreleases/:namespace/:name/managed-resources: the objects a
		// HelmRelease manages (status.inventory, Flux 2.8+), through the same
		// inventory path as the Kustomization endpoint above, plus the
		// HelmRelease's own release summary. A HelmRelease without an inventory
		// answers with an empty list and a hint.
		api.GET("/helmreleases/:namespace/:name/managed-resources", func(c *gin.Context) {
			k8sClient, ok := getK8sReadClient(c)
			if !ok {
				return
			}
			namespace := c.Param("namespace")
			if !requireRolloutVisibility(c, namespace) {
				return
			}
			if !requireKindRead(c, kubernetes.KindHelmRelease, "get", namespace) {
				return
			}
			res, err := inventoryClient(c, k8sClient).GetHelmReleaseManagedResources(context.Background(), namespace, c.Param("name"))
			if err != nil {
				log.Printf("Error fetching helmrelease managed resources: %v", err)
				writeUpstreamError(c, "Failed to fetch helmrelease managed resources", err)
				return
			}
			c.JSON(http.StatusOK, res)
		})

		api.GET("/kustomizations/:namespace/:name/test", func(c *gin.Context) {
			k8sClient, ok := getK8sReadClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			if !requireRolloutVisibility(c, namespace) {
				return
			}
			name := c.Param("name")

			if !requireKindRead(c, kubernetes.KindKustomization, "get", namespace) {
				return
			}

			// Get the Kustomization
			kustomization, err := k8sClient.GetKustomization(context.Background(), namespace, name)
			if err != nil {
				writeUpstreamError(c, "Failed to fetch kustomization", err)
				return
			}

			c.JSON(http.StatusOK, gin.H{
				"name":         kustomization.Name,
				"namespace":    kustomization.Namespace,
				"hasInventory": kustomization.Status.Inventory != nil,
			})
		})

		// Get child resources (ReplicaSets + Pods) for a Deployment
		api.GET("/namespaces/:namespace/deployments/:name/children", func(c *gin.Context) {
			k8sClient, ok := getK8sReadClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			if !requireRolloutVisibility(c, namespace) {
				return
			}
			name := c.Param("name")
			if !requireKindRead(c, kubernetes.KindDeployment, "get", namespace) ||
				!requireKindRead(c, kubernetes.KindReplicaSet, "list", namespace) {
				return
			}
			ctx := context.Background()

			// All the Deployment/ReplicaSet/Pod assembly logic lives in
			// pkg/kubernetes/children.go's BuildDeploymentChildren now
			// (DERIVED-2026-09-04) — shared with the /api/events/stream
			// derived-data path (eventhub.go's attachDerived) so both
			// produce byte-identical JSON for the same deployment from the
			// same cached reads.
			children, err := kubernetes.BuildDeploymentChildren(ctx, k8sClient, namespace, name)
			if err != nil {
				if errors.Is(err, kubernetes.ErrDeploymentNotFound) {
					log.Printf("Error fetching deployment %s/%s: %v", namespace, name, err)
					c.JSON(http.StatusNotFound, gin.H{"error": "Deployment not found"})
					return
				}
				log.Printf("Error building children for deployment %s/%s: %v", namespace, name, err)
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to build deployment children"})
				return
			}

			c.JSON(http.StatusOK, children)
		})

		// New endpoint to fetch health checks for a rollout
		// Check permissions for a rollout action
		api.GET("/rollouts/:namespace/:name/permissions", func(c *gin.Context) {
			namespace := c.Param("namespace")
			name := c.Param("name")
			verb := c.DefaultQuery("verb", "update") // Default to "update" for most actions

			// Read-only dashboard (no sign-in, anonymous writes off): every
			// action would be refused, so say so instead of asking the
			// apiserver what the service account may do.
			if auth.ReadOnly(auth.GetIdentityFromContext(c)) {
				c.JSON(http.StatusOK, gin.H{
					"allowed":  false,
					"verb":     verb,
					"readOnly": true,
					"reason":   auth.ErrAnonymousWritesDisabled.Error(),
					"resource": gin.H{"apiGroup": "kuberik.com", "kind": "Rollout", "name": name, "namespace": namespace},
				})
				return
			}

			k8sClient, ok := getK8sAccessReviewClient(c)
			if !ok {
				return
			}

			allowed, err := k8sClient.CheckRolloutPermission(context.Background(), verb, namespace, name)
			if err != nil {
				log.Printf("Error checking permission: %v", err)
				writeUpstreamError(c, "Failed to check permission", err)
				return
			}

			c.JSON(http.StatusOK, gin.H{
				"allowed": allowed,
				"verb":    verb,
				"resource": gin.H{
					"apiGroup":  "kuberik.com",
					"kind":      "Rollout",
					"name":      name,
					"namespace": namespace,
				},
			})
		})

		// Check permissions for all common rollout actions
		api.GET("/rollouts/:namespace/:name/permissions/all", func(c *gin.Context) {
			namespace := c.Param("namespace")
			name := c.Param("name")

			// Read-only dashboard: every action is off, so the frontend shows
			// its buttons disabled instead of failing on press.
			if auth.ReadOnly(auth.GetIdentityFromContext(c)) {
				c.JSON(http.StatusOK, gin.H{
					"permissions": gin.H{"update": false, "patch": false, "approve": false},
					"readOnly":    true,
					"reason":      auth.ErrAnonymousWritesDisabled.Error(),
					"resource":    gin.H{"apiGroup": "kuberik.com", "kind": "Rollout", "name": name, "namespace": namespace},
				})
				return
			}

			k8sClient, ok := getK8sAccessReviewClient(c)
			if !ok {
				return
			}

			// Check permissions for all common actions
			actions := map[string]string{
				"update": "update", // For pin, change-version, mark-successful, unblock-failed
				"patch":  "patch",  // For force-deploy, bypass-gates (annotation updates)
			}

			permissions := make(map[string]bool)
			// approve = create a RolloutApproval in the namespace (manual approvals API).
			if allowed, err := k8sClient.CheckPermission(context.Background(), "kuberik.com", "rolloutapprovals", "create", namespace, ""); err != nil {
				log.Printf("Error checking permission for approve: %v", err)
				permissions["approve"] = false
			} else {
				permissions["approve"] = allowed
			}
			for action, verb := range actions {
				allowed, err := k8sClient.CheckRolloutPermission(context.Background(), verb, namespace, name)
				if err != nil {
					log.Printf("Error checking permission for %s: %v", action, err)
					permissions[action] = false
				} else {
					permissions[action] = allowed
				}
			}

			c.JSON(http.StatusOK, gin.H{
				"permissions": permissions,
				"resource": gin.H{
					"apiGroup":  "kuberik.com",
					"kind":      "Rollout",
					"name":      name,
					"namespace": namespace,
				},
			})
		})

		api.GET("/rollouts/:namespace/:name/health-checks", func(c *gin.Context) {
			k8sClient, ok := getK8sReadClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			if !requireRolloutVisibility(c, namespace) {
				return
			}
			name := c.Param("name")

			if !requireKindRead(c, kubernetes.KindHealthCheck, "list", namespace) {
				return
			}

			// Get Rollout to get the health check selector
			rollout, err := k8sClient.GetRollout(context.Background(), namespace, name)
			if err != nil {
				log.Printf("Error fetching rollout: %v", err)
				writeUpstreamError(c, "Failed to fetch rollout", err)
				return
			}

			// Get health checks that match the rollout's health selector
			healthChecks, err := k8sClient.GetHealthChecksBySelector(context.Background(), namespace, rollout.Spec.HealthCheckSelector)
			if err != nil {
				log.Printf("Error fetching health checks: %v", err)
				writeUpstreamError(c, "Failed to fetch health checks", err)
				return
			}

			// Add debug information about namespace search
			debugInfo := gin.H{
				"rolloutNamespace":       namespace,
				"hasHealthCheckSelector": rollout.Spec.HealthCheckSelector != nil,
			}

			if rollout.Spec.HealthCheckSelector != nil {
				debugInfo["hasNamespaceSelector"] = rollout.Spec.HealthCheckSelector.NamespaceSelector != nil
				if rollout.Spec.HealthCheckSelector.NamespaceSelector != nil {
					debugInfo["namespaceSelectorType"] = "configured"
				} else {
					debugInfo["namespaceSelectorType"] = "current namespace only"
				}
			}

			resp := gin.H{
				"healthChecks": healthChecks,
				"debug":        debugInfo,
			}
			// The checks generated for the RolloutStepChecks of a Kruise Rollout (the page
			// passes a selector per Kruise Rollout): separate from healthChecks, which are
			// the Rollout's own.
			if sels := c.QueryArray("stepSelector"); len(sels) > 0 {
				stepChecks, err := stepHealthChecksFor(c.Request.Context(), k8sClient.GetHealthChecksBySelector, namespace, sels)
				if err != nil {
					log.Printf("Error fetching step health checks: %v", err)
					writeUpstreamError(c, "Failed to fetch step health checks", err)
					return
				}
				resp["stepHealthChecks"] = stepChecks
			}
			c.JSON(http.StatusOK, resp)
		})

		// Dependency breaks a manual rollback to ?tag= would cause (warning source).
		api.GET("/rollouts/:namespace/:name/rollback-check", handleRollbackCheck)

		// Get events for a specific rollout
		api.GET("/rollouts/:namespace/:name/events", func(c *gin.Context) {
			k8sClient, ok := getK8sReadClient(c)
			if !ok {
				return
			}
			namespace := c.Param("namespace")
			if !requireRolloutVisibility(c, namespace) {
				return
			}
			name := c.Param("name")

			if !requireKindRead(c, kubernetes.KindCoreEvent, "list", namespace) {
				return
			}

			events, err := k8sClient.GetEventsForRollout(context.Background(), namespace, name)
			if err != nil {
				log.Printf("Error fetching events: %v", err)
				writeUpstreamError(c, "Failed to fetch events", err)
				return
			}
			c.JSON(http.StatusOK, gin.H{"events": events})
		})

		// Get schedules for a specific rollout
		api.GET("/rollouts/:namespace/:name/schedules", func(c *gin.Context) {
			k8sClient, ok := getK8sReadClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			if !requireRolloutVisibility(c, namespace) {
				return
			}
			name := c.Param("name")

			if !requireKindRead(c, kubernetes.KindRolloutSchedule, "list", namespace) {
				return
			}

			// Get the rollout to get its labels
			rollout, err := k8sClient.GetRollout(context.Background(), namespace, name)
			if err != nil {
				log.Printf("Error fetching rollout: %v", err)
				writeUpstreamError(c, "Failed to fetch rollout", err)
				return
			}

			// Get the namespace to get its labels
			namespaceObj, err := k8sClient.GetClientset().CoreV1().Namespaces().Get(context.Background(), namespace, metav1.GetOptions{})
			if err != nil {
				log.Printf("Error fetching namespace: %v", err)
				writeUpstreamError(c, "Failed to fetch namespace", err)
				return
			}

			// Get RolloutSchedules in this namespace that match the rollout
			rolloutSchedules, err := k8sClient.GetRolloutSchedulesByRollout(context.Background(), namespace, name, rollout.Labels)
			if err != nil {
				log.Printf("Error fetching rollout schedules: %v", err)
			}

			// Get ClusterRolloutSchedules that match the rollout
			clusterSchedules, err := k8sClient.GetClusterRolloutSchedulesByRollout(context.Background(), namespace, name, rollout.Labels, namespaceObj.Labels)
			if err != nil {
				log.Printf("Error fetching cluster rollout schedules: %v", err)
			}
			if !kubernetes.ReadableKinds(c, "list", "", kubernetes.KindClusterSchedule)[kubernetes.KindClusterSchedule] {
				clusterSchedules = nil
			}

			c.JSON(http.StatusOK, gin.H{
				"rolloutSchedules":        rolloutSchedules,
				"clusterRolloutSchedules": clusterSchedules,
			})
		})

		// Get all schedules in a namespace
		api.GET("/schedules", func(c *gin.Context) {
			k8sClient, ok := getK8sReadClient(c)
			if !ok {
				return
			}

			namespace := c.DefaultQuery("namespace", "all")
			allNamespaces := namespace == "all" || namespace == "*" || namespace == ""

			var rolloutSchedules *rolloutv1alpha1.RolloutScheduleList
			var err error

			if allNamespaces {
				rolloutSchedules, err = k8sClient.GetRolloutSchedulesAllNamespaces(context.Background())
			} else {
				if !requireRolloutVisibility(c, namespace) {
					return
				}
				rolloutSchedules, err = k8sClient.GetRolloutSchedules(context.Background(), namespace)
			}

			if err != nil {
				log.Printf("Error fetching rollout schedules: %v", err)
				writeUpstreamError(c, "Failed to fetch rollout schedules", err)
				return
			}

			// Cluster-wide response, same per-user visibility rule as GET
			// /api/rollouts — trim to namespaces the caller may list rollouts in.
			// No-op for the single-namespace branch above (already gated by
			// requireRolloutVisibility) and for service-account requests.
			if allNamespaces {
				nsSet := map[string]struct{}{}
				for _, s := range rolloutSchedules.Items {
					nsSet[s.Namespace] = struct{}{}
				}
				namespaces := make([]string, 0, len(nsSet))
				for ns := range nsSet {
					namespaces = append(namespaces, ns)
				}
				allowedNS, visErr := kubernetes.AllowedNamespaces(c, namespaces)
				if visErr != nil {
					log.Printf("Error checking namespace visibility: %v", visErr)
					c.JSON(http.StatusInternalServerError, gin.H{
						"error":   "Failed to check namespace visibility",
						"details": visErr.Error(),
					})
					return
				}
				rolloutSchedules.Items = kubernetes.FilterByNamespace(rolloutSchedules.Items, func(s rolloutv1alpha1.RolloutSchedule) string { return s.Namespace }, allowedNS)
				rolloutSchedules.Items = kubernetes.FilterListByKind(c, kubernetes.KindRolloutSchedule, rolloutSchedules.Items, func(s rolloutv1alpha1.RolloutSchedule) string { return s.Namespace })
			} else if !requireKindRead(c, kubernetes.KindRolloutSchedule, "list", namespace) {
				return
			}

			// Always get cluster schedules (they're cluster-scoped)
			clusterSchedules, err := k8sClient.GetClusterRolloutSchedules(context.Background())
			if err != nil {
				log.Printf("Error fetching cluster schedules: %v", err)
			}
			if !kubernetes.ReadableKinds(c, "list", "", kubernetes.KindClusterSchedule)[kubernetes.KindClusterSchedule] {
				clusterSchedules = nil
			}

			c.JSON(http.StatusOK, gin.H{
				"rolloutSchedules":        rolloutSchedules,
				"clusterRolloutSchedules": clusterSchedules,
			})
		})

		// Stream fleet change events (add/update/delete on the informer
		// cache's cached types — pkg/kubernetes/cache.go's cachedByObject)
		// using Server-Sent Events. PERF-2026-09-04 §C.6/C.7: lets the
		// frontend invalidate its TanStack queries the instant something
		// changes instead of polling on a timer. Same SSE plumbing as the
		// pod-logs stream below (gin-contrib/sse, manual flush, excluded
		// from gzip above).
		//
		// MULTI-CLUSTER: every hub-facing connection also subscribes to
		// each known spoke's own GET /api/events/stream and merges those
		// events in, tagged by cluster — so a spoke-hosted rollout refreshes
		// live instead of only at the 60s safety-net poll. The actual
		// merge/reconnect/tagging engine is pkg/kubernetes/multistream.go's
		// RunMultiStream (unit-tested there with an httptest SSE spoke);
		// this handler only does discovery (same as GET /api/clusters) and
		// turns RunMultiStream's callbacks into SSE bytes.
		//
		// If this request already carries the fan-out header, it IS a
		// spoke leg (the hub calling us) — skip spoke discovery entirely so
		// hub↔spoke subscriptions can't cycle; this instance then streams
		// local-only, exactly as every dashboard did before this feature.
		api.GET("/events/stream", func(c *gin.Context) {
			token := auth.GetTokenFromContext(c)
			localName := localClusterName(c)

			// Concurrent-subscriber caps (2026-09-04 incident — see
			// eventStreamIdentity's doc comment): register with the hub,
			// and possibly evict this identity's own oldest stream or
			// refuse outright, BEFORE writing a single SSE byte. That
			// ordering matters — once the 200 + SSE headers below are on
			// the wire there is no way to turn this into a 503 anymore.
			localID, localCh, ok := eventStreamTryRegister(c, kubernetes.Hub, eventStreamIdentity(c, token))
			if !ok {
				return
			}

			// Read client for both spoke discovery (below) and hydrating
			// ChangeEvent.Object on this process's own local events
			// (EVENTS-2026-09-04 Part 2, kubernetes.AttachObjects) — fetched
			// unconditionally, including on a fan-out leg, because a spoke
			// must attach objects to its OWN local events before the hub
			// ever sees them (the hub only forwards a spoke's batch
			// unchanged, it never re-hydrates it). A failure here is
			// best-effort, same as before this field existed: the stream
			// still runs, just local-only and without embedded objects —
			// AttachObjects itself treats a nil client as a no-op.
			localReadClient, readClientErr := kubernetes.GetReadClient(c)
			if readClientErr != nil {
				log.Printf("events/stream: read client unavailable, streaming local-only without embedded objects: %v", readClientErr)
			}

			var spokes []kubernetes.ClusterSpec
			if c.GetHeader(fanoutHeader) == "" {
				var envsJSON json.RawMessage
				var envReadErr error
				if readClientErr == nil {
					if envs, err := localReadClient.GetEnvironmentsAllNamespaces(c.Request.Context()); err != nil {
						envReadErr = err
						log.Printf("events/stream: spoke discovery failed, continuing without environment-discovered spokes: %v", err)
					} else {
						envsJSON = marshalToRaw(envs)
					}
				}
				// Non-blocking on purpose — discovery must not gate
				// the first SSE byte (PERF-2026-09-10).
				discovered := discoverClustersNonBlocking(c.Request.Context(), envsJSON, localDashboardURL(c), token)
				if (readClientErr == nil && envReadErr == nil) || len(discovered) > 0 {
					registry.put(discovered)
				}
				spokes = make([]kubernetes.ClusterSpec, len(discovered))
				for i, d := range discovered {
					spokes[i] = kubernetes.ClusterSpec{Name: d.Name, URL: d.URL}
				}
			}

			c.Header("Content-Type", sse.ContentType)
			c.Header("Cache-Control", "no-cache")
			c.Header("Connection", "keep-alive")
			c.Header("X-Accel-Buffering", "no")

			flush := func() {
				if f, ok := c.Writer.(http.Flusher); ok {
					f.Flush()
				}
			}
			// Put bytes on the wire before the first event: a proxy in front of
			// this process (the Envoy gateway, vite's dev proxy) holds a
			// headers-only chunked response until the first body byte, which on
			// a quiet cluster meant the browser saw no "open" for up to 30 s and
			// kept polling at the stream-down cadence meanwhile. A comment line
			// is invisible to EventSource but is a body byte to every proxy.
			c.Writer.Write([]byte("retry: 5000\n: connected\n\n"))
			flush() // establish the connection immediately

			kubernetes.RunMultiStream(c.Request.Context(), kubernetes.MultiStreamOptions{
				LocalName:         localName,
				LocalClientID:     localID,
				LocalClientCh:     localCh,
				Spokes:            spokes,
				Token:             token,
				FanoutHeader:      fanoutHeader,
				HTTPClient:        &http.Client{Transport: fanoutTransport},
				HeartbeatInterval: 30 * time.Second,
				Filter: func(events []kubernetes.ChangeEvent) []kubernetes.ChangeEvent {
					// Object attach runs BEFORE the visibility filter so an
					// event the caller may not see is dropped object and
					// all — the filter drops the whole ChangeEvent either
					// way, but doing the (cheap, cache-backed) Get first
					// keeps the two concerns in the same order the doc
					// comments on both functions already describe them.
					events = kubernetes.AttachObjects(c.Request.Context(), localReadClient, events)
					return kubernetes.FilterEventsByVisibility(c, events)
				},
			}, kubernetes.MultiStreamHandlers{
				OnChanges: func(events []kubernetes.ChangeEvent) {
					data, err := json.Marshal(events)
					if err != nil {
						return
					}
					sse.Encode(c.Writer, sse.Event{Event: "changes", Data: string(data)})
					flush()
				},
				OnClusters: func(clusters map[string]bool) {
					data, err := json.Marshal(clusters)
					if err != nil {
						return
					}
					sse.Encode(c.Writer, sse.Event{Event: "clusters", Data: string(data)})
					flush()
				},
				OnHeartbeat: func() {
					sse.Encode(c.Writer, sse.Event{Event: "heartbeat", Data: "{}"})
					flush()
				},
				OnLocalDropped: func() {
					// Local hub dropped us for backpressure — our buffer was
					// full, meaning we weren't draining fast enough (dead
					// tab, slow network). `retry:` tells the browser's
					// EventSource how long to wait before it reconnects on
					// its own; a fresh connection gets a clean buffer rather
					// than this one growing forever.
					c.Writer.Write([]byte("retry: 5000\n\n"))
					flush()
				},
			})
		})

		// Stream pod logs using Server-Sent Events
		api.GET("/rollouts/:namespace/:name/pods/logs", func(c *gin.Context) {
			k8sClient, ok := getK8sReadClient(c)
			if !ok {
				return
			}

			namespace := c.Param("namespace")
			if !requireRolloutVisibility(c, namespace) {
				return
			}
			name := c.Param("name")
			filterType := c.DefaultQuery("type", "")
			podName := c.Query("pod")
			containerName := c.DefaultQuery("container", "")

			// Set headers for SSE
			c.Header("Content-Type", sse.ContentType)
			c.Header("Cache-Control", "no-cache")
			c.Header("Connection", "keep-alive")
			c.Header("X-Accel-Buffering", "no")
			c.Writer.Header().Set("X-Timeout", "0")
			// Additional headers to prevent timeouts
			c.Writer.Header().Set("Keep-Alive", "timeout=60")
			c.Writer.Header().Set("X-Accel-Buffering", "no") // Disable nginx buffering

			// Ensure we can flush
			if flusher, ok := c.Writer.(http.Flusher); ok {
				flusher.Flush() // Initial flush to establish connection
			}

			// If specific pod is requested, stream only that pod (simple case)
			if podName != "" {
				clientset := k8sClient.GetClientset()
				if clientset == nil {
					sse.Encode(c.Writer, sse.Event{
						Event: "error",
						Data:  "Clientset not available",
					})
					if flusher, ok := c.Writer.(http.Flusher); ok {
						flusher.Flush()
					}
					return
				}

				opts := &corev1.PodLogOptions{
					Container: containerName,
					Follow:    true,
				}

				// If since timestamp is provided, fetch logs from that time
				if sinceStr := c.Query("since"); sinceStr != "" {
					if sinceMs, err := strconv.ParseInt(sinceStr, 10, 64); err == nil {
						// Convert milliseconds to seconds for Kubernetes API
						sinceTime := metav1.NewTime(time.Unix(sinceMs/1000, (sinceMs%1000)*1000000))
						opts.SinceTime = &sinceTime
					}
				}

				req := clientset.CoreV1().Pods(namespace).GetLogs(podName, opts)
				stream, err := req.Stream(context.Background())
				if err != nil {
					sse.Encode(c.Writer, sse.Event{
						Event: "error",
						Data:  fmt.Sprintf("Failed to stream logs: %v", err),
					})
					if flusher, ok := c.Writer.(http.Flusher); ok {
						flusher.Flush()
					}
					return
				}
				defer stream.Close()

				scanner := bufio.NewScanner(stream)
				for scanner.Scan() {
					if c.Request.Context().Err() != nil {
						return
					}
					line := scanner.Text()
					if line != "" {
						logLine := map[string]string{
							"pod":       podName,
							"container": containerName,
							"type":      filterType,
							"line":      line,
						}
						if jsonBytes, err := json.Marshal(logLine); err == nil {
							sse.Encode(c.Writer, sse.Event{
								Event: "log",
								Data:  string(jsonBytes),
							})
							if flusher, ok := c.Writer.(http.Flusher); ok {
								flusher.Flush()
							}
						}
					}
				}
				return
			}

			// Use the refactored log streaming service
			// For SSE, we need a context that doesn't timeout, but we still check
			// the request context to detect client disconnection
			requestCtx := c.Request.Context()
			// Create a context that won't be cancelled by request timeout
			// but will be cancelled if the request context is cancelled (client disconnect)
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()

			// Monitor request context for client disconnection
			go func() {
				<-requestCtx.Done()
				cancel()
			}()

			// Get the rollout to find current version tag
			rollout, err := k8sClient.GetRollout(context.Background(), namespace, name)
			if err != nil {
				sse.Encode(c.Writer, sse.Event{
					Event: "error",
					Data:  fmt.Sprintf("Failed to fetch rollout: %v", err),
				})
				if flusher, ok := c.Writer.(http.Flusher); ok {
					flusher.Flush()
				}
				return
			}

			var currentVersionTag string
			if len(rollout.Status.History) > 0 {
				currentVersionTag = rollout.Status.History[0].Version.Tag
			}

			// Parse since timestamp if provided
			var sinceTime *time.Time
			if sinceStr := c.Query("since"); sinceStr != "" {
				if sinceMs, err := strconv.ParseInt(sinceStr, 10, 64); err == nil {
					t := time.Unix(sinceMs/1000, (sinceMs%1000)*1000000)
					sinceTime = &t
				}
			}

			// Create pod discovery and log streamer
			discovery := logs.NewPodDiscovery(k8sClient, namespace, name, currentVersionTag, filterType)
			streamer := logs.NewLogStreamer(k8sClient, discovery, ctx, sinceTime)

			// Start streaming
			if err := streamer.Start(); err != nil {
				sse.Encode(c.Writer, sse.Event{
					Event: "error",
					Data:  fmt.Sprintf("Failed to start streaming: %v", err),
				})
				if flusher, ok := c.Writer.(http.Flusher); ok {
					flusher.Flush()
				}
				return
			}
			defer streamer.Stop()

			// SSE writer goroutine
			sseChan := streamer.GetSSEChannel()
			var wg sync.WaitGroup
			var messagesSent int64

			wg.Add(1)
			go func() {
				defer wg.Done()
				for {
					select {
					case <-ctx.Done():
						return
					case msg, ok := <-sseChan:
						if !ok {
							return
						}
						func() {
							defer func() {
								if r := recover(); r != nil {
									// Panic while sending SSE event
								}
							}()
							messagesSent++

							// Use gin-contrib/sse for proper SSE encoding
							if err := sse.Encode(c.Writer, sse.Event{
								Event: msg.Event,
								Data:  msg.Data,
							}); err != nil {
								return
							}

							// Flush every message to ensure real-time delivery
							if flusher, ok := c.Writer.(http.Flusher); ok {
								flusher.Flush()
							}
						}()
					}
				}
			}()

			// Send initial keepalive immediately to establish connection
			streamer.SendKeepalive()

			// Keepalive ticker - send every 10 seconds to prevent timeouts
			ticker := time.NewTicker(10 * time.Second)
			defer ticker.Stop()

			keepaliveCount := 1 // Start at 1 since we sent initial

			for {
				select {
				case <-ctx.Done():
					return
				case <-ticker.C:
					keepaliveCount++
					streamer.SendKeepalive()
				}
			}
		})
	}

	// Serve frontend
	r.Use(static.Serve("/", static.LocalFile(os.Getenv("KO_DATA_PATH"), false)))
	r.NoRoute(func(c *gin.Context) {
		// Unknown API paths must not fall into the SPA shell: clients get a
		// real 404 with the usual JSON error shape.
		if p := c.Request.URL.Path; p == "/api" || strings.HasPrefix(p, "/api/") {
			c.JSON(http.StatusNotFound, gin.H{"error": "not found"})
			return
		}
		c.File(filepath.Join(os.Getenv("KO_DATA_PATH"), "index.html"))
	})

	return r
}

// configureLogging quiets startup noise: controller-runtime prints a long
// stack trace unless a logr backend is set, and Gin logs every route in debug
// mode. klog is already a dependency; GIN_MODE overrides the release default.
// The [GIN] access log stays on (gin.Default's Logger works in release mode).
func configureLogging() {
	ctrl.SetLogger(klog.NewKlogr())
	if os.Getenv(gin.EnvGinMode) == "" {
		gin.SetMode(gin.ReleaseMode)
	}
}

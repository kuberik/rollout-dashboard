package auth

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"strings"
	"sync"
	"sync/atomic"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/gin-gonic/gin"
)

// Sign-in and Kubernetes access.
//
// With sign-in configured (an OIDC issuer), the dashboard verifies each
// user's ID token itself (signature via the issuer's JWKS, issuer, audience,
// expiry) and calls Kubernetes with its own service account plus
// Impersonate-User/Impersonate-Group headers. kube-apiserver needs no OIDC
// setup; RBAC still decides as the user. The token never reaches the
// apiserver; it is only forwarded to spoke dashboards, which verify it again.
//
// Without sign-in, every request runs as the dashboard's service account.

// IdentityContextKey holds the verified *Identity.
const IdentityContextKey = "kuberik_identity"

// Identity is the Kubernetes user a verified token maps to.
type Identity struct {
	Username string
	Groups   []string
}

// OIDCConfig configures token verification and claim mapping. The
// claim/prefix knobs mirror kube-apiserver's --oidc-username-claim,
// --oidc-groups-claim, --oidc-username-prefix and --oidc-groups-prefix, so a
// RoleBinding written for one mode works unchanged in the other.
type OIDCConfig struct {
	IssuerURL      string
	ClientID       string
	UsernameClaim  string
	GroupsClaim    string
	UsernamePrefix string
	GroupsPrefix   string
}

// ErrUnauthenticated means the request carries no verified user identity.
var ErrUnauthenticated = errors.New("unauthenticated: sign-in is configured but the request has no verified identity")

var enabled atomic.Bool

// Enabled reports whether sign-in (and so impersonation) is configured.
func Enabled() bool { return enabled.Load() }

// SetEnabled turns sign-in on or off. Exposed for startup and tests.
func SetEnabled(on bool) { enabled.Store(on) }

// ConfigFromEnv reads the OIDC settings. No AUTH_OIDC_ISSUER_URL means no
// sign-in (nil config): every request runs as the service account.
func ConfigFromEnv() (*OIDCConfig, error) {
	cfg := &OIDCConfig{
		IssuerURL:      os.Getenv("AUTH_OIDC_ISSUER_URL"),
		ClientID:       os.Getenv("AUTH_OIDC_CLIENT_ID"),
		UsernameClaim:  envOr("AUTH_OIDC_USERNAME_CLAIM", "email"),
		GroupsClaim:    envOr("AUTH_OIDC_GROUPS_CLAIM", "groups"),
		UsernamePrefix: os.Getenv("AUTH_OIDC_USERNAME_PREFIX"),
		GroupsPrefix:   os.Getenv("AUTH_OIDC_GROUPS_PREFIX"),
	}
	if cfg.IssuerURL == "" {
		return nil, nil
	}
	if cfg.ClientID == "" {
		return nil, fmt.Errorf("AUTH_OIDC_ISSUER_URL is set but AUTH_OIDC_CLIENT_ID is not")
	}
	return cfg, nil
}

func envOr(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

// TokenVerifier turns a raw bearer token into the identity to impersonate.
type TokenVerifier interface {
	Verify(ctx context.Context, raw string) (*Identity, error)
}

// Verifier checks OIDC ID tokens and maps their claims to an Identity.
type Verifier struct {
	cfg OIDCConfig

	mu       sync.Mutex
	verifier *oidc.IDTokenVerifier
	// newVerifier builds the go-oidc verifier; discovery against the issuer
	// is retried on every request until it succeeds once, so a dashboard
	// that starts before its IdP is reachable recovers by itself.
	newVerifier func(ctx context.Context) (*oidc.IDTokenVerifier, error)
}

// NewVerifier returns a Verifier that discovers the issuer's JWKS lazily.
func NewVerifier(cfg OIDCConfig) *Verifier {
	v := &Verifier{cfg: cfg}
	v.newVerifier = func(ctx context.Context) (*oidc.IDTokenVerifier, error) {
		provider, err := oidc.NewProvider(ctx, cfg.IssuerURL)
		if err != nil {
			return nil, fmt.Errorf("OIDC discovery for %s: %w", cfg.IssuerURL, err)
		}
		return provider.Verifier(&oidc.Config{ClientID: cfg.ClientID}), nil
	}
	return v
}

// NewVerifierWithKeySet builds a Verifier around a fixed key set (tests).
func NewVerifierWithKeySet(cfg OIDCConfig, keySet oidc.KeySet) *Verifier {
	verifier := oidc.NewVerifier(cfg.IssuerURL, keySet, &oidc.Config{ClientID: cfg.ClientID})
	return &Verifier{cfg: cfg, verifier: verifier}
}

func (v *Verifier) idTokenVerifier(ctx context.Context) (*oidc.IDTokenVerifier, error) {
	v.mu.Lock()
	defer v.mu.Unlock()
	if v.verifier != nil {
		return v.verifier, nil
	}
	// Discovery outlives the request that triggers it: go-oidc's remote key
	// set keeps using this context to refresh keys.
	verifier, err := v.newVerifier(oidc.ClientContext(context.WithoutCancel(ctx), http.DefaultClient))
	if err != nil {
		return nil, err
	}
	v.verifier = verifier
	return verifier, nil
}

// Verify checks the raw ID token (signature, issuer, audience, expiry) and
// returns the Kubernetes identity its claims map to.
func (v *Verifier) Verify(ctx context.Context, raw string) (*Identity, error) {
	verifier, err := v.idTokenVerifier(ctx)
	if err != nil {
		return nil, err
	}
	token, err := verifier.Verify(ctx, raw)
	if err != nil {
		return nil, err
	}
	var claims map[string]any
	if err := token.Claims(&claims); err != nil {
		return nil, fmt.Errorf("decode claims: %w", err)
	}
	return v.identityFromClaims(claims)
}

func (v *Verifier) identityFromClaims(claims map[string]any) (*Identity, error) {
	name, _ := claims[v.cfg.UsernameClaim].(string)
	if name == "" {
		return nil, fmt.Errorf("token has no %q claim", v.cfg.UsernameClaim)
	}
	// Same rule as kube-apiserver: an email is only an identity once the IdP
	// says it is verified.
	if v.cfg.UsernameClaim == "email" {
		if verified, present := claims["email_verified"]; present && verified != true {
			return nil, fmt.Errorf("token email %q is not verified", name)
		}
	}
	username := v.cfg.UsernamePrefix + name
	// The dashboard may impersonate anyone; never let an IdP-controlled value
	// name a built-in identity (system:admin, system:serviceaccount:…).
	if strings.HasPrefix(username, "system:") {
		return nil, fmt.Errorf("username %q is reserved", username)
	}

	var groups []string
	switch g := claims[v.cfg.GroupsClaim].(type) {
	case string:
		groups = []string{g}
	case []any:
		for _, item := range g {
			if s, ok := item.(string); ok {
				groups = append(groups, s)
			}
		}
	case nil:
		if names, ok := claims["_claim_names"].(map[string]any); ok {
			if _, overage := names[v.cfg.GroupsClaim]; overage {
				log.Printf("auth: token for %q has too many groups to embed (%q points to an external source); continuing with the user only. Bind RBAC to the user or filter groups in the IdP.", username, v.cfg.GroupsClaim)
			}
		}
	}

	out := make([]string, 0, len(groups))
	for _, g := range groups {
		g = v.cfg.GroupsPrefix + g
		// system:masters and friends would turn an IdP group name into
		// cluster-admin; kube-apiserver's own OIDC authenticator never
		// produces them either.
		if g == "" || strings.HasPrefix(g, "system:") {
			continue
		}
		out = append(out, g)
	}
	return &Identity{Username: username, Groups: out}, nil
}

// RequireIdentityMiddleware verifies the request's OIDC token and stores the resulting Identity. Requests without a valid token are
// rejected with 401 — there is no service-account fallback for user traffic.
// Only the token from ExtractTokenMiddleware counts; identity headers such as
// X-Auth-Request-User or X-Forwarded-Email are never read. Paths in skip are
// served without a token (liveness checks).
func RequireIdentityMiddleware(v TokenVerifier, skip ...string) gin.HandlerFunc {
	skipped := make(map[string]bool, len(skip))
	for _, p := range skip {
		skipped[p] = true
	}
	return func(c *gin.Context) {
		if skipped[c.Request.URL.Path] {
			c.Next()
			return
		}
		token := GetTokenFromContext(c)
		if token == "" {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"error":   "unauthorized",
				"details": "sign-in required",
			})
			return
		}
		id, err := v.Verify(c.Request.Context(), token)
		if err != nil {
			log.Printf("auth: rejected token: %v", err)
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"error":   "unauthorized",
				"details": "invalid or expired token",
			})
			return
		}
		c.Set(IdentityContextKey, id)
		c.Next()
	}
}

// GetIdentityFromContext returns the verified identity, or nil.
func GetIdentityFromContext(c *gin.Context) *Identity {
	if v, ok := c.Get(IdentityContextKey); ok {
		if id, ok := v.(*Identity); ok {
			return id
		}
	}
	return nil
}

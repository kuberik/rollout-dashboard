package auth

import (
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/gin-gonic/gin"
	jose "github.com/go-jose/go-jose/v4"
)

const (
	testIssuer   = "https://issuer.example.com"
	testClientID = "kuberik-dashboard"
)

// fakeIssuer signs ID tokens with an RSA key whose public half the verifier
// trusts — the issuer side of an OIDC login, without an IdP.
type fakeIssuer struct {
	t   *testing.T
	key *rsa.PrivateKey
}

func newFakeIssuer(t *testing.T) *fakeIssuer {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	return &fakeIssuer{t: t, key: key}
}

func (f *fakeIssuer) sign(claims map[string]any) string {
	f.t.Helper()
	signer, err := jose.NewSigner(jose.SigningKey{Algorithm: jose.RS256, Key: f.key}, (&jose.SignerOptions{}).WithType("JWT").WithHeader("kid", "test"))
	if err != nil {
		f.t.Fatal(err)
	}
	payload, _ := json.Marshal(claims)
	jws, err := signer.Sign(payload)
	if err != nil {
		f.t.Fatal(err)
	}
	raw, err := jws.CompactSerialize()
	if err != nil {
		f.t.Fatal(err)
	}
	return raw
}

func validClaims() map[string]any {
	now := time.Now()
	return map[string]any{
		"iss":            testIssuer,
		"aud":            testClientID,
		"sub":            "user-1",
		"email":          "alice@example.com",
		"email_verified": true,
		"groups":         []string{"team-a", "kuberik-operators"},
		"iat":            now.Unix(),
		"exp":            now.Add(time.Hour).Unix(),
	}
}

func testConfig() OIDCConfig {
	return OIDCConfig{IssuerURL: testIssuer, ClientID: testClientID, UsernameClaim: "email", GroupsClaim: "groups"}
}

func (f *fakeIssuer) verifier(cfg OIDCConfig) *Verifier {
	return NewVerifierWithKeySet(cfg, &oidc.StaticKeySet{PublicKeys: []crypto.PublicKey{&f.key.PublicKey}})
}

func TestVerify(t *testing.T) {
	iss := newFakeIssuer(t)
	other := newFakeIssuer(t)
	v := iss.verifier(testConfig())

	with := func(mod func(map[string]any)) map[string]any {
		c := validClaims()
		mod(c)
		return c
	}
	unsigned := func(claims map[string]any) string {
		enc := base64.RawURLEncoding
		head := enc.EncodeToString([]byte(`{"alg":"none","typ":"JWT"}`))
		body, _ := json.Marshal(claims)
		return head + "." + enc.EncodeToString(body) + "."
	}

	tests := []struct {
		name    string
		token   string
		want    *Identity
		wantErr string
	}{
		{"valid", iss.sign(validClaims()), &Identity{Username: "alice@example.com", Groups: []string{"team-a", "kuberik-operators"}}, ""},
		{"expired", iss.sign(with(func(c map[string]any) { c["exp"] = time.Now().Add(-time.Minute).Unix() })), nil, "expired"},
		{"wrong audience", iss.sign(with(func(c map[string]any) { c["aud"] = "someone-else" })), nil, "audience"},
		{"wrong issuer", iss.sign(with(func(c map[string]any) { c["iss"] = "https://evil.example.com" })), nil, "issuer"},
		{"signed by another key", other.sign(validClaims()), nil, "signature"},
		{"forged unsigned", unsigned(validClaims()), nil, "signature"},
		{"garbage", "not-a-jwt", nil, "malformed"},
		{"unverified email", iss.sign(with(func(c map[string]any) { c["email_verified"] = false })), nil, "not verified"},
		{"missing username claim", iss.sign(with(func(c map[string]any) { delete(c, "email") })), nil, `no "email" claim`},
		{"reserved username", iss.sign(with(func(c map[string]any) { c["email"] = "system:admin" })), nil, "reserved"},
		{"system groups dropped", iss.sign(with(func(c map[string]any) { c["groups"] = []string{"system:masters", "team-a"} })), &Identity{Username: "alice@example.com", Groups: []string{"team-a"}}, ""},
		{"single string group", iss.sign(with(func(c map[string]any) { c["groups"] = "team-a" })), &Identity{Username: "alice@example.com", Groups: []string{"team-a"}}, ""},
		{"group overage", iss.sign(with(func(c map[string]any) {
			delete(c, "groups")
			c["_claim_names"] = map[string]any{"groups": "src1"}
			c["_claim_sources"] = map[string]any{"src1": map[string]any{"endpoint": "https://graph.example.com"}}
		})), &Identity{Username: "alice@example.com", Groups: []string{}}, ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := v.Verify(t.Context(), tt.token)
			if tt.wantErr != "" {
				if err == nil || !strings.Contains(err.Error(), tt.wantErr) {
					t.Fatalf("err = %v, want containing %q", err, tt.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if !reflect.DeepEqual(got, tt.want) {
				t.Fatalf("identity = %+v, want %+v", got, tt.want)
			}
		})
	}
}

func TestVerifyClaimMapping(t *testing.T) {
	iss := newFakeIssuer(t)
	cfg := testConfig()
	cfg.UsernameClaim = "preferred_username"
	cfg.GroupsClaim = "roles"
	cfg.UsernamePrefix = "oidc:"
	cfg.GroupsPrefix = "oidc:"
	c := validClaims()
	c["preferred_username"] = "alice"
	c["roles"] = []string{"deployers"}

	got, err := iss.verifier(cfg).Verify(t.Context(), iss.sign(c))
	if err != nil {
		t.Fatal(err)
	}
	want := &Identity{Username: "oidc:alice", Groups: []string{"oidc:deployers"}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("identity = %+v, want %+v", got, want)
	}
}

// TestVerifierDiscovery exercises the production path: OIDC discovery and the
// JWKS fetched from a live (test) issuer.
func TestVerifierDiscovery(t *testing.T) {
	iss := newFakeIssuer(t)
	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/.well-known/openid-configuration":
			json.NewEncoder(w).Encode(map[string]any{
				"issuer":                                srv.URL,
				"jwks_uri":                              srv.URL + "/keys",
				"authorization_endpoint":                srv.URL + "/auth",
				"token_endpoint":                        srv.URL + "/token",
				"id_token_signing_alg_values_supported": []string{"RS256"},
			})
		case "/keys":
			json.NewEncoder(w).Encode(jose.JSONWebKeySet{Keys: []jose.JSONWebKey{{Key: &iss.key.PublicKey, KeyID: "test", Algorithm: "RS256", Use: "sig"}}})
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	cfg := testConfig()
	cfg.IssuerURL = srv.URL
	v := NewVerifier(cfg)
	c := validClaims()
	c["iss"] = srv.URL
	got, err := v.Verify(t.Context(), iss.sign(c))
	if err != nil {
		t.Fatal(err)
	}
	if got.Username != "alice@example.com" {
		t.Fatalf("username = %q", got.Username)
	}
}

func TestVerifierDiscoveryRetries(t *testing.T) {
	cfg := testConfig()
	cfg.IssuerURL = "http://127.0.0.1:1" // nothing listens here
	v := NewVerifier(cfg)
	if _, err := v.Verify(t.Context(), "x.y.z"); err == nil || !strings.Contains(err.Error(), "discovery") {
		t.Fatalf("err = %v, want discovery error", err)
	}
	if v.verifier != nil {
		t.Fatal("failed discovery must not be cached")
	}
}

func TestRequireIdentityMiddleware(t *testing.T) {
	gin.SetMode(gin.TestMode)
	iss := newFakeIssuer(t)
	v := iss.verifier(testConfig())

	r := gin.New()
	r.Use(ExtractTokenMiddleware())
	r.Use(RequireIdentityMiddleware(v, "/api/health"))
	handler := func(c *gin.Context) {
		id := GetIdentityFromContext(c)
		if id == nil {
			c.String(http.StatusOK, "anonymous")
			return
		}
		c.String(http.StatusOK, id.Username)
	}
	r.GET("/api/health", handler)
	r.GET("/api/rollouts", handler)

	spoofHeaders := map[string]string{
		"X-Auth-Request-User":  "mallory@example.com",
		"X-Auth-Request-Email": "mallory@example.com",
		"X-Forwarded-User":     "mallory@example.com",
		"X-Forwarded-Email":    "mallory@example.com",
		"Impersonate-User":     "mallory@example.com",
	}

	tests := []struct {
		name     string
		path     string
		auth     string
		cookie   string
		spoof    bool
		wantCode int
		wantBody string
	}{
		{"health needs no token", "/api/health", "", "", false, http.StatusOK, "anonymous"},
		{"no token", "/api/rollouts", "", "", false, http.StatusUnauthorized, ""},
		{"spoofed identity headers alone", "/api/rollouts", "", "", true, http.StatusUnauthorized, ""},
		{"invalid token", "/api/rollouts", "Bearer nope", "", false, http.StatusUnauthorized, ""},
		{"valid bearer", "/api/rollouts", "Bearer " + iss.sign(validClaims()), "", false, http.StatusOK, "alice@example.com"},
		{"valid bearer ignores spoofed headers", "/api/rollouts", "Bearer " + iss.sign(validClaims()), "", true, http.StatusOK, "alice@example.com"},
		{"valid id_token cookie", "/api/rollouts", "", iss.sign(validClaims()), false, http.StatusOK, "alice@example.com"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, tt.path, nil)
			if tt.auth != "" {
				req.Header.Set("Authorization", tt.auth)
			}
			if tt.cookie != "" {
				req.AddCookie(&http.Cookie{Name: "id_token", Value: tt.cookie})
			}
			if tt.spoof {
				for k, val := range spoofHeaders {
					req.Header.Set(k, val)
				}
			}
			w := httptest.NewRecorder()
			r.ServeHTTP(w, req)
			if w.Code != tt.wantCode {
				t.Fatalf("code = %d, want %d (body %s)", w.Code, tt.wantCode, w.Body.String())
			}
			if tt.wantBody != "" && w.Body.String() != tt.wantBody {
				t.Fatalf("body = %q, want %q", w.Body.String(), tt.wantBody)
			}
		})
	}
}

func TestConfigFromEnv(t *testing.T) {
	t.Setenv("AUTH_OIDC_ISSUER_URL", "")
	if cfg, err := ConfigFromEnv(); cfg != nil || err != nil {
		t.Fatalf("no issuer: cfg=%v err=%v, want nil, nil", cfg, err)
	}
	t.Setenv("AUTH_OIDC_ISSUER_URL", testIssuer)
	if _, err := ConfigFromEnv(); err == nil {
		t.Fatal("issuer without client ID must fail")
	}
	t.Setenv("AUTH_OIDC_CLIENT_ID", testClientID)
	cfg, err := ConfigFromEnv()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.UsernameClaim != "email" || cfg.GroupsClaim != "groups" {
		t.Fatalf("defaults = %q/%q, want email/groups", cfg.UsernameClaim, cfg.GroupsClaim)
	}
}

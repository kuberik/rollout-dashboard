// Command issuer is a throwaway OIDC issuer for the impersonation e2e test:
// it serves discovery and a JWKS, and /mint hands out signed ID tokens for
// any email and groups. Never deploy it anywhere real.
package main

import (
	"crypto/rand"
	"crypto/rsa"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	jose "github.com/go-jose/go-jose/v4"
)

func main() {
	issuer := os.Getenv("ISSUER_URL")
	audience := os.Getenv("AUDIENCE")
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		log.Fatal(err)
	}
	signer, err := jose.NewSigner(jose.SigningKey{Algorithm: jose.RS256, Key: key},
		(&jose.SignerOptions{}).WithType("JWT").WithHeader("kid", "e2e"))
	if err != nil {
		log.Fatal(err)
	}

	http.HandleFunc("/.well-known/openid-configuration", func(w http.ResponseWriter, _ *http.Request) {
		json.NewEncoder(w).Encode(map[string]any{
			"issuer":                                issuer,
			"jwks_uri":                              issuer + "/keys",
			"authorization_endpoint":                issuer + "/auth",
			"token_endpoint":                        issuer + "/token",
			"id_token_signing_alg_values_supported": []string{"RS256"},
		})
	})
	http.HandleFunc("/keys", func(w http.ResponseWriter, _ *http.Request) {
		json.NewEncoder(w).Encode(jose.JSONWebKeySet{Keys: []jose.JSONWebKey{
			{Key: &key.PublicKey, KeyID: "e2e", Algorithm: "RS256", Use: "sig"},
		}})
	})
	// /mint?email=a@b&groups=g1,g2[&aud=x][&exp=-60]
	http.HandleFunc("/mint", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		aud := audience
		if v := q.Get("aud"); v != "" {
			aud = v
		}
		ttl := time.Hour
		if q.Get("expired") != "" {
			ttl = -time.Minute
		}
		claims := map[string]any{
			"iss":            issuer,
			"aud":            aud,
			"sub":            q.Get("email"),
			"email":          q.Get("email"),
			"email_verified": true,
			"iat":            time.Now().Unix(),
			"exp":            time.Now().Add(ttl).Unix(),
		}
		if g := q.Get("groups"); g != "" {
			claims["groups"] = strings.Split(g, ",")
		}
		payload, _ := json.Marshal(claims)
		jws, err := signer.Sign(payload)
		if err != nil {
			http.Error(w, err.Error(), 500)
			return
		}
		raw, _ := jws.CompactSerialize()
		w.Write([]byte(raw))
	})
	log.Fatal(http.ListenAndServe(":8080", nil))
}

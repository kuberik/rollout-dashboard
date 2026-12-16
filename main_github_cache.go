package main

import (
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	ghstore "github.com/kuberik/environment-controller/pkg/githubcache"
	"github.com/kuberik/rollout-dashboard/pkg/githubcache"
)

// configureGithubCache picks the store behind the dashboard's GitHub HTTP cache
// from the environment, before the first GitHub request:
//
//	GITHUB_CACHE                  memory (default; lost on restart) | valkey
//	GITHUB_CACHE_VALKEY_ADDRS     comma-separated host:port
//	GITHUB_CACHE_VALKEY_USERNAME  optional ACL user
//	GITHUB_CACHE_VALKEY_PASSWORD  optional (from a Secret)
//	GITHUB_CACHE_VALKEY_TLS       true to connect with TLS
//	GITHUB_CACHE_TTL              how long Valkey keeps an unrefreshed entry (default 24h)
//
// It is the environment controller's store (pkg/githubcache there), so both
// components share one Valkey and one way of keeping the token out of it.
// A Valkey that cannot be reached at startup is logged and the dashboard runs
// on the in-memory cache: the cache is an optimisation, never a dependency.
func configureGithubCache() {
	cfg, err := githubCacheConfigFromEnv(os.Getenv)
	if err != nil {
		log.Printf("github cache: %v; using memory", err)
		return
	}
	if cfg.Backend == ghstore.BackendMemory {
		return
	}
	cfg.OnError = func(err error) { log.Printf("github cache: Valkey unavailable, using the local copy: %v", err) }
	store, err := ghstore.New(cfg)
	if err != nil {
		log.Printf("github cache: %v; using memory", err)
		return
	}
	githubcache.SetStore(store)
	log.Printf("github cache: valkey at %s", strings.Join(cfg.ValkeyAddrs, ","))
}

func githubCacheConfigFromEnv(getenv func(string) string) (ghstore.Config, error) {
	cfg := ghstore.Config{
		Backend:        strings.TrimSpace(getenv("GITHUB_CACHE")),
		ValkeyUsername: getenv("GITHUB_CACHE_VALKEY_USERNAME"),
		ValkeyPassword: getenv("GITHUB_CACHE_VALKEY_PASSWORD"),
		ValkeyTLS:      strings.EqualFold(getenv("GITHUB_CACHE_VALKEY_TLS"), "true"),
		KeyPrefix:      "kuberik:rollout-dashboard",
	}
	if cfg.Backend == "" {
		cfg.Backend = ghstore.BackendMemory
	}
	for _, a := range strings.Split(getenv("GITHUB_CACHE_VALKEY_ADDRS"), ",") {
		if a = strings.TrimSpace(a); a != "" {
			cfg.ValkeyAddrs = append(cfg.ValkeyAddrs, a)
		}
	}
	if v := getenv("GITHUB_CACHE_TTL"); v != "" {
		d, err := time.ParseDuration(v)
		if err != nil {
			return cfg, fmt.Errorf("GITHUB_CACHE_TTL %q: %w", v, err)
		}
		cfg.TTL = d
	}
	if cfg.Backend != ghstore.BackendMemory && cfg.Backend != ghstore.BackendValkey {
		return cfg, fmt.Errorf("GITHUB_CACHE %q is not memory or valkey", cfg.Backend)
	}
	if cfg.Backend == ghstore.BackendValkey && len(cfg.ValkeyAddrs) == 0 {
		return cfg, fmt.Errorf("GITHUB_CACHE=valkey needs GITHUB_CACHE_VALKEY_ADDRS")
	}
	return cfg, nil
}

package main

import (
	"testing"
	"time"
)

func TestGithubCacheConfigFromEnv(t *testing.T) {
	env := func(m map[string]string) func(string) string { return func(k string) string { return m[k] } }

	cfg, err := githubCacheConfigFromEnv(env(nil))
	if err != nil || cfg.Backend != "memory" {
		t.Fatalf("default: %+v %v", cfg, err)
	}
	cfg, err = githubCacheConfigFromEnv(env(map[string]string{
		"GITHUB_CACHE": "valkey", "GITHUB_CACHE_VALKEY_ADDRS": "a:6379, b:6379", "GITHUB_CACHE_TTL": "2h", "GITHUB_CACHE_VALKEY_TLS": "true",
	}))
	if err != nil || len(cfg.ValkeyAddrs) != 2 || cfg.ValkeyAddrs[1] != "b:6379" || cfg.TTL != 2*time.Hour || !cfg.ValkeyTLS {
		t.Fatalf("valkey: %+v %v", cfg, err)
	}
	if _, err := githubCacheConfigFromEnv(env(map[string]string{"GITHUB_CACHE": "valkey"})); err == nil {
		t.Fatal("valkey without addresses must be an error")
	}
	if _, err := githubCacheConfigFromEnv(env(map[string]string{"GITHUB_CACHE": "disk"})); err == nil {
		t.Fatal("unknown backend must be an error")
	}
}

package githubapp

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// fakeTokenEndpoint stands in for github.com/login/oauth/access_token and
// counts how many refresh grants it served.
func fakeTokenEndpoint(t *testing.T, handler func(w http.ResponseWriter, r *http.Request)) func() {
	t.Helper()
	t.Setenv("GITHUB_APP_CLIENT_ID", "cid")
	t.Setenv("GITHUB_APP_CLIENT_SECRET", "secret")
	ts := httptest.NewServer(http.HandlerFunc(handler))
	restore := SetTokenURLForTest(ts.URL)
	return func() { restore(); ts.Close() }
}

func TestExchangeCodeExpiringToken(t *testing.T) {
	defer fakeTokenEndpoint(t, func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		if r.PostForm.Get("code") != "abc" {
			t.Errorf("code = %q", r.PostForm.Get("code"))
		}
		w.Write([]byte(`{"access_token":"a1","expires_in":28800,"refresh_token":"r1","refresh_token_expires_in":15897600,"token_type":"bearer"}`))
	})()
	tok, err := ExchangeCode(context.Background(), "abc", "http://x/cb")
	if err != nil {
		t.Fatal(err)
	}
	if !tok.Expiring() || tok.RefreshToken != "r1" || tok.AccessToken != "a1" {
		t.Fatalf("tokens = %+v", tok)
	}
	if d := time.Until(tok.ExpiresAt); d < 7*time.Hour || d > 9*time.Hour {
		t.Errorf("ExpiresAt in %v", d)
	}
	if time.Until(tok.RefreshExpiresAt) < 24*time.Hour {
		t.Errorf("RefreshExpiresAt too soon: %v", tok.RefreshExpiresAt)
	}
}

func TestExchangeCodeNonExpiringUnchanged(t *testing.T) {
	defer fakeTokenEndpoint(t, func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"access_token":"ghu_x","token_type":"bearer"}`))
	})()
	tok, err := ExchangeCode(context.Background(), "abc", "http://x/cb")
	if err != nil {
		t.Fatal(err)
	}
	if tok.Expiring() || tok.RefreshToken != "" || tok.AccessToken != "ghu_x" {
		t.Fatalf("tokens = %+v", tok)
	}
}

func TestRefreshRotatesTokens(t *testing.T) {
	defer fakeTokenEndpoint(t, func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		f := r.PostForm
		if f.Get("grant_type") != "refresh_token" || f.Get("refresh_token") != "old-rotate" ||
			f.Get("client_id") != "cid" || f.Get("client_secret") != "secret" {
			t.Errorf("unexpected form %v", f)
		}
		w.Write([]byte(`{"access_token":"a2","expires_in":28800,"refresh_token":"r2","refresh_token_expires_in":15897600}`))
	})()
	tok, err := Refresh(context.Background(), "old-rotate")
	if err != nil {
		t.Fatal(err)
	}
	if tok.AccessToken != "a2" || tok.RefreshToken != "r2" || !tok.Expiring() {
		t.Fatalf("tokens = %+v", tok)
	}
}

func TestRefreshRejected(t *testing.T) {
	defer fakeTokenEndpoint(t, func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"error":"bad_refresh_token","error_description":"The refresh token passed is incorrect or expired."}`))
	})()
	_, err := Refresh(context.Background(), "old-rejected")
	if !errors.Is(err, ErrRefreshRejected) {
		t.Fatalf("err = %v, want ErrRefreshRejected", err)
	}
}

func TestRefreshTransientFailureIsNotRejection(t *testing.T) {
	defer fakeTokenEndpoint(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusBadGateway)
		w.Write([]byte(`<html>bad gateway</html>`))
	})()
	_, err := Refresh(context.Background(), "old-transient")
	if err == nil || errors.Is(err, ErrRefreshRejected) {
		t.Fatalf("err = %v, want a non-rejection error", err)
	}
}

// Refresh-token rotation kills the old token on first use, so parallel
// requests carrying the same cookie must produce exactly one grant.
func TestRefreshConcurrentCallsHitGitHubOnce(t *testing.T) {
	var calls atomic.Int64
	defer fakeTokenEndpoint(t, func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		time.Sleep(100 * time.Millisecond) // keep the first call in flight
		w.Write([]byte(`{"access_token":"a3","expires_in":28800,"refresh_token":"r3","refresh_token_expires_in":15897600}`))
	})()
	var wg sync.WaitGroup
	for i := 0; i < 10; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			tok, err := Refresh(context.Background(), "old-concurrent")
			if err != nil || tok.AccessToken != "a3" {
				t.Errorf("tok=%+v err=%v", tok, err)
			}
		}()
	}
	wg.Wait()
	// A straggler still holding the old cookie reuses the rotated answer.
	if tok, err := Refresh(context.Background(), "old-concurrent"); err != nil || tok.AccessToken != "a3" {
		t.Errorf("late call tok=%+v err=%v", tok, err)
	}
	if n := calls.Load(); n != 1 {
		t.Fatalf("GitHub saw %d refresh grants, want 1", n)
	}
}

package auth

import "testing"

func TestAnonymousWritesFromEnv(t *testing.T) {
	for val, want := range map[string]bool{"": false, "false": false, "no": false, "0": false, "true": true, "1": true, "TRUE": true} {
		t.Setenv(AnonymousWritesEnv, val)
		if got := AnonymousWritesFromEnv(); got != want {
			t.Errorf("%s=%q: got %v, want %v", AnonymousWritesEnv, val, got, want)
		}
	}
}

func TestReadOnly(t *testing.T) {
	t.Cleanup(func() { SetEnabled(false); SetAnonymousWritesAllowed(false) })
	alice := &Identity{Username: "alice"}
	for _, tc := range []struct {
		name               string
		signIn, anonWrites bool
		id                 *Identity
		want               bool
	}{
		{"no sign-in, default", false, false, nil, true},
		{"no sign-in, anonymous writes allowed", false, true, nil, false},
		{"sign-in, no identity (refused as 401 elsewhere)", true, false, nil, false},
		{"sign-in, verified user", true, false, alice, false},
	} {
		SetEnabled(tc.signIn)
		SetAnonymousWritesAllowed(tc.anonWrites)
		if got := ReadOnly(tc.id); got != tc.want {
			t.Errorf("%s: ReadOnly = %v, want %v", tc.name, got, tc.want)
		}
	}
}

package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

var ok200 = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(200) })

func do(h http.Handler, method, path string, mod func(*http.Request)) int {
	r := httptest.NewRequest(method, path, nil)
	if mod != nil {
		mod(r)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w.Code
}

func TestAuth(t *testing.T) {
	h := authMiddleware("s3cret", ok200)
	if c := do(h, "GET", "/api/status", nil); c != 401 {
		t.Fatalf("no creds: %d", c)
	}
	if c := do(h, "GET", "/api/status", func(r *http.Request) { r.SetBasicAuth("admin", "wrong") }); c != 401 {
		t.Fatalf("bad pass: %d", c)
	}
	if c := do(h, "GET", "/api/status", func(r *http.Request) { r.SetBasicAuth("root", "s3cret") }); c != 401 {
		t.Fatalf("bad user: %d", c)
	}
	if c := do(h, "GET", "/api/status", func(r *http.Request) { r.SetBasicAuth("admin", "s3cret") }); c != 200 {
		t.Fatalf("good creds: %d", c)
	}
	if c := do(h, "GET", "/healthz", nil); c != 200 {
		t.Fatalf("healthz must be open: %d", c)
	}
	if c := do(authMiddleware("", ok200), "GET", "/api/status", nil); c != 200 {
		t.Fatalf("empty password disables auth: %d", c)
	}
}

func TestCSRF(t *testing.T) {
	h := csrfMiddleware(ok200)
	evil := func(r *http.Request) { r.Header.Set("Origin", "http://evil.example") }
	if c := do(h, "POST", "/api/server/start", evil); c != 403 {
		t.Fatalf("cross-origin POST: %d", c)
	}
	if c := do(h, "GET", "/api/status", evil); c != 200 {
		t.Fatalf("GET allowed: %d", c)
	}
	same := func(r *http.Request) { r.Header.Set("Origin", "http://"+r.Host) }
	if c := do(h, "POST", "/api/server/start", same); c != 200 {
		t.Fatalf("same-origin POST: %d", c)
	}
	if c := do(h, "POST", "/api/server/start", nil); c != 200 {
		t.Fatalf("no-Origin POST (curl/native): %d", c)
	}
}

func TestResolvePassword(t *testing.T) {
	dir := t.TempDir()
	if pw := resolveAdminPassword("", "127.0.0.1", dir); pw != "" {
		t.Fatal("loopback without password should disable auth")
	}
	if pw := resolveAdminPassword("x", "0.0.0.0", dir); pw != "x" {
		t.Fatal("explicit password wins")
	}
	a := resolveAdminPassword("", "0.0.0.0", dir)
	if a == "" {
		t.Fatal("non-loopback must generate a password")
	}
	if b := resolveAdminPassword("", "0.0.0.0", dir); a != b {
		t.Fatal("generated password must persist")
	}
	if fi, err := os.Stat(filepath.Join(dir, ".admin_password")); err != nil || (runtime.GOOS != "windows" && fi.Mode().Perm() != 0o600) {
		t.Fatalf("password file perms: %v %v", err, fi)
	}
	for _, b := range []string{"127.0.0.1", "::1", "[::1]", "localhost"} {
		if !isLoopbackBind(b) {
			t.Fatalf("%s should be loopback", b)
		}
	}
	if isLoopbackBind("0.0.0.0") || isLoopbackBind("192.168.1.5") {
		t.Fatal("non-loopback misclassified")
	}
}

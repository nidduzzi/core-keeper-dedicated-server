package main

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const adminUser = "admin"

// isLoopbackBind reports whether the bind address only accepts local connections.
func isLoopbackBind(bind string) bool {
	if bind == "localhost" {
		return true
	}
	ip := net.ParseIP(strings.Trim(bind, "[]"))
	return ip != nil && ip.IsLoopback()
}

// resolveAdminPassword decides the panel password.
//   - an explicit password (flag/env) always wins and enables auth;
//   - on a non-loopback bind with no password, one is generated once and kept
//     in <dataDir>/.admin_password (0600) so the panel is never open to the network;
//   - on a loopback bind with no password, auth is off ("" returned), which keeps
//     the local desktop client working.
func resolveAdminPassword(explicit, bind, dataDir string) string {
	if explicit != "" {
		return explicit
	}
	if isLoopbackBind(bind) {
		return ""
	}
	path := filepath.Join(dataDir, ".admin_password")
	if b, err := os.ReadFile(path); err == nil {
		if pw := strings.TrimSpace(string(b)); pw != "" {
			log.Printf("[Auth] Panel login enabled (user %q). Password is in %s", adminUser, path)
			return pw
		}
	}
	raw := make([]byte, 12)
	if _, err := rand.Read(raw); err != nil {
		log.Fatalf("[Auth] cannot generate admin password: %v", err)
	}
	pw := hex.EncodeToString(raw)
	_ = os.MkdirAll(dataDir, 0o755)
	if err := os.WriteFile(path, []byte(pw+"\n"), 0o600); err != nil {
		log.Printf("[Auth] WARNING: could not save generated password to %s: %v", path, err)
	}
	log.Printf("[Auth] Panel login enabled. user=%q password=%q (also saved in %s)", adminUser, pw, path)
	return pw
}

func sha(s string) [32]byte { return sha256.Sum256([]byte(s)) }

// authMiddleware requires HTTP Basic credentials on everything except /healthz.
// An empty password disables it. Browsers cache Basic credentials per origin and
// attach them to fetch and WebSocket requests, so the web UI needs no changes.
func authMiddleware(password string, next http.Handler) http.Handler {
	if password == "" {
		return next
	}
	wantUser, wantPass := sha(adminUser), sha(password)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/healthz" {
			next.ServeHTTP(w, r)
			return
		}
		u, p, ok := r.BasicAuth()
		gotUser, gotPass := sha(u), sha(p)
		userOK := subtle.ConstantTimeCompare(gotUser[:], wantUser[:]) == 1
		passOK := subtle.ConstantTimeCompare(gotPass[:], wantPass[:]) == 1
		if !ok || !userOK || !passOK {
			time.Sleep(300 * time.Millisecond) // slow down guessing
			w.Header().Set("WWW-Authenticate", `Basic realm="Core Keeper Manager", charset="UTF-8"`)
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// sameOrigin reports whether the request's Origin header (if any) matches the
// host it was sent to. Requests without an Origin (curl, native app) pass.
func sameOrigin(r *http.Request) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	u, err := url.Parse(origin)
	return err == nil && strings.EqualFold(u.Host, r.Host)
}

// csrfMiddleware blocks cross-site state-changing requests. Because browsers
// attach cached Basic credentials automatically, a malicious page could
// otherwise make the user's browser call the API.
func csrfMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet, http.MethodHead, http.MethodOptions:
		default:
			if !sameOrigin(r) {
				http.Error(w, "cross-origin request blocked", http.StatusForbidden)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

package main

import (
	"io/fs"
	"mime"
	"net/http"
)

func init() {
	// Go's built-in table has no entry for the web app manifest extension.
	_ = mime.AddExtensionType(".webmanifest", "application/manifest+json")
}

// uiHandler serves the lightweight UI from fsys with a strict Content-Security-Policy. The UI needs no
// eval and no inline script or style (Alpine's CSP build, ES modules, one stylesheet), so everything is
// restricted to this origin. connect-src also lists this host over ws/wss for the log WebSocket.
func uiHandler(fsys fs.FS) http.Handler {
	files := http.StripPrefix("/ui/", http.FileServerFS(fsys))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy",
			"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; "+
				"connect-src 'self' ws://"+r.Host+" wss://"+r.Host+"; manifest-src 'self'; "+
				"base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Cache-Control", "no-cache") // revalidate: the files change with every upgrade
		files.ServeHTTP(w, r)
	})
}

package main

import (
	"embed"
	"io/fs"
)

// webui holds the dashboard files for the single-binary native app. The release build copies ui/ into
// server/webui (scripts/embed-ui.sh) before compiling; in a plain checkout only .gitkeep is there and
// the manager serves --ui-dir instead (the container image does that).
//
//go:embed all:webui
var embeddedWebUI embed.FS

// embeddedUI returns the embedded dashboard, or false when this build did not include one.
func embeddedUI() (fs.FS, bool) {
	sub, err := fs.Sub(embeddedWebUI, "webui")
	if err != nil {
		return nil, false
	}
	if _, err := fs.Stat(sub, "index.html"); err != nil {
		return nil, false
	}
	return sub, true
}

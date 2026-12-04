package main

import (
	"io/fs"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
)

// nativeBaseDir is where a natively run manager keeps its game files, saves and (when not embedded) UI:
// next to the executable, so the app is a self-contained folder that can be moved or deleted.
func nativeBaseDir() string {
	if exe, err := os.Executable(); err == nil {
		if resolved, err := filepath.EvalSymlinks(exe); err == nil {
			exe = resolved
		}
		return filepath.Dir(exe)
	}
	return "."
}

// inContainer reports whether the manager runs inside the container image, where the paths below come
// from environment variables set in the Dockerfile.
func inContainer() bool {
	return os.Getenv("GAME_PATH") != "" || dirExists("/server")
}

// pickUI chooses where the dashboard comes from. An explicit --ui-dir / UI_DIR always wins; otherwise the
// embedded copy is used when present, then a ui folder next to the executable.
func pickUI(dir string, explicit bool, embedded fs.FS, hasEmbedded bool) (fs.FS, string) {
	if explicit {
		return os.DirFS(dir), dir
	}
	if hasEmbedded {
		return embedded, "embedded"
	}
	return os.DirFS(dir), dir
}

func isLoopback(addr string) bool {
	if addr == "localhost" {
		return true
	}
	ip := net.ParseIP(addr)
	return ip != nil && ip.IsLoopback()
}

// openBrowser opens url in the default browser. Best effort: failures are ignored.
func openBrowser(url string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	case "darwin":
		cmd = exec.Command("open", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	_ = cmd.Start()
}

package main

import (
	"context"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

// installState tracks the game download (SteamCMD) so the dashboard can show progress, also before any
// instance exists. SteamCMD prints lines such as
//
//	Update state (0x61) downloading, progress: 12.34 (127644881 / 1153045944)
type installState struct {
	mu        sync.Mutex
	running   bool
	phase     string
	percent   float64
	doneBytes int64
	total     int64
	err       string
	tail      []string // last SteamCMD lines, quoted in the error so a failed download says why
	updatedAt time.Time
}

// InstallSnapshot is the JSON form of installState.
type InstallSnapshot struct {
	Running   bool    `json:"running"`
	Phase     string  `json:"phase"`
	Percent   float64 `json:"percent"`
	DoneBytes int64   `json:"doneBytes"`
	Total     int64   `json:"totalBytes"`
	Error     string  `json:"error,omitempty"`
}

var gameInstall = &installState{}

var reSteamProgress = regexp.MustCompile(`Update state \((0x[0-9a-fA-F]+)\) ([A-Za-z ]+?), progress: ([0-9.]+) \((\d+) / (\d+)\)`)

// parseSteamProgress extracts the phase and numbers from a SteamCMD progress line.
func parseSteamProgress(line string) (phase string, percent float64, done, total int64, ok bool) {
	m := reSteamProgress.FindStringSubmatch(line)
	if m == nil {
		return "", 0, 0, 0, false
	}
	p, err1 := strconv.ParseFloat(m[3], 64)
	d, err2 := strconv.ParseInt(m[4], 10, 64)
	t, err3 := strconv.ParseInt(m[5], 10, 64)
	if err1 != nil || err2 != nil || err3 != nil {
		return "", 0, 0, 0, false
	}
	return m[2], p, d, t, true
}

func (s *installState) begin() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.running, s.phase, s.percent, s.doneBytes, s.total, s.err, s.tail = true, "starting", 0, 0, 0, "", nil
	s.updatedAt = time.Now()
}

func (s *installState) progress(phase string, percent float64, done, total int64) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.running, s.phase, s.percent, s.doneBytes, s.total = true, phase, percent, done, total
	s.updatedAt = time.Now()
}

// note remembers a line of SteamCMD output (the last few are kept) while a download runs.
func (s *installState) note(line string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.running {
		return
	}
	s.tail = append(s.tail, line)
	if len(s.tail) > 6 {
		s.tail = s.tail[len(s.tail)-6:]
	}
}

// sawStaleManifest reports whether SteamCMD gave up on updating an existing install ("state is 0x6 after
// update job", or it never got the update to start), which is what a refused old manifest looks like.
func (s *installState) sawStaleManifest() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, l := range s.tail {
		if strings.Contains(l, "after update job") || strings.Contains(l, "Timed out waiting for update to start") {
			return true
		}
	}
	return false
}

// setAsideStaleManifest renames the game's appmanifest so SteamCMD treats the folder as a fresh install over
// the existing files. The old record is kept next to it as .stale. It reports whether there was one to move.
func setAsideStaleManifest(serverDir string) (bool, error) {
	m := filepath.Join(serverDir, "steamapps", "appmanifest_1963720.acf")
	if _, err := os.Stat(m); err != nil {
		if os.IsNotExist(err) {
			return false, nil
		}
		return false, err
	}
	if err := os.Rename(m, m+".stale"); err != nil {
		return false, err
	}
	return true, nil
}

// sawBootstrapFailure reports whether the last SteamCMD run died during its own first-run update
// (it never got as far as downloading the game).
func (s *installState) sawBootstrapFailure() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	updating := false
	for _, l := range s.tail {
		if strings.Contains(l, "Missing configuration") {
			return true
		}
		if strings.Contains(l, "Checking for available updates") || strings.Contains(l, "Verifying installation") {
			updating = true
		}
	}
	return updating
}

func (s *installState) end(err error, detail string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.running = false
	s.updatedAt = time.Now()
	if err != nil {
		s.err = detail
		if s.err == "" {
			s.err = err.Error()
		}
		if len(s.tail) > 0 {
			s.err += " | " + strings.Join(s.tail, " | ")
		}
		return
	}
	s.phase, s.percent, s.err = "done", 100, ""
}

func (s *installState) snapshot() InstallSnapshot {
	s.mu.Lock()
	defer s.mu.Unlock()
	return InstallSnapshot{Running: s.running, Phase: s.phase, Percent: s.percent, DoneBytes: s.doneBytes, Total: s.total, Error: s.err}
}

func gameBinaryPath(serverDir string) string {
	name := "CoreKeeperServer"
	if runtime.GOOS == "windows" {
		name = "CoreKeeperServer.exe"
	}
	return filepath.Join(serverDir, name)
}

// SystemInfo describes the host so the dashboard can adapt (for example, only offer to look for saves
// when the manager can actually see the user's own folders).
type SystemInfo struct {
	OS             string          `json:"os"`
	Arch           string          `json:"arch"`
	Mode           string          `json:"mode"` // "native" or "container"
	Version        string          `json:"version"`
	CanDetectSaves bool            `json:"canDetectSaves"`
	GameInstalled  bool            `json:"gameInstalled"`
	Install        InstallSnapshot `json:"install"`
}

func systemInfo(serverDir string) SystemInfo {
	mode := "native"
	if inContainer() {
		mode = "container"
	}
	return SystemInfo{
		OS:             runtime.GOOS,
		Arch:           runtime.GOARCH,
		Mode:           mode,
		Version:        Version,
		CanDetectSaves: mode == "native",
		GameInstalled:  fileExists(gameBinaryPath(serverDir)),
		Install:        gameInstall.snapshot(),
	}
}

// startGameInstall downloads (or verifies) the game server files without needing an instance. It
// returns false when a download is already running.
func startGameInstall(cfgMgr *ConfigManager) bool {
	if gameInstall.snapshot().Running {
		return false
	}
	gameInstall.begin()
	go func() {
		globalSteamUpdateMu.Lock()
		defer globalSteamUpdateMu.Unlock()
		pm := NewProcessManager(cfgMgr)
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Minute)
		defer cancel()
		err := pm.runSteamCmdUpdate(ctx, cfgMgr.Get(), "", "")
		if err == nil {
			lastSteamUpdateTime = time.Now()
		}
		detail := ""
		if err != nil {
			logs := pm.GetLogs()
			if n := len(logs); n > 0 {
				detail = logs[n-1]
			}
		}
		gameInstall.end(err, detail)
	}()
	return true
}

func handleSystem(serverDir string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		writeJSON(w, systemInfo(serverDir))
	}
}

func handleGameInstall(cfgMgr *ConfigManager) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		started := startGameInstall(cfgMgr)
		writeJSON(w, map[string]any{"started": started, "install": gameInstall.snapshot()})
	}
}

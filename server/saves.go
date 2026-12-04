package main

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Finding existing Core Keeper worlds is a user-triggered, read-only action: nothing is scanned until the
// user asks, nothing is changed or uploaded, and importing copies one chosen file into an instance.
//
// Where worlds live (sources: the Core Keeper modding wiki's important-folder-paths page, hosting guides
// and Steam forum threads; the Proton, Flatpak, Snap and Steam Cloud locations are inferred from how those
// systems lay out a game's files and may not exist on a given machine, which is fine: missing folders are
// skipped and reported as "not found"):
//
//	Windows  %USERPROFILE%\AppData\LocalLow\Pugstorm\Core Keeper\Steam\<id>\worlds\N.world.gzip
//	Linux    ~/.config/unity3d/Pugstorm/Core Keeper/Steam/<id>/worlds/N.world.gzip
//	server   .../Pugstorm/Core Keeper/DedicatedServer/worlds/N.world.gzip   (when -datapath is not given)
const coreKeeperAppID = "1621690"

const (
	srcSteamClient = "steam-client"
	srcProton      = "proton"
	srcServer      = "dedicated-server"
	srcCloud       = "steam-cloud"
	srcImport      = "import-folder"
	srcCustom      = "custom-folder"

	maxWorldBytes  = 256 << 20
	steamID64Base  = 76561197960265728
	candidateTTL   = 10 * time.Minute
	maxCandidates  = 200
	maxAccountDirs = 50
)

// SaveCandidate is one world file the user may choose to import.
type SaveCandidate struct {
	ID         string    `json:"id"`
	Source     string    `json:"source"`
	Label      string    `json:"label"`
	Path       string    `json:"path"`
	Slot       int       `json:"slot"`
	SizeBytes  int64     `json:"sizeBytes"`
	ModifiedAt time.Time `json:"modifiedAt"`
	Account    string    `json:"account,omitempty"`
	Recent     bool      `json:"recent,omitempty"`
	AlsoAt     []string  `json:"alsoAt,omitempty"`
}

// SaveSearch reports one place that was looked at, so the user can see what a scan covered.
type SaveSearch struct {
	Path   string `json:"path"`
	Source string `json:"source"`
	Exists bool   `json:"exists"`
	Found  int    `json:"found"`
}

type ScanResult struct {
	Candidates []SaveCandidate `json:"candidates"`
	Searched   []SaveSearch    `json:"searched"`
}

type saveScanner struct {
	goos         string
	home         string
	getenv       func(string) string
	regSteamPath func() string // Windows only: value of HKCU\Software\Valve\Steam\SteamPath
	importDirs   []string
}

func newSaveScanner() *saveScanner {
	home, _ := os.UserHomeDir()
	s := &saveScanner{goos: runtime.GOOS, home: home, getenv: os.Getenv, regSteamPath: windowsSteamPathFromRegistry}
	s.importDirs = []string{"/import"}
	if d := os.Getenv("CK_IMPORT_DIR"); d != "" {
		s.importDirs = append(s.importDirs, d)
	}
	return s
}

type acct struct {
	recent bool
}

// steamRoots returns the Steam install folders that exist on this machine.
func (s *saveScanner) steamRoots() []string {
	var cands []string
	switch s.goos {
	case "windows":
		if s.regSteamPath != nil {
			if p := s.regSteamPath(); p != "" {
				cands = append(cands, filepath.FromSlash(p))
			}
		}
		for _, env := range []string{"ProgramFiles(x86)", "ProgramFiles"} {
			if base := s.getenv(env); base != "" {
				cands = append(cands, filepath.Join(base, "Steam"))
			}
		}
		cands = append(cands, `C:\Program Files (x86)\Steam`)
	default:
		cands = append(cands,
			filepath.Join(s.home, ".steam", "steam"),
			filepath.Join(s.home, ".steam", "root"),
			filepath.Join(s.home, ".local", "share", "Steam"),
			filepath.Join(s.home, ".var", "app", "com.valvesoftware.Steam", ".local", "share", "Steam"),
			filepath.Join(s.home, "snap", "steam", "common", ".local", "share", "Steam"),
		)
	}
	return existingUniqueDirs(cands)
}

func existingUniqueDirs(paths []string) []string {
	seen := map[string]bool{}
	var out []string
	for _, p := range paths {
		if p == "" {
			continue
		}
		real, err := filepath.EvalSymlinks(p)
		if err != nil {
			continue
		}
		if info, err := os.Stat(real); err != nil || !info.IsDir() {
			continue
		}
		if !seen[real] {
			seen[real] = true
			out = append(out, real)
		}
	}
	return out
}

// libraries lists every Steam library folder (the install folder plus those in libraryfolders.vdf).
func libraries(roots []string) []string {
	paths := append([]string{}, roots...)
	for _, root := range roots {
		data, err := os.ReadFile(filepath.Join(root, "steamapps", "libraryfolders.vdf"))
		if err != nil {
			continue
		}
		m, err := parseVDF(string(data))
		if err != nil {
			continue
		}
		folders, _ := vdfGet(m, "libraryfolders").(map[string]any)
		for _, v := range folders {
			switch f := v.(type) {
			case map[string]any: // current format: "0" { "path" "..." }
				if p, ok := f["path"].(string); ok {
					paths = append(paths, p)
				}
			case string: // older format: "1" "path"
				paths = append(paths, f)
			}
		}
	}
	return existingUniqueDirs(paths)
}

// accounts reads loginusers.vdf: SteamID64 -> whether it was the last account that signed in.
func accounts(roots []string) map[string]acct {
	out := map[string]acct{}
	for _, root := range roots {
		data, err := os.ReadFile(filepath.Join(root, "config", "loginusers.vdf"))
		if err != nil {
			continue
		}
		m, err := parseVDF(string(data))
		if err != nil {
			continue
		}
		users, _ := vdfGet(m, "users").(map[string]any)
		for id, v := range users {
			u, _ := v.(map[string]any)
			recent := false
			if u != nil {
				recent = u["MostRecent"] == "1"
			}
			out[id] = acct{recent: recent}
		}
	}
	return out
}

// accountID64 turns a folder name into a SteamID64 when it looks like either a SteamID64 or the
// 32-bit account id Steam uses for userdata folders.
func accountID64(name string) string {
	n, err := strconv.ParseUint(name, 10, 64)
	if err != nil {
		return ""
	}
	if n >= steamID64Base {
		return name
	}
	return strconv.FormatUint(n+steamID64Base, 10)
}

type scanDir struct {
	dir     string
	source  string
	account string // folder name of the Steam account, if any
}

// coreKeeperHomes returns the "Pugstorm/Core Keeper" folders a client or server may have used.
func (s *saveScanner) coreKeeperHomes(libs []string) []scanDir {
	var homes []scanDir
	switch s.goos {
	case "windows":
		profile := s.getenv("USERPROFILE")
		if profile == "" {
			profile = s.home
		}
		homes = append(homes, scanDir{dir: filepath.Join(profile, "AppData", "LocalLow", "Pugstorm", "Core Keeper"), source: srcSteamClient})
	default:
		for _, h := range []string{
			s.home,
			filepath.Join(s.home, ".var", "app", "com.valvesoftware.Steam"),
			filepath.Join(s.home, "snap", "steam", "common"),
		} {
			homes = append(homes, scanDir{dir: filepath.Join(h, ".config", "unity3d", "Pugstorm", "Core Keeper"), source: srcSteamClient})
		}
	}
	for _, lib := range libs {
		homes = append(homes, scanDir{
			dir: filepath.Join(lib, "steamapps", "compatdata", coreKeeperAppID, "pfx", "drive_c", "users", "steamuser",
				"AppData", "LocalLow", "Pugstorm", "Core Keeper"),
			source: srcProton,
		})
	}
	return homes
}

// scan looks in the usual places (and, when given, one folder the user chose). It only reads.
func (s *saveScanner) scan(custom string) ScanResult {
	roots := s.steamRoots()
	libs := libraries(roots)
	accts := accounts(roots)

	var dirs []scanDir
	for _, home := range s.coreKeeperHomes(libs) {
		steamDir := filepath.Join(home.dir, "Steam")
		if entries, err := os.ReadDir(steamDir); err == nil {
			n := 0
			for _, e := range entries {
				if !e.IsDir() || n >= maxAccountDirs {
					continue
				}
				n++
				dirs = append(dirs, scanDir{dir: filepath.Join(steamDir, e.Name(), "worlds"), source: home.source, account: e.Name()})
			}
		} else {
			dirs = append(dirs, scanDir{dir: steamDir, source: home.source})
		}
		dirs = append(dirs, scanDir{dir: filepath.Join(home.dir, "DedicatedServer", "worlds"), source: srcServer})
	}
	for _, root := range roots {
		userdata := filepath.Join(root, "userdata")
		if entries, err := os.ReadDir(userdata); err == nil {
			n := 0
			for _, e := range entries {
				if !e.IsDir() || n >= maxAccountDirs {
					continue
				}
				n++
				dirs = append(dirs, scanDir{dir: filepath.Join(userdata, e.Name(), coreKeeperAppID, "remote", "worlds"), source: srcCloud, account: e.Name()})
			}
		}
	}
	for _, d := range s.importDirs {
		dirs = append(dirs, expandFolder(d, srcImport)...)
	}
	if custom != "" {
		dirs = append(dirs, expandFolder(custom, srcCustom)...)
	}

	var res ScanResult
	res.Candidates = []SaveCandidate{}
	res.Searched = []SaveSearch{}
	seenDir := map[string]bool{}
	for _, d := range dirs {
		key := filepath.Clean(d.dir)
		if seenDir[key] {
			continue
		}
		seenDir[key] = true
		found, exists := listWorlds(d.dir)
		res.Searched = append(res.Searched, SaveSearch{Path: d.dir, Source: d.source, Exists: exists, Found: len(found)})
		for _, f := range found {
			c := SaveCandidate{
				Source: d.source, Path: f.path, Slot: f.slot, SizeBytes: f.size, ModifiedAt: f.mod,
				ID: candidateID(f.path),
			}
			if id := accountID64(d.account); id != "" {
				c.Account = id
				c.Recent = accts[id].recent
			}
			c.Label = candidateLabel(c)
			res.Candidates = append(res.Candidates, c)
		}
	}
	res.Candidates = rankAndDedupe(res.Candidates)
	if len(res.Candidates) > maxCandidates {
		res.Candidates = res.Candidates[:maxCandidates]
	}
	return res
}

// expandFolder returns a user- or mount-provided folder plus the sub-folders a copied Core Keeper
// save folder would have, so both "the worlds folder" and "the whole Core Keeper folder" work.
func expandFolder(dir, source string) []scanDir {
	dir = filepath.Clean(dir)
	out := []scanDir{{dir: dir, source: source}, {dir: filepath.Join(dir, "worlds"), source: source}}
	for _, parent := range []string{filepath.Join(dir, "Steam"), filepath.Join(dir, "Core Keeper", "Steam")} {
		if entries, err := os.ReadDir(parent); err == nil {
			for i, e := range entries {
				if e.IsDir() && i < maxAccountDirs {
					out = append(out, scanDir{dir: filepath.Join(parent, e.Name(), "worlds"), source: source})
				}
			}
		}
	}
	out = append(out,
		scanDir{dir: filepath.Join(dir, "DedicatedServer", "worlds"), source: source},
		scanDir{dir: filepath.Join(dir, "Core Keeper", "DedicatedServer", "worlds"), source: source})
	return out
}

type worldFile struct {
	path string
	slot int
	size int64
	mod  time.Time
}

// listWorlds returns the valid world files directly inside dir (never recursing).
func listWorlds(dir string) (files []worldFile, exists bool) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, false
	}
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		p := filepath.Join(dir, e.Name())
		if f, ok := validWorldFile(p); ok {
			files = append(files, f)
		}
	}
	return files, true
}

var worldNameRe = regexp.MustCompile(`^(\d+)\.world(\.gzip)?$`)

// validWorldFile accepts only a plain file named N.world[.gzip] that is non-empty, not absurdly large and,
// for .gzip, really starts with the gzip magic bytes. Backups (*.pugbackup, *.bak*) never match.
func validWorldFile(path string) (worldFile, bool) {
	m := worldNameRe.FindStringSubmatch(filepath.Base(path))
	if m == nil {
		return worldFile{}, false
	}
	slot, err := strconv.Atoi(m[1])
	if err != nil || slot < 0 || slot > 9999 {
		return worldFile{}, false
	}
	info, err := os.Stat(path)
	if err != nil || !info.Mode().IsRegular() || info.Size() <= 0 || info.Size() > maxWorldBytes {
		return worldFile{}, false
	}
	if m[2] != "" {
		f, err := os.Open(path)
		if err != nil {
			return worldFile{}, false
		}
		var magic [2]byte
		_, err = io.ReadFull(f, magic[:])
		f.Close()
		if err != nil || magic[0] != 0x1f || magic[1] != 0x8b {
			return worldFile{}, false
		}
	}
	return worldFile{path: path, slot: slot, size: info.Size(), mod: info.ModTime()}, true
}

func candidateID(path string) string {
	sum := sha256.Sum256([]byte(filepath.Clean(path)))
	return hex.EncodeToString(sum[:8])
}

func candidateLabel(c SaveCandidate) string {
	switch c.Source {
	case srcSteamClient:
		return "Core Keeper (Steam)"
	case srcProton:
		return "Core Keeper (Steam, Proton)"
	case srcServer:
		return "Dedicated server folder"
	case srcCloud:
		return "Steam Cloud copy"
	case srcImport:
		return "Import folder"
	default:
		return "Folder you chose"
	}
}

var sourceRank = map[string]int{srcSteamClient: 0, srcProton: 1, srcServer: 2, srcCloud: 3, srcImport: 4, srcCustom: 5}

// rankAndDedupe puts the most recently used Steam account and the most likely locations first, newest
// first within them, and folds identical copies (same slot, size and time, such as a Steam Cloud copy of a
// local file) into the best one, remembering where else it was found.
func rankAndDedupe(in []SaveCandidate) []SaveCandidate {
	sort.SliceStable(in, func(i, j int) bool {
		a, b := in[i], in[j]
		if a.Recent != b.Recent {
			return a.Recent
		}
		if sourceRank[a.Source] != sourceRank[b.Source] {
			return sourceRank[a.Source] < sourceRank[b.Source]
		}
		return a.ModifiedAt.After(b.ModifiedAt)
	})
	type key struct {
		slot int
		size int64
		mod  int64
	}
	byKey := map[key]int{}
	var out []SaveCandidate
	for _, c := range in {
		k := key{c.Slot, c.SizeBytes, c.ModifiedAt.Unix()}
		if i, ok := byKey[k]; ok {
			out[i].AlsoAt = append(out[i].AlsoAt, c.Path)
			continue
		}
		byKey[k] = len(out)
		out = append(out, c)
	}
	return out
}

// ---- remembering what a scan returned: import refers to ids, never to raw paths from the browser ----

var scanMemory = struct {
	mu    sync.Mutex
	paths map[string]time.Time
	byID  map[string]string
}{paths: map[string]time.Time{}, byID: map[string]string{}}

func rememberCandidates(cands []SaveCandidate) {
	scanMemory.mu.Lock()
	defer scanMemory.mu.Unlock()
	now := time.Now()
	for id, t := range scanMemory.paths {
		if now.Sub(t) > candidateTTL {
			delete(scanMemory.paths, id)
			delete(scanMemory.byID, id)
		}
	}
	for _, c := range cands {
		scanMemory.paths[c.ID] = now
		scanMemory.byID[c.ID] = c.Path
	}
}

func lookupCandidate(id string) (string, bool) {
	scanMemory.mu.Lock()
	defer scanMemory.mu.Unlock()
	t, ok := scanMemory.paths[id]
	if !ok || time.Since(t) > candidateTTL {
		return "", false
	}
	return scanMemory.byID[id], true
}

// ---- Windows registry lookup (stdlib only: `reg query`) ----

func windowsSteamPathFromRegistry() string {
	out, err := exec.Command("reg", "query", `HKCU\Software\Valve\Steam`, "/v", "SteamPath").Output()
	if err != nil {
		return ""
	}
	return parseRegSteamPath(string(out))
}

// parseRegSteamPath extracts the value from `reg query` output such as
//
//	    SteamPath    REG_SZ    c:/program files (x86)/steam
func parseRegSteamPath(out string) string {
	for _, line := range strings.Split(out, "\n") {
		line = strings.TrimSpace(line)
		if !strings.HasPrefix(line, "SteamPath") {
			continue
		}
		if i := strings.Index(line, "REG_SZ"); i >= 0 {
			return strings.TrimSpace(line[i+len("REG_SZ"):])
		}
	}
	return ""
}

// importSaveFile copies the world at src into the instance's world folder and makes it that instance's
// world. It never overwrites an existing world: an occupied slot means the next free slot is used.
func importSaveFile(im *InstanceManager, rt *InstanceRuntime, src, name string) (int, error) {
	f, ok := validWorldFile(src)
	if !ok {
		return -1, fmt.Errorf("that file is no longer a valid world save")
	}
	slot, err := rt.WorldMgr.ImportFromFile(f.path, f.slot, name)
	if err != nil {
		return -1, err
	}
	meta, err := rt.WorldMgr.GetWorldMeta(slot)
	if err != nil {
		return slot, err
	}
	if err := im.SetInstanceWorld(rt.Instance.ID, slot, meta.Name, meta.Mode, meta.Seed); err != nil {
		return slot, err
	}
	return slot, nil
}

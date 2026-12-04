package main

import (
	"bytes"
	"compress/gzip"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func gz(t *testing.T, s string) []byte {
	t.Helper()
	var b bytes.Buffer
	w := gzip.NewWriter(&b)
	_, _ = w.Write([]byte(s))
	_ = w.Close()
	return b.Bytes()
}

func put(t *testing.T, path string, data []byte, mod time.Time) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, data, 0644); err != nil {
		t.Fatal(err)
	}
	if !mod.IsZero() {
		_ = os.Chtimes(path, mod, mod)
	}
}

func testScanner(home, goos string, env map[string]string) *saveScanner {
	return &saveScanner{goos: goos, home: home, getenv: func(k string) string { return env[k] }}
}

func find(res ScanResult, source string) []SaveCandidate {
	var out []SaveCandidate
	for _, c := range res.Candidates {
		if c.Source == source {
			out = append(out, c)
		}
	}
	return out
}

func TestScanLinuxClientAccountsRankedByMostRecent(t *testing.T) {
	home := t.TempDir()
	now := time.Now()
	steam := filepath.Join(home, ".local", "share", "Steam")
	put(t, filepath.Join(steam, "config", "loginusers.vdf"), []byte(sampleLoginUsers), time.Time{})
	base := filepath.Join(home, ".config", "unity3d", "Pugstorm", "Core Keeper", "Steam")
	put(t, filepath.Join(base, "76561198000000001", "worlds", "0.world.gzip"), gz(t, "old account"), now.Add(-time.Hour))
	put(t, filepath.Join(base, "76561198000000002", "worlds", "2.world.gzip"), gz(t, "recent account"), now.Add(-2*time.Hour))
	put(t, filepath.Join(base, "76561198000000002", "worlds", "2.world.gzip.pugbackup"), gz(t, "backup"), now)

	res := testScanner(home, "linux", nil).scan("")
	got := find(res, srcSteamClient)
	if len(got) != 2 {
		t.Fatalf("want 2 client worlds, got %+v", res.Candidates)
	}
	if !got[0].Recent || got[0].Slot != 2 || got[0].Account != "76561198000000002" {
		t.Errorf("most recent account should be first: %+v", got[0])
	}
	for _, c := range res.Candidates {
		if filepath.Ext(c.Path) == ".pugbackup" {
			t.Errorf("backups must not be offered: %s", c.Path)
		}
	}
	if len(res.Searched) == 0 {
		t.Error("the scan must report what it looked at")
	}
}

func TestScanWindowsLayoutAndRegistryRoot(t *testing.T) {
	home := t.TempDir()
	put(t, filepath.Join(home, "AppData", "LocalLow", "Pugstorm", "Core Keeper", "Steam", "76561198000000003", "worlds", "1.world.gzip"), gz(t, "win"), time.Time{})
	put(t, filepath.Join(home, "AppData", "LocalLow", "Pugstorm", "Core Keeper", "DedicatedServer", "worlds", "0.world.gzip"), gz(t, "server"), time.Time{})
	steamRoot := t.TempDir()
	put(t, filepath.Join(steamRoot, "userdata", "39734272", coreKeeperAppID, "remote", "worlds", "1.world.gzip"), gz(t, "cloud"), time.Time{})
	sc := testScanner(home, "windows", map[string]string{"USERPROFILE": home})
	sc.regSteamPath = func() string { return steamRoot }
	res := sc.scan("")
	if len(find(res, srcSteamClient)) != 1 || len(find(res, srcServer)) != 1 || len(find(res, srcCloud)) != 1 {
		t.Fatalf("expected one client, one server and one cloud world: %+v", res.Candidates)
	}
	if c := find(res, srcCloud)[0]; c.Account != "76561198000000000" {
		t.Errorf("32-bit account id should map to SteamID64: %q", c.Account)
	}
}

func TestScanProtonInOtherLibraryAndFlatpak(t *testing.T) {
	home := t.TempDir()
	lib := t.TempDir()
	steam := filepath.Join(home, ".local", "share", "Steam")
	vdf := "\"libraryfolders\"\n{\n\"0\"\n{\n\"path\" \"" + vdfEscape(steam) + "\"\n}\n\"1\"\n{\n\"path\" \"" + vdfEscape(lib) + "\"\n}\n}"
	put(t, filepath.Join(steam, "steamapps", "libraryfolders.vdf"), []byte(vdf), time.Time{})
	proton := filepath.Join(lib, "steamapps", "compatdata", coreKeeperAppID, "pfx", "drive_c", "users", "steamuser", "AppData", "LocalLow", "Pugstorm", "Core Keeper", "Steam", "76561198000000004", "worlds")
	put(t, filepath.Join(proton, "3.world.gzip"), gz(t, "proton"), time.Time{})
	flat := filepath.Join(home, ".var", "app", "com.valvesoftware.Steam", ".config", "unity3d", "Pugstorm", "Core Keeper", "Steam", "76561198000000005", "worlds")
	put(t, filepath.Join(flat, "0.world.gzip"), gz(t, "flatpak"), time.Time{})

	res := testScanner(home, "linux", nil).scan("")
	if len(find(res, srcProton)) != 1 {
		t.Errorf("proton world in a second library not found: %+v", res.Candidates)
	}
	if len(find(res, srcSteamClient)) != 1 {
		t.Errorf("flatpak world not found: %+v", res.Candidates)
	}
}

func TestScanSkipsInvalidAndFoldsDuplicates(t *testing.T) {
	home := t.TempDir()
	mod := time.Now().Add(-time.Hour).Truncate(time.Second)
	steam := filepath.Join(home, ".local", "share", "Steam")
	local := filepath.Join(home, ".config", "unity3d", "Pugstorm", "Core Keeper", "Steam", "76561198000000006", "worlds")
	data := gz(t, "same world")
	put(t, filepath.Join(local, "0.world.gzip"), data, mod)
	put(t, filepath.Join(steam, "userdata", "39734278", coreKeeperAppID, "remote", "worlds", "0.world.gzip"), data, mod)
	put(t, filepath.Join(local, "1.world.gzip"), []byte("not gzip at all"), mod) // bad magic
	put(t, filepath.Join(local, "2.world.gzip"), nil, mod)                       // empty
	put(t, filepath.Join(local, "notes.txt"), []byte("x"), mod)
	res := testScanner(home, "linux", nil).scan("")
	if len(res.Candidates) != 1 {
		t.Fatalf("want one deduplicated world, got %+v", res.Candidates)
	}
	if len(res.Candidates[0].AlsoAt) != 1 {
		t.Errorf("the Steam Cloud copy should be recorded as 'also at': %+v", res.Candidates[0])
	}
}

func TestScanCustomAndImportFolders(t *testing.T) {
	home := t.TempDir()
	imp := t.TempDir()
	put(t, filepath.Join(imp, "worlds", "4.world.gzip"), gz(t, "mounted"), time.Time{})
	sc := testScanner(home, "linux", nil)
	sc.importDirs = []string{imp}
	if got := find(sc.scan(""), srcImport); len(got) != 1 || got[0].Slot != 4 {
		t.Fatalf("import folder not scanned: %+v", got)
	}
	custom := t.TempDir()
	put(t, filepath.Join(custom, "7.world.gzip"), gz(t, "chosen"), time.Time{})
	if got := find(sc.scan(custom), srcCustom); len(got) != 1 || got[0].Slot != 7 {
		t.Fatalf("custom folder not scanned: %+v", got)
	}
	if res := testScanner(home, "linux", nil).scan(""); len(res.Candidates) != 0 {
		t.Errorf("nothing was set up, nothing should be found: %+v", res.Candidates)
	}
}

func TestParseRegSteamPath(t *testing.T) {
	out := "\r\nHKEY_CURRENT_USER\\Software\\Valve\\Steam\r\n    SteamPath    REG_SZ    c:/program files (x86)/steam\r\n\r\n"
	if got := parseRegSteamPath(out); got != "c:/program files (x86)/steam" {
		t.Errorf("got %q", got)
	}
	if parseRegSteamPath("ERROR: The system was unable to find the specified registry key") != "" {
		t.Error("an error message must give an empty path")
	}
}

func TestRememberedCandidatesOnly(t *testing.T) {
	c := SaveCandidate{ID: candidateID("/x/0.world.gzip"), Path: "/x/0.world.gzip"}
	if _, ok := lookupCandidate(c.ID); ok {
		t.Fatal("unknown id must not resolve")
	}
	rememberCandidates([]SaveCandidate{c})
	if p, ok := lookupCandidate(c.ID); !ok || p != c.Path {
		t.Fatalf("remembered id should resolve: %q %v", p, ok)
	}
	if _, ok := lookupCandidate("../../etc/passwd"); ok {
		t.Fatal("a raw path must never resolve")
	}
}

func TestImportSaveFilePicksFreeSlotAndActivates(t *testing.T) {
	dir := t.TempDir()
	im := NewInstanceManager(dir, t.TempDir(), 0)
	inst, err := im.CreateInstance(ServerInstance{Name: "t", NetworkMode: "sdr"})
	if err != nil {
		t.Fatal(err)
	}
	rt, err := im.GetInstanceRuntime(inst.ID)
	if err != nil {
		t.Fatal(err)
	}
	src := filepath.Join(t.TempDir(), "0.world.gzip")
	put(t, src, gz(t, "mine"), time.Time{})

	slot, err := importSaveFile(im, rt, src, "My world")
	if err != nil || slot != 0 {
		t.Fatalf("a fresh instance should take slot 0 (placeholder is free): slot=%d err=%v", slot, err)
	}
	if rt.Instance.WorldIndex != 0 || rt.Instance.WorldName != "My world" {
		t.Errorf("instance not pointed at the imported world: %+v", rt.Instance)
	}
	again, err := importSaveFile(im, rt, src, "Second")
	if err != nil || again == 0 {
		t.Fatalf("an occupied slot must not be overwritten: slot=%d err=%v", again, err)
	}
	if b, _ := os.ReadFile(filepath.Join(rt.DataDir, "worlds", "0.world.gzip")); !bytes.Equal(b, gz(t, "mine")) {
		t.Error("the first world must be untouched")
	}
	if _, err := importSaveFile(im, rt, filepath.Join(t.TempDir(), "evil.txt"), ""); err == nil {
		t.Error("a non-world file must be rejected")
	}
}

func TestUploadImportOnFreshInstanceUsesSlotZero(t *testing.T) {
	im := NewInstanceManager(t.TempDir(), t.TempDir(), 0)
	inst, err := im.CreateInstance(ServerInstance{Name: "t", NetworkMode: "sdr"})
	if err != nil {
		t.Fatal(err)
	}
	rt, _ := im.GetInstanceRuntime(inst.ID)
	idx, err := rt.WorldMgr.ImportWorld("Uploaded", 0, 0, gz(t, "uploaded"))
	if err != nil || idx != 0 {
		t.Fatalf("first upload on a fresh instance should use slot 0, got %d (%v)", idx, err)
	}
	next, err := rt.WorldMgr.ImportWorld("Second", 0, 0, gz(t, "second"))
	if err != nil || next != 1 {
		t.Fatalf("second upload should use slot 1, got %d (%v)", next, err)
	}
}

// vdfEscape writes a path the way Steam does: backslashes doubled.
func vdfEscape(p string) string { return strings.ReplaceAll(p, `\`, `\\`) }

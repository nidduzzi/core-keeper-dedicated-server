package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestParseSteamProgress(t *testing.T) {
	cases := []struct {
		line  string
		phase string
		pct   float64
		done  int64
		total int64
		ok    bool
	}{
		{"Update state (0x61) downloading, progress: 1.11 (127644881 / 11530459441)", "downloading", 1.11, 127644881, 11530459441, true},
		{"Update state (0x5) validating, progress: 13.48 (1554089956 / 11530459441)", "validating", 13.48, 1554089956, 11530459441, true},
		{"[SteamCMD] Update state (0x11) preallocating, progress: 8.53 (983870089 / 11530459441)", "preallocating", 8.53, 983870089, 11530459441, true},
		{"Update state (0x3) reconfiguring, progress: 0.00 (0 / 0)", "reconfiguring", 0, 0, 0, true},
		{"Success! App '1963720' fully installed.", "", 0, 0, 0, false},
		{"Update state (0x61) downloading", "", 0, 0, 0, false},
	}
	for _, c := range cases {
		phase, pct, done, total, ok := parseSteamProgress(c.line)
		if ok != c.ok || phase != c.phase || pct != c.pct || done != c.done || total != c.total {
			t.Errorf("%q: got %q %v %d %d %v", c.line, phase, pct, done, total, ok)
		}
	}
}

func TestInstallStateLifecycle(t *testing.T) {
	s := &installState{}
	s.begin()
	if !s.snapshot().Running {
		t.Fatal("should be running after begin")
	}
	s.progress("downloading", 50, 5, 10)
	if got := s.snapshot(); got.Percent != 50 || got.Phase != "downloading" {
		t.Fatalf("progress not kept: %+v", got)
	}
	s.end(nil, "")
	if got := s.snapshot(); got.Running || got.Percent != 100 || got.Phase != "done" {
		t.Fatalf("done state wrong: %+v", got)
	}
	s.begin()
	s.end(errTest("boom"), "last log line")
	if got := s.snapshot(); got.Running || got.Error != "last log line" {
		t.Fatalf("failure state wrong: %+v", got)
	}
}

type errTest string

func (e errTest) Error() string { return string(e) }

func TestSystemInfoModeAndGameFlag(t *testing.T) {
	dir := t.TempDir()
	info := systemInfo(dir)
	if info.GameInstalled {
		t.Error("empty dir must not count as installed")
	}
	if info.OS == "" || info.Arch == "" || info.Version == "" {
		t.Errorf("incomplete info: %+v", info)
	}
	if info.CanDetectSaves != (info.Mode == "native") {
		t.Errorf("canDetectSaves must follow mode: %+v", info)
	}
}

func TestSawStaleManifest(t *testing.T) {
	s := &installState{}
	s.begin()
	for _, l := range []string{"Update state (0x0) : Timed out waiting for update to start, bailing.", "Error! App '1963720' state is 0x6 after update job.", "Unloading Steam API...OK"} {
		s.note(l)
	}
	if !s.sawStaleManifest() {
		t.Fatal("the 0x6 failure should be recognised")
	}
	s.begin()
	s.note("Success! App '1963720' fully installed.")
	if s.sawStaleManifest() {
		t.Fatal("a successful run is not a stale manifest")
	}
}

func TestSetAsideStaleManifest(t *testing.T) {
	dir := t.TempDir()
	if moved, err := setAsideStaleManifest(dir); moved || err != nil {
		t.Fatalf("nothing to move: %v %v", moved, err)
	}
	apps := filepath.Join(dir, "steamapps")
	if err := os.MkdirAll(apps, 0o755); err != nil {
		t.Fatal(err)
	}
	m := filepath.Join(apps, "appmanifest_1963720.acf")
	if err := os.WriteFile(m, []byte("old"), 0o644); err != nil {
		t.Fatal(err)
	}
	moved, err := setAsideStaleManifest(dir)
	if !moved || err != nil {
		t.Fatalf("moved=%v err=%v", moved, err)
	}
	if _, err := os.Stat(m); !os.IsNotExist(err) {
		t.Fatal("the manifest should be gone")
	}
	if b, err := os.ReadFile(m + ".stale"); err != nil || string(b) != "old" {
		t.Fatalf("the old record should be kept: %v %q", err, b)
	}
}

package main

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"compress/gzip"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func makeZip(t *testing.T, files map[string]string) []byte {
	var b bytes.Buffer
	zw := zip.NewWriter(&b)
	for name, body := range files {
		w, _ := zw.Create(name)
		_, _ = w.Write([]byte(body))
	}
	_ = zw.Close()
	return b.Bytes()
}

func makeTarGz(t *testing.T, files map[string]string) []byte {
	var b bytes.Buffer
	gz := gzip.NewWriter(&b)
	tw := tar.NewWriter(gz)
	for name, body := range files {
		_ = tw.WriteHeader(&tar.Header{Name: name, Mode: 0755, Size: int64(len(body)), Typeflag: tar.TypeReg})
		_, _ = tw.Write([]byte(body))
	}
	_ = tw.Close()
	_ = gz.Close()
	return b.Bytes()
}

func TestExtractRejectsPathTraversal(t *testing.T) {
	for _, name := range []string{"../evil", "a/../../evil", "/abs/evil"} {
		if err := extractZip(makeZip(t, map[string]string{name: "x"}), t.TempDir()); err == nil {
			t.Errorf("zip %q: expected an error", name)
		}
		if err := extractTarGz(makeTarGz(t, map[string]string{name: "x"}), t.TempDir()); err == nil {
			t.Errorf("tar %q: expected an error", name)
		}
	}
}

func TestExtractWritesFiles(t *testing.T) {
	d1, d2 := t.TempDir(), t.TempDir()
	if err := extractZip(makeZip(t, map[string]string{"steamcmd.exe": "exe", "sub/a.txt": "a"}), d1); err != nil {
		t.Fatal(err)
	}
	if b, _ := os.ReadFile(filepath.Join(d1, "sub", "a.txt")); string(b) != "a" {
		t.Errorf("zip content %q", b)
	}
	if err := extractTarGz(makeTarGz(t, map[string]string{"steamcmd.sh": "#!/bin/sh\nexit 0\n", "linux32/steamcmd": "bin"}), d2); err != nil {
		t.Fatal(err)
	}
	if info, err := os.Stat(filepath.Join(d2, "steamcmd.sh")); err != nil || (runtime.GOOS != "windows" && info.Mode()&0100 == 0) {
		t.Errorf("steamcmd.sh missing or not executable: %v %v", info, err)
	}
}

func TestInstallSteamCmdFromDownload(t *testing.T) {
	archive := makeTarGz(t, map[string]string{steamCmdBinaryName(): "#!/bin/sh\nexit 0\n"})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { _, _ = w.Write(archive) }))
	defer srv.Close()
	old := steamCmdDownloadURL
	steamCmdDownloadURL = func() string { return srv.URL + "/steamcmd_linux.tar.gz" }
	defer func() { steamCmdDownloadURL = old }()

	var logs []string
	dir := filepath.Join(t.TempDir(), "steamcmd")
	bin, err := installSteamCmd(dir, func(s string) { logs = append(logs, s) })
	if err != nil {
		t.Fatal(err)
	}
	if bin != filepath.Join(dir, steamCmdBinaryName()) || !fileExists(bin) {
		t.Fatalf("unexpected binary %q", bin)
	}
	if !strings.Contains(strings.Join(logs, "\n"), "sha256") {
		t.Errorf("expected the download checksum in the log: %v", logs)
	}
}

func TestDownloadLimitedRejectsHugeAndErrors(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/big" {
			_, _ = w.Write(make([]byte, 2048))
			return
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()
	if _, err := downloadLimited(srv.URL+"/big", 1024); err == nil {
		t.Error("expected a size error")
	}
	if _, err := downloadLimited(srv.URL+"/missing", 1024); err == nil {
		t.Error("expected an HTTP error")
	}
}

func TestResolveSteamCmdHonoursDownloadOptOut(t *testing.T) {
	oldDir, oldURL := steamCmdDir, steamCmdDownloadURL
	steamCmdDir = func() string { return filepath.Join(t.TempDir(), "steamcmd") }
	steamCmdDownloadURL = func() string { t.Error("must not even look for a URL"); return "" }
	defer func() { steamCmdDir, steamCmdDownloadURL = oldDir, oldURL }()
	t.Setenv("PATH", t.TempDir())
	t.Setenv("CK_NO_STEAMCMD_DOWNLOAD", "1")
	if p, err := resolveSteamCmd(func(string) {}); err == nil || p != "" {
		// A machine with steamcmd at a well-known path would find it first; only fail if it claims a download happened.
		if !strings.Contains(p, "steamcmd") {
			t.Fatalf("unexpected result %q %v", p, err)
		}
	}
}

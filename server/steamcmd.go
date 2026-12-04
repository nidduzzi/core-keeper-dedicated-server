package main

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

// Valve's own installer downloads. They are fetched over HTTPS only; Valve publishes no checksums,
// so the SHA-256 of what was downloaded is written to the log for the record.
const (
	steamCmdURLWindows = "https://steamcdn-a.akamaihd.net/client/installer/steamcmd.zip"
	steamCmdURLLinux   = "https://steamcdn-a.akamaihd.net/client/installer/steamcmd_linux.tar.gz"
	steamCmdMaxBytes   = 100 << 20
)

// steamCmdDir is where a natively run manager installs SteamCMD (next to the executable).
var steamCmdDir = func() string { return filepath.Join(nativeBaseDir(), "steamcmd") }

// steamCmdDownloadURL returns the installer URL for this OS ("" where Valve has none we can use).
var steamCmdDownloadURL = func() string {
	switch runtime.GOOS {
	case "windows":
		return steamCmdURLWindows
	case "linux":
		return steamCmdURLLinux
	}
	return ""
}

func steamCmdBinaryName() string {
	if runtime.GOOS == "windows" {
		return "steamcmd.exe"
	}
	return "steamcmd.sh"
}

// lookSteamCmd finds an installed SteamCMD: on PATH, in a well-known location, or in our own folder.
func lookSteamCmd() (string, bool) {
	for _, name := range []string{"steamcmd.exe", "steamcmd"} {
		if p, err := exec.LookPath(name); err == nil {
			return p, true
		}
	}
	candidates := []string{filepath.Join(steamCmdDir(), steamCmdBinaryName())}
	if runtime.GOOS == "windows" {
		candidates = append(candidates, `C:\steamcmd\steamcmd.exe`, `C:\Program Files (x86)\Steam\steamcmd.exe`)
	} else {
		candidates = append(candidates,
			"/usr/games/steamcmd", "/usr/bin/steamcmd",
			"/home/steam/.local/share/Steam/steamcmd/steamcmd.sh",
			"/home/steam/steamcmd/steamcmd.sh", "/steamcmd/steamcmd.sh")
	}
	for _, p := range candidates {
		if fileExists(p) {
			return p, true
		}
	}
	return "", false
}

// resolveSteamCmd returns a usable SteamCMD, installing one next to the executable when the manager
// runs natively and none is present. Inside the container SteamCMD comes from the image, so a miss
// there is an error rather than a download.
func resolveSteamCmd(logFn func(string)) (string, error) {
	if p, ok := lookSteamCmd(); ok {
		return p, nil
	}
	if inContainer() {
		return "", fmt.Errorf("steamcmd was not found in the image")
	}
	if os.Getenv("CK_NO_STEAMCMD_DOWNLOAD") != "" {
		return "", fmt.Errorf("steamcmd was not found and downloading it is disabled (CK_NO_STEAMCMD_DOWNLOAD)")
	}
	if steamCmdDownloadURL() == "" {
		return "", fmt.Errorf("steamcmd is not available for %s: Core Keeper's dedicated server only exists for Windows and Linux (on macOS use the Docker image)", runtime.GOOS)
	}
	return installSteamCmd(steamCmdDir(), logFn)
}

func installSteamCmd(dir string, logFn func(string)) (string, error) {
	url := steamCmdDownloadURL()
	logFn(fmt.Sprintf("[SteamCMD] Not installed: downloading it from Valve (%s)", url))
	data, err := downloadLimited(url, steamCmdMaxBytes)
	if err != nil {
		return "", fmt.Errorf("could not download steamcmd: %w", err)
	}
	sum := sha256.Sum256(data)
	logFn(fmt.Sprintf("[SteamCMD] Downloaded %d bytes, sha256 %s", len(data), hex.EncodeToString(sum[:])))
	if err := os.MkdirAll(dir, 0755); err != nil {
		return "", err
	}
	if strings.HasSuffix(url, ".zip") {
		err = extractZip(data, dir)
	} else {
		err = extractTarGz(data, dir)
	}
	if err != nil {
		return "", fmt.Errorf("could not unpack steamcmd: %w", err)
	}
	bin := filepath.Join(dir, steamCmdBinaryName())
	if !fileExists(bin) {
		return "", fmt.Errorf("steamcmd archive did not contain %s", steamCmdBinaryName())
	}
	_ = os.Chmod(bin, 0755)

	// The first run self-updates and often exits non-zero; do it once now so real runs are clean.
	logFn("[SteamCMD] First run: letting it update itself (this takes a minute)...")
	boot := exec.Command(bin, "+quit")
	boot.Dir = dir
	_ = boot.Run()
	return bin, nil
}

func downloadLimited(url string, max int64) ([]byte, error) {
	client := &http.Client{Timeout: 5 * time.Minute}
	resp, err := client.Get(url)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, max+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > max {
		return nil, fmt.Errorf("download is larger than %d bytes", max)
	}
	return data, nil
}

// safeJoin joins an archive entry name under dest and rejects anything that would escape it.
func safeJoin(dest, name string) (string, error) {
	target := filepath.Join(dest, filepath.FromSlash(name))
	rel, err := filepath.Rel(dest, target)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) || filepath.IsAbs(filepath.FromSlash(name)) || strings.HasPrefix(name, "/") || strings.HasPrefix(name, `\`) {
		return "", fmt.Errorf("unsafe path in archive: %q", name)
	}
	return target, nil
}

func extractZip(data []byte, dest string) error {
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return err
	}
	for _, f := range zr.File {
		target, err := safeJoin(dest, f.Name)
		if err != nil {
			return err
		}
		if f.FileInfo().IsDir() {
			if err := os.MkdirAll(target, 0755); err != nil {
				return err
			}
			continue
		}
		if !f.Mode().IsRegular() {
			continue
		}
		if err := os.MkdirAll(filepath.Dir(target), 0755); err != nil {
			return err
		}
		rc, err := f.Open()
		if err != nil {
			return err
		}
		err = writeFileFrom(target, rc, f.Mode().Perm()|0600)
		rc.Close()
		if err != nil {
			return err
		}
	}
	return nil
}

func extractTarGz(data []byte, dest string) error {
	gz, err := gzip.NewReader(bytes.NewReader(data))
	if err != nil {
		return err
	}
	defer gz.Close()
	tr := tar.NewReader(gz)
	for {
		h, err := tr.Next()
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}
		target, err := safeJoin(dest, h.Name)
		if err != nil {
			return err
		}
		switch h.Typeflag {
		case tar.TypeDir:
			if err := os.MkdirAll(target, 0755); err != nil {
				return err
			}
		case tar.TypeReg:
			if err := os.MkdirAll(filepath.Dir(target), 0755); err != nil {
				return err
			}
			if err := writeFileFrom(target, tr, os.FileMode(h.Mode).Perm()|0600); err != nil {
				return err
			}
		}
		// Links and devices are skipped: SteamCMD's archives do not need them.
	}
}

func writeFileFrom(path string, r io.Reader, mode os.FileMode) error {
	out, err := os.OpenFile(path, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, mode)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, r); err != nil {
		out.Close()
		return err
	}
	return out.Close()
}

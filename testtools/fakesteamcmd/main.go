// fakesteamcmd stands in for SteamCMD in the user-journey tests. It understands the few arguments the
// manager passes, prints progress lines in the format the real tool uses, and "installs" the fake game
// (a copy of the fakegame program named like the real server binary).
//
// Environment: FAKE_GAME_BIN (path of the fakegame program), FAKE_STEAMCMD_DELAY_MS (pause per progress
// step, default 50), FAKE_STEAMCMD_FAIL=1 (print an error and exit non-zero instead).
package main

import (
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"time"
)

func main() {
	args := os.Args[1:]
	installDir, update := "", false
	for i := 0; i < len(args); i++ {
		switch args[i] {
		case "+force_install_dir":
			if i+1 < len(args) {
				installDir = args[i+1]
				i++
			}
		case "+app_update":
			update = true
		}
	}
	if !update {
		return // bootstrap run: "+quit" only
	}
	if os.Getenv("FAKE_STEAMCMD_FAIL") == "1" {
		fmt.Println("Error! App '1963720' state is 0x402 after update job.")
		os.Exit(8)
	}
	delay := 50
	if v, err := strconv.Atoi(os.Getenv("FAKE_STEAMCMD_DELAY_MS")); err == nil {
		delay = v
	}
	fmt.Println("Redirecting stderr to fake log")
	fmt.Println("Update state (0x3) reconfiguring, progress: 0.00 (0 / 0)")
	const total = 600000000
	for step := 1; step <= 8; step++ {
		time.Sleep(time.Duration(delay) * time.Millisecond)
		done := int64(total / 8 * step)
		fmt.Printf("Update state (0x61) downloading, progress: %.2f (%d / %d)\n", float64(done)*100/total, done, int64(total))
	}
	if err := install(installDir); err != nil {
		fmt.Println("ERROR! Failed to install app '1963720':", err)
		os.Exit(8)
	}
	fmt.Println("Success! App '1963720' fully installed.")
}

func install(dir string) error {
	if dir == "" {
		return fmt.Errorf("no install dir")
	}
	name := "CoreKeeperServer"
	lib := "UnityPlayer.so"
	if runtime.GOOS == "windows" {
		name, lib = "CoreKeeperServer.exe", "UnityPlayer.dll"
	}
	if err := os.MkdirAll(filepath.Join(dir, "CoreKeeperServer_Data", "StreamingAssets"), 0o755); err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(dir, lib), []byte("fake"), 0o644); err != nil {
		return err
	}
	src, err := os.Open(os.Getenv("FAKE_GAME_BIN"))
	if err != nil {
		return fmt.Errorf("FAKE_GAME_BIN: %w", err)
	}
	defer src.Close()
	dst, err := os.OpenFile(filepath.Join(dir, name), os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o755)
	if err != nil {
		return err
	}
	if _, err := io.Copy(dst, src); err != nil {
		dst.Close()
		return err
	}
	return dst.Close()
}

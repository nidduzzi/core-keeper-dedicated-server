package main

import (
	"os"
	"os/exec"
	"runtime"
)

// symlinkFunc is os.Symlink; tests replace it to simulate hosts where symlinks are not allowed.
var symlinkFunc = os.Symlink

// linkEntry makes dst point at src without copying large game data where possible.
// Order: symlink, then (Windows without symlink privilege) a directory junction or a
// file hard link, and as a last resort a real copy. Junctions and hard links need no
// administrator rights or developer mode.
func linkEntry(src, dst string) error {
	err := symlinkFunc(src, dst)
	if err == nil {
		return nil
	}
	info, statErr := os.Stat(src)
	if statErr != nil {
		return statErr
	}
	if info.IsDir() {
		if runtime.GOOS == "windows" {
			if exec.Command("cmd", "/c", "mklink", "/J", dst, src).Run() == nil {
				return nil
			}
		}
		return copyDir(src, dst)
	}
	if os.Link(src, dst) == nil {
		return nil
	}
	return copyFile(src, dst)
}

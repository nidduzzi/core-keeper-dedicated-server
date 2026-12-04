package main

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestLinkEntryFallsBackWhenSymlinksAreDenied(t *testing.T) {
	old := symlinkFunc
	symlinkFunc = func(string, string) error { return errors.New("privilege not held") }
	defer func() { symlinkFunc = old }()

	dir := t.TempDir()
	file := filepath.Join(dir, "UnityPlayer.dll")
	if err := os.WriteFile(file, []byte("dll"), 0644); err != nil {
		t.Fatal(err)
	}
	sub := filepath.Join(dir, "Data")
	if err := os.MkdirAll(sub, 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(sub, "a.bin"), []byte("bin"), 0644); err != nil {
		t.Fatal(err)
	}

	out := t.TempDir()
	if err := linkEntry(file, filepath.Join(out, "UnityPlayer.dll")); err != nil {
		t.Fatalf("file: %v", err)
	}
	if err := linkEntry(sub, filepath.Join(out, "Data")); err != nil {
		t.Fatalf("dir: %v", err)
	}
	if b, err := os.ReadFile(filepath.Join(out, "UnityPlayer.dll")); err != nil || string(b) != "dll" {
		t.Fatalf("file content: %q %v", b, err)
	}
	if b, err := os.ReadFile(filepath.Join(out, "Data", "a.bin")); err != nil || string(b) != "bin" {
		t.Fatalf("dir content: %q %v", b, err)
	}
}

func TestLinkEntryMissingSource(t *testing.T) {
	old := symlinkFunc
	symlinkFunc = func(string, string) error { return errors.New("denied") }
	defer func() { symlinkFunc = old }()
	if err := linkEntry(filepath.Join(t.TempDir(), "nope"), filepath.Join(t.TempDir(), "x")); err == nil {
		t.Fatal("expected an error for a missing source")
	}
}

package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestMoveToTrashKeepsData(t *testing.T) {
	root := t.TempDir()
	src := filepath.Join(root, "inst1")
	if err := os.MkdirAll(filepath.Join(src, "worlds"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(src, "worlds", "0.world.gzip"), []byte("w"), 0o644); err != nil {
		t.Fatal(err)
	}
	trash := filepath.Join(root, ".trash")

	for i := 0; i < 2; i++ { // second pass checks name collisions
		if err := moveToTrash(trash, src); err != nil {
			t.Fatal(err)
		}
		if _, err := os.Stat(src); !os.IsNotExist(err) {
			t.Fatalf("source should be gone, got %v", err)
		}
		if err := os.MkdirAll(filepath.Join(src, "worlds"), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	entries, _ := os.ReadDir(trash)
	if len(entries) < 2 {
		t.Fatalf("expected 2 trash entries, got %d", len(entries))
	}
	if err := moveToTrash(trash, filepath.Join(root, "missing")); err != nil {
		t.Fatalf("missing path must not error: %v", err)
	}
}

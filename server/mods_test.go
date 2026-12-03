package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestDeleteModMovesToTrash(t *testing.T) {
	root := t.TempDir()
	mods := filepath.Join(root, "shared_mods")
	if err := os.MkdirAll(filepath.Join(mods, "CoolMod"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(mods, "CoolMod", "mod.json"), []byte("{}"), 0644); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(mods, "Off.disabled"), 0755); err != nil {
		t.Fatal(err)
	}
	mm := &ModManager{}
	mm.SetSharedModsDir(mods)

	for _, id := range []string{"CoolMod", "Off"} {
		if err := mm.DeleteMod(id); err != nil {
			t.Fatalf("delete %s: %v", id, err)
		}
	}
	if entries, _ := os.ReadDir(mods); len(entries) != 0 {
		t.Errorf("mods dir not empty: %v", entries)
	}
	trash, err := os.ReadDir(filepath.Join(root, ".trash"))
	if err != nil || len(trash) != 2 {
		t.Fatalf("expected 2 trashed entries, got %v (err %v)", trash, err)
	}
}

func TestDeleteModRejectsPaths(t *testing.T) {
	root := t.TempDir()
	victim := filepath.Join(root, "keepme")
	if err := os.MkdirAll(victim, 0755); err != nil {
		t.Fatal(err)
	}
	mods := filepath.Join(root, "shared_mods")
	_ = os.MkdirAll(mods, 0755)
	mm := &ModManager{}
	mm.SetSharedModsDir(mods)
	for _, id := range []string{"", ".", "..", "../keepme", "a/b", `a\b`} {
		if err := mm.DeleteMod(id); err == nil {
			t.Errorf("id %q should be rejected", id)
		}
	}
	if _, err := os.Stat(victim); err != nil {
		t.Errorf("directory outside the mods dir was touched: %v", err)
	}
}

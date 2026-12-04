package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func newTestManager(t *testing.T) *InstanceManager {
	t.Helper()
	dir := t.TempDir()
	return NewInstanceManager(dir, dir, 0)
}

func TestUpdateInstanceKeepsOmittedFields(t *testing.T) {
	im := newTestManager(t)
	inst, err := im.CreateInstance(ServerInstance{
		ID: "a", Name: "Alpha", Port: 27015, NetworkMode: "direct", Password: "secret",
		WorldIndex: 3, WorldName: "Home", WorldSeed: 42, WorldMode: 2, MaxPlayers: 8, AutoStart: false,
	})
	if err != nil {
		t.Fatal(err)
	}

	// Renaming the world (what the world-rename handler does) must not touch anything else.
	newName := "Renamed"
	if err := im.UpdateInstance(inst.ID, InstanceUpdate{WorldName: &newName}); err != nil {
		t.Fatal(err)
	}
	rt, _ := im.GetInstanceRuntime(inst.ID)
	got := rt.Instance
	if got.WorldName != "Renamed" {
		t.Errorf("world name = %q", got.WorldName)
	}
	if got.Password != "secret" || got.WorldIndex != 3 || got.WorldSeed != 42 || got.WorldMode != 2 || got.MaxPlayers != 8 || got.Port != 27015 || got.NetworkMode != "direct" || got.Name != "Alpha" {
		t.Errorf("omitted fields were reset: %+v", got)
	}
	if cfg := rt.ConfigMgr.Get(); cfg.Password != "secret" || cfg.WorldIndex != 3 {
		t.Errorf("config was reset too: password=%q worldIndex=%d", cfg.Password, cfg.WorldIndex)
	}
}

func TestUpdateInstanceCanSetZeroValues(t *testing.T) {
	im := newTestManager(t)
	inst, _ := im.CreateInstance(ServerInstance{ID: "a", Name: "Alpha", Port: 27015, Password: "secret", WorldIndex: 3, AutoStart: false})

	// Explicit zero values are real changes (clear the password, back to slot 0, turn auto-start on then off).
	var up InstanceUpdate
	if err := json.Unmarshal([]byte(`{"password":"","worldIndex":0,"autoStart":false}`), &up); err != nil {
		t.Fatal(err)
	}
	if err := im.UpdateInstance(inst.ID, up); err != nil {
		t.Fatal(err)
	}
	rt, _ := im.GetInstanceRuntime(inst.ID)
	if rt.Instance.Password != "" || rt.Instance.WorldIndex != 0 {
		t.Errorf("explicit zero values were ignored: %+v", rt.Instance)
	}
}

func TestUpdateInstancePortConflict(t *testing.T) {
	im := newTestManager(t)
	_, _ = im.CreateInstance(ServerInstance{ID: "a", Name: "A", Port: 27015})
	b, _ := im.CreateInstance(ServerInstance{ID: "b", Name: "B", Port: 27025})
	port := 27015
	if err := im.UpdateInstance(b.ID, InstanceUpdate{Port: &port}); err == nil {
		t.Error("expected a port conflict error")
	}
	rt, _ := im.GetInstanceRuntime("b")
	if rt.Instance.Port != 27025 {
		t.Errorf("port changed despite conflict: %d", rt.Instance.Port)
	}
}

func TestFreshStartImportsLegacyData(t *testing.T) {
	dir := t.TempDir()
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	must(os.MkdirAll(filepath.Join(dir, "worlds"), 0755))
	must(os.MkdirAll(filepath.Join(dir, "worldinfos"), 0755))
	must(os.WriteFile(filepath.Join(dir, "worlds", "0.world.gzip"), []byte("save"), 0644))
	must(os.WriteFile(filepath.Join(dir, "worldinfos", "0.worldinfo"), []byte("info"), 0644))
	must(os.WriteFile(filepath.Join(dir, "Admins.json"), []byte(`{"adminList":[]}`), 0644))
	must(os.WriteFile(filepath.Join(dir, "ServerConfig.json"),
		[]byte(`{"world":2,"worldName":"Old Home","password":"pw","maxNumberPlayers":4,"worldMode":1,"worldSeed":"77"}`), 0644))

	im := NewInstanceManager(dir, t.TempDir(), 8080)
	rts := im.GetAllRuntimes()
	if len(rts) != 1 {
		t.Fatalf("want 1 imported instance, got %d", len(rts))
	}
	inst := rts[0].Instance
	if inst.WorldName != "Old Home" || inst.Name != "Old Home" || inst.Password != "pw" ||
		inst.MaxPlayers != 4 || inst.WorldIndex != 2 || inst.WorldMode != 1 || inst.WorldSeed != 77 {
		t.Fatalf("settings not imported: %+v", inst)
	}
	if im.activeID != inst.ID {
		t.Fatalf("imported instance should be active")
	}
	dst := filepath.Join(dir, "instances", inst.ID)
	for _, f := range []string{"worlds/0.world.gzip", "worldinfos/0.worldinfo", "Admins.json"} {
		if _, err := os.Stat(filepath.Join(dst, f)); err != nil {
			t.Errorf("%s not copied: %v", f, err)
		}
	}
	if _, err := os.Stat(filepath.Join(dir, "worlds", "0.world.gzip")); err != nil {
		t.Error("original save must stay in place")
	}

	// A second start must not import again.
	im2 := NewInstanceManager(dir, t.TempDir(), 8080)
	if n := len(im2.GetAllRuntimes()); n != 1 {
		t.Fatalf("restart changed the instance count to %d", n)
	}
}

func TestFreshStartWithoutLegacyDataIsEmpty(t *testing.T) {
	im := NewInstanceManager(t.TempDir(), t.TempDir(), 8080)
	if n := len(im.GetAllRuntimes()); n != 0 {
		t.Fatalf("want no instances, got %d", n)
	}
}

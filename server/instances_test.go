package main

import (
	"encoding/json"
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

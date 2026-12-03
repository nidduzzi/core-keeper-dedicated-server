package main

import (
	"encoding/json"
	"testing"
)

// The config handlers decode the request body on top of the current config; this pins the behaviour
// that makes that safe: Get returns a copy, and decoding a partial body leaves other fields alone.
func TestPartialConfigDecodeKeepsOtherFields(t *testing.T) {
	cm := NewConfigManager(t.TempDir(), t.TempDir(), 8080)
	cur := cm.Get()
	cur.ModioApiKey = "secret-key"
	cur.Password = "pw"
	cur.Discord.WebhookURL = "https://example.invalid/hook"
	if err := cm.Update(cur); err != nil {
		t.Fatal(err)
	}

	next := cm.Get().Clone()
	if err := json.Unmarshal([]byte(`{"maxPlayers":42}`), &next); err != nil {
		t.Fatal(err)
	}
	if err := cm.Update(next); err != nil {
		t.Fatal(err)
	}
	got := cm.Get()
	if got.MaxPlayers != 42 || got.ModioApiKey != "secret-key" || got.Password != "pw" || got.Discord.WebhookURL != "https://example.invalid/hook" {
		t.Errorf("omitted fields were reset: %+v", got)
	}
}

func TestCloneDoesNotShareDiscordMessages(t *testing.T) {
	cm := NewConfigManager(t.TempDir(), t.TempDir(), 8080)
	clone := cm.Get().Clone()
	if err := json.Unmarshal([]byte(`{"discord":{"messages":{"server_online":{"title":"changed"}}}}`), &clone); err != nil {
		t.Fatal(err)
	}
	if cm.Get().Discord.Messages["server_online"].Title == "changed" {
		t.Error("decoding into the clone modified the live config")
	}
}

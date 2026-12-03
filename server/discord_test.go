package main

import (
	"regexp"
	"testing"
)

func TestDiscordDefaultsAreConsistent(t *testing.T) {
	d := discordDefaults()
	placeholder := regexp.MustCompile(`\{(\w+)\}`)
	listed := map[string]map[string]bool{}
	for _, e := range d.Events {
		listed[e.Key] = map[string]bool{}
		for _, v := range e.Vars {
			listed[e.Key][v] = true
		}
	}
	if len(d.Config.Messages) != len(d.Events) {
		t.Fatalf("%d default messages but %d events", len(d.Config.Messages), len(d.Events))
	}
	for key, msg := range d.Config.Messages {
		vars, ok := listed[key]
		if !ok {
			t.Errorf("event %q has a default message but is not listed", key)
			continue
		}
		for _, text := range []string{msg.Title, msg.Description} {
			for _, m := range placeholder.FindAllStringSubmatch(text, -1) {
				if !vars[m[1]] {
					t.Errorf("event %q template uses {%s}, which is not in its variable list", key, m[1])
				}
			}
		}
	}
}

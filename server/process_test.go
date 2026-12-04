package main

import (
	"reflect"
	"testing"
)

func TestGameCommand(t *testing.T) {
	plain := gameCommand("", "/g/CoreKeeperServer", []string{"-batchmode"})
	if !reflect.DeepEqual(plain.Args, []string{"/g/CoreKeeperServer", "-batchmode"}) {
		t.Fatalf("plain: %v", plain.Args)
	}
	wrapped := gameCommand("  /opt/VirtualGL/bin/vglrun -d egl0 ", "/g/CoreKeeperServer", []string{"-batchmode", "-port", "1"})
	want := []string{"/opt/VirtualGL/bin/vglrun", "-d", "egl0", "/g/CoreKeeperServer", "-batchmode", "-port", "1"}
	if !reflect.DeepEqual(wrapped.Args, want) {
		t.Fatalf("wrapped: %v", wrapped.Args)
	}
}

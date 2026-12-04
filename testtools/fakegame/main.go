// fakegame stands in for the Core Keeper dedicated server in the user-journey tests. It parses the
// same arguments, reports whether the requested world slot already existed (creating it if not), prints
// the "Started session" line the manager looks for, writes GameID.txt, records what it was given in
// fakegame-args.json inside the data path, and runs until it is told to stop.
package main

import (
	"encoding/json"
	"fmt"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"syscall"
)

func main() {
	args := os.Args[1:]
	get := func(flag string) (string, bool) {
		for i, a := range args {
			if a == flag && i+1 < len(args) {
				return args[i+1], true
			}
		}
		return "", false
	}
	data, _ := get("-datapath")
	world, _ := get("-world")
	name, _ := get("-worldname")
	port, hasPort := get("-port")
	slot, _ := strconv.Atoi(world)

	fmt.Println("[fakegame] Unity-like startup, GameInfo path:", data)
	worldFile := filepath.Join(data, "worlds", fmt.Sprintf("%d.world.gzip", slot))
	existed := false
	if info, err := os.Stat(worldFile); err == nil && info.Size() > 0 {
		existed = true
		fmt.Printf("[fakegame] Loading existing world slot %d (%d bytes)\n", slot, info.Size())
	} else {
		fmt.Printf("[fakegame] No world in slot %d: generating a new one\n", slot)
		_ = os.MkdirAll(filepath.Dir(worldFile), 0o755)
		_ = os.WriteFile(worldFile, []byte{0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 0xff, 3, 0}, 0o644)
	}

	rec, _ := json.Marshal(map[string]any{"args": args, "existed": existed, "slot": slot, "name": name, "direct": hasPort, "port": port})
	_ = os.WriteFile(filepath.Join(data, "fakegame-args.json"), rec, 0o644)

	gameID := "FakeGameID1234567"
	_ = os.WriteFile(filepath.Join(data, "GameID.txt"), []byte(gameID), 0o644)
	fmt.Printf("Started session with info: 203.0.113.7;%s;%s;secret\n", orDefault(port, "27015"), gameID)

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	<-stop
	fmt.Println("[fakegame] stopping")
}

func orDefault(v, d string) string {
	if v == "" {
		return d
	}
	return v
}

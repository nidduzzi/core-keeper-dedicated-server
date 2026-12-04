package main

import (
	"io/fs"
	"os"
	"path/filepath"
	"testing"
	"testing/fstest"
)

func TestPickUI(t *testing.T) {
	emb := fstest.MapFS{"index.html": {Data: []byte("embedded")}}
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte("disk"), 0644); err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		explicit, has bool
		want, label   string
	}{
		{true, true, "disk", dir},
		{false, true, "embedded", "embedded"},
		{false, false, "disk", dir},
	}
	for _, c := range cases {
		fsys, label := pickUI(dir, c.explicit, emb, c.has)
		b, err := readFS(fsys, "index.html")
		if err != nil || b != c.want || label != c.label {
			t.Errorf("explicit=%v has=%v: got %q %q (%v), want %q %q", c.explicit, c.has, b, label, err, c.want, c.label)
		}
	}
}

func TestIsLoopback(t *testing.T) {
	for addr, want := range map[string]bool{"127.0.0.1": true, "::1": true, "localhost": true, "0.0.0.0": false, "192.168.1.5": false} {
		if isLoopback(addr) != want {
			t.Errorf("isLoopback(%q) != %v", addr, want)
		}
	}
}

func TestEmbeddedUIAbsentInPlainCheckout(t *testing.T) {
	if _, ok := embeddedUI(); ok {
		t.Skip("this build embeds a UI")
	}
}

func readFS(fsys fs.FS, name string) (string, error) {
	b, err := fs.ReadFile(fsys, name)
	return string(b), err
}

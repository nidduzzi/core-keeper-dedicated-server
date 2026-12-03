package main

import (
	"fmt"
	"os"
	"path/filepath"
	"time"
)

// moveToTrash moves path into trashRoot instead of deleting it, so a mistaken
// delete can be undone by moving the folder back. It never falls back to a
// hard delete: if the move fails, the data stays where it is and an error is
// returned. A missing path is not an error.
func moveToTrash(trashRoot, path string) error {
	if _, err := os.Lstat(path); os.IsNotExist(err) {
		return nil
	}
	if err := os.MkdirAll(trashRoot, 0o755); err != nil {
		return fmt.Errorf("create trash dir: %w", err)
	}
	stamp := time.Now().UTC().Format("20060102-150405")
	dest := filepath.Join(trashRoot, fmt.Sprintf("%s_%s", stamp, filepath.Base(path)))
	for i := 1; ; i++ { // avoid clobbering an existing trash entry
		if _, err := os.Lstat(dest); os.IsNotExist(err) {
			break
		}
		dest = filepath.Join(trashRoot, fmt.Sprintf("%s_%s_%d", stamp, filepath.Base(path), i))
	}
	if err := os.Rename(path, dest); err != nil {
		return fmt.Errorf("move %s to trash (data kept in place): %w", path, err)
	}
	return nil
}

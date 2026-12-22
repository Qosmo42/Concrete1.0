package poller

import (
	"context"
	"path/filepath"
	"testing"
)

func TestDynamicPollerScalingAndBulkImport(t *testing.T) {
	tmp := t.TempDir()
	m := &Manager{
		configPath: filepath.Join(tmp, "config.json"),
		nextSlotID: 1,
		cancels:    make(map[int]context.CancelFunc),
		cfg: AppConfig{
			OutputDir:       filepath.Join(tmp, "downloads"),
			PollIntervalSec: 60,
			Links:           make([]string, DefaultSlots),
		},
	}
	for _, raw := range m.cfg.Links {
		m.slots = append(m.slots, m.newSlotLocked(raw))
	}

	// 1. Default 5 concurrent pollers
	snap := m.GetSnapshot(false)
	if len(snap.Slots) != 5 {
		t.Fatalf("expected default 5 poller slots, got %d", len(snap.Slots))
	}

	// 2. Dynamically add 2 more poller slots -> 7 total
	if _, err := m.AddSlot("https://gofile.io/d/abc123"); err != nil {
		t.Fatalf("AddSlot #6 failed: %v", err)
	}
	if _, err := m.AddSlot(""); err != nil {
		t.Fatalf("AddSlot #7 failed: %v", err)
	}
	if got := len(m.GetSnapshot(false).Slots); got != 7 {
		t.Fatalf("expected 7 poller slots after adding 2, got %d", got)
	}

	// 3. Remove 4 slots -> 3 total
	for i := 0; i < 4; i++ {
		firstID := m.GetSnapshot(false).Slots[0].ID
		if err := m.RemoveSlot(firstID); err != nil {
			t.Fatalf("RemoveSlot failed: %v", err)
		}
	}
	if got := len(m.GetSnapshot(false).Slots); got != 3 {
		t.Fatalf("expected 3 poller slots after removing 4, got %d", got)
	}

	// 4. Bulk import 6 URLs -> fills empty slots and auto-spawns additional slots
	imported := m.BulkImport([]string{
		"https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/view",
		"https://www.dropbox.com/scl/fi/a1/b.zip?rlkey=k1&dl=0",
		"https://mega.nz/file/AbCdEfGh#0123456789abcdef0123456789abcdef0123456789M",
		"https://gofile.io/d/item4",
		"https://1drv.ms/u/s!item5",
		"https://example.com/item6.zip",
	})
	if imported != 6 {
		t.Fatalf("expected 6 imported links, got %d", imported)
	}
	if got := len(m.GetSnapshot(false).Slots); got < 6 {
		t.Fatalf("expected at least 6 slots after bulk import, got %d", got)
	}
}

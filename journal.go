package main

import (
	"bufio"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"os"
)

// journalEvent contains only the admitted operation and, for registration,
// the SHA-256 hash of its bearer token. The token itself is never stored.
type journalEvent struct {
	Command   command `json:"command"`
	TokenHash string  `json:"tokenHash,omitempty"`
}

// replayJournal restores only complete, admitted records. An interrupted final
// append can leave a partial record, which is removed before any new writes.
func replayJournal(path string, e *engine, tokens map[string]uint64) error {
	file, err := os.OpenFile(path, os.O_RDWR, 0600)
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		return err
	}
	defer file.Close()
	reader := bufio.NewReader(file)
	var offset int64
	for {
		line, err := reader.ReadBytes('\n')
		if err == io.EOF {
			if len(line) != 0 {
				if err := file.Truncate(offset); err != nil {
					return err
				}
				return file.Sync()
			}
			return nil
		}
		if err != nil {
			return err
		}
		var event journalEvent
		if err := json.Unmarshal(line, &event); err != nil {
			return fmt.Errorf("invalid journal record at %d: %w", offset, err)
		}
		if err := replayEvent(e, tokens, event); err != nil {
			return fmt.Errorf("journal record at %d: %w", offset, err)
		}
		offset += int64(len(line))
	}
}

func replayEvent(e *engine, tokens map[string]uint64, event journalEvent) error {
	c := event.Command
	switch c.Action {
	case "register":
		hash, err := hex.DecodeString(event.TokenHash)
		if err != nil || len(hash) != 32 {
			return fmt.Errorf("invalid registration token hash")
		}
		if _, exists := tokens[event.TokenHash]; exists {
			return fmt.Errorf("duplicate token hash")
		}
	case "follow", "unfollow", "post", "delete", "like", "unlike":
		if event.TokenHash != "" {
			return fmt.Errorf("unexpected token hash")
		}
	default:
		return fmt.Errorf("invalid journal action %q", c.Action)
	}
	result, err := e.call(nil, c)
	if err != nil || !result.OK {
		return fmt.Errorf("command rejected: %v", err)
	}
	if result.Changed {
		committed, err := e.call(nil, command{Action: "commit"})
		if err != nil || !committed.OK {
			return fmt.Errorf("commit failed: %v", err)
		}
	}
	if c.Action == "register" {
		tokens[event.TokenHash] = c.Actor
	}
	return nil
}

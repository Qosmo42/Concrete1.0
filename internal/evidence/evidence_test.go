package evidence

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/NAXG/postshot/internal/engine"
)

func TestEvidenceKeepsAuthentication(t *testing.T) {
	prefix := filepath.Join(t.TempDir(), "auth")
	_, err := Write(prefix, engine.Config{Method: "GET", URL: "https://example.test"}, engine.Result{Request: "Authorization: Bearer secret", Response: "Cookie: sid=secret"})
	if err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(prefix + ".json")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(data), "Bearer secret") || !strings.Contains(string(data), "sid=secret") {
		t.Fatal("authentication data was removed from evidence")
	}
}

func TestMarkedTextHighlightsOnlyMatch(t *testing.T) {
	got, _, _ := svg(Record{Request: "GET / HTTP/1.1", Response: "Server: example", Marks: []string{"example"}})
	if !strings.Contains(got, "fill=\"#fee2e2\"") || !strings.Contains(got, "width=\"75.4\"") {
		t.Fatalf("match background missing: %s", got)
	}
}

func TestWriteEvidence(t *testing.T) {
	prefix := filepath.Join(t.TempDir(), "evidence")
	_, err := Write(prefix, engine.Config{Method: "GET", URL: "https://example.test"}, engine.Result{Status: 200, Request: "GET / HTTP/1.1\nHost: example.test", Response: "HTTP/1.1 200 OK"})
	if err != nil {
		t.Fatal(err)
	}
	for _, ext := range []string{".json", ".txt", ".svg", ".png"} {
		if _, err := os.Stat(prefix + ext); err != nil {
			t.Errorf("missing evidence file %s: %v", ext, err)
		}
	}
	data, err := os.ReadFile(prefix + ".svg")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(data), "请求包") || !strings.Contains(string(data), "响应包") {
		t.Fatal("evidence SVG missing panels")
	}
}

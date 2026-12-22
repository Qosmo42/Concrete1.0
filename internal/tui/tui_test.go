package tui

import (
	"strings"
	"testing"
)

func TestPrettyJSON(t *testing.T) {
	got := prettyJSON("POST / HTTP/1.1\nContent-Type: application/json\n\n{\"ok\":true}")
	if !strings.Contains(got, "\n  \"ok\": true") {
		t.Fatalf("JSON was not formatted: %s", got)
	}
}

func TestWrap(t *testing.T) {
	got := wrap("abcdef", 3)
	if len(got) != 2 || got[0] != "abc" || got[1] != "def" {
		t.Fatalf("unexpected wrapping: %#v", got)
	}
}

func TestFormatHTTPHasLineNumbers(t *testing.T) {
	got := strings.Join(formatHTTP("GET / HTTP/1.1\nHost: example.test", 80), "\n")
	if !strings.Contains(got, "1") || !strings.Contains(got, "Host:") {
		t.Fatalf("unexpected formatted packet: %s", got)
	}
}

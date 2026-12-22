package engine

import (
	"os"
	"strings"
	"testing"
)

// Run with POSTSHOT_LIVE_TEST=1 go test ./internal/engine -run TestBaiduGET -v.
func TestBaiduGET(t *testing.T) {
	if os.Getenv("POSTSHOT_LIVE_TEST") != "1" {
		t.Skip("set POSTSHOT_LIVE_TEST=1 to enable the external Baidu smoke test")
	}
	res := Send(Config{Method: "GET", URL: "https://www.baidu.com", Timeout: 15})
	if !res.OK {
		t.Fatalf("Baidu request failed: %s", res.Error)
	}
	if res.Status < 200 || res.Status >= 400 {
		t.Fatalf("unexpected status: %d", res.Status)
	}
	if !strings.HasPrefix(res.Request, "GET / HTTP/1.1") {
		t.Fatalf("unexpected request dump: %s", res.Request)
	}
	if !strings.Contains(res.Response, "HTTP/1.1 200") {
		t.Fatalf("unexpected response dump: %s", res.Response)
	}
}

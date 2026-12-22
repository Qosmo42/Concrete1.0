package engine

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestBodySourceConflict(t *testing.T) {
	res := Send(Config{Method: "POST", URL: "https://example.test", JSON: `{}`, Body: "raw"})
	if !strings.Contains(res.Error, "只能选择一种") {
		t.Fatalf("unexpected error: %s", res.Error)
	}
}

func TestResponseLimitIsReported(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { _, _ = w.Write([]byte("0123456789")) }))
	defer server.Close()
	res := Send(Config{Method: "GET", URL: server.URL, ResponseLimit: 5, Timeout: 5})
	if !res.OK || !res.ResponseTruncated || res.ResponseLimit != 5 {
		t.Fatalf("error=%q", res.Error)
	}
	if !strings.Contains(res.Response, "响应体已截断") {
		t.Fatalf("truncation marker missing: %s", res.Response)
	}
}

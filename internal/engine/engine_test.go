package engine

import (
	"io"
	"os"
	"strings"
	"testing"
)

func TestSupportedMethod(t *testing.T) {
	for _, method := range []string{"GET", "POST", "PUT", "PATCH", "DELETE"} {
		if !SupportedMethod(method) {
			t.Errorf("%s should be supported", method)
		}
	}
	if !SupportedMethod("OPTIONS") {
		t.Error("OPTIONS should be supported")
	}
}

func TestAddQueryFields(t *testing.T) {
	got, err := addQueryFields("https://example.test/search?old=1", []string{"q=a b", "page=2"})
	if err != nil {
		t.Fatal(err)
	}
	if got != "https://example.test/search?old=1&page=2&q=a+b" {
		t.Fatalf("unexpected URL: %s", got)
	}
}

func TestBuildJSONBody(t *testing.T) {
	body, contentType, err := buildBody(Config{JSON: `{"name":"test"}`})
	if err != nil {
		t.Fatal(err)
	}
	data, _ := io.ReadAll(body)
	if contentType != "application/json" || string(data) != `{"name":"test"}` {
		t.Fatalf("unexpected body: %s %s", contentType, data)
	}
}

func TestBuildGraphQLBody(t *testing.T) {
	body, contentType, err := buildBody(Config{GraphQLQuery: "{ users { id } }", GraphQLVars: `{"limit":10}`})
	if err != nil {
		t.Fatal(err)
	}
	data, _ := io.ReadAll(body)
	if contentType != "application/json" || !strings.Contains(string(data), `"query"`) || !strings.Contains(string(data), `"limit":10`) {
		t.Fatalf("unexpected GraphQL body: %s", data)
	}
}

func TestLoadRawRequest(t *testing.T) {
	file, err := os.CreateTemp(t.TempDir(), "request-*.txt")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = file.WriteString("POST /api HTTP/1.1\r\nHost: example.test\r\nContent-Type: application/json\r\n\r\n{\"ok\":true}")
	_ = file.Close()
	cfg := Config{RawRequest: file.Name()}
	if err := LoadRawRequest(&cfg); err != nil {
		t.Fatal(err)
	}
	if cfg.Method != "POST" || cfg.URL != "https://example.test/api" || cfg.ContentType != "application/json" || cfg.Body != `{"ok":true}` {
		t.Fatalf("raw request not parsed: %+v", cfg)
	}
}

func TestLoadCookies(t *testing.T) {
	file, err := os.CreateTemp(t.TempDir(), "cookies-*.txt")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = file.WriteString("# comment\nsid=abc\nexample.test\tTRUE\t/\tFALSE\t0\trole\tadmin\n")
	_ = file.Close()
	cfg := Config{CookieFile: file.Name()}
	if err := LoadCookies(&cfg); err != nil {
		t.Fatal(err)
	}
	if len(cfg.Headers) != 1 || cfg.Headers[0] != "Cookie: sid=abc; role=admin" {
		t.Fatalf("unexpected cookies: %v", cfg.Headers)
	}
}

func TestPrintableHidesBinary(t *testing.T) {
	got := Printable([]byte("hello\x00world"))
	if !strings.Contains(got, "[binary data omitted]") {
		t.Fatalf("binary marker missing: %q", got)
	}
}

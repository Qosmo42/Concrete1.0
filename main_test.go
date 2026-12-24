package main

import (
	"bytes"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func setupTestHandler(t *testing.T, cfg Config) (http.Handler, string) {
	t.Helper()
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "hello.txt"), []byte("hello world"), 0o644); err != nil {
		t.Fatal(err)
	}
	protectedBin := filepath.Join(dir, "quickshare")
	if err := os.WriteFile(protectedBin, []byte("fake binary"), 0o755); err != nil {
		t.Fatal(err)
	}
	if cfg.Mode == "" {
		cfg.Mode = "both"
	}
	protected := map[string]bool{
		filepath.Clean(protectedBin): true,
	}
	return buildServerHandler(cfg, dir, protected), dir
}

func doReq(h http.Handler, method, target string, body io.Reader, headers map[string]string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, target, body)
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestHTTPBrowseDownloadAndProtection(t *testing.T) {
	h, _ := setupTestHandler(t, Config{Mode: "both"})

	// 1. Root returns HTML Web UI
	rec := doReq(h, http.MethodGet, "/", nil, nil)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "QuickShare") {
		t.Fatalf("expected Web UI HTML, got status=%d", rec.Code)
	}

	// 2. API list hides protected binary
	rec = doReq(h, http.MethodGet, "/_api/list", nil, nil)
	var listResp struct {
		Items []fileItem `json:"items"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &listResp); err != nil {
		t.Fatal(err)
	}
	if len(listResp.Items) != 1 || listResp.Items[0].Name != "hello.txt" {
		t.Fatalf("expected only hello.txt, got %+v", listResp.Items)
	}

	// 3. Direct access to protected binary returns 404
	rec = doReq(h, http.MethodGet, "/quickshare", nil, nil)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for protected file, got %d", rec.Code)
	}

	// 4. Download normal file
	rec = doReq(h, http.MethodGet, "/hello.txt", nil, nil)
	if rec.Code != http.StatusOK || rec.Body.String() != "hello world" {
		t.Fatalf("unexpected file response: status=%d body=%q", rec.Code, rec.Body.String())
	}

	// 5. Embedded SVG icon and favicon
	for _, iconPath := range []string{"/_api/icon.svg", "/favicon.ico"} {
		rec = doReq(h, http.MethodGet, iconPath, nil, nil)
		if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "<svg") {
			t.Fatalf("expected SVG icon on %s, got status=%d", iconPath, rec.Code)
		}
	}
}

func TestHTTPUploadMkdirRenameDelete(t *testing.T) {
	h, dir := setupTestHandler(t, Config{Mode: "both"})

	// Upload via multipart
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	fw, _ := mw.CreateFormFile("file", "uploaded.txt")
	_, _ = fw.Write([]byte("uploaded data"))
	mw.Close()

	rec := doReq(h, http.MethodPost, "/_api/upload?path=", &buf, map[string]string{
		"Content-Type": mw.FormDataContentType(),
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("upload failed: %d %s", rec.Code, rec.Body.String())
	}
	got, err := os.ReadFile(filepath.Join(dir, "uploaded.txt"))
	if err != nil || string(got) != "uploaded data" {
		t.Fatalf("uploaded file mismatch: err=%v got=%q", err, string(got))
	}

	// Mkdir
	rec = doReq(h, http.MethodPost, "/_api/mkdir", strings.NewReader(`{"path":"","name":"docs"}`), map[string]string{
		"Content-Type": "application/json",
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("mkdir failed: status=%d", rec.Code)
	}

	// Rename
	rec = doReq(h, http.MethodPost, "/_api/rename", strings.NewReader(`{"path":"uploaded.txt","newName":"renamed.txt"}`), map[string]string{
		"Content-Type": "application/json",
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("rename failed: status=%d", rec.Code)
	}

	// Delete
	rec = doReq(h, http.MethodPost, "/_api/delete", strings.NewReader(`{"path":"renamed.txt"}`), map[string]string{
		"Content-Type": "application/json",
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("delete failed: status=%d", rec.Code)
	}
	if _, err := os.Stat(filepath.Join(dir, "renamed.txt")); !os.IsNotExist(err) {
		t.Fatalf("expected renamed.txt to be deleted")
	}
}

func TestWebDAVFullFlow(t *testing.T) {
	h, _ := setupTestHandler(t, Config{Mode: "both"})

	// OPTIONS on /dav/
	rec := doReq(h, http.MethodOptions, "/dav/", nil, nil)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Header().Get("DAV"), "1, 2") {
		t.Fatalf("OPTIONS failed: status=%d DAV=%q", rec.Code, rec.Header().Get("DAV"))
	}

	// PROPFIND on /dav/
	rec = doReq(h, "PROPFIND", "/dav/", nil, map[string]string{"Depth": "1"})
	if rec.Code != http.StatusMultiStatus {
		t.Fatalf("PROPFIND expected 207, got %d", rec.Code)
	}
	body := rec.Body.String()
	if !strings.Contains(body, "hello.txt") || strings.Contains(body, "quickshare") {
		t.Fatalf("PROPFIND body unexpected: %s", body)
	}

	// MKCOL
	rec = doReq(h, "MKCOL", "/dav/sub", nil, nil)
	if rec.Code != http.StatusCreated {
		t.Fatalf("MKCOL failed: status=%d", rec.Code)
	}

	// PUT
	rec = doReq(h, http.MethodPut, "/dav/sub/note.txt", strings.NewReader("dav content"), nil)
	if rec.Code != http.StatusCreated {
		t.Fatalf("PUT failed: status=%d", rec.Code)
	}

	// GET
	rec = doReq(h, http.MethodGet, "/dav/sub/note.txt", nil, nil)
	if rec.Code != http.StatusOK || rec.Body.String() != "dav content" {
		t.Fatalf("WebDAV GET mismatch: status=%d body=%q", rec.Code, rec.Body.String())
	}

	// LOCK & UNLOCK
	rec = doReq(h, "LOCK", "/dav/sub/note.txt", nil, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("LOCK failed: status=%d", rec.Code)
	}
	lockToken := rec.Header().Get("Lock-Token")
	if lockToken == "" {
		t.Fatalf("expected Lock-Token header")
	}

	rec = doReq(h, "UNLOCK", "/dav/sub/note.txt", nil, map[string]string{"Lock-Token": lockToken})
	if rec.Code != http.StatusNoContent {
		t.Fatalf("UNLOCK failed: status=%d", rec.Code)
	}

	// COPY
	rec = doReq(h, "COPY", "/dav/sub/note.txt", nil, map[string]string{
		"Destination": "/dav/sub/copy.txt",
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("COPY failed: status=%d", rec.Code)
	}

	// MOVE
	rec = doReq(h, "MOVE", "/dav/sub/copy.txt", nil, map[string]string{
		"Destination": "/dav/sub/moved.txt",
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("MOVE failed: status=%d", rec.Code)
	}

	// DELETE
	rec = doReq(h, http.MethodDelete, "/dav/sub", nil, nil)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("DELETE failed: status=%d", rec.Code)
	}
}

func TestAuthAndReadOnly(t *testing.T) {
	h, _ := setupTestHandler(t, Config{
		Mode:     "both",
		User:     "admin",
		Pass:     "secret",
		ReadOnly: true,
	})

	// Without auth -> 401
	rec := doReq(h, http.MethodGet, "/hello.txt", nil, nil)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 without auth, got %d", rec.Code)
	}

	// With auth -> 200
	req := httptest.NewRequest(http.MethodGet, "/hello.txt", nil)
	req.SetBasicAuth("admin", "secret")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 with auth, got %d", rec.Code)
	}

	// Write operation in read-only mode -> 403
	req = httptest.NewRequest(http.MethodPut, "/dav/new.txt", strings.NewReader("nope"))
	req.SetBasicAuth("admin", "secret")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 in read-only mode, got %d", rec.Code)
	}
}

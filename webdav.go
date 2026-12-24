package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/xml"
	"fmt"
	"io"
	"mime"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// WebDAVHandler implements RFC 4918 Class 1 & Class 2 WebDAV using only Go stdlib.
type WebDAVHandler struct {
	RootDir    string
	Prefix     string
	ReadOnly   bool
	ShowHidden bool
	Protected  map[string]bool // absolute paths to hide/protect (binary, pid, log)
	locks      *lockManager
}

func NewWebDAVHandler(rootDir, prefix string, readOnly, showHidden bool, protected map[string]bool) *WebDAVHandler {
	return &WebDAVHandler{
		RootDir:    rootDir,
		Prefix:     strings.TrimSuffix(prefix, "/"),
		ReadOnly:   readOnly,
		ShowHidden: showHidden,
		Protected:  protected,
		locks:      newLockManager(),
	}
}

func (h *WebDAVHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	// Always advertise DAV capabilities
	w.Header().Set("DAV", "1, 2")
	w.Header().Set("MS-Author-Via", "DAV")

	switch r.Method {
	case http.MethodOptions:
		h.handleOptions(w, r)
	case "PROPFIND":
		h.handlePropfind(w, r)
	case "PROPPATCH":
		h.handleProppatch(w, r)
	case http.MethodGet, http.MethodHead:
		h.handleGetOrHead(w, r)
	case http.MethodPut:
		if h.denyIfReadOnly(w) {
			return
		}
		h.handlePut(w, r)
	case "MKCOL":
		if h.denyIfReadOnly(w) {
			return
		}
		h.handleMkcol(w, r)
	case http.MethodDelete:
		if h.denyIfReadOnly(w) {
			return
		}
		h.handleDelete(w, r)
	case "MOVE":
		if h.denyIfReadOnly(w) {
			return
		}
		h.handleMoveOrCopy(w, r, true)
	case "COPY":
		if h.denyIfReadOnly(w) {
			return
		}
		h.handleMoveOrCopy(w, r, false)
	case "LOCK":
		if h.denyIfReadOnly(w) {
			return
		}
		h.handleLock(w, r)
	case "UNLOCK":
		if h.denyIfReadOnly(w) {
			return
		}
		h.handleUnlock(w, r)
	default:
		http.Error(w, "Method Not Allowed", http.StatusMethodNotAllowed)
	}
}

func (h *WebDAVHandler) denyIfReadOnly(w http.ResponseWriter) bool {
	if h.ReadOnly {
		http.Error(w, "Forbidden: read-only mode", http.StatusForbidden)
		return true
	}
	return false
}

func (h *WebDAVHandler) resolvePath(urlPath string) (rel string, abs string, ok bool) {
	p := urlPath
	if h.Prefix != "" && strings.HasPrefix(p, h.Prefix) {
		p = strings.TrimPrefix(p, h.Prefix)
	}
	clean := path.Clean("/" + p)
	rel = strings.TrimPrefix(clean, "/")
	abs = filepath.Join(h.RootDir, filepath.FromSlash(rel))

	// Ensure abs is inside RootDir (prevent path traversal)
	rootClean := filepath.Clean(h.RootDir)
	absClean := filepath.Clean(abs)
	if absClean != rootClean && !strings.HasPrefix(absClean, rootClean+string(os.PathSeparator)) {
		return "", "", false
	}
	if h.Protected[absClean] {
		return "", "", false
	}
	return rel, absClean, true
}

func (h *WebDAVHandler) isHiddenEntry(name, absPath string) bool {
	if h.Protected[filepath.Clean(absPath)] {
		return true
	}
	if !h.ShowHidden && strings.HasPrefix(name, ".") {
		return true
	}
	return false
}

func (h *WebDAVHandler) handleOptions(w http.ResponseWriter, r *http.Request) {
	if h.ReadOnly {
		w.Header().Set("Allow", "OPTIONS, GET, HEAD, PROPFIND")
	} else {
		w.Header().Set("Allow", "OPTIONS, GET, HEAD, PUT, DELETE, PROPFIND, PROPPATCH, MKCOL, COPY, MOVE, LOCK, UNLOCK")
	}
	w.WriteHeader(http.StatusOK)
}

func (h *WebDAVHandler) handleGetOrHead(w http.ResponseWriter, r *http.Request) {
	_, absPath, ok := h.resolvePath(r.URL.Path)
	if !ok {
		http.NotFound(w, r)
		return
	}
	info, err := os.Stat(absPath)
	if err != nil {
		if os.IsNotExist(err) {
			http.NotFound(w, r)
		} else {
			http.Error(w, err.Error(), http.StatusInternalServerError)
		}
		return
	}
	if info.IsDir() {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		if r.Method == http.MethodGet {
			_, _ = w.Write([]byte("WebDAV collection\n"))
		}
		return
	}
	f, err := os.Open(absPath)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	defer f.Close()
	w.Header().Set("ETag", makeETag(info))
	http.ServeContent(w, r, info.Name(), info.ModTime(), f)
}

func (h *WebDAVHandler) handlePut(w http.ResponseWriter, r *http.Request) {
	_, absPath, ok := h.resolvePath(r.URL.Path)
	if !ok {
		http.Error(w, "Forbidden", http.StatusForbidden)
		return
	}
	parent := filepath.Dir(absPath)
	if st, err := os.Stat(parent); err != nil || !st.IsDir() {
		http.Error(w, "Conflict: parent directory does not exist", http.StatusConflict)
		return
	}

	_, statErr := os.Stat(absPath)
	existed := statErr == nil

	// Write to temp file in same dir, then atomic rename
	tmpFile, err := os.CreateTemp(parent, ".quickshare-upload-*")
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	tmpName := tmpFile.Name()
	cleanup := true
	defer func() {
		if cleanup {
			_ = os.Remove(tmpName)
		}
	}()

	if _, err := io.Copy(tmpFile, r.Body); err != nil {
		_ = tmpFile.Close()
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	if err := tmpFile.Close(); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	if err := os.Chmod(tmpName, 0o644); err != nil {
		// non-fatal on some filesystems
	}
	if err := os.Rename(tmpName, absPath); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	cleanup = false

	if info, err := os.Stat(absPath); err == nil {
		w.Header().Set("ETag", makeETag(info))
	}
	if existed {
		w.WriteHeader(http.StatusNoContent)
	} else {
		w.WriteHeader(http.StatusCreated)
	}
}

func (h *WebDAVHandler) handleMkcol(w http.ResponseWriter, r *http.Request) {
	_, absPath, ok := h.resolvePath(r.URL.Path)
	if !ok {
		http.Error(w, "Forbidden", http.StatusForbidden)
		return
	}
	if r.ContentLength > 0 {
		http.Error(w, "Unsupported Media Type", http.StatusUnsupportedMediaType)
		return
	}
	if _, err := os.Stat(absPath); err == nil {
		http.Error(w, "Method Not Allowed: already exists", http.StatusMethodNotAllowed)
		return
	}
	parent := filepath.Dir(absPath)
	if st, err := os.Stat(parent); err != nil || !st.IsDir() {
		http.Error(w, "Conflict: parent does not exist", http.StatusConflict)
		return
	}
	if err := os.Mkdir(absPath, 0o755); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusCreated)
}

func (h *WebDAVHandler) handleDelete(w http.ResponseWriter, r *http.Request) {
	rel, absPath, ok := h.resolvePath(r.URL.Path)
	if !ok || rel == "" {
		http.Error(w, "Forbidden", http.StatusForbidden)
		return
	}
	if _, err := os.Stat(absPath); err != nil {
		if os.IsNotExist(err) {
			http.NotFound(w, r)
		} else {
			http.Error(w, err.Error(), http.StatusInternalServerError)
		}
		return
	}
	if err := os.RemoveAll(absPath); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *WebDAVHandler) handleMoveOrCopy(w http.ResponseWriter, r *http.Request, isMove bool) {
	relSrc, absSrc, ok := h.resolvePath(r.URL.Path)
	if !ok || (isMove && relSrc == "") {
		http.Error(w, "Forbidden", http.StatusForbidden)
		return
	}
	if _, err := os.Stat(absSrc); err != nil {
		if os.IsNotExist(err) {
			http.NotFound(w, r)
		} else {
			http.Error(w, err.Error(), http.StatusInternalServerError)
		}
		return
	}

	destHeader := r.Header.Get("Destination")
	if destHeader == "" {
		http.Error(w, "Bad Request: missing Destination header", http.StatusBadRequest)
		return
	}
	destURL, err := url.Parse(destHeader)
	if err != nil {
		http.Error(w, "Bad Request: invalid Destination", http.StatusBadRequest)
		return
	}
	destPath, err := url.PathUnescape(destURL.Path)
	if err != nil {
		destPath = destURL.Path
	}
	_, absDst, ok := h.resolvePath(destPath)
	if !ok {
		http.Error(w, "Forbidden", http.StatusForbidden)
		return
	}
	if absSrc == absDst {
		http.Error(w, "Forbidden: source and destination are identical", http.StatusForbidden)
		return
	}

	// Check parent exists
	if st, err := os.Stat(filepath.Dir(absDst)); err != nil || !st.IsDir() {
		http.Error(w, "Conflict: destination parent does not exist", http.StatusConflict)
		return
	}

	overwrite := strings.ToUpper(r.Header.Get("Overwrite")) != "F"
	_, dstErr := os.Stat(absDst)
	dstExisted := dstErr == nil
	if dstExisted {
		if !overwrite {
			http.Error(w, "Precondition Failed", http.StatusPreconditionFailed)
			return
		}
		if err := os.RemoveAll(absDst); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
	}

	if isMove {
		if err := os.Rename(absSrc, absDst); err != nil {
			// Fallback to copy+delete across filesystems
			if copyErr := copyRecursive(absSrc, absDst); copyErr != nil {
				http.Error(w, copyErr.Error(), http.StatusInternalServerError)
				return
			}
			_ = os.RemoveAll(absSrc)
		}
	} else {
		if err := copyRecursive(absSrc, absDst); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
	}

	if dstExisted {
		w.WriteHeader(http.StatusNoContent)
	} else {
		w.WriteHeader(http.StatusCreated)
	}
}

func (h *WebDAVHandler) handlePropfind(w http.ResponseWriter, r *http.Request) {
	rel, absPath, ok := h.resolvePath(r.URL.Path)
	if !ok {
		http.NotFound(w, r)
		return
	}
	info, err := os.Stat(absPath)
	if err != nil {
		if os.IsNotExist(err) {
			http.NotFound(w, r)
		} else {
			http.Error(w, err.Error(), http.StatusInternalServerError)
		}
		return
	}

	depth := r.Header.Get("Depth")
	if depth == "" {
		depth = "1"
	}

	var responses []davResponse
	responses = append(responses, h.buildPropResponse(rel, info))

	if info.IsDir() && depth != "0" {
		entries, err := os.ReadDir(absPath)
		if err == nil {
			for _, e := range entries {
				childAbs := filepath.Join(absPath, e.Name())
				if h.isHiddenEntry(e.Name(), childAbs) {
					continue
				}
				childInfo, err := e.Info()
				if err != nil {
					continue
				}
				childRel := path.Join(rel, e.Name())
				responses = append(responses, h.buildPropResponse(childRel, childInfo))
			}
		}
	}

	ms := davMultistatus{
		Xmlns:     "DAV:",
		Responses: responses,
	}

	out, err := xml.MarshalIndent(ms, "", "  ")
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/xml; charset=utf-8")
	w.WriteHeader(http.StatusMultiStatus)
	_, _ = w.Write([]byte(xml.Header))
	_, _ = w.Write(out)
}

func (h *WebDAVHandler) handleProppatch(w http.ResponseWriter, r *http.Request) {
	rel, absPath, ok := h.resolvePath(r.URL.Path)
	if !ok {
		http.NotFound(w, r)
		return
	}
	info, err := os.Stat(absPath)
	if err != nil {
		http.NotFound(w, r)
		return
	}

	href := h.encodeHref(rel, info.IsDir())
	resp := fmt.Sprintf(`%s<D:multistatus xmlns:D="DAV:">
  <D:response>
    <D:href>%s</D:href>
    <D:propstat>
      <D:prop/>
      <D:status>HTTP/1.1 200 OK</D:status>
    </D:propstat>
  </D:response>
</D:multistatus>`, xml.Header, xmlEscape(href))

	w.Header().Set("Content-Type", "application/xml; charset=utf-8")
	w.WriteHeader(http.StatusMultiStatus)
	_, _ = w.Write([]byte(resp))
}

func (h *WebDAVHandler) handleLock(w http.ResponseWriter, r *http.Request) {
	_, absPath, ok := h.resolvePath(r.URL.Path)
	if !ok {
		http.Error(w, "Forbidden", http.StatusForbidden)
		return
	}
	depth := r.Header.Get("Depth")
	if depth == "" {
		depth = "infinity"
	}
	token := h.locks.Lock(absPath)

	w.Header().Set("Content-Type", "application/xml; charset=utf-8")
	w.Header().Set("Lock-Token", "<"+token+">")
	w.WriteHeader(http.StatusOK)

	body := fmt.Sprintf(`%s<D:prop xmlns:D="DAV:">
  <D:lockdiscovery>
    <D:activelock>
      <D:locktype><D:write/></D:locktype>
      <D:lockscope><D:exclusive/></D:lockscope>
      <D:depth>%s</D:depth>
      <D:timeout>Second-3600</D:timeout>
      <D:locktoken><D:href>%s</D:href></D:locktoken>
    </D:activelock>
  </D:lockdiscovery>
</D:prop>`, xml.Header, xmlEscape(depth), xmlEscape(token))
	_, _ = w.Write([]byte(body))
}

func (h *WebDAVHandler) handleUnlock(w http.ResponseWriter, r *http.Request) {
	token := strings.TrimSpace(r.Header.Get("Lock-Token"))
	token = strings.TrimPrefix(token, "<")
	token = strings.TrimSuffix(token, ">")
	h.locks.Unlock(token)
	w.WriteHeader(http.StatusNoContent)
}

func (h *WebDAVHandler) encodeHref(rel string, isDir bool) string {
	var parts []string
	if h.Prefix != "" {
		for _, seg := range strings.Split(strings.Trim(h.Prefix, "/"), "/") {
			if seg != "" {
				parts = append(parts, url.PathEscape(seg))
			}
		}
	}
	if rel != "" {
		for _, seg := range strings.Split(rel, "/") {
			if seg != "" {
				parts = append(parts, url.PathEscape(seg))
			}
		}
	}
	href := "/" + strings.Join(parts, "/")
	if isDir && !strings.HasSuffix(href, "/") {
		href += "/"
	}
	return href
}

func (h *WebDAVHandler) buildPropResponse(rel string, info os.FileInfo) davResponse {
	displayName := info.Name()
	if rel == "" {
		displayName = filepath.Base(h.RootDir)
	}
	prop := davProp{
		DisplayName:  displayName,
		LastModified: info.ModTime().UTC().Format(http.TimeFormat),
		CreationDate: info.ModTime().UTC().Format(time.RFC3339),
		ETag:         makeETag(info),
		SupportedLock: &davSupportedLock{
			LockEntry: davLockEntry{
				LockScope: davLockScope{Exclusive: &struct{}{}},
				LockType:  davLockType{Write: &struct{}{}},
			},
		},
	}
	if info.IsDir() {
		prop.ResourceType = davResourceType{Collection: &struct{}{}}
	} else {
		size := info.Size()
		prop.ContentLength = &size
		ct := mime.TypeByExtension(filepath.Ext(info.Name()))
		if ct == "" {
			ct = "application/octet-stream"
		}
		prop.ContentType = ct
	}
	return davResponse{
		Href: h.encodeHref(rel, info.IsDir()),
		PropStat: davPropStat{
			Prop:   prop,
			Status: "HTTP/1.1 200 OK",
		},
	}
}

// --- XML structures for WebDAV ---

type davMultistatus struct {
	XMLName   xml.Name      `xml:"D:multistatus"`
	Xmlns     string        `xml:"xmlns:D,attr"`
	Responses []davResponse `xml:"D:response"`
}

type davResponse struct {
	Href     string      `xml:"D:href"`
	PropStat davPropStat `xml:"D:propstat"`
}

type davPropStat struct {
	Prop   davProp `xml:"D:prop"`
	Status string  `xml:"D:status"`
}

type davProp struct {
	DisplayName   string            `xml:"D:displayname,omitempty"`
	ResourceType  davResourceType   `xml:"D:resourcetype"`
	ContentLength *int64            `xml:"D:getcontentlength,omitempty"`
	ContentType   string            `xml:"D:getcontenttype,omitempty"`
	LastModified  string            `xml:"D:getlastmodified,omitempty"`
	CreationDate  string            `xml:"D:creationdate,omitempty"`
	ETag          string            `xml:"D:getetag,omitempty"`
	SupportedLock *davSupportedLock `xml:"D:supportedlock,omitempty"`
}

type davResourceType struct {
	Collection *struct{} `xml:"D:collection,omitempty"`
}

type davSupportedLock struct {
	LockEntry davLockEntry `xml:"D:lockentry"`
}

type davLockEntry struct {
	LockScope davLockScope `xml:"D:lockscope"`
	LockType  davLockType  `xml:"D:locktype"`
}

type davLockScope struct {
	Exclusive *struct{} `xml:"D:exclusive,omitempty"`
}

type davLockType struct {
	Write *struct{} `xml:"D:write,omitempty"`
}

// --- Simple in-memory Lock Manager ---

type lockManager struct {
	mu    sync.Mutex
	locks map[string]time.Time // token -> expiry
}

func newLockManager() *lockManager {
	return &lockManager{
		locks: make(map[string]time.Time),
	}
}

func (m *lockManager) Lock(path string) string {
	m.mu.Lock()
	defer m.mu.Unlock()
	now := time.Now()
	for k, exp := range m.locks {
		if now.After(exp) {
			delete(m.locks, k)
		}
	}
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	token := fmt.Sprintf("opaquelocktoken:%s-%s-%s-%s-%s",
		hex.EncodeToString(b[0:4]),
		hex.EncodeToString(b[4:6]),
		hex.EncodeToString(b[6:8]),
		hex.EncodeToString(b[8:10]),
		hex.EncodeToString(b[10:16]),
	)
	m.locks[token] = now.Add(time.Hour)
	return token
}

func (m *lockManager) Unlock(token string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.locks, token)
}

func makeETag(info os.FileInfo) string {
	return fmt.Sprintf(`"%x-%x"`, info.ModTime().UnixNano(), info.Size())
}

func xmlEscape(s string) string {
	var b strings.Builder
	_ = xml.EscapeText(&b, []byte(s))
	return b.String()
}

func copyRecursive(src, dst string) error {
	info, err := os.Stat(src)
	if err != nil {
		return err
	}
	if info.IsDir() {
		if err := os.MkdirAll(dst, info.Mode()); err != nil {
			return err
		}
		entries, err := os.ReadDir(src)
		if err != nil {
			return err
		}
		for _, e := range entries {
			if err := copyRecursive(filepath.Join(src, e.Name()), filepath.Join(dst, e.Name())); err != nil {
				return err
			}
		}
		return nil
	}
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()

	out, err := os.OpenFile(dst, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, info.Mode())
	if err != nil {
		return err
	}
	defer out.Close()

	_, err = io.Copy(out, in)
	return err
}

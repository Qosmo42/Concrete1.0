package providers

import (
	"bufio"
	"context"
	"crypto/sha1"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

var (
	ErrQuotaExceeded     = errors.New("download quota or bandwidth limit exceeded (will automatically poll again)")
	ErrAuthRequired      = errors.New("authentication or access permission required (check cookies or share settings)")
	ErrNotFound          = errors.New("file not found (404) or link has expired")
	ErrFolderUnsupported = errors.New("folder link detected; please paste direct links to individual files")
	ErrInvalidLink       = errors.New("unrecognized or malformed download URL")
	ErrBotChallenge      = errors.New("anti-bot or CAPTCHA challenge detected; worker paused to protect your IP")
)

type ProviderID string

const (
	ProviderGDrive    ProviderID = "gdrive"
	ProviderDropbox   ProviderID = "dropbox"
	ProviderMega      ProviderID = "mega"
	ProviderGoFile    ProviderID = "gofile"
	ProviderMediaFire ProviderID = "mediafire"
	ProviderOneDrive  ProviderID = "onedrive"
	ProviderDirect    ProviderID = "direct"
)

type ParsedLink struct {
	Provider      ProviderID `json:"provider"`
	ProviderLabel string     `json:"providerLabel"`
	ResourceID    string     `json:"resourceId"`
	OriginalURL   string     `json:"originalUrl"`
}

type ProgressUpdate struct {
	FileName        string
	DownloadedBytes int64
	TotalBytes      int64
	SpeedBPS        float64
	ResumedFrom     int64
}

type DownloadResult struct {
	FileName  string
	SavedPath string
	Size      int64
	Provider  ProviderID
}

const DefaultUserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

func ProviderLabel(p ProviderID) string {
	switch p {
	case ProviderGDrive:
		return "Google Drive"
	case ProviderDropbox:
		return "Dropbox"
	case ProviderMega:
		return "MEGA"
	case ProviderGoFile:
		return "GoFile"
	case ProviderMediaFire:
		return "MediaFire"
	case ProviderOneDrive:
		return "OneDrive"
	case ProviderDirect:
		return "Direct HTTP"
	default:
		return "Unknown"
	}
}

// DetectAndParse identifies the cloud provider and unique resource token from a URL or Google Drive ID.
func DetectAndParse(raw string) (ParsedLink, error) {
	s := strings.TrimSpace(raw)
	if s == "" {
		return ParsedLink{}, ErrInvalidLink
	}

	// Raw Google Drive File ID convenience fallback
	if reGDriveRawID.MatchString(s) && !strings.Contains(s, "/") && !strings.Contains(s, ".") {
		return ParsedLink{
			Provider:      ProviderGDrive,
			ProviderLabel: ProviderLabel(ProviderGDrive),
			ResourceID:    s,
			OriginalURL:   s,
		}, nil
	}

	u, err := url.Parse(s)
	if err != nil || u.Scheme == "" || u.Host == "" {
		return ParsedLink{}, ErrInvalidLink
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return ParsedLink{}, ErrInvalidLink
	}

	host := strings.ToLower(u.Host)

	switch {
	case strings.Contains(host, "drive.google.com") ||
		strings.Contains(host, "drive.usercontent.google.com") ||
		strings.Contains(host, "docs.google.com"):
		id, err := extractGDriveFileID(s)
		if err != nil {
			return ParsedLink{Provider: ProviderGDrive, ProviderLabel: ProviderLabel(ProviderGDrive)}, err
		}
		return ParsedLink{
			Provider:      ProviderGDrive,
			ProviderLabel: ProviderLabel(ProviderGDrive),
			ResourceID:    id,
			OriginalURL:   s,
		}, nil

	case strings.Contains(host, "mega.nz") || strings.Contains(host, "mega.co.nz"):
		handle, _, err := parseMegaLink(s)
		if err != nil {
			return ParsedLink{Provider: ProviderMega, ProviderLabel: ProviderLabel(ProviderMega)}, err
		}
		return ParsedLink{
			Provider:      ProviderMega,
			ProviderLabel: ProviderLabel(ProviderMega),
			ResourceID:    handle,
			OriginalURL:   s,
		}, nil

	case strings.Contains(host, "dropbox.com") || strings.Contains(host, "dropboxusercontent.com"):
		id := shortHash(s)
		return ParsedLink{
			Provider:      ProviderDropbox,
			ProviderLabel: ProviderLabel(ProviderDropbox),
			ResourceID:    id,
			OriginalURL:   s,
		}, nil

	case strings.Contains(host, "gofile.io"):
		cid, err := extractGoFileID(u)
		if err != nil {
			return ParsedLink{Provider: ProviderGoFile, ProviderLabel: ProviderLabel(ProviderGoFile)}, err
		}
		return ParsedLink{
			Provider:      ProviderGoFile,
			ProviderLabel: ProviderLabel(ProviderGoFile),
			ResourceID:    cid,
			OriginalURL:   s,
		}, nil

	case strings.Contains(host, "mediafire.com"):
		id := extractMediaFireID(u, s)
		return ParsedLink{
			Provider:      ProviderMediaFire,
			ProviderLabel: ProviderLabel(ProviderMediaFire),
			ResourceID:    id,
			OriginalURL:   s,
		}, nil

	case strings.Contains(host, "1drv.ms") ||
		strings.Contains(host, "onedrive.live.com") ||
		strings.Contains(host, "sharepoint.com"):
		return ParsedLink{
			Provider:      ProviderOneDrive,
			ProviderLabel: ProviderLabel(ProviderOneDrive),
			ResourceID:    shortHash(s),
			OriginalURL:   s,
		}, nil

	default:
		return ParsedLink{
			Provider:      ProviderDirect,
			ProviderLabel: ProviderLabel(ProviderDirect),
			ResourceID:    shortHash(s),
			OriginalURL:   s,
		}, nil
	}
}

// TryCheckAndDownload dispatches a single check-and-download cycle to the appropriate provider implementation.
func TryCheckAndDownload(
	ctx context.Context,
	rawURL string,
	outputDir string,
	cookieStr string,
	onDetectedName func(name string),
	onProgress func(ProgressUpdate),
) (*DownloadResult, error) {
	parsed, err := DetectAndParse(rawURL)
	if err != nil {
		return nil, err
	}

	switch parsed.Provider {
	case ProviderGDrive:
		return downloadGDrive(ctx, parsed.ResourceID, outputDir, cookieStr, onDetectedName, onProgress)
	case ProviderDropbox:
		return downloadDropbox(ctx, parsed.OriginalURL, parsed.ResourceID, outputDir, cookieStr, onDetectedName, onProgress)
	case ProviderMega:
		return downloadMega(ctx, parsed.OriginalURL, outputDir, onDetectedName, onProgress)
	case ProviderGoFile:
		return downloadGoFile(ctx, parsed.ResourceID, outputDir, cookieStr, onDetectedName, onProgress)
	case ProviderMediaFire:
		return downloadMediaFire(ctx, parsed.OriginalURL, parsed.ResourceID, outputDir, cookieStr, onDetectedName, onProgress)
	case ProviderOneDrive:
		return downloadOneDrive(ctx, parsed.OriginalURL, parsed.ResourceID, outputDir, cookieStr, onDetectedName, onProgress)
	default:
		return downloadDirectHTTP(ctx, parsed.OriginalURL, parsed.ResourceID, ProviderDirect, outputDir, cookieStr, onDetectedName, onProgress)
	}
}

func shortHash(s string) string {
	sum := sha1.Sum([]byte(s))
	return hex.EncodeToString(sum[:6])
}

type DomainCookie struct {
	Domain string
	Cookie *http.Cookie
}

// ParseCookies supports both Netscape cookies.txt exports (preserving domain attributes across providers)
// and raw Cookie header strings ("NAME=VALUE; NAME2=VALUE2").
func ParseCookies(raw string) []DomainCookie {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil
	}

	var result []DomainCookie
	lines := strings.Split(raw, "\n")
	isNetscape := false
	for _, line := range lines {
		t := strings.TrimSpace(line)
		if strings.HasPrefix(t, "# Netscape") || strings.Count(line, "\t") >= 6 {
			isNetscape = true
			break
		}
	}

	if isNetscape {
		scanner := bufio.NewScanner(strings.NewReader(raw))
		for scanner.Scan() {
			line := scanner.Text()
			trimmed := strings.TrimSpace(line)
			if trimmed == "" || (strings.HasPrefix(trimmed, "#") && !strings.HasPrefix(trimmed, "#HttpOnly_")) {
				continue
			}
			line = strings.TrimPrefix(line, "#HttpOnly_")
			parts := strings.Split(line, "\t")
			if len(parts) < 7 {
				continue
			}
			domain := strings.TrimSpace(strings.TrimPrefix(parts[0], "."))
			cookiePath := strings.TrimSpace(parts[2])
			if cookiePath == "" {
				cookiePath = "/"
			}
			name := strings.TrimSpace(parts[5])
			val := strings.TrimSpace(parts[6])
			if name != "" && domain != "" {
				result = append(result, DomainCookie{
					Domain: domain,
					Cookie: &http.Cookie{
						Name:   name,
						Value:  val,
						Path:   cookiePath,
						Domain: "." + domain,
					},
				})
			}
		}
		return result
	}

	joined := strings.ReplaceAll(raw, "\r", "")
	joined = strings.ReplaceAll(joined, "\n", "; ")
	if strings.HasPrefix(strings.ToLower(joined), "cookie:") {
		joined = strings.TrimSpace(joined[7:])
	}
	defaultDomains := []string{
		"google.com",
		"drive.google.com",
		"drive.usercontent.google.com",
		"dropbox.com",
		"gofile.io",
		"mediafire.com",
		"onedrive.live.com",
	}
	parts := strings.Split(joined, ";")
	for _, part := range parts {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		eq := strings.IndexByte(part, '=')
		if eq <= 0 {
			continue
		}
		name := strings.TrimSpace(part[:eq])
		val := strings.TrimSpace(part[eq+1:])
		if name == "" {
			continue
		}
		for _, d := range defaultDomains {
			result = append(result, DomainCookie{
				Domain: d,
				Cookie: &http.Cookie{
					Name:   name,
					Value:  val,
					Path:   "/",
					Domain: "." + d,
				},
			})
		}
	}
	return result
}

// CountUniqueCookies counts distinct cookie names configured by the user for UI display.
func CountUniqueCookies(raw string) int {
	parsed := ParseCookies(raw)
	seen := make(map[string]struct{})
	for _, dc := range parsed {
		seen[dc.Cookie.Name] = struct{}{}
	}
	return len(seen)
}

func newHTTPClient(cookieStr string, extraTargets ...string) (*http.Client, error) {
	jar, err := cookiejar.New(nil)
	if err != nil {
		return nil, err
	}

	domainCookies := ParseCookies(cookieStr)
	if len(domainCookies) > 0 {
		byDomain := make(map[string][]*http.Cookie)
		for _, dc := range domainCookies {
			byDomain[dc.Domain] = append(byDomain[dc.Domain], dc.Cookie)
		}
		for domain, cookies := range byDomain {
			if u, err := url.Parse("https://" + domain); err == nil {
				jar.SetCookies(u, cookies)
			}
			// Mirror google.com cookies onto usercontent download host
			if strings.HasSuffix(domain, "google.com") {
				for _, gHost := range []string{"https://drive.google.com", "https://drive.usercontent.google.com", "https://docs.google.com"} {
					if gu, err := url.Parse(gHost); err == nil {
						jar.SetCookies(gu, cookies)
					}
				}
			}
			for _, extra := range extraTargets {
				if eu, err := url.Parse(extra); err == nil && strings.HasSuffix(strings.ToLower(eu.Host), domain) {
					jar.SetCookies(eu, cookies)
				}
			}
		}
	}

	transport := &http.Transport{
		Proxy:                 http.ProxyFromEnvironment,
		ResponseHeaderTimeout: 45 * time.Second,
		IdleConnTimeout:       60 * time.Second,
		TLSHandshakeTimeout:   20 * time.Second,
	}

	return &http.Client{
		Jar:       jar,
		Transport: transport,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 12 {
				return errors.New("too many HTTP redirects")
			}
			req.Header.Set("User-Agent", DefaultUserAgent)
			return nil
		},
	}, nil
}

func doGet(ctx context.Context, client *http.Client, targetURL string, rangeStart int64, extraHeaders map[string]string) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, targetURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", DefaultUserAgent)
	req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
	req.Header.Set("Accept-Language", "en-US,en;q=0.9")
	for k, v := range extraHeaders {
		req.Header.Set(k, v)
	}
	if rangeStart > 0 {
		req.Header.Set("Range", fmt.Sprintf("bytes=%d-", rangeStart))
	}
	return client.Do(req)
}

func isAttachmentResponse(resp *http.Response) bool {
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusPartialContent {
		return false
	}
	cd := strings.ToLower(resp.Header.Get("Content-Disposition"))
	if strings.Contains(cd, "attachment") {
		return true
	}
	ct := strings.ToLower(resp.Header.Get("Content-Type"))
	if ct != "" && !strings.Contains(ct, "text/html") && !strings.Contains(ct, "text/plain") && !strings.Contains(ct, "application/json") {
		return true
	}
	return false
}

func parseResponseFileName(resp *http.Response, fallbackName string) string {
	cd := resp.Header.Get("Content-Disposition")
	if cd != "" {
		if _, params, err := mime.ParseMediaType(cd); err == nil {
			if fn := params["filename*"]; fn != "" {
				fn = strings.TrimPrefix(fn, "UTF-8''")
				fn = strings.TrimPrefix(fn, "utf-8''")
				if unescaped, err := url.QueryUnescape(fn); err == nil && unescaped != "" {
					return sanitizeFileName(unescaped)
				}
			}
			if fn := params["filename"]; fn != "" {
				if unescaped, err := url.QueryUnescape(fn); err == nil && strings.Contains(fn, "%") {
					fn = unescaped
				}
				return sanitizeFileName(fn)
			}
		}
		reUTF8 := regexp.MustCompile(`(?i)filename\*=UTF-8''([^;\r\n]+)`)
		if m := reUTF8.FindStringSubmatch(cd); len(m) > 1 {
			if unescaped, err := url.QueryUnescape(strings.TrimSpace(m[1])); err == nil && unescaped != "" {
				return sanitizeFileName(unescaped)
			}
		}
		rePlain := regexp.MustCompile(`(?i)filename=["']?([^"';\r\n]+)["']?`)
		if m := rePlain.FindStringSubmatch(cd); len(m) > 1 {
			return sanitizeFileName(strings.TrimSpace(m[1]))
		}
	}

	if resp.Request != nil && resp.Request.URL != nil {
		base := path.Base(resp.Request.URL.Path)
		if base != "" && base != "/" && base != "." && base != "download" && base != "uc" {
			if unescaped, err := url.PathUnescape(base); err == nil && unescaped != "" {
				return sanitizeFileName(unescaped)
			}
			return sanitizeFileName(base)
		}
	}

	return sanitizeFileName(fallbackName)
}

func sanitizeFileName(name string) string {
	invalid := []string{"<", ">", ":", `"`, "/", `\`, "|", "?", "*"}
	for _, ch := range invalid {
		name = strings.ReplaceAll(name, ch, "_")
	}
	name = strings.TrimSpace(strings.Trim(name, "."))
	if name == "" {
		return "downloaded_file.bin"
	}
	return name
}

func findExistingPartFile(outputDir, resourceTag string) (string, int64) {
	suffix := "." + resourceTag + ".part"
	entries, err := os.ReadDir(outputDir)
	if err != nil {
		return "", 0
	}
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), suffix) {
			full := filepath.Join(outputDir, e.Name())
			if st, err := os.Stat(full); err == nil && st.Size() > 0 {
				return full, st.Size()
			}
		}
	}
	return "", 0
}

func uniqueTargetPath(dir, fileName string) string {
	candidate := filepath.Join(dir, fileName)
	if _, err := os.Stat(candidate); os.IsNotExist(err) {
		return candidate
	}
	ext := filepath.Ext(fileName)
	base := strings.TrimSuffix(fileName, ext)
	for i := 1; i < 1000; i++ {
		next := filepath.Join(dir, fmt.Sprintf("%s (%d)%s", base, i, ext))
		if _, err := os.Stat(next); os.IsNotExist(err) {
			return next
		}
	}
	return candidate
}

// streamReaderToPartFile writes an incoming stream (plain HTTP body or decrypted AES-CTR reader)
// into a resumable .part file, emits throttled progress updates, and atomically renames on completion.
func streamReaderToPartFile(
	ctx context.Context,
	reader io.Reader,
	provider ProviderID,
	resourceTag string,
	fileName string,
	outputDir string,
	startOffset int64,
	totalBytes int64,
	appendMode bool,
	onDetectedName func(string),
	onProgress func(ProgressUpdate),
) (*DownloadResult, error) {
	if err := os.MkdirAll(outputDir, 0755); err != nil {
		return nil, fmt.Errorf("failed to create output directory: %w", err)
	}

	fileName = sanitizeFileName(fileName)
	if onDetectedName != nil {
		onDetectedName(fileName)
	}

	partPath := filepath.Join(outputDir, fmt.Sprintf("%s.%s.part", fileName, resourceTag))

	openFlags := os.O_CREATE | os.O_WRONLY | os.O_TRUNC
	actualOffset := int64(0)
	if appendMode && startOffset > 0 {
		openFlags = os.O_CREATE | os.O_WRONLY | os.O_APPEND
		actualOffset = startOffset
	}

	f, err := os.OpenFile(partPath, openFlags, 0644)
	if err != nil {
		return nil, fmt.Errorf("failed to open temporary .part file: %w", err)
	}

	buf := make([]byte, 64*1024)
	downloaded := actualOffset
	lastReport := time.Now()
	windowStart := time.Now()
	var windowBytes int64
	var currentSpeed float64

	if onProgress != nil {
		onProgress(ProgressUpdate{
			FileName:        fileName,
			DownloadedBytes: downloaded,
			TotalBytes:      totalBytes,
			SpeedBPS:        0,
			ResumedFrom:     actualOffset,
		})
	}

	var copyErr error
	for {
		select {
		case <-ctx.Done():
			_ = f.Close()
			return nil, ctx.Err()
		default:
		}

		n, rErr := reader.Read(buf)
		if n > 0 {
			if _, wErr := f.Write(buf[:n]); wErr != nil {
				copyErr = fmt.Errorf("disk write error: %w", wErr)
				break
			}
			downloaded += int64(n)
			windowBytes += int64(n)

			now := time.Now()
			elapsed := now.Sub(windowStart).Seconds()
			if elapsed >= 0.4 {
				currentSpeed = float64(windowBytes) / elapsed
				windowStart = now
				windowBytes = 0
			}
			if onProgress != nil && now.Sub(lastReport) >= 250*time.Millisecond {
				lastReport = now
				onProgress(ProgressUpdate{
					FileName:        fileName,
					DownloadedBytes: downloaded,
					TotalBytes:      totalBytes,
					SpeedBPS:        currentSpeed,
					ResumedFrom:     actualOffset,
				})
			}
		}
		if rErr != nil {
			if rErr != io.EOF {
				copyErr = fmt.Errorf("stream interrupted: %w", rErr)
			}
			break
		}
	}

	if err := f.Close(); err != nil && copyErr == nil {
		copyErr = err
	}
	if copyErr != nil {
		return nil, copyErr
	}

	if totalBytes > 0 && downloaded < totalBytes {
		return nil, fmt.Errorf("incomplete transfer (%d/%d bytes); will resume automatically on next poll", downloaded, totalBytes)
	}

	finalPath := uniqueTargetPath(outputDir, fileName)
	if err := os.Rename(partPath, finalPath); err != nil {
		return nil, fmt.Errorf("failed to finalize downloaded file: %w", err)
	}

	if onProgress != nil {
		onProgress(ProgressUpdate{
			FileName:        filepath.Base(finalPath),
			DownloadedBytes: downloaded,
			TotalBytes:      downloaded,
			SpeedBPS:        currentSpeed,
			ResumedFrom:     actualOffset,
		})
	}

	return &DownloadResult{
		FileName:  filepath.Base(finalPath),
		SavedPath: finalPath,
		Size:      downloaded,
		Provider:  provider,
	}, nil
}

func streamHTTPResponse(
	ctx context.Context,
	resp *http.Response,
	provider ProviderID,
	resourceTag string,
	preferredName string,
	outputDir string,
	requestedOffset int64,
	onDetectedName func(string),
	onProgress func(ProgressUpdate),
) (*DownloadResult, error) {
	fileName := preferredName
	if fileName == "" {
		fileName = parseResponseFileName(resp, fmt.Sprintf("%s_%s.bin", provider, resourceTag))
	} else {
		// Still prefer Content-Disposition filename if server supplied a richer one
		if cd := resp.Header.Get("Content-Disposition"); cd != "" {
			fileName = parseResponseFileName(resp, preferredName)
		}
	}

	appendMode := requestedOffset > 0 && resp.StatusCode == http.StatusPartialContent
	startOffset := int64(0)
	if appendMode {
		startOffset = requestedOffset
	}

	totalBytes := int64(-1)
	if resp.ContentLength >= 0 {
		totalBytes = startOffset + resp.ContentLength
	}

	return streamReaderToPartFile(
		ctx,
		resp.Body,
		provider,
		resourceTag,
		fileName,
		outputDir,
		startOffset,
		totalBytes,
		appendMode,
		onDetectedName,
		onProgress,
	)
}

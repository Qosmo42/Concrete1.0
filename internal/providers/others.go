package providers

import (
	"context"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
)

var (
	reMediaFirePathID = regexp.MustCompile(`/(?:file|file_premium|download)/([a-zA-Z0-9]+)`)
	reMediaFireDirect = regexp.MustCompile(`(?i)href=["'](https?://download[0-9]*\.mediafire\.com/[^"']+)["']`)
)

func extractMediaFireID(u *url.URL, raw string) string {
	if m := reMediaFirePathID.FindStringSubmatch(u.Path); len(m) == 2 {
		return m[1]
	}
	if strings.HasPrefix(u.RawQuery, "?") || u.RawQuery != "" {
		first := strings.Split(u.RawQuery, "&")[0]
		if !strings.Contains(first, "=") && len(first) >= 8 {
			return first
		}
	}
	return shortHash(raw)
}

func downloadMediaFire(
	ctx context.Context,
	rawURL string,
	resourceID string,
	outputDir string,
	cookieStr string,
	onDetectedName func(string),
	onProgress func(ProgressUpdate),
) (*DownloadResult, error) {
	client, err := newHTTPClient(cookieStr, rawURL)
	if err != nil {
		return nil, err
	}

	resourceTag := "mf_" + resourceID
	_, existingSize := findExistingPartFile(outputDir, resourceTag)

	resp, err := doGet(ctx, client, rawURL, existingSize, nil)
	if err != nil {
		return nil, err
	}

	if resp.StatusCode == http.StatusNotFound {
		resp.Body.Close()
		return nil, ErrNotFound
	}
	if resp.StatusCode == http.StatusTooManyRequests || resp.StatusCode == http.StatusServiceUnavailable || resp.StatusCode == 509 {
		resp.Body.Close()
		return nil, ErrQuotaExceeded
	}
	if isAttachmentResponse(resp) {
		defer resp.Body.Close()
		return streamHTTPResponse(ctx, resp, ProviderMediaFire, resourceTag, "", outputDir, existingSize, onDetectedName, onProgress)
	}

	pageBytes, err := io.ReadAll(io.LimitReader(resp.Body, 512*1024))
	resp.Body.Close()
	if err != nil {
		return nil, err
	}
	htmlBody := string(pageBytes)
	lower := strings.ToLower(htmlBody)

	if strings.Contains(lower, "captcha") || strings.Contains(lower, "authorize download") && strings.Contains(lower, "recaptcha") {
		return nil, ErrBotChallenge
	}
	if strings.Contains(lower, "bandwidth") || strings.Contains(lower, "split archive limit") || strings.Contains(lower, "download limit") {
		return nil, ErrQuotaExceeded
	}
	if strings.Contains(lower, "invalid or deleted file") || strings.Contains(lower, "something appears to be missing") {
		return nil, ErrNotFound
	}

	m := reMediaFireDirect.FindStringSubmatch(htmlBody)
	if len(m) < 2 {
		return nil, fmt.Errorf("could not locate direct MediaFire download link on landing page")
	}
	directURL := html.UnescapeString(m[1])

	resp2, err := doGet(ctx, client, directURL, existingSize, nil)
	if err != nil {
		return nil, err
	}
	defer resp2.Body.Close()

	if resp2.StatusCode == http.StatusTooManyRequests || resp2.StatusCode == http.StatusServiceUnavailable || resp2.StatusCode == 509 {
		return nil, ErrQuotaExceeded
	}
	if !isAttachmentResponse(resp2) {
		return nil, fmt.Errorf("MediaFire edge node returned non-binary response (HTTP %d)", resp2.StatusCode)
	}

	return streamHTTPResponse(ctx, resp2, ProviderMediaFire, resourceTag, "", outputDir, existingSize, onDetectedName, onProgress)
}

func normalizeOneDriveURL(raw string) string {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return raw
	}
	q := u.Query()
	if q.Get("download") == "" {
		q.Set("download", "1")
		u.RawQuery = q.Encode()
	}
	return u.String()
}

func downloadOneDrive(
	ctx context.Context,
	rawURL string,
	resourceID string,
	outputDir string,
	cookieStr string,
	onDetectedName func(string),
	onProgress func(ProgressUpdate),
) (*DownloadResult, error) {
	dlURL := normalizeOneDriveURL(rawURL)
	return downloadDirectHTTP(ctx, dlURL, resourceID, ProviderOneDrive, outputDir, cookieStr, onDetectedName, onProgress)
}

func downloadDirectHTTP(
	ctx context.Context,
	targetURL string,
	resourceID string,
	provider ProviderID,
	outputDir string,
	cookieStr string,
	onDetectedName func(string),
	onProgress func(ProgressUpdate),
) (*DownloadResult, error) {
	client, err := newHTTPClient(cookieStr, targetURL)
	if err != nil {
		return nil, err
	}

	resourceTag := string(provider) + "_" + resourceID
	_, existingSize := findExistingPartFile(outputDir, resourceTag)

	resp, err := doGet(ctx, client, targetURL, existingSize, nil)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	switch resp.StatusCode {
	case http.StatusNotFound, http.StatusGone:
		return nil, ErrNotFound
	case http.StatusUnauthorized:
		return nil, ErrAuthRequired
	case http.StatusTooManyRequests, http.StatusServiceUnavailable, 509:
		return nil, ErrQuotaExceeded
	}

	if isAttachmentResponse(resp) {
		return streamHTTPResponse(ctx, resp, provider, resourceTag, "", outputDir, existingSize, onDetectedName, onProgress)
	}

	bodyBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 256*1024))
	lower := strings.ToLower(string(bodyBytes))

	if strings.Contains(lower, "g-recaptcha") || strings.Contains(lower, "cf-turnstile") || strings.Contains(lower, "hcaptcha") {
		return nil, ErrBotChallenge
	}
	if strings.Contains(lower, "quota") || strings.Contains(lower, "bandwidth") || strings.Contains(lower, "too many requests") || strings.Contains(lower, "throttl") || strings.Contains(lower, "rate limit") {
		return nil, ErrQuotaExceeded
	}
	if strings.Contains(lower, "sign in") || strings.Contains(lower, "login") || strings.Contains(lower, "access denied") || resp.StatusCode == http.StatusForbidden {
		return nil, ErrAuthRequired
	}

	return nil, fmt.Errorf("server returned HTML instead of downloadable file (HTTP %d)", resp.StatusCode)
}

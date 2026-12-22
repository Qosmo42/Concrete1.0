package providers

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
)

// NormalizeDropboxURL forces dl=1 on Dropbox shared links so Dropbox serves the binary stream directly.
func NormalizeDropboxURL(raw string) (string, error) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Host == "" {
		return "", ErrInvalidLink
	}
	q := u.Query()
	q.Del("raw")
	q.Set("dl", "1")
	u.RawQuery = q.Encode()
	return u.String(), nil
}

func downloadDropbox(
	ctx context.Context,
	rawURL string,
	resourceID string,
	outputDir string,
	cookieStr string,
	onDetectedName func(string),
	onProgress func(ProgressUpdate),
) (*DownloadResult, error) {
	dlURL, err := NormalizeDropboxURL(rawURL)
	if err != nil {
		return nil, err
	}

	client, err := newHTTPClient(cookieStr, dlURL)
	if err != nil {
		return nil, err
	}

	resourceTag := "dbx_" + resourceID
	_, existingSize := findExistingPartFile(outputDir, resourceTag)

	resp, err := doGet(ctx, client, dlURL, existingSize, nil)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotFound {
		return nil, ErrNotFound
	}
	if resp.StatusCode == http.StatusTooManyRequests || resp.StatusCode == 509 || resp.StatusCode == http.StatusServiceUnavailable {
		return nil, ErrQuotaExceeded
	}

	if isAttachmentResponse(resp) {
		return streamHTTPResponse(ctx, resp, ProviderDropbox, resourceTag, "", outputDir, existingSize, onDetectedName, onProgress)
	}

	bodyBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 512*1024))
	return nil, classifyDropboxHTML(resp.StatusCode, string(bodyBytes))
}

func classifyDropboxHTML(statusCode int, htmlBody string) error {
	lower := strings.ToLower(htmlBody)

	if strings.Contains(lower, "captcha") || strings.Contains(lower, "challenge") && strings.Contains(lower, "human") {
		return ErrBotChallenge
	}

	quotaPhrases := []string{
		"this link is temporarily disabled",
		"temporarily disabled",
		"bandwidth limit",
		"traffic limit",
		"too much traffic",
		"error (429)",
		"too many requests",
		"download limit",
		"public_link_Limit",
	}
	for _, p := range quotaPhrases {
		if strings.Contains(lower, strings.ToLower(p)) {
			return ErrQuotaExceeded
		}
	}

	authPhrases := []string{
		"sign in to dropbox",
		"log in or sign up",
		"request access",
		"you don't have access",
		"password required",
		"enter password",
	}
	for _, p := range authPhrases {
		if strings.Contains(lower, p) {
			return ErrAuthRequired
		}
	}

	if statusCode == http.StatusNotFound || strings.Contains(lower, "that file isn’t here anymore") || strings.Contains(lower, "file isn't here anymore") || strings.Contains(lower, "link has expired") {
		return ErrNotFound
	}

	return fmt.Errorf("unexpected Dropbox response (HTTP %d)", statusCode)
}

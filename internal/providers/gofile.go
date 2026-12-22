package providers

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
)

var (
	reGoFileContent = regexp.MustCompile(`^/d/([a-zA-Z0-9_-]+)$`)
	reGoFileWT      = regexp.MustCompile(`(?:wt|websiteToken)\s*[:=]\s*["']([a-zA-Z0-9_-]{6,})["']`)

	goFileMu          sync.Mutex
	cachedGoFileToken string
	cachedGoFileWT    string
	cachedGoFileAt    time.Time
)

func extractGoFileID(u *url.URL) (string, error) {
	cleanPath := strings.TrimRight(u.Path, "/")
	if m := reGoFileContent.FindStringSubmatch(cleanPath); len(m) == 2 {
		return m[1], nil
	}
	return "", ErrInvalidLink
}

func getGoFileGuestCredentials(ctx context.Context, client *http.Client) (token string, wt string, err error) {
	goFileMu.Lock()
	if cachedGoFileToken != "" && cachedGoFileWT != "" && time.Since(cachedGoFileAt) < 30*time.Minute {
		t, w := cachedGoFileToken, cachedGoFileWT
		goFileMu.Unlock()
		return t, w, nil
	}
	goFileMu.Unlock()

	// 1. Acquire guest account token
	accReq, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.gofile.io/accounts", nil)
	if err != nil {
		return "", "", err
	}
	accReq.Header.Set("User-Agent", DefaultUserAgent)

	accResp, err := client.Do(accReq)
	if err != nil {
		return "", "", err
	}
	accBody, err := io.ReadAll(io.LimitReader(accResp.Body, 64*1024))
	accResp.Body.Close()
	if err != nil {
		return "", "", err
	}
	if accResp.StatusCode == http.StatusTooManyRequests || accResp.StatusCode == http.StatusServiceUnavailable {
		return "", "", ErrQuotaExceeded
	}

	var accJSON struct {
		Status string `json:"status"`
		Data   struct {
			Token string `json:"token"`
		} `json:"data"`
	}
	if err := json.Unmarshal(accBody, &accJSON); err != nil || accJSON.Data.Token == "" {
		return "", "", fmt.Errorf("failed to acquire GoFile guest token (status: %s)", accJSON.Status)
	}
	token = accJSON.Data.Token

	// 2. Discover current websiteToken (wt) from GoFile frontend script (fallback to known wt)
	wt = "4fd6sg89d7s6"
	for _, jsURL := range []string{"https://gofile.io/dist/js/global.js", "https://gofile.io/dist/js/config.js"} {
		jsReq, err := http.NewRequestWithContext(ctx, http.MethodGet, jsURL, nil)
		if err != nil {
			continue
		}
		jsReq.Header.Set("User-Agent", DefaultUserAgent)
		if jsResp, err := client.Do(jsReq); err == nil {
			jsBytes, _ := io.ReadAll(io.LimitReader(jsResp.Body, 256*1024))
			jsResp.Body.Close()
			if m := reGoFileWT.FindSubmatch(jsBytes); len(m) == 2 {
				wt = string(m[1])
				break
			}
		}
	}

	goFileMu.Lock()
	cachedGoFileToken = token
	cachedGoFileWT = wt
	cachedGoFileAt = time.Now()
	goFileMu.Unlock()

	return token, wt, nil
}

func extractUserAccountTokenCookie(cookieStr string) string {
	for _, dc := range ParseCookies(cookieStr) {
		if dc.Cookie.Name == "accountToken" && dc.Cookie.Value != "" {
			return dc.Cookie.Value
		}
	}
	return ""
}

func downloadGoFile(
	ctx context.Context,
	contentID string,
	outputDir string,
	cookieStr string,
	onDetectedName func(string),
	onProgress func(ProgressUpdate),
) (*DownloadResult, error) {
	client, err := newHTTPClient(cookieStr)
	if err != nil {
		return nil, err
	}

	token := extractUserAccountTokenCookie(cookieStr)
	wt := "4fd6sg89d7s6"
	if token == "" {
		token, wt, err = getGoFileGuestCredentials(ctx, client)
		if err != nil {
			return nil, err
		}
	} else {
		_, discoveredWT, _ := getGoFileGuestCredentials(ctx, client)
		if discoveredWT != "" {
			wt = discoveredWT
		}
	}

	apiURL := fmt.Sprintf("https://api.gofile.io/contents/%s?wt=%s", url.PathEscape(contentID), url.QueryEscape(wt))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, apiURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", DefaultUserAgent)
	req.Header.Set("Authorization", "Bearer "+token)

	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	bodyBytes, err := io.ReadAll(io.LimitReader(resp.Body, 512*1024))
	resp.Body.Close()
	if err != nil {
		return nil, err
	}

	if resp.StatusCode == http.StatusTooManyRequests || resp.StatusCode == http.StatusServiceUnavailable || resp.StatusCode == 509 {
		return nil, ErrQuotaExceeded
	}

	var meta struct {
		Status string `json:"status"`
		Data   struct {
			Type     string `json:"type"`
			Name     string `json:"name"`
			Link     string `json:"link"`
			Children map[string]struct {
				ID         string `json:"id"`
				Type       string `json:"type"`
				Name       string `json:"name"`
				Size       int64  `json:"size"`
				Link       string `json:"link"`
				Overloaded bool   `json:"overloaded"`
			} `json:"children"`
		} `json:"data"`
	}

	if err := json.Unmarshal(bodyBytes, &meta); err != nil {
		return nil, fmt.Errorf("failed to decode GoFile metadata: %w", err)
	}

	stLower := strings.ToLower(meta.Status)
	switch {
	case stLower != "ok":
		if strings.Contains(stLower, "notfound") {
			return nil, ErrNotFound
		}
		if strings.Contains(stLower, "password") || strings.Contains(stLower, "notpublic") || strings.Contains(stLower, "auth") {
			return nil, ErrAuthRequired
		}
		if strings.Contains(stLower, "ratelimit") || strings.Contains(stLower, "overload") || strings.Contains(stLower, "quota") {
			return nil, ErrQuotaExceeded
		}
		return nil, fmt.Errorf("GoFile API returned status: %s", meta.Status)
	}

	var targetName, targetLink, childID string
	if meta.Data.Type == "file" && meta.Data.Link != "" {
		targetName = meta.Data.Name
		targetLink = meta.Data.Link
		childID = contentID
	} else {
		var fileCount int
		for k, ch := range meta.Data.Children {
			if ch.Type == "file" {
				fileCount++
				if ch.Overloaded {
					return nil, ErrQuotaExceeded
				}
				if targetLink == "" && ch.Link != "" {
					targetName = ch.Name
					targetLink = ch.Link
					childID = k
				}
			}
		}
		if fileCount == 0 {
			return nil, ErrNotFound
		}
	}

	if targetLink == "" {
		return nil, ErrQuotaExceeded
	}
	if targetName != "" && onDetectedName != nil {
		onDetectedName(targetName)
	}

	resourceTag := "gf_" + childID
	_, existingSize := findExistingPartFile(outputDir, resourceTag)

	dlResp, err := doGet(ctx, client, targetLink, existingSize, map[string]string{
		"Cookie":  "accountToken=" + token,
		"Referer": "https://gofile.io/",
	})
	if err != nil {
		return nil, err
	}
	defer dlResp.Body.Close()

	if dlResp.StatusCode == http.StatusTooManyRequests || dlResp.StatusCode == http.StatusServiceUnavailable || dlResp.StatusCode == 509 {
		return nil, ErrQuotaExceeded
	}
	if dlResp.StatusCode == http.StatusForbidden || dlResp.StatusCode == http.StatusUnauthorized {
		// Invalidate cached guest token in case it expired and retry as quota/transient
		goFileMu.Lock()
		cachedGoFileToken = ""
		goFileMu.Unlock()
		return nil, ErrQuotaExceeded
	}
	if !isAttachmentResponse(dlResp) {
		snippet, _ := io.ReadAll(io.LimitReader(dlResp.Body, 64*1024))
		low := strings.ToLower(string(snippet))
		if strings.Contains(low, "high traffic") || strings.Contains(low, "overloaded") || strings.Contains(low, "rate limit") || strings.Contains(low, "quota") {
			return nil, ErrQuotaExceeded
		}
		return nil, fmt.Errorf("GoFile storage node returned unexpected response (HTTP %d)", dlResp.StatusCode)
	}

	return streamHTTPResponse(ctx, dlResp, ProviderGoFile, resourceTag, targetName, outputDir, existingSize, onDetectedName, onProgress)
}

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
	reGDriveFileD      = regexp.MustCompile(`/file/d/([a-zA-Z0-9_-]{10,})`)
	reGDriveFolderD    = regexp.MustCompile(`/folders/([a-zA-Z0-9_-]{10,})`)
	reGDriveQueryID    = regexp.MustCompile(`[?&]id=([a-zA-Z0-9_-]{10,})`)
	reGDriveRawID      = regexp.MustCompile(`^[a-zA-Z0-9_-]{18,}$`)
	reGDriveFormTag    = regexp.MustCompile(`(?is)<form[^>]*id=["']?download-form["']?[^>]*>(.*?)</form>`)
	reGDriveFormAction = regexp.MustCompile(`(?i)action=["']([^"']+)["']`)
	reGDriveInputTag   = regexp.MustCompile(`(?i)<input[^>]+>`)
	reGDriveAttrName   = regexp.MustCompile(`(?i)\bname=["']([^"']+)["']`)
	reGDriveAttrValue  = regexp.MustCompile(`(?i)\bvalue=["']([^"']*)["']`)
	reGDriveUCName     = regexp.MustCompile(`(?is)<span[^>]*class=["'][^"']*uc-name-size[^"']*["'][^>]*>\s*<a[^>]*>([^<]+)</a>`)
	reHTMLTitleTag     = regexp.MustCompile(`(?is)<title>([^<]+)</title>`)
)

func extractGDriveFileID(input string) (string, error) {
	s := strings.TrimSpace(input)
	if s == "" {
		return "", ErrInvalidLink
	}
	if reGDriveFolderD.MatchString(s) {
		return "", ErrFolderUnsupported
	}
	if m := reGDriveFileD.FindStringSubmatch(s); len(m) > 1 {
		return m[1], nil
	}
	if m := reGDriveQueryID.FindStringSubmatch(s); len(m) > 1 {
		return m[1], nil
	}
	if reGDriveRawID.MatchString(s) {
		return s, nil
	}
	return "", ErrInvalidLink
}

func downloadGDrive(
	ctx context.Context,
	fileID string,
	outputDir string,
	cookieStr string,
	onDetectedName func(string),
	onProgress func(ProgressUpdate),
) (*DownloadResult, error) {
	client, err := newHTTPClient(cookieStr)
	if err != nil {
		return nil, fmt.Errorf("failed to create HTTP client: %w", err)
	}

	resourceTag := "gd_" + fileID
	_, existingSize := findExistingPartFile(outputDir, resourceTag)

	initialURL := fmt.Sprintf("https://drive.google.com/uc?export=download&id=%s", url.QueryEscape(fileID))
	resp, err := doGet(ctx, client, initialURL, existingSize, nil)
	if err != nil {
		return nil, err
	}

	if err := checkGoogleURLRedirects(resp.Request.URL); err != nil {
		resp.Body.Close()
		return nil, err
	}

	if resp.StatusCode == http.StatusNotFound {
		resp.Body.Close()
		return nil, ErrNotFound
	}

	if isAttachmentResponse(resp) {
		defer resp.Body.Close()
		return streamHTTPResponse(ctx, resp, ProviderGDrive, resourceTag, "", outputDir, existingSize, onDetectedName, onProgress)
	}

	bodyBytes, err := io.ReadAll(io.LimitReader(resp.Body, 512*1024))
	resp.Body.Close()
	if err != nil {
		return nil, fmt.Errorf("failed to read Google Drive response: %w", err)
	}
	htmlBody := string(bodyBytes)

	detectedName := extractGDriveHTMLFileName(htmlBody)
	if detectedName != "" && onDetectedName != nil {
		onDetectedName(detectedName)
	}

	if confirmURL, ok := extractGDriveConfirmURL(htmlBody, fileID); ok {
		resp2, err := doGet(ctx, client, confirmURL, existingSize, nil)
		if err != nil {
			return nil, err
		}
		defer resp2.Body.Close()

		if err := checkGoogleURLRedirects(resp2.Request.URL); err != nil {
			return nil, err
		}

		if isAttachmentResponse(resp2) {
			return streamHTTPResponse(ctx, resp2, ProviderGDrive, resourceTag, detectedName, outputDir, existingSize, onDetectedName, onProgress)
		}

		body2, err := io.ReadAll(io.LimitReader(resp2.Body, 512*1024))
		if err != nil {
			return nil, fmt.Errorf("failed to read Google Drive confirmation response: %w", err)
		}
		return nil, classifyGDriveHTML(resp2.StatusCode, string(body2))
	}

	return nil, classifyGDriveHTML(resp.StatusCode, htmlBody)
}

func checkGoogleURLRedirects(u *url.URL) error {
	if u == nil {
		return nil
	}
	host := strings.ToLower(u.Host)
	p := strings.ToLower(u.Path)
	if strings.Contains(host, "accounts.google.com") || strings.Contains(p, "/servicelogin") || strings.Contains(p, "/signin") {
		return ErrAuthRequired
	}
	if strings.Contains(p, "/sorry/") {
		return ErrBotChallenge
	}
	return nil
}

func extractGDriveConfirmURL(htmlBody, fileID string) (string, bool) {
	loc := reGDriveFormTag.FindStringIndex(htmlBody)
	var formHTML string
	var actionURL string

	if loc != nil {
		fullForm := htmlBody[loc[0]:loc[1]]
		sub := reGDriveFormTag.FindStringSubmatch(htmlBody)
		if len(sub) > 1 {
			formHTML = sub[1]
		}
		if am := reGDriveFormAction.FindStringSubmatch(fullForm); len(am) > 1 {
			actionURL = html.UnescapeString(am[1])
		}
	} else if strings.Contains(htmlBody, "drive.usercontent.google.com/download") && strings.Contains(htmlBody, `name="confirm"`) {
		formHTML = htmlBody
		actionURL = "https://drive.usercontent.google.com/download"
	} else {
		return "", false
	}

	if actionURL == "" {
		actionURL = "https://drive.usercontent.google.com/download"
	}
	if strings.HasPrefix(actionURL, "/") {
		actionURL = "https://drive.google.com" + actionURL
	}

	u, err := url.Parse(actionURL)
	if err != nil {
		return "", false
	}
	q := u.Query()

	for _, inp := range reGDriveInputTag.FindAllString(formHTML, -1) {
		nm := reGDriveAttrName.FindStringSubmatch(inp)
		if len(nm) < 2 {
			continue
		}
		name := html.UnescapeString(nm[1])
		val := ""
		if vm := reGDriveAttrValue.FindStringSubmatch(inp); len(vm) > 1 {
			val = html.UnescapeString(vm[1])
		}
		q.Set(name, val)
	}

	if q.Get("id") == "" {
		q.Set("id", fileID)
	}
	if q.Get("export") == "" {
		q.Set("export", "download")
	}
	if q.Get("confirm") == "" {
		q.Set("confirm", "t")
	}
	u.RawQuery = q.Encode()
	return u.String(), true
}

func classifyGDriveHTML(statusCode int, htmlBody string) error {
	lower := strings.ToLower(htmlBody)

	if strings.Contains(lower, "g-recaptcha") ||
		strings.Contains(lower, "unusual traffic from your computer") ||
		strings.Contains(lower, "/sorry/index") {
		return ErrBotChallenge
	}

	quotaPhrases := []string{
		"too many users have viewed or downloaded this file recently",
		"download quota exceeded",
		"quota exceeded",
		"you can't view or download this file at this time",
		"quá nhiều người dùng đã xem hoặc tải tệp này xuống gần đây",
		"đã vượt quá hạn ngạch tải xuống",
		"uc-error-subcaption",
	}
	for _, p := range quotaPhrases {
		if strings.Contains(lower, p) {
			if p == "uc-error-subcaption" && (strings.Contains(lower, "not exist") || strings.Contains(lower, "không tồn tại")) {
				return ErrNotFound
			}
			return ErrQuotaExceeded
		}
	}

	authPhrases := []string{
		"you need access",
		"request access",
		"sign in to continue",
		"accounts.google.com/servicelogin",
	}
	for _, p := range authPhrases {
		if strings.Contains(lower, p) {
			return ErrAuthRequired
		}
	}

	if statusCode == http.StatusNotFound || strings.Contains(lower, "sorry, the file you have requested does not exist") {
		return ErrNotFound
	}
	if statusCode == http.StatusTooManyRequests || statusCode == http.StatusForbidden || statusCode == 509 {
		return ErrQuotaExceeded
	}

	return fmt.Errorf("unexpected Google Drive response (HTTP %d)", statusCode)
}

func extractGDriveHTMLFileName(htmlBody string) string {
	if m := reGDriveUCName.FindStringSubmatch(htmlBody); len(m) > 1 {
		name := strings.TrimSpace(html.UnescapeString(m[1]))
		if name != "" {
			return sanitizeFileName(name)
		}
	}
	if m := reHTMLTitleTag.FindStringSubmatch(htmlBody); len(m) > 1 {
		t := strings.TrimSpace(html.UnescapeString(m[1]))
		t = strings.TrimSuffix(t, " - Google Drive")
		t = strings.TrimSpace(t)
		lt := strings.ToLower(t)
		if t != "" && !strings.EqualFold(t, "Google Drive") &&
			!strings.Contains(lt, "quota") &&
			!strings.Contains(lt, "error") &&
			!strings.Contains(lt, "virus scan") {
			return sanitizeFileName(t)
		}
	}
	return ""
}

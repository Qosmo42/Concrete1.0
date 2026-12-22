package providers

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"
)

var (
	reMegaModernFile   = regexp.MustCompile(`mega(?:\.co)?\.nz/file/([a-zA-Z0-9_-]+)#([a-zA-Z0-9_-]+)`)
	reMegaLegacyFile   = regexp.MustCompile(`mega(?:\.co)?\.nz/#!([a-zA-Z0-9_-]+)!([a-zA-Z0-9_-]+)`)
	reMegaModernFolder = regexp.MustCompile(`mega(?:\.co)?\.nz/folder/([a-zA-Z0-9_-]+)`)
	reMegaLegacyFolder = regexp.MustCompile(`mega(?:\.co)?\.nz/#F!([a-zA-Z0-9_-]+)`)
)

func parseMegaLink(raw string) (handle string, keyB64 string, err error) {
	s := strings.TrimSpace(raw)
	if reMegaModernFolder.MatchString(s) || reMegaLegacyFolder.MatchString(s) {
		return "", "", ErrFolderUnsupported
	}
	if m := reMegaModernFile.FindStringSubmatch(s); len(m) == 3 {
		return m[1], m[2], nil
	}
	if m := reMegaLegacyFile.FindStringSubmatch(s); len(m) == 3 {
		return m[1], m[2], nil
	}
	return "", "", ErrInvalidLink
}

func decodeMegaBase64(s string) ([]byte, error) {
	s = strings.TrimRight(strings.TrimSpace(s), "=")
	return base64.RawURLEncoding.DecodeString(s)
}

func deriveMegaKeyAndNonce(keyB64 string) (aesKey []byte, nonce []byte, err error) {
	raw, err := decodeMegaBase64(keyB64)
	if err != nil {
		return nil, nil, fmt.Errorf("invalid MEGA file key encoding: %w", err)
	}
	if len(raw) < 32 {
		return nil, nil, fmt.Errorf("invalid MEGA file key length (%d bytes, expected 32)", len(raw))
	}
	aesKey = make([]byte, 16)
	for i := 0; i < 16; i++ {
		aesKey[i] = raw[i] ^ raw[i+16]
	}
	nonce = make([]byte, 8)
	copy(nonce, raw[16:24])
	return aesKey, nonce, nil
}

func decryptMegaAttributes(atB64 string, aesKey []byte) string {
	enc, err := decodeMegaBase64(atB64)
	if err != nil || len(enc) == 0 || len(enc)%aes.BlockSize != 0 {
		return ""
	}
	block, err := aes.NewCipher(aesKey)
	if err != nil {
		return ""
	}
	zeroIV := make([]byte, aes.BlockSize)
	plain := make([]byte, len(enc))
	cipher.NewCBCDecrypter(block, zeroIV).CryptBlocks(plain, enc)

	plain = bytes.TrimRight(plain, "\x00")
	if !bytes.HasPrefix(plain, []byte("MEGA{")) {
		return ""
	}
	jsonPart := plain[4:]
	var attrs struct {
		Name string `json:"n"`
	}
	if err := json.Unmarshal(jsonPart, &attrs); err != nil {
		return ""
	}
	return strings.TrimSpace(attrs.Name)
}

type megaGetFileResp struct {
	Size int64  `json:"s"`
	At   string `json:"at"`
	G    string `json:"g"`
	Err  int    `json:"e"`
}

func classifyMegaErrno(code int) error {
	switch code {
	case -3, -4, -17, -18:
		// EAGAIN (-3), ERATELIMIT (-4), EOVERQUOTA (-17), ETEMPUNAVAIL (-18)
		return ErrQuotaExceeded
	case -9, -2:
		return ErrNotFound
	case -11, -14, -15, -16:
		return ErrAuthRequired
	default:
		return fmt.Errorf("MEGA API error code %d", code)
	}
}

func downloadMega(
	ctx context.Context,
	rawURL string,
	outputDir string,
	onDetectedName func(string),
	onProgress func(ProgressUpdate),
) (*DownloadResult, error) {
	handle, keyB64, err := parseMegaLink(rawURL)
	if err != nil {
		return nil, err
	}

	aesKey, nonce, err := deriveMegaKeyAndNonce(keyB64)
	if err != nil {
		return nil, err
	}

	httpClient := &http.Client{
		Transport: &http.Transport{
			Proxy:                 http.ProxyFromEnvironment,
			ResponseHeaderTimeout: 45 * time.Second,
			TLSHandshakeTimeout:   20 * time.Second,
		},
	}

	reqPayload := fmt.Sprintf(`[{"a":"g","g":1,"p":%q}]`, handle)
	apiURL := fmt.Sprintf("https://g.api.mega.co.nz/cs?id=%d", time.Now().UnixNano()%1000000)
	apiReq, err := http.NewRequestWithContext(ctx, http.MethodPost, apiURL, strings.NewReader(reqPayload))
	if err != nil {
		return nil, err
	}
	apiReq.Header.Set("Content-Type", "application/json")
	apiReq.Header.Set("User-Agent", DefaultUserAgent)

	apiResp, err := httpClient.Do(apiReq)
	if err != nil {
		return nil, err
	}
	apiBody, err := io.ReadAll(io.LimitReader(apiResp.Body, 256*1024))
	apiResp.Body.Close()
	if err != nil {
		return nil, err
	}

	if apiResp.StatusCode == http.StatusTooManyRequests || apiResp.StatusCode == 509 || apiResp.StatusCode == http.StatusServiceUnavailable {
		return nil, ErrQuotaExceeded
	}

	trimmed := strings.TrimSpace(string(apiBody))
	// MEGA API returns either `[ -17 ]`, `-17`, or `[ { "s": ..., "at": ..., "g": ... } ]`
	var singleErr int
	if err := json.Unmarshal([]byte(trimmed), &singleErr); err == nil && singleErr < 0 {
		return nil, classifyMegaErrno(singleErr)
	}
	var errArr []int
	if err := json.Unmarshal([]byte(trimmed), &errArr); err == nil && len(errArr) > 0 && errArr[0] < 0 {
		return nil, classifyMegaErrno(errArr[0])
	}

	var respArr []megaGetFileResp
	if err := json.Unmarshal([]byte(trimmed), &respArr); err != nil || len(respArr) == 0 {
		return nil, fmt.Errorf("unexpected MEGA API payload: %s", trimmed)
	}
	info := respArr[0]
	if info.Err < 0 {
		return nil, classifyMegaErrno(info.Err)
	}
	if info.G == "" {
		return nil, ErrQuotaExceeded
	}

	fileName := decryptMegaAttributes(info.At, aesKey)
	if fileName == "" {
		fileName = fmt.Sprintf("mega_%s.bin", handle)
	}
	if onDetectedName != nil {
		onDetectedName(fileName)
	}

	resourceTag := "mega_" + handle
	_, existingSize := findExistingPartFile(outputDir, resourceTag)
	if info.Size > 0 && existingSize >= info.Size {
		existingSize = 0
	}

	// MEGA storage servers natively serve chunk ranges via /<start>-
	chunkURL := info.G
	if existingSize > 0 {
		chunkURL = fmt.Sprintf("%s/%d-", strings.TrimRight(info.G, "/"), existingSize)
	}

	dlReq, err := http.NewRequestWithContext(ctx, http.MethodGet, chunkURL, nil)
	if err != nil {
		return nil, err
	}
	dlReq.Header.Set("User-Agent", DefaultUserAgent)

	dlResp, err := httpClient.Do(dlReq)
	if err != nil {
		return nil, err
	}
	defer dlResp.Body.Close()

	// HTTP 509 Bandwidth Limit Exceeded is MEGA's 5-hour rolling IP transfer quota response
	if dlResp.StatusCode == 509 || dlResp.StatusCode == http.StatusTooManyRequests || dlResp.StatusCode == http.StatusServiceUnavailable {
		return nil, ErrQuotaExceeded
	}
	if dlResp.StatusCode != http.StatusOK && dlResp.StatusCode != http.StatusPartialContent {
		return nil, fmt.Errorf("MEGA storage server returned HTTP %d", dlResp.StatusCode)
	}

	// Build AES-128-CTR stream positioned at exact byte offset existingSize
	block, err := aes.NewCipher(aesKey)
	if err != nil {
		return nil, err
	}
	iv := make([]byte, aes.BlockSize)
	copy(iv[0:8], nonce)
	binary.BigEndian.PutUint64(iv[8:16], uint64(existingSize/16))

	ctrStream := cipher.NewCTR(block, iv)
	if rem := existingSize % 16; rem > 0 {
		dummy := make([]byte, rem)
		ctrStream.XORKeyStream(dummy, dummy)
	}

	decryptedReader := &cipher.StreamReader{
		S: ctrStream,
		R: dlResp.Body,
	}

	return streamReaderToPartFile(
		ctx,
		decryptedReader,
		ProviderMega,
		resourceTag,
		fileName,
		outputDir,
		existingSize,
		info.Size,
		existingSize > 0,
		onDetectedName,
		onProgress,
	)
}

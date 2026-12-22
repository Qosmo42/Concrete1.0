package engine

import (
	"bytes"
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"golang.org/x/net/proxy"
)

type StringList []string

func (s *StringList) String() string     { return strings.Join(*s, ",") }
func (s *StringList) Set(v string) error { *s = append(*s, v); return nil }

type Config struct {
	Method        string
	URL           string
	Headers       StringList
	Fields        StringList
	Files         StringList
	JSON          string
	Body          string
	BodyFile      string
	ContentType   string
	RawRequest    string
	CookieFile    string
	Proxy         string
	GraphQLQuery  string
	GraphQLVars   string
	NoRedirect    bool
	Timeout       int
	InsecureTLS   bool
	CACert        string
	ClientCert    string
	ClientKey     string
	ResponseFile  string
	BasicAuth     string
	CaseID        string
	Title         string
	Note          string
	Marks         StringList
	ResponseLimit int
}

type Result struct {
	OK                bool              `json:"ok"`
	Status            int               `json:"status,omitempty"`
	Headers           http.Header       `json:"headers,omitempty"`
	Body              interface{}       `json:"body,omitempty"`
	Request           string            `json:"request,omitempty"`
	Response          string            `json:"response,omitempty"`
	Error             string            `json:"error,omitempty"`
	Evidence          string            `json:"evidence,omitempty"`
	ResponseFile      string            `json:"response_file,omitempty"`
	Artifacts         map[string]string `json:"artifacts,omitempty"`
	ResponseTruncated bool              `json:"response_truncated,omitempty"`
	ResponseLimit     int               `json:"response_limit,omitempty"`
}

func SupportedMethod(method string) bool {
	switch method {
	case http.MethodGet, http.MethodHead, http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete, http.MethodOptions:
		return true
	}
	return false
}

func LoadRawRequest(cfg *Config) error {
	var data []byte
	var err error
	if cfg.RawRequest == "-" {
		data, err = io.ReadAll(os.Stdin)
	} else {
		data, err = os.ReadFile(ExpandPath(cfg.RawRequest))
	}
	if err != nil {
		return err
	}
	text := strings.ReplaceAll(string(data), "\r\n", "\n")
	parts := strings.SplitN(text, "\n\n", 2)
	lines := strings.Split(parts[0], "\n")
	if len(lines) == 0 {
		return errors.New("原始请求为空")
	}
	requestLine := strings.Fields(lines[0])
	if len(requestLine) < 2 {
		return errors.New("原始请求行格式错误")
	}
	cfg.Method = strings.ToUpper(requestLine[0])
	if !SupportedMethod(cfg.Method) {
		return fmt.Errorf("原始请求不支持该方法：%s", cfg.Method)
	}
	path, host := requestLine[1], ""
	for _, line := range lines[1:] {
		p := strings.SplitN(line, ":", 2)
		if len(p) != 2 {
			continue
		}
		name, value := strings.TrimSpace(p[0]), strings.TrimSpace(p[1])
		if strings.EqualFold(name, "host") {
			host = value
		}
		cfg.Headers = append(cfg.Headers, name+": "+value)
		if strings.EqualFold(name, "content-type") {
			cfg.ContentType = value
		}
	}
	if u, parseErr := url.Parse(path); parseErr == nil && u.IsAbs() {
		cfg.URL = u.String()
	} else {
		base, parseErr := url.Parse(os.ExpandEnv(cfg.URL))
		if base.Host == "" && host != "" {
			base, parseErr = url.Parse("https://" + host)
		}
		if parseErr != nil || base.Host == "" {
			return errors.New("原始请求需要 --url、绝对地址或 Host 请求头")
		}
		ref, parseErr := url.Parse(path)
		if parseErr != nil {
			return parseErr
		}
		cfg.URL = base.ResolveReference(ref).String()
	}
	if len(parts) == 2 {
		cfg.Body = parts[1]
	}
	return nil
}

func LoadCookies(cfg *Config) error {
	data, err := os.ReadFile(ExpandPath(cfg.CookieFile))
	if err != nil {
		return err
	}
	var cookies []string
	for _, line := range strings.Split(string(data), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		fields := strings.Split(line, "\t")
		if len(fields) >= 7 {
			cookies = append(cookies, fields[5]+"="+fields[6])
			continue
		}
		if strings.Contains(line, "=") {
			cookies = append(cookies, line)
		}
	}
	if len(cookies) > 0 {
		cfg.Headers = append(cfg.Headers, "Cookie: "+strings.Join(cookies, "; "))
	}
	return nil
}

func Send(cfg Config) Result {
	method := strings.ToUpper(cfg.Method)
	if method == "" {
		method = http.MethodPost
	}
	target := os.ExpandEnv(cfg.URL)
	if method == http.MethodGet {
		var err error
		target, err = addQueryFields(target, cfg.Fields)
		if err != nil {
			return Result{Error: err.Error()}
		}
	}
	if err := validateBodySources(cfg); err != nil {
		return Result{Error: err.Error()}
	}
	var body io.Reader
	var contentType string
	hasBody := cfg.JSON != "" || cfg.Body != "" || cfg.BodyFile != "" || cfg.GraphQLQuery != "" || len(cfg.Files) > 0
	if (method != http.MethodGet && method != http.MethodHead && method != http.MethodOptions) || hasBody {
		var err error
		body, contentType, err = buildBody(cfg)
		if err != nil {
			return Result{Error: err.Error()}
		}
	}
	parsedURL, err := url.Parse(target)
	if err != nil || (parsedURL.Scheme != "http" && parsedURL.Scheme != "https") || parsedURL.Host == "" {
		return Result{Error: "请求地址必须是有效的 HTTP/HTTPS 地址"}
	}
	req, err := http.NewRequest(method, target, body)
	if err != nil {
		return Result{Error: err.Error()}
	}
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	for _, h := range cfg.Headers {
		p := strings.SplitN(h, ":", 2)
		if len(p) != 2 {
			return Result{Error: "请求头格式错误：" + h}
		}
		req.Header.Set(strings.TrimSpace(p[0]), strings.TrimSpace(p[1]))
	}
	if cfg.BasicAuth != "" {
		parts := strings.SplitN(cfg.BasicAuth, ":", 2)
		if len(parts) != 2 {
			return Result{Error: "Basic 认证格式必须是 username:password"}
		}
		req.SetBasicAuth(parts[0], parts[1])
	}
	rawReq, err := httputil.DumpRequestOut(req, true)
	if err != nil {
		return Result{Error: "dump request: " + err.Error()}
	}
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.TLSClientConfig = &tls.Config{InsecureSkipVerify: cfg.InsecureTLS} // #nosec G402: explicitly requested for authorized test targets.
	if cfg.CACert != "" || cfg.ClientCert != "" || cfg.ClientKey != "" {
		if err := configureTLS(transport, cfg); err != nil {
			return Result{Request: Printable(rawReq), Error: err.Error()}
		}
	}
	if cfg.Proxy != "" {
		proxyURL, proxyErr := url.Parse(cfg.Proxy)
		if proxyErr != nil {
			return Result{Request: Printable(rawReq), Error: "代理地址格式错误：" + proxyErr.Error()}
		}
		if strings.HasPrefix(strings.ToLower(proxyURL.Scheme), "socks5") {
			var auth *proxy.Auth
			if proxyURL.User != nil {
				password, _ := proxyURL.User.Password()
				auth = &proxy.Auth{User: proxyURL.User.Username(), Password: password}
			}
			dialer, dialErr := proxy.SOCKS5("tcp", proxyURL.Host, auth, proxy.Direct)
			if dialErr != nil {
				return Result{Request: Printable(rawReq), Error: "创建 SOCKS5 代理失败：" + dialErr.Error()}
			}
			transport.Proxy = nil
			transport.DialContext = func(ctx context.Context, network, addr string) (net.Conn, error) {
				return dialWithContext(ctx, dialer, network, addr)
			}
		} else {
			transport.Proxy = http.ProxyURL(proxyURL)
		}
	}
	client := &http.Client{Timeout: time.Duration(cfg.Timeout) * time.Second, Transport: transport}
	if cfg.NoRedirect {
		client.CheckRedirect = func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }
	}
	resp, err := client.Do(req)
	if err != nil {
		return Result{OK: false, Request: Printable(rawReq), Error: err.Error()}
	}
	defer resp.Body.Close()
	limit := cfg.ResponseLimit
	if limit <= 0 {
		limit = 10 << 20
	}
	data, readErr := io.ReadAll(io.LimitReader(resp.Body, int64(limit)+1))
	if readErr != nil {
		return Result{Error: "读取响应失败：" + readErr.Error()}
	}
	truncated := len(data) > limit
	if truncated {
		data = data[:limit]
	}
	responseBody := data
	if cfg.ResponseFile != "" {
		if err := os.WriteFile(ExpandPath(cfg.ResponseFile), responseBody, 0644); err != nil {
			return Result{Error: "保存响应失败：" + err.Error()}
		}
	}
	resp.Body = io.NopCloser(bytes.NewReader(responseBody))
	if truncated {
		resp.ContentLength = int64(len(responseBody))
		resp.Header.Del("Content-Length")
	}
	rawResp, dumpErr := httputil.DumpResponse(resp, true)
	if dumpErr != nil {
		return Result{Error: "导出响应包失败：" + dumpErr.Error()}
	}
	if truncated {
		rawResp = append(rawResp, []byte(fmt.Sprintf("\r\n[响应体已截断，超过 %d 字节]\r\n", limit))...)
	}
	parsed := interface{}(string(responseBody))
	if strings.Contains(resp.Header.Get("Content-Type"), "json") {
		var v interface{}
		if json.Unmarshal(responseBody, &v) == nil {
			parsed = v
		}
	}
	return Result{OK: resp.StatusCode >= 200 && resp.StatusCode < 400, Status: resp.StatusCode, Headers: resp.Header, Body: parsed, Request: Printable(rawReq), Response: Printable(rawResp), ResponseFile: cfg.ResponseFile, ResponseTruncated: truncated, ResponseLimit: limit}
}

func dialWithContext(ctx context.Context, dialer proxy.Dialer, network, addr string) (net.Conn, error) {
	type result struct {
		conn net.Conn
		err  error
	}
	ch := make(chan result, 1)
	go func() { conn, err := dialer.Dial(network, addr); ch <- result{conn, err} }()
	select {
	case r := <-ch:
		return r.conn, r.err
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func validateBodySources(cfg Config) error {
	count := 0
	if cfg.JSON != "" {
		count++
	}
	if cfg.Body != "" {
		count++
	}
	if cfg.BodyFile != "" {
		count++
	}
	if cfg.GraphQLQuery != "" {
		count++
	}
	if count > 1 {
		return errors.New("--json、--body、--body-file 和 GraphQL 只能选择一种")
	}
	if len(cfg.Files) > 0 && count > 0 {
		return errors.New("--file 不能和 JSON、原始 Body 或 GraphQL 同时使用")
	}
	return nil
}

func configureTLS(transport *http.Transport, cfg Config) error {
	if cfg.CACert != "" {
		data, err := os.ReadFile(ExpandPath(cfg.CACert))
		if err != nil {
			return fmt.Errorf("读取 CA 证书失败：%w", err)
		}
		roots, err := x509.SystemCertPool()
		if err != nil {
			roots = x509.NewCertPool()
		}
		if !roots.AppendCertsFromPEM(data) {
			return errors.New("CA 证书格式无效")
		}
		transport.TLSClientConfig.RootCAs = roots
	}
	if cfg.ClientCert != "" || cfg.ClientKey != "" {
		if cfg.ClientCert == "" || cfg.ClientKey == "" {
			return errors.New("mTLS 必须同时提供客户端证书和私钥")
		}
		cert, err := tls.LoadX509KeyPair(ExpandPath(cfg.ClientCert), ExpandPath(cfg.ClientKey))
		if err != nil {
			return fmt.Errorf("加载客户端证书失败：%w", err)
		}
		transport.TLSClientConfig.Certificates = []tls.Certificate{cert}
	}
	return nil
}

func buildBody(cfg Config) (io.Reader, string, error) {
	if cfg.BodyFile != "" {
		data, err := os.ReadFile(ExpandPath(cfg.BodyFile))
		if err != nil {
			return nil, "", err
		}
		return bytes.NewReader(data), cfg.ContentType, nil
	}
	if cfg.Body != "" {
		return strings.NewReader(cfg.Body), cfg.ContentType, nil
	}
	if cfg.GraphQLQuery != "" {
		vars := json.RawMessage("{}")
		if cfg.GraphQLVars != "" {
			vars = json.RawMessage(cfg.GraphQLVars)
			var check interface{}
			if err := json.Unmarshal(vars, &check); err != nil {
				return nil, "", fmt.Errorf("GraphQL variables JSON 格式错误：%w", err)
			}
		}
		payload, err := json.Marshal(map[string]interface{}{"query": cfg.GraphQLQuery, "variables": vars})
		if err != nil {
			return nil, "", err
		}
		return bytes.NewReader(payload), "application/json", nil
	}
	if cfg.JSON != "" {
		var v interface{}
		if err := json.Unmarshal([]byte(cfg.JSON), &v); err != nil {
			return nil, "", fmt.Errorf("--json JSON 格式错误：%w", err)
		}
		return strings.NewReader(cfg.JSON), "application/json", nil
	}
	fields := map[string]string{}
	for _, item := range cfg.Fields {
		p := strings.SplitN(item, "=", 2)
		if len(p) != 2 {
			return nil, "", fmt.Errorf("字段格式错误：%s", item)
		}
		fields[p[0]] = p[1]
	}
	keys := make([]string, 0, len(fields))
	for key := range fields {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	if len(cfg.Files) == 0 {
		values := url.Values{}
		for _, key := range keys {
			values.Set(key, fields[key])
		}
		return strings.NewReader(values.Encode()), "application/x-www-form-urlencoded", nil
	}
	var b bytes.Buffer
	w := multipartWriter{w: &b, boundary: "postshot-boundary"}
	for _, key := range keys {
		w.field(key, fields[key])
	}
	for _, item := range cfg.Files {
		p := strings.SplitN(item, "=", 2)
		if len(p) != 2 {
			return nil, "", fmt.Errorf("文件字段格式错误：%s", item)
		}
		data, err := os.ReadFile(ExpandPath(p[1]))
		if err != nil {
			return nil, "", err
		}
		w.file(p[0], filepath.Base(p[1]), data)
	}
	w.end()
	return &b, "multipart/form-data; boundary=" + w.boundary, nil
}

type multipartWriter struct {
	w        *bytes.Buffer
	boundary string
}

func (m multipartWriter) field(k, v string) {
	fmt.Fprintf(m.w, "--%s\r\nContent-Disposition: form-data; name=%q\r\n\r\n%s\r\n", m.boundary, k, v)
}
func (m multipartWriter) file(k, name string, data []byte) {
	typ := mime.TypeByExtension(filepath.Ext(name))
	if typ == "" {
		typ = "application/octet-stream"
	}
	fmt.Fprintf(m.w, "--%s\r\nContent-Disposition: form-data; name=%q; filename=%q\r\nContent-Type: %s\r\n\r\n", m.boundary, k, name, typ)
	m.w.Write(data)
	m.w.WriteString("\r\n")
}
func (m multipartWriter) end() { fmt.Fprintf(m.w, "--%s--\r\n", m.boundary) }

func addQueryFields(target string, items []string) (string, error) {
	u, err := url.Parse(target)
	if err != nil {
		return "", err
	}
	query := u.Query()
	for _, item := range items {
		p := strings.SplitN(item, "=", 2)
		if len(p) != 2 {
			return "", fmt.Errorf("字段格式错误：%s", item)
		}
		query.Set(p[0], p[1])
	}
	u.RawQuery = query.Encode()
	return u.String(), nil
}
func ExpandPath(p string) string {
	p = os.ExpandEnv(p)
	if p == "~" {
		home, _ := os.UserHomeDir()
		return home
	}
	if strings.HasPrefix(p, "~/") {
		home, _ := os.UserHomeDir()
		return filepath.Join(home, p[2:])
	}
	return p
}
func Printable(b []byte) string {
	var out strings.Builder
	for i := 0; i < len(b); i++ {
		c := b[i]
		if c == 0 || c < 9 || (c > 13 && c < 32) || c == 127 {
			out.WriteString("[binary data omitted]")
			for i+1 < len(b) && (b[i+1] < 32 || b[i+1] > 126) {
				i++
			}
			continue
		}
		out.WriteByte(c)
	}
	return out.String()
}

package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"

	"github.com/NAXG/postshot/internal/engine"
	"github.com/NAXG/postshot/internal/evidence"
	"github.com/NAXG/postshot/internal/tui"
)

type requestFile struct {
	Method         string            `json:"method"`
	URL            string            `json:"url"`
	Headers        map[string]string `json:"headers"`
	Fields         map[string]string `json:"fields"`
	Files          map[string]string `json:"files"`
	JSON           json.RawMessage   `json:"json"`
	Body           string            `json:"body"`
	BodyFile       string            `json:"body_file"`
	ContentType    string            `json:"content_type"`
	RawRequest     string            `json:"raw_request"`
	CookieFile     string            `json:"cookie_file"`
	Proxy          string            `json:"proxy"`
	FollowRedirect *bool             `json:"follow_redirect"`
	Evidence       string            `json:"evidence"`
	ResponseFile   string            `json:"response_file"`
	BasicAuth      string            `json:"basic_auth"`
	InsecureTLS    bool              `json:"insecure_tls"`
	CACert         string            `json:"ca_cert"`
	ClientCert     string            `json:"client_cert"`
	ClientKey      string            `json:"client_key"`
	CaseID         string            `json:"case_id"`
	Title          string            `json:"title"`
	Note           string            `json:"note"`
	Marks          []string          `json:"marks"`
	Timeout        int               `json:"timeout"`
}

func main() {
	cfg := engine.Config{Method: http.MethodPost, Timeout: 30}
	var input, evidencePath string
	var outputJSON, showSchema, showExamples bool
	flag.StringVar(&cfg.Method, "method", http.MethodPost, "请求方法：GET、HEAD、POST、PUT、PATCH、DELETE 或 OPTIONS")
	flag.StringVar(&cfg.URL, "url", "", "请求地址")
	flag.Var(&cfg.Headers, "header", "请求头，例如 Authorization: Bearer token")
	flag.Var(&cfg.Fields, "field", "表单字段或 GET 参数，例如 name=test")
	flag.Var(&cfg.Files, "file", "上传文件字段，例如 screenshot=/tmp/a.png")
	flag.StringVar(&cfg.JSON, "json", "", "JSON 请求体")
	flag.StringVar(&cfg.Body, "body", "", "原始请求体")
	flag.StringVar(&cfg.BodyFile, "body-file", "", "从文件读取原始请求体")
	flag.StringVar(&cfg.ContentType, "content-type", "", "原始请求体的 Content-Type")
	flag.StringVar(&cfg.RawRequest, "raw-request", "", "导入 Burp/ZAP 原始 HTTP 请求，或使用 - 从标准输入读取")
	flag.StringVar(&cfg.CookieFile, "cookie-file", "", "导入 Cookie 文件")
	flag.StringVar(&cfg.Proxy, "proxy", "", "HTTP 或 SOCKS5 代理地址")
	flag.BoolVar(&cfg.InsecureTLS, "insecure", false, "跳过 TLS 证书校验")
	flag.StringVar(&cfg.CACert, "ca-cert", "", "自定义 CA 证书 PEM 文件")
	flag.StringVar(&cfg.ClientCert, "client-cert", "", "mTLS 客户端证书")
	flag.StringVar(&cfg.ClientKey, "client-key", "", "mTLS 客户端私钥")
	flag.StringVar(&cfg.BasicAuth, "basic-auth", "", "Basic 认证，格式为 username:password")
	flag.StringVar(&cfg.ResponseFile, "response-file", "", "保存原始响应体到文件")
	flag.StringVar(&cfg.GraphQLQuery, "graphql-query", "", "GraphQL 查询语句")
	flag.StringVar(&cfg.GraphQLVars, "graphql-variables", "", "GraphQL variables JSON 参数")
	flag.BoolVar(&cfg.NoRedirect, "no-redirect", false, "不跟随重定向")
	flag.StringVar(&input, "input", "", "JSON 请求配置文件，或使用 - 从标准输入读取")
	flag.IntVar(&cfg.Timeout, "timeout", 30, "请求超时时间（秒）")
	flag.StringVar(&evidencePath, "evidence", "", "保存请求/响应证据，指定输出文件前缀")
	flag.StringVar(&cfg.CaseID, "case-id", "", "证据编号")
	flag.StringVar(&cfg.Title, "title", "", "证据标题")
	flag.StringVar(&cfg.Note, "note", "", "证据备注")
	flag.Var(&cfg.Marks, "mark", "在证据截图中高亮匹配文本")
	flag.BoolVar(&outputJSON, "output-json", false, "输出机器可读 JSON，不启动界面")
	flag.BoolVar(&showSchema, "schema", false, "输出机器可读的工具说明")
	flag.BoolVar(&showExamples, "examples", false, "输出常用使用示例")
	flag.Parse()
	if showSchema {
		printSchema()
		return
	}
	if showExamples {
		printExamples()
		return
	}

	if input == "" && flag.NArg() == 1 {
		input = flag.Arg(0)
	}
	if input != "" {
		if err := loadInput(&cfg, &evidencePath, input); err != nil {
			fail(err, outputJSON, 2)
		}
	}
	if cfg.RawRequest != "" {
		if err := engine.LoadRawRequest(&cfg); err != nil {
			fail(err, outputJSON, 2)
		}
	}
	if cfg.CookieFile != "" {
		if err := engine.LoadCookies(&cfg); err != nil {
			fail(err, outputJSON, 2)
		}
	}
	cfg.Method = strings.ToUpper(cfg.Method)
	if !engine.SupportedMethod(cfg.Method) {
		fail(errors.New("请求方法必须是 GET、HEAD、POST、PUT、PATCH、DELETE 或 OPTIONS"), outputJSON, 2)
	}
	if cfg.URL == "" {
		fail(errors.New("缺少 --url 或输入配置文件"), outputJSON, 2)
	}

	res := engine.Send(cfg)
	if evidencePath != "" {
		prefix, err := evidence.Write(evidencePath, cfg, res)
		if err != nil {
			fail(err, outputJSON, 1)
		}
		res.Evidence = prefix
		res.Artifacts = map[string]string{"png": prefix + ".png", "svg": prefix + ".svg", "json": prefix + ".json", "text": prefix + ".txt"}
	}
	if cfg.ResponseFile != "" {
		if res.Artifacts == nil {
			res.Artifacts = map[string]string{}
		}
		res.Artifacts["response"] = engine.ExpandPath(cfg.ResponseFile)
	}
	if outputJSON {
		enc := json.NewEncoder(os.Stdout)
		enc.SetIndent("", "  ")
		_ = enc.Encode(res)
		if !res.OK {
			os.Exit(1)
		}
		return
	}
	if res.Response != "" {
		if err := tui.Run(res); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		if !res.OK {
			os.Exit(1)
		}
		return
	}
	fail(errors.New(res.Error), false, 1)
}

func loadInput(cfg *engine.Config, evidencePath *string, path string) error {
	var data []byte
	var err error
	if path == "-" {
		data, err = io.ReadAll(os.Stdin)
	} else {
		data, err = os.ReadFile(engine.ExpandPath(path))
	}
	if err != nil {
		return err
	}
	var in requestFile
	if err = json.Unmarshal(data, &in); err != nil {
		return fmt.Errorf("invalid input JSON: %w", err)
	}
	if in.Method != "" {
		cfg.Method = strings.ToUpper(in.Method)
	}
	if cfg.URL == "" {
		cfg.URL = os.ExpandEnv(in.URL)
	}
	for k, v := range in.Headers {
		cfg.Headers = append(cfg.Headers, k+": "+os.ExpandEnv(v))
	}
	for k, v := range in.Fields {
		cfg.Fields = append(cfg.Fields, k+"="+v)
	}
	for k, v := range in.Files {
		cfg.Files = append(cfg.Files, k+"="+v)
	}
	if len(in.JSON) > 0 {
		cfg.JSON = string(in.JSON)
	}
	if in.Body != "" {
		cfg.Body = in.Body
	}
	if in.BodyFile != "" {
		cfg.BodyFile = os.ExpandEnv(in.BodyFile)
	}
	if in.ContentType != "" {
		cfg.ContentType = in.ContentType
	}
	if in.RawRequest != "" {
		cfg.RawRequest = os.ExpandEnv(in.RawRequest)
	}
	if in.CookieFile != "" {
		cfg.CookieFile = os.ExpandEnv(in.CookieFile)
	}
	if in.Proxy != "" {
		cfg.Proxy = os.ExpandEnv(in.Proxy)
	}
	if in.ResponseFile != "" {
		cfg.ResponseFile = os.ExpandEnv(in.ResponseFile)
	}
	if in.BasicAuth != "" {
		cfg.BasicAuth = os.ExpandEnv(in.BasicAuth)
	}
	cfg.InsecureTLS = cfg.InsecureTLS || in.InsecureTLS
	if in.CACert != "" {
		cfg.CACert = os.ExpandEnv(in.CACert)
	}
	if in.ClientCert != "" {
		cfg.ClientCert = os.ExpandEnv(in.ClientCert)
	}
	if in.ClientKey != "" {
		cfg.ClientKey = os.ExpandEnv(in.ClientKey)
	}
	if in.CaseID != "" {
		cfg.CaseID = in.CaseID
	}
	if in.Title != "" {
		cfg.Title = in.Title
	}
	if in.Note != "" {
		cfg.Note = in.Note
	}
	if len(in.Marks) > 0 {
		cfg.Marks = append(cfg.Marks, in.Marks...)
	}
	if in.FollowRedirect != nil {
		cfg.NoRedirect = !*in.FollowRedirect
	}
	if in.Timeout > 0 {
		cfg.Timeout = in.Timeout
	}
	if *evidencePath == "" {
		*evidencePath = os.ExpandEnv(in.Evidence)
	}
	return nil
}

func printSchema() {
	data := map[string]interface{}{
		"name":         "postshot",
		"description":  "发送 HTTP 请求、查看请求/响应数据包，并生成报告证据。",
		"command":      "postshot",
		"required":     []string{"url"},
		"notes":        []string{"导入包含 Host 请求头的原始请求时，可以不填写 url。", "JSON 接口使用 json，XML 或其他原始文本使用 body/body-file，文件上传使用 file。"},
		"input_schema": map[string]interface{}{"type": "object", "properties": map[string]interface{}{"method": map[string]string{"type": "string"}, "url": map[string]string{"type": "string", "format": "uri"}, "json": map[string]string{"type": "object"}, "body": map[string]string{"type": "string"}, "body-file": map[string]string{"type": "string"}, "raw-request": map[string]string{"type": "string"}, "header": map[string]string{"type": "string"}, "field": map[string]string{"type": "string"}, "file": map[string]string{"type": "string"}, "evidence": map[string]string{"type": "string"}, "mark": map[string]string{"type": "string"}}},
		"parameters": map[string]string{
			"method":                          "请求方法，默认 POST",
			"url":                             "HTTP 或 HTTPS 请求地址",
			"json":                            "JSON 请求体，适用于 JSON 接口",
			"body":                            "原始文本或 XML 请求体",
			"body-file":                       "从文件读取原始请求体",
			"content-type":                    "body/body-file 的 Content-Type",
			"field":                           "表单字段；GET 请求中会变成查询参数",
			"file":                            "multipart 文件字段，格式为字段名=文件路径",
			"raw-request":                     "导入 Burp/ZAP 原始 HTTP 请求",
			"header":                          "额外请求头，格式为名称:值",
			"cookie-file":                     "导入 Netscape 或 name=value 格式 Cookie",
			"proxy":                           "HTTP 或 SOCKS5 代理地址",
			"basic-auth":                      "Basic 认证，格式为 username:password",
			"insecure":                        "跳过 TLS 证书校验",
			"ca-cert":                         "自定义 CA 证书 PEM 文件",
			"client-cert/client-key":          "mTLS 客户端证书和私钥",
			"response-file":                   "保存原始响应体到文件",
			"no-redirect":                     "不跟随重定向",
			"graphql-query/graphql-variables": "生成 GraphQL JSON 请求",
			"evidence":                        "PNG、SVG、JSON、TXT 证据文件的输出前缀",
			"mark":                            "在证据截图中高亮文本，可重复使用",
			"output-json":                     "不启动界面，输出机器可读 JSON",
		},
		"examples": []string{
			"postshot --method GET --url https://example.com --output-json",
			"postshot --url https://example.com/api --json '{\"test\":true}' --evidence ./evidence-001",
			"postshot --url https://example.com/upload --file screenshot=/tmp/screenshot.png",
			"postshot --raw-request burp-request.txt --evidence ./evidence-002",
		},
	}
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	_ = enc.Encode(data)
}

func printExamples() {
	fmt.Print(`常用用法：

1. GET 请求：
   postshot --method GET --url https://example.com/api --output-json

2. JSON POST：
   postshot --url https://example.com/api --json '{"name":"test"}'

3. 上传截图：
   postshot --url https://example.com/upload --file screenshot=/tmp/a.png

4. 导入 Burp/ZAP 请求：
   postshot --raw-request request.txt --evidence ./evidence-001

5. 生成带重点标记的报告证据：
   postshot --url https://example.com --evidence ./evidence-002 --mark error --mark unauthorized
`)
}

func fail(err error, jsonOut bool, code int) {
	if jsonOut {
		_ = json.NewEncoder(os.Stdout).Encode(engine.Result{Error: err.Error()})
	} else {
		fmt.Fprintln(os.Stderr, err)
	}
	os.Exit(code)
}

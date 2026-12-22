package evidence

import (
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/NAXG/postshot/internal/engine"
	"github.com/shinya/svg2png/pkg/svg2png"
)

//go:embed font.otf
var fontData []byte

// 基于官方 Noto Sans Mono CJK SC 的常用中文子集，随程序发布以保证跨平台中文渲染一致。
var registerFont = sync.OnceFunc(func() {
	log.SetOutput(io.Discard) // svg2png 用标准 log 打调试信息，会污染 CLI 输出
	_ = svg2png.RegisterFonts(svg2png.FontSource{Family: "Postshot CJK Mono", Style: "Regular", Data: fontData})
})

type Record struct {
	Timestamp         string   `json:"timestamp"`
	CaseID            string   `json:"case_id,omitempty"`
	Title             string   `json:"title,omitempty"`
	Note              string   `json:"note,omitempty"`
	Method            string   `json:"method"`
	URL               string   `json:"url"`
	Status            int      `json:"status,omitempty"`
	Request           string   `json:"request"`
	Response          string   `json:"response"`
	Marks             []string `json:"marks,omitempty"`
	ResponseTruncated bool     `json:"response_truncated,omitempty"`
	ResponseLimit     int      `json:"response_limit,omitempty"`
	SHA256            string   `json:"sha256"`
}

func Write(prefix string, cfg engine.Config, res engine.Result) (string, error) {
	prefix = engine.ExpandPath(prefix)
	if strings.HasSuffix(prefix, string(os.PathSeparator)) {
		prefix = filepath.Join(prefix, "evidence-"+time.Now().Format("20060102-150405"))
	}
	if err := os.MkdirAll(filepath.Dir(prefix), 0755); err != nil {
		return "", err
	}
	// 认证头是渗透测试证据的一部分，按调用者原样保留。
	req, resp := res.Request, res.Response
	h := sha256.Sum256([]byte(req + "\n\n" + resp))
	r := Record{Timestamp: time.Now().Format(time.RFC3339), CaseID: cfg.CaseID, Title: cfg.Title, Note: cfg.Note, Method: strings.ToUpper(cfg.Method), URL: os.ExpandEnv(cfg.URL), Status: res.Status, Request: req, Response: resp, Marks: cfg.Marks, ResponseTruncated: res.ResponseTruncated, ResponseLimit: res.ResponseLimit, SHA256: hex.EncodeToString(h[:])}
	data, err := json.MarshalIndent(r, "", "  ")
	if err != nil {
		return "", err
	}
	if err = os.WriteFile(prefix+".json", append(data, '\n'), 0644); err != nil {
		return "", err
	}
	if err = os.WriteFile(prefix+".txt", []byte(req+"\n\n"+resp), 0644); err != nil {
		return "", err
	}
	svgText, w, svgH := svg(r)
	if err = os.WriteFile(prefix+".svg", []byte(svgText), 0644); err != nil {
		return "", err
	}
	registerFont()
	pngData, _, err := svg2png.RenderPNG([]byte(svgText), svg2png.Options{Width: w, Height: svgH, DisableSystemFontScan: true})
	if err != nil {
		return "", fmt.Errorf("生成证据 PNG 失败：%w", err)
	}
	if err := os.WriteFile(prefix+".png", pngData, 0644); err != nil {
		return "", err
	}
	return prefix, nil
}

func lines(s string, width int) []string {
	var out []string
	for _, line := range strings.Split(strings.ReplaceAll(s, "\r\n", "\n"), "\n") {
		r := []rune(line)
		if len(r) == 0 {
			out = append(out, "")
			continue
		}
		for len(r) > width {
			out = append(out, string(r[:width]))
			r = r[width:]
		}
		out = append(out, string(r))
	}
	return out
}
func esc(s string) string {
	return strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", `"`, "&quot;").Replace(s)
}
func color(s string) string {
	if strings.HasPrefix(s, "GET ") || strings.HasPrefix(s, "POST ") || strings.HasPrefix(s, "PUT ") || strings.HasPrefix(s, "PATCH ") || strings.HasPrefix(s, "DELETE ") || strings.HasPrefix(s, "HTTP/") {
		return "#2563eb"
	}
	if i := strings.IndexByte(s, ':'); i > 0 && i < 40 {
		return "#15803d"
	}
	return "#1f2937"
}
func svg(r Record) (string, int, int) {
	left, right := lines(r.Request, 94), lines(r.Response, 94)
	rows := len(left)
	if len(right) > rows {
		rows = len(right)
	}
	w, col, top, row := 2400, 1170, 110, 30
	h := top + rows*row + 45
	var b strings.Builder
	fmt.Fprintf(&b, `<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d"><rect width="%d" height="%d" fill="#fff"/><rect width="%d" height="70" fill="#f3f4f6"/><line x1="%d" y1="0" x2="%d" y2="%d" stroke="#e5e7eb" stroke-width="2"/><text x="25" y="30" font-family="Postshot CJK Mono,monospace" font-size="18" fill="#6b7280">请求包</text><text x="%d" y="30" font-family="Postshot CJK Mono,monospace" font-size="18" fill="#6b7280">响应包</text>`, w, h, w, h, w, h, w, col, col, h, col+25)
	for i := 0; i < rows; i++ {
		if i < len(left) {
			text(&b, 25, top+i*row, i+1, left[i], r.Marks, "request")
		}
		if i < len(right) {
			text(&b, col+25, top+i*row, i+1, right[i], r.Marks, "response")
		}
	}
	b.WriteString("</svg>")
	return b.String(), w, h
}
func text(b *strings.Builder, x, y, n int, s string, marks []string, side string) {
	fmt.Fprintf(b, `<text x="%d" y="%d" font-family="Postshot CJK Mono,monospace" font-size="17" fill="#9ca3af">%3d</text>`, x, y, n)
	cursor := float64(x + 38)
	remaining := s
	fill := "#fef3c7"
	if side == "response" {
		fill = "#fee2e2"
	}
	for len(remaining) > 0 {
		start, mark := nextMark(remaining, marks)
		if start < 0 {
			writePart(b, cursor, y, color(s), remaining)
			break
		}
		if start > 0 {
			prefix := remaining[:start]
			writePart(b, cursor, y, color(s), prefix)
			cursor += float64(len([]rune(prefix))) * 10.2
		}
		writeRunes := []rune(mark)
		fmt.Fprintf(b, `<rect x="%.1f" y="%d" width="%.1f" height="25" rx="3" fill="%s"/>`, cursor, y-20, float64(len(writeRunes))*10.2+4, fill)
		writePart(b, cursor, y, color(s), mark)
		cursor += float64(len(writeRunes)) * 10.2
		remaining = remaining[start+len(mark):]
	}
}
func nextMark(s string, marks []string) (int, string) {
	lower := strings.ToLower(s)
	best := -1
	selected := ""
	for _, mark := range marks {
		if mark == "" {
			continue
		}
		i := strings.Index(lower, strings.ToLower(mark))
		if i >= 0 && (best < 0 || i < best) {
			best, selected = i, s[i:i+len(mark)]
		}
	}
	return best, selected
}
func writePart(b *strings.Builder, x float64, y int, fill, s string) {
	if s != "" {
		fmt.Fprintf(b, `<text x="%.1f" y="%d" font-family="Postshot CJK Mono,monospace" font-size="17" fill="%s">%s</text>`, x, y, fill, esc(s))
	}
}

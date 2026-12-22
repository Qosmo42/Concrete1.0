package templates

import (
	"bytes"
	_ "embed"
	"html/template"
)

//go:embed error_page.html
var errorPageHTML string

var errorPage = template.Must(template.New("error-page").Parse(errorPageHTML))

// ErrorPageData 独立错误页渲染数据
type ErrorPageData struct {
	Title     string
	Message   string
	Brand     string
	Status    int
	RequestID string
}

// RenderErrorPage 渲染独立 HTML 错误页
func RenderErrorPage(data ErrorPageData) ([]byte, error) {
	var page bytes.Buffer
	if err := errorPage.Execute(&page, data); err != nil {
		return nil, err
	}
	return page.Bytes(), nil
}

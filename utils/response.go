package utils

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"reflect"
	"strings"

	"github.com/gin-gonic/gin"

	"github.com/SHXZ-OSS/Cast/logger"
	uitemplates "github.com/SHXZ-OSS/Cast/templates"
)

// ResponseStatusKey 在 Gin 上下文中记录业务错误状态码
const ResponseStatusKey = "response_status"

// Response 统一 API 响应结构
type Response struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
	Data    any    `json:"data,omitempty"`
}

func normalizeNilSlice(data any) any {
	if data == nil {
		return data
	}
	v := reflect.ValueOf(data)
	if v.Kind() == reflect.Slice && v.IsNil() {
		return reflect.MakeSlice(v.Type(), 0, 0).Interface()
	}
	return data
}

func computeDataHash(data any) (string, error) {
	jsonBytes, err := json.Marshal(data)
	if err != nil {
		return "", err
	}
	hash := sha256.Sum256(jsonBytes)
	return hex.EncodeToString(hash[:4]), nil
}

// RespondOK 返回成功响应
func RespondOK(c *gin.Context, data any) {
	c.JSON(http.StatusOK, Response{
		Code:    http.StatusOK,
		Message: "成功",
		Data:    normalizeNilSlice(data),
	})
}

// RespondOKWithCache 返回带弱 ETag 缓存协商的成功响应
func RespondOKWithCache(c *gin.Context, data any) {
	data = normalizeNilSlice(data)
	hash, err := computeDataHash(data)
	if err != nil {
		RespondOK(c, data)
		return
	}

	etag := fmt.Sprintf(`W/"%s"`, hash)
	c.Header("ETag", etag)
	c.Header("Cache-Control", "no-cache")
	if clientETag := c.GetHeader("If-None-Match"); clientETag != "" && clientETag == etag {
		c.Status(http.StatusNotModified)
		return
	}
	RespondOK(c, data)
}

// RespondSuccess 返回仅包含提示信息的成功响应
func RespondSuccess(c *gin.Context, message string) {
	c.JSON(http.StatusOK, Response{
		Code:    http.StatusOK,
		Message: message,
	})
}

func htmlErrorTitle(status int) string {
	switch status {
	case http.StatusBadRequest:
		return "请求无法处理"
	case http.StatusUnauthorized:
		return "需要登录"
	case http.StatusForbidden:
		return "没有访问权限"
	case http.StatusNotFound:
		return "页面不存在"
	case http.StatusMethodNotAllowed:
		return "请求方式不支持"
	case http.StatusTooManyRequests:
		return "请求过于频繁"
	case http.StatusInternalServerError,
		http.StatusBadGateway,
		http.StatusServiceUnavailable,
		http.StatusGatewayTimeout:
		return "服务暂时不可用"
	default:
		return "请求失败"
	}
}

func wantsHTML(c *gin.Context) bool {
	for part := range strings.SplitSeq(c.GetHeader("Accept"), ",") {
		media := strings.TrimSpace(strings.SplitN(part, ";", 2)[0])
		if media == "text/html" || media == "application/xhtml+xml" {
			return true
		}
	}
	return false
}

func errorHeaderMessage(message string) string {
	const limit = 512
	runes := []rune(message)
	if len(runes) <= limit {
		return message
	}
	return string(runes[:limit]) + "…"
}

// RespondError 返回错误响应，按 Accept 选择独立 HTML 错误页或 JSON
func RespondError(c *gin.Context, err error) {
	var domain *Error
	if !errors.As(err, &domain) {
		switch {
		case errors.Is(err, context.Canceled):
			domain = NewError(http.StatusRequestTimeout, "请求已取消")
		case errors.Is(err, context.DeadlineExceeded):
			domain = NewError(http.StatusGatewayTimeout, "请求超时")
		default:
			msg := ""
			if err != nil {
				msg = strings.TrimSpace(err.Error())
			}
			domain = NewError(http.StatusInternalServerError, msg)
		}
	}

	status := domain.Status
	requestID := c.Writer.Header().Get("X-Request-ID")
	if requestID == "" {
		requestID = ID()
		c.Header("X-Request-ID", requestID)
	}
	message := strings.TrimSpace(domain.Message)
	if message == "" {
		message = "请求失败"
	}

	c.Header("X-Cast-Error", url.PathEscape(errorHeaderMessage(message)))
	c.Header("Cache-Control", "no-store")
	c.Header("Vary", "Accept")
	if status >= http.StatusInternalServerError {
		logger.Errorf(
			"请求处理失败: status=%d method=%s path=%s request_id=%s: %v",
			status, c.Request.Method, c.Request.URL.Path, requestID, err,
		)
	}

	if !wantsHTML(c) {
		c.Set(ResponseStatusKey, status)
		c.AbortWithStatusJSON(http.StatusOK, Response{
			Code:    status,
			Message: message,
		})
		return
	}

	page, renderErr := uitemplates.RenderErrorPage(uitemplates.ErrorPageData{
		Title:     htmlErrorTitle(status),
		Message:   message,
		Brand:     "慧云快投",
		Status:    status,
		RequestID: requestID,
	})
	if renderErr != nil {
		logger.Errorf("渲染错误页失败: %v", renderErr)
		c.String(http.StatusInternalServerError, "请求失败")
		c.Abort()
		return
	}
	c.Data(status, "text/html; charset=utf-8", page)
	c.Abort()
}

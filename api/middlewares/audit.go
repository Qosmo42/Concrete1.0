package middlewares

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/SHXZ-OSS/Cast/logger"
	authsvc "github.com/SHXZ-OSS/Cast/services/auth"
	"github.com/SHXZ-OSS/Cast/utils"
)

const (
	auditBodyCacheKey = "audit_body_cache"
	auditMaxBodySize  = 1 * 1024 * 1024
)

type auditResponseWriter struct {
	gin.ResponseWriter

	body *bytes.Buffer
}

func (w *auditResponseWriter) Write(b []byte) (int, error) {
	w.body.Write(b)
	return w.ResponseWriter.Write(b)
}

// Unwrap 透传底层 ResponseWriter，确保 [http.ResponseController] 正常工作
func (w *auditResponseWriter) Unwrap() http.ResponseWriter {
	return w.ResponseWriter
}

func shouldCaptureAuditBody(c *gin.Context) bool {
	method := c.Request.Method
	if method != http.MethodPost && method != http.MethodPut && method != http.MethodPatch {
		return false
	}
	if strings.HasPrefix(strings.ToLower(c.GetHeader("Content-Type")), "multipart/form-data") {
		return false
	}
	return c.Request.URL.Path != "/api/admin/android/upload"
}

func shouldCaptureAuditResponse(path string) bool {
	return !strings.HasPrefix(path, "/api/ws/") && path != "/api/app/android/download"
}

// AuditMiddleware 记录 API 请求的审计日志
func AuditMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.Method == http.MethodGet && c.Request.URL.Path == "/api/admin/status" {
			c.Next()
			return
		}
		started := time.Now()
		entry := &logger.AuditEntry{
			Method:    c.Request.Method,
			Path:      c.Request.URL.Path,
			Host:      c.Request.Host,
			RequestID: utils.ID(),
			IPAddress: c.ClientIP(),
			UserAgent: c.Request.UserAgent(),
		}
		c.Header("X-Request-ID", entry.RequestID)

		if shouldCaptureAuditBody(c) && c.Request.Body != nil {
			bodyBytes, err := io.ReadAll(io.LimitReader(c.Request.Body, auditMaxBodySize+1))
			if err == nil {
				if int64(len(bodyBytes)) > auditMaxBodySize {
					utils.RespondError(c, utils.NewError(http.StatusRequestEntityTooLarge, "请求体过大"))
					c.Abort()
					finishAudit(c, entry, started)
					return
				}
				c.Request.Body = io.NopCloser(bytes.NewBuffer(bodyBytes))
				c.Set(auditBodyCacheKey, string(bodyBytes))
			}
		}

		var writer *auditResponseWriter
		if shouldCaptureAuditResponse(c.Request.URL.Path) {
			writer = &auditResponseWriter{
				ResponseWriter: c.Writer,
				body:           &bytes.Buffer{},
			}
			c.Writer = writer
		}

		c.Next()

		status := c.Writer.Status()
		statusFromKey := false
		if code, ok := c.Get(utils.ResponseStatusKey); ok {
			if value, ok := code.(int); ok {
				status = value
				statusFromKey = true
			}
		}

		detailMap := make(map[string]any)
		var respData map[string]any
		if !statusFromKey && writer != nil {
			if err := json.Unmarshal(writer.body.Bytes(), &respData); err == nil {
				if code, ok := respData["code"].(float64); ok {
					status = int(code)
				}
			}
		}
		entry.Status = status

		isSuccess := status == 0 || status == http.StatusOK ||
			status == http.StatusSwitchingProtocols ||
			status == http.StatusNoContent ||
			status == http.StatusNotModified
		if !isSuccess {
			if respData == nil && statusFromKey && writer != nil {
				if err := json.Unmarshal(writer.body.Bytes(), &respData); err != nil {
					respData = nil
				}
			}
			if respData != nil {
				detailMap["response"] = respData
			}
		}

		if c.Request.URL.RawQuery != "" {
			detailMap["query"] = c.Request.URL.RawQuery
		}

		if cachedBody, exists := c.Get(auditBodyCacheKey); exists {
			if bodyStr, ok := cachedBody.(string); ok && bodyStr != "" {
				var bodyJSON any
				if err := json.Unmarshal([]byte(bodyStr), &bodyJSON); err == nil {
					detailMap["request_body"] = bodyJSON
				} else {
					detailMap["request_body"] = bodyStr
				}
			}
		}

		if len(detailMap) > 0 {
			entry.Detail = detailMap
		}

		finishAudit(c, entry, started)
	}
}

func finishAudit(c *gin.Context, entry *logger.AuditEntry, started time.Time) {
	if entry.Status == 0 {
		entry.Status = c.Writer.Status()
	}
	if user, ok := GetUserFromContext(c); ok {
		entry.Username = user.Username
	} else if user, err := authsvc.ReadFromRequest(c.Request); err == nil && user != nil {
		entry.Username = user.Username
	}
	entry.DurationMS = time.Since(started).Milliseconds()
	logger.Audit(*entry)
}

package middlewares

import (
	"net/url"
	"path"
	"strings"

	"github.com/gin-gonic/gin"

	"github.com/SHXZ-OSS/Cast/config"
)

const contextKeyBasePath = "effective_base_path"

// NormalizeBasePath 规范化站点子路径
func NormalizeBasePath(raw string) string {
	if raw == "" {
		return ""
	}
	if u, err := url.Parse(raw); err == nil {
		raw = u.Path
	}
	if raw != "" && !strings.HasPrefix(raw, "/") {
		raw = "/" + raw
	}
	cleaned := path.Clean(raw)
	if cleaned == "/" || cleaned == "." {
		return ""
	}
	return cleaned
}

// BasePathMiddleware 注入当前请求的有效子路径
func BasePathMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		raw := config.Get().Server.BasePath
		if header := c.GetHeader("X-Base-Path"); header != "" {
			raw = header
		}
		c.Set(contextKeyBasePath, NormalizeBasePath(raw))
		c.Next()
	}
}

// GetBasePath 获取当前请求的有效子路径
func GetBasePath(c *gin.Context) string {
	if value, ok := c.Get(contextKeyBasePath); ok {
		if bp, ok := value.(string); ok {
			return bp
		}
	}
	return NormalizeBasePath(config.Get().Server.BasePath)
}

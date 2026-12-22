package middlewares

import (
	"github.com/gin-gonic/gin"

	"github.com/SHXZ-OSS/Cast/utils"
)

// SecurityHeaders 添加标准浏览器安全响应头
func SecurityHeaders() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("X-Content-Type-Options", "nosniff")
		c.Header("X-Frame-Options", "SAMEORIGIN")
		c.Header("Referrer-Policy", "strict-origin-when-cross-origin")
		if utils.RequestScheme(c.Request) == "https" {
			c.Header("Strict-Transport-Security", "max-age=15552000")
		}
		c.Next()
	}
}

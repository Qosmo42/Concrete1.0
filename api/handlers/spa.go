package handlers

import (
	"encoding/json"
	"fmt"
	"html"
	"io"
	"io/fs"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	systemhandler "github.com/SHXZ-OSS/Cast/api/handlers/system"
	"github.com/SHXZ-OSS/Cast/api/middlewares"
	"github.com/SHXZ-OSS/Cast/config"
	"github.com/SHXZ-OSS/Cast/logger"
	"github.com/SHXZ-OSS/Cast/utils"
)

// ServeIndexHTML 注入初始配置与会话数据后返回前端入口页
func ServeIndexHTML(staticFS fs.FS) gin.HandlerFunc {
	return func(c *gin.Context) {
		file, err := staticFS.Open("index.html")
		if err != nil {
			utils.RespondError(c, utils.NewError(http.StatusNotFound, "前端页面尚未构建"))
			return
		}
		defer func() {
			if closeErr := file.Close(); closeErr != nil {
				logger.Debugf("关闭 index.html 失败: %v", closeErr)
			}
		}()

		raw, err := io.ReadAll(file)
		if err != nil {
			utils.RespondError(c, utils.NewError(http.StatusInternalServerError, "页面读取失败"))
			return
		}

		cfg := config.Get()
		bp := middlewares.GetBasePath(c)
		htmlContent := string(raw)
		baseHref := html.EscapeString(bp + "/")
		htmlContent = strings.Replace(htmlContent, "<head>", fmt.Sprintf(`<head><base href="%s">`, baseHref), 1)

		user, _ := middlewares.GetUserFromContext(c)
		initialData := gin.H{
			"config": systemhandler.PublicConfigData(cfg, bp),
			"user":   user,
		}
		jsonBytes, err := json.Marshal(initialData)
		if err != nil {
			jsonBytes = []byte("{}")
		}
		scriptTag := fmt.Sprintf(`<script>window.__INITIAL_DATA__=%s;</script>`, jsonBytes)
		htmlContent = strings.Replace(htmlContent, "</head>", scriptTag+"</head>", 1)

		c.Header("Cache-Control", "no-store")
		c.Header("Pragma", "no-cache")
		c.Header("Vary", "Cookie")
		c.Header("Content-Type", "text/html; charset=utf-8")
		c.String(http.StatusOK, htmlContent)
	}
}

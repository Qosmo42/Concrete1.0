package routes

import (
	"io"
	"io/fs"
	"net/http"
	"strings"
	"time"

	"github.com/gin-contrib/gzip"
	"github.com/gin-gonic/gin"

	"github.com/SHXZ-OSS/Cast/api/handlers"
	adminhandler "github.com/SHXZ-OSS/Cast/api/handlers/admin"
	authhandler "github.com/SHXZ-OSS/Cast/api/handlers/auth"
	casthandler "github.com/SHXZ-OSS/Cast/api/handlers/cast"
	systemhandler "github.com/SHXZ-OSS/Cast/api/handlers/system"
	"github.com/SHXZ-OSS/Cast/api/middlewares"
	"github.com/SHXZ-OSS/Cast/config"
	"github.com/SHXZ-OSS/Cast/logger"
	"github.com/SHXZ-OSS/Cast/utils"
)

// SetupRouter 注册 HTTP、WebSocket 与嵌入式前端路由
func SetupRouter(staticFS fs.FS) *gin.Engine {
	if config.IsDebug() {
		gin.SetMode(gin.DebugMode)
	} else {
		gin.SetMode(gin.ReleaseMode)
	}

	gin.DefaultWriter = logger.GinWriter()
	gin.DefaultErrorWriter = logger.GinErrorWriter()

	r := gin.Default()
	if err := r.SetTrustedProxies(config.Get().Server.TrustedProxies); err != nil {
		logger.Warnf("设置 TrustedProxies 失败: %v", err)
		if fallbackErr := r.SetTrustedProxies(nil); fallbackErr != nil {
			logger.Debugf("回退 TrustedProxies 失败: %v", fallbackErr)
		}
	}

	r.Use(middlewares.BasePathMiddleware())
	r.Use(middlewares.SecurityHeaders())
	r.Use(gzip.Gzip(gzip.DefaultCompression, gzip.WithExcludedPathsRegexs([]string{
		"^/api/ws/",
		"^/api/app/android/download$",
	})))

	api := r.Group("/api")
	api.Use(middlewares.AuditMiddleware())

	// 系统接口
	api.GET("/ping", systemhandler.Ping)
	api.GET("/system/info", systemhandler.Info)

	// 认证接口
	if config.IsDebug() {
		api.GET("/login", authhandler.DebugLogin)
	}
	api.GET("/auth/me", middlewares.OptionalAuthMiddleware(), authhandler.CurrentUser)
	api.POST("/auth/logout", authhandler.Logout)
	api.GET("/auth/oidc/login", authhandler.Login)
	api.GET("/auth/oidc/callback", authhandler.Callback)

	// 投屏挑战与房间查询
	api.GET("/cast/challenge", casthandler.IssueChallenge)
	api.GET("/cast/rooms/:code", casthandler.InspectRoom)

	// Android 客户端更新检查与下载
	api.GET("/app/android/latest", adminhandler.GetAndroidRelease)
	api.GET("/app/android/download", adminhandler.DownloadAndroidAPK)
	api.HEAD("/app/android/download", adminhandler.DownloadAndroidAPK)

	// WebSocket 信令
	api.GET("/ws/receive", middlewares.ReceiverAuthMiddleware(), casthandler.ReceiveWS)
	api.GET("/ws/send", casthandler.SendWS)

	// 管理后台接口
	admin := api.Group("/admin", middlewares.AdminAuthMiddleware())
	admin.GET("/status", adminhandler.GetStatus)
	admin.GET("/status/goroutines", adminhandler.GetGoroutineTrace)
	admin.GET("/rooms/:code", adminhandler.GetRoomDetail)
	admin.GET("/android", adminhandler.GetAndroidRelease)
	admin.POST("/android/upload", adminhandler.UploadAndroidAPK)
	admin.GET("/logs/app/dates", adminhandler.GetAppDates)
	admin.GET("/logs/app", adminhandler.GetAppLogs)
	admin.GET("/logs/app/detail", adminhandler.GetAppLogDetail)
	admin.DELETE("/logs/app", adminhandler.DeleteAppLogsByDate)
	admin.GET("/logs/audit/dates", adminhandler.GetAuditDates)
	admin.GET("/logs/audit", adminhandler.GetAuditLogs)
	admin.GET("/logs/audit/detail", adminhandler.GetAuditLogDetail)
	admin.DELETE("/logs/audit", adminhandler.DeleteAuditLogsByDate)

	// 根静态文件
	rootStaticFiles := []string{
		"robots.txt",
		"favicon.svg",
		"favicon-192.png",
		"favicon-512.png",
		"maskable-512.png",
		"apple-touch-icon.png",
		"manifest.webmanifest",
	}
	for _, file := range rootStaticFiles {
		r.GET("/"+file, getStaticFSHandler(staticFS, file))
	}

	// 构建产物静态资源
	if assetsFS, subErr := fs.Sub(staticFS, "assets"); subErr == nil {
		for _, method := range []string{http.MethodGet, http.MethodHead} {
			r.Handle(method, "/assets/*filepath", func(c *gin.Context) {
				c.Header("Cache-Control", "public, max-age=604800, immutable")
				http.StripPrefix("/assets/", http.FileServerFS(noListFS{assetsFS})).ServeHTTP(c.Writer, c.Request)
			})
		}
	}

	// 页面入口
	serveIndex := handlers.ServeIndexHTML(staticFS)
	r.NoRoute(func(c *gin.Context) {
		reqPath := c.Request.URL.Path
		if strings.HasPrefix(reqPath, "/api/") || reqPath == "/api" {
			utils.RespondError(c, utils.NewError(http.StatusNotFound, "接口不存在"))
			return
		}
		trimmed := strings.TrimPrefix(reqPath, "/")
		if strings.Contains(trimmed, ".") && !strings.HasSuffix(trimmed, ".html") {
			utils.RespondError(c, utils.NewError(http.StatusNotFound, "资源不存在"))
			return
		}

		middlewares.OptionalAuthMiddleware()(c)
		serveIndex(c)
	})

	return r
}

type noListFS struct{ fs.FS }

func (n noListFS) Open(name string) (fs.File, error) {
	f, err := n.FS.Open(name)
	if err != nil {
		return nil, err
	}
	if stat, err := f.Stat(); err == nil && stat.IsDir() {
		if closeErr := f.Close(); closeErr != nil {
			logger.Debugf("关闭静态目录失败: %v", closeErr)
		}
		return nil, fs.ErrPermission
	}
	return f, nil
}

func getStaticFSHandler(staticFS fs.FS, path string) gin.HandlerFunc {
	return func(c *gin.Context) {
		content, err := staticFS.Open(path)
		if err != nil {
			utils.RespondError(c, utils.NewError(http.StatusNotFound, "资源不存在"))
			return
		}
		defer func() {
			if closeErr := content.Close(); closeErr != nil {
				logger.Debugf("关闭静态文件失败: %v", closeErr)
			}
		}()

		if strings.HasSuffix(path, ".webmanifest") {
			c.Header("Content-Type", "application/manifest+json")
			c.Header("Cache-Control", "no-cache")
		} else {
			c.Header("Cache-Control", "public, max-age=86400")
		}
		if seeker, ok := content.(io.ReadSeeker); ok {
			http.ServeContent(c.Writer, c.Request, path, time.Time{}, seeker)
			return
		}
		utils.RespondError(c, utils.NewError(http.StatusInternalServerError, "静态资源读取失败"))
	}
}

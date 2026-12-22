package system

import (
	"github.com/gin-gonic/gin"

	"github.com/SHXZ-OSS/Cast/api/middlewares"
	"github.com/SHXZ-OSS/Cast/config"
	"github.com/SHXZ-OSS/Cast/services/apk"
	challengesvc "github.com/SHXZ-OSS/Cast/services/challenge"
	"github.com/SHXZ-OSS/Cast/utils"
)

// PublicConfigData 构造前端所需的站点公开信息
func PublicConfigData(cfg *config.Config, basePath string) gin.H {
	return gin.H{
		"base_path":         basePath,
		"auth_enabled":      cfg.Auth.Enabled,
		"challenge_enabled": challengesvc.Enabled(),
		"android_available": apk.CurrentRelease(basePath).Available,
	}
}

// Ping 健康检查
func Ping(c *gin.Context) {
	utils.RespondOK(c, gin.H{"status": "ok"})
}

// Info 返回站点公开配置
func Info(c *gin.Context) {
	cfg := config.Get()
	bp := middlewares.GetBasePath(c)
	utils.RespondOK(c, PublicConfigData(cfg, bp))
}

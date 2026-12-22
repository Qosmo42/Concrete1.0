package auth

import (
	"crypto/subtle"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/SHXZ-OSS/Cast/api/middlewares"
	"github.com/SHXZ-OSS/Cast/config"
	authsvc "github.com/SHXZ-OSS/Cast/services/auth"
	oidcsvc "github.com/SHXZ-OSS/Cast/services/oidc"
	"github.com/SHXZ-OSS/Cast/types"
	"github.com/SHXZ-OSS/Cast/utils"
)

// DebugLogin 调试登录入口，需提供主密钥与用户名
func DebugLogin(c *gin.Context) {
	credential := c.Query("secret")
	if credential == "" {
		credential = strings.TrimPrefix(c.GetHeader("Authorization"), "Bearer ")
	}
	username := strings.TrimSpace(c.Query("username"))
	if credential == "" || username == "" {
		utils.RespondError(c, utils.NewError(http.StatusBadRequest, "缺少 secret 或 username 参数"))
		return
	}
	if subtle.ConstantTimeCompare([]byte(credential), []byte(config.Get().Security.MasterKey)) != 1 {
		utils.RespondError(c, utils.NewError(http.StatusUnauthorized, "密钥无效"))
		return
	}

	cfg := config.Get().Auth
	role := strings.TrimSpace(c.Query("role"))
	if role == "" {
		if len(cfg.AllowedRoles) > 0 {
			role = cfg.AllowedRoles[0]
		} else {
			role = "teacher"
		}
	}
	roles := []string{role}
	isAdmin := oidcsvc.IsAdminRole(roles, cfg.AdminRoles)
	if !oidcsvc.IsRoleAllowed(roles, cfg.AllowedRoles) && !isAdmin {
		utils.RespondError(c, utils.NewError(http.StatusForbidden, "当前角色不在允许登录的角色范围内"))
		return
	}

	displayName := strings.TrimSpace(c.Query("name"))
	if displayName == "" {
		displayName = username
	}
	ttl := time.Duration(cfg.SessionTTLHours) * time.Hour
	user := types.SessionUser{
		Sub:         "debug:" + username,
		Username:    username,
		DisplayName: displayName,
		Roles:       roles,
		IsAdmin:     isAdmin,
		ExpiresAt:   time.Now().Add(ttl).Unix(),
	}
	if err := authsvc.WriteCookie(c, user); err != nil {
		utils.RespondError(c, utils.NewError(http.StatusInternalServerError, "创建会话失败："+err.Error()))
		return
	}

	next := utils.LocalPath(c.Query("next"))
	if next == "" {
		next = "/receive"
	}
	c.Header("Cache-Control", "no-store")
	c.Header("Referrer-Policy", "no-referrer")
	c.Redirect(http.StatusFound, middlewares.GetBasePath(c)+next)
}

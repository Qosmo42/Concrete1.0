package middlewares

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/SHXZ-OSS/Cast/config"
	authsvc "github.com/SHXZ-OSS/Cast/services/auth"
	oidcsvc "github.com/SHXZ-OSS/Cast/services/oidc"
	"github.com/SHXZ-OSS/Cast/types"
	"github.com/SHXZ-OSS/Cast/utils"
)

const contextKeyUser = "session_user"

func defaultReceiverUser() *types.SessionUser {
	return &types.SessionUser{
		Sub:         "receiver",
		Username:    "receiver",
		DisplayName: "接收端",
		Roles:       []string{},
		IsAdmin:     true,
	}
}

// OptionalAuthMiddleware 解析会话 Cookie 并将有效用户写入上下文
func OptionalAuthMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		cfg := config.Get().Auth
		if !cfg.Enabled {
			c.Set(contextKeyUser, defaultReceiverUser())
			c.Next()
			return
		}
		if user, err := authsvc.ReadFromRequest(c.Request); err == nil {
			isAdmin := oidcsvc.IsAdminRole(user.Roles, cfg.AdminRoles)
			if oidcsvc.IsRoleAllowed(user.Roles, cfg.AllowedRoles) || isAdmin {
				user.IsAdmin = isAdmin
				c.Set(contextKeyUser, user)
			}
		}
		c.Next()
	}
}

// ReceiverAuthMiddleware 校验接收端登录态与角色白名单
func ReceiverAuthMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		cfg := config.Get().Auth
		if !cfg.Enabled {
			c.Set(contextKeyUser, defaultReceiverUser())
			c.Next()
			return
		}

		user, err := authsvc.ReadFromRequest(c.Request)
		if err != nil {
			utils.RespondError(c, utils.NewError(http.StatusUnauthorized, "请先通过统一身份认证登录"))
			return
		}
		isAdmin := oidcsvc.IsAdminRole(user.Roles, cfg.AdminRoles)
		if !oidcsvc.IsRoleAllowed(user.Roles, cfg.AllowedRoles) && !isAdmin {
			utils.RespondError(c, utils.NewError(http.StatusForbidden, "当前账号角色无权作为投屏接收端"))
			return
		}
		user.IsAdmin = isAdmin
		c.Set(contextKeyUser, user)
		c.Next()
	}
}

// AdminAuthMiddleware 校验管理后台登录态与管理员角色
func AdminAuthMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		cfg := config.Get().Auth
		if !cfg.Enabled {
			c.Set(contextKeyUser, defaultReceiverUser())
			c.Next()
			return
		}

		user, err := authsvc.ReadFromRequest(c.Request)
		if err != nil {
			utils.RespondError(c, utils.NewError(http.StatusUnauthorized, "请先通过统一身份认证登录"))
			return
		}
		if !oidcsvc.IsAdminRole(user.Roles, cfg.AdminRoles) {
			utils.RespondError(c, utils.NewError(http.StatusForbidden, "当前账号无权访问管理后台"))
			return
		}
		user.IsAdmin = true
		c.Set(contextKeyUser, user)
		c.Next()
	}
}

// GetUserFromContext 从上下文读取当前登录用户
func GetUserFromContext(c *gin.Context) (*types.SessionUser, bool) {
	value, ok := c.Get(contextKeyUser)
	if !ok {
		return nil, false
	}
	user, ok := value.(*types.SessionUser)
	return user, ok && user != nil
}

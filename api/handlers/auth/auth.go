package auth

import (
	"github.com/gin-gonic/gin"

	"github.com/SHXZ-OSS/Cast/api/middlewares"
	authsvc "github.com/SHXZ-OSS/Cast/services/auth"
	"github.com/SHXZ-OSS/Cast/utils"
)

// CurrentUser 返回当前已认证用户
func CurrentUser(c *gin.Context) {
	user, _ := middlewares.GetUserFromContext(c)
	utils.RespondOK(c, user)
}

// Logout 清除当前登录会话
func Logout(c *gin.Context) {
	authsvc.ClearCookie(c)
	utils.RespondSuccess(c, "已退出登录")
}

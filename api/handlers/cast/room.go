package cast

import (
	"github.com/gin-gonic/gin"

	castsvc "github.com/SHXZ-OSS/Cast/services/cast"
	"github.com/SHXZ-OSS/Cast/utils"
)

// InspectRoom 查询投屏码对应的接收端状态
func InspectRoom(c *gin.Context) {
	payload := c.GetHeader("X-Cast-Challenge")
	if payload == "" {
		payload = c.Query("challenge")
	}
	summary, err := castsvc.Global.InspectRoom(c.Param("code"), payload)
	if err != nil {
		utils.RespondError(c, err)
		return
	}
	utils.RespondOK(c, summary)
}

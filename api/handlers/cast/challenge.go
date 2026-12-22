package cast

import (
	"net/http"

	"github.com/gin-gonic/gin"

	challengesvc "github.com/SHXZ-OSS/Cast/services/challenge"
	"github.com/SHXZ-OSS/Cast/utils"
)

// IssueChallenge 下发标准 ALTCHA v2 挑战 JSON
func IssueChallenge(c *gin.Context) {
	challenge, err := challengesvc.Issue()
	if err != nil {
		utils.RespondError(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(http.StatusOK, challenge)
}

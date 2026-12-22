package admin

import (
	"fmt"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/SHXZ-OSS/Cast/logger"
	"github.com/SHXZ-OSS/Cast/utils"
)

type getAuditLogsRequest struct {
	utils.PaginationQuery

	Date      time.Time `form:"date"       time_format:"2006-01-02"`
	Username  string    `form:"username"`
	Status    int       `form:"status"                              binding:"omitempty,gte=0"`
	Method    string    `form:"method"`
	Path      string    `form:"path"`
	IPAddress string    `form:"ip_address"`
	RequestID string    `form:"request_id"`
}

type getAuditLogDetailRequest struct {
	Date      string `form:"date"       binding:"required"`
	RequestID string `form:"request_id"`
	Timestamp string `form:"timestamp"`
}

// GetAuditDates 获取所有有审计日志的日期列表
func GetAuditDates(c *gin.Context) {
	dates, err := logger.ListAuditDates()
	if err != nil {
		utils.RespondError(c, utils.NewError(http.StatusInternalServerError, err.Error()))
		return
	}
	utils.RespondOK(c, dates)
}

// GetAuditLogs 分页获取指定日期的审计日志
func GetAuditLogs(c *gin.Context) {
	var req getAuditLogsRequest
	if err := c.ShouldBindQuery(&req); err != nil {
		utils.RespondError(c, utils.NewError(http.StatusBadRequest, "请求参数无效"))
		return
	}
	req.Normalize(50)
	if req.Date.IsZero() {
		req.Date = time.Now()
	}

	logs, total, err := logger.ReadAuditLogs(
		req.Date.Format("2006-01-02"),
		logger.AuditFilter{
			Username:  req.Username,
			Method:    req.Method,
			Path:      req.Path,
			RequestID: req.RequestID,
			Status:    req.Status,
			IPAddress: req.IPAddress,
		},
		req.Page,
		req.PageSize,
	)
	if err != nil {
		utils.RespondError(c, utils.NewError(http.StatusInternalServerError, err.Error()))
		return
	}
	for i := range logs {
		logs[i].Detail = nil
	}
	utils.RespondPaginated(c, logs, total, req.Page, req.PageSize)
}

// GetAuditLogDetail 获取单条审计日志完整详情
func GetAuditLogDetail(c *gin.Context) {
	var req getAuditLogDetailRequest
	if err := c.ShouldBindQuery(&req); err != nil {
		utils.RespondError(c, utils.NewError(http.StatusBadRequest, "请求参数无效"))
		return
	}
	entry, err := logger.ReadAuditEntry(req.Date, req.RequestID, req.Timestamp)
	if err != nil {
		utils.RespondError(c, utils.NewError(http.StatusNotFound, err.Error()))
		return
	}
	utils.RespondOK(c, entry)
}

// DeleteAuditLogsByDate 删除指定日期之前的审计日志
func DeleteAuditLogsByDate(c *gin.Context) {
	var req deleteLogsByDateRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.RespondError(c, utils.NewError(http.StatusBadRequest, "请求参数无效"))
		return
	}
	if _, err := time.Parse("2006-01-02", req.BeforeDate); err != nil {
		utils.RespondError(c, utils.NewError(http.StatusBadRequest, "日期格式无效，请使用 YYYY-MM-DD"))
		return
	}
	deleted, err := logger.DeleteAuditLogsBefore(req.BeforeDate)
	if err != nil {
		utils.RespondError(c, utils.NewError(http.StatusInternalServerError, err.Error()))
		return
	}
	utils.RespondSuccess(c, fmt.Sprintf("已删除 %d 个日志文件", deleted))
}

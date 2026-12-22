package admin

import (
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/SHXZ-OSS/Cast/logger"
	"github.com/SHXZ-OSS/Cast/utils"
)

type getAppLogsRequest struct {
	utils.PaginationQuery

	Date  time.Time `form:"date"  time_format:"2006-01-02"`
	Level string    `form:"level"`
	Msg   string    `form:"msg"`
}

type appLogSummary struct {
	TS     string `json:"ts"`
	Level  string `json:"level"`
	Caller string `json:"caller"`
	Msg    string `json:"msg"`
}

type getAppLogDetailRequest struct {
	Date   string `form:"date"   binding:"required"`
	TS     string `form:"ts"     binding:"required"`
	Caller string `form:"caller"`
}

type deleteLogsByDateRequest struct {
	BeforeDate string `json:"before_date" binding:"required"`
}

// GetAppDates 获取所有有应用日志的日期列表
func GetAppDates(c *gin.Context) {
	dates, err := logger.ListAppDates()
	if err != nil {
		utils.RespondError(c, utils.NewError(http.StatusInternalServerError, err.Error()))
		return
	}
	utils.RespondOK(c, dates)
}

// GetAppLogs 分页获取指定日期的应用日志
func GetAppLogs(c *gin.Context) {
	var req getAppLogsRequest
	if err := c.ShouldBindQuery(&req); err != nil {
		utils.RespondError(c, utils.NewError(http.StatusBadRequest, "请求参数无效"))
		return
	}
	req.Normalize(50)
	if req.Date.IsZero() {
		req.Date = time.Now()
	}

	rawLogs, total, err := logger.ReadAppLogs(
		req.Date.Format("2006-01-02"), req.Level, req.Msg, req.Page, req.PageSize,
	)
	if err != nil {
		utils.RespondError(c, utils.NewError(http.StatusInternalServerError, err.Error()))
		return
	}

	items := make([]appLogSummary, 0, len(rawLogs))
	for _, raw := range rawLogs {
		var entry appLogSummary
		if err := json.Unmarshal(raw, &entry); err != nil {
			continue
		}
		items = append(items, entry)
	}
	utils.RespondPaginated(c, items, total, req.Page, req.PageSize)
}

// GetAppLogDetail 获取单条应用日志完整详情
func GetAppLogDetail(c *gin.Context) {
	var req getAppLogDetailRequest
	if err := c.ShouldBindQuery(&req); err != nil {
		utils.RespondError(c, utils.NewError(http.StatusBadRequest, "请求参数无效"))
		return
	}
	entry, err := logger.ReadAppLogEntry(req.Date, req.TS, req.Caller)
	if err != nil {
		utils.RespondError(c, utils.NewError(http.StatusNotFound, err.Error()))
		return
	}
	utils.RespondOK(c, entry)
}

// DeleteAppLogsByDate 删除指定日期之前的应用日志
func DeleteAppLogsByDate(c *gin.Context) {
	var req deleteLogsByDateRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		utils.RespondError(c, utils.NewError(http.StatusBadRequest, "请求参数无效"))
		return
	}
	if _, err := time.Parse("2006-01-02", req.BeforeDate); err != nil {
		utils.RespondError(c, utils.NewError(http.StatusBadRequest, "日期格式无效，请使用 YYYY-MM-DD"))
		return
	}
	deleted, err := logger.DeleteAppLogsBefore(req.BeforeDate)
	if err != nil {
		utils.RespondError(c, utils.NewError(http.StatusInternalServerError, err.Error()))
		return
	}
	utils.RespondSuccess(c, fmt.Sprintf("已删除 %d 个日志文件", deleted))
}

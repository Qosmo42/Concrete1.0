package utils

import "github.com/gin-gonic/gin"

// PaginationQuery 通用分页查询参数
type PaginationQuery struct {
	Page     int `form:"page"      binding:"omitempty,gte=1"`
	PageSize int `form:"page_size" binding:"omitempty,gte=1,lte=200"`
}

// Normalize 填充默认分页值
func (q *PaginationQuery) Normalize(defaultSize int) {
	if q.Page <= 0 {
		q.Page = 1
	}
	if q.PageSize <= 0 {
		q.PageSize = defaultSize
	}
}

// PaginatedData 统一分页数据结构
type PaginatedData struct {
	Items    any `json:"items"`
	Total    int `json:"total"`
	Page     int `json:"page"`
	PageSize int `json:"page_size"`
}

// RespondPaginated 返回分页响应
func RespondPaginated(c *gin.Context, items any, total, page, pageSize int) {
	RespondOK(c, PaginatedData{
		Items:    normalizeNilSlice(items),
		Total:    total,
		Page:     page,
		PageSize: pageSize,
	})
}

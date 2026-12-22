package admin

import (
	"fmt"
	"net/http"
	"os"
	"strings"

	"github.com/gin-gonic/gin"

	"github.com/SHXZ-OSS/Cast/api/middlewares"
	"github.com/SHXZ-OSS/Cast/logger"
	"github.com/SHXZ-OSS/Cast/services/apk"
	"github.com/SHXZ-OSS/Cast/utils"
)

// GetAndroidRelease 返回当前 Android 客户端发布信息（管理后台与公开检查共用结构）
func GetAndroidRelease(c *gin.Context) {
	info := apk.CurrentRelease(middlewares.GetBasePath(c))
	utils.RespondOK(c, info)
}

// UploadAndroidAPK 接收上传的 APK，校验 AXML 后覆盖保存并更新配置版本
func UploadAndroidAPK(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, apk.MaxAPKSize+4*1024*1024)
	mr, err := c.Request.MultipartReader()
	if err != nil {
		utils.RespondError(c, utils.NewError(http.StatusBadRequest, "请使用 multipart/form-data 上传 APK 文件"))
		return
	}

	for {
		part, partErr := mr.NextPart()
		if partErr != nil {
			utils.RespondError(c, utils.NewError(http.StatusBadRequest, "未找到 APK 文件字段 (file)"))
			return
		}
		if part.FormName() != "file" {
			if closeErr := part.Close(); closeErr != nil {
				logger.Debugf("关闭非文件表单段失败: %v", closeErr)
			}
			continue
		}
		info, saveErr := apk.SaveUploaded(part, middlewares.GetBasePath(c))
		if closeErr := part.Close(); closeErr != nil {
			logger.Debugf("关闭上传文件表单段失败: %v", closeErr)
		}
		if saveErr != nil {
			utils.RespondError(c, saveErr)
			return
		}
		utils.RespondOK(c, info)
		return
	}
}

// DownloadAndroidAPK 流式下发当前发布的 Android 安装包
func DownloadAndroidAPK(c *gin.Context) {
	info := apk.CurrentRelease(middlewares.GetBasePath(c))
	if !info.Available {
		utils.RespondError(c, utils.NewError(http.StatusNotFound, "尚未上传 Android 安装包"))
		return
	}

	file, err := os.Open(apk.FilePath())
	if err != nil {
		utils.RespondError(c, utils.NewError(http.StatusNotFound, "安装包不存在"))
		return
	}
	defer func() {
		if closeErr := file.Close(); closeErr != nil {
			logger.Debugf("关闭 APK 文件失败: %v", closeErr)
		}
	}()

	stat, err := file.Stat()
	if err != nil {
		utils.RespondError(c, utils.NewError(http.StatusInternalServerError, "读取安装包信息失败"))
		return
	}

	safeVersion := strings.Map(func(r rune) rune {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') ||
			r == '.' || r == '-' || r == '_' {
			return r
		}
		return '-'
	}, info.VersionName)
	filename := "cast.apk"
	if safeVersion != "" {
		filename = fmt.Sprintf("cast-%s.apk", safeVersion)
	}

	c.Header("Content-Type", "application/vnd.android.package-archive")
	c.Header("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, filename))
	c.Header("Cache-Control", "no-cache")
	http.ServeContent(c.Writer, c.Request, filename, stat.ModTime(), file)
}

package apk

import (
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/SHXZ-OSS/Cast/config"
	"github.com/SHXZ-OSS/Cast/logger"
	"github.com/SHXZ-OSS/Cast/utils"
)

const (
	// MaxAPKSize 允许上传的最大 APK 文件大小（200 MB）
	MaxAPKSize = 200 * 1024 * 1024
)

// ReleaseInfo Android 客户端当前发布信息
type ReleaseInfo struct {
	Available   bool   `json:"available"`
	PackageName string `json:"package_name"`
	VersionCode int    `json:"version_code"`
	VersionName string `json:"version_name"`
	Size        int64  `json:"size"`
	UpdatedAt   string `json:"updated_at"`
	DownloadURL string `json:"download_url"`
}

var storeMu sync.Mutex

// FilePath 返回当前 APK 覆盖存储路径
func FilePath() string {
	return filepath.Join(config.Get().Server.DataPath, "updates", "cast.apk")
}

// CurrentRelease 返回当前可用的 Android 客户端发布信息
func CurrentRelease(basePath string) ReleaseInfo {
	cfg := config.Get().Android
	info := ReleaseInfo{
		PackageName: cfg.PackageName,
		VersionCode: cfg.VersionCode,
		VersionName: cfg.VersionName,
		DownloadURL: basePath + "/api/app/android/download",
	}

	stat, err := os.Stat(FilePath())
	if err != nil || stat.IsDir() || stat.Size() <= 0 || cfg.VersionCode <= 0 {
		return info
	}

	info.Available = true
	info.Size = stat.Size()
	info.UpdatedAt = stat.ModTime().Format(time.RFC3339)
	return info
}

// SaveUploaded 校验并覆盖保存新上传的 APK，同步更新配置中的版本号与版本名
func SaveUploaded(reader io.Reader, basePath string) (ReleaseInfo, error) {
	storeMu.Lock()
	defer storeMu.Unlock()

	apkPath := FilePath()
	dir := filepath.Dir(apkPath)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return ReleaseInfo{}, utils.NewError(http.StatusInternalServerError, "创建更新目录失败："+err.Error())
	}

	tmpFile, err := os.CreateTemp(dir, "cast-upload-*.apk.tmp")
	if err != nil {
		return ReleaseInfo{}, utils.NewError(http.StatusInternalServerError, "创建临时文件失败："+err.Error())
	}
	tmpPath := tmpFile.Name()
	cleanupTmp := true
	defer func() {
		if cleanupTmp {
			if rmErr := os.Remove(tmpPath); rmErr != nil && !os.IsNotExist(rmErr) {
				logger.Debugf("清理临时 APK 文件失败: %v", rmErr)
			}
		}
	}()

	written, copyErr := io.Copy(tmpFile, io.LimitReader(reader, MaxAPKSize+1))
	closeErr := tmpFile.Close()
	if copyErr != nil {
		return ReleaseInfo{}, utils.NewError(http.StatusBadRequest, "读取上传文件失败："+copyErr.Error())
	}
	if closeErr != nil {
		return ReleaseInfo{}, utils.NewError(http.StatusInternalServerError, "写入临时文件失败："+closeErr.Error())
	}
	if written <= 0 {
		return ReleaseInfo{}, utils.NewError(http.StatusBadRequest, "上传的 APK 文件为空")
	}
	if written > MaxAPKSize {
		return ReleaseInfo{}, utils.NewError(http.StatusRequestEntityTooLarge, "APK 文件超过 200 MB 上限")
	}

	manifest, err := ParseFile(tmpPath)
	if err != nil {
		return ReleaseInfo{}, utils.NewError(http.StatusBadRequest, err.Error())
	}

	cfg := config.Get().Android
	if manifest.PackageName != cfg.PackageName {
		return ReleaseInfo{}, utils.NewError(
			http.StatusBadRequest,
			fmt.Sprintf("包名不匹配：APK 为 %s，要求为 %s", manifest.PackageName, cfg.PackageName),
		)
	}
	if cfg.VersionCode > 0 && manifest.VersionCode < cfg.VersionCode {
		return ReleaseInfo{}, utils.NewError(
			http.StatusBadRequest,
			fmt.Sprintf("版本号不能低于当前版本：APK 为 %d，当前为 %d", manifest.VersionCode, cfg.VersionCode),
		)
	}

	if err := os.Chmod(tmpPath, 0o644); err != nil {
		logger.Debugf("设置 APK 权限失败: %v", err)
	}
	if err := os.Rename(tmpPath, apkPath); err != nil {
		return ReleaseInfo{}, utils.NewError(http.StatusInternalServerError, "保存 APK 失败："+err.Error())
	}
	cleanupTmp = false

	if err := config.UpdateAndroidVersion(manifest.VersionCode, manifest.VersionName); err != nil {
		return ReleaseInfo{}, utils.NewError(http.StatusInternalServerError, "更新版本配置失败："+err.Error())
	}

	logger.Infof(
		"已更新 Android 安装包: package=%s version=%s (%d) size=%d",
		manifest.PackageName, manifest.VersionName, manifest.VersionCode, written,
	)
	return CurrentRelease(basePath), nil
}

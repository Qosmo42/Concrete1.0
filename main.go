package main

import (
	"context"
	"embed"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"syscall"
	"time"

	"github.com/SHXZ-OSS/Cast/api/routes"
	"github.com/SHXZ-OSS/Cast/config"
	"github.com/SHXZ-OSS/Cast/logger"
	castsvc "github.com/SHXZ-OSS/Cast/services/cast"
	challengesvc "github.com/SHXZ-OSS/Cast/services/challenge"
	"github.com/SHXZ-OSS/Cast/services/rtc"
	"github.com/SHXZ-OSS/Cast/utils"
)

//go:embed all:web/dist
var embeddedWeb embed.FS

func main() {
	configFile := flag.String("config", "config.json", "配置文件路径 Path to config file")
	debugMode := flag.Bool("debug", false, "启用调试模式 Enable debug mode")
	flag.Parse()

	if err := config.Load(*configFile); err != nil {
		fmt.Fprintf(os.Stderr, "加载配置失败: %v\n", err)
		os.Exit(1)
	}
	config.SetDebug(*debugMode)

	cfg := config.Get()
	logLevel := "info"
	if *debugMode {
		logLevel = "debug"
	}
	if err := logger.Initialize(&logger.Config{
		Dir:          filepath.Join(cfg.Server.DataPath, "logs"),
		AlsoToStdout: *debugMode,
		Level:        logLevel,
	}); err != nil {
		fmt.Fprintf(os.Stderr, "初始化应用日志失败: %v\n", err)
		os.Exit(1)
	}
	defer func() {
		if err := logger.Close(); err != nil {
			fmt.Fprintf(os.Stderr, "关闭应用日志失败: %v\n", err)
		}
	}()

	if err := logger.InitializeAudit(&logger.AuditConfig{
		Dir: filepath.Join(cfg.Server.DataPath, "audit"),
	}); err != nil {
		logger.Fatalf("初始化审计日志失败: %v", err)
	}
	defer func() {
		if err := logger.CloseAudit(); err != nil {
			fmt.Fprintf(os.Stderr, "关闭审计日志失败: %v\n", err)
		}
	}()

	if err := utils.InitializeVault(cfg.Security.MasterKey); err != nil {
		logger.Fatalf("初始化加密器失败: %v", err)
	}

	staticFS, err := fs.Sub(embeddedWeb, "web/dist")
	if err != nil {
		logger.Fatalf("嵌入式前端资源目录无效: %v", err)
	}

	router := routes.SetupRouter(staticFS)

	signalCtx, stopSignal := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stopSignal()

	// 定时清理已过期的验证挑战记录
	go func() {
		defer logger.RecoverPanic("Challenge Cleanup")
		ticker := time.NewTicker(3 * time.Minute)
		defer ticker.Stop()
		for {
			select {
			case <-ticker.C:
				challengesvc.Cleanup()
			case <-signalCtx.Done():
				return
			}
		}
	}()

	addr := net.JoinHostPort(cfg.Server.Host, strconv.Itoa(cfg.Server.Port))
	server := &http.Server{
		Addr:              addr,
		Handler:           router,
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		defer logger.RecoverPanic("HTTP Server")
		mode := "PRODUCTION"
		if config.IsDebug() {
			mode = "DEBUG"
		}
		logger.Infof("慧云快投服务已启动 [%s] addr=%s auth=%v turn=%v",
			mode, addr, cfg.Auth.Enabled, rtc.TURNEnabled())
		if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Fatalf("HTTP 服务启动失败: %v", err)
		}
	}()

	<-signalCtx.Done()
	logger.Infof("正在关闭慧云快投服务...")

	castsvc.Global.CloseAll()

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := server.Shutdown(shutdownCtx); err != nil {
		logger.Errorf("HTTP 服务关闭失败: %v", err)
	}
	logger.Infof("慧云快投服务已退出")
}

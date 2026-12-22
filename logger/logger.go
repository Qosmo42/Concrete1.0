package logger

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime/debug"
	"strings"
	"sync"
	"time"

	"go.uber.org/zap"
	"go.uber.org/zap/zapcore"
)

// Config 应用日志配置
type Config struct {
	Dir          string
	AlsoToStdout bool
	Level        string
}

// DefaultConfig 默认应用日志配置
func DefaultConfig() *Config {
	return &Config{
		Dir:          "./data/logs",
		AlsoToStdout: false,
		Level:        "info",
	}
}

var (
	baseLogger  *zap.Logger
	sugar       *zap.SugaredLogger
	appFile     *os.File
	appDate     string
	appMu       sync.RWMutex
	appBuffered *zapcore.BufferedWriteSyncer
	appLogDir   string
	appConfig   *Config
)

type appDateCheckSyncer struct{}

func (s *appDateCheckSyncer) Write(p []byte) (int, error) {
	d := time.Now().Format("2006-01-02")

	appMu.RLock()
	if d != appDate {
		appMu.RUnlock()
		if err := rotateAppLogFile(); err != nil {
			fmt.Fprintf(os.Stderr, "Failed to rotate app log file: %v\n", err)
		}
		appMu.RLock()
	}
	n, err := appBuffered.Write(p)
	appMu.RUnlock()
	return n, err
}

func (s *appDateCheckSyncer) Sync() error {
	appMu.RLock()
	defer appMu.RUnlock()
	if appBuffered == nil {
		return nil
	}
	return appBuffered.Sync()
}

func rotateAppLogFile() error {
	appMu.Lock()
	defer appMu.Unlock()

	newDate := time.Now().Format("2006-01-02")
	if newDate == appDate && appBuffered != nil {
		return nil
	}

	logPath := filepath.Join(appLogDir, "app_"+newDate+".log")
	file, err := os.OpenFile(logPath, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if err != nil {
		return err
	}

	if appBuffered != nil {
		if err := appBuffered.Sync(); err != nil {
			fmt.Fprintf(os.Stderr, "Failed to sync app log buffer: %v\n", err)
		}
	}
	if appFile != nil {
		if err := appFile.Close(); err != nil {
			fmt.Fprintf(os.Stderr, "Failed to close app log file: %v\n", err)
		}
	}

	appDate = newDate
	appFile = file
	appBuffered = &zapcore.BufferedWriteSyncer{
		WS:            zapcore.AddSync(file),
		Size:          4 * 1024 * 1024,
		FlushInterval: time.Minute,
	}

	var level zapcore.Level
	if err := level.UnmarshalText([]byte(appConfig.Level)); err != nil {
		level = zapcore.InfoLevel
	}

	encoderConfig := zapcore.EncoderConfig{
		TimeKey:        "ts",
		LevelKey:       "level",
		NameKey:        "logger",
		CallerKey:      "caller",
		FunctionKey:    zapcore.OmitKey,
		MessageKey:     "msg",
		StacktraceKey:  "",
		LineEnding:     zapcore.DefaultLineEnding,
		EncodeLevel:    zapcore.CapitalLevelEncoder,
		EncodeTime:     zapcore.ISO8601TimeEncoder,
		EncodeDuration: zapcore.SecondsDurationEncoder,
		EncodeCaller:   zapcore.ShortCallerEncoder,
	}

	cores := []zapcore.Core{
		zapcore.NewCore(
			zapcore.NewJSONEncoder(encoderConfig),
			zapcore.AddSync(&appDateCheckSyncer{}),
			level,
		),
	}

	if appConfig.AlsoToStdout {
		consoleEncoderConfig := encoderConfig
		consoleEncoderConfig.EncodeLevel = zapcore.CapitalColorLevelEncoder
		cores = append(cores, zapcore.NewCore(
			zapcore.NewConsoleEncoder(consoleEncoderConfig),
			zapcore.Lock(os.Stdout),
			level,
		))
	}

	baseLogger = zap.New(
		zapcore.NewTee(cores...),
		zap.AddCaller(),
		zap.AddCallerSkip(1),
	)
	sugar = baseLogger.Sugar()
	return nil
}

// Initialize 初始化按天轮转的应用日志系统
func Initialize(cfg *Config) error {
	if cfg == nil {
		cfg = DefaultConfig()
	}
	appConfig = cfg
	appLogDir = cfg.Dir

	if err := os.MkdirAll(cfg.Dir, 0o755); err != nil {
		return err
	}
	return rotateAppLogFile()
}

// Close 刷盘并关闭应用日志文件
func Close() error {
	appMu.Lock()
	defer appMu.Unlock()

	var lastErr error
	if appBuffered != nil {
		if err := appBuffered.Sync(); err != nil {
			lastErr = err
		}
		appBuffered = nil
	}
	if appFile != nil {
		if err := appFile.Close(); err != nil && lastErr == nil {
			lastErr = err
		}
		appFile = nil
	}
	return lastErr
}

// Debugf 输出调试日志
func Debugf(template string, args ...any) {
	if sugar != nil {
		sugar.Debugf(template, args...)
	}
}

// Infof 输出信息日志
func Infof(template string, args ...any) {
	if sugar != nil {
		sugar.Infof(template, args...)
	}
}

// Warnf 输出告警日志
func Warnf(template string, args ...any) {
	if sugar != nil {
		sugar.Warnf(template, args...)
	}
}

// Errorf 输出错误日志
func Errorf(template string, args ...any) {
	if sugar != nil {
		sugar.Errorf(template, args...)
	}
}

// Fatalf 输出致命日志并退出进程
func Fatalf(template string, args ...any) {
	if sugar != nil {
		sugar.Fatalf(template, args...)
		return
	}
	fmt.Fprintf(os.Stderr, template+"\n", args...)
	os.Exit(1)
}

// RecoverPanic 捕获后台协程 panic 并记录堆栈
func RecoverPanic(name string) {
	if r := recover(); r != nil {
		Errorf("[%s] panic recovered: %v\n%s", name, r, string(debug.Stack()))
	}
}

// GetAppLogDir 获取应用日志目录
func GetAppLogDir() string {
	if appLogDir != "" {
		return appLogDir
	}
	return "./data/logs"
}

// SyncApp 将应用日志缓冲区立即刷盘
func SyncApp() {
	appMu.RLock()
	buf := appBuffered
	appMu.RUnlock()
	if buf != nil {
		if err := buf.Sync(); err != nil {
			fmt.Fprintf(os.Stderr, "Failed to sync app log buffer: %v\n", err)
		}
	}
}

// scanLogWindow 单趟流式扫描 JSON 行日志，返回分页窗口内的原始行（最新在前）
func scanLogWindow(path string, match func(raw []byte) bool, offset, limit int) ([]json.RawMessage, int, error) {
	file, err := os.Open(path)
	if err != nil {
		if os.IsNotExist(err) {
			return []json.RawMessage{}, 0, nil
		}
		return nil, 0, err
	}
	defer func() {
		if closeErr := file.Close(); closeErr != nil {
			fmt.Fprintf(os.Stderr, "Failed to close log file %s: %v\n", path, closeErr)
		}
	}()

	keep := 0
	if limit > 0 {
		keep = offset + limit
	}

	var window []json.RawMessage
	total := 0
	reader := bufio.NewReaderSize(file, 64*1024)
	for {
		line, readErr := reader.ReadBytes('\n')
		line = bytes.TrimRight(line, "\r\n")
		if len(line) > 0 && (match == nil || match(line)) {
			raw := make([]byte, len(line))
			copy(raw, line)
			window = append(window, raw)
			if keep > 0 && len(window) > keep {
				window = window[1:]
			}
			total++
		}
		if readErr != nil {
			if readErr != io.EOF {
				return nil, 0, readErr
			}
			break
		}
	}

	for i, j := 0, len(window)-1; i < j; i, j = i+1, j-1 {
		window[i], window[j] = window[j], window[i]
	}
	if offset > 0 {
		if offset >= len(window) {
			return []json.RawMessage{}, total, nil
		}
		window = window[offset:]
	}
	return window, total, nil
}

// ReadAppLogs 读取指定日期的应用日志（最新在前），支持按级别和消息关键词过滤
func ReadAppLogs(date, level, msg string, page, pageSize int) ([]json.RawMessage, int, error) {
	if date == time.Now().Format("2006-01-02") {
		SyncApp()
	}
	logPath := filepath.Join(GetAppLogDir(), "app_"+date+".log")

	var match func([]byte) bool
	if level != "" || msg != "" {
		levelLower := strings.ToLower(level)
		msgLower := strings.ToLower(msg)
		match = func(raw []byte) bool {
			var entry struct {
				Level string `json:"level"`
				Msg   string `json:"msg"`
			}
			if err := json.Unmarshal(raw, &entry); err != nil {
				return false
			}
			if levelLower != "" && strings.ToLower(entry.Level) != levelLower {
				return false
			}
			if msgLower != "" && !strings.Contains(strings.ToLower(entry.Msg), msgLower) {
				return false
			}
			return true
		}
	}

	offset := 0
	if page > 0 && pageSize > 0 {
		offset = (page - 1) * pageSize
	}
	return scanLogWindow(logPath, match, offset, pageSize)
}

// ReadAppLogEntry 按时间戳与调用位置读取单条应用日志详情
func ReadAppLogEntry(date, ts, caller string) (json.RawMessage, error) {
	if ts == "" {
		return nil, errors.New("缺少日志时间戳")
	}
	if date == time.Now().Format("2006-01-02") {
		SyncApp()
	}
	logPath := filepath.Join(GetAppLogDir(), "app_"+date+".log")
	match := func(raw []byte) bool {
		var entry struct {
			TS     string `json:"ts"`
			Caller string `json:"caller"`
		}
		if err := json.Unmarshal(raw, &entry); err != nil {
			return false
		}
		if entry.TS != ts {
			return false
		}
		if caller != "" && entry.Caller != caller {
			return false
		}
		return true
	}
	window, _, err := scanLogWindow(logPath, match, 0, 1)
	if err != nil {
		return nil, err
	}
	if len(window) == 0 {
		return nil, errors.New("应用日志不存在")
	}
	return window[0], nil
}

// ListAppDates 列出所有有应用日志的日期（倒序）
func ListAppDates() ([]string, error) {
	entries, err := os.ReadDir(GetAppLogDir())
	if err != nil {
		if os.IsNotExist(err) {
			return []string{}, nil
		}
		return nil, err
	}

	dates := make([]string, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		name := entry.Name()
		if len(name) >= 18 && strings.HasPrefix(name, "app_") && strings.HasSuffix(name, ".log") {
			dates = append(dates, name[4:len(name)-4])
		}
	}
	for i, j := 0, len(dates)-1; i < j; i, j = i+1, j-1 {
		dates[i], dates[j] = dates[j], dates[i]
	}
	return dates, nil
}

// DeleteAppLogsBefore 删除指定日期之前的应用日志文件（保留当日文件）
func DeleteAppLogsBefore(beforeDate string) (int, error) {
	dates, err := ListAppDates()
	if err != nil {
		return 0, err
	}
	deleted := 0
	today := time.Now().Format("2006-01-02")
	for _, date := range dates {
		if date < beforeDate && date < today {
			logPath := filepath.Join(GetAppLogDir(), "app_"+date+".log")
			if err := os.Remove(logPath); err != nil && !os.IsNotExist(err) {
				continue
			}
			deleted++
		}
	}
	return deleted, nil
}

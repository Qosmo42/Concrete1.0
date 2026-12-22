package logger

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"go.uber.org/zap"
	"go.uber.org/zap/zapcore"
)

// AuditConfig 审计日志配置
type AuditConfig struct {
	Dir string
}

// DefaultAuditConfig 默认审计日志配置
func DefaultAuditConfig() *AuditConfig {
	return &AuditConfig{
		Dir: "./data/audit",
	}
}

// AuditEntry 审计日志条目
type AuditEntry struct {
	Timestamp  string `json:"timestamp"`
	Username   string `json:"username,omitempty"`
	Method     string `json:"method"`
	Path       string `json:"path"`
	Host       string `json:"host,omitempty"`
	RequestID  string `json:"request_id,omitempty"`
	DurationMS int64  `json:"duration_ms"`
	Status     int    `json:"status"`
	Detail     any    `json:"detail,omitempty"`
	IPAddress  string `json:"ip_address"`
	UserAgent  string `json:"user_agent,omitempty"`
}

var (
	auditLogger   *zap.Logger
	auditFile     *os.File
	auditConfig   *AuditConfig
	auditDate     string
	auditMu       sync.RWMutex
	auditBuffered *zapcore.BufferedWriteSyncer
)

// InitializeAudit 初始化按天轮转的审计日志器
func InitializeAudit(cfg *AuditConfig) error {
	if cfg == nil {
		cfg = DefaultAuditConfig()
	}
	auditConfig = cfg

	if err := os.MkdirAll(cfg.Dir, 0o755); err != nil {
		return err
	}
	return rotateAuditFile()
}

func rotateAuditFile() error {
	auditMu.Lock()
	defer auditMu.Unlock()

	newDate := time.Now().Format("2006-01-02")
	if newDate == auditDate && auditBuffered != nil {
		return nil
	}

	logPath := filepath.Join(auditConfig.Dir, "audit_"+newDate+".jsonl")
	file, err := os.OpenFile(logPath, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if err != nil {
		return err
	}

	if auditBuffered != nil {
		if err := auditBuffered.Sync(); err != nil {
			fmt.Fprintf(os.Stderr, "Failed to sync audit buffer: %v\n", err)
		}
	}
	if auditFile != nil {
		if err := auditFile.Close(); err != nil {
			fmt.Fprintf(os.Stderr, "Failed to close audit file: %v\n", err)
		}
	}

	auditDate = newDate
	auditFile = file
	auditBuffered = &zapcore.BufferedWriteSyncer{
		WS:            zapcore.AddSync(file),
		Size:          4 * 1024 * 1024,
		FlushInterval: time.Minute,
	}

	encoderConfig := zapcore.EncoderConfig{
		TimeKey:        "timestamp",
		LevelKey:       "",
		NameKey:        "",
		CallerKey:      "",
		FunctionKey:    zapcore.OmitKey,
		MessageKey:     "",
		StacktraceKey:  "",
		LineEnding:     zapcore.DefaultLineEnding,
		EncodeTime:     zapcore.RFC3339NanoTimeEncoder,
		EncodeDuration: zapcore.SecondsDurationEncoder,
	}

	core := zapcore.NewCore(
		zapcore.NewJSONEncoder(encoderConfig),
		auditBuffered,
		zapcore.InfoLevel,
	)
	auditLogger = zap.New(core)
	return nil
}

// CloseAudit 刷盘并关闭审计日志文件
func CloseAudit() error {
	auditMu.Lock()
	defer auditMu.Unlock()

	var lastErr error
	if auditBuffered != nil {
		if err := auditBuffered.Sync(); err != nil {
			lastErr = err
		}
		auditBuffered = nil
	}
	if auditLogger != nil {
		if err := auditLogger.Sync(); err != nil && lastErr == nil {
			lastErr = err
		}
		auditLogger = nil
	}
	if auditFile != nil {
		if err := auditFile.Close(); err != nil && lastErr == nil {
			lastErr = err
		}
		auditFile = nil
	}
	return lastErr
}

// Audit 写入一条审计日志
func Audit(entry AuditEntry) {
	d := time.Now().Format("2006-01-02")

	auditMu.RLock()
	if auditLogger == nil {
		auditMu.RUnlock()
		return
	}
	if d != auditDate {
		auditMu.RUnlock()
		if err := rotateAuditFile(); err != nil {
			fmt.Fprintf(os.Stderr, "Failed to rotate audit file: %v\n", err)
		}
		auditMu.RLock()
	}

	fields := []zap.Field{
		zap.String("method", entry.Method),
		zap.String("path", entry.Path),
		zap.String("host", entry.Host),
		zap.Int("status", entry.Status),
		zap.Int64("duration_ms", entry.DurationMS),
		zap.String("ip_address", entry.IPAddress),
	}
	for key, value := range map[string]string{
		"username":   entry.Username,
		"request_id": entry.RequestID,
		"user_agent": entry.UserAgent,
	} {
		if value != "" {
			fields = append(fields, zap.String(key, value))
		}
	}
	if entry.Detail != nil {
		fields = append(fields, zap.Any("detail", entry.Detail))
	}

	auditLogger.Info("", fields...)
	auditMu.RUnlock()
}

// GetAuditDir 获取审计日志目录
func GetAuditDir() string {
	if auditConfig != nil && auditConfig.Dir != "" {
		return auditConfig.Dir
	}
	return "./data/audit"
}

// SyncAudit 将审计日志缓冲区立即刷盘
func SyncAudit() {
	auditMu.RLock()
	buf := auditBuffered
	auditMu.RUnlock()
	if buf != nil {
		if err := buf.Sync(); err != nil {
			fmt.Fprintf(os.Stderr, "Failed to sync audit buffer: %v\n", err)
		}
	}
}

// AuditFilter 审计日志筛选条件
type AuditFilter struct {
	Username  string `json:"username"`
	Method    string `json:"method"`
	Path      string `json:"path"`
	RequestID string `json:"request_id"`
	Status    int    `json:"status"`
	IPAddress string `json:"ip_address"`
}

func (f AuditFilter) matches(entry AuditFilter) bool {
	if f.Username != "" && !strings.Contains(strings.ToLower(entry.Username), strings.ToLower(f.Username)) {
		return false
	}
	if f.Method != "" && !strings.EqualFold(entry.Method, f.Method) {
		return false
	}
	if f.Status > 0 && entry.Status != f.Status {
		return false
	}
	if f.Path != "" && !strings.Contains(strings.ToLower(entry.Path), strings.ToLower(f.Path)) {
		return false
	}
	if f.IPAddress != "" && !strings.Contains(entry.IPAddress, f.IPAddress) {
		return false
	}
	if f.RequestID != "" && !strings.EqualFold(entry.RequestID, f.RequestID) {
		return false
	}
	return true
}

// ReadAuditLogs 读取并筛选指定日期的审计日志（最新在前）
func ReadAuditLogs(date string, filter AuditFilter, page, pageSize int) ([]AuditEntry, int, error) {
	if date == time.Now().Format("2006-01-02") {
		SyncAudit()
	}
	logPath := filepath.Join(GetAuditDir(), "audit_"+date+".jsonl")

	var match func([]byte) bool
	if filter != (AuditFilter{}) {
		match = func(raw []byte) bool {
			var fields AuditFilter
			if err := json.Unmarshal(raw, &fields); err != nil {
				return false
			}
			return filter.matches(fields)
		}
	}

	offset := 0
	if page > 0 && pageSize > 0 {
		offset = (page - 1) * pageSize
	}
	window, total, err := scanLogWindow(logPath, match, offset, pageSize)
	if err != nil {
		return nil, 0, err
	}

	entries := make([]AuditEntry, 0, len(window))
	for _, raw := range window {
		var entry AuditEntry
		if err := json.Unmarshal(raw, &entry); err != nil {
			continue
		}
		entries = append(entries, entry)
	}
	return entries, total, nil
}

// ReadAuditEntry 按请求编号或时间戳读取单条审计日志详情
func ReadAuditEntry(date, requestID, timestamp string) (*AuditEntry, error) {
	if requestID == "" && timestamp == "" {
		return nil, errors.New("缺少日志定位参数")
	}
	if date == time.Now().Format("2006-01-02") {
		SyncAudit()
	}
	logPath := filepath.Join(GetAuditDir(), "audit_"+date+".jsonl")
	match := func(raw []byte) bool {
		var entry AuditEntry
		if err := json.Unmarshal(raw, &entry); err != nil {
			return false
		}
		if requestID != "" {
			return entry.RequestID == requestID
		}
		return entry.Timestamp == timestamp
	}
	window, _, err := scanLogWindow(logPath, match, 0, 1)
	if err != nil {
		return nil, err
	}
	if len(window) == 0 {
		return nil, errors.New("审计日志不存在")
	}
	var entry AuditEntry
	if err := json.Unmarshal(window[0], &entry); err != nil {
		return nil, err
	}
	return &entry, nil
}

// ListAuditDates 列出所有有审计日志的日期（倒序）
func ListAuditDates() ([]string, error) {
	entries, err := os.ReadDir(GetAuditDir())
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
		if len(name) >= 21 && strings.HasPrefix(name, "audit_") && strings.HasSuffix(name, ".jsonl") {
			dates = append(dates, name[6:len(name)-6])
		}
	}
	for i, j := 0, len(dates)-1; i < j; i, j = i+1, j-1 {
		dates[i], dates[j] = dates[j], dates[i]
	}
	return dates, nil
}

// DeleteAuditLogsBefore 删除指定日期之前的审计日志文件（保留当日文件）
func DeleteAuditLogsBefore(beforeDate string) (int, error) {
	dates, err := ListAuditDates()
	if err != nil {
		return 0, err
	}
	deleted := 0
	today := time.Now().Format("2006-01-02")
	for _, date := range dates {
		if date < beforeDate && date < today {
			logPath := filepath.Join(GetAuditDir(), "audit_"+date+".jsonl")
			if err := os.Remove(logPath); err != nil && !os.IsNotExist(err) {
				continue
			}
			deleted++
		}
	}
	return deleted, nil
}

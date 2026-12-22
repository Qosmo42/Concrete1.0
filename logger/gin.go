package logger

import (
	"io"
	"strings"
)

// GinWriter 返回用于 Gin 请求日志的 [io.Writer]
func GinWriter() io.Writer {
	return &ginWriter{}
}

// GinErrorWriter 返回用于 Gin 错误输出的 [io.Writer]
func GinErrorWriter() io.Writer {
	return &ginErrorWriter{}
}

type ginWriter struct{}

func (w *ginWriter) Write(p []byte) (int, error) {
	msg := strings.TrimRight(string(p), "\r\n")
	if msg != "" && sugar != nil {
		sugar.Info(msg)
	}
	return len(p), nil
}

type ginErrorWriter struct{}

func (w *ginErrorWriter) Write(p []byte) (int, error) {
	msg := strings.TrimRight(string(p), "\r\n")
	if msg != "" && sugar != nil {
		sugar.Error(msg)
	}
	return len(p), nil
}

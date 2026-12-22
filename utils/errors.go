package utils

import "net/http"

// Error 业务错误
type Error struct {
	Status  int
	Message string
}

// NewError 创建业务错误
func NewError(status int, message string) *Error {
	return &Error{Status: status, Message: message}
}

// ErrNotFound 资源不存在
var ErrNotFound = &Error{Status: http.StatusNotFound, Message: "资源不存在"}

func (e *Error) Error() string {
	return e.Message
}

// Is 支持按状态码比对错误类别
func (e *Error) Is(target error) bool {
	t, ok := target.(*Error)
	return ok && t.Status == e.Status
}

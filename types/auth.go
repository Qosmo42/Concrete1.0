package types

// SessionUser 当前登录用户的会话信息
type SessionUser struct {
	Sub         string   `json:"sub"`
	Username    string   `json:"username"`
	DisplayName string   `json:"display_name"`
	Roles       []string `json:"roles"`
	IsAdmin     bool     `json:"is_admin"`
	ExpiresAt   int64    `json:"exp"`
}

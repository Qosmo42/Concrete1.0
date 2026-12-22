package auth

import (
	"errors"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"

	"github.com/SHXZ-OSS/Cast/config"
	"github.com/SHXZ-OSS/Cast/types"
	"github.com/SHXZ-OSS/Cast/utils"
)

const (
	cookieBaseName = "cast_session"
	jwtIssuer      = "cast"
)

type sessionClaims struct {
	jwt.RegisteredClaims

	Username    string   `json:"username"`
	DisplayName string   `json:"display_name"`
	Roles       []string `json:"roles"`
}

// SignToken 将会话用户签发为 HS256 JWT
func SignToken(user types.SessionUser) (string, error) {
	key := []byte(config.Get().Security.MasterKey)
	if len(key) == 0 {
		return "", errors.New("签名密钥未配置")
	}

	now := time.Now()
	expiresAt := time.Unix(user.ExpiresAt, 0)
	if user.ExpiresAt == 0 {
		expiresAt = now.Add(time.Duration(config.Get().Auth.SessionTTLHours) * time.Hour)
	}

	claims := sessionClaims{
		Username:    user.Username,
		DisplayName: user.DisplayName,
		Roles:       user.Roles,
		Issuer:      jwtIssuer,
		Subject:     user.Sub,
		IssuedAt:    jwt.NewNumericDate(now),
		NotBefore:   jwt.NewNumericDate(now.Add(-10 * time.Second)),
		ExpiresAt:   jwt.NewNumericDate(expiresAt),
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString(key)
}

// ParseToken 校验并解析会话 JWT
func ParseToken(raw string) (*types.SessionUser, error) {
	if raw == "" {
		return nil, errors.New("缺少会话令牌")
	}
	key := []byte(config.Get().Security.MasterKey)
	if len(key) == 0 {
		return nil, errors.New("签名密钥未配置")
	}

	var claims sessionClaims
	parsed, err := jwt.ParseWithClaims(
		raw,
		&claims,
		func(token *jwt.Token) (any, error) {
			if token.Method != jwt.SigningMethodHS256 {
				return nil, errors.New("不支持的签名算法")
			}
			return key, nil
		},
		jwt.WithIssuer(jwtIssuer),
		jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}),
	)
	if err != nil || !parsed.Valid || claims.Subject == "" {
		return nil, errors.New("会话已失效")
	}

	roles := claims.Roles
	if roles == nil {
		roles = []string{}
	}
	var exp int64
	if claims.ExpiresAt != nil {
		exp = claims.ExpiresAt.Unix()
	}

	return &types.SessionUser{
		Sub:         claims.Subject,
		Username:    claims.Username,
		DisplayName: claims.DisplayName,
		Roles:       roles,
		ExpiresAt:   exp,
	}, nil
}

// WriteCookie 签发会话 JWT 并写入 HttpOnly Cookie
func WriteCookie(c *gin.Context, user types.SessionUser) error {
	if user.ExpiresAt == 0 {
		ttl := time.Duration(config.Get().Auth.SessionTTLHours) * time.Hour
		user.ExpiresAt = time.Now().Add(ttl).Unix()
	}
	signed, err := SignToken(user)
	if err != nil {
		return err
	}
	maxAge := max(int(time.Until(time.Unix(user.ExpiresAt, 0)).Seconds()), 60)
	secure := utils.RequestScheme(c.Request) == "https"
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(utils.CookieName(c.Request, cookieBaseName), signed, maxAge, "/", "", secure, true)
	return nil
}

// ClearCookie 清除会话 Cookie
func ClearCookie(c *gin.Context) {
	secure := utils.RequestScheme(c.Request) == "https"
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(utils.CookieName(c.Request, cookieBaseName), "", -1, "/", "", secure, true)
}

// ReadFromRequest 从请求 Cookie 解析当前登录用户
func ReadFromRequest(req *http.Request) (*types.SessionUser, error) {
	cookie, err := req.Cookie(utils.CookieName(req, cookieBaseName))
	if err != nil || cookie.Value == "" {
		return nil, errors.New("未登录")
	}
	return ParseToken(cookie.Value)
}

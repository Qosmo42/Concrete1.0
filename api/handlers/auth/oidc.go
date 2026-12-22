package auth

import (
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/url"
	"strings"

	"github.com/gin-gonic/gin"

	"github.com/SHXZ-OSS/Cast/api/middlewares"
	"github.com/SHXZ-OSS/Cast/config"
	"github.com/SHXZ-OSS/Cast/logger"
	authsvc "github.com/SHXZ-OSS/Cast/services/auth"
	oidcsvc "github.com/SHXZ-OSS/Cast/services/oidc"
	"github.com/SHXZ-OSS/Cast/utils"
)

const (
	oidcTxCookie  = "cast_oidc_tx"
	oidcCookieAge = 600
)

type oidcTx struct {
	State    string `json:"state"`
	Nonce    string `json:"nonce"`
	Verifier string `json:"verifier"`
	Next     string `json:"next"`
}

// Login 发起 OIDC 授权码登录跳转
func Login(c *gin.Context) {
	if !config.Get().Auth.Enabled {
		c.Redirect(http.StatusFound, middlewares.GetBasePath(c)+"/receive")
		return
	}
	if !oidcsvc.IsConfigured() {
		redirectOIDCError(c, "not_configured", "OIDC 登录尚未配置完整", nil)
		return
	}

	provider, err := oidcsvc.Provider(c.Request.Context())
	if err != nil {
		logger.Warnf("OIDC Discovery 失败: %v", err)
		redirectOIDCError(c, "provider_unavailable", "无法连接统一身份认证服务："+err.Error(), nil)
		return
	}

	state, err := utils.GenerateSecureToken(24)
	if err != nil {
		redirectOIDCError(c, "login_failed", err.Error(), nil)
		return
	}
	nonce, err := utils.GenerateSecureToken(24)
	if err != nil {
		redirectOIDCError(c, "login_failed", err.Error(), nil)
		return
	}

	next := utils.LocalPath(c.Query("next"))
	if next == "" {
		next = "/receive"
	}
	callbackURL := utils.OIDCCallbackURL(c.Request, middlewares.GetBasePath(c))
	authURL, verifier := oidcsvc.AuthorizeRequest(provider, callbackURL, state, nonce)

	if err := setOIDCTx(c, &oidcTx{State: state, Nonce: nonce, Verifier: verifier, Next: next}); err != nil {
		redirectOIDCError(c, "login_failed", err.Error(), nil)
		return
	}
	c.Redirect(http.StatusFound, authURL)
}

// Callback 处理 OIDC 登录回调并签发会话 Cookie
func Callback(c *gin.Context) {
	if !config.Get().Auth.Enabled {
		c.Redirect(http.StatusFound, middlewares.GetBasePath(c)+"/receive")
		return
	}
	if !oidcsvc.IsConfigured() {
		redirectOIDCError(c, "not_configured", "OIDC 登录未配置", nil)
		return
	}
	if errCode := c.Query("error"); errCode != "" {
		desc := c.Query("error_description")
		if desc == "" {
			desc = "OIDC 登录失败: " + errCode
		}
		redirectOIDCError(c, errCode, desc, peekOIDCTx(c))
		return
	}

	code := c.Query("code")
	state := c.Query("state")
	if code == "" || state == "" {
		redirectOIDCError(c, "invalid_callback", "缺少授权回调参数", peekOIDCTx(c))
		return
	}

	tx, ok := takeOIDCTx(c)
	if !ok {
		redirectOIDCError(c, "expired", "登录事务已过期，请重新发起登录", nil)
		return
	}
	if subtle.ConstantTimeCompare([]byte(state), []byte(tx.State)) != 1 {
		redirectOIDCError(c, "invalid_state", "登录状态校验失败", tx)
		return
	}

	ctx := c.Request.Context()
	provider, err := oidcsvc.Provider(ctx)
	if err != nil {
		logger.Warnf("OIDC Discovery 失败: %v", err)
		redirectOIDCError(c, "provider_unavailable", err.Error(), tx)
		return
	}

	callbackURL := utils.OIDCCallbackURL(c.Request, middlewares.GetBasePath(c))
	rawIDToken, err := oidcsvc.ExchangeIDToken(ctx, provider, callbackURL, code, tx.Verifier)
	if err != nil {
		logger.Warnf("OIDC 换取令牌失败: %v", err)
		redirectOIDCError(c, "token_exchange_failed", err.Error(), tx)
		return
	}

	claims, err := oidcsvc.VerifyIDToken(ctx, provider, rawIDToken)
	if err != nil {
		logger.Warnf("OIDC 校验 ID Token 失败: %v", err)
		redirectOIDCError(c, "invalid_credentials", err.Error(), tx)
		return
	}

	nonce, ok := claims["nonce"].(string)
	if !ok {
		nonce = ""
	}
	if tx.Nonce == "" || subtle.ConstantTimeCompare([]byte(nonce), []byte(tx.Nonce)) != 1 {
		redirectOIDCError(c, "invalid_state", "登录随机值校验失败", tx)
		return
	}

	user, err := oidcsvc.BuildSessionUser(claims)
	if err != nil {
		redirectOIDCError(c, "role_forbidden", err.Error(), tx)
		return
	}

	if err := authsvc.WriteCookie(c, user); err != nil {
		logger.Errorf("写入会话 Cookie 失败: %v", err)
		redirectOIDCError(c, "login_failed", "创建登录会话失败", tx)
		return
	}

	target := utils.LocalPath(tx.Next)
	if target == "" {
		target = "/receive"
	}
	c.Redirect(http.StatusFound, middlewares.GetBasePath(c)+target)
}

func setOIDCTx(c *gin.Context, tx *oidcTx) error {
	data, err := json.Marshal(tx)
	if err != nil {
		return err
	}
	sealed, err := utils.GetVault().SealBytes(data)
	if err != nil {
		sealed = base64.RawURLEncoding.EncodeToString(data)
	}
	secure := utils.RequestScheme(c.Request) == "https"
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(utils.CookieName(c.Request, oidcTxCookie), sealed, oidcCookieAge, "/", "", secure, true)
	return nil
}

func takeOIDCTx(c *gin.Context) (*oidcTx, bool) {
	tx := peekOIDCTx(c)
	secure := utils.RequestScheme(c.Request) == "https"
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(utils.CookieName(c.Request, oidcTxCookie), "", -1, "/", "", secure, true)
	return tx, tx != nil
}

func peekOIDCTx(c *gin.Context) *oidcTx {
	raw, err := c.Cookie(utils.CookieName(c.Request, oidcTxCookie))
	if err != nil || raw == "" {
		return nil
	}
	plain, err := utils.GetVault().OpenBytes(raw)
	if err != nil {
		return nil
	}
	var tx oidcTx
	if err := json.Unmarshal(plain, &tx); err != nil {
		return nil
	}
	return &tx
}

func redirectOIDCError(c *gin.Context, code, description string, tx *oidcTx) {
	if code == "" {
		code = "login_failed"
	}
	description = cleanErrorDescription(description)
	next := ""
	if tx != nil {
		next = utils.LocalPath(tx.Next)
	}
	if next == "" {
		next = utils.LocalPath(c.Query("next"))
	}
	query := url.Values{"error": {code}}
	if description != "" {
		query.Set("error_description", description)
	}
	if next != "" {
		query.Set("next", next)
	}
	c.Redirect(http.StatusFound, middlewares.GetBasePath(c)+"/auth/error?"+query.Encode())
}

func cleanErrorDescription(value string) string {
	value = strings.TrimSpace(value)
	if value == "" {
		return ""
	}
	runes := []rune(value)
	for i, r := range runes {
		if r == '\r' || r == '\n' || r == '\t' || r < 0x20 {
			runes[i] = ' '
		}
	}
	if len(runes) > 300 {
		runes = append(runes[:300], '…')
	}
	return strings.TrimSpace(string(runes))
}

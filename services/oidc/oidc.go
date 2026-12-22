package oidc

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"

	gooidc "github.com/coreos/go-oidc/v3/oidc"
	"golang.org/x/oauth2"

	"github.com/SHXZ-OSS/Cast/config"
	"github.com/SHXZ-OSS/Cast/types"
	"github.com/SHXZ-OSS/Cast/utils"
)

var httpClient = &http.Client{Timeout: 10 * time.Second}

var (
	providerMu     sync.Mutex
	providerIssuer string
	providerCache  *gooidc.Provider
)

// IsConfigured 返回 OIDC 配置是否完整
func IsConfigured() bool {
	cfg := config.Get().Auth
	return cfg.Issuer != "" && cfg.ClientID != "" && cfg.ClientSecret != ""
}

// Provider 发现并缓存 OIDC 提供方配置
func Provider(ctx context.Context) (*gooidc.Provider, error) {
	cfg := config.Get().Auth
	providerMu.Lock()
	defer providerMu.Unlock()

	if providerCache != nil && providerIssuer == cfg.Issuer {
		return providerCache, nil
	}
	provider, err := gooidc.NewProvider(gooidc.ClientContext(ctx, httpClient), cfg.Issuer)
	if err != nil {
		return nil, err
	}
	providerCache = provider
	providerIssuer = cfg.Issuer
	return provider, nil
}

func oauth2Config(provider *gooidc.Provider, redirectURL string) *oauth2.Config {
	cfg := config.Get().Auth
	return &oauth2.Config{
		ClientID:     cfg.ClientID,
		ClientSecret: cfg.ClientSecret,
		Endpoint:     provider.Endpoint(),
		RedirectURL:  redirectURL,
		Scopes:       strings.Fields(cfg.Scope),
	}
}

// AuthorizeRequest 生成授权跳转地址与 PKCE code_verifier
func AuthorizeRequest(provider *gooidc.Provider, redirectURL, state, nonce string) (string, string) {
	verifier := oauth2.GenerateVerifier()
	authURL := oauth2Config(provider, redirectURL).AuthCodeURL(
		state,
		gooidc.Nonce(nonce),
		oauth2.S256ChallengeOption(verifier),
	)
	return authURL, verifier
}

// ExchangeIDToken 用授权码与 PKCE verifier 换取 id_token
func ExchangeIDToken(
	ctx context.Context,
	provider *gooidc.Provider,
	redirectURL, code, verifier string,
) (string, error) {
	token, err := oauth2Config(provider, redirectURL).Exchange(
		gooidc.ClientContext(ctx, httpClient),
		code,
		oauth2.VerifierOption(verifier),
	)
	if err != nil {
		return "", err
	}
	idToken, ok := token.Extra("id_token").(string)
	if !ok || idToken == "" {
		return "", errors.New("OIDC 令牌响应缺少 id_token")
	}
	return idToken, nil
}

// VerifyIDToken 校验 id_token 签名并返回 claims
func VerifyIDToken(ctx context.Context, provider *gooidc.Provider, rawIDToken string) (map[string]any, error) {
	verifier := provider.Verifier(&gooidc.Config{ClientID: config.Get().Auth.ClientID})
	idToken, err := verifier.Verify(ctx, rawIDToken)
	if err != nil {
		return nil, err
	}
	claims := make(map[string]any)
	if err := idToken.Claims(&claims); err != nil {
		return nil, err
	}
	return claims, nil
}

// ExtractRoles 从 claims 提取去重后的角色列表，支持逗号分隔字符串与字符串数组
func ExtractRoles(claims map[string]any, roleClaim string) []string {
	raw, exists := claims[roleClaim]
	if !exists || raw == nil {
		return []string{}
	}

	seen := make(map[string]struct{})
	roles := make([]string, 0)
	add := func(value string) {
		for part := range strings.SplitSeq(value, ",") {
			trimmed := strings.TrimSpace(part)
			if trimmed == "" {
				continue
			}
			if _, dup := seen[trimmed]; !dup {
				seen[trimmed] = struct{}{}
				roles = append(roles, trimmed)
			}
		}
	}

	switch typed := raw.(type) {
	case string:
		add(typed)
	case []string:
		for _, item := range typed {
			add(item)
		}
	case []any:
		for _, item := range typed {
			if s, ok := item.(string); ok {
				add(s)
			}
		}
	}
	return roles
}

// IsRoleAllowed 判断用户角色是否命中 allowed_roles 配置
func IsRoleAllowed(userRoles, allowedRoles []string) bool {
	if len(allowedRoles) == 0 {
		return true
	}
	return hasAnyRole(userRoles, allowedRoles)
}

// IsAdminRole 判断用户角色是否命中 admin_roles 配置，未配置时默认拒绝
func IsAdminRole(userRoles, adminRoles []string) bool {
	if len(adminRoles) == 0 {
		return false
	}
	return hasAnyRole(userRoles, adminRoles)
}

func hasAnyRole(userRoles, targetRoles []string) bool {
	for _, target := range targetRoles {
		if target == "" {
			continue
		}
		if slices.ContainsFunc(userRoles, func(role string) bool {
			return strings.EqualFold(role, target)
		}) {
			return true
		}
	}
	return false
}

// BuildSessionUser 校验身份凭据与角色白名单并构建会话用户
func BuildSessionUser(claims map[string]any) (types.SessionUser, error) {
	cfg := config.Get().Auth

	sub, ok := claims["sub"].(string)
	if !ok {
		sub = ""
	}
	sub = strings.TrimSpace(sub)
	if sub == "" {
		return types.SessionUser{}, utils.NewError(http.StatusBadRequest, "登录凭据缺少用户标识 (sub)")
	}

	username, ok := claims[cfg.UsernameClaim].(string)
	if !ok {
		username = ""
	}
	username = strings.TrimSpace(username)
	if username == "" {
		username = sub
	}

	displayName, ok := claims[cfg.NameClaim].(string)
	if !ok {
		displayName = ""
	}
	displayName = strings.TrimSpace(displayName)
	if displayName == "" {
		displayName = username
	}

	roles := ExtractRoles(claims, cfg.RoleClaim)
	isAdmin := IsAdminRole(roles, cfg.AdminRoles)
	if !IsRoleAllowed(roles, cfg.AllowedRoles) && !isAdmin {
		roleText := "无"
		if len(roles) > 0 {
			roleText = strings.Join(roles, ", ")
		}
		return types.SessionUser{}, utils.NewError(
			http.StatusForbidden,
			fmt.Sprintf("当前账号角色（%s）不在允许登录的角色范围内", roleText),
		)
	}

	ttl := time.Duration(cfg.SessionTTLHours) * time.Hour
	return types.SessionUser{
		Sub:         sub,
		Username:    username,
		DisplayName: displayName,
		Roles:       roles,
		IsAdmin:     isAdmin,
		ExpiresAt:   time.Now().Add(ttl).Unix(),
	}, nil
}

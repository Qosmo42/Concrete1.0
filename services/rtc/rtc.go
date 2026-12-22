package rtc

import (
	"crypto/hmac"
	"crypto/sha1" //nolint:gosec // coturn use-auth-secret REST API 规范固定使用 HMAC-SHA1
	"encoding/base64"
	"fmt"
	"strings"
	"time"

	"github.com/SHXZ-OSS/Cast/config"
	"github.com/SHXZ-OSS/Cast/types"
)

// TURNEnabled 返回是否已配置可用的动态临时凭据 TURN 中继
func TURNEnabled() bool {
	cfg := config.Get().RTC
	return len(normalizeURLs(cfg.TURNURLs, "turn:", "turns:")) > 0 &&
		strings.TrimSpace(cfg.TURNAuthSecret) != ""
}

// ICEServers 返回规范化后的 STUN 列表，以及按会话身份现签发的 coturn 临时凭据 TURN 配置
func ICEServers(identity string) []types.IceServer {
	cfg := config.Get().RTC
	servers := make([]types.IceServer, 0, 2)

	if stunURLs := normalizeURLs(cfg.STUNURLs, "stun:", "stuns:"); len(stunURLs) > 0 {
		servers = append(servers, types.IceServer{URLs: stunURLs})
	}

	turnURLs := normalizeURLs(cfg.TURNURLs, "turn:", "turns:")
	secret := strings.TrimSpace(cfg.TURNAuthSecret)
	if len(turnURLs) > 0 && secret != "" {
		username, credential := issueTURNCredential(
			identity,
			secret,
			time.Duration(cfg.TURNCredentialTTLSecs)*time.Second,
		)
		servers = append(servers, types.IceServer{
			URLs:       turnURLs,
			Username:   username,
			Credential: credential,
		})
	}

	return servers
}

func issueTURNCredential(identity, secret string, ttl time.Duration) (string, string) {
	if ttl <= 0 {
		ttl = 2 * time.Hour
	}
	name := strings.TrimSpace(identity)
	if name == "" {
		name = "cast"
	}
	username := fmt.Sprintf("%d:%s", time.Now().Add(ttl).Unix(), name)
	mac := hmac.New(sha1.New, []byte(secret))
	_, _ = mac.Write([]byte(username))
	credential := base64.StdEncoding.EncodeToString(mac.Sum(nil))
	return username, credential
}

func normalizeURLs(raw []string, prefixes ...string) []string {
	urls := make([]string, 0, len(raw))
	seen := make(map[string]struct{}, len(raw))
	for _, item := range raw {
		trimmed := strings.TrimSpace(item)
		if trimmed == "" || !hasAnyPrefixFold(trimmed, prefixes...) {
			continue
		}
		if _, dup := seen[trimmed]; dup {
			continue
		}
		seen[trimmed] = struct{}{}
		urls = append(urls, trimmed)
	}
	return urls
}

func hasAnyPrefixFold(value string, prefixes ...string) bool {
	lower := strings.ToLower(value)
	for _, prefix := range prefixes {
		if strings.HasPrefix(lower, prefix) {
			return true
		}
	}
	return false
}

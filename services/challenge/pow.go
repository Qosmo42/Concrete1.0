package challenge

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"math/big"
	"net/http"
	"strings"
	"sync"
	"time"

	altcha "github.com/altcha-org/altcha-lib-go/v2"

	"github.com/SHXZ-OSS/Cast/config"
	"github.com/SHXZ-OSS/Cast/utils"
)

const (
	algorithmPBKDF2SHA256 = "PBKDF2/SHA-256"
	counterMin            = 5
	counterMax            = 25
	defaultKeyLength      = 32
)

var (
	usedMu sync.Mutex
	used   = make(map[string]int64)
)

// Enabled 返回是否启用 ALTCHA 人机校验
func Enabled() bool {
	return config.Get().Security.ChallengeCost > 0
}

// Issue 使用官方 ALTCHA v2 库生成一次性 PBKDF2/SHA-256 挑战
func Issue() (altcha.Challenge, error) {
	cfg := config.Get().Security
	cost := cfg.ChallengeCost
	if cost <= 0 {
		cost = 5000
	}

	offset, err := rand.Int(rand.Reader, big.NewInt(counterMax-counterMin+1))
	if err != nil {
		return altcha.Challenge{}, utils.NewError(http.StatusInternalServerError, "生成验证挑战失败")
	}
	counter := int(offset.Int64()) + counterMin
	expiresAt := time.Now().Add(time.Duration(cfg.ChallengeTTLSeconds) * time.Second)

	ch, err := altcha.CreateChallenge(altcha.CreateChallengeOptions{
		Algorithm:              algorithmPBKDF2SHA256,
		Cost:                   cost,
		Counter:                &counter,
		DeriveKey:              altcha.DeriveKeyPBKDF2(),
		ExpiresAt:              &expiresAt,
		KeyLength:              defaultKeyLength,
		HMACSignatureSecret:    cfg.MasterKey,
		HMACKeySignatureSecret: cfg.MasterKey,
	})
	if err != nil {
		return altcha.Challenge{}, utils.NewError(http.StatusInternalServerError, "生成验证挑战失败")
	}
	return ch, nil
}

// VerifyEncoded 校验客户端提交的 base64 编码 ALTCHA v2 载荷并防重放
func VerifyEncoded(encoded string) error {
	if !Enabled() {
		return nil
	}
	encoded = strings.TrimSpace(encoded)
	if encoded == "" {
		return utils.NewError(http.StatusBadRequest, "缺少人机校验凭证，请重试")
	}

	raw, err := decodeBase64Flexible(encoded)
	if err != nil {
		return utils.NewError(http.StatusBadRequest, "校验凭证编码无效")
	}

	var payload altcha.Payload
	if err := json.Unmarshal(raw, &payload); err != nil {
		return utils.NewError(http.StatusBadRequest, "校验凭证格式无效")
	}

	cfg := config.Get().Security
	result, err := altcha.VerifySolution(altcha.VerifySolutionOptions{
		Challenge:              payload.Challenge,
		Solution:               payload.Solution,
		DeriveKey:              altcha.DeriveKeyPBKDF2(),
		HMACSignatureSecret:    cfg.MasterKey,
		HMACKeySignatureSecret: cfg.MasterKey,
	})
	if err != nil {
		return utils.NewError(http.StatusBadRequest, "校验凭证无效，请重试")
	}
	if result.Expired {
		return utils.NewError(http.StatusBadRequest, "校验挑战已过期，请重试")
	}
	if !result.Verified {
		return utils.NewError(http.StatusBadRequest, "人机校验未通过，请重试")
	}

	sig := strings.ToLower(payload.Challenge.Signature)
	expiresAt := payload.Challenge.Parameters.ExpiresAt
	if expiresAt <= 0 {
		expiresAt = time.Now().Add(time.Duration(cfg.ChallengeTTLSeconds) * time.Second).Unix()
	}

	usedMu.Lock()
	defer usedMu.Unlock()
	if _, exists := used[sig]; exists {
		return utils.NewError(http.StatusBadRequest, "校验凭证已被使用，请重试")
	}
	used[sig] = expiresAt
	return nil
}

// Cleanup 清理已过期的已消费挑战记录
func Cleanup() {
	now := time.Now().Unix()
	usedMu.Lock()
	defer usedMu.Unlock()
	for sig, exp := range used {
		if exp <= now {
			delete(used, sig)
		}
	}
}

func decodeBase64Flexible(encoded string) ([]byte, error) {
	if raw, err := base64.StdEncoding.DecodeString(encoded); err == nil {
		return raw, nil
	}
	if raw, err := base64.RawStdEncoding.DecodeString(encoded); err == nil {
		return raw, nil
	}
	return base64.RawURLEncoding.DecodeString(encoded)
}

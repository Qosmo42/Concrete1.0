package utils

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"math/big"

	"github.com/google/uuid"
)

// ID 生成 UUID 字符串
func ID() string {
	return uuid.NewString()
}

// GenerateSecureToken 生成 URL 安全的随机令牌
func GenerateSecureToken(n int) (string, error) {
	buf := make([]byte, n)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(buf), nil
}

const castCodeAlphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"

// GenerateCastCode 生成指定长度的加密随机无歧义投屏码（排除 0/1/I/L/O）
func GenerateCastCode(length int) (string, error) {
	if length <= 0 {
		return "", errors.New("length must be positive")
	}
	buf := make([]byte, length)
	limit := big.NewInt(int64(len(castCodeAlphabet)))
	for i := range length {
		n, err := rand.Int(rand.Reader, limit)
		if err != nil {
			return "", err
		}
		buf[i] = castCodeAlphabet[n.Int64()]
	}
	return string(buf), nil
}

// GenerateNumericCode 生成指定长度的加密随机数字码（允许前导零）
func GenerateNumericCode(digits int) (string, error) {
	if digits <= 0 {
		return "", errors.New("digits must be positive")
	}
	buf := make([]byte, digits)
	ten := big.NewInt(10)
	for i := range digits {
		n, err := rand.Int(rand.Reader, ten)
		if err != nil {
			return "", err
		}
		buf[i] = byte('0' + n.Int64())
	}
	return string(buf), nil
}

// Vault AES-256-GCM 加密器
type Vault struct {
	aead cipher.AEAD
}

var globalVault *Vault

// InitializeVault 初始化全局加密器
func InitializeVault(key string) error {
	v, err := NewVault(key)
	if err != nil {
		return err
	}
	globalVault = v
	return nil
}

// GetVault 返回全局加密器
func GetVault() *Vault {
	if globalVault == nil {
		panic("vault not initialized")
	}
	return globalVault
}

// NewVault 从 base64 密钥或任意字符串派生 32 字节密钥创建加密器
func NewVault(key string) (*Vault, error) {
	if key == "" {
		return nil, errors.New("主密钥不能为空")
	}
	raw, err := base64.StdEncoding.DecodeString(key)
	if err != nil || len(raw) != 32 {
		sum := sha256.Sum256([]byte(key))
		raw = sum[:]
	}
	block, err := aes.NewCipher(raw)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	return &Vault{aead: aead}, nil
}

// SealBytes 使用 AES-GCM 加密字节并返回 URL-safe base64
func (v *Vault) SealBytes(plain []byte) (string, error) {
	nonce := make([]byte, v.aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", err
	}
	sealed := v.aead.Seal(nonce, nonce, plain, nil)
	return base64.RawURLEncoding.EncodeToString(sealed), nil
}

// OpenBytes 解密 URL-safe base64 密文
func (v *Vault) OpenBytes(encoded string) ([]byte, error) {
	raw, err := base64.RawURLEncoding.DecodeString(encoded)
	if err != nil || len(raw) < v.aead.NonceSize() {
		return nil, errors.New("密文无效")
	}
	size := v.aead.NonceSize()
	return v.aead.Open(nil, raw[:size], raw[size:], nil)
}

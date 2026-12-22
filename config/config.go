package config

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
)

var (
	current    atomic.Pointer[Config]
	debugMode  atomic.Bool
	configMu   sync.Mutex
	configPath string
)

// Config 系统配置
type Config struct {
	Server   ServerConfig   `json:"server"`
	Security SecurityConfig `json:"security"`
	Auth     AuthConfig     `json:"auth"`
	RTC      RTCConfig      `json:"rtc"`
	Android  AndroidConfig  `json:"android"`
}

// AndroidConfig Android 客户端发布与更新配置
type AndroidConfig struct {
	PackageName string `json:"package_name"`
	VersionCode int    `json:"version_code"`
	VersionName string `json:"version_name"`
}

// ServerConfig HTTP 服务配置
type ServerConfig struct {
	Host           string   `json:"host"`
	Port           int      `json:"port"`
	PublicURL      string   `json:"public_url"`
	DataPath       string   `json:"data_path"`
	TrustedProxies []string `json:"trusted_proxies"`
	BasePath       string   `json:"base_path"`
}

// SecurityConfig 密钥与人机挑战配置
type SecurityConfig struct {
	MasterKey           string `json:"master_key"`
	ChallengeCost       int    `json:"challenge_cost"`
	ChallengeTTLSeconds int    `json:"challenge_ttl_seconds"`
}

// AuthConfig OIDC 认证与角色白名单配置
type AuthConfig struct {
	Enabled         bool     `json:"enabled"`
	Issuer          string   `json:"issuer"`
	ClientID        string   `json:"client_id"`
	ClientSecret    string   `json:"client_secret"`
	Scope           string   `json:"scope"`
	UsernameClaim   string   `json:"username_claim"`
	NameClaim       string   `json:"name_claim"`
	RoleClaim       string   `json:"role_claim"`
	AllowedRoles    []string `json:"allowed_roles"`
	AdminRoles      []string `json:"admin_roles"`
	SessionTTLHours int      `json:"session_ttl_hours"`
}

// RTCConfig WebRTC STUN 与 TURN 连接配置
type RTCConfig struct {
	STUNURLs              []string `json:"stun_urls"`
	TURNURLs              []string `json:"turn_urls"`
	TURNAuthSecret        string   `json:"turn_auth_secret"`
	TURNCredentialTTLSecs int      `json:"turn_credential_ttl_seconds"`
}

// Load 加载配置文件，不存在时生成默认配置并写入随机密钥
func Load(path string) error {
	cfg := defaultConfig()
	content, err := os.ReadFile(path)
	needsSave := os.IsNotExist(err)
	if err != nil && !needsSave {
		return fmt.Errorf("读取配置文件失败: %w", err)
	}
	if !needsSave {
		if err := json.Unmarshal(content, cfg); err != nil {
			return fmt.Errorf("解析配置文件失败: %w", err)
		}
	}

	if cfg.Security.MasterKey == "" && os.Getenv("CAST_MASTER_KEY") == "" {
		raw := make([]byte, 32)
		if _, err := rand.Read(raw); err != nil {
			return fmt.Errorf("生成主密钥失败: %w", err)
		}
		cfg.Security.MasterKey = base64.StdEncoding.EncodeToString(raw)
		needsSave = true
	}

	if needsSave {
		if err := writeConfigFile(path, cfg); err != nil {
			return fmt.Errorf("保存配置文件失败: %w", err)
		}
	}

	if err := applyEnvironment(cfg); err != nil {
		return err
	}
	normalizeConfig(cfg)
	configMu.Lock()
	configPath = path
	current.Store(cfg)
	configMu.Unlock()
	return nil
}

// UpdateAndroidVersion 更新并持久化 Android 客户端最新版本号与版本名
func UpdateAndroidVersion(versionCode int, versionName string) error {
	configMu.Lock()
	defer configMu.Unlock()

	if configPath != "" {
		fileCfg := defaultConfig()
		if content, err := os.ReadFile(configPath); err == nil {
			if unmarshalErr := json.Unmarshal(content, fileCfg); unmarshalErr != nil {
				return fmt.Errorf("解析配置文件失败: %w", unmarshalErr)
			}
		} else if !os.IsNotExist(err) {
			return fmt.Errorf("读取配置文件失败: %w", err)
		}
		if cur := current.Load(); cur != nil && fileCfg.Android.PackageName == "" {
			fileCfg.Android.PackageName = cur.Android.PackageName
		}
		fileCfg.Android.VersionCode = versionCode
		fileCfg.Android.VersionName = strings.TrimSpace(versionName)
		if err := writeConfigFile(configPath, fileCfg); err != nil {
			return fmt.Errorf("写入配置文件失败: %w", err)
		}
	}

	if cur := current.Load(); cur != nil {
		next := *cur
		next.Android.VersionCode = versionCode
		next.Android.VersionName = strings.TrimSpace(versionName)
		current.Store(&next)
	}
	return nil
}

// Get 获取当前配置
func Get() *Config {
	cfg := current.Load()
	if cfg == nil {
		panic("config not initialized: Load() must be called before Get()")
	}
	return cfg
}

// SetDebug 设置调试模式
func SetDebug(enabled bool) {
	debugMode.Store(enabled)
}

// IsDebug 返回当前是否为调试模式
func IsDebug() bool {
	return debugMode.Load()
}

func defaultConfig() *Config {
	return &Config{
		Server: ServerConfig{
			Host:           "127.0.0.1",
			Port:           3005,
			PublicURL:      "http://localhost:5173",
			DataPath:       "./data",
			TrustedProxies: []string{},
			BasePath:       "",
		},
		Security: SecurityConfig{
			ChallengeCost:       5000,
			ChallengeTTLSeconds: 120,
		},
		Auth: AuthConfig{
			Enabled:         true,
			Scope:           "openid profile",
			UsernameClaim:   "preferred_username",
			NameClaim:       "name",
			RoleClaim:       "role",
			AllowedRoles:    []string{"teacher", "class", "admin"},
			AdminRoles:      []string{"admin"},
			SessionTTLHours: 12,
		},
		RTC: RTCConfig{
			STUNURLs:              []string{},
			TURNURLs:              []string{},
			TURNCredentialTTLSecs: 7200,
		},
		Android: AndroidConfig{
			PackageName: "com.shxzhy.cast",
		},
	}
}

func normalizeConfig(cfg *Config) {
	if cfg.Server.Host == "" {
		cfg.Server.Host = "127.0.0.1"
	}
	if cfg.Server.Port <= 0 {
		cfg.Server.Port = 3005
	}
	if cfg.Server.DataPath == "" {
		cfg.Server.DataPath = "./data"
	}
	if cfg.Security.ChallengeCost < 0 {
		cfg.Security.ChallengeCost = 0
	}
	if cfg.Security.ChallengeTTLSeconds < 15 || cfg.Security.ChallengeTTLSeconds > 600 {
		cfg.Security.ChallengeTTLSeconds = 120
	}
	if cfg.Auth.Scope == "" {
		cfg.Auth.Scope = "openid profile"
	}
	if cfg.Auth.UsernameClaim == "" {
		cfg.Auth.UsernameClaim = "preferred_username"
	}
	if cfg.Auth.NameClaim == "" {
		cfg.Auth.NameClaim = "name"
	}
	if cfg.Auth.RoleClaim == "" {
		cfg.Auth.RoleClaim = "role"
	}
	if cfg.Auth.SessionTTLHours <= 0 {
		cfg.Auth.SessionTTLHours = 12
	}
	if cfg.RTC.TURNCredentialTTLSecs < 60 || cfg.RTC.TURNCredentialTTLSecs > 86400 {
		cfg.RTC.TURNCredentialTTLSecs = 7200
	}
	cfg.Android.PackageName = strings.TrimSpace(cfg.Android.PackageName)
	if cfg.Android.PackageName == "" {
		cfg.Android.PackageName = "com.shxzhy.cast"
	}
	cfg.Android.VersionName = strings.TrimSpace(cfg.Android.VersionName)
	if cfg.Android.VersionCode < 0 {
		cfg.Android.VersionCode = 0
	}
	cfg.Auth.AllowedRoles = trimStringSlice(cfg.Auth.AllowedRoles)
	cfg.Auth.AdminRoles = trimStringSlice(cfg.Auth.AdminRoles)
	cfg.RTC.STUNURLs = trimStringSlice(cfg.RTC.STUNURLs)
	cfg.RTC.TURNURLs = trimStringSlice(cfg.RTC.TURNURLs)
	cfg.RTC.TURNAuthSecret = strings.TrimSpace(cfg.RTC.TURNAuthSecret)
	cfg.Server.TrustedProxies = trimStringSlice(cfg.Server.TrustedProxies)
}

func applyEnvironment(cfg *Config) error {
	for name, target := range map[string]*string{
		"CAST_SERVER_HOST":          &cfg.Server.Host,
		"CAST_SERVER_PUBLIC_URL":    &cfg.Server.PublicURL,
		"CAST_SERVER_DATA_PATH":     &cfg.Server.DataPath,
		"CAST_SERVER_BASE_PATH":     &cfg.Server.BasePath,
		"CAST_MASTER_KEY":           &cfg.Security.MasterKey,
		"CAST_OIDC_ISSUER":          &cfg.Auth.Issuer,
		"CAST_OIDC_CLIENT_ID":       &cfg.Auth.ClientID,
		"CAST_OIDC_CLIENT_SECRET":   &cfg.Auth.ClientSecret,
		"CAST_OIDC_SCOPE":           &cfg.Auth.Scope,
		"CAST_OIDC_USERNAME_CLAIM":  &cfg.Auth.UsernameClaim,
		"CAST_OIDC_NAME_CLAIM":      &cfg.Auth.NameClaim,
		"CAST_OIDC_ROLE_CLAIM":      &cfg.Auth.RoleClaim,
		"CAST_TURN_AUTH_SECRET":     &cfg.RTC.TURNAuthSecret,
		"CAST_ANDROID_PACKAGE_NAME": &cfg.Android.PackageName,
	} {
		if value, ok := os.LookupEnv(name); ok {
			*target = strings.TrimSpace(value)
		}
	}

	for name, target := range map[string]*int{
		"CAST_SERVER_PORT":                 &cfg.Server.Port,
		"CAST_SESSION_TTL_HOURS":           &cfg.Auth.SessionTTLHours,
		"CAST_CHALLENGE_TTL_SECONDS":       &cfg.Security.ChallengeTTLSeconds,
		"CAST_TURN_CREDENTIAL_TTL_SECONDS": &cfg.RTC.TURNCredentialTTLSecs,
	} {
		if value, ok := os.LookupEnv(name); ok {
			parsed, err := strconv.Atoi(strings.TrimSpace(value))
			if err != nil || parsed < 1 {
				return fmt.Errorf("%s 需要为正整数", name)
			}
			*target = parsed
		}
	}

	if value, ok := os.LookupEnv("CAST_CHALLENGE_COST"); ok {
		parsed, err := strconv.Atoi(strings.TrimSpace(value))
		if err != nil || parsed < 0 {
			return errors.New("CAST_CHALLENGE_COST 需要为非负整数")
		}
		cfg.Security.ChallengeCost = parsed
	}
	if value, ok := os.LookupEnv("CAST_AUTH_ENABLED"); ok {
		parsed, err := strconv.ParseBool(strings.TrimSpace(value))
		if err != nil {
			return errors.New("CAST_AUTH_ENABLED 需要为布尔值")
		}
		cfg.Auth.Enabled = parsed
	}
	if value, ok := os.LookupEnv("CAST_OIDC_ALLOWED_ROLES"); ok {
		cfg.Auth.AllowedRoles = splitCSV(value)
	}
	if value, ok := os.LookupEnv("CAST_OIDC_ADMIN_ROLES"); ok {
		cfg.Auth.AdminRoles = splitCSV(value)
	}
	if value, ok := os.LookupEnv("CAST_STUN_URLS"); ok {
		cfg.RTC.STUNURLs = splitCSV(value)
	}
	if value, ok := os.LookupEnv("CAST_TURN_URLS"); ok {
		cfg.RTC.TURNURLs = splitCSV(value)
	}
	if value, ok := os.LookupEnv("CAST_SERVER_TRUSTED_PROXIES"); ok {
		cfg.Server.TrustedProxies = splitCSV(value)
	}
	return nil
}

func splitCSV(raw string) []string {
	items := make([]string, 0)
	for part := range strings.SplitSeq(raw, ",") {
		if item := strings.TrimSpace(part); item != "" {
			items = append(items, item)
		}
	}
	return items
}

func trimStringSlice(values []string) []string {
	out := make([]string, 0, len(values))
	for _, value := range values {
		if trimmed := strings.TrimSpace(value); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}

func writeConfigFile(path string, cfg *Config) error {
	if dir := filepath.Dir(path); dir != "" && dir != "." {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return err
		}
	}
	data, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return err
	}
	data = append(data, '\n')
	tmpPath := path + ".tmp"
	if err := os.WriteFile(tmpPath, data, 0o600); err != nil {
		return err
	}
	return os.Rename(tmpPath, path)
}

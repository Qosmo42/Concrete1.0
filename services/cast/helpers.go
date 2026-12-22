package cast

import (
	"strings"

	"github.com/SHXZ-OSS/Cast/types"
)

// NormalizeCode 规范化 6 位大写字母数字投屏码
func NormalizeCode(raw string) string {
	var b strings.Builder
	b.Grow(codeLength)
	for _, r := range strings.ToUpper(raw) {
		if (r >= '0' && r <= '9') || (r >= 'A' && r <= 'Z') {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func sanitizeLabel(raw, fallback string, maxRunes int) string {
	cleaned := strings.TrimSpace(raw)
	if cleaned == "" {
		return fallback
	}
	runes := []rune(cleaned)
	if len(runes) > maxRunes {
		return strings.TrimSpace(string(runes[:maxRunes]))
	}
	return cleaned
}

func normalizeClientType(raw string) string {
	if strings.EqualFold(strings.TrimSpace(raw), types.ClientTypeAndroid) {
		return types.ClientTypeAndroid
	}
	return types.ClientTypeWeb
}

func normalizeSource(raw string) string {
	if strings.EqualFold(strings.TrimSpace(raw), types.SourceCamera) {
		return types.SourceCamera
	}
	return types.SourceScreen
}

func normalizeAudioMode(raw string, hasAudio *bool) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case types.AudioModeSystem:
		return types.AudioModeSystem
	case types.AudioModeMic:
		return types.AudioModeMic
	case types.AudioModeOff:
		return types.AudioModeOff
	default:
		if hasAudio != nil && *hasAudio {
			return types.AudioModeSystem
		}
		return types.AudioModeOff
	}
}

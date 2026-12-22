package types

import "encoding/json"

// 发射端客户端类型
const (
	ClientTypeWeb     = "web"
	ClientTypeAndroid = "android"
)

// 投屏画面来源
const (
	SourceScreen = "screen"
	SourceCamera = "camera"
)

// 投屏音频模式
const (
	AudioModeOff    = "off"
	AudioModeSystem = "system"
	AudioModeMic    = "mic"
)

// IceServer RTCPeerConnection 的 ICE 服务配置
type IceServer struct {
	URLs       []string `json:"urls"`
	Username   string   `json:"username,omitempty"`
	Credential string   `json:"credential,omitempty"`
}

// Envelope WebSocket 信令消息信封
type Envelope struct {
	Type string `json:"type"`

	// 房间与连接配置
	Code            string      `json:"code,omitempty"`
	ReceiverName    string      `json:"receiver_name,omitempty"`
	RequireApproval *bool       `json:"require_approval,omitempty"`
	ICEServers      []IceServer `json:"ice_servers,omitempty"`

	// 会话与发射端信息
	SessionID        string `json:"session_id,omitempty"`
	PairCode         string `json:"pair_code,omitempty"`
	ClientType       string `json:"client_type,omitempty"`
	Source           string `json:"source,omitempty"`
	HasAudio         *bool  `json:"has_audio,omitempty"`
	AudioMode        string `json:"audio_mode,omitempty"`
	ChallengePayload string `json:"challenge_payload,omitempty"`

	// WebRTC SDP 与 ICE 候选
	SDP       json.RawMessage `json:"sdp,omitempty"`
	Candidate json.RawMessage `json:"candidate,omitempty"`

	// 错误与状态说明
	ErrorCode string `json:"error_code,omitempty"`
	Reason    string `json:"reason,omitempty"`
	Message   string `json:"message,omitempty"`
}

// RoomSummary 投屏码房间摘要
type RoomSummary struct {
	Exists          bool   `json:"exists"`
	Code            string `json:"code"`
	ReceiverName    string `json:"receiver_name"`
	RequireApproval bool   `json:"require_approval"`
	Busy            bool   `json:"busy"`
}

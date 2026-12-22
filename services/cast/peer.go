package cast

import (
	"sync"
	"sync/atomic"
	"time"

	"github.com/gorilla/websocket"

	"github.com/SHXZ-OSS/Cast/types"
)

// PeerMeta 记录 WebSocket 客户端连接元信息
type PeerMeta struct {
	IP        string
	UserAgent string
}

// PeerSnapshot 单个 WebSocket 连接的只读运行快照
type PeerSnapshot struct {
	IP               string `json:"ip"`
	UserAgent        string `json:"user_agent,omitempty"`
	ConnectedAt      string `json:"connected_at"`
	LastPongAt       string `json:"last_pong_at,omitempty"`
	MessagesSent     uint64 `json:"messages_sent"`
	MessagesReceived uint64 `json:"messages_received"`
}

// PeerConn 封装带写锁与统计的 WebSocket 连接
type PeerConn struct {
	conn        *websocket.Conn
	writeMu     sync.Mutex
	ip          string
	userAgent   string
	connectedAt time.Time
	lastPongAt  atomic.Int64
	sentCount   atomic.Uint64
	recvCount   atomic.Uint64
}

// NewPeerConn 创建 WebSocket 连接封装
func NewPeerConn(conn *websocket.Conn, meta PeerMeta) *PeerConn {
	return &PeerConn{
		conn:        conn,
		ip:          meta.IP,
		userAgent:   meta.UserAgent,
		connectedAt: time.Now(),
	}
}

// RecordReceived 记录收到一条信令消息
func (p *PeerConn) RecordReceived() {
	p.recvCount.Add(1)
}

// RecordPong 记录最近一次心跳响应时间
func (p *PeerConn) RecordPong() {
	p.lastPongAt.Store(time.Now().UnixNano())
}

// Snapshot 返回连接运行快照
func (p *PeerConn) Snapshot() PeerSnapshot {
	snap := PeerSnapshot{
		IP:               p.ip,
		UserAgent:        p.userAgent,
		ConnectedAt:      p.connectedAt.Format(time.RFC3339),
		MessagesSent:     p.sentCount.Load(),
		MessagesReceived: p.recvCount.Load(),
	}
	if pongNS := p.lastPongAt.Load(); pongNS > 0 {
		snap.LastPongAt = time.Unix(0, pongNS).Format(time.RFC3339)
	}
	return snap
}

// SendJSON 线程安全发送信令消息
func (p *PeerConn) SendJSON(msg types.Envelope) error {
	p.writeMu.Lock()
	defer p.writeMu.Unlock()
	if err := p.conn.SetWriteDeadline(time.Now().Add(8 * time.Second)); err != nil {
		return err
	}
	if err := p.conn.WriteJSON(msg); err != nil {
		return err
	}
	p.sentCount.Add(1)
	return nil
}

// SendPing 发送 WebSocket Ping 控制帧
func (p *PeerConn) SendPing() error {
	p.writeMu.Lock()
	defer p.writeMu.Unlock()
	return p.conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(5*time.Second))
}

// Close 关闭底层连接
func (p *PeerConn) Close() error {
	p.writeMu.Lock()
	defer p.writeMu.Unlock()
	return p.conn.Close()
}

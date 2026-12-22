package cast

import (
	"fmt"
	"net/http"
	"sort"
	"sync"
	"time"

	"github.com/SHXZ-OSS/Cast/logger"
	"github.com/SHXZ-OSS/Cast/types"
	"github.com/SHXZ-OSS/Cast/utils"
)

const (
	codeLength      = 6
	approvalTimeout = 30 * time.Second
)

// Session 表示一次发射端与接收端之间的投屏会话
type Session struct {
	ID              string
	PairCode        string
	Room            *Room
	Sender          *PeerConn
	ClientType      string
	Source          string
	HasAudio        bool
	AudioMode       string
	StartedAt       time.Time
	ApprovedAt      time.Time
	LastSignalAt    time.Time
	OfferCount      int
	AnswerCount     int
	CandidateCount  int
	MetaUpdateCount int
	approvalTimer   *time.Timer
}

// Room 表示一个在线接收端及其 6 位投屏码
type Room struct {
	Code             string
	Receiver         *PeerConn
	ReceiverName     string
	ReceiverUsername string
	RequireApproval  bool
	CreatedAt        time.Time
	LastActivityAt   time.Time
	Active           *Session
	Pending          *Session
}

// RoomListItem 系统状态页在线接收端列表项（轻量摘要）
type RoomListItem struct {
	Code         string `json:"code"`
	ReceiverName string `json:"receiver_name"`
	State        string `json:"state"`
	CreatedAt    string `json:"created_at"`
}

// SignalStatsSnapshot 服务端转发的信令统计
type SignalStatsSnapshot struct {
	Offers      int    `json:"offers"`
	Answers     int    `json:"answers"`
	Candidates  int    `json:"candidates"`
	MetaUpdates int    `json:"meta_updates"`
	LastAt      string `json:"last_at,omitempty"`
}

// SessionDetail 单个投屏会话的完整服务端状态快照
type SessionDetail struct {
	ID         string              `json:"id"`
	State      string              `json:"state"`
	PairCode   string              `json:"pair_code,omitempty"`
	ClientType string              `json:"client_type"`
	Source     string              `json:"source"`
	HasAudio   bool                `json:"has_audio"`
	AudioMode  string              `json:"audio_mode"`
	StartedAt  string              `json:"started_at"`
	ApprovedAt string              `json:"approved_at,omitempty"`
	Signals    SignalStatsSnapshot `json:"signals"`
	Sender     PeerSnapshot        `json:"sender"`
}

// RoomDetail 单个在线接收端房间的完整服务端状态快照
type RoomDetail struct {
	Code             string         `json:"code"`
	State            string         `json:"state"`
	ReceiverName     string         `json:"receiver_name"`
	ReceiverUsername string         `json:"receiver_username"`
	RequireApproval  bool           `json:"require_approval"`
	CreatedAt        string         `json:"created_at"`
	LastActivityAt   string         `json:"last_activity_at"`
	Receiver         PeerSnapshot   `json:"receiver"`
	ActiveSession    *SessionDetail `json:"active_session,omitempty"`
	PendingSession   *SessionDetail `json:"pending_session,omitempty"`
}

// Hub 投屏房间与信令路由中心
type Hub struct {
	mu      sync.RWMutex
	rooms   map[string]*Room
	senders map[*PeerConn]*Session
}

// Global 全局信令中心实例
var Global = NewHub()

// NewHub 创建投屏信令中心
func NewHub() *Hub {
	return &Hub{
		rooms:   make(map[string]*Room),
		senders: make(map[*PeerConn]*Session),
	}
}

type outbound struct {
	peer *PeerConn
	msg  types.Envelope
}

func deliver(items []outbound) {
	for _, item := range items {
		if item.peer == nil {
			continue
		}
		if err := item.peer.SendJSON(item.msg); err != nil {
			logger.Debugf("[CastHub] 发送消息 %s 失败: %v", item.msg.Type, err)
		}
	}
}

// RegisterReceiver 注册在线接收端并分配 6 位无歧义投屏码
func (h *Hub) RegisterReceiver(
	peer *PeerConn,
	username, receiverName string,
	requireApproval bool,
) (*Room, error) {
	receiverName = sanitizeLabel(receiverName, "接收端", 64)
	now := time.Now()

	h.mu.Lock()
	code, err := h.allocateCodeLocked()
	if err != nil {
		h.mu.Unlock()
		return nil, err
	}
	room := &Room{
		Code:             code,
		Receiver:         peer,
		ReceiverName:     receiverName,
		ReceiverUsername: username,
		RequireApproval:  requireApproval,
		CreatedAt:        now,
		LastActivityAt:   now,
	}
	h.rooms[code] = room
	h.mu.Unlock()

	logger.Debugf("[CastHub] 接收端上线: code=%s name=%q user=%s approval=%v", code, receiverName, username, requireApproval)
	deliver([]outbound{{peer: peer, msg: roomReadyEnvelope(room)}})
	return room, nil
}

// UnregisterReceiver 注销接收端并通知关联发射端
func (h *Hub) UnregisterReceiver(room *Room) {
	if room == nil {
		return
	}

	var notifications []outbound

	h.mu.Lock()
	if current, ok := h.rooms[room.Code]; ok && current == room {
		delete(h.rooms, room.Code)
	}
	if room.Active != nil {
		active := room.Active
		room.Active = nil
		delete(h.senders, active.Sender)
		notifications = append(notifications, outbound{
			peer: active.Sender,
			msg: types.Envelope{
				Type:      "cast:ended",
				SessionID: active.ID,
				Reason:    "receiver_offline",
				Message:   "接收端已关闭或离线",
			},
		})
	}
	if room.Pending != nil {
		pending := room.Pending
		room.Pending = nil
		if pending.approvalTimer != nil {
			pending.approvalTimer.Stop()
			pending.approvalTimer = nil
		}
		delete(h.senders, pending.Sender)
		notifications = append(notifications, outbound{
			peer: pending.Sender,
			msg: types.Envelope{
				Type:      "cast:rejected",
				SessionID: pending.ID,
				Reason:    "receiver_offline",
				Message:   "接收端已关闭或离线",
			},
		})
	}
	h.mu.Unlock()

	logger.Debugf("[CastHub] 接收端离线: code=%s", room.Code)
	deliver(notifications)
}

// SetApproval 切换接收端投屏审批开关
func (h *Hub) SetApproval(room *Room, requireApproval bool) {
	if room == nil {
		return
	}
	h.mu.Lock()
	room.RequireApproval = requireApproval
	room.LastActivityAt = time.Now()
	msg := types.Envelope{
		Type:            "room:updated",
		Code:            room.Code,
		ReceiverName:    room.ReceiverName,
		RequireApproval: new(room.RequireApproval),
	}
	peer := room.Receiver
	h.mu.Unlock()

	deliver([]outbound{{peer: peer, msg: msg}})
}

// UpdateReceiverName 更新接收端展示名称
func (h *Hub) UpdateReceiverName(room *Room, name string) {
	if room == nil {
		return
	}
	name = sanitizeLabel(name, room.ReceiverName, 64)
	h.mu.Lock()
	room.ReceiverName = name
	room.LastActivityAt = time.Now()
	msg := types.Envelope{
		Type:            "room:updated",
		Code:            room.Code,
		ReceiverName:    room.ReceiverName,
		RequireApproval: new(room.RequireApproval),
	}
	peer := room.Receiver
	h.mu.Unlock()

	deliver([]outbound{{peer: peer, msg: msg}})
}

// RefreshCode 重新分配投屏码并断开已有会话
func (h *Hub) RefreshCode(room *Room) error {
	if room == nil {
		return nil
	}
	var notifications []outbound

	h.mu.Lock()
	if current, ok := h.rooms[room.Code]; !ok || current != room {
		h.mu.Unlock()
		return nil
	}
	newCode, err := h.allocateCodeLocked()
	if err != nil {
		h.mu.Unlock()
		return err
	}
	delete(h.rooms, room.Code)
	room.Code = newCode
	room.LastActivityAt = time.Now()
	h.rooms[newCode] = room

	if room.Active != nil {
		active := room.Active
		room.Active = nil
		delete(h.senders, active.Sender)
		notifications = append(notifications, outbound{
			peer: active.Sender,
			msg: types.Envelope{
				Type:      "cast:ended",
				SessionID: active.ID,
				Reason:    "code_refreshed",
				Message:   "接收端已刷新投屏码",
			},
		})
	}
	if room.Pending != nil {
		pending := room.Pending
		room.Pending = nil
		if pending.approvalTimer != nil {
			pending.approvalTimer.Stop()
			pending.approvalTimer = nil
		}
		delete(h.senders, pending.Sender)
		notifications = append(notifications, outbound{
			peer: pending.Sender,
			msg: types.Envelope{
				Type:      "cast:rejected",
				SessionID: pending.ID,
				Reason:    "code_refreshed",
				Message:   "接收端已刷新投屏码",
			},
		})
	}
	notifications = append(notifications, outbound{
		peer: room.Receiver,
		msg:  roomReadyEnvelope(room),
	})
	h.mu.Unlock()

	deliver(notifications)
	return nil
}

// ListRooms 返回当前所有在线接收端的轻量列表
func (h *Hub) ListRooms() []RoomListItem {
	h.mu.RLock()
	rooms := make([]RoomListItem, 0, len(h.rooms))
	for _, room := range h.rooms {
		rooms = append(rooms, RoomListItem{
			Code:         room.Code,
			ReceiverName: room.ReceiverName,
			State:        roomState(room),
			CreatedAt:    room.CreatedAt.Format(time.RFC3339),
		})
	}
	h.mu.RUnlock()

	sort.Slice(rooms, func(i, j int) bool {
		if rooms[i].State != rooms[j].State {
			return stateRank(rooms[i].State) < stateRank(rooms[j].State)
		}
		return rooms[i].CreatedAt > rooms[j].CreatedAt
	})
	return rooms
}

// GetRoomDetail 按投屏码获取单个接收端房间的完整服务端运行状态
func (h *Hub) GetRoomDetail(rawCode string) (RoomDetail, bool) {
	code := NormalizeCode(rawCode)
	h.mu.RLock()
	room, ok := h.rooms[code]
	if !ok {
		h.mu.RUnlock()
		return RoomDetail{}, false
	}
	detail := RoomDetail{
		Code:             room.Code,
		State:            roomState(room),
		ReceiverName:     room.ReceiverName,
		ReceiverUsername: room.ReceiverUsername,
		RequireApproval:  room.RequireApproval,
		CreatedAt:        room.CreatedAt.Format(time.RFC3339),
		LastActivityAt:   room.LastActivityAt.Format(time.RFC3339),
		Receiver:         room.Receiver.Snapshot(),
	}
	if room.Active != nil {
		detail.ActiveSession = snapshotSessionDetail(room.Active, "casting")
	}
	if room.Pending != nil {
		detail.PendingSession = snapshotSessionDetail(room.Pending, "pending")
	}
	h.mu.RUnlock()
	return detail, true
}

func roomState(room *Room) string {
	if room.Active != nil {
		return "casting"
	}
	if room.Pending != nil {
		return "pending"
	}
	return "idle"
}

func stateRank(state string) int {
	switch state {
	case "casting":
		return 0
	case "pending":
		return 1
	default:
		return 2
	}
}

func snapshotSessionDetail(sess *Session, state string) *SessionDetail {
	detail := &SessionDetail{
		ID:         sess.ID,
		State:      state,
		PairCode:   sess.PairCode,
		ClientType: sess.ClientType,
		Source:     sess.Source,
		HasAudio:   sess.HasAudio,
		AudioMode:  sess.AudioMode,
		StartedAt:  sess.StartedAt.Format(time.RFC3339),
		Signals: SignalStatsSnapshot{
			Offers:      sess.OfferCount,
			Answers:     sess.AnswerCount,
			Candidates:  sess.CandidateCount,
			MetaUpdates: sess.MetaUpdateCount,
		},
		Sender: sess.Sender.Snapshot(),
	}
	if !sess.ApprovedAt.IsZero() {
		detail.ApprovedAt = sess.ApprovedAt.Format(time.RFC3339)
	}
	if !sess.LastSignalAt.IsZero() {
		detail.Signals.LastAt = sess.LastSignalAt.Format(time.RFC3339)
	}
	return detail
}

// CloseAll 关闭全部活跃 WebSocket 连接
func (h *Hub) CloseAll() {
	h.mu.Lock()
	peers := make([]*PeerConn, 0, len(h.rooms)+len(h.senders))
	for _, room := range h.rooms {
		peers = append(peers, room.Receiver)
		if room.Pending != nil && room.Pending.approvalTimer != nil {
			room.Pending.approvalTimer.Stop()
		}
	}
	for sender := range h.senders {
		peers = append(peers, sender)
	}
	h.rooms = make(map[string]*Room)
	h.senders = make(map[*PeerConn]*Session)
	h.mu.Unlock()

	for _, peer := range peers {
		if err := peer.Close(); err != nil {
			logger.Debugf("[CastHub] 关闭连接失败: %v", err)
		}
	}
}

func (h *Hub) allocateCodeLocked() (string, error) {
	for range 32 {
		code, err := utils.GenerateCastCode(codeLength)
		if err != nil {
			return "", fmt.Errorf("生成投屏码失败: %w", err)
		}
		if _, exists := h.rooms[code]; !exists {
			return code, nil
		}
	}
	return "", utils.NewError(http.StatusServiceUnavailable, "投屏码池繁忙，请重试")
}

func roomReadyEnvelope(room *Room) types.Envelope {
	return types.Envelope{
		Type:            "room:ready",
		Code:            room.Code,
		ReceiverName:    room.ReceiverName,
		RequireApproval: new(room.RequireApproval),
	}
}

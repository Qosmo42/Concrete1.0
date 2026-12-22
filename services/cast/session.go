package cast

import (
	"time"

	challengesvc "github.com/SHXZ-OSS/Cast/services/challenge"
	"github.com/SHXZ-OSS/Cast/services/rtc"
	"github.com/SHXZ-OSS/Cast/types"
	"github.com/SHXZ-OSS/Cast/utils"
)

// InspectRoom 校验挑战凭证后查询投屏码房间状态
func (h *Hub) InspectRoom(rawCode, challengePayload string) (types.RoomSummary, error) {
	if err := challengesvc.VerifyEncoded(challengePayload); err != nil {
		return types.RoomSummary{}, err
	}
	code := NormalizeCode(rawCode)
	if len(code) != codeLength {
		return types.RoomSummary{Exists: false, Code: code}, nil
	}

	h.mu.RLock()
	room, ok := h.rooms[code]
	if !ok {
		h.mu.RUnlock()
		return types.RoomSummary{Exists: false, Code: code}, nil
	}
	summary := types.RoomSummary{
		Exists:          true,
		Code:            room.Code,
		ReceiverName:    room.ReceiverName,
		RequireApproval: room.RequireApproval,
		Busy:            room.Active != nil || room.Pending != nil,
	}
	h.mu.RUnlock()
	return summary, nil
}

// JoinRoom 发射端通过投屏码与 PoW 挑战加入接收端
func (h *Hub) JoinRoom(sender *PeerConn, req types.Envelope) {
	if err := challengesvc.VerifyEncoded(req.ChallengePayload); err != nil {
		deliver([]outbound{{
			peer: sender,
			msg: types.Envelope{
				Type:      "cast:error",
				ErrorCode: "challenge_failed",
				Message:   err.Error(),
			},
		}})
		return
	}

	code := NormalizeCode(req.Code)
	if len(code) != codeLength {
		deliver([]outbound{{
			peer: sender,
			msg: types.Envelope{
				Type:      "cast:error",
				ErrorCode: "invalid_code",
				Message:   "请输入完整的 6 位投屏码",
			},
		}})
		return
	}

	clientType := normalizeClientType(req.ClientType)
	source := normalizeSource(req.Source)
	audioMode := normalizeAudioMode(req.AudioMode, req.HasAudio)
	hasAudio := audioMode != types.AudioModeOff

	var notifications []outbound

	h.mu.Lock()
	notifications = append(notifications, h.detachSenderLocked(sender, "rejoined", "发射端切换了投屏目标")...)

	room, ok := h.rooms[code]
	if !ok {
		h.mu.Unlock()
		deliver(append(notifications, outbound{
			peer: sender,
			msg: types.Envelope{
				Type:      "cast:error",
				ErrorCode: "room_not_found",
				Message:   "投屏码不存在或接收端已离线",
			},
		}))
		return
	}

	if room.Active != nil {
		h.mu.Unlock()
		deliver(append(notifications, outbound{
			peer: sender,
			msg: types.Envelope{
				Type:      "cast:error",
				ErrorCode: "room_busy",
				Message:   "当前已有设备正在投屏，请等待结束后再试",
			},
		}))
		return
	}

	if room.Pending != nil {
		h.mu.Unlock()
		deliver(append(notifications, outbound{
			peer: sender,
			msg: types.Envelope{
				Type:      "cast:error",
				ErrorCode: "room_busy",
				Message:   "当前已有设备正在等待接收端确认，请稍后再试",
			},
		}))
		return
	}

	sess := &Session{
		ID:         utils.ID(),
		Room:       room,
		Sender:     sender,
		ClientType: clientType,
		Source:     source,
		HasAudio:   hasAudio,
		AudioMode:  audioMode,
		StartedAt:  time.Now(),
	}

	if room.RequireApproval {
		pairCode, err := utils.GenerateNumericCode(codeLength)
		if err != nil {
			h.mu.Unlock()
			deliver(append(notifications, outbound{
				peer: sender,
				msg: types.Envelope{
					Type:      "cast:error",
					ErrorCode: "pair_code_failed",
					Message:   "生成配对码失败，请重试",
				},
			}))
			return
		}
		h.senders[sender] = sess
		sess.PairCode = pairCode
		room.Pending = sess
		room.LastActivityAt = time.Now()
		sess.approvalTimer = time.AfterFunc(approvalTimeout, func() {
			h.expirePending(room, sess.ID)
		})
		notifications = append(notifications,
			outbound{
				peer: sender,
				msg: types.Envelope{
					Type:         "cast:waiting_approval",
					SessionID:    sess.ID,
					PairCode:     sess.PairCode,
					ReceiverName: room.ReceiverName,
					Message:      "等待接收端确认投屏请求",
				},
			},
			outbound{
				peer: room.Receiver,
				msg: types.Envelope{
					Type:       "cast:request",
					SessionID:  sess.ID,
					PairCode:   sess.PairCode,
					ClientType: sess.ClientType,
					Source:     sess.Source,
					HasAudio:   new(sess.HasAudio),
					AudioMode:  sess.AudioMode,
				},
			},
		)
	} else {
		h.senders[sender] = sess
		notifications = append(notifications, h.activateSessionLocked(room, sess)...)
	}
	h.mu.Unlock()

	deliver(notifications)
}

// ApproveCast 接收端同意待确认投屏请求
func (h *Hub) ApproveCast(room *Room, sessionID string) {
	if room == nil || sessionID == "" {
		return
	}
	var notifications []outbound

	h.mu.Lock()
	sess := room.Pending
	if sess == nil || sess.ID != sessionID {
		h.mu.Unlock()
		return
	}
	if sess.approvalTimer != nil {
		sess.approvalTimer.Stop()
		sess.approvalTimer = nil
	}
	room.Pending = nil
	if room.Active != nil {
		delete(h.senders, sess.Sender)
		notifications = append(notifications, outbound{
			peer: sess.Sender,
			msg: types.Envelope{
				Type:      "cast:rejected",
				SessionID: sess.ID,
				Reason:    "room_busy",
				Message:   "当前已有设备正在投屏，请等待结束后再试",
			},
		})
	} else {
		notifications = append(notifications, h.activateSessionLocked(room, sess)...)
	}
	h.mu.Unlock()

	deliver(notifications)
}

// RejectCast 接收端拒绝待确认投屏请求
func (h *Hub) RejectCast(room *Room, sessionID, reason string) {
	if room == nil || sessionID == "" {
		return
	}
	if reason == "" {
		reason = "rejected_by_receiver"
	}
	var notifications []outbound

	h.mu.Lock()
	sess := room.Pending
	if sess != nil && sess.ID == sessionID {
		if sess.approvalTimer != nil {
			sess.approvalTimer.Stop()
			sess.approvalTimer = nil
		}
		room.Pending = nil
		room.LastActivityAt = time.Now()
		delete(h.senders, sess.Sender)
		notifications = append(notifications, outbound{
			peer: sess.Sender,
			msg: types.Envelope{
				Type:      "cast:rejected",
				SessionID: sess.ID,
				Reason:    reason,
				Message:   "接收端拒绝了本次投屏请求",
			},
		})
	}
	h.mu.Unlock()

	deliver(notifications)
}

// KickCast 接收端断开当前投屏连接
func (h *Hub) KickCast(room *Room, sessionID, reason string) {
	if room == nil {
		return
	}
	if reason == "" {
		reason = "kicked_by_receiver"
	}
	var notifications []outbound

	h.mu.Lock()
	if room.Active != nil && (sessionID == "" || room.Active.ID == sessionID) {
		active := room.Active
		room.Active = nil
		room.LastActivityAt = time.Now()
		delete(h.senders, active.Sender)
		notifications = append(notifications,
			outbound{
				peer: active.Sender,
				msg: types.Envelope{
					Type:      "cast:ended",
					SessionID: active.ID,
					Reason:    reason,
					Message:   "接收端已结束本次投屏",
				},
			},
			outbound{
				peer: room.Receiver,
				msg: types.Envelope{
					Type:      "cast:ended",
					SessionID: active.ID,
					Reason:    reason,
					Message:   "已断开当前投屏",
				},
			},
		)
	}
	h.mu.Unlock()

	deliver(notifications)
}

// DisconnectSender 断开并清理发射端会话
func (h *Hub) DisconnectSender(sender *PeerConn, reason string) {
	if reason == "" {
		reason = "sender_disconnected"
	}
	h.mu.Lock()
	notifications := h.detachSenderLocked(sender, reason, "发射端已结束投屏")
	h.mu.Unlock()
	deliver(notifications)
}

func (h *Hub) expirePending(room *Room, sessionID string) {
	var notifications []outbound

	h.mu.Lock()
	sess := room.Pending
	if sess != nil && sess.ID == sessionID {
		room.Pending = nil
		room.LastActivityAt = time.Now()
		delete(h.senders, sess.Sender)
		notifications = append(notifications,
			outbound{
				peer: sess.Sender,
				msg: types.Envelope{
					Type:      "cast:rejected",
					SessionID: sess.ID,
					Reason:    "approval_timeout",
					Message:   "等待接收端确认超时",
				},
			},
			outbound{
				peer: room.Receiver,
				msg: types.Envelope{
					Type:      "cast:request_cancelled",
					SessionID: sess.ID,
					Reason:    "approval_timeout",
				},
			},
		)
	}
	h.mu.Unlock()

	deliver(notifications)
}

func (h *Hub) activateSessionLocked(room *Room, sess *Session) []outbound {
	var notifications []outbound
	now := time.Now()
	sess.ApprovedAt = now
	room.LastActivityAt = now
	room.Active = sess

	receiverICE := rtc.ICEServers("r-" + sess.ID)
	senderICE := rtc.ICEServers("s-" + sess.ID)

	notifications = append(notifications,
		outbound{
			peer: room.Receiver,
			msg: types.Envelope{
				Type:       "cast:accepted",
				SessionID:  sess.ID,
				PairCode:   sess.PairCode,
				ClientType: sess.ClientType,
				Source:     sess.Source,
				HasAudio:   new(sess.HasAudio),
				AudioMode:  sess.AudioMode,
				ICEServers: receiverICE,
			},
		},
		outbound{
			peer: sess.Sender,
			msg: types.Envelope{
				Type:         "cast:accepted",
				SessionID:    sess.ID,
				ReceiverName: room.ReceiverName,
				ICEServers:   senderICE,
			},
		},
	)
	return notifications
}

func (h *Hub) detachSenderLocked(sender *PeerConn, reason, message string) []outbound {
	sess, ok := h.senders[sender]
	if !ok {
		return nil
	}
	delete(h.senders, sender)
	room := sess.Room
	if room == nil {
		return nil
	}
	if room.Active == sess {
		room.Active = nil
		room.LastActivityAt = time.Now()
		return []outbound{{
			peer: room.Receiver,
			msg: types.Envelope{
				Type:      "cast:ended",
				SessionID: sess.ID,
				Reason:    reason,
				Message:   message,
			},
		}}
	}
	if room.Pending == sess {
		if sess.approvalTimer != nil {
			sess.approvalTimer.Stop()
			sess.approvalTimer = nil
		}
		room.Pending = nil
		room.LastActivityAt = time.Now()
		return []outbound{{
			peer: room.Receiver,
			msg: types.Envelope{
				Type:      "cast:request_cancelled",
				SessionID: sess.ID,
				Reason:    reason,
			},
		}}
	}
	return nil
}

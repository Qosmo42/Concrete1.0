package cast

import (
	"time"

	"github.com/SHXZ-OSS/Cast/types"
)

// RelayFromSender 转发来自发射端的 WebRTC 信令与状态元数据
func (h *Hub) RelayFromSender(sender *PeerConn, msg types.Envelope) {
	var notifications []outbound

	h.mu.Lock()
	sess, ok := h.senders[sender]
	if ok && sess.Room != nil && sess.Room.Active == sess &&
		(msg.SessionID == "" || msg.SessionID == sess.ID) {
		now := time.Now()
		sess.LastSignalAt = now
		sess.Room.LastActivityAt = now
		msg.SessionID = sess.ID
		switch msg.Type {
		case "signal:offer":
			sess.OfferCount++
		case "signal:candidate":
			sess.CandidateCount++
		case "cast:meta":
			sess.MetaUpdateCount++
			if msg.Source != "" {
				sess.Source = normalizeSource(msg.Source)
				msg.Source = sess.Source
			}
			if msg.AudioMode != "" || msg.HasAudio != nil {
				sess.AudioMode = normalizeAudioMode(msg.AudioMode, msg.HasAudio)
				sess.HasAudio = sess.AudioMode != types.AudioModeOff
				msg.AudioMode = sess.AudioMode
				msg.HasAudio = new(sess.HasAudio)
			}
		}
		notifications = append(notifications, outbound{peer: sess.Room.Receiver, msg: msg})
	}
	h.mu.Unlock()

	deliver(notifications)
}

// RelayFromReceiver 转发来自接收端的 WebRTC 信令
func (h *Hub) RelayFromReceiver(room *Room, msg types.Envelope) {
	if room == nil {
		return
	}
	var notifications []outbound

	h.mu.Lock()
	if room.Active != nil && (msg.SessionID == "" || msg.SessionID == room.Active.ID) {
		now := time.Now()
		room.Active.LastSignalAt = now
		room.LastActivityAt = now
		switch msg.Type {
		case "signal:answer":
			room.Active.AnswerCount++
		case "signal:candidate":
			room.Active.CandidateCount++
		}
		msg.SessionID = room.Active.ID
		notifications = append(notifications, outbound{peer: room.Active.Sender, msg: msg})
	}
	h.mu.Unlock()

	deliver(notifications)
}

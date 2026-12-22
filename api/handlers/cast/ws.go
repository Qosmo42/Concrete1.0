package cast

import (
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"

	"github.com/SHXZ-OSS/Cast/api/middlewares"
	"github.com/SHXZ-OSS/Cast/config"
	"github.com/SHXZ-OSS/Cast/logger"
	castsvc "github.com/SHXZ-OSS/Cast/services/cast"
	"github.com/SHXZ-OSS/Cast/types"
	"github.com/SHXZ-OSS/Cast/utils"
)

const (
	wsReadLimit  = 1 << 20
	wsPongWait   = 60 * time.Second
	wsPingPeriod = 25 * time.Second
)

var receiverUpgrader = websocket.Upgrader{
	ReadBufferSize:  4096,
	WriteBufferSize: 4096,
	CheckOrigin:     checkBrowserOrigin,
}

var senderUpgrader = websocket.Upgrader{
	ReadBufferSize:  4096,
	WriteBufferSize: 4096,
	CheckOrigin:     checkSenderOrigin,
}

func checkBrowserOrigin(r *http.Request) bool {
	origin := strings.TrimSuffix(r.Header.Get("Origin"), "/")
	if origin == "" {
		return true
	}
	if origin == utils.RequestOrigin(r) {
		return true
	}
	if pub := normalizeOrigin(config.Get().Server.PublicURL); pub != "" && origin == pub {
		return true
	}
	return config.IsDebug() && isLocalOrigin(origin)
}

func checkSenderOrigin(r *http.Request) bool {
	origin := strings.TrimSuffix(r.Header.Get("Origin"), "/")
	if origin == "" {
		return true
	}
	return checkBrowserOrigin(r)
}

func normalizeOrigin(raw string) string {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Scheme == "" || u.Host == "" {
		return ""
	}
	return u.Scheme + "://" + u.Host
}

func isLocalOrigin(origin string) bool {
	u, err := url.Parse(origin)
	if err != nil {
		return false
	}
	host := u.Hostname()
	return host == "localhost" || host == "127.0.0.1" || host == "::1"
}

// ReceiveWS 处理接收端 WebSocket 信令连接
func ReceiveWS(c *gin.Context) {
	user, ok := middlewares.GetUserFromContext(c)
	if !ok {
		utils.RespondError(c, utils.NewError(http.StatusUnauthorized, "未登录"))
		return
	}

	requireApproval := strings.EqualFold(c.Query("require_approval"), "true") || c.Query("require_approval") == "1"
	receiverLabel := strings.TrimSpace(c.Query("label"))
	if receiverLabel == "" {
		receiverLabel = user.DisplayName
	}

	conn, err := receiverUpgrader.Upgrade(c.Writer, c.Request, nil)
	if err != nil {
		logger.Debugf("接收端 WebSocket 升级失败: %v", err)
		return
	}

	peer := castsvc.NewPeerConn(conn, castsvc.PeerMeta{
		IP:        c.ClientIP(),
		UserAgent: c.Request.UserAgent(),
	})
	room, err := castsvc.Global.RegisterReceiver(peer, user.Username, receiverLabel, requireApproval)
	if err != nil {
		if sendErr := peer.SendJSON(types.Envelope{
			Type:      "cast:error",
			ErrorCode: "room_create_failed",
			Message:   err.Error(),
		}); sendErr != nil {
			logger.Debugf("[ReceiveWS] 发送建房错误失败: %v", sendErr)
		}
		if closeErr := peer.Close(); closeErr != nil {
			logger.Debugf("[ReceiveWS] 关闭连接失败: %v", closeErr)
		}
		return
	}
	defer func() {
		castsvc.Global.UnregisterReceiver(room)
		if closeErr := peer.Close(); closeErr != nil {
			logger.Debugf("[ReceiveWS] 关闭连接失败: %v", closeErr)
		}
	}()

	stopPing := startWSPinger(conn, peer)
	defer close(stopPing)

	for {
		var msg types.Envelope
		if err := conn.ReadJSON(&msg); err != nil {
			if !websocket.IsCloseError(err, websocket.CloseNormalClosure, websocket.CloseGoingAway) {
				logger.Debugf("[ReceiveWS] 连接关闭 (code=%s): %v", room.Code, err)
			}
			return
		}
		peer.RecordReceived()

		switch msg.Type {
		case "ping":
			if err := peer.SendJSON(types.Envelope{Type: "pong"}); err != nil {
				logger.Debugf("[WS] 发送 pong 失败: %v", err)
			}
		case "room:set_approval":
			if msg.RequireApproval != nil {
				castsvc.Global.SetApproval(room, *msg.RequireApproval)
			}
		case "room:set_name":
			if msg.ReceiverName != "" {
				castsvc.Global.UpdateReceiverName(room, msg.ReceiverName)
			}
		case "room:refresh_code":
			if err := castsvc.Global.RefreshCode(room); err != nil {
				if sendErr := peer.SendJSON(types.Envelope{
					Type:      "cast:error",
					ErrorCode: "refresh_failed",
					Message:   err.Error(),
				}); sendErr != nil {
					logger.Debugf("[ReceiveWS] 发送刷新失败通知失败: %v", sendErr)
				}
			}
		case "cast:approve":
			castsvc.Global.ApproveCast(room, msg.SessionID)
		case "cast:reject":
			castsvc.Global.RejectCast(room, msg.SessionID, msg.Reason)
		case "cast:kick":
			castsvc.Global.KickCast(room, msg.SessionID, msg.Reason)
		case "signal:answer", "signal:candidate", "cast:request_software_video":
			castsvc.Global.RelayFromReceiver(room, msg)
		}
	}
}

// SendWS 处理发射端 WebSocket 信令连接
func SendWS(c *gin.Context) {
	conn, err := senderUpgrader.Upgrade(c.Writer, c.Request, nil)
	if err != nil {
		logger.Debugf("发射端 WebSocket 升级失败: %v", err)
		return
	}

	peer := castsvc.NewPeerConn(conn, castsvc.PeerMeta{
		IP:        c.ClientIP(),
		UserAgent: c.Request.UserAgent(),
	})
	defer func() {
		castsvc.Global.DisconnectSender(peer, "sender_disconnected")
		if closeErr := peer.Close(); closeErr != nil {
			logger.Debugf("[SendWS] 关闭连接失败: %v", closeErr)
		}
	}()

	stopPing := startWSPinger(conn, peer)
	defer close(stopPing)

	for {
		var msg types.Envelope
		if err := conn.ReadJSON(&msg); err != nil {
			if !websocket.IsCloseError(err, websocket.CloseNormalClosure, websocket.CloseGoingAway) {
				logger.Debugf("[SendWS] 连接关闭: %v", err)
			}
			return
		}
		peer.RecordReceived()

		switch msg.Type {
		case "ping":
			if err := peer.SendJSON(types.Envelope{Type: "pong"}); err != nil {
				logger.Debugf("[WS] 发送 pong 失败: %v", err)
			}
		case "cast:join":
			castsvc.Global.JoinRoom(peer, msg)
		case "cast:stop":
			castsvc.Global.DisconnectSender(peer, "sender_stopped")
		case "signal:offer", "signal:candidate", "cast:meta":
			castsvc.Global.RelayFromSender(peer, msg)
		}
	}
}

func startWSPinger(conn *websocket.Conn, peer *castsvc.PeerConn) chan struct{} {
	conn.SetReadLimit(wsReadLimit)
	if err := conn.SetReadDeadline(time.Now().Add(wsPongWait)); err != nil {
		logger.Debugf("[WS] 设置读超时失败: %v", err)
	}
	conn.SetPongHandler(func(string) error {
		peer.RecordPong()
		return conn.SetReadDeadline(time.Now().Add(wsPongWait))
	})

	done := make(chan struct{})
	go func() {
		defer logger.RecoverPanic("WS Pinger")
		ticker := time.NewTicker(wsPingPeriod)
		defer ticker.Stop()
		for {
			select {
			case <-ticker.C:
				if err := peer.SendPing(); err != nil {
					if closeErr := peer.Close(); closeErr != nil {
						logger.Debugf("[WS] 心跳失败后关闭连接失败: %v", closeErr)
					}
					return
				}
			case <-done:
				return
			}
		}
	}()
	return done
}

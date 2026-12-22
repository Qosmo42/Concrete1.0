import { wsUrl } from "@/api/client";
import type { CastSenderMedia } from "@/services/rtc-sender";
import { SignalingSocket } from "@/services/signaling";
import type { MediaSource, QualityPreset } from "@/types/cast";

interface SenderSocketHandlers {
  onOpen: () => void;
  onWaiting: (receiverName: string, pairCode: string) => void;
  onAccepted: (sessionId: string, receiverName: string) => void;
  onRejected: (message?: string) => void;
  onEnded: (reason?: string, message?: string) => void;
  onError: (message?: string) => void;
  onClosed: () => void;
}

interface SenderSocketOptions {
  media: CastSenderMedia;
  quality: QualityPreset;
  getStream: () => MediaStream | null;
  getSource: () => MediaSource;
  handlers: SenderSocketHandlers;
}

// 构建发射端信令连接并把服务端消息分发给媒体引擎与会话状态回调
export function createSenderSocket(options: SenderSocketOptions): SignalingSocket {
  const { media, handlers } = options;
  return new SignalingSocket({
    buildUrl: () => wsUrl("/api/ws/send"),
    reconnect: false,
    onOpen: handlers.onOpen,
    onMessage: (msg) => {
      switch (msg.type) {
        case "cast:waiting_approval":
          handlers.onWaiting(msg.receiver_name || "接收端", msg.pair_code || "");
          break;
        case "cast:accepted": {
          const stream = options.getStream();
          if (!msg.session_id || !stream) return;
          handlers.onAccepted(msg.session_id, msg.receiver_name || "接收端");
          void media.startSession(
            msg.session_id,
            stream,
            msg.ice_servers ?? [],
            options.quality,
            options.getSource() === "screen",
          );
          break;
        }
        case "signal:answer":
          if (msg.session_id && msg.sdp) {
            void media.handleAnswer(msg.session_id, msg.sdp);
          }
          break;
        case "signal:candidate":
          if (msg.session_id && msg.candidate) {
            void media.handleCandidate(msg.session_id, msg.candidate);
          }
          break;
        case "cast:request_software_video":
          void media.fallbackToSoftwareVideo();
          break;
        case "cast:rejected":
          handlers.onRejected(msg.message);
          break;
        case "cast:ended":
          handlers.onEnded(msg.reason, msg.message);
          break;
        case "cast:error":
          handlers.onError(msg.message);
          break;
        default:
          break;
      }
    },
    onClose: handlers.onClosed,
  });
}

import { useCallback, useEffect, useRef, useState } from "react";
import { wsUrl } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { useNotice } from "@/contexts/NoticeContext";
import { useWebsite } from "@/contexts/WebsiteContext";
import { CastReceiverMedia } from "@/services/rtc-receiver";
import { SignalingSocket } from "@/services/signaling";
import type {
  ActiveCastPeer,
  PendingCastRequest,
  SignalingEnvelope,
  TransportMode,
} from "@/types/cast";
import { buildDefaultReceiverName } from "@/utils/deviceName";
import { readStorage, writeStorage } from "@/utils/storage";

const RECEIVER_NAME_KEY = "cast-receiver-name";
const REQUIRE_APPROVAL_KEY = "cast-require-approval";

export type ReceiverConnectionState = "connecting" | "ready" | "disconnected";

export function useReceiverSession(enabled: boolean) {
  const config = useWebsite();
  const { user } = useAuth();
  const { notify } = useNotice();

  const [wsState, setWsState] = useState<ReceiverConnectionState>("connecting");
  const [wasDisconnected, setWasDisconnected] = useState(false);
  const [code, setCode] = useState("");
  const [receiverName, setReceiverName] = useState(
    () =>
      readStorage(RECEIVER_NAME_KEY) ||
      buildDefaultReceiverName(user, config.auth_enabled),
  );
  const [requireApproval, setRequireApproval] = useState(
    () => readStorage(REQUIRE_APPROVAL_KEY) === "true",
  );
  const [pendingRequest, setPendingRequest] = useState<PendingCastRequest | null>(null);
  const [activePeer, setActivePeer] = useState<ActiveCastPeer | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [transport, setTransport] = useState<TransportMode>("idle");

  const socketRef = useRef<SignalingSocket | null>(null);
  const mediaRef = useRef<CastReceiverMedia | null>(null);
  const receiverNameRef = useRef(receiverName);
  const requireApprovalRef = useRef(requireApproval);

  useEffect(() => {
    receiverNameRef.current = receiverName;
  }, [receiverName]);

  useEffect(() => {
    requireApprovalRef.current = requireApproval;
  }, [requireApproval]);

  const sendSignal = useCallback((envelope: SignalingEnvelope) => {
    socketRef.current?.send(envelope);
  }, []);

  useEffect(() => {
    if (!enabled) return;

    const media = new CastReceiverMedia({
      sendSignal,
      onStream: setRemoteStream,
      onTransportChange: setTransport,
      onError: (msg) => notify(msg, "error"),
    });
    mediaRef.current = media;

    const handleMessage = (msg: SignalingEnvelope) => {
      switch (msg.type) {
        case "room:ready":
        case "room:updated": {
          if (msg.type === "room:ready") {
            setWasDisconnected(false);
            media.stop();
            setActivePeer(null);
            setPendingRequest(null);
          }
          if (msg.code) setCode(msg.code);
          if (msg.receiver_name) setReceiverName(msg.receiver_name);
          if (typeof msg.require_approval === "boolean") {
            setRequireApproval(msg.require_approval);
          }
          setWsState("ready");
          break;
        }
        case "cast:request": {
          if (!msg.session_id) return;
          setPendingRequest({
            sessionId: msg.session_id,
            pairCode: msg.pair_code,
            clientType: msg.client_type || "web",
            source: msg.source || "screen",
            hasAudio: Boolean(msg.has_audio),
            audioMode: msg.audio_mode || "off",
          });
          break;
        }
        case "cast:request_cancelled": {
          setPendingRequest((prev) =>
            prev && (!msg.session_id || prev.sessionId === msg.session_id) ? null : prev,
          );
          break;
        }
        case "cast:accepted": {
          if (!msg.session_id) return;
          setPendingRequest(null);
          setActivePeer({
            sessionId: msg.session_id,
            pairCode: msg.pair_code,
            clientType: msg.client_type || "web",
            source: msg.source || "screen",
            hasAudio: Boolean(msg.has_audio),
            audioMode: msg.audio_mode || "off",
          });
          media.startSession(msg.session_id, msg.ice_servers ?? []);
          break;
        }
        case "signal:offer": {
          if (msg.session_id && msg.sdp) {
            void media.handleOffer(msg.session_id, msg.sdp);
          }
          break;
        }
        case "signal:candidate": {
          if (msg.session_id && msg.candidate) {
            void media.handleCandidate(msg.session_id, msg.candidate);
          }
          break;
        }
        case "cast:meta": {
          setActivePeer((prev) =>
            prev
              ? {
                  ...prev,
                  source: msg.source || prev.source,
                  hasAudio:
                    typeof msg.has_audio === "boolean" ? msg.has_audio : prev.hasAudio,
                  audioMode: msg.audio_mode || prev.audioMode,
                }
              : prev,
          );
          break;
        }
        case "cast:ended": {
          media.stop();
          setActivePeer(null);
          setPendingRequest(null);
          if (msg.message && msg.reason !== "receiver_disconnected") {
            notify(msg.message, "info");
          }
          break;
        }
        case "cast:error": {
          if (msg.message) notify(msg.message, "error");
          break;
        }
        default:
          break;
      }
    };

    const socket = new SignalingSocket({
      buildUrl: () => {
        const query = new URLSearchParams({
          require_approval: String(requireApprovalRef.current),
          label: receiverNameRef.current,
        });
        return wsUrl(`/api/ws/receive?${query.toString()}`);
      },
      reconnect: true,
      onConnecting: () => setWsState("connecting"),
      onMessage: handleMessage,
      onClose: () => {
        setWsState("disconnected");
        setWasDisconnected(true);
        media.stop();
        setActivePeer(null);
        setPendingRequest(null);
      },
    });
    socketRef.current = socket;
    socket.connect();

    return () => {
      socket.close();
      socketRef.current = null;
      media.stop();
      mediaRef.current = null;
    };
  }, [enabled, notify, sendSignal]);

  const updateReceiverName = useCallback(
    (rawName: string) => {
      const cleaned = rawName.trim().slice(0, 48);
      if (!cleaned) return false;
      setReceiverName(cleaned);
      writeStorage(RECEIVER_NAME_KEY, cleaned);
      sendSignal({ type: "room:set_name", receiver_name: cleaned });
      notify("名称已更新", "success");
      return true;
    },
    [notify, sendSignal],
  );

  const toggleRequireApproval = useCallback(
    (checked: boolean) => {
      setRequireApproval(checked);
      writeStorage(REQUIRE_APPROVAL_KEY, String(checked));
      sendSignal({ type: "room:set_approval", require_approval: checked });
    },
    [sendSignal],
  );

  const refreshCode = useCallback(() => {
    sendSignal({ type: "room:refresh_code" });
    notify("投屏码已更新", "info");
  }, [notify, sendSignal]);

  const approveRequest = useCallback(() => {
    if (!pendingRequest) return;
    sendSignal({ type: "cast:approve", session_id: pendingRequest.sessionId });
    setPendingRequest(null);
  }, [pendingRequest, sendSignal]);

  const rejectRequest = useCallback(() => {
    if (!pendingRequest) return;
    sendSignal({ type: "cast:reject", session_id: pendingRequest.sessionId });
    setPendingRequest(null);
  }, [pendingRequest, sendSignal]);

  const disconnectPeer = useCallback(() => {
    sendSignal({ type: "cast:kick", session_id: activePeer?.sessionId });
    mediaRef.current?.stop();
    setActivePeer(null);
    setRemoteStream(null);
  }, [activePeer?.sessionId, sendSignal]);

  const getMediaStats = useCallback(async (): Promise<RTCStatsReport | null> => {
    return (await mediaRef.current?.getStats()) ?? null;
  }, []);

  const reconnect = useCallback(() => {
    socketRef.current?.reconnectNow();
  }, []);

  const isOffline =
    wsState === "disconnected" || (wsState === "connecting" && wasDisconnected);

  return {
    config,
    wsState,
    isOffline,
    code,
    receiverName,
    requireApproval,
    pendingRequest,
    activePeer,
    remoteStream,
    transport,
    updateReceiverName,
    toggleRequireApproval,
    refreshCode,
    reconnect,
    approveRequest,
    rejectRequest,
    disconnectPeer,
    getMediaStats,
  };
}

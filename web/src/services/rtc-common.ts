import type { IceServerConfig, SignalingEnvelope, TransportMode } from "@/types/cast";

const MAX_ICE_RESTART_ATTEMPTS = 3;
const DISCONNECT_GRACE_MS = 4000;
const CONNECT_TIMEOUT_MS = 10_000;

type RtcLinkState = "connected" | "failed" | "disconnected" | "pending";

function readRtcLinkState(pc: RTCPeerConnection): RtcLinkState {
  const connState = pc.connectionState;
  const iceState = pc.iceConnectionState;
  if (connState === "connected" || iceState === "connected" || iceState === "completed") {
    return "connected";
  }
  if (connState === "failed" || iceState === "failed") return "failed";
  if (connState === "disconnected" || iceState === "disconnected") return "disconnected";
  return "pending";
}

function clearWindowTimer(id: number | null): null {
  if (id !== null) {
    window.clearTimeout(id);
  }
  return null;
}

export type RtcRole = "offerer" | "answerer";

export interface RtcSessionCallbacks {
  sendSignal: (msg: SignalingEnvelope) => void;
  onTransportChange: (mode: TransportMode) => void;
  onError: (message: string) => void;
  onIceRestart?: (sessionId: string) => void;
  onTrack?: (event: RTCTrackEvent) => void;
}

export interface RtcOpenOptions {
  sessionId: string;
  iceServers: IceServerConfig[];
}

// 统一管理 Web 发射端与接收端的单连接 WebRTC 生命周期（STUN/TURN 并发选路与 ICE 重启恢复）
export class RtcSession {
  private readonly role: RtcRole;
  private readonly callbacks: RtcSessionCallbacks;

  private sessionId = "";
  private pc: RTCPeerConnection | null = null;
  private pendingCandidates: RTCIceCandidateInit[] = [];
  private remoteDescriptionReady = false;
  private connected = false;
  private iceRestartAttempts = 0;

  private connectTimer: number | null = null;
  private disconnectTimer: number | null = null;
  private retryTimer: number | null = null;

  private readonly handleOnline = () => {
    if (this.role !== "offerer" || !this.pc || !this.sessionId) {
      return;
    }
    if (
      this.pc.iceConnectionState === "disconnected" ||
      this.pc.iceConnectionState === "failed"
    ) {
      this.scheduleIceRestart(this.sessionId, 0);
    }
  };

  constructor(role: RtcRole, callbacks: RtcSessionCallbacks) {
    this.role = role;
    this.callbacks = callbacks;
  }

  get peerConnection(): RTCPeerConnection | null {
    return this.pc;
  }

  isActiveFor(sessionId: string): boolean {
    return Boolean(this.pc && this.sessionId === sessionId);
  }

  open(options: RtcOpenOptions): RTCPeerConnection {
    this.close();
    this.sessionId = options.sessionId;
    this.callbacks.onTransportChange("connecting");

    const pc = new RTCPeerConnection({ iceServers: options.iceServers });
    this.pc = pc;

    if (this.role === "offerer" && typeof window !== "undefined") {
      window.addEventListener("online", this.handleOnline);
    }

    pc.onicecandidate = (event) => {
      if (event.candidate && this.sessionId === options.sessionId) {
        this.callbacks.sendSignal({
          type: "signal:candidate",
          session_id: options.sessionId,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    if (this.callbacks.onTrack) {
      const onTrack = this.callbacks.onTrack;
      pc.ontrack = (event) => {
        if (this.sessionId === options.sessionId) {
          onTrack(event);
        }
      };
    }

    const handleState = () => {
      if (this.sessionId !== options.sessionId) return;
      switch (readRtcLinkState(pc)) {
        case "connected":
          this.connected = true;
          this.iceRestartAttempts = 0;
          this.clearTimers();
          this.callbacks.onTransportChange("connected");
          break;
        case "failed":
          this.handleRecovery("媒体连接中断，请重试");
          break;
        case "disconnected":
          if (this.disconnectTimer === null && this.connected) {
            this.disconnectTimer = window.setTimeout(() => {
              this.disconnectTimer = null;
              this.handleRecovery("网络连接中断，请重试");
            }, DISCONNECT_GRACE_MS);
          }
          break;
        default:
          break;
      }
    };

    pc.onconnectionstatechange = handleState;
    pc.oniceconnectionstatechange = handleState;

    if (this.role === "offerer") {
      this.armConnectTimer(options.sessionId);
    }

    return pc;
  }

  async setRemoteDescription(
    sessionId: string,
    sdp: RTCSessionDescriptionInit,
  ): Promise<boolean> {
    if (!this.pc || !this.isActiveFor(sessionId)) return false;
    await this.pc.setRemoteDescription(new RTCSessionDescription(sdp));
    this.remoteDescriptionReady = true;
    await this.flushCandidates();
    return true;
  }

  async addCandidate(sessionId: string, candidate: RTCIceCandidateInit): Promise<void> {
    if (!this.pc || !this.isActiveFor(sessionId)) return;
    if (!this.remoteDescriptionReady) {
      this.pendingCandidates.push(candidate);
      return;
    }
    try {
      await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {}
  }

  handleRecovery(errorMessage = "媒体连接建立失败，请重试"): void {
    if (!this.sessionId) return;
    if (this.role === "offerer") {
      this.scheduleIceRestart(this.sessionId, undefined, errorMessage);
    } else {
      this.callbacks.onTransportChange("connecting");
    }
  }

  async getStats(): Promise<RTCStatsReport | null> {
    if (!this.pc) return null;
    try {
      return await this.pc.getStats();
    } catch {
      return null;
    }
  }

  close(): void {
    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.handleOnline);
    }
    this.sessionId = "";
    this.connected = false;
    this.iceRestartAttempts = 0;
    this.remoteDescriptionReady = false;
    this.pendingCandidates = [];
    this.clearTimers();
    this.closePeerConnectionOnly();
  }

  private armConnectTimer(sessionId: string): void {
    this.connectTimer = clearWindowTimer(this.connectTimer);
    this.connectTimer = window.setTimeout(() => {
      this.connectTimer = null;
      if (!this.connected && this.sessionId === sessionId) {
        this.handleRecovery("媒体连接超时，请检查网络后重试");
      }
    }, CONNECT_TIMEOUT_MS);
  }

  private scheduleIceRestart(
    sessionId: string,
    delayMs?: number,
    errorMessage = "媒体连接建立失败，请重试",
  ): void {
    if (this.retryTimer !== null || this.sessionId !== sessionId || !this.pc) return;
    if (this.iceRestartAttempts >= MAX_ICE_RESTART_ATTEMPTS) {
      this.clearTimers();
      this.callbacks.onError(errorMessage);
      return;
    }
    this.iceRestartAttempts += 1;
    this.connected = false;
    this.callbacks.onTransportChange("connecting");
    const waitMs = delayMs ?? this.iceRestartAttempts * 1000;
    this.retryTimer = window.setTimeout(() => {
      this.retryTimer = null;
      if (!this.isActiveFor(sessionId)) return;
      this.armConnectTimer(sessionId);
      this.callbacks.onIceRestart?.(sessionId);
    }, waitMs);
  }

  private async flushCandidates(): Promise<void> {
    if (!this.pc) return;
    const queued = this.pendingCandidates;
    this.pendingCandidates = [];
    for (const candidate of queued) {
      try {
        await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {}
    }
  }

  private closePeerConnectionOnly(): void {
    if (!this.pc) return;
    this.pc.onicecandidate = null;
    this.pc.ontrack = null;
    this.pc.onconnectionstatechange = null;
    this.pc.oniceconnectionstatechange = null;
    this.pc.close();
    this.pc = null;
  }

  private clearTimers(): void {
    this.connectTimer = clearWindowTimer(this.connectTimer);
    this.disconnectTimer = clearWindowTimer(this.disconnectTimer);
    this.retryTimer = clearWindowTimer(this.retryTimer);
  }
}

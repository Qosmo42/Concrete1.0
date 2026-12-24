/**
 * Production Auto-Reconnecting WebSocket Signaling & Chat Client.
 * Connects to same-origin `/ws` (or VITE_WS_URL) with exponential backoff and heartbeat.
 */

export type ServerEvent =
  | {
      type: 'welcome';
      userId: string;
      profile: RemotePeerProfile;
      onlineCount: number;
    }
  | {
      type: 'presence';
      onlineCount: number;
      queueCount: number;
      activeRooms: number;
    }
  | { type: 'queue_joined'; mode: 'voice' | 'chat'; queueCount: number }
  | { type: 'queue_left' }
  | {
      type: 'match_found';
      roomId: string;
      mode: 'voice' | 'chat';
      role: 'caller' | 'callee';
      sharedInterests: string[];
      partner: RemotePeerProfile;
      iceServers: RTCIceServer[];
      hasTurn: boolean;
    }
  | {
      type: 'chat_ack';
      roomId: string;
      clientMsgId: string;
      serverMsgId: string;
      sanitizedText?: string;
      time: string;
    }
  | {
      type: 'chat_message';
      roomId: string;
      messageId: string;
      text?: string;
      imageUrl?: string;
      time: string;
    }
  | { type: 'typing'; roomId: string; isTyping: boolean }
  | { type: 'chat_read'; roomId: string; messageId: string }
  | {
      type: 'call_upgrade';
      roomId: string;
      action: 'request' | 'accept' | 'decline';
    }
  | { type: 'rtc_offer'; roomId: string; sdp: string }
  | { type: 'rtc_answer'; roomId: string; sdp: string }
  | { type: 'rtc_ice'; roomId: string; candidate: RTCIceCandidateInit }
  | {
      type: 'friend_action';
      roomId: string;
      action: 'request' | 'accept' | 'decline';
      from: RemotePeerProfile;
    }
  | {
      type: 'partner_left';
      roomId: string;
      reason: 'ended' | 'next' | 'disconnected' | 'reported';
    }
  | { type: 'moderation_notice'; message: string }
  | { type: 'report_confirmed'; roomId: string; autoBanned: boolean }
  | { type: 'error'; code: string; message: string }
  | { type: 'pong'; ts: number };

export interface RemotePeerProfile {
  id: string;
  name: string;
  country: string;
  flag: string;
  avatarKey: 'avatar1' | 'avatar2' | 'avatar3' | 'avatar4';
  interests: string[];
  trustScore: number;
}

export class RealtimeClient {
  private ws: WebSocket | null = null;
  private reconnectDelay = 1000;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private destroyed = false;
  private onEvent: (ev: ServerEvent) => void;
  private onStatus: (connected: boolean) => void;

  constructor(
    onEvent: (ev: ServerEvent) => void,
    onStatus: (connected: boolean) => void
  ) {
    this.onEvent = onEvent;
    this.onStatus = onStatus;
  }

  private getWsUrl(): string {
    const custom = import.meta.env.VITE_WS_URL as string | undefined;
    if (custom) return custom;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  public connect(): void {
    if (this.destroyed) return;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN ||
        this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const ws = new WebSocket(this.getWsUrl());
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectDelay = 1000;
      this.onStatus(true);
      this.startHeartbeat();
    };

    ws.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(String(evt.data)) as ServerEvent;
        this.onEvent(parsed);
      } catch {
        // Ignore malformed frames
      }
    };

    ws.onclose = () => {
      this.stopHeartbeat();
      this.onStatus(false);
      if (!this.destroyed) {
        this.reconnectTimer = window.setTimeout(() => {
          this.reconnectDelay = Math.min(this.reconnectDelay * 1.8, 8000);
          this.connect();
        }, this.reconnectDelay);
      }
    };

    ws.onerror = () => {
      ws.close();
    };
  }

  public send(payload: Record<string, unknown>): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(payload));
    return true;
  }

  public isConnected(): boolean {
    return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingTimer = window.setInterval(() => {
      this.send({ type: 'ping' });
    }, 20_000);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  public destroy(): void {
    this.destroyed = true;
    this.stopHeartbeat();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }
}

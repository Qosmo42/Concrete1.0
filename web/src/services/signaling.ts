import type { SignalingEnvelope } from "@/types/cast";
import { devLog, devWarn } from "@/utils/devLogger";

interface SignalingSocketOptions {
  buildUrl: () => string;
  reconnect?: boolean;
  pingIntervalMs?: number;
  onConnecting?: () => void;
  onOpen?: () => void;
  onMessage: (envelope: SignalingEnvelope) => void;
  onClose?: (event: CloseEvent) => void;
}

// 封装 WebSocket 信令连接、心跳保活与指数退避重连
export class SignalingSocket {
  private readonly options: SignalingSocketOptions;
  private socket: WebSocket | null = null;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private disposed = false;
  private attempt = 0;

  private readonly handleOnline = () => {
    if (this.disposed || !this.options.reconnect) return;
    if (!this.socket || this.socket.readyState === WebSocket.CLOSED) {
      this.attempt = 0;
      this.openSocket();
    }
  };

  private readonly handleVisibilityChange = () => {
    if (document.visibilityState === "visible") {
      this.handleOnline();
    }
  };

  constructor(options: SignalingSocketOptions) {
    this.options = options;
  }

  connect(): void {
    this.disposed = false;
    if (this.options.reconnect && typeof window !== "undefined") {
      window.addEventListener("online", this.handleOnline);
      document.addEventListener("visibilitychange", this.handleVisibilityChange);
    }
    this.openSocket();
  }

  reconnectNow(): void {
    if (this.disposed) return;
    if (
      this.socket &&
      (this.socket.readyState === WebSocket.OPEN ||
        this.socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    this.attempt = 0;
    this.openSocket();
  }

  send(envelope: SignalingEnvelope): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.socket.send(JSON.stringify(envelope));
    return true;
  }

  close(finalEnvelope?: SignalingEnvelope): void {
    this.disposed = true;
    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.handleOnline);
      document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    }
    this.clearTimers();
    if (finalEnvelope) {
      this.send(finalEnvelope);
    }
    if (this.socket) {
      this.socket.onopen = null;
      this.socket.onmessage = null;
      this.socket.onclose = null;
      this.socket.onerror = null;
      this.socket.close();
      this.socket = null;
    }
  }

  private openSocket(): void {
    if (this.disposed) return;
    this.clearTimers();
    this.options.onConnecting?.();

    const url = this.options.buildUrl();
    devLog("[ws] connect", url);
    const socket = new WebSocket(url);
    this.socket = socket;

    socket.onopen = () => {
      if (this.disposed || this.socket !== socket) return;
      this.attempt = 0;
      this.startPing();
      this.options.onOpen?.();
    };

    socket.onmessage = (event) => {
      if (this.disposed || this.socket !== socket) return;
      try {
        const parsed = JSON.parse(String(event.data)) as SignalingEnvelope;
        if (parsed.type === "pong") return;
        this.options.onMessage(parsed);
      } catch {
        devWarn("[ws] ignore malformed message");
      }
    };

    socket.onclose = (event) => {
      if (this.socket !== socket) return;
      this.stopPing();
      this.socket = null;
      if (this.disposed) return;
      this.options.onClose?.(event);
      if (this.options.reconnect) {
        this.attempt += 1;
        const base = Math.min(8000, 1000 * 2 ** Math.min(this.attempt - 1, 3));
        const jitter = Math.round(base * (0.8 + Math.random() * 0.4));
        this.reconnectTimer = window.setTimeout(() => this.openSocket(), jitter);
      }
    };
  }

  private startPing(): void {
    this.stopPing();
    const interval = this.options.pingIntervalMs ?? 25000;
    this.pingTimer = window.setInterval(() => {
      this.send({ type: "ping" });
    }, interval);
  }

  private stopPing(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private clearTimers(): void {
    this.stopPing();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}

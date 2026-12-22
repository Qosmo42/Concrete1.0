import type { WsClientMessage, WsServerMessage } from '../types';

export type WsConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'unauthorized';

export class JarvisWsClient {
  private ws: WebSocket | null = null;
  private token: string | null = null;
  private manualClose = false;
  private reconnectTimer: number | null = null;
  private onMessage: (msg: WsServerMessage) => void;
  private onStatus: (status: WsConnectionStatus) => void;

  constructor(
    onMessage: (msg: WsServerMessage) => void,
    onStatus: (status: WsConnectionStatus) => void
  ) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
  }

  connect(token: string): void {
    this.token = token;
    this.manualClose = false;
    this.clearTimer();
    this.openSocket();
  }

  private openSocket(): void {
    if (!this.token) return;
    this.onStatus('connecting');

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;

    try {
      this.ws = new WebSocket(url);
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      if (this.token && this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'auth', token: this.token } satisfies WsClientMessage));
      }
    };

    this.ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as WsServerMessage;
        if (msg.type === 'auth_ok') {
          this.onStatus('connected');
        } else if (msg.type === 'auth_error') {
          this.onStatus('unauthorized');
          this.manualClose = true;
        }
        this.onMessage(msg);
      } catch {
        // Ignore malformed frame
      }
    };

    this.ws.onclose = (ev) => {
      if (ev.code === 4001) {
        this.onStatus('unauthorized');
        return;
      }
      this.onStatus('disconnected');
      if (!this.manualClose) {
        this.scheduleReconnect();
      }
    };

    this.ws.onerror = () => {
      this.onStatus('disconnected');
    };
  }

  private scheduleReconnect(): void {
    this.clearTimer();
    this.reconnectTimer = window.setTimeout(() => {
      this.openSocket();
    }, 2000);
  }

  private clearTimer(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  send(msg: WsClientMessage): boolean {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }

  disconnect(): void {
    this.manualClose = true;
    this.token = null;
    this.clearTimer();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.onStatus('disconnected');
  }
}

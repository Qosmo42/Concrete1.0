import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { getSession } from './oauthHelpers.ts';

interface AuthedSocket extends WebSocket {
  userId?: string;
  isAlive?: boolean;
}

class RealtimeHub {
  private wss: WebSocketServer | null = null;
  private clients = new Set<AuthedSocket>();

  public attach(server: HttpServer): void {
    this.wss = new WebSocketServer({ server, path: '/ws' });

    this.wss.on('connection', (ws: AuthedSocket) => {
      ws.isAlive = true;
      this.clients.add(ws);

      ws.on('pong', () => {
        ws.isAlive = true;
      });

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(String(raw)) as { type?: string; token?: string };
          if (msg.type === 'auth' && typeof msg.token === 'string') {
            const session = getSession(msg.token);
            if (session) {
              ws.userId = session.userId;
              ws.send(JSON.stringify({ type: 'auth:ok', userId: session.userId }));
            } else {
              ws.send(JSON.stringify({ type: 'auth:error', message: 'Invalid session token' }));
            }
          }
        } catch {
          // Ignore malformed client payloads
        }
      });

      ws.on('close', () => {
        this.clients.delete(ws);
      });

      ws.on('error', () => {
        this.clients.delete(ws);
      });
    });

    const interval = setInterval(() => {
      for (const client of this.clients) {
        if (!client.isAlive) {
          this.clients.delete(client);
          client.terminate();
          continue;
        }
        client.isAlive = false;
        client.ping();
      }
    }, 30000);

    this.wss.on('close', () => clearInterval(interval));
  }

  public emitToUser(userId: string, event: string, payload: unknown): void {
    const serialized = JSON.stringify({ type: event, payload, ts: Date.now() });
    for (const client of this.clients) {
      if (client.userId === userId && client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  }
}

export const realtimeHub = new RealtimeHub();

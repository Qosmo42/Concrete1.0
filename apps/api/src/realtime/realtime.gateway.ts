import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { CryptoService } from '../common/crypto.service.js';

function parseCookie(header?: string): Record<string, string> {
  if (!header) return {};
  const map: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    map[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return map;
}

@WebSocketGateway({
  cors: { origin: true, credentials: true },
  path: '/socket.io',
})
export class RealtimeGateway implements OnGatewayConnection {
  @WebSocketServer()
  server!: Server;

  constructor(private readonly crypto: CryptoService) {}

  handleConnection(client: Socket) {
    if (process.env.AUTH_DEV_BYPASS === 'true' && process.env.NODE_ENV !== 'production') {
      client.join('admin:global');
      return;
    }

    const authToken =
      (typeof client.handshake.auth?.token === 'string' && client.handshake.auth.token) ||
      parseCookie(client.handshake.headers.cookie)['omnidesk_session'] ||
      '';
    const payload = authToken ? this.crypto.verifyJwt(authToken) : null;
    if (!payload) {
      client.disconnect(true);
      return;
    }
    client.join('admin:global');
  }

  @SubscribeMessage('conversation:join')
  handleJoin(@MessageBody() data: { conversationId: string }, @ConnectedSocket() client: Socket) {
    if (data?.conversationId) {
      client.join(`conv:${data.conversationId}`);
    }
    return { ok: true };
  }

  emitConversationUpdated(conversationId: string, payload: Record<string, unknown>) {
    if (!this.server) return;
    this.server.to('admin:global').emit('conversation:updated', { conversationId, ...payload });
    this.server.to(`conv:${conversationId}`).emit('message:new', { conversationId, ...payload });
  }

  emitJobUpdated(jobId: string, payload: Record<string, unknown>) {
    if (!this.server) return;
    this.server.to('admin:global').emit('job:updated', { jobId, ...payload });
  }

  emitLeadCaptured(payload: Record<string, unknown>) {
    if (!this.server) return;
    this.server.to('admin:global').emit('lead:captured', payload);
  }
}

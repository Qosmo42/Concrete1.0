import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import fastifyStatic from '@fastify/static';
import { WebSocketServer, WebSocket } from 'ws';
import { CONFIG } from './config.js';
import { ClientMessageSchema, type PeerPublicProfile } from './protocol.js';
import { buildEphemeralIceServers, hashIdentifier } from './security/crypto.js';
import { SlidingWindowRateLimiter } from './security/rateLimiter.js';
import { moderateChatText, TrustSafetyEngine } from './security/moderation.js';
import { MatchingEngine } from './matching/matcher.js';

interface ConnectedClient {
  userId: string;
  ipHash: string;
  ws: WebSocket;
  isAlive: boolean;
  roomId: string | null;
  profile: PeerPublicProfile;
}

interface ActiveRoom {
  roomId: string;
  mode: 'voice' | 'chat';
  userA: string;
  userB: string;
  startedAt: number;
  lastMessages: Array<{ sender: string; text?: string; time: string }>;
}

const DEFAULT_NAMES = [
  'Elena',
  'Liam',
  'Hana',
  'Lucas',
  'Clara',
  'Noah',
  'Maya',
  'Leo',
  'Sofia',
  'Oliver',
];
const DEFAULT_COUNTRIES: Array<{ country: string; flag: string }> = [
  { country: 'United Kingdom', flag: '🇬🇧' },
  { country: 'Canada', flag: '🇨🇦' },
  { country: 'Japan', flag: '🇯🇵' },
  { country: 'Sweden', flag: '🇸🇪' },
  { country: 'Germany', flag: '🇩🇪' },
  { country: 'Australia', flag: '🇦🇺' },
  { country: 'France', flag: '🇫🇷' },
  { country: 'Singapore', flag: '🇸🇬' },
];
const AVATAR_KEYS: Array<'avatar1' | 'avatar2' | 'avatar3' | 'avatar4'> = [
  'avatar1',
  'avatar2',
  'avatar3',
  'avatar4',
];

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export async function createTalk2StrangerServer() {
  const fastify = Fastify({ logger: false });

  await fastify.register(cors, {
    origin: CONFIG.corsOrigin === '*' ? true : CONFIG.corsOrigin,
    methods: ['GET', 'POST', 'OPTIONS'],
  });

  await fastify.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });

  const clients = new Map<string, ConnectedClient>();
  const rooms = new Map<string, ActiveRoom>();
  const rateLimiter = new SlidingWindowRateLimiter();
  const safety = new TrustSafetyEngine();
  const matcher = new MatchingEngine();
  let totalMatchesCreated = 0;

  const broadcastPresence = () => {
    const online = clients.size;
    const msg = JSON.stringify({
      type: 'presence',
      onlineCount: online,
      queueCount: matcher.getQueueDepth(),
      activeRooms: rooms.size,
    });
    for (const c of clients.values()) {
      if (c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(msg);
      }
    }
  };

  const leaveRoom = (
    userId: string,
    reason: 'ended' | 'next' | 'disconnected' | 'reported'
  ) => {
    const client = clients.get(userId);
    if (!client || !client.roomId) return;

    const room = rooms.get(client.roomId);
    client.roomId = null;
    if (!room) return;

    rooms.delete(room.roomId);
    const partnerId = room.userA === userId ? room.userB : room.userA;
    const partner = clients.get(partnerId);

    const durationSec = Math.round((Date.now() - room.startedAt) / 1000);
    if (reason !== 'reported') {
      safety.rewardHealthySession(client.ipHash, durationSec);
      if (partner) safety.rewardHealthySession(partner.ipHash, durationSec);
    }

    if (partner) {
      partner.roomId = null;
      sendJson(partner.ws, {
        type: 'partner_left',
        roomId: room.roomId,
        reason,
      });
    }
  };

  const dispatchMatch = (
    callerId: string,
    calleeId: string,
    mode: 'voice' | 'chat',
    sharedInterests: string[]
  ) => {
    const caller = clients.get(callerId);
    const callee = clients.get(calleeId);
    if (!caller || !callee) return;

    const roomId = `room_${crypto.randomBytes(8).toString('hex')}`;
    const room: ActiveRoom = {
      roomId,
      mode,
      userA: caller.userId,
      userB: callee.userId,
      startedAt: Date.now(),
      lastMessages: [],
    };
    rooms.set(roomId, room);
    caller.roomId = roomId;
    callee.roomId = roomId;
    totalMatchesCreated += 1;

    const callerIce = buildEphemeralIceServers(caller.userId);
    const calleeIce = buildEphemeralIceServers(callee.userId);

    sendJson(caller.ws, {
      type: 'match_found',
      roomId,
      mode,
      role: 'caller',
      sharedInterests,
      partner: callee.profile,
      iceServers: callerIce.iceServers,
      hasTurn: callerIce.hasTurn,
    });

    sendJson(callee.ws, {
      type: 'match_found',
      roomId,
      mode,
      role: 'callee',
      sharedInterests,
      partner: caller.profile,
      iceServers: calleeIce.iceServers,
      hasTurn: calleeIce.hasTurn,
    });
  };

  // HTTP APIs
  fastify.get('/api/health', async () => ({
    status: 'ok',
    uptimeSec: Math.round(process.uptime()),
    onlineUsers: clients.size,
    queuedUsers: matcher.getQueueDepth(),
    activeRooms: rooms.size,
  }));

  fastify.get('/api/stats', async () => ({
    onlineUsers: clients.size,
    queuedUsers: matcher.getQueueDepth(),
    activeRooms: rooms.size,
    totalMatchesCreated,
    reportsProcessed: safety.getReportCount(),
  }));

  fastify.get('/api/ice-servers', async () => {
    return buildEphemeralIceServers(crypto.randomBytes(6).toString('hex'));
  });

  fastify.post('/api/contact', async (request, reply) => {
    const body = request.body as Record<string, unknown> | undefined;
    const email = typeof body?.email === 'string' ? body.email.trim() : '';
    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    if (!email.includes('@') || message.length < 3 || message.length > 2000) {
      return reply.code(400).send({ error: 'Please provide a valid email and message.' });
    }
    return { received: true, ticketId: `T2S-${Date.now().toString(36).toUpperCase()}` };
  });

  // Serve built production React PWA bundle when ../dist exists
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const distDir = path.resolve(currentDir, '../../dist');
  if (fs.existsSync(distDir)) {
    await fastify.register(fastifyStatic, {
      root: distDir,
      prefix: '/',
    });

    fastify.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/') || req.url.startsWith('/ws')) {
        return reply.code(404).send({ error: 'Not found' });
      }
      return reply.sendFile('index.html');
    });
  }

  // Start HTTP Server & Attach Native WebSocket Server on /ws
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: CONFIG.maxWsPayloadBytes,
  });

  fastify.server.on('upgrade', (request, socket, head) => {
    const urlPath = (request.url || '').split('?')[0];
    if (urlPath !== '/ws') {
      socket.destroy();
      return;
    }

    const remoteIp =
      (request.headers['cf-connecting-ip'] as string) ||
      (request.headers['x-forwarded-for'] as string)?.split(',')[0] ||
      request.socket.remoteAddress ||
      'unknown';
    const ipHash = hashIdentifier(remoteIp);

    // Per-IP connection flood protection (max 30 upgrades / min)
    if (!rateLimiter.allow(`conn:${ipHash}`, 30, 60_000)) {
      socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request, ipHash);
    });
  });

  wss.on('connection', (ws: WebSocket, _req: unknown, ipHash: string) => {
    const userId = `usr_${crypto.randomBytes(6).toString('hex')}`;
    const idx = crypto.randomInt(0, DEFAULT_NAMES.length);
    const loc = DEFAULT_COUNTRIES[crypto.randomInt(0, DEFAULT_COUNTRIES.length)];

    const client: ConnectedClient = {
      userId,
      ipHash,
      ws,
      isAlive: true,
      roomId: null,
      profile: {
        id: userId,
        name: DEFAULT_NAMES[idx],
        country: loc.country,
        flag: loc.flag,
        avatarKey: AVATAR_KEYS[idx % AVATAR_KEYS.length],
        interests: [],
        trustScore: safety.getTrustScore(ipHash),
      },
    };

    clients.set(userId, client);

    sendJson(ws, {
      type: 'welcome',
      userId,
      profile: client.profile,
      onlineCount: clients.size,
    });
    broadcastPresence();

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('message', (raw) => {
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(raw.toString('utf8'));
      } catch {
        sendJson(ws, { type: 'error', code: 'INVALID_JSON', message: 'Malformed JSON payload' });
        return;
      }

      const result = ClientMessageSchema.safeParse(parsedJson);
      if (!result.success) {
        sendJson(ws, {
          type: 'error',
          code: 'INVALID_SCHEMA',
          message: 'Invalid message format',
        });
        return;
      }

      const msg = result.data;

      if (msg.type === 'ping') {
        client.isAlive = true;
        sendJson(ws, { type: 'pong', ts: Date.now() });
        return;
      }

      if (msg.type === 'identify') {
        if (msg.nickname) client.profile.name = msg.nickname;
        if (msg.country) client.profile.country = msg.country;
        if (msg.flag) client.profile.flag = msg.flag;
        if (msg.avatarKey) client.profile.avatarKey = msg.avatarKey;
        sendJson(ws, { type: 'profile_updated', profile: client.profile });
        return;
      }

      if (msg.type === 'join_queue' || msg.type === 'next_stranger') {
        if (!rateLimiter.allow(`match:${userId}`, 6, 6_000)) {
          sendJson(ws, {
            type: 'error',
            code: 'RATE_LIMITED',
            message: 'Please wait a second before searching again.',
          });
          return;
        }

        const banCheck = safety.isBanned(ipHash);
        if (banCheck.banned) {
          sendJson(ws, {
            type: 'error',
            code: 'TEMP_BANNED',
            message: `Temporary safety cooldown active (${banCheck.retryAfterSec}s remaining).`,
          });
          return;
        }

        if (client.roomId) {
          leaveRoom(userId, msg.type === 'next_stranger' ? 'next' : 'ended');
        }

        client.profile.interests = msg.interests;
        client.profile.trustScore = safety.getTrustScore(ipHash);

        matcher.enqueue({
          userId,
          ipHash,
          mode: msg.mode,
          language: msg.language,
          interests: msg.interests,
          trustScore: client.profile.trustScore,
          trustTier: safety.getTrustTier(ipHash),
          joinedAt: Date.now(),
          hideIpRelay: msg.hideIpRelay,
        });

        sendJson(ws, {
          type: 'queue_joined',
          mode: msg.mode,
          queueCount: matcher.getQueueDepth(),
        });

        const match = matcher.findBestMatch(userId, (a, b) =>
          safety.isBlockedPair(a, b)
        );
        if (match) {
          dispatchMatch(
            match.caller.userId,
            match.callee.userId,
            match.caller.mode,
            match.sharedInterests
          );
        }
        broadcastPresence();
        return;
      }

      if (msg.type === 'leave_queue') {
        matcher.remove(userId);
        sendJson(ws, { type: 'queue_left' });
        broadcastPresence();
        return;
      }

      if (msg.type === 'end_session') {
        if (client.roomId === msg.roomId) {
          leaveRoom(userId, 'ended');
          broadcastPresence();
        }
        return;
      }

      // All room-scoped actions require membership in the room
      const room = client.roomId ? rooms.get(client.roomId) : undefined;
      if (!room || room.roomId !== msg.roomId) {
        sendJson(ws, {
          type: 'error',
          code: 'ROOM_NOT_FOUND',
          message: 'This conversation has ended.',
        });
        return;
      }

      const partnerId = room.userA === userId ? room.userB : room.userA;
      const partner = clients.get(partnerId);
      if (!partner) {
        leaveRoom(userId, 'disconnected');
        return;
      }

      if (msg.type === 'chat_message') {
        if (!rateLimiter.allow(`chat:${userId}`, 6, 2_000)) {
          sendJson(ws, {
            type: 'error',
            code: 'CHAT_FLOOD',
            message: 'You are sending messages too fast. Slow down a bit.',
          });
          return;
        }

        let safeText = msg.text;
        if (safeText) {
          const mod = moderateChatText(safeText);
          if (!mod.allowed) {
            safety.recordProfanityViolation(ipHash);
            sendJson(ws, {
              type: 'moderation_notice',
              message: mod.warning || 'Message blocked by safety filter.',
            });
            return;
          }
          if (mod.flagged) {
            safety.recordProfanityViolation(ipHash);
          }
          safeText = mod.sanitizedText;
          if (mod.warning) {
            sendJson(ws, { type: 'moderation_notice', message: mod.warning });
          }
        }

        const serverMsgId = `msg_${crypto.randomBytes(6).toString('hex')}`;
        const time = new Date().toLocaleTimeString([], {
          hour: 'numeric',
          minute: '2-digit',
        });

        room.lastMessages.push({ sender: userId, text: safeText, time });
        if (room.lastMessages.length > 10) room.lastMessages.shift();

        sendJson(ws, {
          type: 'chat_ack',
          roomId: room.roomId,
          clientMsgId: msg.clientMsgId,
          serverMsgId,
          sanitizedText: safeText,
          time,
        });

        sendJson(partner.ws, {
          type: 'chat_message',
          roomId: room.roomId,
          messageId: serverMsgId,
          text: safeText,
          imageUrl: msg.imageUrl,
          time,
        });
        return;
      }

      if (msg.type === 'typing') {
        sendJson(partner.ws, {
          type: 'typing',
          roomId: room.roomId,
          isTyping: msg.isTyping,
        });
        return;
      }

      if (msg.type === 'chat_read') {
        sendJson(partner.ws, {
          type: 'chat_read',
          roomId: room.roomId,
          messageId: msg.messageId,
        });
        return;
      }

      if (msg.type === 'call_upgrade') {
        sendJson(partner.ws, {
          type: 'call_upgrade',
          roomId: room.roomId,
          action: msg.action,
        });
        return;
      }

      if (msg.type === 'rtc_offer') {
        if (!rateLimiter.allow(`rtc:${userId}`, 30, 3_000)) return;
        sendJson(partner.ws, {
          type: 'rtc_offer',
          roomId: room.roomId,
          sdp: msg.sdp,
        });
        return;
      }

      if (msg.type === 'rtc_answer') {
        if (!rateLimiter.allow(`rtc:${userId}`, 30, 3_000)) return;
        sendJson(partner.ws, {
          type: 'rtc_answer',
          roomId: room.roomId,
          sdp: msg.sdp,
        });
        return;
      }

      if (msg.type === 'rtc_ice') {
        if (!rateLimiter.allow(`ice:${userId}`, 60, 3_000)) return;
        sendJson(partner.ws, {
          type: 'rtc_ice',
          roomId: room.roomId,
          candidate: msg.candidate,
        });
        return;
      }

      if (msg.type === 'friend_action') {
        sendJson(partner.ws, {
          type: 'friend_action',
          roomId: room.roomId,
          action: msg.action,
          from: client.profile,
        });
        return;
      }

      if (msg.type === 'report_user') {
        const outcome = safety.submitReport({
          reporterId: userId,
          reporterIpHash: ipHash,
          reportedId: partner.userId,
          reportedIpHash: partner.ipHash,
          reason: msg.reason,
          lastMessages: room.lastMessages,
        });

        sendJson(ws, {
          type: 'report_confirmed',
          roomId: room.roomId,
          autoBanned: outcome.autoBanned,
        });

        leaveRoom(userId, 'reported');
        broadcastPresence();
      }
    });

    ws.on('close', () => {
      matcher.remove(userId);
      leaveRoom(userId, 'disconnected');
      clients.delete(userId);
      broadcastPresence();
    });
  });

  // Periodic progressive-relaxation sweep (matches waiting users as relaxation windows open)
  const sweepTimer = setInterval(() => {
    const pairs = matcher.sweepMatches((a, b) => safety.isBlockedPair(a, b));
    for (const pair of pairs) {
      dispatchMatch(
        pair.caller.userId,
        pair.callee.userId,
        pair.caller.mode,
        pair.sharedInterests
      );
    }
    rateLimiter.prune();
  }, 1_000);

  // Heartbeat to prune dead sockets cleanly
  const heartbeatTimer = setInterval(() => {
    for (const [id, client] of clients.entries()) {
      if (!client.isAlive) {
        client.ws.terminate();
        matcher.remove(id);
        leaveRoom(id, 'disconnected');
        clients.delete(id);
        continue;
      }
      client.isAlive = false;
      client.ws.ping();
    }
  }, CONFIG.heartbeatMs);

  fastify.addHook('onClose', async () => {
    clearInterval(sweepTimer);
    clearInterval(heartbeatTimer);
    wss.close();
  });

  return fastify;
}

// Run standalone when invoked directly
const isMain =
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));

if (isMain) {
  const app = await createTalk2StrangerServer();
  await app.listen({ port: CONFIG.port, host: CONFIG.host });
  console.log(
    `[Talk2Stranger Server] Listening on http://${CONFIG.host}:${CONFIG.port} (WS: /ws)`
  );
}

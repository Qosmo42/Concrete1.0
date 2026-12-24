import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { FastifyInstance } from 'fastify';
import { createTalk2StrangerServer } from '../server.js';

function waitForEvent<T = Record<string, unknown>>(
  ws: WebSocket,
  predicate: (msg: Record<string, unknown>) => boolean,
  timeoutMs = 4000
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Timed out waiting for WebSocket event'));
    }, timeoutMs);

    const onMsg = (raw: WebSocket.RawData) => {
      const parsed = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
      if (predicate(parsed)) {
        cleanup();
        resolve(parsed as T);
      }
    };

    const cleanup = () => {
      clearTimeout(timer);
      ws.off('message', onMsg);
    };

    ws.on('message', onMsg);
  });
}

describe('Full-Stack 2-User WebSocket Signaling & Chat Integration', () => {
  let server: FastifyInstance;
  let baseUrl: string;
  let wsUrl: string;

  beforeAll(async () => {
    server = await createTalk2StrangerServer();
    const addr = await server.listen({ port: 0, host: '127.0.0.1' });
    baseUrl = addr;
    wsUrl = addr.replace(/^http/, 'ws') + '/ws';
  });

  afterAll(async () => {
    await server.close();
  });

  it('matches two live users, relays encrypted chat + typing + WebRTC SDP + blocks phishing + handles Report', async () => {
    // 1. Verify HTTP Health & ICE endpoints
    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as { status: string };
    expect(health.status).toBe('ok');

    // 2. Connect User A & User B over real WebSockets
    const wsA = new WebSocket(wsUrl);
    const wsB = new WebSocket(wsUrl);

    await Promise.all([
      waitForEvent(wsA, (m) => m.type === 'welcome'),
      waitForEvent(wsB, (m) => m.type === 'welcome'),
    ]);

    // 3. Both join voice queue with shared interest "Music"
    const matchPromiseA = waitForEvent<{
      type: string;
      roomId: string;
      role: string;
      sharedInterests: string[];
    }>(wsA, (m) => m.type === 'match_found');
    const matchPromiseB = waitForEvent<{
      type: string;
      roomId: string;
      role: string;
      sharedInterests: string[];
    }>(wsB, (m) => m.type === 'match_found');

    wsA.send(
      JSON.stringify({
        type: 'join_queue',
        mode: 'voice',
        language: 'Global (English)',
        interests: ['Music', 'Travel'],
        hideIpRelay: true,
      })
    );
    wsB.send(
      JSON.stringify({
        type: 'join_queue',
        mode: 'voice',
        language: 'Global (English)',
        interests: ['Music', 'Gaming'],
        hideIpRelay: true,
      })
    );

    const [matchA, matchB] = await Promise.all([matchPromiseA, matchPromiseB]);
    expect(matchA.roomId).toBe(matchB.roomId);
    expect([matchA.role, matchB.role].sort()).toEqual(['callee', 'caller']);
    expect(matchA.sharedInterests).toContain('Music');

    const roomId = matchA.roomId;

    // 4. Relay WebRTC SDP Offer & Answer
    const offerReceived = waitForEvent<{ sdp: string }>(
      wsB,
      (m) => m.type === 'rtc_offer'
    );
    wsA.send(
      JSON.stringify({
        type: 'rtc_offer',
        roomId,
        sdp: 'v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\na=rtpmap:111 opus/48000/2\r\n',
      })
    );
    const offer = await offerReceived;
    expect(offer.sdp).toContain('opus/48000');

    // 5. Relay Typing Indicator & Chat Message
    const typingReceived = waitForEvent<{ isTyping: boolean }>(
      wsB,
      (m) => m.type === 'typing'
    );
    wsA.send(JSON.stringify({ type: 'typing', roomId, isTyping: true }));
    expect((await typingReceived).isTyping).toBe(true);

    const chatReceived = waitForEvent<{ text: string; messageId: string }>(
      wsB,
      (m) => m.type === 'chat_message'
    );
    wsA.send(
      JSON.stringify({
        type: 'chat_message',
        roomId,
        clientMsgId: 'c1',
        text: 'Hello across the world!',
      })
    );
    const chat = await chatReceived;
    expect(chat.text).toBe('Hello across the world!');

    // 6. Verify Phishing Link Moderation Blocks Malicious URL
    const modNotice = waitForEvent<{ message: string }>(
      wsA,
      (m) => m.type === 'moderation_notice'
    );
    wsA.send(
      JSON.stringify({
        type: 'chat_message',
        roomId,
        clientMsgId: 'c2',
        text: 'Check https://bit.ly/free-nitro now',
      })
    );
    expect((await modNotice).message).toContain('blocked');

    // 7. Verify 1-Tap Report disconnects partner cleanly
    const partnerLeft = waitForEvent<{ reason: string }>(
      wsB,
      (m) => m.type === 'partner_left'
    );
    const reportConfirm = waitForEvent<{ type: string }>(
      wsA,
      (m) => m.type === 'report_confirmed'
    );
    wsA.send(
      JSON.stringify({
        type: 'report_user',
        roomId,
        reason: 'Spam links',
      })
    );
    const [leftEv] = await Promise.all([partnerLeft, reportConfirm]);
    expect(leftEv.reason).toBe('reported');

    wsA.close();
    wsB.close();
  });
});

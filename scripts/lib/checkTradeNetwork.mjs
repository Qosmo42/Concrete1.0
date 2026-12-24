import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import WebSocket from 'ws';
import { DRAGON_CITY_TRADES_ENABLED } from '../../src/game/trades/TradeAvailability.js';
import { BY_STOP, STOPS } from '../../src/game/trades/TradeCatalog.js';

async function peer(url, token, clients) {
  const ws = new WebSocket(url.replace(/^http/, 'ws') + '/ws');
  clients.push(ws);
  const incoming = [];
  const send = p => ws.send(JSON.stringify(p));
  let serial = 0;
  ws.on('message', packet => incoming.push(JSON.parse(packet)));
  ws.on('open', () => send({ t: 'hello', token, deviceTier: 'balanced' }));
  async function next(test, action) {
    const end = Date.now() + 8000;
    while (Date.now() < end) {
      const index = incoming.findIndex(test);
      if (index >= 0) return incoming.splice(index, 1)[0];
      await delay(30);
    }
    throw new Error('联机验收超时 ' + action + ' · ' + incoming.slice(-5).map(p => p.t).join('/'));
  }
  async function request(op, args = {}) {
    const seq = ++serial;
    send({ t: 'trade', op, seq, ...args });
    const result = await next(p => p.t === 'trade_state' && p.seq === seq, op);
    assert(!result.error, result.error);
    return result;
  }
  const welcome = await next(p => p.t === 'welcome', 'welcome');
  return { id: welcome.id, next, request, send, incoming };
}

export async function checkTradeNetwork({ url, api, credential, invite }) {
  const clients = [];
  const join = async name => {
    const user = await api('/api/auth/register', null, { username: name, password: credential, inviteCode: invite });
    assert(user.token);
    const ws = await peer(url, user.token, clients);
    return { user, ws, init: await ws.request('sync') };
  };
  try {
    if (!DRAGON_CITY_TRADES_ENABLED) {
      const user = await api('/api/auth/register', null, { username: 'pausedqa', password: credential, inviteCode: invite });
      assert(user.token);
      const ws = await peer(url, user.token, clients);
      // 兼容未刷新的旧页面。以同连接后续的 pong 确认服务端已处理完这批消息。
      for (const op of ['sync', 'shift', 'queue', 'claim']) ws.send({ t: 'trade', op, vehicle: 'nightvan' });
      ws.send({ t: 'ping', ts: 1234 });
      await ws.next(msg => msg.t === 'pong' && msg.ts === 1234, '连接保活');
      assert(!ws.incoming.some(msg => msg.t.startsWith('trade_')));
      assert.equal((await api('/api/auth/me', user)).profile.coins, user.profile.coins);
      console.log('通过 · 旧版百业请求不派单、不发奖，普通联机连接仍可用');
      return;
    }
    const a = await join('rideverify1');
    const b = await join('rideverify2');
    const { event } = a.init;
    assert.equal(event.id, b.init.event.id);
    const place = BY_STOP[event.stop];
    const netPose = (p, spd) => ({ t: 'm', x: p.x, y: p.y, z: p.z, yaw: 0, veh: 'miniev', act: 'drive', spd, seat: 0 });
    a.ws.send(netPose(place, 0));
    b.ws.send({ t: 'm', x: place.x + 4, z: place.z, y: place.y, spd: 0, act: 'idle' });
    await b.ws.next(msg => msg.t === 'join' && msg.peers.some(p => p.id === a.ws.id), '看见司机');
    const { run } = await a.ws.request('accept', { city: event.id, role: 'ride', variant: 0, from: place.id });
    const wait = await b.ws.next(msg => msg.t === 'trade_actor' && msg.actor?.place === place.id, '路边乘客');
    assert.equal(wait.id, a.ws.id);
    assert(!wait.book && !wait.actor.book && !wait.actor.legs);
    const trip = await a.ws.request('step', { id: run.id, stage: -1 });
    assert(trip.picked);
    const seated = await b.ws.next(msg => msg.t === 'trade_actor' && msg.actor?.aboard, '副驾乘客');
    assert.equal(seated.actor.aboard, 'miniev');
    const finish = BY_STOP[run.legs[0].to];
    const i = STOPS.indexOf(place), j = STOPS.indexOf(finish);
    for (let k = i; k !== j; k += Math.sign(j - i)) {
      const p = STOPS[k], q = STOPS[k + Math.sign(j - i)];
      const n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 3.2);
      for (let m = 1; m <= n; m++) {
        await delay(85);
        a.ws.send(netPose({ x: p.x + (q.x - p.x) * m / n, y: p.y, z: p.z + (q.z - p.z) * m / n }, 37));
      }
    }
    a.ws.send(netPose(finish, 0));
    const paid = await a.ws.request('step', { id: run.id, stage: 0 });
    assert(paid.receipt && paid.balance.coins === a.user.profile.coins + paid.receipt.coins);
    const viewer = await b.ws.request('sync');
    assert.equal(viewer.event.points, paid.event.points);
    assert.equal(viewer.book.counts.ride, 0);
    if (paid.event.id === event.id) {
      const shared = await b.ws.next(msg => msg.t === 'trade_city' && msg.event.points > event.points, '全城进度');
      assert.equal(shared.event.counts.ride, paid.event.counts.ride);
      assert(!shared.book && !shared.balance);
    }
    const current = await api('/api/auth/me', a.user);
    assert.equal(current.profile.coins, paid.balance.coins);
    assert.equal((await api('/api/auth/me', b.user)).profile.coins, b.user.profile.coins);
    clients[0].close();
    await delay(140);
    const restored = await peer(url, a.user.token, clients);
    const saved = await restored.request('sync');
    assert.equal(saved.book.friends[0].visits, 1);
    assert.equal(saved.book.counts.ride, 1);
    assert(!saved.run);
    // 同一页面退出账号，再用另一个账号进入。保留这条连接，不允许带走上一个人的街坊、班次或订单。
    await restored.request('shift');
    const nextUser = await api('/api/auth/register', null, { username: 'rideverify3', password: credential, inviteCode: invite });
    assert(nextUser.token);
    assert((await api('/api/auth/logout', a.user, {})).ok);
    restored.send({ t: 'hello', token: nextUser.token, deviceTier: 'balanced' });
    await restored.next(p => p.t === 'welcome', '换账号');
    const separate = await restored.request('sync');
    assert.equal(separate.uid, nextUser.user.id);
    assert.equal(separate.book.shifts, 0);
    assert.equal(separate.book.counts.ride, 0);
    assert.equal(separate.book.friends[0].visits, 0);
    assert(!separate.run && !separate.queue);
    console.log('通过 · 双人共享进度、路边乘客与副驾，重连和同页换账号后个人记忆、帮摊班次与钱包独立');
  } finally {
    for (const c of clients) c.terminate();
  }
}

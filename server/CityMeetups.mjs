import { randomUUID } from 'node:crypto';
import { meetingPlace, togetherHere } from '../src/game/MeetingPlaces.js';

// 相约只在两个在线连接之间存活。用服务器实时时间，不受柳州的昼夜、天气切换或客户端校时影响。
const REPLY_MS = 90_000;
const WALK_MS = 12 * 60_000;
const QUIET_MS = 35_000;
const SAMPLE_MS = 300;
const MOVE_TIMEOUT_MS = 5_600;

export function createCityMeetups({ connection, areFriends, muted, send, onMeet }) {
  const rooms = new Set();
  const joined = new WeakMap();
  const recent = new Map();
  let nextSample = 0;
  let nextCleanup = 0;

  function online(c) {
    return Boolean(
      c?.welcomed &&
      !c.cleanedUp &&
      !c.kicked &&
      !c.guest &&
      !c.maintenanceKicking &&
      c.userId &&
      connection(c.userId) === c
    );
  }

  function friends(a, b) {
    try {
      return Boolean(areFriends(a.userId, b.userId));
    } catch {
      return false;
    }
  }

  function live(room) {
    return room.host.userId === room.from && room.guest.userId === room.to && online(room.host) && online(room.guest);
  }

  function error(c, reason) {
    if (online(c)) send(c, { t: 'city_walk', phase: 'error', owner: c.userId, reason });
  }

  function notify(room, phase, now, reason = '', skip = null) {
    for (const host of [true, false]) {
      const self = host ? room.host : room.guest;
      const peer = host ? room.guest : room.host;
      const owner = host ? room.from : room.to;
      if (self === skip || self.userId !== owner || !online(self)) continue;
      if (phase !== 'end' && !rooms.has(room)) return;
      send(self, {
        t: 'city_walk',
        id: room.id,
        place: room.place,
        owner,
        host,
        phase,
        reason,
        friend: host ? room.to : room.from,
        nick: host ? room.toNick : room.fromNick,
        left: Math.max(0, room.until - now),
      });
    }
  }

  function finish(room, reason, now, skip = null) {
    if (!rooms.delete(room)) return;
    joined.delete(room.host);
    joined.delete(room.guest);
    notify(room, 'end', now, reason, skip);
  }

  function drop(c, now = Date.now()) {
    const room = joined.get(c);
    if (room) finish(room, 'offline', now, c);
  }

  function offer(c, msg, now) {
    if (joined.has(c)) return error(c, 'busy');
    const id = typeof msg.target === 'string' ? msg.target.trim() : '';
    if (!id || id.length > 96 || id === c.userId || !meetingPlace(msg.place)) return error(c, 'invalid');
    if (muted(c) > now) return error(c, 'muted');
    const peer = connection(id);
    // 不向非好友透露任何在线、所在街区、当前行程或拒绝状态。
    if (!peer || !friends(c, peer) || !online(peer)) return error(c, 'unavailable');
    if (!peer.cityWalkReady) return error(c, 'version');
    if (joined.has(peer)) return error(c, 'busy');
    const pair = JSON.stringify([c.userId, id]);
    if (recent.get(pair) > now || recent.get(c.userId) > now) return error(c, 'cooldown');
    recent.set(pair, now + QUIET_MS);
    recent.set(c.userId, now + 3500);
    const room = {
      id: randomUUID(),
      place: msg.place,
      from: c.userId,
      to: id,
      host: c,
      guest: peer,
      fromNick: c.nick,
      toNick: peer.nick,
      until: now + REPLY_MS,
      accepted: false,
      arrived: 0,
      nextCheck: now + 3000,
    };
    rooms.add(room);
    joined.set(c, room);
    joined.set(peer, room);
    notify(room, 'invite', now);
  }

  function receive(c, msg, now) {
    if (!online(c) || !c.cityWalkReady || c.userId !== msg.owner) return;
    if (msg.op === 'invite') return offer(c, msg, now);
    const room = joined.get(c);
    if (!room || room.id !== msg.id) return error(c, 'stale');
    if (now >= room.until) return finish(room, 'timeout', now);
    if (!live(room) || !friends(room.host, room.guest)) return finish(room, 'offline', now);
    if (msg.op === 'cancel') {
      return finish(room, !room.accepted && c === room.guest ? 'declined' : 'cancelled', now);
    }
    if (msg.op !== 'accept' || room.accepted || c !== room.guest) return error(c, 'invalid');
    if (muted(c) > now) return error(c, 'muted');
    if (muted(room.host) > now) return finish(room, 'offline', now);
    room.accepted = true;
    room.until = now + WALK_MS;
    notify(room, 'walking', now);
  }

  function fresh(c, now) {
    return c.hasPosition && c.walkPacketAt > 0 && now - c.walkPacketAt <= MOVE_TIMEOUT_MS;
  }

  function tick(now) {
    if (recent.size && now >= nextCleanup) {
      nextCleanup = now + 30_000;
      for (const [key, until] of recent) if (until <= now) recent.delete(key);
    }
    if (!rooms.size || now < nextSample) return;
    nextSample = now + SAMPLE_MS;
    for (const room of rooms) {
      if (now >= room.until) {
        finish(room, 'timeout', now);
        continue;
      }
      const { host, guest } = room;
      if (!live(room) || (now >= room.nextCheck && !friends(host, guest))) {
        finish(room, 'offline', now);
        continue;
      }
      if (now >= room.nextCheck) room.nextCheck = now + 3000;
      if (!room.accepted) continue;
      // 只认联机移动流，不认邀请包坐标。到点还需并肩停留片刻，穿过楼层、乘车掠过都不会误判。
      if (!fresh(host, now) || !fresh(guest, now) || !togetherHere(room.place, host, guest)) {
        room.arrived = 0;
        continue;
      }
      if (!room.arrived) room.arrived = now;
      if (now - room.arrived < 800) continue;
      if (!friends(host, guest)) {
        finish(room, 'offline', now);
        continue;
      }
      onMeet?.(host, guest, now);
      finish(room, 'met', now);
    }
  }

  function close() {
    for (const { host, guest } of rooms) {
      joined.delete(host);
      joined.delete(guest);
    }
    rooms.clear();
    recent.clear();
  }
  return { receive, drop, tick, close };
}

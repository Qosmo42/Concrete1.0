import { randomUUID } from 'node:crypto';
import { POOL_TABLES, poolRailDistance } from '../src/map/landmarks/luobozhou-sunset-bar/ClubTables.js';
import { clubByKey, insideClub, POOL_HALLS } from '../src/map/billiards/PoolPlan.js';
import { createPoolRoom } from '../src/game/PoolRoom.js';
import { MATCH_VERSION, PASS_PRICE, validStake } from '../src/game/TableRules.js';
import { restFromFlags } from '../src/net/NetSyncFlags.js';
import { allFriends, tableStakesEnabled } from './TableLedger.mjs';

const island = 'island';
const sites = new Map([...POOL_TABLES, ...POOL_HALLS.flatMap((h) => h.tables)].map((t) => [t.id, t]));
function nearby(c) {
  if (!c.hasPosition || c.cleanedUp || c.replaced || c.kicked) return null;
  if (c.ind) {
    const hall = clubByKey(c.homeKey);
    return insideClub(hall, c) ? hall.id : null;
  }
  const t = POOL_TABLES[0];
  return Math.abs(c.y - t.y) < 6 && Math.hypot(c.x - t.x, c.z - t.z) < 27 ? island : null;
}
const atRail = (c, table) =>
  !c.veh && !c.wc?.active && !c.riding && !restFromFlags(c.flags) && poolRailDistance(table, c) < 1.63;

// A single subscription covers the visible room, never all 102 tables.
// Only occupied rooms advance on a server tick. A disconnect isn't a pause.
export function createPoolManager({
  send,
  enabled,
  getStore = () => null,
  connection = () => null,
  stakes = tableStakesEnabled(),
}) {
  const audiences = new Map(),
    watching = new Map(),
    rooms = new Map(),
    live = new Set();
  const admitted = (c, now) => !!c.userId && getStore()?.tables?.getPass(c.userId) > now;
  const features = (seats) => {
    const users = seats.map((c) => c.userId);
    const paid = !!(stakes && users.length === 2 && users.every(Boolean) && users[0] !== users[1]);
    return { paid, friends: paid && allFriends(getStore(), users) };
  };
  function access(c, now, extra = {}) {
    const userId = c.userId || '';
    const store = getStore();
    const wallet = userId && store?.getPlayerWallet?.(userId);
    send(c, {
      t: 'pool_access',
      userId,
      expiresAt: store?.tables?.getPass(userId) || 0,
      serverNowMs: now,
      coins: wallet?.coins,
      saveRevision: wallet?.saveRevision,
      paidEnabled: !!(userId && stakes && store?.tables),
      ...extra,
    });
  }
  function transact(operation) {
    try {
      return operation();
    } catch (err) {
      console.error('[Pool] 钱包事务回滚', err.message);
      return { ok: false, error: '钱包正忙，未扣款，请稍后再试' };
    }
  }
  function updateWallets(ids, now) {
    // Notifications happen after COMMIT. Sending to a stale socket must not
    // turn a completed transfer into a retry or skip the second account.
    for (const id of ids) {
      try {
        const c = connection(id);
        if (c && c.userId === id && !c.cleanedUp) access(c, now);
      } catch (err) {
        console.warn('[Pool] 余额待重新同步', err.message);
      }
    }
  }
  function offer(seats, stake) {
    const { paid, friends } = features(seats);
    if (!paid) return { error: '柳币局需要两位已登录的真人玩家' };
    if (!validStake(stake, friends)) return { error: '自定义金额限互为好友的两人' };
    return { ok: true, id: randomUUID() };
  }
  function closeMatch(match, winner, reason, now) {
    const ids = match.userIds;
    const payment = transact(() =>
      getStore().tables.close(match.id, {
        winnerId: ids[winner],
        loserId: ids[1 - winner],
        refund: winner < 0,
        reason,
        now,
      })
    );
    if (!payment.ok) return false;
    updateWallets(ids, now);
    return true;
  }

  function sync(c, room, msg, flags) {
    const seat = room.seat(c);
    send(c, {
      ...msg,
      seat,
      resultSeat: msg.result ? room.resultSeat(c) : -1,
      ...(seat < 0 ? {} : flags || room.flags()),
    });
  }
  function roomFor(t) {
    if (rooms.has(t.id)) return rooms.get(t.id);
    const zone = t.hall || island;
    let flags = { paid: false, friends: false };
    const room = createPoolRoom(
      t,
      (msg, seats) => {
        if (seats.length) live.add(room);
        else live.delete(room);
        if (!msg.game || msg.result) flags = features(seats);
        for (const c of audiences.get(zone) || []) sync(c, room, msg, flags);
      },
      {
        admitted,
        quote: offer,
        close: closeMatch,
        open(quote, seats, now) {
          const userIds = seats.map((p) => p.userId);
          const request = { id: quote.id, stake: quote.stake, userIds, tableId: t.id, kind: 'pool', now };
          const opened = transact(() => getStore().tables.open(request));
          if (!opened.ok) return opened;
          updateWallets(userIds, now);
          return { ...request, ok: true };
        },
      }
    );
    room.flags = () => flags;
    rooms.set(t.id, room);
    return room;
  }
  function drop(c, now = Date.now()) {
    const zone = watching.get(c);
    if (!zone) return;
    audiences.get(zone)?.delete(c);
    watching.delete(c);
    for (const room of live)
      if (room.has(c)) {
        room.tick(now);
        room.detach(c, now);
      }
  }
  function subscribe(c, zone, now) {
    if (watching.get(c) === zone) return;
    drop(c, now);
    if (!audiences.has(zone)) audiences.set(zone, new Set());
    audiences.get(zone).add(c);
    watching.set(c, zone);
  }
  function receive(c, req, now = Date.now()) {
    const error = (reason) => send(c, { t: 'pool_error', table: req.table, reason });
    if (req.op === 'unwatch') return drop(c, now);
    const t = sites.get(req.table);
    if (req.op === 'leave') {
      const room = rooms.get(t?.id);
      if (!room?.has(c)) return;
      room.tick(now);
      const state = room.snapshot(now);
      if (room.active() && !state.practice && !(req.forfeit === true && req.epoch === state.epoch)) {
        if (req.forfeit) return error('本局已更新，未认输');
        return room.detach(c, now);
      }
      return room.drop(c, now);
    }
    if (!enabled()) return error('球房暂时维护中');
    const zone = nearby(c);
    if (!zone || (t && zone !== (t.hall || island))) return error('请先到这家球房');
    subscribe(c, zone, now);
    if (req.op === 'watch') {
      access(c, now);
      for (const room of live) {
        if ((room.table.hall || island) !== zone) continue;
        room.tick(now);
        if (atRail(c, room.table) && room.resume(c, now)) continue;
        sync(c, room, room.snapshot(now));
      }
      if (t && !live.has(roomFor(t))) {
        const room = roomFor(t);
        sync(c, room, room.snapshot(now));
      }
      return;
    }
    if (!t || !atRail(c, t)) return error('请走到球桌旁再试');
    if (req.op === 'pass') {
      if (!t.hall) return error('萝卜洲两张球桌免台费');
      if (!c.userId) return error('请先登录，观战无需通票');
      if (req.matchVersion !== MATCH_VERSION || req.price !== PASS_PRICE || !Number.isSafeInteger(req.expectedExpiry))
        return error('请确认五店通票的价格');
      const r = transact(() => getStore().tables.buyPass(c.userId, req.expectedExpiry, now));
      access(c, now, { purchase: r.ok, charged: r.charged || 0 });
      if (!r.ok) error(r.error);
      return;
    }
    const room = roomFor(t);
    for (const other of live) if (other !== room && other.seatOf(c) !== -1) return error('你已经加入另一张桌');
    const response = room.receive(c, req, now);
    if (response) {
      if (response !== 'watch') error(response);
      sync(c, room, room.snapshot(now));
    }
  }
  let checkAt = 0,
    abortRetryAt = 0;
  function tick(now) {
    if (!watching.size && !live.size) return;
    if (!enabled()) {
      if (now < abortRetryAt) return;
      for (const room of live) room.abort(now);
      abortRetryAt = live.size ? now + 1000 : 0;
      audiences.clear();
      watching.clear();
      return;
    }
    if (now >= checkAt) {
      checkAt = now + 500;
      for (const [c, zone] of watching) {
        if (nearby(c) !== zone) {
          drop(c, now);
          continue;
        }
        for (const room of live) if (room.has(c) && !atRail(c, room.table)) room.detach(c, now);
      }
    }
    for (const room of live) room.tick(now);
  }
  function close() {
    const now = Date.now();
    for (const r of live) r.abort(now);
    audiences.clear();
    watching.clear();
    rooms.clear();
    live.clear();
  }
  return { receive, tick, drop, close };
}

import { randomUUID } from 'node:crypto';
import { newIncident, incidentRush, EVENT_LENGTH } from '../src/game/trades/TradeCatalog.js';
import { readBook } from '../src/game/trades/TradeBook.js';
import { expireTrade, publicActor, tradeAction } from '../src/game/trades/TradeActions.js';
import { sampleDrive } from '../src/game/trades/RoadOrders.js';

// 每个账号一行，活动只保留当前场。未交接订单跟随连接，断线不扣钱也不补发。
// 车辆运动直接来自现有同步流，逐帧不读写 SQLite，不增加运动报文。
export function createTradeService({ store, send, publish, announce, world, stallEnabled, online }) {
  const db = store?.getDatabase?.();
  db?.exec(`
    CREATE TABLE IF NOT EXISTS trade_books (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, book_json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS trade_incident (
      slot INTEGER PRIMARY KEY CHECK (slot = 1), incident_json TEXT NOT NULL
    );
  `);
  const read = db?.prepare('SELECT book_json FROM trade_books WHERE user_id = ?');
  const write = db?.prepare('INSERT OR REPLACE INTO trade_books(user_id, book_json) VALUES (?, ?)');
  const saveCity = db?.prepare('INSERT OR REPLACE INTO trade_incident(slot,incident_json) VALUES (1, ?)');
  const saved = db?.prepare('SELECT incident_json FROM trade_incident WHERE slot = 1').get();
  let event = saved ? JSON.parse(saved.incident_json) : null;
  const active = new Set();
  let checkAt = 0;

  function replaceCity(next, now) {
    saveCity?.run(JSON.stringify(next));
    event = next;
    announce(event, now);
  }

  function current(now) {
    if (event?.id !== Math.floor(now / EVENT_LENGTH)) {
      replaceCity(newIncident(now, world(now), online()), now);
    }
    return event;
  }

  function updateActor(c) {
    const actor = c.trades ? publicActor(c.trades) : null;
    if (!actor && !c.tradeActor) return;
    if (actor && c.tradeActor && actor.index === c.tradeActor.index && actor.until === c.tradeActor.until &&
        actor.aboard === c.tradeActor.aboard && actor.place === c.tradeActor.place && actor.stall === c.tradeActor.stall) return;
    c.tradeActor = actor;
    c.stateVersion++;
    publish(c, actor);
  }

  function drop(c) {
    active.delete(c);
    c.tradeReady = false;
    c.trades = null;
    updateActor(c);
  }

  function move(c, now) {
    const run = c.trades?.run;
    if (!run || run.stage < 0 || run.interrupted) return;
    sampleDrive(run, pose(c), now);
    if (run.interrupted) {
      updateActor(c);
      send(c, { t: 'trade_meter', id: run.id, interrupted: true });
    } else if (now >= (c.nextTradeMeter || 0)) {
      c.nextTradeMeter = now + 500;
      send(c, { t: 'trade_meter', id: run.id, stage: run.stage, condition: run.condition, viewed: run.viewed,
        lastHit: run.lastHit || undefined, cause: run.cause });
    }
  }

  function pose(c) {
    return {
      x: c.x, y: c.y, z: c.z, veh: c.veh, seat: c.seat, spd: c.spd, yaw: c.yaw, pv: c.pv, f: c.flags,
      ind: c.ind, riding: c.riding, wc: c.wc, occupied: c.passengers?.has(1),
    };
  }

  function reply(c, seq, result, now) {
    const { book, run, queue } = c.trades;
    send(c, { t: 'trade_state', uid: c.userId, seq, st: now, event, book, run, queue, ...result });
  }

  function receive(c, msg, now) {
    const seq = Number.isSafeInteger(msg.seq) ? msg.seq : 0;
    try {
      current(now);
      if (!db || c.guest || !c.userId) {
        send(c, { t: 'trade_city', st: now, event });
        return;
      }
      if (!c.trades) {
        const row = read.get(c.userId);
        c.trades = { book: readBook(row && JSON.parse(row.book_json)), run: null, queue: null };
      }
      // 限时帮摊、已购和正常租用可出定制单。临时召出的摊车本身不授予经营权限。
      if (msg.op === 'queue' && !(msg.vehicle === 'nightvan' && c.trades.book.shiftUntil > now)) {
        const p = store.getPlayerSave(c.userId, { includePhoto: false })?.progress;
        if (!p?.unlockedVehicles?.includes(msg.vehicle) && !(p?.rentals?.[msg.vehicle]?.expiresAt > now)) {
          return reply(c, seq, { error: '需要自有摊车、有效租约或帮摊班次' }, now);
        }
      }
      const state = structuredClone({ ...c.trades, event });
      const result = tradeAction(state, msg, pose(c), {
        now, weather: msg.op === 'accept' ? world(now).weatherId : '', makeId: randomUUID, stallEnabled: stallEnabled(),
      });
      if (result.error) return reply(c, seq, result, now);
      const credit = result.receipt?.coins || result.grant || 0;
      const cityChanged = state.event.points !== event.points;
      if (result.receipt || result.packed || result.grant || result.shift) {
        store.runInTransaction(() => {
          if (credit) {
            const payment = store.adjustUserProfileAtomic(c.userId, { credit, now });
            if (!payment.ok) throw new Error(payment.error || 'wallet');
            result.balance = { coins: payment.coins, revision: payment.saveRevision };
          }
          write.run(c.userId, JSON.stringify(state.book));
          if (cityChanged) saveCity.run(JSON.stringify(state.event));
        });
      }
      event = state.event;
      c.trades = { book: state.book, run: state.run, queue: state.queue };
      if (state.run || state.queue) active.add(c);
      else active.delete(c);
      updateActor(c);
      reply(c, seq, result, now);
      if (cityChanged) announce(event, now);
    } catch (err) {
      console.warn('[TradeService] 结算未完成', err.message);
      send(c, { t: 'trade_state', uid: c.userId, seq, st: now, error: '这次没能对账，请重试' });
    }
  }

  function tick(now) {
    if (now < checkAt) return;
    checkAt = now + 1000;
    if (!active.size && (!event || !online())) return;
    // 定时器和整座城的位置同步共用一帧。落盘失败保留上一版，下一秒重试，照常清理过期单。
    try {
      const e = current(now);
      const rush = !e.rush && incidentRush(e, now, world(now).weatherId);
      if (rush) replaceCity({ ...e, rush }, now);
    } catch (err) {
      console.warn('[TradeService] 换场或急召未保存，将重试', err.message);
    }
    for (const c of active) {
      const { run, queue } = c.trades;
      expireTrade(c.trades, now);
      if (run === c.trades.run && queue === c.trades.queue) continue;
      active.delete(c);
      updateActor(c);
      reply(c, 0, { expired: !!run }, now);
    }
  }
  return { receive, move, drop, tick };
}

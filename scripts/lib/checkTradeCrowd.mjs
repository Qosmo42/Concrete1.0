import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSqliteStore } from '../../server/SqliteStore.mjs';
import { createTradeService } from '../../server/TradeService.mjs';
import { BY_STOP, STOPS, EVENT_LENGTH } from '../../src/game/trades/TradeCatalog.js';
import { readBook } from '../../src/game/trades/TradeBook.js';

// 用独立时钟交错推进 24 名街坊的驾驶、帮摊和领奖，覆盖换场、服务重建及同一笔结算重试。
// 这里只验玩法和真实 SQLite 账目。网络和 3D 交接另由 checkTradeNetwork 与 checkTradeJourney 验证。
export function checkTradeCrowd() {
  const dir = mkdtempSync(join(tmpdir(), 'lz-trade-crowd-'));
  const store = createSqliteStore({ dataDir: dir });
  const players = [], rounds = 12;
  let now, event, weatherId, world, seq = 0, receipts = 0, claims = 0, rejected = 0, relays = 0, groups = 0;
  const balance = p => store.getPlayerSave(p.userId).progress.coins;
  const service = () => createTradeService({
    store, world: () => ({ weatherId }), online: () => players.length, stallEnabled: () => true,
    send(c, msg) { if (msg.t === 'trade_state') c.answer = msg; },
    announce(e) { event = e; },
    publish(c, actor) { assert(!actor || (!actor.book && !actor.balance)); },
  });

  function request(c, op, input = {}, retry = false) {
    world.receive(c, { op, seq: ++seq, ...input }, now);
    const r = c.answer;
    assert.equal(r.seq, seq);
    assert.equal(!!r.error, retry, op + ' ' + (r.error || '重复请求未拦截'));
    if (retry) rejected++;
    if (r.receipt) {
      receipts++;
      c.expected += r.receipt.coins;
      if (r.receipt.rows.some(([label]) => label === '三行接力')) relays++;
      if (r.receipt.rows.some(([label]) => label === '团购')) groups++;
    }
    if (r.grant) {
      claims++;
      c.expected += r.grant;
    }
    if (r.balance) assert.equal(r.balance.coins, c.expected);
    assert.deepEqual(readBook(r.book), r.book);
    return r;
  }

  function reconnect() {
    for (const c of players) {
      const past = c.trades?.book;
      if (past) world.drop(c);
      const next = request(c, 'sync').book;
      if (past) assert.deepEqual(next, past);
      assert.equal(c.expected, balance(c));
    }
  }

  function stall(c) {
    const { x, y, z } = BY_STOP[event.stop];
    Object.assign(c, { x, y, z, spd: 0, veh: null, pv: [['nightvan', x, y, z, 0, 4]] });
    request(c, 'shift');
    const { order } = request(c, 'queue', { vehicle: 'nightvan' }).queue;
    const slot = order.stock[order.wanted] ? order.wanted : -1;
    return { c, sale: { slot, turn: order.turn } };
  }

  function driver(c, role, double) {
    const group = role === 'delivery' && c.trades.book.group;
    const from = group ? group.from : event.stop;
    const variant = group ? 1 : (role === 'delivery' && double) ? 2 : 0;
    let p = BY_STOP[from];
    Object.assign(c, { x: p.x, y: p.y, z: p.z, veh: role === 'delivery' ? 'ninebot' : 'miniev', pv: [], spd: 0 });
    const { run } = request(c, 'accept', { city: event.id, role, from, variant });
    request(c, 'step', { id: run.id, stage: -1 });
    const route = [];
    for (const leg of run.legs) {
      const q = BY_STOP[leg.to];
      const step = Math.sign(STOPS.indexOf(q) - STOPS.indexOf(p));
      while (p !== q) {
        const target = STOPS[STOPS.indexOf(p) + step];
        const num = Math.ceil(Math.hypot(target.x - p.x, target.z - p.z) / 1.6);
        for (let k = 1; k <= num; k++) {
          route.push({ x: p.x + (target.x - p.x) * k / num, z: p.z + (target.z - p.z) * k / num });
        }
        p = target;
      }
      route.at(-1).end = true;
    }
    return { c, route };
  }

  function drive(jobs) {
    for (let k = 0; k < Math.max(...jobs.map(job => job.route.length)); k++) {
      now += 200;
      for (const { c, route } of jobs) {
        const next = route[k];
        if (!next) continue;
        Object.assign(c, { x: next.x, z: next.z, spd: 8 });
        world.move(c, now);
        if (next.end) {
          c.spd = 0;
          const { id, stage } = c.trades.run;
          request(c, 'step', { id, stage });
          request(c, 'step', { id, stage }, true);
        }
      }
      world.tick(now);
    }
  }

  try {
    for (let i = 0; i < 24; i++) {
      const name = 'tradecrowd' + i;
      const r = store.registerUserAtomic({ username: name, usernameKey: name, skipInviteCheck: true,
        passwordSalt: 'test', passwordHash: 'test', referralCodeGenerator: () => name.toUpperCase() });
      assert(r.ok, r.error);
      const c = { userId: r.user.id, stateVersion: 0, spd: 0, yaw: 0, ...BY_STOP.port };
      players.push({ ...c, expected: balance(c) });
    }
    world = service();
    for (let i = 0; i < rounds; i++) {
      now = (5000004 + i) * EVENT_LENGTH + 5500;
      weatherId = ['clear', 'heavy_rain', 'snow', 'clear'][i % 4];
      reconnect();
      const jobs = [], sales = [], city = event.id;
      for (const [k, c] of players.entries()) {
        const role = ['stall', 'delivery', 'ride'][(k + i) % 3];
        if (role === 'stall') sales.push(stall(c));
        else jobs.push(driver(c, role, i % 3 === 0));
      }
      now += 1500;
      for (const { c, sale } of sales) {
        request(c, 'serve', sale);
        request(c, 'serve', sale, true);
      }
      drive(jobs);
      assert(event.points >= event.goal && Object.values(event.counts).every(n => n > 0));
      const saved = structuredClone(event);
      for (const c of players) {
        assert(c.trades.book.points > 0 && c.trades.book.city === city);
        request(c, 'claim', { city });
        request(c, 'claim', { city }, true);
        assert.equal(c.expected, balance(c));
        world.drop(c);
        c.previous = c.answer.book;
      }
      world = service();
      for (const c of players) {
        const fresh = request(c, 'sync');
        assert.deepEqual(fresh.event, saved);
        assert.deepEqual(fresh.book, c.previous);
      }
    }
    reconnect();
    assert.equal(claims, players.length * rounds);
    assert.equal(relays, rounds);
    assert(groups > 0);
    assert.equal(rejected, claims + receipts);
    console.log('通过 · 24 个模拟账号跨 12 场', { receipts, claims, groups, relays, rejected });
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

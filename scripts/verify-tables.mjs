import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSqliteStore } from '../server/SqliteStore.mjs';
import { createPingWatchdog } from '../src/net/MultiplayerClient.js';
import { createPoolManager } from '../server/PoolManager.mjs';
import { POOL_HALLS } from '../src/map/billiards/PoolPlan.js';
import { POOL_TABLES } from '../src/map/landmarks/luobozhou-sunset-bar/ClubTables.js';
import { POOL_TURN_MS } from '../src/game/PoolRules.js';
import { createBarDiceManager } from '../server/BarDiceManager.mjs';
import { MATCH_VERSION, TABLE_TURN_MS, isValidDiceBid, legalDiceBids } from '../src/game/TableRules.js';
import { evaluateLiarDiceCount, computeNpcDiceAction } from '../src/game/BarCocktailCatalog.js';

function calls() {
  let checked = 0;
  const call = (count, face, zhai) => ({ count, face, zhai });
  // Independent brute-force oracle. Includes 2/3/4-person floors after conversion.
  for (const n of [2, 3, 4]) {
    const total = n * 5;
    const first = legalDiceBids(null, total);
    assert.deepEqual(
      first.filter((b) => b.count === n),
      [call(n, 1, true)]
    );
    assert.equal(first.filter((b) => b.count === n + 1).length, 6);
    assert.equal(first.filter((b) => b.count === n + 2).length, 11);
    for (const prev of [null, ...first]) {
      const legal = legalDiceBids(prev, total);
      let count = 0;
      for (let q = 1; q <= total + 1; q++)
        for (let f = 1; f <= 6; f++)
          for (const z of [true, false]) {
            const open = q <= total && (z ? (f === 1 ? q >= n : q > n) : f > 1 && q >= n + 2);
            const raise =
              !prev ||
              (z === prev.zhai
                ? q > prev.count || (q === prev.count && f > prev.face)
                : z
                  ? 2 * q > prev.count
                  : q >= 2 * prev.count);
            if (open && raise) count++;
            assert.equal(isValidDiceBid(prev, call(q, f, z), total), open && raise);
            checked++;
          }
      assert.equal(legal.length, count);
      const ai = computeNpcDiceAction({ currentBid: prev, totalDice: total });
      if (ai.action === 'challenge') assert.ok(prev);
      else assert.ok(isValidDiceBid(prev, ai.bid, total));
    }
  }
  for (const q of [10, 11]) {
    assert.ok(isValidDiceBid(call(q, 5, false), call(6, 2, true)));
    assert.ok(!isValidDiceBid(call(q, 5, false), call(5, 6, true)));
  }
  assert.ok(isValidDiceBid(call(6, 3, false), call(6, 4, false)));
  assert.ok(isValidDiceBid(call(6, 5, true), call(12, 2, false)));
  for (const b of [
    call(4, 2, true),
    call(5, 5, false),
    call(6, 1, false),
    call(6.1, 1, true),
    call(10, 2.4, false),
    call(10, 2, 1),
    { count: 6, face: 4 },
  ])
    assert.ok(!isValidDiceBid(null, b));
  assert.equal(
    evaluateLiarDiceCount(
      [
        [1, 1, 3],
        [5, 2],
      ],
      5,
      true
    ),
    1
  );
  assert.equal(
    evaluateLiarDiceCount(
      [
        [1, 1, 3],
        [5, 2],
      ],
      5,
      false
    ),
    3
  );
  console.log('柳州骰规通过', checked, '种叫法及所有上手的陪练决策');
}

function resident(store, name) {
  const registered = store.registerUserAtomic({
    username: name,
    usernameKey: name,
    skipInviteCheck: true,
    passwordSalt: 'sample',
    passwordHash: 'sample',
    referralCodeGenerator: () => name.toUpperCase(),
  });
  const id = registered.user.id;
  assert.ok(store.adjustUserProfileAtomic(id, { credit: 2000 }).ok);
  return id;
}

function ledger(store, ids) {
  const [a, b, c, d] = ids;
  const t = store.tables;
  const coins = () => ids.map((id) => store.getPlayerWallet(id).coins);
  const base = coins(),
    now = 1000000;
  const proposal = { id: 'test-match', tableId: 'dice_table_1', kind: 'dice', stake: 50, userIds: ids };
  assert.ok(!t.open({ ...proposal, stake: 41 }).ok);
  assert.ok(!t.open({ ...proposal, userIds: [a, a] }).ok);
  assert.deepEqual(coins(), base);
  assert.ok(t.open(proposal).ok);
  assert.ok(!t.open({ ...proposal, id: 'other', tableId: 'pool_1', kind: 'pool', userIds: [a, b] }).ok);
  assert.deepEqual(
    coins(),
    base.map((v) => v - 50)
  );
  assert.ok(!t.close(proposal.id, { winnerId: a, loserId: a }).ok);
  assert.ok(t.close(proposal.id, { winnerId: a, loserId: c }).ok);
  assert.ok(!t.close(proposal.id, { refund: true }).ok);
  assert.ok(!t.open(proposal).ok);
  assert.deepEqual(coins(), [base[0] + 50, base[1], base[2] - 50, base[3]]);
  for (const [i, uid] of ids.entries())
    for (const other of ids.slice(0, i)) {
      assert.ok(store.requestFriend(uid, other).ok);
      assert.ok(store.respondFriend(other, uid, true).ok);
    }
  const before = coins();
  assert.ok(t.open({ ...proposal, id: 'friends', stake: 41 }).ok);
  assert.ok(t.close('friends', { refund: true }).ok);
  assert.deepEqual(coins(), before);
  const pass = t.buyPass(b, 0, now);
  assert.equal(pass.expiresAt, now + 3600000);
  assert.equal(pass.charged, 30);
  assert.equal(t.buyPass(b, 0, now + 3599999).charged, 0);
  assert.equal(t.buyPass(b, 0, pass.expiresAt).ok, false);
  assert.equal(coins()[1], before[1] - 30);
  assert.equal(t.buyPass(b, pass.expiresAt, pass.expiresAt).charged, 30);
  assert.equal(coins()[1], before[1] - 60);
  assert.equal(t.getPass(d), 0);
  assert.ok(store.adjustUserProfileAtomic(d, { debit: before[3] - 9 }).ok);
  assert.equal(t.buyPass(d, 0).status, 402);
  const insufficient = coins();
  assert.equal(t.open({ ...proposal, id: 'insufficient' }).status, 402);
  assert.deepEqual(coins(), insufficient);
  assert.ok(store.adjustUserProfileAtomic(d, { credit: before[3] - 9 }).ok);
  console.log('通票、重复购买、好友限制、余额不足、四人差额结算通过');
}

function liveDice(store, ids) {
  const old = process.env.ENABLE_TABLE_STAKES;
  process.env.ENABLE_TABLE_STAKES = '1';
  let now = 7_100_000;
  const manager = createBarDiceManager({ store, clock: () => now });
  const tableId = 'dice_table_1';
  const viewer = ids.map((id, i) => ({ id, username: '市民' + i }));
  const [a, b, c, d] = viewer;
  const state = (p) => manager.getState(p, tableId).table;
  const pay = (people, wager) => {
    const before = coins();
    const offer = { tableId, fillNpcs: false, wager, matchVersion: MATCH_VERSION };
    const proposed = manager.startRound(people[0], offer);
    assert.ok(proposed.awaitingConfirmation, proposed.error);
    for (const v of people) {
      assert.deepEqual(coins(), before, '全桌确认前不得预留柳币');
      assert.ok(manager.startRound(v, { ...offer, proposalId: proposed.table.proposal.id }).ok);
    }
    assert.deepEqual(coins(), before.map((n, i) => n - (people.includes(viewer[i]) ? wager : 0)));
    assert.equal(state(a).phase, 'playing');
  };
  const bid = (v, count, face, zhai) => manager.placeBid(v, { tableId, count, face, zhai, turnId: state(v).turnId });
  const coins = () => ids.map((id) => store.getPlayerWallet(id).coins);
  const sit = (v) => assert.ok(manager.joinTable(v, { tableId }).ok);
  try {
    sit(a);
    sit(b);
    const start = coins();
    assert.equal(manager.startRound(a, { tableId, fillNpcs: false, wager: 10 }).ok, false);
    const offer = { tableId, fillNpcs: false, wager: 50, matchVersion: MATCH_VERSION };
    const proposalId = manager.startRound(a, offer).table.proposal.id;
    const confirm = { ...offer, proposalId };
    assert.ok(manager.startRound(a, confirm).ok);
    assert.deepEqual(coins(), start);
    assert.ok(manager.startRound(b, { ...confirm, cancel: true }).ok);
    assert.equal(manager.startRound(b, confirm).ok, false);
    assert.deepEqual(coins(), start);
    pay([a, b], 10);
    const hand = state(a).seats[0].dice;
    assert.equal(manager.shakeCup(a, { tableId }).ok, false);
    assert.deepEqual(state(a).seats[0].dice, hand);
    assert.equal(state(b).seats[0].dice, null);
    assert.equal(state(c).seats[0].dice, null);
    assert.equal(state(a).turnRemainingMs, 10_000);
    assert.ok(bid(a, 2, 1, true).ok);
    now += 2900;
    manager.onUserPresence(b.id, 'offline');
    now += 2100;
    assert.equal(state(a).turnRemainingMs, 5000);
    manager.onUserPresence(b.id, 'online');
    assert.equal(state(b).turnRemainingMs, 5000);
    assert.ok(bid(b, 4, 2, false).ok);
    now += 9999;
    const t = state(a);
    assert.equal(t.turnRemainingMs, 1);
    now++;
    assert.ok(!manager.placeBid(a, { tableId, count: 5, face: 2, zhai: false, turnId: t.turnId }).ok);
    assert.equal(state(a).lastResult.reason, 'timeout');
    assert.equal(state(b).phase, 'reveal');
    assert.equal(Math.abs(coins()[0] - start[0]), 10);
    assert.equal(coins()[0] + coins()[1], start[0] + start[1]);
    const after = coins();
    pay([a, b], 50);
    now += TABLE_TURN_MS;
    assert.equal(state(b).turnSeatIndex, 2);
    now += TABLE_TURN_MS;
    assert.equal(state(b).phase, 'lobby');
    assert.deepEqual(coins(), after);
    pay([a, b], 50);
    assert.ok(manager.leaveTable(b, { tableId, round: state(b).round }).ok);
    assert.deepEqual(coins(), [after[0] + 50, after[1] - 50, ...after.slice(2)]);
    assert.equal(state(a).lastResult.reason, 'leave');
    sit(b);
    sit(c);
    sit(d);
    const prev = coins();
    pay(viewer, 41);
    assert.ok(!bid(a, 4, 2, true).ok);
    assert.ok(bid(a, 4, 1, true).ok);
    assert.ok(!bid(c, 7, 4, false).ok);
    assert.ok(bid(c, 11, 5, false).ok);
    assert.ok(bid(b, 6, 3, true).ok);
    assert.ok(bid(d, 6, 4, true).ok);
    assert.ok(manager.leaveTable(d, { tableId, round: state(d).round }).ok);
    assert.equal(state(a).totalDice, 20);
    assert.ok(!manager.joinTable(d, { tableId: 'dice_table_2' }).ok);
    assert.ok(manager.challengeBid(a, { tableId, turnId: state(a).turnId }).ok);
    const final = coins();
    assert.deepEqual(final.slice(1, 3), prev.slice(1, 3));
    assert.equal(Math.abs(prev[0] - final[0]), 41);
    assert.equal(final[0] + final[3], prev[0] + prev[3]);
    assert.equal(state(a).lastResult.allSeatDice.flat().length, 20);
    assert.ok(!manager.challengeBid(a, { tableId }).ok);
    assert.deepEqual(coins(), final);
    pay([a, b, c], 10);
    assert.equal(state(a).totalDice, 15);
    const leave = { tableId, round: state(b).round, after: true };
    assert.ok(manager.leaveTable(b, leave).ok);
    assert.equal(state(b).seats[2].leaveAfter, true);
    assert.equal(state(a).seats[2].left, false);
    assert.ok(manager.leaveTable(b, { ...leave, cancelAfter: true }).ok);
    assert.equal(state(a).seats[2].leaveAfter, false);
    assert.ok(manager.leaveTable(c, leave).ok);
    assert.ok(!bid(a, 3, 2, true).ok);
    assert.ok(bid(a, 3, 1, true).ok);
    assert.ok(bid(c, 6, 3, false).ok);
    assert.ok(bid(b, 6, 4, false).ok);
    assert.ok(manager.challengeBid(a, { tableId, turnId: state(a).turnId }).ok);
    assert.equal(state(c).mySeatIndex, -1);
    assert.equal(state(b).mySeatIndex, 2);
    assert.equal(coins()[2], final[2]);
    assert.equal(state(a).lastResult.allSeatDice.flat().length, 15);
    console.log('三人同数加点、打完离桌及取消离桌通过');
    console.log('双人超时、掉线、重连、无首叫、认输及四人换斋飞、离桌留骰、旁人原额退回通过');
  } finally {
    manager.dispose();
    if (old == null) delete process.env.ENABLE_TABLE_STAKES;
    else process.env.ENABLE_TABLE_STAKES = old;
  }
}

function livePool(store, ids) {
  let now = 10000000,
    enabled = true;
  const clients = ids.map((userId, i) => ({ userId, nick: '球友' + (i + 1), id: 'p' + i, hasPosition: true }));
  let [a, b, c, d] = clients;
  const events = [];
  const manager = createPoolManager({
    getStore: () => store,
    enabled: () => enabled,
    stakes: true,
    send: (to, msg) => events.push({ to, msg }),
    connection: (id) => clients.find((p) => p.userId === id),
  });
  const coins = () => ids.map((id) => store.getPlayerWallet(id).coins);
  const diff = (base) => coins().map((v, i) => v - base[i]);
  const expect = (base, ...amount) => assert.deepEqual(diff(base), amount);
  const seat = (p, t) => {
    const room = POOL_HALLS.find((h) => h.id === t.hall);
    Object.assign(p, { x: t.x + 1.39, y: t.y, z: t.z, ind: !!room, homeKey: room?.key || '' });
  };
  const call = (p, t, op, data = {}) => {
    const from = events.length;
    manager.receive(p, { table: t?.id, op, matchVersion: MATCH_VERSION, ...data }, now);
    return events.slice(from).find((e) => e.to === p && e.msg.t === 'pool_error')?.msg.reason;
  };
  const state = (p, t) => events.findLast((e) => e.to === p && e.msg.t === 'pool' && e.msg.table === t.id)?.msg;
  const request = (p, t, op, data) => assert.equal(call(p, t, op, data), undefined, op);
  const buy = (p, t) => request(p, t, 'pass', { price: 30, expectedExpiry: store.tables.getPass(p.userId) });
  const action = (p, t) => {
    const { quote, epoch } = state(p, t);
    return { epoch, proposalId: quote.id, wager: quote.stake };
  };
  const offer = (t, wager) => {
    request(a, t, 'start', { wager, epoch: state(a, t).epoch });
    const choice = action(a, t);
    request(a, t, 'confirm', choice);
    return choice;
  };
  const tick = (ms) => {
    now += ms;
    manager.tick(now);
  };
  assert.equal(POOL_TURN_MS, 10000);
  assert.equal(POOL_HALLS.length, 5);
  const tables = POOL_HALLS.flatMap((h) => h.tables);
  assert.equal(new Set([...POOL_TABLES, ...tables].map((t) => t.id)).size, 102);
  const table = tables[0],
    other = tables[20];
  seat(c, other);
  request(c, other, 'watch');
  const first = coins();
  for (const p of [a, b]) {
    seat(p, table);
    request(p, table, 'watch');
    assert(call(p, table, 'sit'));
    assert(call(p, other, 'pass', { price: 30, expectedExpiry: 0 }));
    assert(call(p, table, 'pass', { price: 0, expectedExpiry: 0 }));
    const old = store.tables.getPass(p.userId);
    buy(p, table);
    request(p, table, 'pass', { price: 30, expectedExpiry: old });
  }
  expect(first, -30, -30, 0, 0);
  assert(!state(c, table));
  for (const h of POOL_HALLS) {
    assert.equal(h.tables.length, 20);
    for (const t of h.tables) {
      seat(a, t);
      request(a, t, 'watch');
      request(a, t, 'sit');
      assert.equal(state(a, t).seat, 0);
      assert.equal(call(a, t, 'start', { wager: 10, practice: true }), '陪练只开放友谊局');
      request(a, t, 'start', { practice: true });
      assert.equal(state(a, t).remaining, 10000);
      request(a, t, 'leave');
      assert(!state(a, t).names.length);
    }
    const t = h.tables[12];
    store.batchUpsertRealtimeStates([{ userId: a.userId, x: t.x, y: t.y, z: t.z }]);
    const saved = store.getPlayerSave(a.userId);
    assert.equal(saved.y, h.y);
    assert.equal(saved.x, h.x);
    store.upsertPlayerSave(a.userId, { state: { x: t.x, y: t.y, z: t.z } });
    assert.equal(store.getPlayerSave(a.userId).z, h.z);
  }
  expect(first, -30, -30, 0, 0);
  console.log('5 家 100 桌全部验票、陪练与离桌通过，跨店同票、跨店隔离、街边存档通过');
  for (const p of [a, b]) {
    seat(p, table);
    request(p, table, 'sit');
  }
  assert(state(a, table).friends);
  assert.equal(state(a, table).names.length, 2);
  assert(!state(c, table));
  seat(d, table);
  request(d, table, 'watch');
  assert.equal(state(d, table).seat, -1);
  assert(!('coins' in state(d, table)));
  assert(call(d, table, 'stroke', { angle: 0, power: 0.8 }));
  const before = coins();
  let choice = offer(table, 41);
  expect(before, 0, 0, 0, 0);
  request(b, table, 'confirm', { ...choice, cancel: true });
  assert(call(b, table, 'confirm', choice));
  expect(before, 0, 0, 0, 0);
  choice = offer(table, 41);
  assert(call(b, table, 'confirm', { ...choice, wager: 100 }));
  tick(10000);
  assert(call(b, table, 'confirm', choice));
  expect(before, 0, 0, 0, 0);
  choice = offer(table, 41);
  request(b, table, 'confirm', choice);
  expect(before, -41, -41, 0, 0);
  assert(call(b, table, 'confirm', choice));
  const start = state(a, table);
  assert.equal(start.wager, 41);
  assert.equal(start.game.turn, 0);
  const epoch = start.epoch;
  manager.drop(a, now);
  tick(7820);
  clients[0] = a = { ...a, id: 'reconnected' };
  request(a, table, 'watch');
  assert.equal(state(a, table).remaining, 2180);
  assert.equal(state(a, table).seat, 0);
  manager.drop(a, now);
  tick(2180);
  assert.deepEqual(state(b, table).timeouts, [1, 0]);
  assert(state(b, table).game.inHand);
  assert.equal(state(b, table).game.turn, 1);
  assert.equal(state(b, table).remaining, 10000);
  request(b, table, 'stroke', { epoch, shots: 1, angle: 1.51, power: 0.11, place: { x: 0, z: 0.1 } });
  const motion = state(b, table).motion;
  assert(motion);
  tick(motion.duration);
  assert.equal(state(b, table).remaining, 10000);
  tick(9999);
  assert.equal(state(b, table).game.winner, -1);
  tick(1);
  const lost = state(b, table);
  assert.deepEqual([lost.result.reason, lost.resultSeat, lost.game.winner, lost.seat], ['连续两次超时', 1, 1, 0]);
  expect(before, -41, 41, 0, 0);
  request(b, table, 'leave');
  assert(!state(b, table).names.length);
  tick(150000);
  expect(before, -41, 41, 0, 0);

  // A pass expiring between confirmations cannot cause a new round or a charge.
  now = store.tables.getPass(a.userId) - 1000;
  for (const p of [a, b]) request(p, table, 'sit');
  choice = offer(table, 50);
  tick(1000);
  request(b, table, 'confirm', choice);
  assert.match(state(a, table).notice, /到期/);
  assert(!state(b, table).game);
  expect(before, -41, 41, 0, 0);
  for (const p of [a, b]) buy(p, table);
  now += 3599000;
  // Open just before expiration. Release idle seats and approach the table again.
  manager.tick(now);
  for (const p of [a, b]) request(p, table, 'sit');
  const preExpiry = coins();
  choice = offer(table, 50);
  request(b, table, 'confirm', choice);
  tick(1001);
  const live = state(b, table);
  assert(live.game && live.wager === 50);
  request(a, table, 'after', { epoch: live.epoch, value: true });
  assert(call(b, table, 'leave', { epoch: live.epoch - 1, forfeit: true }));
  request(b, table, 'leave', { epoch: live.epoch, forfeit: true });
  assert.equal(state(a, table).result.reason, '主动认输');
  assert.equal(state(a, table).result.winner, 0);
  assert.equal(state(a, table).names.length, 0);
  expect(preExpiry, 50, -50, 0, 0);
  assert(call(a, table, 'sit'));
  assert(call(b, table, 'sit'));
  expect(preExpiry, 50, -50, 0, 0);
  const island = POOL_TABLES[0];
  for (const p of [a, b]) {
    seat(p, island);
    request(p, island, 'sit');
    assert(call(p, island, 'pass', { price: 30, expectedExpiry: store.tables.getPass(p.userId) }));
  }
  // A failed write must keep the original verdict across reconnect, leave and a late shot.
  choice = offer(island, 10);
  request(b, island, 'confirm', choice);
  const savedClose = store.tables.close;
  let failures = 1;
  store.tables.close = (...args) => (failures-- > 0 ? { ok: false, error: 'busy' } : savedClose(...args));
  const activeEpoch = state(a, island).epoch;
  request(a, island, 'leave', { epoch: activeEpoch, forfeit: true });
  assert.equal(state(b, island).settling, true);
  assert(!state(b, island).result);
  expect(preExpiry, 40, -60, 0, 0);
  assert(call(a, island, 'stroke', { epoch: activeEpoch, shots: 0, angle: 0, power: 0.5 }));
  manager.drop(a, now);
  request(a, island, 'watch');
  tick(999);
  assert.equal(state(a, island).settling, true);
  tick(1);
  store.tables.close = savedClose;
  assert.equal(state(a, island).result.winner, 1);
  assert.equal(state(a, island).seat, -1);
  assert.equal(state(b, island).result.reason, '主动认输');
  tick(10100);
  expect(preExpiry, 40, -40, 0, 0);
  request(b, island, 'leave');
  for (const p of [a, b]) request(p, island, 'sit');
  console.log('结算失败重试期间锁定原胜负，重连不重复扣款通过');
  const maintenance = coins();
  choice = offer(island, 100);
  request(b, island, 'confirm', choice);
  expect(maintenance, -100, -100, 0, 0);
  enabled = false;
  tick(20);
  expect(maintenance, 0, 0, 0, 0);
  manager.close();
  assert.equal(store.tables.recover(), 0);
  console.log('同桌二次确认、超时自由球、断线不加时、两次判负、到期不续、认输、免台费与停服退款通过');
}

function interruptedHeartbeat() {
  const ping = createPingWatchdog();
  ping.reset(100);
  // Touch boot arrived 27.7s after the last reply. Probe the same socket.
  assert.equal(ping.timedOut(27800), false);
  ping.reset(27840);
  assert.equal(ping.timedOut(56000), false);
  assert.equal(ping.timedOut(61000), true, '恢复后探测无响应也必须重连');
  ping.reset(70000);
  assert.equal(ping.timedOut(100000), false);
  assert.equal(ping.timedOut(130000), true, '多次挂起不能无限推迟重连');
  ping.reset(140000);
  for (const t of [145000, 150000, 155000]) assert.equal(ping.timedOut(t), false);
  assert.equal(ping.timedOut(160000), true, '正常发送心跳时仍按原时限断开');
  console.log('触屏加载中断后的心跳复核、重复挂起、连接无回应及正常超时通过');
}

interruptedHeartbeat();
calls();
const dataDir = mkdtempSync(join(tmpdir(), 'lz-tables-'));
let store = createSqliteStore({ dataDir });
try {
  const ids = ['qaone', 'qatwo', 'qathree', 'qafour'].map((n) => resident(store, n));
  ledger(store, ids);
  liveDice(store, ids);
  livePool(store, ids);
  const snapshot = () => ids.map((u) => store.getPlayerWallet(u).coins);
  const before = snapshot(),
    until = store.tables.getPass(ids[1]);
  assert.ok(store.tables.open({ id: 'crash1', tableId: 'p1', kind: 'pool', stake: 10, userIds: ids.slice(0, 2) }).ok);
  assert.ok(store.tables.open({ id: 'crash2', tableId: 'd1', kind: 'dice', stake: 500, userIds: ids.slice(2) }).ok);
  store.close();
  store = createSqliteStore({ dataDir });
  assert.equal(store.tables.getPass(ids[1]), until);
  assert.deepEqual([store.tables.recover(), store.tables.recover()], [2, 0]);
  assert.deepEqual(snapshot(), before);
  console.log('重启后通票保留、两种对局各退一次通过');
} finally {
  store.close();
  rmSync(dataDir, { recursive: true, force: true });
}

if (process.argv.includes('--play')) {
  const { walkPoolClubs } = await import('./lib/walkPoolClubs.mjs');
  await walkPoolClubs();
}

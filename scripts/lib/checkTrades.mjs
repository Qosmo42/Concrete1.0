import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSqliteStore } from '../../server/SqliteStore.mjs';
import { createPlayerProgressStore } from '../../src/game/PlayerProgressStore.js';
import { NET_FLAG_CRASHED, NET_FLAG_DRIFTING, NET_FLAG_WHEELIE } from '../../src/net/NetSyncFlags.js';
import { openingFrame } from '../../src/game/trades/OpeningPhoto.js';
import { createTradeSession } from '../../src/game/trades/TradeSession.js';
import { createTradeService } from '../../server/TradeService.mjs';
import { newIncident, STOPS, BY_STOP, PEOPLE, SPECIALS, EVENT_LENGTH, greetingFor, incidentRush, activeRush, SHIFT_LENGTH } from '../../src/game/trades/TradeCatalog.js';
import { tradeAction, expireTrade, publicActor } from '../../src/game/trades/TradeActions.js';
import { hostAdvice, readBook, shiftsLeft, reward, nextPack, referGroup, stallOrder, nextRole, SECOND_TIP } from '../../src/game/trades/TradeBook.js';
import { aboveDepot, departureHeading, stallParking, workParking, makeOffer, currentStop, sampleDrive, qualityOf, startRun, extraOrder, advanceOrder } from '../../src/game/trades/RoadOrders.js';

import { activeOrder, shopView, friendMemory, cityCard, offerList, friendView } from '../../src/ui/trades/TradeViews.js';

function checkGroups() {
  let n = 0;
  for (const vehicle of Object.keys(SPECIALS)) for (const position of STOPS) {
    for (let i = 0; i < 6; i++) for (let index = 0; index < PEOPLE.length; index++) {
      const time = 5000 + i * EVENT_LENGTH;
      const event = newIncident(time);
      const book = readBook({ praise: 2 });
      referGroup(book, { index, match: true, vehicle }, position.id, 1);
      assert.deepEqual(readBook(book), book);
      const run = startRun(makeOffer(book, event, '', position.id, 'delivery', 1), time, 'one');
      assert(run.group && run.legs[0].helps && !extraOrder(run));
      assert.equal(publicActor({ run }).index, index);
      const choices = [0, 1, 2].flatMap(v => makeOffer(book, event, '', position.id, 'delivery', v).legs);
      assert.equal(new Set(choices.map(leg => leg.index)).size, 4, '团购、顺路双单和短单的客人要错开');
      const ui = { book, position, event, time, ready: true, owned: [vehicle], stall: { open: false }, stallEnabled: true };
      const cards = [activeOrder({ ...ui, run }), shopView(ui, vehicle), cityCard(ui),
        offerList(ui, 'delivery', position.id), friendView(ui), friendMemory(ui, index)];
      for (const html of cards) assert.doesNotMatch(html, /undefined|NaN/);
      n++;
    }
  }
  console.log('三种摊车、牵线人、取货点与活动团单组合通过', n);
}

// 不手工指定下一位街坊。跟随团单、本人约车和到摊回访，均衡一箱应刚好招待六人。
function checkNeighbourLoop() {
  let tours = 0;
  for (const weather of ['clear', 'heavy_rain', 'snowstorm']) for (const origin of STOPS) for (let i = 0; i < 6; i++) {
    let now = (3000000 + i) * EVENT_LENGTH + 1000;
    let station = origin, seq = 0;
    const s = { book: readBook(), event: newIncident(now, { weatherId: weather }) };
    const pos = { ...station, spd: 0, yaw: 0 };
    function advance(ms) {
      now += ms;
      if (now >= s.event.endsAt) s.event = newIncident(now, { weatherId: weather });
    }
    const act = (op, fields) => tradeAction(s, { op, ...fields }, pos, { now, weather, makeId: () => String(++seq) });
    for (let k = 0; k < PEOPLE.length; k++) {
      let line = '';
      for (const role of ['delivery', 'ride']) {
        advance(5000);
        const variant = role === 'delivery' && k ? 1 : 0;
        assert(act('accept', { role, variant, from: station.id, city: s.event.id }).accepted);
        const { run } = s;
        assert.equal(run.legs[0].index, k);
        if (role === 'ride' && k) assert(run.invitation && line.includes(run.invitation));
        pos.veh = role === 'delivery' ? 'ninebot' : 'miniev';
        pos.pv = [];
        assert(act('step', { id: run.id, stage: -1 }).picked);
        const a = STOPS.indexOf(station), b = STOPS.indexOf(currentStop(run)), sign = Math.sign(b - a);
        for (let j = a; j !== b; j += sign) {
          const p = STOPS[j], q = STOPS[j + sign];
          const n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / (run.via ? 2 : 3));
          pos.spd = run.via ? 8 : 12;
          for (let m = 1; m <= n; ++m) {
            advance(250);
            pos.x = p.x + (q.x - p.x) * m / n;
            pos.z = p.z + (q.z - p.z) * m / n;
            sampleDrive(run, pos, now);
          }
        }
        pos.spd = 0;
        station = STOPS[b];
        const bill = act('step', { id: run.id, stage: 0 }).receipt;
        assert.equal(bill.stars, 5);
        if (variant) assert(bill.rideInvite);
        line = bill.reply;
      }
      pos.veh = null;
      advance(7500);
      assert(act('shift').shift);
      pos.pv = [['nightvan', pos.x, pos.y, pos.z + 2, 0, 4]];
      assert(act('queue', { vehicle: 'nightvan' }).queued);
      const { order } = s.queue;
      assert.equal(order.index, k);
      const served = act('serve', { turn: order.turn, slot: order.wanted }).receipt;
      assert(served.match && served.referred && served.gift === PEOPLE[k].gift);
      s.book = readBook(s.book);
    }
    assert(s.book.friends.every(f => f.mask === 7));
    assert.equal(s.book.groups, 5);
    assert.equal(s.book.streak, 18);
    tours++;
  }
  console.log('通过 · 七站起步、六种事件与晴雨雪，连续十八单集齐六份信物', tours, '条路线');
}

function checkOffers() {
  const position = { x: -470, y: 7.6, z: 452 };
  const visitor = { position, mode: 'foot' };
  assert(aboveDepot(visitor, 'port'));
  assert(!aboveDepot(visitor, 'bay'));
  assert(!aboveDepot({ ...visitor, mode: 'drive' }, 'port'));
  assert(!aboveDepot({ ...visitor, position: BY_STOP.port }, 'port'));
  assert.equal(stallParking(position), undefined);
  for (const stop of STOPS) {
    const { parkingCandidates, parkingHeading } = stallParking(stop);
    const [x, z] = parkingCandidates[0];
    assert(Math.abs(Math.hypot(x - stop.x, z - stop.z) - 4) < .01);
    assert(Math.hypot(x + 1.45 * Math.cos(parkingHeading) - stop.curb.x, z - 1.45 * Math.sin(parkingHeading) - stop.curb.z) < .5);
  }
  let n = 0;
  for (let i = 0; i < 6; i++) {
    const event = newIncident(i * EVENT_LENGTH);
    for (const s of STOPS) for (const role of ['delivery', 'ride']) for (const v of [0, 1, 2]) {
      for (let j = 0; j < PEOPLE.length; j++) {
        const b = readBook({ counts: { [role]: j } });
        const o = makeOffer(b, event, 'heavy_rain', s.id, role, v);
        const route = startRun(o, event.endsAt - 50000, 'road');
        const to = BY_STOP[o.legs[0].to];
        const yaw = departureHeading(route, s);
        assert(Math.sin(yaw) * (to.x - s.x) + Math.cos(yaw) * (to.z - s.z) > 0);
        const [[x, z]] = workParking(route, s.curb).parkingCandidates;
        assert(Math.abs((x - s.x) * Math.cos(yaw) - (z - s.z) * Math.sin(yaw) + 1.55) < .01);
        assert.equal(workParking({ ...route, stage: 0 }, s), undefined);
        assert.equal(departureHeading({ ...route, stage: 0 }, s), undefined);
        assert.equal(departureHeading(route, to), undefined);
        assert(o.legs.every(l => l.length > 100 && l.fare > 0 && l.seconds > 20));
        assert(!o.via || (o.via !== o.from && o.via !== o.legs[0].to));
        assert.equal(o.wet, true);
        assert.equal(o.legs.length, role === 'delivery' && v === 2 ? 2 : 1);
        n++;
      }
    }
  }
  console.log('派单组合通过', n);
}

function checkHandling() {
  const now = EVENT_LENGTH * 800;
  function replay(track) {
    const order = makeOffer(readBook(), newIncident(now), '', 'bay', 'ride', 0);
    const run = Object.assign(startRun(order, now, 'test'), { stage: 0, picked: now, vehicle: 'miniev' });
    track.forEach(([yaw, spd, f = 0], i) => sampleDrive(run,
      { x: i, y: -2, z: 0, veh: 'miniev', yaw, spd, f }, now + i * 90));
    return run;
  }
  const taps = [[0, 11], [.11, 11], [.2, 11], [.28, 11], [.15, 11], [.03, 11]];
  assert.equal(replay([...taps, ...taps, ...taps]).condition, 100);
  const bend = replay(taps.map((_, i) => [i * .161, 13]));
  assert.equal(bend.cause, '急转');
  assert.equal(bend.condition, 88);
  const brake = replay(taps.map((_, i) => [0, 17 - i * 1.4]));
  assert.equal(brake.cause, '急刹');
  for (const flag of [NET_FLAG_CRASHED, NET_FLAG_WHEELIE, NET_FLAG_DRIFTING]) {
    const bump = replay(taps.map(() => [0, 10, flag]));
    assert.equal(bump.condition, 82, '一次连贯动作只扣一次');
    assert.equal(qualityOf(readBook({ counts: { ride: 3 } }), bump, now).condition, 87);
  }
  console.log('通过 · 按键纠偏、急转、急刹、持续漂移和减震垫');
}

function checkPortrait() {
  const stand = { x: 0, y: -2, z: 0 };
  for (const side of [-1, 1]) {
    const person = { ...stand, x: 1.45 * side };
    const open = openingFrame(stand, 0, person);
    const wall = { blockedAt(x, z, r, bottom, top, options) {
      assert.equal(options.allowSyncFlush, false);
      assert(top > bottom);
      return x * side + r > 2.5;
    } };
    assert(open.x * side > 4);
    const lane = openingFrame(stand, 0, person, wall);
    assert(lane.x * side > 1.4 && lane.x * side <= 2.3);
    const post = { blockedAt: (x, z) => Math.hypot(x - (open.x + person.x) / 2, z - open.z / 2) < 0.32 };
    assert.notDeepEqual(openingFrame(stand, 0, person, post), open);
    assert.equal(openingFrame(stand, 0, person, { blockedAt: () => true }), null);
    assert.equal(openingFrame(stand, 0, { ...person, z: 10 }), null);
    const atEnd = { ...stand, x: 0.3, z: 3 * side };
    const frame = openingFrame(stand, 0, atEnd, { blockedAt: (x, _z, r) => x + r > 1.25 });
    assert(frame.z * side > 3 && frame.x < 0, '从人站的那端拍，别隔着车身拍');
  }
}

function checkPreview() {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const memory = new Map();
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true, value: { getItem: k => memory.get(k), setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k) },
    });
    const p = createPlayerProgressStore();
    const initial = p.getCoins();
    const book = p.getTradePreview();
    book.counts.stall = 4;
    assert(p.applyTradeResult({ uid: '', book, grant: 18 }));
    assert(!p.applyTradeResult({ uid: 'someone', book, grant: 50 }));
    p.flushLocalStorage();
    const saved = createPlayerProgressStore();
    assert.equal(saved.getCoins(), initial + 18);
    assert.equal(saved.getTradePreview().counts.stall, 4);

    // 同场刷新要保留各行的接力棒，急召不能重新起算。下一场只清活动进度。
    let now = 2900010 * EVENT_LENGTH + 20000;
    let host;
    const session = progressStore => createTradeSession({
      multiplayer: { getServerNowMs: () => now, on() {} }, authClient: { getUser: () => null, onAuthChange() {} },
      progressStore, npcSystem: { bindTradeCustomers(provider) { host = provider; } }, weather: () => 'snowstorm', onChange() {},
      pose: () => ({ ...BY_STOP.port, pv: [] }), stallEnabled: () => true,
    });
    const event = newIncident(now);
    const trial = saved.getTradePreview();
    for (const role of ['stall', 'delivery', 'stall', 'delivery', 'stall']) {
      now += 6000;
      reward(trial, event, { role, index: 1, stars: 5, fare: 10, helps: true, stop: event.stop, now });
    }
    saved.applyTradeResult({ uid: '', book: trial, event });
    saved.flushGuestProgress();
    const after = createPlayerProgressStore();
    const first = session(after);
    assert.deepEqual(first.state().event, event);
    first.tick();
    const rush = first.state().event.rush;
    assert.equal(rush.role, 'ride');
    after.flushGuestProgress();
    now += 16000;
    const restored = session(createPlayerProgressStore());
    assert.deepEqual(restored.state().event, first.state().event);
    const talk = () => host.line('event', host.cast().get('event'));
    assert.match(talk(), /来领 ¥55/);
    assert.equal(hostAdvice(readBook(), event, now).role, 'ride');
    assert(!hostAdvice(readBook(), event, now).line.includes('来领'));
    assert(restored.request('claim', { city: event.id }));
    assert.match(talk(), /接客.*最后一棒/);
    const full = { ...event, counts: { ...event.counts, ride: 1 } };
    assert.match(hostAdvice(restored.state().book, full, now).line, /多亏你/);
    assert.match(hostAdvice(readBook(), full, now).line, /帮一单/);
    assert(!restored.request('claim', { city: event.id }));
    const oldCount = restored.state().book.counts.stall;
    now = event.endsAt + 1;
    restored.tick();
    assert.equal(restored.state().event.points, 0);
    assert(!/来领|多亏你|最后一棒/.test(talk()));
    assert.equal(restored.state().book.counts.stall, oldCount);
    first.dispose();
    restored.dispose();
    console.log('通过 · 游客刷新后保留三行贡献和急召结束时间，谢礼只领一次，换场保留职业记录');
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  }
}

function checkMemories() {
  const now = 60002 * EVENT_LENGTH;
  const book = readBook();
  const event = newIncident(now);
  const s = { book, event };
  function viewRide(viewed) {
    book.invited = 0;
    const route = makeOffer(book, event, '', 'port', 'ride', 0);
    assert.equal(route.via, 'stage');
    s.run = Object.assign(startRun(route, now, 'car'), {
      stage: 0, viewed, started: now, deadline: now + 40000, travelled: 320, vehicle: 'miniev',
    });
    return advanceOrder(s, { ...currentStop(s.run), veh: 'miniev', spd: 0 }, now + 32000).receipt;
  }
  const missed = viewRide(0);
  assert.equal(missed.cityPoints, 0);
  const friend = book.friends[0];
  assert.equal(friend.miss, 'view');
  assert.equal(nextRole(friend), 'ride');
  assert.match(greetingFor(readBook(book), PEOPLE[0].key), /没赶上江景/);
  assert.match(friendView({ book, ready: true }), /挽回口碑/);
  const second = viewRide(2);
  assert.equal(second.cityPoints, 1);
  assert(second.recovered && second.rows.some(([label, n]) => label === '挽回口碑' && n === SECOND_TIP));
  assert.equal(friend.miss, '');
  assert(!viewRide(2).recovered);
  // 同一位熟客在三辆摊车有各自的老样子。错配与普通出餐都不能把原来的喜好覆盖掉。
  for (const [i, vehicle] of Object.keys(SPECIALS).entries()) {
    reward(book, event, { role: 'stall', index: 0, now, stars: 5, bonus: 10, matched: true, vehicle, wanted: i });
  }
  const restored = readBook(book);
  restored.invited = 0;
  for (const [i, vehicle] of Object.keys(SPECIALS).entries()) {
    const order = stallOrder(restored, event, vehicle, BY_STOP.bay);
    assert.equal(order.wanted, i);
    assert.match(order.request, /老样子/);
  }
  console.log('通过 · 取景到场、失约再约、挽回奖励只结一次、同一熟客三类摊位各记口味');
}

function checkShopAndRush() {
  let now = 60000 * EVENT_LENGTH;
  const book = readBook(), event = newIncident(now);
  const s = { book, event };
  const c = { ...BY_STOP.port, spd: 0, yaw: 0, pv: [['nightvan', BY_STOP.port.x, BY_STOP.port.y, BY_STOP.port.z, 0, 4]] };
  const act = (op, more) => tradeAction(s, { op, vehicle: 'nightvan', ...more }, c, { now, makeId: () => 'job' });
  assert(act('invite', { index: 0 }).error);
  assert(act('shift').shift);
  const left = book.shiftUntil;
  now += 5000;
  assert(act('shift').shift);
  assert.equal(book.shiftUntil, left);
  assert.equal(shiftsLeft(book), 0);
  assert(act('pack', { mix: 3 }).packed);
  assert(act('price', { plan: 2 }).packed);
  assert(act('queue').queued);
  const first = s.queue.order;
  assert.deepEqual(first.stock, [1, 1, 4]);
  assert.equal(first.plan.ttl, 9);
  assert(act('price', { plan: 1 }).packed);
  assert(act('pack', { mix: 1 }).packed);
  const firstSale = act('serve', { turn: 0, slot: first.wanted }).receipt;
  assert(firstSale.match);
  assert(firstSale.rows.some(([title, n]) => title === '合口味' && n >= 21));
  assert.deepEqual(nextPack(book, 'nightvan', 1), [1, 1, 3]);
  assert(act('queue').queued);
  assert.equal(s.queue.order.plan.units, 1);
  assert(act('serve', { turn: 1, slot: 0 }).error);
  now += 18000;
  expireTrade(s, now);
  assert(act('serve', { turn: 1, slot: 0 }).error);
  assert(act('queue').queued);
  const wrong = act('serve', { turn: 1, slot: (s.queue.order.wanted + 1) % 3 }).receipt;
  assert.equal(wrong.stars, 3);
  assert.equal(wrong.chain, 0);
  assert(!wrong.match);
  assert.equal(readBook(book).friends[1].miss, 'taste');
  assert.equal(act('invite', { index: 1 }).invited, 1);
  now += 6200;
  assert(act('queue').queued);
  assert.match(s.queue.order.request, /别拿错/);
  const recovered = act('serve', { turn: 2, slot: s.queue.order.wanted }).receipt;
  assert(recovered.match && recovered.recovered);
  assert.equal(book.friends[1].miss, '');
  assert.equal(act('invite', { index: 0 }).invited, 0);
  assert.equal(readBook(s.book).invited, 0);
  assert.equal(makeOffer(book, event, '', 'port', 'ride', 0).legs[0].index, 0);
  assert.equal(act('invite', { index: -1 }).invited, -1);
  assert.equal(readBook(s.book).invited, -1);
  assert.equal(act('invite', { index: 1 }).invited, 1);
  assert.equal(makeOffer(book, event, '', 'port', 'delivery', 0).legs[0].index, 1);
  assert.equal(act('invite', { index: -1 }).invited, -1);
  assert(!incidentRush(event, now, 'clear'));
  event.rush = incidentRush(event, now, 'heavy_rain');
  assert.equal(activeRush(event, now).role, 'ride');
  assert(!incidentRush(event, now, 'snow'));
  const add = role => reward(book, event, { role, index: 2, stars: 5, fare: 20, bonus: 0, helps: true, now });
  add('delivery');
  const relay = add('ride');
  assert(relay.rows.some(([title, n]) => title === '急召' && n === 18));
  assert(relay.rows.some(([title, n]) => title === '三行接力' && n === 22));
  now += SHIFT_LENGTH;
  assert(!activeRush(event, now));
  assert(!add('ride').rows.some(([k]) => ['急召', '三行接力'].includes(k)));
  assert(act('accept', { from: 'port', role: 'delivery', city: event.id, variant: 0 }).accepted);
  assert(act('stack', { id: 'job', stage: -1 }).stacked);
  assert.equal(s.run.legs.length, 2);
  assert(act('stack', { id: 'job', stage: -1 }).error);
  assert(act('cancel', { id: 'job' }).cancelled);
  assert.equal(s.run, null);
  assert(act('accept', { from: 'sand', role: 'delivery', city: event.id, variant: 1 }).accepted);
  Object.assign(c, BY_STOP.sand, { veh: 'ninebot' });
  assert(act('step', { id: 'job', stage: -1 }).picked);
  const previous = s.run.legs[0].fare;
  assert(act('stack', { id: 'job', stage: 0 }).stacked);
  assert.equal(s.run.legs[1].fare, previous);
  assert.equal(s.run.legs[0].to, 'bridge');
  console.log('通过 · 借车不续时、配货与调价、错单、超时、突发雨雪、三行接力、取餐前后加单');
}

export function checkTrades() {
  checkOffers();
  checkGroups();
  checkNeighbourLoop();
  checkHandling();
  checkPortrait();
  checkPreview();
  checkShopAndRush();
  checkMemories();
  const dataDir = mkdtempSync(join(tmpdir(), 'lz-trade-rules-'));
  const store = createSqliteStore({ dataDir });
  let now = 3000000 * EVENT_LENGTH + 20000;
  const events = [], actors = [];
  const service = () => createTradeService({ store, world: () => ({ weatherId: 'clear' }),
    online: () => 2, stallEnabled: () => true, send: (c, data) => { c.last = structuredClone(data); },
    publish: (c, a) => actors.push(a), announce: ev => events.push(ev) });
  let system = service();
  function player(name) {
    const r = store.registerUserAtomic({ username: name, usernameKey: name, skipInviteCheck: true,
      passwordSalt: 'test', passwordHash: 'test', referralCodeGenerator: () => name.toUpperCase() });
    assert(r.ok, r.error);
    return { userId: r.user.id, stateVersion: 0, spd: 0, yaw: 0, ...BY_STOP.bay };
  }
  function send(c, op, args = {}) {
    system.receive(c, { op, seq: 1, ...args }, now);
    return c.last;
  }
  const balance = c => store.getPlayerSave(c.userId).progress.coins;
  const step = c => send(c, 'step', { id: c.trades.run.id, stage: c.trades.run.stage });
  function roadLeg(c) {
    const p = currentStop(c.trades.run);
    const dx = p.x - c.x, dz = p.z - c.z;
    const count = Math.ceil(Math.hypot(dx, dz) / 2);
    for (let i = 0; i < count; i++) {
      c.x += dx / count;
      c.z += dz / count;
      c.spd = 8;
      now += 250;
      system.move(c, now);
    }
    c.spd = 0;
    return step(c);
  }

  try {
    const a = player('tradetest1'), b = player('tradetest2');
    const start = balance(a);
    const city = send(a, 'sync').event.id;
    assert.equal(shiftsLeft(a.trades.book), 1);
    assert.equal(send(b, 'sync').event.id, city);
    assert(send(a, 'accept', { city, role: 'delivery', variant: 0, from: 'bay' }).accepted);
    assert(actors.at(-1).kitchen && actors.at(-1).place === 'bay');
    assert(step(a).error);
    a.veh = 'ninebot';
    a.y += 10;
    assert(step(a).error);
    a.y -= 10;
    assert(step(a).picked);
    assert(step(a).error);
    const oldId = a.trades.run.id;
    const d = roadLeg(a);
    assert.equal(d.receipt.index, 0);
    assert.equal(d.book.regular, 0);
    assert.equal(balance(a), start + d.receipt.coins);
    assert(send(a, 'step', { stage: 0, id: oldId, coins: 999 }).error);
    assert.equal(balance(a), start + d.receipt.coins);
    assert.match(greetingFor(d.book, 'resident-fq-photographer'), /送/);
    assert.equal(d.book.friends[0].stop, 'willow');
    assert(send(a, 'accept', { city, role: 'ride', variant: 0, from: 'willow' }).accepted);
    assert.equal(a.trades.run.via, 'stage');
    assert(step(a).error);
    a.veh = 'miniev';
    assert(step(a).picked);
    assert.equal(actors.at(-1).aboard, 'miniev');
    const r = roadLeg(a);
    assert.equal(r.receipt.index, 0);
    assert.equal(r.receipt.stars, 5);
    assert(r.receipt.crossed);
    assert.equal(actors.at(-1), null);
    assert.equal(r.book.friends[0].stop, 'port');
    assert.equal(r.book.friends[0].mask, 3);
    a.veh = null;
    assert(send(a, 'shift').shift);
    assert.equal(shiftsLeft(a.trades.book), 2);
    assert(send(a, 'queue', { vehicle: 'nightvan' }).error);
    const serve = c => {
      c.pv = [['nightvan', c.x, c.y, c.z, 0, 4]];
      const { queue } = send(c, 'queue', { vehicle: 'nightvan' });
      assert(queue);
      return send(c, 'serve', { turn: queue.turn, slot: queue.order.wanted });
    };
    const stall = serve(a);
    assert(stall.receipt.match && stall.receipt.gift && stall.receipt.referred);
    assert.deepEqual(stall.book.group, { via: 0, to: 1, from: 'port', vehicle: 'nightvan', slot: 2 });
    assert.equal(stall.book.friends[0].mask, 7);
    assert.equal(greetingFor(stall.book, PEOPLE[0].key), PEOPLE[0].greeting);
    assert(send(a, 'serve', { turn: 0, slot: 2 }).error);
    assert.equal(balance(a), start + d.receipt.coins + r.receipt.coins + stall.receipt.coins);
    Object.assign(b, BY_STOP.port);
    b.pv = [['nightvan', b.x, b.y, b.z, 0, 4]];
    assert(send(b, 'queue', { vehicle: 'nightvan' }).error);
    assert(send(b, 'shift').shift);
    for (let i = 0; i < 3; i++) {
      now += 12500;
      assert(serve(b).receipt);
    }
    assert(b.last.receipt.referred && b.last.book.praise === 0);
    assert.equal(b.last.event.people, 2);
    assert(b.last.event.points >= b.last.event.goal);
    const saved = balance(a);
    assert.equal(send(a, 'invite', { index: 0 }).invited, 0);
    const grant = send(a, 'claim', { city }).grant;
    assert(grant > 0);
    assert(send(a, 'claim', { city }).error);
    assert.equal(balance(a), saved + grant);
    system.drop(a);
    system = service();
    const restored = send(a, 'sync');
    assert.deepEqual(restored.book.group, stall.book.group);
    assert.equal(restored.book.friends[0].mask, 7);
    assert(restored.book.claimed);
    assert.equal(restored.book.invited, 0);
    assert.equal(restored.event.points, b.last.event.points);
    assert.equal(send(a, 'accept', { city, role: 'delivery', variant: 2, from: 'port' }).run.legs.length, 2);
    a.veh = 'ninebot';
    assert(step(a).picked);
    const one = roadLeg(a);
    assert.equal(one.run.stage, 1);
    assert(send(a, 'step', { stage: 0, id: one.run.id }).error);
    assert(roadLeg(a).receipt.skill);
    const before = balance(a);
    const action = send(a, 'accept', { city, role: 'delivery', variant: 0, from: 'bay' });
    assert(action.accepted);
    assert(step(a).picked);
    a.x += 200;
    system.move(a, now + 10);
    assert(step(a).error);
    assert.equal(balance(a), before);
    assert(send(a, 'cancel', { id: action.run.id }).cancelled);
    now += EVENT_LENGTH;
    assert.notEqual(send(a, 'sync').event.id, city);
    assert(send(b, 'claim', { city }).error);
    assert(send(b, 'queue', { vehicle: 'nightvan' }).error);
    assert(send(b, 'shift').error);
    const nextCity = send(b, 'sync').event.id;
    const next = () => send(b, 'accept', { city: nextCity, role: 'delivery', variant: 1, from: 'port' }).run;
    const firstGroup = next();
    assert(firstGroup.group && firstGroup.legs[0].helps);
    assert(send(b, 'cancel', { id: firstGroup.id }).cancelled);
    const group = next();
    assert.deepEqual(group.group, firstGroup.group);
    assert(send(b, 'stack', { id: group.id, stage: -1 }).error);
    const previous = balance(b);
    b.veh = 'ninebot';
    assert(step(b).picked);
    const order = roadLeg(b);
    assert.equal(order.book.groups, 1);
    assert.equal(order.book.group, null);
    assert.equal(order.receipt.index, group.group.to);
    assert(order.receipt.rows.some(([label, coins]) => label === '团购' && coins === 32));
    assert.equal(balance(b), previous + order.receipt.coins);
    assert(!next().group);
    console.log('通过 · 集齐三行或连续做对三单牵线团购，重连、换场、撤单后保留，四星以上只奖一次');
    const x = startRun(makeOffer(readBook(), newIncident(now), 'light_rain', 'bay', 'delivery', 0), now, 'sample');
    Object.assign(x, { stage: 0, deadline: now + 20000, picked: now, vehicle: a.veh });
    sampleDrive(x, { ...a, spd: 12 }, now);
    sampleDrive(x, { ...a, spd: 1 }, now + 100);
    assert(qualityOf(readBook(), x, now + 100).condition < 100);
    assert(qualityOf(readBook(), x, now + 115000).heat < 60);
    console.log('通过 · 同客跨三行、双单、连续驾驶、两人合力、SQLite 余额、幂等、重连与换场');

    // 临时禁止活动写入，再恢复。未提交的版本不能提前发布，也不能使位置同步的定时器退出。
    const db = store.getDatabase();
    const savedCity = () => JSON.parse(db.prepare('SELECT incident_json FROM trade_incident WHERE slot=1').get().incident_json);
    function retryCity(at) {
      now = at;
      const prior = savedCity(), count = events.length;
      db.exec(`CREATE TEMP TRIGGER reject_incident BEFORE INSERT ON trade_incident
        BEGIN SELECT RAISE(ABORT, 'test city unavailable'); END;`);
      try {
        assert.doesNotThrow(() => system.tick(now));
        assert.equal(events.length, count);
        assert.deepEqual(savedCity(), prior);
      } finally {
        db.exec('DROP TRIGGER temp.reject_incident');
      }
      now += 1000;
      system.tick(now);
      assert.equal(events.length, count + 1);
      assert.deepEqual(events.at(-1), savedCity());
      system.tick(now += 1000);
      assert.equal(events.length, count + 1);
    }
    const boundary = (nextCity + 1) * EVENT_LENGTH;
    retryCity(boundary + 1000);
    assert.equal(events.at(-1).id, nextCity + 1);
    assert.equal(events.at(-1).rush, null);
    assert.equal(b.trades.run, null);
    retryCity(boundary + 295000);
    assert(events.at(-1).rush);
    assert.deepEqual(send(a, 'sync').event, savedCity());
    console.log('通过 · 换场、急召两次拒绝写入，恢复后各发布一次');
  } finally {
    store.close();
    rmSync(dataDir, { recursive: true, force: true });
  }
}

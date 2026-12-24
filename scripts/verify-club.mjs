#!/usr/bin/env node
// Deterministic gameplay checks. No external services, production saves or wall-clock sleeps.
import assert from 'node:assert/strict';
import { Group, Scene } from 'three';
import { TRAIN_BENCHES, TRAIN_DIMS } from '../src/map/transit/SkyMonorailTrain.js';
import { createPoolManager } from '../server/PoolManager.mjs';
import { createBarDiceManager } from '../server/BarDiceManager.mjs';
import { createPoolRoom } from '../src/game/PoolRoom.js';
import {
  newPoolGame,
  poolStroke,
  poolAim,
  rollPool,
  resolvePool,
  targetGroup,
  planPoolStroke,
  POOL_TURN_MS,
  POOL_WINDUP,
} from '../src/game/PoolRules.js';
import { createIndoorZoneManager } from '../src/game/IndoorZoneManager.js';
import { createRestSystem } from '../src/game/RestSystem.js';
import { addSeat, addBench, addBed, createRestIndex, dropRestSpots, mountRestSpots } from '../src/map/RestSpots.js';
import { REST_BED, REST_SHIFT, restFromFlags, NET_FLAG_BAR_DANCE } from '../src/net/NetSyncFlags.js';
import {
  DICE_TABLE_SPECS,
  POOL_TABLES,
  POOL_R,
  POOL_X,
  POOL_Z,
} from '../src/map/landmarks/luobozhou-sunset-bar/ClubTables.js';
import { onLuobozhou } from '../src/map/CityOrientation.js';
import { ISLAND_FRAME } from '../src/map/landmarks/luobozhou-sunset-bar/IslandFrame.js';

let checks = 0;
function test(name, fn) {
  fn();
  console.log('[通过]', name);
  checks++;
}
const [table, second] = POOL_TABLES;
const seat = (nick, t = table) => ({ nick, x: t.x, y: t.y, z: t.z, hasPosition: true });
const a = seat('青云'),
  b = seat('鱼峰'),
  observer = seat('桂中');
const opening = { angle: 0, power: 0.92 };

test('两桌台球与八桌吹牛均位于岛内，接驳船出发处在岛外', () => {
  assert.equal(new Set(DICE_TABLE_SPECS.map((t) => t.id)).size, 8);
  assert.equal(new Set(POOL_TABLES.map((t) => t.id)).size, 2);
  for (const t of [...DICE_TABLE_SPECS, ...POOL_TABLES]) {
    const p = ISLAND_FRAME.localToWorld(t.lx, t.ly, t.lz);
    assert(onLuobozhou(p.x, p.z));
  }
  assert(!onLuobozhou(273.047, -1258.683));
});

test('书桌前平视查看名片或使用电脑，低头对准椅垫坐下', () => {
  const scene = new Scene();
  const player = {
    position: { x: 0, y: 0, z: 0 },
    canRest: true,
    lookYaw: 0,
    externalRideApi: { camPitch: 0.2 },
  };
  const indoorManager = createIndoorZoneManager({ player });
  const pc = [0, 0, 1.55];
  const frame = [1.6, 0, 0.6];
  indoorManager.registerZone({
    id: 'study',
    interactions: [
      { id: 'screen', pos: pc, facingTarget: pc },
      { id: 'card', pos: frame, facingTarget: frame },
    ],
  });
  indoorManager.enterZone('study');
  addSeat(scene, 0, 0.5, 0.85, 0, '书桌椅', { zone: 'study' });
  const furniture = createRestSystem({ scene, player, indoorManager, taken: () => false });
  const resolve = () => {
    const item = indoorManager.getNearbyPrompt(player.position);
    return furniture.prompt(item)?.id || item?.id;
  };
  assert.equal(resolve(), 'screen');
  player.lookYaw = Math.atan2(frame[0], frame[2]);
  assert.equal(resolve(), 'card');
  player.externalRideApi.camPitch = 0.94;
  assert.equal(resolve(), 'card');
  player.lookYaw = 0;
  assert.equal(resolve(), 'rest-spot');
  furniture.dispose();
  dropRestSpots(scene);
});

test('座位随父节点变换，区分楼层、遮挡、空位、加载和卸载', () => {
  const scene = new Scene(),
    parent = new Group(),
    chunk = new Group(),
    batch = {};
  const spatial = createRestIndex(scene);
  addBench(batch, 0, 0.5, 0, 0, 2.4, '卡座', { front: true });
  addBed(batch, 0, 4.5, 0, 0, '床', { zone: 'loft' });
  mountRestSpots(batch, chunk);
  assert.equal(spatial.list().length, 0);
  parent.position.set(-7.08, 0, -6.9);
  parent.rotation.y = Math.PI / 2;
  parent.add(chunk);
  scene.add(parent);
  // Add after attachment as well, so the streamed batch and its older entries flush together.
  addBed(chunk, 10, 1, 1, 0);
  const p = { x: -6.13, y: 0, z: -6.9 };
  const pick = (taken) => spatial.find(p, -Math.PI / 2, undefined, taken);
  assert.equal(spatial.list().length, 5);
  const middle = pick();
  assert(Math.abs(middle.x + 7.08) < 0.01 && Math.abs(middle.fx - 1) < 0.001);
  assert.notEqual(
    pick((q) => q === middle),
    middle
  );
  assert.equal(
    pick(() => true),
    null
  );
  assert.equal(spatial.find({ ...p, x: -8.1 }, 0), null);
  assert.equal(spatial.find({ ...p, y: 4 }, 0), null);
  assert.equal(spatial.find({ ...p, y: 4 }, 0, 'loft').rest, REST_BED);
  parent.visible = false;
  assert.equal(pick(), null);
  parent.visible = true;
  assert.equal(pick(), middle);
  dropRestSpots(chunk);
  assert.equal(pick(), null);
  assert.equal(spatial.list().length, 0);
  spatial.dispose();
  assert.equal(restFromFlags((REST_BED << REST_SHIFT) | NET_FLAG_BAR_DANCE), REST_BED);
});

test('云轨侧席跟随三节车厢，避开门洞和头尾驾驶区', () => {
  assert.deepEqual(
    TRAIN_BENCHES.map((row) => row.length),
    [10, 16, 10]
  );
  assert.equal(new Set(TRAIN_BENCHES.flat().map((s) => s.id)).size, 36);
  for (const row of TRAIN_BENCHES) {
    for (const s of row) {
      assert(Math.abs(s.z) > TRAIN_DIMS.doorWidth / 2 + 0.54);
      assert(Math.abs(s.z) < 5);
      assert(s.x * Math.sin(s.yaw) < 0);
      if (s.car === 0) assert(s.z < 2.35);
      if (s.car === 2) assert(s.z > -2.35);
      assert.equal(s.y, TRAIN_DIMS.floorOffsetY + 0.45);
      for (const t of row) if (s !== t) assert(Math.hypot(t.x - s.x, t.z - s.z) > 0.78);
    }
  }
});

test('双人躺椅脚边侧身可用，另一侧被占时能找到空垫', () => {
  const scene = new Scene(),
    row = new Group();
  scene.add(row);
  const index = createRestIndex(scene);
  for (const x of [0, 1.02]) {
    addBed(row, x, 0.499, 0.043, 0, '双人躺椅', {
      range: 2.24,
      halfWidth: 0.49,
      halfLength: 1.15,
      padOffset: 0.043,
    });
  }
  const point = { x: -0.096, y: 0.26, z: 1.808 };
  const first = index.find(point, 1.41);
  assert.equal(first.x, 0);
  assert.equal(index.find(point, 1.41, undefined, (a) => a === first).x, 1.02);
  assert.equal(index.find({ ...point, x: -2.03, z: 0 }, -Math.PI / 2), null);
  dropRestSpots(row);
  index.dispose();
});

test('首杆、袋口、连杆与回放使用同一物理结果', () => {
  const game = newPoolGame(),
    before = JSON.stringify(game);
  assert.equal(poolAim(game.balls, game.balls[0], 0).id, 1);
  const shot = poolStroke(game, opening);
  const roll = rollPool(game.balls, shot);
  const replay = rollPool(game.balls, shot, true);
  assert.equal(roll.first, 1);
  assert(roll.sunk.includes(9));
  assert.equal(replay.duration, roll.duration);
  assert.deepEqual(replay.balls, roll.balls);
  assert(replay.frames.length > 30 && replay.sounds.some((s) => s.kind === 'pot'));
  assert.equal(roll.frames.length, 0);
  assert.equal(JSON.stringify(game), before);
  const after = resolvePool(game, roll);
  assert.deepEqual(after.groups, [2, 1]);
  assert.equal(after.turn, 0);
  assert.equal(after.balls[9], null);
});

test('犯规、自由球和黑八胜负，包括开球复位', () => {
  const game = newPoolGame();
  const play = (first, rail, ...sunk) =>
    resolvePool(game, { first, rail, sunk, balls: game.balls.map((p, i) => (sunk.includes(i) ? null : p)) });
  assert(play(1, true, 8).balls[8]);
  game.shots = 4;
  game.groups = [1, 2];
  for (const foul of [play(0, true), play(1, false), play(14, true), play(1, true, 0, 6)]) {
    assert.equal(foul.turn, 1);
    assert(foul.inHand && foul.last.foul && foul.balls[0]);
    assert(poolStroke(foul, { ...opening, place: { x: 0.5, z: 0.8 } }));
    for (const place of [{ x: 4, z: 0 }, { x: 0, z: NaN }, foul.balls[1], { x: 0.68, z: 0 }]) {
      assert.equal(poolStroke(foul, { ...opening, place }), null);
    }
  }
  assert.equal(play(1, true, 8).winner, 1);
  game.balls.fill(null, 1, 8);
  assert.equal(targetGroup(game), 8);
  assert.equal(play(8, true, 8).winner, 0);
  assert.equal(play(8, true, 0, 8).winner, 1);
  for (const req of [
    { power: -1 },
    { power: 10 },
    { angle: Infinity },
    { angle: NaN },
    { place: { x: 0.5, z: 0.6 } },
  ]) {
    assert.equal(poolStroke(game, { ...opening, ...req }), null);
  }
});

test('陪练可以连续打到终局，停球无穿模', () => {
  let game = newPoolGame();
  while (game.winner === -1 && game.shots < 80) {
    const shot = poolStroke(game, planPoolStroke(game));
    assert(shot);
    game = resolvePool(game, rollPool(game.balls, shot));
    const balls = game.balls.filter(Boolean);
    for (const [i, p] of balls.entries()) {
      assert(Math.abs(p.x) <= POOL_X - POOL_R && Math.abs(p.z) <= POOL_Z - POOL_R);
      for (const q of balls.slice(0, i)) assert(Math.hypot(p.x - q.x, p.z - q.z) >= 2 * POOL_R - 0.0005);
    }
  }
  assert(game.winner >= 0);
});

test('同桌排队、观战、轮流出杆、防重复提交、超时、离桌', () => {
  const room = createPoolRoom(table, () => {});
  let now = 1000;
  for (const c of [a, b]) assert.equal(room.receive(c, { op: 'sit' }, now), '');
  assert.equal(room.receive(observer, { op: 'sit' }, now), 'watch');
  assert(room.receive(a, { op: 'start', practice: true }, now));
  assert.equal(room.receive(a, { op: 'start' }, now), '');
  const epoch = room.snapshot(now).epoch;
  const req = { op: 'stroke', epoch, shots: 0, ...opening, balls: [], winner: 1 };
  assert(room.receive(b, req, now));
  assert(room.receive(observer, req, now));
  assert.equal(room.receive(a, req, now), '');
  assert(room.receive(a, req, now));
  const move = room.snapshot(now).motion;
  assert(move.duration > POOL_WINDUP);
  assert.deepEqual(Object.keys(move.shot).sort(), ['angle', 'place', 'power']);
  now += move.duration + 10;
  room.tick(now);
  assert(room.receive(a, req, now));
  assert.equal(room.snapshot(now).game.winner, -1);
  for (let i = 0; i < 3; i++) {
    now += POOL_TURN_MS + 1;
    room.tick(now);
  }
  assert(!room.has(a) && room.has(b));
  const finished = room.snapshot(now);
  assert.equal(finished.game.winner, 1);
  assert.equal(finished.result.reason, '连续两次超时');
  assert.equal(finished.result.stake, 0);
  room.drop(b, now);
  assert.equal(room.snapshot(now).names.length, 0);
});

test('两次广播间超时的杆不能抢先结算，也不能代对方发球', () => {
  const room = createPoolRoom(table, () => {});
  const start = 2000;
  for (const c of [a, b]) room.receive(c, { op: 'sit' }, start);
  room.receive(a, { op: 'start' }, start);
  const epoch = room.snapshot(start).epoch;
  const req = { op: 'stroke', epoch, shots: 0, ...opening };
  const late = start + POOL_TURN_MS + 2;
  assert(room.receive(a, req, late));
  const state = room.snapshot(late);
  assert.equal(state.motion, null);
  assert.equal(state.game.turn, 1);
  assert.equal(state.game.shots, 1);
  assert.equal(state.game.last.foul, '出杆超时');
  assert.equal(room.receive(b, { ...req, shots: 1 }, late + 5), '');
});

test('两张台面各自结算，远处不能加入，掉线或离开自动释放', () => {
  const events = [],
    manager = createPoolManager({ enabled: () => true, send: (who, msg) => events.push({ who, msg }) });
  const c = seat('柳北', second),
    far = { ...observer, z: table.z + 100 };
  const send = (who, op, t = table) => manager.receive(who, { table: t.id, op, practice: op === 'start' }, 1000);
  send(far, 'sit');
  assert.equal(events.pop().msg.t, 'pool_error');
  send(a, 'watch');
  send(a, 'sit');
  send(a, 'start');
  send(c, 'sit', second);
  send(c, 'start', second);
  const last = (who, t) => events.filter((e) => e.who === who && e.msg.table === t.id).pop().msg;
  assert.equal(last(a, table).seat, 0);
  assert.equal(last(c, second).seat, 0);
  assert.equal(last(a, second).seat, -1);
  manager.drop(a, 1100);
  assert.equal(last(c, table).names.length, 0);
  assert.equal(last(c, second).names.length, 2);
  send(observer, 'watch');
  c.x += 90;
  manager.tick(2500);
  assert.equal(last(observer, second).names.length, 0);
  manager.close();
});

test('真实骰桌保留整局叫点，对手与旁观者在开盅前看不到暗骰', () => {
  const dice = createBarDiceManager({ store: { getPlayerWallet: () => ({ coins: 500, saveRevision: 1 }) } });
  const id = { tableId: DICE_TABLE_SPECS[7].id };
  const p = { id: 'a', username: '小柳' },
    q = { id: 'b', username: '阿北' },
    visitor = { id: 'c', username: '旁观者' };
  try {
    assert.equal(dice.joinTable(p, id).mySeatIndex, 0);
    assert.equal(dice.joinTable(q, id).mySeatIndex, 2);
    const start = dice.startRound(p, { ...id, fillNpcs: false });
    assert(start.ok && start.table.turnRemainingMs > 0);
    assert.equal(start.table.seats[0].dice.length, 5);
    assert.equal(start.table.seats[2].dice, null);
    const spectator = dice.joinTable(visitor, id);
    assert(spectator.spectating && spectator.table.seats.every((s) => !s || !s.dice));
    for (let i = 0; i < 12; i++) {
      const { ok } = dice.placeBid(i % 2 ? q : p, { ...id, count: 4 + Math.floor(i / 5), face: 2 + (i % 5), zhai: false });
      assert(ok);
    }
    const { table: t } = dice.getState(p, id.tableId);
    assert.equal(t.history.length, 12);
    assert.equal(t.seats[0].lastBid.face, 2);
    assert.equal(t.seats[2].lastBid.face, 3);
    assert.equal(t.wager, 0);
    assert(dice.challengeBid(p, id).ok);
    assert.equal(dice.getState(q, id.tableId).table.phase, 'reveal');
  } finally {
    dice.dispose();
  }
});
console.log('萝卜洲互动检查通过', checks, '组');

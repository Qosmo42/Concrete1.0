import assert from 'node:assert/strict';
import { BY_STOP } from '../../src/game/trades/TradeCatalog.js';

// 地图几何的沿江车道中心线。控制器只读取玩家和车况，输入通过键盘或屏幕触点。
const river = [
  [-503,462],[-446.3,454.4],[-350.1,443.3],[-312.7,437.9],[-284.3,433.3],[-252.8,435.6],
  [-201.1,444.1],[-173.1,445.7],[-152.1,440.3],[-119.8,428.1],[-52.3,385.1],[-12.9,355],
  [49.2,311.1],[88.7,278.9],[133.1,248.7],[153.9,232.7],[188.5,205.1],[243.8,157.8],
  [264,135.6],[275.3,108.2],[281,86.6],[293.6,11.3],
];
function segments(points) {
  const result = [];
  let end = 0;
  for (const [i, [x, z]] of points.entries()) {
    if (i === 0) continue;
    const [x0, z0] = points[i - 1];
    const len = Math.hypot(x - x0, z - z0);
    result.push({ x: x0, z: z0, dx: (x - x0) / len, dz: (z - z0) / len, start: end, len });
    end += len;
  }
  return result;
}
const roads = segments(river);
const exitLane = segments([
  [-53.4, 361.4], [-56.8, 363.2], [-62.15, 370.5], [-66.22, 377.8],
  [-66.12, 382.04], [-64.91, 383.95], [-60.74, 390.48], [-56.71, 396.8],
]);

function project(p, path = roads) {
  let nearest = { error: Infinity };
  for (const s of path) {
    const t = Math.max(0, Math.min(s.len, (p.x - s.x) * s.dx + (p.z - s.z) * s.dz));
    const error = Math.hypot(s.x + t * s.dx - p.x, s.z + t * s.dz - p.z);
    if (error < nearest.error) nearest = { error, m: s.start + t };
  }
  return nearest;
}
function pointAt(m, path = roads, offset = 0) {
  const s = path.find(s => m <= s.start + s.len) || path.at(-1);
  return { x: s.x + (m - s.start) * s.dx - offset * s.dz, z: s.z + (m - s.start) * s.dz + offset * s.dx };
}

// 路线折线是双黄线。按行驶方向走右侧车道，前面有人等灯就跟车，保持城市车流和实体碰撞开启。
function followingLimit(traffic, m, sign, offset) {
  let speed = Infinity;
  for (const car of traffic) {
    const at = project(car).m;
    const gap = (at - m) * sign;
    if (gap < -6 || gap > 32) continue;
    const p = pointAt(at, roads, offset);
    // 过路口时只看车身中心会漏掉横穿的长公交。从两次快照估速，预留车头到车尾通过的时间。
    const lane = roads.find(s => at <= s.start + s.len) || roads.at(-1);
    const cross = car.fz * lane.dx - car.fx * lane.dz;
    if (Math.abs(cross) > 0.5) {
      const reach = ((p.z - car.z) * lane.dx - (p.x - car.x) * lane.dz) / cross;
      const half = (car.kind === 'cityBus' ? 4.4 : 2.2) + 1.6 / Math.abs(cross);
      if (reach < -half || reach > half + 2.1 * car.mps) continue;
      const along = (car.fx * lane.dx + car.fz * lane.dz) * sign;
      const stopAt = gap + along * reach;
      if (stopAt > 0) speed = Math.min(speed, Math.max(0, (stopAt - 7) * .9));
      continue;
    }
    if (gap < 0 || gap > 24) continue;
    if (Math.hypot(p.x - car.x, p.z - car.z) > 2.1) continue;
    const room = car.kind === 'cityBus' ? 10.5 : 6;
    speed = Math.min(speed, Math.max(0, (gap - room) * 1.25));
  }
  return speed;
}
export function roadHeading(id, reverse = false) {
  const p = BY_STOP[id], a = project(p);
  const next = pointAt(a.m + (reverse ? -9 : 9));
  return Math.atan2(next.x - p.x, next.z - p.z);
}
const rounded = n => Number(n.toFixed(2));

// 浏览器原生触摸输入，左拇指在摇杆上转向，右拇指控制油门和刹车。松开踏板后重新落指。
async function touchDriver(page) {
  const controller = await page.context().newCDPSession(page);
  async function center(selector) {
    const target = page.locator(selector);
    await target.waitFor({ state: 'visible' });
    const r = await target.boundingBox();
    assert(r && r.width && r.height);
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, span: Math.max(30, r.width * .42) };
  }
  const stick = await center('[data-touch-stick]');
  const gas = await center('[data-touch-btn="gas"]');
  const brake = await center('[data-touch-btn="brake"]');
  const send = (type, touchPoints = []) => controller.send('Input.dispatchTouchEvent', { type, touchPoints });
  let pedal, active = false;
  return {
    async input(forward, stop, angle) {
      const next = stop ? brake : forward ? gas : null;
      if (active && pedal !== next) {
        await send('touchEnd');
        active = false;
      }
      pedal = next;
      const tilt = Math.abs(angle) < .014 ? 0 : Math.sign(angle) * (.12 + .88 * Math.min(1, 2.4 * Math.abs(angle)));
      const points = [{ x: stick.x - tilt * stick.span, y: stick.y, id: 1 }];
      if (pedal) points.push({ x: pedal.x, y: pedal.y, id: 2 });
      await send(active ? 'touchMove' : 'touchStart', points);
      active = true;
    },
    async release() {
      if (active) await send('touchEnd');
      await controller.detach();
    },
  };
}

export async function driveRoute(page, to, { cameraStop, limit = 11, reverse = false, fromHome = false, touch = false } = {}) {
  const target = BY_STOP[to];
  const lane = fromHome ? exitLane : roads;
  const scenic = BY_STOP[cameraStop];
  const thumbs = touch ? await touchDriver(page) : null;
  // 只在真实路程中采样浏览器帧间隔。与读取位置的控制循环分开，避免把轮询间隔误当作掉帧。
  const frames = await page.evaluateHandle(() => {
    const intervals = [];
    let last, id;
    function record(t) {
      if (last != null) intervals.push(t - last);
      last = t;
      id = requestAnimationFrame(record);
    }
    id = requestAnimationFrame(record);
    return (summarize = false) => {
      cancelAnimationFrame(id);
      if (!summarize) return;
      intervals.sort((a, b) => a - b);
      const ms = n => Number((n || 0).toFixed(1));
      return { samples: intervals.length, p95Ms: ms(intervals[Math.floor(intervals.length * 0.95)]),
        maxMs: ms(intervals.at(-1)), over100Ms: intervals.filter(ms => ms > 100).length };
    };
  });
  const interval = 38;
  const started = Date.now();
  let lastMovement = started, lastInput = 0;
  // 浏览器外部观察与发键也可能排队。把控制循环的间隔与页面内 rAF 分列，便于复盘冲出车道的原因。
  const controlIntervals = { samples: 0, maxMs: 0, over100Ms: 0, peakAtMs: 0 };
  let anchor, prev, travelled = 0, worst = 0, stalled = 0, logged = 0;
  const held = new Set();
  async function key(code, on) {
    if (on === held.has(code)) return;
    if (on) { await page.keyboard.down(code); held.add(code); }
    else { await page.keyboard.up(code); held.delete(code); }
  }
  const route = [];
  let forward = false, traffic = [], lookAgain = 0, sampled = 0;
  const sign = reverse ? -1 : 1;
  const offset = fromHome ? 0 : sign * 1.55;
  try {
    while (Date.now() < started + 120000) {
      const p = await page.evaluate(lookAhead => {
        const player = window.__MAP_STUDIO__.player;
        const { x, y, z } = player.position;
        const v = player.mode === 'ride' ? player.bikeState : player.carState;
        const cars = lookAhead ? window.__MAP_STUDIO__.livingTraffic.getActiveVehiclesSnapshot().filter(c =>
          !c.hiddenBySightline && Math.abs(c.y - y) < 3.6 && Math.hypot(c.x - x, c.z - z) < 36) : null;
        return { x, y, z, heading: v?.heading, speed: v?.speed, steer: v?.steer, vehicle: player.activeVehicle, cars };
      }, !fromHome && Date.now() >= lookAgain);
      if (p.cars) {
        const now = Date.now();
        for (const car of p.cars) {
          const previous = traffic.find(c => c.slotIndex === car.slotIndex && c.runIndex === car.runIndex);
          car.mps = previous && now > sampled
            ? Math.min(14, Math.hypot(previous.x - car.x, previous.z - car.z) * 1000 / (now - sampled))
            : 9;
        }
        traffic = p.cars;
        sampled = now;
        lookAgain = now + 170;
      }
      const t = Date.now(), elapsed = t - started;
      if (lastInput) {
        const gap = t - lastInput;
        controlIntervals.samples++;
        if (gap > 100) controlIntervals.over100Ms++;
        if (gap > controlIntervals.maxMs) {
          controlIntervals.maxMs = gap;
          controlIntervals.peakAtMs = elapsed;
        }
      }
      lastInput = t;
      assert.ok(p.vehicle && Number.isFinite(p.speed), '车辆准备失败 ' + JSON.stringify(p));
      const dist = Math.hypot(p.x - target.x, p.z - target.z);
      if (prev) travelled += Math.hypot(p.x - prev.x, p.z - prev.z);
      prev = p;
      const { error, m } = project(p, lane);
      worst = Math.max(worst, error);
      if (elapsed - logged >= 600 || !route.length) {
        route.push([elapsed, ...[p.x, p.y, p.z, p.speed, p.heading].map(rounded)]);
        logged = elapsed;
      }
      if (dist < 8 && Math.abs(p.speed) < 0.9) {
        const result = { to, vehicle: p.vehicle, seconds: elapsed / 1000, metres: Math.round(travelled),
          finalDist: rounded(dist), maxLateral: rounded(worst), stalled };
        assert(Math.abs(target.y - p.y) < 3.6, to + ' 路面高差过大 ' + p.y);
        result.controlIntervals = controlIntervals;
        result.frameIntervals = await frames.evaluate(finish => finish(true));
        console.log('实驶', JSON.stringify({ ...result, y: rounded(p.y) }));
        assert(stalled <= 500);
        return result;
      }
      const follow = followingLimit(traffic, m, sign, offset);
      const cruising = dist > 11 && follow > 1;
      if (!anchor || Math.hypot(p.x - anchor.x, p.z - anchor.z) > 0.15 || !cruising) {
        anchor = p;
        lastMovement = t;
      }
      if (elapsed > 1100 && cruising && forward) {
        stalled = Math.max(stalled, t - lastMovement);
        assert(t - lastMovement < 500, '路面停滞超过半秒');
      }
      const look = pointAt(m + sign * (fromHome ? 3.8 : Math.max(9, p.speed * 1.2)), lane, offset);
      const goal = Math.atan2(look.x - p.x, look.z - p.z);
      const delta = goal - p.heading - (p.steer || 0) * p.speed * (p.vehicle === 'ninebot' ? 0.065 : 0.048);
      const angle = Math.atan2(Math.sin(delta), Math.cos(delta));
      const nearScene = scenic && Math.hypot(scenic.x - p.x, scenic.z - p.z) < 39;
      const maxSpeed = Math.min(follow, nearScene ? 6.6 : limit, Math.sqrt(Math.max(0, (dist - 3) * 14)));
      forward = p.speed < maxSpeed - 0.35 && dist > 5;
      const stop = p.speed > maxSpeed + 0.8 || (dist <= 5 && p.speed > 0.7);
      if (thumbs) await thumbs.input(forward, stop, angle);
      else {
        await key('w', forward);
        await key('s', stop);
        // 小幅修正要在下一次读取车况之前抬键。外部轮询偶尔延迟，不能让它变成持续打满方向。
        if (Math.abs(angle) > 0.023) {
          const delay = Math.round(Math.min(125, interval + Math.abs(angle) * 405));
          await page.keyboard.press(angle > 0 ? 'a' : 'd', { delay });
          continue;
        }
      }
      await page.waitForTimeout(interval);
    }
    throw new Error('驾驶超时');
  } catch (error) {
    const frameIntervals = await frames.evaluate(finish => finish(true)).catch(() => null);
    console.error('未交付路段采样', JSON.stringify({ to, controlIntervals, frameIntervals }));
    console.error('末段行驶轨迹', JSON.stringify(route.slice(-12)), '车况', prev, '附近车流', traffic);
    throw error;
  } finally {
    if (!page.isClosed()) await frames.evaluate(finish => finish()).catch(() => {});
    await frames.dispose();
    if (thumbs) await thumbs.release();
    for (const code of held) await page.keyboard.up(code);
  }
}

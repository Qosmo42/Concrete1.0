import assert from 'node:assert/strict';
import { VEHICLE_SPECS } from '../../src/game/CityLivingTraffic.js';
import { computeYieldSpeed, pedestrianYieldSpeed, easeTrafficSpeed } from '../../src/game/TrafficYield.js';
import { createWorldCollision } from '../../src/map/physics/WorldCollision.js';
import { addBayviewCrossing } from '../../src/map/transit/BayviewAccess.js';
import { buildCrosswalkSpatialIndex } from '../../src/map/layers/CrosswalkIndex.js';

// 只隔离车流的到达时间。路口、车身宽度、目标速度、刹车和动态碰撞使用游戏本身的实现。
const stripes = [];
addBayviewCrossing(
  [{ id: 1, width: 11.4, pts: [[-60.7375, 390.475]], name: '滨江东路', frames: { yDeckArr: [-2] } }],
  stripes,
  { isInsideAny: () => true, isInsideOther: () => false },
  [],
  () => {}
);
const index = buildCrosswalkSpatialIndex(stripes);
const cross = stripes[0];
const { ux, uz, rx, rz } = cross;
const at = (u, v) => ({ x: cross.x + u * ux + v * rx, z: cross.z + u * uz + v * rz, y: -2 });
const carAt = (spec, u, d, speed) => ({
  ...at(u, 3.8 * d),
  spec,
  cruiseSpeed: speed,
  speed,
  fx: d * ux,
  fz: d * uz,
  rx: d * rx,
  rz: d * rz,
});
const collision = createWorldCollision({ mapCtx: { sampleHeight: () => -2 } });

function addCar(c) {
  const { halfW, halfL, height } = c.spec;
  collision.setDynamicOBB('traffic_18', {
    cx: c.x,
    cz: c.z,
    halfW,
    halfL,
    yaw: Math.atan2(c.fx, c.fz),
    yMin: c.y - 0.12,
    yMax: c.y + height,
    tag: 'traffic',
  });
}

export function crossingCase(
  spec,
  dir,
  approach,
  startNose,
  walkSpeed,
  fps,
  lateral = 0,
  recorded = false,
  old = false
) {
  const v = spec.speedMax,
    dt = 1 / fps;
  const car = carAt(spec, -dir * (startNose + spec.halfL), dir, v);
  let person = at(lateral, approach * 8.5);
  if (recorded) {
    // 游玩时挡住从 1802 出门去风情港的玩家。人贴着五菱左侧，向前的投影仍有 1.3 厘米。
    const fx = Math.sin(2.138004700965969),
      fz = Math.cos(2.138004700965969);
    Object.assign(car, { x: -58.56776556345119, z: 393.91848057373466, fx, fz, rx: -fz, rz: fx, speed: 0 });
    person = { x: -59.148661473515396, z: 392.98260820393176, y: -2 };
    assert.equal(computeYieldSpeed(car, person.x, person.z, 1.85, v), 0);
  }
  const end = at(lateral, -approach * 7.5);
  let wait = 0,
    worst = 0,
    blocked = 0,
    clearance = Infinity;
  addCar(car);
  try {
    for (let i = 0; i < fps * 12; i++) {
      const dx = end.x - person.x,
        dz = end.z - person.z;
      const distance = Math.hypot(dx, dz);
      if (distance < 0.1) return { clear: true, wait: worst, seconds: i * dt, blocked, clearance };
      const step = Math.min(1, (dt * walkSpeed) / distance);
      const p = collision.resolveMove(
        person.x,
        person.y,
        person.z,
        person.x + step * dx,
        person.z + step * dz,
        0.32,
        0.48
      );
      const mx = p.x - person.x,
        mz = p.z - person.z;
      if (p.blocked) blocked++;
      wait = Math.hypot(mx, mz) < 0.001 ? wait + dt : 0;
      worst = Math.max(worst, wait);
      person = p;
      const crossing = index.pedestrianAt(p.x, p.z, mx, mz);
      const target = old ? computeYieldSpeed(car, p.x, p.z, 1.85, v) : pedestrianYieldSpeed(car, p, crossing);
      car.speed = easeTrafficSpeed(car.speed, target, dt);
      car.x += car.fx * car.speed * dt;
      car.z += car.fz * car.speed * dt;
      addCar(car);
      const x = person.x - car.x,
        z = person.z - car.z;
      const side = Math.max(0, Math.abs(car.rx * x + car.rz * z) - spec.halfW);
      const front = Math.max(0, Math.abs(car.fx * x + car.fz * z) - spec.halfL);
      clearance = Math.min(clearance, Math.hypot(side, front));
    }
    return { clear: false, wait: worst, blocked, clearance };
  } finally {
    collision.removeDynamicOBB('traffic_18');
  }
}

export function checkTrafficYield() {
  const sample = VEHICLE_SPECS.wulingMini;
  const stuck = crossingCase(sample, -1, 1, 0, 4.6, 60, 0, true, true);
  const freed = crossingCase(sample, -1, 1, 0, 4.6, 60, 0, true);
  assert(!stuck.clear && stuck.blocked && stuck.wait > 0.5);
  assert(freed.clear && freed.blocked && freed.wait < 0.5 && freed.clearance >= 0.32 - 1e-6);
  let n = 0;
  for (const [type, spec] of Object.entries(VEHICLE_SPECS))
    for (const dir of [1, -1])
      for (const side of [1, -1])
        for (const fps of [20, 30, 60])
          for (const speed of [2, 4.6, 7.1])
            for (const dist of [5, 9, 14, 22]) {
              const r = crossingCase(spec, dir, side, dist, speed, fps);
              assert(
                r.clear && r.wait <= 0.5 && r.clearance >= 0.32 - 1e-6,
                JSON.stringify({ type, dir, side, fps, speed, dist, r })
              );
              n++;
            }
  // 横道中心和两侧均回放已驶入的车辆。公交车已经占据横道时按实际车长留出驶离时间。
  let closing = 0;
  for (const [type, spec] of Object.entries(VEHICLE_SPECS))
    for (const dir of [1, -1])
      for (const side of [1, -1])
        for (const lateral of [-1.4, 0, 1.4])
          for (const fps of [10, 24, 60])
            for (const speed of [1.7, 4.5, 7.1])
              for (let nose = -8; nose <= 5; nose += 0.25) {
                const r = crossingCase(spec, dir, side, nose, speed, fps, lateral);
                const exitTime = (2 * spec.halfL + 0.64) / spec.speedMax;
                assert(
                  r.clear && r.wait <= exitTime + 1 / fps && r.clearance >= 0.32 - 1e-6,
                  JSON.stringify({ type, dir, side, fps, speed, lateral, nose, r })
                );
                closing++;
              }
  const waiting = at(0, 7.5),
    atRoad = at(0, 3.8);
  assert.equal(index.pedestrianAt(waiting.x, waiting.z), null);
  assert(index.pedestrianAt(waiting.x, waiting.z, -rx * 0.07, -rz * 0.07));
  assert.equal(index.pedestrianAt(waiting.x, waiting.z, ux * 0.07, uz * 0.07), null);
  const near = carAt(sample, -6, 1, 10);
  const crossing = index.pedestrianAt(atRoad.x, atRoad.z);
  assert.equal(pedestrianYieldSpeed(near, atRoad, crossing), 0);
  assert.equal(pedestrianYieldSpeed(near, { ...atRoad, y: 18 }, crossing), 10);
  assert.equal(pedestrianYieldSpeed(near, at(0, -3.8), crossing), 0);
  assert.equal(pedestrianYieldSpeed(near, at(0, -7.8), null), 10);
  assert.equal(pedestrianYieldSpeed(near, at(-8, 3.8), null), 10);
  // 行人正前方停住。即便车头只差少量距离，也不能用绕行规则穿过人。
  assert.equal(pedestrianYieldSpeed(near, at(-4.1, 3.8), crossing), 0);
  assert.equal(computeYieldSpeed(near, atRoad.x, atRoad.z, 2.2, 10), 0);
  assert.equal(collision.getStats().dynamicOBBCount, 0);
  console.log('公寓外斑马线回放、四种车双向礼让和 ' + n + ' 组驶近、' + closing + ' 组横道占用时序通过');
}

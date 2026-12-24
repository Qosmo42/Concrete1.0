import { createMonorailRoute, getTrainDoorPhase } from '../../src/map/transit/SkyMonorailRoute.js';
import { BAYVIEW_GOAL, BAYVIEW_STATION } from '../../src/map/transit/BayviewAccess.js';

// 同时检查指引、地图、真实渲染网格和地面碰撞。仅检查站台是否上线无法发现站牌占道。
export function inspectBayviewStation(page) {
  return page.evaluate(({ target, id }) => {
    const m = window.__MAP_STUDIO__;
    const network = m.engine.layers.get('RoadNetworkLayer').userData;
    const line = m.monorail;
    const station = line.getStations().find(s => s.id === id);
    const pad = station.groundEntry;
    const gap = Math.hypot(target.x - pad.x, target.y - pad.y, target.z - pad.z);
    const crossing = network.crosswalks.find(c => Math.hypot(c.x - target.x, c.z - target.z) < 12);
    // 清理启动缓存后仍由真实车流查询。覆盖路中、两侧踏入车道以及在路边原地等人。
    const traffic = m.livingTraffic;
    const priority = crossing && traffic.getPedestrianCrossing(crossing.x, crossing.z);
    const indexed = !!priority && priority.isCustom &&
      Math.hypot(priority.x - crossing.x, priority.z - crossing.z) < 0.01 &&
      Math.abs(priority.halfW - crossing.halfW) < 0.01 && [-1, 1].every(side => {
        const { x, z, rx, rz, halfW } = crossing;
        const a = x + rx * (halfW + 1) * side;
        const b = z + rz * (halfW + 1) * side;
        return traffic.getPedestrianCrossing(a, b, -rx * side * 0.05, -rz * side * 0.05) === priority &&
          !traffic.getPedestrianCrossing(a, b);
      });
    const near = line.stations.getNearbyElevator(target);
    const group = line.group.getObjectByName(`SkyMonorailStation_${station.index}_${id}`);
    const vertex = m.player.position.clone();
    let streetVertices = 0, intrusions = 0;
    group.updateWorldMatrix(true, true);
    group.traverse(mesh => {
      if (!mesh.isMesh) return;
      const positions = mesh.geometry.attributes.position;
      for (let i = 0; i < positions.count; i++) {
        vertex.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
        if (vertex.y < -2.3 || vertex.y > 3) continue;
        streetVertices++;
        if (network.isOnAsphalt(vertex.x, vertex.z, 0.25)) intrusions++;
      }
    });

    // 覆盖站前 24 米路段，另从公寓侧沿横道检查两侧路缘和电梯前坪。
    m.obstacleGrid.warmAround(target.x, target.z, 45);
    let samples = 0, blocked = 0, path = 0, obstructed = 0, maxStep = 0;
    if (crossing) {
      const { x, z, ux, uz, rx, rz, halfW } = crossing;
      for (let u = -12; u <= 12; u += 0.5) {
        for (let r = -halfW + 0.4; r <= halfW - 0.39; r += 0.5) {
          const a = x + u * ux + r * rx, b = z + u * uz + r * rz;
          const floor = m.collision.sampleWalkableY(a, b, -2);
          samples++;
          if (Math.abs(floor.y + 2) > 0.05 || m.obstacleGrid.blockedAt(a, b, 0.28, -1.68, 1.65)) blocked++;
        }
      }
      let prevY;
      for (let i = 0; i <= 80; i++) {
        const t = i / 80;
        const a = (x + rx * 10) * (1 - t) + target.x * t;
        const b = (z + rz * 10) * (1 - t) + target.z * t;
        const floor = m.collision.sampleWalkableY(a, b, -2);
        if (!Number.isFinite(floor.y) || m.obstacleGrid.blockedAt(a, b, 0.32, floor.y + 0.22, floor.y + 1.74)) obstructed++;
        maxStep = Math.max(maxStep, Math.abs(floor.y - (prevY ?? floor.y)));
        prevY = floor.y;
        path++;
      }
    }
    return {
      gap, pad, indexed, offRoad: !network.isOnAsphalt(pad.x, pad.z, 1),
      ready: near?.stationIndex === station.index && near.mode === 'to-platform',
      streetVertices, intrusions, samples, blocked, path, obstructed, maxStep,
    };
  }, { target: BAYVIEW_GOAL, id: BAYVIEW_STATION.id });
}

// 先检查当前可见的所有车厢。远距裁剪时只刷新中节，首尾可能仍在几百米外的旧位置。
// 用同一时刻补齐全车姿态再复查每节车厢两侧。整个检查在一帧内完成，不推进游戏时间。
export function inspectTrainCamera(page) {
  return page.evaluate(() => {
    const { monorail, collision, engine, player } = window.__MAP_STUDIO__;
    const fleet = monorail.trains;
    const { monorailTimeSec } = monorail.getState();
    const measure = train => {
      const values = [];
      for (const car of train.cars) {
        for (const side of [-1, 1]) {
          const pivot = car.position.clone().addScaledVector(car.left, side * 3.2).addScaledVector(car.up, 2);
          const dir = car.left.clone().multiplyScalar(-side);
          values.push(collision.limitCameraDistance(pivot.x, pivot.y, pivot.z, dir.x, dir.y, dir.z, 5));
        }
      }
      return values;
    };
    const live = fleet.trains.filter(train => !train.culled).flatMap(measure);
    try {
      fleet.update(0, monorailTimeSec);
      const all = fleet.trains.flatMap(measure);
      const limits = [...live, ...all];
      const clear = collision.limitCameraDistance(0, 200, 0, 0, 0, 1, 5);
      return {
        live: live.length, probes: all.length, expected: fleet.trainCount * 3 * 2,
        min: Math.min(...limits), max: Math.max(...limits), clear,
      };
    } finally {
      fleet.update(0, monorailTimeSec, 0, engine.camera.position, player.position);
    }
  });
}

// 用现有时刻表走完一圈，确保开度从高值回落时不再提示乘客上车。
export function inspectDoorCycle() {
  const route = createMonorailRoute();
  const phases = route.stations.map(() => []);
  let wrong = 0;
  for (let t = 0; t < route.cycleDurationSec; t += 0.2) {
    const train = route.getTrainState(0, t);
    const phase = getTrainDoorPhase(train);
    const boardable = train.phase === 'docked' && train.doorOpen > 0.7;
    if ((phase === 'open') !== boardable || Boolean(phase) !== (train.phase === 'docked')) wrong++;
    if (!phase) continue;
    const at = phases[train.stationIndex];
    if (at.at(-1) !== phase) at.push(phase);
  }
  const valid = phases.filter(at => at.join(',') === 'opening,open,departing').length;
  return { valid, stations: phases.length, wrong };
}

// 保持角色站在站台，临时让 HUD 显示乘车版报站条，检查显示与真实奖励彼此独立。
async function inspectRailBar(page) {
  await page.waitForSelector('#lz-monorail-bar .mr-capsule', { timeout: 4500 });
  return page.evaluate(async () => {
    const m = window.__MAP_STUDIO__, line = m.monorail;
    const original = line.getHudState;
    const balance = () => m.progressStore.getCoins();
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    function measure() {
      const bar = document.querySelector('.mr-capsule').getBoundingClientRect();
      const garage = document.querySelector('[data-act="garage"]');
      const rect = garage.getBoundingClientRect();
      const center = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      const tools = [...document.querySelectorAll('.neo-tr-row > *, .neo-tl, #lz-mp-pill')];
      const obscured = tools.filter(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.left < bar.right && r.right > bar.left &&
          r.bottom > bar.top && r.top < bar.bottom;
      }).length;
      return bar.width > 0 && bar.left >= 0 && bar.right <= innerWidth && !obscured && garage.contains(center);
    }
    const before = balance(), station = measure(), info = original.call(line);
    try {
      line.getHudState = () => ({ ...info, mode: 'riding-walk', stationText: '下一站 · 文庙·马鞍山站', etaText: '86 km/h · 122s' });
      for (let n = 0; n < 5; n++) await frame();
      const controls = [...document.querySelectorAll('.mr-act-btn')];
      const canPress = controls.length === 2 && controls.every(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      });
      return { station, passenger: measure(), canPress, onFoot: !line.isRiding(), before, after: balance() };
    } finally {
      line.getHudState = original;
      await frame();
    }
  });
}

export async function rideBayviewElevator(page) {
  await page.evaluate(target => {
    const m = window.__MAP_STUDIO__;
    m.player.dismount({ silent: true });
    m.player.setView('third', { notify: false });
    m.player.teleport(target.x, target.z, target.y, { exact: true, silent: true });
  }, BAYVIEW_GOAL);
  await page.waitForTimeout(300);
  const positions = [], clearances = [];
  let bar;
  for (const up of [true, false]) {
    await page.keyboard.press('KeyF');
    await page.waitForFunction(ascending => {
      const m = window.__MAP_STUDIO__;
      return !m.monorail.getState().elevatorActive && (ascending ? m.player.position.y > 18 : m.player.position.y < 0);
    }, up, { timeout: 6500 });
    await page.waitForTimeout(400);
    // 沿井道法线独立量取镜头离玻璃的净距，避免从轿厢里透过玻璃看玩家。
    const arrival = await page.evaluate(ascending => {
      const m = window.__MAP_STUDIO__, lens = m.engine.camera.position;
      const { groundEntry: shaft, outward } = m.monorail.stations.stationsMeta[0];
      const dot = (lens.x - shaft.x) * outward.x + (lens.z - shaft.z) * outward.z;
      return { position: m.player.position.toArray(), gap: dot * (ascending ? -1 : 1) - 1.6 };
    }, up);
    if (up) bar = await inspectRailBar(page);
    positions.push(arrival.position);
    clearances.push(arrival.gap);
  }
  const [top, end] = positions;
  return { top, end, bar, clearances, gap: Math.hypot(end[0] - BAYVIEW_GOAL.x, end[1] - BAYVIEW_GOAL.y, end[2] - BAYVIEW_GOAL.z) };
}

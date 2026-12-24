import { checkSummitWalk } from './checkSummitWalk.mjs';
import { YUFENG_FRONTAGES } from '../../src/map/urban/GubuStreetPlan.js';
import assert from 'node:assert/strict';
import { apartmentExitPose, starterBikePad } from '../../src/game/ApartmentArrival.js';
import { neighbourhoodRoutes } from '../../src/npc/NeighbourhoodRoutes.js';
import { STREET_NPC_ARCHETYPES } from '../../src/npc/NpcCatalog.js';
import { residentWardrobe } from '../../src/npc/ResidentWardrobe.js';
import { songs } from '../../src/game/BuskerScores.js';
import { CLOCK_COURT, clockWalk } from '../../src/map/urban/CourtyardPlan.js';
import { createClockChime } from '../../src/engine/StreetAmbience.js';
import { onDuty, rhythmAt, trafficTarget } from '../../src/game/CityRhythm.js';

function checkSchedules() {
  const seen = new Set();
  const routes = neighbourhoodRoutes();
  for (const { id, path, start, end } of routes) {
    assert.ok(!seen.has(id) && path.length, id);
    seen.add(id);
    for (const [x, z] of path) assert.ok(Number.isFinite(x) && Number.isFinite(z), id);
    if (start === end) continue;
    assert.equal(onDuty({ start, end }, start), true, id);
    assert.equal(onDuty({ start, end }, end), false, id);
  }
  const wardrobe = new Map();
  for (const route of routes) {
    const { looks } = STREET_NPC_ARCHETYPES.find((x) => x.id === route.role);
    const chosen = residentWardrobe({ ...route, seed: 1 }, looks);
    assert.ok(chosen.look, route.id);
    assert.deepEqual(chosen, residentWardrobe({ ...route, seed: 2 }, looks), route.id + ' 随路线顺序改装');
    wardrobe.set(route.id, route.role + ':' + chosen.choice);
    if (route.path.some((p) => p[3] === 'emote_guitar_riff')) assert.ok(songs[route.id], route.id);
  }
  for (const [a, b] of [
    ['wx-photo', 'wx-music'],
    ['wx-fan', 'wx-friend'],
    ['fq-encore', 'fq-elevator'],
    ['bay-chess-0', 'bay-chess-1'],
    ['yao-silk', 'yao-together'],
    ['gb-order-1', 'gb-eat-2--1'],
  ]) {
    assert.ok(seen.has(a) && seen.has(b));
    assert.notEqual(wardrobe.get(a), wardrobe.get(b));
  }
  for (const [h, band] of [
    [-1, 'supper'],
    [0, 'supper'],
    [2, 'quiet'],
    [6, 'breakfast'],
    [9, 'day'],
    [16, 'dusk'],
    [18.5, 'evening'],
    [22, 'supper'],
    [26, 'quiet'],
  ]) {
    assert.equal(rhythmAt(h).id, band);
  }
  assert.equal(trafficTarget(rhythmAt(4), 'cityBus', 20), 0);
  assert.ok(trafficTarget(rhythmAt(4), 'liuzhouTaxi', 20) > 0);
  console.log(routes.length + ' 条居民路线、跨日营业和时段分界通过');
}

async function checkDoor(page) {
  // 用真实出门算法覆盖扇形两端，先不重试或避让，再将每条线放回已生成的城市碰撞网格。
  const base = await page.evaluate(() => {
    const m = window.__MAP_STUDIO__;
    const pos = m.playerApartment.lobbySpawnPos;
    m.obstacleGrid.warmAround(pos[0], pos[2], 80);
    return pos;
  });
  const pad = starterBikePad(base);
  const poses = [];
  const exact = { getSafeSpawnPoint: (x, z, y) => ({ x, y, z }), blockedAt: () => false };
  for (let a = 0; a <= 12; a++)
    for (let i = 0; i <= 8; i++) {
      const sequence = [a / 12, i / 8];
      const pose = apartmentExitPose(
        { lobbySpawnPos: base, lobbySpawnYaw: 0 },
        exact,
        exact,
        { width: 1366, height: 800, touch: false },
        () => sequence.shift()
      );
      poses.push(pose);
    }
  const blocked = await page.evaluate(
    ({ base, pad, poses }) => {
      const { collision, obstacleGrid } = window.__MAP_STUDIO__;
      // 1802 大堂、树荫东侧、斑马线和云轨站入口。用连续的原步行路线测树池、
      // 座椅和灯柱，检查转弯前后，避免只测出门几米时漏掉广场外缘。
      const toStation = [
        [-56.8, 363.2],
        [-62.15, 370.5],
        [-66.22, 377.8],
        [-66.12, 382.04],
        [-64.91, 383.95],
        [-60.74, 390.48],
        [-56.71, 396.8],
        [-55.427, 398.14],
      ];
      for (let i = 1; i < toStation.length; i++) {
        const [x, z] = toStation[i - 1],
          [tx, tz] = toStation[i];
        const n = Math.ceil(Math.hypot(tx - x, tz - z) / 0.125);
        for (let j = 0; j <= n; j++) {
          const u = x + ((tx - x) * j) / n,
            v = z + ((tz - z) * j) / n;
          const { y, inWaterBlocked } = collision.sampleWalkableY(u, v, base[1]);
          if (
            !Number.isFinite(y) ||
            inWaterBlocked ||
            obstacleGrid.blockedAt(u, v, 0.294, y + 0.31, y + 1.62) ||
            collision.isPointInsideAnyBuilding(u, v, 0.294) ||
            collision.isPointBlockedByWallSegs(u, v, 0.294, y)
          )
            return { toStation: i, u, v, y };
        }
      }
      for (const {
        spawnPos: [x, y, z],
        spawnYaw: yaw,
      } of poses) {
        const endZ = base[2] + 3.88;
        const paths = [
          [pad.x, pad.z],
          toStation[0],
          [base[0], base[2] + 9.8],
          [x + (endZ - z) * Math.tan(yaw - Math.PI / 4), endZ],
        ];
        for (const [tx, tz] of paths) {
          const count = Math.ceil(Math.hypot(tx - x, tz - z) / 0.14);
          for (let j = 0; j <= count; j++) {
            const u = x + ((tx - x) * j) / count,
              v = z + ((tz - z) * j) / count;
            if (
              obstacleGrid.blockedAt(u, v, 0.294, y + 0.48, y + 1.6) ||
              collision.isPointInsideAnyBuilding(u, v, 0.285) ||
              collision.isPointBlockedByWallSegs(u, v, 0.29, y)
            )
              return { x, z, yaw, tx, tz, u, v };
          }
        }
      }
      return null;
    },
    { base, pad, poses }
  );
  assert.equal(blocked, null, JSON.stringify(blocked));
  console.log(poses.length + ' 组新手出门站位、取车及斜穿广场经斑马线到云轨站的连续步道通过');
}

async function checkShophouses(page) {
  // 从实际生成的楼体沿四边采样，包含转角、封门和坡地。另保留小南路口到背巷的连续通道。
  const report = await page.evaluate(() => {
    const { mapCtx: m, collision: c, obstacleGrid: o } = window.__MAP_STUDIO__;
    let frontage = 0,
      walk = 0;
    const lots = [...m.jiaheBlocks, ...m.shuguangBlocks];
    function test(x, z, h, r) {
      const { y, inWaterBlocked } = c.sampleWalkableY(x, z, h + 0.17);
      return (
        !Number.isFinite(y) ||
        inWaterBlocked ||
        Math.abs(y - h) > 1.04 ||
        o.blockedAt(x, z, r, y + 0.426, y + 1.8) ||
        c.isPointBlockedByWallSegs(x, z, r, y) ||
        c.isPointInsideAnyBuilding(x, z, r)
      );
    }
    for (const { x, z, w, d, base, yaw, index } of lots) {
      o.warmAround(x, z, Math.max(w, d) * 0.61 + 2);
      if (!c.isPointInsideAnyBuilding(x, z, 0.15)) return { blocked: ['空楼', index, x, z] };
      const s = Math.sin(yaw),
        co = Math.cos(yaw);
      for (let i = 0; i < 4; i++) {
        const end = i % 2 === 0,
          span = end ? w : d,
          side = i < 2 ? 1 : -1;
        for (let t = 0.22 - span * 0.5; t < span * 0.5; t += 0.28) {
          const u = end ? t : (w * 0.5 + 0.48) * side,
            v = end ? (d * 0.5 + 0.48) * side : t;
          const px = x + co * u + s * v,
            pz = z - s * u + co * v;
          if (test(px, pz, base, 0.17)) return { blocked: ['门前', index, px, pz] };
          frontage++;
        }
      }
    }
    const path = [
      [-703.45, 385.41],
      [-710.6, 386.06],
      [-718.1, 384.84],
      [-730, 381.32],
      [-746.33, 376.52],
      [-751.25, 376.83],
      [-754.82, 377.45],
      [-782.4, 370.47],
      [-797.19, 366.82],
      [-782.4, 370.47],
      [-755.2, 377.37],
      [-751.7, 378.71],
      [-752.28, 383.11],
      [-754, 388.75],
    ];
    o.warmAround(-752, 379, 109);
    for (let i = 1; i < path.length; i++) {
      const [x, z] = path[i - 1],
        [a, b] = path[i],
        n = Math.ceil(Math.hypot(x - a, z - b) / 0.125);
      for (let j = 0; j <= n; j++) {
        const u = x + ((a - x) * j) / n,
          v = z + ((b - z) * j) / n;
        if (test(u, v, -2.2, 0.285)) return { blocked: ['曙光西路', u, v] };
        walk++;
      }
    }
    return { frontage, walk, lots: lots.length };
  });
  assert.ok(!report.blocked, JSON.stringify(report));
  assert.equal(report.lots, 40, '两岸店屋被道路或其他楼体覆盖');
  console.log(report.lots + ' 栋店屋的 ' + report.frontage + ' 处门前及 ' + report.walk + ' 处步道采样均通过');
}

async function checkClockCourt(page) {
  const p = { x: CLOCK_COURT.x, y: -2.2, z: CLOCK_COURT.z + 5 },
    sounds = [];
  let ready = true;
  const ring = createClockChime({ ambient: {}, tone: (a) => sounds.push(a), track: () => {}, canPlay: () => ready });
  ring(p, 6.997, 0);
  ring(p, 7.002, 0.1);
  assert.equal(sounds.length, 10);
  assert.equal(new Set(sounds.map((a) => a.delay)).size, 2);
  assert.ok(sounds.every((a) => a.gain > 0 && Number.isFinite(a.f0)));
  // 同一整点帧、倒拨、深夜、跨区、断声恢复和高并发限流。
  ring(p, 7.002, 0.2);
  ring(p, 6.995, 0.3);
  ring(p, 7.002, 0.5);
  ring(p, 21.998, 60);
  ring(p, 22.001, 60.1);
  ring(p, 8.998, 88);
  ring({ ...p, x: p.x + 400 }, 9, 88.1);
  ring(null, 9.999, 100);
  ring(p, 10, 100.1);
  ready = false;
  ring(p, 11.998, 120);
  ring(p, 12, 120.1);
  assert.equal(sounds.length, 10);
  const paths = [
    [
      [-692.5, 347.2],
      [-686.3, 347.2],
      [-686, 354.8],
    ],
    [[-601.9, 341], [-612, 341], [-616, 339.2], ...Array.from({ length: 19 }, (_, i) => clockWalk(1 - 0.049 * i))],
    [[-637.64, 319.77]],
  ];
  const result = await page.evaluate((paths) => {
    const { collision: c, obstacleGrid: o } = window.__MAP_STUDIO__;
    o.warmAround(-645, 340, 101);
    return paths.map((path) => {
      let samples = 0;
      for (let i = 0; i < path.length; i++) {
        const [x, z] = path[i],
          [u, v] = path[i + 1] || path[i],
          n = Math.max(1, Math.ceil(Math.hypot(u - x, v - z) / 0.16));
        for (let j = 0; j <= n; j++) {
          const a = x + ((u - x) * j) / n,
            b = z + ((v - z) * j) / n;
          const { y, inWaterBlocked } = c.sampleWalkableY(a, b, -2.03);
          samples++;
          if (
            !Number.isFinite(y) ||
            inWaterBlocked ||
            c.isPointBlockedByWallSegs(a, b, 0.294, y) ||
            c.isPointInsideAnyBuilding(a, b, 0.294) ||
            o.blockedAt(a, b, 0.294, y + 0.34, y + 1.6)
          )
            return { hit: [a, b, y], samples };
        }
      }
      return { samples };
    });
  }, paths);
  for (const item of result.slice(0, 2)) assert.ok(!item.hit, '钟楼步廊入口被挡 ' + JSON.stringify(item));
  assert.ok(result[2].hit, '钟楼石座应该阻挡穿行');
  console.log('钟楼整点报时、东门到廊下、西门到中庭、实心基座通过');
}

async function checkBoulevard(page) {
  const fronts = YUFENG_FRONTAGES.map(({ point, length, bays }) => {
    const panels = [];
    for (let i = 0; i < bays; i++) panels.push(point(((i + 0.5) * length) / bays, 0.29));
    // 沿商场外缘由北向南走，商铺局部横轴从路段末端指向起点。
    return { start: point(length, 3.15), end: point(0, 3.15), panels };
  });
  const result = await page.evaluate(async (fronts) => {
    const m = window.__MAP_STUDIO__;
    await m.ensureWorldHydrated({ all: true });
    const o = m.obstacleGrid,
      c = m.collision;
    const test = (x, z) => {
      const { y, inWaterBlocked } = c.sampleWalkableY(x, z, m.mapCtx.sampleHeight(x, z) + 0.18);
      return (
        inWaterBlocked ||
        !Number.isFinite(y) ||
        c.isPointInsideAnyBuilding(x, z, 0.293) ||
        c.isPointBlockedByWallSegs(x, z, 0.293, y) ||
        o.blockedAt(x, z, 0.293, y + 0.318, y + 1.613)
      );
    };
    let count = 0,
      last = null;
    function walk([a, b], [u, v]) {
      const n = Math.ceil(Math.hypot(u - a, v - b) / 0.173);
      for (let k = 0; k <= n; k++) {
        count++;
        const x = a + ((u - a) * k) / n,
          z = b + ((v - b) * k) / n;
        if (test(x, z)) return [x, z];
      }
    }
    const names = Object.create(null);
    m.engine.scene.traverse((node) => {
      if (/^(?:Blue|Crimson)MediaTowersMesh$/.test(node.name)) {
        const b = node.geometry.boundingSphere;
        names[node.name] = [...b.center.toArray(), b.radius];
      }
    });
    for (const { start, end, panels } of fronts) {
      const blocked = (last && walk(last, start)) || walk(start, end);
      if (blocked) return { blocked };
      last = end;
      for (const p of panels) if (!test(...p)) return { through: p };
    }
    return { count, names };
  }, fronts);
  assert.ok(!result.blocked, '鱼峰路步道被挡 ' + JSON.stringify(result.blocked));
  assert.ok(!result.through, '店面缺少实体碰撞 ' + JSON.stringify(result.through));
  const { BlueMediaTowersMesh: blue, CrimsonMediaTowersMesh: red } = result.names;
  assert.ok(blue?.every(Number.isFinite) && red?.every(Number.isFinite), '灯带包围球无效');
  assert.ok(blue[3] < 42 && Math.hypot(blue[0] + 852.3, blue[2] - 936.5) < 0.72, '银泰城仍有脱离楼体的蓝色灯罩');
  console.log('鱼峰路及两处拐角 ' + result.count + ' 个步道采样、店面碰撞与夜景通过');
}

async function checkWindows(page) {
  const windows = await page.evaluate(() => {
    const m = window.__MAP_STUDIO__;
    const occupancy = m.engine.materials.pbrUniforms.uOccupiedWindows;
    let residents = 0,
      bound = 0,
      facets = 0;
    m.engine.layers.get('ProceduralBuildingsLayer').traverse(({ material }) => {
      if (material?.name !== 'UpperWindowInterior') return;
      residents++;
      if (material.uniforms.uOccupiedWindows === occupancy) bound++;
    });
    m.fengqingPort.traverse(({ geometry }) => {
      const f = geometry?.attributes.brassFold;
      if (!f) return;
      for (let i = 0; i < f.count; i += 3) {
        if (f.getW(i) > 0 && f.getX(i) === 1 && f.getY(i + 1) === 1 && f.getZ(i + 2) === 1) facets++;
      }
    });
    return { residents, bound, activity: occupancy.value, facets };
  });
  assert.ok(windows.facets > 0, '风情港合并网格后丢失了折面和窗框');
  assert.ok(windows.residents > 0 && windows.bound === windows.residents, '住宅窗户没有跟随街区时钟');
  assert.ok(windows.activity > 0 && windows.activity < 0.24, '凌晨应保留少量住户亮灯');
}

async function checkHours(page) {
  await page.evaluate(async () => {
    const m = window.__MAP_STUDIO__;
    await m.sound.unlock();
    m.worldClock.setTimePaused(true);
    m.setTimeHours(7.25);
    m.player.teleport(-75.43, 364.42, -1.95, { exitIndoor: true, silent: true, yaw: 2.2 });
    m.obstacleGrid.warmAround(-75.43, 364.42, 90);
  });
  await page.waitForFunction(() => {
    const m = window.__MAP_STUDIO__,
      people = m.npcSystem.getResidents();
    return (
      people.some((r) => r.id === 'resident-bay-rice' && r.steam) &&
      people.filter((r) => r.activity === 'chat' && r.id.startsWith('resident-bay-chess-')).length === 2 &&
      m.livingTraffic.getStats().trafficBand === 'breakfast'
    );
  });
  const traffic = await page.evaluate(() => window.__MAP_STUDIO__.livingTraffic.getStats().targetSlots);
  assert.ok(traffic.cityBus > 0);
  await page.evaluate(() => window.__MAP_STUDIO__.setTimeHours(3.2));
  await page.waitForFunction(() => {
    const m = window.__MAP_STUDIO__,
      road = m.livingTraffic.getStats();
    return (
      road.trafficBand === 'quiet' &&
      road.targetSlots.cityBus === 0 &&
      !m.npcSystem.getResidents().some((r) => r.steam || r.activity === 'chat' && r.id.startsWith('resident-bay-chess-'))
    );
  });

  await checkWindows(page);

  // 只记录真实音源的调度。原型在检查结束后还原，后面的合奏测试独立运行。
  await page.evaluate(() => {
    const m = window.__MAP_STUDIO__;
    const start = AudioBufferSourceNode.prototype.start;
    window.__plucks = 0;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer && Math.abs(this.buffer.duration - 1.35) < 0.001) window.__plucks++;
      return start.apply(this, args);
    };
    window.__endStreetCheck = () => {
      AudioBufferSourceNode.prototype.start = start;
      delete window.__endStreetCheck;
      delete window.__plucks;
    };
    m.player.teleport(-494.1, 457.67, 7.6, { exitIndoor: true, silent: true, yaw: -0.62 });
    m.obstacleGrid.warmAround(-494.1, 457.67, 100);
    m.setTimeHours(19.7);
  });
  await page.keyboard.press('Shift');
  try {
    await page.waitForFunction(
      () => window.__MAP_STUDIO__.npcSystem.getBusker()?.id === 'resident-fq-jazz' && window.__plucks >= 3
    );
    const states = await page.evaluate(async () => {
      const npc = window.__MAP_STUDIO__.npcSystem;
      const musician = npc.getBusker(),
        guitar = musician.avatar.getObjectByName('ResidentAcoustic');
      const bone = musician.avatar.userData.rig.armR.hand;
      const id = musician.id,
        grip = bone.quaternion.clone(),
        t = musician.emote.t;
      let moved = false;
      for (let i = 0; i < 24 && !moved; i++) {
        await new Promise(requestAnimationFrame);
        moved = grip.angleTo(bone.quaternion) > 0.01;
      }
      return {
        id,
        alive: musician === npc.getBusker() && musician.emote.t > t,
        geometry: guitar?.visible && guitar?.geometry?.name,
        moved,
        props: !!musician.avatar.getObjectByName('Prop_guitar')?.visible,
      };
    });
    assert.equal(
      await page.evaluate(() => window.__MAP_STUDIO__.engine.materials.pbrUniforms.uOccupiedWindows.value),
      1
    );
    assert.deepEqual(states, {
      id: 'resident-fq-jazz',
      alive: true,
      geometry: 'RiverAcoustic',
      moved: true,
      props: false,
    });
    await page.evaluate(() => window.__MAP_STUDIO__.sound.setRadioStation('nature'));
    const start = await page.evaluate(() => window.__plucks);
    await page.waitForTimeout(860);
    assert.equal(await page.evaluate(() => window.__plucks), start);
    await page.evaluate(() => window.__MAP_STUDIO__.sound.setRadioStation('auto'));
    await page.waitForFunction((n) => window.__plucks > n, start);
    await page.evaluate(() => window.__MAP_STUDIO__.setWeather('heavy_rain', { lock: true, immediate: true }));
    await page.waitForFunction(() => {
      const m = window.__MAP_STUDIO__;
      return !m.npcSystem.getBusker() && m.npcSystem.getResidents().some((r) => r.umbrella);
    });
    await page.evaluate(() => {
      const m = window.__MAP_STUDIO__;
      m.setTimeHours(23.1);
      m.setWeather('clear', { lock: true, immediate: true });
    });
    await page.waitForFunction(() => window.__MAP_STUDIO__.livingTraffic.getStats().trafficBand === 'supper');
    const end = await page.evaluate(() => window.__plucks);
    await page.waitForTimeout(950);
    assert.equal(await page.evaluate(() => window.__plucks), end);
  } finally {
    await page.evaluate(() => {
      window.__endStreetCheck();
      window.__MAP_STUDIO__.setTimeHours(10.5);
      window.__MAP_STUDIO__.setWeather('clear', { lock: true, immediate: true });
    });
  }
  console.log('早餐热气、树下闲聊、深夜公交收车、演出、纯自然电台及雨天收摊通过');
}

export async function checkStreets(page) {
  checkSchedules();
  await checkDoor(page);
  await checkClockCourt(page);
  await checkShophouses(page);
  await checkBoulevard(page);
  await checkSummitWalk(page);
  await checkHours(page);
}

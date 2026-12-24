#!/usr/bin/env node
// Deterministic geometry checks. Pass --play to run keyboard walkthroughs too.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { measureAsset, SEGMENTS } from '../src/player/ProceduralAssetUtils.js';
import { inspectIslandSurfaces } from './lib/islandSurfaces.mjs';
import { createSkyGallery } from '../src/map/landmarks/luobozhou-sunset-bar/SkyGallery.js';
import { createNightStreet } from '../src/map/landmarks/luobozhou-sunset-bar/NightStreet.js';
import { createTidePool } from '../src/map/landmarks/luobozhou-sunset-bar/TidePool.js';
import { createRiverwalk } from '../src/map/landmarks/luobozhou-sunset-bar/Riverwalk.js';
import { createStageQuay } from '../src/map/landmarks/luobozhou-sunset-bar/StageQuay.js';
import { createMainSunsetBarPavilion } from '../src/map/landmarks/luobozhou-sunset-bar/MainSunsetBarPavilion.js';
import { createBeachCabanasAndStage } from '../src/map/landmarks/luobozhou-sunset-bar/BeachCabanasAndStage.js';
import { createInfinityPoolAndWaterVillas } from '../src/map/landmarks/luobozhou-sunset-bar/InfinityPoolAndWaterVillas.js';
import { createClubStageEffects3D } from '../src/map/landmarks/luobozhou-sunset-bar/ClubStageEffects3D.js';
import { createBauhiniaLights } from '../src/map/landmarks/luobozhou-sunset-bar/BauhiniaLights.js';
import { createPalmBatches } from '../src/map/landmarks/luobozhou-sunset-bar/PalmBatches.js';
import {
  createCoconutPalm,
  createPalmGroveCluster,
  createLuobozhouBarMaterials,
} from '../src/map/landmarks/luobozhou-sunset-bar/LuobozhouBarKit.js';
import { ISLAND_FRAME as F } from '../src/map/landmarks/luobozhou-sunset-bar/IslandFrame.js';
import {
  BOWL,
  GALLERY,
  JUMP,
  LAGOON,
  SLIDE_LENGTH,
  bowlHeight,
  emitOutsideClubFoundations,
  flumeAt,
  flumeSample,
  flumeHeight,
  lagoonSwimAt,
  lagoonFloor,
  inLagoon,
} from '../src/map/landmarks/luobozhou-sunset-bar/ClubPlan.js';
import { RIVER_ROUTES, VILLA_SPECS, waterHouseAt } from '../src/map/landmarks/luobozhou-sunset-bar/RiverPlan.js';
import { islandPreviewEntry } from '../src/map/landmarks/luobozhou-sunset-bar/IslandPreview.js';
import { islandSpot } from '../src/ui/IslandWayfinding.js';
import { onLuobozhou } from '../src/map/CityOrientation.js';
const close = (a, b, tolerance = 1e-5) => assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`);

let checks = 0;
function test(name, verify) {
  verify();
  console.log('[通过]', name);
  checks++;
}

test('斜穿岛岸的两块大三角面精确扣除舞池和深水池，保留外围面积和原绕序', () => {
  const square = [
    [-60, -85],
    [100, -85],
    [100, 115],
    [-60, 115],
  ].map(([x, z]) => F.localToWorld(x, 0, z));
  let area = 0;
  function triangle(ax, az, bx, bz, cx, cz) {
    const signed = ((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) * 0.5;
    assert.ok(signed >= -1e-7);
    const { lx: x, lz: z } = F.worldToLocal((ax + bx + cx) / 3, 0, (az + bz + cz) / 3);
    assert.ok(!inLagoon(x, z) && Math.hypot(x - BOWL.x, z - BOWL.z) >= BOWL.radius);
    area += signed;
  }
  for (const ids of [
    [0, 1, 2],
    [0, 2, 3],
  ])
    emitOutsideClubFoundations(...ids.flatMap((i) => [square[i].x, square[i].z]), triangle);
  close(area, 160 * 200 - 4 * BOWL.radius ** 2 - (LAGOON.right - LAGOON.left) * (LAGOON.end - LAGOON.cave));
  const far = [-130, -110, -35, -130, -55, -200];
  emitOutsideClubFoundations(...far, (...out) => assert.deepEqual(out, far));
});

test('舞池内外标高、八级环阶、看台和跳板在同一坐标系', () => {
  const step = (BOWL.radius - BOWL.inner) / BOWL.steps;
  close(bowlHeight(0), BOWL.floor);
  close(bowlHeight(BOWL.radius), 0.26);
  close(GALLERY.height, F.ZONES.mainBar.f2Y);
  for (let i = 0; i < BOWL.steps; i++) {
    const r = BOWL.inner + i * step;
    close(bowlHeight(r + step) - bowlHeight(r), 0.2);
  }
  assert.ok(inLagoon(JUMP.x, JUMP.end + 4));
});

// Check the actual step tops and their hidden supports in island space. Both
// roof flights are installed in villa coordinates, including one rotated run.
function checkTerraceFlights(root, parts) {
  root.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 0.8);
  let flights = 0,
    samples = 0;
  for (const part of parts) {
    for (const r of part.walkableRamps ?? []) {
      const prefix = r.id.split('_ramp_')[0];
      if (
        !['ZijingGallery', 'MoonTide', 'WaterHouse03', 'WaterHouse06'].includes(prefix) ||
        r.surfaceType !== 'stone_terrace'
      )
        continue;
      const floor = root.getObjectByName(prefix + (prefix === 'MoonTide' ? '_Flight' : '_Alloy'));
      const structure = root.getObjectByName(prefix + '_Decks');
      const n = Math.ceil(Math.abs(r.yEnd - r.yStart) / 0.19);
      flights++;
      for (let k = 0; k < n; k++) {
        const height = r.yStart + ((k + 0.5) / n) * (r.yEnd - r.yStart);
        for (const t of [0.1, 0.5, 0.9]) {
          const d = (2 * ((k + t) / n) - 1) * r.halfL;
          for (const s of [-0.81, 0, 0.81]) {
            const x = r.lx + d * Math.sin(r.yaw) + s * r.halfW * Math.cos(r.yaw);
            const z = r.lz + d * Math.cos(r.yaw) - s * r.halfW * Math.sin(r.yaw);
            ray.ray.origin.set(x, height + 0.4, z);
            const [hit] = ray.intersectObjects([floor, structure], false);
            assert.equal(hit?.object.name, floor.name, `${r.id} [${k}] (${x}, ${z}): ${hit?.object.name}`);
            close(hit.point.y, height, 1e-5);
            samples++;
          }
        }
      }
    }
  }
  assert.equal(flights, 6);
  console.log('  环廊、月潮与水屋楼梯抽检', samples, '点');
}

test('环廊、后台、月潮与水屋八段楼梯及周边铺装不重叠，支撑不露出踏面', () => {
  const root = new THREE.Group();
  const mats = createLuobozhouBarMaterials(),
    parts = [];
  try {
    for (const create of [
      createSkyGallery,
      createNightStreet,
      createTidePool,
      createRiverwalk,
      createStageQuay,
      createMainSunsetBarPavilion,
      createBeachCabanasAndStage,
      createInfinityPoolAndWaterVillas,
    ]) {
      const part = create({ mats });
      root.add(part.group);
      parts.push(part);
    }
    const { count, area, conflicts } = inspectIslandSurfaces(root);
    assert.ok(count > 500);
    assert.deepEqual(conflicts.slice(0, 5), []);
    const curved = 24 * (GALLERY.outer ** 2 - GALLERY.inner ** 2) * Math.sin(Math.PI / 48);
    close(area, (17.5 + 24.9) * 4 + 34.7 * GALLERY.width + curved, 0.001);
    assert.equal(root.getObjectByName('MoonTide_Decks').material, mats.club.tide);
    checkTerraceFlights(root, parts);
    for (const name of [
      'ZijingGallery_Alloy',
      'MoonTide_Flight',
      'BackstageQuay_Alloy',
      'WaterHouse03_Alloy',
      'WaterHouse06_Alloy',
      'RiverSwing_Alloy',
      ...Array.from({ length: 5 }, (_, i) => 'EastLounge' + (i + 1) + '_Alloy'),
    ]) {
      const deck = root.getObjectByName(name);
      assert.equal(deck.material, name === 'BackstageQuay_Alloy' ? mats.club.quay : mats.club.deck);
      assert.equal(deck.material.transparent, false);
      assert.ok(deck.material.depthWrite && !deck.material.polygonOffset);
      const { clubStrip, position, normal, uv } = deck.geometry.attributes;
      assert.equal(clubStrip.itemSize, 4);
      for (const attr of [clubStrip, uv, normal]) {
        assert.equal(attr.count, position.count);
        assert.ok(attr.array.every(Number.isFinite));
      }
      for (let j = 0; j < normal.count; j++) {
        if (name === 'RiverSwing_Alloy') assert.ok(normal.getY(j) > 0.97);
        else close(normal.getY(j), 1);
      }
    }
    for (const name of [
      'ZijingGallery_Glass',
      'MoonTide_Glass',
      'BackstageQuay_Glass',
      'WaterHouse03_Glass',
      'WaterHouse06_Glass',
    ]) {
      const glass = root.getObjectByName(name);
      assert.equal(glass.material, mats.club.guard);
      assert.ok(glass.userData.obstacle && glass.userData.isThinBarrier);
    }
    mats.setNightMix(1);
    mats.setClayMode(true);
    assert.equal(mats.club.guard.visible, false);
    mats.setClayMode(false);
    assert.equal(mats.club.guard.visible, true);
    console.log('  可行走面朝上三角形', count, '｜环廊净铺装', area.toFixed(2), '平方米');
  } finally {
    for (const part of parts) part.dispose?.();
    mats.dispose();
  }
});
test('沿江后台两端十八级台阶不露底梁，踏面朝上，误差小于半级', () => {
  const mats = createLuobozhouBarMaterials();
  const quay = createStageQuay({ mats });
  try {
    quay.group.updateMatrixWorld(true);
    const floor = quay.group.getObjectByName('BackstageQuay_Alloy');
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    const rise = (0.82 - 0.26) / 9;
    assert.equal(quay.walkableRamps.length, 2);
    for (const sign of [-1, 1]) {
      const r = quay.walkableRamps.find((r) => Math.sign(r.lz + 36) === sign);
      assert.ok(r);
      for (let i = 0; i < 9; i++) {
        // Cast 24 mm inside the edge, beyond the 19 mm vertical light lip.
        // This still catches the old beam's 30 mm overhang on the lower step.
        for (const t of [0.06, 0.25, 0.52, 0.75, 0.94]) {
          const z = -36 + sign * (13.2 - (i + t) * 0.4);
          // Intersect structural trim as well as floors. A horizontal overlap
          // test alone cannot catch a support that breaks through a low step.
          for (const x of [-35.865, -34.47, -33.13, -32.35, -31.18, -30.45]) {
            ray.ray.origin.set(x, 2, z);
            const [hit] = ray.intersectObject(quay.group, true);
            assert.equal(hit?.object.name, floor.name, `${x}, ${z}: ${hit?.object.name}`);
            close(hit.point.y, 0.26 + (i + 0.5) * rise, 1e-5);
            const rampY = r.yStart + (r.yEnd - r.yStart) * (1 - (i + t) / 9);
            assert.ok(Math.abs(hit.point.y - rampY) <= rise / 2);
          }
        }
      }
    }
  } finally {
    quay.dispose();
    mats.dispose();
  }
});

test('水滑道全程贴合建模曲线，下坡连续，出口落入深水', () => {
  let last = Infinity;
  for (let i = 0; i <= 160; i++) {
    const d = (SLIDE_LENGTH * i) / 160,
      [x, z] = flumeAt(d),
      s = flumeSample(x, z);
    assert.ok(s && s.height <= last);
    close(flumeHeight(d), s.height);
    assert.ok(Math.hypot(s.vx, s.vz) > 3);
    if (i > 0) assert.ok(last - s.height < 0.04);
    if (i < 160) {
      const [xx, zz] = flumeAt(d + 0.01);
      assert.ok((xx - x) * s.vx + (zz - z) * s.vz > 0);
    }
    last = s.height;
  }
  assert.ok(inLagoon(...flumeAt(SLIDE_LENGTH)));
  assert.equal(flumeSample(-20, 41.1), null);
});

test('水帘正反方向都能下潜，浅水台阶接岸，主吧地面不误判为泳池', () => {
  const mid = (LAGOON.throatL + LAGOON.right) / 2;
  for (const z of [LAGOON.archStart, LAGOON.archEnd, 32.4]) {
    const s = lagoonSwimAt(mid, z);
    assert.ok(s.canDive && !s.nearEdge && s.autoDive === 1);
    close(s.floorLy, LAGOON.bed);
  }
  close(lagoonSwimAt(mid, 39).autoDive, 0);
  close(lagoonFloor(mid, LAGOON.cave), LAGOON.lip);
  close(lagoonFloor(LAGOON.left, 39.4), LAGOON.lip);
  assert.equal(lagoonSwimAt(-7, 27), null);
});

test('六间水屋、支桥、外栈道与北岸回桥全部归入岛内地名，外侧江面仍是河道', () => {
  assert.equal(new Set(VILLA_SPECS.map((s) => s.theme)).size, 6);
  for (const s of VILLA_SPECS) assert.equal(waterHouseAt(s.x, s.z), s);
  for (const { points } of RIVER_ROUTES) {
    for (let j = 1; j < points.length; j++) {
      const [x, z] = points[j - 1],
        [a, b] = points[j];
      for (let n = 0; n <= 20; n++) {
        const p = F.localToWorld(x + ((a - x) * n) / 20, 0, z + ((b - z) * n) / 20);
        assert.ok(onLuobozhou(p.x, p.z));
      }
    }
  }
  for (const [x, z] of [
    [61, -35.5],
    [87, 3],
    [43, -62],
    [100, -65],
  ]) {
    const p = F.localToWorld(x, 0, z);
    assert.ok(!onLuobozhou(p.x, p.z));
  }
});
test('实船下客点、主栈桥末端和泊位支桥显示登岛码头，泊位之间仍属江面', () => {
  for (const [x, z] of [[-10.4, 129.8], [-4, 141.5], [8.5, 137.5], [1.4, 123.8], [15.2, 132.2]]) {
    const p = F.localToWorld(x, F.ZONES.pier.deckY, z);
    assert.ok(onLuobozhou(p.x, p.z), `码头被识别为江面 ${x},${z}`);
    assert.equal(islandSpot(p), '登岛码头');
  }
  for (const [x, z] of [[-16, 130], [-10.4, 122], [-4, 143], [6, 130], [15, 127]]) {
    const p = F.localToWorld(x, F.WATER_LOCAL_Y, z);
    assert.ok(!onLuobozhou(p.x, p.z), `泊位外被识别为码头 ${x},${z}`);
  }
});
test('试玩落点的区域名与 HUD 一致，未知入口回到码头', () => {
  for (const [key, name] of Object.entries({
    missing: '登岛码头',
    club: '紫荆舞池',
    jump: '西翼跳台',
    slide: '水滑道',
    moon: '月弯桥',
    pier: '登岛码头',
    street: '夜航里',
    dice: '听骰亭',
    pool: '八号球房',
    lounge: '落日主吧',
    sunbed: '登岛码头',
    gallery: '紫荆环廊',
    neon: '紫荆环廊',
    west: '紫荆环廊',
    quay: '沿江后台',
    beacon: '北岸',
    balloon: '北岬灯塔',
    swing: '江畔秋千',
    east: '东岸卡座',
    villas: '水屋栈桥',
    terrace: '03 · 落日天台',
    cave: '月落潭',
  })) {
    const { spawn } = islandPreviewEntry(new URLSearchParams({ islandStart: key }));
    assert.equal(islandSpot(spawn), name);
    if (['quay', 'swing', 'east', 'beacon', 'balloon'].includes(key)) assert.ok(onLuobozhou(spawn.x, spawn.z));
    if (key === 'neon') close(spawn.pitch, 0.53);
    else if (['dice', 'pool', 'lounge', 'sunbed'].includes(key)) {
      close(spawn.pitch, 0.535);
      close(islandPreviewEntry(new URLSearchParams({ islandStart: key, view: 'third' })).spawn.pitch, 0.255);
    } else if (key === 'west') close(spawn.pitch, 0.36);
    else if (key === 'beacon') close(spawn.pitch, -0.11);
    else if (key === 'balloon') close(spawn.pitch, -0.228);
    else assert.equal(spawn.pitch, undefined);
    if (key === 'beacon' || key === 'balloon') {
      const third = islandPreviewEntry(new URLSearchParams({ islandStart: key, view: 'third' }));
      assert.ok(third.spawn.pitch < 0);
      close(third.spawn.z, spawn.z);
    }
  }
});
test('北岬灯室旋转一周，双束同角下照，热气球升降时缆绳两端各自跟住绞盘与吊篮', () => {
  const part = createBeachCabanasAndStage();
  try {
    const root = part.group.getObjectByName('Zone5_KarstCliffCitadelAndHotAirBalloon');
    const get = (key) => {
      const o = root.getObjectByName(key);
      assert.ok(o, key);
      return o;
    };
    const stats = measureAsset(root);
    assert.equal(stats.lights, 0);
    assert.ok(stats.maxPartTris <= SEGMENTS.maxPartTris);
    const north = F.ZONES.northLighthouse;
    const sleeve = get('LighthouseCladding');
    const bag = get('BauhiniaEnvelope');
    for (const skin of [sleeve, bag]) {
      const { position, normal, uv } = skin.geometry.attributes;
      assert.ok(skin.material.isMeshToonMaterial && !skin.material.transparent && !skin.material.polygonOffset);
      for (const attr of [position, normal, uv]) {
        assert.equal(attr.count, position.count);
        assert.ok(attr.array.every(Number.isFinite));
      }
      // First and last meridians touch exactly; there is no overlap strip.
      const count = skin.geometry.parameters.points.length;
      for (let k = 0; k < count; k++) {
        const first = new THREE.Vector3().fromBufferAttribute(position, k);
        const last = new THREE.Vector3().fromBufferAttribute(position, position.count - count + k);
        close(first.distanceTo(last), 0);
      }
    }
    const body = bag.parent;
    const lines = [-5, 1].map((j) => get('BalloonMooring_' + j));
    const fixed = lines.map((line) => line.position.clone());
    const rotor = get('NorthBeaconRotor');
    const shafts = rotor.children.filter((m) => m.name === 'NorthBeaconRay');
    assert.equal(shafts.length, 2);
    assert.equal(part.obstacleBoxes.filter((b) => b.tag === 'rotunda_column').length, 12);
    const lamps = part.obstacleBoxes.filter((b) => b.tag === 'cliff_stair_pillar');
    assert.equal(lamps.length, 8);
    assert.ok(lamps.every((b) => b.yMin <= F.RESORT_SAND_Y && Math.abs(b.lx - north.cx) - b.halfW >= 3.89));
    part.setNightMix(1);
    part.setClayMode(true);
    assert.equal(shafts[0].material.visible, false);
    assert.equal(get('BalloonBurnerHaze').material.opacity, 0);
    part.setClayMode(false);
    assert.equal(shafts[0].material.visible, true);
    assert.ok(get('NorthBeaconHalo').material.opacity > 0);
    const tip = new THREE.Vector3(),
      anchor = new THREE.Vector3();
    let low = Infinity,
      high = -Infinity;
    for (let i = 0; i <= 64; i++) {
      const t = (i * Math.PI * 2) / (64 * north.sweepRate);
      part.update(0.016, t, 1);
      root.updateMatrixWorld(true);
      const rays = shafts.map((m) => new THREE.Vector3(0, 0, 1).transformDirection(m.matrixWorld));
      close(rays[0].y, -Math.sin(north.dip));
      close(rays[1].y, rays[0].y);
      close(rays[0].x, -rays[1].x);
      close(rays[0].z, -rays[1].z);
      close(rays[1].x, Math.sin(t * north.sweepRate) * Math.cos(north.dip));
      const swivel = tip.set(0, -3.69, 0).applyMatrix4(body.matrixWorld);
      high = Math.max(high, swivel.y);
      low = Math.min(low, swivel.y);
      lines.forEach((line, j) => {
        close(anchor.setFromMatrixPosition(line.matrixWorld).distanceTo(fixed[j]), 0);
        close(Math.hypot(anchor.x - north.cx, anchor.z - north.cz), north.railR);
        close(anchor.set(0, 1, 0).applyMatrix4(line.matrixWorld).distanceTo(swivel), 0);
        for (let k = 1; k <= 8; k++) {
          const u = k / 8;
          anchor.set(0, u, 1.32 * u * (1 - u)).applyMatrix4(line.matrixWorld);
          assert.ok(Math.hypot(anchor.x - north.cx, anchor.z - north.cz) > north.railR, '缆绳侵入步道');
        }
      });
    }
    assert.ok(high - low > 2.2);
    console.log(
      '  北岬网格',
      stats.meshes,
      '｜三角面',
      stats.tris,
      '｜单件最高',
      stats.maxPartTris,
      '｜实时光源',
      stats.lights
    );
  } finally {
    part.dispose();
  }
});

test('两区舞者的脚底、活动包围盒和落拍起跳，八张骰桌各有独立入口', () => {
  const effects = createClubStageEffects3D();
  try {
    const tables = effects.getDiceTableAnchors();
    assert.equal(tables.length, 8);
    assert.equal(new Set(tables.map((t) => t.id)).size, 8);
    assert.equal(effects.obstacleBoxes.filter((o) => o.tag === 'bar_dice_table').length, 8);
    for (const t of tables) {
      assert.ok(onLuobozhou(t.x, t.z));
      assert.equal(islandSpot(t), t.name);
      for (const other of tables) if (other !== t) assert.ok(Math.hypot(t.x - other.x, t.z - other.z) > 4.5);
    }
    const crowd = effects.group.getObjectByName('SavayaDancingClubCrowd');
    const bodies = crowd.children.filter((n) => n.geometry?.name?.startsWith('ClubDancerBody_'));
    assert.equal(
      bodies.reduce((n, m) => n + m.count, 0),
      24
    );
    const pos = new THREE.Vector3(),
      matrix = new THREE.Matrix4();
    for (const drop of [true, false]) {
      effects.update(1 / 60, 5.4, 1, { isDropping: drop, beatPhase: 0.5, kickPulse: 1, hype: 64 });
      let floorCount = 0;
      for (const m of crowd.children) {
        assert.ok(m.isInstancedMesh && m.userData.obstacle === false);
        for (let i = 0; i < m.count; i++) {
          m.getMatrixAt(i, matrix);
          pos.setFromMatrixPosition(matrix);
          assert.ok(matrix.elements.every(Number.isFinite) && m.boundingSphere.containsPoint(pos));
          if (bodies.includes(m) && pos.z < 0) {
            floorCount++;
            assert.ok(Math.hypot(pos.x - BOWL.x, pos.z - BOWL.z) < BOWL.inner);
            const h = pos.y - BOWL.floor;
            assert.ok(drop ? h > 0.25 && h < 0.35 : h >= 0 && h < 0.115);
          }
        }
      }
      assert.equal(floorCount, 18);
    }
  } finally {
    effects.dispose();
  }
});

test('岛内紫荆灯架保留种植穴碰撞，灯冠高于通道，折面与灯纹同步', () => {
  const mats = createLuobozhouBarMaterials();
  try {
    for (const spec of [
      { count: 4, spread: 2.1, baseHeight: 9.0, seed: 2 },
      { count: 2, spread: 0.72, baseHeight: 9.8, seed: 201 },
    ]) {
      const opts = { ...spec, mats, withUndergrowth: false, withBoulders: false };
      const { group, obstacleCircles } = createBauhiniaLights(opts);
      const pier = createPalmGroveCluster(opts);
      assert.deepEqual(obstacleCircles, pier.obstacleCircles);
      assert.equal(obstacleCircles.length, spec.count);
      assert.ok(pier.group.getObjectByName('PalmFrondsMerged'));
      assert.equal(group.getObjectByName('PalmFrondsMerged'), undefined);
      const frame = group.getObjectByName('BauhiniaFrame');
      assert.equal(frame.userData.obstacle, true);
      const crown = group.getObjectByName('BauhiniaPetals');
      assert.equal(crown.material, mats.club.bloom);
      assert.equal(crown.userData.obstacle, false);
      crown.geometry.computeBoundingBox();
      assert.ok(crown.geometry.boundingBox.min.y >= 4.7);
      const { position, uv } = crown.geometry.attributes;
      assert.equal(uv.count, position.count);
      assert.ok(uv.array.every(Number.isFinite));
      const sides = new Set();
      for (let k = 0; k < uv.count; k++) sides.add(uv.getY(k));
      assert.deepEqual(sides, new Set([-1, 0, 1]));
      for (const { lx, lz } of obstacleCircles) {
        // Probe the posts horizontally from each original collider centreline.
        const start = new THREE.Vector3(lx - 0.37, 1.45, lz);
        const ray = new THREE.Raycaster(start, new THREE.Vector3(1, 0, 0), 0, 0.37);
        assert.ok(ray.intersectObject(frame, false).length);
      }
      group.traverse((n) => n.geometry?.dispose());
    }
  } finally {
    mats.dispose();
  }
});

test('对岸椰叶的近景实例与逐片建模位置相同，隐藏与恢复都保留树干的碰撞', () => {
  const root = new THREE.Group(),
    mats = createLuobozhouBarMaterials(),
    leaves = [];
  root.position.set(572, -2.2, -1540);
  root.rotation.y = 0.245;
  for (let k = 0; k < 4; k++) {
    const palm = createCoconutPalm({ mats, seed: k + 3 });
    palm.group.position.set(k * 3, 0, 11);
    palm.crownGroup.rotation.z = 0.03 * (k - 1);
    root.add(palm.group);
    leaves.push(palm.group.getObjectByName('PalmFrondsMerged'));
  }
  root.updateMatrixWorld(true);
  const batch = createPalmBatches(root, leaves);
  const hidden = leaves.at(-1);
  hidden.visible = false;
  try {
    root.updateMatrixWorld(true);
    batch.apply();
    const inst = root.children.find((n) => n.name.startsWith('Grove_PalmFrondsMerged'));
    assert.ok(inst?.visible && inst.count === 48 && leaves.every((n) => !n.visible));
    assert.equal(root.getObjectByName('PalmTrunkLower').userData.obstacle, true);
    const m = new THREE.Matrix4(),
      a = new THREE.Vector3(),
      b = new THREE.Vector3();
    for (let k = 0; k < inst.count; k++) {
      inst.getMatrixAt(k, m);
      const original = leaves[Math.floor(k / 16)];
      const g = inst.geometry;
      const len = g.index.count;
      for (let j = 0; j < len; j += 5) {
        a.fromBufferAttribute(g.attributes.position, g.index.getX(j))
          .applyMatrix4(m)
          .applyMatrix4(inst.matrixWorld);
        b.fromBufferAttribute(original.geometry.attributes.position, (k % 16) * len + j).applyMatrix4(
          original.matrixWorld
        );
        assert.ok(a.distanceTo(b) < 1e-4);
      }
    }
    batch.restore();
    assert.ok(!inst.visible && leaves.slice(0, 3).every((n) => n.visible) && !hidden.visible);
  } finally {
    batch.dispose();
    mats.dispose();
  }
});

console.log(`萝卜洲几何检查通过 ${checks} 组`);
if (process.argv.includes('--play')) {
  const { walkIsland } = await import('./lib/walkIsland.mjs');
  await walkIsland();
}

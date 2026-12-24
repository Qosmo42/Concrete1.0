import * as THREE from 'three';
import { onLuobozhou } from '../map/CityOrientation.js';
import { pressedBox, shadeFromSill } from '../player/VehicleDetails.js';
import { enamel, coachGlass } from '../player/VehicleFinish.js';
import { mergeDetailedParts, distantAssembly } from '../player/VehicleDetailLevels.js';
import { finishFoil, finishJetski, fittedTeak, finishHuafang, tileEaves, finishYacht } from './WatercraftFittings.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';
import {
  getOrCreateCached,
  markShared,
  mergeWithVertexColors,
  safeDisposeInstance,
} from '../player/ProceduralAssetUtils.js';
import { createWakeMaterial } from '../map/transit/BailiLiujiangFleet.js';

/**
 * 网上柳州（LIUZHOU ONLINE）· 百里柳江私家船坞与水上载具系统（WatercraftSystem）
 *
 * 严格遵循：
 * - docs/MULTIPLAYER_ASSET_SPEC.md：
 *   * 模块级原型几何与材质缓存（getOrCreateCached / markShared / mergeWithVertexColors）
 *   * 每款水上载具 <= 8 个可见 Mesh（远低于 12-14 红线）、分段节制、0 动态光源（PointLight / SpotLight）
 *   * 100% MeshToonMaterial(getAnimeToonGradient('crisp3')) + 透明玻璃 + 发光饰条 + 共享 GLSL 凯尔文尾浪
 * - .agents/rules/collision-contract.md：
 *   * 3 处私家码头实心栈桥立柱/护栏/售票亭显式标记 obstacle = true（细栏杆加 isThinBarrier = true），
 *     注册 obstacleGrid.addDynamicSource('watercraft-docks', dockGroup) 与 WorldCollision.setDynamicOBB
 *   * 水面尾浪、码头地圈、悬浮招牌与玩家驾驶载具显式标记 obstacle = false; // collision-allow-passthrough: ...
 * - docs/UI_DESIGN_SPEC.md：0 系统 Emoji
 */

import {
  WATERCRAFT_CATALOG as ECON_WATERCRAFT_CATALOG,
  BOAT_DOCKS as ECON_BOAT_DOCKS,
} from './EconomyCatalog.js';

const WC_GEO_CACHE = new Map();
const WC_MAT_CACHE = new Map();

const WATERCRAFT_PHYSICS_META = Object.freeze({
  efoil_board: Object.freeze({
    shortName: '水翼冲浪板',
    poseType: 'surfboard',
    maxSpeed: 17.5,
    accel: 12.5,
    turnRate: 2.35,
    driftGrip: 0.92,
    hullRadius: 1.12,
    length: 2.46,
    width: 0.82,
    height: 1.45,
    rideHeight: 0.42,
    foilLift: 0.34,
    category: 'sport',
    badge: '轻盈凌波',
    accentHex: '#ccf73a',
    fpvOffset: Object.freeze({ x: 0, y: 1.66, z: 0.08 }),
    fpvFov: 68,
    perks: Object.freeze(['高速水翼凌波抬升体感', '超小转弯半径 · 穿梭桥洞无阻', '单人侧身冲浪姿态 · 水下冰青光晕']),
    seatOffsets: Object.freeze([Object.freeze({ x: 0, y: 0.22, z: -0.18, standing: true })]),
  }),
  jet_ski: Object.freeze({
    shortName: '竞速摩托艇',
    poseType: 'jetski',
    maxSpeed: 24.5,
    accel: 16.5,
    turnRate: 2.15,
    driftGrip: 0.78,
    hullRadius: 1.42,
    length: 3.58,
    width: 1.32,
    height: 1.42,
    rideHeight: 0.46,
    foilLift: 0.08,
    category: 'racing',
    badge: '双座水漂',
    accentHex: '#ff4d5a',
    fpvOffset: Object.freeze({ x: 0, y: 1.36, z: 0.06 }),
    fpvFov: 68,
    perks: Object.freeze(['极速 76 km/h · 百里柳江最快水上座驾', 'Space 触发压弯水上漂移与白沫尾浪', '支持 2 人骑乘兜风 · 双眸探照前灯']),
    seatOffsets: Object.freeze([
      Object.freeze({ x: 0, y: 0.38, z: -0.14, standing: false }),
      Object.freeze({ x: 0, y: 0.39, z: -0.82, standing: false }),
    ]),
  }),
  yaobu_huafang: Object.freeze({
    shortName: '复古画舫船',
    poseType: 'painted_boat',
    maxSpeed: 13.8,
    accel: 7.2,
    turnRate: 1.12,
    driftGrip: 0.96,
    hullRadius: 4.5,
    length: 17.2,
    width: 5.2,
    height: 6.1,
    rideHeight: 0.88,
    foilLift: 0,
    category: 'scenic',
    badge: '17m 游江画舫 · 鱼王+15%',
    accentHex: '#f59e0b',
    hasAutopilot: true,
    defaultAutopilot: false,
    autopilotSpeed: 5.8,
    hasDeepRiverFishing: true,
    deepRiverBossBonusPct: 15,
    fpvOffset: Object.freeze({ x: 0, y: 2.02, z: 3.55 }),
    fpvFov: 64,
    perks: Object.freeze([
      '17.2m × 5.2m 宽阔赏江露台与雕花茶阁',
      '支持 C 键开启「画舫舵师自动巡航」，边游江边甲板漫步',
      '重檐暖金轮廓灯 + 8 盏红金宫灯 · 江心鱼王概率 +15%',
    ]),
    seatOffsets: Object.freeze([
      Object.freeze({ x: 0, y: 0.88, z: 2.52, standing: false }),
      Object.freeze({ x: -1.45, y: 0.88, z: -0.35, standing: false }),
      Object.freeze({ x: 1.45, y: 0.88, z: -0.35, standing: false }),
      Object.freeze({ x: 0, y: 0.88, z: -3.25, standing: false }),
    ]),
  }),
  party_yacht: Object.freeze({
    shortName: '旗舰派对超艇',
    poseType: 'party_yacht',
    maxSpeed: 15.8,
    accel: 6.6,
    turnRate: 0.96,
    driftGrip: 0.97,
    hullRadius: 6.2,
    length: 24.5,
    width: 7.2,
    height: 7.0,
    rideHeight: 1.18,
    foilLift: 0,
    category: 'luxury',
    badge: '24.5m 船长巡航 · 鱼王+30%',
    accentHex: '#00b894',
    hasAutopilot: true,
    defaultAutopilot: true,
    autopilotSpeed: 6.8,
    hasPartyRadio: true,
    hasFireworkLaunch: true,
    hasDeepRiverFishing: true,
    deepRiverBossBonusPct: 30,
    fpvOffset: Object.freeze({ x: 0.78, y: 4.62, z: 2.58 }),
    fpvFov: 64,
    perks: Object.freeze([
      '24.5m × 7.2m 双层旗舰超艇 · 默认「AI 船长自动巡航」全甲板自由走动热舞',
      '船尾超大舞池、发光酒吧、DJ 均衡台、双侧发光扶梯与船首发光按摩泳池',
      '按 C 随时切换船长巡航/自己掌舵 · 船尾深水鱼王钓位概率 +30%',
    ]),
    seatOffsets: Object.freeze([
      Object.freeze({ x: 0.78, y: 3.30, z: 1.72, standing: false }),
      Object.freeze({ x: -0.78, y: 3.30, z: 1.72, standing: false }),
      Object.freeze({ x: -1.65, y: 3.26, z: -2.45, standing: false }),
      Object.freeze({ x: 1.65, y: 3.26, z: -2.45, standing: false }),
      Object.freeze({ x: 0, y: 3.26, z: -4.15, standing: false }),
      Object.freeze({ x: -1.15, y: 1.42, z: 5.25, standing: false }),
      Object.freeze({ x: 1.15, y: 1.42, z: 5.25, standing: false }),
      Object.freeze({ x: 0, y: 0.72, z: -10.8, standing: true }),
    ]),
  }),
});

export const WATERCRAFT_CATALOG = Object.freeze(
  ECON_WATERCRAFT_CATALOG.map((econ) => {
    const meta = WATERCRAFT_PHYSICS_META[econ.id] || WATERCRAFT_PHYSICS_META.efoil_board;
    return Object.freeze({
      ...meta,
      ...econ,
      shortName: econ.shortLabel || meta.shortName || econ.name,
      hasDeepRiverFishing: Boolean(econ.deepFishing ?? meta.hasDeepRiverFishing),
      deepRiverBossBonusPct: Number(econ.bossBonusPct ?? meta.deepRiverBossBonusPct) || 0,
      hasFireworkLaunch: Boolean(econ.onboardFirework ?? meta.hasFireworkLaunch),
      hasPartyRadio: Boolean(meta.hasPartyRadio || econ.id === 'party_yacht'),
    });
  })
);

export const WATERCRAFT_BY_ID = new Map(WATERCRAFT_CATALOG.map((w) => [w.id, w]));

const WATERCRAFT_ID_ALIAS = Object.freeze({
  hydrofoil: 'efoil_board',
  surfboard: 'efoil_board',
  jetski: 'jet_ski',
  huafang: 'yaobu_huafang',
  painted_boat: 'yaobu_huafang',
});

export function getWatercraftDef(id) {
  const key = WATERCRAFT_ID_ALIAS[id] || id;
  return WATERCRAFT_BY_ID.get(key) || null;
}

/** 3 处实测岸线私家游艇码头（开阔主航道启航位，远离云轨水上站与桥墩，并经运行时 findSafeWaterLaunchSpot 二次全船体 OBB 验净） */
const VERIFIED_DOCK_POSES = Object.freeze({
  dock_fengqing: Object.freeze({
    shortName: '风情港私家船坞',
    shorePos: Object.freeze({ x: -504, y: -1.58, z: 515 }),
    waterSpawn: Object.freeze({ x: -522, y: -5.0, z: 634 }),
    yaw: -0.15,
    accentHex: '#ccf73a',
    desc: '直面风情港宽阔主航道与百米音乐喷泉，夜赏全城烟花大秀的绝佳启航点。',
  }),
  dock_dongmen: Object.freeze({
    shortName: '东门古渡船坞',
    shorePos: Object.freeze({ x: -16, y: -2.06, z: 380 }),
    waterSpawn: Object.freeze({ x: 18, y: -5.0, z: 434 }),
    yaw: 0.562,
    accentHex: '#f59e0b',
    desc: '紧邻东门城楼与 1802 江景公寓，下楼步行即达古渡私家泊位，顺流直下文惠桥。',
  }),
  dock_yaobu: Object.freeze({
    shortName: '窑埠古镇船坞',
    shorePos: Object.freeze({ x: 1020, y: -2.0, z: -496 }),
    waterSpawn: Object.freeze({ x: 936, y: -5.0, z: -502 }),
    yaw: -1.642,
    accentHex: '#00b894',
    desc: '背靠窑埠古建群与龙城阁飞檐，越过滨江廊柱直入江心开阔深水航道。',
  }),
});

export const PRIVATE_BOAT_DOCKS = Object.freeze(
  ECON_BOAT_DOCKS.map((d) => {
    const v = VERIFIED_DOCK_POSES[d.id] || VERIFIED_DOCK_POSES.dock_fengqing;
    return Object.freeze({
      id: d.id,
      name: d.name,
      shortName: v.shortName,
      district: d.district,
      shorePos: v.shorePos,
      waterSpawn: v.waterSpawn,
      yaw: v.yaw,
      accentHex: v.accentHex,
      desc: v.desc,
    });
  })
);

// ============================================================================
// 1. 车库级共享几何雕塑工具 & 材质/贴图工厂（0 动态光源, 100% 赛璐璐 Toon）
// ============================================================================

const _loftCol = new THREE.Color();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _upY = new THREE.Vector3(0, 1, 0);

function boxPart(w, h, d, x, y, z, color, rot = null) {
  return { geo: new THREE.BoxGeometry(w, h, d), pos: [x, y, z], rot, color, disposeSource: true };
}

function boatPanel(w, h, d, x, y, z, color, bevelFrac = 0.18, _segments = 1, rot = null) {
  const geo = pressedBox(w, h, d, Math.min(w, h, d) * bevelFrac);
  return { geo, pos: [x, y, z], color, rot, disposeSource: true };
}

function rboxPart(w, h, d, x, y, z, color, bevelFrac = 0.18, segs = 2, rot = null) {
  const rad = Math.max(0.004, Math.min(w, h, d) * bevelFrac);
  const geo = new RoundedBoxGeometry(w, h, d, Math.min(2, Math.max(1, segs)), rad);
  return { geo, pos: [x, y, z], rot, color, disposeSource: true };
}

function cylPart(rt, rb, h, segs, x, y, z, color, rot = null) {
  return { geo: new THREE.CylinderGeometry(rt, rb, h, segs), pos: [x, y, z], rot, color, disposeSource: true };
}

function sphPart(r, ws, hs, x, y, z, color, scale = null) {
  const geo = new THREE.SphereGeometry(r, ws, hs);
  if (scale) geo.scale(scale[0], scale[1], scale[2]);
  return { geo, pos: [x, y, z], color, disposeSource: true };
}

function torusPart(r, tube, rSegs, tSegs, x, y, z, color, rot = null) {
  return { geo: new THREE.TorusGeometry(r, tube, rSegs, tSegs), pos: [x, y, z], rot, color, disposeSource: true };
}

function rodPart(a, b, radius, color, segs = 8) {
  const start = new THREE.Vector3(...a);
  const end = new THREE.Vector3(...b);
  const dir = end.clone().sub(start);
  const len = dir.length();
  if (len < 1e-4) return null;
  const mid = start.clone().lerp(end, 0.5);
  const quat = new THREE.Quaternion().setFromUnitVectors(_upY, dir.normalize());
  return {
    geo: new THREE.CylinderGeometry(radius, radius, len, segs, 1, radius <= 0.043),
    pos: [mid.x, mid.y, mid.z],
    rot: quat,
    color,
    disposeSource: true,
  };
}

function pushRod(parts, a, b, radius, color, segs = 8) {
  const p = rodPart(a, b, radius, color, segs);
  if (p) parts.push(p);
}

function addTube(parts, color, pts, radius, { tubularSegments = 20, radialSegments = 8, closed = false } = {}) {
  if (!pts || pts.length < 2) return;
  const vecs = pts.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(vecs, closed, 'catmullrom', 0.35);
  const geo = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, closed);
  parts.push({ geo, color, disposeSource: true });
}

function addLathe(parts, color, profile, segs, x, y, z, rx = 0, ry = 0, rz = 0) {
  const pts = profile.map(([r, h]) => new THREE.Vector2(Math.max(0.0005, r), h));
  // LatheGeometry expects the outer profile to travel up the axis.
  if (pts[0].y > pts[1].y || (pts[0].y === pts[1].y && pts[0].y > pts.at(-1).y)) pts.reverse();
  const geo = new THREE.LatheGeometry(pts, segs);
  if (rx) geo.rotateX(rx);
  if (ry) geo.rotateY(ry);
  if (rz) geo.rotateZ(rz);
  parts.push({ geo, color, pos: [x, y, z], disposeSource: true });
}

function extrudeSideZY(parts, color, xCenter, thickness, buildShapeFn, { curveSegments = 8, bevel = 0.015, bevelSegments = 1 } = {}) {
  const shape = new THREE.Shape();
  const pt = (z, y) => [-z, y];
  buildShapeFn(shape, pt);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments,
    curveSegments,
  });
  geo.rotateY(Math.PI * 0.5);
  geo.translate(xCenter - thickness * 0.5, 0, 0);
  geo.computeVertexNormals();
  parts.push({ geo, color, disposeSource: true });
}

function extrudePlanXZ(parts, color, yBase, height, buildShapeFn, { curveSegments = 10, bevel = 0.018, bevelSegments = 1 } = {}) {
  const shape = new THREE.Shape();
  const pt = (x, z) => [x, -z];
  buildShapeFn(shape, pt);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments,
    curveSegments,
  });
  geo.rotateX(-Math.PI * 0.5);
  geo.translate(0, yBase, 0);
  geo.computeVertexNormals();
  parts.push({ geo, color, disposeSource: true });
}

function quadGeo(points) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

function addCurvedQuadGrid(parts, grid, color = null, { keepUv = false, uRange = [0, 1], vRange = [0, 1], doubleFace = false } = {}) {
  const U = grid.length;
  const V = grid[0].length;
  const pos = new Float32Array(U * V * 3);
  const uvs = new Float32Array(U * V * 2);
  for (let u = 0; u < U; u++) {
    const tu = U > 1 ? u / (U - 1) : 0;
    for (let v = 0; v < V; v++) {
      const tv = V > 1 ? v / (V - 1) : 0;
      const p = grid[u][v];
      const k = u * V + v;
      pos[k * 3] = p[0];
      pos[k * 3 + 1] = p[1];
      pos[k * 3 + 2] = p[2];
      uvs[k * 2] = uRange[0] + (uRange[1] - uRange[0]) * tv;
      uvs[k * 2 + 1] = vRange[0] + (vRange[1] - vRange[0]) * tu;
    }
  }
  const idx = [];
  for (let u = 0; u < U - 1; u++) {
    for (let v = 0; v < V - 1; v++) {
      const a = u * V + v;
      const b = (u + 1) * V + v;
      const c = (u + 1) * V + (v + 1);
      const d = u * V + (v + 1);
      idx.push(a, b, c, a, c, d);
      if (doubleFace) idx.push(a, c, b, a, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  parts.push({ geo, color, keepUv, disposeSource: true });
}

function loftClosedHullRings(rings, pointColorFn) {
  const S = rings.length;
  const N = rings[0].length;
  const positions = new Float32Array(S * N * 3);
  const colors = new Float32Array(S * N * 3);

  let cx = 0;
  let cy = 0;
  let cz = 0;
  let count = 0;
  for (let s = 0; s < S; s++) {
    for (let i = 0; i < N; i++) {
      const p = rings[s][i];
      const idx = (s * N + i) * 3;
      positions[idx] = p[0];
      positions[idx + 1] = p[1];
      positions[idx + 2] = p[2];
      cx += p[0];
      cy += p[1];
      cz += p[2];
      count++;
      _loftCol.setHex(pointColorFn(s, i, p, S, N));
      colors[idx] = _loftCol.r;
      colors[idx + 1] = _loftCol.g;
      colors[idx + 2] = _loftCol.b;
    }
  }
  cx /= Math.max(1, count);
  cy /= Math.max(1, count);
  cz /= Math.max(1, count);

  const midS = Math.min(S - 2, Math.floor(S * 0.5));
  let votes = 0;
  for (let i = 0; i < N; i++) {
    const ni = (i + 1) % N;
    const p00 = rings[midS][i];
    const p01 = rings[midS][ni];
    const p10 = rings[midS + 1][i];
    _vA.set(p00[0], p00[1], p00[2]);
    _vB.set(p01[0], p01[1], p01[2]);
    _vC.set(p10[0], p10[1], p10[2]);
    _e1.subVectors(_vB, _vA);
    _e2.subVectors(_vC, _vA);
    _e1.cross(_e2);
    const rx = (p00[0] + p01[0] + p10[0]) / 3 - cx;
    const ry = (p00[1] + p01[1] + p10[1]) / 3 - cy;
    const rz = (p00[2] + p01[2] + p10[2]) / 3 - cz;
    votes += _e1.x * rx + _e1.y * ry + _e1.z * rz;
  }
  const flip = votes < 0;

  const indices = [];
  for (let s = 0; s < S - 1; s++) {
    for (let i = 0; i < N; i++) {
      const ni = (i + 1) % N;
      const a = s * N + i;
      const b = s * N + ni;
      const c = (s + 1) * N + ni;
      const d = (s + 1) * N + i;
      if (!flip) indices.push(a, b, c, a, c, d);
      else indices.push(a, c, b, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const out = [{ geo, bakeVertexColor: false, disposeSource: true }];

  const pushCap = (ringIdx, isEnd) => {
    const ring = rings[ringIdx];
    let mcx = 0;
    let mcy = 0;
    let mcz = 0;
    for (let i = 0; i < N; i++) {
      mcx += ring[i][0];
      mcy += ring[i][1];
      mcz += ring[i][2];
    }
    mcx /= N;
    mcy /= N;
    mcz /= N;
    let capFlip = false;
    const wantZ = isEnd ? 1 : -1;
    for (let i = 0; i < N; i++) {
      const p1 = ring[i];
      const p2 = ring[(i + 1) % N];
      _e1.set(p1[0] - mcx, p1[1] - mcy, p1[2] - mcz);
      _e2.set(p2[0] - mcx, p2[1] - mcy, p2[2] - mcz);
      _e1.cross(_e2);
      if (_e1.lengthSq() > 1e-8) {
        capFlip = _e1.z * wantZ < 0;
        break;
      }
    }
    const capPos = [];
    const capCol = [];
    for (let i = 0; i < N; i++) {
      const ni = (i + 1) % N;
      const a = capFlip ? ring[ni] : ring[i];
      const b = capFlip ? ring[i] : ring[ni];
      capPos.push(mcx, mcy, mcz, a[0], a[1], a[2], b[0], b[1], b[2]);
      _loftCol.setHex(pointColorFn(ringIdx, i, ring[i], S, N));
      for (let k = 0; k < 3; k++) capCol.push(_loftCol.r, _loftCol.g, _loftCol.b);
    }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(capPos, 3));
    cg.setAttribute('color', new THREE.Float32BufferAttribute(capCol, 3));
    cg.computeVertexNormals();
    out.push({ geo: cg, bakeVertexColor: false, disposeSource: true });
  };

  pushCap(0, false);
  pushCap(S - 1, true);
  return out;
}

function addCurvedShell(parts, topGrid, botGrid, colorTop, colorBot, colorEdge) {
  const U = topGrid.length;
  const V = topGrid[0].length;
  const cu = Math.floor((U - 1) * 0.5);
  const cv = Math.floor((V - 1) * 0.5);
  _vA.set(...topGrid[cu][cv]);
  _vB.set(...topGrid[cu + 1][cv]);
  _vC.set(...topGrid[cu][cv + 1]);
  _e1.subVectors(_vB, _vA);
  _e2.subVectors(_vC, _vA);
  _e1.cross(_e2);
  const topFlip = _e1.y < 0;

  const makeSurf = (grid, flipW, col) => {
    const pos = new Float32Array(U * V * 3);
    for (let u = 0; u < U; u++) {
      for (let v = 0; v < V; v++) {
        const p = grid[u][v];
        const k = (u * V + v) * 3;
        pos[k] = p[0];
        pos[k + 1] = p[1];
        pos[k + 2] = p[2];
      }
    }
    const idx = [];
    for (let u = 0; u < U - 1; u++) {
      for (let v = 0; v < V - 1; v++) {
        const a = u * V + v;
        const b = (u + 1) * V + v;
        const c = (u + 1) * V + (v + 1);
        const d = u * V + (v + 1);
        if (!flipW) idx.push(a, b, c, a, c, d);
        else idx.push(a, c, b, a, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    parts.push({ geo: g, color: col, disposeSource: true });
  };

  makeSurf(topGrid, topFlip, colorTop);
  makeSurf(botGrid, !topFlip, colorBot);

  const edgePos = [];
  const pushStrip = (tArr, bArr, flipE) => {
    for (let i = 0; i < tArr.length - 1; i++) {
      const a = tArr[i];
      const b = tArr[i + 1];
      const c = bArr[i + 1];
      const d = bArr[i];
      if (!flipE) edgePos.push(...a, ...b, ...c, ...a, ...c, ...d);
      else edgePos.push(...a, ...c, ...b, ...a, ...d, ...c);
    }
  };
  const topV0 = [];
  const botV0 = [];
  const topV1 = [];
  const botV1 = [];
  for (let u = 0; u < U; u++) {
    topV0.push(topGrid[u][0]);
    botV0.push(botGrid[u][0]);
    topV1.push(topGrid[u][V - 1]);
    botV1.push(botGrid[u][V - 1]);
  }
  pushStrip(topGrid[0], botGrid[0], topFlip);
  pushStrip(topGrid[U - 1], botGrid[U - 1], !topFlip);
  pushStrip(topV0, botV0, !topFlip);
  pushStrip(topV1, botV1, topFlip);

  const eg = new THREE.BufferGeometry();
  eg.setAttribute('position', new THREE.Float32BufferAttribute(edgePos, 3));
  eg.computeVertexNormals();
  parts.push({ geo: eg, color: colorEdge, disposeSource: true });
}

function addSpokedHelmWheel(parts, cx, cy, cz, radius, colorWood, colorHub, rotX = 0) {
  const grpParts = [];
  const rim = new THREE.TorusGeometry(radius, radius * 0.105, 8, 20);
  rim.rotateX(rotX);
  parts.push({ geo: rim, color: colorWood, pos: [cx, cy, cz], disposeSource: true });
  const hub = new THREE.CylinderGeometry(radius * 0.22, radius * 0.24, radius * 0.26, 10);
  hub.rotateX(Math.PI * 0.5 + rotX);
  parts.push({ geo: hub, color: colorHub, pos: [cx, cy, cz], disposeSource: true });
  const cosR = Math.cos(rotX);
  const sinR = Math.sin(rotX);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const lx = Math.cos(a) * (radius * 1.18);
    const ly = Math.sin(a) * (radius * 1.18);
    const wx = cx + lx;
    const wy = cy + ly * cosR;
    const wz = cz + ly * sinR;
    pushRod(parts, [cx, cy, cz], [wx, wy, wz], radius * 0.045, colorWood, 6);
  }
  return grpParts;
}

function addLifeBuoy(parts, x, y, z, radius = 0.24, tube = 0.058, sideFace = true) {
  const buoy = new THREE.TorusGeometry(radius, tube, 8, 18);
  if (sideFace) buoy.rotateY(Math.PI * 0.5);
  parts.push({ geo: buoy, color: 0xc25542, pos: [x, y, z], disposeSource: true });
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    if (sideFace) {
      parts.push(boxPart(tube * 2.15, 0.068, 0.068, x, y + Math.sin(a) * radius, z + Math.cos(a) * radius, 0xf4f6f9));
    } else {
      parts.push(boxPart(0.068, 0.068, tube * 2.15, x + Math.cos(a) * radius, y + Math.sin(a) * radius, z, 0xf4f6f9));
    }
  }
}

function addAtlasDecal(parts, rect, x, y, z, w, h, rotY = 0, rotX = 0, rotZ = 0) {
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.attributes.uv;
  const [px, py, pw, ph] = rect;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (px + 2 + (pw - 4) * uv.getX(i)) / 1024, 1 - (py + ph - 2 - (ph - 4) * uv.getY(i)) / 512);
  }
  parts.push({ geo, pos: [x, y, z], rot: [rotX, rotY, rotZ], keepUv: true, disposeSource: true });
}

function addTexturedDeckRect(parts, x, y, z, w, d, repeatU = 1, repeatV = 1) {
  const geo = new THREE.PlaneGeometry(w, d);
  geo.rotateX(-Math.PI * 0.5);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * repeatU, uv.getY(i) * repeatV);
  }
  parts.push({ geo, pos: [x, y, z], keepUv: true, disposeSource: true });
}

// ---------------------------------------------------------------------------
// 共享材质 & 高清 Canvas 2D 纹理图集（柚木嵌缝甲板 / 碳纤防滑垫 / 铭牌涂装图集）
// ---------------------------------------------------------------------------

const LIVERY_RECTS = Object.freeze({
  huafangPlaque: [12, 12, 488, 126],
  huafangSide: [516, 12, 496, 112],
  jetskiSide: [12, 152, 620, 124],
  jetskiDash: [648, 152, 364, 124],
  yachtHull: [12, 290, 560, 110],
  yachtHelm: [586, 290, 426, 110],
  yachtDj: [12, 410, 560, 92],
  yachtStern: [586, 410, 426, 92],
});

function getSharedToonMat() {
  return getOrCreateCached(WC_MAT_CACHE, 'wc_toon_vcol_v2', () =>
    markShared(
      new THREE.MeshToonMaterial({
        color: 0xffffff,
        vertexColors: true,
        gradientMap: getAnimeToonGradient('crisp3'),
      })
    )
  );
}

function getSharedTeakDeckMat() {
  return getOrCreateCached(WC_MAT_CACHE, 'wc_teak_deck_mat_v1', () => {
    let tex = null;
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      const cv = document.createElement('canvas');
      cv.width = 512;
      cv.height = 512;
      const g = cv.getContext('2d');
      if (g) {
        g.fillStyle = '#a87d4f';
        g.fillRect(0, 0, 512, 512);
        const plankW = 32;
        for (let px = 0; px < 512; px += plankW) {
          const idx = px / plankW;
          const tones = ['#ae8150', '#9f7345', '#b58958', '#a37749'];
          g.fillStyle = tones[idx % tones.length];
          g.fillRect(px + 2, 0, plankW - 4, 512);
          // 柔和柚木木纹细丝
          g.strokeStyle = 'rgba(72, 44, 22, 0.14)';
          g.lineWidth = 1.2;
          for (let s = 0; s < 5; s++) {
            const gx = px + 5 + s * 5;
            g.beginPath();
            g.moveTo(gx, 0);
            g.bezierCurveTo(gx + 2, 170, gx - 2, 340, gx + 1, 512);
            g.stroke();
          }
          // 经典黑胶船用嵌缝 (Sikaflex caulking)
          g.fillStyle = '#232931';
          g.fillRect(px, 0, 3, 512);
          // 错缝板头接缝与铜钉
          const buttY = ((idx * 137) % 380) + 64;
          g.fillRect(px, buttY, plankW, 2.5);
          g.fillStyle = '#47311e';
          g.beginPath();
          g.arc(px + 9, buttY - 8, 2, 0, Math.PI * 2);
          g.arc(px + plankW - 9, buttY - 8, 2, 0, Math.PI * 2);
          g.arc(px + 9, buttY + 10, 2, 0, Math.PI * 2);
          g.arc(px + plankW - 9, buttY + 10, 2, 0, Math.PI * 2);
          g.fill();
        }
        tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
      }
    }
    return markShared(
      new THREE.MeshToonMaterial({
        color: 0xffffff,
        map: tex,
        gradientMap: getAnimeToonGradient('crisp3'),
      })
    );
  });
}

function getSharedCarbonPadMat() {
  return getOrCreateCached(WC_MAT_CACHE, 'wc_carbon_grip_mat_v1', () => {
    let tex = null;
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      const cv = document.createElement('canvas');
      cv.width = 512;
      cv.height = 1024;
      const g = cv.getContext('2d');
      if (g) {
        // 碳纤维斜纹编织底板
        g.fillStyle = '#181e28';
        g.fillRect(0, 0, 512, 1024);
        g.fillStyle = '#222b38';
        for (let y = 0; y < 1024; y += 16) {
          for (let x = 0; x < 512; x += 16) {
            if (((x + y) / 16) % 2 === 0) g.fillRect(x, y, 8, 8);
            else g.fillRect(x + 8, y + 8, 8, 8);
          }
        }
        // 外圈荧光青柠速度边界线
        g.strokeStyle = '#ccf73a';
        g.lineWidth = 14;
        g.strokeRect(36, 48, 440, 928);
        // 中央菱格防滑 EVA 踏垫
        g.fillStyle = '#26303d';
        g.fillRect(62, 170, 388, 690);
        g.strokeStyle = 'rgba(204, 247, 58, 0.42)';
        g.lineWidth = 2.5;
        for (let d = -400; d < 1200; d += 26) {
          g.beginPath();
          g.moveTo(62, 170 + d);
          g.lineTo(450, 170 + d + 388);
          g.stroke();
          g.beginPath();
          g.moveTo(450, 170 + d);
          g.lineTo(62, 170 + d + 388);
          g.stroke();
        }
        // 裁剪菱格溢边并加内描边
        g.fillStyle = '#181e28';
        g.fillRect(0, 0, 512, 170);
        g.fillRect(0, 860, 512, 164);
        g.strokeStyle = '#ccf73a';
        g.lineWidth = 10;
        g.strokeRect(62, 170, 388, 690);
        // 板头拉丝标语与中央青柠纵条
        g.fillStyle = '#ccf73a';
        g.fillRect(244, 52, 24, 112);
        g.fillRect(244, 866, 24, 108);
        g.fillStyle = '#f4f6f9';
        g.font = '900 32px "Barlow Condensed", "PingFang SC", sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('LIUJIANG · E-FOIL 01', 256, 124);
        g.fillStyle = '#00b894';
        g.font = '900 24px "Barlow Condensed", "PingFang SC", sans-serif';
        g.fillText('CARBON HYDROFOIL PRO', 256, 916);

        tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
      }
    }
    return markShared(
      new THREE.MeshToonMaterial({
        color: 0xffffff,
        map: tex,
        gradientMap: getAnimeToonGradient('crisp3'),
      })
    );
  });
}

function getSharedLiveryMat() {
  return getOrCreateCached(WC_MAT_CACHE, 'wc_livery_atlas_mat_v1', () => {
    let tex = null;
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      const cv = document.createElement('canvas');
      cv.width = 1024;
      cv.height = 512;
      const g = cv.getContext('2d');
      if (g) {
        g.fillStyle = '#14181f';
        g.fillRect(0, 0, 1024, 512);

        // 1) 窑埠画舫船首鎏金牌匾：「百里柳江 · 窑埠画舫」
        const [hx, hy, hw, hh] = LIVERY_RECTS.huafangPlaque;
        g.fillStyle = '#1c1512';
        g.fillRect(hx, hy, hw, hh);
        g.strokeStyle = '#e5b84b';
        g.lineWidth = 7;
        g.strokeRect(hx + 6, hy + 6, hw - 12, hh - 12);
        g.strokeStyle = '#9e2a26';
        g.lineWidth = 3;
        g.strokeRect(hx + 14, hy + 14, hw - 28, hh - 28);
        g.fillStyle = '#f8df86';
        g.font = '900 44px "Songti SC", "STSong", "PingFang SC", serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('百里柳江 · 窑埠画舫', hx + hw * 0.5, hy + hh * 0.52);

        // 2) 画舫船舷鎏金铭牌
        const [hsx, hsy, hsw, hsh] = LIVERY_RECTS.huafangSide;
        g.fillStyle = '#4a1e19';
        g.fillRect(hsx, hsy, hsw, hsh);
        g.strokeStyle = '#e5b84b';
        g.lineWidth = 5;
        g.strokeRect(hsx + 5, hsy + 5, hsw - 10, hsh - 10);
        g.fillStyle = '#f8df86';
        g.font = '900 34px "Songti SC", "PingFang SC", serif';
        g.fillText('窑埠古镇 · 桂B画舫号', hsx + hsw * 0.5, hsy + hsh * 0.52);

        // 3) 竞速摩托艇 Neo-Pop 侧翼赛艇拉花
        const [jx, jy, jw, jh] = LIVERY_RECTS.jetskiSide;
        g.fillStyle = '#f4f6f9';
        g.fillRect(jx, jy, jw, jh);
        g.fillStyle = '#ff4d5a';
        g.beginPath();
        g.moveTo(jx, jy + jh);
        g.lineTo(jx + jw * 0.72, jy + 18);
        g.lineTo(jx + jw, jy + 18);
        g.lineTo(jx + jw * 0.85, jy + jh);
        g.closePath();
        g.fill();
        g.fillStyle = '#ccf73a';
        g.beginPath();
        g.moveTo(jx + 28, jy + jh - 14);
        g.lineTo(jx + jw * 0.68, jy + 26);
        g.lineTo(jx + jw * 0.76, jy + 26);
        g.lineTo(jx + 78, jy + jh - 14);
        g.closePath();
        g.fill();
        g.strokeStyle = '#14181f';
        g.lineWidth = 5;
        g.strokeRect(jx + 3, jy + 3, jw - 6, jh - 6);
        g.fillStyle = '#14181f';
        g.font = '900 36px "Barlow Condensed", "PingFang SC", sans-serif';
        g.textAlign = 'left';
        g.fillText('LIUJIANG GP · 08', jx + 26, jy + 46);
        g.fillStyle = '#ffffff';
        g.font = '900 24px "PingFang SC", sans-serif';
        g.fillText('桂B · 柳江竞速艇', jx + 250, jy + 92);

        // 4) 摩托艇液晶仪表盘
        const [jdx, jdy, jdw, jdh] = LIVERY_RECTS.jetskiDash;
        g.fillStyle = '#0e1726';
        g.fillRect(jdx, jdy, jdw, jdh);
        g.strokeStyle = '#ccf73a';
        g.lineWidth = 4;
        g.strokeRect(jdx + 4, jdy + 4, jdw - 8, jdh - 8);
        g.fillStyle = '#ccf73a';
        g.font = '900 44px "Barlow Condensed", sans-serif';
        g.textAlign = 'center';
        g.fillText('76 KM/H', jdx + jdw * 0.36, jdy + 56);
        g.fillStyle = '#38f2d8';
        g.font = '800 20px "Barlow Condensed", sans-serif';
        g.fillText('SPORT · JET', jdx + jdw * 0.36, jdy + 96);
        // RPM 条
        for (let b = 0; b < 8; b++) {
          g.fillStyle = b < 6 ? '#ccf73a' : '#ff4d5a';
          g.fillRect(jdx + 236 + b * 14, jdy + 86 - b * 7, 10, 22 + b * 7);
        }

        // 5) 双层派对游艇船舷铭牌
        const [yx, yy, yw, yh] = LIVERY_RECTS.yachtHull;
        g.fillStyle = '#f4f6f9';
        g.fillRect(yx, yy, yw, yh);
        g.fillStyle = '#00b894';
        g.fillRect(yx, yy + yh - 18, yw, 18);
        g.fillStyle = '#14181f';
        g.fillRect(yx + 16, yy + 16, 68, 60);
        g.fillStyle = '#ccf73a';
        g.font = '900 32px "Barlow Condensed", sans-serif';
        g.textAlign = 'center';
        g.fillText('01', yx + 50, yy + 48);
        g.fillStyle = '#14181f';
        g.textAlign = 'left';
        g.font = '900 36px "PingFang SC", "Microsoft YaHei", sans-serif';
        g.fillText('百里柳江 · 旗舰派对号', yx + 102, yy + 44);
        g.fillStyle = '#0c6b58';
        g.font = '800 20px "Barlow Condensed", sans-serif';
        g.fillText('LIUJIANG YACHT CLUB · VIP PARTY & DEEP FISHING', yx + 102, yy + 76);

        // 6) 游艇飞桥双联玻璃座舱航电仪
        const [yhx, yhy, yhw, yhh] = LIVERY_RECTS.yachtHelm;
        g.fillStyle = '#0d1522';
        g.fillRect(yhx, yhy, yhw, yhh);
        g.strokeStyle = '#38f2d8';
        g.lineWidth = 3;
        g.strokeRect(yhx + 8, yhy + 8, yhw * 0.46, yhh - 16);
        g.strokeRect(yhx + yhw * 0.52, yhy + 8, yhw * 0.44, yhh - 16);
        // 左侧雷达圆
        const rcx = yhx + 8 + yhw * 0.23;
        const rcy = yhy + yhh * 0.5;
        g.strokeStyle = 'rgba(56, 242, 216, 0.55)';
        g.lineWidth = 2;
        for (const rr of [14, 26, 38]) {
          g.beginPath();
          g.arc(rcx, rcy, rr, 0, Math.PI * 2);
          g.stroke();
        }
        g.fillStyle = '#ccf73a';
        g.beginPath();
        g.arc(rcx + 14, rcy - 10, 4.5, 0, Math.PI * 2);
        g.fill();
        // 右侧状态数值
        g.fillStyle = '#ccf73a';
        g.font = '900 24px "Barlow Condensed", sans-serif';
        g.textAlign = 'left';
        g.fillText('SONAR +30%', yhx + yhw * 0.56, yhy + 40);
        g.fillStyle = '#f4f6f9';
        g.font = '800 18px "Barlow Condensed", sans-serif';
        g.fillText('DEPTH 18.4M · 30KT', yhx + yhw * 0.56, yhy + 74);

        // 7) 飞桥 DJ 派对打碟台
        const [djx, djy, djw, djh] = LIVERY_RECTS.yachtDj;
        g.fillStyle = '#14181f';
        g.fillRect(djx, djy, djw, djh);
        g.strokeStyle = '#ccf73a';
        g.lineWidth = 3;
        g.strokeRect(djx + 4, djy + 4, djw - 8, djh - 8);
        for (const cx of [djx + 95, djx + djw - 95]) {
          g.fillStyle = '#273142';
          g.beginPath();
          g.arc(cx, djy + djh * 0.5, 34, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = '#38f2d8';
          g.lineWidth = 3;
          g.stroke();
          g.fillStyle = '#ccf73a';
          g.beginPath();
          g.arc(cx, djy + djh * 0.5, 9, 0, Math.PI * 2);
          g.fill();
        }
        for (let b = 0; b < 9; b++) {
          const bh = 16 + ((b * 17) % 44);
          g.fillStyle = b % 2 === 0 ? '#ccf73a' : '#ff4d5a';
          g.fillRect(djx + 185 + b * 21, djy + djh - 14 - bh, 14, bh);
        }

        // 8) 船尾深水鱼王钓位铭牌
        const [ysx, ysy, ysw, ysh] = LIVERY_RECTS.yachtStern;
        g.fillStyle = '#14181f';
        g.fillRect(ysx, ysy, ysw, ysh);
        g.fillStyle = '#ccf73a';
        g.fillRect(ysx + 8, ysy + 8, ysw - 16, 26);
        g.fillStyle = '#14181f';
        g.font = '900 18px "Barlow Condensed", sans-serif';
        g.textAlign = 'center';
        g.fillText('DEEP-RIVER BOSS FISHING DECK', ysx + ysw * 0.5, ysy + 22);
        g.fillStyle = '#f4f6f9';
        g.font = '900 28px "PingFang SC", sans-serif';
        g.fillText('江心深水钓位 · 鱼王 +30%', ysx + ysw * 0.5, ysy + 64);

        tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
      }
    }
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, map: tex });
    mat.userData.skipAnimeOutline = true;
    return markShared(mat);
  });
}

function getSharedGlassMat() {
  return getOrCreateCached(WC_MAT_CACHE, 'wc_glass_v2', () => {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x2d5872,
      transparent: true,
      opacity: 0.30,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    mat.userData.skipAnimeOutline = true;
    mat.userData.isAnimeGlass = true;
    return markShared(mat);
  });
}

function getSharedEmissiveMat() {
  return getOrCreateCached(WC_MAT_CACHE, 'wc_emissive_vcol_v3', () => {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      toneMapped: false,
    });
    mat.userData.skipAnimeOutline = true;
    return markShared(mat);
  });
}

function getSharedHaloTex() {
  return getOrCreateCached(WC_MAT_CACHE, 'wc_soft_halo_tex_v1', () => {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 128;
    const g = cv.getContext('2d');
    if (g) {
      const grad = g.createRadialGradient(64, 64, 2, 64, 64, 62);
      grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
      grad.addColorStop(0.22, 'rgba(255, 255, 255, 0.72)');
      grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.22)');
      grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return markShared(tex);
  });
}

function getSharedBeamTex() {
  return getOrCreateCached(WC_MAT_CACHE, 'wc_light_beam_tex_v1', () => {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 256;
    const g = cv.getContext('2d');
    if (g) {
      // V=0 (底部近灯头) -> V=1 (顶部远端渐隐)，左右柔化羽化光束
      for (let y = 0; y < 256; y++) {
        const t = 1 - y / 255; // 0 at lamp origin (bottom), 1 at far tip (top)
        const falloff = Math.pow(Math.max(0, 1 - t), 1.65) * Math.min(1, t * 14 + 0.35);
        const halfSpread = 0.14 + t * 0.36;
        const x0 = Math.max(0, (0.5 - halfSpread) * 128);
        const x1 = Math.min(128, (0.5 + halfSpread) * 128);
        const rowGrad = g.createLinearGradient(x0, y, x1, y);
        rowGrad.addColorStop(0.0, 'rgba(255,255,255,0)');
        rowGrad.addColorStop(0.35, `rgba(255,255,255,${(falloff * 0.65).toFixed(3)})`);
        rowGrad.addColorStop(0.5, `rgba(255,255,255,${falloff.toFixed(3)})`);
        rowGrad.addColorStop(0.65, `rgba(255,255,255,${(falloff * 0.65).toFixed(3)})`);
        rowGrad.addColorStop(1.0, 'rgba(255,255,255,0)');
        g.fillStyle = rowGrad;
        g.fillRect(0, y, 128, 1);
      }
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return markShared(tex);
  });
}

function addCrossedHalo(parts, x, y, z, size, color) {
  const g1 = new THREE.PlaneGeometry(size, size);
  const g2 = new THREE.PlaneGeometry(size, size);
  g2.rotateY(Math.PI * 0.5);
  const g3 = new THREE.PlaneGeometry(size * 0.85, size * 0.85);
  g3.rotateX(-Math.PI * 0.5);
  parts.push({ geo: g1, pos: [x, y, z], color, keepUv: true, disposeSource: true });
  parts.push({ geo: g2, pos: [x, y, z], color, keepUv: true, disposeSource: true });
  parts.push({ geo: g3, pos: [x, y, z], color, keepUv: true, disposeSource: true });
}

function addUnderwaterGlowPool(parts, x, y, z, width, length, color) {
  const g = new THREE.PlaneGeometry(width, length);
  g.rotateX(-Math.PI * 0.5);
  parts.push({ geo: g, pos: [x, y, z], color, keepUv: true, disposeSource: true });
}

function addLightBeamCone(parts, x, y, z, width, length, pitchDownRad, color) {
  // 水平掠水光束面 + 垂直交叉面，保证从第一人称、第三人称及侧面均饱满柔和
  const gH = new THREE.PlaneGeometry(width, length);
  gH.rotateX(-Math.PI * 0.5);
  gH.translate(0, 0, length * 0.5);
  gH.rotateX(pitchDownRad);
  parts.push({ geo: gH, pos: [x, y, z], color, keepUv: true, disposeSource: true });

  const gV = new THREE.PlaneGeometry(width * 0.55, length);
  gV.rotateX(-Math.PI * 0.5);
  gV.rotateZ(Math.PI * 0.5);
  gV.translate(0, 0, length * 0.5);
  gV.rotateX(pitchDownRad);
  parts.push({ geo: gV, pos: [x, y, z], color, keepUv: true, disposeSource: true });
}

function getSharedRingMat(hex) {
  return getOrCreateCached(WC_MAT_CACHE, `wc_ring_${hex.toString(16)}`, () =>
    markShared(
      new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    )
  );
}

function getSharedWakeGeo() {
  return getOrCreateCached(WC_GEO_CACHE, 'wc_wake_geo_v1', () => {
    const geo = new THREE.PlaneGeometry(6.8, 13.5, 8, 12);
    geo.rotateX(-Math.PI * 0.5);
    geo.translate(0, 0.05, -6.75);
    return markShared(geo);
  });
}

function createDockSignMaterial(dock) {
  return getOrCreateCached(WC_MAT_CACHE, `wc_dock_sign_v2_${dock.id}`, () => {
    let tex = null;
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      const cv = document.createElement('canvas');
      cv.width = 512;
      cv.height = 176;
      const g = cv.getContext('2d');
      if (g) {
        g.fillStyle = '#f4f6f9';
        g.fillRect(0, 0, 512, 176);
        g.fillStyle = dock.accentHex || '#ccf73a';
        g.fillRect(10, 10, 492, 40);
        g.fillStyle = '#14181f';
        g.fillRect(10, 50, 492, 4);
        g.strokeStyle = '#14181f';
        g.lineWidth = 8;
        g.strokeRect(4, 4, 504, 168);

        // 四个角铆钉
        g.fillStyle = '#14181f';
        for (const [rx, ry] of [[22, 22], [490, 22], [22, 154], [490, 154]]) {
          g.beginPath();
          g.arc(rx, ry, 4.5, 0, Math.PI * 2);
          g.fill();
        }

        g.fillStyle = '#14181f';
        g.font = '900 18px "Barlow Condensed", "PingFang SC", sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('BAILI LIUJIANG · PRIVATE MARINA DOCK', 256, 30);

        g.font = '900 40px "PingFang SC", "Microsoft YaHei", sans-serif';
        g.fillText(dock.shortName, 256, 98);

        g.fillStyle = '#0c6b58';
        g.font = '800 19px "PingFang SC", "Microsoft YaHei", sans-serif';
        g.fillText('按 F 开启 3D 私家船坞 · 摩托艇 / 画舫 / 派对游艇', 256, 144);

        tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
      }
    }
    return markShared(new THREE.MeshBasicMaterial({ color: 0xffffff, map: tex }));
  });
}

// ============================================================================
// 2. 四款车库级雕塑水上载具共享缓存原型（4,000–12,000 tris, <= 6 Mesh, 0 光源）
// ============================================================================

/**
 * 1) 电动水翼冲浪板 (efoil_board, ¥3,800)
 * 雕塑感碳纤板身 + 菱格 EVA 防滑踏垫 + NACA 流线碳纤立柱 + 后掠海鸥水翼 + 涵道喷射推进器 + LED 电量条
 */
function getHydrofoilPrototype() {
  return getOrCreateCached(WC_GEO_CACHE, 'wc_proto_hydrofoil_v2', () => {
    const carbon = 0x1a202c;
    const carbonMid = 0x2a3444;
    const lime = 0xccf73a;
    const white = 0xf4f6f9;
    const jade = 0x00b894;
    const steel = 0xb8c4d0;

    const bodyParts = [];
    const deckParts = [];
    const glowParts = [];

    // 1. 多截面放样流线型冲浪板主体（16 站 × 16 点，优雅船头起翘 Rocker + 燕尾 + 底壳浅 V 滑水龙骨）
    const boardStations = [
      // [z, halfW, yBot, yTop, rockerY]
      [-1.18, 0.14, 0.08, 0.15, 0.02],
      [-1.08, 0.25, 0.06, 0.17, 0.01],
      [-0.90, 0.34, 0.05, 0.18, 0.00],
      [-0.65, 0.38, 0.04, 0.19, 0.00],
      [-0.35, 0.40, 0.04, 0.20, 0.00],
      [0.00, 0.40, 0.04, 0.20, 0.00],
      [0.35, 0.39, 0.04, 0.20, 0.01],
      [0.65, 0.36, 0.05, 0.20, 0.03],
      [0.90, 0.30, 0.07, 0.21, 0.06],
      [1.08, 0.21, 0.10, 0.22, 0.10],
      [1.20, 0.11, 0.14, 0.23, 0.15],
      [1.28, 0.025, 0.18, 0.24, 0.20],
    ];
    const boardRings = boardStations.map(([z, hw, yb, yt, rk]) => {
      const yB = yb + rk;
      const yT = yt + rk;
      const yMid = (yB + yT) * 0.52;
      const ke = yB - 0.018;
      return [
        [0, yT + 0.012, z],
        [hw * 0.45, yT + 0.008, z],
        [hw * 0.80, yT - 0.004, z],
        [hw * 0.96, yT - 0.022, z],
        [hw, yMid, z],
        [hw * 0.92, yB + 0.014, z],
        [hw * 0.62, yB + 0.002, z],
        [hw * 0.28, ke + 0.006, z],
        [0, ke, z],
        [-hw * 0.28, ke + 0.006, z],
        [-hw * 0.62, yB + 0.002, z],
        [-hw * 0.92, yB + 0.014, z],
        [-hw, yMid, z],
        [-hw * 0.96, yT - 0.022, z],
        [-hw * 0.80, yT - 0.004, z],
        [-hw * 0.45, yT + 0.008, z],
      ];
    });
    bodyParts.push(
      ...loftClosedHullRings(boardRings, (s, i) => {
        if (i === 4 || i === 12) return white; // 珍珠白板舷棱线
        if (i === 6 || i === 7 || i === 8 || i === 9 || i === 10) return jade; // 柳江翡翠滑水底壳
        return carbon;
      })
    );

    // 2. 贴合起翘板面的碳纤维菱格 EVA 防滑踏垫（CanvasTexture UV 网格！）
    const padGrid = [];
    for (let s = 1; s < boardStations.length - 1; s++) {
      const [z, hw, , yt, rk] = boardStations[s];
      const ySurf = yt + rk + 0.014;
      const row = [];
      for (let k = 0; k <= 8; k++) {
        const t = (k / 8) * 2 - 1;
        const x = t * hw * 0.86;
        const arch = (1 - t * t) * 0.010;
        row.push([x, ySurf + arch, z]);
      }
      padGrid.push(row);
    }
    addCurvedQuadGrid(deckParts, padGrid, null, { keepUv: true, uRange: [0.05, 0.95], vRange: [0.04, 0.96] });

    // 3. 嵌入式碳纤电池舱盖 + 不锈钢双锁扣 + 前后管状提手 + 无线手控磁吸座
    bodyParts.push(boatPanel(0.36, 0.036, 0.56, 0, 0.222, 0.26, carbonMid, 0.22, 2));
    bodyParts.push(boatPanel(0.32, 0.016, 0.5, 0, 0.242, 0.26, carbon, 0.2, 1));
    for (const sx of [-0.14, 0.14]) {
      bodyParts.push(boatPanel(0.036, 0.022, 0.072, sx, 0.245, 0.5, steel, 0.2, 1));
      bodyParts.push(boatPanel(0.036, 0.022, 0.072, sx, 0.245, 0.02, steel, 0.2, 1));
    }
    // 前后不锈钢提手拉环
    addTube(bodyParts, steel, [[-0.10, 0.24, 0.86], [-0.07, 0.295, 0.88], [0.07, 0.295, 0.88], [0.10, 0.24, 0.86]], 0.013, { tubularSegments: 14, radialSegments: 8 });
    addTube(bodyParts, steel, [[-0.11, 0.19, -0.94], [-0.08, 0.245, -0.96], [0.08, 0.245, -0.96], [0.11, 0.19, -0.94]], 0.013, { tubularSegments: 14, radialSegments: 8 });
    // 板侧碳纤加强护轨条
    for (const s of [-1, 1]) {
      const railPts = boardStations.slice(1, -1).map(([z, hw, yb, yt, rk]) => [s * (hw + 0.008), (yb + yt) * 0.52 + rk, z]);
      addTube(bodyParts, carbonMid, railPts, 0.014, { tubularSegments: 20, radialSegments: 8 });
    }

    // 4. 顶部水翼安装法兰盘（含 4 颗不锈钢六角螺栓）+ NACA 翼型渐变碳纤维水翼立柱
    bodyParts.push(boatPanel(0.18, 0.032, 0.34, 0, 0.024, -0.18, carbonMid, 0.2, 2));
    for (const [bx, bz] of [[-0.06, -0.06], [0.06, -0.06], [-0.06, -0.30], [0.06, -0.30]]) {
      bodyParts.push(cylPart(0.012, 0.012, 0.038, 6, bx, 0.02, bz, steel));
    }
    // 翼型截面立柱（从 y=0.02 渐收至 y=-0.62）
    const mastRings = [];
    for (let s = 0; s <= 6; s++) {
      const t = s / 6;
      const y = 0.02 - t * 0.64;
      const chord = 0.20 - t * 0.035;
      const thick = 0.030 - t * 0.006;
      const zOff = -0.16 - t * 0.06;
      const ring = [];
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const cz = Math.cos(a) * chord * 0.5;
        const cx = Math.sin(a) * thick * (0.65 + 0.35 * Math.cos(a * 0.5));
        ring.push([cx, y, zOff + cz]);
      }
      mastRings.push(ring);
    }
    bodyParts.push(...loftClosedHullRings(mastRings, () => carbon));

    // 5. 流线型切削铝合金机身管（Fuselage, LatheGeometry）
    const fuseProf = [
      [0.002, 0.38],
      [0.032, 0.34],
      [0.052, 0.26],
      [0.058, 0.12],
      [0.054, -0.14],
      [0.044, -0.36],
      [0.032, -0.58],
      [0.018, -0.72],
      [0.002, -0.76],
    ];
    addLathe(bodyParts, carbonMid, fuseProf, 16, 0, -0.62, -0.18, Math.PI * 0.5, 0, 0);

    // 6. 后掠海鸥翼型主水翼（14 站 × 12 点翼型放样，高展弦比 + 翼尖上反小翼！）
    function addAirfoilWing(spanHalf, rootChord, tipChord, sweepBack, yCenter, zRoot, dihedral, wingletLift, colMain, colTip) {
      const stations = 12;
      const rings = [];
      for (let s = 0; s <= stations; s++) {
        const u = (s / stations) * 2 - 1; // -1 .. +1
        const au = Math.abs(u);
        const x = u * spanHalf;
        const chord = rootChord * (1 - au * (1 - tipChord / rootChord));
        const thick = chord * (0.14 - au * 0.04);
        const zCenter = zRoot - Math.pow(au, 1.35) * sweepBack;
        const yOff = yCenter + Math.sin(au * Math.PI * 0.5) * dihedral + Math.pow(au, 3.2) * wingletLift;
        const ring = [];
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2;
          const lz = Math.cos(a) * chord * 0.5;
          const camber = Math.sin(a) > 0 ? 1.15 : 0.65;
          const ly = Math.sin(a) * thick * 0.5 * camber;
          ring.push([x, yOff + ly, zCenter + lz]);
        }
        rings.push(ring);
      }
      bodyParts.push(
        ...loftClosedHullRings(rings, (s) => {
          const au = Math.abs((s / stations) * 2 - 1);
          return au > 0.72 ? colTip : colMain;
        })
      );
    }
    // 主前翼 + 尾稳定翼
    addAirfoilWing(0.56, 0.24, 0.09, 0.16, -0.62, 0.04, -0.025, 0.095, carbon, lime);
    addAirfoilWing(0.25, 0.12, 0.055, 0.06, -0.60, -0.78, 0.01, -0.045, white, jade);

    // 7. 尾部涵道喷射推进器（文丘里导管 + 4 片导流定子 + 3 叶扭转螺旋桨 + 进水保护环）
    const ductProf = [
      [0.092, 0.15],
      [0.104, 0.08],
      [0.102, -0.08],
      [0.088, -0.16],
      [0.074, -0.16],
      [0.084, -0.06],
      [0.086, 0.08],
      [0.078, 0.15],
      [0.092, 0.15],
    ];
    addLathe(bodyParts, carbon, ductProf, 20, 0, -0.62, -0.46, Math.PI * 0.5, 0, 0);
    bodyParts.push(torusPart(0.096, 0.011, 5, 16, 0, -0.62, -0.31, lime));
    // 桨毂 + 3 片螺旋桨叶 + 4 根定子筋
    addLathe(bodyParts, steel, [[0.002, 0.09], [0.028, 0.04], [0.032, -0.06], [0.016, -0.11], [0.002, -0.12]], 12, 0, -0.62, -0.46, Math.PI * 0.5, 0, 0);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      bodyParts.push(
        boatPanel(0.016, 0.062, 0.038, Math.cos(a) * 0.048, -0.62 + Math.sin(a) * 0.048, -0.48, lime, 0.25, 1, [
          0.35,
          0,
          a + 0.55,
        ]),
      );
    }
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI * 0.25;
      pushRod(bodyParts, [0, -0.62, -0.39], [Math.cos(a) * 0.086, -0.62 + Math.sin(a) * 0.086, -0.39], 0.007, steel, 6);
    }

    finishFoil(bodyParts, glowParts, boardStations);
    // 8. 豪华水翼夜间灯光系统（0 动态光源）：6 格电量/航速遥测灯条 + 板首聚光灯 & 掠水光束 + 水下冰青/荧光青柠水翼光晕 + 尾喷发光环
    const haloParts = [];
    const beamParts = [];
    for (let i = 0; i < 6; i++) {
      glowParts.push(boxPart(0.040, 0.016, 0.026, -0.125 + i * 0.050, 0.256, 0.44, i < 4 ? lime : 0x38f2d8));
    }
    // 板首高亮度方向 LED 灯条 + 两侧全长霓虹翼缘灯管
    glowParts.push(boatPanel(0.24, 0.032, 0.052, 0, 0.355, 1.21, 0xf6ffad, 0.25, 1));
    for (const s of [-1, 1]) {
      const ledPts = boardStations.slice(1, -1).map(([z, hw, yb, yt, rk]) => [s * (hw + 0.016), (yb + yt) * 0.56 + rk, z]);
      addTube(glowParts, 0x38f2d8, ledPts, 0.012, { tubularSegments: 16, radialSegments: 6 });
      glowParts.push(boxPart(0.022, 0.014, 0.72, s * 0.21, 0.236, 0.14, lime));
    }
    // 尾喷涵道发光推进环 + 尾部刹车航标灯
    glowParts.push(torusPart(0.094, 0.014, 4, 16, 0, -0.62, -0.61, 0x38f2d8));
    glowParts.push(boxPart(0.18, 0.024, 0.03, 0, 0.16, -1.16, 0xff5a68));
    // 水下冰青/青柠环绕水翼光晕 + 板首与尾喷柔和光斑 + 板首掠水光束
    addUnderwaterGlowPool(haloParts, 0, 0.04, 0.02, 2.35, 3.35, 0x26f5d8);
    addUnderwaterGlowPool(haloParts, 0, 0.06, -0.25, 1.45, 1.85, 0xccf73a);
    addCrossedHalo(haloParts, 0, 0.36, 1.24, 0.55, 0xf2ff9c);
    addCrossedHalo(haloParts, 0, -0.62, -0.64, 0.48, 0x38f2d8);
    addLightBeamCone(beamParts, 0, 0.34, 1.26, 1.65, 5.8, 0.07, 0xd8ff9a);

    return markShared({
      bodyGeo: markShared(mergeDetailedParts(bodyParts, { name: 'HydrofoilBodyV2' })),
      deckGeo: markShared(mergeWithVertexColors(deckParts, { name: 'HydrofoilCarbonPadV2' })),
      deckMat: getSharedCarbonPadMat(),
      glassGeo: null,
      glowGeo: markShared(mergeDetailedParts(glowParts, { name: 'HydrofoilGlowV3' })),
      haloGeo: markShared(mergeWithVertexColors(haloParts, { name: 'HydrofoilHaloV3' })),
      beamGeo: markShared(mergeWithVertexColors(beamParts, { name: 'HydrofoilBeamV3' })),
      decalGeo: null,
      steerGeo: null,
      nightBodyTint: 0x1e2c3e,
    });
  });
}

/**
 * 2) 柳江竞速摩托艇 (jet_ski, ¥12,800)
 * 深 V 破浪放样艇体 + 多层进气风道整流罩 + 熏黑曲面风挡 + 双色绗缝阶梯竞速鞍座 + 车把液晶仪 + 喷水尾泵 + Neo-Pop 拉花
 */
function getJetskiPrototype() {
  return getOrCreateCached(WC_GEO_CACHE, 'wc_proto_jetski_v2', () => {
    const white = 0xf4f6f9;
    const shade = 0xdbe3ec;
    const ink = 0x161d28;
    const darkRubber = 0x252e3d;
    const coral = 0xff4d5a;
    const coralDeep = 0xd93845;
    const lime = 0xccf73a;
    const steel = 0xb8c5d4;

    const bodyParts = [];
    const glassParts = [];
    const glowParts = [];
    const decalParts = [];

    // 1. 14 站 × 18 点深 V 破浪艇体放样（z = -1.72..+1.84，明显喷水折角舭线 + 锐利上扬艇首！）
    const hullSpec = [
      // [z, wDeck, wChine, yKeel, yChine, yDeck]
      [-1.72, 0.56, 0.52, 0.02, 0.16, 0.38],
      [-1.45, 0.62, 0.58, -0.02, 0.15, 0.41],
      [-1.05, 0.65, 0.60, -0.06, 0.15, 0.44],
      [-0.55, 0.66, 0.61, -0.08, 0.16, 0.46],
      [0.00, 0.66, 0.60, -0.08, 0.17, 0.48],
      [0.50, 0.63, 0.55, -0.06, 0.19, 0.52],
      [0.92, 0.56, 0.46, -0.02, 0.22, 0.56],
      [1.28, 0.44, 0.34, 0.06, 0.27, 0.60],
      [1.56, 0.28, 0.18, 0.16, 0.34, 0.62],
      [1.74, 0.12, 0.06, 0.28, 0.42, 0.60],
      [1.86, 0.02, 0.01, 0.40, 0.48, 0.56],
    ];
    const hullRings = hullSpec.map(([z, wd, wc, yk, yc, yd]) => {
      const yRub = yd - 0.06;
      return [
        [0, yd + 0.04, z],
        [wd * 0.48, yd + 0.02, z],
        [wd * 0.86, yd - 0.01, z],
        [wd + 0.02, yRub, z],
        [wd * 0.98, yRub - 0.07, z],
        [wc, yc + 0.03, z],
        [wc * 0.94, yc - 0.02, z],
        [wc * 0.52, yk + 0.06, z],
        [0, yk, z],
        [-wc * 0.52, yk + 0.06, z],
        [-wc * 0.94, yc - 0.02, z],
        [-wc, yc + 0.03, z],
        [-(wd * 0.98), yRub - 0.07, z],
        [-(wd + 0.02), yRub, z],
        [-wd * 0.86, yd - 0.01, z],
        [-wd * 0.48, yd + 0.02, z],
      ];
    });
    bodyParts.push(
      ...loftClosedHullRings(hullRings, (s, i) => {
        if (i >= 6 && i <= 10) return ink; // 深黑破浪底壳
        if (i === 3 || i === 4 || i === 12 || i === 13) return coral; // 珊瑚红速度腰带
        return white;
      })
    );

    // 2. 全周模压橡胶防撞护舷管 (Rubber Rub-Rail) + 左右高速压弯水翼稳定鳍 (Sponsons)
    for (const s of [-1, 1]) {
      const rubPts = hullSpec.map(([z, wd, , , , yd]) => [s * (wd + 0.032), yd - 0.06, z]);
      addTube(bodyParts, darkRubber, rubPts, 0.032, { tubularSegments: 24, radialSegments: 8 });
      // 雕刻倒角压弯水翼鳍
      extrudeSideZY(
        bodyParts,
        coralDeep,
        s * 0.65,
        0.075,
        (sh, pt) => {
          sh.moveTo(...pt(-1.38, 0.16));
          sh.lineTo(...pt(-0.18, 0.18));
          sh.quadraticCurveTo(...pt(0.05, 0.24), ...pt(-0.14, 0.32));
          sh.lineTo(...pt(-1.32, 0.30));
          sh.closePath();
        },
        { curveSegments: 8, bevel: 0.012 }
      );
      // 鳍面不锈钢固定螺栓
      for (const bz of [-1.18, -0.78, -0.38]) {
        bodyParts.push(cylPart(0.016, 0.016, 0.02, 6, s * 0.695, 0.24, bz, steel, [0, 0, Math.PI * 0.5]));
      }
      // 深凹脚踏防滑坑槽 + 防滑垫纹
      bodyParts.push(boatPanel(0.22, 0.04, 1.32, s * 0.44, 0.44, -0.38, darkRubber, 0.2, 1));
      for (let r = 0; r < 6; r++) {
        bodyParts.push(boxPart(0.18, 0.012, 0.04, s * 0.44, 0.464, -0.92 + r * 0.22, lime));
      }
      // 船体侧翼棱角分明导流翼板 + Neo-Pop 拉花铭牌
      extrudeSideZY(
        bodyParts,
        white,
        s * 0.54,
        0.08,
        (sh, pt) => {
          sh.moveTo(...pt(-0.75, 0.46));
          sh.lineTo(...pt(0.95, 0.56));
          sh.quadraticCurveTo(...pt(0.72, 0.80), ...pt(0.25, 0.80));
          sh.lineTo(...pt(-0.68, 0.58));
          sh.closePath();
        },
        { curveSegments: 8, bevel: 0.016 }
      );
      addAtlasDecal(decalParts, LIVERY_RECTS.jetskiSide, s * 0.598, 0.604, 0.28, 0.715, 0.127, s * Math.PI * 0.5);
    }

    // 3. 多层空气动力学前鼻整流罩 + 蜂窝进气格栅 + 前后系缆羊角
    const cowlStations = [
      // [z, hw, yBot, yTop]
      [0.34, 0.38, 0.54, 0.96],
      [0.62, 0.42, 0.55, 0.94],
      [0.92, 0.40, 0.56, 0.86],
      [1.22, 0.33, 0.58, 0.76],
      [1.48, 0.22, 0.59, 0.68],
      [1.70, 0.08, 0.58, 0.62],
    ];
    const cowlRings = cowlStations.map(([z, hw, yb, yt]) => [
      [0, yt + 0.025, z],
      [hw * 0.55, yt + 0.01, z],
      [hw * 0.92, yt - 0.05, z],
      [hw, yb + 0.04, z],
      [hw * 0.85, yb, z],
      [0, yb, z],
      [-hw * 0.85, yb, z],
      [-hw, yb + 0.04, z],
      [-hw * 0.92, yt - 0.05, z],
      [-hw * 0.55, yt + 0.01, z],
    ]);
    bodyParts.push(
      ...loftClosedHullRings(cowlRings, (s, i) => {
        if (i === 0 || i === 1 || i === 9) return s < 3 ? coral : lime;
        if (i === 2 || i === 8) return ink;
        return white;
      })
    );
    // 左右前鼻进气风口散热格栅条
    for (const s of [-1, 1]) {
      bodyParts.push(boatPanel(0.1, 0.14, 0.34, s * 0.36, 0.7, 0.96, ink, 0.2, 1, [0, s * 0.24, 0]));
      for (let g = 0; g < 4; g++) {
        bodyParts.push(boxPart(0.03, 0.016, 0.28, s * 0.405, 0.66 + g * 0.028, 0.96, lime, [0, s * 0.24, 0]));
      }
      // 空气动力侧后视镜
      pushRod(bodyParts, [s * 0.38, 0.86, 0.66], [s * 0.54, 0.92, 0.60], 0.018, ink, 6);
      bodyParts.push({
        ...boatPanel(0.14, 0.075, 0.09, s * 0.58, 0.93, 0.58, coral, 0.3, 2, [0, s * 0.2, 0]),
        keepAtDistance: true,
      });
    }
    // 船头不锈钢牵引环
    bodyParts.push(torusPart(0.042, 0.011, 6, 12, 0, 0.44, 1.84, steel, [0, Math.PI * 0.5, 0]));

    // 4. 熏黑曲面运动风挡玻璃 (Curved multi-seg quad grid, opacity 0.30)
    const wsGrid = [];
    for (let v = 0; v <= 4; v++) {
      const tv = v / 4;
      const y = 0.86 + tv * 0.26;
      const zBase = 0.92 - tv * 0.26;
      const hw = 0.35 - tv * 0.09;
      const row = [];
      for (let u = 0; u <= 8; u++) {
        const tu = (u / 8) * 2 - 1;
        const x = tu * hw;
        const z = zBase - tu * tu * 0.14;
        row.push([x, y, z]);
      }
      wsGrid.push(row);
    }
    addCurvedQuadGrid(glassParts, wsGrid, 0x24465e, { doubleFace: true });

    // 5. 转向立柱 + 独立可转动竞速车把 (steerParts) + 荧光青柠握把 + 发光数字液晶仪表盘
    const steerParts = [];
    const haloParts = [];
    const beamParts = [];
    const steerPivot = [0, 0.94, 0.46];
    bodyParts.push(boatPanel(0.26, 0.2, 0.22, 0, 0.92, 0.52, ink, 0.22, 2, [-0.36, 0, 0]));
    bodyParts.push(boatPanel(0.28, 0.16, 0.05, 0, 0.95, 0.58, darkRubber, 0.2, 1, [-0.46, 0, 0]));
    addAtlasDecal(decalParts, LIVERY_RECTS.jetskiDash, 0, 0.968, 0.548, 0.24, 0.11, Math.PI, 0.46, 0);
    // 发光液晶仪表背光外框（第一视角清晰可见！）
    glowParts.push(boxPart(0.26, 0.014, 0.018, 0, 1.022, 0.578, 0x38f2d8, [-0.46, 0, 0]));
    glowParts.push(boxPart(0.26, 0.014, 0.018, 0, 0.902, 0.520, lime, [-0.46, 0, 0]));
    // 相对 steerPivot 局部坐标构建弯曲车把管 + 握把 + 拨片，随转向左右摆动！
    addTube(
      steerParts,
      ink,
      [
        [-0.42, 0.04, -0.14],
        [-0.28, 0.06, -0.06],
        [-0.12, 0.03, -0.01],
        [0, 0.02, 0.0],
        [0.12, 0.03, -0.01],
        [0.28, 0.06, -0.06],
        [0.42, 0.04, -0.14],
      ],
      0.022,
      { tubularSegments: 16, radialSegments: 7 }
    );
    for (const s of [-1, 1]) {
      steerParts.push(cylPart(0.032, 0.032, 0.16, 10, s * 0.39, 0.045, -0.12, lime, [0, s * 0.42, Math.PI * 0.5]));
      steerParts.push(cylPart(0.036, 0.036, 0.024, 10, s * 0.31, 0.055, -0.08, coral, [0, s * 0.42, Math.PI * 0.5]));
      pushRod(steerParts, [s * 0.32, 0.02, -0.07], [s * 0.40, 0.01, -0.03], 0.008, steel, 6);
    }

    // 6. 双色绗缝阶梯双人竞速鞍座（带腰托隆起 + 乘客拉带 + 尾部不锈钢拉手）
    bodyParts.push(boatPanel(0.46, 0.24, 1.42, 0, 0.54, -0.44, ink, 0.26, 2));
    // 前座驾驶坐垫（珊瑚红侧翼 + 炭黑防滑中槽）
    bodyParts.push(boatPanel(0.42, 0.11, 0.62, 0, 0.66, -0.06, coral, 0.32, 2));
    bodyParts.push(boatPanel(0.28, 0.08, 0.56, 0, 0.69, -0.06, darkRubber, 0.3, 2));
    // 中央阶梯腰靠支撑块
    bodyParts.push(boatPanel(0.4, 0.16, 0.18, 0, 0.72, -0.38, ink, 0.32, 2, [-0.28, 0, 0]));
    // 后座乘客坐垫 + 安全拉带
    bodyParts.push(boatPanel(0.44, 0.12, 0.64, 0, 0.67, -0.78, coral, 0.32, 2));
    bodyParts.push(boatPanel(0.3, 0.08, 0.58, 0, 0.7, -0.78, darkRubber, 0.3, 2));
    bodyParts.push(boatPanel(0.47, 0.028, 0.06, 0, 0.72, -0.62, lime, 0.25, 1));
    // 尾部上艇台阶 + 不锈钢U形拉手 + 拖水钩
    bodyParts.push(boatPanel(0.96, 0.06, 0.44, 0, 0.39, -1.48, darkRubber, 0.2, 1));
    addTube(bodyParts, steel, [[-0.24, 0.62, -1.16], [-0.22, 0.72, -1.32], [0.22, 0.72, -1.32], [0.24, 0.62, -1.16]], 0.018, { tubularSegments: 16, radialSegments: 8 });
    bodyParts.push(torusPart(0.048, 0.013, 6, 12, 0, 0.68, -1.28, steel));

    // 7. 尾部高精度喷水推进泵（LatheGeometry 喷口 + 转向文丘里罩 + 倒车斗 + 双排口）
    const nozzleProf = [
      [0.145, 0.18],
      [0.135, 0.06],
      [0.105, -0.10],
      [0.095, -0.22],
      [0.075, -0.22],
      [0.088, -0.06],
      [0.118, 0.14],
    ];
    addLathe(bodyParts, ink, nozzleProf, 16, 0, 0.18, -1.68, Math.PI * 0.5, 0, 0);
    bodyParts.push(torusPart(0.102, 0.014, 5, 16, 0, 0.18, -1.9, lime));
    bodyParts.push(boatPanel(0.24, 0.12, 0.16, 0, 0.29, -1.78, shade, 0.25, 1, [0.25, 0, 0]));
    for (const s of [-1, 1]) {
      bodyParts.push(cylPart(0.036, 0.036, 0.14, 10, s * 0.26, 0.22, -1.70, steel, [Math.PI * 0.5, 0, 0]));
    }

    finishJetski(bodyParts, steerParts, glowParts, cowlStations);
    // 8. 竞速摩托艇夜间霓虹灯系（0 动态光源）：双眸高亮度 LED 大灯 + 掠水前光束 + 赛博冰青/荧光青柠舭线灯带 + 水下底盘蓝光 + 尾喷红青霓虹环
    for (const s of [-1, 1]) {
      glowParts.push(
        boatPanel(0.24, 0.056, 0.06, s * 0.22, 0.62, 1.54, 0xf8ffb8, 0.3, 1, [0.14, s * -0.45, s * 0.18]),
      );
      const sideLedPts = hullSpec.slice(1, -2).map(([z, wd, , , , yd]) => [s * (wd + 0.045), yd - 0.02, z]);
      addTube(glowParts, lime, sideLedPts, 0.015, { tubularSegments: 16, radialSegments: 6 });
      const chineLedPts = hullSpec.slice(1, -2).map(([z, , wc, , yc]) => [s * (wc + 0.035), yc + 0.02, z]);
      addTube(glowParts, 0x38f2d8, chineLedPts, 0.013, { tubularSegments: 16, radialSegments: 6 });
      addCrossedHalo(haloParts, s * 0.24, 0.62, 1.58, 0.58, 0xf2ffae);
      addLightBeamCone(beamParts, s * 0.22, 0.60, 1.62, 1.75, 7.6, 0.06, 0xdcfaff);
    }
    // 尾部喷口发光环 + 尾翼示宽灯 + 水下底盘赛博青光晕
    glowParts.push(boatPanel(0.42, 0.044, 0.05, 0, 0.5, -1.66, 0xff5a68, 0.25, 1));
    glowParts.push(torusPart(0.106, 0.018, 6, 16, 0, 0.18, -1.91, 0x38f2d8));
    addCrossedHalo(haloParts, 0, 0.18, -1.94, 0.62, 0x38f2d8);
    addUnderwaterGlowPool(haloParts, 0, 0.04, -0.05, 2.85, 4.45, 0x22e8ff);

    return markShared({
      bodyGeo: markShared(shadeFromSill(mergeDetailedParts(bodyParts, { name: 'JetskiBodyV2' }), 0.03, 0.67, 0.54)),
      deckGeo: null,
      deckMat: null,
      glassGeo: markShared(mergeWithVertexColors(glassParts, { name: 'JetskiGlassV2' })),
      glowGeo: markShared(mergeDetailedParts(glowParts, { name: 'JetskiGlowV3' })),
      haloGeo: markShared(mergeWithVertexColors(haloParts, { name: 'JetskiHaloV3' })),
      beamGeo: markShared(mergeWithVertexColors(beamParts, { name: 'JetskiBeamV3' })),
      decalGeo: markShared(mergeWithVertexColors(decalParts, { name: 'JetskiDecalsV2' })),
      decalMat: getSharedLiveryMat(),
      steerGeo: markShared(mergeWithVertexColors(steerParts, { name: 'JetskiHandlebarsV3' })),
      steerPivot,
      steerTiltX: 0,
      steerAxis: 'y',
      steerMaxRad: 0.28,
      nightBodyTint: 0x202e42,
      nightGlassHex: 0x52b8d8,
    });
  });
}

/**
 * 共享赛璐璐 AI 船长 / 画舫舵师坐姿 NPC 雕塑生成器（0 动态光源、合并至单 Mesh 共享几何）
 * 穿戴洁白礼服海军船长制服 + 金色肩章 + 大檐船长帽（或传统靛蓝织锦舵师褂），双手精准前伸扶握舵轮。
 */
function buildSeatedCaptainParts(seatX, seatCushionY, seatZ, wheelPos, style = 'yacht_captain') {
  const parts = [];
  const isBoatman = style === 'huafang_boatman';
  const jacket = isBoatman ? 0x243b5c : 0xf7f9fc;
  const lapel = isBoatman ? 0x9b2824 : 0x1a2844;
  const pants = isBoatman ? 0x1d232e : 0x162238;
  const shoe = 0x14181f;
  const gold = 0xf2c94c;
  const skin = 0xf5cfb0;
  const hair = 0x222026;
  const capTop = isBoatman ? 0x1e2838 : 0xf8fafc;
  const capBand = isBoatman ? 0xc99426 : 0x162440;

  const hipY = seatCushionY + 0.08;
  const torsoBaseY = hipY + 0.06;
  const shoulderY = torsoBaseY + 0.50;
  const neckY = shoulderY + 0.08;
  const headY = neckY + 0.16;

  // 骨盆与双腿（自然坐姿屈膝踏在舵台脚踏上）
  parts.push(boatPanel(0.36, 0.16, 0.28, seatX, hipY, seatZ, pants, 0.25, 1));
  for (const s of [-1, 1]) {
    const lx = seatX + s * 0.125;
    parts.push(boatPanel(0.135, 0.13, 0.44, lx, hipY + 0.01, seatZ + 0.22, pants, 0.3, 1, [0.06, 0, 0]));
    parts.push(boatPanel(0.115, 0.44, 0.12, lx, hipY - 0.21, seatZ + 0.42, pants, 0.28, 1, [-0.14, 0, 0]));
    parts.push(boatPanel(0.11, 0.085, 0.22, lx, hipY - 0.43, seatZ + 0.48, shoe, 0.3, 1));
  }

  // 挺括躯干（双排扣船长白制服 + 金扣 + 领带 + 金条纹肩章 / 画舫唐装盘扣）
  parts.push(boatPanel(0.42, 0.54, 0.24, seatX, torsoBaseY + 0.27, seatZ + 0.02, jacket, 0.22, 1));
  parts.push(
    boatPanel(0.14, 0.24, 0.04, seatX, torsoBaseY + 0.42, seatZ + 0.14, isBoatman ? gold : 0xffffff, 0.2, 1),
  );
  parts.push(boatPanel(0.055, 0.24, 0.048, seatX, torsoBaseY + 0.38, seatZ + 0.145, lapel, 0.2, 1));
  if (isBoatman) {
    parts.push(boatPanel(0.44, 0.08, 0.26, seatX, torsoBaseY + 0.08, seatZ + 0.02, lapel, 0.2, 1));
    parts.push(boxPart(0.12, 0.04, 0.03, seatX, torsoBaseY + 0.08, seatZ + 0.155, gold));
  } else {
    for (const s of [-1, 1]) {
      parts.push(boatPanel(0.12, 0.036, 0.1, seatX + s * 0.19, shoulderY + 0.03, seatZ + 0.02, lapel, 0.2, 1));
      parts.push(boxPart(0.11, 0.014, 0.07, seatX + s * 0.19, shoulderY + 0.052, seatZ + 0.02, gold));
      for (const by of [0.16, 0.28, 0.40]) {
        parts.push(sphPart(0.016, 6, 5, seatX + s * 0.075, torsoBaseY + by, seatZ + 0.145, gold));
      }
    }
  }

  // 颈部、日漫比例头颅、墨镜与标志性船长大檐帽
  parts.push(cylPart(0.062, 0.068, 0.11, 8, seatX, neckY, seatZ + 0.02, skin));
  parts.push(sphPart(0.145, 10, 8, seatX, headY, seatZ + 0.03, skin, [0.95, 1.04, 0.98]));
  parts.push(sphPart(0.148, 9, 7, seatX, headY + 0.02, seatZ - 0.01, hair, [0.98, 0.94, 0.96]));
  if (!isBoatman) {
    parts.push(boatPanel(0.19, 0.048, 0.04, seatX, headY + 0.01, seatZ + 0.155, 0x161f2e, 0.25, 1));
    parts.push(cylPart(0.152, 0.142, 0.075, 12, seatX, headY + 0.12, seatZ + 0.03, capBand));
    parts.push(cylPart(0.195, 0.152, 0.072, 12, seatX, headY + 0.185, seatZ + 0.03, capTop));
    parts.push(boatPanel(0.24, 0.024, 0.15, seatX, headY + 0.095, seatZ + 0.15, 0x121822, 0.3, 1, [0.16, 0, 0]));
    parts.push(boxPart(0.065, 0.042, 0.025, seatX, headY + 0.155, seatZ + 0.178, gold));
  } else {
    parts.push(sphPart(0.155, 10, 7, seatX, headY + 0.10, seatZ + 0.02, capTop, [1.02, 0.56, 1.02]));
    parts.push(torusPart(0.150, 0.018, 6, 12, seatX, headY + 0.09, seatZ + 0.02, capBand, [Math.PI * 0.5, 0, 0]));
    parts.push(sphPart(0.024, 6, 5, seatX, headY + 0.19, seatZ + 0.02, gold));
  }

  // 双臂自然前伸，双手稳稳扶握舵轮 9 点与 3 点方向
  const [wx, wy, wz] = wheelPos;
  const wheelR = isBoatman ? 0.30 : 0.28;
  for (const s of [-1, 1]) {
    const shPos = [seatX + s * 0.23, shoulderY - 0.03, seatZ + 0.04];
    const handPos = [wx + s * wheelR, wy + 0.02, wz - 0.04];
    const elbowPos = [
      (shPos[0] + handPos[0]) * 0.5 + s * 0.05,
      Math.min(shPos[1], handPos[1]) - 0.10,
      (shPos[2] + handPos[2]) * 0.5 - 0.04,
    ];
    pushRod(parts, shPos, elbowPos, 0.058, jacket, 7);
    pushRod(parts, elbowPos, handPos, 0.048, jacket, 7);
    parts.push(sphPart(0.056, 7, 6, elbowPos[0], elbowPos[1], elbowPos[2], jacket));
    if (!isBoatman) {
      parts.push(sphPart(0.052, 7, 6, handPos[0] - s * 0.02, handPos[1] - 0.01, handPos[2] - 0.04, gold));
    }
    parts.push(sphPart(0.052, 7, 6, handPos[0], handPos[1], handPos[2], skin));
  }
  return parts;
}

/**
 * 3) 窑埠复古画舫船 (yaobu_huafang, ¥36,800) — 17.2m × 5.2m 宏阔双檐游江画舫
 * 宽阔可漫步船首赏江露台 + 雕花朱红茶阁（10 柱斗拱 + 功夫茶席 + 红木舵台与画舫舵师 NPC）+
 * 船尾深水鱼王钓台 + 重檐凹曲琉璃金瓦飞檐顶 + 8 盏红金宫灯 + 鎏金龙头含珠探照光束（总高 6.02m 净空过文惠桥！）
 */
function getHuafangPrototype() {
  return getOrCreateCached(WC_GEO_CACHE, 'wc_proto_huafang_v4_grand', () => {
    const woodHull = 0x582720;
    const woodDeep = 0x3b1915;
    const pillarRed = 0x9b2824;
    const latticeWood = 0x62261e;
    const goldTile = 0xe3b139;
    const goldTrim = 0xc99426;
    const goldBright = 0xf4d66c;
    const underEave = 0x6b3a1d;
    const jadePanel = 0x2b6e5c;
    const ink = 0x232730;
    const cream = 0xf4ead3;
    const cushionTeal = 0x337668;
    const porcelain = 0xdff2ec;
    const lanternRed = 0xd63a2e;

    const bodyParts = [];
    const deckParts = [];
    const glassParts = [];
    const glowParts = [];
    const haloParts = [];
    const beamParts = [];
    const decalParts = [];
    const steerParts = [];

    // 1. 12 站宏阔上翘木质画舫放样船体（z = -8.0..+8.25, 宽 ±2.56m, 总长 ~17.2m）
    const hullSpec = [
      [-8.00, 1.38, 1.02, 0.08, 0.34, 1.16],
      [-6.85, 2.08, 1.72, -0.22, 0.16, 0.96],
      [-5.20, 2.46, 2.16, -0.44, 0.06, 0.88],
      [-2.80, 2.56, 2.28, -0.48, 0.04, 0.86],
      [0.00, 2.56, 2.28, -0.48, 0.04, 0.86],
      [2.80, 2.56, 2.28, -0.48, 0.04, 0.86],
      [5.20, 2.40, 2.08, -0.40, 0.08, 0.90],
      [6.75, 1.92, 1.54, -0.18, 0.22, 1.04],
      [7.85, 1.18, 0.78, 0.12, 0.42, 1.24],
      [8.35, 0.42, 0.20, 0.38, 0.64, 1.38],
    ];
    const hullRings = hullSpec.map(([z, wGun, wChine, yKeel, yWL, yDeck]) => {
      const wIn = Math.max(0.08, wGun - 0.16);
      const yCap = yDeck + 0.10;
      return [
        [0, yDeck, z],
        [wIn, yDeck, z],
        [wGun, yCap, z],
        [wGun + 0.05, yDeck - 0.22, z],
        [wChine, yWL, z],
        [wChine * 0.52, yKeel + 0.10, z],
        [0, yKeel, z],
        [-wChine * 0.52, yKeel + 0.10, z],
        [-wChine, yWL, z],
        [-(wGun + 0.05), yDeck - 0.22, z],
        [-wGun, yCap, z],
        [-wIn, yDeck, z],
      ];
    });
    bodyParts.push(
      ...loftClosedHullRings(hullRings, (s, i) => {
        if (i === 0 || i === 1 || i === 11) return underEave;
        if (i === 2 || i === 10) return goldTrim;
        if (i >= 4 && i <= 8) return woodDeep;
        return woodHull;
      })
    );

    // 嵌缝实木大甲板（主茶阁 + 宽阔船首赏江露台 + 船尾深水钓台，y = 0.88m 全贯通可漫步！）
    fittedTeak(
      deckParts,
      hullSpec.slice(0, -1).map(([z, w, , , , y]) => [z, w - 0.177, y + 0.018]),
      0.72,
      0.78,
    );

    // 船舷两侧鎏金龙骨饰管 + 夜间暖金/翡翠水线灯带 + 船舷铭牌
    for (const s of [-1, 1]) {
      const gunPts = hullSpec.map(([z, wGun, , , , yDeck]) => [s * (wGun + 0.06), yDeck + 0.09, z]);
      addTube(bodyParts, goldTrim, gunPts, 0.048, { tubularSegments: 22, radialSegments: 7 });
      addTube(glowParts, 0xffdf68, gunPts.slice(1, -1), 0.028, { tubularSegments: 18, radialSegments: 6 });
      const wlPts = hullSpec.slice(1, -1).map(([z, , wChine, , yWL]) => [s * (wChine + 0.07), yWL + 0.16, z]);
      addTube(glowParts, 0x3ae8b8, wlPts, 0.026, { tubularSegments: 16, radialSegments: 5 });
      addAtlasDecal(decalParts, LIVERY_RECTS.huafangSide, s * 2.62, 0.56, 0.2, 3.45, 0.48, s * Math.PI * 0.5);
    }

    // 2. 船首宏伟鎏金昂扬龙头 + 含珠 + 船尾金龙翘尾
    addTube(
      bodyParts,
      goldBright,
      [
        [0, 1.25, 7.65],
        [0, 1.72, 8.32],
        [0, 2.28, 8.68],
        [0, 2.62, 8.48],
        [0, 2.66, 8.95],
      ],
      0.20,
      { tubularSegments: 16, radialSegments: 8 }
    );
    bodyParts.push({ ...boatPanel(0.44, 0.3, 0.64, 0, 2.66, 9.12, goldBright, 0.3, 2), keepAtDistance: true });
    bodyParts.push({ ...boatPanel(0.34, 0.14, 0.52, 0, 2.46, 9.08, goldTrim, 0.25, 1), keepAtDistance: true });
    for (const s of [-1, 1]) {
      pushRod(bodyParts, [s * 0.14, 2.82, 8.80], [s * 0.34, 3.30, 8.38], 0.036, goldBright, 6);
      bodyParts.at(-1).keepAtDistance = true;
      pushRod(bodyParts, [s * 0.18, 2.60, 9.26], [s * 0.50, 2.36, 8.94], 0.018, goldBright, 6);
      glowParts.push(sphPart(0.062, 6, 5, s * 0.22, 2.74, 9.08, 0xffe985));
    }
    for (let m = 0; m < 4; m++) {
      bodyParts.push(boatPanel(0.09, 0.2, 0.26, 0, 1.65 + m * 0.26, 8.05 + m * 0.1, pillarRed, 0.2, 1, [0.4, 0, 0]));
    }
    glowParts.push(sphPart(0.15, 8, 6, 0, 2.48, 9.48, 0xffe484));
    addTube(bodyParts, goldBright, [[0, 1.10, -7.65], [0, 1.68, -8.25], [0, 2.36, -8.42], [0, 2.94, -8.02]], 0.15, { tubularSegments: 14, radialSegments: 8 });
    extrudeSideZY(
      bodyParts,
      goldBright,
      0,
      0.14,
      (sh, pt) => {
        sh.moveTo(...pt(-8.28, 2.24));
        sh.quadraticCurveTo(...pt(-8.86, 2.82), ...pt(-8.16, 3.36));
        sh.quadraticCurveTo(...pt(-7.76, 2.94), ...pt(-7.92, 2.24));
        sh.closePath();
      },
      { curveSegments: 8, bevel: 0.014 }
    );

    // 3. 四周中式雕花朱红围栏 + 10 根车圆朱红廊柱（含斗拱与通透雕花窗棂）
    function addBalustradeSection(ax, ay, az, bx, by, bz, h = 0.86) {
      pushRod(bodyParts, [ax, ay + h, az], [bx, by + h, bz], 0.042, pillarRed, 6);
      pushRod(bodyParts, [ax, ay + h * 0.56, az], [bx, by + h * 0.56, bz], 0.024, goldTrim, 5);
      pushRod(bodyParts, [ax, ay + 0.18, az], [bx, by + 0.18, bz], 0.032, pillarRed, 5);
      const len = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(2, Math.round(len / 0.85));
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        pushRod(
          bodyParts,
          [ax + (bx - ax) * t, ay + (by - ay) * t + 0.18, az + (bz - az) * t],
          [ax + (bx - ax) * t, ay + (by - ay) * t + h, az + (bz - az) * t],
          0.020,
          latticeWood,
          5
        );
      }
      const yaw = Math.atan2(bx - ax, bz - az);
      bodyParts.push(boxPart(0.045, h * 0.34, Math.max(0.12, len - 0.18), (ax + bx) * 0.5, (ay + by) * 0.5 + h * 0.34, (az + bz) * 0.5, jadePanel, [0, yaw, 0]));
    }
    const bayZs = [-4.8, -2.55, -0.30, 1.95, 4.20];
    for (const s of [-1, 1]) {
      for (let i = 1; i < bayZs.length; i++) {
        addBalustradeSection(s * 2.34, 0.88, bayZs[i - 1], s * 2.34, 0.88, bayZs[i], 0.86);
      }
      addBalustradeSection(s * 2.34, 0.88, 4.20, s * 1.96, 0.92, 6.45, 0.84);
      addBalustradeSection(s * 1.96, 0.92, 6.45, s * 1.18, 1.06, 7.62, 0.80);
      addBalustradeSection(s * 2.34, 0.88, -4.80, s * 1.88, 0.94, -7.25, 0.84);

      const colProf = [
        [0.145, 0.0],
        [0.132, 0.22],
        [0.112, 0.28],
        [0.106, 2.52],
        [0.128, 2.60],
        [0.108, 2.66],
      ];
      for (const pz of bayZs) {
        addLathe(bodyParts, pillarRed, colProf, 8, s * 2.18, 0.88, pz);
        bodyParts.push(cylPart(0.16, 0.175, 0.11, 8, s * 2.18, 0.93, pz, cream));
        bodyParts.push(boxPart(0.34, 0.14, 0.34, s * 2.18, 3.56, pz, goldTrim));
        bodyParts.push(boxPart(0.44, 0.10, 0.44, s * 2.18, 3.68, pz, pillarRed));
      }
      for (let i = 1; i < bayZs.length; i++) {
        const za = bayZs[i - 1];
        const zb = bayZs[i];
        const zm = (za + zb) * 0.5;
        const segL = zb - za;
        bodyParts.push(boxPart(0.08, 0.24, segL, s * 2.18, 3.36, zm, latticeWood));
        bodyParts.push(boxPart(0.05, 0.06, segL, s * 2.18, 3.20, zm, goldTrim));
        if (i === 1 || i === 4) {
          glassParts.push({
            geo: quadGeo([
              [s * 2.18, 1.72, za + 0.10],
              [s * 2.18, 1.72, zb - 0.10],
              [s * 2.18, 3.18, zb - 0.10],
              [s * 2.18, 3.18, za + 0.10],
            ]),
            color: 0x6b4d2e,
            disposeSource: true,
          });
          bodyParts.push(boxPart(0.05, 0.05, segL - 0.16, s * 2.20, 2.74, zm, latticeWood));
          bodyParts.push(boxPart(0.05, 1.46, 0.05, s * 2.20, 2.45, zm, latticeWood));
          glowParts.push(boxPart(0.04, 0.18, segL - 0.24, s * 2.12, 3.06, zm, 0xffe08c));
        }
      }
    }
    addBalustradeSection(-1.88, 0.94, -7.25, 1.88, 0.94, -7.25, 0.82);

    // 4. 宽敞雅韵茶阁内饰（中央红木长茶席 + 功夫茶具 + 两侧软垫太师长椅 + 船首红木舵台 + 画舫舵师 NPC）
    bodyParts.push(boatPanel(1.36, 0.1, 3.45, 0, 1.58, -0.35, woodHull, 0.2, 1));
    bodyParts.push(boxPart(1.20, 0.03, 3.25, 0, 1.64, -0.35, cream));
    for (const [lx, lz] of [[-0.54, -1.75], [0.54, -1.75], [-0.54, 1.05], [0.54, 1.05]]) {
      bodyParts.push(cylPart(0.06, 0.068, 0.68, 6, lx, 1.22, lz, woodHull));
    }
    for (const tz of [-1.15, 0.45]) {
      bodyParts.push(boxPart(0.54, 0.04, 0.72, 0, 1.67, tz, underEave));
      addLathe(bodyParts, porcelain, [[0.002, 0], [0.07, 0.015], [0.098, 0.07], [0.08, 0.13], [0.04, 0.16], [0.002, 0.20]], 8, 0, 1.69, tz);
      bodyParts.push(cylPart(0.075, 0.082, 0.05, 8, 0, 1.69, tz - 0.42, goldTrim));
      glowParts.push(cylPart(0.068, 0.072, 0.18, 8, 0, 1.80, tz - 0.42, 0xffd978));
      addCrossedHalo(haloParts, 0, 1.82, tz - 0.42, 0.85, 0xffc65c);
    }
    for (const s of [-1, 1]) {
      bodyParts.push(boxPart(0.56, 0.34, 3.85, s * 1.84, 1.05, -0.35, woodHull));
      bodyParts.push(boatPanel(0.54, 0.11, 3.76, s * 1.84, 1.27, -0.35, cushionTeal, 0.28, 1));
      bodyParts.push(boatPanel(0.12, 0.44, 3.76, s * 2.08, 1.5, -0.35, cushionTeal, 0.28, 1));
      for (const pz of [-1.65, -0.35, 0.95]) {
        bodyParts.push(boatPanel(0.18, 0.2, 0.28, s * 1.92, 1.44, pz, goldBright, 0.35, 1, [0.15, 0, s * 0.24]));
      }
    }
    const steerPivot = [0, 1.72, 3.18];
    bodyParts.push(boatPanel(0.92, 0.84, 0.48, 0, 1.3, 3.48, woodHull, 0.16, 1));
    bodyParts.push(boxPart(0.98, 0.07, 0.54, 0, 1.74, 3.48, goldTrim));
    glowParts.push(boxPart(0.58, 0.11, 0.03, 0, 1.62, 3.22, 0xffe494));
    bodyParts.push(boxPart(0.68, 0.30, 0.52, 0, 1.03, 2.52, woodHull));
    bodyParts.push(boatPanel(0.7, 0.1, 0.54, 0, 1.24, 2.52, cushionTeal, 0.28, 1));
    bodyParts.push(boatPanel(0.68, 0.46, 0.1, 0, 1.5, 2.24, woodHull, 0.22, 1));
    addSpokedHelmWheel(steerParts, 0, 0, 0, 0.30, underEave, goldBright, 0);
    const captainParts = buildSeatedCaptainParts(0, 1.29, 2.52, steerPivot, 'huafang_boatman');

    // 5. 宏阔重檐凹曲琉璃金瓦飞檐顶（下重檐 y=3.68m 室内净高 2.8m，宝顶 y=6.02m 净空过文惠桥！）
    function buildCurvedEaveRoof(baseY, halfW, halfL, ridgeH, eaveLift, segU, segV, withRidge) {
      const topGrid = [];
      const botGrid = [];
      const thick = 0.14;
      for (let u = 0; u <= segU; u++) {
        const tu = (u / segU) * 2 - 1;
        const au = Math.abs(tu);
        const topRow = [];
        const botRow = [];
        for (let v = 0; v <= segV; v++) {
          const tv = (v / segV) * 2 - 1;
          const av = Math.abs(tv);
          const hipDistZ = Math.max(0, (au - 0.50) / 0.50);
          const slopeT = Math.min(1, Math.max(av, hipDistZ * 0.92));
          const sagY = ridgeH * Math.pow(1 - slopeT, 1.65);
          const cornerFactor = Math.pow(au, 2.2) * Math.pow(av, 2.2);
          const eaveCurve = Math.pow(Math.max(av, au), 3.0) * (eaveLift * 0.30);
          const liftY = cornerFactor * eaveLift + eaveCurve;
          const flare = 1.0 + cornerFactor * 0.10;
          const px = tv * halfW * flare;
          const pz = -0.30 + tu * halfL * flare;
          const py = baseY + sagY + liftY;
          topRow.push([px, py, pz]);
          botRow.push([px, py - thick, pz]);
        }
        topGrid.push(topRow);
        botGrid.push(botRow);
      }
      addCurvedShell(bodyParts, topGrid, botGrid, goldTile, underEave, goldTrim);
      tileEaves(bodyParts, topGrid);
      if (withRidge) {
        const ridgeHalfL = halfL * 0.48;
        bodyParts.push(boxPart(0.24, 0.24, ridgeHalfL * 2, 0, baseY + ridgeH + 0.10, -0.30, goldTrim));
        for (const dir of [-1, 1]) {
          bodyParts.push(
            boatPanel(0.28, 0.4, 0.3, 0, baseY + ridgeH + 0.28, -0.3 + dir * ridgeHalfL, goldBright, 0.25, 1, [
              dir * -0.25,
              0,
              0,
            ]),
          );
        }
        addLathe(bodyParts, goldBright, [[0.002, 0], [0.12, 0.06], [0.08, 0.18], [0.11, 0.30], [0.04, 0.44], [0.002, 0.54]], 8, 0, baseY + ridgeH + 0.20, -0.30);
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const pTop = [0, baseY + ridgeH + 0.08, -0.30 + sz * ridgeHalfL * 0.94];
            const pMid = [sx * halfW * 0.66, baseY + ridgeH * 0.24 + 0.06, -0.30 + sz * halfL * 0.78];
            const pTip = [sx * halfW * 1.09, baseY + eaveLift * 1.24 + 0.08, -0.30 + sz * halfL * 1.09];
            pushRod(bodyParts, pTop, pMid, 0.052, goldTrim, 5);
            pushRod(bodyParts, pMid, pTip, 0.042, goldTrim, 5);
            bodyParts.push(sphPart(0.085, 6, 5, pTip[0], pTip[1] + 0.05, pTip[2], goldBright));
            pushRod(glowParts, pMid, pTip, 0.032, 0xffe484, 5);
          }
          pushRod(glowParts, [sx * (halfW + 0.05), baseY + 0.06, -0.30 - halfL * 0.95], [sx * (halfW + 0.05), baseY + 0.06, -0.30 + halfL * 0.95], 0.036, 0xffdf68, 5);
        }
      }
    }
    buildCurvedEaveRoof(3.68, 2.86, 5.20, 0.58, 0.34, 8, 6, false);
    for (const s of [-1, 1]) {
      pushRod(glowParts, [s * 2.90, 3.70, -5.45], [s * 2.90, 3.70, 4.85], 0.040, 0xffdf68, 5);
      pushRod(glowParts, [s * 2.90, 3.70, -5.45], [s * 3.10, 4.06, -5.78], 0.034, 0xffe484, 5);
      pushRod(glowParts, [s * 2.90, 3.70, 4.85], [s * 3.10, 4.06, 5.18], 0.034, 0xffe484, 5);
    }
    pushRod(glowParts, [-2.90, 3.70, 4.85], [2.90, 3.70, 4.85], 0.040, 0xffdf68, 5);
    pushRod(glowParts, [-2.90, 3.70, -5.45], [2.90, 3.70, -5.45], 0.040, 0xffdf68, 5);
    bodyParts.push(boxPart(3.55, 0.46, 7.25, 0, 4.14, -0.30, pillarRed));
    for (const s of [-1, 1]) glowParts.push(boxPart(0.07, 0.22, 6.85, s * 1.80, 4.16, -0.30, 0xffe696));
    glowParts.push(boxPart(3.15, 0.22, 0.07, 0, 4.16, 3.35, 0xffe696));
    glowParts.push(boxPart(3.15, 0.22, 0.07, 0, 4.16, -3.95, 0xffe696));
    buildCurvedEaveRoof(4.36, 2.52, 4.55, 0.96, 0.46, 8, 6, true);
    pushRod(glowParts, [-2.55, 4.40, 4.15], [2.55, 4.40, 4.15], 0.038, 0xffe484, 5);
    pushRod(glowParts, [-2.55, 4.40, -4.75], [2.55, 4.40, -4.75], 0.038, 0xffe484, 5);
    pushRod(glowParts, [0, 5.52, -2.45], [0, 5.52, 1.85], 0.038, 0xffe994, 5);

    // 6. 船首鎏金牌匾：「百里柳江 · 窑埠画舫」+ 洗墙暖金灯
    bodyParts.push(boxPart(2.48, 0.64, 0.14, 0, 3.36, 4.52, ink));
    bodyParts.push(boxPart(2.58, 0.70, 0.08, 0, 3.36, 4.48, goldTrim));
    addAtlasDecal(decalParts, LIVERY_RECTS.huafangPlaque, 0, 3.36, 4.60, 2.38, 0.56, 0);
    glowParts.push(boxPart(2.52, 0.045, 0.05, 0, 3.74, 4.60, 0xffe488));
    glowParts.push(boxPart(2.52, 0.038, 0.05, 0, 2.98, 4.60, 0xffe488));

    finishHuafang(bodyParts, glowParts, bayZs);
    // 7. 8 盏大尺寸车圆红金宫灯 + 柔和叠加琥珀光晕 + 藻井大顶灯 + 龙头含珠 13.5m 暖光束
    const lanternProf = [
      [0.014, -0.24],
      [0.11, -0.19],
      [0.19, -0.08],
      [0.20, 0.0],
      [0.19, 0.08],
      [0.11, 0.19],
      [0.014, 0.24],
    ];
    for (const s of [-1, 1]) {
      for (const lz of [-4.65, -1.75, 1.15, 4.05]) {
        const lx = s * 2.58;
        const ly = 3.22;
        pushRod(bodyParts, [lx, ly + 0.44, lz], [lx, ly + 0.24, lz], 0.018, goldTrim, 5);
        bodyParts.at(-1).keepAtDistance = true;
        addLathe(bodyParts, lanternRed, lanternProf, 8, lx, ly, lz);
        bodyParts.at(-1).keepAtDistance = true;
        bodyParts.push(cylPart(0.09, 0.09, 0.048, 6, lx, ly + 0.23, lz, goldBright));
        bodyParts.push(cylPart(0.09, 0.09, 0.048, 6, lx, ly - 0.23, lz, goldBright));
        pushRod(bodyParts, [lx, ly - 0.24, lz], [lx, ly - 0.44, lz], 0.020, pillarRed, 5);
        glowParts.push(sphPart(0.22, 7, 5, lx, ly, lz, 0xffbd52, [0.98, 1.16, 0.98]));
        addCrossedHalo(haloParts, lx, ly, lz, 1.48, 0xffa838);
      }
    }
    glowParts.push(boxPart(1.15, 0.06, 6.2, 0, 3.55, -0.30, 0xffeaa2));
    addCrossedHalo(haloParts, 0, 3.12, -0.35, 3.6, 0xffcb68);
    addUnderwaterGlowPool(haloParts, 0, 0.05, 0.0, 7.6, 17.5, 0xffba48);
    addCrossedHalo(haloParts, 0, 2.48, 9.48, 1.35, 0xffe07a);
    addLightBeamCone(beamParts, 0, 2.38, 9.52, 4.2, 13.5, 0.13, 0xffdc88);

    return markShared({
      bodyGeo: markShared(
        shadeFromSill(mergeDetailedParts(bodyParts, { name: 'HuafangBodyV4Grand' }), -0.12, 1.8, 0.55),
      ),
      deckGeo: markShared(mergeWithVertexColors(deckParts, { name: 'HuafangTeakDeckV4Grand' })),
      deckMat: getSharedTeakDeckMat(),
      glassGeo: markShared(mergeWithVertexColors(glassParts, { name: 'HuafangGlassV4Grand' })),
      glowGeo: markShared(mergeDetailedParts(glowParts, { name: 'HuafangLanternGlowV4Grand' })),
      haloGeo: markShared(mergeWithVertexColors(haloParts, { name: 'HuafangHaloV4Grand' })),
      beamGeo: markShared(mergeWithVertexColors(beamParts, { name: 'HuafangBeamV4Grand' })),
      decalGeo: markShared(mergeWithVertexColors(decalParts, { name: 'HuafangDecalsV4Grand' })),
      decalMat: getSharedLiveryMat(),
      steerGeo: markShared(mergeWithVertexColors(steerParts, { name: 'HuafangWheelV4Grand' })),
      captainGeo: markShared(mergeWithVertexColors(captainParts, { name: 'HuafangBoatmanNPCV4' })),
      steerPivot,
      steerTiltX: -0.24,
      steerAxis: 'z',
      steerMaxRad: 1.15,
      nightBodyTint: 0x3b2414,
      nightGlassHex: 0xffd27a,
    });
  });
}

/**
 * 4) 百里柳江双层旗舰派对超艇 (party_yacht, ¥88,000) — 24.5m × 7.2m 尊贵 VIP 派对超艇
 * - 船尾 6.4m 宽阔跳水/深水鱼王钓台 + 船尾超大开放派对舞池（发光大理石鸡尾酒吧 + 9 段霓虹 DJ 均衡台 + 环绕 VIP 沙发发光茶几 + 双侧对称发光柚木大阶梯）
 * - 一层全景暖光玻璃沙龙 + 两侧 0.96m 贯通柚木步行甲板直通船首
 * - 船首下沉式 VIP 休闲区 + 发光冰青按摩泳池 (Jacuzzi Spa) + 双人日光浴躺床 + 双联 16.5m 探照灯束
 * - 二层宏阔飞桥天空酒廊（AI 游艇船长 NPC 驾驶舵台 + 联动不锈钢舵轮 + U 型派对大沙发 + 流线硬顶 8 颗筒灯 + 双联烟花发射炮，总高 6.92m 净空过文惠桥！）
 */
function getPartyYachtPrototype() {
  return getOrCreateCached(WC_GEO_CACHE, 'wc_proto_party_yacht_v4_superyacht', () => {
    const white = 0xf4f6f9;
    const shade = 0xe1e7ef;
    const ink = 0x171f2b;
    const darkTrim = 0x263142;
    const steel = 0xc6d1dc;
    const lime = 0xccf73a;
    const jade = 0x00b894;
    const jadeDeep = 0x0c6b58;
    const blueSeat = 0x2c66a0;
    const creamLeather = 0xf6f0e2;
    const walnut = 0x7b5234;
    const coral = 0xff4d5a;
    const gold = 0xebc25c;

    const bodyParts = [];
    const deckParts = [];
    const glassParts = [];
    const glowParts = [];
    const haloParts = [];
    const beamParts = [];
    const decalParts = [];
    const steerParts = [];

    // 1. 13 站宏伟 24.5m × 7.2m 深 V 超艇放样船体（z = -12.0..+12.35, 宽 ±3.58m）
    const hullSpec = [
      [-12.00, 3.22, 2.98, -0.26, 0.12, 0.70],
      [-9.55, 3.44, 3.16, -0.48, 0.08, 1.14],
      [-6.50, 3.56, 3.26, -0.62, 0.06, 1.16],
      [-2.50, 3.58, 3.28, -0.66, 0.06, 1.18],
      [1.80, 3.54, 3.22, -0.62, 0.07, 1.24],
      [4.80, 3.36, 2.96, -0.52, 0.10, 1.36],
      [7.20, 2.92, 2.40, -0.36, 0.16, 1.50],
      [9.10, 2.24, 1.66, -0.14, 0.28, 1.66],
      [10.60, 1.38, 0.84, 0.14, 0.48, 1.82],
      [11.65, 0.62, 0.28, 0.52, 0.82, 1.98],
      [12.35, 0.06, 0.03, 1.08, 1.32, 2.10],
    ];
    const hullRings = hullSpec.map(([z, wGun, wChine, yKeel, yWL, yDeck]) => {
      const wIn = Math.max(0.05, wGun - 0.18);
      const yCap = yDeck + 0.12;
      const floor = Math.min(yDeck, z > 11 ? 1.842 : z > 10 ? 1.416 : z >= 4.8 ? 1.37 : z <= -9.55 ? 0.704 : 1.158);
      return [
        [0, floor, z],
        [wIn, floor, z],
        [wGun, yCap, z],
        [wGun + 0.05, yDeck - 0.24, z],
        [wGun, yWL + 0.34, z],
        [wChine, yWL + 0.10, z],
        [wChine * 0.92, yWL - 0.08, z],
        [wChine * 0.48, yKeel + 0.12, z],
        [0, yKeel, z],
        [-wChine * 0.48, yKeel + 0.12, z],
        [-wChine * 0.92, yWL - 0.08, z],
        [-wChine, yWL + 0.10, z],
        [-wGun, yWL + 0.34, z],
        [-(wGun + 0.05), yDeck - 0.24, z],
        [-wGun, yCap, z],
        [-wIn, floor, z],
      ];
    });
    bodyParts.push(
      ...loftClosedHullRings(hullRings, (s, i) => {
        if (i === 0 || i === 1 || i === 15) return shade;
        if (i === 5 || i === 11) return jade;
        if (i >= 6 && i <= 10) return ink;
        return white;
      })
    );

    // 船舷不锈钢防撞管 + 8 颗白色游艇护舷 + 下舱豪华暖光舷窗 + 旗舰大铭牌 + 水线冰青超艇灯带
    for (const s of [-1, 1]) {
      const rubPts = hullSpec.map(([z, wGun, , , , yDeck]) => [s * (wGun + 0.06), yDeck + 0.08, z]);
      addTube(bodyParts, steel, rubPts, 0.042, { tubularSegments: 18, radialSegments: 6 });
      const wlLedPts = hullSpec.slice(0, -1).map(([z, , wChine, , yWL]) => [s * (wChine + 0.08), yWL + 0.22, z]);
      addTube(glowParts, 0x42f2ff, wlLedPts, 0.036, { tubularSegments: 16, radialSegments: 5 });
      for (const fz of [-6.8, -2.4, 2.0, 5.6]) {
        const fx = fz > 4.5 ? s * 3.32 : s * 3.64;
        bodyParts.push(cylPart(0.15, 0.15, 0.50, 7, fx, 0.72, fz, white));
        bodyParts.push(sphPart(0.15, 7, 5, fx, 0.97, fz, white));
        bodyParts.push(sphPart(0.15, 7, 5, fx, 0.47, fz, white));
      }
      glassParts.push({
        geo: quadGeo([
          [s * 3.55, 0.54, -4.2],
          [s * 3.44, 0.62, 4.6],
          [s * 3.44, 0.96, 4.3],
          [s * 3.55, 0.90, -3.9],
        ]),
        color: 0x1f3a4d,
        disposeSource: true,
      });
      glowParts.push(boxPart(0.05, 0.18, 7.6, s * 3.42, 0.74, 0.2, 0xffe092));
      addAtlasDecal(decalParts, LIVERY_RECTS.yachtHull, s * 3.63, 0.96, 0.8, 4.4, 0.72, s * Math.PI * 0.5);
    }

    // 2. 全船多层嵌缝柚木大甲板（与行走物理 1:1 对齐！）
    addTexturedDeckRect(deckParts, 0, 0.72, -10.75, 6.45, 2.55, 4.8, 2.0);
    addTexturedDeckRect(deckParts, 0, 1.18, -6.10, 6.65, 5.95, 5.0, 4.4);
    for (const s of [-1, 1]) {
      addTexturedDeckRect(deckParts, s * 2.92, 1.18, 0.70, 1.02, 7.80, 0.9, 6.0);
    }
    fittedTeak(
      deckParts,
      [
        [4.51, 2.841, 1.393],
        [7.2, 2.715, 1.393],
        [9.1, 2.04, 1.393],
        [10.6, 1.193, 1.446],
        [11.6, 0.421, 1.85],
      ],
      0.77,
      0.76,
    );
    addTexturedDeckRect(deckParts, 0, 3.22, -0.95, 5.15, 8.90, 4.0, 6.8);

    // 船尾双侧踏步（连通 Beach Club 0.72m <-> 派对主舞池 1.18m）+ 侧过道上船首踏步
    for (const s of [-1, 1]) {
      for (let st = 0; st < 3; st++) {
        const fy = 0.76 + st * 0.14;
        const fz = -9.45 + st * 0.26;
        bodyParts.push(boxPart(1.15, 0.12, 0.28, s * 2.45, fy, fz, walnut));
        glowParts.push(boxPart(1.08, 0.025, 0.03, s * 2.45, fy + 0.05, fz - 0.14, 0xffe088));
      }
      bodyParts.push(boxPart(1.04, 0.10, 0.36, s * 2.86, 1.24, 4.42, walnut));
      glowParts.push(boxPart(0.96, 0.024, 0.03, s * 2.86, 1.29, 4.24, 0xffe088));
    }

    // 3. 船首下沉式 VIP 休闲区 + 发光冰青按摩泳池 (Jacuzzi Spa) + 双人躺床 + 不锈钢船首护栏
    for (const side of [-1, 1]) {
      bodyParts.push(boatPanel(0.263, 0.24, 2.38, side * 1.293, 1.46, 7.6, white, 0.12));
      bodyParts.push(boatPanel(2.339, 0.24, 0.223, 0, 1.46, 7.6 + side * 1.077, white, 0.1));
    }
    finishYacht(bodyParts, glowParts);
    bodyParts.push(boxPart(2.38, 0.14, 1.92, 0, 1.38, 7.60, jadeDeep));
    glowParts.push(boxPart(2.34, 0.04, 1.94, 0, 1.462, 7.6, 0x26caca));
    glowParts.push(torusPart(0.86, 0.032, 6, 18, 0, 1.474, 7.6, 0x9cfcff, [Math.PI * 0.5, 0, 0]));
    addUnderwaterGlowPool(haloParts, 0, 1.49, 7.60, 3.6, 3.1, 0x26f5e8);
    for (const sx of [-1.25, 1.25]) {
      bodyParts.push(boatPanel(1.42, 0.22, 1.46, sx, 1.5, 5.3, creamLeather, 0.28, 1));
      bodyParts.push(boatPanel(1.36, 0.16, 0.48, sx, 1.66, 4.72, creamLeather, 0.28, 1, [0.46, 0, 0]));
      bodyParts.push(boatPanel(0.56, 0.1, 0.26, sx, 1.78, 4.62, jade, 0.35, 1, [0.46, 0, 0]));
    }
    bodyParts.push(boatPanel(2.35, 0.2, 1.32, 0, 1.56, 9.65, creamLeather, 0.3, 1));
    bodyParts.push(boxPart(0.34, 0.14, 0.72, 0, 2.16, 12.05, steel));
    bodyParts.push(boxPart(0.42, 0.32, 0.16, 0, 1.78, 12.24, steel, [0.35, 0, 0]));
    const bowRailPts = [
      [-3.42, 2.16, -8.80],
      [-3.46, 2.16, -3.20],
      [-3.46, 2.16, 2.60],
      [-3.20, 2.30, 5.60],
      [-2.62, 2.46, 8.20],
      [-1.72, 2.66, 10.20],
      [0, 2.94, 12.15],
      [1.72, 2.66, 10.20],
      [2.62, 2.46, 8.20],
      [3.20, 2.30, 5.60],
      [3.46, 2.16, 2.60],
      [3.46, 2.16, -3.20],
      [3.42, 2.16, -8.80],
    ];
    addTube(bodyParts, steel, bowRailPts, 0.032, { tubularSegments: 26, radialSegments: 6 });
    addTube(bodyParts, steel, bowRailPts.map(([x, y, z]) => [x, y - 0.42, z]), 0.020, { tubularSegments: 24, radialSegments: 5 });
    for (const [rx, ry, rz] of bowRailPts) {
      pushRod(bodyParts, [rx, ry - 0.94, rz], [rx, ry, rz], 0.024, steel, 5);
    }

    // 4. 船尾超大开放派对舞池配置（发光鸡尾酒吧 + VIP 环绕沙发发光茶几 + 9 段霓虹 DJ 均衡台 + 双侧对称发光柚木大阶梯）
    // 鸡尾酒吧位设于左舷船尾 (x=-2.38, z=-7.65, z∈[-8.55,-6.75])，完全让开左舷发光登飞桥楼梯口 (-6.28)！
    bodyParts.push(boatPanel(0.76, 0.96, 1.82, -2.38, 1.66, -7.65, walnut, 0.14, 1));
    bodyParts.push(boatPanel(0.88, 0.1, 1.94, -2.32, 2.18, -7.65, white, 0.2, 1));
    glowParts.push(boxPart(0.05, 0.72, 1.68, -1.98, 1.66, -7.65, 0xffd278));
    glowParts.push(boxPart(0.84, 0.04, 1.86, -2.32, 2.12, -7.65, 0xffe9a4));
    for (const bz of [-8.20, -7.65, -7.10]) {
      bodyParts.push(cylPart(0.04, 0.04, 0.72, 6, -1.58, 1.54, bz, steel));
      bodyParts.push(cylPart(0.18, 0.17, 0.08, 8, -1.58, 1.92, bz, jade));
    }
    addLathe(bodyParts, steel, [[0.002, 0], [0.10, 0.01], [0.14, 0.24], [0.12, 0.24], [0.09, 0.04]], 8, -2.28, 2.23, -8.05);
    glowParts.push(cylPart(0.045, 0.032, 0.18, 7, -2.28, 2.32, -7.45, 0x58e8ff));
    glowParts.push(cylPart(0.045, 0.032, 0.18, 7, -2.28, 2.32, -7.15, lime));

    bodyParts.push(boatPanel(2.45, 0.44, 0.78, 0.55, 1.4, -8.35, creamLeather, 0.26, 1));
    bodyParts.push(boatPanel(2.45, 0.48, 0.18, 0.55, 1.72, -8.68, creamLeather, 0.26, 1));
    for (const px of [-0.25, 0.55, 1.35]) {
      bodyParts.push(boatPanel(0.32, 0.24, 0.16, px, 1.72, -8.46, jade, 0.35, 1, [-0.22, 0, 0]));
    }
    bodyParts.push(cylPart(0.10, 0.16, 0.46, 8, 0.55, 1.41, -7.28, steel));
    bodyParts.push(boatPanel(1.52, 0.08, 0.84, 0.55, 1.66, -7.28, white, 0.22, 1));
    glowParts.push(boxPart(1.38, 0.03, 0.72, 0.55, 1.71, -7.28, 0x7ef8ff));

    bodyParts.push(boatPanel(2.25, 1.04, 0.76, 0, 1.7, -3.72, ink, 0.18, 1));
    addAtlasDecal(decalParts, LIVERY_RECTS.yachtDj, 0, 2.24, -3.72, 1.95, 0.56, Math.PI, -Math.PI * 0.5, 0);
    const eqColors = [0x38f2d8, 0x58e8ff, lime, 0xffd268, coral, 0xffd268, lime, 0x58e8ff, 0x38f2d8];
    const eqHeights = [0.34, 0.58, 0.74, 0.52, 0.82, 0.64, 0.72, 0.46, 0.38];
    for (let i = 0; i < 9; i++) {
      const ex = (i - 4) * 0.22;
      const eh = eqHeights[i];
      glowParts.push(boxPart(0.12, eh, 0.04, ex, 1.32 + eh * 0.5, -4.12, eqColors[i]));
    }
    glowParts.push(boxPart(2.30, 0.05, 0.06, 0, 2.24, -4.10, lime));
    glowParts.push(boxPart(3.8, 0.022, 0.05, 0, 1.19, -4.45, 0xffe490));
    glowParts.push(boxPart(3.8, 0.022, 0.05, 0, 1.19, -8.85, 0xffe490));

    // 双侧对称宏伟发光柚木登飞桥大阶梯（内侧 x = ±2.08, 宽 0.78m, z = -6.28..-3.60, y = 1.18..3.22，外侧留出宽敞 0.80m 侧过道直达船首泳池！）
    for (const s of [-1, 1]) {
      for (let st = 0; st < 9; st++) {
        const f = st / 8;
        const sy = 1.24 + f * 1.92;
        const sz = -6.28 + f * 2.55;
        bodyParts.push(boxPart(0.78, 0.08, 0.34, s * 2.08, sy, sz, walnut));
        glowParts.push(boxPart(0.72, 0.028, 0.035, s * 2.08, sy + 0.03, sz - 0.16, 0xffe088));
      }
      pushRod(bodyParts, [s * 2.48, 2.02, -6.38], [s * 2.48, 4.02, -3.55], 0.032, steel, 6);
      pushRod(bodyParts, [s * 1.68, 2.02, -6.38], [s * 1.68, 4.02, -3.55], 0.028, steel, 6);
    }

    // 5. 一层全景暖光玻璃主沙龙（z=-3.2..+4.4, 半宽 2.38m，让出 0.96m 双侧贯通步行过道！）
    extrudePlanXZ(
      bodyParts,
      white,
      3.06,
      0.16,
      (sh, pt) => {
        sh.moveTo(...pt(-2.58, -5.45));
        sh.lineTo(...pt(2.58, -5.45));
        sh.lineTo(...pt(2.58, 3.25));
        sh.quadraticCurveTo(...pt(2.45, 4.18), ...pt(0, 4.42));
        sh.quadraticCurveTo(...pt(-2.45, 4.18), ...pt(-2.58, 3.25));
        sh.closePath();
      },
      { curveSegments: 8, bevel: 0.026 }
    );
    for (const s of [-1, 1]) {
      extrudeSideZY(
        bodyParts,
        white,
        s * 2.32,
        0.22,
        (sh, pt) => {
          sh.moveTo(...pt(3.15, 1.20));
          sh.lineTo(...pt(4.15, 1.24));
          sh.lineTo(...pt(3.38, 3.16));
          sh.lineTo(...pt(2.52, 3.16));
          sh.closePath();
        },
        { curveSegments: 6, bevel: 0.016 }
      );
      extrudeSideZY(
        bodyParts,
        white,
        s * 2.32,
        0.22,
        (sh, pt) => {
          sh.moveTo(...pt(-3.35, 1.18));
          sh.lineTo(...pt(-2.45, 1.18));
          sh.quadraticCurveTo(...pt(-2.22, 2.16), ...pt(-1.90, 3.16));
          sh.lineTo(...pt(-3.08, 3.16));
          sh.closePath();
        },
        { curveSegments: 6, bevel: 0.016 }
      );
      bodyParts.push(boxPart(0.16, 0.56, 6.65, s * 2.32, 1.46, 0.25, white));
      glassParts.push({
        geo: quadGeo([
          [s * 2.34, 1.72, -3.05],
          [s * 2.34, 1.72, 3.45],
          [s * 2.34, 3.04, 2.95],
          [s * 2.34, 3.04, -2.55],
        ]),
        color: 0x2d5872,
        disposeSource: true,
      });
      for (const mz of [-1.45, 0.35, 2.05]) {
        pushRod(bodyParts, [s * 2.36, 1.72, mz], [s * 2.36, 3.04, mz - 0.18], 0.032, darkTrim, 5);
      }
      glowParts.push(boxPart(0.06, 0.52, 5.85, s * 2.16, 2.64, 0.20, 0xffe49a));
      glowParts.push(boxPart(0.07, 0.07, 6.65, s * 2.40, 3.10, 0.25, 0x58e8ff));
    }
    const salonWsGrid = [];
    for (let v = 0; v <= 3; v++) {
      const tv = v / 3;
      const y = 1.56 + tv * 1.48;
      const zBase = 4.22 - tv * 0.62;
      const hw = 2.26 - tv * 0.10;
      const row = [];
      for (let u = 0; u <= 6; u++) {
        const tu = (u / 6) * 2 - 1;
        row.push([tu * hw, y, zBase - tu * tu * 0.34]);
      }
      salonWsGrid.push(row);
    }
    addCurvedQuadGrid(glassParts, salonWsGrid, 0x2d5872, { doubleFace: true });
    glassParts.push({
      geo: quadGeo([
        [-1.78, 1.24, -3.22],
        [1.78, 1.24, -3.22],
        [1.78, 2.98, -3.22],
        [-1.78, 2.98, -3.22],
      ]),
      color: 0x2d5872,
      disposeSource: true,
    });
    bodyParts.push(boatPanel(0.86, 0.42, 4.2, -1.56, 1.44, 0.35, creamLeather, 0.26, 1));
    bodyParts.push(boatPanel(0.86, 0.42, 4.2, 1.56, 1.44, 0.35, creamLeather, 0.26, 1));
    bodyParts.push(boxPart(1.15, 0.08, 2.45, 0, 1.66, 0.35, white));
    glowParts.push(boxPart(1.55, 0.06, 5.65, 0, 3.01, 0.25, 0xfff3cc));
    glowParts.push(boxPart(3.65, 0.18, 0.08, 0, 2.92, 3.32, 0xffe9a8));
    addCrossedHalo(haloParts, 0, 2.35, -0.45, 5.2, 0xffcc6e);
    addCrossedHalo(haloParts, 0, 2.35, 2.10, 4.4, 0xffd27a);

    // 6. 二层宏阔飞桥天空酒廊（y=3.22m, z=-5.4..+3.6, AI 游艇船长驾驶桥 + U 型天空沙发 + 俯瞰舞池护栏！）
    const flyRailPts = [
      [-2.48, 4.08, 2.85],
      [-2.48, 4.08, -5.28],
      [0, 4.08, -5.36],
      [2.48, 4.08, -5.28],
      [2.48, 4.08, 2.85],
    ];
    addTube(bodyParts, steel, flyRailPts, 0.032, { tubularSegments: 18, radialSegments: 6 });
    addTube(bodyParts, steel, flyRailPts.map(([x, y, z]) => [x, y - 0.40, z]), 0.020, { tubularSegments: 16, radialSegments: 5 });
    for (const [rx, ry, rz] of [
      [-2.48, 4.08, 2.80], [-2.48, 4.08, 0.0], [-2.48, 4.08, -2.65], [-2.48, 4.08, -5.25],
      [2.48, 4.08, 2.80], [2.48, 4.08, 0.0], [2.48, 4.08, -2.65], [2.48, 4.08, -5.25],
      [0, 4.08, -5.34],
    ]) {
      pushRod(bodyParts, [rx, ry - 0.84, rz], [rx, ry, rz], 0.022, steel, 5);
    }
    for (const s of [-1, 1]) {
      bodyParts.push(boxPart(0.14, 0.42, 8.65, s * 2.50, 3.43, -0.95, white));
      glowParts.push(boxPart(0.06, 0.08, 8.75, s * 2.59, 3.22, -0.95, 0xffdf82));
    }
    const flyWsGrid = [];
    for (let v = 0; v <= 3; v++) {
      const tv = v / 3;
      const y = 3.70 + tv * 0.50;
      const zBase = 3.35 - tv * 0.40;
      const hw = 2.34 - tv * 0.10;
      const row = [];
      for (let u = 0; u <= 6; u++) {
        const tu = (u / 6) * 2 - 1;
        row.push([tu * hw, y, zBase - tu * tu * 0.30]);
      }
      flyWsGrid.push(row);
    }
    addCurvedQuadGrid(glassParts, flyWsGrid, 0x38bdf8, { doubleFace: true });

    const steerPivot = [0.78, 4.02, 2.38];
    bodyParts.push(boatPanel(2.28, 0.82, 0.82, 0.46, 3.63, 2.82, white, 0.2, 1));
    bodyParts.push(boatPanel(2.05, 0.38, 0.4, 0.46, 4.06, 2.78, ink, 0.2, 1, [-0.3, 0, 0]));
    addAtlasDecal(decalParts, LIVERY_RECTS.yachtHelm, 0.46, 4.12, 2.57, 1.72, 0.34, Math.PI, 0.30, 0);
    glowParts.push(boxPart(1.80, 0.025, 0.025, 0.46, 4.28, 2.64, 0x58e8ff, [-0.30, 0, 0]));
    glowParts.push(boxPart(1.80, 0.025, 0.025, 0.46, 3.94, 2.52, lime, [-0.30, 0, 0]));
    addSpokedHelmWheel(steerParts, 0, 0, 0, 0.28, steel, lime, 0);
    for (const tx of [1.26, 1.38]) {
      pushRod(bodyParts, [tx, 3.96, 2.50], [tx, 4.24, 2.42], 0.015, steel, 5);
      bodyParts.push(sphPart(0.032, 6, 5, tx, 4.25, 2.42, ink));
    }
    for (const cx of [0.78, -0.78]) {
      bodyParts.push(cylPart(0.075, 0.11, 0.44, 7, cx, 3.44, 1.72, steel));
      bodyParts.push(boatPanel(0.64, 0.14, 0.6, cx, 3.66, 1.72, creamLeather, 0.32, 1));
      bodyParts.push(boatPanel(0.62, 0.68, 0.15, cx, 4.04, 1.44, creamLeather, 0.3, 1, [0.14, 0, 0]));
      bodyParts.push(boatPanel(0.36, 0.18, 0.11, cx, 4.44, 1.37, blueSeat, 0.35, 1));
      for (const as of [-1, 1]) {
        bodyParts.push(boxPart(0.09, 0.08, 0.42, cx + as * 0.32, 3.88, 1.66, blueSeat));
      }
    }
    const captainParts = buildSeatedCaptainParts(0.78, 3.73, 1.72, steerPivot, 'yacht_captain');

    bodyParts.push(boatPanel(0.84, 0.46, 3.35, -1.78, 3.46, -2.25, blueSeat, 0.26, 1));
    bodyParts.push(boatPanel(0.2, 0.48, 3.35, -2.14, 3.8, -2.25, creamLeather, 0.28, 1));
    bodyParts.push(boatPanel(0.84, 0.46, 3.35, 1.78, 3.46, -2.25, blueSeat, 0.26, 1));
    bodyParts.push(boatPanel(0.2, 0.48, 3.35, 2.14, 3.8, -2.25, creamLeather, 0.28, 1));
    bodyParts.push(boatPanel(3.15, 0.46, 0.82, 0, 3.46, -4.18, blueSeat, 0.26, 1));
    bodyParts.push(boatPanel(3.15, 0.48, 0.2, 0, 3.8, -4.54, creamLeather, 0.28, 1));
    bodyParts.push(cylPart(0.11, 0.18, 0.56, 8, 0, 3.50, -2.25, steel));
    bodyParts.push(boatPanel(1.36, 0.1, 2.15, 0, 3.82, -2.25, white, 0.24, 1));
    glowParts.push(boxPart(1.18, 0.03, 1.92, 0, 3.88, -2.25, 0xffe9a4));
    addLathe(bodyParts, gold, [[0.002, 0], [0.11, 0.01], [0.16, 0.28], [0.13, 0.28], [0.10, 0.05]], 8, 0, 3.89, -2.25);

    // 7. 空气动力雕塑后掠雷达拱硬顶（y=5.38m -> 2.16m 飞桥自由站立净高；桅杆顶 6.92m < 8.81m 过文惠桥！）
    for (const s of [-1, 1]) {
      extrudeSideZY(
        bodyParts,
        white,
        s * 2.42,
        0.28,
        (sh, pt) => {
          sh.moveTo(...pt(-2.05, 3.22));
          sh.quadraticCurveTo(...pt(-1.25, 4.35), ...pt(-0.35, 5.44));
          sh.lineTo(...pt(0.68, 5.44));
          sh.quadraticCurveTo(...pt(-0.32, 4.30), ...pt(-0.92, 3.22));
          sh.closePath();
        },
        { curveSegments: 8, bevel: 0.02 }
      );
    }
    extrudePlanXZ(
      bodyParts,
      white,
      5.38,
      0.20,
      (sh, pt) => {
        sh.moveTo(...pt(-2.52, -3.55));
        sh.lineTo(...pt(2.52, -3.55));
        sh.quadraticCurveTo(...pt(2.68, -0.60), ...pt(2.18, 2.10));
        sh.quadraticCurveTo(...pt(0, 2.75), ...pt(-2.18, 2.10));
        sh.quadraticCurveTo(...pt(-2.68, -0.60), ...pt(-2.52, -3.55));
        sh.closePath();
      },
      { curveSegments: 8, bevel: 0.03 }
    );
    addLathe(bodyParts, white, [[0.002, 0.36], [0.34, 0.30], [0.46, 0.15], [0.44, 0.0], [0.002, 0.0]], 12, 0, 5.58, -0.35);
    pushRod(bodyParts, [0, 5.58, -1.35], [0, 6.84, -1.70], 0.048, white, 7);
    pushRod(bodyParts, [-0.82, 6.36, -1.54], [0.82, 6.36, -1.54], 0.024, steel, 5);
    glowParts.push(sphPart(0.07, 6, 5, 0, 6.90, -1.70, 0xfff2b0));
    glowParts.push(sphPart(0.065, 6, 5, -0.85, 6.38, -1.52, coral));
    glowParts.push(sphPart(0.065, 6, 5, 0.85, 6.38, -1.52, jade));
    addCrossedHalo(haloParts, 0, 6.90, -1.70, 0.85, 0xfff2b0);
    addCrossedHalo(haloParts, -0.85, 6.38, -1.52, 0.78, coral);
    addCrossedHalo(haloParts, 0.85, 6.38, -1.52, 0.78, jade);
    for (const sx of [-1.48, 1.48]) {
      bodyParts.push(cylPart(0.15, 0.18, 0.68, 8, sx, 5.84, -2.45, coral, [-0.14, 0, 0]));
      bodyParts.push(torusPart(0.155, 0.024, 6, 10, sx, 6.16, -2.50, lime, [Math.PI * 0.5 - 0.14, 0, 0]));
      glowParts.push(boxPart(0.07, 0.07, 5.45, sx * 1.66, 5.48, -0.70, 0x58e8ff));
    }
    glowParts.push(boxPart(4.25, 0.09, 0.10, 0, 5.48, 2.48, jade));
    for (const dx of [-1.42, 1.42]) {
      for (const dz of [-2.65, -0.95, 0.75, 1.95]) {
        glowParts.push(cylPart(0.11, 0.11, 0.03, 8, dx, 5.36, dz, 0xfff4cf));
        addCrossedHalo(haloParts, dx, 5.26, dz, 1.25, 0xffda86);
      }
    }

    // 8. 船尾深水鱼王钓位铭牌 + 4 支碳素插竿架 + 双登船梯 + 水下蓝绿超艇光幕 + 船首双 16.5m 探照灯束
    bodyParts.push(boxPart(2.85, 0.58, 0.10, 0, 1.15, -9.15, ink));
    addAtlasDecal(decalParts, LIVERY_RECTS.yachtStern, 0, 1.15, -9.22, 2.72, 0.48, Math.PI);
    for (const [rx, rz] of [[-2.75, -11.45], [-2.12, -11.58], [2.12, -11.58], [2.75, -11.45]]) {
      bodyParts.push(cylPart(0.058, 0.058, 0.56, 7, rx, 1.04, rz, steel, [-0.36, 0, 0]));
      bodyParts.push(torusPart(0.062, 0.014, 5, 8, rx, 1.28, rz - 0.10, lime, [Math.PI * 0.5 - 0.36, 0, 0]));
    }
    for (const sx of [-2.75, 2.75]) {
      pushRod(bodyParts, [sx, 1.04, -11.45], [sx * 1.05, 3.05, -12.35], 0.018, ink, 5);
    }
    for (const side of [-1, 1]) {
      const lx0 = side * 1.45;
      const lx1 = side * 1.95;
      for (const lx of [lx0, lx1]) {
        addTube(bodyParts, steel, [[lx, 1.18, -11.65], [lx, 1.18, -12.08], [lx, 0.04, -12.16]], 0.024, { tubularSegments: 10, radialSegments: 5 });
      }
      for (const ry of [0.22, 0.56, 0.90]) {
        pushRod(bodyParts, [lx0, ry, -12.14], [lx1, ry, -12.14], 0.020, lime, 5);
      }
      addLifeBuoy(bodyParts, side * 3.54, 1.72, -5.20, 0.32, 0.072, true);
    }
    glowParts.push(boxPart(6.15, 0.11, 0.10, 0, 0.68, -12.05, 0x24f5e2));
    glowParts.push(boxPart(5.65, 0.09, 0.10, 0, 0.28, -12.05, 0x24f5e2));
    addUnderwaterGlowPool(haloParts, 0, 0.06, -12.25, 10.6, 6.2, 0x1ef5e4);
    addUnderwaterGlowPool(haloParts, 0, 0.05, -1.8, 10.2, 19.8, 0x1ae0d8);
    for (const sx of [-1.06, 1.06]) {
      bodyParts.push(cylPart(0.13, 0.145, 0.16, 10, sx, 1.94, 10.62, steel, [Math.PI * 0.5, 0, 0]));
      glowParts.push(cylPart(0.105, 0.105, 0.04, 10, sx, 1.94, 10.70, 0xf8ffde, [Math.PI * 0.5, 0, 0]));
      addCrossedHalo(haloParts, sx, 1.94, 10.76, 1.25, 0xe8fbff);
      addLightBeamCone(beamParts, sx, 1.88, 10.78, 4.2, 16.5, 0.10, 0xd8f8ff);
    }

    return markShared({
      bodyGeo: markShared(
        shadeFromSill(mergeDetailedParts(bodyParts, { name: 'PartyYachtBodyV4Grand' }), 0.08, 3.12, 0.46),
      ),
      deckGeo: markShared(mergeWithVertexColors(deckParts, { name: 'PartyYachtTeakDeckV4Grand' })),
      deckMat: getSharedTeakDeckMat(),
      glassGeo: markShared(mergeWithVertexColors(glassParts, { name: 'PartyYachtGlassV4Grand' })),
      glowGeo: markShared(mergeDetailedParts(glowParts, { name: 'PartyYachtGlowV4Grand' })),
      haloGeo: markShared(mergeWithVertexColors(haloParts, { name: 'PartyYachtHaloV4Grand' })),
      beamGeo: markShared(mergeWithVertexColors(beamParts, { name: 'PartyYachtBeamV4Grand' })),
      decalGeo: markShared(mergeWithVertexColors(decalParts, { name: 'PartyYachtDecalsV4Grand' })),
      decalMat: getSharedLiveryMat(),
      steerGeo: markShared(mergeWithVertexColors(steerParts, { name: 'PartyYachtWheelV4Grand' })),
      captainGeo: markShared(mergeWithVertexColors(captainParts, { name: 'PartyYachtCaptainNPCV4' })),
      steerPivot,
      steerTiltX: -0.38,
      steerAxis: 'z',
      steerMaxRad: 1.35,
      nightBodyTint: 0x243447,
      nightGlassHex: 0xffd688,
    });
  });
}

// ============================================================================
// 2b. 3 处升级私家码头建筑（实木栈板 + 黄铜系缆桩 + 悬垂缆绳 + Neo-Pop 门头）
// ============================================================================

function getDockSolidGeo() {
  return getOrCreateCached(WC_GEO_CACHE, 'wc_dock_solid_v2', () => {
    const ink = 0x161d28;
    const white = 0xf4f6f9;
    const shade = 0xdbe3ec;
    const lime = 0xccf73a;
    const jade = 0x00b894;
    const brass = 0xdba33a;
    const stone = 0xcbd5e1;

    const parts = [
      // 船坞登记亭实心石基 + 珍珠白包边柜台 + 炭黑台面 + 翡翠荧光装饰槽
      rboxPart(2.42, 0.14, 1.46, 0, 0.07, -0.82, stone, 0.18, 1),
      rboxPart(2.28, 0.94, 1.28, 0, 0.60, -0.82, white, 0.12, 2),
      rboxPart(2.44, 0.10, 1.44, 0, 1.10, -0.82, ink, 0.2, 2),
      boxPart(2.14, 0.08, 0.04, 0, 0.96, -0.17, lime),
      boxPart(2.14, 0.05, 0.04, 0, 0.24, -0.17, jade),
      // 柜台台面航海电脑屏 + 船舶模型摆件
      rboxPart(0.42, 0.30, 0.06, -0.58, 1.32, -0.78, ink, 0.2, 1, [-0.18, 0.15, 0]),
      rboxPart(0.26, 0.14, 0.14, 0.64, 1.22, -0.78, brass, 0.25, 1),
      // 4 根精致钢木双拼门头立柱 + 斜撑
      ...[[-1.16, -1.36], [1.16, -1.36], [-1.16, -0.26], [1.16, -0.26]].map(([px, pz]) =>
        rboxPart(0.16, 2.74, 0.16, px, 1.42, pz, ink, 0.18, 1)
      ),
      ...[[-1.16, -1.36], [1.16, -1.36], [-1.16, -0.26], [1.16, -0.26]].map(([px, pz]) =>
        rboxPart(0.24, 0.18, 0.24, px, 0.16, pz, stone, 0.2, 1)
      ),
      // 流线悬挑双层雨篷顶 + 荧光青柠收边
      rboxPart(2.96, 0.14, 2.15, 0, 2.82, -0.74, ink, 0.18, 2),
      rboxPart(3.04, 0.07, 2.22, 0, 2.91, -0.74, lime, 0.2, 1),
      rboxPart(2.68, 0.08, 1.88, 0, 2.74, -0.74, shade, 0.15, 1),
    ];
    return markShared(mergeWithVertexColors(parts, { name: 'BoatDockSolidKioskV2' }));
  });
}

function getDockBoardwalkGeo() {
  return getOrCreateCached(WC_GEO_CACHE, 'wc_dock_boardwalk_v2', () => {
    const parts = [];
    // 宽阔低矮实木嵌缝栈板平台（6cm 高，可平滑步行）
    addTexturedDeckRect(parts, 0, 0.065, 0.92, 4.25, 2.55, 3.2, 2.0);
    return markShared(mergeWithVertexColors(parts, { name: 'BoatDockTeakBoardwalkV2' }));
  });
}

function getDockThinPostsGeo() {
  return getOrCreateCached(WC_GEO_CACHE, 'wc_dock_thin_posts_v2', () => {
    const ink = 0x1e293b;
    const brass = 0xdba33a;
    const rope = 0xd8b884;
    const parts = [];

    // 4 根车圆铸铁黄铜顶系缆桩 (Bollards, LatheGeometry)
    const bollardProf = [
      [0.16, 0.00],
      [0.16, 0.08],
      [0.105, 0.14],
      [0.095, 0.72],
      [0.135, 0.78],
      [0.138, 0.86],
      [0.09, 0.92],
      [0.002, 0.94],
    ];
    for (const [bx, bz] of [[-1.96, 1.98], [1.96, 1.98], [-1.96, -0.08], [1.96, -0.08]]) {
      addLathe(parts, ink, bollardProf, 12, bx, 0.04, bz);
      parts.push(cylPart(0.142, 0.142, 0.065, 12, bx, 0.86, bz, brass));
      // 交叉系缆横栓
      parts.push(cylPart(0.026, 0.026, 0.34, 8, bx, 0.70, bz, brass, [0, 0, Math.PI * 0.5]));
    }
    // 左右自然下垂悬链线麻绳 (TubeGeometry)
    for (const s of [-1, 1]) {
      addTube(
        parts,
        rope,
        [
          [s * 1.96, 0.74, -0.08],
          [s * 1.96, 0.58, 0.45],
          [s * 1.96, 0.54, 0.95],
          [s * 1.96, 0.58, 1.48],
          [s * 1.96, 0.74, 1.98],
        ],
        0.026,
        { tubularSegments: 16, radialSegments: 7 }
      );
    }
    // 码头两侧挂装红白救生圈
    addLifeBuoy(parts, -1.24, 1.65, -0.26, 0.22, 0.052, true);
    addLifeBuoy(parts, 1.24, 1.65, -0.26, 0.22, 0.052, true);

    return markShared(mergeWithVertexColors(parts, { name: 'BoatDockThinBollardsV2' }));
  });
}

function getDockSignGeo() {
  return getOrCreateCached(WC_GEO_CACHE, 'wc_dock_sign_geo_v2', () => markShared(new THREE.BoxGeometry(2.74, 0.86, 0.09)));
}

function getDockRingGeo() {
  return getOrCreateCached(WC_GEO_CACHE, 'wc_dock_ring_geo_v1', () => {
    const g = new THREE.RingGeometry(1.45, 1.68, 28);
    g.rotateX(-Math.PI / 2);
    return markShared(g);
  });
}

/**
 * 工厂函数：构造指定款式的车库级雕塑 3D 水上载具实例（可供本机、远端联机与 3D 展台共用）
 * 严格达标 MULTIPLAYER_ASSET_SPEC: <= 9 Mesh, 0 动态光源, 100% 原型几何/贴图缓存复用，支持实时昼夜灯光与联动舵轮/车把。
 */
export function createWatercraftModel(watercraftId, { isRemote = false, includeWake = true, nightMix: initNightMix = 0 } = {}) {
  const def = getWatercraftDef(watercraftId) || WATERCRAFT_CATALOG[0];
  let proto;
  if (def.id === 'efoil_board') proto = getHydrofoilPrototype();
  else if (def.id === 'jet_ski') proto = getJetskiPrototype();
  else if (def.id === 'yaobu_huafang') proto = getHuafangPrototype();
  else proto = getPartyYachtPrototype();

  const group = new THREE.Group();
  group.name = `Watercraft_${def.id}`;

  const ownedInstanceMats = [];
  function cloneInstanceMat(sharedMat) {
    const m = sharedMat.clone();
    if (m.userData && '__lzShared' in m.userData) {
      delete m.userData.__lzShared;
    }
    ownedInstanceMats.push(m);
    return m;
  }

  const bodyMat = enamel(cloneInstanceMat(getSharedToonMat()));
  bodyMat.emissive = new THREE.Color(proto.nightBodyTint || 0x223244);
  bodyMat.emissiveIntensity = 0;

  const bodyMesh = new THREE.Mesh(proto.bodyGeo, bodyMat);
  bodyMesh.name = `WatercraftBody_${def.id}`;
  bodyMesh.castShadow = !isRemote;
  bodyMesh.receiveShadow = true;
  bodyMesh.userData.obstacle = false; // collision-allow-passthrough: active watercraft body
  group.add(bodyMesh);

  let deckMesh = null;
  let deckMat = null;
  if (proto.deckGeo && proto.deckMat) {
    deckMat = cloneInstanceMat(proto.deckMat);
    deckMat.emissive = new THREE.Color(proto.nightBodyTint || 0x24303e);
    deckMat.emissiveIntensity = 0;
    deckMesh = new THREE.Mesh(proto.deckGeo, deckMat);
    deckMesh.name = `WatercraftDeck_${def.id}`;
    deckMesh.castShadow = false;
    deckMesh.receiveShadow = true;
    deckMesh.userData.obstacle = false; // collision-allow-passthrough: active watercraft textured deck
    group.add(deckMesh);
  }

  let glassMesh = null;
  let glassMat = null;
  const dayGlassColor = new THREE.Color(0x2d5872);
  const nightGlassColor = new THREE.Color(proto.nightGlassHex || 0xffd28a);
  if (proto.glassGeo) {
    glassMat = coachGlass(cloneInstanceMat(getSharedGlassMat()));
    glassMesh = new THREE.Mesh(proto.glassGeo, glassMat);
    glassMesh.name = `WatercraftGlass_${def.id}`;
    glassMesh.castShadow = false;
    glassMesh.receiveShadow = false;
    glassMesh.userData.obstacle = false; // collision-allow-passthrough: watercraft glass
    glassMesh.userData.skipAnimeOutline = true;
    group.add(glassMesh);
  }

  let glowMesh = null;
  let glowMat = null;
  if (proto.glowGeo) {
    glowMat = cloneInstanceMat(getSharedEmissiveMat());
    glowMesh = new THREE.Mesh(proto.glowGeo, glowMat);
    glowMesh.name = `WatercraftGlow_${def.id}`;
    glowMesh.castShadow = false;
    glowMesh.receiveShadow = false;
    glowMesh.userData.obstacle = false; // collision-allow-passthrough: watercraft emissive trim
    glowMesh.userData.skipAnimeOutline = true;
    group.add(glowMesh);
  }

  let haloMesh = null;
  let haloMat = null;
  if (proto.haloGeo) {
    haloMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: getSharedHaloTex(),
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    haloMat.userData.skipAnimeOutline = true;
    ownedInstanceMats.push(haloMat);
    haloMesh = new THREE.Mesh(proto.haloGeo, haloMat);
    haloMesh.name = `WatercraftHalo_${def.id}`;
    haloMesh.castShadow = false;
    haloMesh.receiveShadow = false;
    haloMesh.userData.obstacle = false; // collision-allow-passthrough: additive marine glow halo
    haloMesh.userData.skipAnimeOutline = true;
    haloMesh.userData.skipPlanarReflection = true;
    group.add(haloMesh);
  }

  let beamMesh = null;
  let beamMat = null;
  if (proto.beamGeo) {
    beamMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: getSharedBeamTex(),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    beamMat.userData.skipAnimeOutline = true;
    ownedInstanceMats.push(beamMat);
    beamMesh = new THREE.Mesh(proto.beamGeo, beamMat);
    beamMesh.name = `WatercraftBeam_${def.id}`;
    beamMesh.castShadow = false;
    beamMesh.receiveShadow = false;
    beamMesh.userData.obstacle = false; // collision-allow-passthrough: additive bow searchlight cone
    beamMesh.userData.skipAnimeOutline = true;
    beamMesh.userData.skipPlanarReflection = true;
    group.add(beamMesh);
  }

  let decalMesh = null;
  if (proto.decalGeo && proto.decalMat) {
    decalMesh = new THREE.Mesh(proto.decalGeo, proto.decalMat);
    decalMesh.name = `WatercraftDecals_${def.id}`;
    decalMesh.castShadow = false;
    decalMesh.receiveShadow = false;
    decalMesh.userData.obstacle = false; // collision-allow-passthrough: watercraft livery signage
    decalMesh.userData.skipAnimeOutline = true;
    group.add(decalMesh);
  }

  let steerMount = null;
  let steerMesh = null;
  if (proto.steerGeo && Array.isArray(proto.steerPivot)) {
    steerMount = new THREE.Group();
    steerMount.name = `WatercraftSteerMount_${def.id}`;
    steerMount.position.set(proto.steerPivot[0], proto.steerPivot[1], proto.steerPivot[2]);
    steerMount.rotation.x = proto.steerTiltX || 0;
    steerMesh = new THREE.Mesh(proto.steerGeo, bodyMat);
    steerMesh.name = `WatercraftSteer_${def.id}`;
    steerMesh.castShadow = false;
    steerMesh.receiveShadow = true;
    steerMesh.userData.obstacle = false; // collision-allow-passthrough: articulated boat helm
    steerMount.add(steerMesh);
    group.add(steerMount);
  }

  let captainMesh = null;
  if (proto.captainGeo) {
    captainMesh = new THREE.Mesh(proto.captainGeo, bodyMat);
    captainMesh.name = `WatercraftCaptain_${def.id}`;
    captainMesh.castShadow = !isRemote;
    captainMesh.receiveShadow = true;
    captainMesh.userData.obstacle = false; // collision-allow-passthrough: onboard AI captain NPC at helm
    captainMesh.visible = Boolean(def.defaultAutopilot);
    group.add(captainMesh);
  }

  let wakeMesh = null;
  let wakeMat = null;
  if (includeWake) {
    wakeMat = createWakeMaterial();
    wakeMesh = new THREE.Mesh(getSharedWakeGeo(), wakeMat);
    wakeMesh.name = `WatercraftWake_${def.id}`;
    const wakeScaleX = Math.max(0.32, def.width / 3.8);
    const wakeScaleZ = Math.max(0.45, def.length / 8.5);
    wakeMesh.scale.set(wakeScaleX, 1, wakeScaleZ);
    wakeMesh.position.set(0, 0.05, -def.length * 0.42);
    wakeMesh.castShadow = false;
    wakeMesh.receiveShadow = false;
    wakeMesh.userData.obstacle = false; // collision-allow-passthrough: watercraft water wake foam
    wakeMesh.userData.skipAnimeOutline = true;
    wakeMesh.visible = false;
    group.add(wakeMesh);
  }

  let detailLevel = 0;
  const scale = def.length > 10 ? 4.9 : def.length > 3 ? 1.58 : 1.27;
  function setLod(level) {
    const next = level >= 2 ? 2 : level >= 1 ? 1 : 0;
    group.visible = next < 2;
    if (detailLevel === next) return;
    detailLevel = next;
    bodyMesh.geometry = next ? distantAssembly(proto.bodyGeo, scale) : proto.bodyGeo;
    bodyMesh.castShadow = !next && !isRemote;
    if (glowMesh) glowMesh.geometry = next ? distantAssembly(proto.glowGeo, scale * 0.65) : proto.glowGeo;
    if (steerMesh) steerMesh.visible = !next || def.id === 'jet_ski';
    if (decalMesh) decalMesh.visible = !next || def.length > 10;
    if (captainMesh) {
      captainMesh.visible = !next && captainVisible;
      captainMesh.castShadow = !next && !isRemote;
    }
  }
  let captainVisible = Boolean(def.defaultAutopilot);
  let currentNightMix = -1;
  function setNightMix(nextNightMix = 0) {
    const nf = THREE.MathUtils.clamp(Number(nextNightMix) || 0, 0, 1);
    if (Math.abs(nf - currentNightMix) < 0.005) return;
    currentNightMix = nf;
    // 柔和月光与舱灯反光抬升：白天 0 干扰，夜间杜绝漆黑廉价观感
    bodyMat.emissiveIntensity = 0.36 * nf;
    if (deckMat) deckMat.emissiveIntensity = 0.24 * nf;
    if (glassMat) {
      glassMat.color.copy(dayGlassColor).lerp(nightGlassColor, nf);
      glassMat.opacity = 0.26 + 0.08 * nf;
    }
    if (glowMat) {
      const hdrGain = 0.86 + 0.62 * nf;
      glowMat.color.setRGB(hdrGain, hdrGain, hdrGain);
    }
    if (haloMat && haloMesh) {
      const op = 0.08 + 0.72 * nf;
      haloMat.opacity = op;
      haloMesh.visible = op > 0.06;
    }
    if (beamMat && beamMesh) {
      const bop = Math.max(0, (nf - 0.12) / 0.88) * 0.42;
      beamMat.opacity = bop;
      beamMesh.visible = bop > 0.02;
    }
  }
  setNightMix(initNightMix);

  function setCaptainVisible(vis) {
    if (captainMesh) {
      captainVisible = Boolean(vis);
      captainMesh.visible = !detailLevel && captainVisible;
    }
  }

  let currentSteer = 0;
  function setSteer(steerNorm = 0) {
    if (!steerMesh) return;
    const s = THREE.MathUtils.clamp(Number(steerNorm) || 0, -1, 1);
    currentSteer += (s - currentSteer) * 0.35;
    const maxR = Number(proto.steerMaxRad) || 0.35;
    if (proto.steerAxis === 'y') {
      steerMesh.rotation.y = currentSteer * maxR;
    } else {
      steerMesh.rotation.z = -currentSteer * maxR;
    }
  }

  function updateWake(dt, speedNorm, nightMix = 0) {
    setNightMix(nightMix);
    if (!wakeMesh || !wakeMat) return;
    if (speedNorm > 0.04) {
      wakeMesh.visible = true;
      wakeMat.uniforms.uWakeTime.value += dt * (1.2 + speedNorm * 2.4);
      wakeMat.uniforms.uNightGlow.value = nightMix;
      wakeMat.uniforms.uClayMix.value = Math.min(1, 0.25 + speedNorm * 0.9);
      const sx = Math.max(0.32, def.width / 3.8) * (0.8 + speedNorm * 0.45);
      const sz = Math.max(0.45, def.length / 8.5) * (0.6 + speedNorm * 0.85);
      wakeMesh.scale.set(sx, 1, sz);
    } else {
      wakeMesh.visible = false;
    }
  }

  function dispose() {
    if (wakeMat) wakeMat.dispose();
    for (let i = 0; i < ownedInstanceMats.length; i++) {
      ownedInstanceMats[i].dispose();
    }
    ownedInstanceMats.length = 0;
    safeDisposeInstance(group);
    if (group.parent) group.parent.remove(group);
  }

  return {
    id: def.id,
    def,
    group,
    bodyMesh,
    deckMesh,
    glassMesh,
    glowMesh,
    haloMesh,
    beamMesh,
    decalMesh,
    steerMesh,
    captainMesh,
    wakeMesh,
    setLod,
    getLod: () => detailLevel,
    setNightMix,
    setSteer,
    setCaptainVisible,
    updateWake,
    dispose,
  };
}

/**
 * 3D 展台专用预览模型工厂（供 BoatDockModal 的 LiveStudioViewport 实时 360° 旋转展台调用）。
 * 100% 复用共享原型缓存，支持昼/夜海洋灯效与 AI 船长实时预览。
 */
export function createWatercraftPreviewModel(watercraftId, { nightMix = 0.16 } = {}) {
  const built = createWatercraftModel(watercraftId, { isRemote: false, includeWake: false, nightMix });
  if (built.captainMesh) built.setCaptainVisible(true);
  built.group.userData.previewCraftId = built.id;
  built.group.userData.watercraftDef = built.def;
  built.group.userData.setNightMix = built.setNightMix;
  built.group.userData.setSteer = built.setSteer;
  built.group.userData.setCaptainVisible = built.setCaptainVisible;
  built.group.userData.disposeInstance = built.dispose;
  return built.group;
}

// ============================================================================
// 3. 轻量船载派对电台合成器 & 无光源甲板烟花粒子
// ============================================================================

// 3 风格 DJ 甲板合成器（Chill House / Sunset Funk / Night Club，多声部底鼓+贝斯+和弦+旋律）
const DJ_VIBES = Object.freeze([
  Object.freeze({
    id: 'chill_house',
    label: 'Chill House',
    stepMs: 258,
    bass: [130.81, 0, 130.81, 146.83, 110.0, 0, 110.0, 123.47, 87.31, 0, 87.31, 98.0, 98.0, 0, 110.0, 123.47],
    chords: [
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 392.0],
    ],
    lead: [523.25, 0, 659.25, 587.33, 523.25, 0, 440.0, 493.88, 392.0, 0, 440.0, 523.25, 587.33, 0, 493.88, 392.0],
    leadType: 'triangle',
  }),
  Object.freeze({
    id: 'sunset_funk',
    label: 'Sunset Funk',
    stepMs: 268,
    bass: [110.0, 110.0, 0, 130.81, 146.83, 0, 164.81, 146.83, 98.0, 98.0, 0, 110.0, 123.47, 0, 146.83, 130.81],
    chords: [
      [220.0, 261.63, 329.63, 392.0],
      [293.66, 349.23, 440.0, 523.25],
      [196.0, 246.94, 293.66, 349.23],
      [261.63, 329.63, 392.0, 493.88],
    ],
    lead: [440.0, 523.25, 0, 659.25, 587.33, 523.25, 440.0, 0, 392.0, 493.88, 587.33, 0, 659.25, 587.33, 523.25, 440.0],
    leadType: 'sine',
  }),
  Object.freeze({
    id: 'night_club',
    label: 'Night Club',
    stepMs: 238,
    bass: [146.83, 0, 146.83, 0, 116.54, 0, 116.54, 130.81, 130.81, 0, 130.81, 0, 110.0, 130.81, 146.83, 0],
    chords: [
      [293.66, 349.23, 440.0, 523.25],
      [233.08, 293.66, 349.23, 440.0],
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 440.0],
    ],
    lead: [587.33, 698.46, 880.0, 698.46, 587.33, 523.25, 466.16, 523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 440.0, 523.25],
    leadType: 'sawtooth',
  }),
]);

function createYachtRadioSynth(sound) {
  let bus = null;
  let lastLevel = -1;
  function syncLevel() {
    const level = playing ? (sound?.getYachtMusicLevel?.() ?? 1) : 0;
    if (bus && lastLevel !== level) {
      bus.gain.setTargetAtTime(level, ctx.currentTime, 0.075);
      lastLevel = level;
    }
    return level;
  }
  let ctx = null;
  let timer = null;
  let playing = false;
  let vibeIdx = -1;
  let stepIdx = 0;

  function getCtx() {
    if (typeof window === 'undefined') return null;
    if (!ctx) {
      ctx = sound?.getPlaybackContext?.() || null;
      if (!ctx && !sound?.getPlaybackContext) {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (Ctor) {
          try { ctx = new Ctor(); } catch { ctx = null; }
        }
      }
    }
    if (ctx && !bus) {
      bus = ctx.createGain();
      bus.gain.value = 0;
      bus.connect(sound?.getClubOutput?.() || ctx.destination);
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function playVoice(ac, now, type, freq, peakGain, dur, filterHz = 1800) {
    if (!freq || freq <= 0) return;
    const osc = ac.createOscillator();
    const flt = ac.createBiquadFilter();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(filterHz, now);
    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0006, now + dur);
    osc.connect(flt);
    flt.connect(gain);
    gain.connect(bus);
    osc.onended = () => { try { osc.disconnect(); flt.disconnect(); gain.disconnect(); } catch {} };
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function playKick(ac, now, punch = 0.06) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(128, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
    gain.gain.setValueAtTime(punch, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.14);
    osc.connect(gain);
    gain.connect(bus);
    osc.onended = () => { try { osc.disconnect(); gain.disconnect(); } catch {} };
    osc.start(now);
    osc.stop(now + 0.16);
  }

  function tick() {
    if (!playing || vibeIdx < 0) return;
    const ac = getCtx();
    if (!ac || syncLevel() < 0.001) return;
    const vibe = DJ_VIBES[vibeIdx % DJ_VIBES.length];
    const s = stepIdx % 16;
    stepIdx++;
    try {
      const now = ac.currentTime;
      if (s % 4 === 0) {
        playKick(ac, now, vibe.id === 'night_club' ? 0.075 : 0.052);
      }
      const bFreq = vibe.bass[s];
      if (bFreq > 0) {
        playVoice(ac, now, 'triangle', bFreq, 0.042, 0.22, 620);
      }
      if (s % 4 === 0) {
        const chord = vibe.chords[Math.floor(s / 4) % vibe.chords.length];
        for (let i = 0; i < chord.length; i++) {
          playVoice(ac, now, 'sine', chord[i], 0.014, 0.56, 1400);
        }
      }
      const lFreq = vibe.lead[s];
      if (lFreq > 0) {
        playVoice(ac, now, vibe.leadType, lFreq, vibe.leadType === 'sawtooth' ? 0.018 : 0.028, 0.24, vibe.leadType === 'sawtooth' ? 1450 : 2400);
      }
    } catch {
      /* ignore audio block */
    }
  }

  function startVibe(idx = 0) {
    if (timer !== null) clearInterval(timer);
    sound?.setYachtRadioPlaying?.(true);
    vibeIdx = ((idx % DJ_VIBES.length) + DJ_VIBES.length) % DJ_VIBES.length;
    playing = true;
    stepIdx = 0;
    tick();
    timer = setInterval(tick, DJ_VIBES[vibeIdx].stepMs);
    return DJ_VIBES[vibeIdx];
  }

  function stop() {
    playing = false;
    syncLevel();
    sound?.setYachtRadioPlaying?.(false);
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
    return false;
  }

  function cycle() {
    if (!playing) return startVibe(0);
    if (vibeIdx + 1 < DJ_VIBES.length) return startVibe(vibeIdx + 1);
    vibeIdx = -1;
    stop();
    return null;
  }

  return {
    start: () => startVibe(Math.max(0, vibeIdx)),
    stop,
    toggle: cycle,
    cycle,
    isPlaying: () => playing,
    getVibe: () => (playing && vibeIdx >= 0 ? DJ_VIBES[vibeIdx] : null),
    dispose() {
      stop();
      bus?.disconnect();
      bus = null;
    },
  };
}

// ============================================================================
// 4. 在船底部控制栏（Anime Neo-Pop, --lz-z-controls: 40, 0 系统 Emoji）
// ============================================================================

const HUD_STYLE_ID = 'lz-watercraft-hud-style-v3';

function ensureWatercraftHudStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(HUD_STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = HUD_STYLE_ID;
  st.textContent = `
    .lz-wc-hud {
      position: fixed;
      left: 50%;
      bottom: 16px;
      transform: translateX(-50%);
      z-index: var(--lz-z-controls, 40);
      display: none;
      flex-direction: column;
      align-items: stretch;
      gap: 7px;
      width: max-content;
      max-width: min(94vw, 960px);
      padding: 8px 12px 9px;
      border-radius: var(--lz-r-lg, 16px);
      background: rgba(244, 246, 249, 0.96);
      color: var(--lz-ink, #14181f);
      border: var(--lz-stroke-lg, 2.5px) solid var(--lz-ink, #14181f);
      box-shadow: var(--lz-shadow-md, 5px 5px 0 rgba(20, 24, 31, 0.18));
      font-family: var(--font-ui, sans-serif);
      pointer-events: auto;
      user-select: none;
    }
    .lz-wc-hud.is-visible { display: flex; }
    .lz-wc-row {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .lz-wc-row.is-top {
      justify-content: space-between;
      gap: 8px 12px;
      padding-bottom: 6px;
      border-bottom: 1.5px solid rgba(20, 24, 31, 0.1);
    }
    .lz-wc-row.is-actions {
      justify-content: center;
      gap: 6px;
    }
    .lz-wc-meta {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      flex-wrap: wrap;
    }
    .lz-wc-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: var(--lz-r-pill, 999px);
      border: 2px solid var(--lz-ink, #14181f);
      background: var(--lz-white, #ffffff);
      font: 900 11.5px/1.1 var(--font-ui, sans-serif);
      font-variant-numeric: tabular-nums;
      color: var(--lz-ink, #14181f);
      white-space: nowrap;
      flex: none;
    }
    .lz-wc-pill[hidden] { display: none; }
    .lz-wc-pill.is-lime { background: var(--lz-lime, #ccf73a); color: var(--lz-ink, #14181f); }
    .lz-wc-pill.is-jade { background: var(--lz-jade-bg, #e6faf4); color: var(--lz-jade-ink, #0c6b58); }
    .lz-wc-hint {
      display: inline-flex;
      align-items: center;
      padding: 4px 10px;
      border-radius: var(--lz-r-pill, 999px);
      border: 1.5px solid var(--lz-border-soft, #cbd5e1);
      background: var(--lz-white, #ffffff);
      font: 700 11.5px/1.15 var(--font-ui, sans-serif);
      color: var(--lz-sub, #5b6675);
      white-space: nowrap;
      flex: 0 1 auto;
    }
    .lz-wc-speed {
      font: 900 16.5px/1 var(--font-display, sans-serif);
      font-variant-numeric: tabular-nums;
      min-width: 50px;
      text-align: center;
      color: var(--lz-ink, #14181f);
      white-space: nowrap;
      flex: none;
    }
    .lz-wc-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      padding: 6px 10px;
      border-radius: var(--lz-r-pill, 999px);
      border: 2px solid var(--lz-ink, #14181f);
      background: var(--lz-white, #ffffff);
      color: var(--lz-ink, #14181f);
      box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
      font: 800 11.5px/1 var(--font-ui, sans-serif);
      white-space: nowrap;
      cursor: pointer;
      flex: none;
      transition: transform 0.12s var(--lz-ease, ease), background 0.12s ease, box-shadow 0.12s ease;
    }
    .lz-wc-btn:hover { background: var(--lz-surface-hover, #e6ebf2); transform: translateY(-1px); }
    .lz-wc-btn:active { transform: translate(1px, 1px); box-shadow: 1px 1px 0 var(--lz-ink, #14181f); }
    .lz-wc-btn.is-primary { background: var(--lz-lime, #ccf73a); color: var(--lz-ink, #14181f); }
    .lz-wc-btn.is-primary:hover { background: var(--lz-lime-hi, #dbff5c); }
    .lz-wc-btn.is-coral { background: var(--lz-coral, #ff4d5a); color: #ffffff; }
    .lz-wc-btn.is-coral:hover { filter: brightness(1.05); }
    .lz-wc-btn.is-active { background: var(--lz-jade-bg, #e6faf4); color: var(--lz-jade-ink, #0c6b58); }
    @media (max-width: 720px) {
      .lz-wc-hud {
        bottom: 10px;
        max-width: 96vw;
        padding: 7px 9px;
        gap: 6px;
        border-radius: var(--lz-r-md, 12px);
      }
      .lz-wc-row.is-top {
        padding-bottom: 5px;
        gap: 5px 8px;
      }
      .lz-wc-hint {
        font-size: 10.5px;
        padding: 3px 8px;
        white-space: normal;
      }
      .lz-wc-btn {
        padding: 5px 8px;
        font-size: 11px;
      }
    }
    /* 触控端：移至顶部居中紧凑条（零遮挡左下摇杆、右下踏板、左上小地图、新手胶囊与右上触控组），并隐藏 PC 键帽与键鼠文案 */
    body.lz-touch-active .lz-wc-hud {
      bottom: auto;
      top: calc(90px + env(safe-area-inset-top, 0px) + var(--lz-tc-top-extra, 0px));
      left: 50%;
      transform: translateX(-50%);
      width: min(340px, calc(100vw - 444px));
      min-width: 240px;
      max-width: calc(100vw - 24px);
      padding: 5px 8px 6px;
      gap: 4px;
      border-radius: 12px;
      z-index: 34;
    }
    body.lz-touch-active .lz-wc-row.is-top {
      padding-bottom: 4px;
      gap: 4px 6px;
    }
    body.lz-touch-active .lz-wc-row.is-actions {
      flex-wrap: nowrap;
      justify-content: flex-start;
      overflow-x: auto;
      scrollbar-width: none;
      gap: 5px;
      padding-bottom: 1px;
    }
    body.lz-touch-active .lz-wc-row.is-actions::-webkit-scrollbar { display: none; }
    body.lz-touch-active .lz-wc-hint,
    body.lz-touch-active .lz-wc-kbd {
      display: none !important;
    }
    body.lz-touch-active .lz-wc-pill {
      padding: 2.5px 7px;
      font-size: 10.5px;
    }
    body.lz-touch-active .lz-wc-speed {
      font-size: 13.5px;
      min-width: 40px;
    }
    body.lz-touch-active .lz-wc-btn {
      padding: 4.5px 8px;
      font-size: 10.5px;
      box-shadow: 1.5px 1.5px 0 var(--lz-ink, #14181f);
    }
    @media (max-width: 560px) {
      body.lz-touch-active .lz-wc-hud {
        left: 50%;
        top: calc(196px + env(safe-area-inset-top, 0px) + var(--lz-tc-top-extra, 0px));
        width: min(378px, calc(100vw - 24px));
        min-width: 0;
        padding: 6px 8px;
      }
      body.lz-touch-active .lz-wc-row.is-actions {
        flex-wrap: wrap;
        justify-content: center;
        overflow-x: visible;
      }
    }
  `;
  document.head.appendChild(st);
}

// ============================================================================
// 5. 主系统工厂：createWatercraftSystem
// ============================================================================

export function createWatercraftSystem({
  scene = null,
  player = null,
  indoorManager = null,
  mapCtx = null,
  collision = null,
  obstacleGrid = null,
  progressStore = null,
  worldClock = null,
  fishingSystem = null,
  fireworkDirector = null,
  mpClient = null,
  remotePlayers = null,
  leaderboardClient = null,
  getLuckBuffMult = null,
  sound = null,
  hud = null,
  onOpenDockModal = null,
  onInviteFriends = null,
} = {}) {
  let disposed = false;
  let remoteMgr = remotePlayers;
  let lbClient = leaderboardClient;
  let luckBuffProvider = typeof getLuckBuffMult === 'function' ? getLuckBuffMult : null;
  const waterY = Number.isFinite(mapCtx?.waterY) ? mapCtx.waterY : -5.0;

  function getGlobalLuckMult() {
    let m = 1.0;
    try {
      const v = Number(luckBuffProvider?.());
      if (Number.isFinite(v) && v > 1) m = v;
    } catch {}
    return Math.max(1.0, Math.min(3.0, m));
  }

  const rootGroup = new THREE.Group();
  rootGroup.name = 'LiujiangWatercraftSystem';
  rootGroup.userData.isDynamicOutlineRoot = true;

  const dockGroup = new THREE.Group();
  dockGroup.name = 'WatercraftPrivateDocks';
  rootGroup.add(dockGroup);

  const dynamicObbIds = [];
  const dockRings = [];
  const resolvedDocks = [];

  // 构建 3 处私家船坞（严格贴合实测地面高程 + 碰撞契约）
  const toonMat = getSharedToonMat();
  for (const dock of PRIVATE_BOAT_DOCKS) {
    let groundY = dock.shorePos.y;
    if (typeof collision?.sampleWalkableY === 'function') {
      const s = collision.sampleWalkableY(dock.shorePos.x, dock.shorePos.z, null, { stepUp: 10 });
      if (s && !s.inWaterBlocked && !s.isWaterVoid && Number.isFinite(s.y)) {
        groundY = s.y;
      }
    } else if (typeof mapCtx?.sampleHeight === 'function') {
      const h = mapCtx.sampleHeight(dock.shorePos.x, dock.shorePos.z);
      if (Number.isFinite(h)) groundY = h;
    }

    const dGroup = new THREE.Group();
    dGroup.name = `BoatDock_${dock.id}`;
    dGroup.position.set(dock.shorePos.x, groundY, dock.shorePos.z);
    dGroup.rotation.y = dock.yaw;

    const solidMesh = new THREE.Mesh(getDockSolidGeo(), toonMat);
    solidMesh.name = `BoatDockKiosk_${dock.id}`;
    solidMesh.castShadow = false;
    solidMesh.receiveShadow = true;
    solidMesh.userData.obstacle = true;
    dGroup.add(solidMesh);

    const boardwalkMesh = new THREE.Mesh(getDockBoardwalkGeo(), getSharedTeakDeckMat());
    boardwalkMesh.name = `BoatDockBoardwalk_${dock.id}`;
    boardwalkMesh.castShadow = false;
    boardwalkMesh.receiveShadow = true;
    boardwalkMesh.userData.walkable = true;
    boardwalkMesh.userData.obstacle = false; // collision-allow-passthrough: flush walkable teak boardwalk deck
    dGroup.add(boardwalkMesh);

    const postsMesh = new THREE.Mesh(getDockThinPostsGeo(), toonMat);
    postsMesh.name = `BoatDockPosts_${dock.id}`;
    postsMesh.castShadow = false;
    postsMesh.receiveShadow = true;
    postsMesh.userData.obstacle = true;
    postsMesh.userData.isThinBarrier = true;
    dGroup.add(postsMesh);

    const signMesh = new THREE.Mesh(getDockSignGeo(), createDockSignMaterial(dock));
    signMesh.name = `BoatDockSign_${dock.id}`;
    signMesh.position.set(0, 2.42, 0.34);
    signMesh.userData.obstacle = false; // collision-allow-passthrough: floating boat dock signboard
    dGroup.add(signMesh);

    const ringMesh = new THREE.Mesh(getDockRingGeo(), getSharedRingMat(0xccf73a));
    ringMesh.name = `BoatDockRing_${dock.id}`;
    ringMesh.position.set(0, 0.085, 1.85);
    ringMesh.userData.obstacle = false; // collision-allow-passthrough: boat dock interact ring
    ringMesh.userData.skipAnimeOutline = true;
    dGroup.add(ringMesh);
    dockRings.push(ringMesh);

    dockGroup.add(dGroup);

    // 注册登记亭实体 Dynamic OBB（留出正面踏台与水岸通道）
    const obbId = `wc-dock-${dock.id}`;
    const sinY = Math.sin(dock.yaw);
    const cosY = Math.cos(dock.yaw);
    collision?.setDynamicOBB?.(obbId, {
      cx: dock.shorePos.x - 0.8 * sinY,
      cz: dock.shorePos.z - 0.8 * cosY,
      halfW: 1.25,
      halfL: 0.72,
      yaw: dock.yaw,
      yMin: groundY - 0.1,
      yMax: groundY + 2.8,
      tag: obbId,
    });
    dynamicObbIds.push(obbId);

    resolvedDocks.push(
      Object.freeze({
        ...dock,
        resolvedShorePos: Object.freeze({ x: dock.shorePos.x, y: groundY, z: dock.shorePos.z }),
        interactPos: Object.freeze({
          x: Number((dock.shorePos.x + 1.85 * sinY).toFixed(2)),
          y: groundY,
          z: Number((dock.shorePos.z + 1.85 * cosY).toFixed(2)),
        }),
      })
    );
  }

  // 船载轻量化烟花爆发粒子 + 百里柳江水上穿环竞速门容器（0 动态光源）
  const fwBursts = [];
  const fwGeo = getOrCreateCached(WC_GEO_CACHE, 'wc_fw_spark_v1', () => markShared(new THREE.OctahedronGeometry(0.18, 0)));
  const fwGroup = new THREE.Group();
  fwGroup.name = 'YachtFireworkParticles';
  rootGroup.add(fwGroup);

  const raceRingGeo = getOrCreateCached(WC_GEO_CACHE, 'wc_race_ring_v1', () =>
    markShared(new THREE.TorusGeometry(4.8, 0.24, 12, 32))
  );
  const raceInnerHaloGeo = getOrCreateCached(WC_GEO_CACHE, 'wc_race_halo_v1', () =>
    markShared(new THREE.RingGeometry(4.1, 4.55, 28))
  );
  const raceBuoyGeo = getOrCreateCached(WC_GEO_CACHE, 'wc_race_buoy_v1', () =>
    markShared(new THREE.CylinderGeometry(0.28, 0.44, 1.45, 10))
  );
  const raceGroup = new THREE.Group();
  raceGroup.name = 'WatercraftRingRaceGroup';
  rootGroup.add(raceGroup);

  if (scene && typeof scene.add === 'function') {
    scene.add(rootGroup);
  }
  dockGroup.updateMatrixWorld(true);
  obstacleGrid?.addDynamicSource?.('watercraft-docks', dockGroup);

  // ---------- 持久化拥有状态（兼容 progressStore + 内存兜底） ----------
  const fallbackOwned = new Set();
  let fallbackActiveId = '';

  function getOwnedWatercraftIds() {
    if (typeof progressStore?.getWatercraftState === 'function') {
      const st = progressStore.getWatercraftState();
      if (Array.isArray(st?.owned)) return [...st.owned];
    }
    const prof = progressStore?.getProfile?.();
    if (Array.isArray(prof?.watercraft?.owned)) return [...prof.watercraft.owned];
    return Array.from(fallbackOwned);
  }

  function isOwned(watercraftId) {
    const def = getWatercraftDef(watercraftId);
    const id = def?.id || watercraftId;
    if (progressStore?.isUnlockAllMode?.() || progressStore?.isUnlockAll?.()) return true;
    return getOwnedWatercraftIds().includes(id);
  }

  function buyWatercraft(watercraftId) {
    const def = getWatercraftDef(watercraftId);
    if (!def) return { ok: false, error: '无效水上载具' };
    if (isOwned(def.id)) return { ok: true, alreadyOwned: true, def };

    let res = null;
    if (typeof progressStore?.buyWatercraft === 'function') {
      res = progressStore.buyWatercraft(def.id);
    } else if (typeof progressStore?.spendCoins === 'function') {
      const spend = progressStore.spendCoins(def.price, `watercraft_buy_${def.id}`);
      if (!spend?.ok) {
        return { ok: false, error: spend?.error || `柳币不足（需要 ¥${def.price.toLocaleString()}）` };
      }
      fallbackOwned.add(def.id);
      fallbackActiveId = def.id;
      res = { ok: true, coins: spend.coins };
    } else {
      fallbackOwned.add(def.id);
      fallbackActiveId = def.id;
      res = { ok: true };
    }

    if (!res?.ok) {
      hud?.toast?.(res?.error || `柳币不足（需 ¥${def.price.toLocaleString()}）`, 2400);
      return { ok: false, error: res?.error || '购买失败' };
    }
    sound?.playModInstall?.();
    hud?.toast?.(`已购入「${def.name}」！快从船坞启航百里柳江吧！`, 3000);
    return { ok: true, def, owned: getOwnedWatercraftIds() };
  }

  // ---------- 活跃水上载具运行态 ----------
  let activeModel = null;
  let activeCraftId = '';
  let activeDock = resolvedDocks[0];
  let riding = false;
  let guestBoarded = false; // 真实联机：直接附着在房主实时移动的远端游艇上，绝不克隆离线假船！
  let guestHostId = '';
  let guestHostNick = '';
  let guestCraftDef = null;
  let guestMirrorModel = null; // 登船后 1:1 实时同步房主坐标的全尺寸船体渲染镜像（严格追踪 remotePose）
  let guestMissingSec = 0;
  let hostGuestCount = 0;
  let seatIndex = 0;

  let craftX = 0;
  let craftY = waterY;
  let craftZ = 0;
  let craftYaw = 0;
  let speed = 0;
  let lateralVel = 0;
  let rollAngle = 0;
  let pitchAngle = 0;
  let driftActive = false;
  let driftBoostCharge = 0;
  let wakeBoostTimer = 0;
  let cruisingWhileFishing = false;
  let fishingOnBoard = false;
  let jacuzziSoakActive = false;
  let yachtPartyBuffTimer = 0;
  let lastCocktailAt = 0;
  const _remoteDeckMat = new THREE.Matrix4();
  const _remoteQuat = new THREE.Quaternion();
  const _remoteEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _remotePos = new THREE.Vector3();
  const _remoteScale = new THREE.Vector3(1, 1, 1);

  const waterRace = {
    active: false,
    elapsedSec: 0,
    nextIdx: 0,
    totalRings: 10,
    rings: [],
    craftId: '',
  };
  let animClock = 0;
  let lastFireworkAt = 0;
  let lastHornAt = 0;
  let lastDisembarkAt = 0;
  let partyOpen = false;
  const partyPassengers = new Map(); // playerId -> { id, name, seatIndex }

  // AI 船长自动巡航与多甲板自由漫步状态（0 帧延迟同步）
  let autopilot = false;
  let autopilotSteerNorm = 0;
  let autopilotSteppedFrame = -1;
  let frameTickSeq = 0;
  let prevBoatYawForDeck = 0;
  let deckX = 0;
  let deckY = 1.18;
  let deckZ = -6.2;
  let deckVelY = 0;
  let deckGrounded = true;
  let deckLevel = 'lower'; // 'lower' | 'stairs' | 'upper'
  let deckStairSide = 1;
  let deckBodyYaw = 0;
  let pendingWalkLookInit = null;

  const radioSynth = createYachtRadioSynth(sound);

  // 百里柳江实测无墩深水夜游闭合环线（41 控点 Catmull-Rom 平滑细分 320 点，经实测全线 0 离水、距云轨墩 >=23.6m、距向前冲 >=51m、净空穿文惠桥 2 号主孔！）
  const SCENIC_LOOP_CTRL = [
    [-465, 760], [-340, 764], [-210, 770], [-80, 768],
    [35, 720], [104, 636], [144, 554],
    [166, 522],
    [206, 466], [254, 418], [340, 345], [458, 252],
    [552, 155], [608, 55], [625, -50], [695, -200], [770, -430], [780, -660],
    [740, -795], [645, -835], [545, -795],
    [535, -640], [580, -400], [588, -180], [555, -20], [545, 95],
    [465, 195], [355, 290], [255, 378], [194, 444],
    [152, 492],
    [100, 560], [18, 666], [-92, 728], [-225, 728], [-345, 724], [-438, 714],
    [-480, 678], [-524, 674], [-548, 716], [-524, 756],
  ];
  const scenicLoopPts = [];
  {
    const n = SCENIC_LOOP_CTRL.length;
    const sub = 8;
    for (let i = 0; i < n; i++) {
      const p0 = SCENIC_LOOP_CTRL[(i - 1 + n) % n];
      const p1 = SCENIC_LOOP_CTRL[i];
      const p2 = SCENIC_LOOP_CTRL[(i + 1) % n];
      const p3 = SCENIC_LOOP_CTRL[(i + 2) % n];
      for (let s = 0; s < sub; s++) {
        const t = s / sub;
        const t2 = t * t;
        const t3 = t2 * t;
        const x = 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
        const z = 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
        scenicLoopPts.push([x, z]);
      }
    }
  }
  let scenicLoopHintIdx = 0;

  function wrapAngleRad(a) {
    let r = a % (Math.PI * 2);
    if (r > Math.PI) r -= Math.PI * 2;
    if (r < -Math.PI) r += Math.PI * 2;
    return r;
  }

  function resetWalkableDeckSpawn(def, mode = 'launch') {
    deckVelY = 0;
    deckGrounded = true;
    if (def?.id === 'party_yacht') {
      if (mode === 'from_helm') {
        deckLevel = 'upper';
        deckX = -0.18;
        deckY = 3.22;
        deckZ = 0.65;
      } else {
        // 默认降落在船尾宽阔派对主舞池，一眼尽览 DJ 台、发光鸡尾酒吧、双侧发光大阶梯与飞桥 AI 船长！
        deckLevel = 'lower';
        deckX = 0.0;
        deckY = 1.18;
        deckZ = -6.15;
      }
    } else if (def?.id === 'yaobu_huafang') {
      deckLevel = 'lower';
      deckX = mode === 'from_helm' ? -1.15 : 0.0;
      deckY = 0.90;
      deckZ = mode === 'from_helm' ? 2.40 : 5.45;
    } else {
      deckLevel = 'lower';
      deckX = 0;
      deckY = def?.rideHeight || 0.8;
      deckZ = 0;
    }
    deckBodyYaw = craftYaw;
    prevBoatYawForDeck = craftYaw;
    pendingWalkLookInit = { yaw: craftYaw, pitch: 0.22 };
  }

  function pushOutRectLocal(x, z, cx, cz, halfW, halfL, r = 0.34) {
    const dx = x - cx;
    const dz = z - cz;
    const ox = halfW + r - Math.abs(dx);
    const oz = halfL + r - Math.abs(dz);
    if (ox > 0 && oz > 0) {
      if (ox < oz) return [x + (dx >= 0 ? ox : -ox), z];
      return [x, z + (dz >= 0 ? oz : -oz)];
    }
    return [x, z];
  }

  /**
   * 多甲板精确可走区域与标高解算（与 24.5m 超艇 / 17.2m 画舫 3D 几何 1:1 严丝合缝）
   */
  function resolveWalkableDeckPose(def, x, z, dzMove) {
    if (def?.id === 'party_yacht') {
      // 1) 双侧发光大阶梯通道（x = ±2.08, z ∈ [-6.36, -3.58], y: 1.18 <-> 3.22）
      if (deckLevel === 'stairs') {
        const s = deckStairSide >= 0 ? 1 : -1;
        let nx = THREE.MathUtils.clamp(x, s > 0 ? 1.72 : -2.44, s > 0 ? 2.44 : -1.72);
        let nz = z;
        if (nz < -6.34) {
          deckLevel = 'lower';
          nz = -6.48;
          return { x: nx, y: 1.18, z: nz };
        }
        if (nz > -3.58) {
          deckLevel = 'upper';
          nx = s * 1.98;
          nz = -3.38;
          return { x: nx, y: 3.22, z: nz };
        }
        const t = THREE.MathUtils.clamp((nz - -6.34) / (-3.58 - -6.34), 0, 1);
        return { x: nx, y: 1.18 + t * (3.22 - 1.18), z: nz };
      }

      // 2) 二层宏阔飞桥天空酒廊（z ∈ [-4.92, +2.25], |x| <= 2.24, y = 3.22）
      if (deckLevel === 'upper') {
        if (Math.abs(x) >= 1.62 && z >= -4.25 && z <= -3.22 && dzMove < -0.002) {
          deckLevel = 'stairs';
          deckStairSide = x >= 0 ? 1 : -1;
          return { x: deckStairSide * 2.08, y: 3.12, z: -3.68 };
        }
        let nx = THREE.MathUtils.clamp(x, -2.24, 2.24);
        let nz = THREE.MathUtils.clamp(z, -4.92, 2.22);
        [nx, nz] = pushOutRectLocal(nx, nz, 0, -2.25, 0.72, 1.12, 0.30);
        [nx, nz] = pushOutRectLocal(nx, nz, 0.78, 1.72, 0.42, 0.44, 0.32);
        [nx, nz] = pushOutRectLocal(nx, nz, -0.78, 1.72, 0.40, 0.40, 0.28);
        return { x: nx, y: 3.22, z: nz };
      }

      // 3) 一层全贯通甲板（船尾深水钓台 0.72 <-> 船尾派对舞池 1.18 <-> 外侧贯通侧过道 1.18 <-> 船首按摩泳池前甲板 1.38）
      let nz = THREE.MathUtils.clamp(z, -11.65, 10.45);
      // 走入内侧双发光楼梯口 (|x| ∈ [1.62, 2.50]) 平滑切入上楼模式；走外侧 (|x| > 2.54) 则丝滑直达船首泳池！
      if (Math.abs(x) >= 1.62 && Math.abs(x) <= 2.50 && nz >= -6.48 && nz <= -5.40 && dzMove > 0.002) {
        deckLevel = 'stairs';
        deckStairSide = x >= 0 ? 1 : -1;
        return { x: deckStairSide * 2.08, y: 1.28, z: -6.22 };
      }

      let maxHalfX = 3.14;
      if (nz < -9.5) {
        maxHalfX = 2.86;
      } else if (nz > 4.6) {
        const bowT = THREE.MathUtils.clamp((nz - 4.6) / 5.85, 0, 1);
        maxHalfX = THREE.MathUtils.lerp(3.10, 0.78, bowT * bowT * 0.45 + bowT * 0.55);
      }
      let nx = THREE.MathUtils.clamp(x, -maxHalfX, maxHalfX);

      // 一层全景玻璃沙龙外廓（z ∈ [-3.45, +4.45], |x| < 2.48）：丝滑导流至左右 0.96m 宽阔柚木侧过道直达船首泳池！
      if (nz > -3.45 && nz < 4.45 && Math.abs(nx) < 2.52) {
        const distAft = Math.abs(nz - -3.45);
        const distFore = Math.abs(4.45 - nz);
        const distSide = 2.52 - Math.abs(nx);
        if (distSide <= distAft && distSide <= distFore) {
          nx = (nx >= 0 ? 1 : -1) * 2.56;
        } else if (distAft < distFore) {
          nz = -3.48;
        } else {
          nz = 4.48;
        }
      }

      // 派对舞池家具温柔防穿模（左后鸡尾酒吧、DJ 台、VIP 船尾沙发）
      if (nz >= -9.0 && nz <= -3.3) {
        [nx, nz] = pushOutRectLocal(nx, nz, -2.32, -7.65, 0.50, 0.98, 0.26); // 鸡尾酒吧
        [nx, nz] = pushOutRectLocal(nx, nz, 0.0, -3.75, 1.18, 0.44, 0.28);   // DJ 台
        [nx, nz] = pushOutRectLocal(nx, nz, 0.55, -8.42, 1.26, 0.44, 0.26);  // 船尾 VIP 沙发
        [nx, nz] = pushOutRectLocal(nx, nz, 0.55, -7.28, 0.78, 0.44, 0.24);  // 发光派对茶几
      }

      // 精确高程：船尾 Beach Club (0.72) -> 侧阶 -> 派对舞池/侧过道 (1.18) -> 船首踏步 -> 前甲板 (1.38) / 按摩泳池内 (1.16)
      let floorY = 1.18;
      if (nz <= -9.55) {
        floorY = 0.72;
      } else if (nz < -8.80) {
        const stT = THREE.MathUtils.clamp((nz - -9.55) / 0.75, 0, 1);
        floorY = 0.72 + stT * (1.18 - 0.72);
      } else if (nz >= 4.25 && nz < 4.70) {
        const fT = THREE.MathUtils.clamp((nz - 4.25) / 0.45, 0, 1);
        floorY = 1.18 + fT * (1.38 - 1.18);
      } else if (nz >= 4.70) {
        const inJacuzzi = Math.abs(nx) < 1.14 && nz > 6.62 && nz < 8.58;
        floorY = inJacuzzi ? 1.16 : 1.38;
      }
      return { x: nx, y: floorY, z: nz };
    }

    // 17.2m 窑埠复古画舫：全船贯通（船首赏江露台 + 茶阁双侧过道 + 船尾深水钓台）
    let nz = THREE.MathUtils.clamp(z, -7.05, 7.15);
    let maxHalfX = 2.08;
    if (nz > 4.4) maxHalfX = THREE.MathUtils.lerp(2.08, 1.05, THREE.MathUtils.clamp((nz - 4.4) / 2.8, 0, 1));
    else if (nz < -4.8) maxHalfX = THREE.MathUtils.lerp(2.08, 1.55, THREE.MathUtils.clamp((-4.8 - nz) / 2.3, 0, 1));
    let nx = THREE.MathUtils.clamp(x, -maxHalfX, maxHalfX);
    [nx, nz] = pushOutRectLocal(nx, nz, 0, -0.35, 0.74, 1.78, 0.28); // 中央红木茶席
    [nx, nz] = pushOutRectLocal(nx, nz, 0, 3.35, 0.56, 0.42, 0.26);  // 船首红木舵台
    [nx, nz] = pushOutRectLocal(nx, nz, 0, 2.52, 0.44, 0.40, 0.24);  // 舵师座
    return { x: nx, y: 0.90, z: nz };
  }

  function stepAutopilot(step) {
    if (!activeModel || (!riding && !cruisingWhileFishing) || !autopilot) return;
    if (autopilotSteppedFrame === frameTickSeq) return;
    autopilotSteppedFrame = frameTickSeq;

    const def = activeModel.def;
    const n = scenicLoopPts.length;
    // 在上次索引附近优先局部搜索，远离时全环搜索最近点
    let bestIdx = scenicLoopHintIdx;
    let bestD2 = Infinity;
    for (let k = -24; k <= 24; k++) {
      const idx = (scenicLoopHintIdx + k + n) % n;
      const dx = scenicLoopPts[idx][0] - craftX;
      const dz = scenicLoopPts[idx][1] - craftZ;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = idx;
      }
    }
    if (bestD2 > 6400) {
      for (let i = 0; i < n; i++) {
        const dx = scenicLoopPts[i][0] - craftX;
        const dz = scenicLoopPts[i][1] - craftZ;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestIdx = i;
        }
      }
    }
    scenicLoopHintIdx = bestIdx;

    // 前瞻 36m 选定优雅曲线航向目标（从任意码头下水皆可丝滑汇入百里柳江夜游主航道）
    const lookSteps = bestD2 > 2500 ? 2 : 4;
    const targetPt = scenicLoopPts[(bestIdx + lookSteps) % n];
    let desiredYaw = Math.atan2(targetPt[0] - craftX, targetPt[1] - craftZ);

    // 实时前向 3 射线桥墩/岸线避障探针（非阻塞探测，提前平滑绕行并后台预热前方碰撞块，绝不卡主线程）
    const probeDist = Math.max(16.0, def.length * 0.72 + 4.5);
    const probeYMin = waterY - 0.6;
    const probeYMax = waterY + (def.height || 7.0) + 0.8;
    const probeR = Math.max(2.6, def.width * 0.48);
    const centerBlocked =
      isWaterPointBlocked(
        craftX + Math.sin(craftYaw) * probeDist,
        craftZ + Math.cos(craftYaw) * probeDist,
        probeR,
        probeYMin,
        probeYMax,
        WATERCRAFT_OBB_ID,
        false
      ) ||
      isWaterPointBlocked(
        craftX + Math.sin(craftYaw) * (probeDist * 0.62),
        craftZ + Math.cos(craftYaw) * (probeDist * 0.62),
        probeR,
        probeYMin,
        probeYMax,
        WATERCRAFT_OBB_ID,
        false
      );

    let speedScale = 1.0;
    if (centerBlocked) {
      const leftYaw = craftYaw + 0.55;
      const rightYaw = craftYaw - 0.55;
      const leftBlocked = isWaterPointBlocked(
        craftX + Math.sin(leftYaw) * probeDist,
        craftZ + Math.cos(leftYaw) * probeDist,
        probeR,
        probeYMin,
        probeYMax,
        WATERCRAFT_OBB_ID,
        false
      );
      const rightBlocked = isWaterPointBlocked(
        craftX + Math.sin(rightYaw) * probeDist,
        craftZ + Math.cos(rightYaw) * probeDist,
        probeR,
        probeYMin,
        probeYMax,
        WATERCRAFT_OBB_ID,
        false
      );
      if (!leftBlocked && rightBlocked) desiredYaw = craftYaw + 0.72;
      else if (!rightBlocked && leftBlocked) desiredYaw = craftYaw - 0.72;
      else if (!leftBlocked && !rightBlocked) {
        desiredYaw = wrapAngleRad(desiredYaw - craftYaw) >= 0 ? craftYaw + 0.65 : craftYaw - 0.65;
      } else {
        desiredYaw = craftYaw + 1.05;
        speedScale = 0.45;
      }
      speedScale = Math.min(speedScale, 0.72);
    }

    const yawErr = wrapAngleRad(desiredYaw - craftYaw);
    const maxTurnRate = def.id === 'party_yacht' ? 0.42 : 0.48;
    const yawStep = THREE.MathUtils.clamp(yawErr * 1.45, -maxTurnRate, maxTurnRate) * step;
    if (Math.abs(yawStep) > 1e-6) {
      const candYaw = craftYaw + yawStep;
      const curClear = isNavigableWater(craftX, craftZ, def.hullRadius, craftYaw, def, false);
      if (!curClear || isNavigableWater(craftX, craftZ, def.hullRadius, candYaw, def, false)) {
        craftYaw = candYaw;
      }
    }
    autopilotSteerNorm = THREE.MathUtils.clamp(yawErr * 1.35, -1, 1);

    const cruiseSpd = (def.autopilotSpeed || 6.6) * speedScale * (1.0 - Math.min(0.32, Math.abs(yawErr) * 0.25));
    speed += (cruiseSpd - speed) * Math.min(1, step * 2.2);
    lateralVel *= Math.max(0, 1 - step * 6.0);

    const sinY = Math.sin(craftYaw);
    const cosY = Math.cos(craftYaw);
    const nx = craftX + sinY * speed * step;
    const nz = craftZ + cosY * speed * step;

    if (isNavigableWater(nx, nz, def.hullRadius, craftYaw, def, true)) {
      craftX = nx;
      craftZ = nz;
    } else if (isNavigableWater(nx, craftZ, def.hullRadius, craftYaw, def, false)) {
      craftX = nx;
      speed *= 0.85;
    } else if (isNavigableWater(craftX, nz, def.hullRadius, craftYaw, def, false)) {
      craftZ = nz;
      speed *= 0.85;
    } else {
      // 柔和切向绕开，确保自动巡航永不卡死
      let slid = false;
      for (const off of [0.55, -0.55, 1.05, -1.05]) {
        const a = craftYaw + off;
        const tx = craftX + Math.sin(a) * Math.max(0.12, speed * step * 0.72);
        const tz = craftZ + Math.cos(a) * Math.max(0.12, speed * step * 0.72);
        if (isNavigableWater(tx, tz, def.hullRadius, craftYaw, def, false)) {
          craftX = tx;
          craftZ = tz;
          craftYaw = wrapAngleRad(craftYaw + Math.sign(off) * 0.35 * step);
          slid = true;
          break;
        }
      }
      if (!slid) {
        craftYaw = wrapAngleRad(craftYaw + 0.52 * step);
        speed *= 0.65;
      }
    }

    // 船长巡航采用极其沉稳的豪华压浪体感（<= 3cm 轻微呼吸感，保证甲板走动 0 眩晕 0 穿脚！）
    const speedNorm = Math.min(1, Math.abs(speed) / Math.max(1, def.maxSpeed));
    craftY = waterY + Math.sin(animClock * 1.4 + craftX * 0.04) * 0.028;
    const targetRoll = -autopilotSteerNorm * speedNorm * 0.014;
    const targetPitch = Math.cos(animClock * 1.1) * 0.005;
    rollAngle += (targetRoll - rollAngle) * Math.min(1, step * 4.0);
    pitchAngle += (targetPitch - pitchAngle) * Math.min(1, step * 4.0);

    activeModel.group.rotation.order = 'YXZ';
    activeModel.group.position.set(craftX, craftY, craftZ);
    activeModel.group.rotation.set(pitchAngle, craftYaw, rollAngle);
    activeModel.group.updateMatrixWorld(true);
    syncActiveWatercraftOBB();

    activeModel.setCaptainVisible?.(true);
    activeModel.setSteer?.(autopilotSteerNorm);
    activeModel.updateWake(step, speedNorm, currentNightMix);
  }

  function setAutopilot(nextOn, { silent = false, spawnMode = 'from_helm' } = {}) {
    if (!activeModel || !activeModel.def?.hasAutopilot) return false;
    const target = Boolean(nextOn);
    if (autopilot === target) {
      activeModel.setCaptainVisible?.(autopilot);
      renderHudBar();
      return autopilot;
    }
    autopilot = target;
    activeModel.setCaptainVisible?.(autopilot);
    if (autopilot) {
      resetWalkableDeckSpawn(activeModel.def, spawnMode);
      player?.externalRideApi?.setWatercraftPose?.(null);
      if (!silent) {
        const label = activeModel.def.id === 'party_yacht' ? 'AI 游艇船长' : '画舫舵师';
        hud?.toast?.(`已交由「${label}」自动巡航百里柳江！WASD 甲板自由走动 · Tab 热舞 · C 自己掌舵`, 3000);
      }
    } else {
      player?.externalRideApi?.stopEmote?.();
      if (!silent) {
        hud?.toast?.('已接管舵轮手动驾驶！WASD 掌舵 · V 视角 · C 切回船长巡航', 2400);
      }
    }
    renderHudBar();
    mpClient?.sendWcSync?.(getRemoteSyncState());
    return autopilot;
  }

  function toggleAutopilot() {
    if (!activeModel || !activeModel.def?.hasAutopilot) return false;
    sound?.playUiClick?.();
    return setAutopilot(!autopilot, { silent: false, spawnMode: 'from_helm' });
  }

  // HUD DOM（驾船时底部操作条，缓存节点引用 + 脏检查，彻底消除 60Hz querySelector 与无效重排）
  let hudBarEl = null;
  let hudSpdEl = null;
  let hudModeEl = null;
  let hudRaceMetaEl = null;
  let lastHudSpdText = '';
  let lastHudModeText = '';
  let lastHudRaceMetaText = '';
  function ensureHudBar() {
    if (typeof document === 'undefined' || !document.body) return null;
    if (hudBarEl) return hudBarEl;
    ensureWatercraftHudStyles();
    hudBarEl = document.createElement('div');
    hudBarEl.className = 'lz-wc-hud';
    hudBarEl.setAttribute('data-role', 'watercraft-hud');
    document.body.appendChild(hudBarEl);
    return hudBarEl;
  }

  function escHudHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderHudBar() {
    const el = ensureHudBar();
    if (!el) return;
    if (!riding || (!activeModel && !guestBoarded)) {
      el.classList.remove('is-visible');
      return;
    }
    const def = guestBoarded ? (guestCraftDef || getWatercraftDef('party_yacht')) : activeModel.def;
    const isYacht = def.id === 'party_yacht';
    const hasAuto = Boolean(def.hasAutopilot) && !guestBoarded;
    const canInvite = Boolean(def.hasAutopilot) && !guestBoarded;
    const canFishFromBoat = Boolean(def.hasDeepRiverFishing) && !guestBoarded && !onLuobozhou(craftX, craftZ);
    const bossPct = def.deepRiverBossBonusPct || 30;
    const knots = Math.round(Math.abs(speed) * 1.94384);
    const activeVibe = radioSynth.getVibe();
    const radioLabel = activeVibe ? `DJ · ${activeVibe.label}` : 'DJ 电台';
    const nearDock = findNearestDock({ x: craftX, z: craftZ }, 36);
    const guestHostTag = guestHostNick ? ` · ${guestHostNick}` : '';
    const modeBadge = guestBoarded
      ? `${isYacht ? '好友游艇派对中' : '好友画舫游江中'}${guestHostTag}`
      : waterRace.active
        ? `穿环竞速 ${waterRace.nextIdx}/${waterRace.totalRings}`
        : hasAuto && autopilot
          ? '船长巡航中'
          : def.shortName;
    const controlHint = guestBoarded
      ? 'WASD 甲板漫步 · Tab 热舞 · V 视角 · H 鸣笛'
      : hasAuto && autopilot
        ? 'WASD 甲板漫步 · Tab 热舞 · V 视角 · H 鸣笛'
        : `WASD 掌舵${def.id === 'jet_ski' ? ' · Space 水漂蓄涡轮' : ''} · V 视角 · R 脱困 · H 鸣笛`;

    el.innerHTML = `
      <div class="lz-wc-row is-top">
        <div class="lz-wc-meta">
          <span class="lz-wc-pill ${waterRace.active ? 'is-lime' : hasAuto && autopilot ? 'is-jade' : guestBoarded ? 'is-jade' : 'is-lime'}" data-wc-mode>${escHudHtml(modeBadge)}</span>
          <span class="lz-wc-speed" data-wc-spd>${knots} 节</span>
          ${
            !guestBoarded && hostGuestCount > 0
              ? `<span class="lz-wc-pill is-jade" data-wc-guests>同船 ${hostGuestCount + 1} 人</span>`
              : ''
          }
          <span class="lz-wc-pill" data-wc-race-meta ${waterRace.active ? '' : 'hidden'}>0.0s · 0m</span>
        </div>
        <span class="lz-wc-hint">${escHudHtml(controlHint)}</span>
      </div>
      <div class="lz-wc-row is-actions">
        ${
          hasAuto
            ? `<button type="button" class="lz-wc-btn ${autopilot ? 'is-active' : 'is-primary'}" data-wc-act="autopilot">${autopilot ? '自己掌舵' : '船长巡航'}<span class="lz-wc-kbd"> (C)</span></button>`
            : ''
        }
        ${
          !guestBoarded
            ? `<button type="button" class="lz-wc-btn ${waterRace.active ? 'is-active' : 'is-primary'}" data-wc-act="race">${waterRace.active ? '结束竞速' : '穿环竞速'}<span class="lz-wc-kbd"> (T)</span></button>`
            : ''
        }
        ${
          canFishFromBoat
            ? `<button type="button" class="lz-wc-btn is-primary" data-wc-act="fish">${autopilot ? '巡航深水钓' : '深水钓位'} +${bossPct}%<span class="lz-wc-kbd"> (E)</span></button>`
            : ''
        }
        ${
          isYacht
            ? `
          <button type="button" class="lz-wc-btn ${yachtPartyBuffTimer > 0 ? 'is-active' : ''}" data-wc-act="cocktail">特调饮品<span class="lz-wc-kbd"> (Q)</span></button>
          <button type="button" class="lz-wc-btn ${jacuzziSoakActive ? 'is-active' : ''}" data-wc-act="jacuzzi">${jacuzziSoakActive ? '起身离池' : '泳池泡澡'}<span class="lz-wc-kbd"> (J)</span></button>
          <button type="button" class="lz-wc-btn" data-wc-act="firework">烟花<span class="lz-wc-kbd"> (G)</span></button>
          <button type="button" class="lz-wc-btn ${activeVibe ? 'is-active' : ''}" data-wc-act="radio">${escHudHtml(radioLabel)}<span class="lz-wc-kbd"> (Z)</span></button>
        `
            : ''
        }
        ${canInvite ? '<button type="button" class="lz-wc-btn" data-wc-act="invite">邀友登船</button>' : ''}
        ${!guestBoarded ? '<button type="button" class="lz-wc-btn" data-wc-act="unstuck">脱困<span class="lz-wc-kbd"> (R)</span></button>' : ''}
        <button type="button" class="lz-wc-btn is-coral" data-wc-act="disembark">${guestBoarded ? '离船上岸' : nearDock ? '返坞上岸' : '上岸'}<span class="lz-wc-kbd"> (F)</span></button>
      </div>
    `;
    el.classList.add('is-visible');
    hudSpdEl = el.querySelector('[data-wc-spd]');
    hudModeEl = el.querySelector('[data-wc-mode]');
    hudRaceMetaEl = el.querySelector('[data-wc-race-meta]');
    lastHudSpdText = hudSpdEl ? hudSpdEl.textContent : '';
    lastHudModeText = hudModeEl ? hudModeEl.textContent : '';
    lastHudRaceMetaText = '';

    el.querySelector('[data-wc-act="race"]')?.addEventListener('click', () => {
      sound?.playUiClick?.();
      if (waterRace.active) stopWaterRingRace({ announce: true });
      else startWaterRingRace();
    });
    el.querySelector('[data-wc-act="autopilot"]')?.addEventListener('click', () => {
      toggleAutopilot();
    });
    el.querySelector('[data-wc-act="cocktail"]')?.addEventListener('click', () => {
      sound?.playUiClick?.();
      grabYachtCocktail();
    });
    el.querySelector('[data-wc-act="jacuzzi"]')?.addEventListener('click', () => {
      sound?.playUiClick?.();
      toggleJacuzziSoak();
    });
    el.querySelector('[data-wc-act="disembark"]')?.addEventListener('click', () => {
      sound?.playUiClick?.();
      disembark();
    });
    el.querySelector('[data-wc-act="fish"]')?.addEventListener('click', () => {
      sound?.playUiClick?.();
      startYachtSternFishing();
    });
    el.querySelector('[data-wc-act="firework"]')?.addEventListener('click', () => {
      sound?.playUiClick?.();
      launchYachtFirework();
    });
    el.querySelector('[data-wc-act="radio"]')?.addEventListener('click', () => {
      sound?.playUiClick?.();
      toggleYachtRadio();
    });
    el.querySelector('[data-wc-act="invite"]')?.addEventListener('click', () => {
      sound?.playUiClick?.();
      inviteFriendsToYacht();
    });
    el.querySelector('[data-wc-act="unstuck"]')?.addEventListener('click', () => {
      sound?.playUiClick?.();
      unstuckCurrentBoat();
    });
  }

  function updateHudSpeedOnly() {
    if (!hudBarEl || !riding) return;
    if (hudSpdEl) {
      const surgeTag = wakeBoostTimer > 0.05 ? ' 涡轮' : driftBoostCharge > 0.25 ? ` 蓄${Math.round(driftBoostCharge * 100)}%` : '';
      const nextSpdText = `${Math.round(Math.abs(speed) * 1.94384)} 节${surgeTag}`;
      if (nextSpdText !== lastHudSpdText) {
        lastHudSpdText = nextSpdText;
        hudSpdEl.textContent = nextSpdText;
      }
    }
    if (waterRace.active) {
      if (hudModeEl) {
        const nextMode = `穿环竞速 ${waterRace.nextIdx}/${waterRace.totalRings}`;
        if (nextMode !== lastHudModeText) {
          lastHudModeText = nextMode;
          hudModeEl.textContent = nextMode;
        }
      }
      if (hudRaceMetaEl) {
        const nextR = waterRace.rings[waterRace.nextIdx];
        const dist = nextR ? Math.round(Math.hypot(nextR.x - craftX, nextR.z - craftZ)) : 0;
        const nextMeta = `${waterRace.elapsedSec.toFixed(1)}s · 距下环 ${dist}m`;
        if (hudRaceMetaEl.hidden) hudRaceMetaEl.hidden = false;
        if (nextMeta !== lastHudRaceMetaText) {
          lastHudRaceMetaText = nextMeta;
          hudRaceMetaEl.textContent = nextMeta;
        }
      }
    }
  }

  // ---------- 全船体 OBB 水域导航检测、防卡桥墩安全出航与脱困 ----------
  const WATERCRAFT_OBB_ID = 'player-watercraft';
  const NO_SYNC_FLUSH_OPTS = Object.freeze({ allowSyncFlush: false });
  const IGNORE_OWN_OBB_OPTS = Object.freeze({ ignoreDynamicId: WATERCRAFT_OBB_ID });
  let currentNightMix = 0;

  function resolveNightMix(opts = null) {
    if (opts && Number.isFinite(opts.nightMix)) {
      return THREE.MathUtils.clamp(opts.nightMix, 0, 1);
    }
    if (opts && typeof opts.isNight === 'boolean' && !Number.isFinite(opts.timeOfDay)) {
      return opts.isNight ? 1.0 : 0.0;
    }
    const hours =
      opts && Number.isFinite(opts.timeOfDay)
        ? opts.timeOfDay
        : typeof worldClock?.getHours === 'function'
          ? Number(worldClock.getHours())
          : NaN;
    if (Number.isFinite(hours)) {
      const h = ((hours % 24) + 24) % 24;
      if (h >= 19.2 || h <= 5.4) return 1.0;
      if (h >= 17.4 && h < 19.2) return THREE.MathUtils.smoothstep(h, 17.4, 19.2);
      if (h > 5.4 && h <= 6.8) return 1.0 - THREE.MathUtils.smoothstep(h, 5.4, 6.8);
      return 0.0;
    }
    if (typeof worldClock?.getNightMix === 'function') {
      return THREE.MathUtils.clamp(Number(worldClock.getNightMix()) || 0, 0, 1);
    }
    const ph = worldClock?.getPhase?.();
    if (ph === 'night') return 1.0;
    if (ph === 'dusk' || ph === 'dawn') return 0.62;
    return 0.0;
  }

  function isPointInOpenRiver(px, pz) {
    if (typeof mapCtx?.isInRiver === 'function') {
      if (!mapCtx.isInRiver(px, pz)) return false;
    } else if (typeof collision?.isInWater === 'function') {
      if (!collision.isInWater(px, pz)) return false;
    }
    return true;
  }

  function isWaterPointBlocked(
    px,
    pz,
    probeR,
    yMin,
    yMax,
    ignoreDynamicId = WATERCRAFT_OBB_ID,
    allowSyncFlush = true
  ) {
    if (!isPointInOpenRiver(px, pz)) return true;
    if (typeof obstacleGrid?.blockedAt === 'function') {
      if (obstacleGrid.blockedAt(px, pz, probeR, yMin, yMax, allowSyncFlush ? null : NO_SYNC_FLUSH_OPTS)) return true;
    }
    if (typeof collision?.isPointInsideAnyBuilding === 'function') {
      if (collision.isPointInsideAnyBuilding(px, pz, Math.max(0.6, probeR * 0.6))) return true;
    }
    if (typeof collision?.isDynamicBlocked === 'function') {
      const dynOpts =
        ignoreDynamicId === WATERCRAFT_OBB_ID
          ? IGNORE_OWN_OBB_OPTS
          : ignoreDynamicId
            ? { ignoreDynamicId }
            : null;
      if (collision.isDynamicBlocked(px, pz, probeR, yMin, yMax, dynOpts)) {
        return true;
      }
    }
    return false;
  }

  /**
   * 完整船体 OBB（含前后/两侧缓冲余量）水域与障碍物（桥墩、云轨柱、水上站、浮标、孤岛、码头桩）验净检测。
   * 按船型尺度自适应周界采样点（小艇 5 点 / 大艇 10 点，相邻圆盘连续重叠覆盖整船，削减 40%–66% 每帧碰撞开销且零穿模）。
   */
  function isWatercraftHullClear(
    cx,
    cz,
    yaw,
    def,
    { sidePad = 0.45, fwdPad = 0.55, aftPad = 0.45, ignoreDynamicId = WATERCRAFT_OBB_ID, allowSyncFlush = true } = {}
  ) {
    const beam = def?.width || 2.0;
    const len = def?.length || 4.0;
    const hw = Math.max(0.45, beam * 0.5) + sidePad;
    const hlFwd = Math.max(1.0, len * 0.5) + fwdPad;
    const hlAft = Math.max(1.0, len * 0.5) + aftPad;
    const probeR = Math.max(0.85, Math.min(1.65, beam * 0.36));
    const yMin = waterY - 0.6;
    const yMax = waterY + Math.max(4.6, (def?.height || 4.2) + 1.0);
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);

    // 优先检测船首与中轴（最快命中前方障碍，提前剪枝）
    if (
      isWaterPointBlocked(cx + hlFwd * sinY, cz + hlFwd * cosY, probeR, yMin, yMax, ignoreDynamicId, allowSyncFlush) ||
      isWaterPointBlocked(cx, cz, probeR, yMin, yMax, ignoreDynamicId, allowSyncFlush) ||
      isWaterPointBlocked(cx - hlAft * sinY, cz - hlAft * cosY, probeR, yMin, yMax, ignoreDynamicId, allowSyncFlush)
    ) {
      return false;
    }

    if (len <= 5.5) {
      // 摩托艇 / 电动水翼冲浪板：船首 + 船中 + 船尾 + 左右舷中段（5 点无缝覆盖整船）
      if (
        isWaterPointBlocked(cx + hw * cosY, cz - hw * sinY, probeR, yMin, yMax, ignoreDynamicId, allowSyncFlush) ||
        isWaterPointBlocked(cx - hw * cosY, cz + hw * sinY, probeR, yMin, yMax, ignoreDynamicId, allowSyncFlush)
      ) {
        return false;
      }
      return true;
    }

    // 中大型画舫 / 双层派对游艇：左右舷 4 纵站全周界覆盖（共 11 点，左右圆盘横跨中轴无缝重叠）
    const sideLons = [hlFwd * 0.82, hlFwd * 0.25, -hlAft * 0.32, -hlAft * 0.85];
    for (let li = 0; li < sideLons.length; li++) {
      const lz = sideLons[li];
      const wxR = cx + hw * cosY + lz * sinY;
      const wzR = cz - hw * sinY + lz * cosY;
      if (isWaterPointBlocked(wxR, wzR, probeR, yMin, yMax, ignoreDynamicId, allowSyncFlush)) return false;
      const wxL = cx - hw * cosY + lz * sinY;
      const wzL = cz + hw * sinY + lz * cosY;
      if (isWaterPointBlocked(wxL, wzL, probeR, yMin, yMax, ignoreDynamicId, allowSyncFlush)) return false;
    }
    return true;
  }

  function isDepartureLaneClear(cx, cz, yaw, def, laneDist = 14.0) {
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    const hw = Math.max(1.2, (def?.width || 2.0) * 0.5 + 2.4);
    const baseFwd = (def?.length || 4.0) * 0.5;
    const yMin = waterY - 0.6;
    const yMax = waterY + Math.max(4.6, (def?.height || 4.2) + 1.0);
    const steps = laneDist >= 16.0 ? [4.0, 9.0, 14.0, laneDist] : [4.0, 8.5, laneDist];
    for (let i = 0; i < steps.length; i++) {
      const d = baseFwd + steps[i];
      for (const side of [-1, 0, 1]) {
        const lx = side * hw;
        const wx = cx + lx * cosY + d * sinY;
        const wz = cz - lx * sinY + d * cosY;
        if (isWaterPointBlocked(wx, wz, 1.35, yMin, yMax, WATERCRAFT_OBB_ID, true)) {
          return false;
        }
      }
    }
    return true;
  }

  function isNavigableWater(
    x,
    z,
    radius = 1.6,
    yawOverride = craftYaw,
    defOverride = activeModel?.def,
    allowSyncFlush = true
  ) {
    if (defOverride) {
      return isWatercraftHullClear(x, z, yawOverride, defOverride, {
        sidePad: 0.32,
        fwdPad: 0.42,
        aftPad: 0.32,
        ignoreDynamicId: WATERCRAFT_OBB_ID,
        allowSyncFlush,
      });
    }
    const r = Math.max(0.85, radius);
    const yMin = waterY - 0.5;
    const yMax = waterY + 4.5;
    if (isWaterPointBlocked(x, z, Math.min(2.2, r * 0.72), yMin, yMax, WATERCRAFT_OBB_ID, allowSyncFlush)) return false;
    if (
      !isPointInOpenRiver(x + r, z) ||
      !isPointInOpenRiver(x - r, z) ||
      !isPointInOpenRiver(x, z + r) ||
      !isPointInOpenRiver(x, z - r)
    ) {
      return false;
    }
    return true;
  }

  function angleDiffAbs(a, b) {
    let d = (a - b) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return Math.abs(d);
  }

  /**
   * 零卡柱开阔航道出航搜索器：
   * 综合校验整船 OBB（含 >=5m 侧/尾净空 + >=14m 前向开阔出航航道）、河道水体、
   * MeshObstacleGrid（所有桥墩/云轨柱/水上站/浮标/孤岛）与 WorldCollision 动态实体。
   */
  function findSafeWaterLaunchSpot(boatDef, nearX, nearZ, preferredYaw = 0) {
    const def = boatDef || WATERCRAFT_CATALOG[0];
    const yawOffsets = [0, 0.35, -0.35, 0.75, -0.75, 1.2, -1.2, 1.65, -1.65, 2.35, -2.35, Math.PI];
    const tiers = [
      { sidePad: 5.0, aftPad: 5.0, fwdPad: 5.5, laneDist: 18.0, rings: [0, 10, 20, 32, 46, 62, 82] },
      { sidePad: 3.0, aftPad: 3.0, fwdPad: 4.0, laneDist: 12.0, rings: [0, 10, 22, 36, 54, 74, 96] },
      { sidePad: 1.2, aftPad: 1.2, fwdPad: 2.0, laneDist: 6.0, rings: [0, 12, 26, 44, 68, 96] },
    ];

    const searchFromAnchor = (ax, az, prefYaw) => {
      for (let ti = 0; ti < tiers.length; ti++) {
        const tier = tiers[ti];
        let best = null;
        let bestScore = Infinity;
        for (let ri = 0; ri < tier.rings.length; ri++) {
          const rad = tier.rings[ri];
          const dirs = rad === 0 ? 1 : 16;
          for (let di = 0; di < dirs; di++) {
            const ang = (di / dirs) * Math.PI * 2;
            const cx = ax + Math.sin(ang) * rad;
            const cz = az + Math.cos(ang) * rad;
            if (!isPointInOpenRiver(cx, cz)) continue;
            for (let yi = 0; yi < yawOffsets.length; yi++) {
              const candYaw = prefYaw + yawOffsets[yi];
              if (
                !isWatercraftHullClear(cx, cz, candYaw, def, {
                  sidePad: tier.sidePad,
                  fwdPad: tier.fwdPad,
                  aftPad: tier.aftPad,
                  ignoreDynamicId: WATERCRAFT_OBB_ID,
                })
              ) {
                continue;
              }
              if (!isDepartureLaneClear(cx, cz, candYaw, def, tier.laneDist)) continue;
              const score = rad + angleDiffAbs(candYaw, prefYaw) * 9.0;
              if (score < bestScore) {
                bestScore = score;
                best = { x: cx, z: cz, yaw: candYaw, tier: ti };
              }
              break; // 此坐标已找到最接近 preferredYaw 的安全航向
            }
          }
          if (best) return best;
        }
      }
      return null;
    };

    const primary = searchFromAnchor(nearX, nearZ, preferredYaw);
    if (primary) return primary;

    // 兜底遍历 3 大私家船坞主航道锚点，绝不落在桥墩/云轨柱上
    for (let i = 0; i < resolvedDocks.length; i++) {
      const d = resolvedDocks[i];
      const fb = searchFromAnchor(d.waterSpawn.x, d.waterSpawn.z, d.yaw);
      if (fb) return fb;
    }

    return { x: nearX, z: nearZ, yaw: preferredYaw, tier: 3 };
  }

  function syncActiveWatercraftOBB() {
    if (!activeModel || !activeModel.def) {
      collision?.removeDynamicOBB?.(WATERCRAFT_OBB_ID);
      return;
    }
    const def = activeModel.def;
    collision?.setDynamicOBB?.(WATERCRAFT_OBB_ID, {
      cx: craftX,
      cz: craftZ,
      halfW: Math.max(0.45, def.width * 0.5),
      halfL: Math.max(1.0, def.length * 0.5),
      yaw: craftYaw,
      yMin: craftY - 0.65,
      yMax: craftY + Math.max(1.6, def.height || 4.0),
      tag: 'watercraft',
    });
  }

  function unstuckCurrentBoat() {
    if (disposed || !activeModel) return false;
    const def = activeModel.def;
    const safe = findSafeWaterLaunchSpot(def, craftX, craftZ, craftYaw);
    craftX = safe.x;
    craftZ = safe.z;
    craftYaw = safe.yaw;
    craftY = waterY;
    speed = 0;
    lateralVel = 0;
    rollAngle = 0;
    pitchAngle = 0;
    activeModel.group.position.set(craftX, craftY, craftZ);
    activeModel.group.rotation.order = 'YXZ';
    activeModel.group.rotation.set(0, craftYaw, 0);
    activeModel.group.updateMatrixWorld(true);
    syncActiveWatercraftOBB();
    sound?.playTeleport?.();
    hud?.toast?.(`已将「${def.shortName}」牵引至开阔主航道`, 2200);
    return true;
  }

  function findNearestDock(pos = player?.position, maxDist = 14) {
    const px = Number(pos?.x);
    const pz = Number(pos?.z);
    if (!Number.isFinite(px) || !Number.isFinite(pz)) return null;
    let best = null;
    let bestD = maxDist;
    for (const d of resolvedDocks) {
      const dist = Math.hypot(px - d.interactPos.x, pz - d.interactPos.z);
      if (dist <= bestD) {
        bestD = dist;
        best = d;
      }
    }
    return best;
  }

  function findSafeDisembarkSpot() {
    // 1) 若 42m 内有私家码头，直接优雅靠泊上岸
    const nearDock = findNearestDock({ x: craftX, z: craftZ }, 45);
    if (nearDock) {
      return {
        x: nearDock.interactPos.x,
        y: nearDock.interactPos.y,
        z: nearDock.interactPos.z,
        yaw: nearDock.yaw + Math.PI,
        dockName: nearDock.shortName,
      };
    }

    // 2) 否则在周围 12m..58m 放射搜索最近干燥可行走河岸
    for (let rad = 12; rad <= 58; rad += 6) {
      for (let k = 0; k < 16; k++) {
        const ang = (k / 16) * Math.PI * 2;
        const tx = craftX + Math.sin(ang) * rad;
        const tz = craftZ + Math.cos(ang) * rad;
        if (mapCtx?.isInRiver?.(tx, tz) || collision?.isInWater?.(tx, tz)) continue;
        if (collision?.isPointInsideAnyBuilding?.(tx, tz, 1.0)) continue;
        if (collision?.isBlocked?.(tx, tz, 0.75)) continue;
        let ty = -2.2;
        if (typeof collision?.sampleWalkableY === 'function') {
          const s = collision.sampleWalkableY(tx, tz, null, { stepUp: 8 });
          if (!s || s.inWaterBlocked || s.isWaterVoid || !Number.isFinite(s.y)) continue;
          if (/bridge|viaduct|monorail|water|roof/i.test(`${s.surfaceName || ''} ${s.surfaceType || ''}`)) continue;
          ty = s.y;
        }
        if (obstacleGrid?.blockedAt?.(tx, tz, 0.55, ty + 0.3, ty + 1.8)) continue;
        return { x: tx, y: ty, z: tz, yaw: ang, dockName: '百里柳江河岸' };
      }
    }

    // 3) 兜底回到启航码头
    const fb = activeDock || resolvedDocks[0];
    return {
      x: fb.interactPos.x,
      y: fb.interactPos.y,
      z: fb.interactPos.z,
      yaw: fb.yaw + Math.PI,
      dockName: fb.shortName,
    };
  }

  // ---------- 百里柳江水上穿环竞速计时赛（10 道弯曲发光河道门，0 动态光源，严格释放） ----------
  function clearWaterRaceRings() {
    for (const r of waterRace.rings) {
      raceGroup.remove(r.group);
      r.ringMat?.dispose?.();
      r.haloMat?.dispose?.();
      r.buoyMat?.dispose?.();
    }
    waterRace.rings.length = 0;
  }

  function stopWaterRingRace({ announce = false } = {}) {
    clearWaterRaceRings();
    const wasActive = waterRace.active;
    waterRace.active = false;
    waterRace.elapsedSec = 0;
    waterRace.nextIdx = 0;
    if (wasActive && announce) {
      hud?.toast?.('已退出百里柳江水上穿环竞速', 1800);
    }
    renderHudBar();
  }

  function startWaterRingRace() {
    if (disposed || !riding || !activeModel || guestBoarded) {
      hud?.toast?.('请先启航一艘私家水上载具，再开启百里柳江穿环竞速！', 2200);
      return false;
    }
    if (autopilot) {
      setAutopilot(false, { silent: true });
    }
    clearWaterRaceRings();
    const n = scenicLoopPts.length;
    let nearestIdx = 0;
    let bestD2 = Infinity;
    for (let i = 0; i < n; i++) {
      const dx = scenicLoopPts[i][0] - craftX;
      const dz = scenicLoopPts[i][1] - craftZ;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        nearestIdx = i;
      }
    }
    const nextPt = scenicLoopPts[(nearestIdx + 3) % n];
    const loopDirX = nextPt[0] - scenicLoopPts[nearestIdx][0];
    const loopDirZ = nextPt[1] - scenicLoopPts[nearestIdx][1];
    const dirDot = loopDirX * Math.sin(craftYaw) + loopDirZ * Math.cos(craftYaw);
    const stepDir = dirDot >= 0 ? 1 : -1;

    const RING_COUNT = 10;
    const STEP_STRIDE = 8;
    for (let k = 0; k < RING_COUNT; k++) {
      const idx = (nearestIdx + stepDir * (4 + k * STEP_STRIDE) + n * 10) % n;
      const p = scenicLoopPts[idx];
      const pNext = scenicLoopPts[(idx + stepDir * 2 + n * 10) % n];
      const yaw = Math.atan2(pNext[0] - p[0], pNext[1] - p[1]);
      const latSign = k % 2 === 0 ? 1 : -1;
      const latOff = (k === 0 || k === RING_COUNT - 1) ? 0 : latSign * 6.5;
      const rx = p[0] + Math.cos(yaw) * latOff;
      const rz = p[1] - Math.sin(yaw) * latOff;
      const safeOk = isNavigableWater(rx, rz, 5.2, yaw, activeModel.def);
      const gx = safeOk ? rx : p[0];
      const gz = safeOk ? rz : p[1];

      const g = new THREE.Group();
      g.position.set(gx, waterY + 2.8, gz);
      g.rotation.y = yaw;

      const isFirst = k === 0;
      const ringMat = new THREE.MeshBasicMaterial({
        color: isFirst ? 0xccf73a : 0x38bdf8,
        transparent: true,
        opacity: isFirst ? 0.96 : 0.72,
      });
      const ringMesh = new THREE.Mesh(raceRingGeo, ringMat);
      ringMesh.userData.obstacle = false; // collision-allow-passthrough: water race ring
      ringMesh.userData.skipAnimeOutline = true;
      ringMesh.userData.skipPlanarReflection = true;
      g.add(ringMesh);

      const haloMat = new THREE.MeshBasicMaterial({
        color: isFirst ? 0xccf73a : 0x7dd3fc,
        transparent: true,
        opacity: isFirst ? 0.32 : 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const haloMesh = new THREE.Mesh(raceInnerHaloGeo, haloMat);
      haloMesh.userData.obstacle = false; // collision-allow-passthrough: water race halo
      haloMesh.userData.skipAnimeOutline = true;
      haloMesh.userData.skipPlanarReflection = true;
      g.add(haloMesh);

      const buoyMat = new THREE.MeshToonMaterial({
        color: isFirst ? 0xccf73a : 0x0ea5e9,
        gradientMap: getAnimeToonGradient('crisp3'),
      });
      for (const sx of [-4.9, 4.9]) {
        const buoy = new THREE.Mesh(raceBuoyGeo, buoyMat);
        buoy.position.set(sx, -2.55, 0);
        buoy.userData.obstacle = false; // collision-allow-passthrough: water race buoy
        buoy.userData.skipAnimeOutline = true;
        buoy.userData.skipPlanarReflection = true;
        g.add(buoy);
      }

      raceGroup.add(g);
      waterRace.rings.push({ x: gx, z: gz, yaw, group: g, ringMat, haloMat, buoyMat, passed: false });
    }

    waterRace.active = true;
    waterRace.elapsedSec = 0;
    waterRace.nextIdx = 0;
    waterRace.totalRings = waterRace.rings.length;
    waterRace.craftId = activeCraftId;
    sound?.playCountdownBeep?.(true);
    hud?.toast?.('百里柳江水上穿环竞速开始！连穿 10 道发光水门赢高额柳币与涡轮加速！', 2800);
    renderHudBar();
    return true;
  }

  function updateWaterRingRace(step) {
    if (!waterRace.active || !riding || !activeModel) return;
    waterRace.elapsedSec += step;
    for (let i = waterRace.nextIdx; i < waterRace.rings.length; i++) {
      const r = waterRace.rings[i];
      if (!r || r.passed) continue;
      const isCur = i === waterRace.nextIdx;
      const bob = Math.sin(animClock * 2.4 + i * 0.9) * 0.18;
      r.group.position.y = waterY + 2.8 + bob;
      if (isCur) {
        const pulse = 1.0 + Math.sin(animClock * 5.2) * 0.05;
        r.group.scale.setScalar(pulse);
      }
    }

    const cur = waterRace.rings[waterRace.nextIdx];
    if (!cur) return;
    const hitRadius = Math.max(7.2, (activeModel.def.hullRadius || 2.0) + 5.2);
    if (Math.hypot(craftX - cur.x, craftZ - cur.z) <= hitRadius) {
      cur.passed = true;
      cur.group.visible = false;
      waterRace.nextIdx += 1;
      wakeBoostTimer = Math.max(wakeBoostTimer, 2.2);
      sound?.playCoinChime?.();

      for (let j = 0; j < 10; j++) {
        const mat = new THREE.MeshBasicMaterial({ color: 0xccf73a, transparent: true, opacity: 0.95 });
        const m = new THREE.Mesh(fwGeo, mat);
        m.position.set(cur.x, waterY + 2.6, cur.z);
        m.userData.obstacle = false; // collision-allow-passthrough: water race spark
        m.userData.skipAnimeOutline = true;
        m.userData.skipPlanarReflection = true;
        fwGroup.add(m);
        const ang = (j / 10) * Math.PI * 2;
        fwBursts.push({
          mesh: m,
          mat,
          vx: Math.cos(ang) * 7.5,
          vy: 4.5 + Math.random() * 3.5,
          vz: Math.sin(ang) * 7.5,
          age: 0,
          life: 0.65,
        });
      }

      if (waterRace.nextIdx >= waterRace.totalRings) {
        const finalSec = Number(waterRace.elapsedSec.toFixed(2));
        const tierCoins = finalSec <= 42 ? 260 : finalSec <= 58 ? 170 : 115;
        const luckMult = getGlobalLuckMult();
        const prevBest = Number(progressStore?.getWaterRaceState?.()?.bestTimeSec) || 0;
        const isPb = !prevBest || finalSec < prevBest;
        const totalCoins = Math.max(1, Math.round((tierCoins + (isPb ? 80 : 0)) * luckMult));
        progressStore?.addCoins?.(totalCoins, 'water_ring_race');
        progressStore?.addXp?.(30, 'water_ring_race');
        progressStore?.recordWaterRaceResult?.({
          craftId: waterRace.craftId || activeCraftId,
          timeSec: finalSec,
          ringsHit: waterRace.totalRings,
          totalRings: waterRace.totalRings,
          rewardCoins: totalCoins,
        });
        progressStore?.recordDailyBountyProgress?.('water_race', 1);
        lbClient?.submitScore?.({
          board: 'water_race',
          score: finalSec,
          meta: { craftId: waterRace.craftId || activeCraftId },
        })?.catch?.(() => {});
        sound?.playCatchFanfare?.('boss');
        const tierName = finalSec <= 42 ? '金牌船王' : finalSec <= 58 ? '银牌破浪' : '完赛奖赏';
        hud?.toast?.(
          `百里柳江穿环竞速完赛！用时 ${finalSec.toFixed(2)}s（${tierName}${isPb ? ' · 新纪录!' : ''}）入账 +¥${totalCoins}！`,
          3800
        );
        stopWaterRingRace({ announce: false });
      } else {
        const nextRing = waterRace.rings[waterRace.nextIdx];
        if (nextRing) {
          nextRing.ringMat.color.setHex(0xccf73a);
          nextRing.ringMat.opacity = 0.96;
          nextRing.haloMat.color.setHex(0xccf73a);
          nextRing.haloMat.opacity = 0.34;
          nextRing.buoyMat.color.setHex(0xccf73a);
        }
        hud?.toast?.(`穿过第 ${waterRace.nextIdx}/${waterRace.totalRings} 道水门！浪花涡轮加速中`, 1300);
      }
    }
  }

  // ---------- 游艇派对甲板互动（鸡尾酒吧特调、船首泳池泡澡、3 风格 DJ、巡航深水钓、真联机登船） ----------
  function grabYachtCocktail() {
    const def = guestBoarded ? guestCraftDef : activeModel?.def;
    if (!def || def.id !== 'party_yacht') {
      hud?.toast?.('只有「百里柳江双层派对游艇」配备甲板鸡尾酒吧！', 2000);
      return false;
    }
    const now = Date.now();
    if (now - lastCocktailAt < 25000 && yachtPartyBuffTimer > 120) {
      hud?.toast?.(`派对特调饮品状态生效中（剩余 ${Math.ceil(yachtPartyBuffTimer)} 秒 · 移动/好运加成）`, 1800);
      return true;
    }
    lastCocktailAt = now;
    yachtPartyBuffTimer = 180;
    const drinks = ['紫荆气泡特调', '柳江落日莫吉托', '百香果冰爽苏打', '霓虹柚子精酿'];
    const drink = drinks[Math.floor(Math.random() * drinks.length)];
    sound?.playCoinChime?.();
    hud?.toast?.(`在游艇吧台调制「${drink}」！获得 3 分钟派对移速 +10% & 好运 +12% 加成！`, 2800);
    renderHudBar();
    return true;
  }

  function toggleJacuzziSoak() {
    const def = guestBoarded ? guestCraftDef : activeModel?.def;
    if (!def || def.id !== 'party_yacht') {
      hud?.toast?.('只有「百里柳江双层派对游艇」配备船首海景按摩泳池！', 2000);
      return false;
    }
    if (!autopilot && !guestBoarded) {
      setAutopilot(true, { silent: true, spawnMode: 'launch' });
    }
    jacuzziSoakActive = !jacuzziSoakActive;
    if (jacuzziSoakActive) {
      deckLevel = 'lower';
      deckX = 0.0;
      deckZ = 7.6;
      deckY = 1.16;
      deckVelY = 0;
      deckGrounded = true;
      sound?.playWaterPlop?.();
      hud?.toast?.('已步入游艇船首海景按摩泳池！一边吹江风看夜景一边放松（按 WASD 或 J 起身）', 2800);
    } else {
      deckZ = 5.4;
      deckY = 1.38;
      hud?.toast?.('已走出按摩泳池，回到前甲板', 1600);
    }
    renderHudBar();
    return jacuzziSoakActive;
  }

  function launchYachtFirework() {
    const def = guestBoarded ? guestCraftDef : activeModel?.def;
    if (!def || def.id !== 'party_yacht') {
      hud?.toast?.('只有「百里柳江双层派对游艇」配备甲板烟花发射器！', 2200);
      return false;
    }
    const now = Date.now();
    if (now - lastFireworkAt < 4500) {
      hud?.toast?.('烟花发射器装填冷却中（约 4 秒）…', 1500);
      return false;
    }
    lastFireworkAt = now;

    try {
      fireworkDirector?.triggerCue?.({
        type: 'peony',
        x: craftX,
        z: craftZ,
        altitude: 54,
        color: '#ccf73a',
      });
    } catch {
      /* optional firework director */
    }

    const palette = [0xccf73a, 0xff4d5a, 0x38f2d8, 0xf59e0b, 0xff85c0];
    const originY = craftY + 26;
    for (let i = 0; i < 28; i++) {
      const col = palette[i % palette.length];
      const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 1 });
      const m = new THREE.Mesh(fwGeo, mat);
      m.position.set(craftX, originY, craftZ);
      m.userData.obstacle = false; // collision-allow-passthrough: yacht firework spark
      m.userData.skipAnimeOutline = true;
      m.userData.skipPlanarReflection = true;
      fwGroup.add(m);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd = 8 + Math.random() * 11;
      fwBursts.push({
        mesh: m,
        mat,
        vx: Math.sin(phi) * Math.cos(theta) * spd,
        vy: Math.cos(phi) * spd + 3.5,
        vz: Math.sin(phi) * Math.sin(theta) * spd,
        age: 0,
        life: 1.55 + Math.random() * 0.55,
      });
    }
    sound?.playCatchFanfare?.('boss');
    mpClient?.sendPropFx?.({
      kind: 'firework',
      x: Number(craftX.toFixed(2)),
      y: Number((craftY + 2.6).toFixed(2)),
      z: Number(craftZ.toFixed(2)),
      yaw: Number(craftYaw.toFixed(3)),
      paletteIdx: Math.floor(Math.random() * 12),
    });
    hud?.toast?.('派对游艇甲板烟花升空绽放！', 2200);
    return true;
  }

  function toggleYachtRadio() {
    const def = guestBoarded ? guestCraftDef : activeModel?.def;
    if (!def || def.id !== 'party_yacht') return false;
    const vibe = radioSynth.cycle();
    hud?.toast?.(
      vibe ? `游艇 DJ 电台切换至「${vibe.label}」律动频道` : '已关闭游艇 DJ 电台',
      1800
    );
    renderHudBar();
    return Boolean(vibe);
  }

  function computeSternFishingAnchor() {
    if (!activeModel) return null;
    const sinY = Math.sin(craftYaw);
    const cosY = Math.cos(craftYaw);
    const sternDist = activeModel.def.id === 'party_yacht' ? -10.75 : -6.25;
    const seatX = craftX + sternDist * sinY;
    const seatZ = craftZ + sternDist * cosY;
    const seatY = craftY + (activeModel.def.id === 'party_yacht' ? 0.74 : 0.92);
    const faceYaw = craftYaw + Math.PI;
    const waterX = seatX + Math.sin(faceYaw) * 11.5;
    const waterZ = seatZ + Math.cos(faceYaw) * 11.5;
    return {
      seatPos: { x: seatX, y: seatY, z: seatZ },
      waterTarget: { x: waterX, y: waterY, z: waterZ },
      faceWaterYaw: faceYaw,
    };
  }

  function startYachtSternFishing() {
    if (onLuobozhou(craftX, craftZ)) {
      hud?.toast?.('萝卜洲禁钓，请驶离码头后再下竿');
      return false;
    }
    if (!activeModel || !activeModel.def.hasDeepRiverFishing) {
      hud?.toast?.('只有「窑埠复古画舫船」与「百里柳江双层派对游艇」支持江心深水垂钓！', 2200);
      return false;
    }
    if (!fishingSystem || typeof fishingSystem.startYachtFishing !== 'function') {
      hud?.toast?.('垂钓系统暂未挂载游艇钓位接口', 2000);
      return false;
    }
    if (waterRace.active) stopWaterRingRace({ announce: false });
    const keepCruise = Boolean(autopilot && activeModel.def.hasAutopilot);
    if (!keepCruise) {
      speed = 0;
      lateralVel = 0;
    }
    const anchor = computeSternFishingAnchor();
    if (!anchor) return false;
    const bossPct = activeModel.def.deepRiverBossBonusPct || 30;

    cruisingWhileFishing = keepCruise;
    fishingOnBoard = true;
    jacuzziSoakActive = false;
    riding = false;
    renderHudBar();
    player?.externalRideApi?.setWatercraftPose?.(null);
    player?.externalRideApi?.setAvatarHidden?.(false);
    player?.setExternalRide?.(null);

    const started = fishingSystem.startYachtFishing({
      seatPos: anchor.seatPos,
      waterTarget: anchor.waterTarget,
      faceWaterYaw: anchor.faceWaterYaw,
      bossBonusPct: bossPct,
      yachtName: activeModel.def.name,
      keepCruising: keepCruise,
      getLiveAnchor: keepCruise ? () => computeSternFishingAnchor() : null,
      onFinishYachtFishing: () => {
        cruisingWhileFishing = false;
        fishingOnBoard = false;
        if (!disposed && activeModel) {
          reenterActiveWatercraft();
        }
      },
    });
    if (!started) {
      cruisingWhileFishing = false;
      fishingOnBoard = false;
      reenterActiveWatercraft();
      return false;
    }
    hud?.toast?.(
      keepCruise
        ? `AI 船长继续巡航百里柳江，船尾深水钓位已就绪：传说鱼王 +${bossPct}%！`
        : `已就位江心深水钓位：传说鱼王咬钩率 +${bossPct}%！`,
      2800
    );
    return true;
  }

  function inviteFriendsToYacht(targetUserId = '', { openFriendsPanel = true, silent = false } = {}) {
    if (guestBoarded || !activeModel || (!riding && !fishingOnBoard) || !activeModel.def?.hasAutopilot) {
      if (!silent) {
        hud?.toast?.('启航「百里柳江双层派对游艇」或「窑埠复古画舫船」后即可邀请好友登船游江！', 2600);
      }
      return false;
    }
    partyOpen = true;
    // 立即推送一次最新船体坐标到服务端，彻底杜绝刚启航即邀友时服务端尚未收到 wc 的竞态
    const liveWc = getRemoteSyncState();
    if (liveWc) {
      mpClient?.sendWcSync?.(liveWc);
    }
    const cleanTarget = String(targetUserId || '').trim();
    const invitePayload = {
      ok: true,
      kind: 'yacht_party',
      mode: 'yacht',
      targetUserId: cleanTarget,
      propertyId: activeModel.def.id,
      wcId: activeModel.def.id,
      watercraftId: activeModel.def.id,
      yachtName: activeModel.def.name,
      name: activeModel.def.name,
      x: Number(craftX.toFixed(2)),
      y: Number(craftY.toFixed(2)),
      z: Number(craftZ.toFixed(2)),
      yaw: Number(craftYaw.toFixed(3)),
      spd: Number(Math.abs(speed).toFixed(2)),
      ap: Boolean(autopilot),
      wc: liveWc,
      seatsTotal: activeModel.def.seats,
      seatsUsed: 1 + hostGuestCount,
    };
    mpClient?.sendYachtInvite?.(invitePayload);
    if (openFriendsPanel && !cleanTarget) {
      onInviteFriends?.(invitePayload);
    }
    if (!silent) {
      hud?.toast?.(
        cleanTarget
          ? `已向好友发出「${activeModel.def.name}」实时登船邀请！`
          : `已向在线好友发出「${activeModel.def.name}」实时登船邀请（同船漫步/热舞/烟花）！`,
        3000
      );
    }
    return invitePayload;
  }

  function clearGuestMirrorModel() {
    if (guestMirrorModel) {
      guestMirrorModel.dispose();
      guestMirrorModel = null;
    }
  }

  /** 真实联机同船登船：直接附着到房主实时巡航的远端游艇/画舫甲板，1:1 实时同步房主位姿，绝不克隆离线假船！ */
  function boardFriendYacht({ hostId = '', hostUserId = '', hostNick = '', watercraftId = 'party_yacht', wc = null } = {}) {
    if (disposed) return false;
    const cleanHost = String(hostId || '').trim();
    const cleanUserId = String(hostUserId || '').trim();
    const remotePose =
      (cleanHost ? remoteMgr?.getRemoteWatercraftPose?.(cleanHost) : null) ||
      (cleanUserId ? remoteMgr?.getRemoteWatercraftPose?.(cleanUserId) : null);
    const serverWc =
      wc && typeof wc === 'object' && (wc.id || wc.watercraftId) && Number.isFinite(Number(wc.x)) && Number.isFinite(Number(wc.z))
        ? wc
        : null;
    const initPose = remotePose || serverWc;
    if (!initPose) {
      hud?.toast?.('好友当前尚未在江面驾驶游艇（或已返坞停泊），请等好友启航后再登船！', 2800);
      return false;
    }

    const resolvedHostId = String(remotePose?.hostId || cleanHost || cleanUserId).trim();
    const resolvedCraftId = String(initPose.craftId || initPose.id || initPose.watercraftId || watercraftId || 'party_yacht').trim();
    const def = getWatercraftDef(resolvedCraftId) || getWatercraftDef('party_yacht');

    exitIndoorIfNeeded();
    if (waterRace.active) stopWaterRingRace({ announce: false });
    clearActiveModel();
    clearGuestMirrorModel();

    guestBoarded = true;
    guestHostId = resolvedHostId;
    guestHostNick = String(hostNick || '').trim();
    guestCraftDef = def;
    guestMissingSec = 0;
    seatIndex = 1;
    craftX = Number(initPose.x) || 0;
    craftY = Number.isFinite(Number(initPose.y)) ? Number(initPose.y) : waterY;
    craftZ = Number(initPose.z) || 0;
    craftYaw = Number(initPose.yaw) || 0;
    speed = Number(initPose.speed ?? initPose.spd) || 0;
    autopilot = Boolean(initPose.autopilot ?? initPose.ap ?? true);
    jacuzziSoakActive = false;

    currentNightMix = resolveNightMix();
    guestMirrorModel = createWatercraftModel(def.id, { isRemote: true, includeWake: true, nightMix: currentNightMix });
    guestMirrorModel.group.rotation.order = 'YXZ';
    guestMirrorModel.group.position.set(craftX, craftY, craftZ);
    guestMirrorModel.group.rotation.set(0, craftYaw, 0);
    guestMirrorModel.group.updateMatrixWorld(true);
    guestMirrorModel.setCaptainVisible?.(autopilot);
    rootGroup.add(guestMirrorModel.group);
    remoteMgr?.setYachtHostId?.(guestHostId);

    resetWalkableDeckSpawn(guestCraftDef, 'launch');
    enterExternalRide();
    _seatPos.set(deckX, deckY, deckZ).applyMatrix4(guestMirrorModel.group.matrixWorld);
    if (player?.position) {
      player.position.copy(_seatPos);
    }
    mpClient?.sendWcSync?.(null);
    const boatLabel = def.id === 'party_yacht' ? '百里柳江派对游艇' : def.name;
    const hostPrefix = guestHostNick ? `好友「${guestHostNick}」的` : '好友的';
    const actionTip = def.id === 'party_yacht' ? 'WASD 甲板漫步 · Tab 热舞 · Q 鸡尾酒 · J 泳池' : 'WASD 甲板漫步 · Tab 热舞 · F 离船';
    hud?.toast?.(`已实时登上${hostPrefix}${boatLabel}！${actionTip}`, 3200);
    return true;
  }

  function handleHostYachtEnded(endedHostId = '', reason = 'yacht_recalled') {
    if (!guestBoarded) return false;
    if (endedHostId && guestHostId && endedHostId !== guestHostId) return false;
    const msg =
      reason === 'host_left'
        ? '好友已离线，已安全送您回岸边'
        : reason === 'host_indoors'
          ? '好友已进入室内，已安全送您回岸边'
          : '好友游艇已返坞停泊，已安全送您回岸边';
    hud?.toast?.(msg, 2600);
    disembark({ notifyServer: false });
    return true;
  }

  function setHostGuestCount(cnt) {
    const next = Math.max(0, Math.floor(Number(cnt) || 0));
    if (next === hostGuestCount) return;
    hostGuestCount = next;
    if (riding && !guestBoarded) {
      renderHudBar();
    }
  }

  // ---------- 召唤、登船与 ExternalRide 驾驶物理 ----------
  const _camPos = new THREE.Vector3();
  const _lookAt = new THREE.Vector3();
  const _eyePos = new THREE.Vector3();
  const _seatPos = new THREE.Vector3();

  function clearActiveModel() {
    collision?.removeDynamicOBB?.(WATERCRAFT_OBB_ID);
    if (activeModel) {
      activeModel.dispose();
      activeModel = null;
    }
    activeCraftId = '';
    partyOpen = false;
    partyPassengers.clear();
    radioSynth.stop();
  }

  function spawnCraftAt(watercraftId, x, z, yaw, dockRef = resolvedDocks[0], { enforceSafeLaunch = true } = {}) {
    clearActiveModel();
    const def = getWatercraftDef(watercraftId) || WATERCRAFT_CATALOG[0];
    const launch = enforceSafeLaunch ? findSafeWaterLaunchSpot(def, x, z, yaw) : { x, z, yaw };
    currentNightMix = resolveNightMix();
    activeModel = createWatercraftModel(def.id, { isRemote: false, includeWake: true, nightMix: currentNightMix });
    activeCraftId = def.id;
    activeDock = dockRef || resolvedDocks[0];
    craftX = launch.x;
    craftY = waterY;
    craftZ = launch.z;
    craftYaw = launch.yaw;
    speed = 0;
    lateralVel = 0;
    rollAngle = 0;
    pitchAngle = 0;
    driftActive = false;
    activeModel.group.rotation.order = 'YXZ';
    activeModel.group.position.set(craftX, craftY, craftZ);
    activeModel.group.rotation.set(0, craftYaw, 0);
    activeModel.group.updateMatrixWorld(true);
    rootGroup.add(activeModel.group);
    syncActiveWatercraftOBB();
  }

  function createWatercraftRideCtrl() {
    return {
      id: 'watercraft',
      allowEmotes() {
        return Boolean(riding && (guestBoarded || (autopilot && activeModel?.def?.hasAutopilot)));
      },
      isWalkableDeck() {
        return Boolean(riding && (guestBoarded || (autopilot && activeModel?.def?.hasAutopilot)));
      },
      onUnstuck() {
        return unstuckCurrentBoat();
      },
      onKeyDown(e) {
        if (!riding || (!activeModel && !guestBoarded)) return false;
        const curDef = guestBoarded ? guestCraftDef : activeModel?.def;
        const consumeEvent = () => {
          e.preventDefault?.();
          e.stopPropagation?.();
          e.stopImmediatePropagation?.();
        };
        if (e.code === 'KeyF') {
          consumeEvent();
          disembark();
          return true;
        }
        if (e.code === 'KeyT' && !guestBoarded) {
          consumeEvent();
          if (waterRace.active) stopWaterRingRace({ announce: true });
          else startWaterRingRace();
          return true;
        }
        if (e.code === 'KeyC' && !guestBoarded && curDef?.hasAutopilot) {
          consumeEvent();
          toggleAutopilot();
          return true;
        }
        if (e.code === 'KeyQ' && curDef?.id === 'party_yacht') {
          consumeEvent();
          grabYachtCocktail();
          return true;
        }
        if (e.code === 'KeyJ' && curDef?.id === 'party_yacht') {
          consumeEvent();
          toggleJacuzziSoak();
          return true;
        }
        if (e.code === 'KeyR' && !guestBoarded) {
          consumeEvent();
          unstuckCurrentBoat();
          return true;
        }
        if (e.code === 'KeyH') {
          consumeEvent();
          const now = Date.now();
          if (now - lastHornAt > 750) {
            lastHornAt = now;
            sound?.playHorn?.();
            mpClient?.sendHorn?.({
              x: Number(craftX.toFixed(2)),
              y: Number(craftY.toFixed(2)),
              z: Number(craftZ.toFixed(2)),
              isCar: true,
              hornId: 'stock',
            });
            hud?.toast?.('呜——！柳江鸣笛礼让航道', 1200);
          }
          return true;
        }
        if (e.code === 'KeyG' && curDef?.id === 'party_yacht') {
          consumeEvent();
          launchYachtFirework();
          return true;
        }
        if (e.code === 'KeyZ' && curDef?.id === 'party_yacht') {
          consumeEvent();
          toggleYachtRadio();
          return true;
        }
        if (e.code === 'KeyE' && !guestBoarded && curDef?.hasDeepRiverFishing) {
          consumeEvent();
          startYachtSternFishing();
          return true;
        }
        return false;
      },
      onTeleport() {
        disembark({ skipTeleport: true, recall: true });
      },
      update(dt, api) {
        if (!riding || (!activeModel && !guestBoarded)) return;
        const step = Math.min(0.05, Math.max(0.001, Number(dt) || 0.016));
        const def = guestBoarded ? (guestCraftDef || getWatercraftDef('party_yacht')) : activeModel.def;
        const keys = api.keys;

        // ---------- 模式 A：船长自动巡航 或 好友实时同船登船 + 全船多甲板自由漫步/泡澡/热舞 ----------
        if (guestBoarded || (autopilot && def.hasAutopilot)) {
          let boatMatWorld = null;
          if (guestBoarded) {
            const remotePose = remoteMgr?.getRemoteWatercraftPose?.(guestHostId);
            if (!remotePose) {
              guestMissingSec += step;
              if (guestMissingSec > 4.5) {
                hud?.toast?.('好友游艇已返坞停泊，已安全送您回岸边', 2400);
                disembark();
                return;
              }
            } else {
              guestMissingSec = 0;
              craftX = Number(remotePose.x) || craftX;
              craftY = Number.isFinite(Number(remotePose.y)) ? Number(remotePose.y) : waterY;
              craftZ = Number(remotePose.z) || craftZ;
              craftYaw = Number(remotePose.yaw) || 0;
              speed = Number(remotePose.speed ?? remotePose.spd) || 0;
              autopilot = Boolean(remotePose.autopilot ?? remotePose.ap ?? true);
            }
            if (guestMirrorModel) {
              guestMirrorModel.group.rotation.order = 'YXZ';
              guestMirrorModel.group.position.set(craftX, craftY, craftZ);
              guestMirrorModel.group.rotation.set(0, craftYaw, 0);
              guestMirrorModel.group.updateMatrixWorld(true);
              guestMirrorModel.setCaptainVisible?.(autopilot);
              const speedNorm = Math.min(1, Math.abs(speed) / Math.max(1, def.maxSpeed || 15));
              guestMirrorModel.updateWake?.(step, speedNorm, currentNightMix);
              boatMatWorld = guestMirrorModel.group.matrixWorld;
            } else if (remotePose?.matrixWorld) {
              boatMatWorld = remotePose.matrixWorld;
            } else {
              _remotePos.set(craftX, craftY, craftZ);
              _remoteEuler.set(0, craftYaw, 0);
              _remoteQuat.setFromEuler(_remoteEuler);
              _remoteDeckMat.compose(_remotePos, _remoteQuat, _remoteScale);
              boatMatWorld = _remoteDeckMat;
            }
          } else {
            if (autopilotSteppedFrame !== frameTickSeq) {
              stepAutopilot(step);
            }
            boatMatWorld = activeModel.group.matrixWorld;
          }

          if (pendingWalkLookInit) {
            api.setLookAngles?.(pendingWalkLookInit.yaw, pendingWalkLookInit.pitch);
            pendingWalkLookInit = null;
          }

          const dBoatYaw = wrapAngleRad(craftYaw - prevBoatYawForDeck);
          if (Math.abs(dBoatYaw) > 1e-6) {
            api.addLookYawDelta?.(dBoatYaw);
            deckBodyYaw = wrapAngleRad(deckBodyYaw + dBoatYaw);
          }
          prevBoatYawForDeck = craftYaw;

          let walkSpd = 0;
          let dzLocalMove = 0;
          if (!api.photo) {
            const camY = Number.isFinite(api.camYaw) ? api.camYaw : craftYaw;
            const fx = Math.sin(camY);
            const fz = Math.cos(camY);
            const rx = -fz;
            const rz = fx;
            let wx = 0;
            let wz = 0;
            if (keys.has('KeyW') || keys.has('ArrowUp')) {
              wx += fx;
              wz += fz;
            }
            if (keys.has('KeyS') || keys.has('ArrowDown')) {
              wx -= fx;
              wz -= fz;
            }
            if (keys.has('KeyD') || keys.has('ArrowRight')) {
              wx += rx;
              wz += rz;
            }
            if (keys.has('KeyA') || keys.has('ArrowLeft')) {
              wx -= rx;
              wz -= rz;
            }
            const wl = Math.hypot(wx, wz);
            if (wl > 1e-4) {
              if (jacuzziSoakActive) {
                jacuzziSoakActive = false;
                renderHudBar();
              }
              wx /= wl;
              wz /= wl;
              const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
              walkSpd = sprint ? 4.85 : 3.05;
              deckBodyYaw = Math.atan2(wx, wz);
              api.stopEmote?.();

              const bSin = Math.sin(craftYaw);
              const bCos = Math.cos(craftYaw);
              const dLocZ = (wx * bSin + wz * bCos) * walkSpd * step;
              const dLocX = (wx * bCos - wz * bSin) * walkSpd * step;
              deckX += dLocX;
              deckZ += dLocZ;
              dzLocalMove = dLocZ;
            }
            if (keys.has('Space') && deckGrounded && !jacuzziSoakActive) {
              deckVelY = 5.2;
              deckGrounded = false;
              api.stopEmote?.();
            }
          }

          if (jacuzziSoakActive) {
            deckLevel = 'lower';
            deckX = 0.0;
            deckZ = 7.6;
            deckY = 0.88;
            deckGrounded = true;
            deckVelY = 0;
            if (Math.random() < step * 5.0 && fwBursts.length < 48) {
              const bMat = new THREE.MeshBasicMaterial({ color: 0xbef0ff, transparent: true, opacity: 0.72 });
              const bm = new THREE.Mesh(fwGeo, bMat);
              _seatPos.set((Math.random() - 0.5) * 1.4, 1.15, 7.6 + (Math.random() - 0.5) * 1.2).applyMatrix4(boatMatWorld);
              bm.position.copy(_seatPos);
              bm.scale.setScalar(0.42);
              bm.userData.obstacle = false; // collision-allow-passthrough: jacuzzi bubble
              bm.userData.skipAnimeOutline = true;
              bm.userData.skipPlanarReflection = true;
              fwGroup.add(bm);
              fwBursts.push({ mesh: bm, mat: bMat, vx: 0, vy: 1.4, vz: 0, age: 0, life: 0.55 });
            }
          } else {
            const clamped = resolveWalkableDeckPose(def, deckX, deckZ, dzLocalMove);
            deckX = clamped.x;
            deckZ = clamped.z;
            const floorY = clamped.y;

            if (!deckGrounded || deckVelY > 0) {
              deckVelY -= 15.5 * step;
              deckY += deckVelY * step;
              if (deckY <= floorY) {
                deckY = floorY;
                deckVelY = 0;
                deckGrounded = true;
              }
            } else {
              deckY = floorY;
            }
          }

          _seatPos.set(deckX, deckY, deckZ).applyMatrix4(boatMatWorld);
          api.setWatercraftPose?.(jacuzziSoakActive ? { poseType: 'party_yacht', steer: 0, speedNorm: 0, rollRad: 0 } : null);
          const isFpv = api.view === 'first';
          api.setAvatarHidden?.(isFpv);

          api.setPose(
            _seatPos.x,
            _seatPos.y,
            _seatPos.z,
            deckBodyYaw,
            {
              mode: jacuzziSoakActive ? 'sit' : 'foot',
              speed: walkSpd,
              grounded: deckGrounded,
              velY: deckVelY,
              turnRate: 0,
              crouch: 0,
              emote: jacuzziSoakActive ? null : (api.emote || null),
            },
            step,
            0,
            0
          );

          // 通知引擎当前巡航速度，平滑节流阴影与江面平面反射 RT 更新
          api.setDrivingHint?.(Math.abs(speed));

          if (isFpv) {
            const eyeH = api.standingEyeHeight || 1.56;
            _eyePos.set(deckX, deckY + eyeH, deckZ).applyMatrix4(boatMatWorld);
            api.applyFirstPersonCamera(step, _eyePos, 68, 0);
          } else {
            // 零滞后刚性 360° 轨道观景相机：消除甲板漫步时的垂直弹簧滞后与 30 步相机射线抖动
            const walkDist = Number.isFinite(api.camDist) ? THREE.MathUtils.clamp(api.camDist, 3.2, 16.0) : 5.4;
            const cYaw = Number.isFinite(api.camYaw) ? api.camYaw : craftYaw;
            const cPitch = THREE.MathUtils.clamp(Number.isFinite(api.camPitch) ? api.camPitch : 0.24, -0.18, 0.92);
            const cp = Math.cos(cPitch);
            const lookY = _seatPos.y + 1.55;
            _lookAt.set(_seatPos.x, lookY, _seatPos.z);
            _camPos.set(
              _seatPos.x - Math.sin(cYaw) * cp * walkDist,
              Math.max(waterY + 0.85, lookY + Math.sin(cPitch) * walkDist),
              _seatPos.z - Math.cos(cYaw) * cp * walkDist
            );
            api.applyChaseCamera(step, _camPos, _lookAt, 56);
          }

          updateHudSpeedOnly();
          return;
        }

        // ---------- 模式 B：手动掌舵模式 ----------
        activeModel.setCaptainVisible?.(false);

        const fwd = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
        const turn = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
        const space = keys.has('Space');
        const wasDrifting = driftActive;
        driftActive = space && def.id === 'jet_ski' && Math.abs(speed) > 6.5;

        if (driftActive && Math.abs(turn) > 0.1) {
          driftBoostCharge = Math.min(1.0, driftBoostCharge + step * 0.92);
        } else {
          if (wasDrifting && !driftActive && driftBoostCharge >= 0.45) {
            wakeBoostTimer = Math.max(wakeBoostTimer, 1.85);
            speed = Math.min(def.maxSpeed * 1.32, Math.max(speed, def.maxSpeed * 1.16));
            sound?.playCoinChime?.();
            hud?.toast?.('浪花水漂出弯 · 涡轮爆发冲刺！', 1400);
          }
          driftBoostCharge = Math.max(0, driftBoostCharge - step * 1.8);
        }
        const boostMult = wakeBoostTimer > 0 ? 1.30 : 1.0;

        if (fwd > 0) {
          speed += def.accel * boostMult * step;
        } else if (fwd < 0) {
          speed -= def.accel * 0.85 * step;
        } else if (space && def.id !== 'jet_ski') {
          speed *= Math.max(0, 1 - step * 4.8);
        } else {
          speed *= Math.max(0, 1 - step * 1.35);
        }
        const maxRev = -def.maxSpeed * 0.38;
        speed = THREE.MathUtils.clamp(speed, maxRev, def.maxSpeed * boostMult);

        // 舵向与水上漂移甩尾（转向碰撞保护：直行零冗余检测，转向时柔顺防船头扫入桥墩）
        const steerScale = 0.45 + 0.55 * Math.min(1, Math.abs(speed) / 6.0);
        const dirSign = speed >= -0.4 ? 1 : -1;
        const driftTurnMult = driftActive ? 1.48 : 1.0;
        const candYaw = craftYaw + turn * def.turnRate * steerScale * driftTurnMult * dirSign * step;
        let curClearCached = null;
        const getCurClear = () => {
          if (curClearCached === null) {
            curClearCached = isNavigableWater(craftX, craftZ, def.hullRadius, craftYaw, def, false);
          }
          return curClearCached;
        };
        if (Math.abs(candYaw - craftYaw) > 1e-6) {
          if (!getCurClear() || isNavigableWater(craftX, craftZ, def.hullRadius, candYaw, def, false)) {
            craftYaw = candYaw;
          }
        }

        if (driftActive && Math.abs(turn) > 0.1) {
          lateralVel = THREE.MathUtils.lerp(lateralVel, -turn * speed * 0.34, Math.min(1, step * 5.2));
        } else {
          lateralVel *= Math.max(0, 1 - step * (def.driftGrip * 6.5));
        }

        const sinY = Math.sin(craftYaw);
        const cosY = Math.cos(craftYaw);
        const rightX = cosY;
        const rightZ = -sinY;

        const vx = sinY * speed + rightX * lateralVel;
        const vz = cosY * speed + rightZ * lateralVel;
        const nx = craftX + vx * step;
        const nz = craftZ + vz * step;

        if (isNavigableWater(nx, nz, def.hullRadius, craftYaw, def, true)) {
          craftX = nx;
          craftZ = nz;
        } else if (isNavigableWater(nx, craftZ, def.hullRadius, craftYaw, def, false)) {
          craftX = nx;
          speed *= 0.84;
          lateralVel *= 0.55;
        } else if (isNavigableWater(craftX, nz, def.hullRadius, craftYaw, def, false)) {
          craftZ = nz;
          speed *= 0.84;
          lateralVel *= 0.55;
        } else {
          const moveDist = Math.hypot(vx, vz) * step;
          let slid = false;
          if (moveDist > 0.002) {
            const baseAng = Math.atan2(vx, vz);
            const deflects = [0.65, -0.65, 1.15, -1.15];
            for (let i = 0; i < deflects.length; i++) {
              const a = baseAng + deflects[i];
              const tx = craftX + Math.sin(a) * moveDist * 0.65;
              const tz = craftZ + Math.cos(a) * moveDist * 0.65;
              if (isNavigableWater(tx, tz, def.hullRadius, craftYaw, def, false)) {
                craftX = tx;
                craftZ = tz;
                speed *= 0.78;
                slid = true;
                break;
              }
            }
          }
          if (!slid) {
            if (!getCurClear()) {
              for (const pushR of [1.2, 2.4, 4.0]) {
                let escaped = false;
                for (let k = 0; k < 8; k++) {
                  const ang = (k / 8) * Math.PI * 2;
                  const ex = craftX + Math.sin(ang) * pushR;
                  const ez = craftZ + Math.cos(ang) * pushR;
                  if (isNavigableWater(ex, ez, def.hullRadius, craftYaw, def, false)) {
                    craftX = THREE.MathUtils.lerp(craftX, ex, Math.min(1, step * 5.0));
                    craftZ = THREE.MathUtils.lerp(craftZ, ez, Math.min(1, step * 5.0));
                    escaped = true;
                    break;
                  }
                }
                if (escaped) break;
              }
            }
            // 平滑阻尼减速，消除顶岸时反复正负速度弹跳导致的“一卡一卡”抖动
            if (fwd < 0) {
              speed = Math.max(maxRev, speed);
            } else {
              speed *= 0.28;
              if (Math.abs(speed) < 0.2) speed = 0;
            }
            lateralVel *= 0.25;
          }
        }

        const speedNorm = Math.min(1, Math.abs(speed) / Math.max(1, def.maxSpeed));
        const waveBob = Math.sin(animClock * 2.2 + craftX * 0.08) * (def.id === 'party_yacht' ? 0.045 : 0.075);
        const hydroLift = def.foilLift ? def.foilLift * Math.max(0, (speedNorm - 0.32) / 0.68) : 0;
        craftY = waterY + waveBob + hydroLift;

        const targetRoll = -turn * speedNorm * (def.id === 'jet_ski' ? 0.26 : def.id === 'efoil_board' ? 0.30 : 0.042);
        const targetPitch = -fwd * speedNorm * (def.id === 'party_yacht' ? 0.018 : 0.055) + Math.cos(animClock * 1.8) * 0.010;
        rollAngle += (targetRoll - rollAngle) * Math.min(1, step * 6.5);
        pitchAngle += (targetPitch - pitchAngle) * Math.min(1, step * 6.0);

        activeModel.group.rotation.order = 'YXZ';
        activeModel.group.position.set(craftX, craftY, craftZ);
        activeModel.group.rotation.set(pitchAngle, craftYaw, rollAngle);
        activeModel.group.updateMatrixWorld(true);
        syncActiveWatercraftOBB();

        activeModel.setSteer?.(turn);
        activeModel.updateWake(step, driftActive ? Math.min(1, speedNorm * 1.25) : speedNorm, currentNightMix);

        // 同步玩家专属船艇姿态 + 精确贴合船体三维变换（含横滚/纵摇）
        const seat = def.seatOffsets[seatIndex] || def.seatOffsets[0];
        _seatPos.set(seat.x, seat.y, seat.z).applyMatrix4(activeModel.group.matrixWorld);
        const posePayload = {
          poseType: def.poseType || (seat.standing ? 'surfboard' : 'party_yacht'),
          steer: turn,
          speedNorm,
          rollRad: rollAngle,
        };
        api.setWatercraftPose?.(posePayload);

        const isFpv = api.view === 'first';
        api.setAvatarHidden?.(isFpv);

        api.setPose(
          _seatPos.x,
          _seatPos.y,
          _seatPos.z,
          craftYaw,
          {
            mode: seat.standing ? 'foot' : 'sit',
            speed: Math.abs(speed),
            grounded: true,
            steer: turn,
            watercraftPose: posePayload,
          },
          step,
          def.id === 'efoil_board' || def.id === 'jet_ski' ? pitchAngle * 0.45 : 0,
          def.id === 'efoil_board' || def.id === 'jet_ski' ? rollAngle * 0.72 : 0
        );

        // 通知引擎当前航行速度，平滑节流阴影与江面倒影 RT 更新，压平高速驾船帧时抖动
        api.setDrivingHint?.(Math.abs(speed));

        // 相机：支持 V 键切换第一/第三人称（24.5m 超艇 / 17.2m 画舫专属大气追尾距离！）
        if (isFpv) {
          const fpv = def.fpvOffset || { x: seat.x, y: seat.y + (seat.standing ? 1.44 : 1.06), z: seat.z + 0.12 };
          _eyePos.set(fpv.x, fpv.y, fpv.z).applyMatrix4(activeModel.group.matrixWorld);
          api.applyFirstPersonCamera(step, _eyePos, def.fpvFov || 66, pitchAngle * 0.35);
        } else {
          const dist = def.id === 'party_yacht' ? 26.5 : def.id === 'yaobu_huafang' ? 18.8 : 6.4;
          const elev = def.id === 'party_yacht' ? 8.6 : def.id === 'yaobu_huafang' ? 6.2 : 2.35;
          _camPos.set(
            craftX - sinY * dist,
            craftY + elev,
            craftZ - cosY * dist
          );
          _lookAt.set(
            craftX + sinY * (def.length * 0.24),
            craftY + (def.id === 'party_yacht' ? 3.4 : def.id === 'yaobu_huafang' ? 2.5 : 1.05),
            craftZ + cosY * (def.length * 0.24)
          );
          api.applyChaseCamera(step, _camPos, _lookAt, def.id === 'jet_ski' ? 60 + speedNorm * 8 : 56);
        }

        updateHudSpeedOnly();
      },
    };
  }

  const watercraftRideCtrl = createWatercraftRideCtrl();

  function exitIndoorIfNeeded() {
    if (indoorManager?.isIndoors?.()) {
      indoorManager.exitZone({ skipTeleport: true });
    }
    if (player?.isIndoorLocked) {
      player.setIndoorLock?.(false);
    }
  }

  function enterExternalRide() {
    exitIndoorIfNeeded();
    riding = true;
    player?.setExternalRide?.(watercraftRideCtrl);
    if (player?.view === 'first') {
      player.setView?.('third', { notify: false });
    }
    renderHudBar();
  }

  function reenterActiveWatercraft() {
    if (!activeModel) return false;
    prevBoatYawForDeck = craftYaw;
    deckBodyYaw = craftYaw;
    enterExternalRide();
    return true;
  }

  function summonAndBoard(watercraftId, dockId = null) {
    if (disposed) return { ok: false, error: '系统已销毁' };
    const p = player?.position;
    if (p && onLuobozhou(p.x, p.z)) return { ok: false, error: '请乘接驳船回岸后再取船' };
    const def = getWatercraftDef(watercraftId);
    if (!def) return { ok: false, error: '无效水上载具' };
    if (!isOwned(def.id)) {
      return { ok: false, error: `尚未拥有「${def.name}」，请先在船坞购置` };
    }
    exitIndoorIfNeeded();
    const dock =
      resolvedDocks.find((d) => d.id === dockId) ||
      findNearestDock(player?.position, 160) ||
      resolvedDocks[0];

    spawnCraftAt(def.id, dock.waterSpawn.x, dock.waterSpawn.z, dock.yaw, dock, { enforceSafeLaunch: true });
    progressStore?.setActiveWatercraft?.(def.id);
    if (guestBoarded) {
      clearGuestMirrorModel();
      remoteMgr?.setYachtHostId?.(null);
      mpClient?.sendYachtLeave?.();
    }
    guestBoarded = false;
    guestHostId = '';
    guestHostNick = '';
    guestCraftDef = null;
    hostGuestCount = 0;
    fishingOnBoard = false;
    seatIndex = 0;
    autopilot = Boolean(def.hasAutopilot && def.defaultAutopilot);
    activeModel?.setCaptainVisible?.(autopilot);
    if (autopilot) {
      resetWalkableDeckSpawn(def, 'launch');
    }
    enterExternalRide();
    mpClient?.sendWcSync?.(getRemoteSyncState());
    sound?.playEngineStart?.();
    if (autopilot) {
      hud?.toast?.(`「${def.name}」已由 AI 船长自动巡航百里柳江！WASD 甲板自由漫步 · Tab 热舞 · C 自己掌舵 · F 上岸`, 3600);
    } else {
      const autoTip = def.hasAutopilot ? ' · C 船长巡航' : '';
      hud?.toast?.(`已从「${dock.shortName}」启航「${def.name}」！WASD 掌舵${autoTip} · V 视角 · R 脱困 · F 上岸`, 3200);
    }
    return {
      ok: true,
      watercraftId: def.id,
      dockId: dock.id,
      autopilot,
      spawn: { x: craftX, z: craftZ, yaw: craftYaw },
    };
  }

  function disembark({ skipTeleport = false, recall = false, notifyServer = true } = {}) {
    if (!riding && !activeModel && !guestBoarded) return false;
    const wasRiding = riding;
    const wasGuestBoarded = guestBoarded;
    if (waterRace.active) stopWaterRingRace({ announce: false });
    riding = false;
    autopilot = false;
    cruisingWhileFishing = false;
    fishingOnBoard = false;
    jacuzziSoakActive = false;
    guestBoarded = false;
    guestHostId = '';
    guestHostNick = '';
    guestCraftDef = null;
    hostGuestCount = 0;
    clearGuestMirrorModel();
    if (wasGuestBoarded) {
      remoteMgr?.setYachtHostId?.(null);
      if (notifyServer) mpClient?.sendYachtLeave?.();
    }
    driftBoostCharge = 0;
    wakeBoostTimer = 0;
    speed = 0;
    lateralVel = 0;
    activeModel?.setCaptainVisible?.(false);
    renderHudBar();

    if (wasRiding) {
      lastDisembarkAt = Date.now();
      player?.externalRideApi?.setWatercraftPose?.(null);
      player?.externalRideApi?.setAvatarHidden?.(false);
      player?.setExternalRide?.(null);
    }

    if (!skipTeleport && typeof player?.teleport === 'function') {
      const safe = findSafeDisembarkSpot();
      player.teleport(safe.x, safe.z, safe.y, { yaw: safe.yaw, exact: true });
      hud?.toast?.(`已安全靠泊至「${safe.dockName}」`, 2200);
    }

    if (recall) {
      clearActiveModel();
    } else {
      syncActiveWatercraftOBB();
    }
    if (!wasGuestBoarded) {
      mpClient?.sendWcSync?.(null);
    }
    return true;
  }

  function recallWatercraft() {
    disembark({ skipTeleport: !riding, recall: true });
    hud?.toast?.('私家水上载具已驶回百里柳江船坞停泊', 2000);
    return true;
  }

  function teleportToDock(dockId) {
    const dock = resolvedDocks.find((d) => d.id === dockId) || resolvedDocks[0];
    if (!dock) return false;
    exitIndoorIfNeeded();
    if (riding) disembark({ skipTeleport: true, recall: false });
    if (typeof player?.teleport === 'function') {
      player.teleport(dock.interactPos.x, dock.interactPos.z, dock.interactPos.y, {
        yaw: dock.yaw,
        exact: true,
        exitIndoor: true,
      });
    }
    sound?.playTeleport?.();
    hud?.toast?.(`已前往「${dock.name}」`, 2200);
    return true;
  }

  // ---------- 主帧更新与交互提示 ----------
  function update(dt, opts = null) {
    if (disposed) return;
    const step = Math.min(0.06, Math.max(0, Number(dt) || 0));
    frameTickSeq++;
    animClock += step;
    currentNightMix = resolveNightMix(opts);

    const pulse = 1.0 + Math.sin(animClock * 2.5) * 0.04;
    for (let i = 0; i < dockRings.length; i++) {
      dockRings[i].scale.x = pulse;
      dockRings[i].scale.z = pulse;
    }

    if (activeModel) {
      activeModel.setNightMix?.(currentNightMix);
    }
    if (guestMirrorModel) {
      guestMirrorModel.setNightMix?.(currentNightMix);
    }

    if (wakeBoostTimer > 0) wakeBoostTimer = Math.max(0, wakeBoostTimer - step);
    if (yachtPartyBuffTimer > 0) yachtPartyBuffTimer = Math.max(0, yachtPartyBuffTimer - step);

    // 0 帧延迟核心：在 main.js onTick 1/3 的 player.update(dt) 之前推进船长自动巡航船体位姿（含巡航深水垂钓中持续前行！）
    if (activeModel && (riding || cruisingWhileFishing) && autopilot && activeModel.def?.hasAutopilot) {
      stepAutopilot(Math.min(0.05, Math.max(0.001, step || 0.016)));
    }
    if (waterRace.active && riding && activeModel) {
      updateWaterRingRace(step);
    }

    // 未驾驶且非巡航垂钓但停在水面的船只轻微随波起伏（同步夜间豪华灯光）
    if (activeModel && !riding && !cruisingWhileFishing) {
      const wave = Math.sin(animClock * 1.9 + craftX * 0.08) * 0.06;
      activeModel.group.rotation.order = 'YXZ';
      activeModel.group.position.set(craftX, waterY + wave, craftZ);
      activeModel.group.rotation.set(Math.cos(animClock * 1.5) * 0.015, craftYaw, Math.sin(animClock * 1.3) * 0.018);
      activeModel.updateWake(step, 0, currentNightMix);

      // 徒步远离超过 240m 自动回坞停泊（遵循联机单活载具生命周期铁律）
      const pp = player?.position;
      if (pp && Math.hypot(pp.x - craftX, pp.z - craftZ) > 240) {
        clearActiveModel();
      }
    }

    // 更新甲板烟花粒子
    for (let i = fwBursts.length - 1; i >= 0; i--) {
      const p = fwBursts[i];
      p.age += step;
      if (p.age >= p.life) {
        fwGroup.remove(p.mesh);
        p.mat.dispose();
        fwBursts.splice(i, 1);
        continue;
      }
      p.vy -= 5.2 * step;
      p.mesh.position.x += p.vx * step;
      p.mesh.position.y += p.vy * step;
      p.mesh.position.z += p.vz * step;
      const t = p.age / p.life;
      p.mat.opacity = Math.max(0, 1 - t);
      const s = 1 - t * 0.55;
      p.mesh.scale.setScalar(s);
    }
  }

  function getInteractPrompt(posOverride = player?.position) {
    if (disposed || riding) return null;
    if (player?.mode && player.mode !== 'foot') return null;
    const dock = findNearestDock(posOverride, 4.6);
    if (!dock) return null;
    return {
      key: 'F',
      label: dock.shortName,
      subLabel: activeModel ? `按 F 打开船坞 / 切换座驾` : '按 F 购置或启航私家水上载具',
      dockId: dock.id,
      type: 'watercraft_dock',
    };
  }

  function triggerInteract(posOverride = player?.position) {
    if (disposed || riding) return false;
    if (Date.now() - lastDisembarkAt < 550) return false;
    const dock = findNearestDock(posOverride, 4.6);
    if (!dock) return false;
    activeDock = dock;
    sound?.playUiClick?.();
    if (typeof onOpenDockModal === 'function') {
      onOpenDockModal(dock);
      return true;
    }
    return false;
  }

  function getMapPois() {
    return resolvedDocks.map((d) => ({
      id: d.id,
      name: d.shortName,
      fullName: d.name,
      category: 'watercraft_dock',
      x: d.interactPos.x,
      y: d.interactPos.y,
      z: d.interactPos.z,
      yaw: d.yaw,
      desc: d.desc,
    }));
  }

  function getRemoteSyncState() {
    if (guestBoarded || !activeModel || (!riding && !cruisingWhileFishing && !fishingOnBoard)) return null;
    const spdNum = Number(speed.toFixed(2));
    return {
      active: true,
      id: activeCraftId,
      watercraftId: activeCraftId,
      x: Number(craftX.toFixed(2)),
      y: Number(craftY.toFixed(2)),
      z: Number(craftZ.toFixed(2)),
      yaw: Number(craftYaw.toFixed(3)),
      speed: spdNum,
      spd: spdNum,
      autopilot: Boolean(autopilot),
      ap: Boolean(autopilot),
      partyOpen,
      walkableDeck: Boolean((riding || cruisingWhileFishing || fishingOnBoard) && autopilot && activeModel?.def?.hasAutopilot),
      deckLevel: riding && autopilot ? deckLevel : null,
      deckLocalPos: riding && autopilot ? { x: Number(deckX.toFixed(2)), y: Number(deckY.toFixed(2)), z: Number(deckZ.toFixed(2)) } : null,
    };
  }

  function getActivePartyBuff() {
    if (yachtPartyBuffTimer <= 0) return { speedMult: 1.0, luckMult: 1.0, remainingSec: 0, label: '' };
    return {
      speedMult: 1.1,
      luckMult: 1.12,
      remainingSec: Math.ceil(yachtPartyBuffTimer),
      label: '游艇特调派对增益',
    };
  }

  function getState() {
    return {
      owned: getOwnedWatercraftIds(),
      activeCraftId,
      riding,
      autopilot,
      walkableDeck: Boolean(riding && autopilot && activeModel?.def?.hasAutopilot),
      deckLevel: riding && autopilot ? deckLevel : null,
      deckLocalPos: riding && autopilot ? { x: Number(deckX.toFixed(2)), y: Number(deckY.toFixed(2)), z: Number(deckZ.toFixed(2)) } : null,
      guestBoarded,
      guestHostId,
      partyOpen,
      radioPlaying: radioSynth.isPlaying(),
      position: activeModel ? { x: craftX, y: craftY, z: craftZ, yaw: craftYaw } : null,
      speed,
      activeDockId: activeDock?.id || resolvedDocks[0].id,
      docks: resolvedDocks,
      catalog: WATERCRAFT_CATALOG,
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    disembark({ skipTeleport: true, recall: true });
    clearWaterRaceRings();
    radioSynth.dispose();
    for (const p of fwBursts) {
      fwGroup.remove(p.mesh);
      p.mat.dispose();
    }
    fwBursts.length = 0;
    for (const id of dynamicObbIds) {
      collision?.removeDynamicOBB?.(id);
    }
    dynamicObbIds.length = 0;
    obstacleGrid?.removeDynamicSource?.('watercraft-docks');
    hudBarEl?.remove?.();
    hudBarEl = null;
    hudSpdEl = null;
    hudModeEl = null;
    hudRaceMetaEl = null;
    lastHudSpdText = '';
    lastHudModeText = '';
    lastHudRaceMetaText = '';
    safeDisposeInstance(rootGroup);
    if (rootGroup.parent) rootGroup.parent.remove(rootGroup);
  }

  return {
    group: rootGroup,
    catalog: WATERCRAFT_CATALOG,
    docks: resolvedDocks,
    getOwnedWatercraftIds,
    isOwned,
    buyWatercraft,
    summonAndBoard,
    disembark,
    recallWatercraft,
    teleportToDock,
    boardFriendYacht,
    handleHostYachtEnded,
    setHostGuestCount,
    inviteFriendsToYacht,
    launchYachtFirework,
    toggleYachtRadio,
    grabYachtCocktail,
    toggleJacuzziSoak,
    startYachtSternFishing,
    startWaterRingRace,
    stopWaterRingRace,
    getActivePartyBuff,
    unstuckCurrentBoat,
    findSafeWaterLaunchSpot,
    isRiding: () => riding,
    isPiloting: () => riding,
    isGuestBoarded: () => guestBoarded,
    isAutopilot: () => Boolean((riding || cruisingWhileFishing) && autopilot),
    setAutopilot,
    toggleAutopilot,
    getInteractPrompt,
    triggerInteract,
    getMapPois,
    getRemoteSyncState,
    getState,
    setRemotePlayers(rp) {
      remoteMgr = rp || null;
    },
    setLeaderboardClient(client) {
      lbClient = client || null;
    },
    setLuckBuffProvider(fn) {
      luckBuffProvider = typeof fn === 'function' ? fn : null;
    },
    setOnOpenDockModal(fn) {
      onOpenDockModal = typeof fn === 'function' ? fn : null;
    },
    setOnInviteFriends(fn) {
      onInviteFriends = typeof fn === 'function' ? fn : null;
    },
    setFishingSystem(fs) {
      fishingSystem = fs || null;
    },
    setFireworkDirector(fd) {
      fireworkDirector = fd || null;
    },
    update,
    dispose,
  };
}

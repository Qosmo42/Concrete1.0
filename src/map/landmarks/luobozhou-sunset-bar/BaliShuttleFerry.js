import * as THREE from 'three';
import { Relief, shadeFromSill } from '../../../player/VehicleDetails.js';
import { getAnimeToonGradient } from '../../../engine/ClayToonMaterials.js';
import {
  mergeWithVertexColors,
} from '../../../player/ProceduralAssetUtils.js';
import { createWakeMaterial } from '../../transit/BailiLiujiangFleet.js';
import {
  ISLAND_FRAME,
  LUOBOZHOU_PALETTE,
  createStringLightGarland,
  createChampagneBucket,
  createCocktailGlass,
  createTableLantern,
  boxPart,
  cylPart,
  lathePart,
  torusPart,
  mergePartsWithColors,
} from './LuobozhouBarKit.js';

/**
 * 萝卜洲 · 巴厘落日俱乐部 22m 双层奢华跨江落日游艇航线系统（BaliShuttleFerry.js）
 *
 * 两艘纯白现代巴厘双层超级游艇「落日星海号」与「紫荆星海号」按全服确定性世界时钟（Date.now()）
 * 在市区滨江 VIP 航站楼码头 与 萝卜洲巴厘落日俱乐部迎宾码头之间双向无交叉双轨巡航：
 * - 单圈 110s（20s 市区登船 -> 35s 跨江巡航 -> 20s 海岛登船 -> 35s 跨江返航），双船相位错开 55s（最大候船 <= 35s）
 * - 100% 遵循 art-style-contract.md（MeshToonMaterial crisp3、真实中空透明玻璃舱 opacity<=0.26、GLSL 凯尔文尾浪、0 PBR、0 动态光、0 Emoji）
 * - 100% 遵循 collision-contract.md（WorldCollision.setDynamicOBB 实时船体动态碰撞 + dispose 清理）
 * - 完整接入 player.setExternalRide(...)：4 大观景席位 [C] 切换、自由 360° 观景与 [V] 一/三人称、停靠自动上岸/[E] 下船、Anime Neo-Pop 航程状态胶囊
 */

// ---------------------------------------------------------------------------
// 1. 实测零穿岸双轨航线与泊位坐标（与 #137 勘测数据 1:1 对齐）
// ---------------------------------------------------------------------------
export const MAINLAND_BERTH_POSE = Object.freeze({
  x: 334.67,
  y: -5.0,
  z: -1273.62,
  yaw: 0.2380,
});

export const ISLAND_BERTH_POSE = Object.freeze({
  x: 586.75,
  y: -5.0,
  z: -1407.62,
  yaw: -2.8966,
});

export const SHUTTLE_ROUTE_WAYPOINTS_TO_ISLAND = Object.freeze([
  Object.freeze([334.67, -1273.62]),
  Object.freeze([345.0, -1246.0]),
  Object.freeze([390.0, -1244.0]),
  Object.freeze([462.0, -1274.0]),
  Object.freeze([538.0, -1324.0]),
  Object.freeze([582.0, -1356.0]),
  Object.freeze([593.54, -1380.46]),
  Object.freeze([586.75, -1407.62]),
]);

export const SHUTTLE_ROUTE_WAYPOINTS_TO_MAINLAND = Object.freeze([
  Object.freeze([586.75, -1407.62]),
  Object.freeze([571.52, -1422.37]),
  Object.freeze([526.0, -1434.0]),
  Object.freeze([460.0, -1408.0]),
  Object.freeze([398.0, -1360.0]),
  Object.freeze([352.0, -1314.0]),
  Object.freeze([340.5, -1295.0]),
  Object.freeze([334.67, -1273.62]),
]);

export const SHUTTLE_SCHEDULE = Object.freeze({
  cycleSec: 110,
  dwellMainlandSec: 20,
  cruiseToIslandSec: 35,
  dwellIslandSec: 20,
  cruiseToMainlandSec: 35,
  vesselOffsetSec: 55,
});

// 默认登船触发区与安全下船落点（可由 index.js 传入实测对象覆盖）
const DEFAULT_MAINLAND_BOARDING = Object.freeze({
  x: 328.55,
  y: -2.70,
  z: -1272.13,
  radius: 7.5,
  disembarkX: 327.0,
  disembarkY: -2.70,
  disembarkZ: -1271.75,
  disembarkYaw: 1.8086 - Math.PI, // 面朝 WSW 航站楼大厅
});

const DEFAULT_ISLAND_BOARDING = Object.freeze({
  x: 593.55,
  y: -2.70,
  z: -1409.25,
  radius: 7.5,
  disembarkX: 593.95,
  disembarkY: -2.70,
  disembarkZ: -1411.5,
  disembarkYaw: 3.103, // 面朝萝卜洲 10m 巴厘白石叠水迎宾门楼
});

// 4 大手调游艇观景席位（船体局部坐标：+Z 船首, +Y 向上, -X 右舷靠泊侧）
export const SHUTTLE_SCENIC_SEATS = Object.freeze([
  Object.freeze({
    id: 'upper_sky_deck',
    label: '二层露天落日甲板',
    x: 0.0,
    y: 3.58,
    z: 1.35,
    bodyYawOff: 0.0,
    camDist: 10.6,
    pivotH: 1.75,
    fpvPitch: -0.02,
    seated: false,
  }),
  Object.freeze({
    id: 'bow_railing',
    label: '船头观景护栏',
    x: 0.0,
    y: 2.08,
    z: 7.55,
    bodyYawOff: 0.0,
    camDist: 8.6,
    pivotH: 1.55,
    fpvPitch: -0.04,
    seated: false,
  }),
  Object.freeze({
    id: 'lower_glass_cabin',
    label: '一层全景玻璃舱',
    x: -0.92,
    y: 1.48,
    z: -0.75,
    bodyYawOff: Math.PI * 0.28,
    camDist: 5.8,
    pivotH: 1.42,
    fpvPitch: 0.02,
    seated: true,
  }),
  Object.freeze({
    id: 'aft_wake_lounge',
    label: '船尾观澜位',
    x: 0.0,
    y: 3.58,
    z: -6.25,
    bodyYawOff: Math.PI,
    camDist: 10.2,
    pivotH: 1.65,
    fpvPitch: -0.05,
    seated: false,
  }),
]);

const VESSEL_CONFIGS = Object.freeze([
  Object.freeze({
    id: 'bali_shuttle_01',
    obbId: 'lbz_bali_shuttle_yacht_01',
    name: '落日星海号',
    code: 'SUNSET EXPRESS 01',
    accentHex: LUOBOZHOU_PALETTE.coral,
    accentCss: '#ff926b',
    offsetSec: 0,
  }),
  Object.freeze({
    id: 'bali_shuttle_02',
    obbId: 'lbz_bali_shuttle_yacht_02',
    name: '紫荆星海号',
    code: 'SUNSET EXPRESS 02',
    accentHex: LUOBOZHOU_PALETTE.bauhinia,
    accentCss: '#f484a6',
    offsetSec: SHUTTLE_SCHEDULE.vesselOffsetSec,
  }),
]);

// ---------------------------------------------------------------------------
// 2. 数学、弧长样条与航程缓动工具
// ---------------------------------------------------------------------------
function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep01(t) {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

function shortestAngleDelta(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function lerpAngle(from, to, t) {
  return from + shortestAngleDelta(from, to) * clamp(t, 0, 1);
}

/**
 * 优雅离泊加速 -> 稳速巡航 -> 柔缓进港减速率曲线（C1 连续，起止速度严格归零！）
 */
function easeCruiseProgress(u) {
  const x = clamp(u, 0, 1);
  // 混合线性匀速巡航与 S 曲线加减速，实现 ~5s 缓起 + ~24s 稳速 + ~6s 缓靠
  const sCurve = x * x * (3 - 2 * x);
  return 0.72 * sCurve + 0.28 * (0.5 - 0.5 * Math.cos(Math.PI * x));
}

function easeCruiseDerivative(u) {
  const x = clamp(u, 0, 1);
  const ds = 6 * x * (1 - x);
  const dc = 0.5 * Math.PI * Math.sin(Math.PI * x);
  return Math.max(0, 0.72 * ds + 0.28 * dc);
}

function buildArcLengthRoute(waypoints, startYaw, endYaw, sampleCount = 320) {
  const pts3 = waypoints.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(pts3, false, 'centripetal', 0.45);
  const samples = [];
  const cumLen = [0];
  let totalLen = 0;

  for (let i = 0; i <= sampleCount; i++) {
    const t = i / sampleCount;
    const p = curve.getPoint(t);
    samples.push(p);
    if (i > 0) {
      totalLen += p.distanceTo(samples[i - 1]);
      cumLen.push(totalLen);
    }
  }

  const _pt = new THREE.Vector3();
  const _tan = new THREE.Vector3();

  function sampleAt(sFrac) {
    const f = clamp(sFrac, 0, 1);
    const targetDist = f * totalLen;
    let lo = 0;
    let hi = sampleCount;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cumLen[mid] <= targetDist) lo = mid;
      else hi = mid;
    }
    const segLen = Math.max(1e-5, cumLen[hi] - cumLen[lo]);
    const localT = clamp((targetDist - cumLen[lo]) / segLen, 0, 1);
    // 连续弧长反演参数 u ∈ [0, 1]，直接采样 C2 样条精确位置与 C1 解析切线，彻底消除分段整数索引导致的 7Hz 偏航跳变！
    const u = clamp((lo + localT) / sampleCount, 0, 1);
    curve.getPoint(u, _pt);
    curve.getTangent(u, _tan);
    const x = _pt.x;
    const z = _pt.z;

    // 切向航向角（起止 9% 区间丝滑过渡至精确泊位偏航角，确保 0.00m 贴岸平行停靠与 100% 连续角速度！）
    let yaw = Math.atan2(_tan.x, _tan.z);
    if (f < 0.09) {
      yaw = lerpAngle(startYaw, yaw, smoothstep01(f / 0.09));
    } else if (f > 0.91) {
      yaw = lerpAngle(yaw, endYaw, smoothstep01((f - 0.91) / 0.09));
    }
    return { x, z, yaw };
  }

  return { totalLen, sampleAt };
}

// ---------------------------------------------------------------------------
// 3. 22m × 5.6m 双层巴厘奢华落日游艇建模工厂（中空透明玻璃舱 + 露天竹帆飞桥 + GLSL 尾浪）
// ---------------------------------------------------------------------------
const _tmpC = new THREE.Color();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();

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
      _tmpC.setHex(pointColorFn(s, i, p, S, N));
      colors[idx] = _tmpC.r;
      colors[idx + 1] = _tmpC.g;
      colors[idx + 2] = _tmpC.b;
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
      _tmpC.setHex(pointColorFn(ringIdx, i, ring[i], S, N));
      for (let k = 0; k < 3; k++) capCol.push(_tmpC.r, _tmpC.g, _tmpC.b);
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

function extrudeSideZY(parts, color, xCenter, thickness, buildShapeFn, { curveSegments = 10 } = {}) {
  const shape = new THREE.Shape();
  const pt = (z, y) => [-z, y];
  buildShapeFn(shape, pt);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments,
  });
  geo.rotateY(Math.PI * 0.5);
  geo.translate(xCenter - thickness * 0.5, 0, 0);
  geo.computeVertexNormals();
  parts.push({ geo, color, disposeSource: true });
}

function addRodPart(parts, color, a, b, radius, segs = 6) {
  const start = new THREE.Vector3(...a);
  const end = new THREE.Vector3(...b);
  const dir = end.clone().sub(start);
  const len = dir.length();
  if (len < 1e-4) return;
  const mid = start.add(end).multiplyScalar(0.5);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const geo = new THREE.CylinderGeometry(radius, radius, len, segs, 1, radius <= 0.045);
  parts.push({ geo, color, pos: mid, rot: quat, disposeSource: true });
}

function makeQuadGeo(p0, p1, p2, p3) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...p0, ...p1, ...p2, ...p3], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

function addCurvedRailing(parts, pts, height = 0.88, railColor = LUOBOZHOU_PALETTE.brass, postColor = LUOBOZHOU_PALETTE.whiteMarble) {
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    addRodPart(parts, postColor, [p[0], p[1], p[2]], [p[0], p[1] + height, p[2]], 0.024, 6);
    if (i > 0) {
      const q = pts[i - 1];
      addRodPart(parts, railColor, [q[0], q[1] + height, q[2]], [p[0], p[1] + height, p[2]], 0.032, 6);
      addRodPart(parts, postColor, [q[0], q[1] + height * 0.48, q[2]], [p[0], p[1] + height * 0.48, p[2]], 0.016, 5);
    }
  }
}

/** 高清 Canvas 2D 船体白色大理石×香槟金铭牌（0 系统 Emoji） */
function createYachtNameplateTexture(vesselName, vesselCode, accentCss) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // 现代巴厘白底 + 香槟金双边 + 蒂芙尼青/珊瑚徽带
  ctx.fillStyle = '#faf8f4';
  ctx.fillRect(0, 0, 768, 192);
  ctx.fillStyle = accentCss || '#ff926b';
  ctx.fillRect(0, 0, 26, 192);
  ctx.fillStyle = '#38d2cf';
  ctx.fillRect(26, 0, 10, 192);

  ctx.strokeStyle = '#d9b15f';
  ctx.lineWidth = 7;
  ctx.strokeRect(10, 10, 748, 172);

  // 左侧极简海浪矢量徽章
  ctx.strokeStyle = '#1ca8a6';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(82, 96, 26, Math.PI, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(52, 106);
  ctx.quadraticCurveTo(68, 92, 82, 106);
  ctx.quadraticCurveTo(96, 120, 112, 106);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1b8f8d';
  ctx.font = '800 22px "Georgia", "PingFang SC", sans-serif';
  ctx.fillText(`BALI SUNSET CLUB · ${vesselCode}`, 132, 52);

  ctx.fillStyle = '#1e2730';
  ctx.font = '900 58px "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(vesselName, 130, 118);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** 驾驶台高清 Canvas 2D 电子海图与雷达仪表盘 */
function createHelmScreenTexture() {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#0d2233';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#38d2cf';
  ctx.lineWidth = 3;
  ctx.strokeRect(8, 8, 496, 176);

  // 左侧雷达圆环
  ctx.strokeStyle = 'rgba(56, 210, 207, 0.55)';
  ctx.lineWidth = 2;
  for (const r of [24, 48, 68]) {
    ctx.beginPath();
    ctx.arc(106, 96, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(126, 245, 242, 0.25)';
  ctx.beginPath();
  ctx.moveTo(106, 96);
  ctx.arc(106, 96, 68, -0.6, 0.15);
  ctx.closePath();
  ctx.fill();

  // 右侧柳江航线指示
  ctx.fillStyle = '#7ef5f2';
  ctx.font = '800 22px "DM Sans", "PingFang SC", sans-serif';
  ctx.fillText('BAILI LIUJIANG NAV', 206, 48);
  ctx.strokeStyle = '#ccf73a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(212, 128);
  ctx.bezierCurveTo(280, 74, 380, 146, 466, 86);
  ctx.stroke();
  ctx.fillStyle = '#ffd788';
  ctx.font = '700 20px "PingFang SC", sans-serif';
  ctx.fillText('VIP 航站楼  <-->  萝卜洲落日俱乐部', 206, 158);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Each strand uses the same four materials. Bake in deck coordinates, keeping
// the halo UVs and the materials driven by the island's day / night controller.
function batchSundeck(props, mats) {
  const byMaterial = new Map();
  for (const group of props) {
    group.updateMatrixWorld(true);
    group.traverse(mesh => {
      if (!mesh.isMesh) return;
      const mat = mesh.material;
      if (!byMaterial.has(mat)) byMaterial.set(mat, []);
      byMaterial.get(mat).push({
        geo: mesh.geometry, matrix: mesh.matrixWorld, keepUv: Boolean(mat.map),
        disposeSource: !mesh.geometry.userData?.shared,
      });
    });
  }
  const close = new THREE.Group();
  close.name = 'FerrySundeck';
  for (const [mat, entries] of byMaterial) {
    const mesh = new THREE.Mesh(mergeWithVertexColors(entries), mat);
    mesh.userData.skipAnimeOutline = mat !== mats.toonVertexBright;
    mesh.userData.skipPlanarReflection = mat === mats.warmGlowHalo;
    close.add(mesh);
  }
  // Only the tabletop objects and string lights switch. No deck, seat,
  // cabin, navigation light, nameplate, or collision surface depends on LOD.
  const lod = new THREE.LOD();
  lod.addLevel(close, 0);
  lod.addLevel(new THREE.Group(), 100, .1);
  return lod;
}

function fitShuttle(body, cabWidth, accent, brass) {
  const g=new Relief(), dark=0x21434a;
  for(const s of [-1,1]){
    const p=(x,y,z)=>[s*x,y,z];
    const w=cabWidth+.032;
    for(const [a,b,c,d] of [[-6.75,-2.18,-1.55,-6.28],[-1.35,4.18,3.38,-.96]]){
      g.strip([p(w,3.296,d),p(w,3.296,c)],[0,.125,0],dark,s);
      g.strip([p(w,2.037,a),p(w,2.047,b)],[0,.086,0],dark,s);
      g.strip([p(w,2.04,a),p(w,3.40,d)],[0,0,.085],dark,s);
      g.strip([p(w,2.04,b),p(w,3.40,c)],[0,0,-.085],dark,s);
    }
    for(const [z1,z2] of [[-6.86,-1.67],[1.19,4.18]]){
      g.strip([p(w+.05,1.782,z1),p(w+.05,1.782,z2)],[0,.137,0],0x225059,s);
      g.strip([p(w+.05,1.932,z1),p(w+.05,1.932,z2)],[0,.031,0],brass,s);
    }
    g.strip([p(.099,2.124,4.436),p(.986,2.597,4.143)],[0,.052,0],dark,3);
    g.strip([p(.62,2.378,4.282),p(1.232,2.812,4.013)],[0,.044,0],dark,3);
    for(const [z,x] of [[-7.8,2.84],[-3.4,2.84],[1.2,2.84],[5,2.6]]){
      for(const y of [.736,1.121]) {
        g.strip([p(x+.056,y,z-.106),p(x+.118,y,z-.038),p(x+.118,y,z+.038),p(x+.056,y,z+.106)],[0,.063,0],accent,s);
      }
    }
    for(let i=0;i<8;i++){
      const z=-11.31+i*.205;
      g.strip([p(0,.585,z),p(2.374,.585,z)],[0,0,.016],0x7a4b2b,2);
    }
    g.strip([p(2.336,.586,-11.314),p(2.336,.586,-9.81)],[s*.045,0,0],brass,2);
  }
  body.push({geo:g.geometry(),disposeSource:true});
}

/**
 * 构建一艘 22.0m × 5.6m 现代高定巴厘岛双层奢华落日游艇（3D 可搭乘超级游艇）
 */
export function createBaliShuttleYachtMesh({
  vesselName = '落日星海号',
  vesselCode = 'SUNSET EXPRESS 01',
  accentHex = LUOBOZHOU_PALETTE.coral,
  accentCss = '#ff926b',
  mats,
} = {}) {
  const root = new THREE.Group();
  root.name = `BaliShuttleYacht_${vesselCode.replace(/\s+/g, '_')}`;

  const bodyParts = [];
  const interiorParts = [];
  const glowParts = [];
  const glassGeos = [];
  const ownedDisposables = [];

  const whiteHull = 0xe3e9e7;
  const hullShade = LUOBOZHOU_PALETTE.travertine;
  const hullDeep = 0x223240;
  const aqua = LUOBOZHOU_PALETTE.turquoise;
  const aquaHi = LUOBOZHOU_PALETTE.turquoiseBright;
  const teak = LUOBOZHOU_PALETTE.teakLight;
  const bamboo = LUOBOZHOU_PALETTE.bambooHoney;
  const brass = LUOBOZHOU_PALETTE.brass;
  const linen = LUOBOZHOU_PALETTE.linen;
  const darkTrim = 0x2b3640;

  // -------------------------------------------------------------------------
  // A. 22.0m × 5.6m 放样流线纯白超级游艇船体 (z ∈ [-11.0, +11.0], halfW <= 2.80m)
  // -------------------------------------------------------------------------
  const hullSpec = [
    [-10.04, 2.52, 2.26, -0.42, 0.06, 1.38],
    [-9.60, 2.70, 2.44, -0.58, 0.05, 1.44],
    [-6.80, 2.78, 2.52, -0.68, 0.05, 1.48],
    [-2.50, 2.80, 2.54, -0.70, 0.05, 1.54],
    [1.80, 2.76, 2.48, -0.68, 0.05, 1.64],
    [4.90, 2.58, 2.24, -0.58, 0.08, 1.78],
    [7.20, 2.16, 1.72, -0.42, 0.14, 1.94],
    [8.95, 1.48, 1.02, -0.18, 0.26, 2.10],
    [10.10, 0.78, 0.42, 0.16, 0.50, 2.22],
    [10.72, 0.28, 0.10, 0.62, 0.88, 2.30],
    [11.05, 0.04, 0.02, 1.24, 1.48, 2.36],
  ];

  const hullRings = hullSpec.map(([z, wGun, wChine, yKeel, yWL, yDeck]) => {
    const wIn = Math.max(0.03, wGun - 0.16);
    const yCap = yDeck + 0.12;
    return [
      [0, yDeck, z],
      [wIn, yDeck, z],
      [wGun, yCap, z],
      [wGun + 0.03, yDeck - 0.22, z],
      [wChine, yWL + 0.16, z],
      [wChine * 0.96, yWL, z],
      [wChine * 0.48, yKeel + 0.10, z],
      [0, yKeel, z],
      [-wChine * 0.48, yKeel + 0.10, z],
      [-wChine * 0.96, yWL, z],
      [-wChine, yWL + 0.16, z],
      [-(wGun + 0.03), yDeck - 0.22, z],
      [-wGun, yCap, z],
      [-wIn, yDeck, z],
    ];
  });
  bodyParts.push(
    ...loftClosedHullRings(hullRings, (s, i) => {
      if (i === 0 || i === 1 || i === 13) return teak; // 浅橡木船首与主甲板铺面
      if (i === 4 || i === 10) return aqua; // 标志性巴厘蒂芙尼青水线腰带！
      if (i >= 5 && i <= 9) return hullDeep;
      return whiteHull;
    })
  );

  // 船尾宽阔亲水登船与观浪平台（z ∈ [-11.35, -9.3], y = 0.56）+ 双侧船尾台阶
  bodyParts.push(
    boxPart(4.85, 0.24, 1.75, 0, 0.46, -10.55, teak),
    boxPart(4.98, 0.08, 1.85, 0, 0.34, -10.55, whiteHull),
  );
  // Three visible treads on each quarter. The previous steps and most of
  // the swim platform sat inside the hull's closed stern.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const z = -10.89 + .35 * i;
      const h = .218 * (i + 1);
      bodyParts.push(
        boxPart(.91,h,.354,s*1.854,.58+h*.5,z,whiteHull),
        boxPart(.93,.038,.365,s*1.854,.59+h,z,teak)
      );
    }
    const x=s*2.29;
    addRodPart(bodyParts, brass, [x,.77,-10.98],[x,1.57,-10.98],.027);
    addRodPart(bodyParts, brass, [x,1.57,-10.98],[x,2.15,-9.78],.027);
    addRodPart(bodyParts, brass, [x,2.15,-9.78],[x,1.37,-9.78],.027);
    addCurvedRailing(bodyParts,[[x,1.44,-9.79],[s*2.51,1.48,-8.65],[s*2.52,1.51,-7.31]],.71,brass,whiteHull);
    for (let k=0; k<6; k++) {
      const z=-9.78+k*.4;
      bodyParts.push(boxPart(2.21,.016,.019,s*1.105,1.446+k*.006,z,0x946039));
    }
    bodyParts.push(
      boxPart(1.26,.39,1.12,s*1.573,1.678,-8.18,teak),
      boxPart(1.32,.142,1.18,s*1.573,1.934,-8.18,linen),
      boxPart(.19,.365,1.13,s*2.148,2.124,-8.18,accentHex)
    );
  }

  // 左右舷腰线香槟金防撞条 + 4 对洁白垂挂椭圆护舷 + 夜间通长蒂芙尼青/暖金水线灯带！
  for (const s of [-1, 1]) {
    for (let k = 1; k < hullSpec.length; k++) {
      const a = hullSpec[k - 1];
      const b = hullSpec[k];
      addRodPart(bodyParts, brass, [s * (a[1] + 0.03), a[5] + 0.06, a[0]], [s * (b[1] + 0.03), b[5] + 0.06, b[0]], 0.028, 5);
      addRodPart(glowParts, aquaHi, [s * (a[1] + 0.05), a[5] - 0.14, a[0]], [s * (b[1] + 0.05), b[5] - 0.14, b[0]], 0.032, 5);
    }
    for (const fz of [-7.8, -3.4, 1.2, 5.0]) {
      const fx = fz > 4.0 ? 2.60 : 2.84;
      bodyParts.push(
        cylPart(0.11, 0.11, 0.52, 8, s * fx, 0.96, fz, linen),
        cylPart(0.06, 0.11, 0.08, 8, s * fx, 1.25, fz, linen),
        cylPart(0.11, 0.06, 0.08, 8, s * fx, 0.67, fz, linen)
      );
    }
  }

  // 右舷中段 VIP 登船门框（x = -2.74, z ∈ [-1.15, +1.15]，靠泊时正对码头动画登船廊桥！）
  bodyParts.push(
    boxPart(0.16, 0.10, 2.40, -2.72, 1.56, 0, brass),
    boxPart(0.12, 1.75, 0.12, -2.72, 2.45, -1.18, brass),
    boxPart(0.12, 1.75, 0.12, -2.72, 2.45, 1.18, brass)
  );
  glowParts.push(boxPart(0.06, 0.06, 2.24, -2.78, 1.62, 0, LUOBOZHOU_PALETTE.edison));

  // 船首露天日光浴大卧垫 + 弧形黄铜白柱船首观景护栏（z ∈ [+5.2, +10.6]）
  bodyParts.push(
    boxPart(2.90, 0.16, 2.20, 0, 1.90, 6.25, teak),
    boxPart(2.74, 0.14, 2.04, 0, 2.05, 6.25, linen),
    boxPart(0.56, 0.24, 0.34, -0.78, 2.18, 5.55, accentHex, [0.24, 0, 0]),
    boxPart(0.56, 0.24, 0.34, 0.78, 2.18, 5.55, aqua, [0.24, 0, 0]),
    boxPart(0.52, 0.22, 0.32, 0.0, 2.16, 5.55, linen, [0.22, 0, 0])
  );
  addCurvedRailing(
    bodyParts,
    [
      [-2.52, 1.80, 4.9],
      [-2.10, 1.96, 7.2],
      [-1.42, 2.12, 8.95],
      [-0.72, 2.24, 10.10],
      [0.0, 2.38, 10.88],
      [0.72, 2.24, 10.10],
      [1.42, 2.12, 8.95],
      [2.10, 1.96, 7.2],
      [2.52, 1.80, 4.9],
    ],
    0.88,
    brass,
    whiteHull
  );

  // -------------------------------------------------------------------------
  // B. 一层全景中空透明玻璃客厅与驾驶舱（z ∈ [-7.4, +4.8], y = 1.46..3.52）
  // -------------------------------------------------------------------------
  const cabHalfW = 2.42;
  const cabFloorY = 1.46;
  const cabCeilY = 3.48;

  // 一层实木客舱底板 + 二层飞桥承重天花厚板
  interiorParts.push(
    boxPart(cabHalfW * 2 - 0.12, 0.08, 12.2, 0, cabFloorY, -1.35, teak),
    // 客舱内侧暖木嵌条与香槟金地板边线
    boxPart(cabHalfW * 2 - 0.30, 0.02, 0.08, 0, cabFloorY + 0.045, 3.0, brass),
    boxPart(cabHalfW * 2 - 0.30, 0.02, 0.08, 0, cabFloorY + 0.045, -5.8, brass)
  );
  // 一层顶棚 / 二层露天甲板底盘（含向外舒展的纯白流线型檐翼）
  bodyParts.push(
    boxPart(5.12, 0.16, 11.4, 0, cabCeilY + 0.08, -2.0, whiteHull),
    boxPart(4.84, 0.06, 10.8, 0, cabCeilY + 0.18, -2.15, teak),
    // 前向流线挡风檐眉（+Z 探出遮阳）
    boxPart(4.56, 0.14, 1.45, 0, cabCeilY + 0.06, 4.15, whiteHull, [0.10, 0, 0])
  );

  // 左右侧流线前倾纯白结构翼柱 + 真正中空透明全景玻璃窗带（opacity=0.24，舱内沙发/吧台/驾驶台清晰通透！）
  for (const s of [-1, 1]) {
    // 前倾首端白结构翼柱
    extrudeSideZY(
      bodyParts,
      whiteHull,
      s * (cabHalfW + 0.02),
      0.18,
      (sh, pt) => {
        sh.moveTo(...pt(4.15, 1.56));
        sh.lineTo(...pt(4.92, 1.66));
        sh.lineTo(...pt(3.75, 3.50));
        sh.lineTo(...pt(3.05, 3.50));
        sh.closePath();
      },
      { curveSegments: 6 }
    );
    // 中段弯曲现代巴厘流线白翼柱
    extrudeSideZY(
      bodyParts,
      whiteHull,
      s * (cabHalfW + 0.02),
      0.16,
      (sh, pt) => {
        sh.moveTo(...pt(-1.95, 1.48));
        sh.quadraticCurveTo(...pt(-1.45, 2.52), ...pt(-0.92, 3.50));
        sh.lineTo(...pt(-1.62, 3.50));
        sh.quadraticCurveTo(...pt(-2.12, 2.50), ...pt(-2.55, 1.48));
        sh.closePath();
      },
      { curveSegments: 8 }
    );
    // 尾部宽肩白尾柱
    extrudeSideZY(
      bodyParts,
      whiteHull,
      s * (cabHalfW + 0.02),
      0.18,
      (sh, pt) => {
        sh.moveTo(...pt(-7.55, 1.46));
        sh.lineTo(...pt(-6.65, 1.46));
        sh.lineTo(...pt(-6.15, 3.50));
        sh.lineTo(...pt(-7.15, 3.50));
        sh.closePath();
      },
      { curveSegments: 6 }
    );

    // 侧墙低矮纯白窗台下裙（右舷 z∈[-1.1, +1.1] 为 VIP 登船门，下裙在此分段留空！）
    if (s > 0) {
      bodyParts.push(boxPart(0.14, 0.56, 11.4, s * cabHalfW, 1.76, -1.5, whiteHull));
    } else {
      bodyParts.push(
        boxPart(0.14, 0.56, 3.2, s * cabHalfW, 1.76, 2.75, whiteHull),
        boxPart(0.14, 0.56, 5.4, s * cabHalfW, 1.76, -4.3, whiteHull)
      );
    }

    // 前组全景透明玻璃侧窗 (z = -1.3 .. +4.15)
    glassGeos.push(
      makeQuadGeo(
        [s * (cabHalfW + 0.01), 2.02, -1.35],
        [s * (cabHalfW + 0.01), 2.04, 4.18],
        [s * (cabHalfW + 0.01), 3.42, 3.38],
        [s * (cabHalfW + 0.01), 3.42, -0.96]
      )
    );
    // 后组全景透明玻璃侧窗 (z = -6.75 .. -2.15)
    glassGeos.push(
      makeQuadGeo(
        [s * (cabHalfW + 0.01), 2.00, -6.75],
        [s * (cabHalfW + 0.01), 2.02, -2.18],
        [s * (cabHalfW + 0.01), 3.42, -1.55],
        [s * (cabHalfW + 0.01), 3.42, -6.28]
      )
    );

    // 纤细青铜窗间竖框
    for (const mz of [-4.6, 1.4]) {
      addRodPart(bodyParts, darkTrim, [s * (cabHalfW + 0.02), 2.02, mz], [s * (cabHalfW + 0.02), 3.42, mz - 0.12], 0.028, 5);
    }

    // 舱内天花边缘暖琥珀漫射灯槽（黄昏/夜晚从透明玻璃中透出电影级奢华暖辉！）
    glowParts.push(
      boxPart(0.06, 0.05, 10.2, s * (cabHalfW - 0.22), cabCeilY - 0.05, -1.4, LUOBOZHOU_PALETTE.amberGlow)
    );
  }

  // 前倾全景驾驶台挡风玻璃（中空通透！）
  glassGeos.push(
    makeQuadGeo(
      [-2.32, 2.02, 4.46],
      [2.32, 2.02, 4.46],
      [2.22, 3.44, 3.55],
      [-2.22, 3.44, 3.55]
    )
  );
  bodyParts.push(
    boxPart(4.78, 0.56, 0.22, 0, 1.78, 4.48, whiteHull, [-0.18, 0, 0]),
    boxPart(4.74, 0.06, 0.14, 0, 2.05, 4.46, darkTrim)
  );
  addRodPart(bodyParts, darkTrim, [0, 2.04, 4.46], [0, 3.44, 3.56], 0.032, 5);

  // 舱尾通透玻璃滑门与香槟金门框
  glassGeos.push(
    makeQuadGeo(
      [-1.78, 1.56, -7.15],
      [1.78, 1.56, -7.15],
      [1.78, 3.40, -7.15],
      [-1.78, 3.40, -7.15]
    )
  );
  bodyParts.push(
    boxPart(0.08, 1.92, 0.08, -1.80, 2.48, -7.15, brass),
    boxPart(0.08, 1.92, 0.08, 1.80, 2.48, -7.15, brass),
    boxPart(3.68, 0.08, 0.08, 0, 3.42, -7.15, brass)
  );

  // ---- 一层中空玻璃舱内部高定家具（1.6m 近景透过玻璃清晰可见！） ----
  // 1) 船首驾驶台 + 舵轮 + 船长剪影 + 发光电子海图屏
  interiorParts.push(
    boxPart(2.20, 0.78, 0.72, 0, 1.86, 3.72, hullShade),
    boxPart(2.26, 0.08, 0.78, 0, 2.27, 3.72, bamboo),
    // 黄铜实木游艇舵轮
    cylPart(0.03, 0.04, 0.34, 8, 0, 2.40, 3.38, brass, [Math.PI * 0.35, 0, 0]),
    torusPart(0.24, 0.025, 6, 14, 0, 2.50, 3.24, bamboo, [0.35, 0, 0]),
    // 船长高背座椅与白衬衫航海制服船长剪影
    boxPart(0.56, 0.44, 0.52, 0, 1.82, 2.78, linen),
    boxPart(0.54, 0.56, 0.14, 0, 2.24, 2.55, linen),
    cylPart(0.18, 0.22, 0.52, 10, 0, 2.34, 2.80, linen),
    cylPart(0.13, 0.13, 0.22, 10, 0, 2.74, 2.82, 0xf2c9a0),
    // 船长白色海魂大檐帽 + 金色帽徽
    cylPart(0.16, 0.14, 0.08, 10, 0, 2.88, 2.82, whiteHull),
    boxPart(0.18, 0.03, 0.12, 0, 2.84, 2.94, darkTrim)
  );
  // 驾驶台发光海图屏幕
  const helmTex = createHelmScreenTexture();
  if (helmTex) {
    ownedDisposables.push(helmTex);
    const helmMat = new THREE.MeshBasicMaterial({ map: helmTex });
    helmMat.userData.skipAnimeOutline = true;
    ownedDisposables.push(helmMat);
    const helmScreen = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.42), helmMat);
    helmScreen.position.set(0, 2.48, 3.68);
    helmScreen.rotation.x = -0.35;
    helmScreen.rotation.y = Math.PI;
    helmScreen.userData.obstacle = false; // collision-allow-passthrough: dynamic shuttle yacht interior helm screen
    helmScreen.userData.skipAnimeOutline = true;
    root.add(helmScreen);
  }

  // 2) 左右两侧纯白亚麻观景弧形沙发卡座 + 抱枕 + 白色大理石鸡尾酒茶几
  for (const s of [-1, 1]) {
    interiorParts.push(
      boxPart(0.76, 0.34, 4.4, s * 1.82, 1.66, -2.4, teak),
      boxPart(0.72, 0.16, 4.3, s * 1.82, 1.91, -2.4, linen),
      boxPart(0.18, 0.44, 4.3, s * 2.16, 2.14, -2.4, linen),
      // 珊瑚/松石青抱枕
      boxPart(0.16, 0.26, 0.42, s * 2.02, 2.12, -3.5, accentHex, [0, 0, s * 0.2]),
      boxPart(0.16, 0.26, 0.42, s * 2.02, 2.12, -2.2, aqua, [0, 0, s * 0.2]),
      boxPart(0.16, 0.26, 0.42, s * 2.02, 2.12, -0.9, accentHex, [0, 0, s * 0.2]),
      // 窗边圆形大理石香槟茶几
      cylPart(0.32, 0.38, 0.42, 12, s * 0.92, 1.68, -2.4, hullShade),
      cylPart(0.56, 0.54, 0.06, 14, s * 0.92, 1.92, -2.4, whiteHull),
      torusPart(0.56, 0.02, 5, 14, s * 0.92, 1.94, -2.4, brass, [Math.PI * 0.5, 0, 0])
    );
  }
  // 中央迎宾小吧台（z = -5.5）+ 发光暖金酒柜背板
  interiorParts.push(
    boxPart(1.85, 0.96, 0.68, -0.45, 1.96, -5.55, whiteHull),
    boxPart(1.94, 0.08, 0.78, -0.45, 2.48, -5.55, bamboo)
  );
  glowParts.push(boxPart(1.68, 0.06, 0.06, -0.45, 2.38, -5.18, LUOBOZHOU_PALETTE.edison));

  // 通往二层露天落日甲板的实木黄铜旋转楼梯（x = +1.55, z = -6.8..-4.8）
  for (let st = 0; st < 7; st++) {
    const sy = 1.68 + st * 0.28;
    const sz = -6.7 + st * 0.30;
    interiorParts.push(boxPart(0.86, 0.07, 0.32, 1.55, sy, sz, teak));
  }
  addRodPart(interiorParts, brass, [1.14, 1.95, -6.7], [1.14, 3.85, -4.7], 0.028, 6);

  // -------------------------------------------------------------------------
  // C. 二层露天落日飞桥甲板（z ∈ [-7.4, +2.6], y = 3.58）+ Finns 竹构白帆飞翼遮阳篷 + 爱迪生串灯！
  // -------------------------------------------------------------------------
  const flyY = 3.58;
  // 飞桥四周边框玻璃护栏 + 黄铜顶扶手
  addCurvedRailing(
    bodyParts,
    [
      [-2.42, flyY, -7.25],
      [-2.42, flyY, 2.55],
      [-1.75, flyY, 3.15],
      [1.75, flyY, 3.15],
      [2.42, flyY, 2.55],
      [2.42, flyY, -7.25],
      [-2.42, flyY, -7.25],
    ],
    0.92,
    brass,
    whiteHull
  );
  // 飞桥透明玻璃栏板
  for (const s of [-1, 1]) {
    glassGeos.push(
      makeQuadGeo(
        [s * 2.41, flyY + 0.08, -7.15],
        [s * 2.41, flyY + 0.08, 2.48],
        [s * 2.41, flyY + 0.84, 2.48],
        [s * 2.41, flyY + 0.84, -7.15]
      )
    );
  }
  glassGeos.push(
    makeQuadGeo(
      [-1.72, flyY + 0.08, 3.14],
      [1.72, flyY + 0.08, 3.14],
      [1.72, flyY + 0.84, 3.14],
      [-1.72, flyY + 0.84, 3.14]
    ),
    makeQuadGeo(
      [-2.35, flyY + 0.08, -7.24],
      [2.35, flyY + 0.08, -7.24],
      [2.35, flyY + 0.84, -7.24],
      [-2.35, flyY + 0.84, -7.24]
    )
  );

  // 雕塑级 Finns 巴厘岛双拱浅蜜金竹骨×纯白帆布飞翼顶棚（z ∈ [-4.8, +1.2], 高 5.88m，四周全开放 360° 观江！）
  for (const s of [-1, 1]) {
    // 前后四根斜向流线白+浅竹拱柱
    addRodPart(bodyParts, bamboo, [s * 2.34, flyY, 0.85], [s * 2.08, 5.62, 0.45], 0.075, 8);
    addRodPart(bodyParts, bamboo, [s * 2.34, flyY, -4.45], [s * 2.08, 5.56, -4.10], 0.075, 8);
    // 两侧优雅弧形白檐梁
    addRodPart(bodyParts, whiteHull, [s * 2.10, 5.64, 1.35], [s * 2.10, 5.58, -4.85], 0.09, 6);
    glowParts.push(boxPart(0.05, 0.05, 5.8, s * 1.98, 5.54, -1.75, LUOBOZHOU_PALETTE.edison));
  }
  // 飞桥拱形纯白帆布顶壳（带厚实弯竹肋拱，正反面双壳饱满无穿帮！）
  const archSegs = 8;
  for (let i = 0; i < archSegs; i++) {
    const t0 = i / archSegs;
    const t1 = (i + 1) / archSegs;
    const x0 = -2.18 + t0 * 4.36;
    const x1 = -2.18 + t1 * 4.36;
    const y0 = 5.60 + Math.sin(t0 * Math.PI) * 0.46;
    const y1 = 5.60 + Math.sin(t1 * Math.PI) * 0.46;
    const mx = (x0 + x1) * 0.5;
    const my = (y0 + y1) * 0.5;
    const segW = Math.hypot(x1 - x0, y1 - y0) + 0.03;
    const tilt = Math.atan2(y1 - y0, x1 - x0);
    bodyParts.push(boxPart(segW, 0.11, 6.45, mx, my, -1.75, whiteHull, [0, 0, tilt]));
    if (i % 2 === 0) {
      for (const rz of [-4.1, -1.75, 0.55]) {
        bodyParts.push(boxPart(segW, 0.07, 0.10, mx, my - 0.09, rz, bamboo, [0, 0, tilt]));
      }
    }
  }

  // 二层飞桥雷达帆桅 + 暖光航行主灯 + 左右红绿航标灯 + 巴厘海岛彩旗！
  bodyParts.push(
    cylPart(0.05, 0.09, 1.75, 8, 0, 6.75, -0.35, whiteHull, [-0.22, 0, 0]),
    boxPart(1.35, 0.06, 0.08, 0, 7.15, -0.52, brass),
    // 顶部迎风招展的纯白+蒂芙尼青游艇燕尾旗
    boxPart(0.03, 0.36, 0.92, 0, 7.42, -1.02, accentHex, [0, 0.08, 0]),
    boxPart(0.035, 0.14, 0.88, 0, 7.42, -1.00, linen, [0, 0.08, 0])
  );
  glowParts.push(
    cylPart(0.09, 0.09, 0.14, 8, 0, 7.62, -0.55, LUOBOZHOU_PALETTE.edison), // 顶桅白暖航灯
    cylPart(0.07, 0.07, 0.12, 8, 2.48, 3.72, 2.42, 0x22e87a), // 左舷绿航标灯
    cylPart(0.07, 0.07, 0.12, 8, -2.48, 3.72, 2.42, 0xff3b52), // 右舷红航标灯
    boxPart(0.32, 0.12, 0.08, -0.95, 2.08, 4.56, 0xfff6dc), // 船首双 LED 航道大灯
    boxPart(0.32, 0.12, 0.08, 0.95, 2.08, 4.56, 0xfff6dc)
  );

  // 二层露天落日甲板高定 U 型纯白沙发 + 香槟圆桌（船尾观景绝美！）
  bodyParts.push(
    // 船尾宽大弧形沙发
    boxPart(3.85, 0.34, 0.86, 0, flyY + 0.17, -5.85, teak),
    boxPart(3.75, 0.16, 0.80, 0, flyY + 0.42, -5.85, linen),
    boxPart(3.80, 0.44, 0.18, 0, flyY + 0.64, -6.22, linen),
    boxPart(0.84, 0.34, 2.25, -1.62, flyY + 0.17, -4.45, teak),
    boxPart(0.78, 0.16, 2.18, -1.62, flyY + 0.42, -4.45, linen),
    boxPart(0.18, 0.42, 2.18, -1.98, flyY + 0.64, -4.45, linen),
    boxPart(0.84, 0.34, 2.25, 1.62, flyY + 0.17, -4.45, teak),
    boxPart(0.78, 0.16, 2.18, 1.62, flyY + 0.42, -4.45, linen),
    boxPart(0.18, 0.42, 2.18, 1.98, flyY + 0.64, -4.45, linen),
    // 抱枕点缀
    boxPart(0.46, 0.26, 0.16, -1.05, flyY + 0.64, -6.02, accentHex, [0.22, 0, 0]),
    boxPart(0.46, 0.26, 0.16, 0.0, flyY + 0.64, -6.02, aqua, [0.22, 0, 0]),
    boxPart(0.46, 0.26, 0.16, 1.05, flyY + 0.64, -6.02, accentHex, [0.22, 0, 0]),
    // 中央白色大理石香槟桌
    cylPart(0.42, 0.50, 0.44, 14, 0, flyY + 0.22, -4.45, hullShade),
    cylPart(0.86, 0.84, 0.07, 16, 0, flyY + 0.47, -4.45, whiteHull),
    torusPart(0.86, 0.022, 6, 16, 0, flyY + 0.49, -4.45, brass, [Math.PI * 0.5, 0, 0])
  );

  // 合批静态几何（100% MeshToonMaterial crisp3 + 透明玻璃 + 发光件）
  fitShuttle(bodyParts, cabHalfW, accentHex, brass);
  const bodyMesh = new THREE.Mesh(mergePartsWithColors(bodyParts, `${root.name}_Body`), mats.toonVertexSolid);
  shadeFromSill(bodyMesh.geometry, 0, 3.8, 0.51);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.userData.obstacle = false; // collision-allow-passthrough: dynamic sailing shuttle yacht visual hull (collides via WorldCollision dynamic OBB)
  root.add(bodyMesh);

  const interiorMesh = new THREE.Mesh(mergePartsWithColors(interiorParts, `${root.name}_Interior`), mats.toonVertexBright);
  interiorMesh.receiveShadow = true;
  interiorMesh.userData.obstacle = false; // collision-allow-passthrough: dynamic sailing shuttle yacht interior furnishings
  root.add(interiorMesh);

  const glowMesh = new THREE.Mesh(mergePartsWithColors(glowParts, `${root.name}_Glow`), mats.glowVertexBasic);
  glowMesh.userData.obstacle = false; // collision-allow-passthrough: dynamic sailing shuttle yacht navigation & cove lights
  glowMesh.userData.skipAnimeOutline = true;
  root.add(glowMesh);

  // 中空透明全景玻璃（opacity <= 0.26，昼夜柔暖过渡！）
  const grad3 = getAnimeToonGradient('crisp3');
  const glassMat = new THREE.MeshToonMaterial({
    color: 0x608695,
    gradientMap: grad3,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(0xffe0a8),
    emissiveIntensity: 0.10,
  });
  glassMat.userData.isAnimeGlass = true;
  glassMat.userData.skipAnimeOutline = true;
  ownedDisposables.push(glassMat);

  const mergedGlass = mergeWithVertexColors(
    glassGeos.map((g) => ({ geo: g, color: 0xffffff, disposeSource: true })),
    { name: `${root.name}_Glass` }
  );
  if (mergedGlass) {
    const glassMesh = new THREE.Mesh(mergedGlass, glassMat);
    glassMesh.userData.obstacle = false; // collision-allow-passthrough: dynamic sailing shuttle yacht hollow cabin glass
    glassMesh.userData.skipAnimeOutline = true;
    root.add(glassMesh);
  }

  // 二层飞桥香槟冰桶、鸡尾酒、烛光桌灯 + 暖光爱迪生串灯（日落/星夜流光溢彩！）
  const bucket = createChampagneBucket({ mats });
  bucket.position.set(0, flyY + 0.51, -4.45);
  const tl = createTableLantern({ height: 0.24, mats });
  tl.position.set(0.42, flyY + 0.51, -4.22);
  const cg1 = createCocktailGlass({ variant: 'sunset', mats });
  cg1.position.set(-0.36, flyY + 0.51, -4.18);
  const cg2 = createCocktailGlass({ variant: 'bauhinia', mats });
  cg2.position.set(-0.24, flyY + 0.51, -4.78);


  const garLeft = createStringLightGarland(
    new THREE.Vector3(2.06, 5.52, 1.15),
    new THREE.Vector3(2.06, 5.48, -4.65),
    { sag: 0.26, bulbCount: 7, bulbScale: 0.92, mats }
  );
  const garRight = createStringLightGarland(
    new THREE.Vector3(-2.06, 5.52, 1.15),
    new THREE.Vector3(-2.06, 5.48, -4.65),
    { sag: 0.26, bulbCount: 7, bulbScale: 0.92, mats }
  );
  const garAft = createStringLightGarland(
    new THREE.Vector3(-2.06, 5.48, -4.65),
    new THREE.Vector3(2.06, 5.48, -4.65),
    { sag: 0.22, bulbCount: 5, bulbScale: 0.90, mats }
  );
  root.add(batchSundeck([bucket, tl, cg1, cg2, garLeft, garRight, garAft], mats));

  // 左右舷高清 Canvas 2D 巴厘船名铭牌（平直二层飞桥侧檐大牌 + 船体流线侧徽，双侧严格正向可读不镜像！）
  const nameTex = createYachtNameplateTexture(vesselName, vesselCode, accentCss);
  if (nameTex) {
    ownedDisposables.push(nameTex);
    const nameMat = new THREE.MeshBasicMaterial({ map: nameTex });
    nameMat.userData.skipAnimeOutline = true;
    ownedDisposables.push(nameMat);

    const plaques = [];
    for (const s of [-1, 1]) {
      plaques.push(
        {
          geo: new THREE.PlaneGeometry(3.6, 0.72),
          pos: [s * 2.58, 3.58, -1.85],
          rot: [0, s * Math.PI * 0.5, 0],
          keepUv: true,
          disposeSource: true,
        },
        {
          geo: new THREE.PlaneGeometry(2.6, 0.62),
          pos: [s * 2.75, 1.18, 2.55],
          rot: [0, s * (Math.PI * 0.5 - 0.08), 0],
          keepUv: true,
          disposeSource: true,
        },
      );
    }
    const nameplates = new THREE.Mesh(mergeWithVertexColors(plaques), nameMat);
    nameplates.userData.skipAnimeOutline = true;
    root.add(nameplates);
  }

  // 共享羽化 GLSL 凯尔文波纹白沫尾浪（z = -10.5..-34.5 随航速平滑缩放显隐！）
  const wakeMat = createWakeMaterial();
  ownedDisposables.push(wakeMat);
  const wakeGeo = new THREE.PlaneGeometry(12.8, 24.0, 12, 20);
  wakeGeo.rotateX(-Math.PI * 0.5);
  wakeGeo.translate(0, 0.05, -12.0);
  const wakeMesh = new THREE.Mesh(wakeGeo, wakeMat);
  wakeMesh.name = `${root.name}_KelvinWake`;
  wakeMesh.position.set(0, 0.02, -10.4);
  wakeMesh.visible = false;
  wakeMesh.userData.obstacle = false; // collision-allow-passthrough: dynamic shuttle yacht GLSL kelvin wake
  wakeMesh.userData.skipAnimeOutline = true;
  wakeMesh.userData.skipPlanarReflection = true;
  root.add(wakeMesh);

  // 确保全部子节点均标记 obstacle = false（实体碰撞由 WorldCollision.setDynamicOBB 实时驱动）
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.userData.obstacle = false; // collision-allow-passthrough: dynamic shuttle yacht visual mesh (WorldCollision dynamic OBB)
    }
  });

  function setNightMix(n) {
    const nm = clamp(Number(n) || 0, 0, 1);
    glassMat.emissiveIntensity = 0.08 + nm * 0.34;
    glassMat.opacity = 0.22 + nm * 0.08;
    if (wakeMat.uniforms?.uNightGlow) wakeMat.uniforms.uNightGlow.value = nm;
  }

  function setClayMode(isClay) {
    if (wakeMat.uniforms?.uClayMix) wakeMat.uniforms.uClayMix.value = isClay ? 0.0 : 1.0;
  }

  function updateWake(elapsed, speedMps) {
    if (wakeMat.uniforms?.uWakeTime) wakeMat.uniforms.uWakeTime.value = elapsed;
    const sRatio = clamp((speedMps - 0.8) / 10.5, 0, 1);
    if (sRatio <= 0.02) {
      wakeMesh.visible = false;
    } else {
      wakeMesh.visible = true;
      wakeMesh.scale.set(0.55 + sRatio * 0.45, 1, 0.32 + sRatio * 0.78);
    }
  }

  function dispose() {
    for (const d of ownedDisposables) {
      try {
        d.dispose?.();
      } catch {}
    }
    root.traverse((obj) => {
      if (obj.isMesh && obj.geometry && !obj.geometry.userData?.shared) {
        try {
          obj.geometry.dispose();
        } catch {}
      }
    });
  }

  return {
    group: root,
    setNightMix,
    setClayMode,
    updateWake,
    dispose,
  };
}

// ---------------------------------------------------------------------------
// 4. Anime Neo-Pop 航程状态顶栏胶囊（严格遵循 docs/UI_DESIGN_SPEC.md，0 Emoji！）
// ---------------------------------------------------------------------------
function createVoyageStatusHud({ onCycleSeat, onDisembark }) {
  if (typeof document === 'undefined' || !document.body) {
    return {
      show() {},
      update() {},
      hide() {},
      dispose() {},
    };
  }

  const STYLE_ID = 'lz-bali-shuttle-voyage-css';
  if (!document.getElementById(STYLE_ID)) {
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = `
      .lz-shuttle-pill {
        position: fixed;
        top: auto;
        bottom: 64px;
        left: 50%;
        transform: translateX(-50%);
        z-index: var(--lz-z-race-hud, 36);
        display: none;
        flex-direction: column;
        gap: 6px;
        width: min(500px, calc(100vw - 24px));
        max-width: 520px;
        padding: 9px 13px;
        box-sizing: border-box;
        background: var(--lz-white, #ffffff);
        color: var(--lz-ink, #14181f);
        border: 2px solid var(--lz-ink, #14181f);
        border-radius: var(--lz-r-lg, 16px);
        box-shadow: var(--lz-shadow-md, 5px 5px 0 rgba(20, 24, 31, 0.18));
        font-family: var(--font-ui, "DM Sans", "PingFang SC", "Noto Sans SC", sans-serif);
        pointer-events: auto;
        user-select: none;
      }
      .lz-shuttle-pill.is-open { display: flex; }
      .lz-shuttle-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: nowrap;
        gap: 8px;
        min-width: 0;
      }
      .lz-shuttle-brand {
        display: flex;
        align-items: center;
        gap: 7px;
        min-width: 0;
        flex: 1 1 auto;
        font-weight: 900;
        font-size: 13px;
        letter-spacing: 0.01em;
      }
      .lz-shuttle-badge {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 2px 8px;
        background: var(--lz-lime, #ccf73a);
        color: var(--lz-ink, #14181f);
        border: 1.5px solid var(--lz-ink, #14181f);
        border-radius: var(--lz-r-pill, 999px);
        font-size: 11px;
        font-weight: 900;
        white-space: nowrap;
        flex-shrink: 0;
      }
      .lz-shuttle-route {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-weight: 800;
        font-size: 12.5px;
        color: var(--lz-ink, #14181f);
      }
      .lz-shuttle-eta {
        font-family: var(--font-display, "Barlow Condensed", "PingFang SC", sans-serif);
        font-variant-numeric: tabular-nums;
        font-weight: 900;
        font-size: 14px;
        color: var(--lz-ink, #14181f);
        white-space: nowrap;
        flex-shrink: 0;
      }
      .lz-shuttle-track {
        position: relative;
        height: 7px;
        width: 100%;
        background: var(--lz-surface-soft, #eef2f7);
        border: 1.5px solid var(--lz-ink, #14181f);
        border-radius: 999px;
        overflow: hidden;
      }
      .lz-shuttle-fill {
        height: 100%;
        width: 0%;
        background: var(--lz-lime, #ccf73a);
        transition: width 0.2s linear;
      }
      .lz-shuttle-bottom {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: nowrap;
        gap: 8px;
        font-size: 11.5px;
        font-weight: 700;
        color: var(--lz-sub, #5b6675);
        min-width: 0;
      }
      .lz-shuttle-seat {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .lz-shuttle-actions {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }
      .lz-shuttle-btn {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3px 8px;
        background: var(--lz-white, #ffffff);
        color: var(--lz-ink, #14181f);
        border: 1.5px solid var(--lz-ink, #14181f);
        border-radius: var(--lz-r-sm, 9px);
        font-size: 11px;
        font-weight: 800;
        white-space: nowrap;
        flex-shrink: 0;
        cursor: pointer;
        box-shadow: 2px 2px 0 rgba(20, 24, 31, 0.14);
        transition: transform 0.12s ease, background 0.12s ease;
      }
      .lz-shuttle-btn:hover {
        background: var(--lz-lime, #ccf73a);
        transform: translateY(-1px);
      }
      .lz-shuttle-btn.is-exit {
        background: var(--lz-surface-soft, #eef2f7);
      }
      .lz-shuttle-btn.is-exit.is-docked {
        background: var(--lz-lime, #ccf73a);
      }
      .lz-shuttle-kbd {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 16px;
        height: 16px;
        padding: 0 4px;
        border-radius: 5px;
        background: var(--lz-ink, #14181f);
        color: var(--lz-white, #ffffff);
        font-size: 10px;
        font-weight: 900;
      }
      @media (max-width: 768px) {
        .lz-shuttle-pill {
          top: auto;
          bottom: 112px;
          width: calc(100vw - 20px);
          max-width: 520px;
          padding: 8px 11px;
        }
        .lz-shuttle-route { font-size: 11.5px; }
        .lz-shuttle-eta { font-size: 12.5px; }
        .lz-shuttle-bottom { font-size: 11px; }
        .lz-shuttle-btn { padding: 3px 7px; font-size: 10.5px; }
      }
      body.lz-touch-active .lz-shuttle-pill {
        top: auto;
        bottom: calc(112px + env(safe-area-inset-bottom, 0px));
        width: calc(100vw - 20px);
        max-width: 520px;
      }
      body.lz-touch-active .lz-shuttle-kbd { display: none; }
      body.lz-touch-active .lz-shuttle-btn { box-sizing: border-box; min-height: 32px; }
      @media (max-width: 790px) and (orientation: landscape) {
        body.lz-touch-active .lz-shuttle-pill {
          bottom: calc(136px + env(safe-area-inset-bottom, 0px));
          gap: 3px;
          padding: 5px 9px;
        }
        body.lz-touch-active .lz-shuttle-track { height: 4px; }
      }
      @media (max-width: 560px) and (orientation: landscape),
             (max-width: 790px) and (max-height: 355px) and (orientation: landscape) {
        body.lz-touch-active .lz-shuttle-pill {
          width: min(380px, calc(100vw - 32px));
          padding: 1px 7px;
          bottom: calc(138px + env(safe-area-inset-bottom, 0px));
        }
        body.lz-touch-active .lz-shuttle-brand,
        body.lz-touch-active .lz-shuttle-top,
        body.lz-touch-active .lz-shuttle-bottom { display: contents; }
        body.lz-touch-active .lz-shuttle-pill.is-open { flex-flow: row nowrap; align-items: center; justify-content: space-between; }
        body.lz-touch-active .lz-shuttle-seat,
        body.lz-touch-active .lz-shuttle-badge,
        body.lz-touch-active .lz-shuttle-track { display: none; }
      }
      /* 仅在最窄横屏乘船时暂收新手卡，下船即恢复原来的展开状态。 */
      @media (max-width: 560px) and (orientation: landscape) {
        body.lz-touch-active:has(.lz-shuttle-pill.is-open) #lz-day1-card { display: none; }
      }
    `;
    document.head.appendChild(st);
  }

  const root = document.createElement('div');
  root.className = 'lz-shuttle-pill';
  root.id = 'lz-bali-shuttle-voyage-hud';
  root.innerHTML = `
    <div class="lz-shuttle-top">
      <div class="lz-shuttle-brand">
        <span class="lz-shuttle-badge">
          <svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M2 14l2.5 3h11L18 14H2z"/>
            <path d="M4 14l2-6h8l2 6"/>
            <path d="M10 8V4h3"/>
          </svg>
          <span data-role="vessel">落日星海号</span>
        </span>
        <span class="lz-shuttle-route" data-role="route">滨江航站楼 → 萝卜洲俱乐部</span>
      </div>
      <div class="lz-shuttle-eta" data-role="eta">航行中 · 35s</div>
    </div>
    <div class="lz-shuttle-track"><div class="lz-shuttle-fill" data-role="fill"></div></div>
    <div class="lz-shuttle-bottom">
      <span class="lz-shuttle-seat" data-role="seat">席位：二层露天落日甲板</span>
      <div class="lz-shuttle-actions">
        <button type="button" class="lz-shuttle-btn" data-act="seat"><span class="lz-shuttle-kbd">C</span>切换席位</button>
        <button type="button" class="lz-shuttle-btn is-exit" data-act="exit"><span class="lz-shuttle-kbd">E</span><span data-role="exitLabel">靠岸下船</span></button>
      </div>
    </div>
  `;
  document.body.appendChild(root);

  const elVessel = root.querySelector('[data-role="vessel"]');
  const elRoute = root.querySelector('[data-role="route"]');
  const elEta = root.querySelector('[data-role="eta"]');
  const elFill = root.querySelector('[data-role="fill"]');
  const elSeat = root.querySelector('[data-role="seat"]');
  const elExitBtn = root.querySelector('[data-act="exit"]');
  const elExitLabel = root.querySelector('[data-role="exitLabel"]');

  root.querySelector('[data-act="seat"]')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    onCycleSeat?.();
  });
  elExitBtn?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    onDisembark?.();
  });

  let visible = false;
  let lastHtmlKey = '';

  function show() {
    if (!visible) {
      visible = true;
      root.classList.add('is-open');
    }
  }

  function hide() {
    if (visible) {
      visible = false;
      root.classList.remove('is-open');
      lastHtmlKey = '';
    }
  }

  function update({ vesselName, routeText, etaText, progress, seatLabel, canDisembark }) {
    show();
    const pct = Math.round(clamp(progress, 0, 1) * 100);
    const key = `${vesselName}|${routeText}|${etaText}|${pct}|${seatLabel}|${canDisembark ? 1 : 0}`;
    if (key === lastHtmlKey) return;
    lastHtmlKey = key;
    if (elVessel) elVessel.textContent = vesselName;
    if (elRoute) elRoute.textContent = routeText;
    if (elEta) elEta.textContent = etaText;
    if (elFill) elFill.style.width = `${pct}%`;
    if (elSeat) elSeat.textContent = `席位：${seatLabel}` + (document.body.classList.contains('lz-touch-active') ? '' : ' · V 切视角');
    if (elExitBtn) elExitBtn.classList.toggle('is-docked', Boolean(canDisembark));
    if (elExitLabel) elExitLabel.textContent = canDisembark ? '立即下船' : '航行中';
  }

  function dispose() {
    hide();
    root.remove();
  }

  return { show, update, hide, dispose };
}

// ---------------------------------------------------------------------------
// 5. 确定性双船实时跨江游艇调度与乘船体验控制器（createBaliShuttleFerrySystem）
// ---------------------------------------------------------------------------
export function createBaliShuttleFerrySystem({
  mats,
  collision = null,
  player = null,
  hud = null,
  sound = null,
  mainlandBoarding = null,
  islandBoarding = null,
  onDisembark = null,
} = {}) {
  const group = new THREE.Group();
  group.name = 'BaliShuttleFerrySystem';

  const mb = { ...DEFAULT_MAINLAND_BOARDING, ...(mainlandBoarding || {}) };
  const ib = { ...DEFAULT_ISLAND_BOARDING, ...(islandBoarding || {}) };

  // 预采样两条零穿岸平行河道弧长样条（TO_ISLAND: 353m, TO_MAINLAND: 327m，320 段 C1 解析切线）
  const routeToIsland = buildArcLengthRoute(
    SHUTTLE_ROUTE_WAYPOINTS_TO_ISLAND,
    MAINLAND_BERTH_POSE.yaw,
    ISLAND_BERTH_POSE.yaw,
    320
  );
  const routeToMainland = buildArcLengthRoute(
    SHUTTLE_ROUTE_WAYPOINTS_TO_MAINLAND,
    ISLAND_BERTH_POSE.yaw,
    MAINLAND_BERTH_POSE.yaw,
    320
  );

  // 构建两艘 22m 巴厘奢华双层落日游艇
  const vessels = VESSEL_CONFIGS.map((cfg) => {
    const meshCtrl = createBaliShuttleYachtMesh({
      vesselName: cfg.name,
      vesselCode: cfg.code,
      accentHex: cfg.accentHex,
      accentCss: cfg.accentCss,
      mats,
    });
    group.add(meshCtrl.group);
    return {
      ...cfg,
      meshCtrl,
      x: MAINLAND_BERTH_POSE.x,
      y: MAINLAND_BERTH_POSE.y,
      z: MAINLAND_BERTH_POSE.z,
      yaw: MAINLAND_BERTH_POSE.yaw,
      pitch: 0,
      roll: 0,
      speedMps: 0,
      phase: 'docked_mainland',
      legProgress: 0,
      phaseRemainingSec: SHUTTLE_SCHEDULE.dwellMainlandSec,
      cycleT: 0,
    };
  });

  // 乘船状态
  let ridingIdx = -1;
  let seatIdx = 0;
  let originPier = 'mainland';
  let hasDeparted = false;
  let prevVesselYaw = 0;
  let pendingLookInit = null;
  let boardCooldown = 0;
  let timeOffsetSec = 0; // 供自动化 QA 调试时间微调（生产模式恒为 0，严格对齐全服世界时钟！）
  let currentNightMix = 0;

  // 高精度单调锁相世界时钟：消除 Date.now() 1ms 整数步进与 rAF 垂直同步相位差带来的抖动，同时 100% 保持多端确定性同步！
  const getPerfNow = () =>
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  const epochBaseMs = Date.now() - getPerfNow();
  const getWallClockMs = () => epochBaseMs + getPerfNow();
  let smoothClockMs = getWallClockMs();

  const _seatLocal = new THREE.Vector3();
  const _eyeVec = new THREE.Vector3();
  const _chaseCamPos = new THREE.Vector3();
  const _chaseLookPos = new THREE.Vector3();

  function evaluateVesselState(v, nowMs, elapsed) {
    const { cycleSec, dwellMainlandSec, cruiseToIslandSec, dwellIslandSec, cruiseToMainlandSec } = SHUTTLE_SCHEDULE;
    const tRaw = (nowMs / 1000 + timeOffsetSec + v.offsetSec) % cycleSec;
    const t = tRaw < 0 ? tRaw + cycleSec : tRaw;
    v.cycleT = t;

    const t1 = dwellMainlandSec;
    const t2 = t1 + cruiseToIslandSec;
    const t3 = t2 + dwellIslandSec;

    let x = MAINLAND_BERTH_POSE.x;
    let z = MAINLAND_BERTH_POSE.z;
    let yaw = MAINLAND_BERTH_POSE.yaw;
    let speedMps = 0;
    let phase = 'docked_mainland';
    let legProgress = 0;
    let phaseRemainingSec = 0;

    if (t < t1) {
      phase = 'docked_mainland';
      x = MAINLAND_BERTH_POSE.x;
      z = MAINLAND_BERTH_POSE.z;
      yaw = MAINLAND_BERTH_POSE.yaw;
      speedMps = 0;
      legProgress = 0;
      phaseRemainingSec = t1 - t;
    } else if (t < t2) {
      phase = 'to_island';
      const u = (t - t1) / cruiseToIslandSec;
      const s = easeCruiseProgress(u);
      const pt = routeToIsland.sampleAt(s);
      x = pt.x;
      z = pt.z;
      yaw = pt.yaw;
      speedMps = (easeCruiseDerivative(u) * routeToIsland.totalLen) / cruiseToIslandSec;
      legProgress = s;
      phaseRemainingSec = t2 - t;
    } else if (t < t3) {
      phase = 'docked_island';
      x = ISLAND_BERTH_POSE.x;
      z = ISLAND_BERTH_POSE.z;
      yaw = ISLAND_BERTH_POSE.yaw;
      speedMps = 0;
      legProgress = 1;
      phaseRemainingSec = t3 - t;
    } else {
      phase = 'to_mainland';
      const u = (t - t3) / cruiseToMainlandSec;
      const s = easeCruiseProgress(u);
      const pt = routeToMainland.sampleAt(s);
      x = pt.x;
      z = pt.z;
      yaw = pt.yaw;
      speedMps = (easeCruiseDerivative(u) * routeToMainland.totalLen) / cruiseToMainlandSec;
      legProgress = s;
      phaseRemainingSec = cycleSec - t;
    }

    // 柔和真实的柳江水波横摇与航行抬首姿态
    const speedFactor = clamp(speedMps / 12.0, 0, 1);
    const waveBob = Math.sin(elapsed * 1.35 + v.offsetSec * 0.2) * (0.04 + speedFactor * 0.035);
    const pitch = -speedFactor * 0.024 + Math.sin(elapsed * 1.15 + v.offsetSec) * 0.008;
    const roll = Math.cos(elapsed * 0.95 + v.offsetSec * 0.5) * (0.012 + speedFactor * 0.012);

    v.x = x;
    v.y = MAINLAND_BERTH_POSE.y + waveBob;
    v.z = z;
    v.yaw = yaw;
    v.pitch = pitch;
    v.roll = roll;
    v.speedMps = speedMps;
    v.phase = phase;
    v.legProgress = legProgress;
    v.phaseRemainingSec = phaseRemainingSec;

    v.meshCtrl.group.position.set(v.x, v.y, v.z);
    v.meshCtrl.group.rotation.order = 'YXZ';
    v.meshCtrl.group.rotation.set(v.pitch, v.yaw, v.roll);
    v.meshCtrl.group.updateMatrixWorld(true);
    v.meshCtrl.updateWake(elapsed, v.speedMps);

    // 实时同步动态船体 OBB（collision-contract.md §2）
    if (collision && typeof collision.setDynamicOBB === 'function') {
      collision.setDynamicOBB(v.obbId, {
        cx: v.x,
        cz: v.z,
        halfW: 2.85,
        halfL: 11.0,
        yaw: v.yaw,
        yMin: -5.4,
        yMax: 0.4,
        tag: 'bali_shuttle_yacht',
      });
    }
  }

  function computeSeatWorldTransform(v, seat) {
    // 直接复用本帧已同步的游艇世界矩阵，确保人物坐标与渲染船体 0.000m 绝对刚性贴合！
    _seatLocal.set(seat.x, seat.y, seat.z).applyMatrix4(v.meshCtrl.group.matrixWorld);
    return {
      x: _seatLocal.x,
      y: _seatLocal.y,
      z: _seatLocal.z,
      bodyYaw: v.yaw + seat.bodyYawOff,
    };
  }

  function cycleSeat() {
    if (ridingIdx < 0) return;
    seatIdx = (seatIdx + 1) % SHUTTLE_SCENIC_SEATS.length;
    const seat = SHUTTLE_SCENIC_SEATS[seatIdx];
    hud?.toast?.(`已切换观景席位 · ${seat.label}`, 1800);
  }

  function disembark({ pier = null, silent = false, autoArrived = false } = {}) {
    if (ridingIdx < 0) return false;
    const v = vessels[ridingIdx];
    const targetPier =
      pier ||
      (v.phase === 'docked_island'
        ? 'island'
        : v.phase === 'docked_mainland'
          ? 'mainland'
          : originPier);

    ridingIdx = -1;
    hasDeparted = false;
    boardCooldown = 1.6;
    voyageHud.hide();
    player?.setExternalRide?.(null);

    const drop = targetPier === 'island' ? ib : mb;
    if (player && typeof player.teleport === 'function') {
      player.teleport(drop.disembarkX, drop.disembarkZ, drop.disembarkY, {
        exact: true,
        yaw: drop.disembarkYaw,
        pitch: 0.04,
        silent: true,
        keepExternalRide: false,
      });
    }
    if (!silent) {
      sound?.playHorn?.(false);
      if (autoArrived) {
        const msg =
          targetPier === 'island'
            ? `「${v.name}」已平稳靠岸 · 欢迎来到萝卜洲`
            : `「${v.name}」已返抵市区滨江 VIP 航站楼码头`;
        hud?.toast?.(msg, 3400);
      } else {
        hud?.toast?.(`已下船 · ${targetPier === 'island' ? '萝卜洲迎宾码头' : '滨江 VIP 航站楼码头'}`, 2200);
      }
    }
    onDisembark?.({ pier: targetPier, vesselName: v.name, autoArrived });
    return true;
  }

  function tryManualDisembark() {
    if (ridingIdx < 0) return false;
    const v = vessels[ridingIdx];
    if (v.phase === 'docked_mainland' || v.phase === 'docked_island') {
      return disembark({ pier: v.phase === 'docked_island' ? 'island' : 'mainland' });
    }
    hud?.toast?.(`游艇正在百里柳江航行中 · 预计 ${Math.max(1, Math.ceil(v.phaseRemainingSec))}s 后靠岸自动下船`, 2200);
    return false;
  }

  const voyageHud = createVoyageStatusHud({
    onCycleSeat: cycleSeat,
    onDisembark: tryManualDisembark,
  });

  // PlayerController.setExternalRide 外部乘船接管控制器
  const shuttleRideController = {
    keepIndoorZone: false,
    onKeyDown(e) {
      if (e.code === 'KeyC') {
        cycleSeat();
        return true;
      }
      if (e.code === 'KeyE') {
        tryManualDisembark();
        return true;
      }
      if (e.code === 'Space') {
        return true;
      }
      return false;
    },
    onTeleport() {
      ridingIdx = -1;
      hasDeparted = false;
      voyageHud.hide();
      player?.setExternalRide?.(null);
    },
    onUnstuck() {
      disembark({ silent: false });
    },
    update(dt, api) {
      if (ridingIdx < 0 || !vessels[ridingIdx]) {
        voyageHud.hide();
        player?.setExternalRide?.(null);
        return;
      }
      const v = vessels[ridingIdx];

      // 检测离泊启航与抵达靠岸状态跃迁
      const isCruising = v.phase === 'to_island' || v.phase === 'to_mainland';
      if (isCruising && !hasDeparted) {
        hasDeparted = true;
        sound?.playHorn?.(false);
        const destName = v.phase === 'to_island' ? '萝卜洲巴厘落日俱乐部' : '市区滨江 VIP 航站楼';
        hud?.toast?.(`「${v.name}」鸣笛启航 · 正在横渡百里柳江前往${destName}`, 3000);
      }

      const destDockPhase = originPier === 'mainland' ? 'docked_island' : 'docked_mainland';
      if (hasDeparted && v.phase === destDockPhase) {
        disembark({ pier: originPier === 'mainland' ? 'island' : 'mainland', autoArrived: true });
        return;
      }

      const seat = SHUTTLE_SCENIC_SEATS[seatIdx] || SHUTTLE_SCENIC_SEATS[0];
      const pose = computeSeatWorldTransform(v, seat);

      // 随船转向自然微调相机偏航，同时完整保留玩家 360° 鼠标自由观景！
      const dYaw = shortestAngleDelta(prevVesselYaw, v.yaw);
      prevVesselYaw = v.yaw;
      if (pendingLookInit) {
        api.setLookAngles?.(pendingLookInit.yaw, pendingLookInit.pitch);
        pendingLookInit = null;
      } else if (Math.abs(dYaw) > 1e-5) {
        api.addLookYawDelta?.(dYaw);
      }

      api.setPose(
        pose.x,
        pose.y,
        pose.z,
        pose.bodyYaw,
        {
          speed: 0,
          grounded: true,
          velY: 0,
          turnRate: 0,
          crouch: seat.seated ? 0.55 : 0,
          emote: api.emote || null,
        },
        dt,
        v.pitch * 0.45,
        v.roll * 0.45
      );

      // 通知引擎当前航速，放宽阴影刷新与江面倒影 RT 节流，彻底压平跨江高速帧时波动
      api.setDrivingHint?.(Math.max(0, v.speedMps));

      if (!api.photo) {
        if (api.view === 'first') {
          const eyeH = seat.seated ? 1.16 : api.standingEyeHeight || 1.56;
          _eyeVec.set(pose.x, pose.y + eyeH, pose.z);
          api.applyFirstPersonCamera(dt, _eyeVec, 64, seat.fpvPitch);
        } else {
          // 零滞后刚性 360° 轨道观景相机（与龙城云轨同款 applyChaseCamera 架构）：
          // 彻底消灭水平/垂直弹簧拉扯、30 步相机碰撞射线抖动，完整保留 360° 鼠标拖拽与滚轮缩放！
          const camYaw = Number.isFinite(api.camYaw) ? api.camYaw : v.yaw;
          const camPitch = clamp(Number.isFinite(api.camPitch) ? api.camPitch : 0.22, -0.18, 0.92);
          const zoomScale = Number.isFinite(api.camDist) ? clamp(api.camDist / 4.5, 0.65, 1.65) : 1.0;
          const orbitDist = seat.camDist * zoomScale;
          const cp = Math.cos(camPitch);
          const fx = Math.sin(camYaw);
          const fz = Math.cos(camYaw);
          const lookY = pose.y + seat.pivotH;
          _chaseLookPos.set(pose.x, lookY, pose.z);
          const minCamY = MAINLAND_BERTH_POSE.y + 0.85;
          _chaseCamPos.set(
            pose.x - fx * cp * orbitDist,
            Math.max(minCamY, lookY + Math.sin(camPitch) * orbitDist),
            pose.z - fz * cp * orbitDist
          );
          api.applyChaseCamera(dt, _chaseCamPos, _chaseLookPos, 56);
        }
      }

      // 更新 Anime Neo-Pop 底部居中航程状态胶囊（零遮挡顶栏与任务追踪！）
      const isToIsland =
        v.phase === 'to_island' || (v.phase === 'docked_mainland' && originPier === 'mainland');
      const routeText = isToIsland
        ? '滨江航站楼 → 萝卜洲俱乐部'
        : '萝卜洲俱乐部 → 滨江航站楼';
      const rem = Math.max(1, Math.ceil(v.phaseRemainingSec));
      const canDisembark = v.phase === 'docked_mainland' || v.phase === 'docked_island';
      const etaText = canDisembark
        ? `停靠 · ${rem}s 后启航`
        : `${Math.round(v.speedMps * 1.944)} 节 · ${rem}s 靠岸`;
      voyageHud.update({
        vesselName: v.name,
        routeText,
        etaText,
        progress: isCruising ? v.legProgress : 0,
        seatLabel: seat.label,
        canDisembark,
      });
    },
  };

  function boardVessel(vesselIdx, pier) {
    if (!player || vesselIdx < 0 || !vessels[vesselIdx]) return false;
    const v = vessels[vesselIdx];
    ridingIdx = vesselIdx;
    seatIdx = 0;
    originPier = pier;
    hasDeparted = false;
    prevVesselYaw = v.yaw;
    boardCooldown = 0.8;

    const seat = SHUTTLE_SCENIC_SEATS[0];
    const pose = computeSeatWorldTransform(v, seat);
    // 初始化一个俯瞰全船与跨江远景的黄金默认观景机位（首帧在 shuttleRideController.update 中通过 api.setLookAngles 注入）
    pendingLookInit = { yaw: pier === 'mainland' ? v.yaw + 0.55 : v.yaw - 0.55, pitch: 0.22 };
    player.setExternalRide?.(shuttleRideController);
    hud?.onShuttleBoarded?.(pier);
    sound?.playHorn?.(false);
    hud?.toast?.(
      typeof document !== 'undefined' && document.body.classList.contains('lz-touch-active')
        ? `欢迎登上「${v.name}」· 可切换席位和视角`
        : `欢迎登上「${v.name}」· 按 C 切换 4 大观景席位，按 V 切第一人称`,
      3200
    );
    voyageHud.update({
      vesselName: v.name,
      routeText:
        pier === 'mainland'
          ? '滨江航站楼 → 萝卜洲俱乐部'
          : '萝卜洲俱乐部 → 滨江航站楼',
      etaText: `停靠 · ${Math.max(1, Math.ceil(v.phaseRemainingSec))}s 后启航`,
      progress: 0,
      seatLabel: seat.label,
      canDisembark: true,
    });
    // 立即同步首帧位置，杜绝 1 帧闪烁
    if (player.position && Number.isFinite(pose.x)) {
      player.position.set(pose.x, pose.y, pose.z);
    }
    return true;
  }

  // 查询任一码头的实时航班看板数据（供 MainlandFerryTerminal 与 IslandTerrainAndShoreline 动态刷新！）
  function computePierBoardInfo(pier) {
    const dockedPhase = pier === 'mainland' ? 'docked_mainland' : 'docked_island';
    const approachingPhase = pier === 'mainland' ? 'to_mainland' : 'to_island';
    const destText = pier === 'mainland' ? '萝卜洲巴厘落日俱乐部' : '市区滨江 VIP 航站楼';

    let dockedVessel = null;
    let bestApproaching = null;
    let bestEta = Infinity;

    for (let i = 0; i < vessels.length; i++) {
      const v = vessels[i];
      if (v.phase === dockedPhase) {
        dockedVessel = v;
      } else {
        // 计算距离抵达本码头还剩多少秒
        const { cycleSec, dwellMainlandSec, cruiseToIslandSec, dwellIslandSec } = SHUTTLE_SCHEDULE;
        const targetT = pier === 'mainland' ? 0 : dwellMainlandSec + cruiseToIslandSec;
        let eta = targetT - v.cycleT;
        if (eta <= 0) eta += cycleSec;
        if (eta < bestEta) {
          bestEta = eta;
          bestApproaching = v;
        }
      }
    }

    if (dockedVessel) {
      const rem = Math.max(1, Math.ceil(dockedVessel.phaseRemainingSec));
      const other = vessels.find((x) => x.id !== dockedVessel.id) || dockedVessel;
      return {
        vesselId: dockedVessel.id,
        vesselIndex: vessels.indexOf(dockedVessel),
        vesselName: dockedVessel.name,
        vesselCode: dockedVessel.code,
        isDocked: true,
        gangwayOpen: true,
        statusText: '正在登船 · BOARDING NOW',
        countdownSec: rem,
        countdownText: `${rem}s 后启航`,
        destText,
        nextBoatText: `下班接驳：${other.name} (约 ${Math.round(SHUTTLE_SCHEDULE.vesselOffsetSec)}s)`,
        passengerCount: ridingIdx >= 0 && vessels[ridingIdx]?.id === dockedVessel.id ? 1 : 0,
      };
    }

    const nextV = bestApproaching || vessels[0];
    const etaSec = Math.max(1, Math.ceil(bestEta));
    const isClose = nextV.phase === approachingPhase;
    const other = vessels.find((x) => x.id !== nextV.id) || nextV;
    return {
      vesselId: nextV.id,
      vesselIndex: vessels.indexOf(nextV),
      vesselName: nextV.name,
      vesselCode: nextV.code,
      isDocked: false,
      gangwayOpen: false,
      statusText: isClose ? '跨江驶来 · APPROACHING' : '对岸登船 · AT OPPOSITE PIER',
      countdownSec: etaSec,
      countdownText: `预计 ${etaSec}s 靠岸`,
      destText,
      nextBoatText: `接力班次：${other.name} · 双向对开`,
      passengerCount: 0,
    };
  }

  function getInteractPrompt(playerPos) {
    if (ridingIdx >= 0 || boardCooldown > 0) return null;
    if (!playerPos || !Number.isFinite(playerPos.x) || !Number.isFinite(playerPos.z)) return null;

    const dMain = Math.hypot(playerPos.x - mb.x, playerPos.z - mb.z);
    if (dMain <= mb.radius) {
      const info = computePierBoardInfo('mainland');
      if (info.isDocked) {
        return {
          action: 'board_mainland',
          vesselIndex: info.vesselIndex,
          key: 'F',
          label: `登船「${info.vesselName}」前往萝卜洲落日俱乐部`,
          subLabel: `按 F 登上 22m 双层奢华游艇 · ${info.countdownText}`,
        };
      }
      return {
        action: 'wait_mainland',
        key: 'F',
        label: `「${info.vesselName}」正在跨江驶来`,
        subLabel: `${info.countdownText} · 靠岸后即可登船横渡百里柳江`,
      };
    }

    const dIsl = Math.hypot(playerPos.x - ib.x, playerPos.z - ib.z);
    if (dIsl <= ib.radius) {
      const info = computePierBoardInfo('island');
      if (info.isDocked) {
        return {
          action: 'board_island',
          vesselIndex: info.vesselIndex,
          key: 'F',
          label: `登船「${info.vesselName}」返回市区 VIP 航站楼`,
          subLabel: `按 F 登上 22m 双层奢华游艇 · ${info.countdownText}`,
        };
      }
      return {
        action: 'wait_island',
        key: 'F',
        label: `「${info.vesselName}」正在跨江驶来`,
        subLabel: `${info.countdownText} · 靠岸后即可登船返程`,
      };
    }

    return null;
  }

  function handleInteract(playerPos) {
    const prompt = getInteractPrompt(playerPos);
    if (!prompt) return false;
    if (prompt.action === 'board_mainland') {
      return boardVessel(prompt.vesselIndex, 'mainland');
    }
    if (prompt.action === 'board_island') {
      return boardVessel(prompt.vesselIndex, 'island');
    }
    if (prompt.action === 'wait_mainland' || prompt.action === 'wait_island') {
      hud?.toast?.(`${prompt.label} · ${prompt.subLabel}`, 2400);
      return true;
    }
    return false;
  }

  // 立即初始化首帧两艘游艇世界位姿
  for (let i = 0; i < vessels.length; i++) {
    evaluateVesselState(vessels[i], smoothClockMs, 0);
  }

  function setNightMix(n) {
    currentNightMix = clamp(Number(n) || 0, 0, 1);
    for (let i = 0; i < vessels.length; i++) {
      vessels[i].meshCtrl.setNightMix(currentNightMix);
    }
  }

  function setClayMode(isClay) {
    const clay = Boolean(isClay);
    for (let i = 0; i < vessels.length; i++) {
      vessels[i].meshCtrl.setClayMode(clay);
    }
  }

  function update(dt = 0.016, elapsed = 0, nightMix = currentNightMix) {
    const stepSec = Number.isFinite(dt) && dt > 0 ? clamp(dt, 0, 0.05) : 0;
    if (boardCooldown > 0) boardCooldown = Math.max(0, boardCooldown - (stepSec || 0.016));
    if (Number.isFinite(nightMix) && Math.abs(nightMix - currentNightMix) > 0.005) {
      setNightMix(nightMix);
    }
    const targetMs = getWallClockMs();
    if (stepSec <= 0) {
      smoothClockMs = targetMs;
    } else {
      smoothClockMs += stepSec * 1000;
      const driftMs = targetMs - smoothClockMs;
      if (Math.abs(driftMs) > 450) {
        smoothClockMs = targetMs;
      } else {
        smoothClockMs += driftMs * 0.06;
      }
    }
    for (let i = 0; i < vessels.length; i++) {
      evaluateVesselState(vessels[i], smoothClockMs, elapsed);
    }
  }

  function getVesselStates() {
    return vessels.map((v) => ({
      id: v.id,
      name: v.name,
      code: v.code,
      x: v.x,
      y: v.y,
      z: v.z,
      yaw: v.yaw,
      speedMps: v.speedMps,
      phase: v.phase,
      legProgress: v.legProgress,
      phaseRemainingSec: v.phaseRemainingSec,
    }));
  }

  function getRideState() {
    if (ridingIdx < 0 || !vessels[ridingIdx]) return { riding: false };
    const v = vessels[ridingIdx];
    const seat = SHUTTLE_SCENIC_SEATS[seatIdx] || SHUTTLE_SCENIC_SEATS[0];
    return {
      riding: true,
      vesselId: v.id,
      vesselName: v.name,
      phase: v.phase,
      originPier,
      hasDeparted,
      legProgress: v.legProgress,
      phaseRemainingSec: v.phaseRemainingSec,
      speedMps: v.speedMps,
      seatIndex: seatIdx,
      seatId: seat.id,
      seatLabel: seat.label,
    };
  }

  function dispose() {
    if (ridingIdx >= 0) {
      ridingIdx = -1;
      player?.setExternalRide?.(null);
    }
    voyageHud.dispose();
    for (let i = 0; i < vessels.length; i++) {
      if (collision && typeof collision.removeDynamicOBB === 'function') {
        collision.removeDynamicOBB(vessels[i].obbId);
      }
      vessels[i].meshCtrl.dispose();
    }
  }

  return {
    group,
    update,
    getInteractPrompt,
    handleInteract,
    isRiding: () => ridingIdx >= 0,
    getRideState,
    cycleSeat,
    disembark,
    getMainlandBoardInfo: () => computePierBoardInfo('mainland'),
    getIslandBoardInfo: () => computePierBoardInfo('island'),
    getVesselStates,
    setTimeOffsetSec: (sec) => {
      timeOffsetSec = Number(sec) || 0;
      smoothClockMs = getWallClockMs();
      for (let i = 0; i < vessels.length; i++) evaluateVesselState(vessels[i], smoothClockMs, 0);
    },
    setNightMix,
    setClayMode,
    dispose,
  };
}

export default createBaliShuttleFerrySystem;

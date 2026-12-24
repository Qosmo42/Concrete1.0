import * as THREE from 'three';
import { distantAssembly, distantBikeWheel, mergeMotorcycleParts } from './MotorcycleDetail.js';
import { applyBikeAtlas, bikePlate, bikeGauge, motorcycleMirrors, roundLamp } from './MotorcycleFittings.js';
import { enamel } from './VehicleFinish.js';
import { Relief, roadWheel } from './VehicleDetails.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  SEGMENTS,
  getOrCreateCached,
  markShared,
  createBlobShadow,
  createGroundBeamPatch,
  safeDisposeInstance,
} from './ProceduralAssetUtils.js';

/**
 * 网上柳州 · 重机 / 仿赛 / 赛博摩托三车精雕原型库（MotorcyclesPerformance.js）
 *
 * 全面采用真实曲面造型工艺（ExtrudeGeometry 贝塞尔侧影 + LatheGeometry 回转曲面 +
 * TubeGeometry 曲线弯管 + 24 段高顺滑轮胎与贴胎弧形挡泥板），彻底告别方块积木感：
 * 1. `fatboy`  — 哈雷戴维森 Fat Boy（肥仔 · 美式重机巡航）
 * 2. `ninjah2` — 川崎 Ninja H2（机械增压仿赛 · 支持深度趴油箱竞速骑姿）
 * 3. `kaneda`  — 龙城赤影 · 赛博重机（致敬《阿基拉》流线胶囊金田红摩托）
 *
 * 工程硬契约（100% 兼容 EBike.js 与 docs/MULTIPLAYER_ASSET_SPEC.md）：
 * - 车头朝向 +Z，轮胎最低点精确着地 y = 0
 * - 骨骼层级：root -> pitch (z = rearZ) -> lean (z = -rearZ) -> frontFork (z = forkZ, rotation.y = steer)
 * - visMeshes <= 8，shadows <= 1（仅主车体投射阴影），tris <= 5,800，isRemote: true 零 SpotLight
 */

export const PERFORMANCE_MOTO_DIMS = Object.freeze({
  fatboy: Object.freeze({
    width: 0.92,
    length: 2.32,
    height: 1.16,
    halfW: 0.46,
    halfL: 1.16,
    wheelBase: 1.66,
    wheelR: 0.32,
    seatY: 0.68,
    radius: 0.48,
  }),
  ninjah2: Object.freeze({
    width: 0.78,
    length: 2.08,
    height: 1.12,
    halfW: 0.39,
    halfL: 1.04,
    wheelBase: 1.45,
    wheelR: 0.31,
    seatY: 0.80,
    radius: 0.42,
  }),
  kaneda: Object.freeze({
    width: 0.88,
    length: 2.46,
    height: 1.04,
    halfW: 0.44,
    halfL: 1.23,
    wheelBase: 1.78,
    wheelR: 0.33,
    seatY: 0.56,
    radius: 0.48,
  }),
});

const RIDER_POSES = Object.freeze({
  fatboy: Object.freeze({
    style: 'cruiser',
    seatY: 0.68,
    seatZ: -0.26,
    torsoPitch: -0.10,
    handY: 1.04,
    handZ: 0.38,
    handSpread: 0.43,
    footY: 0.28,
    footZ: 0.36,
    footSpread: 0.29,
    fpEyeY: 1.44,
    fpEyeZ: -0.18,
  }),
  ninjah2: Object.freeze({
    style: 'sport',
    seatY: 0.80,
    seatZ: -0.26,
    torsoPitch: 0.92,
    handY: 0.84,
    handZ: 0.44,
    handSpread: 0.31,
    footY: 0.40,
    footZ: -0.44,
    footSpread: 0.24,
    fpEyeY: 1.18,
    fpEyeZ: 0.20,
  }),
  kaneda: Object.freeze({
    style: 'cyber',
    seatY: 0.56,
    seatZ: -0.26,
    torsoPitch: -0.24,
    handY: 0.84,
    handZ: 0.34,
    handSpread: 0.34,
    footY: 0.24,
    footZ: 0.44,
    footSpread: 0.26,
    fpEyeY: 1.22,
    fpEyeZ: -0.26,
  }),
});

const PERFORMANCE_GRIPS = Object.freeze({
  fatboy: Object.freeze({
    left: Object.freeze([0.405, 1.038, -0.215]),
    right: Object.freeze([-0.405, 1.038, -0.215]),
  }),
  ninjah2: Object.freeze({
    left: Object.freeze([0.27, 0.834, -0.13]),
    right: Object.freeze([-0.27, 0.834, -0.13]),
  }),
  kaneda: Object.freeze({
    left: Object.freeze([0.32, 0.842, -0.215]),
    right: Object.freeze([-0.32, 0.842, -0.215]),
  }),
});

// ---------- 模块级缓存池 ----------
const PROTO_CACHE = new Map();
const TEX_CACHE = new Map();
const TOON_MAT_BY_LIB = new WeakMap();
const KANEDA_MAT_BY_LIB = new WeakMap();
let fallbackToonMat = null;
let fallbackKanedaMat = null;
let sharedLampMat = null;
let sharedFxGlowMat = null;

// Kaneda 车身赛博拉花图集（u ∈ [0, 0.90] 拉花区，u ∈ [0.94, 1.0] 纯白区供顶点色共享单材质）
const DECAL_U_MAX = 0.90;
const WHITE_U = 0.97;
const WHITE_V = 0.5;

function getKanedaAtlasTexture() {
  return getOrCreateCached(TEX_CACHE, 'kanedaCyberAtlas_v2', () => {
    if (typeof document === 'undefined') {
      const data = new Uint8Array([255, 255, 255, 255]);
      const t = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    }
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const g = c.getContext('2d');
    if (g) {
      const bw = Math.round(512 * DECAL_U_MAX);
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, 512, 256);

      g.save();
      g.beginPath();
      g.rect(0, 0, bw, 256);
      g.clip();
      g.scale(bw / 512, 1);

      // 高光阿基拉炽红底色
      g.fillStyle = '#e22424';
      g.fillRect(0, 0, 512, 256);

      // 顶部流线白红撞色竞速条
      g.fillStyle = '#f8faff';
      g.fillRect(14, 16, 316, 24);
      g.fillStyle = '#181c24';
      g.fillRect(338, 16, 160, 24);

      // 左侧黑底黄字「LZ-01」赛博车号徽章
      g.fillStyle = '#161a22';
      g.fillRect(22, 58, 164, 66);
      g.fillStyle = '#ffd52e';
      g.fillRect(26, 62, 156, 10);
      g.font = '900 34px "Inter","Helvetica Neue",sans-serif';
      g.fillStyle = '#ffd52e';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('LZ-01', 104, 100);

      // 右侧白底炽红「龙城赤影」赛道贴纸
      g.fillStyle = '#f8faff';
      g.fillRect(202, 58, 288, 66);
      g.fillStyle = '#e22424';
      g.font = '900 44px "PingFang SC","Microsoft YaHei",sans-serif';
      g.fillText('龙城赤影', 346, 93);

      // 中段黄色警示斜纹 + 霓虹青色光带纹
      g.fillStyle = '#161a22';
      g.fillRect(14, 144, 484, 36);
      g.fillStyle = '#ffd52e';
      for (let sx = 22; sx < 224; sx += 28) {
        g.beginPath();
        g.moveTo(sx, 180);
        g.lineTo(sx + 14, 180);
        g.lineTo(sx + 26, 144);
        g.lineTo(sx + 12, 144);
        g.closePath();
        g.fill();
      }
      g.fillStyle = '#5eeeff';
      g.fillRect(242, 158, 244, 9);

      // 底部技术铭文
      g.fillStyle = '#f8faff';
      g.font = '700 22px "Inter",monospace';
      g.textAlign = 'left';
      g.fillText('AKR-TURBINE // LIUZHOU CYBER', 22, 218);
      g.restore();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = 4;
    return t;
  });
}

function getFxGlowAtlasTexture() {
  return getOrCreateCached(TEX_CACHE, 'perfMotoFxGlowAtlas_v2', () => {
    const w = 128;
    const h = 64;
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) / h;
      for (let x = 0; x < w; x++) {
        let a = 0;
        if (x < 64) {
          const u = (x + 0.5) / 64;
          const d = Math.min(1, Math.hypot(u - 0.5, v - 0.5) * 2);
          const t = 1 - d;
          a = t * t * (3 - 2 * t);
        } else {
          a = Math.pow(Math.max(0, Math.min(1, v)), 1.25);
        }
        const o = (y * w + x) * 4;
        data[o] = 255;
        data[o + 1] = 255;
        data[o + 2] = 255;
        data[o + 3] = Math.round(a * 255);
      }
    }
    const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    tex.name = 'PerfMotoFxGlowAtlas';
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  });
}

function getSharedToonMat(materials) {
  if (!materials || typeof materials.createAnimeToonMaterial !== 'function') {
    if (!fallbackToonMat) {
      fallbackToonMat = markShared(new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true }));
    }
    return fallbackToonMat;
  }
  if (TOON_MAT_BY_LIB.has(materials)) return TOON_MAT_BY_LIB.get(materials);
  const m = materials.createAnimeToonMaterial(0xffffff);
  m.vertexColors = true;
  m.needsUpdate = true;
  markShared(m);
  TOON_MAT_BY_LIB.set(materials, m);
  return m;
}

function getSharedKanedaToonMat(materials) {
  const atlas = getKanedaAtlasTexture();
  if (!materials || typeof materials.createAnimeToonMaterial !== 'function') {
    if (!fallbackKanedaMat) {
      fallbackKanedaMat = markShared(new THREE.MeshToonMaterial({ color: 0xffffff, map: atlas, vertexColors: true }));
    }
    return fallbackKanedaMat;
  }
  if (KANEDA_MAT_BY_LIB.has(materials)) return KANEDA_MAT_BY_LIB.get(materials);
  const m = materials.createAnimeToonMaterial(0xffffff, { map: atlas });
  m.vertexColors = true;
  m.needsUpdate = true;
  markShared(m);
  KANEDA_MAT_BY_LIB.set(materials, m);
  return m;
}

function getSharedLampMat() {
  if (!sharedLampMat) {
    sharedLampMat = markShared(new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true }));
  }
  return sharedLampMat;
}

function getSharedFxGlowMat() {
  if (!sharedFxGlowMat) {
    sharedFxGlowMat = markShared(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: getFxGlowAtlasTexture(),
        vertexColors: true,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      })
    );
  }
  return sharedFxGlowMat;
}

// ---------- 曲面雕刻几何构造工具（ExtrudeGeometry / LatheGeometry / TubeGeometry / 24 段圆胎） ----------

/**
 * 在 (Z, Y) 侧面轮廓平面绘制光滑 THREE.Shape 并沿 X 轴对称挤出（含圆润倒角）。
 * Shape 的 (x, y) 严格映射到世界坐标的 (+Z 前向, +Y 向上)，depth 沿 X 居中于 xCenter。
 */
function extrudeSideProfile(shape, width, {
  bevelSize = 0.025,
  bevelThickness = 0.03,
  bevelSegments = 1,
  curveSegments = 6,
  xCenter = 0,
  taperTopX = 1.0,
} = {}) {
  const coreDepth = Math.max(0.004, width - bevelThickness * 2);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    bevelEnabled: bevelSize > 0 && bevelThickness > 0,
    bevelSize,
    bevelThickness,
    bevelSegments,
    curveSegments,
  });
  // 将挤出中心归零，再绕 Y 轴旋 -90°：shape X -> +Z, shape Y -> +Y, extrude Z -> -X
  g.translate(0, 0, -coreDepth * 0.5);
  g.rotateY(-Math.PI / 2);
  if (taperTopX !== 1.0) {
    const pos = g.attributes.position;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const spanY = Math.max(0.001, maxY - minY);
    for (let i = 0; i < pos.count; i++) {
      const t = (pos.getY(i) - minY) / spanY;
      const sx = 1.0 + (taperTopX - 1.0) * t * t;
      pos.setX(i, pos.getX(i) * sx);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
  }
  if (xCenter) g.translate(xCenter, 0, 0);
  return g;
}

/**
 * 沿任意 3D 样条路径生成光滑弯曲圆管（排气管、鹿角车把、钢管编织车架、防摔护杠）。
 */
function curvedTube(pts, radius, tubularSegs = 12, radialSegs = 7) {
  const vecs = pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const curve = new THREE.CatmullRomCurve3(vecs);
  return new THREE.TubeGeometry(curve, tubularSegs, radius, radialSegs, false);
}

/**
 * 两点直管（用于直线编织车架连杆、倒置前叉筒、减震筒）。
 */
function tubeBetween(p0, p1, r0, r1 = r0, segs = 7) {
  const v0 = new THREE.Vector3(p0[0], p0[1], p0[2]);
  const v1 = new THREE.Vector3(p1[0], p1[1], p1[2]);
  const dir = v1.clone().sub(v0);
  const len = Math.max(0.001, dir.length());
  const g = new THREE.CylinderGeometry(r1, r0, len, segs);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const m = new THREE.Matrix4().compose(v0.add(v1).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  return g;
}

/**
 * 回转体曲面（大灯桶、空滤鼓、锥形排气尾段、涡轮喷口、实心圆盘轮毂），默认沿 Z 或 X 轴摆放。
 * profilePairs: [[radius, axialPos], ...]
 */
function latheAlongZ(profilePairs, segs = 14, x = 0, y = 0, z = 0, rx = 0, ry = 0) {
  const pts = profilePairs.map(([r, h]) => new THREE.Vector2(Math.max(0.001, r), h));
  if (pts[0].y > pts.at(-1).y) pts.reverse();
  const g = new THREE.LatheGeometry(pts, segs);
  g.rotateX(Math.PI / 2); // Lathe 原绕 +Y，转成沿 +Z
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}

function latheAlongX(profilePairs, segs = 16, x = 0, y = 0, z = 0) {
  const pts = profilePairs.map(([r, h]) => new THREE.Vector2(Math.max(0.001, r), h));
  if (pts[0].y > pts.at(-1).y) pts.reverse();
  const g = new THREE.LatheGeometry(pts, segs);
  g.rotateZ(-Math.PI / 2); // Lathe 原绕 +Y，转成沿 +X
  g.translate(x, y, z);
  return g;
}

/**
 * 贴胎弧形挡泥板（沿车轮圆弧光滑包覆，ang = 0 为正上方 +Y，>0 向前 +Z，<0 向后 -Z）。
 */
function buildCurvedFender(cx, cy, cz, radius, width, thick, angStart, angEnd, segs = 10, bevel = 0.014) {
  const shape = new THREE.Shape();
  const rOut = radius + thick;
  for (let i = 0; i <= segs; i++) {
    const a = angStart + ((angEnd - angStart) * i) / segs;
    const z = Math.sin(a) * rOut;
    const y = Math.cos(a) * rOut;
    if (i === 0) shape.moveTo(z, y);
    else shape.lineTo(z, y);
  }
  for (let i = segs; i >= 0; i--) {
    const a = angStart + ((angEnd - angStart) * i) / segs;
    const z = Math.sin(a) * radius;
    const y = Math.cos(a) * radius;
    shape.lineTo(z, y);
  }
  shape.closePath();
  const g = extrudeSideProfile(shape, width, {
    bevelSize: bevel,
    bevelThickness: Math.min(bevel, width * 0.25),
    bevelSegments: 1,
    curveSegments: 6,
    xCenter: cx,
  });
  g.translate(0, cy, cz);
  return g;
}

function sbox(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function cylX(r0, r1, len, x, y, z, segs = 12) {
  const g = new THREE.CylinderGeometry(r0, r1, len, segs);
  g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

function cyl(r0, r1, len, x, y, z, rx = 0, ry = 0, rz = 0, segs = 10) {
  const g = new THREE.CylinderGeometry(r0, r1, len, segs);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function setConstantUv(geo, u, v) {
  const count = geo.attributes.position.count;
  const arr = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    arr[i * 2] = u;
    arr[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(arr, 2));
  return geo;
}

function remapUvX(geo, uMin, uMax) {
  const uv = geo.attributes.uv;
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) {
    uv.setX(i, uMin + uv.getX(i) * (uMax - uMin));
  }
  uv.needsUpdate = true;
  return geo;
}

function mergeSolid(entries, name, useAtlasUv = false) {
  const prepared = entries.map((e) => {
    if (useAtlasUv && !e.useDecalUv) setConstantUv(e.geo, WHITE_U, WHITE_V);
    if (!useAtlasUv && !e.keepUv) e.geo.deleteAttribute('uv');
    return {
      geo: e.geo,
      color: e.color,
      nearOnly: e.nearOnly,
      keepAtDistance: e.keepAtDistance,
      keepUv: Boolean(useAtlasUv || e.keepUv),
      disposeSource: true,
    };
  });
  return mergeMotorcycleParts(prepared, { name });
}

function buildTwoBoneDynamicTemplate(groups, name, forkZ) {
  const parts = [];
  const ranges = {};
  let cursor = 0;

  for (const grp of groups) {
    const start = cursor;
    for (const item of grp.items) {
      const g = item.geo.index ? item.geo.toNonIndexed() : item.geo.clone();
      item.geo.dispose();
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) setConstantUv(g, 0.25, 0.5);
      for (const k of Object.keys(g.attributes)) {
        if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
      }
      if (grp.boneIdx === 1) g.translate(0, 0, forkZ);

      const vCount = g.attributes.position.count;
      const skinIdx = new Uint16Array(vCount * 4);
      const skinWgt = new Float32Array(vCount * 4);
      const colArr = new Float32Array(vCount * 3);
      for (let i = 0; i < vCount; i++) {
        skinIdx[i * 4] = grp.boneIdx;
        skinWgt[i * 4] = 1;
      }
      g.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdx, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWgt, 4));
      parts.push(g);
      cursor += vCount;
    }
    ranges[grp.rangeKey] = [start, cursor];
  }

  const geo = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
  if (parts.length > 1) for (const p of parts) p.dispose();
  geo.name = name;
  geo.computeBoundingBox();
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.85, 0.35), 6.5);
  return { geo, ranges };
}

function createDynamicColorGeometryShell(tplGeo) {
  const g = new THREE.BufferGeometry();
  g.name = tplGeo.name;
  g.setAttribute('position', tplGeo.attributes.position);
  g.setAttribute('normal', tplGeo.attributes.normal);
  if (tplGeo.attributes.uv) g.setAttribute('uv', tplGeo.attributes.uv);
  g.setAttribute('skinIndex', tplGeo.attributes.skinIndex);
  g.setAttribute('skinWeight', tplGeo.attributes.skinWeight);
  const vCount = tplGeo.attributes.position.count;
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(vCount * 3), 3));
  g.boundingBox = tplGeo.boundingBox;
  g.boundingSphere = tplGeo.boundingSphere;
  return g;
}

const _tmpCol = new THREE.Color();
function fillColorRange(colorAttr, range, hex, mul = 1) {
  if (!range) return;
  _tmpCol.setHex(hex);
  const r = _tmpCol.r * mul;
  const g = _tmpCol.g * mul;
  const b = _tmpCol.b * mul;
  const arr = colorAttr.array;
  for (let i = range[0]; i < range[1]; i++) {
    const o = i * 3;
    arr[o] = r;
    arr[o + 1] = g;
    arr[o + 2] = b;
  }
}

function makeHalo(x, y, z, radius = 0.11, flip = false) {
  const g = new THREE.CircleGeometry(radius, 10);
  if (flip) g.rotateY(Math.PI);
  g.translate(x, y, z);
  remapUvX(g, 0.02, 0.48);
  return g;
}

function makeBeamCone(x, y, z, len = 5.6, radius = 0.84, tilt = 0.10) {
  const g = new THREE.ConeGeometry(radius, len, 12, 1, true);
  g.translate(0, -len * 0.5, 0);
  g.rotateX(-Math.PI / 2 + tilt);
  g.translate(x, y, z);
  remapUvX(g, 0.52, 0.98);
  return g;
}

// ============================================================================
// 1. 哈雷戴维森 Fat Boy（肥仔 · 肌肉美式重机巡航）
// ============================================================================
function getFatBoyPrototype() {
  return getOrCreateCached(PROTO_CACHE, 'fatboy_v2', () => {
    const D = PERFORMANCE_MOTO_DIMS.fatboy;
    const R = D.wheelR; // 0.32
    const FORK_Z = 0.62;
    const REAR_Z = -0.82;
    const FRONT_LOCAL_Z = 0.22; // 0.62 + 0.22 = +0.84 -> wheelBase = 1.66

    const C = {
      obsidian: 0x20232a,
      deepBlack: 0x15171d,
      chrome: 0xa3b1bf,
      machined: 0x939fab,
      engine: 0x2a2f3a,
      leather: 0x181a20,
      tire: 0x16181c,
      rotor: 0x9aa4b0,
      brass: 0xc89948,
    };

    // 饱满宽体泪滴油箱（ExtrudeGeometry 贝塞尔侧面轮廓 + 大圆角倒角 + 顶部收窄）
    const tankShape = new THREE.Shape();
    tankShape.moveTo(-0.16, 0.66);
    tankShape.quadraticCurveTo(0.06, 0.69, 0.42, 0.77);
    tankShape.quadraticCurveTo(0.56, 0.81, 0.54, 0.90);
    tankShape.quadraticCurveTo(0.46, 0.98, 0.24, 0.96);
    tankShape.quadraticCurveTo(0.00, 0.91, -0.16, 0.75);
    tankShape.closePath();

    // 镀铬油箱中控条轮廓
    const consoleShape = new THREE.Shape();
    consoleShape.moveTo(-0.12, 0.76);
    consoleShape.quadraticCurveTo(0.18, 0.95, 0.48, 0.96);
    consoleShape.lineTo(0.46, 0.91);
    consoleShape.quadraticCurveTo(0.16, 0.89, -0.10, 0.72);
    consoleShape.closePath();

    // 深凹环抱美式巡航皮鞍座轮廓（seatY ≈ 0.68）
    const seatShape = new THREE.Shape();
    seatShape.moveTo(-0.76, 0.72);
    seatShape.quadraticCurveTo(-0.56, 0.78, -0.44, 0.74);
    seatShape.quadraticCurveTo(-0.34, 0.65, -0.14, 0.65);
    seatShape.quadraticCurveTo(-0.04, 0.67, -0.02, 0.72);
    seatShape.lineTo(-0.08, 0.60);
    seatShape.quadraticCurveTo(-0.38, 0.58, -0.76, 0.66);
    seatShape.closePath();

    // 左侧镀铬泪滴形初级传动护盖轮廓
    const primaryShape = new THREE.Shape();
    primaryShape.moveTo(0.14, 0.30);
    primaryShape.quadraticCurveTo(0.16, 0.44, 0.04, 0.44);
    primaryShape.lineTo(-0.28, 0.40);
    primaryShape.quadraticCurveTo(-0.38, 0.34, -0.32, 0.25);
    primaryShape.lineTo(0.06, 0.24);
    primaryShape.quadraticCurveTo(0.14, 0.24, 0.14, 0.30);

    // 真实 45° V-Twin 圆形散热鳍片双气缸构建
    const buildVTwinCylinder = (zBase, tiltX) => {
      const out = [];
      const dirZ = Math.sin(tiltX);
      const dirY = Math.cos(tiltX);
      // 圆柱缸体核心
      out.push({ geo: cyl(0.072, 0.068, 0.25, 0, 0.53, zBase + dirZ * 0.11, tiltX, 0, 0, 8), color: C.engine });
      // 4 层真实圆形切削散热鳍片
      for (let i = 0; i < 4; i++) {
        const d = 0.045 + i * 0.052;
        out.push({
          geo: cyl(0.096, 0.096, 0.012, 0, 0.42 + dirY * d, zBase + dirZ * d, tiltX, 0, 0, 8),
          color: i % 2 === 0 ? C.machined : C.engine,
        });
      }
      // 顶部圆润镀铬气门室盖（Rocker Cover）
      out.push({
        geo: cyl(0.092, 0.084, 0.062, 0, 0.42 + dirY * 0.255, zBase + dirZ * 0.255, tiltX, 0, 0, 8),
        color: C.chrome,
      });
      return out;
    };

    const bodyEntries = [
      // 双摇篮巡航车架主梁 + 软尾后三角摇臂
      { geo: tubeBetween([0, 0.85, 0.58], [0, 0.52, -0.32], 0.034, 0.032, 6), color: C.deepBlack },
      { geo: curvedTube([[0.09, 0.80, 0.56], [0.12, 0.42, 0.42], [0.12, 0.25, 0.26], [0.12, 0.24, -0.32]], 0.025, 8, 5), color: C.deepBlack },
      { geo: curvedTube([[-0.09, 0.80, 0.56], [-0.12, 0.42, 0.42], [-0.12, 0.25, 0.26], [-0.12, 0.24, -0.32]], 0.025, 8, 5), color: C.deepBlack },
      { geo: tubeBetween([0.16, 0.34, -0.30], [0.17, R, REAR_Z], 0.030, 0.026, 6), color: C.deepBlack },
      { geo: tubeBetween([-0.16, 0.34, -0.30], [-0.17, R, REAR_Z], 0.030, 0.026, 6), color: C.deepBlack },
      { geo: tubeBetween([0.15, 0.56, -0.34], [0.17, R + 0.02, REAR_Z], 0.022, 0.020, 6), color: C.deepBlack },
      { geo: tubeBetween([-0.15, 0.56, -0.34], [-0.17, R + 0.02, REAR_Z], 0.022, 0.020, 6), color: C.deepBlack },

      // 曲轴箱 + 45° V-Twin 圆形鳍片双缸 + 镀铬推杆套管
      { geo: cylX(0.115, 0.115, 0.22, 0, 0.35, 0.02, 8), color: C.engine },
      { geo: cylX(0.095, 0.095, 0.20, 0, 0.34, -0.15, 8), color: C.engine },
      ...buildVTwinCylinder(0.06, 0.38),
      ...buildVTwinCylinder(-0.02, -0.38),
      // 镀铬气门推杆双套管
      { geo: tubeBetween([-0.095, 0.38, 0.07], [-0.085, 0.65, 0.16], 0.012, 0.012, 5), color: C.chrome },
      { geo: tubeBetween([-0.095, 0.38, -0.04], [-0.085, 0.65, -0.13], 0.012, 0.012, 5), color: C.chrome },
      // 右侧（-X）标志性圆润 Lathe 镀铬空滤鼓 + 左侧（+X）泪滴镀铬初级传动壳
      {
        geo: latheAlongX(
          [[0.001, -0.04], [0.095, -0.04], [0.112, -0.01], [0.108, 0.032], [0.065, 0.052], [0.001, 0.052]],
          12,
          -0.165,
          0.53,
          0.02
        ),
        color: C.chrome,
      },
      { geo: cylX(0.052, 0.052, 0.018, -0.215, 0.53, 0.02, 8), color: C.obsidian },
      {
        geo: extrudeSideProfile(primaryShape, 0.065, {
          bevelSize: 0.016,
          bevelThickness: 0.018,
          bevelSegments: 1,
          curveSegments: 5,
          xCenter: 0.135,
        }),
        color: C.chrome,
      },

      // 饱满雕塑感宽体黑铬泪滴油箱 + 镀铬中控仪表面板 + 两侧圆润铬翼徽标
      {
        geo: extrudeSideProfile(tankShape, 0.40, {
          bevelSize: 0.065,
          bevelThickness: 0.075,
          bevelSegments: 1,
          curveSegments: 6,
          taperTopX: 0.72,
        }),
        color: C.obsidian,
      },
      {
        geo: extrudeSideProfile(consoleShape, 0.12, {
          bevelSize: 0.014,
          bevelThickness: 0.016,
          bevelSegments: 1,
          curveSegments: 5,
        }),
        color: C.chrome,
      },
      { geo: cyl(0.044, 0.044, 0.022, 0, 0.96, 0.25, -0.22, 0, 0, 8), color: C.deepBlack },
      { geo: latheAlongZ([[0.001, -0.14], [0.024, -0.10], [0.032, 0], [0.024, 0.10], [0.001, 0.14]], 6, 0.198, 0.84, 0.22, -0.14), color: C.chrome },
      { geo: latheAlongZ([[0.001, -0.14], [0.024, -0.10], [0.032, 0], [0.024, 0.10], [0.001, 0.14]], 6, -0.198, 0.84, 0.22, -0.14), color: C.chrome },

      // 深凹雕塑感黑皮巡航桶椅（seatY = 0.68）
      {
        geo: extrudeSideProfile(seatShape, 0.34, {
          bevelSize: 0.030,
          bevelThickness: 0.038,
          bevelSegments: 1,
          curveSegments: 6,
          taperTopX: 0.82,
        }),
        color: C.leather,
      },

      // 紧贴 0.24m 巨肥后胎的深弧包裹式金属后挡泥板 + 两侧弧形镀铬支架
      { geo: buildCurvedFender(0, R, REAR_Z, R + 0.03, 0.28, 0.026, -1.32, 0.48, 9, 0.014), color: C.obsidian },
      { geo: curvedTube([[0.155, 0.64, -0.48], [0.155, 0.66, -0.78], [0.155, 0.58, -1.04]], 0.018, 6, 5), color: C.chrome },
      { geo: curvedTube([[-0.155, 0.64, -0.48], [-0.155, 0.66, -0.78], [-0.155, 0.58, -1.04]], 0.018, 6, 5), color: C.chrome },

      // 肥仔标志性右侧（-X）双条光滑弯曲镀铬错落霰弹排气管（Curved TubeGeometry Shotgun Pipes）
      {
        geo: curvedTube(
          [[-0.08, 0.57, 0.20], [-0.21, 0.44, 0.26], [-0.225, 0.27, 0.08], [-0.23, 0.26, -0.40], [-0.23, 0.26, -0.98]],
          0.036,
          10,
          6
        ),
        color: C.chrome,
      },
      {
        geo: curvedTube(
          [[-0.08, 0.57, -0.14], [-0.21, 0.48, -0.20], [-0.225, 0.39, -0.34], [-0.23, 0.39, -0.84]],
          0.036,
          9,
          6
        ),
        color: C.chrome,
      },
      { geo: cyl(0.028, 0.028, 0.025, -0.23, 0.26, -0.99, Math.PI / 2, 0, 0, 6), color: C.deepBlack },
      { geo: cyl(0.028, 0.028, 0.025, -0.23, 0.39, -0.85, Math.PI / 2, 0, 0, 6), color: C.deepBlack },

      // 弧形镀铬引擎防摔护杠 + 宽大美式前置脚踏板（Forward Footboards）
      {
        geo: curvedTube(
          [[-0.14, 0.25, 0.34], [-0.34, 0.32, 0.40], [-0.32, 0.54, 0.44], [0, 0.58, 0.46], [0.32, 0.54, 0.44], [0.34, 0.32, 0.40], [0.14, 0.25, 0.34]],
          0.018,
          10,
          5
        ),
        color: C.chrome,
      },
      { geo: sbox(0.11, 0.022, 0.27, 0.28, 0.27, 0.36, 0, 0, 0.12), color: C.chrome },
      { geo: sbox(0.11, 0.022, 0.27, -0.28, 0.27, 0.36, 0, 0, -0.12), color: C.chrome },
      { geo: sbox(0.085, 0.014, 0.23, 0.28, 0.284, 0.36, 0, 0, 0.12), color: C.leather },
      { geo: sbox(0.085, 0.014, 0.23, -0.28, 0.284, 0.36, 0, 0, -0.12), color: C.leather },
      { geo: cylX(0.032, 0.032, 0.38, 0, R, REAR_Z, 8), color: C.chrome },
    ];
    const covers = new Relief();
    for (const sign of [-1, 1]) {
      const point = (x, y, z) => [x * sign, y, z];
      // Fluted V twin, tank pinstriping, seat welt and belt drive.
      for (const bank of [-1, 1])
        for (let i = 0; i < 6; i++) {
          const y = 0.447 + i * 0.032,
            z = 0.018 + bank * (0.081 + i * 0.012);
          covers.strip(
            [point(0.089, y - 0.017 * bank, z - 0.069), point(0.089, y + 0.018 * bank, z + 0.069)],
            [0, 0.008, 0],
            0x99a7b3,
            sign,
          );
        }
      covers.strip(
        [
          point(0.193, 0.905, 0.394),
          point(0.184, 0.94, 0.185),
          point(0.201, 0.895, 0.044),
          point(0.204, 0.762, -0.036),
        ],
        [0, -0.009, 0],
        0x987644,
        sign,
      );
      covers.strip(
        [
          point(0.195, 0.887, 0.393),
          point(0.187, 0.92, 0.185),
          point(0.202, 0.879, 0.048),
          point(0.205, 0.756, -0.032),
        ],
        [0, -0.004, 0],
        0xaca896,
        sign,
      );
      covers.turn(
        sign,
        sign * 0.23,
        0.84,
        0.22,
        [
          [0.037, 0, 0x101921],
          [0.033, 0.002, 0xe1bc79],
          [0.026, 0.004, 0x354250],
          [0, 0.005, 0x333940],
        ],
        10,
      );
      covers.strip([point(0.236, 0.835, 0.163), point(0.236, 0.835, 0.275)], [0, 0.009, 0], 0xcab184, sign);
      covers.strip(
        [
          point(0.171, 0.691, -0.047),
          point(0.172, 0.642, -0.202),
          point(0.169, 0.673, -0.35),
          point(0.157, 0.737, -0.489),
          point(0.154, 0.737, -0.686),
        ],
        [0, -0.009, 0],
        0x805e4a,
        sign,
      );
      covers.turn(
        sign,
        sign * 0.196,
        0.32,
        REAR_Z,
        [
          [0.04, 0, 0x323940],
          [0.029, 0.004, 0x939da9],
          [0, 0.005, 0x252e3b],
        ],
        8,
      );
      covers.strip(
        [point(0.151, 0.575, -1.051), point(0.169, 0.642, -0.796), point(0.15, 0.612, -0.586)],
        [0, 0.006, 0],
        0x917545,
        sign,
      );
    }
    covers.turn(
      1,
      0.176,
      0.338,
      0.034,
      [
        [0.09, 0, 0x424955],
        [0.078, 0.007, 0xb5bfc4],
        [0.068, 0.008, 0x414b56],
        [0.05, 0.014, 0x26313c],
        [0, 0.012, 0x535d63],
      ],
      14,
    );
    covers.turn(
      1,
      0.176,
      0.332,
      -0.253,
      [
        [0.066, 0, 0x515c67],
        [0.059, 0.006, 0xb1b5b5],
        [0.048, 0.006, 0x384550],
        [0, 0.009, 0xadb6be],
      ],
      12,
    );
    covers.turn(
      -1,
      -0.226,
      0.53,
      0.02,
      [
        [0.074, 0, 0x45484e],
        [0.056, 0.006, 0x191d25],
        [0.043, 0.008, 0xbf9354],
        [0, 0.011, 0x373939],
      ],
      12,
    );
    for (let i = -2; i <= 2; i++)
      covers.strip(
        [
          [-0.24, 0.532 + i * 0.016, -0.02],
          [-0.24, 0.532 + i * 0.016, 0.062],
        ],
        [0, 0.005, 0],
        0xbbbdbc,
        -1,
      );
    for (const [y, z] of [
      [0.26, -1.005],
      [0.39, -0.864],
    ])
      covers.turn(
        -3,
        -0.23,
        y,
        z,
        [
          [0.036, 0, 0x808c98],
          [0.03, 0.003, 0xdfdfd3],
          [0.025, 0.005, 0x262d38],
          [0, 0.004, 0x0f1318],
        ],
        10,
      );
    covers.turn(
      -3,
      0,
      0.554,
      -1.141,
      [
        [0.056, 0, 0x334554],
        [0.049, 0.006, 0xc0bec0],
        [0.04, 0.006, 0x671c24],
      ],
      12,
    );
    covers.bezel(0, 0.574, -1.154, 0.057, 0.007, 0.003, 0xff9392, -1);
    bodyEntries.push({ geo: covers.geometry(), nearOnly: true });
    bodyEntries.push({ geo: sbox(0.119, 0.108, 0.018, 0, 0.453, -1.18, 0.31), color: 0x272f3b });
    bikePlate(bodyEntries, 'fatboy', 0.413, -1.223, 0.25);
    bikeGauge(bodyEntries, 1, 0, 0.995, 0.247, 0.047, 1.36);
    const bodyGeo = mergeSolid(bodyEntries, 'FatBoyBody');

    // --- 2. 前叉（粗壮 FL 镀铬啤酒罐前叉 + Lathe 圆润大灯罩 + 宽体弯曲鹿角车把 + 贴胎弧形前挡泥板） ---
    const forkEntries = [
      // 粗壮镀铬 FL 套筒前叉（宽间距 ±0.135m，完全避让 0.17m 宽前胎无穿模）
      { geo: tubeBetween([0.135, 0.90, -0.02], [0.135, R, FRONT_LOCAL_Z], 0.042, 0.038, 8), color: C.chrome },
      { geo: tubeBetween([-0.135, 0.90, -0.02], [-0.135, R, FRONT_LOCAL_Z], 0.042, 0.038, 8), color: C.chrome },
      // Fat Boy 标志性圆润雕塑感镀铬大灯罩（LatheGeometry 硕大灯桶 + 联板罩）
      {
        geo: latheAlongZ(
          [[0.001, -0.14], [0.085, -0.12], [0.125, -0.04], [0.132, 0.05], [0.116, 0.115], [0.095, 0.115]],
          12,
          0,
          0.86,
          0.14
        ),
        color: C.chrome,
      },
      { geo: cylX(0.082, 0.082, 0.30, 0, 0.86, 0.03, 8), color: C.chrome },
      // 深弧贴胎前挡泥板（紧贴 0.17m 宽前胎）
      { geo: buildCurvedFender(0, R, FRONT_LOCAL_Z, R + 0.025, 0.20, 0.022, -0.82, 0.98, 9, 0.012), color: C.obsidian },
      // 优雅连续弯曲的宽体镀铬鹿角巡航车把（TubeGeometry，握把位于 lean.z = 0.62 - 0.24 = 0.38）
      { geo: tubeBetween([0.055, 0.95, -0.02], [0.055, 1.05, -0.06], 0.020, 0.020, 6), color: C.chrome },
      { geo: tubeBetween([-0.055, 0.95, -0.02], [-0.055, 1.05, -0.06], 0.020, 0.020, 6), color: C.chrome },
      {
        geo: curvedTube(
          [[-0.45, 1.035, -0.25], [-0.32, 1.05, -0.14], [-0.16, 1.05, -0.07], [0, 1.045, -0.065], [0.16, 1.05, -0.07], [0.32, 1.05, -0.14], [0.45, 1.035, -0.25]],
          0.019,
          12,
          6
        ),
        color: C.chrome,
      },
      { geo: tubeBetween([0.35, 1.042, -0.17], [0.46, 1.033, -0.26], 0.025, 0.025, 6), color: C.leather },
      { geo: tubeBetween([-0.35, 1.042, -0.17], [-0.46, 1.033, -0.26], 0.025, 0.025, 6), color: C.leather },
      // 双弧杆圆形镀铬后视镜
      { keepAtDistance:true,geo: curvedTube([[0.28, 1.05, -0.12], [0.34, 1.14, -0.12], [0.39, 1.20, -0.13]], 0.008, 5, 5), color: C.chrome },
      { keepAtDistance:true,geo: curvedTube([[-0.28, 1.05, -0.12], [-0.34, 1.14, -0.12], [-0.39, 1.20, -0.13]], 0.008, 5, 5), color: C.chrome },
      { keepAtDistance:true,geo: cyl(0.052, 0.052, 0.020, 0.40, 1.21, -0.13, Math.PI / 2, 0, 0, 8), color: C.chrome },
      { keepAtDistance:true,geo: cyl(0.052, 0.052, 0.020, -0.40, 1.21, -0.13, Math.PI / 2, 0, 0, 8), color: C.chrome },
      { geo: cylX(0.026, 0.026, 0.32, 0, R, FRONT_LOCAL_Z, 8), color: C.chrome },
    ];
    roundLamp(forkEntries, 0.86, 0.271, 0.098);
    motorcycleMirrors(forkEntries, 0.4, 1.21, -0.14, 0.048);
    const chrome = new Relief();
    for (const sign of [-1, 1]) {
      chrome.turn(
        sign,
        0.176 * sign,
        0.32,
        FRONT_LOCAL_Z,
        [
          [0.039, 0, 0x445360],
          [0.029, 0.009, 0xa7b2bd],
          [0, 0.013, 0x33404c],
        ],
        10,
      );
      for (let j = 0; j < 3; j++)
        chrome.strip(
          [
            [0.176 * sign, 0.667 + 0.023 * j, 0.047 - j * 0.01],
            [0.176 * sign, 0.702 + 0.023 * j, 0.115 - j * 0.01],
          ],
          [0, 0.01, -0.004],
          0x384757,
          sign,
        );
      chrome.strip(
        [
          [0.117 * sign, 0.742, 0.151],
          [0.096 * sign, 0.756, 0.237],
        ],
        [0, 0.007, 0],
        0xc4a468,
        3,
      );
    }
    forkEntries.push({ geo: chrome.geometry(), nearOnly: true });
    const forkGeo = mergeSolid(forkEntries, 'FatBoyFork');

    // The old cutouts were inside the solid disc. Eight recessed holes
    // and the centre lock now sit in front of its machined radius.
    const makeLakesterWheel = (width,name)=>{
      const sections = new Relief(),half=width/2;
      for(const side of [-1,1]){
        for(let i=0;i<8;i++){
          const a=Math.PI*i/4;
          const at=(r,t)=>[side*half*.891,r*Math.cos(a+t),r*Math.sin(a+t)];
          sections.face([at(.14,-.139),at(.171,-.131),at(.181,0),at(.17,.131),at(.141,.139),at(.133,0)],0x202932,side);
          sections.face([at(.14,-.138),at(.141,.138),at(.136,.139),at(.135,-.136)],0xbaafa0,side);
        }
        sections.turn(side,0,0,0,[[R*.604,half*.867,0xbfc6c9],[R*.583,half*.881,0x697784]],16);
      }
      return mergeSolid(
        [
          {
            geo: roadWheel(R, width, {
              bike: true,
              rotor: false,
              plate: true,
              compact: true,
              spokes: 0,
              center: 0.276,
              studs: 6,
              rim: C.machined,
              edge: 0xe6e7db,
              cap: 0x434851,
              inset: 0x79848f,
              dish: 0.738,
            }),
          },
          { geo: sections.geometry() },
        ],
        name,
      );
    };
    const frontWheelGeo = makeLakesterWheel(0.17, 'FatBoyFrontWheel');
    const rearWheelGeo = makeLakesterWheel(0.24, 'FatBoyRearWheel');

    const kickstandGeo = mergeSolid(
      [{ geo: cyl(0.015, 0.015, 0.38, 0, 0, 0, 0, 0, 0, 6), color: C.chrome }],
      'FatBoyKickstand'
    );

    // --- 5. 动态灯罩 ---
    const headLens = new THREE.CylinderGeometry(0.098, 0.098, 0.026, 14);
    headLens.rotateX(Math.PI / 2);
    headLens.translate(0, 0.86, 0.258);

    const lampsTpl = buildTwoBoneDynamicTemplate(
      [
        { rangeKey: 'head', boneIdx: 1, items: [{ geo: headLens }] },
        { rangeKey: 'tail', boneIdx: 0, items: [{ geo: cyl(0.042, 0.042, 0.036, 0,.554,-1.151,Math.PI/2-.18, 0, 0, 10) }] },
        {
          rangeKey: 'hazardRear',
          boneIdx: 0,
          items: [
            { geo: cyl(0.024, 0.024, 0.048, 0.18, 0.60, -0.96, Math.PI / 2, 0, 0, 8) },
            { geo: cyl(0.024, 0.024, 0.048, -0.18, 0.60, -0.96, Math.PI / 2, 0, 0, 8) },
          ],
        },
        {
          rangeKey: 'hazardFront',
          boneIdx: 1,
          items: [
            { geo: cyl(0.024, 0.024, 0.048, 0.20, 0.84, 0.14, Math.PI / 2, 0, 0, 8) },
            { geo: cyl(0.024, 0.024, 0.048, -0.20, 0.84, 0.14, Math.PI / 2, 0, 0, 8) },
          ],
        },
      ],
      'FatBoyLamps',
      FORK_Z
    );

    const fxGlowTpl = buildTwoBoneDynamicTemplate(
      [
        { rangeKey: 'headBeam', boneIdx: 1, items: [{ geo: makeBeamCone(0, 0.86, 0.275, 5.8, 0.88, 0.09) }] },
        { rangeKey: 'headGlow', boneIdx: 1, items: [{ geo: makeHalo(0, 0.86, 0.278, 0.155, false) }] },
        {
          rangeKey: 'hazardGlowRear',
          boneIdx: 0,
          items: [{ geo: makeHalo(0.18, 0.60, -1.00, 0.11, true) }, { geo: makeHalo(-0.18, 0.60, -1.00, 0.11, true) }],
        },
        {
          rangeKey: 'hazardGlowFront',
          boneIdx: 1,
          items: [{ geo: makeHalo(0.20, 0.84, 0.18, 0.11, false) }, { geo: makeHalo(-0.20, 0.84, 0.18, 0.11, false) }],
        },
      ],
      'FatBoyFxGlow',
      FORK_Z
    );

    return {
      bodyGeo,
      forkGeo,
      frontWheelGeo,
      rearWheelGeo,
      kickstandGeo,
      lampsTpl,
      fxGlowTpl,
      rearZ: REAR_Z,
      forkZ: FORK_Z,
      frontLocalZ: FRONT_LOCAL_Z,
      headLightPos: [0, 0.86, 0.28],
      kickstandPos: [0.22, 0.19, -0.12],
      kickstandRot: [0.30, 0, -0.45],
      pillionZ: -0.62,
      shadowDims: [0.54, 1.12],
      headColorOn: 0xfff5d8,
      beamColor: 0xfff1cc,
    };
  });
}

// ============================================================================
// 2. 川崎 Ninja H2（机械增压仿赛 · 极锐利流线鲨鱼鼻 + 瘦长上扬尾翼 + 绿色编织架）
// ============================================================================
function getNinjaH2Prototype() {
  return getOrCreateCached(PROTO_CACHE, 'ninjah2_v2', () => {
    const D = PERFORMANCE_MOTO_DIMS.ninjah2;
    const R = D.wheelR; // 0.31
    const FORK_Z = 0.58;
    const REAR_Z = -0.72;
    const FRONT_LOCAL_Z = 0.15; // 0.58 + 0.15 = +0.73 -> wheelBase = 1.45

    const C = {
      mirrorBlack: 0x181c24,
      carbon: 0x252b36,
      lime: 0x55d936,
      titanium: 0xc8d1dc,
      darkSteel: 0x343b48,
      windscreen: 0x0e131c,
      goldFork: 0xcba246,
      seat: 0x14161b,
      tire: 0x15171b,
      rotor: 0x9aa4b0,
    };

    // 1) 极锐利鲨鱼鼻前整流罩 + 侧包围 + 尖底导流肚兜（精准避让前胎拱口，零穿模！）
    const fairingShape = new THREE.Shape();
    fairingShape.moveTo(0.95, 0.78); // 锐利前鼻尖
    fairingShape.quadraticCurveTo(0.76, 0.96, 0.54, 0.96); // 前风挡下沿弧线
    fairingShape.lineTo(0.42, 0.80); // 内收至绿编织车架前缘
    fairingShape.quadraticCurveTo(0.32, 0.62, 0.16, 0.44); // 侧整流罩锋利切线
    fairingShape.lineTo(-0.24, 0.24); // 延伸至后摇臂下方尖肚兜
    fairingShape.quadraticCurveTo(0.08, 0.18, 0.36, 0.23); // 底部低风阻平腹线（完全位于前轮后方）
    fairingShape.quadraticCurveTo(0.42, 0.52, 0.56, 0.68); // 紧贴前轮后方的流线轮拱切线
    fairingShape.quadraticCurveTo(0.76, 0.70, 0.95, 0.78); // 鲨鱼下颌俯冲鼻尖
    fairingShape.closePath();

    // 2) 深熏黑双气泡竞速风挡（流线弧面）
    const screenShape = new THREE.Shape();
    screenShape.moveTo(0.84, 0.87);
    screenShape.quadraticCurveTo(0.68, 1.07, 0.44, 1.13);
    screenShape.lineTo(0.42, 1.06);
    screenShape.quadraticCurveTo(0.62, 1.00, 0.76, 0.84);
    screenShape.closePath();

    // 3) 雕塑感隆起仿赛油箱（前高隆起、后陡降进入深度趴油箱骑姿凹槽）
    const tankShape = new THREE.Shape();
    tankShape.moveTo(-0.10, 0.77);
    tankShape.quadraticCurveTo(0.06, 0.98, 0.28, 0.99);
    tankShape.quadraticCurveTo(0.46, 0.98, 0.50, 0.88);
    tankShape.quadraticCurveTo(0.30, 0.78, -0.06, 0.73);
    tankShape.closePath();

    // 4) 极瘦锐利上扬无缝战斗尾翼（与副车架一体衔接，彻底消灭悬浮方砖！）
    const tailShape = new THREE.Shape();
    tailShape.moveTo(-0.08, 0.75);
    tailShape.quadraticCurveTo(-0.24, 0.76, -0.44, 0.84); // 骑手座垫后腰托
    tailShape.quadraticCurveTo(-0.74, 0.96, -1.02, 1.04); // 锋利上扬尾尖
    tailShape.lineTo(-0.98, 0.96);
    tailShape.quadraticCurveTo(-0.68, 0.84, -0.36, 0.72); // 镂空瘦腹下缘
    tailShape.lineTo(-0.12, 0.64);
    tailShape.closePath();

    // 5) 纤薄贴身赛车坐垫（seatY = 0.80）
    const seatShape = new THREE.Shape();
    seatShape.moveTo(-0.46, 0.82);
    seatShape.quadraticCurveTo(-0.26, 0.77, -0.08, 0.80);
    seatShape.lineTo(-0.10, 0.75);
    seatShape.quadraticCurveTo(-0.28, 0.73, -0.46, 0.78);
    seatShape.closePath();

    const bodyEntries = [
      // 流线主车头与侧导流罩（顶部微微收窄，营造真正仿赛雕塑腰身）
      {
        geo: extrudeSideProfile(fairingShape, 0.42, {
          bevelSize: 0.032,
          bevelThickness: 0.045,
          bevelSegments: 1,
          curveSegments: 5,
          taperTopX: 0.78,
        }),
        color: C.mirrorBlack,
      },
      // 碳纤尖底导流肚兜装饰条 + 侧翼川崎绿流线拉花
      {
        geo: curvedTube([[0.20, 0.74, 0.62], [0.22, 0.60, 0.36], [0.19, 0.38, 0.14]], 0.013, 3, 5),
        color: C.lime,
      },
      {
        geo: curvedTube([[-0.20, 0.74, 0.62], [-0.22, 0.60, 0.36], [-0.19, 0.38, 0.14]], 0.013, 3, 5),
        color: C.lime,
      },
      // 深熏黑双气泡竞速风挡
      {
        geo: extrudeSideProfile(screenShape, 0.28, {
          bevelSize: 0.018,
          bevelThickness: 0.025,
          bevelSegments: 1,
          curveSegments: 5,
          taperTopX: 0.68,
        }),
        color: C.windscreen,
      },
      // 标志性川崎 H2 前整流罩双侧碳纤+亮绿空气动力学定风翼（Twin Aero Winglets）
      { geo: sbox(0.16, 0.018, 0.18, 0.26, 0.82, 0.68, 0.16, -0.26, 0.20), color: C.carbon },
      { geo: sbox(0.16, 0.018, 0.18, -0.26, 0.82, 0.68, 0.16, 0.26, -0.20), color: C.carbon },
      { geo: sbox(0.018, 0.036, 0.16, 0.335, 0.84, 0.68, 0.12, -0.22, 0), color: C.lime },
      { geo: sbox(0.018, 0.036, 0.16, -0.335, 0.84, 0.68, 0.12, 0.22, 0), color: C.lime },

      // 雕塑感仿赛油箱 + 顶部绿线
      {
        geo: extrudeSideProfile(tankShape, 0.36, {
          bevelSize: 0.045,
          bevelThickness: 0.055,
          bevelSegments: 1,
          curveSegments: 5,
          taperTopX: 0.64,
        }),
        color: C.mirrorBlack,
      },
      { geo: curvedTube([[0, 0.99, 0.42], [0, 1.005, 0.22], [0, 0.93, 0.02]], 0.012, 3, 5), color: C.lime },

      // 纤薄赛车坐垫 + 极锐利上扬瘦尾翼（彻底无方砖！）
      {
        geo: extrudeSideProfile(seatShape, 0.25, {
          bevelSize: 0.015,
          bevelThickness: 0.02,
          bevelSegments: 1,
          curveSegments: 5,
        }),
        color: C.seat,
      },
      {
        geo: extrudeSideProfile(tailShape, 0.24, {
          bevelSize: 0.022,
          bevelThickness: 0.032,
          bevelSegments: 1,
          curveSegments: 5,
          taperTopX: 0.55,
        }),
        color: C.mirrorBlack,
      },
      // 尾翼两侧川崎绿流线边条
      { geo: curvedTube([[0.125, 0.80, -0.34], [0.105, 0.92, -0.68], [0.065, 1.02, -0.98]], 0.011, 3, 5), color: C.lime },
      { geo: curvedTube([[-0.125, 0.80, -0.34], [-0.105, 0.92, -0.68], [-0.065, 1.02, -0.98]], 0.011, 3, 5), color: C.lime },

      // 标志性川崎亮绿（#55d936）外露钢管编织车架（Tubular Trellis Frame）
      ...[-1, 1].flatMap((sx) => [
        { keepAtDistance:true,geo: curvedTube([[sx * 0.19, 0.84, 0.42], [sx * 0.20, 0.77, 0.06], [sx * 0.17, 0.68, -0.28]], 0.018, 3, 5), color: C.lime },
        { keepAtDistance:true,geo: curvedTube([[sx * 0.19, 0.71, 0.36], [sx * 0.19, 0.61, 0.04], [sx * 0.16, 0.54, -0.26]], 0.016, 3, 5), color: C.lime },
        { keepAtDistance:true,geo: tubeBetween([sx * 0.195, 0.82, 0.32], [sx * 0.19, 0.62, 0.08], 0.014, 0.014, 5), color: C.lime },
        { keepAtDistance:true,geo: tubeBetween([sx * 0.19, 0.62, 0.08], [sx * 0.185, 0.75, -0.08], 0.014, 0.014, 5), color: C.lime },
        { keepAtDistance:true,geo: tubeBetween([sx * 0.185, 0.75, -0.08], [sx * 0.165, 0.56, -0.25], 0.014, 0.014, 5), color: C.lime },
        // 副车架撑杆无缝托住上扬尾翼
        { geo: tubeBetween([sx * 0.15, 0.66, -0.26], [sx * 0.10, 0.86, -0.66], 0.014, 0.014, 5), color: C.darkSteel },
      ]),

      // 机械增压发动机芯 + 涡轮蜗壳 + 单摇臂后悬架 + 绿簧后减震
      { geo: cylX(0.12, 0.11, 0.30, 0, 0.46, 0.05, 8), color: C.darkSteel },
      { geo: cylX(0.062, 0.055, 0.14, 0.14, 0.55, -0.02, 8), color: C.darkSteel },
      { geo: curvedTube([[0.13, 0.44, -0.22], [0.15, 0.39, -0.48], [0.14, R, REAR_Z]], 0.036, 4, 6), color: C.darkSteel },
      {geo:tubeBetween([0,.659,-.247],[0,.373,-.455],.036,.028,7),color:0x9aabac},
      {geo:cylX(.044,.044,.272,0,.381,-.451,10),color:0x3a4652},
      {geo:tubeBetween([-.121,.444,-.167],[-.073,.381,-.452],.03,.028,6),color:C.darkSteel},
      {geo:tubeBetween([-.12,.438,-.17],[.114,.438,-.17],.046,.043,6),color:C.darkSteel},
      ...[-1,1].flatMap(sign=>[
        {geo:tubeBetween([sign*.16,.54,-.26],[sign*.115,.439,-.174],.021,.019,6),color:C.lime},
        {geo:tubeBetween([sign*.167,.677,-.274],[sign*.161,.54,-.258],.017,.017,5),color:C.lime},
        {geo:tubeBetween([sign*.16,.54,-.26],[sign*.074,.381,-.447],.021,.022,6),color:C.darkSteel}
      ]),
      // 后贴胎短泥瓦
      { geo: buildCurvedFender(0, R, REAR_Z, R + 0.025, 0.21, 0.018, -0.10, 1.05, 7, 0.008), color: C.carbon },

      // 标志性右侧（-X）流线弯曲排气管 + Lathe 锥形钛合金上扬巨炮（Megaphone Exhaust）
      {
        geo: curvedTube([[-0.11, 0.34, 0.20], [-0.18, 0.31, -0.10], [-0.21, 0.36, -0.34]], 0.026, 5, 6),
        color: C.titanium,
      },
      {
        geo: latheAlongZ(
          [[0.028, 0.26], [0.048, 0.10], [0.064, -0.18], [0.058, -0.28], [0.042, -0.28]],
          9,
          -0.22,
          0.48,
          -0.58,
          0.40,
          0
        ),
        color: C.titanium,
      },
      { geo: cyl(0.044, 0.044, 0.04, -0.22, 0.59, -0.84, Math.PI / 2 - 0.40, 0, 0, 8), color: C.carbon },

      // 后移战斗脚踏（footZ = -0.44，完美匹配趴油箱深倾竞速姿态！）
      { geo: tubeBetween([0.16, 0.48, -0.26], [0.22, 0.40, -0.44], 0.014, 0.014, 5), color: C.darkSteel },
      { geo: tubeBetween([-0.16, 0.48, -0.26], [-0.22, 0.40, -0.44], 0.014, 0.014, 5), color: C.darkSteel },
      { geo: cylX(0.014, 0.014, 0.09, 0.24, 0.40, -0.44, 6), color: C.titanium },
      { geo: cylX(0.014, 0.014, 0.09, -0.24, 0.40, -0.44, 6), color: C.titanium },

      // 整流罩一体式破风后视镜
      { keepAtDistance:true,geo: curvedTube([[0.16, 0.94, 0.66], [0.26, 1.02, 0.67], [0.34, 1.05, 0.65]], 0.010, 3, 5), color: C.mirrorBlack },
      { keepAtDistance:true,geo: curvedTube([[-0.16, 0.94, 0.66], [-0.26, 1.02, 0.67], [-0.34, 1.05, 0.65]], 0.010, 3, 5), color: C.mirrorBlack },
      { keepAtDistance:true,geo: sbox(0.10, 0.040, 0.032, 0.35, 1.06, 0.65, 0, -0.22, 0), color: C.mirrorBlack },
      { keepAtDistance:true,geo: sbox(0.10, 0.040, 0.032, -0.35, 1.06, 0.65, 0, 0.22, 0), color: C.mirrorBlack },
    ];
    // Compact engine behind the trellis, two cast covers and a layered
    // fairing. The 2–8 mm edge offsets keep the inserts off the bevels.
    const fair = new Relief();
    bodyEntries.push(
      { geo: sbox(.286,.201,.336,0,.574,.08,-.25), color:0x3b414a },
      { geo: sbox(.253,.189,.19,0,.611,-.106,.22), color:0x20232c },
      { geo: cylX(.085,.079,.33,0,.399,-.106,10), color:0x25282e },
      { geo: cylX(.056,.057,.283,0,.322,-.72,10), color:0x5a6170 }
    );
    for(const side of [-1,1]) {
      fair.turn(side,side*.15,.458,.05,[[.117,.002,0x252931],[.095,.018,0x737985],[.079,.019,0x3b4252],[.062,.023,0x565e66],[0,.026,0x373c44]],12);
      fair.turn(side,side*.167,.399,-.106,[[.069,0,0x494b51],[.055,.009,0x827459],[0,.015,0x504739]],10);
      fair.turn(side,side*.141,.31,-.72,[[.052,0,0x25282d],[.038,.006,0xaab2b7],[.026,.01,0x56606a],[0,.011,0x262a32]],8);
      for(let j=0;j<5;j++){
        const a=j*2*Math.PI/5;
        fair.turn(side,side*.171,.458+.081*Math.sin(a),.05+.081*Math.cos(a),[[.008,0,0xadac99],[0,.003,0x67665a]],5);
      }
      const sideFace=(poly,color,gains)=>fair.face(poly.map(([x,y,z])=>[x*side,y,z]),color,side,gains);
      // Dark green-black tank facets, smoked screen surround and air scoops.
      sideFace([[.215,.82,.433],[.214,.92,.344],[.212,.947,.214],[.222,.88,.086],[.222,.82,.01]],0x38434b,[.7,1.3,1.35,.64,.45]);
      sideFace([[.226,.839,.413],[.224,.865,.4],[.224,.89,.238],[.225,.852,.092]],0x7e948f,[.6,1,.8,.35]);
      sideFace([[.237,.929,.51],[.259,.866,.741],[.255,.781,.94],[.249,.725,.62],[.248,.738,.4]],0x3b4657,[1.26,.81,.6,.53,.42]);
      sideFace([[.258,.769,.936],[.262,.726,.615],[.251,.752,.407],[.247,.813,.492]],0x13171c);
      sideFace([[.261,.751,.92],[.261,.74,.833],[.263,.787,.612]],0x8e9caa);
      sideFace([[.248,.707,.584],[.264,.72,.422],[.267,.508,.306],[.245,.39,.185]],0x384859,[.92,1.4,.64,.43]);
      sideFace([[.269,.668,.443],[.27,.698,.453],[.267,.55,.339]],0x9fa9a9);
      sideFace([[.258,.456,.398],[.263,.381,.311],[.269,.227,.341],[.255,.265,-.119]],0x38404b,[1.31,1,.46,.51]);
      sideFace([[.268,.274,.327],[.268,.291,.292],[.263,.275,-.082]],0x71c73a);
      sideFace([[.134,.809,-.412],[.123,.952,-.798],[.107,.969,-.973],[.123,.869,-.728]],0x515e6b,[.47,1.15,.64,.45]);
      for(let j=0;j<3;j++) {
        const y=.545+j*.029;
        fair.strip([[side*.165,y,.196],[side*.165,y-.023,.084]],[0,.01,0],0x77828a,side);
      }
      fair.bezel(side*.351,1.06,.628,.081,.028,.006,0x98aeba,-1);
    }
    fair.turn(2,0,1.027,.272,[[.069,0,0x202329],[.055,.009,0xa3acb0],[.041,.01,0x393e45],[0,.011,0x727882]],10);
    fair.turn(3,0,.795,.986,[[.042,0,0x191d26],[.033,.005,0xaebbc5],[.029,.006,0x445464],[0,.012,0xb7d3e5]],10);
    // The headlamp stays proud of the nose even while the animated LEDs are dimmed.
    fair.turn(1,.213,.55,-.02,[[.055,0,0x232832],[.047,.004,0x939ca3],[.039,.007,0x232631],[0,.008,0x575f69]],10);
    for (const side of [-1,1]) {
      const v=(x,y,z)=>[side*x,y,z];
      fair.face([v(.237,.929,.51),v(.259,.866,.741),v(.115,.947,.738),v(.111,.988,.501)],0x4a5768,2,[.35,.52,.88,1]);
      fair.face([v(.259,.866,.741),v(.255,.781,.94),v(.145,.811,.94),v(.115,.947,.738)],0x26313c,2,[.8,.72,1.32,1]);
      fair.face([v(.019,.838,.959),v(.176,.894,.867),v(.204,.866,.857),v(.063,.8,.967)],0x0d141b,3);
      fair.face([v(.042,.846,.953),v(.171,.885,.879),v(.192,.871,.887),v(.089,.84,.961)],0xbcd9da,3);
      fair.face([v(.021,.845,.953),v(.041,.86,.946),v(.12,.898,.851),v(.14,.927,.788)],0x4e626e,3);
      fair.face([v(.116,.98,.747),v(.067,1.096,.527),v(.077,1.103,.523),v(.126,.976,.743)],0x718091,2);
      fair.face([v(.111,.91,-.78),v(.119,.892,-.747),v(.106,.958,-.988),v(.083,.984,-1.021)],0x691e23,side);
    }
    for(const side of [-1,1]){
      for(let i=0;i<5;i++)fair.strip([[side*.037,.455+.032*i,-.424+.023*i],[side*.037,.433+.032*i,-.379+.023*i]],[0,.014,0],0x8ac942,side);
    }
    fair.bezel(0,.985,-1.039,.213,.062,.019,0x241f29,-1);
    fair.bezel(0,1.007,-1.056,.119,.009,.003,0xf67268,-1);
    fair.turn(-3,-.22,.588,-.84,[[.058,0,0x677887],[.049,.007,0xc9c6ae],[.042,.009,0x282934],[0,.007,0x090916]],12);
    for(const side of [-1,1]){
      const p=(x,y,z)=>[x*side,y,z];
      fair.strip([p(.118,.81,-.375),p(.119,.779,-.229),p(.123,.767,-.031)],[0,.009,0],0x8198a4,side);
      fair.face([p(.04,.953,-.991),p(.121,.89,-.765),p(.041,.852,-.698)],0x151c29,-2);
      fair.strip([p(.147,.32,-.725),p(.179,.433,-.279)],[0,.013,0],0x6c8083,side);
    }
    bodyEntries.push({geo:fair.geometry(),nearOnly:true});
    bodyEntries.push({geo:tubeBetween([0,.945,-.918],[0,.785,-1.044],.019,.02,6),color:C.darkSteel});
    bikePlate(bodyEntries,'ninjah2',.786,-1.059,.348);
    bikeGauge(bodyEntries,2,0,.945,.543,.048,.761);
    bodyEntries.push({geo:sbox(.147,.109,.028,0,.937,.559,.76),color:0x273340});
    const bodyGeo = mergeSolid(bodyEntries, 'NinjaH2Body');

    // --- 2. 前叉（粗壮金色倒置 USD 前叉 + 贴胎弧形碳纤前挡泥板 + 低矮分体 Clip-on 手把） ---
    const forkEntries = [
      { geo: tubeBetween([0.095, 0.84, -0.05], [0.095, 0.52, 0.07], 0.028, 0.026, 7), color: C.goldFork },
      { geo: tubeBetween([-0.095, 0.84, -0.05], [-0.095, 0.52, 0.07], 0.028, 0.026, 7), color: C.goldFork },
      { geo: tubeBetween([0.095, 0.54, 0.06], [0.095, R, FRONT_LOCAL_Z], 0.022, 0.022, 7), color: C.darkSteel },
      { geo: tubeBetween([-0.095, 0.54, 0.06], [-0.095, R, FRONT_LOCAL_Z], 0.022, 0.022, 7), color: C.darkSteel },
      // 上联板与低矮下倾分离手把（handY = 0.84, lean.z = 0.58 - 0.14 = 0.44）
      { geo: sbox(0.22, 0.028, 0.08, 0, 0.85, -0.06), color: C.carbon },
      { geo: tubeBetween([0.10, 0.85, -0.06], [0.32, 0.83, -0.15], 0.016, 0.016, 6), color: C.darkSteel },
      { geo: tubeBetween([-0.10, 0.85, -0.06], [-0.32, 0.83, -0.15], 0.016, 0.016, 6), color: C.darkSteel },
      { geo: tubeBetween([0.21, 0.84, -0.105], [0.33, 0.828, -0.155], 0.021, 0.021, 6), color: C.seat },
      { geo: tubeBetween([-0.21, 0.84, -0.105], [-0.33, 0.828, -0.155], 0.021, 0.021, 6), color: C.seat },
      // 贴胎弧形碳纤维前挡泥板
      { geo: buildCurvedFender(0, R, FRONT_LOCAL_Z, R + 0.022, 0.16, 0.018, -0.68, 0.72, 8, 0.008), color: C.carbon },
      // 径向金色刹车卡钳
      { geo: sbox(0.044, 0.085, 0.068, 0.09, R + 0.04, FRONT_LOCAL_Z - 0.09), color: C.goldFork },
      { geo: sbox(0.044, 0.085, 0.068, -0.09, R + 0.04, FRONT_LOCAL_Z - 0.09), color: C.goldFork },
    ];
    const clamps = new Relief();
    for (const s of [-1, 1]) {
      clamps.turn(
        s,
        s * 0.115,
        R,
        FRONT_LOCAL_Z,
        [
          [0.032, 0, 0x303741],
          [0.024, 0.009, 0xb6bec0],
          [0, 0.009, 0x474f56],
        ],
        8,
      );
      forkEntries.push({
        geo: tubeBetween([s * 0.095, 0.535, 0.063], [s * 0.095, 0.323, 0.144], 0.017, 0.016, 6),
        color: 0xc4c8c8,
      });
      forkEntries.push({
        geo: tubeBetween([s * 0.095, 0.328, 0.14], [s * 0.09, 0.388, 0.064], 0.027, 0.023, 6),
        color: 0x303740,
      });
      forkEntries.push({
        geo: tubeBetween([s * 0.095, 0.61, 0.036], [s * 0.095, 0.591, 0.044], 0.031, 0.031, 7),
        color: 0x252934,
      });
    }
    forkEntries.push({ geo: clamps.geometry() });
    const forkGeo = mergeSolid(forkEntries, 'NinjaH2Fork');

    // The brake bell sits between the fork legs. The rotor is annular so
    // daylight is visible behind the five split spokes even at street scale.
    const h2Wheel = (width, name) => {
      const geo = roadWheel(R, width, {
        bike: true, spokes: 5, split: true, twist: 0.06, spoke: 0.088, center: 0.18,
        dish: 0.79, rim: 0x586271, edge: 0xaeb9bd, pinstripe: 0x78d735, cap: 0x9099a3,
      });
      geo.name = name;
      return geo;
    };
    const frontWheelGeo = h2Wheel(0.132, 'NinjaH2FrontWheel');
    const rearWheelGeo = h2Wheel(0.206, 'NinjaH2RearWheel');

    const kickstandGeo = mergeSolid(
      [{ geo: cyl(0.012, 0.012, 0.36, 0, 0, 0, 0, 0, 0, 6), color: C.darkSteel }],
      'NinjaH2Kickstand'
    );

    // --- 5. 动态灯罩（锐利分体鹰眼 LED 头灯 + 上扬细尾灯） ---
    const lampsTpl = buildTwoBoneDynamicTemplate(
      [
        {
          rangeKey: 'head',
          boneIdx: 0,
          items: [
            { geo: cyl(.021,.021,.028,0,.795,.988,Math.PI/2,0,0,10) },
            { geo: sbox(.112,.009,.012,.115,.868,.919,.22,.53,.24) },
            { geo: sbox(.112,.009,.012,-.115,.868,.919,.22,-.53,-.24) },
          ],
        },
        {
          rangeKey: 'tail',
          boneIdx: 0,
          items: [
            { geo: sbox(.098,.025,.029,.047,1.002,-1.037,-.34,.128,.192) },
            { geo: sbox(.098,.025,.029,-.047,1.002,-1.037,-.34,-.128,-.192) },
            { geo: sbox(.073,.012,.019,0,.976,-1.036,-.34,0,0) },
          ],
        },
        {
          rangeKey: 'hazardRear',
          boneIdx: 0,
          items: [
            { geo: sbox(0.042, 0.022, 0.028, 0.10, 0.92, -0.94) },
            { geo: sbox(0.042, 0.022, 0.028, -0.10, 0.92, -0.94) },
          ],
        },
        {
          rangeKey: 'hazardFront',
          boneIdx: 0,
          items: [
            { geo: sbox(0.052, 0.018, 0.024, 0.35, 1.06, 0.67) },
            { geo: sbox(0.052, 0.018, 0.024, -0.35, 1.06, 0.67) },
          ],
        },
      ],
      'NinjaH2Lamps',
      FORK_Z
    );

    const fxGlowTpl = buildTwoBoneDynamicTemplate(
      [
        { rangeKey: 'headBeam', boneIdx: 0, items: [{ geo: makeBeamCone(0, 0.80, 0.98, 6.2, 0.78, 0.08) }] },
        { rangeKey: 'headGlow', boneIdx: 0, items: [{ geo: makeHalo(0, 0.80, 0.99, 0.14, false) }] },
        {
          rangeKey: 'hazardGlowRear',
          boneIdx: 0,
          items: [{ geo: makeHalo(0.10, 0.92, -0.97, 0.095, true) }, { geo: makeHalo(-0.10, 0.92, -0.97, 0.095, true) }],
        },
        {
          rangeKey: 'hazardGlowFront',
          boneIdx: 0,
          items: [{ geo: makeHalo(0.35, 1.06, 0.70, 0.095, false) }, { geo: makeHalo(-0.35, 1.06, 0.70, 0.095, false) }],
        },
      ],
      'NinjaH2FxGlow',
      FORK_Z
    );

    return {
      bodyGeo,
      forkGeo,
      frontWheelGeo,
      rearWheelGeo,
      kickstandGeo,
      lampsTpl,
      fxGlowTpl,
      rearZ: REAR_Z,
      forkZ: FORK_Z,
      frontLocalZ: FRONT_LOCAL_Z,
      headLightPos: [0, 0.80, 0.40],
      kickstandPos: [0.18, 0.18, -0.14],
      kickstandRot: [0.32, 0, -0.46],
      pillionZ: -0.66,
      shadowDims: [0.46, 1.04],
      headColorOn: 0xeef8ff,
      beamColor: 0xe8f6ff,
    };
  });
}

// ============================================================================
// 3. 龙城赤影 · 赛博重机（致敬《阿基拉》流线子弹胶囊红摩托）
// ============================================================================
function getKanedaPrototype() {
  return getOrCreateCached(PROTO_CACHE, 'kaneda_v2', () => {
    const D = PERFORMANCE_MOTO_DIMS.kaneda;
    const R = D.wheelR; // 0.33
    const FORK_Z = 0.58;
    const REAR_Z = -0.88;
    const FRONT_LOCAL_Z = 0.32; // 0.58 + 0.32 = +0.90 -> wheelBase = 1.78

    const C = {
      red: 0xe22424,
      deepRed: 0xb01818,
      graphite: 0x1c202a,
      silver: 0xd0d8e4,
      seat: 0x151820,
      tire: 0x13151a,
      white: 0xf6f8fc,
      yellow: 0xffd52e,
      canopy: 0x0f1520,
    };

    // 1) 阿基拉金田摩托标志性一体连续流线子弹胶囊侧影（精准拱越后巨胎，完整露出霓虹青后轮环！）
    const capsuleShape = new THREE.Shape();
    capsuleShape.moveTo(-1.18, 0.56); // 圆润涡轮车尾后缘（高于后轮轴，露出完整后巨胎）
    capsuleShape.quadraticCurveTo(-1.14, 0.82, -0.82, 0.86); // 饱满后轮弧驼峰
    capsuleShape.quadraticCurveTo(-0.62, 0.86, -0.48, 0.62); // 顺滑切入半躺靠背
    capsuleShape.quadraticCurveTo(-0.34, 0.46, -0.08, 0.47); // 超低深凹座舱底
    capsuleShape.quadraticCurveTo(0.16, 0.50, 0.34, 0.82); // 仰起至赛博仪表舱桥
    capsuleShape.quadraticCurveTo(0.46, 0.90, 0.60, 0.84); // 仪表顶拱
    capsuleShape.quadraticCurveTo(0.66, 0.62, 0.58, 0.24); // 前脚舱流畅回弧（避让前轮）
    capsuleShape.quadraticCurveTo(0.08, 0.14, -0.46, 0.19); // 低趴气动平底（止于后胎前方）
    capsuleShape.quadraticCurveTo(-0.56, 0.69, -0.88, 0.70); // 优雅拱越 24 段后巨胎顶部（零穿模、全露光圈！）
    capsuleShape.quadraticCurveTo(-1.12, 0.69, -1.18, 0.56);
    capsuleShape.closePath();

    // 2) 左右圆滑低风阻气动侧翼囊（止于后轮前方 z = -0.50，完整承托「LZ-01 龙城赤影」拉花且绝不遮挡后轮光环）
    const podShape = new THREE.Shape();
    podShape.moveTo(-0.50, 0.38);
    podShape.quadraticCurveTo(-0.24, 0.62, 0.14, 0.60);
    podShape.quadraticCurveTo(0.50, 0.56, 0.58, 0.34);
    podShape.quadraticCurveTo(0.32, 0.16, -0.22, 0.17);
    podShape.quadraticCurveTo(-0.46, 0.19, -0.50, 0.38);
    podShape.closePath();

    // 3) 半躺赛车桶椅轮廓（seatY = 0.56，高靠背贴合后倾骑姿）
    const bucketSeatShape = new THREE.Shape();
    bucketSeatShape.moveTo(-0.64, 0.84);
    bucketSeatShape.quadraticCurveTo(-0.50, 0.64, -0.40, 0.53);
    bucketSeatShape.quadraticCurveTo(-0.22, 0.49, -0.02, 0.55);
    bucketSeatShape.lineTo(-0.04, 0.48);
    bucketSeatShape.quadraticCurveTo(-0.26, 0.44, -0.46, 0.48);
    bucketSeatShape.quadraticCurveTo(-0.60, 0.60, -0.72, 0.82);
    bucketSeatShape.closePath();

    // 左右曲面侧板贴花（紧贴红色侧翼外缘）
    const makeSideDecalPlate = (sx) => {
      const g = new THREE.BoxGeometry(0.018, 0.25, 0.76);
      remapUvX(g, 0.01, DECAL_U_MAX - 0.01);
      g.rotateX(-0.05);
      g.translate(sx * 0.402, 0.39, 0.02);
      return g;
    };

    const bodyEntries = [
      // 一体连续流线胶囊主车体（炽红涂装 + 顶部优雅收窄）
      {
        geo: extrudeSideProfile(capsuleShape, 0.46, {
          bevelSize: 0.050,
          bevelThickness: 0.062,
          bevelSegments: 1,
          curveSegments: 7,
          taperTopX: 0.80,
        }),
        color: C.red,
      },
      // 左右水滴气动侧翼囊
      {
        geo: extrudeSideProfile(podShape, 0.16, {
          bevelSize: 0.028,
          bevelThickness: 0.034,
          bevelSegments: 1,
          curveSegments: 6,
          xCenter: 0.31,
        }),
        color: C.red,
      },
      {
        geo: extrudeSideProfile(podShape, 0.16, {
          bevelSize: 0.028,
          bevelThickness: 0.034,
          bevelSegments: 1,
          curveSegments: 6,
          xCenter: -0.31,
        }),
        color: C.red,
      },
      // 清晰「LZ-01 龙城赤影」赛博拉花侧板
      { geo: makeSideDecalPlate(1), color: 0xffffff, useDecalUv: true },
      { geo: makeSideDecalPlate(-1), color: 0xffffff, useDecalUv: true },

      // 后驼峰白色赛车中线饰条 + 侧散热进气深灰槽 + 后单摇臂
      { geo: curvedTube([[0, 0.90, -0.66], [0, 0.89, -0.88], [0, 0.79, -1.10]], 0.024, 6, 5), color: C.white },
      { geo: sbox(0.80, 0.08, 0.22, 0, 0.45, -0.32), color: C.graphite },
      { geo: sbox(0.815, 0.018, 0.19, 0, 0.48, -0.32), color: C.yellow },
      { geo: tubeBetween([0.16, 0.34, -0.44], [0.16, R, REAR_Z], 0.032, 0.028, 6), color: C.graphite },
      { geo: tubeBetween([-0.16, 0.34, -0.44], [-0.16, R, REAR_Z], 0.032, 0.028, 6), color: C.graphite },

      // 深低半躺式赛车桶椅（seatY = 0.56）+ 前脚踏凹井
      {
        geo: extrudeSideProfile(bucketSeatShape, 0.40, {
          bevelSize: 0.022,
          bevelThickness: 0.026,
          bevelSegments: 1,
          curveSegments: 6,
        }),
        color: C.seat,
      },
      { geo: sbox(0.14, 0.035, 0.30, 0.25, 0.21, 0.44), color: C.graphite },
      { geo: sbox(0.14, 0.035, 0.30, -0.25, 0.21, 0.44), color: C.graphite },
      // 驾驶舱中控暗灰底座（承托青色 HUD 发光仪表屏）
      { geo: sbox(0.38, 0.14, 0.28, 0, 0.76, 0.26, -0.45, 0, 0), color: C.graphite },

      // 尾部双圆锥赛博涡轮喷口（高置车尾两侧，完全避开后巨胎！）
      {
        geo: latheAlongZ(
          [[0.064, 0.14], [0.092, 0.04], [0.094, -0.14], [0.080, -0.20], [0.060, -0.18]],
          10,
          0.19,
          0.62,
          -1.06
        ),
        color: C.graphite,
      },
      {
        geo: latheAlongZ(
          [[0.064, 0.14], [0.092, 0.04], [0.094, -0.14], [0.080, -0.20], [0.060, -0.18]],
          10,
          -0.19,
          0.62,
          -1.06
        ),
        color: C.graphite,
      },
      { geo: cyl(0.086, 0.086, 0.038, 0.19, 0.62, -1.22, Math.PI / 2, 0, 0, 10), color: C.silver },
      { geo: cyl(0.086, 0.086, 0.038, -0.19, 0.62, -1.22, Math.PI / 2, 0, 0, 10), color: C.silver },
    ];
    const bodyHardware = new Relief();
    for (const sign of [-1, 1]) {
      const p = (x, y, z) => [x * sign, y, z];
      bodyHardware.turn(
        -3,
        0.19 * sign,
        0.62,
        -1.239,
        [
          [0.088, 0, 0x4b5265],
          [0.078, 0.005, 0x151a28],
          [0.055, 0.009, 0x182637],
          [0.041, 0.007, 0x303c4d],
          [0, 0.006, 0x141f28],
        ],
        14,
      );
      bodyHardware.turn(
        -3,
        0.19 * sign,
        0.62,
        -1.247,
        [
          [0.024, 0, 0x7aa6b7],
          [0.018, 0.004, 0x173a53],
          [0, 0.003, 0x32b9dc],
        ],
        10,
      );
      bodyHardware.face(
        [
          p(0.232, 0.735, -0.694),
          p(0.237, 0.728, -0.57),
          p(0.233, 0.815, -0.628),
          p(0.228, 0.886, -0.792),
          p(0.215, 0.806, -0.91),
        ],
        0x731b29,
        sign,
        [0.4, 0.57, 1.4, 1.46, 0.7],
      );
      for (let k = 0; k < 5; k++)
        bodyHardware.strip(
          [p(0.238, 0.773 + 0.015 * k, -0.69 - 0.024 * k), p(0.234, 0.803 + 0.01 * k, -0.774 - 0.024 * k)],
          [0, 0.008, -0.004],
          0x222736,
          sign,
        );
      bodyHardware.strip(
        [p(0.401, 0.541, 0.303), p(0.404, 0.562, 0.143), p(0.397, 0.552, -0.209), p(0.382, 0.518, -0.347)],
        [0, 0.016, 0],
        0xfe7569,
        sign,
      );
      bodyHardware.strip(
        [p(0.378, 0.226, 0.283), p(0.401, 0.204, -0.133), p(0.352, 0.256, -0.397)],
        [0, -0.025, 0],
        0x1e2831,
        sign,
      );
      bodyHardware.strip(
        [p(0.392, 0.239, 0.277), p(0.407, 0.216, -0.137), p(0.369, 0.261, -0.379)],
        [0, 0.009, 0],
        0x31bacc,
        sign,
      );
      bodyHardware.strip(
        [p(0.214, 0.678, -1.087), p(0.16, 0.698, -1.157), p(0.036, 0.702, -1.189)],
        [0, 0.012, 0],
        0xa72129,
        -3,
      );
      for (let j = 0; j < 3; j++)
        bodyHardware.bezel(sign * (0.105 + j * 0.041), 0.758, -1.183, 0.009, 0.045, 0.003, 0x3e1924, -1);
      bodyHardware.turn(
        sign,
        sign * 0.171,
        R,
        REAR_Z,
        [
          [0.062, 0, 0x272e3b],
          [0.051, 0.005, 0x95b5bd],
          [0.039, 0.007, 0x262835],
          [0, 0.008, 0x46596b],
        ],
        12,
      );
    }
    bodyHardware.bezel(0, 0.754, -1.163, 0.458, 0.069, 0.013, 0x501522, -1);
    bodyHardware.bezel(0, 0.693, -1.192, 0.195, 0.021, 0.007, 0xdad5c7, -1);
    bodyEntries.push({ geo: bodyHardware.geometry(), nearOnly: true });
    const bodyGeo = mergeSolid(bodyEntries, 'KanedaBody', true);

    // --- 2. 前叉（金田摩托标志性 40° 大前倾双全包弧形红叉护壳 + 流线鼻锥风挡 + 赛博双握把） ---
    // 单侧 40° 前倾弧形全包前叉刀刃轮廓（在 frontFork 局部坐标，前轴在 z = +0.32, y = 0.33）
    const forkBladeShape = new THREE.Shape();
    forkBladeShape.moveTo(-0.08, 0.82);
    forkBladeShape.quadraticCurveTo(0.14, 0.80, 0.34, 0.56);
    forkBladeShape.quadraticCurveTo(0.41, 0.42, 0.37, 0.29);
    forkBladeShape.quadraticCurveTo(0.29, 0.25, 0.23, 0.34);
    forkBladeShape.quadraticCurveTo(0.08, 0.56, -0.12, 0.74);
    forkBladeShape.closePath();

    // 流线俯冲红鼻锥 + 熏黑弧面风挡轮廓（底缘抬升至 0.71m，零穿模前泥瓦）
    const noseShape = new THREE.Shape();
    noseShape.moveTo(-0.14, 0.85);
    noseShape.quadraticCurveTo(0.12, 0.97, 0.38, 0.84);
    noseShape.quadraticCurveTo(0.50, 0.77, 0.48, 0.71);
    noseShape.quadraticCurveTo(0.24, 0.71, -0.06, 0.75);
    noseShape.closePath();

    const canopyShape = new THREE.Shape();
    canopyShape.moveTo(-0.18, 0.86);
    canopyShape.quadraticCurveTo(0.02, 1.03, 0.26, 0.94);
    canopyShape.lineTo(0.22, 0.86);
    canopyShape.quadraticCurveTo(0.00, 0.92, -0.16, 0.81);
    canopyShape.closePath();

    const forkEntries = [
      // 标志性 40° 前倾双弧形红色全包前叉护壳
      {
        geo: extrudeSideProfile(forkBladeShape, 0.10, {
          bevelSize: 0.020,
          bevelThickness: 0.024,
          bevelSegments: 1,
          curveSegments: 6,
          xCenter: 0.20,
        }),
        color: C.red,
      },
      {
        geo: extrudeSideProfile(forkBladeShape, 0.10, {
          bevelSize: 0.020,
          bevelThickness: 0.024,
          bevelSegments: 1,
          curveSegments: 6,
          xCenter: -0.20,
        }),
        color: C.red,
      },
      // 内侧金属液压伸缩避震管
      { geo: tubeBetween([0.14, 0.78, 0.00], [0.14, R, FRONT_LOCAL_Z], 0.026, 0.024, 6), color: C.silver },
      { geo: tubeBetween([-0.14, 0.78, 0.00], [-0.14, R, FRONT_LOCAL_Z], 0.026, 0.024, 6), color: C.silver },
      // 流线俯冲鼻锥 + 熏黑弧面风挡 + 贴胎弧形前泥瓦
      {
        geo: extrudeSideProfile(noseShape, 0.42, {
          bevelSize: 0.032,
          bevelThickness: 0.042,
          bevelSegments: 1,
          curveSegments: 6,
          taperTopX: 0.72,
        }),
        color: C.red,
      },
      {
        geo: extrudeSideProfile(canopyShape, 0.34, {
          bevelSize: 0.018,
          bevelThickness: 0.024,
          bevelSegments: 1,
          curveSegments: 6,
          taperTopX: 0.68,
        }),
        color: C.canopy,
      },
      { geo: curvedTube([[0, 0.91, 0.06], [0, 0.88, 0.24], [0, 0.79, 0.42]], 0.020, 5, 5), color: C.white },
      { geo: buildCurvedFender(0, R, FRONT_LOCAL_Z, R + 0.026, 0.26, 0.022, -0.45, 0.85, 8, 0.010), color: C.deepRed },
      // 后掠赛博双握把（lean.z = 0.58 - 0.24 = 0.34, y = 0.84）
      { geo: curvedTube([[0.15, 0.84, -0.06], [0.26, 0.845, -0.16], [0.36, 0.84, -0.25]], 0.020, 6, 5), color: C.graphite },
      { geo: curvedTube([[-0.15, 0.84, -0.06], [-0.26, 0.845, -0.16], [-0.36, 0.84, -0.25]], 0.020, 6, 5), color: C.graphite },
      { geo: tubeBetween([0.27, 0.844, -0.17], [0.37, 0.84, -0.26], 0.025, 0.025, 6), color: C.seat },
      { geo: tubeBetween([-0.27, 0.844, -0.17], [-0.37, 0.84, -0.26], 0.025, 0.025, 6), color: C.seat },
      // 前轮轴赛博端盖
      { geo: cylX(0.056, 0.056, 0.44, 0, R, FRONT_LOCAL_Z, 8), color: C.graphite },
    ];
    const nose = new Relief();
    forkEntries.push({ geo: sbox(0.314, 0.061, 0.053, 0, 0.76, 0.498, 0.079), color: 0x881722 });
    nose.bezel(0, 0.762, 0.514, 0.342, 0.077, 0.022, 0x211523);
    nose.bezel(0, 0.766, 0.516, 0.311, 0.047, 0.018, 0x202536);
    nose.bezel(0, 0.729, 0.518, 0.182, 0.008, 0.002, 0xff9396);
    for (let k = -2; k <= 2; k++) nose.bezel(0.053 * k, 0.762, 0.538, 0.007, 0.046, 0.002, 0x2b4d58);
    for (const sign of [-1, 1]) {
      const p = (x, y, z) => [sign * x, y, z];
      nose.turn(
        sign,
        sign * 0.251,
        R,
        0.309,
        [
          [0.065, 0, 0x72202d],
          [0.054, 0.004, 0x282d3b],
          [0.04, 0.007, 0x6196a3],
          [0.033, 0.008, 0x183149],
          [0, 0.01, 0x4d6378],
        ],
        12,
      );
      nose.strip(
        [p(0.251, 0.399, 0.278), p(0.254, 0.632, 0.137), p(0.254, 0.727, -0.011)],
        [0, 0.023, -0.019],
        0x771a26,
        sign,
      );
      nose.strip(
        [p(0.254, 0.437, 0.296), p(0.255, 0.642, 0.159), p(0.247, 0.744, 0.016)],
        [0, 0.012, -0.009],
        0xece4d6,
        sign,
      );
      for (let i = 0; i < 3; i++)
        nose.strip(
          [p(0.252, 0.647 - 0.039 * i, 0.158 + i * 0.035), p(0.252, 0.699 - 0.036 * i, 0.229 + i * 0.03)],
          [0, -0.02, 0],
          0x451b2b,
          sign,
        );
      nose.strip(
        [p(0.202, 0.733, 0.452), p(0.198, 0.854, 0.287), p(0.169, 0.897, 0.062)],
        [0, 0.012, 0],
        0xf09f86,
        sign,
      );
      nose.strip(
        [p(0.135, 0.929, 0.213), p(0.116, 0.955, 0.106), p(0.115, 0.95, -0.005)],
        [0.012 * sign, 0.005, 0],
        0x485361,
        2,
      );
    }
    forkEntries.push({ geo: nose.geometry(), nearOnly: true });
    const forkGeo = mergeSolid(forkEntries, 'KanedaFork', true);

    const makeCyberWheel = (width, name) =>
      mergeSolid(
        [
          {
            geo: roadWheel(R, width, {
              compact: true,
              bike: true,
              spokes: 9,
              plate: true,
              rotor: false,
              studs: 0,
              spoke: 0.226,
              twist: -0.29,
              rim: 0x414b5a,
              edge: 0x141f28,
              inset: 0x17202b,
              center: 0.332,
              cap: 0xa11c2c,
              dish: 0.745,
            }),
          },
        ],
        name,
        true,
      );
    const frontWheelGeo = makeCyberWheel(0.22, 'KanedaFrontWheel');
    const rearWheelGeo = makeCyberWheel(0.26, 'KanedaRearWheel');

    const kickstandGeo = mergeSolid(
      [{ geo: cyl(0.014, 0.014, 0.34, 0, 0, 0, 0, 0, 0, 6), color: C.graphite }],
      'KanedaKickstand',
      true
    );

    // --- 5. 动态灯罩 + 20 段常亮赛博霓虹青光圈（前后轮圈光环 + HUD 数字屏 + 双涡轮喷口内环！） ---
    const mkRimRing = (x, y, z) => {
      const ring = new Relief();
      ring.turn(
        Math.sign(x),
        x,
        y,
        z,
        [
          [R * 0.762, 0, 0xffffff],
          [R * 0.702, 0.002, 0xffffff],
        ],
        16,
      );
      return ring.geometry();
    };
    const mkTurbineRing = (x) => {
      const ring = new Relief();
      ring.turn(
        -3,
        x,
        0.62,
        -1.247,
        [
          [0.065, 0, 0xffffff],
          [0.054, 0.005, 0xffffff],
        ],
        14,
      );
      return ring.geometry();
    };
    const lampsTpl = buildTwoBoneDynamicTemplate(
      [
        {
          rangeKey: 'head',
          boneIdx: 1,
          items: [{ geo: sbox(0.30, 0.035, 0.019, 0, .762, .524, .17, 0, 0) }],
        },
        {
          rangeKey: 'tail',
          boneIdx: 0,
          items: [{ geo: sbox(0.42, 0.042, 0.036, 0, 0.76, -1.16, -0.15, 0, 0) }],
        },
        {
          rangeKey: 'hazardRear',
          boneIdx: 0,
          items: [
            { geo: sbox(0.058, 0.030, 0.032, 0.27, 0.73, -1.12) },
            { geo: sbox(0.058, 0.030, 0.032, -0.27, 0.73, -1.12) },
          ],
        },
        {
          rangeKey: 'hazardFront',
          boneIdx: 1,
          items: [
            { geo: sbox(0.048, 0.024, 0.028, 0.23, 0.75, 0.37) },
            { geo: sbox(0.048, 0.024, 0.028, -0.23, 0.75, 0.37) },
          ],
        },
        // 常亮赛博霓虹青（#5eeeff）：前后轮圈光环 + HUD 数字座舱屏 + 双尾涡轮喷口光环
        {
          rangeKey: 'cyberRearAccent',
          boneIdx: 0,
          items: [
            { geo: mkRimRing(0.145, R, REAR_Z) },
            { geo: mkRimRing(-0.145, R, REAR_Z) },
            { geo: sbox(0.28, 0.095, 0.018, 0, 0.80, 0.14, -0.58, 0, 0) },
            { geo: mkTurbineRing(0.19) },
            { geo: mkTurbineRing(-0.19) },
          ],
        },
        {
          rangeKey: 'cyberFrontAccent',
          boneIdx: 1,
          items: [
            { geo: mkRimRing(0.125, R, FRONT_LOCAL_Z) },
            { geo: mkRimRing(-0.125, R, FRONT_LOCAL_Z) },
          ],
        },
      ],
      'KanedaLamps',
      FORK_Z
    );

    const fxGlowTpl = buildTwoBoneDynamicTemplate(
      [
        { rangeKey: 'headBeam', boneIdx: 1, items: [{ geo: makeBeamCone(0, 0.74, 0.49, 6.4, 0.92, 0.08) }] },
        { rangeKey: 'headGlow', boneIdx: 1, items: [{ geo: makeHalo(0, 0.74, 0.50, 0.18, false) }] },
        {
          rangeKey: 'hazardGlowRear',
          boneIdx: 0,
          items: [{ geo: makeHalo(0.27, 0.73, -1.16, 0.11, true) }, { geo: makeHalo(-0.27, 0.73, -1.16, 0.11, true) }],
        },
        {
          rangeKey: 'hazardGlowFront',
          boneIdx: 1,
          items: [{ geo: makeHalo(0.23, 0.75, 0.40, 0.10, false) }, { geo: makeHalo(-0.23, 0.75, 0.40, 0.10, false) }],
        },
      ],
      'KanedaFxGlow',
      FORK_Z
    );

    return {
      bodyGeo,
      forkGeo,
      frontWheelGeo,
      rearWheelGeo,
      kickstandGeo,
      lampsTpl,
      fxGlowTpl,
      rearZ: REAR_Z,
      forkZ: FORK_Z,
      frontLocalZ: FRONT_LOCAL_Z,
      headLightPos: [0, 0.72, 0.50],
      kickstandPos: [0.24, 0.17, -0.18],
      kickstandRot: [0.30, 0, -0.42],
      pillionZ: -0.68,
      shadowDims: [0.52, 1.20],
      headColorOn: 0xdcfaff,
      beamColor: 0xcff6ff,
      cyberAccentHex: 0x5eeeff,
      useKanedaAtlas: true,
    };
  });
}

// ============================================================================
// 通用摩托车实例装配器（100% 兼容 EBike.js 契约）
// ============================================================================
function parseFactoryArgs(arg0, arg1) {
  let materials = null;
  let opts = {};
  if (
    arg0 &&
    typeof arg0 === 'object' &&
    typeof arg0.createAnimeToonMaterial !== 'function' &&
    ('isRemote' in arg0 || 'materials' in arg0 || 'lod' in arg0)
  ) {
    opts = arg0;
    materials = opts.materials || null;
  } else {
    materials = arg0 || null;
    opts = arg1 && typeof arg1 === 'object' ? arg1 : {};
  }
  return { materials, opts };
}

function createPerformanceMotoInstance(id, namePrefix, proto, materials, opts = {}) {
  const isRemote = Boolean(opts.isRemote);
  const dims = PERFORMANCE_MOTO_DIMS[id];
  const riderPose = RIDER_POSES[id];
  const wheelR = dims.wheelR;

  const toonMat = proto.useKanedaAtlas ? getSharedKanedaToonMat(materials) : getSharedToonMat(materials);
  enamel(toonMat);
  if (!proto.useKanedaAtlas) applyBikeAtlas(toonMat);
  const lampMat = getSharedLampMat();

  const root = new THREE.Group();
  root.name = namePrefix;

  const pitch = new THREE.Group();
  pitch.position.set(0, 0, proto.rearZ);
  root.add(pitch);

  const lean = new THREE.Bone();
  lean.position.set(0, 0, -proto.rearZ);
  pitch.add(lean);

  const frontFork = new THREE.Bone();
  frontFork.position.set(0, 0, proto.forkZ);
  lean.add(frontFork);

  const bodyMesh = new THREE.Mesh(proto.bodyGeo, toonMat);
  bodyMesh.name = `${namePrefix}Body`;
  bodyMesh.castShadow = !isRemote;
  bodyMesh.receiveShadow = true;
  lean.add(bodyMesh);

  const forkMesh = new THREE.Mesh(proto.forkGeo, toonMat);
  forkMesh.name = `${namePrefix}Fork`;
  forkMesh.castShadow = false;
  forkMesh.receiveShadow = true;
  frontFork.add(forkMesh);

  const frontWheel = new THREE.Mesh(proto.frontWheelGeo, toonMat);
  frontWheel.name = `${namePrefix}FrontWheel`;
  frontWheel.position.set(0, wheelR, proto.frontLocalZ);
  frontWheel.castShadow = false;
  frontWheel.receiveShadow = true;
  frontFork.add(frontWheel);

  const rearWheel = new THREE.Mesh(proto.rearWheelGeo, toonMat);
  rearWheel.name = `${namePrefix}RearWheel`;
  rearWheel.position.set(0, wheelR, proto.rearZ);
  rearWheel.castShadow = false;
  rearWheel.receiveShadow = true;
  lean.add(rearWheel);

  const kickstand = new THREE.Mesh(proto.kickstandGeo, toonMat);
  kickstand.name = `${namePrefix}Kickstand`;
  kickstand.position.set(...proto.kickstandPos);
  kickstand.rotation.set(...proto.kickstandRot);
  kickstand.castShadow = false;
  kickstand.receiveShadow = true;
  root.add(kickstand);

  root.updateMatrixWorld(true);
  const lampBones = [lean, frontFork];
  const lampsGeo = createDynamicColorGeometryShell(proto.lampsTpl.geo);
  const lampsMesh = new THREE.SkinnedMesh(lampsGeo, lampMat);
  lampsMesh.name = `${namePrefix}Lamps`;
  lampsMesh.castShadow = false;
  lampsMesh.receiveShadow = false;
  lampsMesh.frustumCulled = false;
  lampsMesh.bind(new THREE.Skeleton(lampBones));
  lean.add(lampsMesh);

  let fxGlowMesh = null;
  let fxGlowGeo = null;
  let headSpot = null;
  let groundBeam = null;

  if (!isRemote) {
    fxGlowGeo = createDynamicColorGeometryShell(proto.fxGlowTpl.geo);
    fxGlowMesh = new THREE.SkinnedMesh(fxGlowGeo, getSharedFxGlowMat());
    fxGlowMesh.name = `${namePrefix}FxGlow`;
    fxGlowMesh.castShadow = false;
    fxGlowMesh.receiveShadow = false;
    fxGlowMesh.frustumCulled = false;
    fxGlowMesh.visible = false;
    fxGlowMesh.userData.skipAnimeOutline = true;
    fxGlowMesh.userData.keepWorldLayer = true;
    // Both skins have the same bind pose and owner. One skeleton also
    // means one bone texture to release when this bike leaves the LRU.
    fxGlowMesh.bind(lampsMesh.skeleton, lampsMesh.bindMatrix);
    lean.add(fxGlowMesh);

    headSpot = new THREE.SpotLight(proto.beamColor, 0, 32, Math.PI * 0.23, 0.55, 1.35);
    headSpot.position.set(...proto.headLightPos);
    headSpot.castShadow = false;
    headSpot.visible = false;
    const headSpotTarget = new THREE.Object3D();
    headSpotTarget.position.set(0, 0.0, 11.0);
    headSpotTarget.userData.keepWorldLayer = true;
    frontFork.add(headSpot, headSpotTarget);
    headSpot.target = headSpotTarget;
  } else {
    groundBeam = createGroundBeamPatch(2.4, 7.2, proto.beamColor, 0.30, { y: 0.03 });
    groundBeam.position.set(0, 0.03, proto.frontLocalZ + 0.16);
    groundBeam.visible = false;
    groundBeam.userData.keepWorldLayer = true;
    frontFork.add(groundBeam);
  }

  const blobShadow = createBlobShadow(proto.shadowDims[0], proto.shadowDims[1], 0.40);
  blobShadow.position.set(0, 0.02, -0.04);
  blobShadow.visible = false;
  root.add(blobShadow);

  const riderMount = new THREE.Group();
  riderMount.name = 'RiderMount';
  riderMount.position.set(0, 0, riderPose.seatZ);
  lean.add(riderMount);

  const pillionMount = new THREE.Group();
  pillionMount.name = 'PillionMount';
  pillionMount.position.set(0, 0, proto.pillionZ);
  lean.add(pillionMount);

  const seats = [
    {
      id: 0,
      name: '驾驶位',
      role: 'driver',
      mount: riderMount,
      eyeOffset: new THREE.Vector3(0, riderPose.fpEyeY, riderPose.fpEyeZ),
    },
    {
      id: 1,
      name: '后座',
      role: 'passenger',
      mount: pillionMount,
      eyeOffset: new THREE.Vector3(0, riderPose.fpEyeY - 0.02, riderPose.fpEyeZ - 0.18),
    },
  ];

  const HAZARD_PERIOD = 0.74;
  const HAZARD_ON_TIME = 0.38;
  const lightState = { headlightsOn: false, braking: false, hazardsOn: false, hazardClock: 0, isNight: false, lod: 0 };
  let lastLightSig = '';

  const lampProxies = {
    head: { color: new THREE.Color(0x6e737a) },
    tail: { color: new THREE.Color(0x6e1f1c) },
    hazard: { color: new THREE.Color(0x52300a) },
  };

  function applyLights() {
    const on = lightState.headlightsOn;
    const night = lightState.isNight;
    const brake = lightState.braking;
    const hazardLit = lightState.hazardsOn && lightState.hazardClock < HAZARD_ON_TIME;
    const lod = lightState.lod;

    const sig = `${on ? 1 : 0}|${night ? 1 : 0}|${brake ? 1 : 0}|${hazardLit ? 1 : 0}|${lod}`;
    if (sig === lastLightSig) return;
    lastLightSig = sig;

    const headHex = on ? proto.headColorOn : id === 'kaneda' ? 0x92c9dd : 0xb1c0c2;
    const tailHex = brake ? 0xff1e14 : on ? 0xff3b30 : night ? 0xb92528 : 0x841f23;
    const hazardHex = hazardLit ? 0xffaa18 : 0x52300a;

    lampProxies.head.color.setHex(headHex);
    lampProxies.tail.color.setHex(tailHex);
    lampProxies.hazard.color.setHex(hazardHex);

    const lc = lampsGeo.attributes.color;
    const lr = proto.lampsTpl.ranges;
    fillColorRange(lc, lr.head, headHex);
    fillColorRange(lc, lr.tail, tailHex);
    fillColorRange(lc, lr.hazardRear, hazardHex);
    fillColorRange(lc, lr.hazardFront, hazardHex);
    if (proto.cyberAccentHex) {
      fillColorRange(lc, lr.cyberRearAccent, proto.cyberAccentHex);
      fillColorRange(lc, lr.cyberFrontAccent, proto.cyberAccentHex);
    }
    lc.needsUpdate = true;

    if (fxGlowMesh && fxGlowGeo) {
      const anyFx = on || hazardLit;
      fxGlowMesh.visible = anyFx;
      if (anyFx) {
        const fc = fxGlowGeo.attributes.color;
        const fr = proto.fxGlowTpl.ranges;
        fillColorRange(fc, fr.headBeam, proto.beamColor, on ? (night ? 0.22 : 0.09) : 0);
        fillColorRange(fc, fr.headGlow, proto.headColorOn, on ? (night ? 0.58 : 0.28) : 0);
        const hMul = hazardLit ? (night ? 0.88 : 0.65) : 0;
        fillColorRange(fc, fr.hazardGlowRear, 0xffb830, hMul);
        fillColorRange(fc, fr.hazardGlowFront, 0xffb830, hMul);
        fc.needsUpdate = true;
      }
    }

    if (headSpot) {
      const spotIntensity = on && lod === 0 ? (night ? 20.0 : 5.0) : 0;
      const spotActive = spotIntensity > 0.01;
      headSpot.visible = spotActive;
      headSpot.intensity = spotActive ? spotIntensity : 0;
    }

    if (groundBeam) {
      groundBeam.visible = on;
    }
  }

  function setHeadlights(on) {
    lightState.headlightsOn = Boolean(on);
    applyLights();
  }
  function getHeadlights() {
    return lightState.headlightsOn;
  }
  function setBraking(on) {
    lightState.braking = Boolean(on);
    applyLights();
  }
  function setHazards(on) {
    const next = Boolean(on);
    if (next && !lightState.hazardsOn) lightState.hazardClock = 0;
    lightState.hazardsOn = next;
    applyLights();
  }
  function getHazards() {
    return lightState.hazardsOn;
  }
  function updateLights(dt, optsIn = null) {
    if (optsIn && typeof optsIn === 'object') {
      if (typeof optsIn.headlightsOn === 'boolean') lightState.headlightsOn = optsIn.headlightsOn;
      if (typeof optsIn.braking === 'boolean') lightState.braking = optsIn.braking;
      if (typeof optsIn.hazardsOn === 'boolean') {
        if (optsIn.hazardsOn && !lightState.hazardsOn) lightState.hazardClock = 0;
        lightState.hazardsOn = optsIn.hazardsOn;
      }
      if (typeof optsIn.isNight === 'boolean') lightState.isNight = optsIn.isNight;
    }
    if (lightState.hazardsOn && Number.isFinite(dt) && dt > 0) {
      lightState.hazardClock = (lightState.hazardClock + dt) % HAZARD_PERIOD;
    }
    applyLights();
  }

  function setLod(level) {
    const lv = level === 'lod1' || level === 'lod2' || level >= 1 ? 1 : 0;
    lightState.lod = lv;
    const isLod0 = lv === 0;
    bodyMesh.castShadow = !isRemote && isLod0;
    bodyMesh.geometry = isLod0 ? proto.bodyGeo : distantAssembly(proto.bodyGeo);
    forkMesh.geometry = isLod0 ? proto.forkGeo : distantAssembly(proto.forkGeo);
    frontWheel.geometry = isLod0
      ? proto.frontWheelGeo
      : distantBikeWheel(proto.frontWheelGeo, wheelR, id, proto.useKanedaAtlas ? WHITE_U : undefined, WHITE_V);
    rearWheel.geometry = isLod0
      ? proto.rearWheelGeo
      : distantBikeWheel(proto.rearWheelGeo, wheelR, id, proto.useKanedaAtlas ? WHITE_U : undefined, WHITE_V);
    blobShadow.visible = !isRemote && !isLod0;
    applyLights();
    return lv;
  }

  function update(dt, stateIn = null) {
    if (stateIn && typeof stateIn === 'object') {
      if (typeof stateIn.steer === 'number') frontFork.rotation.y = stateIn.steer;
      if (typeof stateIn.lean === 'number') lean.rotation.z = stateIn.lean;
      if (typeof stateIn.wheelie === 'number') pitch.rotation.x = -stateIn.wheelie;
      if (typeof stateIn.wheelRot === 'number') {
        frontWheel.rotation.x = stateIn.wheelRot;
        rearWheel.rotation.x = stateIn.wheelRot;
      } else if (typeof stateIn.speed === 'number' && Number.isFinite(dt)) {
        const dRot = (stateIn.speed * dt) / wheelR;
        frontWheel.rotation.x += dRot;
        rearWheel.rotation.x += dRot;
      }
      if (typeof stateIn.parked === 'boolean') kickstand.visible = stateIn.parked;
    }
    updateLights(dt, stateIn);
  }

  let disposed = false;
  function detachSharedShellAttrs(geo) {
    if (!geo) return;
    geo.deleteAttribute('position');
    geo.deleteAttribute('normal');
    geo.deleteAttribute('uv');
    geo.deleteAttribute('skinIndex');
    geo.deleteAttribute('skinWeight');
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    // 在 safeDisposeInstance 调用 dispose() 前剥离共享原型属性，避免 gl.deleteBuffer() 销毁其他活跃摩托车共享 VBO
    detachSharedShellAttrs(lampsGeo);
    detachSharedShellAttrs(fxGlowGeo);
    safeDisposeInstance(root);
    lampsMesh.skeleton?.dispose?.();
  }

  applyLights();
  if (Number.isFinite(opts.lod) && opts.lod > 0) setLod(opts.lod);

  bodyMesh.userData.skipAnimeOutline = false;
  forkMesh.userData.skipAnimeOutline = false;
  frontWheel.userData.skipAnimeOutline = false;
  rearWheel.userData.skipAnimeOutline = false;
  kickstand.userData.skipAnimeOutline = false;
  lampsMesh.userData.skipAnimeOutline = false;

  return {
    group: root,
    dims,
    riderPose,
    handlebarGrips: PERFORMANCE_GRIPS[id] || null,
    isMotorcycle: true,
    lod0Group: frontFork,
    blobShadow,
    parts: {
      pitch,
      lean,
      frontFork,
      frontWheel,
      rearWheel,
      kickstand,
      riderMount,
      pillionMount,
      headBeam: fxGlowMesh || groundBeam,
      headGlow: fxGlowMesh,
      headSpot,
      hazardGlows: fxGlowMesh ? [fxGlowMesh] : [],
      groundBeam,
    },
    seats,
    lights: {
      head: lampProxies.head,
      tail: lampProxies.tail,
      hazard: lampProxies.hazard,
      spot: headSpot,
      beam: fxGlowMesh || groundBeam,
    },
    setHeadlights,
    getHeadlights,
    setBraking,
    setHazards,
    getHazards,
    updateLights,
    setLod,
    update,
    dispose,
  };
}

export function createFatBoy(arg0, arg1) {
  const { materials, opts } = parseFactoryArgs(arg0, arg1);
  return createPerformanceMotoInstance('fatboy', 'FatBoy', getFatBoyPrototype(), materials, opts);
}

export function createNinjaH2(arg0, arg1) {
  const { materials, opts } = parseFactoryArgs(arg0, arg1);
  return createPerformanceMotoInstance('ninjah2', 'NinjaH2', getNinjaH2Prototype(), materials, opts);
}

export function createKanedaBike(arg0, arg1) {
  const { materials, opts } = parseFactoryArgs(arg0, arg1);
  return createPerformanceMotoInstance('kaneda', 'KanedaBike', getKanedaPrototype(), materials, opts);
}

export const performanceMotoFactories = Object.freeze({
  fatboy: createFatBoy,
  ninjah2: createNinjaH2,
  kaneda: createKanedaBike,
});

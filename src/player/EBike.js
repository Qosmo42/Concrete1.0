import * as THREE from 'three';
import { Relief, pressedBox, shadeFromSill } from './VehicleDetails.js';
import { distantAssembly, distantBikeWheel, mergeMotorcycleParts } from './MotorcycleDetail.js';
import { enamel } from './VehicleFinish.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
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
 * 「柳快送」双座外卖电动车（EBike）— 联机无损合批瘦身版（docs/MULTIPLAYER_ASSET_SPEC.md）
 *
 * - 外观 100% 保持原貌：白色车身 + 橙色饰条、加长双人黑坐垫、后座金属折叠脚踏与侧扶手、
 *   宽脚踏板、前挡风护板、圆形大灯（柔光锥 + 真实 SpotLight / 远端地面假光斑）、后视镜、
 *   「柳快送 / 螺蛳粉 · 半小时必达」加长尾架外卖箱与前后双闪琥珀转向灯
 * - 底层达标红线（开大灯 + 开双闪 + 停车撑全开最严态）：
 *   * visMeshes <= 8（默认 7，骑行 6），tris <= 4,000（~2,400），maxPartTris <= 2,500
 *   * uniqueMats <= 4（含 blobShadow），shadows <= 1（仅主车体含外卖箱单壳投射实时阴影）
 *   * isRemote: false 时 1 盏 SpotLight（关灯 visible = false）；isRemote: true 时 0 盏光源（改用地面假光斑）
 *   * 模块级原型缓存池（getOrCreateCached），二次实例化共享静态 Geometry 与全部贴图/基础材质
 *   * 支持 setLod(0 | 1)（LOD1 关闭实时阴影并启用车底 BlobShadow）与 safeDisposeInstance 销毁边界
 */

const WHEEL_R = 0.25;
export const EBIKE_DIMS = Object.freeze({ wheelBase: 1.28, wheelR: WHEEL_R, seatY: 0.8, radius: 0.36 });
const EBIKE_RIDER_POSE = Object.freeze({
  style: 'scooter',
  seatY: 0.8,
  seatZ: -0.1,
  torsoPitch: 0.14,
  handY: 1.12,
  handZ: 0.56,
  handSpread: 0.28,
  footY: 0.37,
  footZ: 0.18,
  footSpread: 0.16,
  fpEyeY: 1.56,
  fpEyeZ: -0.06,
});
const EBIKE_GRIPS = Object.freeze({
  left: Object.freeze([0.28, 1.12, -0.06]),
  right: Object.freeze([-0.28, 1.12, -0.06]),
});

// ---------- 模块级缓存池 ----------
const PROTO_CACHE = new Map();
const TEX_CACHE = new Map();
const MAT_BY_LIB = new WeakMap();
let fallbackAtlasMat = null;
let sharedLampMat = null;
let sharedFxGlowMat = null;

// 外卖箱 + 纯白着色角图集（u ∈ [0, 0.93] 为「柳快送」图案，u ∈ [0.955, 1.0] 为纯白 #ffffff 供所有顶点色部件共享单材质）
const BOX_U_MAX = 0.93;
const WHITE_U = 0.978;
const WHITE_V = 0.5;

function getBoxAtlasTexture() {
  return getOrCreateCached(TEX_CACHE, 'ebikeBoxAtlas', () => {
    if (typeof document === 'undefined') {
      const data = new Uint8Array([255, 255, 255, 255]);
      const t = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    }
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const g = c.getContext('2d');
    if (g) {
      const bw = Math.round(512 * BOX_U_MAX); // 476px 图案区，右侧 36px 纯白区
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, 512, 512);

      g.save();
      g.beginPath();
      g.rect(0, 0, bw, 512);
      g.clip();
      g.scale(bw / 512, 1);

      g.fillStyle = '#ff7a1a';
      g.fillRect(0, 0, 512, 512);
      g.fillStyle = '#ffffff';
      g.fillRect(0, 300, 512, 46);
      g.fillStyle = '#2b2f38';
      g.fillRect(0, 346, 512, 12);
      // 圆形标志：奔跑小碗
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(256, 150, 92, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ff7a1a';
      g.beginPath();
      g.arc(256, 150, 52, 0, Math.PI);
      g.fill();
      g.fillRect(196, 142, 120, 10);
      g.strokeStyle = '#ff7a1a';
      g.lineWidth = 9;
      g.lineCap = 'round';
      for (const dx of [-22, 0, 22]) {
        g.beginPath();
        g.moveTo(256 + dx, 128);
        g.quadraticCurveTo(256 + dx + 10, 104, 256 + dx, 82);
        g.stroke();
      }
      g.fillStyle = '#ffffff';
      g.font = '900 96px "PingFang SC","Microsoft YaHei",sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('柳快送', 256, 420);
      g.font = '700 30px "PingFang SC","Microsoft YaHei",sans-serif';
      g.fillStyle = '#ff7a1a';
      g.fillText('螺蛳粉 · 半小时必达', 256, 323);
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

/**
 * 共享叠加光晕/光锥二合一 DataTexture（128×64，零 document 依赖）：
 * - 左半区 u ∈ [0, 0.5]：柔和径向光晕（用于车灯面光晕与 4 颗琥珀双闪光晕）
 * - 右半区 u ∈ [0.5, 1.0]：纵向衰减光束（用于大灯圆锥光束）
 */
function getFxGlowAtlasTexture() {
  return getOrCreateCached(TEX_CACHE, 'ebikeFxGlowAtlas', () => {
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
          // 锥面：顶部（灯口 v=1）最亮，远端（v=0）平滑渐隐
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
    tex.name = 'EBikeFxGlowAtlas';
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  });
}

function getSharedToonAtlasMat(materials) {
  const atlas = getBoxAtlasTexture();
  if (!materials || typeof materials.createAnimeToonMaterial !== 'function') {
    if (!fallbackAtlasMat) {
      fallbackAtlasMat = markShared(new THREE.MeshToonMaterial({ color: 0xffffff, map: atlas, vertexColors: true }));
    }
    return fallbackAtlasMat;
  }
  if (MAT_BY_LIB.has(materials)) return MAT_BY_LIB.get(materials);
  const m = materials.createAnimeToonMaterial(0xffffff, { map: atlas });
  m.vertexColors = true;
  m.needsUpdate = true;
  markShared(m);
  MAT_BY_LIB.set(materials, m);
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

// ---------- 几何体工具（分段遵循 SEGMENTS 常量） ----------
const RBOX_SEGS = SEGMENTS.roundedBoxSmall; // 1

function rbox(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0, bevel = 0.3) {
  const g = pressedBox(w, h, d, Math.min(w, h, d) * bevel);
  if (rx || ry || rz) g.rotateX(rx), g.rotateY(ry), g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function sbox(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx || ry || rz) g.rotateX(rx), g.rotateY(ry), g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function cylX(r, len, x, y, z, segs = SEGMENTS.thinCylinder) {
  const g = new THREE.CylinderGeometry(r, r, len, segs);
  g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

function cyl(r0, r1, len, x, y, z, rx = 0, segs = SEGMENTS.thinCylinder) {
  const g = new THREE.CylinderGeometry(r0, r1, len, segs);
  if (rx) g.rotateX(rx);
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

function mergeToAtlas(entries, name) {
  const prepared = entries.map((e) => {
    if (!e.useBoxUv) setConstantUv(e.geo, WHITE_U, WHITE_V);
    return { ...e, keepUv: true, disposeSource: true };
  });
  return mergeMotorcycleParts(prepared, { name });
}

/**
 * 构建带 2 骨骼（0=lean, 1=frontFork）的动态灯组/光晕合批模板，并记录各逻辑灯区顶点范围以供实例动态改色。
 */
function buildTwoBoneDynamicTemplate(groups, name) {
  // fork 相对 lean 的静态绑定偏移为 (0, 0, 0.62)
  const FORK_Z = 0.62;
  const parts = [];
  const ranges = {};
  let cursor = 0;

  for (const grp of groups) {
    const start = cursor;
    for (const item of grp.items) {
      let g = item.geo.index ? item.geo.toNonIndexed() : item.geo.clone();
      item.geo.dispose();
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) setConstantUv(g, 0.25, 0.5);
      for (const k of Object.keys(g.attributes)) {
        if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
      }
      if (grp.boneIdx === 1) g.translate(0, 0, FORK_Z);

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
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0.5), 6.0);
  return { geo, ranges };
}

function courierFittings() {
  const body = new Relief(),
    fork = new Relief(),
    hub = new Relief();
  // Rubber bead, stainless lip and a pressed six-spoke motor cover.
  hub.turn(
    1,
    0,
    0,
    0,
    [
      [0.178, -0.043, 0x191d27],
      [0.229, -0.044, 0x2f343e],
      [0.25, -0.024, 0x181c24],
      [0.25, 0.024, 0x191d24],
      [0.229, 0.044, 0x2f343e],
      [0.178, 0.043, 0x191d27],
    ],
    14,
  );
  for (const s of [-1, 1]) {
    const p = (x, y, z) => [s * x, y, z];
    hub.turn(
      s,
      0,
      0,
      0,
      [
        [0.182, 0.043, 0xf0e6d3],
        [0.171, 0.043, 0x929ca1],
        [0.146, 0.022, 0x3a434e],
        [0, 0.027, 0x151d25],
      ],
      12,
    );
    hub.turn(
      s,
      0,
      0,
      0,
      [
        [0.066, 0.037, 0x20232c],
        [0.046, 0.051, 0xadb8bc],
        [0, 0.052, 0x5e676b],
      ],
      8,
    );
    for (let j = 0; j < 6; j++) {
      const a = (Math.PI * j) / 3,
        q = (r, b) => p(0.038, r * Math.cos(a + b), r * Math.sin(a + b));
      hub.face(
        [q(0.047, -0.21), q(0.047, 0.28), q(0.173, 0.19), q(0.173, -0.021)],
        0x9da8b3,
        s,
        [0.4, 0.91, 1.24, 0.74],
      );
    }
    // Rear carrier, battery case and the straps on the insulated bag.
    body.strip([p(0.146, 0.56, -0.71), p(0.146, 0.652, -0.923), p(0.146, 0.701, -1.028)], [0, 0.039, 0], 0x242a32, s);
    body.strip([p(0.146, 0.697, -1.02), p(0.146, 0.869, -1.079)], [0, 0, 0.027], 0x242a32, s);
    body.strip(
      [p(0.231, 0.956, -0.786), p(0.231, 1.302, -0.786), p(0.231, 1.303, -1.136)],
      [0, 0.009, -0.013],
      0x9f461e,
      s,
    );
    body.strip([p(0.232, 0.955, -1.126), p(0.232, 1.302, -1.126)], [0, 0, -0.015], 0xb74d17, s);
    body.strip([p(0.237, 1.32, -1.162), p(0.237, 1.32, -0.748)], [0, 0.013, 0], 0x543334, s);
    body.strip([p(0.176, 0.538, -0.733), p(0.176, 0.539, 0.013), p(0.176, 0.599, 0.072)], [0, 0.019, 0], 0x4f5662, s);
    body.strip([p(0.162, 0.797, -0.663), p(0.162, 0.798, 0.026)], [0, 0.008, 0], 0x8e6550, s);
    for (let i = 0; i < 3; i++)
      body.strip([p(0.176, 0.59 + i * 0.029, -0.606), p(0.176, 0.61 + i * 0.029, -0.4)], [0, 0.013, 0], 0x3e4951, s);
    body.strip([p(0.099, 0.245, -0.65), p(0.099, 0.283, -0.389), p(0.099, 0.412, -0.16)], [0, 0.065, 0], 0x303943, s);
    body.strip([p(0.121, 0.25, -0.661), p(0.121, 0.495, -0.555)], [0, 0, 0.046], 0x3f4851, s);
    for (let j = 0; j < 5; j++)
      body.strip(
        [p(0.123, 0.343 + 0.026 * j, -0.631 + 0.011 * j), p(0.123, 0.329 + 0.026 * j, -0.572 + 0.011 * j)],
        [0, 0.009, 0],
        0xd4bda0,
        s,
      );
    fork.bezel(s * 0.218, 1.339, -0.082, 0.087, 0.046, 0.006, 0xa3bfcc, -1);
    fork.strip([p(0.094, 0.245, 0.044), p(0.094, 0.528, -0.019)], [0, 0, 0.021], 0x848e92, s);
    body.bezel(s * 0.157, 1.311, -1.182, 0.05, 0.072, 0.005, 0x363c3f, -1);
    body.bezel(s * 0.158, 1.304, -1.185, 0.038, 0.021, 0.004, 0xb2b0a4, -1);
    body.bezel(s * 0.153, 1.012, -1.182, 0.074, 0.037, 0.006, 0xedc647, -1);
    body.strip([p(0.195, 0.868, 0.504), p(0.194, 0.541, 0.42)], [0, 0, 0.016], 0xcaa997, s);
  }
  body.surround(0, 0.664, -0.813, 0.251, 0.096, 0.019, 0.017, -0.003, 0x393739, -1);
  body.bezel(0, 0.547, -0.829, 0.17, 0.087, 0.006, 0x155d65, -1);
  body.bezel(0, 0.555, -0.831, 0.139, 0.014, 0.002, 0xd2dbca, -1);
  for (let i = 0; i < 5; i++)
    body.strip(
      [
        [-0.136 + i * 0.067, 0.392, 0.06],
        [-0.136 + i * 0.067, 0.392, 0.37],
      ],
      [0.029, 0, 0],
      0x414750,
      2,
    );
  fork.turn(
    3,
    0,
    1.1,
    0.104,
    [
      [0.077, 0, 0x171e27],
      [0.067, 0.018, 0xc8cbc3],
      [0.059, 0.019, 0x35404d],
      [0.051, 0.011, 0x41464a],
    ],
    12,
  );
  fork.bezel(0, 1.115, -0.067, 0.158, 0.078, 0.017, 0x272f3d, -1);
  fork.bezel(0, 1.117, -0.069, 0.126, 0.049, 0.015, 0x80b5aa, -1);
  return { body: body.geometry(), fork: fork.geometry(), hub: hub.geometry() };
}

function getEBikePrototype() {
  return getOrCreateCached(PROTO_CACHE, 'ebike_v1', () => {
    const COL = {
      body: 0xf4f1ea,
      accent: 0xff7a1a,
      dark: 0x2b2f38,
      seat: 0x1d2026,
      tire: 0x1a1b1f,
      rim: 0xb9c0c9,
      chrome: 0xd9dee6,
    };

    // 1. 静态主车体 + 坐垫 + 尾架 + 柳快送外卖箱（单壳合批，投射 1 份阴影）
    const boxGeo = new RoundedBoxGeometry(0.46, 0.44, 0.44, RBOX_SEGS, 0.04);
    boxGeo.translate(0, 1.12, -0.96);
    remapUvX(boxGeo, 0.004, BOX_U_MAX - 0.004);

    const fittings = courierFittings();
    const bodyGeo = mergeToAtlas(
      [
        {geo:fittings.body, nearOnly:true},
        // 白色车身外壳
        { geo: rbox(0.35, 0.3, 0.88, 0, 0.6, -0.34, 0, 0, 0, 0.35), color: COL.body },
        { geo: rbox(0.32, 0.07, 0.56, 0, 0.33, 0.18, 0, 0, 0, 0.3), color: COL.body },
        { geo: rbox(0.38, 0.62, 0.1, 0, 0.66, 0.5, -0.22, 0, 0, 0.3), color: COL.body },
        { geo: rbox(0.28, 0.16, 0.36, 0, 0.42, -0.02, 0, 0, 0, 0.35), color: COL.body },
        { geo: rbox(0.26, 0.2, 0.3, 0, 0.98, 0.6, -0.2, 0, 0, 0.35), color: COL.body },
        // 橙色饰条 + 外卖箱顶盖
        { geo: sbox(0.365, 0.05, 0.76, 0, 0.5, -0.34), color: COL.accent },
        { geo: sbox(0.39, 0.05, 0.11, 0, 0.94, 0.52, -0.22, 0, 0), color: COL.accent },
        { geo: sbox(0.33, 0.03, 0.57, 0, 0.375, 0.18), color: COL.accent },
        { geo: rbox(0.48, 0.035, 0.46, 0, 1.345, -0.96, 0, 0, 0, 0.4), color: COL.accent },
        // 宽敞双人坐垫 + 后脚踏胶垫
        { geo: rbox(0.32, 0.095, 0.78, 0, 0.8, -0.31, 0, 0, 0, 0.45), color: COL.seat },
        { geo: rbox(0.3, 0.035, 0.34, 0, 0.845, -0.5, 0, 0, 0, 0.45), color: COL.seat },
        { geo: sbox(0.07, 0.025, 0.045, 0.24, 0.36, -0.34), color: COL.seat },
        { geo: sbox(0.07, 0.025, 0.045, -0.24, 0.36, -0.34), color: COL.seat },
        // 后座金属折叠脚踏 + 侧扶手
        { geo: cylX(0.018, 0.11, 0.22, 0.36, -0.34, SEGMENTS.thinCylinder), color: COL.chrome },
        { geo: cylX(0.018, 0.11, -0.22, 0.36, -0.34, SEGMENTS.thinCylinder), color: COL.chrome },
        { geo: cyl(0.013, 0.013, 0.26, 0.195, 0.79, -0.58, Math.PI / 2, SEGMENTS.thinCylinderMin), color: COL.chrome },
        { geo: cyl(0.013, 0.013, 0.26, -0.195, 0.79, -0.58, Math.PI / 2, SEGMENTS.thinCylinderMin), color: COL.chrome },
        { geo: cyl(0.012, 0.012, 0.09, 0.175, 0.75, -0.47, 0, SEGMENTS.thinCylinderMin), color: COL.chrome },
        { geo: cyl(0.012, 0.012, 0.09, -0.175, 0.75, -0.47, 0, SEGMENTS.thinCylinderMin), color: COL.chrome },
        { geo: cyl(0.012, 0.012, 0.09, 0.175, 0.75, -0.69, 0, SEGMENTS.thinCylinderMin), color: COL.chrome },
        { geo: cyl(0.012, 0.012, 0.09, -0.175, 0.75, -0.69, 0, SEGMENTS.thinCylinderMin), color: COL.chrome },
        // 加长尾架 + 后挡泥板 + 电机
        { geo: sbox(0.36, 0.032, 0.44, 0, 0.88, -0.92), color: COL.dark },
        { geo: cyl(0.015, 0.015, 0.26, 0.145, 0.78, -0.78, 0.32, SEGMENTS.thinCylinderMin), color: COL.dark },
        { geo: cyl(0.015, 0.015, 0.26, -0.145, 0.78, -0.78, 0.32, SEGMENTS.thinCylinderMin), color: COL.dark },
        { geo: cyl(0.014, 0.014, 0.24, 0.145, 0.8, -0.98, -0.38, SEGMENTS.thinCylinderMin), color: COL.dark },
        { geo: cyl(0.014, 0.014, 0.24, -0.145, 0.8, -0.98, -0.38, SEGMENTS.thinCylinderMin), color: COL.dark },
        { geo: rbox(0.14, 0.05, 0.4, 0, WHEEL_R + 0.274, -0.66, 0.15, 0, 0, 0.45), color: COL.dark },
        { geo: cylX(0.09, 0.12, 0, WHEEL_R, -0.64, SEGMENTS.thinCylinderMax), color: COL.dark },
        // 「柳快送」外卖箱（保留完整图文 UV，颜色纯白乘法）
        { geo: boxGeo, color: 0xffffff, useBoxUv: true },
      ],
      'EBikeBody'
    );

    // 2. 前叉 + 车把 + 车把罩 + 后视镜 + 前挡泥板（合批为 1 个 Mesh）
    shadeFromSill(bodyGeo, 0.28, 0.921, 0.46);
    const forkGeo = mergeToAtlas(
      [
        {geo:fittings.fork,nearOnly:true},
        { geo: cyl(0.025, 0.025, 0.85, 0.07, 0.62, 0.02, -0.22, SEGMENTS.thinCylinder), color: COL.dark },
        { geo: cyl(0.025, 0.025, 0.85, -0.07, 0.62, 0.02, -0.22, SEGMENTS.thinCylinder), color: COL.dark },
        { geo: cyl(0.03, 0.03, 0.3, 0, 1.02, -0.03, -0.22, SEGMENTS.thinCylinder), color: COL.dark },
        { geo: cylX(0.018, 0.66, 0, 1.12, -0.06, SEGMENTS.thinCylinder), color: COL.chrome },
        { geo: cylX(0.026, 0.12, 0.28, 1.12, -0.06, SEGMENTS.thinCylinder), color: COL.seat },
        { geo: cylX(0.026, 0.12, -0.28, 1.12, -0.06, SEGMENTS.thinCylinder), color: COL.seat },
        { geo: rbox(0.24, 0.13, 0.16, 0, 1.11, 0.02, 0, 0, 0, 0.45), color: COL.body },
        // 后视镜
        { geo: cyl(0.008, 0.008, 0.22, 0.2, 1.22, -0.06, 0, SEGMENTS.thinCylinderMin), color: COL.dark },
        { geo: cyl(0.008, 0.008, 0.22, -0.2, 1.22, -0.06, 0, SEGMENTS.thinCylinderMin), color: COL.dark },
        { geo: sbox(0.1, 0.06, 0.02, 0.22, 1.34, -0.07), color: COL.dark },
        { geo: sbox(0.1, 0.06, 0.02, -0.22, 1.34, -0.07), color: COL.dark },
        // 前挡泥板
        { geo: rbox(0.12, 0.04, 0.34, 0, WHEEL_R + 0.282, 0.02, 0, 0, 0, 0.45), color: COL.accent },
      ],
      'EBikeFork'
    );

    // 3. 单轮共享几何（前后轮复用，SEGMENTS.bikeTire = 14）
    const wheelGeo = mergeToAtlas([{ geo: fittings.hub }], 'EBikeWheel');

    // 4. 停车撑
    const kickstandGeo = mergeToAtlas([{ geo: cyl(0.015, 0.015, 0.36, 0, 0, 0, 0, SEGMENTS.thinCylinderMin), color: COL.dark }], 'EBikeKickstand');

    // 5. 动态灯罩合批模板（前大灯 + 尾灯 + 4 颗双闪转向灯，2 骨骼 [lean, frontFork]）
    const headLensGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.03, 12);
    headLensGeo.rotateX(Math.PI / 2);
    headLensGeo.translate(0, 1.1, 0.105);
    const lampsTpl = buildTwoBoneDynamicTemplate(
      [
        { rangeKey: 'head', boneIdx: 1, items: [{ geo: headLensGeo }] },
        { rangeKey: 'tail', boneIdx: 0, items: [{ geo: sbox(0.22, 0.065, 0.04, 0, 0.66, -0.79) }] },
        {
          rangeKey: 'hazardRear',
          boneIdx: 0,
          items: [
            { geo: sbox(0.055, 0.042, 0.036, 0.145, 0.66, -0.785) },
            { geo: sbox(0.055, 0.042, 0.036, -0.145, 0.66, -0.785) },
          ],
        },
        {
          rangeKey: 'hazardFront',
          boneIdx: 1,
          items: [
            { geo: sbox(0.055, 0.036, 0.036, 0.145, 1.11, 0.085) },
            { geo: sbox(0.055, 0.036, 0.036, -0.145, 1.11, 0.085) },
          ],
        },
      ],
      'EBikeLamps'
    );

    // 6. 叠加光束 + 灯面光晕 + 4 颗双闪柔光晕圈（本机版单 Mesh 合批，2 骨骼 [lean, frontFork]）
    const beamLen = 5.0;
    const beamGeo = new THREE.ConeGeometry(0.76, beamLen, 12, 1, true);
    beamGeo.translate(0, -beamLen * 0.5, 0);
    beamGeo.rotateX(-Math.PI / 2 + 0.11);
    beamGeo.translate(0, 1.1, 0.12);
    remapUvX(beamGeo, 0.52, 0.98);

    const headGlowGeo = new THREE.CircleGeometry(0.11, 12);
    headGlowGeo.translate(0, 1.1, 0.126);
    remapUvX(headGlowGeo, 0.02, 0.48);

    const mkHalo = (x, y, z, flip) => {
      const g = new THREE.CircleGeometry(0.115, 10);
      if (flip) g.rotateY(Math.PI);
      g.translate(x, y, z);
      remapUvX(g, 0.02, 0.48);
      return g;
    };

    const fxGlowTpl = buildTwoBoneDynamicTemplate(
      [
        { rangeKey: 'headBeam', boneIdx: 1, items: [{ geo: beamGeo }] },
        { rangeKey: 'headGlow', boneIdx: 1, items: [{ geo: headGlowGeo }] },
        {
          rangeKey: 'hazardGlowRear',
          boneIdx: 0,
          items: [mkHalo(0.148, 0.66, -0.812, true), mkHalo(-0.148, 0.66, -0.812, true)].map((geo) => ({ geo })),
        },
        {
          rangeKey: 'hazardGlowFront',
          boneIdx: 1,
          items: [mkHalo(0.148, 1.11, 0.112, false), mkHalo(-0.148, 1.11, 0.112, false)].map((geo) => ({ geo })),
        },
      ],
      'EBikeFxGlow'
    );

    return { bodyGeo, forkGeo, wheelGeo, kickstandGeo, lampsTpl, fxGlowTpl };
  });
}

// 为实例创建仅独立 color attribute 的轻量几何壳（position / normal / uv / skinIndex / skinWeight 100% 共享原型内存）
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

/**
 * 创建「柳快送」双座电动车实例。
 * 兼容两种调用签名：
 * - createEBike(materials, opts = {})
 * - createEBike(opts = {})
 */
export function createEBike(arg0, arg1) {
  let materials = null;
  let opts = {};
  if (arg0 && typeof arg0 === 'object' && typeof arg0.createAnimeToonMaterial !== 'function' && ('isRemote' in arg0 || 'materials' in arg0 || 'lod' in arg0)) {
    opts = arg0;
    materials = opts.materials || null;
  } else {
    materials = arg0 || null;
    opts = arg1 && typeof arg1 === 'object' ? arg1 : {};
  }
  const isRemote = Boolean(opts.isRemote);

  const toonMat = enamel(getSharedToonAtlasMat(materials));
  const lampMat = getSharedLampMat();
  const proto = getEBikePrototype();

  const root = new THREE.Group();
  root.name = 'EBike';

  // 翘头绕后轮着地点旋转：pitch 放在后轴下方（z = -0.64），lean 再挪回原位
  const pitch = new THREE.Group();
  pitch.position.set(0, 0, -0.64);
  root.add(pitch);

  // lean 与 frontFork 使用 THREE.Bone，兼容 Group 全部操作并直接驱动 2 骨骼合批灯组
  const lean = new THREE.Bone();
  lean.position.set(0, 0, 0.64);
  pitch.add(lean);

  const frontFork = new THREE.Bone();
  frontFork.position.set(0, 0, 0.62);
  lean.add(frontFork);

  // 1. 主车体（含外卖箱，唯一实时阴影投射件 shadows = 1，远端严禁投射实时阴影）
  const bodyMesh = new THREE.Mesh(proto.bodyGeo, toonMat);
  bodyMesh.name = 'EBikeBody';
  bodyMesh.castShadow = !isRemote;
  bodyMesh.receiveShadow = true;
  lean.add(bodyMesh);

  // 2. 前叉与龙头
  const forkMesh = new THREE.Mesh(proto.forkGeo, toonMat);
  forkMesh.name = 'EBikeFork';
  forkMesh.castShadow = false;
  forkMesh.receiveShadow = true;
  frontFork.add(forkMesh);

  // 3-4. 前后车轮（共享同一份 BufferGeometry）
  const frontWheel = new THREE.Mesh(proto.wheelGeo, toonMat);
  frontWheel.name = 'EBikeFrontWheel';
  frontWheel.position.set(0, WHEEL_R, 0.02);
  frontWheel.castShadow = false;
  frontWheel.receiveShadow = true;
  frontFork.add(frontWheel);

  const rearWheel = new THREE.Mesh(proto.wheelGeo, toonMat);
  rearWheel.name = 'EBikeRearWheel';
  rearWheel.position.set(0, WHEEL_R, -0.64);
  rearWheel.castShadow = false;
  rearWheel.receiveShadow = true;
  lean.add(rearWheel);

  // 5. 停车撑（挂载 root，停车时放下）
  const kickstand = new THREE.Mesh(proto.kickstandGeo, toonMat);
  kickstand.name = 'EBikeKickstand';
  kickstand.position.set(-0.16, 0.18, -0.2);
  kickstand.rotation.set(0.35, 0, 0.45);
  kickstand.castShadow = false;
  kickstand.receiveShadow = true;
  root.add(kickstand);

  // 绑定 2 骨骼 SkinnedMesh（lampsMesh & 本机 fxGlowMesh 共享同一 Skeleton，避免重复 boneTexture 上传）
  root.updateMatrixWorld(true);
  const lampBones = [lean, frontFork];
  const lampSkeleton = new THREE.Skeleton(lampBones);
  const lampsGeo = createDynamicColorGeometryShell(proto.lampsTpl.geo);
  const lampsMesh = new THREE.SkinnedMesh(lampsGeo, lampMat);
  lampsMesh.name = 'EBikeLamps';
  lampsMesh.castShadow = false;
  lampsMesh.receiveShadow = false;
  lampsMesh.frustumCulled = false;
  lampsMesh.bind(lampSkeleton);
  lean.add(lampsMesh);

  // 6. 灯光特效：本机用 fxGlowMesh（光锥+光晕+双闪光环）+ SpotLight；远端 0 SpotLight 改用 createGroundBeamPatch
  let fxGlowMesh = null;
  let fxGlowGeo = null;
  let headSpot = null;
  let groundBeam = null;

  if (!isRemote) {
    fxGlowGeo = createDynamicColorGeometryShell(proto.fxGlowTpl.geo);
    fxGlowMesh = new THREE.SkinnedMesh(fxGlowGeo, getSharedFxGlowMat());
    fxGlowMesh.name = 'EBikeFxGlow';
    fxGlowMesh.castShadow = false;
    fxGlowMesh.receiveShadow = false;
    fxGlowMesh.frustumCulled = false;
    fxGlowMesh.visible = false;
    fxGlowMesh.userData.skipAnimeOutline = true;
    fxGlowMesh.userData.keepWorldLayer = true;
    fxGlowMesh.bind(lampSkeleton);
    lean.add(fxGlowMesh);

    headSpot = new THREE.SpotLight(0xfff1cc, 0, 26, Math.PI * 0.22, 0.55, 1.4);
    headSpot.position.set(0, 1.1, 0.14);
    headSpot.castShadow = false;
    headSpot.visible = true;
    const headSpotTarget = new THREE.Object3D();
    headSpotTarget.position.set(0, 0.0, 9.5);
    headSpotTarget.userData.keepWorldLayer = true;
    frontFork.add(headSpot, headSpotTarget);
    headSpot.target = headSpotTarget;
  } else {
    groundBeam = createGroundBeamPatch(2.2, 6.5, 0xfff1cc, 0.30, { y: 0.03 });
    groundBeam.position.set(0, 0.03, 0.16);
    groundBeam.visible = false;
    groundBeam.userData.keepWorldLayer = true;
    frontFork.add(groundBeam);
  }

  // 7. 车底假影贴片（LOD0 隐藏由实时阴影负责；LOD1 启用接管投影）
  const blobShadow = createBlobShadow(0.42, 0.85, 0.38);
  blobShadow.position.set(0, 0.02, -0.18);
  blobShadow.visible = false;
  root.add(blobShadow);

  // 座位挂点（主驾 z=-0.10，后座 z=-0.48，与外卖箱前端 z=-0.74 保持充足间距）
  const riderMount = new THREE.Group();
  riderMount.name = 'RiderMount';
  riderMount.position.set(0, 0, -0.1);
  lean.add(riderMount);

  const pillionMount = new THREE.Group();
  pillionMount.name = 'PillionMount';
  pillionMount.position.set(0, 0, -0.48);
  lean.add(pillionMount);

  const seats = [
    { id: 0, name: '驾驶位', role: 'driver', mount: riderMount, eyeOffset: new THREE.Vector3(0, 1.56, 0.04) },
    { id: 1, name: '后座', role: 'passenger', mount: pillionMount, eyeOffset: new THREE.Vector3(0, 1.54, 0.02) },
  ];

  // ---------- 车灯与双闪控制（脏检查，仅状态变化时刷新顶点色） ----------
  const HAZARD_PERIOD = 0.74; // ~1.35 Hz（亮 0.38s / 灭 0.36s）
  const HAZARD_ON_TIME = 0.38;
  const lightState = { headlightsOn: false, braking: false, hazardsOn: false, hazardClock: 0, isNight: false, lod: 0 };
  let lastLightSig = '';

  // 兼容旧版 lights.{head,tail,hazard}.color 探测句柄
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

    const headHex = on ? 0xfff8dc : 0x6e737a;
    const tailHex = brake ? 0xff1e14 : on ? 0xff3b30 : 0x6e1f1c;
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
    lc.needsUpdate = true;

    if (fxGlowMesh && fxGlowGeo) {
      const anyFx = on || hazardLit;
      fxGlowMesh.visible = anyFx;
      if (anyFx) {
        const fc = fxGlowGeo.attributes.color;
        const fr = proto.fxGlowTpl.ranges;
        fillColorRange(fc, fr.headBeam, 0xfff5d6, on ? (night ? 0.2 : 0.09) : 0);
        fillColorRange(fc, fr.headGlow, 0xfff8dc, on ? (night ? 0.55 : 0.28) : 0);
        const hMul = hazardLit ? (night ? 0.88 : 0.65) : 0;
        fillColorRange(fc, fr.hazardGlowRear, 0xffb830, hMul);
        fillColorRange(fc, fr.hazardGlowFront, 0xffb830, hMul);
        fc.needsUpdate = true;
      }
    }

    if (headSpot) {
      const spotIntensity = on && lod === 0 ? (night ? 18.0 : 4.5) : 0;
      headSpot.visible = true;
      headSpot.intensity = spotIntensity > 0.01 ? spotIntensity : 0;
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
    const lv = level >= 1 ? 1 : 0;
    lightState.lod = lv;
    const isLod0 = lv === 0;
    bodyMesh.castShadow = !isRemote && isLod0;
    bodyMesh.geometry = isLod0 ? proto.bodyGeo : distantAssembly(proto.bodyGeo);
    forkMesh.geometry = isLod0 ? proto.forkGeo : distantAssembly(proto.forkGeo);
    rearWheel.geometry = frontWheel.geometry = isLod0
      ? proto.wheelGeo
      : distantBikeWheel(proto.wheelGeo, WHEEL_R, 'ebike', WHITE_U, WHITE_V);
    blobShadow.visible = false;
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
        const dRot = (stateIn.speed * dt) / WHEEL_R;
        frontWheel.rotation.x += dRot;
        rearWheel.rotation.x += dRot;
      }
      if (typeof stateIn.parked === 'boolean') kickstand.visible = stateIn.parked;
    }
    updateLights(dt, stateIn);
  }

  let disposed = false;
  function detachSharedShellAttrs(shellGeo) {
    if (!shellGeo) return;
    shellGeo.deleteAttribute('position');
    shellGeo.deleteAttribute('normal');
    shellGeo.deleteAttribute('uv');
    shellGeo.deleteAttribute('skinIndex');
    shellGeo.deleteAttribute('skinWeight');
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    // 在 safeDisposeInstance 调用 dispose() 前剥离共享原型属性，避免 gl.deleteBuffer() 销毁其他活跃电动车共享 VBO
    detachSharedShellAttrs(lampsGeo);
    detachSharedShellAttrs(fxGlowGeo);
    safeDisposeInstance(root);
    lampSkeleton.dispose?.();
  }

  applyLights();
  if (Number.isFinite(opts.lod) && opts.lod > 0) setLod(opts.lod);

  // 确保主体参与动漫描边，特效/假影跳过描边
  bodyMesh.userData.skipAnimeOutline = false;
  forkMesh.userData.skipAnimeOutline = false;
  frontWheel.userData.skipAnimeOutline = false;
  rearWheel.userData.skipAnimeOutline = false;
  kickstand.userData.skipAnimeOutline = false;
  lampsMesh.userData.skipAnimeOutline = false;

  return {
    group: root,
    lod0Group: frontFork,
    blobShadow,
    riderPose: { ...EBIKE_RIDER_POSE },
    handlebarGrips: EBIKE_GRIPS,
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

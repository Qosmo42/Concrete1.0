import { modelPlates } from './VehiclePlates.js';
import * as THREE from 'three';
import { distantAssembly, distantBikeWheel, mergeMotorcycleParts } from './MotorcycleDetail.js';
import { Relief, roadWheel } from './VehicleDetails.js';
import { enamel } from './VehicleFinish.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  getOrCreateCached,
  markShared,
  createBlobShadow,
  applySkyBounce,
  safeDisposeInstance,
} from './ProceduralAssetUtils.js';

/**
 * 九号电动踏板（Ninebot M95c / MMAX 赛博都市精雕版）— 联机无损合批资产
 *
 * 视觉特征：
 * - 凌厉几何切面赛博前脸护盾（ExtrudeGeometry 3D 塑形）、标志性 U/C 形霓虹日行灯环 + 中央矩阵 LED 大灯
 * - 悬浮宽屏彩色数字仪表（CanvasTexture 高清读数）+ 露骨赛博车把 + 隐藏式后扶手
 * - 纯平宽大脚踏板 + 人体工学双段运动坐垫 + 粗壮后平叉 + 双外露青柠弹簧后避震
 * - 20 段饱满运动宽胎 + 5 辐切面轮毂 + 镂空通风刹车碟盘 + 利落短尾与「桂B·09266」绿白电驴牌照
 * - 实时无刷新潮改：涂装切换（按色号共享缓存材质，零 Geometry 克隆）、车底霓虹氛围灯（0 实时光源）、
 *   熏黑竞技风挡、运动尾翼、以及 1.1s 蓝牙感应解锁迎宾灯效（pulseUnlock）
 *
 * 硬性指标红线（docs/MULTIPLAYER_ASSET_SPEC.md §2.2）：
 * - visMeshes <= 8（默认 7，骑行 6，全改件开启仍 <= 7），tris <= 4,000，maxPartTris <= 2,500
 * - uniqueMats <= 4（bodyPaintMat + chassisAtlasMat + fxGlowMat + blobShadow），shadows <= 1
 * - isRemote: false 至多 1 盏 SpotLight（关灯 visible = false）；isRemote: true 严格 0 动态光源
 */

const WHEEL_R = 0.25;

export const NINEBOT_DIMS = Object.freeze({
  width: 0.72,
  length: 1.88,
  height: 1.08,
  halfW: 0.36,
  halfL: 0.94,
  wheelBase: 1.32,
  wheelR: WHEEL_R,
  seatY: 0.78,
  radius: 0.36,
});

export const NINEBOT_PAINTS = Object.freeze({
  cloud_white: Object.freeze({
    id: 'cloud_white',
    name: '云白青柠',
    body: 0xf4f6f9,
    hex: '#f4f6f9',
    frame: 0x181c24,
    accent: 0xccf73a,
    accentHex: '#ccf73a',
    drl: 0xccf73a,
  }),
  matte_black: Object.freeze({
    id: 'matte_black',
    name: '暗夜炭黑',
    body: 0x222732,
    hex: '#222732',
    frame: 0x12151c,
    accent: 0xccf73a,
    accentHex: '#ccf73a',
    drl: 0xccf73a,
  }),
  bauhinia_pink: Object.freeze({
    id: 'bauhinia_pink',
    name: '紫荆潮粉',
    body: 0xf48fb1,
    hex: '#f48fb1',
    frame: 0x1e222d,
    accent: 0xffd166,
    accentHex: '#ffd166',
    drl: 0xff94c2,
  }),
  liuzhou_red: Object.freeze({
    id: 'liuzhou_red',
    name: '柳州赤焰',
    body: 0xe63946,
    hex: '#e63946',
    frame: 0x181c24,
    accent: 0xffd166,
    accentHex: '#ffd166',
    drl: 0xff6b57,
  }),
  cyber_jade: Object.freeze({
    id: 'cyber_jade',
    name: '赛博柳青',
    body: 0x2ec4b6,
    hex: '#2ec4b6',
    frame: 0x181c24,
    accent: 0xccf73a,
    accentHex: '#ccf73a',
    drl: 0x5ff5e8,
  }),
});

const UNDERGLOW_COLORS = Object.freeze({
  none: 0x000000,
  lime: 0xccf73a,
  cyan: 0x00f0ff,
  pink: 0xff4db8,
});

const NINEBOT_RIDER_POSE = Object.freeze({
  style: 'scooter',
  seatY: 0.78,
  seatZ: -0.22,
  torsoPitch: 0.05,
  handY: 0.991,
  handZ: 0.453,
  handSpread: 0.27,
  footY: 0.28,
  footZ: 0.22,
  footSpread: 0.17,
  fpEyeY: 1.54,
  fpEyeZ: -0.09,
});

const NINEBOT_GRIPS = Object.freeze({
  left: Object.freeze([0.27, 0.991, -0.107]),
  right: Object.freeze([-0.27, 0.991, -0.107]),
});

// ---------- 模块级缓存池（Zero Duplicate Allocation） ----------
const PROTO_CACHE = new Map();
const TEX_CACHE = new Map();
const CHASSIS_MAT_BY_LIB = new WeakMap();
const PAINT_MATS_BY_LIB = new WeakMap();
const FALLBACK_PAINT_MATS = new Map();
let fallbackChassisMat = null;
let sharedFxGlowMat = null;

// 512x512 综合图集分区（宽屏数字仪表 + 桂B·09266 电驴牌照 + 熏黑风挡高光 + 纯白顶点色区）
const WHITE_U = 0.9;
const WHITE_V = 0.5;

function getNinebotAtlasTexture() {
  return getOrCreateCached(TEX_CACHE, 'ninebotAtlas_v1', () => {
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
      // 全底纯白（右侧 x >= 416 为纯白顶点色采样区）
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, 512, 512);

      // --- 区域 A（左上 0..256, 0..256 -> UV u:[0,0.5], v:[0.5,1]）：悬浮宽屏数字 LCD 仪表 ---
      g.save();
      g.fillStyle = '#090d14';
      g.fillRect(0, 0, 256, 256);
      // 仪表细边线框
      g.strokeStyle = '#253142';
      g.lineWidth = 6;
      g.strokeRect(8, 8, 240, 240);
      // 顶部霓虹青柠弧形功率条
      g.strokeStyle = '#1f2b3a';
      g.lineWidth = 14;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(128, 134, 86, Math.PI * 1.14, Math.PI * 1.86);
      g.stroke();
      g.strokeStyle = '#ccf73a';
      g.lineWidth = 14;
      g.beginPath();
      g.arc(128, 134, 86, Math.PI * 1.14, Math.PI * 1.68);
      g.stroke();
      // 左上角 BT 蓝牙感应标识 & READY 绿灯
      g.fillStyle = '#38d9ff';
      g.font = '700 18px "SF Pro Display","PingFang SC",sans-serif';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText('BT', 24, 34);
      g.fillStyle = '#ccf73a';
      g.textAlign = 'right';
      g.fillText('READY', 232, 34);
      // 数字由前叉上的两个独立 UV 窗口显示。
      g.textAlign = 'center';
      g.fillStyle = '#8fa3bc';
      g.font = '700 20px "SF Pro Display",sans-serif';
      g.fillText('KM/H · SPORT', 128, 178);
      // 底部电量条（98%）+ NINEBOT 字标
      g.fillStyle = '#1b2432';
      g.fillRect(24, 206, 136, 18);
      g.fillStyle = '#ccf73a';
      for (let i = 0; i < 6; i++) {
        g.fillRect(28 + i * 21, 209, 17, 12);
      }
      g.fillStyle = '#ccf73a';
      g.font = '700 18px "SF Pro Display",sans-serif';
      g.textAlign = 'right';
      g.fillText('98%', 232, 216);
      g.restore();

      // --- 区域 B（左下 0..256, 256..512 -> UV u:[0,0.5], v:[0,0.5]）：绿白电驴车牌「桂B·09266」 ---
      g.save();
      g.translate(0, 256);
      g.fillStyle = '#f6faf7';
      g.fillRect(0, 0, 256, 256);
      // 外绿框
      g.strokeStyle = '#118a4e';
      g.lineWidth = 10;
      g.strokeRect(10, 12, 236, 232);
      // 顶部绿白渐变/绿底「广西 · 柳州」区
      g.fillStyle = '#118a4e';
      g.fillRect(15, 17, 226, 74);
      g.fillStyle = '#ffffff';
      g.font = '800 34px "PingFang SC","Microsoft YaHei",sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('广西 · 柳州', 128, 54);
      // 牌照号「桂B·09266」
      g.fillStyle = '#0c5c34';
      g.font = '900 48px "PingFang SC","Microsoft YaHei","DIN Alternate",sans-serif';
      g.fillText(modelPlates.ninebot, 128, 168);
      // 安装铆钉小圆点
      g.fillStyle = '#118a4e';
      for (const bx of [36, 220]) {
        g.beginPath();
        g.arc(bx, 112, 5, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();

      // --- 区域 C（中上 268..396, 0..256 -> UV u:[0.523,0.773], v:[0.5,1]）：熏黑竞技风挡高光 ---
      g.save();
      g.translate(268, 0);
      const wg = g.createLinearGradient(0, 0, 0, 256);
      wg.addColorStop(0, '#2a384c');
      wg.addColorStop(0.55, '#192332');
      wg.addColorStop(1, '#101620');
      g.fillStyle = wg;
      g.fillRect(0, 0, 128, 256);
      // 动漫斜向玻璃高光带
      g.fillStyle = 'rgba(215, 240, 255, 0.24)';
      g.beginPath();
      g.moveTo(18, 0);
      g.lineTo(54, 0);
      g.lineTo(14, 256);
      g.lineTo(0, 256);
      g.closePath();
      g.fill();
      g.fillStyle = 'rgba(215, 240, 255, 0.13)';
      g.beginPath();
      g.moveTo(68, 0);
      g.lineTo(84, 0);
      g.lineTo(44, 256);
      g.lineTo(28, 256);
      g.closePath();
      g.fill();
      // 细微顶缘高光
      g.fillStyle = 'rgba(204, 247, 58, 0.35)';
      g.fillRect(0, 0, 128, 6);
      g.restore();
      // The badge shares the unused lower centre of the instrument atlas.
      g.save();
      g.fillStyle = '#27323c';
      g.fillRect(266, 300, 137, 40);
      g.fillStyle = '#f1f5ef';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'italic 900 26px sans-serif';
      g.fillText('NINEBOT', 335, 320, 122);
      g.font = '900 38px sans-serif';
      for (let i = 0; i < 10; i++) {
        const x = 266 + (i % 5) * 30,
          y = 352 + Math.floor(i / 5) * 54;
        g.fillStyle = '#090d14';
        g.fillRect(x, y, 30, 54);
        g.fillStyle = '#eef9f6';
        g.fillText(String(i), x + 15, y + 27, 22);
      }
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
 * 共享叠加 LED / 光晕 / 车底氛围灯 / 光束四合一 DataTexture（256×64，零 document 依赖）：
 * - x ∈ [0, 15]    (u ∈ [0.00, 0.0625])：纯白实心 LED 贴区（日行灯环/矩阵大灯/尾灯条/转向灯）
 * - x ∈ [16, 79]   (u ∈ [0.0625, 0.3125])：柔和径向衰减光晕（灯晕、双闪晕、车底氛围灯）
 * - x ∈ [80, 127]  (u ∈ [0.3125, 0.50])：本机 3D 圆锥前照光束（v=1 近端最亮，v=0 远端渐隐）
 * - x ∈ [128, 255] (u ∈ [0.50, 1.00])：远端地面扇形柔边假光斑（v=0 车头近端 → v=1 远端渐隐，四边留纯零边距）
 */
function getFxGlowAtlasTexture() {
  return getOrCreateCached(TEX_CACHE, 'ninebotFxGlowAtlas_v2', () => {
    const w = 256;
    const h = 64;
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) / h;
      for (let x = 0; x < w; x++) {
        let a = 0;
        if (x < 16) {
          a = 1;
        } else if (x < 80) {
          const u = (x - 16 + 0.5) / 64;
          const d = Math.min(1, Math.hypot(u - 0.5, v - 0.5) * 2.08);
          const t = 1 - d;
          a = t * t * t;
        } else if (x < 128) {
          a = Math.pow(Math.max(0, Math.min(1, v)), 1.55);
        } else {
          // 远端地面扇形柔边假光斑：v=0 为车头近端，v=1 为远端；四边留 3% 纯零边距 + 高阶衰减，杜绝线性→sRGB 伽马硬边
          const u = (x - 128 + 0.5) / 128;
          const pad = 0.03;
          if (u > pad && u < 1 - pad && v > pad && v < 1 - pad) {
            const vn = (v - pad) / (1 - pad * 2);
            const halfW = 0.14 + 0.31 * Math.pow(vn, 0.78);
            const lateral = Math.min(1, Math.abs(u - 0.5) / Math.max(1e-3, halfW));
            const s = 1 - lateral * lateral;
            const side = s * s * s;
            const nt = Math.min(1, vn / 0.18);
            const nearFade = nt * nt * (3 - 2 * nt);
            const farFade = Math.pow(1 - vn, 2.2);
            a = side * nearFade * farFade;
          }
        }
        const o = (y * w + x) * 4;
        data[o] = 255;
        data[o + 1] = 255;
        data[o + 2] = 255;
        data[o + 3] = Math.round(Math.max(0, Math.min(1, a)) * 255);
      }
    }
    const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    tex.name = 'NinebotFxGlowAtlas';
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  });
}

function getSharedChassisAtlasMat(materials) {
  const atlas = getNinebotAtlasTexture();
  if (!materials || typeof materials.createAnimeToonMaterial !== 'function') {
    if (!fallbackChassisMat) {
      fallbackChassisMat = markShared(new THREE.MeshToonMaterial({ color: 0xffffff, map: atlas, vertexColors: true }));
    }
    return fallbackChassisMat;
  }
  if (CHASSIS_MAT_BY_LIB.has(materials)) return CHASSIS_MAT_BY_LIB.get(materials);
  const m = materials.createAnimeToonMaterial(0xffffff, { map: atlas });
  applySkyBounce(m);
  m.vertexColors = true;
  m.needsUpdate = true;
  markShared(m);
  CHASSIS_MAT_BY_LIB.set(materials, m);
  return m;
}

function resolvePaintKey(key) {
  if (typeof key === 'string' && Object.hasOwn(NINEBOT_PAINTS, key)) return key;
  return 'cloud_white';
}

function getSharedPaintMat(materials, paintKey) {
  const key = resolvePaintKey(paintKey);
  const paint = NINEBOT_PAINTS[key];
  if (!materials || typeof materials.createAnimeToonMaterial !== 'function') {
    if (!FALLBACK_PAINT_MATS.has(key)) {
      FALLBACK_PAINT_MATS.set(
        key,
        markShared(new THREE.MeshToonMaterial({ color: paint.body, vertexColors: true }))
      );
    }
    return FALLBACK_PAINT_MATS.get(key);
  }
  let map = PAINT_MATS_BY_LIB.get(materials);
  if (!map) {
    map = new Map();
    PAINT_MATS_BY_LIB.set(materials, map);
  }
  if (map.has(key)) return map.get(key);
  const m = materials.createAnimeToonMaterial(paint.body);
  applySkyBounce(m);
  m.vertexColors = true;
  m.needsUpdate = true;
  markShared(m);
  map.set(key, m);
  return m;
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

// ---------- 曲面精雕几何工具 ----------
const _upY = new THREE.Vector3(0, 1, 0);
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _qRod = new THREE.Quaternion();
const _mRod = new THREE.Matrix4();
const _sOne = new THREE.Vector3(1, 1, 1);

function sbox(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function cylX(r, len, x, y, z, segs = 10) {
  const g = new THREE.CylinderGeometry(r, r, len, segs);
  g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

function rod(p0, p1, r0, r1 = r0, segs = 6) {
  _vA.set(p0[0], p0[1], p0[2]);
  _vB.set(p1[0], p1[1], p1[2]);
  _vDir.subVectors(_vB, _vA);
  const len = Math.max(0.002, _vDir.length());
  _vDir.divideScalar(len);
  _vMid.addVectors(_vA, _vB).multiplyScalar(0.5);
  const g = new THREE.CylinderGeometry(r1, r0, len, segs);
  if (_vDir.y < -0.9999) {
    _qRod.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  } else {
    _qRod.setFromUnitVectors(_upY, _vDir);
  }
  _mRod.compose(_vMid, _qRod, _sOne);
  g.applyMatrix4(_mRod);
  return g;
}

function curvedTube(points, radius, tubularSegs = 8, radialSegs = 4) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  return new THREE.TubeGeometry(curve, tubularSegs, radius, radialSegs, false);
}

function extrudeSide(shape, width, { bevel = 0.018, bevelSize = bevel, curveSegs = 5, xCenter = 0, deform = null } = {}) {
  const innerDepth = Math.max(0.004, width - bevel * 2);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: bevel > 0.0005,
    bevelThickness: bevel,
    bevelSize,
    bevelSegments: 1,
    curveSegments: Math.min(6, curveSegs),
    steps: 1,
  });
  g.translate(0, 0, -innerDepth * 0.5);
  g.rotateY(-Math.PI / 2); // shapeX -> +Z, shapeY -> +Y
  if (xCenter) g.translate(xCenter, 0, 0);
  if (typeof deform === 'function') {
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const res = deform(pos.getX(i), pos.getY(i), pos.getZ(i));
      if (res) pos.setXYZ(i, res[0], res[1], res[2]);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
  }
  return g;
}

function extrudeFront(shape, thickness, { bevel = 0.014, bevelSize = bevel, curveSegs = 5, zCenter = 0, deform = null } = {}) {
  const innerDepth = Math.max(0.004, thickness - bevel * 2);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: bevel > 0.0005,
    bevelThickness: bevel,
    bevelSize,
    bevelSegments: 1,
    curveSegments: Math.min(6, curveSegs),
    steps: 1,
  });
  g.translate(0, 0, -innerDepth * 0.5 + zCenter);
  if (typeof deform === 'function') {
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const res = deform(pos.getX(i), pos.getY(i), pos.getZ(i));
      if (res) pos.setXYZ(i, res[0], res[1], res[2]);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
  }
  return g;
}

function smoothFender(radius, width, thickness, startAngle, endAngle, yCenter, zCenter, bevel = 0.006, segs = 8) {
  const rIn = radius - thickness * 0.5;
  const rOut = radius + thickness * 0.5;
  const shape = new THREE.Shape();
  for (let i = 0; i <= segs; i++) {
    const a = startAngle + (endAngle - startAngle) * (i / segs);
    const sz = zCenter + Math.sin(a) * rOut;
    const sy = yCenter + Math.cos(a) * rOut;
    if (i === 0) shape.moveTo(sz, sy);
    else shape.lineTo(sz, sy);
  }
  for (let i = segs; i >= 0; i--) {
    const a = startAngle + (endAngle - startAngle) * (i / segs);
    const sz = zCenter + Math.sin(a) * rIn;
    const sy = yCenter + Math.cos(a) * rIn;
    shape.lineTo(sz, sy);
  }
  shape.closePath();
  return extrudeSide(shape, width, { bevel, bevelSize: bevel * 0.75, curveSegs: 4 });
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

function remapUvRect(geo, uMin, uMax, vMin, vMax) {
  const uv = geo.attributes.uv;
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uMin + uv.getX(i) * (uMax - uMin), vMin + uv.getY(i) * (vMax - vMin));
  }
  uv.needsUpdate = true;
  return geo;
}

function mergeAtlasParts(entries, name) {
  const prepared = entries.map((e) => {
    if (!e.keepUv) setConstantUv(e.geo, WHITE_U, WHITE_V);
    return {
      geo: e.geo,
      color: e.color,
      nearOnly: e.nearOnly,
      keepAtDistance: e.keepAtDistance,
      keepUv: true,
      disposeSource: true,
    };
  });
  return mergeMotorcycleParts(prepared, { name });
}

function mergePaintParts(entries, name) {
  return mergeMotorcycleParts(
    entries.map((e) => ({ geo: e.geo, color: e.color ?? 0xffffff, keepUv: false, disposeSource: true })),
    { name }
  );
}

/**
 * 构建带单网格动态顶点色的 LED / 氛围灯 / 光束合批模板（挂载于 lean，零骨骼开销）。
 */
function buildFxTemplate(groups, name) {
  const parts = [];
  const ranges = {};
  let cursor = 0;

  for (const grp of groups) {
    const start = cursor;
    for (const item of grp.items) {
      let g = item.geo.index ? item.geo.toNonIndexed() : item.geo.clone();
      item.geo.dispose();
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) setConstantUv(g, 0.03, 0.5);
      for (const k of Object.keys(g.attributes)) {
        if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
      }
      const vCount = g.attributes.position.count;
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(vCount * 3), 3));
      parts.push(g);
      cursor += vCount;
    }
    ranges[grp.rangeKey] = [start, cursor];
  }

  const geo = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
  if (parts.length > 1) for (const p of parts) p.dispose();
  geo.name = name;
  geo.computeBoundingBox();
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.65, 0.4), 6.2);
  return { geo, ranges };
}

function createDynamicColorShell(tplGeo) {
  const g = new THREE.BufferGeometry();
  g.name = tplGeo.name;
  g.setAttribute('position', tplGeo.attributes.position);
  g.setAttribute('normal', tplGeo.attributes.normal);
  if (tplGeo.attributes.uv) g.setAttribute('uv', tplGeo.attributes.uv);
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

// ===========================================================================
// 九号 M95c / MMAX 原型构建（模块级共享缓存，仅计算 1 次）
// ===========================================================================
function getNinebotPrototype() {
  return getOrCreateCached(PROTO_CACHE, 'ninebot_m95c_v1', () => {
    const R = WHEEL_R; // 0.25
    const REAR_Z = -0.66;
    const FORK_Z = 0.56;
    const FRONT_AXLE_LOCAL_Z = 0.1; // world +0.66 -> wheelBase = 1.32

    const COL = {
      frame: 0x181c24,
      frameDeep: 0x12151c,
      mask: 0x11151d,
      gunmetal: 0x2f3644,
      alu: 0xb9c3d0,
      seat: 0x1e222b,
      seatTrim: 0x2d3340,
      lime: 0xccf73a,
      tire: 0x181a20,
      rim: 0x353c4a,
      disc: 0xcbd3df,
      caliper: 0xd94338,
      paintHi: 0xffffff,
      paintShade: 0xe9eef4,
      paintBracket: 0x202530,
    };

    // -----------------------------------------------------------------------
    // 1. 可换色涂装壳（bodyPaintBaseGeo + bodyPaintSpoilerGeo，通过切换 geometry 零增 Draw Call）
    // -----------------------------------------------------------------------
    const makePaintEntries = (withSpoiler) => {
      // 1a. 凌厉赛博都市前护盾（ExtrudeFront + 三维 V 形锋锐折角与后掠塑形）
      const shieldShape = new THREE.Shape();
      shieldShape.moveTo(-0.135, 0.875);
      shieldShape.lineTo(0, 0.895);
      shieldShape.lineTo(0.135, 0.875);
      shieldShape.lineTo(0.215, 0.72);
      shieldShape.lineTo(0.222, 0.52);
      shieldShape.lineTo(0.195, 0.295);
      shieldShape.lineTo(0.11, 0.27);
      shieldShape.lineTo(-0.11, 0.27);
      shieldShape.lineTo(-0.195, 0.295);
      shieldShape.lineTo(-0.222, 0.52);
      shieldShape.lineTo(-0.215, 0.72);
      shieldShape.closePath();

      const frontFairingGeo = extrudeFront(shieldShape, 0.072, {
        bevel: 0.015,
        bevelSize: 0.013,
        curveSegs: 4,
        zCenter: 0,
        deform: (x, y, z) => {
          const t = THREE.MathUtils.clamp((y - 0.27) / 0.625, 0, 1);
          const rakeZ = 0.45 + t * 0.165 + Math.sin(t * Math.PI) * 0.032;
          const vNose = -Math.abs(x) * 0.34 - 0.68 * x * x;
          return [x, y, z + rakeZ + vNose];
        },
      });

      // 1b. 前脸额眉切面导流罩（在黑色灯眶上方形成犀利机甲眉骨）
      const browShape = new THREE.Shape();
      browShape.moveTo(-0.155, 0.845);
      browShape.lineTo(0, 0.815);
      browShape.lineTo(0.155, 0.845);
      browShape.lineTo(0.125, 0.905);
      browShape.lineTo(0, 0.918);
      browShape.lineTo(-0.125, 0.905);
      browShape.closePath();
      const browGeo = extrudeFront(browShape, 0.044, {
        bevel: 0.008,
        curveSegs: 3,
        zCenter: 0,
        deform: (x, y, z) => [x, y, z + 0.618 - Math.abs(x) * 0.28 + (y - 0.82) * 0.15],
      });

      // 1c. 一体化锐利楔形车身侧壳（从平踏后缘凌厉上挑至短尾，告别方砖与外卖箱！）
      const sidePanelShape = new THREE.Shape();
      sidePanelShape.moveTo(0.06, 0.33);
      sidePanelShape.lineTo(-0.04, 0.64);
      sidePanelShape.lineTo(-0.22, 0.725);
      sidePanelShape.lineTo(-0.62, 0.755);
      sidePanelShape.lineTo(-0.83, 0.715);
      sidePanelShape.lineTo(-0.81, 0.61);
      sidePanelShape.lineTo(-0.56, 0.565);
      sidePanelShape.lineTo(-0.34, 0.47);
      sidePanelShape.lineTo(-0.22, 0.31);
      sidePanelShape.lineTo(0.06, 0.265);
      sidePanelShape.closePath();

      const sideShellGeo = extrudeSide(sidePanelShape, 0.39, {
        bevel: 0.02,
        bevelSize: 0.017,
        curveSegs: 4,
        deform: (x, y, z) => {
          // 中段饱满收腰，尾部利落锐削收尖
          let sx = 1.0;
          if (z > -0.05) sx = THREE.MathUtils.lerp(1.0, 0.9, THREE.MathUtils.clamp((z + 0.05) / 0.12, 0, 1));
          else if (z < -0.52) sx = THREE.MathUtils.lerp(1.0, 0.52, THREE.MathUtils.clamp((-0.52 - z) / 0.32, 0, 1));
          // 上缘微内倾形成赛博刀锋腰线
          const waist = 1.0 - Math.max(0, (y - 0.56) * 0.22);
          return [x * sx * waist, y, z];
        },
      });

      // 1d. 踏板两侧锋锐涂装侧裙护板（L + R）
      const skirtShape = new THREE.Shape();
      skirtShape.moveTo(0.45, 0.27);
      skirtShape.lineTo(0.05, 0.27);
      skirtShape.lineTo(-0.02, 0.195);
      skirtShape.lineTo(0.42, 0.195);
      skirtShape.closePath();
      const skirtL = extrudeSide(skirtShape, 0.042, { bevel: 0.007, xCenter: 0.188 });
      const skirtR = extrudeSide(skirtShape, 0.042, { bevel: 0.007, xCenter: -0.188 });

      // 1e. 侧肩进气导流风翼（L + R，增强三渲二机甲层次）
      const scoopL = sbox(0.036, 0.15, 0.13, 0.208, 0.62, 0.505, -0.22, 0.24, -0.08);
      const scoopR = sbox(0.036, 0.15, 0.13, -0.208, 0.62, 0.505, -0.22, -0.24, 0.08);

      const entries = [
        { geo: frontFairingGeo, color: COL.paintHi },
        { geo: browGeo, color: COL.paintHi },
        { geo: sideShellGeo, color: COL.paintHi },
        { geo: skirtL, color: COL.paintShade },
        { geo: skirtR, color: COL.paintShade },
        { geo: scoopL, color: COL.paintShade },
        { geo: scoopR, color: COL.paintShade },
      ];

      if (withSpoiler) {
        // 运动赛博尾翼（双碳黑支架 + 随车身同色上挑破风翼片 + 双侧小翼端板）
        const wingShape = new THREE.Shape();
        wingShape.moveTo(-0.21, 0);
        wingShape.lineTo(0, 0.016);
        wingShape.lineTo(0.21, 0);
        wingShape.lineTo(0.185, -0.022);
        wingShape.lineTo(0, -0.012);
        wingShape.lineTo(-0.185, -0.022);
        wingShape.closePath();
        const wingBlade = extrudeFront(wingShape, 0.105, {
          bevel: 0.006,
          curveSegs: 3,
          zCenter: 0,
          deform: (x, y, z) => [x, y + 0.875 + Math.abs(x) * 0.09 - z * 0.22, z - 0.835 - Math.abs(x) * 0.14],
        });
        entries.push(
          { geo: wingBlade, color: COL.paintHi },
          // 两侧锋利小翼端板
          { geo: sbox(0.016, 0.068, 0.135, 0.212, 0.892, -0.855, 0.22, -0.08, -0.1), color: COL.paintHi },
          { geo: sbox(0.016, 0.068, 0.135, -0.212, 0.892, -0.855, 0.22, 0.08, 0.1), color: COL.paintHi },
          // 炭黑双支撑臂
          { geo: rod([0.095, 0.74, -0.74], [0.11, 0.865, -0.82], 0.014, 0.011, 6), color: COL.paintBracket },
          { geo: rod([-0.095, 0.74, -0.74], [-0.11, 0.865, -0.82], 0.014, 0.011, 6), color: COL.paintBracket }
        );
      }

      return entries;
    };

    const paintBaseGeo = mergePaintParts(makePaintEntries(false), 'NinebotPaintBase');
    const paintSpoilerGeo = mergePaintParts(makePaintEntries(true), 'NinebotPaintSpoiler');

    // -----------------------------------------------------------------------
    // 2. 炭黑骨架 + 平踏板 + 两段运动坐垫 + 隐藏扶手 + 双青柠后避震 + 粗壮后平叉 + 绿白车牌
    // -----------------------------------------------------------------------
    // 2a. 前脸内凹深炭黑大灯面罩（作为 U/C 日行灯与中央矩阵大灯的极高对比深色底框）
    const maskShape = new THREE.Shape();
    maskShape.moveTo(-0.145, 0.79);
    maskShape.lineTo(0, 0.772);
    maskShape.lineTo(0.145, 0.79);
    maskShape.lineTo(0.155, 0.565);
    maskShape.lineTo(0, 0.535);
    maskShape.lineTo(-0.155, 0.565);
    maskShape.closePath();
    const frontMaskGeo = extrudeFront(maskShape, 0.045, {
      bevel: 0.008,
      curveSegs: 3,
      zCenter: 0,
      deform: (x, y, z) => {
        const t = THREE.MathUtils.clamp((y - 0.535) / 0.255, 0, 1);
        return [x, y, z + 0.605 + t * 0.032 - Math.abs(x) * 0.26];
      },
    });

    // 2b. 人体工学两段运动坐垫（前低兜臀 y=0.78，后座微微上扬 y=0.835）
    const saddleShape = new THREE.Shape();
    saddleShape.moveTo(0.01, 0.745);
    saddleShape.quadraticCurveTo(-0.13, 0.795, -0.32, 0.785);
    saddleShape.quadraticCurveTo(-0.42, 0.835, -0.58, 0.842);
    saddleShape.quadraticCurveTo(-0.74, 0.842, -0.76, 0.795);
    saddleShape.lineTo(-0.72, 0.742);
    saddleShape.lineTo(-0.04, 0.715);
    saddleShape.closePath();
    const saddleGeo = extrudeSide(saddleShape, 0.315, {
      bevel: 0.022,
      bevelSize: 0.02,
      curveSegs: 4,
      deform: (x, y, z) => {
        const t = THREE.MathUtils.clamp((0.01 - z) / 0.76, 0, 1);
        const wFactor = t < 0.25 ? THREE.MathUtils.lerp(0.66, 1.0, t / 0.25) : THREE.MathUtils.lerp(1.0, 0.76, (t - 0.25) / 0.75);
        return [x * wFactor, y, z];
      },
    });

    // 2c. 隐藏贴合式运动后扶手（L + R 贴尾廓线）
    const grabL = curvedTube(
      [
        [0.145, 0.748, -0.52],
        [0.142, 0.758, -0.72],
        [0.092, 0.748, -0.81],
      ],
      0.012,
      5,
      4
    );
    const grabR = curvedTube(
      [
        [-0.145, 0.748, -0.52],
        [-0.142, 0.758, -0.72],
        [-0.092, 0.748, -0.81],
      ],
      0.012,
      5,
      4
    );

    // 2d. 粗壮压铸铝合金风格后平叉（L + R）
    const swingarmShape = new THREE.Shape();
    swingarmShape.moveTo(-0.16, 0.295);
    swingarmShape.lineTo(-0.67, 0.285);
    swingarmShape.lineTo(-0.70, 0.248);
    swingarmShape.lineTo(-0.66, 0.215);
    swingarmShape.lineTo(-0.16, 0.215);
    swingarmShape.closePath();
    const swingarmL = extrudeSide(swingarmShape, 0.038, { bevel: 0.006, curveSegs: 3, xCenter: 0.118 });
    const swingarmR = extrudeSide(swingarmShape, 0.038, { bevel: 0.006, curveSegs: 3, xCenter: -0.118 });

    // 2e. 后轮短贴合运动泥瓦
    const rearFenderGeo = smoothFender(R + 0.038, 0.148, 0.02, -1.18, 0.42, R, REAR_Z, 0.005, 6);

    // 2f. 绿白电驴车牌「桂B·09266」（精确 UV 映射图集左下区域 B）
    const plateGeo = new THREE.PlaneGeometry(0.165, 0.112);
    plateGeo.rotateY(Math.PI); // 朝向 -Z 车尾后方
    plateGeo.rotateX(-0.24);
    plateGeo.translate(0, 0.455, -0.962);
    remapUvRect(plateGeo, 0.02, 0.48, 0.02, 0.48);

    // 2f-2. 不透明嵌入式日行灯环 / 矩阵镜片 / 尾灯底片（确保车库 3D 棚拍去叠加层后仍保留完整九号前脸高颜值）
    const mkInlayQuad = (w, h, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const g = new THREE.PlaneGeometry(w, h);
      if (rx) g.rotateX(rx);
      if (ry) g.rotateY(ry);
      if (rz) g.rotateZ(rz);
      g.translate(x, y, z);
      return g;
    };
    const lampInlayEntries = [
      // 标志性青柠 C/U 日行灯底条
      { keepAtDistance:true,geo: mkInlayQuad(0.114, 0.017, 0.056, 0.768, 0.648, -0.14, 0.24, 0.08), color: COL.lime },
      { keepAtDistance:true,geo: mkInlayQuad(0.114, 0.017, -0.056, 0.768, 0.648, -0.14, -0.24, -0.08), color: COL.lime },
      { keepAtDistance:true,geo: mkInlayQuad(0.018, 0.184, 0.122, 0.668, 0.62, -0.14, 0.34, -0.04), color: COL.lime },
      { keepAtDistance:true,geo: mkInlayQuad(0.018, 0.184, -0.122, 0.668, 0.62, -0.14, -0.34, 0.04), color: COL.lime },
      { keepAtDistance:true,geo: mkInlayQuad(0.104, 0.016, 0.054, 0.568, 0.62, -0.14, 0.24, -0.12), color: COL.lime },
      { keepAtDistance:true,geo: mkInlayQuad(0.104, 0.016, -0.054, 0.568, 0.62, -0.14, -0.24, 0.12), color: COL.lime },
      // 中央双瞳矩阵透镜
      { keepAtDistance:true,geo: mkInlayQuad(0.044, 0.042, 0.032, 0.668, 0.648, -0.14, 0.12, 0), color: 0xe6f2ff },
      { keepAtDistance:true,geo: mkInlayQuad(0.044, 0.042, -0.032, 0.668, 0.648, -0.14, -0.12, 0), color: 0xe6f2ff },
      // 车尾红宝石尾灯条
      { keepAtDistance:true,geo: mkInlayQuad(0.186, 0.025, 0, 0.688, -0.853, 0.15, Math.PI, 0), color: 0xd92626 },
    ];

    // 2g. 双外露青柠弹簧后避震（每侧：黑减震芯 + 4 圈青柠荧光弹簧 + 气瓶罐）
    const shockEntries = [];
    for (const sx of [0.138, -0.138]) {
      const pBot = [sx, 0.29, -0.58];
      const pTop = [sx * 0.94, 0.605, -0.455];
      shockEntries.push(
        { geo: rod(pBot, pTop, 0.011, 0.012, 6), color: COL.alu },
        // 上下固定杯座
        { geo: rod(pTop, [sx * 0.955, 0.555, -0.475], 0.022, 0.02, 6), color: COL.gunmetal },
        { geo: rod(pBot, [sx * 0.99, 0.34, -0.56], 0.018, 0.02, 6), color: COL.gunmetal },
        // 外挂氮气罐（九号高端版标志细节）
        { geo: rod([sx * 1.12, 0.565, -0.515], [sx * 1.12, 0.465, -0.555], 0.014, 0.014, 6), color: COL.gunmetal }
      );
      // 4 圈标志性荧光青柠弹簧（低分段圆环，清晰亮眼）
      for (let i = 0; i < 4; i++) {
        const u = 0.24 + (i / 3) * 0.52;
        const cx = pBot[0] + (pTop[0] - pBot[0]) * u;
        const cy = pBot[1] + (pTop[1] - pBot[1]) * u;
        const cz = pBot[2] + (pTop[2] - pBot[2]) * u;
        const coil = new THREE.TorusGeometry(0.021, 0.0058, 3, 6);
        coil.rotateX(Math.PI / 2 - 0.37);
        coil.translate(cx, cy, cz);
        shockEntries.push({ geo: coil, color: COL.lime });
      }
    }

    const chassisEntries = [
      // 前脸深黑大灯面罩 & 内腿板与中置挂钩
      { geo: frontMaskGeo, color: COL.mask },
      { keepAtDistance:true,geo: sbox(.185,.09,.042,0,.668,.628,-.12),color:0x20242c },
      { geo: sbox(0.34, 0.56, 0.055, 0, 0.56, 0.465, -0.24, 0, 0), color: COL.frame },
      { geo: sbox(0.038, 0.055, 0.042, 0, 0.72, 0.415, -0.18, 0, 0), color: COL.gunmetal },
      // 纯平宽脚踏板 + 底部电池舱 + 防滑肋条 + 荧光青柠侧边点缀线
      { geo: sbox(0.38, 0.076, 0.52, 0, 0.228, 0.21), color: COL.frame },
      { geo: sbox(0.31, 0.105, 0.58, 0, 0.22, -0.12), color: COL.frameDeep },
      { geo: sbox(0.028, 0.012, 0.39, 0.125, 0.272, 0.22), color: COL.gunmetal },
      { geo: sbox(0.028, 0.012, 0.39, -0.125, 0.272, 0.22), color: COL.gunmetal },
      { geo: sbox(0.028, 0.012, 0.39, 0.055, 0.272, 0.22), color: COL.gunmetal },
      { geo: sbox(0.028, 0.012, 0.39, -0.055, 0.272, 0.22), color: COL.gunmetal },
      // 踏板下缘标志青柠荧光折线点缀
      { geo: sbox(0.018, 0.016, 0.36, 0.205, 0.218, 0.22), color: COL.lime },
      { geo: sbox(0.018, 0.016, 0.36, -0.205, 0.218, 0.22), color: COL.lime },
      // 坐桶底托 + 两段运动坐垫 + 坐垫侧面质感嵌条
      { geo: sbox(0.28, 0.16, 0.62, 0, 0.62, -0.35), color: COL.frameDeep },
      { geo: saddleGeo, color: COL.seat },
      { geo: sbox(0.26, 0.026, 0.06, 0, 0.798, -0.39, -0.35, 0, 0), color: COL.seatTrim },
      // 隐藏式后扶手
      { geo: grabL, color: COL.gunmetal },
      { geo: grabR, color: COL.gunmetal },
      // 粗壮后平叉 + 横梁 + 后刹车卡钳
      { geo: swingarmL, color: COL.gunmetal },
      { geo: swingarmR, color: COL.gunmetal },
      { geo: cylX(0.026, 0.24, 0, 0.255, -0.22, 8), color: COL.frameDeep },
      { geo: sbox(0.036, 0.052, 0.064, 0.076, 0.315, -0.61, 0.25, 0, 0), color: COL.caliper },
      // 双青柠弹簧后避震
      ...shockEntries,
      // 折叠后脚踏
      { geo: cylX(0.015, 0.088, 0.21, 0.34, -0.36, 6), color: COL.alu },
      { geo: cylX(0.015, 0.088, -0.21, 0.34, -0.36, 6), color: COL.alu },
      // 利落短尾尾灯深黑底眶 + 悬空后泥瓦 + 牌照架 + 绿白车牌「桂B·09266」 + 嵌入式灯组底片
      { geo: sbox(0.215, 0.072, 0.052, 0, 0.685, -0.825, -0.15, 0, 0), color: COL.mask },
      { geo: rearFenderGeo, color: COL.frame },
      { keepAtDistance:true,geo: rod([0, 0.635, -0.81], [0, 0.48, -0.947], 0.018, 0.015, 6), color: COL.frame },
      { keepAtDistance:true,geo: sbox(0.175, 0.122, 0.014, 0, 0.455, -0.952, -0.24, 0, 0), color: COL.frame },
      { keepAtDistance:true,geo: plateGeo, color: 0xffffff, keepUv: true },
      ...lampInlayEntries,
    ];
    const inlays = new Relief();
    for (const s of [-1, 1]) {
      const badge = new THREE.PlaneGeometry(0.134, 0.038);
      badge.rotateZ(-s * 0.044);
      badge.rotateY((s * Math.PI) / 2);
      badge.translate(s * 0.196, 0.604, -0.362);
      remapUvRect(badge, 269 / 512, 400 / 512, 174 / 512, 210 / 512);
      chassisEntries.push({ geo: badge, color: 0xffffff, keepUv: true });
      const side = (poly, col, gains) =>
        inlays.face(
          poly.map(([x, y, z]) => [x * s, y, z]),
          col,
          s,
          gains,
        );
      side(
        [
          [0.193, 0.699, -0.161],
          [0.193, 0.717, -0.502],
          [0.193, 0.682, -0.465],
          [0.196, 0.666, -0.209],
        ],
        0x363f49,
        [0.3, 0.7, 0.87, 1.22, 0.43],
      );
      side(
        [
          [0.198, 0.596, -0.434],
          [0.191, 0.618, -0.524],
          [0.175, 0.656, -0.575],
          [0.195, 0.64, -0.458],
        ],
        0xb5db3b,
      );
      side(
        [
          [0.196, 0.321, 0.036],
          [0.196, 0.368, -0.003],
          [0.197, 0.55, -0.235],
          [0.197, 0.465, -0.203],
        ],
        0x4b5869,
        [0.65, 0.87, 1, 0.52],
      );
      side(
        [
          [0.198, 0.341, 0.02],
          [0.198, 0.346, -0.003],
          [0.198, 0.499, -0.181],
        ],
        0xbbeb31,
      );
      side(
        [
          [0.198, 0.324, 0.035],
          [0.197, 0.423, -0.157],
          [0.197, 0.378, -0.155],
          [0.197, 0.318, -0.103],
        ],
        0x222c36,
      );
      side(
        [
          [0.137, 0.268, -0.251],
          [0.137, 0.268, -0.623],
          [0.138, 0.241, -0.642],
          [0.138, 0.244, -0.215],
        ],
        0x636d78,
      );
      inlays.strip(
        [
          [s * 0.124, 0.746, -0.054],
          [s * 0.15, 0.747, -0.258],
          [s * 0.161, 0.765, -0.413],
          [s * 0.156, 0.798, -0.586],
          [s * 0.131, 0.786, -0.715],
        ],
        [0, 0.005, 0],
        0x66727e,
        s,
      );
      for (let k = 0; k < 3; k++)
        inlays.strip(
          [
            [s * 0.185, 0.543 + k * 0.021, -0.612],
            [s * 0.189, 0.563 + k * 0.021, -0.512],
          ],
          [0, 0.008, 0],
          0x444b51,
          s,
        );
      inlays.turn(
        s,
        s * 0.138,
        0.25,
        -0.66,
        [
          [0.035, 0, 0x27313e],
          [0.026, 0.005, 0x9aa9b8],
          [0.018, 0.006, 0x1d2633],
          [0, 0.008, 0x4b5561],
        ],
        8,
      );
      inlays.turn(
        s,
        s * 0.139,
        0.254,
        -0.224,
        [
          [0.025, 0, 0x131920],
          [0.017, 0.002, 0xa7b3c0],
          [0, 0.003, 0x343c46],
        ],
        6,
      );
      for (let j = 0; j < 6; j++) {
        const z = 0.083 + j * 0.052;
        inlays.strip(
          [
            [s * 0.045, 0.274, z],
            [s * 0.154, 0.274, z + 0.021],
          ],
          [0, 0, 0.009],
          0x3c4249,
          2,
        );
      }
      inlays.bezel(s * 0.056, 0.679, -0.859, 0.081, 0.029, 0.013, 0x8c2334, -1);
      inlays.bezel(s * 0.056, 0.681, -0.861, 0.065, 0.009, 0.004, 0xe6544e, -1);
      inlays.turn(
        3,
        s * 0.038,
        0.668,
        0.651,
        [
          [0.034, 0, 0x313a49],
          [0.026, 0.004, 0x697b87],
          [0.019, 0.005, 0x202935],
          [0, 0.006, 0xc7f3ff],
        ],
        8,
      );
    }
    chassisEntries.push({ geo: inlays.geometry(), nearOnly: true });
    const chassisGeo = mergeAtlasParts(chassisEntries, 'NinebotChassis');

    // -----------------------------------------------------------------------
    // 3. 前叉 + 赛博裸把 + 悬浮宽屏 LCD 仪表 + （可选）熏黑竞技风挡
    // -----------------------------------------------------------------------
    const makeForkEntries = (withWindscreen) => {
      const frontFenderGeo = smoothFender(R + 0.036, 0.142, 0.022, -0.52, 0.88, R, FRONT_AXLE_LOCAL_Z, 0.005, 6);

      // 悬浮宽屏数字 LCD 仪表屏幕（面向骑手 -Z，微微上扬）
      const lcdScreenGeo = new THREE.PlaneGeometry(0.205, 0.095);
      lcdScreenGeo.rotateY(Math.PI);
      lcdScreenGeo.rotateX(0.56);
      lcdScreenGeo.translate(0, 1.055, -0.068);
      remapUvRect(lcdScreenGeo, 0.02, 0.48, 0.52, 0.98);

      const entries = [
        // 倒置液压双前叉（上粗炭黑外筒 + 下银色内管 + 上下联板）
        { geo: rod([0.082, 0.55, 0.022], [0.072, 0.88, -0.052], 0.024, 0.025, 6), color: COL.gunmetal },
        { geo: rod([-0.082, 0.55, 0.022], [-0.072, 0.88, -0.052], 0.024, 0.025, 6), color: COL.gunmetal },
        { geo: rod([0.082, R, FRONT_AXLE_LOCAL_Z], [0.082, 0.56, 0.02], 0.017, 0.017, 6), color: COL.alu },
        { geo: rod([-0.082, R, FRONT_AXLE_LOCAL_Z], [-0.082, 0.56, 0.02], 0.017, 0.017, 6), color: COL.alu },
        { keepAtDistance:true,geo: sbox(0.19, 0.034, 0.068, 0, 0.87, -0.055, -0.22, 0, 0), color: COL.frame },
        { keepAtDistance:true,geo: rod([0, 0.87, -0.055], [0, 0.99, -0.095], 0.024, 0.022, 6), color: COL.frame },
        // 前刹车卡钳
        { geo: sbox(0.036, 0.055, 0.06, 0.074, R + 0.025, FRONT_AXLE_LOCAL_Z - 0.07, -0.25, 0, 0), color: COL.caliper },
        // 低趴锐利前泥瓦
        { geo: frontFenderGeo, color: COL.frame },
        // 赛博运动手把 + 握把套 + 青柠把堵 + 刹车拉杆
        { geo: curvedTube([[0.32, 0.99, -0.115], [0.16, 0.995, -0.088], [0, 0.99, -0.082], [-0.16, 0.995, -0.088], [-0.32, 0.99, -0.115]], 0.015, 6, 5), color: COL.frame },
        { keepAtDistance:true,geo: rod([0.205, 0.992, -0.096], [0.335, 0.99, -0.118], 0.022, 0.022, 6), color: COL.seat },
        { keepAtDistance:true,geo: rod([-0.205, 0.992, -0.096], [-0.335, 0.99, -0.118], 0.022, 0.022, 6), color: COL.seat },
        { geo: cylX(0.021, 0.016, 0.345, 0.99, -0.12, 6), color: COL.lime },
        { geo: cylX(0.021, 0.016, -0.345, 0.99, -0.12, 6), color: COL.lime },
        // 开关总成 + 运动刹车牛角
        { geo: sbox(0.044, 0.048, 0.048, 0.185, 0.994, -0.092), color: COL.gunmetal },
        { geo: sbox(0.044, 0.048, 0.048, -0.185, 0.994, -0.092), color: COL.gunmetal },
        { geo: rod([0.195, 0.985, -0.06], [0.295, 0.982, -0.05], 0.007, 0.006, 5), color: COL.alu },
        { geo: rod([-0.195, 0.985, -0.06], [-0.295, 0.982, -0.05], 0.007, 0.006, 5), color: COL.alu },
        // 悬浮宽屏 LCD 仪表外壳 + 高清读数屏
        { geo: sbox(0.228, 0.112, 0.026, 0, 1.048, -0.056, 0.56, 0, 0), color: COL.frame },
        { geo: lcdScreenGeo, color: 0xffffff, keepUv: true },
        // 机甲锋锐切面后视镜（L + R）
        { keepAtDistance:true,geo: rod([0.17, 1.015, -0.088], [0.265, 1.145, -0.096], 0.007, 0.006, 5), color: COL.frame },
        { keepAtDistance:true,geo: rod([-0.17, 1.015, -0.088], [-0.265, 1.145, -0.096], 0.007, 0.006, 5), color: COL.frame },
        { keepAtDistance:true,geo: sbox(0.115, 0.056, 0.02, 0.285, 1.155, -0.1, 0, -0.18, 0.08), color: COL.frame },
        { keepAtDistance:true,geo: sbox(0.115, 0.056, 0.02, -0.285, 1.155, -0.1, 0, 0.18, -0.08), color: COL.frame },
      ];

      const fittings = new Relief();
      for (const s of [-1, 1]) {
        fittings.face(
          [
            [0.239, 1.17, -0.122],
            [0.331, 1.175, -0.105],
            [0.331, 1.14, -0.105],
            [0.239, 1.135, -0.122],
          ].map(([x, y, z]) => [s * x, y, z]),
          0x9eb6c3,
          -3,
          [1.3, 1.3, 0.54, 0.54],
        );
        fittings.turn(
          s,
          0.084 * s,
          R,
          FRONT_AXLE_LOCAL_Z,
          [
            [0.022, 0, 0x364554],
            [0.014, 0.005, 0xa2abba],
            [0, 0.006, 0x252d34],
          ],
          8,
        );
      }
      entries.push({ geo: fittings.geometry() });
      // Two independently addressed digits on the existing LCD. No Canvas
      // updates while riding; only the UVs of the two quads change.
      for (const x of [0.0155, -0.0155]) {
        const digit = new THREE.PlaneGeometry(0.03, 0.037);
        digit.rotateY(Math.PI);
        digit.translate(x, 0, -0.0012);
        digit.rotateX(0.56);
        digit.translate(0, 1.055, -0.068);
        remapUvRect(digit, 267 / 512, 295 / 512, 108 / 512, 158 / 512);
        entries.push({ geo: digit, keepUv: true, color: 0xffffff });
      }
      if (withWindscreen) {
        // 熏黑运动竞技风挡（UV 映射图集区域 C 熏黑玻璃高光 + 双精工支架）
        const screenShape = new THREE.Shape();
        screenShape.moveTo(-0.145, 0);
        screenShape.lineTo(0.145, 0);
        screenShape.lineTo(0.162, 0.13);
        screenShape.lineTo(0.095, 0.235);
        screenShape.lineTo(0, 0.25);
        screenShape.lineTo(-0.095, 0.235);
        screenShape.lineTo(-0.162, 0.13);
        screenShape.closePath();

        const screenGeo = extrudeFront(screenShape, 0.012, {
          bevel: 0.003,
          curveSegs: 3,
          zCenter: 0,
          deform: (x, y, z) => {
            const sweepZ = 0.1 - y * 0.288 - 1.05 * x * x;
            return [x, y + 0.985, z + sweepZ];
          },
        });
        // 为风挡自动生成平面 UV 映射至熏黑高光区 C（u:[0.535, 0.76], v:[0.52, 0.98]）
        const pos = screenGeo.attributes.position;
        const uvs = new Float32Array(pos.count * 2);
        for (let i = 0; i < pos.count; i++) {
          const u = THREE.MathUtils.clamp((pos.getX(i) + 0.165) / 0.33, 0, 1);
          const v = THREE.MathUtils.clamp((pos.getY(i) - 0.985) / 0.255, 0, 1);
          uvs[i * 2] = 0.535 + u * 0.225;
          uvs[i * 2 + 1] = 0.52 + v * 0.46;
        }
        screenGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

        entries.push(
          { geo: screenGeo, color: 0xffffff, keepUv: true },
          { geo: rod([0.075, 0.99, -0.06], [0.088, 1.09, 0.061], 0.009, 0.008, 5), color: COL.gunmetal },
          { geo: rod([-0.075, 0.99, -0.06], [-0.088, 1.09, 0.061], 0.009, 0.008, 5), color: COL.gunmetal },
        );
      }

      return entries;
    };

    const forkBaseGeo = mergeAtlasParts(makeForkEntries(false), 'NinebotForkBase');
    const forkWindscreenGeo = mergeAtlasParts(makeForkEntries(true), 'NinebotForkWindscreen');

    // -----------------------------------------------------------------------
    // Rounded tyre, slotted disc and five milled fan spokes. One shared wheel.
    const wheelGeo = mergeAtlasParts([{ geo:roadWheel(R,.102,{
      bike:true, compact:true, spokes:5, spoke:.194, twist:.192, dish:.665,
      rim:0x778899,edge:0xc0c8d5,cap:0x303642,center:.218,studs:0
    }) }], 'NinebotWheel');

    // 5. 左侧边撑（停车显示，骑行隐藏）
    // -----------------------------------------------------------------------
    const kickstandGeo = mergeAtlasParts(
      [
        { geo: rod([0.145, 0.21, -0.1], [0.275, 0.018, -0.22], 0.012, 0.01, 6), color: COL.gunmetal },
        { geo: sbox(0.042, 0.012, 0.055, 0.278, 0.012, -0.225), color: COL.frame },
      ],
      'NinebotKickstand'
    );

    // -----------------------------------------------------------------------
    // 6. 单网格叠加 LED 日行灯环 + 矩阵大灯 + 尾灯条 + 双闪 + 车底氛围灯 + 前照光束/假光斑
    // -----------------------------------------------------------------------
    const mkLedBar = (w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const g = sbox(w, h, d, x, y, z, rx, ry, rz);
      setConstantUv(g, 0.03, 0.5);
      return g;
    };
    const mkRadialPatch = (r, x, y, z, flipRear = false) => {
      const g = new THREE.CircleGeometry(r, 10);
      if (flipRear) g.rotateY(Math.PI);
      g.translate(x, y, z);
      remapUvRect(g, 0.066, 0.308, 0.02, 0.98);
      return g;
    };
    const mkUnderglowPatch = () => {
      const g = new THREE.PlaneGeometry(0.96, 1.54);
      g.rotateX(-Math.PI / 2);
      g.translate(0, 0.024, -0.02);
      remapUvRect(g, 0.066, 0.308, 0.02, 0.98);
      return g;
    };
    const mkLocalBeam = () => {
      const len = 5.4;
      const g = new THREE.ConeGeometry(0.8, len, 10, 1, true);
      g.translate(0, -len * 0.5, 0);
      g.rotateX(-Math.PI / 2 + 0.11);
      g.translate(0, 0.665, 0.665);
      remapUvRect(g, 0.32, 0.49, 0.02, 0.98);
      return g;
    };
    const mkRemoteBeam = () => {
      const w = 2.6;
      const len = 6.2;
      const zStart = 0.66;
      const g = new THREE.PlaneGeometry(w, len);
      g.rotateX(-Math.PI / 2);
      g.translate(0, 0.032, zStart + len * 0.5);
      // 按局部 (x, z) 直接映射远端地面扇形假光斑区：v=0 对应车头近端 zStart，v=1 对应远端 zStart + len
      const pos = g.attributes.position;
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        const lu = pos.getX(i) / w + 0.5;
        const lv = (pos.getZ(i) - zStart) / len;
        uv.setXY(i, 0.505 + lu * 0.49, 0.01 + lv * 0.98);
      }
      uv.needsUpdate = true;
      return g;
    };

    const buildFxGroups = (isRemoteFlag) => [
      // 标志性九号 U/C 形环绕 LED 日行灯（紧贴深黑大灯面罩外沿，6 段锐利灯带）
      {
        rangeKey: 'drl',
        items: [
          // 上横光带（左右折角）
          { geo: mkLedBar(0.115, 0.018, 0.016, 0.056, 0.768, 0.652, -0.14, 0.24, 0.08) },
          { geo: mkLedBar(0.115, 0.018, 0.016, -0.056, 0.768, 0.652, -0.14, -0.24, -0.08) },
          // 左右 C 形竖光带
          { geo: mkLedBar(0.019, 0.185, 0.016, 0.122, 0.668, 0.624, -0.14, 0.34, -0.04) },
          { geo: mkLedBar(0.019, 0.185, 0.016, -0.122, 0.668, 0.624, -0.14, -0.34, 0.04) },
          // 底部 U 形收口光带
          { geo: mkLedBar(0.105, 0.017, 0.016, 0.054, 0.568, 0.624, -0.14, 0.24, -0.12) },
          { geo: mkLedBar(0.105, 0.017, 0.016, -0.054, 0.568, 0.624, -0.14, -0.24, 0.12) },
        ],
      },
      // 中央矩阵 LED 大灯双瞳透镜
      {
        rangeKey: 'headMatrix',
        items: [
          { geo: mkLedBar(0.046, 0.044, 0.016, 0.038, 0.668, 0.658, -0.14, 0.12, 0) },
          { geo: mkLedBar(0.046, 0.044, 0.016, -0.038, 0.668, 0.658, -0.14, -0.12, 0) },
        ],
      },
      // 利落贯穿式 LED 尾灯/刹车灯条
      {
        rangeKey: 'tail',
        items: [{ geo: mkLedBar(0.188, 0.026, 0.016, 0, 0.688, -0.854, -0.15, 0, 0) }],
      },
      // 前脸肩部嵌入式双闪琥珀转向灯条
      {
        rangeKey: 'hazardFront',
        items: [
          { geo: mkLedBar(0.056, 0.018, 0.016, 0.168, 0.728, 0.592, -0.15, 0.56, 0.2) },
          { geo: mkLedBar(0.056, 0.018, 0.016, -0.168, 0.728, 0.592, -0.15, -0.56, -0.2) },
        ],
      },
      // 尾部双闪琥珀转向灯条
      {
        rangeKey: 'hazardRear',
        items: [
          { geo: mkLedBar(0.048, 0.02, 0.016, 0.118, 0.688, -0.848, -0.15, -0.26, 0) },
          { geo: mkLedBar(0.048, 0.02, 0.016, -0.118, 0.688, -0.848, -0.15, 0.26, 0) },
        ],
      },
      // 柔和前大灯/日行灯光晕
      {
        rangeKey: 'headGlow',
        items: [{ geo: mkRadialPatch(0.175, 0, 0.668, 0.672, false) }],
      },
      // 双闪柔光晕（前 + 后）
      {
        rangeKey: 'hazardGlow',
        items: [
          { geo: mkRadialPatch(0.095, 0.175, 0.728, 0.612, false) },
          { geo: mkRadialPatch(0.095, -0.175, 0.728, 0.612, false) },
          { geo: mkRadialPatch(0.095, 0.125, 0.688, -0.872, true) },
          { geo: mkRadialPatch(0.095, -0.125, 0.688, -0.872, true) },
        ],
      },
      // 车底霓虹氛围灯贴片（AdditiveBlending，0 实时光源！）
      {
        rangeKey: 'underglow',
        items: [{ geo: mkUnderglowPatch() }],
      },
      // 前照光束（本机圆锥光束 / 远端地面假光斑）
      {
        rangeKey: 'headBeam',
        items: [{ geo: isRemoteFlag ? mkRemoteBeam() : mkLocalBeam() }],
      },
    ];

    const fxLocalTpl = buildFxTemplate(buildFxGroups(false), 'NinebotFxLocal');
    const fxRemoteTpl = buildFxTemplate(buildFxGroups(true), 'NinebotFxRemote');

    return {
      paintBaseGeo,
      paintSpoilerGeo,
      chassisGeo,
      forkBaseGeo,
      forkWindscreenGeo,
      wheelGeo,
      kickstandGeo,
      fxLocalTpl,
      fxRemoteTpl,
      rearZ: REAR_Z,
      forkZ: FORK_Z,
      frontAxleLocalZ: FRONT_AXLE_LOCAL_Z,
      pillionZ: -0.56,
    };
  });
}

// ===========================================================================
// 工厂函数：createNinebotScooter
// ===========================================================================
function parseFactoryArgs(arg0, arg1) {
  let materials = null;
  let opts = {};
  if (
    arg0 &&
    typeof arg0 === 'object' &&
    typeof arg0.createAnimeToonMaterial !== 'function' &&
    ('isRemote' in arg0 || 'materials' in arg0 || 'mods' in arg0 || 'paint' in arg0 || 'color' in arg0 || 'lod' in arg0)
  ) {
    opts = arg0;
    materials = opts.materials || null;
  } else {
    materials = arg0 || null;
    opts = arg1 && typeof arg1 === 'object' ? arg1 : {};
  }
  return { materials, opts };
}

/**
 * 创建九号电动踏板（Ninebot M95c / MMAX）实例。
 * 兼容两种调用签名：
 * - createNinebotScooter(materialsLib, options = {})
 * - createNinebotScooter({ materials, isRemote, mods, paint, lod })
 */
export function createNinebotScooter(arg0, arg1) {
  const { materials, opts } = parseFactoryArgs(arg0, arg1);
  const isRemote = Boolean(opts.isRemote);

  const proto = getNinebotPrototype();
  const chassisMat = enamel(getSharedChassisAtlasMat(materials));
  const fxGlowMat = getSharedFxGlowMat();

  const modState = {
    paint: resolvePaintKey(opts.mods?.paint ?? opts.paint ?? opts.color ?? 'cloud_white'),
    underglow: 'none',
    windscreen: false,
    spoiler: false,
    speedUnlock: false,
  };

  const root = new THREE.Group();
  root.name = 'NinebotScooter';

  // 翘头绕后轮着地点旋转：pitch 在后轴下方（z = -0.66），lean 偏移回原位
  const pitch = new THREE.Group();
  pitch.position.set(0, 0, proto.rearZ);
  root.add(pitch);

  const lean = new THREE.Group();
  lean.position.set(0, 0, -proto.rearZ);
  pitch.add(lean);

  const frontFork = new THREE.Group();
  frontFork.position.set(0, 0, proto.forkZ);
  lean.add(frontFork);

  // 1. 车身可换色涂装壳（唯一实时阴影投射件 shadows = 1，远端严禁投射实时阴影；切换尾翼仅切换共享 geometry 引用）
  const bodyPaintMesh = new THREE.Mesh(proto.paintBaseGeo, enamel(getSharedPaintMat(materials, modState.paint)));
  bodyPaintMesh.name = 'NinebotBodyPaint';
  bodyPaintMesh.castShadow = !isRemote;
  bodyPaintMesh.receiveShadow = true;
  lean.add(bodyPaintMesh);

  // 2. 炭黑骨架 + 平踏板 + 运动坐垫 + 双青柠后避震 + 粗壮后平叉 + 桂B·09266 车牌
  const chassisMesh = new THREE.Mesh(proto.chassisGeo, chassisMat);
  chassisMesh.name = 'NinebotChassis';
  chassisMesh.castShadow = false;
  chassisMesh.receiveShadow = true;
  lean.add(chassisMesh);

  // 3. 前叉 + 赛博车把 + 悬浮宽屏 LCD 仪表（切换熏黑风挡仅切换共享 geometry 引用）
  // Per-owner UVs only. A remote replica or a parked row uses the immutable
  // prototype (zero on the display); the two trim options stay cached.
  const speedDials = new Map();
  let dashKph = -1;
  function cockpitGeo(src) {
    if (isRemote) return src;
    if (speedDials.has(src)) return speedDials.get(src).g;
    const g = src.clone(), uv=g.attributes.uv, digits=[];
    for(let i=0;i<uv.count;i++) {
      const u=uv.getX(i),v=uv.getY(i);
      if(u>=267/512 && u<=295/512 && v>=108/512 && v<=158/512)
        digits.push([i,u,v,g.attributes.position.getX(i)>0]);
    }
    speedDials.set(src,{g,digits});
    dashKph=-1;
    return g;
  }
  const forkMesh = new THREE.Mesh(cockpitGeo(proto.forkBaseGeo), chassisMat);
  forkMesh.name = 'NinebotFork';
  forkMesh.castShadow = false;
  forkMesh.receiveShadow = true;
  frontFork.add(forkMesh);

  // 4-5. 20 段饱满运动前后轮（100% 共享同一份 BufferGeometry）
  const frontWheel = new THREE.Mesh(proto.wheelGeo, chassisMat);
  frontWheel.name = 'NinebotFrontWheel';
  frontWheel.position.set(0, WHEEL_R, proto.frontAxleLocalZ);
  frontWheel.castShadow = false;
  frontWheel.receiveShadow = true;
  frontFork.add(frontWheel);

  const rearWheel = new THREE.Mesh(proto.wheelGeo, chassisMat);
  rearWheel.name = 'NinebotRearWheel';
  rearWheel.position.set(0, WHEEL_R, proto.rearZ);
  rearWheel.castShadow = false;
  rearWheel.receiveShadow = true;
  lean.add(rearWheel);

  // 6. 左侧停车边撑
  const kickstand = new THREE.Mesh(proto.kickstandGeo, chassisMat);
  kickstand.name = 'NinebotKickstand';
  kickstand.castShadow = false;
  kickstand.receiveShadow = true;
  root.add(kickstand);

  // 7. 单网格动态 LED 日行灯环 + 矩阵大灯 + 尾灯 + 双闪 + 车底霓虹氛围灯 + 光束/假光斑
  const fxTpl = isRemote ? proto.fxRemoteTpl : proto.fxLocalTpl;
  const fxGlowGeo = createDynamicColorShell(fxTpl.geo);
  const fxGlowMesh = new THREE.Mesh(fxGlowGeo, fxGlowMat);
  fxGlowMesh.name = 'NinebotFxGlow';
  fxGlowMesh.castShadow = false;
  fxGlowMesh.receiveShadow = false;
  fxGlowMesh.frustumCulled = false;
  fxGlowMesh.renderOrder = 2;
  fxGlowMesh.userData.skipAnimeOutline = true;
  fxGlowMesh.userData.keepWorldLayer = true;
  fxGlowMesh.userData.obstacle = false; // collision-allow-passthrough: scooter LED glow and headlight beam
  lean.add(fxGlowMesh);

  // 本机专用 1 盏 SpotLight（常驻 visible = true、关灯 intensity = 0，避免开关大灯触发全城 Shader 重编译）；远端严格 0 动态光源
  let headSpot = null;
  if (!isRemote) {
    headSpot = new THREE.SpotLight(0xf0f6ff, 0, 28, Math.PI * 0.24, 0.55, 1.4);
    headSpot.position.set(0, 0.67, 0.68);
    headSpot.castShadow = false;
    headSpot.visible = true;
    const headSpotTarget = new THREE.Object3D();
    headSpotTarget.position.set(0, 0.0, 10.5);
    headSpotTarget.userData.keepWorldLayer = true;
    lean.add(headSpot, headSpotTarget);
    headSpot.target = headSpotTarget;
  }

  // 8. 车底假影贴片（LOD0 隐藏由实时阴影负责；LOD1 启用接管投影）
  const blobShadow = createBlobShadow(0.42, 0.92, 0.38);
  blobShadow.position.set(0, 0.02, -0.02);
  blobShadow.visible = false;
  root.add(blobShadow);

  // 座位挂点
  const riderMount = new THREE.Group();
  riderMount.name = 'RiderMount';
  riderMount.position.set(0, 0, NINEBOT_RIDER_POSE.seatZ);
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
      occupantOffsetY: 0,
      eyeOffset: new THREE.Vector3(0, NINEBOT_RIDER_POSE.fpEyeY, NINEBOT_RIDER_POSE.fpEyeZ - NINEBOT_RIDER_POSE.seatZ),
    },
    {
      id: 1,
      name: '后座',
      role: 'passenger',
      mount: pillionMount,
      occupantOffsetY: 0,
      eyeOffset: new THREE.Vector3(0, NINEBOT_RIDER_POSE.fpEyeY - 0.02, 0.02),
    },
  ];

  // ---------- 灯光、车底氛围灯与蓝牙解锁迎宾动画 ----------
  const HAZARD_PERIOD = 0.74;
  const HAZARD_ON_TIME = 0.38;
  const UNLOCK_DURATION = 1.1;

  const lightState = {
    headlightsOn: false,
    braking: false,
    hazardsOn: false,
    hazardClock: 0,
    isNight: false,
    lod: 0,
    unlockRemaining: 0,
  };
  let lastLightSig = '';

  const lampProxies = {
    head: { color: new THREE.Color(0x6e737a) },
    tail: { color: new THREE.Color(0x6e1f1c) },
    hazard: { color: new THREE.Color(0x52300a) },
  };

  function applyLights(force = false) {
    const on = lightState.headlightsOn;
    const night = lightState.isNight;
    const brake = lightState.braking;
    const lod = lightState.lod;

    // 1.1s 蓝牙感应解锁迎宾动画（C 形日行灯呼吸迎宾 + 双闪双连闪）
    const unlockRem = lightState.unlockRemaining;
    const unlockActive = unlockRem > 0.001;
    let unlockDrlBoost = 0;
    let unlockHazardFlash = false;
    let unlockHeadFlash = false;
    if (unlockActive) {
      const elapsed = UNLOCK_DURATION - unlockRem;
      unlockDrlBoost = Math.max(0, Math.sin((elapsed / UNLOCK_DURATION) * Math.PI * 2) * 0.5 + 0.5) * 0.65;
      unlockHazardFlash = (elapsed >= 0.04 && elapsed <= 0.28) || (elapsed >= 0.44 && elapsed <= 0.7);
      unlockHeadFlash = elapsed >= 0.08 && elapsed <= 0.34;
    }

    const hazardLit = unlockHazardFlash || (lightState.hazardsOn && lightState.hazardClock < HAZARD_ON_TIME);
    const underglowHex = UNDERGLOW_COLORS[modState.underglow] || 0;
    const paint = NINEBOT_PAINTS[modState.paint] || NINEBOT_PAINTS.cloud_white;

    const unlockBucket = unlockActive ? Math.round(unlockRem * 24) : 0;
    const sig = `${on ? 1 : 0}|${night ? 1 : 0}|${brake ? 1 : 0}|${hazardLit ? 1 : 0}|${lod}|${modState.paint}|${modState.underglow}|${modState.speedUnlock ? 1 : 0}|${unlockBucket}`;
    if (!force && sig === lastLightSig) return;
    lastLightSig = sig;

    const headLit = on || unlockHeadFlash;
    const headHex = headLit ? 0xf2f8ff : 0x6e737a;
    const tailHex = brake ? 0xff1e14 : headLit ? 0xff3028 : 0x801a18;
    const hazardHex = hazardLit ? 0xffaa18 : 0x52300a;

    lampProxies.head.color.setHex(headHex);
    lampProxies.tail.color.setHex(tailHex);
    lampProxies.hazard.color.setHex(hazardHex);

    const fc = fxGlowGeo.attributes.color;
    const fr = fxTpl.ranges;

    // C/U 形日行灯默认常亮（九号灵魂标识），夜间/开大灯/解锁迎宾时更明亮
    const drlMul = (headLit ? 1.25 : night ? 1.05 : 0.85) + unlockDrlBoost + (modState.speedUnlock ? 0.12 : 0);
    fillColorRange(fc, fr.drl, paint.drl, drlMul);
    fillColorRange(fc, fr.headMatrix, 0xf2f8ff, headLit ? 1.35 : 0);
    fillColorRange(fc, fr.tail, brake ? 0xff1810 : 0xff2b22, brake ? 1.35 : headLit ? 0.95 : 0.45);

    const hazBarMul = hazardLit ? 1.25 : 0;
    fillColorRange(fc, fr.hazardFront, 0xffaa18, hazBarMul);
    fillColorRange(fc, fr.hazardRear, 0xffaa18, hazBarMul);

    // 柔和光晕与双闪光环
    const headGlowMul = headLit ? (night ? 0.62 : 0.34) : unlockActive ? 0.45 : night ? 0.22 : 0.1;
    fillColorRange(fc, fr.headGlow, headLit ? 0xf0f8ff : paint.drl, headGlowMul);
    fillColorRange(fc, fr.hazardGlow, 0xffb830, hazardLit ? (night ? 0.85 : 0.62) : 0);

    // 车底霓虹氛围灯（0 实时光源）
    const ugMul = underglowHex ? (night ? 0.85 : 0.56) : 0;
    fillColorRange(fc, fr.underglow, underglowHex, ugMul);

    // 前照光束（本机圆锥光束 / 远端地面扇形柔边假光斑，线性空间控亮防过曝）
    const beamMul = on ? (isRemote ? (night ? 0.30 : 0.07) : night ? 0.22 : 0.1) : 0;
    fillColorRange(fc, fr.headBeam, 0xf0f7ff, beamMul);

    fc.needsUpdate = true;
    // LOD1 熄灯态隐藏叠加光效层（不透明底片已完整保留青柠 C 形日行灯与红尾灯，零增 Draw Call 且画质无损）
    fxGlowMesh.visible = lod === 0 || on || hazardLit || underglowHex !== 0 || unlockActive;

    if (headSpot) {
      const spotIntensity = on && lod === 0 ? (night ? 18.0 : 5.0) : 0;
      headSpot.visible = true;
      headSpot.intensity = spotIntensity > 0.01 ? spotIntensity : 0;
    }
  }

  function syncDetail() {
    const coarse = lightState.lod > 0;
    const paint = modState.spoiler ? proto.paintSpoilerGeo : proto.paintBaseGeo;
    const fork = modState.windscreen ? proto.forkWindscreenGeo : proto.forkBaseGeo;
    bodyPaintMesh.geometry = coarse ? distantAssembly(paint) : paint;
    forkMesh.geometry = coarse ? distantAssembly(fork) : cockpitGeo(fork);
    chassisMesh.geometry = coarse ? distantAssembly(proto.chassisGeo) : proto.chassisGeo;
    rearWheel.geometry = frontWheel.geometry = coarse
      ? distantBikeWheel(proto.wheelGeo, WHEEL_R, 'ninebot', WHITE_U, WHITE_V)
      : proto.wheelGeo;
    dashKph = -1;
  }

  function applyMods(mods = null) {
    if (mods && typeof mods === 'object') {
      if (typeof mods.paint === 'string') {
        const nextPaint = resolvePaintKey(mods.paint);
        if (nextPaint !== modState.paint) {
          modState.paint = nextPaint;
          bodyPaintMesh.material = enamel(getSharedPaintMat(materials, nextPaint));
        }
      }
      if (typeof mods.underglow === 'string') {
        const ug = mods.underglow.toLowerCase();
        modState.underglow = Object.hasOwn(UNDERGLOW_COLORS, ug) ? ug : 'none';
      }
      if (typeof mods.windscreen === 'boolean') {
        modState.windscreen = mods.windscreen;

      }
      if (typeof mods.spoiler === 'boolean') {
        modState.spoiler = mods.spoiler;

      }
      if (typeof mods.spoiler === 'boolean' || typeof mods.windscreen === 'boolean') syncDetail();
      if (typeof mods.speedUnlock === 'boolean') {
        modState.speedUnlock = mods.speedUnlock;
      }
    }
    applyLights(true);
    return { ...modState };
  }

  function getMods() {
    return { ...modState };
  }

  function pulseUnlock() {
    lightState.unlockRemaining = UNLOCK_DURATION;
    applyLights(true);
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
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;
    if (lightState.hazardsOn && safeDt > 0) {
      lightState.hazardClock = (lightState.hazardClock + safeDt) % HAZARD_PERIOD;
    }
    if (lightState.unlockRemaining > 0 && safeDt > 0) {
      lightState.unlockRemaining = Math.max(0, lightState.unlockRemaining - safeDt);
    }
    applyLights();
  }

  function setLod(level) {
    const lv = level === 'lod1' || level === 'lod2' || level >= 1 ? 1 : 0;
    if (lightState.lod !== lv) {
      lightState.lod = lv;
      syncDetail();
    }
    const isLod0 = lv === 0;
    bodyPaintMesh.castShadow = !isRemote && isLod0;
    // 远距 LOD1 不额外启用 blobShadow 贴片，避免比 LOD0 多出 Draw Call（保持完整车身视觉无损）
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
    if (!isRemote && lightState.lod === 0 && stateIn && Number.isFinite(stateIn.speed)) {
      const kph = Math.min(99, Math.round(Math.abs(stateIn.speed) * 3.6));
      if (kph !== dashKph) {
        dashKph = kph;
        const { g, digits } = speedDials.get(modState.windscreen ? proto.forkWindscreenGeo : proto.forkBaseGeo);
        for (const [index, u, v, tens] of digits) {
          const d = tens ? Math.floor(kph / 10) : kph % 10;
          g.attributes.uv.setXY(index, u + ((d % 5) * 30) / 512, v - (Math.floor(d / 5) * 54) / 512);
        }
        g.attributes.uv.needsUpdate = true;
      }
    }
    updateLights(dt, stateIn);
  }

  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    // 在 safeDisposeInstance 调用 fxGlowGeo.dispose() 前剥离共享原型属性，防止 Three.js 误删其他活跃九号共享的 WebGL VBO
    if (fxGlowGeo) {
      fxGlowGeo.deleteAttribute('position');
      fxGlowGeo.deleteAttribute('normal');
      fxGlowGeo.deleteAttribute('uv');
    }
    forkMesh.geometry = proto.forkBaseGeo;
    for (const { g } of speedDials.values()) g.dispose();
    speedDials.clear();
    safeDisposeInstance(root);
  }

  // 初始化传入改装项与默认灯效
  if (opts.mods && typeof opts.mods === 'object') {
    applyMods(opts.mods);
  } else {
    applyLights(true);
  }
  if (Number.isFinite(opts.lod) && opts.lod > 0) setLod(opts.lod);

  // 确保主体参与动漫描边，特效/假影跳过描边
  bodyPaintMesh.userData.skipAnimeOutline = false;
  chassisMesh.userData.skipAnimeOutline = false;
  forkMesh.userData.skipAnimeOutline = false;
  frontWheel.userData.skipAnimeOutline = false;
  rearWheel.userData.skipAnimeOutline = false;
  kickstand.userData.skipAnimeOutline = false;

  return {
    id: 'ninebot',
    group: root,
    lod0Group: frontFork,
    blobShadow,
    dims: NINEBOT_DIMS,
    riderPose: { ...NINEBOT_RIDER_POSE },
    handlebarGrips: NINEBOT_GRIPS,
    isMotorcycle: true,
    seats,
    parts: {
      pitch,
      lean,
      frontFork,
      frontWheel,
      rearWheel,
      kickstand,
      riderMount,
      pillionMount,
      bodyPaintMesh,
      chassisMesh,
      forkMesh,
      headBeam: fxGlowMesh,
      headGlow: fxGlowMesh,
      headSpot,
      hazardGlows: [fxGlowMesh],
      groundBeam: isRemote ? fxGlowMesh : null,
    },
    lights: {
      head: lampProxies.head,
      tail: lampProxies.tail,
      hazard: lampProxies.hazard,
      spot: headSpot,
      beam: fxGlowMesh,
    },
    setHeadlights,
    getHeadlights,
    setBraking,
    setHazards,
    getHazards,
    updateLights,
    setLod,
    applyMods,
    getMods,
    pulseUnlock,
    update,
    dispose,
  };
}

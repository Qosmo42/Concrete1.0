import { modelPlates } from './VehiclePlates.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';
import { Relief, pressedBox, roadWheel, shadeFromSill } from './VehicleDetails.js';
import { enamel } from './VehicleFinish.js';
import {
  SEGMENTS,
  getOrCreateCached,
  markShared,
  safeDisposeInstance,
  buildMergedByMaterial,
  createBlobShadow,
  createGroundBeamPatch,
} from './ProceduralAssetUtils.js';

/**
 * 五菱宏光 MINIEV · 马卡龙紫荆花版（WulingMiniEV）
 * 严格遵循 docs/MULTIPLAYER_ASSET_SPEC.md 联机资产红线：
 * - 中国标准左舵 LHD：+Z 车头、+Y 向上、+X 主驾（x = +0.32）、-X 副驾（x = -0.32），四轮底面严格落在 y = 0.00m
 * - 外观：柳州国民神车经典方盒子萌系 4 座两厢造型（紫荆粉 #f2aec4 车身 + 奶油白 #f8f6ef 撞色车顶与 A/B/C 柱 +
 *   车头醒目五菱银红五菱标 + 圆润方形前后 LED 灯组 + 新能源渐变绿牌「桂B·D50888」+ 左舵方向盘与双排座椅）
 * - 性能指标：visMeshes <= 11 (≤12)、tris <= 9,500、uniqueMats <= 6、shadows <= 2、
 *   isRemote: true 时 0 动态光源（改用 createGroundBeamPatch 地面假光斑）
 */

export const MINIEV_DIMS = Object.freeze({
  length: 2.94,
  width: 1.50,
  height: 1.62,
  wheelBase: 1.94,
  track: 1.28,
  wheelR: 0.25,
  radius: 0.80,
});

const WHEEL_R = MINIEV_DIMS.wheelR; // 0.25m
const HALF_TRACK = MINIEV_DIMS.track * 0.5; // 0.64m
const FRONT_AXLE_Z = 0.97;
const REAR_AXLE_Z = FRONT_AXLE_Z - MINIEV_DIMS.wheelBase; // -0.97m
const SUSPENSION_PIVOT_Y = 0.30;

const PROTO_CACHE = new Map();
const TEX_CACHE = new Map();
const MAT_PACK_BY_LIB = new WeakMap();
const DEFAULT_MAT_LIB_KEY = Object.freeze({ __default: true });

// 五菱宏光 MINIEV 马卡龙紫荆花版配色
const PAL = Object.freeze({
  pinkBody: 0xf2aec4,
  pinkDeep: 0xe396b0,
  creamRoof: 0xf8f6ef,
  creamAccent: 0xf1ece0,
  matteBlack: 0x1a1e26,
  cabinDark: 0x2c323d,
  seatCream: 0xf4eee6,
  seatPinkTrim: 0xe9a3ba,
  tire: 0x1b1d22,
  hubCream: 0xf8f6ef,
  hubPink: 0xf2aec4,
  silver: 0xdce2ea,
});

// ---------------------------------------------------------------------------
// 1. 低面高精度几何基元辅助（遵循 SEGMENTS 上限）
// ---------------------------------------------------------------------------

function rbox(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0, bevel = 0.22) {
  const r = Math.min(w, h, d) * bevel;
  const g = pressedBox(w, h, d, r);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

// 用几圈圆角截面塑造薄钣金的包边，平面转角不受板厚限制。
function panelSkin(width, length, corner, z, rings) {
  const positions = [];
  const indices = [];
  for (const [y, inset] of rings) {
    const radius = corner - inset;
    for (let side = 0; side < 4; side++) {
      const cx = (side === 0 || side === 3 ? 1 : -1) * (width / 2 - corner);
      const cz = (side < 2 ? 1 : -1) * (length / 2 - corner);
      for (let i = 0; i <= 3; i++) {
        const angle = (side + i / 3) * Math.PI / 2;
        positions.push(cx + radius * Math.cos(angle), y, z + cz + radius * Math.sin(angle));
      }
    }
  }
  const n = 16;
  for (let ring = 0; ring < rings.length - 1; ring++) {
    for (let i = 0; i < n; i++) {
      const a = ring * n + i, b = ring * n + (i + 1) % n;
      indices.push(a, a + n, b, b, a + n, b + n);
    }
  }
  const top = (rings.length - 1) * n;
  for (let i = 1; i < n - 1; i++) indices.push(0, i, i + 1, top, top + i + 1, top + i);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  const faces = geo.toNonIndexed();
  faces.computeVertexNormals();
  return faces;
}

function box(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function cyl(r0, r1, len, x, y, z, rx = 0, ry = 0, rz = 0, segs = SEGMENTS.thinCylinder) {
  const g = new THREE.CylinderGeometry(r0, r1, len, segs);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function cylX(r0, r1, len, x, y, z, segs = SEGMENTS.thinCylinder) {
  const g = new THREE.CylinderGeometry(r0, r1, len, segs);
  g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

function strutBetween(a, b, r0, r1 = r0, segs = SEGMENTS.thinCylinderMin) {
  const va = new THREE.Vector3(a[0], a[1], a[2]);
  const vb = new THREE.Vector3(b[0], b[1], b[2]);
  const dir = vb.clone().sub(va);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, segs);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  g.applyQuaternion(q);
  const mid = va.add(vb).multiplyScalar(0.5);
  g.translate(mid.x, mid.y, mid.z);
  return g;
}

function buildQuadGeo(p00, p10, p11, p01) {
  const g = new THREE.BufferGeometry();
  const positions = new Float32Array([
    p00[0], p00[1], p00[2],
    p10[0], p10[1], p10[2],
    p11[0], p11[1], p11[2],
    p00[0], p00[1], p00[2],
    p11[0], p11[1], p11[2],
    p01[0], p01[1], p01[2],
  ]);
  const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]);
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

function remapUvToAtlasRect(geo, px, py, pw, ph, atlasW = 1024, atlasH = 1024, padPx = 2) {
  const uv = geo.attributes.uv;
  if (!uv) return geo;
  const u0 = (px + padPx) / atlasW;
  const u1 = (px + pw - padPx) / atlasW;
  const v1 = 1 - (py + padPx) / atlasH;
  const v0 = 1 - (py + ph - padPx) / atlasH;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  }
  uv.needsUpdate = true;
  return geo;
}

function makePlaneAtlasQuad(w, h, pos, rotY, rotX, rect, atlasW = 1024, atlasH = 1024, padPx = 2) {
  const g = new THREE.PlaneGeometry(w, h);
  remapUvToAtlasRect(g, rect[0], rect[1], rect[2], rect[3], atlasW, atlasH, padPx);
  if (rotX) g.rotateX(rotX);
  if (rotY) g.rotateY(rotY);
  g.translate(pos[0], pos[1], pos[2]);
  return g;
}

// ---------------------------------------------------------------------------
// 2. 单例图集纹理工坊（1 张 1024×1024 玻璃+绿牌+五菱标+仪表主图集 + 1 张光效图集）
// ---------------------------------------------------------------------------

function makeCanvas(w, h) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function makeFallbackTexture(name, rgba = [255, 255, 255, 255]) {
  const data = new Uint8Array(rgba);
  const t = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  t.name = name;
  t.needsUpdate = true;
  return t;
}

function finishTex(canvas, name, isSRGB = true) {
  const t = new THREE.CanvasTexture(canvas);
  t.name = name;
  if (isSRGB) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

const ATLAS_RECT = Object.freeze({
  plateGreen: [12, 12, 500, 160],
  wulingBadge: [528, 12, 484, 160],
  cleanGlass: [12, 190, 260, 140],
  rearGlass: [288, 190, 480, 230],
  sideGlass: [783, 190, 225, 230],
  dashLcd: [12, 440, 480, 180],
  rearLogo: [508, 440, 504, 160],
  doorDecal: [12, 640, 500, 180],
});

function drawWulingDiamonds(g, cx, cy, scale) {
  // 经典五菱五颗菱形标（银红双色立体质感）
  const diamond = (x, y, rx, ry, rot, fill, stroke) => {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.beginPath();
    g.moveTo(0, -ry);
    g.lineTo(rx, 0);
    g.lineTo(0, ry);
    g.lineTo(-rx, 0);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    g.strokeStyle = stroke;
    g.lineWidth = 3;
    g.stroke();
    g.restore();
  };
  const red = '#e63338';
  const silver = '#f4f7fb';
  const rim = '#ffffff';
  // 中心底钻（红色五菱核）
  diamond(cx, cy + 12 * scale, 18 * scale, 30 * scale, 0, red, rim);
  // 内侧两翼（银红渐变视觉）
  diamond(cx - 28 * scale, cy + 2 * scale, 16 * scale, 28 * scale, -0.42, silver, '#d8383d');
  diamond(cx + 28 * scale, cy + 2 * scale, 16 * scale, 28 * scale, 0.42, silver, '#d8383d');
  // 外侧两翼（亮银展翼）
  diamond(cx - 56 * scale, cy - 12 * scale, 15 * scale, 26 * scale, -0.82, silver, '#d8383d');
  diamond(cx + 56 * scale, cy - 12 * scale, 15 * scale, 26 * scale, 0.82, silver, '#d8383d');
}

function getMiniEvAtlas() {
  return getOrCreateCached(TEX_CACHE, 'wuling_miniev_atlas_v1', () => {
    const c = makeCanvas(1024, 1024);
    if (!c) return makeFallbackTexture('WulingMiniEvAtlasFallback');
    const g = c.getContext('2d');
    g.clearRect(0, 0, 1024, 1024);

    // (1) 中国新能源小型车渐变绿牌「桂B·D50888」
    g.save();
    g.translate(ATLAS_RECT.plateGreen[0], ATLAS_RECT.plateGreen[1]);
    const grad = g.createLinearGradient(0, 0, 0, 160);
    grad.addColorStop(0, '#f4fcf7');
    grad.addColorStop(0.35, '#bff3cf');
    grad.addColorStop(1, '#39c26b');
    g.fillStyle = grad;
    g.fillRect(0, 0, 500, 160);
    g.strokeStyle = '#18241d';
    g.lineWidth = 8;
    g.strokeRect(6, 6, 488, 148);
    g.fillStyle = '#111915';
    g.font = '900 74px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(modelPlates.miniev, 250, 84);
    g.restore();

    // (2) 车头亮黑饰板 + 银红五菱五钻徽标
    g.save();
    g.translate(ATLAS_RECT.wulingBadge[0], ATLAS_RECT.wulingBadge[1]);
    g.fillStyle = '#171b22';
    g.fillRect(0, 0, 484, 160);

    drawWulingDiamonds(g, 242, 82, 1.35);
    g.restore();

    // (3) 通透浅蓝车窗玻璃
    g.save();
    g.fillStyle = 'rgba(188, 220, 228, 0.12)';
    g.fillRect(ATLAS_RECT.cleanGlass[0], ATLAS_RECT.cleanGlass[1], ATLAS_RECT.cleanGlass[2], ATLAS_RECT.cleanGlass[3]);
    g.restore();

    g.save();
    g.translate(...ATLAS_RECT.sideGlass.slice(0, 2));
    g.fillStyle = 'rgba(107, 148, 159, 0.28)';
    g.fillRect(0, 0, 225, 230);
    g.fillStyle = 'rgba(232, 246, 244, 0.16)';
    g.beginPath();
    g.moveTo(96, 0); g.lineTo(124, 0); g.lineTo(32, 230); g.lineTo(4, 230);
    g.fill();
    g.restore();

    // (4) 后风挡除雾丝玻璃
    g.save();
    g.translate(ATLAS_RECT.rearGlass[0], ATLAS_RECT.rearGlass[1]);
    g.fillStyle = 'rgba(176, 218, 244, 0.30)';
    g.fillRect(0, 0, 480, 230);
    g.strokeStyle = 'rgba(24, 28, 34, 0.72)';
    g.lineWidth = 12;
    g.strokeRect(6, 6, 468, 218);
    g.strokeStyle = 'rgba(205, 130, 74, 0.40)';
    g.lineWidth = 2.5;
    for (let y = 40; y <= 190; y += 24) {
      g.beginPath();
      g.moveTo(22, y);
      g.lineTo(458, y);
      g.stroke();
    }
    g.restore();

    // (5) MINIEV 彩色液晶小仪表
    g.save();
    g.translate(ATLAS_RECT.dashLcd[0], ATLAS_RECT.dashLcd[1]);
    g.fillStyle = '#141922';
    g.fillRect(0, 0, 480, 180);
    g.textBaseline = 'middle';
    g.fillStyle = '#88ddba';
    g.font = 'bold 28px Arial,sans-serif';
    g.fillText('READY', 24, 42);
    g.fillRect(24, 131, 432, 4);
    g.fillStyle = '#dcdad2';
    g.font = 'bold 24px Arial,sans-serif';
    g.fillText('km/h', 354, 100);
    g.restore();

    // 数字字模与静态贴花共用图集；每辆车只更新一个车速 uniform。
    g.save();
    g.font = 'bold 90px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    for (let n = 0; n < 10; n++) g.fillText(String(n), n * 64 + 32, 908);
    g.restore();

    // (6) 车尾黑饰条 + WULING MINIEV 标识
    g.save();
    g.translate(ATLAS_RECT.rearLogo[0], ATLAS_RECT.rearLogo[1]);
    g.fillStyle = '#181c24';
    g.fillRect(0, 0, 504, 160);
    g.fillStyle = '#f8f6ef';
    g.font = '900 44px "Helvetica Neue",Arial,sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('WULING · MINIEV', 252, 62);
    g.fillStyle = '#f2aec4';
    g.font = '800 30px "PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText('马卡龙紫荆花版 · 柳州', 252, 118);
    g.restore();

    // (7) 车侧马卡龙紫荆花小拉花（透明底）
    g.save();
    g.translate(ATLAS_RECT.doorDecal[0], ATLAS_RECT.doorDecal[1]);
    g.fillStyle = '#914b67';
    g.fillRect(45, 84, 142, 4);
    g.fillStyle = '#9f4567';
    for (let i = 0; i < 5; i++) {
      const angle = i * 2 * Math.PI / 5;
      g.beginPath();
      g.ellipse(218 + 22 * Math.sin(angle), 83 - 22 * Math.cos(angle), 11, 18, angle, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#fff1ca';
    g.beginPath();
    g.arc(218, 83, 8, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#873d60';
    g.font = 'italic 800 40px "Helvetica Neue","PingFang SC",sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('Macaron', 355, 88);
    g.restore();

    return finishTex(c, 'WulingMiniEvAtlas', true);
  });
}

const FX_RECT = Object.freeze({
  coneBeam: [0, 0, 128, 128],
  amberGlow: [128, 0, 128, 128],
});

function getMiniEvFxAtlas() {
  return getOrCreateCached(TEX_CACHE, 'wuling_miniev_fx_atlas_v1', () => {
    const c = makeCanvas(256, 128);
    if (!c) return makeFallbackTexture('WulingMiniEvFxFallback');
    const g = c.getContext('2d');
    g.clearRect(0, 0, 256, 128);

    // 左半：前灯锥柔光
    const cg = g.createLinearGradient(0, 0, 0, 128);
    cg.addColorStop(0, 'rgba(255,248,228,0.85)');
    cg.addColorStop(0.5, 'rgba(255,244,210,0.34)');
    cg.addColorStop(1, 'rgba(255,240,196,0.0)');
    g.fillStyle = cg;
    g.fillRect(0, 0, 128, 128);

    // 右半：双闪径向光晕
    const ag = g.createRadialGradient(192, 64, 4, 192, 64, 60);
    ag.addColorStop(0, 'rgba(255,220,120,1.0)');
    ag.addColorStop(0.42, 'rgba(255,152,24,0.72)');
    ag.addColorStop(1, 'rgba(255,110,0,0.0)');
    g.fillStyle = ag;
    g.fillRect(128, 0, 128, 128);

    return finishTex(c, 'WulingMiniEvFxAtlas', true);
  });
}

// ---------------------------------------------------------------------------
// 3. 模块级几何原型构建（100% 共享，二次实例化零重新建模）
// ---------------------------------------------------------------------------

function tagColor(geo, hex) {
  const col = new THREE.Color(hex);
  const count = geo.attributes.position.count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = col.r;
    arr[i * 3 + 1] = col.g;
    arr[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function tagLampChannel(geo, channelId) {
  const count = geo.attributes.position.count;
  const arr = new Float32Array(count);
  arr.fill(channelId);
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  geo.setAttribute('aChannel', new THREE.BufferAttribute(arr, 1));
  return geo;
}

function getMiniEvPrototypes() {
  return getOrCreateCached(PROTO_CACHE, 'wuling_miniev_proto_v1', () => {
    const paintParts = [];
    const matteParts = [];
    const glassParts = [];
    const lampParts = [];
    const fxParts = [];

    const addPaint = (geo, hex) => paintParts.push({ geo: tagColor(geo, hex), matKey: 'paint' });
    const addMatte = (geo, hex) => matteParts.push({ geo: tagColor(geo, hex), matKey: 'matte' });

    // ---------- A. 经典萌系方盒子紫荆粉车身 ----------
    // 车壳沿两侧包围乘员舱，轮拱留出实际开口。
    const sill = new THREE.Shape();
    sill.moveTo(-1.41, 0.31);
    for (const axle of [FRONT_AXLE_Z, REAR_AXLE_Z]) {
      for (let i = 0; i <= 10; i++) {
        const angle = i * Math.PI / 10;
        sill.lineTo(-axle - Math.cos(angle) * 0.29, 0.27 + Math.sin(angle) * 0.29);
      }
    }
    sill.lineTo(1.38, 0.33);
    sill.lineTo(1.38, 0.79);
    sill.lineTo(1.26, 0.94);
    sill.lineTo(-0.86, 0.94);
    sill.lineTo(-1.38, 0.82);
    sill.closePath();
    for (const sx of [-1, 1]) {
      const side = new THREE.ExtrudeGeometry(sill, {
        depth: 0.055, bevelThickness: 0.018, bevelSize: 0.016, bevelSegments: 1, curveSegments: 1,
      });
      side.rotateY(Math.PI / 2);
      side.translate(sx * 0.675 - 0.0275, 0, 0);
      addPaint(side, PAL.pinkBody);
      addMatte(box(0.09, 0.035, 2.04, sx * 0.65, 0.94, -0.19), PAL.cabinDark);
    }
    addPaint(rbox(1.35, 0.49, 0.32, 0, 0.62, 1.23), PAL.pinkBody);
    addPaint(rbox(1.35, 0.59, 0.20, 0, 0.65, -1.28), PAL.pinkBody);
    addMatte(box(1.30, 0.07, 2.45, 0, 0.29, -0.05), PAL.cabinDark);
    // 萌系短前机盖（微微前倾，z: +0.86 ~ +1.42）
    addPaint(panelSkin(1.39, 0.65, 0.12, 0, [[-0.067, 0.025], [-0.037, 0], [0.018, 0.015], [0.045, 0.065]]).rotateX(0.18).translate(0, 0.895, 1.10), PAL.pinkBody);
    for (const sx of [-1, 1]) {
      addMatte(box(0.014, 0.024, 1.32, sx * 0.723, 0.34, 0.01), PAL.pinkDeep);
      addPaint(box(0.014, 0.012, 1.18, sx * 0.725, 0.83, 0.04), PAL.seatPinkTrim);
    }
    // 前后圆润保险杠（同色紫荆粉 + 下黑唇）
    addPaint(rbox(1.44, 0.24, 0.18, 0, 0.36, 1.38, 0, 0, 0, 0.26), PAL.pinkDeep);
    addPaint(rbox(1.44, 0.24, 0.16, 0, 0.36, -1.39, 0, 0, 0, 0.26), PAL.pinkDeep);
    addMatte(box(1.36, 0.07, 0.16, 0, 0.22, 1.39), PAL.matteBlack);
    addMatte(box(1.36, 0.07, 0.14, 0, 0.22, -1.40), PAL.matteBlack);
    // 底盘护板与侧裙黑饰条
    addMatte(box(1.32, 0.08, 2.52, 0, 0.22, 0.0), PAL.matteBlack);
    addMatte(box(0.06, 0.08, 1.24, 0.71, 0.24, 0.0), PAL.matteBlack);
    addMatte(box(0.06, 0.08, 1.24, -0.71, 0.24, 0.0), PAL.matteBlack);
    // 车头亮黑贯通饰板（放五菱银红标与方灯）
    addPaint(rbox(1.38, 0.30, 0.09, 0, 0.695, 1.398, 0, 0, 0, 0.30), PAL.pinkBody);
    addMatte(rbox(0.81, 0.089, 0.045, 0, 0.746, 1.43), PAL.cabinDark);
    // 车头下方微笑进气口
    addMatte(rbox(0.86, 0.12, 0.06, 0, 0.36, 1.46, 0, 0, 0, 0.25), PAL.matteBlack);
    // 车尾贯通黑饰条
    addMatte(rbox(1.32, 0.18, 0.06, 0, 0.78, -1.41, 0, 0, 0, 0.18), PAL.matteBlack);

    // ---------- B. 奶油白撞色车顶 + A/B/C 柱 ----------
    // 奶油白方盒顶盖（y: 1.50 ~ 1.62）
    addPaint(panelSkin(1.36, 1.95, 0.17, -0.25, [[1.505, 0.045], [1.535, 0], [1.578, 0.015], [1.615, 0.11]]), PAL.creamRoof);
    // 奶油白 A/B/C 柱（左右对称）
    for (const sx of [1, -1]) {
      // A 柱（斜向前机盖）
      addPaint(strutBetween([sx * 0.64, 0.94, 0.86], [sx * 0.60, 1.52, 0.62], 0.042, 0.038), PAL.creamRoof);
      // B 柱（直立中间窗框）
      addPaint(strutBetween([sx * 0.65, 0.92, -0.06], [sx * 0.61, 1.52, -0.08], 0.044, 0.042), PAL.cabinDark);
      // C 柱（宽厚复古方盒尾柱）
      addPaint(rbox(0.08, 0.62, 0.24, sx * 0.63, 1.22, -1.10, 0, 0, sx * 0.04, 0.18), PAL.creamRoof);
      addMatte(box(0.052, 0.032, 1.66, sx * 0.628, 1.50, -0.23), PAL.cabinDark);
      // 上窗沿奶油白纵梁
      addPaint(box(0.06, 0.06, 1.82, sx * 0.61, 1.52, -0.28), PAL.creamRoof);
      // 奶油白外后视镜 + 黑镜柄
      addMatte(box(0.07, 0.04, 0.05, sx * 0.72, 0.98, 0.66), PAL.matteBlack);
      addPaint(rbox(0.11, 0.09, 0.08, sx * 0.78, 1.00, 0.64, 0, 0, 0, 0.30), PAL.creamRoof);
      // 银色门把手
      addPaint(rbox(0.03, 0.04, 0.13, sx * 0.72, 0.78, -0.18, 0, 0, 0, 0.25), PAL.silver);
      addPaint(box(0.085, 0.058, 0.012, sx * 0.78, 1.00, 0.595), 0xa7c5c9);
    }

    // Glass seals, wiper, hatch handle, reflectors and door shut lines all
    // share the existing matte pass. Their depth follows the actual panes.
    const trimParts = new Relief();
    for (const sign of [-1, 1]) {
      const paneAt = (u,v) => sign===1 ?
        [u*(.61-.032*v),.944+.57*v,.873-.239*v] :
        [u*(.573-.02*v),.95+.56*v,-1.281+.096*v];
      const band = (a,b,c,d) => trimParts.face([paneAt(a,b),paneAt(c,b),paneAt(c,d),paneAt(a,d)],0x202435,sign*3);
      band(-1,0,1,.083);
      band(-1,.938,1,1.011);
      for(const edge of [-1,1])band(edge*.944,.074,edge*1.055,.96);
      trimParts.strip([paneAt(-.43,.056),paneAt(.14,.122),paneAt(.64,.12)],[0,.015,sign*.003],0x19212c,sign*3);
      const quarter = [[.55,.946,-1.277],[.628,.946,-1.226],[.619,1.502,-1.197],[.53,1.506,-1.191]].map(([x,y,z])=>[sign*x,y,z]);
      trimParts.face(quarter,PAL.creamRoof,-3,[.69,.9,1.05,.98]);
      trimParts.face(quarter,PAL.cabinDark,3);
      trimParts.strip([[sign*.654,.943,-.972],[sign*.62,1.502,-.974]],[0,0,.031],PAL.cabinDark,sign);
      trimParts.strip([[sign*.657,.94,.81],[sign*.62,1.496,.606]],[0,0,-.039],PAL.cabinDark,sign);
      const x = .723 * sign;
      trimParts.strip([[x,.932,-.366],[x,.41,-.366],[x,.369,-.309],[x,.369,.539],[x,.413,.588],[x,.927,.626]],
        [0,-.006,-.006],0xad697e,sign);
      trimParts.strip([[x,.949,-1.22],[x,.946,.806]],[0,-.012,0],0x8c5e76,sign);
      trimParts.strip([[x,.352,-.61],[x,.352,.612]],[0,-.015,0],0xffd7dd,sign);
      trimParts.strip([[x,.776,-.255],[x,.776,-.105]],[0,-.023,0],0x854359,sign);
      trimParts.face([[x,.739,.878],[x,.765,.884],[x,.765,.988],[x,.743,.98]],0xfdf8dc,sign);
      trimParts.bezel(sign*.542,.334,1.472,.151,.058,.025,0x503143);
      trimParts.bezel(sign*.542,.333,1.474,.116,.029,.012,0xfff0d9);
      trimParts.bezel(sign*.529,.335,-1.476,.176,.077,.025,0x71303e,-1);
      trimParts.bezel(sign*.529,.338,-1.478,.142,.044,.017,0xe3384c,-1);
      trimParts.bezel(sign*.535,.669,-1.449,.195,.071,.018,0x341d2a,-1);
      trimParts.bezel(sign*.332,.357,1.492,.157,.01,.003,0x5f6572);
      trimParts.bezel(sign*.332,.386,1.492,.157,.01,.003,0x5f6572);
    }
    trimParts.strip([[.54,.95,-1.276],[-.54,.95,-1.276]],[0,-.038,.002],0x312036,-3);
    trimParts.strip([[.54,1.49,-1.194],[-.54,1.49,-1.194]],[0,.035,.002],0x222436,-3);
    trimParts.surround(0,.4,1.492,.498,.163,.017,.012,-.006,0x333446);
    trimParts.surround(0,.44,-1.476,.498,.161,.018,.012,-.005,0x303042,-1);
    trimParts.bezel(0,.611,-1.421,.278,.042,.018,0x683c52,-1);
    trimParts.bezel(0,.627,-1.424,.233,.019,.008,0xd8c1c7,-1);
    trimParts.strip([[-.541,.94,-1.285],[.541,.94,-1.285]],[0,-.016,0],0x543343,-3);
    trimParts.bezel(0,.798,1.455,.641,.009,.004,0x566070);
    trimParts.bezel(0,.681,1.451,.78,.03,.012,0x242836);
    for (const x of [-.375,-.214,.214,.375]) trimParts.bezel(x,.678,1.455,.069,.007,.003,0x989fad);
    // 驾驶舱细件独立合批，只在近景显示。
    const cabinParts = [];
    const cabin = (geo, color) => cabinParts.push({ geo, color });
    const trim = 0xba8280;
    const fabric = 0xc89b92;
    const inset = 0x534854;
    cabin(rbox(1.28, 0.19, 0.34, 0, 0.81, 0.69), PAL.creamAccent);
    cabin(rbox(1.30, 0.055, 0.37, 0, 0.915, 0.70), PAL.cabinDark);
    cabin(box(1.20, 0.013, 0.018, 0, 0.861, 0.517), trim);
    // 两侧与中间的风口，三枚空调旋钮。深色槽内嵌浅色叶片。
    for (const x of [-0.53, -0.08, 0.075, 0.54]) {
      cabin(rbox(0.118, 0.057, 0.022, x, 0.815, 0.516), inset);
      cabin(box(0.091, 0.007, 0.008, x, 0.817, 0.501), PAL.creamAccent);
    }
    cabin(rbox(0.32, 0.086, 0.022, 0, 0.747, 0.512), 0xa78681);
    for (const x of [-0.10, 0, 0.10]) {
      cabin(cyl(0.027, 0.027, 0.024, x, 0.747, 0.495, Math.PI / 2, 0, 0, 10), inset);
      cabin(box(0.005, 0.017, 0.004, x, 0.754, 0.481), PAL.creamRoof);
    }
    cabin(box(0.25, 0.009, 0.012, -0.32, 0.766, 0.516), trim);
    cabin(rbox(0.314, 0.135, 0.055, 0.32, 1.046, 0.68, -0.12), PAL.cabinDark);
    cabin(strutBetween([0.32, 0.83, 0.57], [0.32, 0.92, 0.41], 0.032), inset);
    cabin(rbox(0.14, 0.12, 0.38, 0, 0.41, 0.18), inset);
    cabin(cyl(0.043, 0.048, 0.037, 0, 0.49, 0.28, 0, 0, 0, 12), PAL.creamAccent);
    cabin(cyl(0.039, 0.039, 0.006, 0, 0.473, 0.10, 0, 0, 0, 12), PAL.matteBlack);
    // 前排座椅以围边、布面嵌片和横向压线分层，后排延续同款软包。
    for (const sx of [-1, 1]) {
      const x = sx * 0.32;
      for (const [z, width] of [[0.08, 0.43], [-0.68, 0.53]]) {
        const back = z - 0.20;
        cabin(rbox(width, 0.12, 0.42, x, 0.435, z), fabric);
        cabin(rbox(width - 0.045, 0.047, 0.37, x, 0.503, z), PAL.seatCream);
        cabin(rbox(width, 0.46, 0.12, x, 0.746, back, -0.13), fabric);
        cabin(rbox(width - 0.08, 0.36, 0.045, x, 0.75, back + 0.055, -0.13), PAL.seatCream);
        for (const y of [0.69, 0.77, 0.85]) {
          cabin(box(width - 0.13, 0.008, 0.009, x, y, back + 0.078 - (y - 0.75) * 0.13), 0xcbb4a9);
        }
        cabin(rbox(0.22, 0.15, 0.115, x, 1.033, back - 0.046, -0.10), PAL.seatCream);
      }
      cabin(rbox(0.040, 0.39, 1.08, sx * 0.636, 0.69, 0.17), 0xc8a8a0);
      cabin(box(0.070, 0.049, 0.45, sx * 0.603, 0.72, 0.18), PAL.creamAccent);
      cabin(box(0.015, 0.035, 0.112, sx * 0.607, 0.814, 0.40), inset);
      cabin(box(0.015, 0.013, 0.080, sx * 0.598, 0.82, 0.40), PAL.silver);
    }
    cabin(box(0.022, 0.061, 0.023, 0, 1.478, 0.59), inset);
    cabin(rbox(0.20, 0.069, 0.032, 0, 1.436, 0.59), PAL.cabinDark);
    cabin(box(0.17, 0.047, 0.005, 0, 1.436, 0.571), 0xa8bfc3);
    // 前挡双雨刮
    addMatte(box(0.44, 0.018, 0.02, 0.22, 0.96, 0.87, 0, 0, 0.10), PAL.matteBlack);
    addMatte(box(0.40, 0.018, 0.02, -0.24, 0.96, 0.87, 0, 0, 0.08), PAL.matteBlack);

    // ---------- D. 玻璃、绿牌「桂B·D50888」、五菱标、LCD 仪表（1 份图集 Mesh） ----------
    // 前风挡玻璃
    const wsGeo = buildQuadGeo(
      [-0.60, 0.95, 0.86],
      [0.60, 0.95, 0.86],
      [0.57, 1.50, 0.63],
      [-0.57, 1.50, 0.63]
    );
    remapUvToAtlasRect(wsGeo, ...ATLAS_RECT.cleanGlass);
    glassParts.push({ geo: wsGeo, matKey: 'glass' });

    // 后风挡玻璃（带除雾丝）
    const rwGeo = buildQuadGeo(
      [0.56, 0.96, -1.27],
      [-0.56, 0.96, -1.27],
      [-0.54, 1.48, -1.18],
      [0.54, 1.48, -1.18]
    );
    remapUvToAtlasRect(rwGeo, ...ATLAS_RECT.rearGlass);
    glassParts.push({ geo: rwGeo, matKey: 'glass' });

    // 左右侧窗（前门大窗 + 后排方窗）
    for (const sx of [1, -1]) {
      const sideF = buildQuadGeo(
        [sx * 0.65, 0.94, 0.80],
        [sx * 0.65, 0.94, -0.04],
        [sx * 0.61, 1.49, -0.06],
        [sx * 0.61, 1.49, 0.60]
      );
      if (sx < 0) {
        // Flip winding for -X side
        const sideFL = buildQuadGeo(
          [sx * 0.65, 0.94, -0.04],
          [sx * 0.65, 0.94, 0.80],
          [sx * 0.61, 1.49, 0.60],
          [sx * 0.61, 1.49, -0.06]
        );
        remapUvToAtlasRect(sideFL, ...ATLAS_RECT.sideGlass);
        glassParts.push({ geo: sideFL, matKey: 'glass' });
      } else {
        remapUvToAtlasRect(sideF, ...ATLAS_RECT.sideGlass);
        glassParts.push({ geo: sideF, matKey: 'glass' });
      }

      const sideR = sx > 0
        ? buildQuadGeo(
            [sx * 0.65, 0.94, -0.10],
            [sx * 0.65, 0.94, -0.96],
            [sx * 0.61, 1.49, -0.96],
            [sx * 0.61, 1.49, -0.10]
          )
        : buildQuadGeo(
            [sx * 0.65, 0.94, -0.96],
            [sx * 0.65, 0.94, -0.10],
            [sx * 0.61, 1.49, -0.10],
            [sx * 0.61, 1.49, -0.96]
          );
      remapUvToAtlasRect(sideR, ...ATLAS_RECT.sideGlass);
      glassParts.push({ geo: sideR, matKey: 'glass' });

      // 车门下缘马卡龙拉花
      glassParts.push({
        geo: makePlaneAtlasQuad(
          0.74,
          0.22,
          [sx * 0.724, 0.561, 0.152],
          sx > 0 ? Math.PI / 2 : -Math.PI / 2,
          0,
          ATLAS_RECT.doorDecal,
        ),
        matKey: 'glass',
      });
    }

    // 车头银红五菱标饰板贴片
    glassParts.push({
      geo: makePlaneAtlasQuad(0.28, 0.086, [0, 0.746, 1.454], 0, 0, ATLAS_RECT.wulingBadge),
      matKey: 'glass',
    });
    // 前新能源渐变绿牌「桂B·D50888」
    glassParts.push({
      geo: makePlaneAtlasQuad(0.46, 0.14, [0, 0.40, 1.494], 0, 0, ATLAS_RECT.plateGreen),
      matKey: 'glass',
    });
    // 后新能源渐变绿牌「桂B·D50888」
    glassParts.push({
      geo: makePlaneAtlasQuad(0.46, 0.14, [0, 0.44, -1.474], Math.PI, 0, ATLAS_RECT.plateGreen),
      matKey: 'glass',
    });
    // 车尾 WULING · MINIEV 标识
    glassParts.push({
      geo: makePlaneAtlasQuad(0.66, 0.15, [0, 0.78, -1.444], Math.PI, 0, ATLAS_RECT.rearLogo),
      matKey: 'glass',
    });
    // 左舵彩色液晶小仪表
    glassParts.push({
      geo: makePlaneAtlasQuad(0.28, 0.10, [0.32, 1.047, 0.647], Math.PI, 0.12, ATLAS_RECT.dashLcd),
      matKey: 'glass',
    });

    // ---------- E. 圆润方形前后 LED 灯组（6 通道单 Draw Call） ----------
    // 0: headLED, 1: amberHazard, 2: tailRed, 3: brakeRed, 4: reverseWhite, 5: drlRing
    function activeLens(channel, draw) {
      const lens = new Relief();
      draw(lens);
      lampParts.push({ geo: tagLampChannel(lens.geometry().deleteAttribute('color'), channel), matKey: 'lamp' });
    }
    for (const sx of [1, -1]) {
      const headX = sx * 0.485;
      addMatte(rbox(0.302, 0.225, 0.06, headX, 0.73, 1.435, 0, 0, 0, 0.45), PAL.matteBlack);
      trimParts.surround(headX, 0.731, 1.448, 0.311, 0.235, 0.041, 0.019, 0.02, 0x392b3a);
      trimParts.bezel(headX, 0.731, 1.468, 0.273, 0.197, 0.038, 0x111922);
      trimParts.turn(
        3,
        headX,
        0.736,
        1.469,
        [
          [0.072, 0, 0x393f4e],
          [0.058, 0.004, 0xc2cdd6],
          [0.045, 0.007, 0x273a50],
          [0, 0.009, 0x112a42],
        ],
        14,
      );
      activeLens(0, (l) =>
        l.turn(
          3,
          headX,
          0.736,
          1.479,
          [
            [0.04, 0, 0xffffff],
            [0, 0.005, 0xffffff],
          ],
          14,
        ),
      );
      activeLens(5, (l) => l.surround(headX, 0.733, 1.472, 0.245, 0.176, 0.046, 0.014, 0.002, 0xffffff));
      // 前转向/双闪琥珀灯
      lampParts.push({
        geo: tagLampChannel(box(0.096, 0.009, 0.005, headX, 0.663, 1.475), 1),
        matKey: 'lamp',
      });
      // 后圆润方形 LED 尾灯 + 刹车灯 + 转向灯 + 倒车灯
      const rearX = sx * 0.5;
      trimParts.surround(rearX, 0.78, -1.441, 0.269, 0.182, 0.039, 0.014, 0.012, 0x421a2e, -1);
      trimParts.bezel(rearX, 0.78, -1.453, 0.241, 0.154, 0.033, 0x8f1529, -1);
      trimParts.bezel(rearX, 0.8, -1.454, 0.182, 0.081, 0.018, 0x421120, -1);
      activeLens(2, (l) => l.surround(rearX, 0.78, -1.458, 0.224, 0.136, 0.039, 0.023, 0.002, 0xff3329, -1));
      for (let i = -1; i <= 1; i++)
        trimParts.bezel(rearX + i * 0.044, 0.788, -1.465, 0.029, 0.014, 0.006, 0xf78872, -1);
      lampParts.push({
        geo: tagLampChannel(box(0.14, 0.06, 0.03, sx * 0.50, 0.78, -1.448), 3),
        matKey: 'lamp',
      });
      lampParts.push({
        geo: tagLampChannel(box(0.08, 0.045, 0.03, sx * 0.57, 0.67, -1.442), 1),
        matKey: 'lamp',
      });
      lampParts.push({
        geo: tagLampChannel(box(0.08, 0.04, 0.03, sx * 0.43, 0.67, -1.442), 4),
        matKey: 'lamp',
      });
    }
    matteParts.push({ geo: trimParts.geometry(), matKey: 'matte' });
    // 从主驾看向 +Z 时，车身 +X 对应表盘左侧。
    for (let place = 0; place < 3; place++) {
      const digit = new THREE.PlaneGeometry(0.039, 0.070);
      digit.rotateX(0.12);
      digit.rotateY(Math.PI);
      digit.translate(0.355 - place * 0.035, 1.053, 0.642);
      lampParts.push({ geo: tagLampChannel(digit, 6 + place), matKey: 'lamp' });
    }
    // 高位刹车灯
    lampParts.push({
      geo: tagLampChannel(box(0.32, 0.032, 0.03, 0, 1.50, -1.21), 3),
      matKey: 'lamp',
    });

    // ---------- F. 叠加光效（前灯光锥 + 四角双闪光晕） ----------
    const addFxQuad = (geo, channel) => {
      const count = geo.attributes.position.count;
      const arr = new Float32Array(count);
      arr.fill(channel);
      geo.setAttribute('aFxChannel', new THREE.BufferAttribute(arr, 1));
      fxParts.push({ geo, matKey: 'fx' });
    };
    for (const sx of [1, -1]) {
      const cone = new THREE.CylinderGeometry(0.14, 1.15, 7.2, 8, 1, true);
      cone.rotateX(Math.PI / 2);
      cone.translate(sx * 0.48, 0.56, 1.44 + 3.6);
      remapUvToAtlasRect(cone, ...FX_RECT.coneBeam, 256, 128, 2);
      addFxQuad(cone, 0);

      // 前后双闪光晕片
      const fGlow = new THREE.PlaneGeometry(0.34, 0.26);
      remapUvToAtlasRect(fGlow, ...FX_RECT.amberGlow, 256, 128, 2);
      fGlow.translate(sx * 0.56, 0.56, 1.49);
      addFxQuad(fGlow, 1);

      const rGlow = new THREE.PlaneGeometry(0.34, 0.26);
      remapUvToAtlasRect(rGlow, ...FX_RECT.amberGlow, 256, 128, 2);
      rGlow.rotateY(Math.PI);
      rGlow.translate(sx * 0.57, 0.67, -1.49);
      addFxQuad(rGlow, 1);
    }

    // ---------- G. 共享方向盘（LOD0 可转动） ----------
    const swParts = [
      { geo: tagColor(box(0.043, 0.12, 0.026, 0, -0.085, 0), PAL.creamAccent), matKey: 'sw' },
      { geo: tagColor(new THREE.TorusGeometry(0.156, 0.019, 6, 22), PAL.matteBlack), matKey: 'sw' },
      ...[-1, 1].map(side => ({
        geo: tagColor(box(0.116, 0.029, 0.023, side * 0.10, -0.014, 0, 0, 0, side * 0.20), PAL.creamAccent),
        matKey: 'sw',
      })),
      ...[-1, 1].map(side => ({
        geo: tagColor(box(0.035, 0.010, 0.005, side * 0.016, -0.008, -0.035, 0, 0, side * 0.42), PAL.silver),
        matKey: 'sw',
      })),
      { geo: tagColor(rbox(0.13, 0.078, 0.055, 0, -0.01, -0.005), PAL.cabinDark), matKey: 'sw' },
    ];
    const steeringGeo = markShared(buildMergedByMaterial(swParts).get('sw'));

    // The hub is cut like five petals. Spin around X even on the mirrored
    // side. A pre-rotated copy also works when baked into traffic instances.
    const petals = new Relief();
    for(let k=0;k<5;k++){
      const a=k*Math.PI*.4;
      const petal=(r,t,d)=>[d,r*Math.cos(a+t),r*Math.sin(a+t)];
      petals.face([petal(.069,-.30,.075),petal(.146,-.432,.079),petal(.16,-.257,.081),
        petal(.164,0,.082),petal(.16,.257,.081),petal(.146,.432,.079),petal(.069,.30,.075)],
        PAL.hubCream,1,[.62,.77,1.05,1.2,1.05,.91,.69]);
      petals.face([petal(.137,-.175,.082),petal(.155,0,.083),petal(.137,.175,.082),petal(.115,0,.081)],0xf1c2cc,1);
    }
    const wheelGeo = markShared(
      buildMergedByMaterial([
        {
          geo: roadWheel(WHEEL_R, 0.165, {
            compact: true,
            rim: PAL.hubCream,
            cap: PAL.hubPink,
            plate: true,
            spokes: 0,
            rotor: false,
            inset: 0x1c2432,
            center: 0.305,
            dish: 0.73,
            studs: 0,
            n: 16,
          }),
        },
        { geo: petals.geometry() },
      ]).get('default'),
    );
    const wheelGeoRight = markShared(wheelGeo.clone().rotateY(Math.PI));
    const bodyPaintGeo = markShared(shadeFromSill(buildMergedByMaterial(paintParts).get('paint'), 0.235, 0.91, 0.56));
    const bodyMatteGeo = markShared(buildMergedByMaterial(matteParts).get('matte'));
    const glassDecalGeo = markShared(buildMergedByMaterial(glassParts.map(part => ({ ...part, keepUv: true }))).get('glass'));
    const lampsGeo = markShared(mergeGeometries(lampParts.map(({ geo }) => geo.index ? geo.toNonIndexed() : geo)));
    const fxGeo = markShared(mergeGeometries(fxParts.map(({ geo }) => geo)));

    // 中景保留双色轮廓与车窗，把四轮烘入一份共享网格。
    const midParts = [
      {geo:box(1.27,.42,2.76,0,.661,0),color:PAL.pinkBody},
      {geo:box(1.35,.178,2.52,0,.85,-.12),color:PAL.pinkBody},
      {geo:box(1.33,.08,1.942,0,1.554,-.25),color:PAL.creamRoof},
      {geo:box(1.391,.267,.197,0,.367,1.37),color:PAL.pinkDeep},
      {geo:box(1.393,.267,.171,0,.367,-1.38),color:PAL.pinkDeep},
      {geo:box(1.238,.069,2.893,0,.231,0),color:PAL.matteBlack},
      {geo:box(.871,.114,.035,0,.363,1.471),color:PAL.matteBlack},
      {geo:box(.447,.13,.016,0,.398,1.486),color:0x739779},
      {geo:box(.447,.13,.015,0,.44,-1.47),color:0x739779},
      { geo: box(1.34, 0.20, 0.07, 0, 0.72, 1.41), color: PAL.matteBlack },
      { geo: box(1.32, 0.18, 0.06, 0, 0.78, -1.41), color: PAL.matteBlack },
      { geo: box(1.30, 0.10, 2.50, 0, 0.24, 0), color: PAL.cabinDark },
    ];
    for (const { geo } of glassParts.slice(0, 2)) midParts.push({ geo, color: 0x677d87 });
    for (const side of [-1, 1]) {
      midParts.push({
        geo: new THREE.ShapeGeometry(sill, 1).rotateY(Math.PI / 2),
        scale: [side, 1, 1],
        pos: [side * 0.712, 0, 0],
        color: PAL.pinkBody,
      });
      const frame = new Relief();
      const profile = [
        [0.651, 0.936, 0.834],
        [0.65, 0.936, -1.043],
        [0.613, 1.52, -1.031],
        [0.614, 1.517, 0.604],
      ].map(([x, y, z]) => [x * side, y, z]);
      frame.face(profile, 0x566675, side, [0.47, 0.47, 1.33, 1.33]);
      frame.strip(
        [
          [side * 0.657, 0.94, -0.04],
          [side * 0.62, 1.526, -0.058],
        ],
        [0, 0, -0.06],
        0x283340,
        side,
      );
      midParts.push({ geo: frame.geometry() });
      midParts.push({ geo: box(0.094, 0.601, 0.242, side * 0.627, 1.224, -1.101), color: PAL.creamRoof });
      midParts.push({ geo: box(0.092, 0.084, 0.085, side * 0.77, 0.998, 0.633), color: PAL.creamRoof });
      midParts.push({ geo: box(0.081, 0.609, 0.068, side * 0.623, 1.22, 0.744, -0.39), color: PAL.creamRoof });
      for (const z of [FRONT_AXLE_Z, REAR_AXLE_Z]) {
        midParts.push({ geo: cylX(WHEEL_R, WHEEL_R, 0.16, side * HALF_TRACK, WHEEL_R, z, 12), color: PAL.tire });
        midParts.push({ geo: cylX(0.17, 0.17, 0.014, side * 0.726, WHEEL_R, z, 10), color: PAL.hubCream });
      }
    }
    return {
      middleGeo: markShared(buildMergedByMaterial(midParts).get('default')),
      cabinGeo: markShared(buildMergedByMaterial(cabinParts).get('default')),
      bodyPaintGeo,
      bodyMatteGeo,
      glassDecalGeo,
      lampsGeo,
      fxGeo,
      steeringGeo,
      wheelGeo,
      wheelGeoRight,
    };
  });
}

// ---------------------------------------------------------------------------
// 4. 共享材质与多通道车灯着色器
// ---------------------------------------------------------------------------

function getSharedMaterials(materialsLib) {
  const key = materialsLib && typeof materialsLib === 'object' ? materialsLib : DEFAULT_MAT_LIB_KEY;
  let pack = MAT_PACK_BY_LIB.get(key);
  if (pack) return pack;

  const paintMat = markShared(
    new THREE.MeshToonMaterial({
      color: 0xffffff, vertexColors: true, gradientMap: getAnimeToonGradient('crisp3'),
    })
  );
  enamel(paintMat);
  paintMat.name = 'MiniEvPaintGloss';

  const matteMat = markShared(
    new THREE.MeshToonMaterial({
      color: 0xffffff, vertexColors: true, gradientMap: getAnimeToonGradient('crisp3'),
    })
  );
  matteMat.name = 'MiniEvMatteTrim';

  const glassDecalMat = markShared(
    new THREE.MeshStandardMaterial({
      map: getMiniEvAtlas(),
      transparent: true,
      alphaTest: 0.04,
      depthWrite: false,
      roughness: 0.18,
      metalness: 0.08,
      side: THREE.DoubleSide,
    })
  );
  glassDecalMat.name = 'MiniEvGlassDecal';

  pack = { paintMat, matteMat, glassDecalMat };
  MAT_PACK_BY_LIB.set(key, pack);
  return pack;
}

function createLampMultiMaterial() {
  const speedKmh = { value: 0 };
  const lampCols = [
    new THREE.Color(0xfff6dc), // 0: headLED
    new THREE.Color(0x5a3408), // 1: amberHazard
    new THREE.Color(0x521216), // 2: tailRed
    new THREE.Color(0x641418), // 3: brakeRed
    new THREE.Color(0x8a929e), // 4: reverseWhite
    new THREE.Color(0xffffff), // 5: drlRing
  ];
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  mat.name = 'MiniEvLampMulti';
  mat.customProgramCacheKey = () => 'wuling_miniev_lamp_v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uLampCols = { value: lampCols };
    shader.uniforms.uSpeedKmh = speedKmh;
    shader.uniforms.uGlyphAtlas = { value: getMiniEvAtlas() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aChannel;\nvarying float vChannel;\nvarying vec2 vDialUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvChannel = aChannel; vDialUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uLampCols[6];\nuniform float uSpeedKmh;\nuniform sampler2D uGlyphAtlas;\nvarying float vChannel;\nvarying vec2 vDialUv;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        int ch = int(clamp(floor(vChannel + 0.5), 0.0, 5.0));
        vec3 lc = uLampCols[0];
        if (ch == 1) lc = uLampCols[1];
        else if (ch == 2) lc = uLampCols[2];
        else if (ch == 3) lc = uLampCols[3];
        else if (ch == 4) lc = uLampCols[4];
        else if (ch == 5) lc = uLampCols[5];
        if (vChannel > 5.5) {
          float place = floor(vChannel + 0.5) - 6.0;
          float divisor = place < 0.5 ? 100.0 : (place < 1.5 ? 10.0 : 1.0);
          if (divisor > 1.0 && uSpeedKmh < divisor) discard;
          float digit = mod(floor(uSpeedKmh / divisor), 10.0);
          vec2 coord = vec2((digit + vDialUv.x) * 64.0, 1024.0 - 964.0 + vDialUv.y * 116.0) / 1024.0;
          if (texture2D(uGlyphAtlas, coord).a < 0.45) discard;
          lc = vec3(0.83, 0.96, 0.90);
        }
        diffuseColor.rgb = lc;`
      );
  };
  return { mat, lampCols, speedKmh };
}

function createFxAdditiveMaterial() {
  const opacities = new THREE.Vector2(0, 0); // x: coneBeam, y: amberGlow
  const mat = new THREE.MeshBasicMaterial({
    map: getMiniEvFxAtlas(),
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  mat.name = 'MiniEvFxAdditive';
  mat.customProgramCacheKey = () => 'wuling_miniev_fx_v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFxOp = { value: opacities };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aFxChannel;\nvarying float vFxChannel;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFxChannel = aFxChannel;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uFxOp;\nvarying float vFxChannel;')
      .replace(
        '#include <dithering_fragment>',
        `float fxA = vFxChannel < 0.5 ? uFxOp.x : uFxOp.y;
        gl_FragColor.a *= fxA;
        gl_FragColor.rgb *= fxA;
        #include <dithering_fragment>`
      );
  };
  return { mat, opacities };
}

// ---------------------------------------------------------------------------
// 5. 工厂导出：createWulingMiniEV
// ---------------------------------------------------------------------------

export function createWulingMiniEV(materials = null, opts = {}) {
  const isRemote = Boolean(opts.isRemote);
  const proto = getMiniEvPrototypes();
  const shared = getSharedMaterials(materials);
  const { mat: lampMultiMat, lampCols, speedKmh } = createLampMultiMaterial();
  const fxBundle = isRemote ? null : createFxAdditiveMaterial();
  const fxAdditiveMat = fxBundle ? fxBundle.mat : null;
  const fxOpacities = fxBundle ? fxBundle.opacities : null;

  const root = new THREE.Group();
  root.name = isRemote ? 'WulingMiniEV_Remote' : 'WulingMiniEV';

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'BodyPivot';
  bodyPivot.position.y = SUSPENSION_PIVOT_Y;
  root.add(bodyPivot);

  const body = new THREE.Group();
  body.name = 'Body';
  body.position.y = -SUSPENSION_PIVOT_Y;
  bodyPivot.add(body);

  const lod0Group = new THREE.Group();
  lod0Group.name = 'LOD0Details';
  body.add(lod0Group);

  const paintMesh = new THREE.Mesh(proto.bodyPaintGeo, shared.paintMat);
  paintMesh.name = 'MiniEvBodyPaint';
  paintMesh.castShadow = !isRemote;
  paintMesh.receiveShadow = false;
  lod0Group.add(paintMesh);

  const matteMesh = new THREE.Mesh(proto.bodyMatteGeo, shared.matteMat);
  matteMesh.name = 'MiniEvBodyMatte';
  matteMesh.castShadow = !isRemote;
  matteMesh.receiveShadow = true;
  lod0Group.add(matteMesh);

  const glassMesh = new THREE.Mesh(proto.glassDecalGeo, shared.glassDecalMat);
  glassMesh.name = 'MiniEvGlassDecal';
  glassMesh.castShadow = false;
  glassMesh.receiveShadow = false;
  lod0Group.add(glassMesh);

  const middleBody = new THREE.Mesh(proto.middleGeo, shared.matteMat);
  middleBody.name = 'MiniEvMiddleBody';
  middleBody.visible = false;
  body.add(middleBody);

  const lampsMesh = new THREE.Mesh(proto.lampsGeo, lampMultiMat);
  lampsMesh.name = 'MiniEvLamps';
  lampsMesh.castShadow = false;
  lampsMesh.receiveShadow = false;
  body.add(lampsMesh);

  const cabinMesh = new THREE.Mesh(proto.cabinGeo, shared.matteMat);
  cabinMesh.name = 'MiniEvCabin';
  lod0Group.add(cabinMesh);

  const steeringWheel = new THREE.Mesh(proto.steeringGeo, shared.matteMat);
  steeringWheel.name = 'SteeringWheel';
  steeringWheel.position.set(0.32, 0.91, 0.416);
  steeringWheel.rotation.x = 0.34;
  lod0Group.add(steeringWheel);

  let fxAdditiveMesh = null;
  if (!isRemote && fxAdditiveMat) {
    fxAdditiveMesh = new THREE.Mesh(proto.fxGeo, fxAdditiveMat);
    fxAdditiveMesh.name = 'MiniEvFxAdditive';
    fxAdditiveMesh.visible = false;
    fxAdditiveMesh.renderOrder = 3;
    body.add(fxAdditiveMesh);
  }

  // 远端车辆 0 动态光源：改用 ProceduralAssetUtils.createGroundBeamPatch 地面假光斑
  let groundBeam = null;
  let headSpotLight = null;
  if (isRemote) {
    groundBeam = createGroundBeamPatch(2.6, 7.6, 0xfff3d4, 0.32, { y: 0.04, sharedMaterial: false });
    groundBeam.name = 'MiniEvRemoteGroundBeam';
    groundBeam.position.set(0, 0.04, 1.44);
    groundBeam.visible = false;
    groundBeam.userData.keepWorldLayer = true;
    root.add(groundBeam);
  } else {
    headSpotLight = new THREE.SpotLight(0xfff5dc, 0, 26, Math.PI * 0.28, 0.55, 1.35);
    headSpotLight.name = 'MiniEvHeadSpotLight';
    headSpotLight.position.set(0, 0.74, 1.46);
    headSpotLight.target.position.set(0, 0.05, 12.5);
    headSpotLight.castShadow = false;
    headSpotLight.visible = false;
    body.add(headSpotLight);
    body.add(headSpotLight.target);
  }

  // 四轮独立挂载（复用左右共享轮毂 + shared.matteMat，底面严格 y = 0.00m）
  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.position.set(HALF_TRACK, WHEEL_R, FRONT_AXLE_Z);
  root.add(frontLeftPivot);
  const frontLeftWheel = new THREE.Mesh(proto.wheelGeo, shared.matteMat);
  frontLeftWheel.name = 'WheelFL';
  frontLeftPivot.add(frontLeftWheel);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.position.set(-HALF_TRACK, WHEEL_R, FRONT_AXLE_Z);
  root.add(frontRightPivot);
  const frontRightWheel = new THREE.Mesh(proto.wheelGeoRight, shared.matteMat);
  frontRightWheel.name = 'WheelFR';
  frontRightPivot.add(frontRightWheel);

  const rearLeftWheel = new THREE.Mesh(proto.wheelGeo, shared.matteMat);
  rearLeftWheel.name = 'WheelRL';
  rearLeftWheel.position.set(HALF_TRACK, WHEEL_R, REAR_AXLE_Z);
  root.add(rearLeftWheel);

  const rearRightWheel = new THREE.Mesh(proto.wheelGeoRight, shared.matteMat);
  rearRightWheel.name = 'WheelRR';
  rearRightWheel.position.set(-HALF_TRACK, WHEEL_R, REAR_AXLE_Z);
  root.add(rearRightWheel);

  // LOD1 脚底假阴影贴片
  const blobShadow = createBlobShadow(MINIEV_DIMS.width * 1.12, MINIEV_DIMS.length * 1.04, 0.42);
  blobShadow.name = 'MiniEvBlobShadow';
  blobShadow.visible = false;
  root.add(blobShadow);

  // 4 座挂点（中国左舵：+X 主驾 +0.32，-X 副驾 -0.32，后排双座）
  const makeSeat = (name, x, y, z, exitSide, isDriver) => {
    const mount = new THREE.Group();
    mount.name = `SeatMount_${name}`;
    mount.position.set(x, y, z);
    body.add(mount);
    return {
      name,
      mount,
      isDriver,
      exitSide,
      occupantOffsetY: -0.245,
      occupantOffsetZ: isDriver ? 0.035 : 0,
      eyeOffset: new THREE.Vector3(0, 0.78, -0.16),
    };
  };
  const seats = [
    makeSeat('主驾驶位', 0.32, 0.46, 0.06, 1, true),
    makeSeat('副驾驶位', -0.32, 0.46, 0.06, -1, false),
    makeSeat('后排左座', 0.30, 0.46, -0.66, 1, false),
    makeSeat('后排右座', -0.30, 0.46, -0.66, -1, false),
  ];

  // 零开销双闪代理（与 AE86/Taxi 兼容）
  const hazardGlowProxy = { visible: false, material: { opacity: 0 }, userData: {} };
  const popupPivot = new THREE.Group();

  // 状态机
  let headlightsOn = false;
  let hazardsOn = false;
  let braking = false;
  let reversing = false;
  let engineRunning = true;
  let popupProgress = 0;
  let currentLod = 0;
  let hazardPhase = 0;
  let hazardBlinkActive = false;
  let smoothSteer = 0;
  let wheelRoll = 0;
  let smoothRoll = 0;
  let smoothPitch = 0;
  let lastSpeed = 0;
  let waveT = 0;

  const HAZARD_PERIOD = 0.76;
  const HAZARD_ON_DUR = 0.40;

  const COL = {
    headOn: new THREE.Color(0xfff9e8),
    headOff: new THREE.Color(0xd2dae4),
    amberOn: new THREE.Color(0xffaa18),
    amberOff: new THREE.Color(0x523108),
    tailOn: new THREE.Color(0xff3842),
    tailOff: new THREE.Color(0x58141a),
    brakeActive: new THREE.Color(0xff2228),
    brakeTailOn: new THREE.Color(0xb8222a),
    brakeOff: new THREE.Color(0x4a1014),
    revOn: new THREE.Color(0xf6fbff),
    revOff: new THREE.Color(0x7c8490),
    drlOn: new THREE.Color(0xffffff),
    drlOff: new THREE.Color(0xc8d2de),
  };

  function applyVisualLights(nightK) {
    const hazLit = hazardsOn && hazardBlinkActive;
    lampCols[0].copy(headlightsOn ? COL.headOn : COL.headOff);
    lampCols[1].copy(hazLit ? COL.amberOn : COL.amberOff);
    lampCols[2].copy(headlightsOn ? COL.tailOn : COL.tailOff);
    if (braking) lampCols[3].copy(COL.brakeActive);
    else if (headlightsOn) lampCols[3].copy(COL.brakeTailOn);
    else lampCols[3].copy(COL.brakeOff);
    lampCols[4].copy(reversing ? COL.revOn : COL.revOff);
    lampCols[5].copy(engineRunning || headlightsOn ? COL.drlOn : COL.drlOff);

    const coneOp = !isRemote && headlightsOn ? THREE.MathUtils.lerp(0.06, 0.18, nightK) : 0;
    const amberOp = hazLit ? THREE.MathUtils.lerp(0.75, 0.95, nightK) : 0;

    hazardGlowProxy.visible = hazLit;
    hazardGlowProxy.material.opacity = amberOp;
    if (fxOpacities && fxAdditiveMesh) {
      fxOpacities.set(coneOp, amberOp);
      fxAdditiveMesh.visible = currentLod === 0 && (coneOp > 0.002 || amberOp > 0.002);
    }

    if (groundBeam) {
      const gOp = headlightsOn ? THREE.MathUtils.lerp(0.08, 0.32, nightK) : 0;
      groundBeam.visible = gOp > 0.01 && currentLod < 2;
      if (groundBeam.material) groundBeam.material.opacity = gOp;
      blobShadow.visible = currentLod === 1 && !groundBeam.visible;
    }

    if (headSpotLight) {
      const spotIntensity = currentLod === 0 && headlightsOn ? THREE.MathUtils.lerp(1.4, 5.2, nightK) : 0;
      const spotActive = spotIntensity > 0.01;
      headSpotLight.visible = spotActive;
      headSpotLight.intensity = spotActive ? spotIntensity : 0;
    }
  }

  function setLod(level) {
    const next = typeof level === 'string'
      ? (level === 'lod2' ? 2 : level === 'lod1' ? 1 : 0)
      : Math.max(0, Math.min(2, Math.floor(Number(level) || 0)));
    currentLod = next;
    root.visible = next < 2;
    lod0Group.visible = next === 0;
    const cast = !isRemote && next === 0;
    paintMesh.castShadow = cast;
    matteMesh.castShadow = cast;
    middleBody.visible = next === 1;
    for (const wheel of [frontLeftPivot, frontRightPivot, rearLeftWheel, rearRightWheel]) wheel.visible = next === 0;
    blobShadow.visible = next === 1 && !groundBeam?.visible;
    if (fxAdditiveMesh && next !== 0) fxAdditiveMesh.visible = false;
    if (next > 0 && headSpotLight) headSpotLight.visible = false;
  }

  function setHeadlights(on) {
    headlightsOn = !!on;
    applyVisualLights(0);
  }
  function getHeadlights() {
    return headlightsOn;
  }
  function setHazards(on) {
    const next = !!on;
    if (next && !hazardsOn) hazardPhase = 0;
    hazardsOn = next;
    hazardBlinkActive = hazardsOn && hazardPhase < HAZARD_ON_DUR;
    applyVisualLights(0);
  }
  function getHazards() {
    return hazardsOn;
  }
  function setBraking(on) {
    braking = !!on;
  }
  function setReversing(on) {
    reversing = !!on;
  }
  function setEngineRunning(on) {
    engineRunning = !!on;
    applyVisualLights(0);
  }
  function getEngineRunning() {
    return engineRunning;
  }
  function setPopupProgress(v) {
    popupProgress = THREE.MathUtils.clamp(Number(v) || 0, 0, 1);
  }
  function getPopupProgress() {
    return popupProgress;
  }

  applyVisualLights(0);

  function update(dt, state = {}) {
    const h = Math.min(Math.max(dt || 0, 0), 0.05);
    waveT += h;

    if (typeof state.headlightsOn === 'boolean') headlightsOn = state.headlightsOn;
    if (typeof state.hazardsOn === 'boolean') {
      if (state.hazardsOn && !hazardsOn) hazardPhase = 0;
      hazardsOn = state.hazardsOn;
    }
    if (typeof state.engineRunning === 'boolean') engineRunning = state.engineRunning;
    if (typeof state.braking === 'boolean') braking = state.braking;
    if (typeof state.reversing === 'boolean') reversing = state.reversing;
    else if (typeof state.speed === 'number') reversing = state.speed < -0.15;

    if (currentLod >= 2) return;

    if (hazardsOn) {
      hazardPhase = (hazardPhase + h) % HAZARD_PERIOD;
      hazardBlinkActive = hazardPhase < HAZARD_ON_DUR;
    } else {
      hazardPhase = 0;
      hazardBlinkActive = false;
    }

    const targetSteer = Number.isFinite(state.steer) ? state.steer : 0;
    smoothSteer += (targetSteer - smoothSteer) * Math.min(1, h * 14);
    frontLeftPivot.rotation.y = smoothSteer > 0 ? smoothSteer * 1.06 : smoothSteer * 0.94;
    frontRightPivot.rotation.y = smoothSteer < 0 ? smoothSteer * 1.06 : smoothSteer * 0.94;
    if (currentLod === 0) {
      steeringWheel.rotation.z = smoothSteer * 2.6;
    }

    const speed = Number.isFinite(state.speed) ? state.speed : 0;
    speedKmh.value = Math.min(999, Math.round(Math.abs(speed) * 3.6));
    wheelRoll += (speed * h) / WHEEL_R;
    frontLeftWheel.rotation.x = wheelRoll;
    frontRightWheel.rotation.x = wheelRoll;
    rearLeftWheel.rotation.x = wheelRoll;
    rearRightWheel.rotation.x = wheelRoll;

    const accel = h > 1e-4 ? THREE.MathUtils.clamp((speed - lastSpeed) / h, -14, 14) : 0;
    lastSpeed = speed;
    const targetRoll = Number.isFinite(state.roll)
      ? state.roll
      : THREE.MathUtils.clamp(smoothSteer * speed * 0.011, -0.075, 0.075);
    const targetPitch = Number.isFinite(state.pitch)
      ? state.pitch
      : THREE.MathUtils.clamp(-accel * 0.0042 + (braking && Math.abs(speed) > 0.5 ? 0.022 : 0), -0.042, 0.048);
    smoothRoll += (targetRoll - smoothRoll) * Math.min(1, h * 9);
    smoothPitch += (targetPitch - smoothPitch) * Math.min(1, h * 9);
    bodyPivot.rotation.z = smoothRoll;
    bodyPivot.rotation.x = smoothPitch;
    body.position.y = -SUSPENSION_PIVOT_Y;

    const nightK = Number.isFinite(state.nightFactor)
      ? THREE.MathUtils.clamp(state.nightFactor, 0, 1)
      : state.isNight
        ? 1
        : 0;
    applyVisualLights(nightK);
  }

  function dispose() {
    return safeDisposeInstance(root, { removeFromParent: true });
  }

  return {
    group: root,
    lod0Group,
    blobShadow,
    DIMS: MINIEV_DIMS,
    parts: {
      body,
      bodyPivot,
      popupL: popupPivot,
      popupR: popupPivot,
      popupPivot,
      frontLeftPivot,
      frontRightPivot,
      frontLeftWheel,
      frontRightWheel,
      rearLeftWheel,
      rearRightWheel,
      steeringWheel,
      beamL: fxAdditiveMesh,
      beamR: fxAdditiveMesh,
      groundBeam,
      hazardGlows: [hazardGlowProxy],
      fxAdditiveMesh,
      headSpotLight,
    },
    seats,
    lights: {
      lampMultiMat,
      headLens: { color: lampCols[0] },
      hazardAmber: { color: lampCols[1] },
      tailRed: { color: lampCols[2] },
      brakeRed: { color: lampCols[3] },
      reverseWhite: { color: lampCols[4] },
      drlWhite: { color: lampCols[5] },
      hazardGlowMat: fxAdditiveMat,
      beamMat: fxAdditiveMat,
      spotLight: headSpotLight,
    },
    setHeadlights,
    getHeadlights,
    setHazards,
    getHazards,
    setBraking,
    setBrakeLights: setBraking,
    setReversing,
    setEngineRunning,
    getEngineRunning,
    setPopupProgress,
    getPopupProgress,
    setLod,
    setLOD: setLod,
    getLod: () => currentLod,
    update,
    dispose,
  };
}

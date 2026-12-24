import { modelPlates } from './VehiclePlates.js';
import * as THREE from 'three';
import { Relief, distantWheel, pressedBox, roadWheel, shadeFromSill, windowSeal } from './VehicleDetails.js';
import { enamel } from './VehicleFinish.js';
import {
  SEGMENTS,
  getOrCreateCached,
  markShared,
  safeDisposeInstance,
  buildMergedByMaterial,
  createBlobShadow,
} from './ProceduralAssetUtils.js';

/**
 * Toyota Sprinter Trueno AE86（中国标准左舵 LHD · 黑白熊猫双色 GT-APEX 三门掀背轿跑）
 * 严格遵循 docs/MULTIPLAYER_ASSET_SPEC.md 联机资产规范：
 * - 外观零降质、底层静态合批（高光熊猫烤漆 / 哑光黑件与内饰 / 窗玻+图集 / 多通道车灯 / 叠加光效 / 车底假影，共 <= 6 材质，<= 12 可见 Mesh）
 * - 全局几何与贴图单例缓存池（二次实例化 100% 共享 BufferGeometry 与静态材质，safeDisposeInstance 严守释放边界）
 * - 完整 LOD0 / LOD1 / LOD2 切换 + isRemote 远端模式（0 实时光源，改用路面假光斑 + 自发光灯壳）
 *
 * 本地坐标系约定（中国标准左舵 LHD）：
 * - 车头朝 +Z，车尾朝 -Z，地面 y = 0.00m（四只轮胎最底面严格落在 y = 0.00m）
 * - 右手系：面向 +Z 时，车左侧（中国标准左舵驾驶位）为 +X，车右侧（副驾）为 -X
 */

export const AE86_DIMS = Object.freeze({
  length: 4.22,
  width: 1.66,
  height: 1.34,
  wheelBase: 2.40,
  track: 1.40,
  wheelR: 0.31,
  radius: 0.92,
});

const WHEEL_R = AE86_DIMS.wheelR; // 0.31m
const HALF_TRACK = AE86_DIMS.track * 0.5; // 0.70m
const FRONT_AXLE_Z = 1.23;
const REAR_AXLE_Z = FRONT_AXLE_Z - AE86_DIMS.wheelBase; // -1.17m（轴距严格 2.40m）
const SUSPENSION_PIVOT_Y = 0.34;
const POPUP_MAX_RAD = 0.78; // ~44.7° 经典 AE86 跳灯展开角

// 模块级单例缓存池（几何原型、贴图图集、按材质库缓存的共享材质）
const PROTO_CACHE = new Map();
const TEX_CACHE = new Map();
const MAT_PACK_BY_LIB = new WeakMap();
const DEFAULT_MAT_LIB_KEY = Object.freeze({ __default: true });

// 颜色调色板（精确保留原版熊猫涂装、哑光件与内饰质感分层）
const PAL = Object.freeze({
  white: 0xf4f5f0,
  blackGloss: 0x181a1e,
  matteBlack: 0x181a1e,
  cabinDark: 0x232730,
  seatCloth: 0x3a2c32,
  seatBolster: 0x22252d,
  tire: 0x191b1f,
  watanabe: 0x343a45,
  rimLip: 0xd8dde5,
  rotor: 0xbec6d0,
  chrome: 0xdde3ec,
  caliperRed: 0xd92b2b,
  paperCup: 0xf4f2eb,
  water: 0x72c6f4,
  mirrorGlass: 0xc8d8e8,
  popupLensBase: 0xf2ecd6,
  needleRed: 0xff492c,
});

// ---------------------------------------------------------------------------
// 1. 低面高精度几何基元辅助（遵循 SEGMENTS 上限）
// ---------------------------------------------------------------------------

function rbox(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0, bevel = 0.24) {
  const r = Math.min(w, h, d) * bevel;
  const g = pressedBox(w, h, d, r);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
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

function cylX(r0, r1, len, x, y, z, segs = SEGMENTS.thinCylinder, openEnded = false) {
  const g = new THREE.CylinderGeometry(r0, r1, len, segs, 1, openEnded);
  g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

function addWheelArchCutout(pts, zc, yc, r, startDeg, endDeg, steps = 7) {
  for (let i = 0; i <= steps; i++) {
    const a = THREE.MathUtils.degToRad(startDeg + ((endDeg - startDeg) * i) / steps);
    pts.push([zc + Math.cos(a) * r, yc + Math.sin(a) * r]);
  }
}

function extrudeSideProfile(pointsZY, thickness, centerX) {
  const shape = new THREE.Shape();
  shape.moveTo(pointsZY[0][0], pointsZY[0][1]);
  for (let i = 1; i < pointsZY.length; i++) {
    shape.lineTo(pointsZY[i][0], pointsZY[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: SEGMENTS.bevelSmall,
    curveSegments: SEGMENTS.curveMin,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate(centerX + thickness * 0.5, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 连续扫掠单只黑色轮眉（替代原先 9 个 RoundedBox，面数从 2,700 降至 ~68，轮廓更顺滑无缝）
 */
function buildFenderFlareGeo(az, sideSign) {
  const segs = 8;
  const rIn = 0.346;
  const rOut = 0.402;
  const xIn = sideSign * 0.785;
  const xOut = sideSign * 0.850;
  const aStart = THREE.MathUtils.degToRad(14);
  const aEnd = THREE.MathUtils.degToRad(166);

  const pos = [];
  const pushTri = (a, b, c) => {
    if (sideSign > 0) {
      pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    } else {
      pos.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
    }
  };
  const pushQuad = (q0, q1, q2, q3) => {
    pushTri(q0, q1, q2);
    pushTri(q0, q2, q3);
  };

  const ring = (a) => {
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    return [
      [xIn, 0.31 + sa * rOut, az + ca * rOut],  // 0: inner-outerR
      [xOut, 0.31 + sa * rOut, az + ca * rOut], // 1: outer-outerR
      [xOut, 0.31 + sa * rIn, az + ca * rIn],   // 2: outer-innerR
      [xIn, 0.31 + sa * rIn, az + ca * rIn],    // 3: inner-innerR
    ];
  };

  let prev = ring(aStart);
  // 起始端面
  pushQuad(prev[0], prev[3], prev[2], prev[1]);
  for (let i = 1; i <= segs; i++) {
    const a = aStart + ((aEnd - aStart) * i) / segs;
    const cur = ring(a);
    // 外顶面 (0-1)
    pushQuad(prev[0], prev[1], cur[1], cur[0]);
    // 外侧面 (1-2)
    pushQuad(prev[1], prev[2], cur[2], cur[1]);
    // 内拱面 (2-3)
    pushQuad(prev[2], prev[3], cur[3], cur[2]);
    prev = cur;
  }
  // 结束端面
  pushQuad(prev[0], prev[1], prev[2], prev[3]);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function buildTriPrismGeo(a, b, c, halfT, outwardSignX) {
  const va = new THREE.Vector3(a[0], a[1], a[2]);
  const vb = new THREE.Vector3(b[0], b[1], b[2]);
  const vc = new THREE.Vector3(c[0], c[1], c[2]);
  const n = new THREE.Vector3().subVectors(vb, va).cross(new THREE.Vector3().subVectors(vc, va)).normalize();
  let p0 = va;
  let p1 = vb;
  let p2 = vc;
  if (n.x * outwardSignX < 0) {
    n.negate();
    p1 = vc;
    p2 = vb;
  }
  const off = n.clone().multiplyScalar(halfT);
  const o0 = p0.clone().add(off);
  const o1 = p1.clone().add(off);
  const o2 = p2.clone().add(off);
  const i0 = p0.clone().sub(off);
  const i1 = p1.clone().sub(off);
  const i2 = p2.clone().sub(off);

  const pos = [];
  const pushTri = (u, v, w) => pos.push(u.x, u.y, u.z, v.x, v.y, v.z, w.x, w.y, w.z);
  const pushQuad = (q0, q1, q2, q3) => {
    pushTri(q0, q1, q2);
    pushTri(q0, q2, q3);
  };
  pushTri(o0, o1, o2);
  pushTri(i0, i2, i1);
  pushQuad(o0, i0, i1, o1);
  pushQuad(o1, i1, i2, o2);
  pushQuad(o2, i2, i0, o0);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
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
// 2. 单例图集纹理工坊（1 张玻璃+贴花+车牌+饰板+仪表主图集 + 1 张叠加光效图集）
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

// 1024×1024 主图集子区 [x, y, w, h]（≥ 8px 安全间距，零 mipmap 渗色）
const ATLAS_RECT = Object.freeze({
  tofu: [0, 0, 512, 512],
  plate: [520, 8, 496, 240],
  grille: [520, 260, 496, 120],
  cleanGlass: [520, 392, 240, 112],
  rearGarnish: [8, 520, 1008, 240],
  rearGlass: [8, 776, 496, 240],
  dashCluster: [520, 776, 496, 240],
});

function getGlassDecalAtlasTexture() {
  return getOrCreateCached(TEX_CACHE, 'ae86_glass_decal_atlas_v1', () => {
    const c = makeCanvas(1024, 1024);
    if (!c) return makeFallbackTexture('AE86GlassDecalFallback');
    const g = c.getContext('2d');
    g.clearRect(0, 0, 1024, 1024);

    // (1) 右侧门纵排手写黑字「藤原豆腐店（自家用）」[0, 0, 512, 512]（透明底）
    g.save();
    g.fillStyle = '#15171c';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const mainChars = ['藤', '原', '豆', '腐', '店'];
    g.font = '900 74px "Kaiti SC","STKaiti","Songti SC","PingFang SC","Microsoft YaHei",serif';
    for (let i = 0; i < mainChars.length; i++) {
      const x = 316 + (i % 2 === 0 ? -2 : 2);
      const y = 78 + i * 86;
      g.save();
      g.translate(x, y);
      g.rotate((i - 2) * 0.014);
      g.fillText(mainChars[i], 0, 0);
      g.fillText(mainChars[i], 1.2, 0.8);
      g.restore();
    }
    const subChars = ['︵', '自', '家', '用', '︶'];
    g.font = '800 46px "Kaiti SC","STKaiti","Songti SC","PingFang SC","Microsoft YaHei",serif';
    for (let i = 0; i < subChars.length; i++) {
      g.fillText(subChars[i], 196, 178 + i * 56);
    }
    g.restore();

    // (2) JDM 风格车牌「桂B·AE86」[520, 8, 496, 240]
    g.save();
    g.translate(ATLAS_RECT.plate[0], ATLAS_RECT.plate[1]);
    g.scale(ATLAS_RECT.plate[2] / 512, ATLAS_RECT.plate[3] / 256);
    g.fillStyle = '#f5f4ee';
    g.fillRect(0, 0, 512, 256);
    g.strokeStyle = '#1d222b';
    g.lineWidth = 10;
    g.strokeRect(10, 10, 492, 236);
    g.strokeStyle = '#2d4a36';
    g.lineWidth = 3;
    g.strokeRect(20, 20, 472, 216);
    g.fillStyle = '#1b5e36';
    g.font = '800 40px "PingFang SC","Microsoft YaHei",sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('柳州 · 86', 256, 62);
    g.fillStyle = '#9aa3ad';
    for (const bx of [86, 426]) {
      g.beginPath();
      g.arc(bx, 58, 9, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#39404a';
      g.lineWidth = 2;
      g.stroke();
    }
    g.fillStyle = '#144d2c';
    g.font = '900 94px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
    g.fillText(modelPlates.ae86, 256, 166);
    g.restore();

    // (3) 车头前格栅「TRUENO」[520, 260, 496, 120]
    g.save();
    g.translate(ATLAS_RECT.grille[0], ATLAS_RECT.grille[1]);
    g.scale(ATLAS_RECT.grille[2] / 512, ATLAS_RECT.grille[3] / 128);
    g.fillStyle = '#17191f';
    g.fillRect(0, 0, 512, 128);
    g.fillStyle = '#252932';
    for (let y = 16; y < 118; y += 22) g.fillRect(10, y, 492, 8);
    g.fillStyle = '#111318';
    g.fillRect(146, 30, 220, 68);
    g.strokeStyle = '#c8cfd9';
    g.lineWidth = 4;
    g.strokeRect(148, 32, 216, 64);
    g.fillStyle = '#f2f4f7';
    g.font = '900 40px "Helvetica Neue",Arial,sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('TRUENO', 256, 66);
    g.restore();

    // (4) 前挡与侧窗洁净半透明浅蓝玻璃 [520, 392, 240, 112]
    g.save();
    g.fillStyle = 'rgba(183, 220, 255, 0.29)';
    g.fillRect(ATLAS_RECT.cleanGlass[0], ATLAS_RECT.cleanGlass[1], ATLAS_RECT.cleanGlass[2], ATLAS_RECT.cleanGlass[3]);
    g.restore();

    // (5) 车尾经典黑底红白条纹「TRUENO」尾灯饰板 [8, 520, 1008, 240]
    g.save();
    g.translate(ATLAS_RECT.rearGarnish[0], ATLAS_RECT.rearGarnish[1]);
    g.scale(ATLAS_RECT.rearGarnish[2] / 1024, ATLAS_RECT.rearGarnish[3] / 256);
    g.fillStyle = '#16181e';
    g.fillRect(0, 0, 1024, 256);
    const drawLampCluster = (x0, flip) => {
      const w = 328;
      g.fillStyle = '#8e161d';
      g.fillRect(x0, 26, w, 98);
      g.fillStyle = '#191b20';
      for (let y = 44; y < 124; y += 20) g.fillRect(x0, y, w, 4);
      const ambX = flip ? x0 + w - 104 : x0;
      const redX = flip ? x0 + 92 : x0 + 108;
      const revX = flip ? x0 : x0 + w - 88;
      g.fillStyle = '#b86812';
      g.fillRect(ambX, 134, 104, 92);
      g.fillStyle = '#7e141b';
      g.fillRect(redX, 134, 128, 92);
      g.fillStyle = '#cfd4dc';
      g.fillRect(revX, 134, 88, 92);
      g.fillStyle = '#191b20';
      for (let y = 154; y < 224; y += 20) g.fillRect(x0, y, w, 4);
      g.strokeStyle = '#101216';
      g.lineWidth = 6;
      g.strokeRect(x0, 26, w, 200);
    };
    drawLampCluster(22, false);
    drawLampCluster(1024 - 22 - 328, true);
    const cx = 368;
    const cw = 288;
    g.fillStyle = '#1c1f26';
    g.fillRect(cx, 26, cw, 200);
    g.fillStyle = '#d92b2b';
    g.fillRect(cx + 12, 52, cw - 24, 10);
    g.fillStyle = '#eceee9';
    g.fillRect(cx + 12, 68, cw - 24, 5);
    g.fillRect(cx + 12, 184, cw - 24, 5);
    g.fillStyle = '#d92b2b';
    g.fillRect(cx + 12, 195, cw - 24, 10);
    g.fillStyle = '#d6dae2';
    g.font = '700 22px "Helvetica Neue",Arial,sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('S P R I N T E R', 512, 102);
    g.fillStyle = '#f4f6f8';
    g.font = '900 48px "Helvetica Neue",Arial,sans-serif';
    g.fillText('TRUENO', 512, 146);
    g.fillStyle = '#e8ecf0';
    g.font = '800 18px "Helvetica Neue",Arial,sans-serif';
    g.fillText('GT-APEX  TWIN CAM 16', 512, 218);
    g.restore();

    // (6) 后掀背玻璃细密除雾丝 [8, 776, 496, 240]
    g.save();
    g.translate(ATLAS_RECT.rearGlass[0], ATLAS_RECT.rearGlass[1]);
    g.scale(ATLAS_RECT.rearGlass[2] / 512, ATLAS_RECT.rearGlass[3] / 512);
    g.fillStyle = 'rgba(175, 212, 245, 0.30)';
    g.fillRect(0, 0, 512, 512);
    g.strokeStyle = 'rgba(20, 24, 30, 0.72)';
    g.lineWidth = 22;
    g.strokeRect(11, 11, 490, 490);
    g.strokeStyle = 'rgba(196, 118, 56, 0.44)';
    g.lineWidth = 4;
    for (let y = 84; y <= 428; y += 34) {
      g.beginPath();
      g.moveTo(42, y);
      g.lineTo(470, y);
      g.stroke();
    }
    g.restore();

    // (7) 橘黄背光经典双圆仪表盘（含精致红色指针）[520, 776, 496, 240]
    g.save();
    g.translate(ATLAS_RECT.dashCluster[0], ATLAS_RECT.dashCluster[1]);
    g.scale(ATLAS_RECT.dashCluster[2] / 512, ATLAS_RECT.dashCluster[3] / 256);
    g.fillStyle = '#111419';
    g.fillRect(0, 0, 512, 256);
    g.strokeStyle = '#2c313b';
    g.lineWidth = 6;
    g.strokeRect(8, 8, 496, 240);
    const drawDial = (dx, dy, r, maxNum, step, label, redStart, needleFrac) => {
      g.fillStyle = '#171b22';
      g.beginPath();
      g.arc(dx, dy, r, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#48505e';
      g.lineWidth = 4;
      g.stroke();
      const startA = Math.PI * 0.78;
      const endA = Math.PI * 2.22;
      const count = maxNum / step;
      for (let i = 0; i <= count; i++) {
        const frac = i / count;
        const a = startA + (endA - startA) * frac;
        const val = i * step;
        const isRed = redStart != null && val >= redStart;
        g.strokeStyle = isRed ? '#ff3b30' : '#ffbf66';
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(dx + Math.cos(a) * (r - 16), dy + Math.sin(a) * (r - 16));
        g.lineTo(dx + Math.cos(a) * (r - 4), dy + Math.sin(a) * (r - 4));
        g.stroke();
        g.fillStyle = isRed ? '#ff5544' : '#ffd58a';
        g.font = '700 18px "Helvetica Neue",Arial,sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(val), dx + Math.cos(a) * (r - 30), dy + Math.sin(a) * (r - 30));
      }
      g.fillStyle = '#ffb85c';
      g.font = '700 15px "Helvetica Neue",Arial,sans-serif';
      g.textAlign = 'center';
      g.fillText(label, dx, dy + 36);
      // 红色指针
      const na = startA + (endA - startA) * needleFrac;
      g.strokeStyle = '#ff4b2b';
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(dx, dy);
      g.lineTo(dx + Math.cos(na) * (r - 18), dy + Math.sin(na) * (r - 18));
      g.stroke();
      g.fillStyle = '#242933';
      g.beginPath();
      g.arc(dx, dy, 8, 0, Math.PI * 2);
      g.fill();
    };
    drawDial(168, 134, 86, 8, 1, 'x1000 RPM', 7, 0.14);
    drawDial(352, 134, 86, 180, 20, 'km/h', null, 0.04);
    g.fillStyle = '#181c24';
    g.fillRect(22, 46, 52, 164);
    g.strokeStyle = '#ffbe66';
    g.lineWidth = 3;
    for (const yy of [76, 102, 166, 192]) {
      g.beginPath();
      g.moveTo(32, yy);
      g.lineTo(64, yy);
      g.stroke();
    }
    g.fillStyle = '#ffbe66';
    g.font = '700 14px Arial,sans-serif';
    g.textAlign = 'center';
    g.fillText('F', 48, 62);
    g.fillText('E', 48, 120);
    g.fillText('H', 48, 154);
    g.fillText('C', 48, 208);
    g.restore();

    return finishTex(c, 'AE86GlassDecalAtlas', true);
  });
}

// 256×256 叠加光效 2×2 图集（纯内存 DataTexture，零 DOM 依赖）
// Top-Left  [0..128, 0..128]   : 本机前照灯光锥垂直柔和渐变
// Top-Right [128..256, 0..128] : 双闪琥珀径向柔光晕圈
// Bot-Left  [0..128, 128..256] : 远端车辆地面假光斑（与 createGroundBeamPatch 数学一致）
// Bot-Right [128..256, 128..256]: 跳灯亮灯透镜暖白柔光
const FX_RECT = Object.freeze({
  coneBeam: [0, 0, 128, 128],
  amberGlow: [128, 0, 128, 128],
  groundBeam: [0, 128, 128, 128],
  lensGlow: [128, 128, 128, 128],
});

function getFxAtlasTexture() {
  return getOrCreateCached(TEX_CACHE, 'ae86_fx_atlas_v1', () => {
    const size = 256;
    const half = 128;
    const data = new Uint8Array(size * size * 4);

    // 注意 DataTexture row y=0 对应 UV v=0（底部），row y=size-1 对应 UV v=1（顶部）
    // 为了与 remapUvToAtlasRect 的 canvas-top-down 约定完全一致，这里按 canvasY = size - 1 - row 写入：
    const setPx = (cx, cy, r, g, b, a) => {
      const row = size - 1 - cy;
      const o = (row * size + cx) * 4;
      data[o] = r;
      data[o + 1] = g;
      data[o + 2] = b;
      data[o + 3] = a;
    };

    for (let ly = 0; ly < half; ly++) {
      for (let lx = 0; lx < half; lx++) {
        const u = (lx + 0.5) / half;
        const vTopDown = (ly + 0.5) / half; // 0 = 顶部, 1 = 底部

        // 1) Top-Left: Cone beam gradient (ConeGeometry UV v=1 尖端 → canvas top vTopDown=0)
        {
          let a = 0;
          if (vTopDown < 0.18) a = THREE.MathUtils.lerp(0.72, 0.40, vTopDown / 0.18);
          else if (vTopDown < 0.55) a = THREE.MathUtils.lerp(0.40, 0.11, (vTopDown - 0.18) / 0.37);
          else if (vTopDown < 0.85) a = THREE.MathUtils.lerp(0.11, 0.02, (vTopDown - 0.55) / 0.30);
          else a = THREE.MathUtils.lerp(0.02, 0.0, (vTopDown - 0.85) / 0.15);
          setPx(lx, ly, 255, 244, 212, Math.round(Math.max(0, Math.min(1, a)) * 255));
        }

        // 2) Top-Right: Amber radial glow halo
        {
          const d = Math.min(1, Math.hypot(u - 0.5, vTopDown - 0.5) * 2);
          let a = 0;
          if (d < 0.28) a = THREE.MathUtils.lerp(1.0, 0.72, d / 0.28);
          else if (d < 0.62) a = THREE.MathUtils.lerp(0.72, 0.24, (d - 0.28) / 0.34);
          else a = THREE.MathUtils.lerp(0.24, 0.0, (d - 0.62) / 0.38);
          setPx(half + lx, ly, 255, 224, 152, Math.round(Math.max(0, Math.min(1, a)) * 255));
        }

        // 3) Bot-Left: Ground beam patch (v=0 车头近端 → canvas bottom vTopDown=1; v=1 远端 → canvas top vTopDown=0)
        {
          const vFar = 1 - vTopDown;
          const pad = 0.03;
          let a = 0;
          if (u > pad && u < 1 - pad && vFar > pad && vFar < 1 - pad) {
            const vn = (vFar - pad) / (1 - pad * 2);
            const halfW = 0.15 + 0.30 * Math.pow(vn, 0.78);
            const lateral = Math.min(1, Math.abs(u - 0.5) / Math.max(1e-3, halfW));
            const s = 1 - lateral * lateral;
            const side = s * s * s;
            const nt = Math.min(1, vn / 0.18);
            const nearFade = nt * nt * (3 - 2 * nt);
            const farFade = Math.pow(Math.max(0, 1 - vn), 2.2);
            a = side * nearFade * farFade;
          }
          setPx(lx, half + ly, 255, 246, 218, Math.round(Math.max(0, Math.min(1, a)) * 255));
        }

        // 4) Bot-Right: Warm-white popup lens glow
        {
          const dx = Math.abs(u - 0.5) * 2;
          const dy = Math.abs(vTopDown - 0.5) * 2;
          const d = Math.min(1, Math.hypot(dx * 0.9, dy * 1.15));
          const t = 1 - d;
          const a = t * t * (3 - 2 * t);
          setPx(half + lx, half + ly, 255, 250, 224, Math.round(Math.max(0, Math.min(1, a)) * 255));
        }
      }
    }

    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.name = 'AE86FxAtlasTex';
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  });
}

// ---------------------------------------------------------------------------
// 3. 全局几何原型构建（仅首次构建并合批，后续 100% 共享复用）
// ---------------------------------------------------------------------------

function buildSharedWheelGeometry() {
  return roadWheel(WHEEL_R, 0.196, {
    rim: 0x606a78,
    edge: PAL.rimLip,
    inset: 0x252936,
    cap: PAL.watanabe,
    spokes: 8,
    spoke: 0.155,
    n: 20,
    studs: 4,
    center: 0.208,
    dish: 0.646,
  });
}

// Keep the panda side profile, mirrors, glass, moving lamps and wheels.
// The two large cabin blocks stop the sky showing through the footwell.
function buildRoadShell(profile) {
  const parts=[];
  const add=(c,...args)=>parts.push({geo:box(...args),color:c,disposeSource:true});
  const ivory=PAL.white, ink=0x242731;
  const pillars = new Relief();
  for(const side of [1,-1]){
    const skin=new THREE.ExtrudeGeometry(new THREE.Shape(profile.map(([z,y])=>new THREE.Vector2(z,y))),{depth:.09,bevelEnabled:false});
    skin.rotateY(-Math.PI/2);
    skin.translate(.78*side+.045,0,0);
    parts.push({geo:skin,color:ivory,disposeSource:true});
    add(ivory,.115,.052,.341,.745*side,.651,1.785,.145);
    add(ivory,.241,.16,.102,.69*side,.535,1.95);
    add(ink,.137,.089,.092,side*.882,.89,.487);
    for(const [a,b,r] of [
      [[.755,.815,.685],[.6,1.312,.16],.032],
      [[.6,1.31,-1.01],[.755,.84,-1.84],.046],
      [[.61,1.3,-1.02],[.744,.834,-1.405],.036],
      [[.74,.825,-.36],[.615,1.305,-.38],.026],
    ]) {
      a[0]*=side;b[0]*=side;
      parts.push({geo:strutBetween(a,b,r,r,4),color:r>.03?ivory:ink,disposeSource:true});
    }
    pillars.face([[.638*side,1.278,-.988],[.757*side,.839,-1.397],[.76*side,.846,-1.79]],ivory,side);
    add(ink,.032,.042,2.09,.764*side,.831,-.36);
    add(ink,.17,.27,.43,.74*side,.313,1.758);
    add(ink,.17,.27,.45,.74*side,.313,-1.752);
    add(ink,.52,.27,.178,.336*side,.865,-.315,-.24);
  }
  parts.push({geo:pillars.geometry(),disposeSource:true});
  add(ivory,1.51,.06,.964,0,.742,1.17,.135);
  add(ivory,.68,.056,.334,0,.655,1.78,.145);
  add(ivory,1.62,.053,.124,0,.618,1.94,.16);
  add(ivory,1.62,.05,.10,0,.455,1.97);
  add(ivory,1.24,.05,1.224,0,1.319,-.43);
  add(ivory,1.61,.367,.166,0,.653,-1.918);
  add(ink,1.654,.293,1.666,0,.294,.03);
  add(ink,1.657,.258,.25,0,.32,1.985);
  add(ink,1.657,.258,.25,0,.33,-1.985);
  add(ink,1.38,.13,.27,0,.735,.557);
  add(ink,1.47,.136,2.415,0,.734,-.56);
  add(ink,1.22,.29,3.74,0,.454,0);
  add(ink,1.49,.056,.166,0,.88,-1.94,-.34);
  return shadeFromSill(buildMergedByMaterial(parts).get('default'),.36,.962,.49);
}

function buildTruenoTrim() {
  const t = new Relief();
  windowSeal(t, [0.73, 0.82, 0.68], [0.59, 1.305, 0.16], 1, { wiper: false });
  windowSeal(t, [0.72, 0.845, -1.83], [0.59, 1.305, -1.01], -1, { demister: false });
  t.surround(0, 0.534, 2.016, 1.154, 0.167, 0.022, 0.015, -0.004, 0x353941);
  t.surround(0, 0.637, -2.016, 1.548, 0.312, 0.021, 0.018, 0.002, 0x262631, -1);
  t.surround(0, 0.29, 2.122, 0.379, 0.199, 0.016, 0.018, -0.004, 0x525960);
  t.surround(0, 0.325, -2.122, 0.376, 0.198, 0.016, 0.016, -0.004, 0x4d535b, -1);
  // Rolled tip of the single exhaust.
  t.turn(
    -3,
    0.449,
    0.192,
    -2.168,
    [
      [0.043, 0, 0x788593],
      [0.036, 0.002, 0xe0daca],
      [0.028, 0.002, 0x161716],
      [0, 0, 0x18181b],
    ],
    12,
  );
  t.bezel(0, 0.438, -2.114, 1.557, 0.012, 0.006, 0x484954, -1);
  t.bezel(0, 0.424, 2.116, 1.524, 0.013, 0.005, 0x595f68);
  for (const side of [-1, 1]) {
    const v = (x, y, z) => [side * x, y, z];
    t.surround(side * 0.48, 0.692, -2.025, 0.469, 0.112, 0.017, 0.011, 0.004, 0x44161d, -1);
    t.bezel(side * 0.48, 0.706, -2.031, 0.408, 0.009, 0.003, 0xe56158, -1);
    for (let j = -3; j <= 3; j++) t.bezel(side * 0.476 + 0.055 * j, 0.687, -2.028, 0.007, 0.083, 0.002, 0x571824, -1);
    t.bezel(side * 0.609, 0.251, -2.114, 0.182, 0.029, 0.006, 0xaa3635, -1);
    t.bezel(side * 0.627, 0.529, 2.007, 0.121, 0.051, 0.012, 0xb5bbc1);
    t.surround(side * 0.443, 0.34, 2.121, 0.187, 0.082, 0.019, 0.013, 0.003, 0x4c5158);
    t.surround(side * 0.64, 0.34, 2.121, 0.177, 0.082, 0.019, 0.012, 0.003, 0x313740);
    t.bezel(side * 0.416, 0.235, 2.121, 0.366, 0.073, 0.014, 0x0f131b);
    for (let k = 0; k < 2; k++) t.bezel(side * 0.414, 0.224 + k * 0.029, 2.123, 0.348, 0.007, 0.002, 0x363c44);
    t.strip([v(0.84, 0.44, -0.792), v(0.84, 0.44, 0.837)], [0, -0.012, 0], 0x616675, side);
    t.strip(
      [v(0.833, 0.745, -1.858), v(0.833, 0.729, -0.548), v(0.833, 0.715, 0.664), v(0.833, 0.651, 1.553)],
      [0, -0.009, 0],
      0xbec4c9,
      side,
    );
    if (side < 0)
      t.strip(
        [
          v(0.833, 0.707, -1.377),
          v(0.833, 0.71, -1.162),
          v(0.833, 0.785, -1.167),
          v(0.833, 0.783, -1.376),
          v(0.833, 0.707, -1.377),
        ],
        [-side * 0.002, -0.006, -0.006],
        0xbabfc4,
        side,
      );
    t.strip([v(0.831, 0.162, -0.82), v(0.831, 0.162, 0.832)], [0, 0.016, 0], 0x3a404b, side);
    t.face([v(0.638, 1.278, -0.988), v(0.757, 0.839, -1.397), v(0.76, 0.846, -1.79)], PAL.white, side);
    t.strip([v(0.76, 0.835, -1.398), v(0.754, 0.83, -0.36), v(0.757, 0.828, 0.648)], [0, 0.018, 0], 0x333c46, side);
    for (const z of [FRONT_AXLE_Z, REAR_AXLE_Z]) t.wheelWell(side, 0.585, WHEEL_R, z, 0.363);
  }
  return t.geometry();
}

function buildAE86Prototype() {
  // 1) 高光熊猫烤漆外壳（纯白上部车身 + 漆黑侧裙/鸭尾/后视镜/门把手 + 镀铬单出排气管）
  const glossEntries = [];
  const pushGloss = (geo, color) => glossEntries.push({ geo, color, disposeSource: true });

  // 1a. 左右上部白色侧围（带轮拱切口与楔形车头斜线）
  const flankPts = [];
  flankPts.push([-1.96, 0.45], [-1.56, 0.45]);
  addWheelArchCutout(flankPts, REAR_AXLE_Z, 0.31, 0.365, 158, 22, 7);
  flankPts.push([-0.78, 0.45], [0.84, 0.45]);
  addWheelArchCutout(flankPts, FRONT_AXLE_Z, 0.31, 0.365, 158, 22, 7);
  flankPts.push(
    [1.62, 0.45],
    [1.97, 0.45],
    [1.97, 0.625],
    [1.62, 0.675],
    [0.70, 0.815],
    [-0.64, 0.825],
    [-1.84, 0.845],
    [-1.97, 0.79]
  );
  pushGloss(extrudeSideProfile(flankPts, 0.068, 0.782), PAL.white);
  pushGloss(extrudeSideProfile(flankPts, 0.068, -0.782), PAL.white);

  // 1b. 楔形引擎盖、鼻翼包边、防火墙、尾门肩梁、车顶
  pushGloss(rbox(1.50, 0.055, 0.96, 0, 0.742, 1.17, 0.135, 0, 0, 0.24), PAL.white);
  pushGloss(rbox(0.68, 0.055, 0.33, 0, 0.655, 1.78, 0.145, 0, 0, 0.24), PAL.white);
  pushGloss(box(0.11, 0.055, 0.34, 0.745, 0.652, 1.785, 0.145, 0, 0), PAL.white);
  pushGloss(box(0.11, 0.055, 0.34, -0.745, 0.652, 1.785, 0.145, 0, 0), PAL.white);
  pushGloss(box(1.62, 0.055, 0.12, 0, 0.618, 1.94, 0.16, 0, 0), PAL.white);
  pushGloss(box(1.62, 0.045, 0.10, 0, 0.455, 1.97), PAL.white);
  pushGloss(box(0.24, 0.16, 0.10, 0.69, 0.535, 1.95), PAL.white);
  pushGloss(box(0.24, 0.16, 0.10, -0.69, 0.535, 1.95), PAL.white);
  pushGloss(box(1.48, 0.34, 0.14, 0, 0.56, 0.76), PAL.white);

  pushGloss(box(1.60, 0.07, 0.18, 0, 0.815, -1.91), PAL.white);
  pushGloss(box(0.12, 0.34, 0.12, 0.76, 0.635, -1.95), PAL.white);
  pushGloss(box(0.12, 0.34, 0.12, -0.76, 0.635, -1.95), PAL.white);
  pushGloss(box(1.60, 0.05, 0.10, 0, 0.47, -1.96), PAL.white);

  pushGloss(rbox(1.22, 0.042, 1.22, 0, 1.319, -0.43, 0, 0, 0, 0.32), PAL.white);
  pushGloss(box(1.20, 0.036, 0.08, 0, 1.314, 0.16, 0.22, 0, 0), PAL.white);
  pushGloss(box(1.20, 0.036, 0.09, 0, 1.312, -1.02, -0.25, 0, 0), PAL.white);

  // 1c. A 柱、车顶纵梁与掀背宽 C 柱
  for (const sx of [1, -1]) {
    pushGloss(strutBetween([sx * 0.755, 0.815, 0.685], [sx * 0.60, 1.312, 0.16], 0.026, 0.023, 6), PAL.white);
    pushGloss(strutBetween([sx * 0.60, 1.312, 0.16], [sx * 0.60, 1.310, -1.01], 0.026, 0.026, 6), PAL.white);
    pushGloss(strutBetween([sx * 0.60, 1.310, -1.01], [sx * 0.755, 0.84, -1.84], 0.034, 0.040, 6), PAL.white);
    pushGloss(strutBetween([sx * 0.61, 1.300, -1.02], [sx * 0.745, 0.84, -1.42], 0.026, 0.030, 6), PAL.white);
    pushGloss(
      buildTriPrismGeo(
        [sx * 0.605, 1.304, -1.018],
        [sx * 0.752, 0.842, -1.832],
        [sx * 0.744, 0.842, -1.422],
        0.02,
        sx
      ),
      PAL.white
    );
  }

  // 1d. 外后视镜反光镜片（朝向 -Z）与单出镀铬斜切排气管（+X 左后下方）
  for (const sx of [1, -1]) {
    const mf = new THREE.PlaneGeometry(0.105, 0.064);
    mf.rotateY(Math.PI + sx * 0.12);
    mf.translate(sx * 0.908, 0.885, 0.452);
    pushGloss(mf, PAL.mirrorGlass);
  }
  pushGloss(cyl(0.062, 0.062, 0.34, 0.44, 0.185, -1.86, Math.PI / 2, 0, 0, 8), PAL.chrome);
  pushGloss(cyl(0.042, 0.042, 0.24, 0.44, 0.185, -2.04, Math.PI / 2 - 0.06, 0.08, 0, 8), PAL.chrome);

  const bodyGlossGeo = shadeFromSill(buildMergedByMaterial(glossEntries).get('default'), 0.405, 1.1, 0.55);

  // 2) 哑光深黑熊猫外观件（保险杠 / 轮眉 / 下裙 / 防擦腰条 / 鸭尾尾翼 / 门把手 / 后视镜壳 / 底盘 / 窗框 / B 柱 / 跳灯暗舱 / 卡钳）
  const matteEntries = [];
  const pushMatte = (geo, color = PAL.matteBlack) => matteEntries.push({ geo, color, disposeSource: true });

  // 熊猫深黑下裙边与经典横向防擦腰条
  pushMatte(box(0.075, 0.29, 1.66, 0.79, 0.29, 0.03));
  pushMatte(box(0.075, 0.29, 1.66, -0.79, 0.29, 0.03));
  pushMatte(box(0.03, 0.048, 1.68, 0.822, 0.445, 0.03));
  pushMatte(box(0.03, 0.048, 1.68, -0.822, 0.445, 0.03));
  pushMatte(box(0.03, 0.048, 0.44, 0.822, 0.445, 1.78));
  pushMatte(box(0.03, 0.048, 0.44, -0.822, 0.445, 1.78));
  pushMatte(box(0.03, 0.048, 0.48, 0.822, 0.445, -1.76));
  pushMatte(box(0.03, 0.048, 0.48, -0.822, 0.445, -1.76));

  // 掀背经典黑色小鸭尾扰流板（深黑哑光避免强光下泛灰白）
  pushMatte(rbox(1.48, 0.055, 0.16, 0, 0.885, -1.94, -0.34, 0, 0, 0.26));
  pushMatte(box(0.055, 0.07, 0.22, 0.72, 0.865, -1.91, -0.22, 0, 0));
  pushMatte(box(0.055, 0.07, 0.22, -0.72, 0.865, -1.91, -0.22, 0, 0));

  // 黑色外门把手、左右后视镜支架与镜壳、雨刮、天线、翼子板转向灯框
  for (const sx of [1, -1]) {
    pushMatte(box(0.032, 0.036, 0.13, sx * 0.826, 0.725, -0.34));
    pushMatte(strutBetween([sx * 0.77, 0.84, 0.52], [sx * 0.87, 0.875, 0.49], 0.016, 0.014, 6));
    pushMatte(box(0.125, 0.082, 0.062, sx * 0.905, 0.885, 0.485, 0, sx * 0.12, 0));
  }
  pushMatte(box(0.56, 0.015, 0.08, 0, 0.805, 0.74, -0.11, 0, 0));
  pushMatte(strutBetween([0.48, 0.815, 0.69], [0.04, 0.85, 0.64], 0.008, 0.006, 6));
  pushMatte(strutBetween([-0.06, 0.815, 0.69], [-0.50, 0.85, 0.64], 0.008, 0.006, 6));
  pushMatte(strutBetween([0.59, 1.32, 0.12], [0.63, 1.56, -0.32], 0.006, 0.003, 6));
  pushMatte(box(0.012, 0.044, 0.098, 0.829, 0.565, 0.82));
  pushMatte(box(0.012, 0.044, 0.098, -0.829, 0.565, 0.82));

  // 底盘与前后轮罩隔板、轴梁
  pushMatte(box(1.48, 0.04, 2.26, 0, 0.135, -0.04));
  pushMatte(box(1.26, 0.05, 0.96, 0, 0.16, 1.48));
  pushMatte(box(1.34, 0.05, 0.88, 0, 0.17, -1.56));
  for (const sx of [1, -1]) {
    for (const az of [FRONT_AXLE_Z, REAR_AXLE_Z]) {
      pushMatte(box(0.04, 0.38, 0.72, sx * 0.55, 0.44, az));
      pushMatte(box(0.24, 0.04, 0.56, sx * 0.67, 0.64, az));
    }
  }
  pushMatte(cylX(0.03, 0.03, 1.12, 0, 0.28, FRONT_AXLE_Z, 8));
  pushMatte(cylX(0.035, 0.035, 1.12, 0, 0.28, REAR_AXLE_Z, 8));

  // 前后哑光黑保险杠 + 前唇 + 进气口 + 包角
  pushMatte(rbox(1.65, 0.24, 0.25, 0, 0.31, 1.985, 0, 0, 0, 0.22));
  pushMatte(rbox(1.62, 0.08, 0.20, 0, 0.18, 1.98, 0.08, 0, 0, 0.26));
  pushMatte(box(0.86, 0.12, 0.05, 0, 0.25, 2.095));
  pushMatte(box(0.09, 0.24, 0.34, 0.785, 0.31, 1.74));
  pushMatte(box(0.09, 0.24, 0.34, -0.785, 0.31, 1.74));

  pushMatte(rbox(1.65, 0.25, 0.25, 0, 0.33, -1.985, 0, 0, 0, 0.22));
  pushMatte(box(0.09, 0.25, 0.36, 0.785, 0.33, -1.72));
  pushMatte(box(0.09, 0.25, 0.36, -0.785, 0.33, -1.72));

  // 四只经典黑色半圆轮眉（连续扫掠，无缝高顺滑）
  for (const sx of [1, -1]) {
    for (const az of [FRONT_AXLE_Z, REAR_AXLE_Z]) {
      pushMatte(buildFenderFlareGeo(az, sx));
    }
  }

  // 跳灯暗舱、引擎盖/车门缝线、B 柱、后三角窗框、窗沿密封条、排气黑内口
  pushMatte(box(0.36, 0.16, 0.30, 0.52, 0.57, 1.79));
  pushMatte(box(0.36, 0.16, 0.30, -0.52, 0.57, 1.79));
  pushMatte(box(0.008, 0.008, 0.98, 0.36, 0.765, 1.19, 0.138, 0, 0));
  pushMatte(box(0.008, 0.008, 0.98, -0.36, 0.765, 1.19, 0.138, 0, 0));
  for (const sx of [1, -1]) {
    pushMatte(box(0.008, 0.35, 0.012, sx * 0.830, 0.635, 0.66));
    pushMatte(box(0.008, 0.35, 0.012, sx * 0.830, 0.635, -0.56));
    pushMatte(strutBetween([sx * 0.74, 0.825, -0.36], [sx * 0.615, 1.305, -0.38], 0.024, 0.022, 6));
    pushMatte(strutBetween([sx * 0.745, 0.835, -1.42], [sx * 0.615, 1.295, -1.02], 0.018, 0.018, 6));
    pushMatte(box(0.03, 0.022, 2.08, sx * 0.77, 0.832, -0.36));
    // 红色刹车卡钳（位于轮拱内侧）
    pushMatte(box(0.042, 0.086, 0.054, sx * (HALF_TRACK - 0.018), WHEEL_R + 0.02, FRONT_AXLE_Z - 0.105), PAL.caliperRed);
    pushMatte(box(0.042, 0.086, 0.054, sx * (HALF_TRACK - 0.018), WHEEL_R + 0.02, REAR_AXLE_Z + 0.105), PAL.caliperRed);
  }
  pushMatte(cyl(0.034, 0.034, 0.02, 0.448, 0.192, -2.156, Math.PI / 2 - 0.06, 0.08, 0, 8));

  matteEntries.push({ geo: buildTruenoTrim(), disposeSource: true });
  const bodyMatteGeo = buildMergedByMaterial(matteEntries).get('default');

  // 3) 玻璃 + 贴花 + 车牌 + 前后 TRUENO 饰板 + 仪表盘（1 张图集 + 1 个 Mesh）
  const glassDecalEntries = [];
  const pushGD = (geo) => glassDecalEntries.push({ geo, keepUv: true, bakeVertexColor: false, disposeSource: true });

  // 前挡风玻璃
  const windshield = buildQuadGeo([-0.73, 0.82, 0.68], [0.73, 0.82, 0.68], [0.59, 1.305, 0.16], [-0.59, 1.305, 0.16]);
  remapUvToAtlasRect(windshield, ...ATLAS_RECT.cleanGlass, 1024, 1024, 8);
  pushGD(windshield);

  // 后掀背除雾玻璃
  const rearHatchGlass = buildQuadGeo([0.72, 0.845, -1.83], [-0.72, 0.845, -1.83], [-0.59, 1.305, -1.01], [0.59, 1.305, -1.01]);
  remapUvToAtlasRect(rearHatchGlass, ...ATLAS_RECT.rearGlass, 1024, 1024, 2);
  pushGD(rearHatchGlass);

  // 左右车门玻璃与后侧三角窗
  for (const sx of [1, -1]) {
    const doorGlass = buildQuadGeo(
      [sx * 0.74, 0.83, 0.64],
      [sx * 0.74, 0.83, -0.35],
      [sx * 0.61, 1.298, -0.37],
      [sx * 0.605, 1.298, 0.15]
    );
    remapUvToAtlasRect(doorGlass, ...ATLAS_RECT.cleanGlass, 1024, 1024, 8);
    pushGD(doorGlass);

    const quarterGlass = buildQuadGeo(
      [sx * 0.74, 0.835, -0.38],
      [sx * 0.74, 0.84, -1.39],
      [sx * 0.61, 1.295, -1.01],
      [sx * 0.61, 1.298, -0.39]
    );
    remapUvToAtlasRect(quarterGlass, ...ATLAS_RECT.cleanGlass, 1024, 1024, 8);
    pushGD(quarterGlass);
  }

  // 前格栅 TRUENO
  pushGD(makePlaneAtlasQuad(1.12, 0.145, [0, 0.535, 2.008], 0, 0, ATLAS_RECT.grille));
  // 车尾 TRUENO 尾灯饰板
  pushGD(makePlaneAtlasQuad(1.52, 0.30, [0, 0.635, -2.012], Math.PI, 0, ATLAS_RECT.rearGarnish));
  // 前后「桂B·AE86」车牌
  pushGD(makePlaneAtlasQuad(0.34, 0.165, [0, 0.29, 2.114], 0, 0, ATLAS_RECT.plate));
  pushGD(makePlaneAtlasQuad(0.34, 0.165, [0, 0.325, -2.114], Math.PI, 0, ATLAS_RECT.plate));
  // 右侧门（-X 外面）纵排手写黑字「藤原豆腐店（自家用）」（rotation.y = -PI/2 正向绝不镜像！）
  pushGD(makePlaneAtlasQuad(0.42, 0.33, [-0.836, 0.635, 0.08], -Math.PI / 2, 0, ATLAS_RECT.tofu, 1024, 1024, 2));
  // 中国左舵主驾（+X）发光仪表盘面板
  pushGD(makePlaneAtlasQuad(0.38, 0.175, [0.36, 0.785, 0.478], Math.PI, 0.12, ATLAS_RECT.dashCluster));

  const glassDecalGeo = buildMergedByMaterial(glassDecalEntries).get('default');

  // 4) 全车动态车灯合批（8 通道编码在线性 color.r = ch / 8.0，共享几何零顶点改写）
  // 0:frontFog, 1:hazardAmber(6灯), 2:tailRed, 3:brakeRed, 4:reverseWhite, 5:dashLamp, 6:dashHazard, 7:dashHazardRed
  const lampEntries = [];
  const pushLamp = (geo, ch) => lampEntries.push({ geo, color: [ch / 8.0, 0, 0], disposeSource: true });

  for (const sx of [1, -1]) {
    // 前杠雾灯
    pushLamp(box(0.145, 0.056, 0.026, sx * 0.44, 0.34, 2.104), 0);
    // 6 处双闪琥珀转向灯（前杠左右 + 前翼子板左右 + 车尾左右）
    pushLamp(box(0.135, 0.056, 0.028, sx * 0.64, 0.34, 2.106), 1);
    pushLamp(box(0.018, 0.032, 0.082, sx * 0.834, 0.565, 0.82), 1);
    pushLamp(box(0.15, 0.092, 0.014, sx * 0.65, 0.578, -2.017), 1);
    // 车尾红尾灯 / 高亮刹车灯 / 白倒车灯
    pushLamp(box(0.42, 0.10, 0.012, sx * 0.48, 0.692, -2.016), 2);
    pushLamp(box(0.18, 0.092, 0.012, sx * 0.45, 0.578, -2.016), 3);
    pushLamp(box(0.125, 0.092, 0.012, sx * 0.29, 0.578, -2.016), 4);
  }
  // 仪表指示灯（大灯绿灯 + 左右双闪绿箭头 + 中控红三角开关）
  {
    const gLed = new THREE.CircleGeometry(0.009, 8);
    gLed.rotateY(Math.PI);
    gLed.translate(0.36 - 0.004, 0.835, 0.472);
    pushLamp(gLed, 5);

    const gArrL = new THREE.CircleGeometry(0.011, 3);
    gArrL.rotateZ(Math.PI);
    gArrL.rotateY(Math.PI);
    gArrL.translate(0.36 + 0.044, 0.835, 0.472);
    pushLamp(gArrL, 6);

    const gArrR = new THREE.CircleGeometry(0.011, 3);
    gArrR.rotateY(Math.PI);
    gArrR.translate(0.36 - 0.052, 0.835, 0.472);
    pushLamp(gArrR, 6);

    const gBtn = new THREE.CircleGeometry(0.011, 3);
    gBtn.rotateZ(Math.PI / 2);
    gBtn.rotateY(Math.PI);
    gBtn.rotateX(0.14);
    gBtn.translate(0.04, 0.675, 0.456);
    pushLamp(gBtn, 7);
  }
  const bodyLampsGeo = buildMergedByMaterial(lampEntries).get('default');

  // 5) 左右电动上翻跳灯对（合批为 1 份几何，绕共轴铰链 (0, 0.672, 1.65) 平滑翻折，闭合零凸出）
  const popupEntries = [];
  for (const sx of [1, -1]) {
    const cx = sx * 0.52;
    // 白色翻盖
    popupEntries.push({
      geo: rbox(0.335, 0.028, 0.285, cx, -0.016, 0.14, 0.14, 0, 0, 0.24),
      color: 0xd8d9d5,
      disposeSource: true,
    });
    // 内部灯盒（挂在 (cx, -0.112, 0.176)，绕 X 倾角 +0.74 rad，闭合时完全隐匿于盖下）
    const addBucketPart = (g, col) => {
      g.rotateX(0.74);
      g.translate(cx, -0.112, 0.176);
      popupEntries.push({ geo: g, color: col, disposeSource: true });
    };
    addBucketPart(box(0.312, 0.112, 0.072, 0, 0, -0.014), PAL.matteBlack);
    addBucketPart(box(0.28, 0.096, 0.02, 0, 0, 0.024), PAL.chrome);
    addBucketPart(box(0.25, 0.078, 0.016, 0, 0, 0.034), PAL.popupLensBase);
    const lens = new Relief();
    lens.surround(0, 0, 0.045, 0.276, 0.096, 0.012, 0.011, 0.004, 0x626873);
    lens.bezel(0, -0.021, 0.046, 0.244, 0.011, 0.004, 0xa99d87);
    for (let i = -5; i <= 5; i++) lens.bezel(0.022 * i, 0, 0.048, 0.005, 0.078, 0.002, 0xb3b0a1);
    addBucketPart(lens.geometry());
  }
  const popupPairGeo = buildMergedByMaterial(popupEntries).get('default');

  // 6) LOD0 驾驶舱精细内饰（地板、中控、左舵仪表罩/踏板、排挡、手刹、装水纸杯、内后视镜、4 张运动座椅）
  const interiorEntries = [];
  const pushInt = (geo, color) => interiorEntries.push({ geo, color, disposeSource: true });

  // 地板脚垫、中通道、内门饰板、扶手、后隔物板、内顶棚
  pushInt(box(0.46, 0.012, 0.44, 0.36, 0.16, 0.36), PAL.cabinDark);
  pushInt(box(0.46, 0.012, 0.44, -0.36, 0.16, 0.36), PAL.cabinDark);
  pushInt(box(0.42, 0.012, 0.34, 0.34, 0.16, -0.36), PAL.cabinDark);
  pushInt(box(0.42, 0.012, 0.34, -0.34, 0.16, -0.36), PAL.cabinDark);
  pushInt(box(0.22, 0.18, 1.72, 0, 0.24, -0.02), PAL.cabinDark);
  pushInt(box(0.04, 0.56, 1.38, 0.735, 0.52, 0.02), PAL.cabinDark);
  pushInt(box(0.04, 0.56, 1.38, -0.735, 0.52, 0.02), PAL.cabinDark);
  pushInt(box(0.06, 0.045, 0.44, 0.70, 0.58, 0.08), PAL.cabinDark);
  pushInt(box(0.06, 0.045, 0.44, -0.70, 0.58, 0.08), PAL.cabinDark);
  pushInt(box(1.42, 0.035, 0.72, 0, 0.74, -1.42), PAL.cabinDark);
  pushInt(box(1.16, 0.015, 1.16, 0, 1.295, -0.43), PAL.cabinDark);

  // 中控台（左舵 +X 主驾仪表罩、三踏板、副驾手套箱、排挡、手刹、内后视镜）
  pushInt(rbox(1.44, 0.26, 0.34, 0, 0.71, 0.65, 0, 0, 0, 0.18), PAL.matteBlack);
  pushInt(box(1.44, 0.04, 0.38, 0, 0.825, 0.63, 0.05, 0, 0), PAL.matteBlack);
  pushInt(rbox(0.46, 0.16, 0.22, 0.36, 0.835, 0.56, 0, 0, 0, 0.2), PAL.matteBlack);
  pushInt(box(0.28, 0.32, 0.24, 0, 0.54, 0.58, -0.14, 0, 0), PAL.matteBlack);
  pushInt(box(0.44, 0.14, 0.04, -0.38, 0.64, 0.475), PAL.matteBlack);
  pushInt(cyl(0.038, 0.044, 0.28, 0.36, 0.805, 0.42, Math.PI / 2 - 0.34, 0, 0, 8), PAL.matteBlack);
  pushInt(box(0.052, 0.072, 0.018, 0.46, 0.29, 0.66, -0.42, 0, 0), PAL.matteBlack);
  pushInt(box(0.062, 0.072, 0.018, 0.36, 0.29, 0.66, -0.42, 0, 0), PAL.matteBlack);
  pushInt(box(0.044, 0.105, 0.018, 0.26, 0.28, 0.67, -0.45, 0, 0), PAL.matteBlack);
  pushInt(cyl(0.025, 0.055, 0.08, 0, 0.36, 0.26, 0, 0, 0, 8), PAL.matteBlack);
  pushInt(cyl(0.009, 0.009, 0.17, 0, 0.46, 0.25, -0.16, 0, 0, 6), PAL.matteBlack);
  pushInt(new THREE.SphereGeometry(0.026, SEGMENTS.sphereSmallW, SEGMENTS.sphereSmallH).translate(0, 0.555, 0.235), PAL.blackGloss);
  pushInt(box(0.028, 0.03, 0.22, 0.045, 0.36, 0.11, -0.22, 0, 0), PAL.matteBlack);
  pushInt(strutBetween([0, 1.29, 0.22], [0, 1.21, 0.27], 0.008, 0.008, 6), PAL.matteBlack);
  pushInt(box(0.18, 0.048, 0.024, 0, 1.205, 0.27), PAL.matteBlack);
  {
    const im = new THREE.PlaneGeometry(0.16, 0.038);
    im.rotateY(Math.PI);
    im.translate(0, 1.205, 0.256);
    pushInt(im, PAL.mirrorGlass);
  }

  // 经典中控杯架 + 装着水的纸杯
  {
    const cx = 0.075;
    const cy = 0.745;
    const cz = 0.475;
    const holderRing = new THREE.TorusGeometry(0.042, 0.006, 6, 12);
    holderRing.rotateX(Math.PI / 2);
    holderRing.translate(cx, cy, cz);
    pushInt(holderRing, PAL.matteBlack);
    pushInt(box(0.05, 0.055, 0.015, cx, cy - 0.022, cz + 0.045), PAL.matteBlack);
    const cupBody = new THREE.CylinderGeometry(0.036, 0.027, 0.095, 10, 1, false);
    cupBody.translate(cx, cy + 0.012, cz);
    pushInt(cupBody, PAL.paperCup);
    const waterDisk = new THREE.CircleGeometry(0.033, 10);
    waterDisk.rotateX(-Math.PI / 2);
    waterDisk.translate(cx, cy + 0.060, cz);
    pushInt(waterDisk, PAL.water);
  }

  // 四张真实座椅（前排 2 张桶形运动椅 + 后排双座长椅）
  for (const sx of [-0.36, 0.36]) {
    pushInt(box(0.06, 0.14, 0.40, sx - 0.16, 0.25, -0.05), PAL.seatBolster);
    pushInt(box(0.06, 0.14, 0.40, sx + 0.16, 0.25, -0.05), PAL.seatBolster);
    pushInt(box(0.085, 0.12, 0.46, sx - 0.195, 0.40, -0.02), PAL.seatBolster);
    pushInt(box(0.085, 0.12, 0.46, sx + 0.195, 0.40, -0.02), PAL.seatBolster);
    pushInt(box(0.085, 0.50, 0.12, sx - 0.195, 0.67, -0.25, -0.20, 0, 0), PAL.seatBolster);
    pushInt(box(0.085, 0.50, 0.12, sx + 0.195, 0.67, -0.25, -0.20, 0, 0), PAL.seatBolster);
    pushInt(rbox(0.22, 0.13, 0.08, sx, 1.01, -0.32, -0.14, 0, 0, 0.28), PAL.seatBolster);
    pushInt(cyl(0.012, 0.012, 0.09, sx - 0.055, 0.93, -0.31, -0.16, 0, 0, 6), PAL.seatBolster);
    pushInt(cyl(0.012, 0.012, 0.09, sx + 0.055, 0.93, -0.31, -0.16, 0, 0, 6), PAL.seatBolster);
    pushInt(rbox(0.32, 0.10, 0.44, sx, 0.40, -0.02, -0.05, 0, 0, 0.26), PAL.seatCloth);
    pushInt(rbox(0.32, 0.48, 0.09, sx, 0.67, -0.26, -0.20, 0, 0, 0.24), PAL.seatCloth);
  }
  pushInt(box(1.26, 0.22, 0.44, 0, 0.30, -0.78), PAL.seatBolster);
  pushInt(box(1.24, 0.48, 0.11, 0, 0.66, -1.03, -0.20, 0, 0), PAL.seatBolster);
  pushInt(box(0.46, 0.09, 0.42, -0.34, 0.40, -0.77, -0.05, 0, 0), PAL.seatCloth);
  pushInt(box(0.46, 0.09, 0.42, 0.34, 0.40, -0.77, -0.05, 0, 0), PAL.seatCloth);
  pushInt(box(0.46, 0.44, 0.09, -0.34, 0.65, -1.01, -0.20, 0, 0), PAL.seatCloth);
  pushInt(box(0.46, 0.44, 0.09, 0.34, 0.65, -1.01, -0.20, 0, 0), PAL.seatCloth);

  const interiorGeo = buildMergedByMaterial(interiorEntries).get('default');

  // 7) 三辐运动方向盘（独立旋转件，位于 LOD0）
  const steerEntries = [
    { geo: new THREE.TorusGeometry(0.165, 0.017, 7, SEGMENTS.carTire), color: PAL.blackGloss, disposeSource: true },
    { geo: box(0.145, 0.024, 0.012, 0.082, -0.014, -0.01, 0, 0, -0.18), color: PAL.watanabe, disposeSource: true },
    { geo: box(0.145, 0.024, 0.012, -0.082, -0.014, -0.01, 0, 0, 0.18), color: PAL.watanabe, disposeSource: true },
    { geo: box(0.028, 0.145, 0.012, 0, -0.085, -0.01), color: PAL.watanabe, disposeSource: true },
    { geo: cyl(0.042, 0.042, 0.024, 0, 0, -0.008, Math.PI / 2, 0, 0, 10), color: PAL.matteBlack, disposeSource: true },
    { geo: new THREE.TorusGeometry(0.026, 0.004, 5, 12).translate(0, 0, 0.005), color: PAL.caliperRed, disposeSource: true },
  ];
  const steeringWheelGeo = buildMergedByMaterial(steerEntries).get('default');

  // 8) 共享单轮（1 份合批 BufferGeometry 复用于全部 4 轮）
  const wheelGeo = buildSharedWheelGeometry();

  // 9) 叠加光效合批几何（本机版含 2 道光锥 + 10 处双闪柔光晕 + 2 处跳灯柔光；远端版改用路面假光斑）
  const buildFxGeo = (isRemote) => {
    const fxEntries = [];
    const pushFx = (geo, ch) => fxEntries.push({ geo, color: [ch / 4.0, 0, 0], keepUv: true, disposeSource: true });

    if (!isRemote) {
      // Channel 0: 两道柔和半透明前照灯锥形光束
      const beamLen = 7.6;
      for (const sx of [1, -1]) {
        const g = new THREE.ConeGeometry(1.18, beamLen, 12, 1, true);
        remapUvToAtlasRect(g, ...FX_RECT.coneBeam, 256, 256, 2);
        g.rotateX(-Math.PI / 2);
        g.translate(0, 0, beamLen * 0.5);
        g.rotateY(sx * -0.02);
        g.rotateX(0.085);
        g.translate(sx * 0.52, 0.71, 1.88);
        pushFx(g, 0);
      }
    } else {
      // Channel 2: 远端车夜间路面假光斑（替代 SpotLight，零光源开销）
      const g = new THREE.PlaneGeometry(3.4, 9.2);
      g.rotateX(-Math.PI / 2);
      // UV v=0 在近端(z=0)，v=1 在远端(z=+9.2)
      const uv = g.attributes.uv;
      const pos = g.attributes.position;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, pos.getX(i) / 3.4 + 0.5, pos.getZ(i) / 9.2 + 0.5);
      }
      uv.needsUpdate = true;
      remapUvToAtlasRect(g, ...FX_RECT.groundBeam, 256, 256, 2);
      g.translate(0, 0.035, 2.02 + 9.2 * 0.5);
      pushFx(g, 2);
    }

    // Channel 1: 全车 6 处双闪柔和琥珀发光晕圈（10 张朝外广告牌片）
    const addHalo = (x, y, z, w, h, ry) => {
      const g = makePlaneAtlasQuad(w, h, [x, y, z], ry, 0, FX_RECT.amberGlow, 256, 256, 2);
      pushFx(g, 1);
    };
    for (const sx of [1, -1]) {
      addHalo(sx * 0.64, 0.34, 2.132, 0.34, 0.24, 0);
      addHalo(sx * 0.72, 0.34, 2.09, 0.26, 0.20, sx * 0.65);
      addHalo(sx * 0.852, 0.565, 0.82, 0.20, 0.14, sx > 0 ? Math.PI / 2 : -Math.PI / 2);
      addHalo(sx * 0.65, 0.578, -2.042, 0.34, 0.24, Math.PI);
      addHalo(sx * 0.73, 0.578, -2.00, 0.24, 0.20, Math.PI - sx * 0.65);
    }

    // Channel 3: 跳灯翻起到位后的大灯透镜暖白增亮片
    for (const sx of [1, -1]) {
      const g = makePlaneAtlasQuad(0.28, 0.11, [sx * 0.52, 0.728, 1.855], 0, 0.04, FX_RECT.lensGlow, 256, 256, 2);
      pushFx(g, 3);
    }

    return buildMergedByMaterial(fxEntries).get('default');
  };

  return {
    bodyGlossGeo,
    bodyMatteGeo,
    glassDecalGeo,
    bodyLampsGeo,
    popupPairGeo,
    interiorGeo,
    steeringWheelGeo,
    wheelGeo,
    roadWheelGeo: distantWheel(WHEEL_R, 0.196, 0x79818f, { cap: PAL.watanabe }),
    roadBodyGeo: buildRoadShell(flankPts),
    fxLocalGeo: buildFxGeo(false),
    fxRemoteGeo: buildFxGeo(true),
  };
}

function getAE86Prototype() {
  return getOrCreateCached(PROTO_CACHE, 'ae86_proto_v1', buildAE86Prototype);
}

// ---------------------------------------------------------------------------
// 4. 共享静态材质（按材质库单例缓存）与轻量动态通道材质
// ---------------------------------------------------------------------------

function getSharedMaterialPack(materials) {
  const key = materials && typeof materials === 'object' ? materials : DEFAULT_MAT_LIB_KEY;
  if (MAT_PACK_BY_LIB.has(key)) return MAT_PACK_BY_LIB.get(key);

  const makeToon = (opts) => {
    let m;
    if (materials && typeof materials.createAnimeToonMaterial === 'function') {
      m = materials.createAnimeToonMaterial(0xffffff, opts);
    } else {
      m = new THREE.MeshToonMaterial({ color: 0xffffff });
    }
    m.vertexColors = true;
    return m;
  };

  const paintGloss = enamel(makeToon({ specStrength: 0.34, specThreshold: 0.88, rimStrength: 0.24 }));
  paintGloss.name = 'AE86PaintGlossMat';

  const matteTrim = makeToon({ specStrength: 0.05, rimStrength: 0.11 });
  matteTrim.name = 'AE86MatteTrimMat';

  const glassDecal = new THREE.MeshBasicMaterial({
    name: 'AE86GlassDecalMat',
    color: 0xffffff,
    map: getGlassDecalAtlasTexture(),
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const pack = { paintGloss, matteTrim, glassDecal };
  markShared(pack);
  MAT_PACK_BY_LIB.set(key, pack);
  return pack;
}

/**
 * 实例私有动态车灯多通道材质（共享同一 WebGLProgram，0 几何改写、8 路独立实时变色）
 */
function createMultiChannelLampMaterial() {
  const lampCols = [
    new THREE.Color(0x626b75), // 0: frontFog
    new THREE.Color(0x5a3308), // 1: hazardAmber
    new THREE.Color(0x521014), // 2: tailRed
    new THREE.Color(0x621218), // 3: brakeRed
    new THREE.Color(0x7a8088), // 4: reverseWhite
    new THREE.Color(0x1b3324), // 5: dashLamp
    new THREE.Color(0x1b3322), // 6: dashHazard
    new THREE.Color(0x4a1616), // 7: dashHazardRed
  ];
  const mat = new THREE.MeshBasicMaterial({
    name: 'AE86LampMultiMat',
    color: 0xffffff,
    vertexColors: true,
    toneMapped: false,
  });
  mat.customProgramCacheKey = () => 'ae86_lamp_multi_v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uLampCols = { value: lampCols };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uLampCols[8];')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #ifdef USE_COLOR
          int lampIdx = int( clamp( floor( vColor.r * 8.0 + 0.5 ), 0.0, 7.0 ) );
          vec3 lampCol = uLampCols[0];
          if ( lampIdx == 1 ) lampCol = uLampCols[1];
          else if ( lampIdx == 2 ) lampCol = uLampCols[2];
          else if ( lampIdx == 3 ) lampCol = uLampCols[3];
          else if ( lampIdx == 4 ) lampCol = uLampCols[4];
          else if ( lampIdx == 5 ) lampCol = uLampCols[5];
          else if ( lampIdx == 6 ) lampCol = uLampCols[6];
          else if ( lampIdx == 7 ) lampCol = uLampCols[7];
          diffuseColor.rgb = lampCol;
        #endif
        `
      );
  };
  return { mat, lampCols };
}

/**
 * 实例私有叠加光效多通道材质（光锥 / 双闪柔光晕 / 远端地面假光斑 / 跳灯暖白柔光，共 1 材质 1 Mesh）
 */
function createMultiChannelFxMaterial() {
  const opacities = new THREE.Vector4(0, 0, 0, 0); // x:coneBeam, y:amberGlow, z:groundBeam, w:lensGlow
  const fxCols = [
    new THREE.Color(0xfff1c9), // 0: coneBeam
    new THREE.Color(0xffb328), // 1: amberGlow
    new THREE.Color(0xfff1c8), // 2: groundBeam
    new THREE.Color(0xfff8dc), // 3: lensGlow
  ];
  const mat = new THREE.MeshBasicMaterial({
    name: 'AE86FxAdditiveMat',
    color: 0xffffff,
    map: getFxAtlasTexture(),
    vertexColors: true,
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  mat.customProgramCacheKey = () => 'ae86_fx_additive_v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFxOpacities = { value: opacities };
    shader.uniforms.uFxCols = { value: fxCols };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uFxOpacities;\nuniform vec3 uFxCols[4];')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #ifdef USE_COLOR
          int fxCh = int( clamp( floor( vColor.r * 4.0 + 0.5 ), 0.0, 3.0 ) );
          float fxOp = uFxOpacities.x;
          vec3 fxTint = uFxCols[0];
          if ( fxCh == 1 ) { fxOp = uFxOpacities.y; fxTint = uFxCols[1]; }
          else if ( fxCh == 2 ) { fxOp = uFxOpacities.z; fxTint = uFxCols[2]; }
          else if ( fxCh == 3 ) { fxOp = uFxOpacities.w; fxTint = uFxCols[3]; }
          diffuseColor.rgb *= fxTint;
          diffuseColor.a *= fxOp;
        #endif
        `
      );
  };
  return { mat, opacities, fxCols };
}

// ---------------------------------------------------------------------------
// 5. 主构建函数（同时兼容 createAE86(materials, opts) 与 createAE86({ isRemote })）
// ---------------------------------------------------------------------------

function resolveCreateArgs(arg1, arg2) {
  const looksLikeMatLib =
    arg1 &&
    typeof arg1 === 'object' &&
    (typeof arg1.createAnimeToonMaterial === 'function' ||
      typeof arg1.onModeChange === 'function' ||
      (arg1.materials && typeof arg1.materials === 'object' && !('isRemote' in arg1)));
  if (looksLikeMatLib) {
    return { materials: arg1, options: arg2 && typeof arg2 === 'object' ? arg2 : {} };
  }
  if (arg1 && typeof arg1 === 'object') {
    return { materials: arg1.materials || null, options: arg1 };
  }
  return { materials: null, options: arg2 && typeof arg2 === 'object' ? arg2 : {} };
}

export function createAE86(materialsOrOptions, maybeOptions) {
  const { materials, options } = resolveCreateArgs(materialsOrOptions, maybeOptions);
  const isRemote = Boolean(options.isRemote);

  const proto = getAE86Prototype();
  const matPack = getSharedMaterialPack(materials);
  const { mat: lampMultiMat, lampCols } = createMultiChannelLampMaterial();
  const { mat: fxAdditiveMat, opacities: fxOpacities } = createMultiChannelFxMaterial();

  const mk = (geo, mat, cast = false, skipOutline = false, name = '') => {
    const m = new THREE.Mesh(geo, mat);
    if (name) m.name = name;
    m.castShadow = cast;
    m.receiveShadow = true;
    m.userData.skipAnimeOutline = Boolean(skipOutline);
    return m;
  };

  // ---------- 根节点与悬挂层 ----------
  const root = new THREE.Group();
  root.name = 'AE86Car';

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'AE86BodyPivot';
  bodyPivot.position.set(0, SUSPENSION_PIVOT_Y, 0);
  root.add(bodyPivot);

  const body = new THREE.Group();
  body.name = 'AE86Body';
  body.position.set(0, -SUSPENSION_PIVOT_Y, 0);
  bodyPivot.add(body);

  // 1. 静态外车身壳体（仅本机 2 块主轮廓投射实时阴影，远端严禁投射实时阴影）
  const bodyGlossMesh = mk(proto.bodyGlossGeo, matPack.paintGloss, !isRemote, false, 'AE86BodyGloss');
  const bodyMatteMesh = mk(proto.bodyMatteGeo, matPack.matteTrim, !isRemote, false, 'AE86BodyMatte');
  const glassDecalMesh = mk(proto.glassDecalGeo, matPack.glassDecal, false, true, 'AE86GlassDecal');
  glassDecalMesh.renderOrder = 1;
  const bodyLampsMesh = mk(proto.bodyLampsGeo, lampMultiMat, false, true, 'AE86BodyLamps');
  body.add(bodyGlossMesh, bodyMatteMesh, glassDecalMesh, bodyLampsMesh);

  // 2. 电动上翻跳灯对（合批单 Mesh，绕共用后缘铰链平滑翻起）
  const popupPivot = new THREE.Group();
  popupPivot.name = 'PopupHeadlightsPivot';
  popupPivot.position.set(0, 0.672, 1.65);
  const popupPairMesh = mk(proto.popupPairGeo, matPack.paintGloss, false, false, 'AE86PopupPair');
  popupPivot.add(popupPairMesh);
  body.add(popupPivot);

  // 3. 叠加光效（本机：大灯光锥 + 双闪柔光晕 + 跳灯柔光；远端：路面假光斑 + 双闪柔光晕 + 跳灯柔光）
  const fxAdditiveMesh = mk(
    isRemote ? proto.fxRemoteGeo : proto.fxLocalGeo,
    fxAdditiveMat,
    false,
    true,
    isRemote ? 'AE86RemoteFx' : 'AE86LocalFx'
  );
  fxAdditiveMesh.receiveShadow = false;
  fxAdditiveMesh.visible = false;
  fxAdditiveMesh.renderOrder = 2;
  fxAdditiveMesh.userData.keepWorldLayer = true;
  body.add(fxAdditiveMesh);

  // 4. 实时车头 SpotLight（仅本机车辆挂载，保持 visible 恒为 true 仅调制 intensity 防全城 Shader 重编译；远端严禁创建）
  let headSpotLight = null;
  if (!isRemote) {
    headSpotLight = new THREE.SpotLight(0xfff1cf, 0, 38, 0.62, 0.68, 1.45);
    headSpotLight.name = 'AE86HeadSpotLight';
    headSpotLight.position.set(0, 0.74, 1.98);
    headSpotLight.castShadow = false;
    headSpotLight.visible = true;
    const spotTarget = new THREE.Object3D();
    spotTarget.name = 'AE86HeadSpotTarget';
    spotTarget.position.set(0, 0.0, 14.5);
    spotTarget.userData.keepWorldLayer = true;
    body.add(headSpotLight, spotTarget);
    headSpotLight.target = spotTarget;
  }

  // 5. LOD0 近景内饰组（内饰总成 + 可转向三辐方向盘，LOD1 自动隐藏）
  const lod0Group = new THREE.Group();
  lod0Group.name = 'AE86Lod0Interior';
  body.add(lod0Group);

  const interiorMesh = mk(proto.interiorGeo, matPack.matteTrim, false, false, 'AE86Interior');
  lod0Group.add(interiorMesh);

  const steeringColumn = new THREE.Group();
  steeringColumn.name = 'SteeringColumn';
  steeringColumn.position.set(0.36, 0.845, 0.295);
  steeringColumn.rotation.y = Math.PI;
  steeringColumn.rotation.x = 0.36;
  lod0Group.add(steeringColumn);

  const steeringWheel = new THREE.Group();
  steeringWheel.name = 'SteeringWheel';
  const steeringWheelMesh = mk(proto.steeringWheelGeo, matPack.matteTrim, false, false, 'AE86SteeringWheel');
  steeringWheel.add(steeringWheelMesh);
  steeringColumn.add(steeringWheel);

  // 向后兼容的轻量子节点引用（零额外 Mesh）
  const tachNeedle = new THREE.Group();
  const speedoNeedle = new THREE.Group();
  const handbrake = new THREE.Group();
  const waterCup = new THREE.Group();

  // 6. 4 个精确中国左舵（LHD）座位挂点 seats[0..3]
  const makeSeatMount = (name, x, y, z) => {
    const m = new THREE.Group();
    m.name = name;
    m.position.set(x, y, z);
    m.rotation.x = -0.19; // Recline with the bucket seats for clearance under the low headliner.
    body.add(m);
    return m;
  };
  const seatMount0 = makeSeatMount('SeatMountDriver', 0.36, 0.105, -0.02);
  const seatMount1 = makeSeatMount('SeatMountPassenger', -0.36, 0.105, -0.02);
  const seatMount2 = makeSeatMount('SeatMountRearL', 0.34, 0.10, -0.74);
  const seatMount3 = makeSeatMount('SeatMountRearR', -0.34, 0.10, -0.74);

  const seats = [
    { id: 0, name: '驾驶位', role: 'driver', mount: seatMount0, eyeOffset: new THREE.Vector3(0, 0.96, 0.06), exitSide: 1 },
    { id: 1, name: '副驾驶', role: 'passenger', mount: seatMount1, eyeOffset: new THREE.Vector3(0, 0.96, 0.06), exitSide: -1 },
    { id: 2, name: '后排左座', role: 'passenger', mount: seatMount2, eyeOffset: new THREE.Vector3(0, 0.94, 0.05), exitSide: 1 },
    { id: 3, name: '后排右座', role: 'passenger', mount: seatMount3, eyeOffset: new THREE.Vector3(0, 0.94, 0.05), exitSide: -1 },
  ];

  // 7. 4 只 RS Watanabe 车轮（全部共享同一份 proto.wheelGeo，右轮以 Y 旋转 π 翻转朝外零负缩放）
  const wheelMeshes = [];
  const makeWheelNode = (name, sideSign) => {
    const g = new THREE.Group();
    g.name = name;
    const m = mk(proto.wheelGeo, matPack.matteTrim, false, false, `${name}Mesh`);
    wheelMeshes.push(m);
    if (sideSign < 0) m.rotation.y = Math.PI;
    g.add(m);
    return g;
  };

  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.name = 'FrontLeftPivot';
  frontLeftPivot.position.set(HALF_TRACK, WHEEL_R, FRONT_AXLE_Z);
  const frontLeftWheel = makeWheelNode('FrontLeftWheel', 1);
  frontLeftPivot.add(frontLeftWheel);
  root.add(frontLeftPivot);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.name = 'FrontRightPivot';
  frontRightPivot.position.set(-HALF_TRACK, WHEEL_R, FRONT_AXLE_Z);
  const frontRightWheel = makeWheelNode('FrontRightWheel', -1);
  frontRightPivot.add(frontRightWheel);
  root.add(frontRightPivot);

  const rearLeftWheel = makeWheelNode('RearLeftWheel', 1);
  rearLeftWheel.position.set(HALF_TRACK, WHEEL_R, REAR_AXLE_Z);
  root.add(rearLeftWheel);

  const rearRightWheel = makeWheelNode('RearRightWheel', -1);
  rearRightWheel.position.set(-HALF_TRACK, WHEEL_R, REAR_AXLE_Z);
  root.add(rearRightWheel);

  // 8. 车底柔和假影贴片（LOD0 隐藏，LOD1 接管阴影；keepWorldLayer 避免进入 FPV 或车库棚拍）
  const blobShadow = createBlobShadow(1.02, 2.26, 0.44, { y: 0.022, sharedMaterial: true, renderOrder: 1 });
  blobShadow.visible = false;
  blobShadow.userData.keepWorldLayer = true;
  root.add(blobShadow);

  // 双闪状态代理（供外部检测双闪亮拍帧与 keepWorldLayer 标记，零额外 Mesh / 零 Draw Call）
  const hazardGlowProxy = {
    visible: false,
    material: { opacity: 0 },
    userData: { keepWorldLayer: true },
  };

  // =========================================================================
  // 9. 状态控制、LOD 切换与动画驱动
  // =========================================================================
  const HAZARD_PERIOD = 0.74; // ~1.35 Hz（亮 0.38s / 灭 0.36s）
  const HAZARD_ON_DUR = 0.38;

  let currentLod = 0;
  let headlightsOn = false;
  let hazardsOn = false;
  let hazardPhase = 0;
  let hazardBlinkActive = false;
  let engineRunning = false;
  let braking = false;
  let reversing = false;
  let popupProgress = 0;
  let popupOvershoot = 0;
  let popupOvershootV = 0;
  let wasFullyOpen = false;
  let wheelRoll = 0;
  let smoothSteer = 0;
  let smoothRoll = 0;
  let smoothPitch = 0;
  let lastSpeed = 0;
  let waveT = 0;

  const COL = {
    fogOff: new THREE.Color(0x626b75),
    fogOn: new THREE.Color(0xffe9b0),
    amberOff: new THREE.Color(0x5a3308),
    amberOn: new THREE.Color(0xffb420),
    tailOff: new THREE.Color(0x521014),
    tailOn: new THREE.Color(0xd92626),
    brakeOff: new THREE.Color(0x621218),
    brakeTailOn: new THREE.Color(0xd42222),
    brakeActive: new THREE.Color(0xff382e),
    revOff: new THREE.Color(0x7a8088),
    revOn: new THREE.Color(0xf8fbff),
    dashLedOff: new THREE.Color(0x1b3324),
    dashLedOn: new THREE.Color(0x42ff88),
    dashHazOff: new THREE.Color(0x1b3322),
    dashHazOn: new THREE.Color(0x48ff78),
    dashHazRedOff: new THREE.Color(0x4a1616),
    dashHazRedOn: new THREE.Color(0xff3b28),
  };

  function setLod(level) {
    const next = level >= 2 ? 2 : level >= 1 ? 1 : 0;
    currentLod = next;
    bodyGlossMesh.geometry = next ? proto.roadBodyGeo : proto.bodyGlossGeo;
    bodyMatteMesh.visible = !next;
    for (const wheel of wheelMeshes) wheel.geometry = next ? proto.roadWheelGeo : proto.wheelGeo;
    if (next === 0) {
      root.visible = true;
      lod0Group.visible = true;
      interiorMesh.visible = true;
      steeringWheelMesh.visible = true;
      blobShadow.visible = false;
      bodyGlossMesh.castShadow = !isRemote;
      bodyMatteMesh.castShadow = !isRemote;
    } else if (next === 1) {
      root.visible = true;
      lod0Group.visible = false;
      interiorMesh.visible = false;
      steeringWheelMesh.visible = false;
      blobShadow.visible = true;
      bodyGlossMesh.castShadow = false;
      bodyMatteMesh.castShadow = false;
      if (headSpotLight) headSpotLight.intensity = 0;
    } else {
      root.visible = false;
      lod0Group.visible = false;
      interiorMesh.visible = false;
      steeringWheelMesh.visible = false;
      blobShadow.visible = false;
      if (headSpotLight) headSpotLight.intensity = 0;
    }
  }
  function getLod() {
    return currentLod;
  }

  function setHeadlights(on) {
    headlightsOn = !!on;
  }
  function getHeadlights() {
    return headlightsOn;
  }
  function setHazards(on) {
    const next = !!on;
    if (next && !hazardsOn) hazardPhase = 0;
    hazardsOn = next;
    if (!hazardsOn) {
      hazardPhase = 0;
      hazardBlinkActive = false;
    } else {
      hazardBlinkActive = hazardPhase < HAZARD_ON_DUR;
    }
    applyVisualLights(0);
  }
  function getHazards() {
    return hazardsOn;
  }
  function setEngineRunning(on) {
    engineRunning = !!on;
    applyVisualLights(0);
  }
  function getEngineRunning() {
    return engineRunning;
  }
  function getPopupProgress() {
    return popupProgress;
  }
  function setBraking(on) {
    braking = !!on;
  }
  function setReversing(on) {
    reversing = !!on;
  }

  function applyVisualLights(nightK) {
    const headLit = headlightsOn ? THREE.MathUtils.smoothstep(popupProgress, 0.32, 0.82) : 0;
    const beamLit = headlightsOn ? THREE.MathUtils.smoothstep(popupProgress, 0.48, 0.94) : 0;

    // 多通道灯体颜色更新（零几何修改）
    lampCols[0].lerpColors(COL.fogOff, COL.fogOn, headlightsOn ? 1 : 0);
    const hazLit = hazardsOn && hazardBlinkActive;
    lampCols[1].copy(hazLit ? COL.amberOn : COL.amberOff);
    lampCols[2].lerpColors(COL.tailOff, COL.tailOn, headlightsOn ? 1 : 0);
    if (braking) lampCols[3].copy(COL.brakeActive);
    else if (headlightsOn) lampCols[3].copy(COL.brakeTailOn);
    else lampCols[3].copy(COL.brakeOff);
    lampCols[4].copy(reversing ? COL.revOn : COL.revOff);
    lampCols[5].copy(headlightsOn ? COL.dashLedOn : COL.dashLedOff);
    lampCols[6].copy(hazLit ? COL.dashHazOn : COL.dashHazOff);
    lampCols[7].copy(hazLit ? COL.dashHazRedOn : COL.dashHazRedOff);

    // 多通道叠加光效不透明度（x:本机光锥, y:双闪晕圈, z:远端地面假光斑, w:跳灯透镜柔光）
    const coneOp = !isRemote && beamLit > 0.01 ? beamLit * THREE.MathUtils.lerp(0.07, 0.20, nightK) : 0;
    const amberOp = hazLit ? THREE.MathUtils.lerp(0.76, 0.96, nightK) : 0;
    const groundOp = isRemote && beamLit > 0.01 ? beamLit * THREE.MathUtils.lerp(0.08, 0.34, nightK) : 0;
    const lensOp = headLit > 0.05 && popupProgress > 0.72 ? headLit * THREE.MathUtils.lerp(0.32, 0.72, nightK) : 0;

    hazardGlowProxy.visible = hazLit;
    hazardGlowProxy.material.opacity = amberOp;
    fxOpacities.set(coneOp, amberOp, groundOp, lensOp);
    fxAdditiveMesh.visible = coneOp > 0.002 || amberOp > 0.002 || groundOp > 0.002 || lensOp > 0.002;

    // 真实 SpotLight 路面照明（仅本机 LOD0 启用，恒定 visible = true 仅调制 intensity 防止开关大灯触发全城 Shader 重编译）
    if (headSpotLight) {
      const spotIntensity = currentLod === 0 && beamLit > 0.02 ? beamLit * THREE.MathUtils.lerp(1.5, 5.8, nightK) : 0;
      headSpotLight.visible = true;
      headSpotLight.intensity = spotIntensity > 0.01 ? spotIntensity : 0;
    }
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

    // 0. 双闪警示灯 1.35 Hz 闪烁相位
    if (hazardsOn) {
      hazardPhase = (hazardPhase + h) % HAZARD_PERIOD;
      hazardBlinkActive = hazardPhase < HAZARD_ON_DUR;
    } else {
      hazardPhase = 0;
      hazardBlinkActive = false;
    }

    // 1. 电动跳灯平滑开合
    if (headlightsOn) {
      const prev = popupProgress;
      popupProgress = Math.min(1, popupProgress + h / 0.42);
      if (prev < 1 && popupProgress >= 1 && !wasFullyOpen) {
        popupOvershootV = 0.58;
        wasFullyOpen = true;
      }
    } else {
      wasFullyOpen = false;
      popupProgress = Math.max(0, popupProgress - h / 0.38);
      popupOvershoot *= Math.max(0, 1 - h * 18);
      popupOvershootV *= Math.max(0, 1 - h * 18);
    }
    const springA = -165 * popupOvershoot - 16 * popupOvershootV;
    popupOvershootV += springA * h;
    popupOvershoot += popupOvershootV * h;
    if (Math.abs(popupOvershoot) < 0.0002 && Math.abs(popupOvershootV) < 0.001) {
      popupOvershoot = 0;
      popupOvershootV = 0;
    }
    const easedPopup = headlightsOn
      ? 1 - Math.pow(1 - popupProgress, 2.2)
      : popupProgress * popupProgress * (3 - 2 * popupProgress);
    const popupAngle = Math.max(0, (easedPopup + popupOvershoot * 0.065) * POPUP_MAX_RAD);
    popupPivot.rotation.x = -popupAngle;

    // 2. 前轮转向与三辐方向盘联动
    const targetSteer = Number.isFinite(state.steer) ? state.steer : 0;
    smoothSteer += (targetSteer - smoothSteer) * Math.min(1, h * 14);
    const ackLeft = smoothSteer > 0 ? smoothSteer * 1.06 : smoothSteer * 0.94;
    const ackRight = smoothSteer < 0 ? smoothSteer * 1.06 : smoothSteer * 0.94;
    frontLeftPivot.rotation.y = ackLeft;
    frontRightPivot.rotation.y = ackRight;
    if (currentLod === 0) {
      steeringWheel.rotation.z = smoothSteer * 2.8;
    }

    // 3. 四轮滚动
    const speed = Number.isFinite(state.speed) ? state.speed : 0;
    wheelRoll += (speed * h) / WHEEL_R;
    frontLeftWheel.rotation.x = wheelRoll;
    frontRightWheel.rotation.x = wheelRoll;
    rearLeftWheel.rotation.x = wheelRoll;
    rearRightWheel.rotation.x = wheelRoll;

    // 4. 车身悬挂 roll / pitch + 怠速微动（LOD0）
    const accel = h > 1e-4 ? THREE.MathUtils.clamp((speed - lastSpeed) / h, -14, 14) : 0;
    lastSpeed = speed;
    const targetRoll = Number.isFinite(state.roll)
      ? state.roll
      : THREE.MathUtils.clamp(smoothSteer * speed * 0.011, -0.075, 0.075);
    const targetPitch = Number.isFinite(state.pitch)
      ? state.pitch
      : THREE.MathUtils.clamp(-accel * 0.0042 + (braking && Math.abs(speed) > 0.5 ? 0.022 : 0), -0.045, 0.05);
    smoothRoll += (targetRoll - smoothRoll) * Math.min(1, h * 9);
    smoothPitch += (targetPitch - smoothPitch) * Math.min(1, h * 9);
    bodyPivot.rotation.z = smoothRoll;
    bodyPivot.rotation.x = smoothPitch;
    if (currentLod === 0 && engineRunning) {
      const idleScale = THREE.MathUtils.clamp(1 - Math.abs(speed) * 0.15, 0.25, 1);
      const idleJitter = (Math.sin(waveT * 52) * 0.65 + Math.sin(waveT * 83) * 0.35) * 0.0008 * idleScale;
      body.position.y = -SUSPENSION_PIVOT_Y + idleJitter;
    } else {
      body.position.y = -SUSPENSION_PIVOT_Y;
    }

    // 5. 灯光与日夜亮度同步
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
      tachNeedle,
      speedoNeedle,
      handbrake,
      waterCup,
      beamL: fxAdditiveMesh,
      beamR: fxAdditiveMesh,
      groundBeam: isRemote ? fxAdditiveMesh : null,
      hazardGlows: [hazardGlowProxy],
      fxAdditiveMesh,
      headSpotLight,
    },
    seats,
    lights: {
      lampMultiMat,
      frontFog: { color: lampCols[0] },
      frontAmber: { color: lampCols[1] },
      hazardAmber: { color: lampCols[1] },
      hazardGlowMat: fxAdditiveMat,
      tailRed: { color: lampCols[2] },
      brakeRed: { color: lampCols[3] },
      reverseWhite: { color: lampCols[4] },
      dashLamp: { color: lampCols[5] },
      dashHazard: { color: lampCols[6] },
      dashHazardRed: { color: lampCols[7] },
      beamMat: fxAdditiveMat,
      spotLight: headSpotLight,
    },
    setHeadlights,
    getHeadlights,
    setHazards,
    getHazards,
    setEngineRunning,
    getEngineRunning,
    getPopupProgress,
    setBraking,
    setReversing,
    setLod,
    getLod,
    update,
    dispose,
  };
}

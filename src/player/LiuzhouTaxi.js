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
 * 柳州经典绿白三厢出租车（LiuzhouTaxi）
 * 严格遵循 docs/MULTIPLAYER_ASSET_SPEC.md 联机资产红线：
 * - 中国标准左舵 LHD：+Z 车头、+Y 向上、+X 主驾（x = +0.36）、-X 副驾，四轮底面严格落在 y = 0.00m
 * - 外观：经典柳州青绿（#1b9a69）下车身 + 乳白（#f4f7f4）上厢/车顶 + 车侧黄/白出租饰条、
 *   车顶双态发光「TAXI · 柳州」灯箱（空车亮绿 / 载客亮红 / 熄灭）、前风挡计价器小屏、
 *   蓝底白字「桂B·T8266」车牌、四门三厢清晰通透玻璃与左舵方向盘仪表内饰
 * - 性能指标：visMeshes <= 11 (≤12)、tris <= 9,000 (≤10,000)、maxPartTris <= 2,200 (≤2,500)、
 *   uniqueMats === 6 (≤6)、shadows <= 2、isRemote: true 时 lights === 0（路面假光斑替代 SpotLight）
 */

export const TAXI_DIMS = Object.freeze({
  length: 4.38,
  width: 1.72,
  height: 1.48,
  wheelBase: 2.54,
  track: 1.44,
  wheelR: 0.30,
  radius: 0.96,
});

const WHEEL_R = TAXI_DIMS.wheelR; // 0.30m
const HALF_TRACK = TAXI_DIMS.track * 0.5; // 0.72m
const FRONT_AXLE_Z = 1.29;
const REAR_AXLE_Z = FRONT_AXLE_Z - TAXI_DIMS.wheelBase; // -1.25m（轴距严格 2.54m）
const SUSPENSION_PIVOT_Y = 0.34;

// 模块级单例缓存池（几何原型、贴图图集、按材质库缓存的共享材质）
const PROTO_CACHE = new Map();
const TEX_CACHE = new Map();
const MAT_PACK_BY_LIB = new WeakMap();
const DEFAULT_MAT_LIB_KEY = Object.freeze({ __default: true });

// 柳州出租车经典绿白配色
const PAL = Object.freeze({
  taxiGreen: 0x1b9a69,
  taxiWhite: 0xf4f7f4,
  taxiYellow: 0xf6c93b,
  matteBlack: 0x181a1e,
  cabinDark: 0x262b34,
  seatFabric: 0x3b4350,
  seatBolster: 0x232832,
  tire: 0x191b1f,
  hubcap: 0xcfd6de,
  hubDark: 0x2c313b,
  rotor: 0xb8c0ca,
  chrome: 0xdde3ec,
  mirrorGlass: 0xc8d8e8,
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

function buildFenderFlareGeo(az, sideSign) {
  const segs = 8;
  const rIn = 0.338;
  const rOut = 0.386;
  const xIn = sideSign * 0.812;
  const xOut = sideSign * 0.862;
  const aStart = THREE.MathUtils.degToRad(14);
  const aEnd = THREE.MathUtils.degToRad(166);

  const pos = [];
  const pushTri = (a, b, c) => {
    if (sideSign > 0) pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    else pos.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
  };
  const pushQuad = (q0, q1, q2, q3) => {
    pushTri(q0, q1, q2);
    pushTri(q0, q2, q3);
  };
  const ring = (a) => {
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    return [
      [xIn, WHEEL_R + sa * rOut, az + ca * rOut],
      [xOut, WHEEL_R + sa * rOut, az + ca * rOut],
      [xOut, WHEEL_R + sa * rIn, az + ca * rIn],
      [xIn, WHEEL_R + sa * rIn, az + ca * rIn],
    ];
  };
  let prev = ring(aStart);
  pushQuad(prev[0], prev[3], prev[2], prev[1]);
  for (let i = 1; i <= segs; i++) {
    const a = aStart + ((aEnd - aStart) * i) / segs;
    const cur = ring(a);
    pushQuad(prev[0], prev[1], cur[1], cur[0]);
    pushQuad(prev[1], prev[2], cur[2], cur[1]);
    pushQuad(prev[2], prev[3], cur[3], cur[2]);
    prev = cur;
  }
  pushQuad(prev[0], prev[1], prev[2], prev[3]);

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
// 2. 单例图集纹理工坊（1 张 1024×1024 玻璃+车牌+车门徽标+顶灯字+仪表主图集 + 1 张叠加光效图集）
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
  doorBadge: [8, 8, 496, 240],
  plateBlue: [520, 8, 496, 160],
  grille: [520, 180, 496, 120],
  cleanGlass: [520, 312, 240, 112],
  roofSign: [8, 264, 496, 160],
  rearGlass: [8, 440, 496, 240],
  dashCluster: [520, 440, 496, 240],
  meterScreen: [8, 700, 320, 160],
  rearBadge: [344, 700, 664, 160],
});

function getTaxiGlassDecalAtlas() {
  return getOrCreateCached(TEX_CACHE, 'liuzhou_taxi_atlas_v1', () => {
    const c = makeCanvas(1024, 1024);
    if (!c) return makeFallbackTexture('LiuzhouTaxiAtlasFallback');
    const g = c.getContext('2d');
    g.clearRect(0, 0, 1024, 1024);

    // (1) 车门柳州出租车门徽（透明底，黄白条纹 + 柳州出租 + TAXI）
    g.save();
    g.translate(ATLAS_RECT.doorBadge[0], ATLAS_RECT.doorBadge[1]);
    g.fillStyle = '#f6c93b';
    g.fillRect(16, 24, 464, 14);
    g.fillStyle = '#f4f7f4';
    g.fillRect(16, 44, 464, 8);
    g.fillStyle = '#ffffff';
    g.font = '900 62px "PingFang SC","Microsoft YaHei",sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('柳 州 出 租', 248, 114);
    g.fillStyle = '#ffe27a';
    g.font = '800 34px "Helvetica Neue",Arial,sans-serif';
    g.fillText('LIUZHOU TAXI · 桂B', 248, 174);
    g.fillStyle = '#f6c93b';
    g.fillRect(16, 206, 464, 12);
    g.restore();

    // (2) 中国蓝底白字车牌「桂B·T8266」
    g.save();
    g.translate(ATLAS_RECT.plateBlue[0], ATLAS_RECT.plateBlue[1]);
    g.fillStyle = '#144cb8';
    g.fillRect(0, 0, 496, 160);
    g.strokeStyle = '#f4f7fc';
    g.lineWidth = 8;
    g.strokeRect(8, 8, 480, 144);
    g.fillStyle = '#ffffff';
    g.font = '900 84px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('桂B·T8266', 248, 84);
    g.restore();

    // (3) 经典三厢前格栅（横条镀铬饰件 + 柳州绿标）
    g.save();
    g.translate(ATLAS_RECT.grille[0], ATLAS_RECT.grille[1]);
    g.fillStyle = '#171a20';
    g.fillRect(0, 0, 496, 120);
    g.fillStyle = '#cfd6e0';
    for (let y = 20; y < 106; y += 26) g.fillRect(16, y, 464, 7);
    g.fillStyle = '#1b9a69';
    g.beginPath();
    g.arc(248, 60, 28, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#eef2f7';
    g.lineWidth = 5;
    g.stroke();
    g.fillStyle = '#ffffff';
    g.font = '900 28px "Helvetica Neue",Arial,sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('LZ', 248, 62);
    g.restore();

    // (4) 洁净半透明浅蓝玻璃
    g.save();
    g.fillStyle = 'rgba(182, 222, 250, 0.28)';
    g.fillRect(ATLAS_RECT.cleanGlass[0], ATLAS_RECT.cleanGlass[1], ATLAS_RECT.cleanGlass[2], ATLAS_RECT.cleanGlass[3]);
    g.restore();

    // (5) 车顶灯箱字样「TAXI · 柳州」（半透明黑字叠加在发光灯箱外侧，空车绿/载客红透底清晰！）
    g.save();
    g.translate(ATLAS_RECT.roofSign[0], ATLAS_RECT.roofSign[1]);
    g.strokeStyle = 'rgba(18, 22, 26, 0.85)';
    g.lineWidth = 10;
    g.strokeRect(8, 8, 480, 144);
    g.fillStyle = '#11151a';
    g.font = '900 68px "Helvetica Neue","PingFang SC","Microsoft YaHei",sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('TAXI · 柳州', 248, 84);
    g.restore();

    // (6) 后风挡除雾丝玻璃
    g.save();
    g.translate(ATLAS_RECT.rearGlass[0], ATLAS_RECT.rearGlass[1]);
    g.fillStyle = 'rgba(175, 214, 245, 0.30)';
    g.fillRect(0, 0, 496, 240);
    g.strokeStyle = 'rgba(20, 24, 30, 0.72)';
    g.lineWidth = 14;
    g.strokeRect(7, 7, 482, 226);
    g.strokeStyle = 'rgba(196, 118, 56, 0.42)';
    g.lineWidth = 2.5;
    for (let y = 42; y <= 198; y += 22) {
      g.beginPath();
      g.moveTo(26, y);
      g.lineTo(470, y);
      g.stroke();
    }
    g.restore();

    // (7) 经典城市轿车清爽冷白/青绿背光双圆仪表盘
    g.save();
    g.translate(ATLAS_RECT.dashCluster[0], ATLAS_RECT.dashCluster[1]);
    g.fillStyle = '#13171e';
    g.fillRect(0, 0, 496, 240);
    g.strokeStyle = '#2d3542';
    g.lineWidth = 6;
    g.strokeRect(8, 8, 480, 224);
    const drawDial = (dx, dy, r, label) => {
      g.fillStyle = '#1a202a';
      g.beginPath();
      g.arc(dx, dy, r, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#56e0a8';
      g.lineWidth = 4;
      g.stroke();
      g.fillStyle = '#d8f6ea';
      g.font = '700 18px "Helvetica Neue",Arial,sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(label, dx, dy + 34);
      g.strokeStyle = '#ff5733';
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(dx, dy);
      g.lineTo(dx - r * 0.55, dy + r * 0.42);
      g.stroke();
    };
    drawDial(155, 122, 78, 'RPM');
    drawDial(340, 122, 78, 'km/h');
    g.restore();

    // (8) 前风挡计价器小屏（电子数码风格）
    g.save();
    g.translate(ATLAS_RECT.meterScreen[0], ATLAS_RECT.meterScreen[1]);
    g.fillStyle = '#10151b';
    g.fillRect(0, 0, 320, 160);
    g.strokeStyle = '#2c3642';
    g.lineWidth = 8;
    g.strokeRect(4, 4, 312, 152);
    g.fillStyle = '#38ff9c';
    g.font = '900 44px "Courier New",monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('¥ 9.00', 160, 62);
    g.fillStyle = '#ffd452';
    g.font = '700 28px "PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText('柳州计价器', 160, 118);
    g.restore();

    // (9) 车尾「柳州出租 · TAXI」尾标饰条
    g.save();
    g.translate(ATLAS_RECT.rearBadge[0], ATLAS_RECT.rearBadge[1]);
    g.fillStyle = '#1b9a69';
    g.fillRect(0, 0, 664, 160);
    g.fillStyle = '#f6c93b';
    g.fillRect(0, 12, 664, 14);
    g.fillRect(0, 134, 664, 14);
    g.fillStyle = '#ffffff';
    g.font = '900 54px "PingFang SC","Microsoft YaHei",sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('柳州出租 · TAXI', 332, 82);
    g.restore();

    return finishTex(c, 'LiuzhouTaxiGlassDecalAtlas', true);
  });
}

// 256×256 叠加光效 2×2 图集（纯内存 DataTexture）
const FX_RECT = Object.freeze({
  coneBeam: [0, 0, 128, 128],
  amberGlow: [128, 0, 128, 128],
  groundBeam: [0, 128, 128, 128],
  roofGlow: [128, 128, 128, 128],
});

function getTaxiFxAtlasTexture() {
  return getOrCreateCached(TEX_CACHE, 'liuzhou_taxi_fx_atlas_v1', () => {
    const size = 256;
    const half = 128;
    const data = new Uint8Array(size * size * 4);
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
        const vTopDown = (ly + 0.5) / half;

        // Top-Left: headlight cone gradient
        {
          let a = 0;
          if (vTopDown < 0.18) a = THREE.MathUtils.lerp(0.70, 0.38, vTopDown / 0.18);
          else if (vTopDown < 0.55) a = THREE.MathUtils.lerp(0.38, 0.10, (vTopDown - 0.18) / 0.37);
          else if (vTopDown < 0.85) a = THREE.MathUtils.lerp(0.10, 0.02, (vTopDown - 0.55) / 0.30);
          else a = THREE.MathUtils.lerp(0.02, 0.0, (vTopDown - 0.85) / 0.15);
          setPx(lx, ly, 255, 245, 214, Math.round(Math.max(0, Math.min(1, a)) * 255));
        }

        // Top-Right: radial glow halo
        {
          const d = Math.min(1, Math.hypot(u - 0.5, vTopDown - 0.5) * 2);
          let a = 0;
          if (d < 0.28) a = THREE.MathUtils.lerp(1.0, 0.72, d / 0.28);
          else if (d < 0.62) a = THREE.MathUtils.lerp(0.72, 0.24, (d - 0.28) / 0.34);
          else a = THREE.MathUtils.lerp(0.24, 0.0, (d - 0.62) / 0.38);
          setPx(half + lx, ly, 255, 224, 152, Math.round(Math.max(0, Math.min(1, a)) * 255));
        }

        // Bot-Left: remote ground beam patch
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

        // Bot-Right: roof sign soft halo
        {
          const d = Math.min(1, Math.hypot((u - 0.5) * 1.8, (vTopDown - 0.5) * 2.1));
          const t = 1 - d;
          const a = t * t * (3 - 2 * t);
          setPx(half + lx, half + ly, 255, 255, 255, Math.round(Math.max(0, Math.min(1, a)) * 255));
        }
      }
    }

    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.name = 'LiuzhouTaxiFxAtlasTex';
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
// 3. 全局几何原型构建（100% ProceduralAssetUtils 合批 + 原型缓存）
// ---------------------------------------------------------------------------

function buildSharedTaxiWheelGeo() {
  return roadWheel(WHEEL_R, 0.192, {
    compact: true,
    spokes: 7,
    spoke: 0.211,
    cap: PAL.hubDark,
    rim: 0xc2c6c3,
    edge: 0xe7e7dc,
    n: 16,
    center: 0.226,
    dish: 0.685,
    studs: 4,
    rotor: false,
    inset: 0x303943,
  });
}

function buildTaxiDetails() {
  const g = new Relief();
  windowSeal(g, [0.76, 0.89, 0.79], [0.62, 1.44, 0.47], 1, { wiper: false });
  windowSeal(g, [0.76, 0.9, -1.3], [0.62, 1.44, -0.88], -1, { wiper: false, demister: false });
  g.surround(0, 0.636, 2.097, 0.861, 0.186, 0.022, 0.016, 0.004, 0xadb9be);
  g.surround(0, 0.66, -2.098, 0.791, 0.192, 0.013, 0.013, -0.003, 0x2d3638, -1);
  g.bezel(0, 0.859, -2.101, 1.455, 0.019, 0.006, 0x0d6448, -1);
  g.bezel(0, 0.852, -2.102, 0.343, 0.026, 0.009, 0x952625, -1);
  for (const side of [-1, 1]) {
    const p = (x, y, z) => [side * x, y, z];
    g.surround(0, side > 0 ? 0.33 : 0.35, side * 2.196, 0.467, 0.173, 0.018, 0.015, -0.009, 0x41444a, side);
    g.surround(0.611 * side, 0.641, 2.099, 0.43, 0.171, 0.022, 0.018, 0.007, 0x354147);
    g.surround(0.563 * side, 0.641, 2.108, 0.291, 0.142, 0.016, 0.009, 0.002, 0x959f9a);
    g.turn(
      3,
      0.498 * side,
      0.642,
      2.105,
      [
        [0.052, 0, 0x48535a],
        [0.043, 0.005, 0xe7e5c5],
        [0.037, 0.005, 0x656e76],
      ],
      10,
    );
    for (let j = 0; j < 4; j++) g.bezel(side * (0.578 + 0.03 * j), 0.641, 2.11, 0.005, 0.105, 0.002, 0x7a8388);
    g.surround(side * 0.52, 0.34, 2.205, 0.181, 0.089, 0.015, 0.014, -0.005, 0x5f696b);
    g.bezel(side * 0.581, 0.23, 2.191, 0.279, 0.036, 0.009, 0x3b4043);
    g.surround(side * 0.57, 0.67, -2.108, 0.443, 0.226, 0.021, 0.018, 0.006, 0x482127, -1);
    g.bezel(side * 0.566, 0.661, -2.11, 0.401, 0.012, 0.005, 0x762521, -1);
    g.bezel(side * 0.623, 0.738, -2.109, 0.219, 0.011, 0.005, 0xf49a76, -1);
    g.bezel(side * 0.617, 0.317, -2.193, 0.174, 0.033, 0.012, 0xb73434, -1);
    g.strip([p(0.862, 0.431, -0.865), p(0.862, 0.433, 0.901)], [0, -0.023, 0], 0x14614b, side);
    g.strip([p(0.858, 0.841, -1.82), p(0.858, 0.849, 0.774), p(0.858, 0.751, 1.697)], [0, -0.01, 0], 0x196550, side);
    g.strip([p(0.819, 0.881, -1.288), p(0.818, 0.881, 0.746)], [0, 0.011, 0], 0x354645, side);
    g.face(
      [p(0.649, 1.426, -0.774), p(0.642, 1.438, -0.877), p(0.794, 0.885, -1.307), p(0.79, 0.892, -1.13)],
      PAL.taxiWhite,
      side,
    );
    for (const z of [FRONT_AXLE_Z, REAR_AXLE_Z]) g.wheelWell(side, 0.609, WHEEL_R, z, 0.352);
    // Roof lightbox gasket and two retaining clips.
    g.strip([p(0.263, 1.501, -0.032), p(0.263, 1.501, 0.151)], [0, 0.113, 0], 0x253d39, side);
    g.bezel(0.175 * side, 1.482, 0.181, 0.034, 0.039, 0.006, 0x454b4f);
  }
  return g.geometry();
}

function buildTaxiPrototype() {
  // 1) 高光绿白双色出租车漆面壳体（下裙青绿 #1b9a69 + 上厢乳白 #f4f7f4 + 车侧黄/白出租饰条 + 镀铬排气管）
  const glossEntries = [];
  const pushGloss = (geo, color) => glossEntries.push({ geo, color, disposeSource: true });

  // 1a. 左右侧青绿下车身侧板（带前后轮拱切口与三厢肩线）
  const flankPts = [];
  flankPts.push([-2.04, 0.38], [-1.62, 0.38]);
  addWheelArchCutout(flankPts, REAR_AXLE_Z, WHEEL_R, 0.355, 156, 24, 7);
  flankPts.push([-0.88, 0.38], [0.92, 0.38]);
  addWheelArchCutout(flankPts, FRONT_AXLE_Z, WHEEL_R, 0.355, 156, 24, 7);
  flankPts.push(
    [1.66, 0.38],
    [2.04, 0.38],
    [2.04, 0.72],
    [1.72, 0.80],
    [0.82, 0.89],
    [-0.98, 0.90],
    [-1.96, 0.88],
    [-2.06, 0.80]
  );
  pushGloss(extrudeSideProfile(flankPts, 0.068, 0.805), PAL.taxiGreen);
  pushGloss(extrudeSideProfile(flankPts, 0.068, -0.805), PAL.taxiGreen);

  // 1b. 引擎盖、前鼻围、后备箱三厢盖（经典青绿主色 + 车侧黄/白出租双腰线饰条）
  pushGloss(rbox(1.56, 0.06, 1.18, 0, 0.825, 1.40, 0.085, 0, 0, 0.22), PAL.taxiGreen);
  pushGloss(box(1.66, 0.30, 0.14, 0, 0.59, 2.02), PAL.taxiGreen);
  pushGloss(box(1.56, 0.34, 0.14, 0, 0.62, 0.82), PAL.taxiGreen);
  // 三厢后备箱盖与车尾面板
  pushGloss(rbox(1.58, 0.07, 0.78, 0, 0.875, -1.66, -0.04, 0, 0, 0.22), PAL.taxiGreen);
  pushGloss(box(1.64, 0.36, 0.14, 0, 0.64, -2.02), PAL.taxiGreen);

  // 车侧黄/白出租饰条（左右腰线贯穿前后）
  for (const sx of [1, -1]) {
    pushGloss(box(0.022, 0.055, 1.82, sx * 0.854, 0.775, 0.02), PAL.taxiYellow);
    pushGloss(box(0.022, 0.032, 1.82, sx * 0.854, 0.728, 0.02), PAL.taxiWhite);
    pushGloss(box(0.022, 0.055, 0.42, sx * 0.854, 0.775, 1.84), PAL.taxiYellow);
    pushGloss(box(0.022, 0.055, 0.44, sx * 0.854, 0.775, -1.80), PAL.taxiYellow);
  }

  // 1c. 乳白上厢：车顶（y = 1.46m）、A 柱、C 柱、车顶纵梁与上肩线白饰边
  pushGloss(rbox(1.30, 0.048, 1.50, 0, 1.456, -0.18, 0, 0, 0, 0.30), PAL.taxiWhite);
  pushGloss(box(1.26, 0.04, 0.09, 0, 1.448, 0.54, 0.18, 0, 0), PAL.taxiWhite);
  pushGloss(box(1.26, 0.04, 0.09, 0, 1.448, -0.90, -0.18, 0, 0), PAL.taxiWhite);
  for (const sx of [1, -1]) {
    // 上厢白色 A 柱 / 顶纵梁 / 三厢 C 柱
    pushGloss(strutBetween([sx * 0.79, 0.885, 0.80], [sx * 0.635, 1.445, 0.48], 0.028, 0.025, 6), PAL.taxiWhite);
    pushGloss(strutBetween([sx * 0.635, 1.445, 0.48], [sx * 0.635, 1.445, -0.88], 0.028, 0.028, 6), PAL.taxiWhite);
    pushGloss(strutBetween([sx * 0.635, 1.445, -0.88], [sx * 0.79, 0.895, -1.32], 0.036, 0.042, 6), PAL.taxiWhite);
    // 车窗下沿乳白上肩条
    pushGloss(box(0.04, 0.06, 2.20, sx * 0.822, 0.865, -0.22), PAL.taxiWhite);
    // 外后视镜反光镜片
    const mf = new THREE.PlaneGeometry(0.11, 0.066);
    mf.rotateY(Math.PI + sx * 0.12);
    mf.translate(sx * 0.935, 0.965, 0.575);
    pushGloss(mf, PAL.mirrorGlass);
  }
  // 镀铬排气管（左后下方）
  pushGloss(cyl(0.042, 0.042, 0.26, 0.46, 0.19, -2.06, Math.PI / 2 - 0.04, 0, 0, 8), PAL.chrome);

  const bodyGlossGeo = shadeFromSill(buildMergedByMaterial(glossEntries).get('default'), 0.235, 1.094, 0.405);

  // 2) 哑光深黑外观件（前后保险杠、下裙护板、轮眉、底盘、B 柱、窗框、门把手、后视镜、顶灯底座）
  const matteEntries = [];
  const pushMatte = (geo, color = PAL.matteBlack) => matteEntries.push({ geo, color, disposeSource: true });

  // 底盘与前后轮罩隔板、悬架轴梁
  pushMatte(box(1.52, 0.04, 2.38, 0, 0.145, -0.02));
  pushMatte(box(1.30, 0.05, 0.98, 0, 0.17, 1.54));
  pushMatte(box(1.36, 0.05, 0.92, 0, 0.18, -1.58));
  for (const sx of [1, -1]) {
    for (const az of [FRONT_AXLE_Z, REAR_AXLE_Z]) {
      pushMatte(box(0.04, 0.36, 0.70, sx * 0.58, 0.43, az));
      pushMatte(box(0.24, 0.04, 0.56, sx * 0.70, 0.63, az));
    }
  }
  pushMatte(cylX(0.03, 0.03, 1.16, 0, 0.28, FRONT_AXLE_Z, 8));
  pushMatte(cylX(0.032, 0.032, 1.16, 0, 0.28, REAR_AXLE_Z, 8));

  // 前后保险杠与下裙黑边
  pushMatte(rbox(1.70, 0.26, 0.25, 0, 0.32, 2.06, 0, 0, 0, 0.22));
  pushMatte(box(0.92, 0.11, 0.05, 0, 0.26, 2.17));
  pushMatte(rbox(1.70, 0.26, 0.25, 0, 0.34, -2.06, 0, 0, 0, 0.22));
  for (const sx of [1, -1]) {
    pushMatte(box(0.075, 0.18, 1.76, sx * 0.815, 0.26, 0.02));
    pushMatte(box(0.09, 0.26, 0.34, sx * 0.815, 0.32, 1.82));
    pushMatte(box(0.09, 0.26, 0.34, sx * 0.815, 0.34, -1.80));
    pushMatte(buildFenderFlareGeo(FRONT_AXLE_Z, sx));
    pushMatte(buildFenderFlareGeo(REAR_AXLE_Z, sx));
    // B 柱、门把手（前后 4 门）、后视镜壳与支架、车门缝线、窗沿密封条
    pushMatte(strutBetween([sx * 0.775, 0.895, -0.14], [sx * 0.645, 1.44, -0.16], 0.026, 0.024, 6));
    pushMatte(box(0.03, 0.034, 0.12, sx * 0.855, 0.79, 0.04));
    pushMatte(box(0.03, 0.034, 0.12, sx * 0.855, 0.79, -0.78));
    pushMatte(strutBetween([sx * 0.795, 0.915, 0.64], [sx * 0.895, 0.955, 0.61], 0.016, 0.014, 6));
    pushMatte(box(0.125, 0.082, 0.062, sx * 0.935, 0.965, 0.61, 0, sx * 0.12, 0));
    pushMatte(box(0.008, 0.44, 0.012, sx * 0.856, 0.62, 0.74));
    pushMatte(box(0.008, 0.44, 0.012, sx * 0.856, 0.62, -0.14));
    pushMatte(box(0.008, 0.44, 0.012, sx * 0.856, 0.62, -1.04));
    pushMatte(box(0.03, 0.024, 2.10, sx * 0.80, 0.895, -0.22));
  }
  // 车顶出租车灯箱黑色底座与上下边框 + 挡风玻璃雨刮 + 天线
  pushMatte(box(0.56, 0.028, 0.22, 0, 1.488, 0.06));
  pushMatte(box(0.52, 0.022, 0.20, 0, 1.622, 0.06));
  pushMatte(strutBetween([0.48, 0.89, 0.80], [0.04, 0.93, 0.75], 0.008, 0.006, 6));
  pushMatte(strutBetween([-0.06, 0.89, 0.80], [-0.50, 0.93, 0.75], 0.008, 0.006, 6));
  pushMatte(strutBetween([0, 1.47, -0.78], [0, 1.68, -1.04], 0.006, 0.003, 6));

  matteEntries.push({ geo: buildTaxiDetails(), disposeSource: true });
  const bodyMatteGeo = buildMergedByMaterial(matteEntries).get('default');

  // 3) 玻璃 + 蓝牌桂B·T8266 + 车门出租徽标 + 顶灯文字 + 计价器屏 + 仪表盘（1 张图集 1 个 Mesh）
  const glassDecalEntries = [];
  const pushGD = (geo) => glassDecalEntries.push({ geo, keepUv: true, bakeVertexColor: false, disposeSource: true });

  // 前风挡玻璃
  const windshield = buildQuadGeo([-0.76, 0.89, 0.79], [0.76, 0.89, 0.79], [0.62, 1.44, 0.47], [-0.62, 1.44, 0.47]);
  remapUvToAtlasRect(windshield, ...ATLAS_RECT.cleanGlass, 1024, 1024, 8);
  pushGD(windshield);

  // 后风挡除雾玻璃
  const rearGlass = buildQuadGeo([0.76, 0.90, -1.30], [-0.76, 0.90, -1.30], [-0.62, 1.44, -0.88], [0.62, 1.44, -0.88]);
  remapUvToAtlasRect(rearGlass, ...ATLAS_RECT.rearGlass, 1024, 1024, 2);
  pushGD(rearGlass);

  // 左右前后车门侧窗
  for (const sx of [1, -1]) {
    const frontWin = buildQuadGeo(
      [sx * 0.77, 0.90, 0.75],
      [sx * 0.77, 0.90, -0.13],
      [sx * 0.635, 1.435, -0.15],
      [sx * 0.63, 1.435, 0.46]
    );
    remapUvToAtlasRect(frontWin, ...ATLAS_RECT.cleanGlass, 1024, 1024, 8);
    pushGD(frontWin);

    const rearWin = buildQuadGeo(
      [sx * 0.77, 0.90, -0.16],
      [sx * 0.77, 0.90, -1.24],
      [sx * 0.635, 1.435, -0.87],
      [sx * 0.635, 1.435, -0.17]
    );
    remapUvToAtlasRect(rearWin, ...ATLAS_RECT.cleanGlass, 1024, 1024, 8);
    pushGD(rearWin);
  }

  // 前格栅与车尾「柳州出租 · TAXI」尾标
  pushGD(makePlaneAtlasQuad(0.84, 0.16, [0, 0.63, 2.094], 0, 0, ATLAS_RECT.grille));
  pushGD(makePlaneAtlasQuad(0.76, 0.16, [0, 0.67, -2.094], Math.PI, 0, ATLAS_RECT.rearBadge));
  // 前后「桂B·T8266」蓝底白字车牌
  pushGD(makePlaneAtlasQuad(0.42, 0.135, [0, 0.33, 2.190], 0, 0, ATLAS_RECT.plateBlue));
  pushGD(makePlaneAtlasQuad(0.42, 0.135, [0, 0.35, -2.190], Math.PI, 0, ATLAS_RECT.plateBlue));
  // 左右前车门「柳州出租 · TAXI」正字徽标（+X 面 rotation.y = +PI/2，-X 面 rotation.y = -PI/2，双侧均正向不镜像！）
  pushGD(makePlaneAtlasQuad(0.56, 0.25, [0.858, 0.60, 0.28], Math.PI / 2, 0, ATLAS_RECT.doorBadge));
  pushGD(makePlaneAtlasQuad(0.56, 0.25, [-0.858, 0.60, 0.28], -Math.PI / 2, 0, ATLAS_RECT.doorBadge));
  // 车顶「TAXI · 柳州」前后字样贴片（紧贴发光灯箱前后表面）
  pushGD(makePlaneAtlasQuad(0.49, 0.11, [0, 1.555, 0.158], 0, 0, ATLAS_RECT.roofSign));
  pushGD(makePlaneAtlasQuad(0.49, 0.11, [0, 1.555, -0.038], Math.PI, 0, ATLAS_RECT.roofSign));
  // 左舵主驾（+X）仪表盘（前风挡右侧计价器改由独立动态 3D 实时打表屏 TaxiMeterLiveScreen 渲染）
  pushGD(makePlaneAtlasQuad(0.38, 0.175, [0.36, 0.85, 0.545], Math.PI, 0.12, ATLAS_RECT.dashCluster));
  const meterScreenGeo = markShared(new THREE.PlaneGeometry(0.168, 0.084));

  const glassDecalGeo = buildMergedByMaterial(glassDecalEntries).get('default');

  // 4) 全车动态灯具合批（8 通道编码在线性 color.r = ch / 8.0）
  // 0:headlight, 1:hazardAmber(6灯), 2:tailRed, 3:brakeRed, 4:reverseWhite, 5:frontFog, 6:roofSign(绿空车/红载客/灭), 7:meterLed
  const lampEntries = [];
  const pushLamp = (geo, ch) => lampEntries.push({ geo, color: [ch / 8.0, 0, 0], disposeSource: true });

  for (const sx of [1, -1]) {
    // 车头固定矩形大灯 + 外侧前转向灯 + 下杠雾灯
    pushLamp(box(0.28, 0.13, 0.03, sx * 0.56, 0.64, 2.088), 0);
    pushLamp(box(0.11, 0.13, 0.03, sx * 0.755, 0.64, 2.088), 1);
    pushLamp(box(0.14, 0.055, 0.028, sx * 0.52, 0.34, 2.186), 5);
    // 前翼子板侧转向灯
    pushLamp(box(0.018, 0.032, 0.08, sx * 0.856, 0.64, 0.90), 1);
    // 车尾组合灯（上红尾灯 / 刹车灯 / 白倒车 / 外侧琥珀转向灯）
    pushLamp(box(0.24, 0.09, 0.02, sx * 0.62, 0.72, -2.094), 2);
    pushLamp(box(0.18, 0.085, 0.02, sx * 0.54, 0.61, -2.094), 3);
    pushLamp(box(0.10, 0.085, 0.02, sx * 0.40, 0.61, -2.094), 4);
    pushLamp(box(0.12, 0.085, 0.02, sx * 0.71, 0.61, -2.094), 1);
  }
  // 车顶发光「TAXI · 柳州」灯箱核心（空车亮绿 / 载客亮红 / 熄灭）
  pushLamp(box(0.50, 0.115, 0.185, 0, 1.555, 0.06), 6);
  // 前风挡计价器状态指示牌（面向车外 +Z 可见空车/载客色）
  pushLamp(box(0.14, 0.055, 0.018, -0.14, 0.955, 0.705), 7);

  const bodyLampsGeo = buildMergedByMaterial(lampEntries).get('default');

  // 5) LOD0 左舵驾驶舱内饰（地板、中控、仪表罩、计价器机身、三踏板、排挡、内后视镜、4 张座椅）
  const interiorEntries = [];
  const pushInt = (geo, color) => interiorEntries.push({ geo, color, disposeSource: true });

  // 地板、中通道、内门板、后隔物板、内顶棚
  pushInt(box(1.48, 0.015, 2.16, 0, 0.17, -0.02), PAL.cabinDark);
  pushInt(box(0.22, 0.16, 1.78, 0, 0.25, -0.02), PAL.cabinDark);
  pushInt(box(0.04, 0.58, 1.90, 0.76, 0.55, -0.10), PAL.cabinDark);
  pushInt(box(0.04, 0.58, 1.90, -0.76, 0.55, -0.10), PAL.cabinDark);
  pushInt(box(1.42, 0.035, 0.54, 0, 0.84, -1.18), PAL.cabinDark);
  pushInt(box(1.22, 0.015, 1.42, 0, 1.425, -0.18), PAL.cabinDark);

  // 中控台（中国左舵 +X 主驾仪表罩 + 踏板 + 中控计价器支架 + 内后视镜）
  pushInt(rbox(1.48, 0.28, 0.36, 0, 0.76, 0.72, 0, 0, 0, 0.18), PAL.matteBlack);
  pushInt(box(1.48, 0.04, 0.40, 0, 0.885, 0.70, 0.05, 0, 0), PAL.matteBlack);
  pushInt(rbox(0.46, 0.16, 0.22, 0.36, 0.895, 0.62, 0, 0, 0, 0.2), PAL.matteBlack);
  pushInt(box(0.28, 0.32, 0.24, 0, 0.58, 0.64, -0.12, 0, 0), PAL.matteBlack);
  // 计价器外壳
  pushInt(box(0.17, 0.095, 0.06, -0.14, 0.945, 0.695), PAL.matteBlack);
  // 转向管柱、三踏板、排挡、内后视镜
  pushInt(cyl(0.038, 0.044, 0.28, 0.36, 0.855, 0.46, Math.PI / 2 - 0.34, 0, 0, 8), PAL.matteBlack);
  pushInt(box(0.052, 0.072, 0.018, 0.46, 0.30, 0.72, -0.42, 0, 0), PAL.matteBlack);
  pushInt(box(0.062, 0.072, 0.018, 0.36, 0.30, 0.72, -0.42, 0, 0), PAL.matteBlack);
  pushInt(box(0.044, 0.105, 0.018, 0.26, 0.29, 0.73, -0.45, 0, 0), PAL.matteBlack);
  pushInt(cyl(0.010, 0.010, 0.18, 0, 0.47, 0.30, -0.14, 0, 0, 6), PAL.matteBlack);
  pushInt(new THREE.SphereGeometry(0.026, SEGMENTS.sphereSmallW, SEGMENTS.sphereSmallH).translate(0, 0.565, 0.285), PAL.matteBlack);
  pushInt(strutBetween([0, 1.42, 0.42], [0, 1.33, 0.47], 0.008, 0.008, 6), PAL.matteBlack);
  pushInt(box(0.18, 0.048, 0.024, 0, 1.325, 0.47), PAL.matteBlack);

  // 4 张舒适轿车座椅（前排 2 张 + 后排宽敞乘客长椅）
  for (const sx of [-0.36, 0.36]) {
    pushInt(box(0.42, 0.12, 0.46, sx, 0.42, -0.02), PAL.seatBolster);
    pushInt(box(0.36, 0.10, 0.44, sx, 0.44, -0.01), PAL.seatFabric);
    pushInt(box(0.42, 0.52, 0.11, sx, 0.70, -0.26, -0.18, 0, 0), PAL.seatBolster);
    pushInt(box(0.34, 0.46, 0.09, sx, 0.70, -0.25, -0.18, 0, 0), PAL.seatFabric);
    pushInt(rbox(0.22, 0.13, 0.08, sx, 1.04, -0.32, -0.12, 0, 0, 0.28), PAL.seatBolster);
    pushInt(cyl(0.012, 0.012, 0.09, sx - 0.055, 0.96, -0.31, -0.14, 0, 0, 6), PAL.chrome);
    pushInt(cyl(0.012, 0.012, 0.09, sx + 0.055, 0.96, -0.31, -0.14, 0, 0, 6), PAL.chrome);
  }
  pushInt(box(1.30, 0.24, 0.48, 0, 0.32, -0.78), PAL.seatBolster);
  pushInt(box(1.26, 0.50, 0.12, 0, 0.69, -1.04, -0.18, 0, 0), PAL.seatBolster);
  pushInt(box(1.18, 0.09, 0.44, 0, 0.44, -0.77, -0.04, 0, 0), PAL.seatFabric);
  pushInt(box(1.16, 0.44, 0.09, 0, 0.68, -1.02, -0.18, 0, 0), PAL.seatFabric);

  const interiorGeo = buildMergedByMaterial(interiorEntries).get('default');

  // 6) 三辐左舵方向盘（LOD0）
  const steerEntries = [
    { geo: new THREE.TorusGeometry(0.165, 0.017, 7, SEGMENTS.carTire), color: PAL.matteBlack, disposeSource: true },
    { geo: box(0.145, 0.024, 0.012, 0.082, -0.014, -0.01, 0, 0, -0.18), color: PAL.hubDark, disposeSource: true },
    { geo: box(0.145, 0.024, 0.012, -0.082, -0.014, -0.01, 0, 0, 0.18), color: PAL.hubDark, disposeSource: true },
    { geo: box(0.028, 0.145, 0.012, 0, -0.085, -0.01), color: PAL.hubDark, disposeSource: true },
    { geo: cyl(0.044, 0.044, 0.024, 0, 0, -0.008, Math.PI / 2, 0, 0, 10), color: PAL.matteBlack, disposeSource: true },
  ];
  const steeringWheelGeo = buildMergedByMaterial(steerEntries).get('default');

  // 7) 共享单轮
  const wheelGeo = buildSharedTaxiWheelGeo();

  // 8) 叠加光效（本机：大灯光锥 + 双闪晕圈 + 顶灯柔光；远端：路面假光斑 + 双闪晕圈 + 顶灯柔光）
  const buildFxGeo = (isRemote) => {
    const fxEntries = [];
    const pushFx = (geo, ch) => fxEntries.push({ geo, color: [ch / 4.0, 0, 0], keepUv: true, disposeSource: true });

    if (!isRemote) {
      const beamLen = 7.6;
      for (const sx of [1, -1]) {
        const g = new THREE.ConeGeometry(1.15, beamLen, 12, 1, true);
        remapUvToAtlasRect(g, ...FX_RECT.coneBeam, 256, 256, 2);
        g.rotateX(-Math.PI / 2);
        g.translate(0, 0, beamLen * 0.5);
        g.rotateY(sx * -0.02);
        g.rotateX(0.085);
        g.translate(sx * 0.56, 0.64, 2.08);
        pushFx(g, 0);
      }
    } else {
      const g = new THREE.PlaneGeometry(3.4, 9.2);
      g.rotateX(-Math.PI / 2);
      const uv = g.attributes.uv;
      const pos = g.attributes.position;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, pos.getX(i) / 3.4 + 0.5, pos.getZ(i) / 9.2 + 0.5);
      }
      uv.needsUpdate = true;
      remapUvToAtlasRect(g, ...FX_RECT.groundBeam, 256, 256, 2);
      g.translate(0, 0.035, 2.10 + 9.2 * 0.5);
      pushFx(g, 2);
    }

    // 双闪琥珀晕圈（6 处共 10 片）
    const addHalo = (x, y, z, w, h, ry) => {
      pushFx(makePlaneAtlasQuad(w, h, [x, y, z], ry, 0, FX_RECT.amberGlow, 256, 256, 2), 1);
    };
    for (const sx of [1, -1]) {
      addHalo(sx * 0.755, 0.64, 2.12, 0.34, 0.24, 0);
      addHalo(sx * 0.82, 0.64, 2.07, 0.26, 0.20, sx * 0.65);
      addHalo(sx * 0.875, 0.64, 0.90, 0.20, 0.14, sx > 0 ? Math.PI / 2 : -Math.PI / 2);
      addHalo(sx * 0.71, 0.61, -2.125, 0.34, 0.24, Math.PI);
      addHalo(sx * 0.79, 0.61, -2.07, 0.24, 0.20, Math.PI - sx * 0.65);
    }

    // 车顶灯箱前后柔和状态晕圈（Channel 3，随空车绿/载客红实时变色）
    pushFx(makePlaneAtlasQuad(0.68, 0.26, [0, 1.56, 0.18], 0, 0, FX_RECT.roofGlow, 256, 256, 2), 3);
    pushFx(makePlaneAtlasQuad(0.68, 0.26, [0, 1.56, -0.06], Math.PI, 0, FX_RECT.roofGlow, 256, 256, 2), 3);

    return buildMergedByMaterial(fxEntries).get('default');
  };

  return {
    bodyGlossGeo,
    bodyMatteGeo,
    glassDecalGeo,
    bodyLampsGeo,
    interiorGeo,
    steeringWheelGeo,
    meterScreenGeo,
    wheelGeo,
    roadWheelGeo: distantWheel(WHEEL_R, 0.192, 0x969c9d),
    fxLocalGeo: buildFxGeo(false),
    fxRemoteGeo: buildFxGeo(true),
  };
}

function getTaxiPrototype() {
  return getOrCreateCached(PROTO_CACHE, 'liuzhou_taxi_proto_v1', buildTaxiPrototype);
}

// ---------------------------------------------------------------------------
// 4. 共享材质与多通道动态车灯/光效材质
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

  const paintGloss = enamel(makeToon({ specStrength: 0.3, specThreshold: 0.88, rimStrength: 0.22 }));
  paintGloss.name = 'TaxiPaintGlossMat';

  const matteTrim = makeToon({ specStrength: 0.05, rimStrength: 0.11 });
  matteTrim.name = 'TaxiMatteTrimMat';

  const glassDecal = new THREE.MeshBasicMaterial({
    name: 'TaxiGlassDecalMat',
    color: 0xffffff,
    map: getTaxiGlassDecalAtlas(),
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

function createTaxiLampMaterial() {
  const lampCols = [
    new THREE.Color(0x9aa4b0), // 0: headlight
    new THREE.Color(0x5a3308), // 1: hazardAmber
    new THREE.Color(0x561014), // 2: tailRed
    new THREE.Color(0x661218), // 3: brakeRed
    new THREE.Color(0x7a8088), // 4: reverseWhite
    new THREE.Color(0x626b75), // 5: frontFog
    new THREE.Color(0x2eff8a), // 6: roofSign (default vacant green)
    new THREE.Color(0x2eff8a), // 7: meterLed
  ];
  const mat = new THREE.MeshBasicMaterial({
    name: 'TaxiLampMultiMat',
    color: 0xffffff,
    vertexColors: true,
    toneMapped: false,
  });
  mat.customProgramCacheKey = () => 'liuzhou_taxi_lamp_v1';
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

function createTaxiFxMaterial() {
  const opacities = new THREE.Vector4(0, 0, 0, 0); // x:coneBeam, y:amberGlow, z:groundBeam, w:roofGlow
  const fxCols = [
    new THREE.Color(0xfff1c9), // 0: coneBeam
    new THREE.Color(0xffb424), // 1: amberGlow
    new THREE.Color(0xfff1c8), // 2: groundBeam
    new THREE.Color(0x2eff8a), // 3: roofGlow (dynamic green/red)
  ];
  const mat = new THREE.MeshBasicMaterial({
    name: 'TaxiFxAdditiveMat',
    color: 0xffffff,
    map: getTaxiFxAtlasTexture(),
    vertexColors: true,
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  mat.customProgramCacheKey = () => 'liuzhou_taxi_fx_v1';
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
// 5. 主构建函数（100% 兼容 AE86Car 接口与双签名）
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

export function createLiuzhouTaxi(materialsOrOptions, maybeOptions) {
  const { materials, options } = resolveCreateArgs(materialsOrOptions, maybeOptions);
  const isRemote = Boolean(options.isRemote);

  const proto = getTaxiPrototype();
  const matPack = getSharedMaterialPack(materials);
  const { mat: lampMultiMat, lampCols } = createTaxiLampMaterial();
  const { mat: fxAdditiveMat, opacities: fxOpacities, fxCols } = createTaxiFxMaterial();

  const mk = (geo, mat, cast = false, skipOutline = false, name = '') => {
    const m = new THREE.Mesh(geo, mat);
    if (name) m.name = name;
    m.castShadow = cast;
    m.receiveShadow = true;
    m.userData.skipAnimeOutline = Boolean(skipOutline);
    return m;
  };

  const root = new THREE.Group();
  root.name = 'LiuzhouTaxi';

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'TaxiBodyPivot';
  bodyPivot.position.set(0, SUSPENSION_PIVOT_Y, 0);
  root.add(bodyPivot);

  const body = new THREE.Group();
  body.name = 'TaxiBody';
  body.position.set(0, -SUSPENSION_PIVOT_Y, 0);
  bodyPivot.add(body);

  // 1. 静态车身壳体（仅此 2 块投射实时阴影，shadows <= 2）
  const bodyGlossMesh = mk(proto.bodyGlossGeo, matPack.paintGloss, !isRemote, false, 'TaxiBodyGloss');
  const bodyMatteMesh = mk(proto.bodyMatteGeo, matPack.matteTrim, !isRemote, false, 'TaxiBodyMatte');
  const glassDecalMesh = mk(proto.glassDecalGeo, matPack.glassDecal, false, true, 'TaxiGlassDecal');
  glassDecalMesh.renderOrder = 1;
  const bodyLampsMesh = mk(proto.bodyLampsGeo, lampMultiMat, false, true, 'TaxiBodyLamps');
  body.add(bodyGlossMesh, bodyMatteMesh, glassDecalMesh, bodyLampsMesh);

  // 2. 叠加光效（本机光锥 / 远端路面假光斑 + 双闪晕圈 + 车顶灯箱柔光）
  const fxAdditiveMesh = mk(
    isRemote ? proto.fxRemoteGeo : proto.fxLocalGeo,
    fxAdditiveMat,
    false,
    true,
    isRemote ? 'TaxiRemoteFx' : 'TaxiLocalFx'
  );
  fxAdditiveMesh.receiveShadow = false;
  fxAdditiveMesh.visible = false;
  fxAdditiveMesh.renderOrder = 2;
  fxAdditiveMesh.userData.keepWorldLayer = true;
  body.add(fxAdditiveMesh);

  // 3. 实时车头 SpotLight（仅本机车辆挂载；远端车辆严禁创建，保证 lights === 0）
  let headSpotLight = null;
  if (!isRemote) {
    headSpotLight = new THREE.SpotLight(0xfff1cf, 0, 38, 0.62, 0.68, 1.45);
    headSpotLight.name = 'TaxiHeadSpotLight';
    headSpotLight.position.set(0, 0.66, 2.08);
    headSpotLight.castShadow = false;
    headSpotLight.visible = false;
    const spotTarget = new THREE.Object3D();
    spotTarget.name = 'TaxiHeadSpotTarget';
    spotTarget.position.set(0, 0.0, 14.5);
    spotTarget.userData.keepWorldLayer = true;
    body.add(headSpotLight, spotTarget);
    headSpotLight.target = spotTarget;
  }

  // 4. LOD0 近景内饰组（内饰总成 + 可转向三辐方向盘）
  const lod0Group = new THREE.Group();
  lod0Group.name = 'TaxiLod0Interior';
  body.add(lod0Group);

  const interiorMesh = mk(proto.interiorGeo, matPack.matteTrim, false, false, 'TaxiInterior');
  lod0Group.add(interiorMesh);

  const steeringColumn = new THREE.Group();
  steeringColumn.name = 'SteeringColumn';
  steeringColumn.position.set(0.36, 0.895, 0.34);
  steeringColumn.rotation.y = Math.PI;
  steeringColumn.rotation.x = 0.34;
  lod0Group.add(steeringColumn);

  const steeringWheel = new THREE.Group();
  steeringWheel.name = 'SteeringWheel';
  const steeringWheelMesh = mk(proto.steeringWheelGeo, matPack.matteTrim, false, false, 'TaxiSteeringWheel');
  steeringWheel.add(steeringWheelMesh);
  steeringColumn.add(steeringWheel);

  // 4.5 驾驶舱 3D 实时跳表计价器（仅本地 LOD0 可见，320x160 动态 CanvasTexture + emissiveMap 自发光）
  let meterCanvas = null;
  let meterCtx = null;
  let meterTex = null;
  let meterMat = null;
  let meterMesh = null;
  let lastMeterKey = '';
  let meterState = { status: 'vacant', fare: 8.0, distanceKm: 0, surge: 1.0, fine: 0, rating: 5.0 };

  if (!isRemote) {
    meterCanvas = makeCanvas(320, 160);
    if (meterCanvas) {
      meterCtx = meterCanvas.getContext('2d');
      meterTex = new THREE.CanvasTexture(meterCanvas);
      meterTex.colorSpace = THREE.SRGBColorSpace;
      meterTex.anisotropy = 4;
    } else {
      meterTex = makeFallbackTexture('TaxiMeterLiveFallback', [12, 18, 24, 255]);
    }
    meterMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: meterTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: meterTex,
      emissiveIntensity: 0.92,
      roughness: 0.35,
      metalness: 0.05,
    });
    meterMat.name = 'TaxiMeterLiveMat';
    meterMesh = new THREE.Mesh(proto.meterScreenGeo, meterMat);
    meterMesh.name = 'TaxiMeterLiveScreen';
    meterMesh.position.set(-0.14, 0.945, 0.665);
    // 朝向 +X 主驾微偏，第一人称 V 键直视清晰可读
    meterMesh.rotation.set(0.08, Math.PI + 0.24, 0);
    meterMesh.castShadow = false;
    meterMesh.receiveShadow = false;
    meterMesh.userData.skipAnimeOutline = true;
    lod0Group.add(meterMesh);
  }

  function redrawMeterScreen() {
    if (!meterCtx || !meterTex) return;
    const g = meterCtx;
    const { status, fare, distanceKm, surge, fine, rating } = meterState;
    g.fillStyle = '#0a0f14';
    g.fillRect(0, 0, 320, 160);
    g.strokeStyle = status === 'occupied' ? '#ff7c4d' : status === 'waiting' ? '#4ec9ff' : '#2ee88a';
    g.lineWidth = 4;
    g.strokeRect(3, 3, 314, 154);

    // 顶栏
    g.fillStyle = '#131c24';
    g.fillRect(5, 5, 310, 34);
    g.fillStyle = '#9bb2c4';
    g.font = '700 18px "PingFang SC","Microsoft YaHei",sans-serif';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText('桂B 柳州计价器', 14, 22);

    // 右上状态胶囊
    const badgeText = status === 'occupied' ? '载客计费' : status === 'waiting' ? '接驾中' : '空车';
    const badgeBg = status === 'occupied' ? '#c93b2b' : status === 'waiting' ? '#1c6d99' : '#168a57';
    g.fillStyle = badgeBg;
    g.fillRect(216, 8, 94, 26);
    g.fillStyle = '#ffffff';
    g.font = '800 16px "PingFang SC","Microsoft YaHei",sans-serif';
    g.textAlign = 'center';
    g.fillText(badgeText, 263, 22);

    if (status === 'occupied') {
      // 主跳表金额（暖红/琥珀高亮）
      g.fillStyle = '#ffbf47';
      g.font = '900 50px "Courier New",monospace';
      g.textAlign = 'left';
      g.fillText(`¥ ${fare.toFixed(2)}`, 16, 82);

      // 右侧雨天溢价或修车扣款红标
      g.textAlign = 'right';
      if (fine > 0) {
        g.fillStyle = '#ff4444';
        g.font = '800 20px "PingFang SC","Microsoft YaHei",sans-serif';
        g.fillText(`修车 -¥${Math.round(fine)}`, 306, 76);
      } else if (surge > 1.05) {
        g.fillStyle = '#4ad6ff';
        g.font = '800 20px "PingFang SC","Microsoft YaHei",sans-serif';
        g.fillText(`雨 ${surge.toFixed(1)}×`, 306, 76);
      }

      // 底部公里数 + 星级
      g.fillStyle = '#d9e6f0';
      g.font = '700 22px "Courier New",monospace';
      g.textAlign = 'left';
      g.fillText(`${distanceKm.toFixed(1)} km`, 16, 134);
      g.fillStyle = '#ffd65c';
      g.font = '700 20px "PingFang SC","Microsoft YaHei",sans-serif';
      g.textAlign = 'right';
      g.fillText(`评分 ${rating.toFixed(1)}`, 306, 134);
    } else if (status === 'waiting') {
      g.fillStyle = '#6fe0ff';
      g.font = '900 42px "PingFang SC","Microsoft YaHei",sans-serif';
      g.textAlign = 'center';
      g.fillText('前往接驾', 160, 82);
      g.fillStyle = '#cbe4f2';
      g.font = '700 22px "PingFang SC","Microsoft YaHei",sans-serif';
      g.fillText(`起步 ¥${fare.toFixed(2)}`, 160, 132);
    } else {
      // 空车：清翠绿
      g.fillStyle = '#36f598';
      g.font = '900 44px "PingFang SC","Microsoft YaHei",sans-serif';
      g.textAlign = 'center';
      g.fillText('空 车', 160, 80);
      g.fillStyle = '#b8f7d6';
      g.font = '800 24px "Courier New","PingFang SC",monospace';
      g.fillText(`起步 ¥${fare.toFixed(2)}`, 160, 132);
    }
    meterTex.needsUpdate = true;
  }

  function setMeterData(data = {}) {
    const status = data?.status === 'occupied' || data?.status === 'waiting' ? data.status : 'vacant';
    const fare = Number.isFinite(Number(data?.fare)) ? Math.max(0, Number(data.fare)) : 8.0;
    const distanceKm = Number.isFinite(Number(data?.distanceKm)) ? Math.max(0, Number(data.distanceKm)) : 0;
    const surge = Number.isFinite(Number(data?.surge)) ? Math.max(1.0, Number(data.surge)) : 1.0;
    const fine = Number.isFinite(Number(data?.fine)) ? Math.max(0, Number(data.fine)) : 0;
    const rating = Number.isFinite(Number(data?.rating)) ? THREE.MathUtils.clamp(Number(data.rating), 1.0, 5.0) : 5.0;
    const key = `${status}|${fare.toFixed(2)}|${distanceKm.toFixed(2)}|${surge.toFixed(2)}|${Math.round(fine)}|${rating.toFixed(1)}`;
    if (key === lastMeterKey) return;
    lastMeterKey = key;
    meterState = { status, fare, distanceKm, surge, fine, rating };
    redrawMeterScreen();
  }
  setMeterData(meterState);
  root.userData.setMeterData = setMeterData;

  // 向后兼容的轻量子节点（无跳灯但保留空 Group 兼容 AE86 调用方）
  const popupPivot = new THREE.Group();
  const tachNeedle = new THREE.Group();
  const speedoNeedle = new THREE.Group();
  const handbrake = new THREE.Group();
  const waterCup = new THREE.Group();

  // 5. 4 个精确中国左舵（LHD）座位挂点 seats[0..3]
  const makeSeatMount = (name, x, y, z) => {
    const m = new THREE.Group();
    m.name = name;
    m.position.set(x, y, z);
    body.add(m);
    return m;
  };
  const seatMount0 = makeSeatMount('SeatMountDriver', 0.36, 0.19, -0.04);
  const seatMount1 = makeSeatMount('SeatMountPassenger', -0.36, 0.19, -0.04);
  const seatMount2 = makeSeatMount('SeatMountRearL', 0.35, 0.18, -0.78);
  const seatMount3 = makeSeatMount('SeatMountRearR', -0.35, 0.18, -0.78);

  const seats = [
    { id: 0, name: '驾驶位', role: 'driver', mount: seatMount0, eyeOffset: new THREE.Vector3(0, 0.96, 0.06), exitSide: 1 },
    { id: 1, name: '副驾驶', role: 'passenger', mount: seatMount1, eyeOffset: new THREE.Vector3(0, 0.96, 0.06), exitSide: -1 },
    { id: 2, name: '后排左座', role: 'passenger', mount: seatMount2, eyeOffset: new THREE.Vector3(0, 0.95, 0.05), exitSide: 1 },
    { id: 3, name: '后排右座', role: 'passenger', mount: seatMount3, eyeOffset: new THREE.Vector3(0, 0.95, 0.05), exitSide: -1 },
  ];

  // 6. 4 只共享车轮（右轮 Y 旋 π 零负缩放）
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

  // 7. 车底柔和假影贴片（LOD0 隐藏，LOD1 接管阴影）
  const blobShadow = createBlobShadow(1.06, 2.34, 0.44, { y: 0.022, sharedMaterial: true, renderOrder: 1 });
  blobShadow.visible = false;
  blobShadow.userData.keepWorldLayer = true;
  root.add(blobShadow);

  const hazardGlowProxy = {
    visible: false,
    material: { opacity: 0 },
    userData: { keepWorldLayer: true },
  };

  // =========================================================================
  // 8. 状态控制、车顶双态灯箱、LOD 切换与动画驱动
  // =========================================================================
  const HAZARD_PERIOD = 0.74;
  const HAZARD_ON_DUR = 0.38;

  let currentLod = 0;
  let headlightsOn = false;
  let hazardsOn = false;
  let hazardPhase = 0;
  let hazardBlinkActive = false;
  let engineRunning = false;
  let braking = false;
  let reversing = false;
  let roofStatus = 'vacant'; // 'vacant' | 'occupied' | 'off'
  let popupProgress = 0;
  let wheelRoll = 0;
  let smoothSteer = 0;
  let smoothRoll = 0;
  let smoothPitch = 0;
  let lastSpeed = 0;
  let waveT = 0;

  const COL = {
    headOff: new THREE.Color(0x9aa4b0),
    headOn: new THREE.Color(0xfff6d8),
    fogOff: new THREE.Color(0x626b75),
    fogOn: new THREE.Color(0xffe9b0),
    amberOff: new THREE.Color(0x5a3308),
    amberOn: new THREE.Color(0xffb420),
    tailOff: new THREE.Color(0x561014),
    tailOn: new THREE.Color(0xd92626),
    brakeOff: new THREE.Color(0x661218),
    brakeTailOn: new THREE.Color(0xd42222),
    brakeActive: new THREE.Color(0xff382e),
    revOff: new THREE.Color(0x7a8088),
    revOn: new THREE.Color(0xf8fbff),
    roofVacant: new THREE.Color(0x2eff8a),
    roofOccupied: new THREE.Color(0xff3b30),
    roofOff: new THREE.Color(0x2d363a),
  };

  function setLod(level) {
    const next = level >= 2 ? 2 : level >= 1 ? 1 : 0;
    currentLod = next;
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
      if (headSpotLight) headSpotLight.visible = false;
    } else {
      root.visible = false;
      lod0Group.visible = false;
      interiorMesh.visible = false;
      steeringWheelMesh.visible = false;
      blobShadow.visible = false;
      if (headSpotLight) headSpotLight.visible = false;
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
  function setRoofStatus(status) {
    if (status === 'vacant' || status === 'occupied' || status === 'off') {
      roofStatus = status;
      applyVisualLights(0);
    }
  }
  function getRoofStatus() {
    return roofStatus;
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
    return headlightsOn ? 1 : popupProgress;
  }
  function setBraking(on) {
    braking = !!on;
  }
  function setReversing(on) {
    reversing = !!on;
  }

  function applyVisualLights(nightK) {
    const hazLit = hazardsOn && hazardBlinkActive;
    lampCols[0].copy(headlightsOn ? COL.headOn : COL.headOff);
    lampCols[1].copy(hazLit ? COL.amberOn : COL.amberOff);
    lampCols[2].copy(headlightsOn ? COL.tailOn : COL.tailOff);
    if (braking) lampCols[3].copy(COL.brakeActive);
    else if (headlightsOn) lampCols[3].copy(COL.brakeTailOn);
    else lampCols[3].copy(COL.brakeOff);
    lampCols[4].copy(reversing ? COL.revOn : COL.revOff);
    lampCols[5].copy(headlightsOn ? COL.fogOn : COL.fogOff);

    // 车顶「TAXI · 柳州」双态灯箱 + 前风挡计价器状态灯
    const roofCol =
      roofStatus === 'occupied'
        ? COL.roofOccupied
        : roofStatus === 'off'
          ? COL.roofOff
          : COL.roofVacant;
    lampCols[6].copy(roofCol);
    lampCols[7].copy(roofCol);
    fxCols[3].copy(roofCol);

    const coneOp = !isRemote && headlightsOn ? THREE.MathUtils.lerp(0.07, 0.20, nightK) : 0;
    const amberOp = hazLit ? THREE.MathUtils.lerp(0.76, 0.96, nightK) : 0;
    const groundOp = isRemote && headlightsOn ? THREE.MathUtils.lerp(0.08, 0.34, nightK) : 0;
    const roofOp = roofStatus !== 'off' ? THREE.MathUtils.lerp(0.14, 0.42, nightK) : 0;

    hazardGlowProxy.visible = hazLit;
    hazardGlowProxy.material.opacity = amberOp;
    fxOpacities.set(coneOp, amberOp, groundOp, roofOp);
    fxAdditiveMesh.visible = coneOp > 0.002 || amberOp > 0.002 || groundOp > 0.002 || roofOp > 0.002;

    if (headSpotLight) {
      const spotIntensity = currentLod === 0 && headlightsOn ? THREE.MathUtils.lerp(1.5, 5.8, nightK) : 0;
      const spotActive = spotIntensity > 0.01;
      headSpotLight.visible = spotActive;
      headSpotLight.intensity = spotActive ? spotIntensity : 0;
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
    if (typeof state.roofStatus === 'string') setRoofStatus(state.roofStatus);
    if (state.meterData && typeof state.meterData === 'object') setMeterData(state.meterData);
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
    const ackLeft = smoothSteer > 0 ? smoothSteer * 1.06 : smoothSteer * 0.94;
    const ackRight = smoothSteer < 0 ? smoothSteer * 1.06 : smoothSteer * 0.94;
    frontLeftPivot.rotation.y = ackLeft;
    frontRightPivot.rotation.y = ackRight;
    if (currentLod === 0) {
      steeringWheel.rotation.z = smoothSteer * 2.8;
    }

    const speed = Number.isFinite(state.speed) ? state.speed : 0;
    wheelRoll += (speed * h) / WHEEL_R;
    frontLeftWheel.rotation.x = wheelRoll;
    frontRightWheel.rotation.x = wheelRoll;
    rearLeftWheel.rotation.x = wheelRoll;
    rearRightWheel.rotation.x = wheelRoll;

    const accel = h > 1e-4 ? THREE.MathUtils.clamp((speed - lastSpeed) / h, -14, 14) : 0;
    lastSpeed = speed;
    const targetRoll = Number.isFinite(state.roll)
      ? state.roll
      : THREE.MathUtils.clamp(smoothSteer * speed * 0.010, -0.07, 0.07);
    const targetPitch = Number.isFinite(state.pitch)
      ? state.pitch
      : THREE.MathUtils.clamp(-accel * 0.004 + (braking && Math.abs(speed) > 0.5 ? 0.02 : 0), -0.04, 0.045);
    smoothRoll += (targetRoll - smoothRoll) * Math.min(1, h * 9);
    smoothPitch += (targetPitch - smoothPitch) * Math.min(1, h * 9);
    bodyPivot.rotation.z = smoothRoll;
    bodyPivot.rotation.x = smoothPitch;
    if (currentLod === 0 && engineRunning) {
      const idleScale = THREE.MathUtils.clamp(1 - Math.abs(speed) * 0.15, 0.25, 1);
      const idleJitter = (Math.sin(waveT * 50) * 0.65 + Math.sin(waveT * 80) * 0.35) * 0.0007 * idleScale;
      body.position.y = -SUSPENSION_PIVOT_Y + idleJitter;
    } else {
      body.position.y = -SUSPENSION_PIVOT_Y;
    }

    const nightK = Number.isFinite(state.nightFactor)
      ? THREE.MathUtils.clamp(state.nightFactor, 0, 1)
      : state.isNight
        ? 1
        : 0;
    applyVisualLights(nightK);
  }

  function dispose() {
    if (meterTex) meterTex.dispose();
    if (meterMat) meterMat.dispose();
    return safeDisposeInstance(root, { removeFromParent: true });
  }

  return {
    group: root,
    lod0Group,
    blobShadow,
    DIMS: TAXI_DIMS,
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
      headLens: { color: lampCols[0] },
      frontAmber: { color: lampCols[1] },
      hazardAmber: { color: lampCols[1] },
      tailRed: { color: lampCols[2] },
      brakeRed: { color: lampCols[3] },
      reverseWhite: { color: lampCols[4] },
      frontFog: { color: lampCols[5] },
      roofSign: { color: lampCols[6] },
      meterLed: { color: lampCols[7] },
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
    setRoofStatus,
    getRoofStatus,
    setMeterData,
    setEngineRunning,
    getEngineRunning,
    setPopupProgress,
    getPopupProgress,
    setLod,
    setLOD: setLod,
    getLod,
    update,
    dispose,
  };
}

import * as THREE from 'three';
import { Relief } from '../../player/VehicleDetails.js';
import { enamel } from '../../player/VehicleFinish.js';
import { createAnimeToonMaterial } from '../../engine/ClayToonMaterials.js';
import {
  getOrCreateCached,
  mergeWithVertexColors,
  measureAsset,
} from '../../player/ProceduralAssetUtils.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';
import { WENCHANG_RAMP_ZONES } from '../layers/WenchangUnderpass.js';

function isInsideWenchangRamp(x, z, pad = 2.0) {
  for (let i = 0; i < WENCHANG_RAMP_ZONES.length; i++) {
    const zBox = WENCHANG_RAMP_ZONES[i];
    if (x >= zBox.minX - pad && x <= zBox.maxX + pad && z >= zBox.minZ - pad && z <= zBox.maxZ + pad) {
      return true;
    }
  }
  return false;
}

/**
 * 柳州真实街景微细节道具系统（LiuzhouStreetRealismProps）
 * （src/map/street/LiuzhouStreetRealismProps.js）
 *
 * 为 Route 1 半写实阳光南国城市 LookDev 注入高频真实市政与烟火气细节（仅 8 个可见 Mesh，0 动态光源）：
 * 1. **路缘铸铁雨水箅子（Stormwater Grates）与沥青圆形铸铁井盖（Circular Manholes）**：
 *    - 3D 倒角铸铁边框 + 暗底集水井凹槽 + 6 道凸起铸铁格栅肋条，严格贴合路面 `+0.015m`；
 *    - 圆形铸铁井盖带外圈井座、同心防滑纹环与十字筋条，沿 7 大主干道（屏山大道、荣军路、广场路、文昌路、白沙路、跃进路、飞鹅路）
 *      精准贴齐实测升级后路幅与外缘路牙，彻底打破大片平滑沥青的单调感！
 * 2. **柳州街头实景电动车/电瓶车停放阵列（Parked E-Bike / Scooter Rows）**：
 *    - 双 InstancedMesh（共 2 Draw Calls）：精细 3D 车架/双轮/斜前叉/车把后视镜/菜篮/坐垫/尾箱架/柳州绿牌「桂B」底盘（`obstacle=true, isThinBarrier=true`）
 *      + 独立可逐车变色烤漆车壳（哑光炭黑、珍珠白、薄荷绿、珊瑚红、藏青蓝、暖米白、雾霾蓝），带 ±4° 自然停放微偏角；
 *    - 严格退距人行道/商圈广坪 `>= 2.6m`（严避机动车道、非机动车道、斑马线、建筑、乔木与碰撞测试路径），
 *      覆盖屏山大道/大润发小桃源、步步高/人民广场、保利商业广场/白沙路、南方花鸟市场、城中万达广场与谷埠街！
 * 3. **安全黄盲道导向铺装带（Tactile Yellow Curbside Guide Strips）**：
 *    - 哑光暖黄防滑凸纹石砖条（`obstacle=false`，严格贴合抬升人行道面 `+0.015m`），随道路高程起伏并在交叉口自动断口，0 穿插沥青。
 * 4. **精细交叉口悬臂交通信号灯杆与 LED 倒计时灯头（Signal Mast Arms + LED Countdown Heads）**：
 *    - 落地镀锌钢立柱与路边信号机箱（`obstacle=true, isThinBarrier=true`，严格置于人行道转角路牙外 `>= 1.4m`）；
 *    - 高空 `7.2m` 悬臂横杆、双遮阳帽信号灯箱、倒计时灯箱与电子警察抓拍微件（`y >= 5.1m, obstacle=false`）；
 *    - 高清 512×256 自发光 LED 红黄绿箭头与亮绿数字「26」倒计时面板（0 动态光源，支持昼夜亮度与白膜自动同步）。
 */

const PROTO_CACHE = new Map();
const MAT_CACHE = new Map();
const TEX_CACHE = new Map();

const PLINTH_MIN_X = -3180;
const PLINTH_MAX_X = 4180;
const PLINTH_MIN_Z = -3980;
const PLINTH_MAX_Z = 1985;

// ---------------------------------------------------------------------------
// 1. 地形与路面高程采样辅助工具
// ---------------------------------------------------------------------------

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function sampleGroundY(mapCtx, x, z, fallback = -2.2) {
  if (mapCtx) {
    if (typeof mapCtx.sampleHeight === 'function') {
      const y = mapCtx.sampleHeight(x, z);
      if (Number.isFinite(y)) return y;
    }
    if (typeof mapCtx.getTerrainHeight === 'function') {
      const y = mapCtx.getTerrainHeight(x, z);
      if (Number.isFinite(y)) return y;
    }
  }
  return fallback;
}

function sampleRoadSurfaceY(mapCtx, x, z, deckLift = 0.184) {
  if (mapCtx && typeof mapCtx.sampleRoadSurfaceY === 'function') {
    const y = mapCtx.sampleRoadSurfaceY(x, z);
    if (Number.isFinite(y)) return y;
  }
  return sampleGroundY(mapCtx, x, z, -2.2) + deckLift;
}

function isInPlinthSafe(x, z) {
  return x >= PLINTH_MIN_X && x <= PLINTH_MAX_X && z >= PLINTH_MIN_Z && z <= PLINTH_MAX_Z;
}

// ---------------------------------------------------------------------------
// 2. 高精 3D 原型几何（雨水箅子、铸铁井盖、精细电动车底盘+烤漆壳、信号灯组件）
// ---------------------------------------------------------------------------

function pushBox(list, unitBox, cx, cy, cz, sx, sy, sz, color, rotX = 0, rotY = 0, rotZ = 0) {
  list.push({
    geo: unitBox,
    pos: [cx, cy, cz],
    rot: [rotX, rotY, rotZ, 'YXZ'],
    scale: [sx, sy, sz],
    color,
  });
}

function pushCyl(list, unitCyl, cx, cy, cz, rx, h, rz, color, rotX = 0, rotY = 0, rotZ = 0) {
  list.push({
    geo: unitCyl,
    pos: [cx, cy, cz],
    rot: [rotX, rotY, rotZ, 'YXZ'],
    scale: [rx * 2, h, rz * 2],
    color,
  });
}

function createBeveledGrateGeo() {
  // 5-face beveled cast-iron grate prism (0.74×0.44m base -> 0.70×0.40m top, h=0.022m, no unseen bottom face: 10 tris exact!)
  const bx = 0.37, bz = 0.22;
  const tx = 0.35, tz = 0.20;
  const h = 0.022;
  const pos = [];
  const uv = [];
  const pushTri = (a, b, c, ua, ub, uc) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uv.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  };
  // Top face (+Y normal, full 0..1 UV onto crisp 128×64 slotted cast-iron grate canvas)
  const tNW = [-tx, h, -tz], tSW = [-tx, h, tz], tSE = [tx, h, tz], tNE = [tx, h, -tz];
  pushTri(tNW, tSW, tSE, [0, 1], [0, 0], [1, 0]);
  pushTri(tNW, tSE, tNE, [0, 1], [1, 0], [1, 1]);
  // 4 slanted outer cast-iron bevel skirts (mapped to dark iron border texel)
  const bNW = [-bx, 0, -bz], bSW = [-bx, 0, bz], bSE = [bx, 0, bz], bNE = [bx, 0, -bz];
  const u0 = [0.02, 0.02], u1 = [0.05, 0.02], u2 = [0.05, 0.05], u3 = [0.02, 0.05];
  // +Z south bevel
  pushTri(bSW, bSE, tSE, u0, u1, u2);
  pushTri(bSW, tSE, tSW, u0, u2, u3);
  // -Z north bevel
  pushTri(bNE, bNW, tNW, u0, u1, u2);
  pushTri(bNE, tNW, tNE, u0, u2, u3);
  // +X east bevel
  pushTri(bSE, bNE, tNE, u0, u1, u2);
  pushTri(bSE, tNE, tSE, u0, u2, u3);
  // -X west bevel
  pushTri(bNW, bSW, tSW, u0, u1, u2);
  pushTri(bNW, tSW, tNW, u0, u2, u3);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

function createBeveledManholeGeo() {
  // 12-sided beveled cast-iron manhole disc (rb=0.43m base -> rt=0.395m top, h=0.022m, no unseen bottom face: 10+24=34 tris!)
  const SEG = 12;
  const rb = 0.43;
  const rt = 0.395;
  const h = 0.022;
  const pos = [];
  const uv = [];
  const topPts = [];
  const topUVs = [];
  const botPts = [];
  const botUVs = [];
  for (let i = 0; i < SEG; i++) {
    const a = (i / SEG) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    topPts.push([ca * rt, h, sa * rt]);
    topUVs.push([0.5 + 0.465 * ca, 0.5 - 0.465 * sa]);
    botPts.push([ca * rb, 0, sa * rb]);
    botUVs.push([0.5 + 0.495 * ca, 0.5 - 0.495 * sa]);
  }
  const pushTri = (a, b, c, ua, ub, uc) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uv.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  };
  // Convex 12-gon top cap (10 tris, strict +Y normal)
  for (let i = 1; i < SEG - 1; i++) {
    pushTri(topPts[0], topPts[i + 1], topPts[i], topUVs[0], topUVs[i + 1], topUVs[i]);
  }
  // 12-sided beveled rim skirt (24 tris, outward & up normal)
  for (let i = 0; i < SEG; i++) {
    const j = (i + 1) % SEG;
    pushTri(botPts[i], topPts[i], botPts[j], botUVs[i], topUVs[i], botUVs[j]);
    pushTri(topPts[i], topPts[j], botPts[j], topUVs[i], topUVs[j], botUVs[j]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

function getSharedPrototypes() {
  return getOrCreateCached(PROTO_CACHE, 'liuzhouStreetRealismProtos_v2', () => {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const unitCyl6 = new THREE.CylinderGeometry(0.5, 0.5, 1, 6, 1, false);

    // -----------------------------------------------------------------------
    // A. 路缘铸铁雨水箅子原型（低面数倒角棱台 + 128×64 精细格栅贴图，10 tris/座！）
    // -----------------------------------------------------------------------
    const grateGeo = createBeveledGrateGeo();

    // -----------------------------------------------------------------------
    // B. 圆形铸铁检查井盖原型（12 边倒角铸铁圆盘 + 128×128 市政浮雕贴图，34 tris/座！）
    // -----------------------------------------------------------------------
    const manholeGeo = createBeveledManholeGeo();

    // -----------------------------------------------------------------------
    // C. 柳州真实电动车原型（本地 +Z 为车头朝向，+Y 向上，底面轮胎接地 y=0！）
    // Shared chassis and painted panels. Keep both original instance
    // batches, including the thin barrier and per-scooter paint colour.
    const chassisParts = [];
    const trim = new Relief();
    const tire = 0x1b1e23,
      rim = 0xaeb9bf,
      frame = 0x2c323b,
      seat = 0x303440;
    const basket = 0x3b424c,
      chrome = 0xc0c8d0;
    for (const z of [0.58, -0.54]) {
      const tyre = new THREE.CylinderGeometry(0.22, 0.22, 0.102, 8);
      tyre.rotateZ(Math.PI * 0.5);
      chassisParts.push({ geo: tyre, pos: [0, 0.22, z], color: tire, disposeSource: true });
      for (const s of [-1, 1]) {
        const ring = (i, r, x) => [
          s * x,
          0.22 + Math.cos((i * Math.PI) / 4) * r,
          z + Math.sin((i * Math.PI) / 4) * r,
        ];
        const edge = Array.from({ length: 8 }, (_, i) => ring(i, 0.147, 0.055));
        trim.face(edge, rim, s);
        for (let i = 0; i < 8; i += 2) {
          trim.face([ring(i, 0.116, 0.057), ring(i + 1, 0.116, 0.057), ring(i + 0.5, 0.038, 0.057)], frame, s);
        }
      }
    }
    pushBox(chassisParts, unitBox, 0, 0.27, 0.02, 0.36, 0.07, 0.54, frame);
    pushBox(chassisParts, unitBox, 0, 0.99, 0.39, 0.62, 0.045, 0.045, tire);
    // Steering neck and step-through down tube connect the front fairing to the deck.
    pushBox(chassisParts, unitBox, 0, 0.906, 0.386, 0.083, 0.135, 0.083, frame);
    pushBox(chassisParts, unitBox, 0, 0.356, 0.327, 0.122, 0.091, 0.302, frame, -0.774);
    pushBox(chassisParts, unitBox, 0, 0.76, -0.28, 0.29, 0.11, 0.56, seat, -0.05);
    pushBox(chassisParts, unitBox, 0, 0.79, -0.66, 0.24, 0.04, 0.22, chrome);
    for (const s of [-1, 1]) {
      const p = (x, y, z) => [s * x, y, z];
      // Dual chrome fork legs, actual mirror stalks, rear swingarm.
      trim.strip([p(0.083, 0.213, 0.566), p(0.083, 0.647, 0.446)], [0, 0, 0.034], chrome, s);
      trim.strip([p(0.083, 0.213, 0.566), p(0.083, 0.647, 0.446)], [-s * 0.033, 0, 0], rim, 3);
      trim.strip([p(0.086, 0.211, -0.562), p(0.086, 0.263, -0.225)], [0, 0.053, 0], frame, s);
      trim.strip([p(0.171, 0.993, 0.405), p(0.23, 1.132, 0.4)], [s * 0.021, 0, 0], chrome, 3);
      trim.strip([p(0.171, 0.993, 0.401), p(0.23, 1.132, 0.396)], [s * 0.021, 0, 0], chrome, -3);
      trim.bezel(s * 0.23, 1.13, 0.415, 0.095, 0.065, 0.018, frame);
      trim.bezel(s * 0.23, 1.13, 0.387, 0.095, 0.065, 0.018, 0x93aab9, -1);
      trim.strip([p(0.175, 0.491, -0.658), p(0.175, 0.55, -0.224)], [0, 0.023, 0], chrome, s);
      trim.strip([p(0.076, 0.702, -0.647), p(0.076, 0.423, -0.763)], [0, 0, -0.04], frame, s);
      // Triangular rack brace. Tie the carrier into the frame behind the saddle.
      trim.strip([p(0.105, 0.665, -0.676), p(0.105, 0.781, -0.746), p(0.105, 0.737, -0.49)], [0, 0.021, 0], frame, s);
      trim.strip([p(0.104, 0.665, -0.676), p(0.104, 0.781, -0.746)], [-s * 0.022, 0, 0], frame, -3);
      // Basket front is visible through the wire sides from behind.
      for (const y of [0.71, 0.796, 0.877]) {
        const mount = 0.464 - 0.22 * (y - 0.71);
        trim.strip([p(0.151, y, mount), p(0.151, y, 0.754)], [0, 0.018, 0], basket, s);
        for (const side of [3, -3]) {
          trim.strip([p(0, y, 0.754), p(0.151, y, 0.754)], [0, 0.018, 0], basket, side);
        }
      }
      for (const z of [0.525, 0.737]) {
        trim.strip([p(0.151, 0.711, z), p(0.151, 0.894, z)], [0, 0, 0.017], frame, s);
      }
      for (const side of [3, -3]) {
        trim.strip([p(0.134, 0.712, 0.754), p(0.134, 0.892, 0.754)], [s * 0.017, 0, 0], frame, side);
        trim.strip([p(0.051, 0.712, 0.754), p(0.051, 0.892, 0.754)], [s * 0.013, 0, 0], basket, side);
      }
    }
    trim.strip(
      [
        [-0.151, 0.709, 0.46],
        [0.151, 0.709, 0.46],
      ],
      [0, 0, 0.294],
      frame,
      2,
    );
    trim.bezel(0, 0.957, 0.521, 0.209, 0.1, 0.029, frame);
    trim.bezel(0, 0.961, 0.524, 0.158, 0.064, 0.021, 0xfdf9e4);
    trim.bezel(0, 0.666, -0.742, 0.212, 0.078, 0.02, frame, -1);
    trim.bezel(0, 0.668, -0.746, 0.164, 0.049, 0.014, 0xec3231, -1);
    trim.bezel(0, 0.46, -0.779, 0.151, 0.101, 0.008, 0x26a862, -1);
    trim.strip(
      [
        [-0.057, 0.438, -0.782],
        [0.057, 0.438, -0.782],
      ],
      [0, 0.013, 0],
      0xebffe9,
      -3,
    );
    chassisParts.push({ geo: trim.geometry(), disposeSource: true });
    const ebikeChassisGeo = mergeWithVertexColors(chassisParts);

    // 独立烤漆车身外壳（4 组流线型烤漆块 48 tris，配合 InstancedMesh.setColorAt 逐车渲染 7 种车漆色！）
    const bodyParts = [];
    const WHITE = 0xffffff;
    pushBox(bodyParts, unitBox, 0, 0.62, 0.44, 0.36, 0.56, 0.16, WHITE, -0.22, 0, 0);
    pushBox(bodyParts, unitBox, 0, 0.96, 0.43, 0.26, 0.14, 0.16, WHITE, -0.15, 0, 0);
    pushBox(bodyParts, unitBox, 0, 0.42, 0.59, 0.15, 0.05, 0.28, WHITE, 0.28, 0, 0);
    pushBox(bodyParts, unitBox, 0, 0.55, -0.35, 0.34, 0.349, 0.74, WHITE, 0.08, 0, 0);
    const ebikeBodyGeo = mergeWithVertexColors(bodyParts);

    return {
      unitBox,
      unitCyl6,
      grateGeo,
      manholeGeo,
      ebikeChassisGeo,
      ebikeBodyGeo,
    };
  });
}

// ---------------------------------------------------------------------------
// 3. 512×256 高清 LED 信号灯头与绿字倒计时贴图（0 动态光源！）
// ---------------------------------------------------------------------------

function makeFallbackTex(r, g, b, a = 255) {
  const tex = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const SIGNAL_UV = Object.freeze({
  // 左半 0..256: 3 灯横向红黄绿信号灯头（当前亮绿通行箭头 + 微弱红黄灯罩）
  triHeadGreen: { u0: 0 / 512, u1: 256 / 512, v0: 0.5, v1: 1.0 },
  // 右半 256..512: 3 灯横向红灯停信号灯头
  triHeadRed:   { u0: 256 / 512, u1: 512 / 512, v0: 0.5, v1: 1.0 },
  // 左下 0..256: 亮绿 LED 倒计时数字「26」
  countdown26:  { u0: 0 / 512, u1: 256 / 512, v0: 0.0, v1: 0.5 },
  // 右下 256..512: 亮红 LED 倒计时数字「18」
  countdown18:  { u0: 256 / 512, u1: 512 / 512, v0: 0.0, v1: 0.5 },
});

function getSignalLedTexture() {
  return getOrCreateCached(TEX_CACHE, 'liuzhouSignalLedAtlas_v1', () => {
    const surf = createScaledCanvas2D(512, 256);
    if (!surf) return makeFallbackTex(24, 210, 96);
    const { canvas, ctx } = surf;

    ctx.fillStyle = '#0e1116';
    ctx.fillRect(0, 0, 512, 256);

    const drawLens = (cx, cy, r, fill, glow) => {
      ctx.save();
      if (glow) {
        const g = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.35);
        g.addColorStop(0, glow);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.35, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = '#252a32';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();
    };

    // 1) 上左 (0..256, 0..128): 绿灯亮（红暗 / 黄暗 / 绿亮）
    ctx.fillStyle = '#14181f';
    ctx.fillRect(6, 6, 244, 116);
    drawLens(54,  64, 30, '#3a1414', null);
    drawLens(128, 64, 30, '#3a2d10', null);
    drawLens(202, 64, 30, '#22e56b', 'rgba(34, 240, 110, 0.65)');
    // 绿灯中心明亮白色向前箭头
    ctx.fillStyle = '#eafff0';
    ctx.beginPath();
    ctx.moveTo(202, 44);
    ctx.lineTo(218, 64);
    ctx.lineTo(208, 64);
    ctx.lineTo(208, 82);
    ctx.lineTo(196, 82);
    ctx.lineTo(196, 64);
    ctx.lineTo(186, 64);
    ctx.closePath();
    ctx.fill();

    // 2) 上右 (256..512, 0..128): 红灯亮（红亮 / 黄暗 / 绿暗）
    ctx.fillStyle = '#14181f';
    ctx.fillRect(262, 6, 244, 116);
    drawLens(310, 64, 30, '#ff2c24', 'rgba(255, 50, 40, 0.72)');
    drawLens(384, 64, 30, '#3a2d10', null);
    drawLens(458, 64, 30, '#123822', null);

    // 3) 下左 (0..256, 128..256): 亮绿 LED 倒计时「26」
    ctx.fillStyle = '#11151b';
    ctx.fillRect(10, 136, 236, 110);
    ctx.strokeStyle = '#2d3440';
    ctx.lineWidth = 4;
    ctx.strokeRect(12, 138, 232, 106);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#28f078';
    ctx.font = '900 92px "Courier New", "Menlo", monospace';
    ctx.fillText('26', 128, 194, 200);

    // 4) 下右 (256..512, 128..256): 亮红 LED 倒计时「18」
    ctx.fillStyle = '#11151b';
    ctx.fillRect(266, 136, 236, 110);
    ctx.strokeStyle = '#2d3440';
    ctx.lineWidth = 4;
    ctx.strokeRect(268, 138, 232, 106);
    ctx.fillStyle = '#ff3b30';
    ctx.font = '900 92px "Courier New", "Menlo", monospace';
    ctx.fillText('18', 384, 194, 200);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}

function getStormGrateTexture() {
  return getOrCreateCached(TEX_CACHE, 'liuzhouStormGrateTex_v2', () => {
    const surf = createScaledCanvas2D(128, 64);
    if (!surf) return makeFallbackTex(46, 52, 60);
    const { canvas, ctx } = surf;

    // 外圈铸铁边框（带暗边与浅金属倒角高光）
    ctx.fillStyle = '#252b33';
    ctx.fillRect(0, 0, 128, 64);
    ctx.strokeStyle = '#48525e';
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, 124, 60);

    // 内部深暗集水井凹槽
    ctx.fillStyle = '#0c1015';
    ctx.fillRect(9, 8, 110, 48);

    // 四角紧固螺栓圆点
    ctx.fillStyle = '#535e6c';
    for (const [bx, by] of [[5, 5], [123, 5], [5, 59], [123, 59]]) {
      ctx.beginPath();
      ctx.arc(bx, by, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // 7 道铸铁横向排水格栅肋条（上缘高光 + 主体铸铁 + 侧壁暗影）
    for (let k = 0; k < 7; k++) {
      const x = Math.round(16 + k * 15);
      ctx.fillStyle = '#1b2027';
      ctx.fillRect(x + 4, 8, 2, 48);
      ctx.fillStyle = '#434c57';
      ctx.fillRect(x, 8, 5, 48);
      ctx.fillStyle = '#5c6876';
      ctx.fillRect(x, 8, 1.5, 48);
    }

    // 中央纵向加劲主肋
    ctx.fillStyle = '#3d4651';
    ctx.fillRect(9, 29, 110, 6);
    ctx.fillStyle = '#586372';
    ctx.fillRect(9, 29, 110, 1.5);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}

function getManholeTexture() {
  return getOrCreateCached(TEX_CACHE, 'liuzhouManholeTex_v2', () => {
    const surf = createScaledCanvas2D(128, 128);
    if (!surf) return makeFallbackTex(56, 62, 70);
    const { canvas, ctx } = surf;
    const cx = 64, cy = 64;

    // 铸铁井座外圈底色
    ctx.fillStyle = '#272d35';
    ctx.fillRect(0, 0, 128, 128);

    // 外圈井座环 + 内嵌缝隙暗沟
    ctx.beginPath();
    ctx.arc(cx, cy, 62, 0, Math.PI * 2);
    ctx.fillStyle = '#2d343d';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, 55, 0, Math.PI * 2);
    ctx.fillStyle = '#161a20';
    ctx.fill();

    // 主盖圆盘 + 金属倒角微亮边
    ctx.beginPath();
    ctx.arc(cx, cy, 52, 0, Math.PI * 2);
    ctx.fillStyle = '#3c434e';
    ctx.fill();
    ctx.strokeStyle = '#586270';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // 同心防滑花纹凸齿环（外环 r=41 + 中环 r=27）
    for (const [ringR, count, len] of [[41, 24, 6], [27, 16, 5]]) {
      ctx.strokeStyle = '#2a3038';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const x0 = cx + Math.cos(a) * (ringR - len * 0.5);
        const y0 = cy + Math.sin(a) * (ringR - len * 0.5);
        const x1 = cx + Math.cos(a) * (ringR + len * 0.5);
        const y1 = cy + Math.sin(a) * (ringR + len * 0.5);
        ctx.strokeStyle = '#55606e';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    }

    // 十字加强筋（带高光与暗影形成立体铸铁浮雕感）
    ctx.fillStyle = '#242930';
    ctx.fillRect(cx - 46, cy - 3, 92, 8);
    ctx.fillRect(cx - 3, cy - 46, 8, 92);
    ctx.fillStyle = '#545e6b';
    ctx.fillRect(cx - 46, cy - 3.5, 92, 5.5);
    ctx.fillRect(cx - 3.5, cy - 46, 5.5, 92);

    // 中心市政凸环 + 内凹中心圆
    ctx.beginPath();
    ctx.arc(cx, cy, 15, 0, Math.PI * 2);
    ctx.fillStyle = '#56606e';
    ctx.fill();
    ctx.strokeStyle = '#232830';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#2b313a';
    ctx.fill();

    // 左右对称撬盖锁孔
    ctx.fillStyle = '#111419';
    ctx.fillRect(cx - 49, cy - 2.5, 7, 5);
    ctx.fillRect(cx + 42, cy - 2.5, 7, 5);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}

// ---------------------------------------------------------------------------
// 4. 共享材质库（完整支持 clay / toon 与昼夜自发光，0 动态光源）
// ---------------------------------------------------------------------------

function getRealismMaterials() {
  return getOrCreateCached(MAT_CACHE, 'liuzhouStreetRealismMats_v2', () => {
    // 铸铁雨水箅子材质（128×64 程序格栅贴图 + 哑光深铁灰，零多余微面）
    const grateTex = getStormGrateTexture();
    const grateMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: grateTex,
      roughness: 0.66,
      metalness: 0.28,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    grateMat.name = 'LiuzhouRealismStormGrateTex';
    grateMat.userData.skipAnimeOutline = true;

    // 铸铁检查井盖材质（128×128 市政浮雕圆盘贴图）
    const manholeTex = getManholeTexture();
    const manholeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: manholeTex,
      roughness: 0.66,
      metalness: 0.28,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    manholeMat.name = 'LiuzhouRealismManholeTex';
    manholeMat.userData.skipAnimeOutline = true;

    const clayNeutralMat = createAnimeToonMaterial(0xd8d3ca, {
      specStrength: 0.05,
      rimStrength: 0.06,
      clayColor: 0xd8d3ca,
    });
    clayNeutralMat.name = 'LiuzhouRealismClayNeutral';

    // 安全黄防滑盲道材质（哑光暖黄，自带防 Z-fighting 偏移）
    const tactileMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.04,
      rimStrength: 0.05,
      shadowLift: new THREE.Color(0.14, 0.14, 0.12),
      indirectShadowTint: new THREE.Color(0.94, 0.92, 0.88),
      clayColor: 0xe2ddd4,
    });
    tactileMat.vertexColors = true;
    tactileMat.polygonOffset = true;
    tactileMat.polygonOffsetFactor = -2;
    tactileMat.polygonOffsetUnits = -2;
    tactileMat.name = 'LiuzhouRealismTactileVC';
    tactileMat.userData.skipAnimeOutline = true;

    // 电动车底盘结构 & 信号灯镀锌钢杆（细腻漫反射+轻高光）
    const hardwareMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.18,
      specThreshold: 0.88,
      rimStrength: 0.14,
      shadowLift: new THREE.Color(0.14, 0.14, 0.16),
      indirectShadowTint: new THREE.Color(0.90, 0.92, 0.96),
      clayColor: 0xe0dbd2,
    });
    hardwareMat.vertexColors = true;
    hardwareMat.name = 'LiuzhouRealismHardwareVC';

    // 两个实例批次共用同一份车身，每个泊位保留自己的车漆颜色。
    const scooterPaintMat = enamel(createAnimeToonMaterial(0xffffff, {
      specStrength: .14,
      rimStrength: .11,
      gradient: 'crisp3',
    }));
    scooterPaintMat.name = 'LiuzhouRealismScooterPaint';

    // 交通信号灯发光 LED 面板
    const signalTex = getSignalLedTexture();
    const signalLedMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: signalTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: signalTex,
      emissiveIntensity: 1.05,
      roughness: 0.25,
      metalness: 0.05,
      side: THREE.FrontSide,
    });
    signalLedMat.name = 'LiuzhouRealismSignalLedMat';
    signalLedMat.userData.skipAnimeOutline = true;

    return {
      grateMat,
      manholeMat,
      clayNeutralMat,
      tactileMat,
      hardwareMat,
      scooterPaintMat,
      signalLedMat,
    };
  });
}

// ---------------------------------------------------------------------------
// 5. 7 大主干道实测升级路幅骨架（用于精准布置路缘雨水箅子、圆形井盖与盲道！）
//    坐标 100% 源自 public/data/geometry.json 非桥梁地面段 + 各区 *RoadUpgrade.js 实测升级路宽
// ---------------------------------------------------------------------------

const CORRIDOR_SEGMENTS = [
  // 1) 屏山大道（Shot 1 主视角！w=10.8, halfW=5.4, deckLift=0.184）
  {
    name: '屏山大道_西EB',
    pts: [[40.0, 1169.2], [315.0, 1144.2]],
    halfW: 5.4, deckLift: 0.184, outerSide: 1, // +1 = 南侧外缘（Shot 1 前景右侧！）
    grateStep: 26, manholeStep: 34, tactile: true, tactileStart: 120, tactileEnd: 265,
  },
  {
    name: '屏山大道_西WB',
    pts: [[310.4, 1134.6], [103.2, 1149.4]],
    halfW: 5.4, deckLift: 0.184, outerSide: 1, // 行进向西时 +1 = 北侧外缘
    grateStep: 28, manholeStep: 38, tactile: true, tactileStart: 25, tactileEnd: 185,
  },
  {
    name: '屏山大道_东EB',
    pts: [[327.0, 1144.2], [417.4, 1138.6], [557.1, 1127.8]],
    halfW: 5.4, deckLift: 0.184, outerSide: 1,
    grateStep: 28, manholeStep: 40, tactile: true, tactileStart: 18, tactileEnd: 210,
  },
  {
    name: '屏山大道_东WB',
    pts: [[792.6, 1095.9], [418.1, 1124.7], [321.2, 1133.3]],
    halfW: 5.4, deckLift: 0.184, outerSide: 1,
    grateStep: 34, manholeStep: 46, tactile: false,
  },

  // 2) 广场路（Shot 2 主视角！步步高/人民广场段：EB w=13.4 halfW=6.7, WB w=15.2 halfW=7.6）
  {
    name: '广场路_西EB',
    pts: [[-710.1, -721.7], [-578.0, -718.4]],
    halfW: 6.7, deckLift: 0.182, outerSide: 1, // +1 = 南侧人民广场外缘（Shot 2 前景右侧！）
    grateStep: 22, manholeStart: 25.5, manholeStep: 36, tactile: true, tactileStart: 14, tactileEnd: 122,
  },
  {
    name: '广场路_西WB',
    pts: [[-582.6, -745.4], [-672.4, -744.4]],
    halfW: 7.6, deckLift: 0.182, outerSide: 1, // 行进向西时 +1 = 北侧步步高外缘
    grateStep: 24, manholeStep: 34, tactile: true, tactileStart: 12, tactileEnd: 78,
  },
  {
    name: '广场路_东EB',
    pts: [[-530.3, -727.7], [-416.2, -726.7], [-365.8, -724.3]],
    halfW: 5.8, deckLift: 0.184, outerSide: 1,
    grateStep: 28, manholeStep: 38, tactile: true, tactileStart: 16, tactileEnd: 145,
  },

  // 3) 白沙路（Shot 3 主视角！保利商业广场前：SB r#1301 & NB r#1844, w=9.6, halfW=4.8）
  {
    name: '白沙路_保利SB',
    pts: [[-223.2, -2586.6], [-218.5, -2508.2], [-219.9, -2423.5]],
    halfW: 4.8, deckLift: 0.182, outerSide: 1, // 行进向南(+Z)时法向 (-dz, dx) = (-1, 0) 朝西（Shot 3 玩家脚下人行道！）
    grateStep: 24, manholeStep: 32, tactile: true, tactileStart: 16, tactileEnd: 146,
  },
  {
    name: '白沙路_保利NB',
    pts: [[-210.2, -2428.4], [-208.9, -2510.5], [-213.6, -2589.5]],
    halfW: 4.8, deckLift: 0.182, outerSide: 1, // 行进向北(-Z)时法向 (-dz, dx) = (+1, 0) 朝东（保利广场前！）
    grateStep: 24, manholeStep: 32, tactile: false, // 东侧紧接保利广场花岗岩铺装，不叠盲道
  },

  // 骑楼东面，光明路与太平街之间。按原有支路宽度布置，不把主干道盲道延伸进店门。
  { name:'光明路_太平街',pts:[[-436.5,982.7],[-419.1,1190]],halfW:3,deckLift:.18,outerSide:1,
    grateStep:19.24,manholeStep:39.4,manholeStart:30,tactile:false },
  { name:'光明路_商场',pts:[[-419.1,1190],[-436.5,982.7]],halfW:3,deckLift:.18,outerSide:1,
    grateStep:19.24,manholeStep:39.4,manholeStart:39,tactile:false },
  { name:'佳禾城东侧',pts:[[-352.3,972.7],[-337,1184.2]],halfW:3,deckLift:.18,outerSide:1,
    grateStep:30,manholeStep:61.2,manholeStart:33,tactile:false },

  // 4) 荣军路（w=10.6, halfW=5.3，严格截止于 Z<=1945 << 1985！）
  {
    name: '荣军路_SB',
    pts: [[363.0, 1228.0], [541.4, 1539.1], [698.1, 1808.8], [786.0, 1926.0]],
    halfW: 5.3, deckLift: 0.182, outerSide: 1,
    grateStep: 34, manholeStep: 58, tactile: true, tactileStart: 40, tactileEnd: 740,
  },
  {
    name: '荣军路_NB',
    pts: [[796.0, 1916.0], [708.1, 1802.1], [554.2, 1531.6], [372.0, 1218.0]],
    halfW: 5.3, deckLift: 0.182, outerSide: 1,
    grateStep: 34, manholeStep: 58, tactile: false,
  },

  // 5) 跃进路（w=9.6, halfW=4.8，中北段非高架地面主轴）
  {
    name: '跃进路_NB',
    pts: [[-735.2, -2166.5], [-680.3, -2894.1], [-645.0, -3458.5]],
    halfW: 4.8, deckLift: 0.184, outerSide: 1,
    grateStep: 42, manholeStep: 72, tactile: true, tactileStart: 60, tactileEnd: 1180,
  },
  {
    name: '跃进路_SB',
    pts: [[-657.4, -3462.8], [-691.6, -2894.8], [-746.7, -2157.8]],
    halfW: 4.8, deckLift: 0.184, outerSide: 1,
    grateStep: 42, manholeStep: 72, tactile: false,
  },

  // 6) 文昌路（真实地面东段 r#1895 / r#1732，严格避开 x∈[2117..2705] 下穿敞口深槽，杜绝 6.7m 悬空）
  {
    name: '文昌路_东EB',
    pts: [[2716.0, -1102.0], [3007.2, -1123.6]],
    halfW: 5.3, deckLift: 0.184, outerSide: 1,
    grateStep: 32, manholeStep: 44, tactile: true, tactileStart: 24, tactileEnd: 260,
  },
  {
    name: '文昌路_东WB',
    pts: [[3007.1, -1139.4], [2716.0, -1117.2]],
    halfW: 5.3, deckLift: 0.184, outerSide: 1,
    grateStep: 32, manholeStep: 44, tactile: false,
  },

  // 7) 飞鹅路（谷埠街段 w=10.9, halfW=5.45）
  {
    name: '飞鹅路_谷埠EB',
    pts: [[-1203.1, 1054.8], [-927.4, 1153.2]],
    halfW: 5.45, deckLift: 0.184, outerSide: 1,
    grateStep: 36, manholeStep: 58, tactile: true, tactileStart: 20, tactileEnd: 265,
  },
  {
    name: '飞鹅路_谷埠WB',
    pts: [[-739.4, 1199.9], [-921.5, 1136.8], [-1242.7, 1021.8]],
    halfW: 5.45, deckLift: 0.184, outerSide: 1,
    grateStep: 38, manholeStep: 64, tactile: false,
  },
];

// ---------------------------------------------------------------------------
// 6. 实景验证过的 8 大商圈电动车停放阵（全部退距路牙 >= 2.6m、建筑 >= 3.2m、0 压占道路/树池/测试路径！）
// ---------------------------------------------------------------------------

const EBIKE_PALETTE = [
  0x282d34, // 哑光炭黑（柳州最常见）
  0xe8ebef, // 珍珠白
  0x6fc2aa, // 清新薄荷绿
  0xd64846, // 珊瑚红
  0x24487a, // 沉稳藏青
  0xe0d5bc, // 奶油暖米
  0x5a9ed4, // 雾霾天蓝
];

const EBIKE_CLUSTERS = [
  // 1) Shot 1 前景右侧：屏山大道南侧开阔商业广坪（4.6m 退离屏山路南路牙，0 压占路/树！）
  { name: '屏山南商业坪', x0: 262.0, z0: 1158.6, dx: 1.55, dz: -0.14, count: 6, yaw: 0.12, yOffset: 0.01 },
  // 2) 鱼峰大润发 / 小桃源前场（1:1 对标 VR 照片门前电瓶车停放格！踏在 YufengMarketsHub +0.14m 铺装上）
  { name: '大润发小桃源前场', x0: 410.0, z0: 1106.8, dx: 1.65, dz: -0.13, count: 7, yaw: 0.08, yOffset: 0.14 },
  // 3) Shot 2 步步高北侧商业广坪（退离广场路北缘 5.5m，避开天桥楼梯）
  { name: '步步高北坪', x0: -616.0, z0: -758.5, dx: 1.65, dz: 0.02, count: 6, yaw: Math.PI, yOffset: 0.01 },
  // 4) Shot 2 前景右侧：人民广场北宽步坪（退离广场路南路牙 4.0m，紧邻盲道内侧、严避乔木列！）
  { name: '人民广场北坪', x0: -618.0, z0: -707.8, dx: 1.65, dz: 0.04, count: 5, yaw: 0.02, yOffset: 0.01 },
  // 5) Shot 3 中景：保利商业广场西前坪（KFC 门前花岗岩落客坪，y=+0.16m，严避花池 X=-178 与防撞柱 X=-192.5！）
  { name: '保利商业广场前坪', x0: -170.0, z0: -2530.5, dx: 0.0, dz: 1.75, count: 6, yaw: -Math.PI * 0.5, yOffset: 0.16 },
  // 6) Shot 3 前景北侧：白沙路西侧宽人行坪（退离白沙路西路牙 3.1m，位于玩家北侧 26m 不挡人！）
  { name: '白沙路西人行坪', x0: -226.8, z0: -2514.0, dx: 0.06, dz: 1.70, count: 4, yaw: Math.PI * 0.5, yOffset: 0.01 },
  // 7) 荣军路南方花鸟市场内院东侧停放带（y=+0.13m，严避牌坊通道、奇石立石与所有乔木！）
  { name: '南方花鸟市场内院', x0: 793.5, z0: 1865.5, dx: 0.90, dz: 1.18, count: 4, yaw: -0.92, yOffset: 0.13 },
  // 8) 城中万达广场北侧主步行广场（y=+0.16m，康顺路与万达北墙之间宽 23m 开阔广坪！）
  { name: '城中万达北广场', x0: 2558.0, z0: -1878.0, dx: 1.75, dz: 0.0, count: 5, yaw: 0.0, yOffset: 0.16 },
  // 9) 谷埠街北侧商业前坪（y=+0.14m，飞鹅二路南侧）
  { name: '谷埠街北广场', x0: -734.0, z0: 896.2, dx: 1.70, dz: -0.05, count: 5, yaw: 0.04, yOffset: 0.14 },
];

// ---------------------------------------------------------------------------
// 7. 6 大核心路口镀锌钢悬臂交通信号灯与 LED 倒计时灯头
//    poleX/poleZ 严格落在人行道路牙外 >= 1.4m，armYaw 使悬臂从立柱向路心横伸 7.2m，LED 面向来车！
// ---------------------------------------------------------------------------

const SIGNAL_MASTS = [
  // 1) Shot 1 屏山大道 × 荣军路东南前缘（位于 X=284，距离 X=320 蓝龙门 36m 互不遮挡，直面 Shot 1 来车！）
  //    立柱在南侧人行道 (284.0, 1154.0)，悬臂朝北偏东 (+0.09, -0.996) 伸向屏山大道东行车道上空，LED 朝西面对 Shot 1！
  { name: '屏山×荣军', x: 284.0, z: 1154.0, armDx: 0.090, armDz: -0.996, faceDx: -0.996, faceDz: -0.090, green: true, deckLift: 0.344 },
  // 2) Shot 2 广场路人民广场斑马线南角（位于 X=-582，避开 X=-615 龙门与 X=-560 天桥，LED 朝西面对 Shot 2！）
  { name: '广场路斑马线', x: -582.0, z: -709.8, armDx: 0.025, armDz: -0.9997, faceDx: -0.9997, faceDz: -0.025, green: true, deckLift: 0.342 },
  // 3) Shot 3 白沙路 × 保利南口西南角（位于 (-226.5, -2454.0)，悬臂向东伸向白沙路南行车道，LED 朝北！）
  { name: '白沙×保利南', x: -226.5, z: -2454.0, armDx: 0.999, armDz: -0.040, faceDx: -0.040, faceDz: -0.999, green: true, deckLift: 0.342 },
  // 4) 白沙路 × 保利北口东北角（位于 (-202.0, -2542.0)，悬臂向西伸向白沙路北行车道，LED 朝南直面 Shot 3！）
  { name: '白沙×保利北', x: -202.0, z: -2542.0, armDx: -0.999, armDz: 0.040, faceDx: 0.040, faceDz: 0.999, green: false, deckLift: 0.342 },
  // 5) 文昌路 × 东环大道东侧南角（位于 (2472.0, -1064.2)，悬臂向北伸向文昌路，LED 朝东！）
  { name: '文昌×东环', x: 2472.0, z: -1064.2, armDx: 0.084, armDz: -0.9965, faceDx: 0.9965, faceDz: 0.084, green: true, deckLift: 0.344 },
  // 6) 跃进路 × 锦绣/北雀路东南角（位于 (-636.0, -3474.0)，悬臂向西伸向跃进路，LED 朝南！）
  { name: '跃进×锦绣北雀', x: -636.0, z: -3474.0, armDx: -0.998, armDz: -0.060, faceDx: -0.060, faceDz: 0.998, green: true, deckLift: 0.344 },
];

// ---------------------------------------------------------------------------
// 8. 沿 7 大主干道生成雨水箅子、井盖与盲道几何
// ---------------------------------------------------------------------------

function buildCorridorSurfaceDetails(mapCtx, grateMats, manholeMats, tactilePos, tactileCol) {
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  const TACTILE_A = 0xcfa326; // 暖金安全黄盲道砖主色（物理校准，非刺眼荧光黄！）
  const TACTILE_B = 0xbe9320; // 相邻凸纹微色差

  const pushTactileTri = (ax, ay, az, bx, by, bz, cx, cy, cz, hex) => {
    cTmp.setHex(hex);
    // 确保顶面法线严格朝 +Y
    const crossY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    if (crossY >= 0) {
      tactilePos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    } else {
      tactilePos.push(ax, ay, az, cx, cy, cz, bx, by, bz);
    }
    tactileCol.push(cTmp.r, cTmp.g, cTmp.b, cTmp.r, cTmp.g, cTmp.b, cTmp.r, cTmp.g, cTmp.b);
  };

  for (const corr of CORRIDOR_SEGMENTS) {
    const pts = corr.pts;
    // 计算累计里程表
    const cumLen = [0];
    for (let i = 0; i < pts.length - 1; i++) {
      cumLen.push(cumLen[i] + Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]));
    }
    const totalLen = cumLen[cumLen.length - 1];
    if (totalLen < 20) continue;

    const sampleAt = (dist) => {
      for (let i = 0; i < pts.length - 1; i++) {
        if (dist <= cumLen[i + 1] || i === pts.length - 2) {
          const segLen = Math.max(1e-4, cumLen[i + 1] - cumLen[i]);
          const f = clamp01((dist - cumLen[i]) / segLen);
          const dx = pts[i + 1][0] - pts[i][0];
          const dz = pts[i + 1][1] - pts[i][1];
          const fx = dx / segLen;
          const fz = dz / segLen;
          // 右侧单位法向量 rx = -fz, rz = fx（行进朝东 +X 时，rx=0, rz=+1 朝南！）
          const rx = -fz;
          const rz = fx;
          return {
            x: pts[i][0] + dx * f,
            z: pts[i][1] + dz * f,
            fx, fz, rx, rz,
          };
        }
      }
      return null;
    };

    // A. 路缘铸铁雨水箅子（严贴外侧路牙内边 halfW - 0.34m，避开首尾路口 14m）
    const grateOff = corr.outerSide * (corr.halfW - 0.34);
    for (let d = 14.0; d < totalLen - 14.0; d += corr.grateStep) {
      const s = sampleAt(d);
      if (!s) continue;
      const gx = s.x + s.rx * grateOff;
      const gz = s.z + s.rz * grateOff;
      if (!isInPlinthSafe(gx, gz) || isInsideWenchangRamp(gx, gz, 2.5)) continue;
      const gy = sampleRoadSurfaceY(mapCtx, gx, gz, corr.deckLift) + 0.015;
      // 箅子本地 +X 沿路方向 (fx, fz) -> rotY = atan2(-fz, fx)
      dummy.position.set(gx, gy, gz);
      dummy.rotation.set(0, Math.atan2(-s.fz, s.fx), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      grateMats.push(dummy.matrix.clone());
    }

    // B. 圆形铸铁检查井盖（严控外移至外车道侧 halfW*0.64 >= 3.25m 并与 RoadNetworkLayer 34m 平井盖错相位，杜绝双井盖紧邻重叠！）
    const manDistLat = Math.min(corr.halfW - 1.45, Math.max(corr.halfW * 0.64, 3.25));
    const manOff = corr.outerSide * manDistLat;
    const manStart = corr.manholeStart ?? 23.5;
    for (let d = manStart; d < totalLen - 18.0; d += corr.manholeStep) {
      const s = sampleAt(d);
      if (!s) continue;
      const mx = s.x + s.rx * manOff;
      const mz = s.z + s.rz * manOff;
      if (!isInPlinthSafe(mx, mz) || isInsideWenchangRamp(mx, mz, 2.5)) continue;
      const my = sampleRoadSurfaceY(mapCtx, mx, mz, corr.deckLift) + 0.016;
      dummy.position.set(mx, my, mz);
      dummy.rotation.set(0, Math.atan2(-s.fz, s.fx) + (d * 0.13), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      manholeMats.push(dummy.matrix.clone());
    }

    // C. 安全黄盲道导向铺装带（紧贴抬升人行道顶面 y = groundY + deckLift + 0.16 + 0.015，宽 0.38m！）
    if (corr.tactile) {
      const tStart = Math.max(8, corr.tactileStart ?? 16);
      const tEnd = Math.min(totalLen - 8, corr.tactileEnd ?? totalLen - 16);
      const stripOff = corr.outerSide * (corr.halfW + 0.88); // 落于 0.22m 路牙外侧的人行道中前部！
      const halfStripW = 0.19;
      const stepLen = 4.5; // 每 4.5m 采样一次高程与微色差，完整贴坡且精简三角面！
      let segIdx = 0;
      for (let d = tStart; d < tEnd - 0.5; d += stepLen) {
        const dNext = Math.min(d + stepLen, tEnd);
        const s0 = sampleAt(d);
        const s1 = sampleAt(dNext);
        if (!s0 || !s1) continue;
        const c0x = s0.x + s0.rx * stripOff, c0z = s0.z + s0.rz * stripOff;
        const c1x = s1.x + s1.rx * stripOff, c1z = s1.z + s1.rz * stripOff;
        if (!isInPlinthSafe(c0x, c0z) || !isInPlinthSafe(c1x, c1z)) continue;
        if (isInsideWenchangRamp(c0x, c0z, 3.0) || isInsideWenchangRamp(c1x, c1z, 3.0)) continue;
        const y0 = sampleGroundY(mapCtx, c0x, c0z, -2.2) + corr.deckLift + 0.175;
        const y1 = sampleGroundY(mapCtx, c1x, c1z, -2.2) + corr.deckLift + 0.175;
        const p0L = [c0x - s0.rx * halfStripW, y0, c0z - s0.rz * halfStripW];
        const p0R = [c0x + s0.rx * halfStripW, y0, c0z + s0.rz * halfStripW];
        const p1L = [c1x - s1.rx * halfStripW, y1, c1z - s1.rz * halfStripW];
        const p1R = [c1x + s1.rx * halfStripW, y1, c1z + s1.rz * halfStripW];
        const hex = segIdx % 2 === 0 ? TACTILE_A : TACTILE_B;
        pushTactileTri(p0L[0], p0L[1], p0L[2], p0R[0], p0R[1], p0R[2], p1R[0], p1R[1], p1R[2], hex);
        pushTactileTri(p0L[0], p0L[1], p0L[2], p1R[0], p1R[1], p1R[2], p1L[0], p1L[1], p1L[2], hex);
        segIdx++;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 9. 构建精细交叉口悬臂交通信号灯与 LED 倒计时灯头（立柱 obstacle=true / 高空悬臂 obstacle=false！）
// ---------------------------------------------------------------------------

function pushSignQuad(buf, cx, cy, cz, nx, nz, w, h, uvRect) {
  const len = Math.hypot(nx, nz) || 1;
  const ux = nx / len, uz = nz / len;
  const rx = uz, rz = -ux;
  const hw = w * 0.5, hh = h * 0.5;
  const ax = cx - rx * hw, az = cz - rz * hw;
  const bx = cx + rx * hw, bz = cz + rz * hw;
  const y0 = cy - hh, y1 = cy + hh;
  buf.pos.push(
    ax, y0, az, bx, y0, bz, bx, y1, bz,
    ax, y0, az, bx, y1, bz, ax, y1, az
  );
  buf.uv.push(
    uvRect.u0, uvRect.v0, uvRect.u1, uvRect.v0, uvRect.u1, uvRect.v1,
    uvRect.u0, uvRect.v0, uvRect.u1, uvRect.v1, uvRect.u0, uvRect.v1
  );
}

function buildSignalMasts(mapCtx, protos, poleEntries, armEntries, ledBuf) {
  const POLE_GALV   = 0xb8c0c8; // 市政镀锌浅灰白灯杆
  const BASE_STEEL  = 0x6c747e; // 底座法兰与信号机控制箱
  const HOUSING_BLK = 0x1c2026; // 信号灯箱与防眩遮阳帽
  const CAM_WHITE   = 0xdce2e8; // 电子警察抓拍微件

  for (const m of SIGNAL_MASTS) {
    if (!isInPlinthSafe(m.x, m.z)) continue;
    const yBase = sampleGroundY(mapCtx, m.x, m.z, -2.2) + m.deckLift;
    const poleH = 6.25;
    const armLen = 7.2;
    const armY = yBase + 5.75;

    // 悬臂方向单位向量 (adx, adz) & LED 面向来车单位向量 (fdx, fdz)
    const al = Math.hypot(m.armDx, m.armDz) || 1;
    const adx = m.armDx / al, adz = m.armDz / al;
    const fl = Math.hypot(m.faceDx, m.faceDz) || 1;
    const fdx = m.faceDx / fl, fdz = m.faceDz / fl;

    // pushBox 本地 +X 对齐悬臂方向 (adx, adz) 时 rotY = atan2(-adz, adx)
    const armYaw = Math.atan2(-adz, adx);
    // 灯箱本地 +Z 对齐来车方向 (fdx, fdz) 时 rotY = atan2(fdx, fdz)
    const faceYaw = Math.atan2(fdx, fdz);

    // 1) 落地实心立柱 + 法兰底盘 + 侧挂控制机箱（obstacle=true, isThinBarrier=true）
    pushBox(poleEntries, protos.unitBox, m.x, yBase - 0.10, m.z, 0.52, 0.45, 0.52, BASE_STEEL, 0, armYaw, 0);
    pushCyl(poleEntries, protos.unitCyl6, m.x, yBase + poleH * 0.5, m.z, 0.145, poleH, 0.145, POLE_GALV);
    // 顶部圆形防雨柱帽
    pushCyl(poleEntries, protos.unitCyl6, m.x, yBase + poleH + 0.08, m.z, 0.18, 0.16, 0.18, BASE_STEEL);
    // 落地侧挂信号控制配电小箱（贴柱外侧，y = 1.25m）
    pushBox(
      poleEntries, protos.unitBox,
      m.x - adx * 0.24, yBase + 1.25, m.z - adz * 0.24,
      0.28, 0.62, 0.36, BASE_STEEL, 0, armYaw, 0
    );

    // 2) 高空悬臂横杆与斜撑（全部 y >= 5.15m，放入 armEntries obstacle=false！）
    const armMidX = m.x + adx * (armLen * 0.5);
    const armMidZ = m.z + adz * (armLen * 0.5);
    // 主悬臂横杆 + 加固副横杆
    pushBox(armEntries, protos.unitBox, armMidX, armY, armMidZ, armLen, 0.20, 0.20, POLE_GALV, 0, armYaw, 0);
    pushBox(armEntries, protos.unitBox, m.x + adx * 1.4, armY - 0.38, m.z + adz * 1.4, 2.8, 0.12, 0.12, POLE_GALV, 0, armYaw, 0.22);

    // 3) 悬臂下方 2 组横排三色信号灯箱 + 1 组 LED 倒计时箱 + 顶部电子警察微件
    //    (a) 中央主通行灯箱 (dist = 4.6m) & (b) 外端直行/左转灯箱 (dist = 6.5m)
    const heads = [
      { dist: 4.55, w: 1.38, h: 0.52, uv: m.green ? SIGNAL_UV.triHeadGreen : SIGNAL_UV.triHeadRed },
      { dist: 6.35, w: 1.38, h: 0.52, uv: m.green ? SIGNAL_UV.triHeadGreen : SIGNAL_UV.triHeadRed },
      // 中间醒目大号数字 LED 倒计时灯箱（dist = 2.85m）
      { dist: 2.85, w: 0.78, h: 0.66, uv: m.green ? SIGNAL_UV.countdown26 : SIGNAL_UV.countdown18 },
    ];
    for (const hd of heads) {
      const hx = m.x + adx * hd.dist;
      const hz = m.z + adz * hd.dist;
      const hy = armY - 0.38;
      // 悬吊短连接杆
      pushCyl(armEntries, protos.unitCyl6, hx, armY - 0.10, hz, 0.04, 0.24, 0.04, HOUSING_BLK);
      // 黑色信号灯箱本体
      pushBox(armEntries, protos.unitBox, hx, hy, hz, hd.w, hd.h, 0.34, HOUSING_BLK, 0, faceYaw, 0);
      // 顶部外探防眩遮阳帽（让信号灯具有真实 3D 轮廓剪影！）
      pushBox(
        armEntries, protos.unitBox,
        hx + fdx * 0.24, hy + hd.h * 0.44, hz + fdz * 0.24,
        hd.w + 0.04, 0.06, 0.34, HOUSING_BLK, 0, faceYaw, 0
      );
      // 自发光 LED 灯面四边形（严格朝向来车方向 fdx, fdz，距箱面 +0.19m 0 穿插！）
      pushSignQuad(ledBuf, hx + fdx * 0.19, hy, hz + fdz * 0.19, fdx, fdz, hd.w - 0.08, hd.h - 0.08, hd.uv);
    }

    // 悬臂上方 2 具精致白色交通抓拍摄像头微件（柳州路口极高辨识度细节！）
    for (const cDist of [3.7, 5.5]) {
      const cx = m.x + adx * cDist;
      const cz = m.z + adz * cDist;
      pushCyl(armEntries, protos.unitCyl6, cx, armY + 0.18, cz, 0.03, 0.24, 0.03, BASE_STEEL);
      pushBox(armEntries, protos.unitBox, cx + fdx * 0.08, armY + 0.32, cz + fdz * 0.08, 0.16, 0.14, 0.38, CAM_WHITE, 0.16, faceYaw, 0);
    }
  }
}

// ---------------------------------------------------------------------------
// 10. 主入口导出：createLiuzhouStreetRealismProps(mapCtx, materialLib)
// ---------------------------------------------------------------------------

export function createLiuzhouStreetRealismProps(mapCtx, materialLib = null) {
  const root = new THREE.Group();
  root.name = 'LiuzhouStreetRealismProps';

  const protos = getSharedPrototypes();
  const mats = getRealismMaterials();

  // 1) 7 大主干道路缘雨水箅子、圆形井盖与安全黄盲道
  const grateMats = [];
  const manholeMats = [];
  const tactilePos = [];
  const tactileCol = [];
  buildCorridorSurfaceDetails(mapCtx, grateMats, manholeMats, tactilePos, tactileCol);

  let gratesMesh = null;
  if (grateMats.length > 0) {
    gratesMesh = new THREE.InstancedMesh(protos.grateGeo, mats.grateMat, grateMats.length);
    gratesMesh.name = 'LiuzhouRealism_StormGrates';
    gratesMesh.castShadow = false;
    gratesMesh.receiveShadow = true;
    gratesMesh.userData.obstacle = false;
    gratesMesh.userData.walkable = false;
    gratesMesh.userData.skipAnimeOutline = true;
    gratesMesh.userData.microStreetDetail = true;
    for (let i = 0; i < grateMats.length; i++) gratesMesh.setMatrixAt(i, grateMats[i]);
    gratesMesh.instanceMatrix.needsUpdate = true;
    root.add(gratesMesh);
  }

  let manholesMesh = null;
  if (manholeMats.length > 0) {
    manholesMesh = new THREE.InstancedMesh(protos.manholeGeo, mats.manholeMat, manholeMats.length);
    manholesMesh.name = 'LiuzhouRealism_Manholes';
    manholesMesh.castShadow = false;
    manholesMesh.receiveShadow = true;
    manholesMesh.userData.obstacle = false;
    manholesMesh.userData.walkable = false;
    manholesMesh.userData.skipAnimeOutline = true;
    manholesMesh.userData.microStreetDetail = true;
    for (let i = 0; i < manholeMats.length; i++) manholesMesh.setMatrixAt(i, manholeMats[i]);
    manholesMesh.instanceMatrix.needsUpdate = true;
    root.add(manholesMesh);
  }

  if (tactilePos.length >= 9) {
    const tacGeo = new THREE.BufferGeometry();
    tacGeo.setAttribute('position', new THREE.Float32BufferAttribute(tactilePos, 3));
    tacGeo.setAttribute('color', new THREE.Float32BufferAttribute(tactileCol, 3));
    tacGeo.computeVertexNormals();
    const tacMesh = new THREE.Mesh(tacGeo, mats.tactileMat);
    tacMesh.name = 'LiuzhouRealism_TactileStrips';
    tacMesh.castShadow = false;
    tacMesh.receiveShadow = true;
    tacMesh.userData.obstacle = false;
    tacMesh.userData.walkable = false;
    tacMesh.userData.skipAnimeOutline = true;
    tacMesh.userData.microStreetDetail = true;
    root.add(tacMesh);
  }

  // 2) 柳州商圈人行道电动车停放阵（2 个 InstancedMesh：底盘 obstacle=true, isThinBarrier=true + 逐车多色车壳）
  const bikeTransforms = [];
  const bikeColors = [];
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();
  let bikeIdx = 0;

  for (const cl of EBIKE_CLUSTERS) {
    for (let k = 0; k < cl.count; k++) {
      const bx = cl.x0 + cl.dx * k;
      const bz = cl.z0 + cl.dz * k;
      if (!isInPlinthSafe(bx, bz)) continue;
      const by = sampleGroundY(mapCtx, bx, bz, -2.2) + cl.yOffset;
      // 确定性微小停放偏角（±0.07 rad ≈ ±4°），呈现自然烟火气！
      const jitter = Math.sin(bikeIdx * 2.37 + k * 1.13) * 0.07;
      dummy.position.set(bx, by, bz);
      dummy.rotation.set(0, cl.yaw + jitter, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bikeTransforms.push(dummy.matrix.clone());
      bikeColors.push(EBIKE_PALETTE[(bikeIdx * 3 + k) % EBIKE_PALETTE.length]);
      bikeIdx++;
    }
  }

  const extraObstacles = [];
  let ebikeBodyMesh = null;
  if (bikeTransforms.length > 0) {
    const ebikeChassisMesh = new THREE.InstancedMesh(protos.ebikeChassisGeo, mats.hardwareMat, bikeTransforms.length);
    ebikeChassisMesh.name = 'LiuzhouRealism_EBikeChassis';
    ebikeChassisMesh.castShadow = true;
    ebikeChassisMesh.receiveShadow = true;
    ebikeChassisMesh.userData.obstacle = true;
    ebikeChassisMesh.userData.isThinBarrier = true;
    ebikeChassisMesh.userData.extraObstacle = true;
    ebikeChassisMesh.userData.walkable = false;

    ebikeBodyMesh = new THREE.InstancedMesh(protos.ebikeBodyGeo, mats.scooterPaintMat, bikeTransforms.length);
    ebikeBodyMesh.name = 'LiuzhouRealism_EBikeBodies';
    ebikeBodyMesh.castShadow = false;
    ebikeBodyMesh.receiveShadow = true;
    // collision-allow-passthrough: paired fairing shell shares identical footprint with solid obstacle=true LiuzhouRealism_EBikeChassis
    ebikeBodyMesh.userData.obstacle = false;
    ebikeBodyMesh.userData.walkable = false;

    for (let i = 0; i < bikeTransforms.length; i++) {
      ebikeChassisMesh.setMatrixAt(i, bikeTransforms[i]);
      ebikeBodyMesh.setMatrixAt(i, bikeTransforms[i]);
      colorTmp.setHex(bikeColors[i]);
      ebikeBodyMesh.setColorAt(i, colorTmp);
    }
    ebikeChassisMesh.instanceMatrix.needsUpdate = true;
    ebikeBodyMesh.instanceMatrix.needsUpdate = true;
    if (ebikeBodyMesh.instanceColor) ebikeBodyMesh.instanceColor.needsUpdate = true;

    root.add(ebikeChassisMesh);
    root.add(ebikeBodyMesh);
    extraObstacles.push(ebikeChassisMesh);
  }

  // 3) 交叉口悬臂交通信号灯与 LED 倒计时灯头（立柱 obstacle=true / 悬臂 obstacle=false / 自发光 LED）
  const poleEntries = [];
  const armEntries = [];
  const ledBuf = { pos: [], uv: [] };
  buildSignalMasts(mapCtx, protos, poleEntries, armEntries, ledBuf);

  if (poleEntries.length > 0) {
    const poleGeo = mergeWithVertexColors(poleEntries);
    if (poleGeo) {
      const poleMesh = new THREE.Mesh(poleGeo, mats.hardwareMat);
      poleMesh.name = 'LiuzhouRealism_SignalPoles';
      poleMesh.castShadow = true;
      poleMesh.receiveShadow = true;
      poleMesh.userData.obstacle = true;
      poleMesh.userData.isThinBarrier = true;
      poleMesh.userData.extraObstacle = true;
      poleMesh.userData.walkable = false;
      root.add(poleMesh);
      extraObstacles.push(poleMesh);
    }
  }

  if (armEntries.length > 0) {
    const armGeo = mergeWithVertexColors(armEntries);
    if (armGeo) {
      const armMesh = new THREE.Mesh(armGeo, mats.hardwareMat);
      armMesh.name = 'LiuzhouRealism_SignalArms';
      armMesh.castShadow = true;
      armMesh.receiveShadow = true;
      armMesh.userData.obstacle = false;
      armMesh.userData.walkable = false;
      root.add(armMesh);
    }
  }

  let signalLedMesh = null;
  if (ledBuf.pos.length >= 9) {
    const ledGeo = new THREE.BufferGeometry();
    ledGeo.setAttribute('position', new THREE.Float32BufferAttribute(ledBuf.pos, 3));
    ledGeo.setAttribute('uv', new THREE.Float32BufferAttribute(ledBuf.uv, 2));
    ledGeo.computeVertexNormals();
    signalLedMesh = new THREE.Mesh(ledGeo, mats.signalLedMat);
    signalLedMesh.name = 'LiuzhouRealism_SignalLEDs';
    signalLedMesh.castShadow = false;
    signalLedMesh.receiveShadow = false;
    signalLedMesh.userData.obstacle = false;
    signalLedMesh.userData.walkable = false;
    signalLedMesh.userData.skipAnimeOutline = true;
    signalLedMesh.userData.noOutline = true;
    root.add(signalLedMesh);
  }

  // 严格遵循 Collision Contract：双通道导出额外静态碰撞体供主入口自动注册
  root.userData.extraObstacleMeshes = extraObstacles;

  // 昼夜柔和自发光联动（0 动态光源）
  const syncTod = (tod) => {
    let nf = 0;
    if (typeof tod === 'number' && Number.isFinite(tod)) {
      nf = clamp01(tod);
    } else if (tod === 'night') {
      nf = 1.0;
    } else if (tod === 'sunset' || tod === 'dusk') {
      nf = 0.48;
    }
    mats.signalLedMat.emissiveIntensity = 0.95 + nf * 1.15;
  };
  root.userData.setTimeOfDay = syncTod;
  syncTod('day');

  // 白膜 / 三渲二双模式自动同步
  if (materialLib && typeof materialLib.onModeChange === 'function') {
    const syncMode = (mode) => {
      const isClay = mode === 'clay';
      if (signalLedMesh) signalLedMesh.visible = !isClay;
      if (ebikeBodyMesh) ebikeBodyMesh.material = isClay ? mats.clayNeutralMat : mats.scooterPaintMat;
      if (gratesMesh) gratesMesh.material = isClay ? mats.clayNeutralMat : mats.grateMat;
      if (manholesMesh) manholesMesh.material = isClay ? mats.clayNeutralMat : mats.manholeMat;
    };
    materialLib.onModeChange(syncMode);
    syncMode(materialLib.mode);
  }

  root.userData.meta = {
    grates: grateMats.length,
    manholes: manholeMats.length,
    ebikes: bikeTransforms.length,
    signals: SIGNAL_MASTS.length,
  };
  root.userData.stats = measureAsset(root);

  return root;
}

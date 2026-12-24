import * as THREE from 'three';
import { Relief, shadeFromSill } from '../../player/VehicleDetails.js';
import { enamel } from '../../player/VehicleFinish.js';
import {
  createAnimeGlassMaterial,
  getAnimeToonGradient,
} from '../../engine/ClayToonMaterials.js';
import {
  getOrCreateCached,
  markShared,
  measureAsset,
  mergeWithVertexColors,
  safeDisposeInstance,
} from '../../player/ProceduralAssetUtils.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';

/**
 * 龙城云轨 · 3编组全景跨座式单轨观光列车（SkyMonorailTrain）
 * 风格定位：《千与千寻》海上列车温润木质车厢 × 赛博云轨流线光带 × 实景柳州全景观景
 *
 * 局部坐标系约定（每节车厢独立右手坐标系，原点位于轨道梁顶面中心 beamTopY）：
 * - +Z : 列车行驶前进方向 (forward)
 * - +Y : 垂直向上 (up)；车厢地板位于 y = FLOOR_OFFSET_Y (0.55m)
 * - +X : 面向前进方向的左侧 (left = up × forward，与全项目左舵载具约定一致)
 * - -X : 面向前进方向的右侧 (right = forward × up)
 *
 * 三节车厢沿轨道弧长偏移（中心距 12.1m，与站台屏蔽门 -12.1 / 0 / +12.1m 1:1 对齐）：
 * - Car 0（车头全景观光车）: +12.1m（车头朝 +Z，暖白双 LED 前照灯 + 车头全景座）
 * - Car 1（中段临江全景车）:   0.0m（贯通式全景休息廊 + 左右全景窗座）
 * - Car 2（车尾全景观光车）: -12.1m（车尾朝 -Z，宝石红 LED 尾灯 + 车尾全景座）
 *
 * 性能红线（MULTIPLAYER_ASSET_SPEC.md）：
 * - 5 列车 100% 共享模块级缓存原型几何与材质（零重复构建）
 * - 单列车 LOD0 可见 Mesh <= 14（白天 13 / 夜间含柔光锥 14），LOD1 (>110m) 自动隐藏内饰/乘客/吊环/光锥
 * - 0 实时动态光源（PointLight / SpotLight = 0）
 */

export const TRAIN_DIMS = Object.freeze({
  carCount: 3,
  carLength: 11.4,
  carGap: 0.7,
  carPitch: 12.1, // carLength + carGap，精准对齐站台门 -12.1 / 0 / +12.1
  totalLength: 35.6,
  width: 3.1,
  halfWidth: 1.55,
  bodyHeight: 3.4,
  floorOffsetY: 0.55, // beamTopY + 0.55m
  windowBottomY: 1.25,
  windowTopY: 3.15, // 1.90m 落地级全景侧窗
  ceilingY: 3.42,
  roofTopY: 3.85,
  bogieHalfSpan: 3.65,
  doorWidth: 2.0,
  doorHeight: 2.25,
  doorOpenSlide: 0.94,
  cabinHalfWidth: 1.12,
  cabinMinLocalZ: -16.8,
  cabinMaxLocalZ: 16.8,
  lod1Distance: 110.0,
  cullDistance: 900.0,
});

// Bench extent is shared with the actual upholstery below. The rear
// carriage uses the same lead-car interior rotated through 180 degrees.
const innerEnd = 1.25, outerEnd = 5.25, cabEnd = 2.35;
const seatBays = (length) => Math.max(1, Math.round(length / 0.95));
export const TRAIN_BENCHES = [0, 1, 2].map((car) => {
  const result = [];
  for (const end of [-1, 1]) {
    const limit = (car === 0 && end === 1) || (car === 2 && end === -1) ? cabEnd : outerEnd;
    const length = limit - innerEnd;
    const count = seatBays(length);
    for (let i = 0; i < count; i++) {
      // Leave space for the vertical grab pole at the end of a long bench.
      const z = end * (innerEnd + ((i + 0.5) * length) / count - (count > 1 && i === count - 1 ? 0.18 : 0));
      for (const side of [-1, 1]) {
        result.push({
          id: `${car}-${end}-${side}-${i}`,
          car, x: side * 1.115, y: TRAIN_DIMS.floorOffsetY + 0.45, z,
          yaw: -side * Math.PI / 2,
        });
      }
    }
  }
  return result;
});

const CAR_S_OFFSETS = Object.freeze([
  TRAIN_DIMS.carPitch,
  0,
  -TRAIN_DIMS.carPitch,
]);

// 配色系统：珍珠银白赛博流线外壳 × 紫荆紫/柳江青双光带 × 《千与千寻》暖木绯红复古车厢
const PALETTE = Object.freeze({
  pearlWhite: 0xf2f5f9,
  pearlSilver: 0xe2e8f1,
  titaniumTrim: 0xc5cfdd,
  roofSilver: 0xdbe2ec,
  graphite: 0x262d3d,
  deepSlate: 0x1b2130,
  bogieRubber: 0x2b303a,
  bogieSteel: 0x5d677a,
  safetyYellow: 0xf4c44e,

  // 赛博发光饰条
  cyberCyan: 0x24e8d8,
  cyberViolet: 0xdf72ff,
  amberCove: 0xffcf78,
  headlightWarm: 0xfff6dc,
  taillightRuby: 0xff2b4a,

  // 《千与千寻》海上列车暖色内饰
  warmCream: 0xf4ead8,
  warmOak: 0xb97b45,
  darkWalnut: 0x6b3f20,
  deepWalnut: 0x4e2d16,
  consoleCharcoal: 0x20252f,
  leatherGrip: 0x292d36,
  brass: 0xd8a852,
  velvetCrimson: 0xa83834,
  velvetCrimsonLight: 0xc44c46,
  velvetCrimsonSeam: 0x6d1f1d,
  velvetTeal: 0x246b68,
  velvetTealLight: 0x338782,
  velvetTealSeam: 0x154442,
  sunShadeLinen: 0xe6cfa4,
  milkGlassGlow: 0xffe8b0,
  strapCream: 0xf3e7cf,

  // 贯通折叠风挡
  bellowsDark: 0x242933,
  bellowsRib: 0x363d4c,
});

const PROTO_CACHE = new Map();

// ---------------------------------------------------------------------------
// 几何构建辅助工具（全部受控低分段 + 自动烘焙顶点色）
// ---------------------------------------------------------------------------
function addBox(parts, color, x, y, z, w, h, d, bevel = 0, rot = null) {
  if (bevel > 0) {
    // 轻量倒角双层盒（24 tris 替代 RoundedBoxGeometry 的 392 tris，兼顾饱满体感与低面红线）
    const b = Math.min(w, h, d) * Math.min(bevel, 0.22);
    const core = new THREE.BoxGeometry(Math.max(0.01, w - b), h, Math.max(0.01, d - b));
    const mid = new THREE.BoxGeometry(w, Math.max(0.01, h - b), d);
    parts.push({ geo: core, color, pos: [x, y, z], rot, disposeSource: true });
    parts.push({ geo: mid, color, pos: [x, y, z], rot, disposeSource: true });
    return;
  }
  const geo = new THREE.BoxGeometry(w, h, d);
  parts.push({ geo, color, pos: [x, y, z], rot, disposeSource: true });
}

function addCyl(parts, color, x, y, z, rTop, rBot, h, rot = null, segs = 10) {
  const geo = new THREE.CylinderGeometry(rTop, rBot, h, segs);
  parts.push({ geo, color, pos: [x, y, z], rot, disposeSource: true });
}

function addRod(parts, color, a, b, radius, segs = 5) {
  const start = new THREE.Vector3(...a);
  const end = new THREE.Vector3(...b);
  const dir = end.clone().sub(start);
  const len = dir.length();
  if (len < 1e-4) return;
  const mid = start.add(end).multiplyScalar(0.5);
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.normalize()
  );
  const geo = new THREE.CylinderGeometry(radius, radius, len, segs, 1, true);
  parts.push({ geo, color, pos: mid, rot: quat, disposeSource: true });
}

function addSphere(parts, color, x, y, z, r, scale = null, wSeg = 10, hSeg = 7) {
  const geo = new THREE.SphereGeometry(r, wSeg, hSeg);
  parts.push({ geo, color, pos: [x, y, z], scale, disposeSource: true });
}

function makeQuadGeo(p0, p1, p2, p3, uvRect = null) {
  const g = new THREE.BufferGeometry();
  g.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([...p0, ...p1, ...p2, ...p3], 3)
  );
  if (uvRect) {
    const [u0, v0, u1, v1] = uvRect;
    g.setAttribute(
      'uv',
      new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v1], 2)
    );
  } else {
    g.setAttribute(
      'uv',
      new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)
    );
  }
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

/**
 * 放样八边形截面壳体：每站为 [z, halfW, yBottom, yTop, bevelFrac]
 */
function addLoftedShell(parts, color, stations, capStart = true, capEnd = true) {
  const rings = stations.map(([z, w, yBot, yTop, bev = 0.24]) => {
    const b = Math.min(0.18, (yTop - yBot) * bev, w * 0.32);
    return [
      [-w + b, yTop, z],
      [w - b, yTop, z],
      [w, yTop - b, z],
      [w, yBot + b, z],
      [w - b, yBot, z],
      [-w + b, yBot, z],
      [-w, yBot + b, z],
      [-w, yTop - b, z],
    ];
  });

  const positions = [];
  for (let s = 1; s < rings.length; s++) {
    const r0 = rings[s - 1];
    const r1 = rings[s];
    for (let i = 0; i < 8; i++) {
      const n = (i + 1) % 8;
      positions.push(
        ...r0[i], ...r1[i], ...r0[n],
        ...r0[n], ...r1[i], ...r1[n]
      );
    }
  }
  if (capStart) {
    const r = rings[0];
    for (let i = 1; i < 7; i++) {
      positions.push(...r[0], ...r[i], ...r[i + 1]);
    }
  }
  if (capEnd) {
    const r = rings[rings.length - 1];
    for (let i = 1; i < 7; i++) {
      positions.push(...r[0], ...r[i + 1], ...r[i]);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  parts.push({ geo, color, disposeSource: true });
}

/**
 * 构建弧形车顶外壳（沿 Z 扫掠 6 点圆弧断面，兼具真实厚度与内拱顶面）
 */
function addArchedRoof(parts, outerColor, innerColor, zStart, zEnd, halfW, yEave, yCrown, thickness = 0.28) {
  const profile = [
    [-halfW, yEave],
    [-halfW * 0.94, yEave + (yCrown - yEave) * 0.56],
    [-halfW * 0.68, yEave + (yCrown - yEave) * 0.92],
    [0, yCrown],
    [halfW * 0.68, yEave + (yCrown - yEave) * 0.92],
    [halfW * 0.94, yEave + (yCrown - yEave) * 0.56],
    [halfW, yEave],
  ];

  // 外拱顶面
  const outerPos = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const [x0, y0] = profile[i];
    const [x1, y1] = profile[i + 1];
    outerPos.push(
      x0, y0, zStart, x0, y0, zEnd, x1, y1, zEnd,
      x0, y0, zStart, x1, y1, zEnd, x1, y1, zStart
    );
  }
  const gOut = new THREE.BufferGeometry();
  gOut.setAttribute('position', new THREE.Float32BufferAttribute(outerPos, 3));
  gOut.computeVertexNormals();
  parts.push({ geo: gOut, color: outerColor, disposeSource: true });

  // 内拱天花（暖奶油色，朝下法线）
  const yInnerBase = yEave + 0.04;
  const yInnerCrown = yCrown - thickness;
  const innerProfile = [
    [-(halfW - 0.14), yInnerBase],
    [-(halfW - 0.14) * 0.72, yInnerBase + (yInnerCrown - yInnerBase) * 0.82],
    [0, yInnerCrown],
    [(halfW - 0.14) * 0.72, yInnerBase + (yInnerCrown - yInnerBase) * 0.82],
    [halfW - 0.14, yInnerBase],
  ];
  const innerPos = [];
  for (let i = 0; i < innerProfile.length - 1; i++) {
    const [x0, y0] = innerProfile[i];
    const [x1, y1] = innerProfile[i + 1];
    innerPos.push(
      x0, y0, zStart, x1, y1, zEnd, x0, y0, zEnd,
      x0, y0, zStart, x1, y1, zStart, x1, y1, zEnd
    );
  }
  const gIn = new THREE.BufferGeometry();
  gIn.setAttribute('position', new THREE.Float32BufferAttribute(innerPos, 3));
  gIn.computeVertexNormals();
  parts.push({ geo: gIn, color: innerColor, disposeSource: true });

  // 前后檐口封边（防止纸片感）
  const edgePos = [];
  for (const [z, flip] of [[zStart, true], [zEnd, false]]) {
    const pts = [
      [-halfW, yEave],
      [-halfW * 0.68, yCrown - 0.05],
      [halfW * 0.68, yCrown - 0.05],
      [halfW, yEave],
      [halfW - 0.14, yInnerBase],
      [0, yInnerCrown],
      [-(halfW - 0.14), yInnerBase],
    ];
    const tris = [
      [0, 1, 6], [1, 5, 6], [1, 2, 5], [2, 4, 5], [2, 3, 4],
    ];
    for (const [a, b, c] of tris) {
      const pa = pts[a], pb = pts[b], pc = pts[c];
      if (flip) {
        edgePos.push(pa[0], pa[1], z, pc[0], pc[1], z, pb[0], pb[1], z);
      } else {
        edgePos.push(pa[0], pa[1], z, pb[0], pb[1], z, pc[0], pc[1], z);
      }
    }
  }
  const gEdge = new THREE.BufferGeometry();
  gEdge.setAttribute('position', new THREE.Float32BufferAttribute(edgePos, 3));
  gEdge.computeVertexNormals();
  parts.push({ geo: gEdge, color: PALETTE.titaniumTrim, disposeSource: true });
}

// ---------------------------------------------------------------------------
// 共享 CanvasTexture 图集：车身涂装 + 驾驶台数字屏 + LZ-01 鼻徽 + 路线图 + 暖木地板
// ---------------------------------------------------------------------------
// 图集区域定义 (1024 x 1024) -> [u0, v0, u1, v1]（Three.js CanvasTexture flipY = true）
const ATLAS_REGIONS = Object.freeze({
  sideLivery: [0.02, 1 - 202 / 1024, 0.98, 1 - 14 / 1024],
  consoleScreen: [0.02, 1 - 364 / 1024, 676 / 1024, 1 - 216 / 1024],
  noseBadge: [704 / 1024, 1 - 364 / 1024, 1008 / 1024, 1 - 216 / 1024],
  routeStrip: [0.02, 1 - 492 / 1024, 0.98, 1 - 384 / 1024],
  woodFloor: [0.01, 0.01, 0.99, 1 - 524 / 1024],
});

function createTrainAtlasTexture() {
  if (typeof document === 'undefined') {
    const data = new Uint8Array([196, 140, 82, 255]);
    const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const surf = createScaledCanvas2D(1024, 1024);
  if (!surf) {
    const data = new Uint8Array([196, 140, 82, 255]);
    const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }
  const { canvas, ctx } = surf;

  // 1) 车身侧翼涂装牌（0..208）— 珍珠深蓝底 + 青紫赛博细线 + 零 Emoji 纯净中文排版
  const gradSide = ctx.createLinearGradient(0, 12, 1024, 204);
  gradSide.addColorStop(0, '#182235');
  gradSide.addColorStop(0.5, '#22334d');
  gradSide.addColorStop(1, '#182235');
  ctx.fillStyle = gradSide;
  ctx.fillRect(0, 0, 1024, 208);

  ctx.fillStyle = '#24e8d8';
  ctx.fillRect(24, 20, 976, 8);
  ctx.fillStyle = '#df72ff';
  ctx.fillRect(24, 186, 976, 6);

  // 左侧柳江波纹 + 云轨拱桥几何徽章（纯矢量线条）
  ctx.save();
  ctx.strokeStyle = '#24e8d8';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(98, 110, 40, Math.PI * 1.08, Math.PI * 1.92);
  ctx.stroke();
  ctx.strokeStyle = '#df72ff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(52, 126);
  ctx.quadraticCurveTo(78, 106, 104, 124);
  ctx.quadraticCurveTo(126, 140, 146, 120);
  ctx.stroke();
  ctx.fillStyle = '#f5f8fc';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LZ-01', 98, 102);
  ctx.restore();

  ctx.fillStyle = '#f5f9ff';
  ctx.font = 'bold 60px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('龙城云轨 · 1号环线', 174, 86);

  ctx.fillStyle = '#7bf5ea';
  ctx.font = 'bold 26px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('LIUZHOU SKYLINE   |   PANORAMIC MONORAIL', 176, 148);

  // 2a) 车头驾驶台微倾数字速度/线路控制台屏幕（x: 0..688, y: 212..368）
  const gradScreen = ctx.createLinearGradient(0, 212, 688, 368);
  gradScreen.addColorStop(0, '#0a121e');
  gradScreen.addColorStop(1, '#122236');
  ctx.fillStyle = gradScreen;
  ctx.fillRect(0, 212, 688, 156);
  ctx.strokeStyle = '#24e8d8';
  ctx.lineWidth = 3;
  ctx.strokeRect(20, 222, 648, 136);

  // 左侧半圆数字速度表
  ctx.save();
  ctx.strokeStyle = '#243a54';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(124, 304, 54, Math.PI * 0.88, Math.PI * 2.12);
  ctx.stroke();
  ctx.strokeStyle = '#24e8d8';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(124, 304, 54, Math.PI * 0.88, Math.PI * 1.82);
  ctx.stroke();
  ctx.fillStyle = '#eafffd';
  ctx.font = 'bold 42px "Helvetica Neue", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('86', 124, 298);
  ctx.fillStyle = '#7bf5ea';
  ctx.font = 'bold 15px Arial, sans-serif';
  ctx.fillText('KM/H', 124, 330);
  ctx.restore();

  // 右侧线路与自动驾驶遥测区
  ctx.fillStyle = '#9cfcf2';
  ctx.font = 'bold 26px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('龙城云轨 · 1号观光环线', 216, 254);
  ctx.fillStyle = '#e5a4ff';
  ctx.font = 'bold 16px Arial, sans-serif';
  ctx.fillText('AUTO PILOT  ·  LIUZHOU SKYLINE LOOP  ·  01', 216, 282);

  // 迷你发光 8 站进度条
  ctx.fillStyle = '#22455a';
  ctx.fillRect(216, 314, 424, 6);
  ctx.fillStyle = '#24e8d8';
  ctx.fillRect(216, 314, 220, 6);
  for (let i = 0; i < 8; i++) {
    const sx = 224 + i * 58;
    ctx.fillStyle = i <= 3 ? '#24e8d8' : '#df72ff';
    ctx.beginPath();
    ctx.arc(sx, 317, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#b4dce8';
  ctx.font = 'bold 15px "PingFang SC", sans-serif';
  ctx.fillText('百里柳江全景巡航   |   下一停靠站自动进站', 216, 342);

  // 2b) 车头鼻尖发光 LZ-01 徽章（x: 696..1024, y: 212..368）
  ctx.fillStyle = '#111a2b';
  ctx.fillRect(696, 212, 328, 156);
  ctx.strokeStyle = '#24e8d8';
  ctx.lineWidth = 5;
  ctx.strokeRect(712, 224, 288, 132);
  ctx.strokeStyle = '#df72ff';
  ctx.lineWidth = 3;
  ctx.strokeRect(722, 234, 268, 112);
  ctx.fillStyle = '#e8ffff';
  ctx.font = 'bold 58px "Helvetica Neue", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LZ-01', 856, 280);
  ctx.fillStyle = '#7bf5ea';
  ctx.font = 'bold 19px "PingFang SC", sans-serif';
  ctx.fillText('龙城云轨 · SKYLINE', 856, 326);

  // 3) 车厢门洞上方发光横向路线图（378..500）
  ctx.fillStyle = '#fbf3e2';
  ctx.fillRect(0, 378, 1024, 122);
  ctx.strokeStyle = '#6b3f20';
  ctx.lineWidth = 5;
  ctx.strokeRect(18, 386, 988, 106);
  ctx.fillStyle = '#1f6a66';
  ctx.fillRect(46, 444, 932, 7);
  const stops = ['东门湾景', '风情港', '青云西来', '人民广场', '金沙角', '东堤壶东', '窑埠工博', '文庙马鞍山'];
  ctx.textAlign = 'center';
  for (let i = 0; i < stops.length; i++) {
    const sx = 86 + (i * 852) / (stops.length - 1);
    ctx.fillStyle = i % 2 === 0 ? '#24e8d8' : '#df72ff';
    ctx.beginPath();
    ctx.arc(sx, 447, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1c2432';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#2a1f16';
    ctx.font = 'bold 23px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(stops[i], sx, 418);
  }
  ctx.fillStyle = '#6b492c';
  ctx.font = 'bold 18px "PingFang SC", sans-serif';
  ctx.fillText('龙城云轨 1号观光环线   ·   百里柳江全景列车', 512, 476);

  // 4) 下半部（512..1024）：《千与千寻》海上列车暖蜜橡木拼花地板
  ctx.fillStyle = '#b97b42';
  ctx.fillRect(0, 512, 1024, 512);
  const plankCount = 8;
  const plankH = 512 / plankCount;
  const plankTones = ['#c7894c', '#b7793e', '#cc9054', '#b07239', '#c28347', '#bb7d42', '#ca8d52', '#b3753b'];
  for (let i = 0; i < plankCount; i++) {
    const y0 = 512 + i * plankH;
    ctx.fillStyle = plankTones[i % plankTones.length];
    ctx.fillRect(0, y0, 1024, plankH);

    // 柔和木纹曲线
    ctx.strokeStyle = 'rgba(92, 52, 22, 0.22)';
    ctx.lineWidth = 2;
    for (let g = 0; g < 6; g++) {
      const gy = y0 + 8 + g * 9.5;
      ctx.beginPath();
      for (let x = 0; x <= 1024; x += 64) {
        const wave = Math.sin(x * 0.012 + i * 1.9 + g * 0.8) * 2.8;
        if (x === 0) ctx.moveTo(x, gy + wave);
        else ctx.lineTo(x, gy + wave);
      }
      ctx.stroke();
    }

    // 暖金高光细丝
    ctx.strokeStyle = 'rgba(255, 224, 174, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y0 + 4);
    ctx.lineTo(1024, y0 + 4);
    ctx.stroke();

    // 拼接纵缝（错缝排列）
    ctx.fillStyle = 'rgba(68, 38, 16, 0.55)';
    ctx.fillRect(0, y0, 1024, 3);
    const jointX = ((i * 290 + 130) % 860) + 80;
    ctx.fillRect(jointX, y0, 3, plankH);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.name = 'SkyMonorailAtlasTex';
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
}

/**
 * 夜间柔光锥贴图（DataTexture，零 DOM 依赖，AdditiveBlending 替代动态光源）
 */
function createLightConeTexture() {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size; // 横向 0..1
      const v = (y + 0.5) / size; // 纵向 0=近灯源, 1=远端
      const halfW = 0.16 + 0.34 * v;
      const lat = Math.min(1, Math.abs(u - 0.5) / Math.max(0.01, halfW));
      const side = Math.pow(Math.max(0, 1 - lat * lat), 1.4);
      const near = Math.min(1, v / 0.08);
      const far = Math.pow(1 - v, 1.55);
      const alpha = Math.max(0, Math.min(1, side * near * far));
      const idx = (y * size + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(alpha * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.name = 'SkyMonorailLightConeTex';
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// 公共构件生成器（转向架裙板 / 门框与窗柱 / 内饰座椅 / 扶手吊环 / 静谧乘客剪影）
// ---------------------------------------------------------------------------

/**
 * 跨座式单轨底部裙板与转向架包覆（真实环抱 1.2m 宽轨道梁，内净空 ±0.68m）
 */
function addStraddleBogieSkirts(bodyParts, zStart, zEnd, isLead) {
  const len = zEnd - zStart;
  const zMid = (zStart + zEnd) * 0.5;
  const bogieZs = [-TRAIN_DIMS.bogieHalfSpan, TRAIN_DIMS.bogieHalfSpan];

  // 地板结构底盘（y = 0.36..0.54，高于 beamTopY = 0 留出转向架走行轮空间）
  addBox(bodyParts, PALETTE.deepSlate, 0, 0.44, zMid, 2.94, 0.16, len - 0.12);
  addBox(bodyParts, PALETTE.titaniumTrim, 0, 0.51, zMid, 3.04, 0.06, len - 0.08);

  // 左右跨座式裙板（包覆 1.2m 梁体两侧，外侧倾斜收口，真实 3D 厚度）
  for (const s of [-1, 1]) {
    // 上裙体（紧接车体腰线下方）
    addBox(bodyParts, PALETTE.pearlSilver, s * 1.46, 0.16, zMid, 0.18, 0.56, len - 0.16, 0.15);
    // 下内收导流裙板（跨抱梁侧 y = -0.78..0.0）
    addBox(bodyParts, PALETTE.titaniumTrim, s * 1.28, -0.34, zMid, 0.16, 0.68, len - 0.48, 0.12, [0, 0, s * -0.24]);
    // 梁侧内护板（清晰可见跨座凹槽，距梁面留 0.08m 净空）
    addBox(bodyParts, PALETTE.deepSlate, s * 0.78, -0.26, zMid, 0.14, 0.88, len - 0.52);

    // 前后转向架走行轮罩 + 机械浮雕检修筋 + 水平导向轮细节
    for (const bz of bogieZs) {
      if (bz < zStart + 0.6 || bz > zEnd - 0.6) continue;
      // 外部轮罩机械检修舱浮雕与垂向减振连杆
      addBox(bodyParts, PALETTE.deepSlate, s * 1.49, -0.02, bz, 0.14, 0.44, 2.24);
      addBox(bodyParts, PALETTE.bogieSteel, s * 1.54, -0.02, bz, 0.05, 0.34, 1.98);
      for (const dz of [-0.74, 0, 0.74]) {
        addBox(bodyParts, PALETTE.graphite, s * 1.56, -0.02, bz + dz, 0.03, 0.30, 0.09);
      }
      addBox(bodyParts, PALETTE.titaniumTrim, s * 1.56, 0.14, bz, 0.04, 0.06, 2.12);

      // 转向架侧梁架构
      addBox(bodyParts, PALETTE.bogieSteel, s * 1.06, -0.18, bz, 0.28, 0.34, 2.15, 0.1);
      // 水平导向轮与稳定轮（跨座单轨标志性结构）
      for (const dz of [-0.72, 0.72]) {
        addCyl(bodyParts, PALETTE.bogieRubber, s * 0.84, -0.22, bz + dz, 0.22, 0.22, 0.14, null, 8);
        addCyl(bodyParts, PALETTE.bogieRubber, s * 0.84, -0.58, bz + dz, 0.19, 0.19, 0.12, null, 8);
      }
      // 空气弹簧减震包
      addCyl(bodyParts, PALETTE.bogieRubber, s * 1.02, 0.16, bz, 0.22, 0.24, 0.24, null, 8);
    }
  }

  // 中央主走行胶轮（隐藏在底盘梁顶槽内，近看梁顶接缝极真实）
  for (const bz of bogieZs) {
    if (bz < zStart + 0.6 || bz > zEnd - 0.6) continue;
    for (const dz of [-0.56, 0.56]) {
      addCyl(bodyParts, PALETTE.bogieRubber, 0, 0.20, bz + dz, 0.34, 0.34, 0.26, [0, 0, Math.PI / 2], 12);
    }
  }

  // 车头前导流底裙
  if (isLead) {
    addLoftedShell(
      bodyParts,
      PALETTE.titaniumTrim,
      [
        [2.784, 1.318, -0.66, 0.43, 0.12],
        [3.012, 1.439, -0.624, 0.436, 0.13],
        [3.12, 1.514, -0.557, 0.44, 0.17],
        [4.35, 1.32, -0.34, 0.44, 0.22],
        [5.25, 1.04, -0.16, 0.44, 0.24],
        [5.56, 0.72, 0.04, 0.46, 0.25],
      ],
      false,
      true
    );
  }
}

/**
 * 车厢侧壁、3D 全景窗框、加厚核桃木窗台、复古遮阳帘盒、奶白玻璃壁灯与双色赛博光带
 * 注：平直全景侧窗玻璃交由 flatGlassInst（与 12 扇移门玻璃合一）渲染，严控 Draw Call！
 */
function addSideWallsAndWindows(bodyParts, glowParts, liveryParts, interiorParts, zBack, zFront, mullionZs) {
  const halfW = TRAIN_DIMS.halfWidth; // 1.55
  const wallThick = 0.14;
  const doorHalf = TRAIN_DIMS.doorWidth * 0.5; // 1.00
  const yFloor = TRAIN_DIMS.floorOffsetY; // 0.55
  const ySill = TRAIN_DIMS.windowBottomY; // 1.25
  const yWinTop = TRAIN_DIMS.windowTopY; // 3.15
  const wallMidX = halfW - wallThick * 0.5; // 1.48

  const wallSpans = [
    [zBack, -doorHalf],
    [doorHalf, zFront],
  ];

  for (const s of [-1, 1]) {
    for (const [za, zb] of wallSpans) {
      const spanLen = zb - za;
      if (spanLen < 0.2) continue;
      const zc = (za + zb) * 0.5;

      // 实心 3D 外壳下墙（珍珠白）
      addBox(bodyParts, PALETTE.pearlWhite, s * wallMidX, (yFloor + ySill) * 0.5, zc, wallThick, ySill - yFloor, spanLen);
      // 车内暖橡木护墙板 + 加厚深核桃木观景窗台板（含凸沿倒角，极具日式电车质感！）
      addBox(bodyParts, PALETTE.warmOak, s * (halfW - wallThick - 0.015), (yFloor + ySill) * 0.5, zc, 0.03, ySill - yFloor - 0.04, spanLen - 0.04);
      addBox(interiorParts, PALETTE.darkWalnut, s * (halfW - wallThick - 0.045), ySill - 0.028, zc, 0.12, 0.056, spanLen);
      addBox(interiorParts, PALETTE.deepWalnut, s * (halfW - wallThick - 0.095), ySill - 0.058, zc, 0.03, 0.025, spanLen - 0.04);

      // 窗顶暖米色复古遮阳帘盒（上沿留出 1.74m 超高视野，营造《千与千寻》柔暖窗楣！）
      addBox(interiorParts, PALETTE.darkWalnut, s * (halfW - wallThick - 0.025), yWinTop - 0.04, zc, 0.08, 0.06, spanLen - 0.04);
      addBox(interiorParts, PALETTE.sunShadeLinen, s * (halfW - wallThick - 0.012), yWinTop - 0.125, zc, 0.022, 0.13, spanLen - 0.08);
      addBox(interiorParts, PALETTE.brass, s * (halfW - wallThick - 0.025), yWinTop - 0.19, zc, 0.026, 0.018, spanLen - 0.08);

      // 外部黑色全景窗下沿装饰框
      addBox(bodyParts, PALETTE.graphite, s * (halfW + 0.008), ySill - 0.025, zc, 0.03, 0.06, spanLen);

      // 双色赛博流光腰线（上：柳江青 #24e8d8，下：紫荆紫 #df72ff）
      addBox(glowParts, PALETTE.cyberCyan, s * (halfW + 0.016), ySill - 0.085, zc, 0.022, 0.055, spanLen - 0.06);
      addBox(glowParts, PALETTE.cyberViolet, s * (halfW + 0.016), yFloor + 0.14, zc, 0.022, 0.045, spanLen - 0.06);
    }

    // 门洞门槛黄铜防滑条 + 上门眉（y = 2.80..3.18）
    addBox(bodyParts, PALETTE.brass, s * (halfW - 0.07), yFloor + 0.012, 0, 0.18, 0.024, TRAIN_DIMS.doorWidth + 0.08);
    addBox(bodyParts, PALETTE.pearlSilver, s * wallMidX, 2.98, 0, wallThick, 0.36, TRAIN_DIMS.doorWidth + 0.14);
    addBox(glowParts, PALETTE.cyberCyan, s * (halfW + 0.014), 2.84, 0, 0.02, 0.04, TRAIN_DIMS.doorWidth - 0.12);

    // 上窗檐连续结构梁
    const totalLen = zFront - zBack;
    const totalMid = (zFront + zBack) * 0.5;
    addBox(bodyParts, PALETTE.graphite, s * wallMidX, yWinTop + 0.05, totalMid, wallThick, 0.12, totalLen);

    // 车内门洞上方带背光深核桃木框横向路线图（+ 上下柔光灯条）
    const signX = s * (halfW - wallThick - 0.028);
    addBox(interiorParts, PALETTE.deepWalnut, s * (halfW - wallThick - 0.014), 2.985, 0, 0.032, 0.27, 1.88);
    addBox(glowParts, PALETTE.amberCove, signX - s * 0.006, 3.105, 0, 0.016, 0.016, 1.78);
    addBox(glowParts, PALETTE.amberCove, signX - s * 0.006, 2.865, 0, 0.016, 0.016, 1.78);
    const signPts =
      s > 0
        ? [
            [signX, 2.88, -0.88],
            [signX, 2.88, 0.88],
            [signX, 3.09, 0.88],
            [signX, 3.09, -0.88],
          ]
        : [
            [signX, 2.88, 0.88],
            [signX, 2.88, -0.88],
            [signX, 3.09, -0.88],
            [signX, 3.09, 0.88],
          ];
    liveryParts.push({
      geo: makeQuadGeo(signPts[0], signPts[1], signPts[2], signPts[3], ATLAS_REGIONS.routeStrip),
      keepUv: true,
      disposeSource: true,
    });

    // 外部左右两侧车身涂装铭牌（「龙城云轨 · 1号环线 | LIUZHOU SKYLINE」，双侧均正向不镜像！）
    for (const plaqueZ of [-3.35, 2.15]) {
      if (plaqueZ - 1.15 < zBack || plaqueZ + 1.15 > zFront) continue;
      const px = s * (halfW + 0.018);
      const pw = 1.02;
      const y0 = 0.78;
      const y1 = 1.14;
      const pts =
        s > 0
          ? [
              [px, y0, plaqueZ + pw],
              [px, y0, plaqueZ - pw],
              [px, y1, plaqueZ - pw],
              [px, y1, plaqueZ + pw],
            ]
          : [
              [px, y0, plaqueZ - pw],
              [px, y0, plaqueZ + pw],
              [px, y1, plaqueZ + pw],
              [px, y1, plaqueZ - pw],
            ];
      liveryParts.push({
        geo: makeQuadGeo(pts[0], pts[1], pts[2], pts[3], ATLAS_REGIONS.sideLivery),
        keepUv: true,
        disposeSource: true,
      });
    }

    // 细窄深色 3D 窗间立柱 + 复古奶白玻璃壁灯（纯自发光，0 实时光源！）
    for (const mz of mullionZs) {
      const isDoorPost = Math.abs(Math.abs(mz) - doorHalf) < 0.1;
      const postW = isDoorPost ? 0.11 : 0.088;
      const postY0 = isDoorPost ? yFloor : ySill;
      addBox(
        bodyParts,
        PALETTE.graphite,
        s * (halfW - 0.065),
        (postY0 + yWinTop) * 0.5,
        mz,
        0.11,
        yWinTop - postY0,
        postW
      );
      // 柱内侧暖核桃木饰面
      addBox(
        bodyParts,
        PALETTE.warmOak,
        s * (halfW - 0.13),
        (postY0 + yWinTop) * 0.5,
        mz,
        0.025,
        yWinTop - postY0 - 0.06,
        postW * 0.85
      );
      // 窗间柱上的复古黄铜座 + 暖奶白玻璃壁灯（两端端柱除外）
      if (!isDoorPost && Math.abs(mz) < 5.0) {
        const sconceX = s * (halfW - wallThick - 0.045);
        addBox(interiorParts, PALETTE.brass, s * (halfW - wallThick - 0.015), 2.26, mz, 0.026, 0.14, 0.055);
        addBox(interiorParts, PALETTE.brass, sconceX, 2.20, mz, 0.068, 0.032, 0.068);
        addBox(interiorParts, PALETTE.brass, sconceX, 2.38, mz, 0.064, 0.026, 0.064);
        // 奶白玻璃发光灯罩（放进 glowParts，黄昏夜间散发柔和暖辉）
        addCyl(glowParts, PALETTE.milkGlassGlow, sconceX, 2.29, mz, 0.044, 0.038, 0.15, null, 6);
      }
    }
  }

  // 车厢顶部暖琥珀暗槽灯带 + 中央复古顶灯带（《千与千寻》海上列车灵魂暖光！）
  const coveLen = zFront - zBack - 0.4;
  const coveMid = (zFront + zBack) * 0.5;
  for (const s of [-1, 1]) {
    addBox(glowParts, PALETTE.amberCove, s * 0.84, 3.29, coveMid, 0.14, 0.045, coveLen);
  }
  for (const lz of [-3.4, 0.0, 2.2]) {
    if (lz - 0.55 < zBack || lz + 0.55 > zFront) continue;
    addBox(glowParts, PALETTE.amberCove, 0, 3.40, lz, 0.34, 0.035, 1.05);
  }
}

/**
 * 端墙贯通门框（净宽 1.72m × 净高 2.28m，配拱形核桃木门套与黄铜拱心石饰）
 */
function addGangwayEndWall(bodyParts, interiorParts, zEnd) {
  const portalHalfW = 0.86;
  const portalTopY = 2.86;
  const yFloor = TRAIN_DIMS.floorOffsetY;
  const halfW = TRAIN_DIMS.halfWidth;
  const sideW = halfW - portalHalfW;

  for (const s of [-1, 1]) {
    addBox(
      bodyParts,
      PALETTE.pearlSilver,
      s * (portalHalfW + sideW * 0.5),
      (yFloor + 3.22) * 0.5,
      zEnd,
      sideW,
      3.22 - yFloor,
      0.14
    );
    // 门框核桃木立柱门套
    addBox(
      interiorParts,
      PALETTE.darkWalnut,
      s * (portalHalfW + 0.045),
      (yFloor + portalTopY - 0.16) * 0.5,
      zEnd,
      0.09,
      portalTopY - 0.16 - yFloor,
      0.20
    );
    // 拱角斜撑核桃木装饰（柔和圆拱视觉）
    addBox(
      interiorParts,
      PALETTE.darkWalnut,
      s * (portalHalfW - 0.14),
      portalTopY - 0.10,
      zEnd,
      0.34,
      0.09,
      0.20,
      0,
      [0, 0, s * -0.52]
    );
    // 拱肩黄铜细饰线
    addBox(
      interiorParts,
      PALETTE.brass,
      s * (portalHalfW + 0.095),
      (yFloor + portalTopY - 0.12) * 0.5,
      zEnd,
      0.018,
      portalTopY - 0.16 - yFloor,
      0.21
    );
  }
  // 门楣与拱顶核桃木横梁 + 中央黄铜拱心石
  addBox(bodyParts, PALETTE.pearlSilver, 0, (portalTopY + 3.45) * 0.5, zEnd, portalHalfW * 2 + 0.1, 3.45 - portalTopY, 0.14);
  addBox(interiorParts, PALETTE.darkWalnut, 0, portalTopY + 0.04, zEnd, portalHalfW * 2 + 0.16, 0.10, 0.21);
  addBox(interiorParts, PALETTE.brass, 0, portalTopY + 0.04, zEnd, 0.18, 0.13, 0.22);
}

/**
 * 车顶流线空气动力学空调整流舱（楔形收口外壳 + 嵌入式深色进气格栅百叶）
 */
function addRoofPods(bodyParts, podZs) {
  for (const z of podZs) {
    // 4 站流线梯形整流罩
    addLoftedShell(
      bodyParts,
      PALETTE.roofSilver,
      [
        [z - 1.38, 0.56, 3.82, 3.92, 0.26],
        [z - 0.92, 0.82, 3.80, 4.02, 0.26],
        [z + 0.92, 0.82, 3.80, 4.02, 0.26],
        [z + 1.38, 0.56, 3.82, 3.92, 0.26],
      ],
      true,
      true
    );
    // 顶部凹槽格栅框架与 5 道钛灰百叶
    addBox(bodyParts, PALETTE.deepSlate, 0, 4.015, z, 1.12, 0.025, 1.72);
    const slats = new Relief();
    for (let i = -3; i <= 3; i++) {
      const a = z + i * 0.231;
      slats.strip(
        [
          [-0.495, 4.029, a],
          [0.495, 4.029, a],
        ],
        [0, 0.014, 0.105],
        PALETTE.titaniumTrim,
        2,
      );
    }
    bodyParts.push({ geo: slats.geometry(), disposeSource: true });
    for (const s of [-1, 1]) {
      addBox(bodyParts, PALETTE.graphite, s * 0.78, 3.92, z, 0.04, 0.07, 1.68);
    }
  }
}

/**
 * 构建一排精雕复古绒面观景长椅（分段坐垫/靠背竖筋 + 核桃木踢脚底座 + 暖气格栅 + 弧形黄铜扶手）
 */
function addSideBench(interiorParts, xSideSign, zStart, zEnd, velvetColor, velvetHighlight, seamColor) {
  const len = zEnd - zStart;
  const zMid = (zStart + zEnd) * 0.5;
  const yFloor = TRAIN_DIMS.floorOffsetY;
  const seatCenterX = xSideSign * 1.16;
  const backCenterX = xSideSign * 1.34;
  const frontFaceX = xSideSign * 0.96;

  // 1. 核桃木踢脚底座 + 底部深色嵌入式暖气散热格栅
  addBox(interiorParts, PALETTE.darkWalnut, seatCenterX, yFloor + 0.17, zMid, 0.40, 0.32, len - 0.04);
  addBox(interiorParts, PALETTE.deepWalnut, frontFaceX, yFloor + 0.045, zMid, 0.04, 0.09, len - 0.06);
  addBox(interiorParts, PALETTE.consoleCharcoal, frontFaceX - xSideSign * 0.006, yFloor + 0.18, zMid, 0.02, 0.13, len - 0.26);
  addBox(interiorParts, PALETTE.brass, frontFaceX - xSideSign * 0.014, yFloor + 0.18, zMid, 0.012, 0.018, len - 0.30);

  // 2. 饱满复古丝绒坐垫（含前端圆润托腿沿）与靠背
  addBox(interiorParts, velvetColor, seatCenterX - xSideSign * 0.02, yFloor + 0.39, zMid, 0.46, 0.12, len - 0.02);
  addBox(interiorParts, velvetHighlight, frontFaceX - xSideSign * 0.025, yFloor + 0.40, zMid, 0.06, 0.09, len - 0.04);
  addBox(interiorParts, velvetHighlight, backCenterX, yFloor + 0.68, zMid, 0.11, 0.44, len - 0.04);
  // 顶部深核桃木靠背沿
  addBox(interiorParts, PALETTE.darkWalnut, backCenterX, yFloor + 0.92, zMid, 0.13, 0.048, len);

  // 3. 分段座格压线筋（约每 0.92m 一道，凸显日式精致软包格栅，绝非平滑方砖！）
  const bayCount = seatBays(len);
  for (let b = 1; b < bayCount; b++) {
    const bz = zStart + (b * len) / bayCount;
    // Piping is visible only on the fabric side.
    const piping = new Relief(),
      sx = seatCenterX - xSideSign * 0.02,
      bx = backCenterX - xSideSign * 0.063;
    piping.strip(
      [
        [sx - 0.225, yFloor + 0.456, bz],
        [sx + 0.225, yFloor + 0.456, bz],
      ],
      [0, 0, 0.022],
      seamColor,
      2,
    );
    piping.strip(
      [
        [bx, yFloor + 0.47, bz],
        [bx, yFloor + 0.89, bz],
      ],
      [0, 0, 0.022],
      seamColor,
      -xSideSign,
    );
    interiorParts.push({ geo: piping.geometry(), disposeSource: true });
  }

  // 4. 两端深核桃木端板 + 弧形黄铜扶手
  for (const dz of [zStart + 0.04, zEnd - 0.04]) {
    addBox(interiorParts, PALETTE.deepWalnut, seatCenterX, yFloor + 0.44, dz, 0.46, 0.52, 0.055);
    addRod(
      interiorParts,
      PALETTE.brass,
      [xSideSign * 0.94, yFloor + 0.46, dz],
      [xSideSign * 0.94, yFloor + 0.72, dz],
      0.016,
      4
    );
    addRod(
      interiorParts,
      PALETTE.brass,
      [xSideSign * 0.94, yFloor + 0.72, dz],
      [xSideSign * 1.36, yFloor + 0.91, dz],
      0.017,
      4
    );
  }
}

/**
 * 车厢内黄铜立柱扶手 + 顶棚抓杆 + 复古吊环
 */
function addPolesAndStraps(interiorParts, poleZs, strapZs) {
  const yFloor = TRAIN_DIMS.floorOffsetY;
  const railY = 2.66;
  const railX = 0.78;

  for (const s of [-1, 1]) {
    const zMin = Math.min(...poleZs, ...strapZs) - 0.35;
    const zMax = Math.max(...poleZs, ...strapZs) + 0.35;
    // 顶部纵向黄铜抓杆
    addRod(interiorParts, PALETTE.brass, [s * railX, railY, zMin], [s * railX, railY, zMax], 0.02, 5);

    // 垂直扶手立柱（位于门洞两侧安全缓冲位，不挡走廊与视野）
    for (const pz of poleZs) {
      addRod(interiorParts, PALETTE.brass, [s * 0.94, yFloor, pz], [s * 0.94, 3.22, pz], 0.022, 5);
      // 底座法兰盘
      addBox(interiorParts, PALETTE.darkWalnut, s * 0.94, yFloor + 0.02, pz, 0.095, 0.04, 0.095);
    }

    // 复古垂挂吊环（低分段圆环 + 皮革系带）
    for (const sz of strapZs) {
      addBox(interiorParts, PALETTE.darkWalnut, s * railX, railY - 0.11, sz, 0.016, 0.18, 0.024);
      const ringGeo = new THREE.TorusGeometry(0.062, 0.013, 3, 7);
      ringGeo.rotateY(Math.PI / 2);
      interiorParts.push({
        geo: ringGeo,
        color: PALETTE.strapCream,
        pos: [s * railX, railY - 0.25, sz],
        disposeSource: true,
      });
    }
  }
}

// ---------------------------------------------------------------------------
// 车头车厢原型（Car 0 / 旋转 180° 复用为 Car 2）
// ---------------------------------------------------------------------------
// Lamp lenses follow the changing width of the nose. The two lead cars
// share a shell but use different light colours when the train reverses.
function addTrainMask(body, frontGlow, rearGlow, arc) {
  const surround=new Relief(), front=new Relief(), rear=new Relief();
  const top=arc.map(([, , x,z])=>[x,3.155,z+.022]);
  const bottom=arc.map(([x,z])=>[x,1.174,z+.016]);
  surround.strip(top,[0,-.119,.053],PALETTE.graphite,3);
  surround.strip(bottom,[0,.062,-.025],PALETTE.graphite,3);
  for(const s of [-1,1]){
    const p=(x,y,z)=>[s*x,y,z];
    const hull=[p(.406,.721,5.779),p(.654,.757,5.726),p(.912,.812,5.493),p(1.146,.944,5.159)];
    surround.strip(hull,[0,.211,0],PALETTE.deepSlate,3);
    surround.strip(hull,[0,-.048,-.006],PALETTE.titaniumTrim,3);
    const main=hull.map(([x,y,z])=>[x,y+.041,z+.012]);
    const brow=hull.map(([x,y,z])=>[x,y+.155,z+.015]);
    for(const [lamp,col,edge] of [[front,PALETTE.headlightWarm,PALETTE.cyberCyan],[rear,PALETTE.taillightRuby,PALETTE.cyberViolet]]){
      lamp.strip(main,[0,.071,0],col,3);
      lamp.strip(brow,[0,.032,0],edge,3);
      lamp.strip([p(1.572,1.178,3.126),p(1.41,1.124,4.503),p(1.173,1.101,5.169)],[0,.042,0],PALETTE.cyberCyan,s);
      lamp.strip([p(1.572,.669,3.126),p(1.41,.654,4.503),p(1.173,.66,5.169)],[0,.036,0],PALETTE.cyberViolet,s);
    }
    for(let i=0;i<3;i++){
      const z=3.321+i*.127, x=1.57-i*.017;
      surround.strip([p(x,.783,z),p(x-.012,.972,z+.086)],[0,0,.068],PALETTE.bogieSteel,s);
    }
    const lip=[p(.29,.546,5.771),p(.549,.498,5.709),p(.943,.482,5.365),p(1.27,.459,4.749)];
    surround.strip(lip,[0,.084,.018],PALETTE.graphite,3);
    front.strip(lip,[0,.022,.03],PALETTE.cyberCyan,3);
    rear.strip(lip,[0,.022,.03],PALETTE.taillightRuby,3);
  }
  for(const [parts,relief] of [[body,surround],[frontGlow,front],[rearGlow,rear]]) parts.push({geo:relief.geometry(),disposeSource:true});
}

function buildLeadCarGeometries() {
  const body = [];
  const windshield = [];
  const frontGlow = [];
  const rearGlow = [];
  const livery = [];
  const interior = [];

  const halfL = TRAIN_DIMS.carLength * 0.5; // 5.70
  const halfW = TRAIN_DIMS.halfWidth; // 1.55
  const yFloor = TRAIN_DIMS.floorOffsetY; // 0.55

  // 1. 跨座式底盘与转向架裙板（z = -5.70 .. +3.10 + 流线鼻底裙）
  addStraddleBogieSkirts(body, -halfL, 3.1, true);

  // 2. 车厢主段侧墙、加厚核桃木窗台、复古遮阳帘盒、壁灯、涂装牌与双色赛博光带
  const mullionZs = [-5.58, -3.38, -1.04, 1.04, 3.10];
  addSideWallsAndWindows(body, frontGlow, livery, interior, -halfL, 3.10, mullionZs);
  // Car 2 复用同款侧壁与壁灯光带
  const rearGlowMirror = [];
  addSideWallsAndWindows([], rearGlowMirror, [], [], -halfL, 3.10, mullionZs);
  rearGlow.push(...rearGlowMirror);

  // 3. 后端拱形核桃木贯通门框（z = -5.63）
  addGangwayEndWall(body, interior, -halfL + 0.07);

  // 4. 弧形车顶 + 顶置流线空调整流舱（z = -5.70 .. +3.45）
  addArchedRoof(body, PALETTE.pearlWhite, PALETTE.warmCream, -halfL, 3.45, halfW, 3.15, 3.85, 0.42);
  addRoofPods(body, [-3.35, 1.85]);

  // 5. 流线空气动力学车头鼻锥（z = +3.10 .. +5.70）
  // 5a. 前舱中空结构（z = 3.10..4.68：底盘承托板 + 左右弧形颊壁，彻底杜绝实心白壳掩埋地板与驾驶台！）
  addLoftedShell(
    body,
    PALETTE.deepSlate,
    [
      [3.10, 1.50, 0.42, 0.53, 0.16],
      [4.00, 1.42, 0.42, 0.53, 0.16],
      [4.72, 1.26, 0.42, 0.53, 0.18],
    ],
    false,
    false
  );
  for (const s of [-1, 1]) {
    // 两侧流线收窄外颊壁（衔接侧墙 ±1.55 至鼻锥 ±1.30，中间完全留空给前座与驾驶台）
    addBox(body, PALETTE.pearlWhite, s * 1.40, 0.86, 3.92, 0.14, 0.80, 1.68, 0, [0, s * -0.14, 0]);
    addBox(body, PALETTE.warmOak, s * 1.32, 0.86, 3.90, 0.03, 0.72, 1.56, 0, [0, s * -0.14, 0]);
    addBox(interior, PALETTE.darkWalnut, s * 1.29, 1.22, 3.90, 0.12, 0.056, 1.60, 0, [0, s * -0.14, 0]);
  }
  // 实心空气动力学鼻尖（仅从驾驶台前方 z = 4.68 起向外收拢，顶高 y <= 1.18m 绝不穿入驾驶台！）
  addLoftedShell(
    body,
    PALETTE.pearlWhite,
    [
      [4.68, 1.32, 0.42, 1.18, 0.24],
      [5.12, 1.12, 0.42, 1.14, 0.26],
      [5.48, 0.90, 0.44, 1.06, 0.28],
      [5.70, 0.64, 0.48, 0.94, 0.28],
    ],
    true,
    true
  );

  // 5b. 车头前脸深石墨面罩与保险杠唇边
  addLoftedShell(
    body,
    PALETTE.graphite,
    [
      [5.20, 1.04, 0.48, 1.02, 0.22],
      [5.64, 0.72, 0.50, 0.92, 0.25],
      [5.76, 0.54, 0.54, 0.86, 0.26],
    ],
    false,
    true
  );

  // 5c. 流线鼻顶额眉 + 赛博发光额眉灯条
  addLoftedShell(
    body,
    PALETTE.pearlWhite,
    [
      [3.42, 1.48, 3.16, 3.85, 0.28],
      [3.76, 1.38, 3.16, 3.64, 0.28],
      [4.12, 1.24, 3.14, 3.38, 0.28],
    ],
    false,
    true
  );
  addBox(body, PALETTE.deepSlate, 0, 3.26, 4.08, 1.56, 0.16, 0.08, 0, [-0.52, 0, 0]);
  addBox(frontGlow, PALETTE.cyberCyan, 0, 3.27, 4.12, 1.32, 0.055, 0.03, 0, [-0.52, 0, 0]);
  addBox(rearGlow, PALETTE.cyberViolet, 0, 3.27, 4.12, 1.32, 0.055, 0.03, 0, [-0.52, 0, 0]);

  // 5d. 左右精雕流线 A 柱（外石墨结构骨 + 内侧暖核桃木饰边）+ 双层赛博眉灯 + 外部双雨刮器
  for (const s of [-1, 1]) {
    addRod(body, PALETTE.graphite, [s * 1.38, 1.20, 4.42], [s * 1.24, 3.18, 4.02], 0.068, 8);
    addRod(interior, PALETTE.darkWalnut, [s * 1.31, 1.22, 4.38], [s * 1.18, 3.15, 3.98], 0.038, 6);
    // 外部前风挡双雨刮器（贴伏停驻于风挡下沿 y = 1.20..1.31m，勾勒精致前缘且绝不遮挡轨道与地平线！）
    addCyl(body, PALETTE.deepSlate, s * 0.30, 1.20, 5.38, 0.030, 0.036, 0.045, null, 6);
    addRod(body, PALETTE.consoleCharcoal, [s * 0.30, 1.22, 5.38], [s * 0.68, 1.28, 5.20], 0.011, 5);
    addRod(body, PALETTE.bogieRubber, [s * 0.42, 1.23, 5.32], [s * 0.98, 1.31, 4.96], 0.014, 5);
  }

  // 车头中央赛博 V 型标识灯带 + 发光 LZ-01 鼻尖徽章（严格朝向 +Z 正面不镜像！）
  addRod(frontGlow, PALETTE.cyberCyan, [-0.56, 0.66, 5.66], [0, 0.56, 5.78], 0.024, 6);
  addRod(frontGlow, PALETTE.cyberCyan, [0, 0.56, 5.78], [0.56, 0.66, 5.66], 0.024, 6);
  addRod(rearGlow, PALETTE.taillightRuby, [-0.56, 0.66, 5.66], [0, 0.56, 5.78], 0.024, 6);
  addRod(rearGlow, PALETTE.taillightRuby, [0, 0.56, 5.78], [0.56, 0.66, 5.66], 0.024, 6);
  addBox(body, PALETTE.deepSlate, 0, 0.77, 5.74, 0.56, 0.22, 0.05, 0, [-0.28, 0, 0]);
  livery.push({
    geo: makeQuadGeo(
      [-0.26, 0.68, 5.799],
      [0.26, 0.68, 5.799],
      [0.26, 0.86, 5.796],
      [-0.26, 0.86, 5.796],
      ATLAS_REGIONS.noseBadge,
    ),
    keepUv: true,
    disposeSource: true,
  });

  // 5e. 巨幅曲面全景前风挡玻璃（6 段水平弧面 + 俯仰流线，极清透不遮挡视野！）
  const wArc = [
    [-1.49, 3.10, -1.42, 3.10],
    [-1.34, 4.44, -1.22, 4.02],
    [-0.68, 5.20, -0.62, 4.24],
    [0.0, 5.42, 0.0, 4.30],
    [0.68, 5.20, 0.62, 4.24],
    [1.34, 4.44, 1.22, 4.02],
    [1.49, 3.10, 1.42, 3.10],
  ];
  addTrainMask(body, frontGlow, rearGlow, wArc);
  for (let i = 0; i < wArc.length - 1; i++) {
    const [bx0, bz0, tx0, tz0] = wArc[i];
    const [bx1, bz1, tx1, tz1] = wArc[i + 1];
    windshield.push({
      geo: makeQuadGeo(
        [bx0, 1.18, bz0],
        [bx1, 1.18, bz1],
        [tx1, 3.16, tz1],
        [tx0, 3.16, tz0]
      ),
      disposeSource: true,
    });
  }

  // 6. 暖蜜橡木拼花地板（严格 +Y 朝上绕序 + yFloor + 0.012 防 Z-fighting，木纹纵向延伸全车厢）
  const woodY = yFloor + 0.012;
  livery.push({
    geo: makeQuadGeo(
      [-1.42, woodY, -halfL + 0.06],
      [-1.42, woodY, 3.30],
      [1.42, woodY, 3.30],
      [1.42, woodY, -halfL + 0.06],
      ATLAS_REGIONS.woodFloor
    ),
    keepUv: true,
    disposeSource: true,
  });
  livery.push({
    geo: makeQuadGeo(
      [-1.40, woodY, 3.30],
      [-1.06, woodY, 5.05],
      [1.06, woodY, 5.05],
      [1.40, woodY, 3.30],
      ATLAS_REGIONS.woodFloor
    ),
    keepUv: true,
    disposeSource: true,
  });

  // 7. 车厢内饰（LOD0 完整细节，>110m 自动隐藏；零假人，纯净留给真实玩家！）
  // 7a. 车头专属全景观景双人卡座（分段软包压线 + 深核桃木底柜 + 黄铜扶手，正对巨幅前风挡！）
  addBox(interior, PALETTE.darkWalnut, 0, yFloor + 0.17, 2.88, 1.72, 0.34, 0.56);
  addBox(interior, PALETTE.consoleCharcoal, 0, yFloor + 0.17, 3.165, 1.44, 0.14, 0.02);
  addBox(interior, PALETTE.velvetCrimson, 0, yFloor + 0.39, 2.94, 1.78, 0.12, 0.58);
  addBox(interior, PALETTE.velvetCrimsonLight, 0, yFloor + 0.40, 3.22, 1.74, 0.09, 0.06);
  addBox(interior, PALETTE.velvetCrimsonLight, 0, yFloor + 0.68, 2.66, 1.74, 0.44, 0.12);
  addBox(interior, PALETTE.velvetCrimsonSeam, 0, yFloor + 0.452, 2.94, 0.03, 0.012, 0.56);
  addBox(interior, PALETTE.velvetCrimsonSeam, 0, yFloor + 0.68, 2.724, 0.03, 0.42, 0.014);
  addBox(interior, PALETTE.darkWalnut, 0, yFloor + 0.91, 2.66, 1.78, 0.05, 0.14);
  for (const s of [-1, 1]) {
    addBox(interior, PALETTE.deepWalnut, s * 0.89, yFloor + 0.46, 2.92, 0.06, 0.54, 0.62);
    addRod(interior, PALETTE.brass, [s * 0.89, yFloor + 0.74, 2.66], [s * 0.89, yFloor + 0.74, 3.20], 0.017);
  }

  // 7b. 日式观光电车精雕全景驾驶台（完全高于鼻壳 y >= 1.21m，屏幕严格浮出机匣表面零遮挡！）
  // 下部深核桃木台身（立于暖木地板 y = 0.55..1.21，配暗槽面板与黄铜踢脚线）
  addBox(interior, PALETTE.deepWalnut, 0, yFloor + 0.33, 4.60, 2.08, 0.66, 0.44);
  addBox(interior, PALETTE.darkWalnut, 0, yFloor + 0.34, 4.37, 1.72, 0.48, 0.03);
  addBox(interior, PALETTE.brass, 0, yFloor + 0.05, 4.38, 2.02, 0.05, 0.04);
  // 全宽哑光炭黑防眩仪表台顶盖（y = 1.21..1.27，向前延展至风挡下沿，零白壳穿帮！）
  addBox(interior, PALETTE.consoleCharcoal, 0, 1.24, 4.68, 2.26, 0.06, 0.68);
  addBox(interior, PALETTE.consoleCharcoal, 0, 1.225, 5.12, 1.76, 0.05, 0.34);
  // 面向乘客的深核桃木台缘压条
  addBox(interior, PALETTE.darkWalnut, 0, 1.24, 4.32, 2.28, 0.075, 0.065);
  // 中央微倾数字速度/线路控制台机匣（中心 y=1.31, z=4.68, 绕X转 -0.56 rad，上表面法线 n=(0,+0.847,-0.531)）
  addBox(interior, PALETTE.consoleCharcoal, 0, 1.31, 4.68, 1.08, 0.05, 0.30, 0, [-0.56, 0, 0]);
  addBox(interior, PALETTE.brass, 0, 1.275, 4.52, 1.08, 0.022, 0.026);
  // 发光数字控制台屏（沿法线向外浮出 0.017m 严防机匣遮挡，顶高 1.41m 远低于 1.79m 坐姿视线！）
  livery.push({
    geo: makeQuadGeo(
      [0.49, 1.279, 4.552],
      [-0.49, 1.279, 4.552],
      [-0.49, 1.412, 4.764],
      [0.49, 1.412, 4.764],
      ATLAS_REGIONS.consoleScreen
    ),
    keepUv: true,
    disposeSource: true,
  });
  // 台面前沿赛博发光饰条 + 左右复古控制面板与暖琥珀指示灯（全部清晰立于 y = 1.27m 台面之上）
  addBox(frontGlow, PALETTE.cyberCyan, 0, 1.275, 4.98, 1.26, 0.018, 0.032);
  addBox(rearGlow, PALETTE.cyberViolet, 0, 1.275, 4.98, 1.26, 0.018, 0.032);
  for (const s of [-1, 1]) {
    addBox(interior, PALETTE.deepSlate, s * 0.80, 1.285, 4.62, 0.32, 0.04, 0.24);
    addBox(frontGlow, PALETTE.amberCove, s * 0.80, 1.312, 4.62, 0.18, 0.018, 0.07);
    addBox(rearGlow, PALETTE.amberCove, s * 0.80, 1.312, 4.62, 0.18, 0.018, 0.07);
  }
  // 双黄铜支架安全扶手 + 深色皮质握把（稳稳立于核桃木台缘之上 y = 1.40m，不挡视野！）
  addRod(interior, PALETTE.brass, [-1.02, 1.40, 4.30], [1.02, 1.40, 4.30], 0.018, 5);
  addRod(interior, PALETTE.leatherGrip, [-0.60, 1.40, 4.30], [0.60, 1.40, 4.30], 0.025, 5);
  for (const s of [-1, 1]) {
    addRod(interior, PALETTE.brass, [s * 1.02, 1.40, 4.30], [s * 1.16, 1.40, 4.56], 0.017, 5);
    addRod(interior, PALETTE.brass, [s * 1.16, 1.26, 4.56], [s * 1.16, 1.40, 4.56], 0.017, 5);
    addRod(interior, PALETTE.brass, [s * 0.66, 1.26, 4.30], [s * 0.66, 1.40, 4.30], 0.017, 5);
  }

  // 7c. 两侧复古绒面长椅（避开中央 2.0m 门洞与车头观景座，零假人！）
  addSideBench(interior, 1, -outerEnd, -innerEnd, PALETTE.velvetCrimson, PALETTE.velvetCrimsonLight, PALETTE.velvetCrimsonSeam);
  addSideBench(interior, -1, -outerEnd, -innerEnd, PALETTE.velvetTeal, PALETTE.velvetTealLight, PALETTE.velvetTealSeam);
  addSideBench(interior, 1, innerEnd, cabEnd, PALETTE.velvetTeal, PALETTE.velvetTealLight, PALETTE.velvetTealSeam);
  addSideBench(interior, -1, innerEnd, cabEnd, PALETTE.velvetCrimson, PALETTE.velvetCrimsonLight, PALETTE.velvetCrimsonSeam);

  // 7d. 扶手立柱与复古吊环
  addPolesAndStraps(interior, [-4.95, -1.16, 1.16], [-4.1, -2.9, -1.7, 1.6]);

  return {
    body: markShared(mergeWithVertexColors(body, { name: 'LeadCarBody' })),
    windshield: markShared(mergeWithVertexColors(windshield, { name: 'LeadCarWindshield' })),
    frontGlow: markShared(mergeWithVertexColors(frontGlow, { name: 'LeadFrontGlow' })),
    rearGlow: markShared(mergeWithVertexColors(rearGlow, { name: 'LeadRearGlow' })),
    livery: markShared(mergeWithVertexColors(livery, { name: 'LeadCarLiveryFloor' })),
    interior: markShared(mergeWithVertexColors(interior, { name: 'LeadCarInterior' })),
  };
}

// ---------------------------------------------------------------------------
// 中段全景观光车原型（Car 1）
// ---------------------------------------------------------------------------
function buildMidCarGeometries() {
  const body = [];
  const glow = [];
  const livery = [];
  const interior = [];

  const halfL = TRAIN_DIMS.carLength * 0.5; // 5.70
  const halfW = TRAIN_DIMS.halfWidth; // 1.55
  const yFloor = TRAIN_DIMS.floorOffsetY; // 0.55

  // 1. 跨座式底盘与转向架裙板
  addStraddleBogieSkirts(body, -halfL, halfL, false);

  // 2. 侧墙、加厚核桃木窗台、复古遮阳帘盒、壁灯与双色赛博光带
  const mullionZs = [-5.58, -3.38, -1.04, 1.04, 3.38, 5.58];
  addSideWallsAndWindows(body, glow, livery, interior, -halfL, halfL, mullionZs);

  // 3. 前后两端拱形核桃木贯通门框
  addGangwayEndWall(body, interior, -halfL + 0.07);
  addGangwayEndWall(body, interior, halfL - 0.07);

  // 4. 弧形车顶 + 双顶置流线空调整流舱
  addArchedRoof(body, PALETTE.pearlWhite, PALETTE.warmCream, -halfL, halfL, halfW, 3.15, 3.85, 0.42);
  addRoofPods(body, [-3.15, 3.15]);

  // 5. 贯通整车暖蜜橡木拼花地板（严格 +Y 朝上绕序，全长 -5.64..+5.64 无缝覆盖！）
  const woodY = yFloor + 0.012;
  livery.push({
    geo: makeQuadGeo(
      [-1.42, woodY, -halfL + 0.06],
      [-1.42, woodY, halfL - 0.06],
      [1.42, woodY, halfL - 0.06],
      [1.42, woodY, -halfL + 0.06],
      ATLAS_REGIONS.woodFloor
    ),
    keepUv: true,
    disposeSource: true,
  });

  // 6. 中段宽敞观景长椅（前后左右共 4 组，分段软包压线，零假人！）
  addSideBench(interior, 1, -outerEnd, -innerEnd, PALETTE.velvetCrimson, PALETTE.velvetCrimsonLight, PALETTE.velvetCrimsonSeam);
  addSideBench(interior, -1, -outerEnd, -innerEnd, PALETTE.velvetTeal, PALETTE.velvetTealLight, PALETTE.velvetTealSeam);
  addSideBench(interior, 1, innerEnd, outerEnd, PALETTE.velvetTeal, PALETTE.velvetTealLight, PALETTE.velvetTealSeam);
  addSideBench(interior, -1, innerEnd, outerEnd, PALETTE.velvetCrimson, PALETTE.velvetCrimsonLight, PALETTE.velvetCrimsonSeam);

  // 7. 扶手立柱与垂挂吊环
  addPolesAndStraps(interior, [-4.95, -1.16, 1.16, 4.95], [-4.1, -2.4, 2.4, 4.1]);

  return {
    body: markShared(mergeWithVertexColors(body, { name: 'MidCarBody' })),
    glow: markShared(mergeWithVertexColors(glow, { name: 'MidCarGlow' })),
    livery: markShared(mergeWithVertexColors(livery, { name: 'MidCarLiveryFloor' })),
    interior: markShared(mergeWithVertexColors(interior, { name: 'MidCarInterior' })),
  };
}

// ---------------------------------------------------------------------------
// 电动双开移门原型（单扇门叶，宽 1.00m × 高 2.25m × 实心厚 0.075m）
// 原点位于门叶底部水平中心，面向 +X 外侧（-X 侧通过绕 Y 旋转 180° 复用）
// ---------------------------------------------------------------------------
function buildDoorLeafGeometries() {
  const frame = [];
  const glass = [];
  const w = TRAIN_DIMS.doorWidth * 0.5; // 1.00m
  const h = TRAIN_DIMS.doorHeight; // 2.25m
  const t = 0.072;

  // 下门裙（实心珍珠银 + 内侧暖橡木）
  addBox(frame, PALETTE.pearlSilver, 0, 0.36, 0, t, 0.72, w - 0.02);
  addBox(frame, PALETTE.warmOak, -t * 0.42, 0.36, 0, 0.02, 0.68, w - 0.04);
  // 底部安全黄边与门缝防夹胶条
  addBox(frame, PALETTE.safetyYellow, t * 0.48, 0.09, 0, 0.015, 0.06, w - 0.04);
  addBox(frame, PALETTE.graphite, 0, h * 0.5, -w * 0.5 + 0.02, t + 0.01, h, 0.045);
  addBox(frame, PALETTE.graphite, 0, h * 0.5, w * 0.5 - 0.02, t + 0.01, h, 0.045);
  // 上门框与中横档
  addBox(frame, PALETTE.pearlSilver, 0, h - 0.08, 0, t, 0.16, w - 0.02);
  addBox(frame, PALETTE.graphite, 0, 0.74, 0, t + 0.008, 0.05, w - 0.02);

  // 门叶全景玻璃窗（高 1.38m，与侧窗连成通透视界）
  glass.push({
    geo: makeQuadGeo(
      [0, 0.76, -w * 0.5 + 0.045],
      [0, 0.76, w * 0.5 - 0.045],
      [0, h - 0.16, w * 0.5 - 0.045],
      [0, h - 0.16, -w * 0.5 + 0.045]
    ),
    disposeSource: true,
  });

  return {
    frame: markShared(mergeWithVertexColors(frame, { name: 'DoorLeafFrame' })),
    glass: markShared(mergeWithVertexColors(glass, { name: 'DoorLeafGlass' })),
  };
}

// ---------------------------------------------------------------------------
// 柔性折叠贯通风挡原型（5 道风琴褶皱 + 实心渡桥地板 + 拱形内框，完全封闭无缝隙）
// ---------------------------------------------------------------------------
function buildBellowsGeometry() {
  const parts = [];
  const gapLen = TRAIN_DIMS.carGap + 0.24; // 0.94m（略微嵌入两端车厢门框防止转弯露缝）
  const yFloor = TRAIN_DIMS.floorOffsetY;
  const outerHalfW = 1.04;
  const innerHalfW = 0.88;
  const topY = 3.12;
  const ribs = 5;

  // 实心渡桥地板（走过车厢衔接处脚感平整扎实）
  addBox(parts, PALETTE.darkWalnut, 0, yFloor - 0.03, 0, innerHalfW * 2.08, 0.08, gapLen + 0.12);
  addBox(parts, PALETTE.brass, 0, yFloor + 0.012, 0, innerHalfW * 1.96, 0.012, 0.26);

  // 5 道暗灰风琴褶皱（真实 3D 环框，不阻挡内部通行！）
  for (let i = 0; i < ribs; i++) {
    const z = -gapLen * 0.42 + (i * gapLen * 0.84) / (ribs - 1);
    const isPeak = i % 2 === 0;
    const hw = isPeak ? outerHalfW : outerHalfW - 0.06;
    const hTop = isPeak ? topY : topY - 0.05;
    const ribColor = isPeak ? PALETTE.bellowsRib : PALETTE.bellowsDark;
    const thickZ = 0.14;

    // 两侧立壁
    for (const s of [-1, 1]) {
      addBox(parts, ribColor, s * ((hw + innerHalfW) * 0.5), (yFloor + hTop) * 0.5, z, hw - innerHalfW, hTop - yFloor, thickZ);
    }
    // 顶部拱壁
    addBox(parts, ribColor, 0, hTop - 0.10, z, hw * 2, 0.22, thickZ);
    // 底部兜底防漏光板
    addBox(parts, PALETTE.bellowsDark, 0, yFloor - 0.14, z, hw * 1.85, 0.16, thickZ);
  }

  return markShared(mergeWithVertexColors(parts, { name: 'GangwayBellows' }));
}

// ---------------------------------------------------------------------------
// 夜间柔和前照光锥 / 尾灯光晕贴片原型（AdditiveBlending，0 实时光源）
// ---------------------------------------------------------------------------
function buildLightConeGeometry() {
  // 交叉双面柔光锥（俯视贴轨面 + 轻微仰角面），原点在灯口，沿 +Z 向前投射 14m
  const parts = [];
  const length = 14.0;
  const nearW = 0.85;
  const farW = 2.65;

  // 主水平投射面（微倾照向轨道梁面）
  parts.push({
    geo: makeQuadGeo(
      [-nearW, 0.82, 5.52],
      [nearW, 0.82, 5.52],
      [farW, 0.08, 5.52 + length],
      [-farW, 0.08, 5.52 + length]
    ),
    disposeSource: true,
  });
  // 柔和体积交叉面（让侧视和航拍也能看见柔和光束）
  parts.push({
    geo: makeQuadGeo(
      [0, 0.62, 5.52],
      [0, 1.06, 5.52],
      [0, 1.42, 5.52 + length * 0.85],
      [0, -0.18, 5.52 + length * 0.85]
    ),
    disposeSource: true,
  });

  const merged = mergeWithVertexColors(parts, { name: 'NightLightCone' });
  // 保留 UV（mergeWithVertexColors 默认当条目无 keepUv 时会剥离 UV，因此重算 UV）
  const pos = merged.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const v = THREE.MathUtils.clamp((z - 5.52) / length, 0, 1);
    const span = Math.abs(x) > 0.02 ? THREE.MathUtils.lerp(nearW, farW, v) : 0.8;
    const u = Math.abs(x) > 0.02 ? 0.5 + x / (span * 2) : 0.5 + (y - 0.72) / 1.8;
    uv[i * 2] = THREE.MathUtils.clamp(u, 0, 1);
    uv[i * 2 + 1] = v;
  }
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return markShared(merged);
}

// ---------------------------------------------------------------------------
// 共享原型与材质构建（模块级缓存，5 列车 100% 复用）
// ---------------------------------------------------------------------------
function buildUnitGlassQuad() {
  const geo = makeQuadGeo(
    [0, -0.5, -0.5],
    [0, -0.5, 0.5],
    [0, 0.5, 0.5],
    [0, 0.5, -0.5]
  );
  geo.name = 'UnitFlatGlassQuad';
  return markShared(geo);
}

function getTrainPrototype() {
  return getOrCreateCached(PROTO_CACHE, 'skyMonorailTrainProto_v2', () => {
    const lead = buildLeadCarGeometries();
    const mid = buildMidCarGeometries();
    const door = buildDoorLeafGeometries();
    const bellows = buildBellowsGeometry();
    const lightCone = buildLightConeGeometry();
    const unitGlass = buildUnitGlassQuad();

    const atlasTex = createTrainAtlasTexture();
    const coneTex = createLightConeTexture();

    // 车身外壳三渲二顶点色材质（夜间加入柔和珍珠银月光微提亮，杜绝发黑脏蓝！）
    const bodyMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      gradientMap: getAnimeToonGradient('crisp3'),
      emissive: new THREE.Color(0x9fb8db),
      emissiveIntensity: 0.0,
    });
    bodyMat.name = 'SkyMonorailBodyToonMat';
    enamel(bodyMat);
    for (const shell of [lead.body, mid.body, door.frame]) shadeFromSill(shell, -0.28, 2.75, 0.57);

    // 车厢内饰专属三渲二材质（白天纯日光漫反射，黄昏/夜间柔和点亮《千与千寻》暖琥珀自发光，0 动态光源）
    const interiorMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      gradientMap: getAnimeToonGradient('crisp3'),
      emissive: new THREE.Color(0x8c5018),
      emissiveIntensity: 0.0,
    });
    interiorMat.name = 'SkyMonorailInteriorToonMat';

    // 落地级高透光全景玻璃（skipAnimeOutline = true，保证观景视野绝对清透）
    const glassMat = createAnimeGlassMaterial({
      color: 0xe6f7ff,
      opacity: 0.14,
      roughness: 0.05,
      metalness: 0.06,
      envMapIntensity: 1.35,
      side: THREE.DoubleSide,
    });
    glassMat.name = 'SkyMonorailPanoramicGlassMat';

    // 车身涂装牌 + 驾驶台数字屏 + LZ-01 鼻徽 + 路线图 + 暖木地板图集材质
    const liveryMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      map: atlasTex,
      gradientMap: getAnimeToonGradient('crisp3'),
      emissive: new THREE.Color(0x7c5024),
      emissiveIntensity: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    liveryMat.name = 'SkyMonorailLiveryFloorMat';
    liveryMat.userData.skipAnimeOutline = true;

    // 赛博双色发光条 + 双层车灯 + 暖色顶棚暗槽 + 复古奶白玻璃壁灯（随 nightFactor 平滑提亮）
    const glowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.88, 0.88, 0.88),
      vertexColors: true,
      fog: true,
      toneMapped: false,
    });
    glowMat.name = 'SkyMonorailCyberGlowMat';
    glowMat.userData.skipAnimeOutline = true;

    // 夜间车灯柔光锥材质（0 动态光源，AdditiveBlending）
    const lightConeMat = new THREE.MeshBasicMaterial({
      map: coneTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
      toneMapped: false,
    });
    lightConeMat.name = 'SkyMonorailLightConeMat';
    lightConeMat.userData.skipAnimeOutline = true;

    return {
      lead,
      mid,
      door,
      bellows,
      lightCone,
      unitGlass,
      atlasTex,
      coneTex,
      bodyMat,
      interiorMat,
      glassMat,
      liveryMat,
      glowMat,
      lightConeMat,
    };
  });
}

// ---------------------------------------------------------------------------
// 预分配临时向量与矩阵（热更新循环 0 GC 分配）
// ---------------------------------------------------------------------------
const _upWorld = new THREE.Vector3(0, 1, 0);
const _frontSample = {
  pos: new THREE.Vector3(),
  tangent: new THREE.Vector3(),
  right: new THREE.Vector3(),
  up: new THREE.Vector3(),
};
const _rearSample = {
  pos: new THREE.Vector3(),
  tangent: new THREE.Vector3(),
  right: new THREE.Vector3(),
  up: new THREE.Vector3(),
};
const _tmpForward = new THREE.Vector3();
const _tmpLeft = new THREE.Vector3();
const _tmpRight = new THREE.Vector3();
const _tmpUp = new THREE.Vector3();
const _tmpPos = new THREE.Vector3();
const _tmpRelPos = new THREE.Vector3();
const _tmpMat4 = new THREE.Matrix4();
const _tmpRotMat = new THREE.Matrix4();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3(1, 1, 1);
const _tmpPaneScale = new THREE.Vector3(1, 1, 1);
const _rotY180 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
const _tmpBellowsDir = new THREE.Vector3();
const _tmpDoorPos = new THREE.Vector3();
const _tmpVecA = new THREE.Vector3();
const _tmpVecB = new THREE.Vector3();
const _coneWarmColor = new THREE.Color(0xfff0c4);
const _coneRubyColor = new THREE.Color(0xff2c4d);

// 平直侧窗区间表（用于 flatGlassInst 零冗余合批渲染，含全部 3 节车厢侧窗 + 12 扇电动移门玻璃）
const LEAD_WINDOW_BAYS = Object.freeze([
  [-4.48, 2.14],
  [-2.21, 2.28],
  [2.07, 2.00],
]);
const MID_WINDOW_BAYS = Object.freeze([
  [-4.48, 2.14],
  [-2.21, 2.28],
  [2.21, 2.28],
  [4.48, 2.14],
]);
const MAX_CURVE_BANK_RAD = THREE.MathUtils.degToRad(3.0); // 柔和过弯内倾上限 <= 3.0°（<= 3.2°）

function setLargeBoundingSphere(mesh, radius = 22.0) {
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.8, 0), radius);
  mesh.frustumCulled = true;
}

/**
 * 计算轨道梁顶面相对 route.sampleAtDistance(s).pos.y 的竖直偏移。
 * SkyMonorailRoute 约定 pos.y 为箱梁几何中心（beamHeight = 1.8m -> 梁顶 = pos.y + 0.9m，
 * 列车地板 = 梁顶 + 0.55m = pos.y + 1.45m，与站台面标高严丝合缝对齐）。
 */
function resolveBeamTopOffsetY(route) {
  if (route && typeof route.beamTopOffsetY === 'number') {
    return route.beamTopOffsetY;
  }
  const beamH = Number(route?.config?.beamHeight);
  return Number.isFinite(beamH) && beamH > 0 ? beamH * 0.5 : 0.9;
}

/**
 * 根据两点转向架采样构造车厢严格右手正交姿态（含柔和过弯阻尼内倾 roll <= 3.0°）：
 * +Z = forward, +Y = up, +X = left (up × forward), right = -left
 */
function poseCarFromBogies(route, sCenter, beamTopOffsetY, speed, dt, outCar) {
  const halfSpan = TRAIN_DIMS.bogieHalfSpan;
  const fSample = route.sampleAtDistance(sCenter + halfSpan, _frontSample);
  const rSample = route.sampleAtDistance(sCenter - halfSpan, _rearSample);

  // 车厢原点：两转向架中点，紧贴轨道梁顶面
  outCar.position.addVectors(fSample.pos, rSample.pos).multiplyScalar(0.5);
  outCar.position.y += beamTopOffsetY;

  // 车厢前进向量 +Z
  _tmpForward.subVectors(fSample.pos, rSample.pos);
  if (_tmpForward.lengthSq() < 1e-6) {
    _tmpForward.copy(fSample.tangent || new THREE.Vector3(0, 0, 1));
  }
  _tmpForward.normalize();

  // 基础水平右手正交基 (left, up, forward)
  _tmpLeft.crossVectors(_upWorld, _tmpForward);
  if (_tmpLeft.lengthSq() < 1e-6) {
    _tmpLeft.set(1, 0, 0);
  } else {
    _tmpLeft.normalize();
  }
  _tmpUp.crossVectors(_tmpForward, _tmpLeft).normalize();

  // 计算平滑过弯内倾角（左转 +X 侧微沉、右转 -X 侧微沉，进站减速归零，严控 <= 3.0°）
  let targetRoll = 0;
  const absSpeed = Math.abs(Number(speed) || 0);
  if (absSpeed > 1.5 && fSample.tangent && rSample.tangent) {
    const fx = fSample.tangent.x, fz = fSample.tangent.z;
    const rx = rSample.tangent.x, rz = rSample.tangent.z;
    const fLen = Math.hypot(fx, fz);
    const rLen = Math.hypot(rx, rz);
    if (fLen > 1e-4 && rLen > 1e-4) {
      // 有符号水平转角 sin(dTheta)：左转（转向 +left）> 0，右转 < 0
      const turnSin = (rz * fx - rx * fz) / (fLen * rLen);
      const curvature = turnSin / (2 * halfSpan);
      const speedNorm = THREE.MathUtils.clamp(absSpeed / 24, 0, 1);
      // 绕 +forward 旋转 phi：up' = up*cos(phi) - left*sin(phi)，故左转内倾向 +left 需 phi < 0
      targetRoll = THREE.MathUtils.clamp(
        -curvature * 4.2 * speedNorm * speedNorm,
        -MAX_CURVE_BANK_RAD,
        MAX_CURVE_BANK_RAD
      );
    }
  }

  if (dt > 0 && dt < 0.25) {
    const rate = Math.abs(targetRoll) < 1e-4 ? 7.0 : 4.5;
    const alpha = 1 - Math.exp(-rate * dt);
    outCar.roll += (targetRoll - outCar.roll) * alpha;
    if (Math.abs(targetRoll) < 1e-4 && Math.abs(outCar.roll) < 1e-4) outCar.roll = 0;
  } else {
    outCar.roll = targetRoll;
  }

  // 将柔和内倾角施加到 (left, up) 正交基（严格保持 det = +1）
  if (Math.abs(outCar.roll) > 1e-5) {
    const cosR = Math.cos(outCar.roll);
    const sinR = Math.sin(outCar.roll);
    _tmpVecA.copy(_tmpLeft).multiplyScalar(cosR).addScaledVector(_tmpUp, sinR);
    _tmpVecB.copy(_tmpUp).multiplyScalar(cosR).addScaledVector(_tmpLeft, -sinR);
    _tmpLeft.copy(_tmpVecA).normalize();
    _tmpUp.copy(_tmpVecB).normalize();
  }
  _tmpRight.copy(_tmpLeft).negate();

  _tmpRotMat.makeBasis(_tmpLeft, _tmpUp, _tmpForward);
  outCar.quaternion.setFromRotationMatrix(_tmpRotMat);
  outCar.forward.copy(_tmpForward);
  outCar.left.copy(_tmpLeft);
  outCar.right.copy(_tmpRight);
  outCar.up.copy(_tmpUp);
  outCar.yaw = Math.atan2(_tmpForward.x, _tmpForward.z);
  outCar.floorY = outCar.position.y + TRAIN_DIMS.floorOffsetY;
}

/**
 * 确定当前停靠站点在车厢局部 X 轴哪一侧（+1 = 车厢左侧 +X，-1 = 车厢右侧 -X）
 * 优先按几何向量 (station.platformCenter - carPos) · carLeft 实时判定，彻底免疫符号约定差异！
 */
function resolveOpenLocalXSign(route, state, centerCar) {
  if (!route || !Array.isArray(route.stations) || state == null) return 1;
  const stIdx = state.stationIndex;
  if (stIdx == null || stIdx < 0 || stIdx >= route.stations.length) return 1;
  const st = route.stations[stIdx];
  if (!st) return 1;

  if (st.platformCenter) {
    _tmpVecA.subVectors(st.platformCenter, centerCar.position);
    _tmpVecA.y = 0;
    const dot = _tmpVecA.dot(centerCar.left);
    if (Math.abs(dot) > 0.05) return dot > 0 ? 1 : -1;
  }
  if (st.right && typeof st.platformSide === 'number') {
    const dot = st.right.x * centerCar.left.x + st.right.z * centerCar.left.z;
    const side = dot * st.platformSide;
    if (Math.abs(side) > 0.05) return side > 0 ? 1 : -1;
  }
  return st.platformSide >= 0 ? -1 : 1;
}

/**
 * 构建单列 3 编组全景单轨列车实例（共享全部 Geometry / Material）
 * 可见 Mesh 数：LOD0 白天 = 13，LOD0 夜间 = 14，LOD1 (>110m) = 11（全部 <= 14 红线！）
 */
function createSingleTrainInstance(trainIndex, proto) {
  const trainGroup = new THREE.Group();
  trainGroup.name = `SkyMonorailTrain_${trainIndex}`;

  // 1-2. 车头/车尾外壳 (InstancedMesh x2) + 中段外壳 (Mesh x1) — 仅这 2 个主壳在 LOD0 投射阴影
  const leadBodyInst = new THREE.InstancedMesh(proto.lead.body, proto.bodyMat, 2);
  leadBodyInst.name = 'LeadCarBodies';
  leadBodyInst.castShadow = true;
  leadBodyInst.receiveShadow = true;
  setLargeBoundingSphere(leadBodyInst);

  const midBodyMesh = new THREE.Mesh(proto.mid.body, proto.bodyMat);
  midBodyMesh.name = 'MidCarBody';
  midBodyMesh.castShadow = true;
  midBodyMesh.receiveShadow = true;

  // 3-4. 车头/车尾曲面全景前风挡 (InstancedMesh x2) + 全车平直全景侧窗与 12 扇移门玻璃 (InstancedMesh x32 = 1 Draw Call!)
  const windshieldGlassInst = new THREE.InstancedMesh(proto.lead.windshield, proto.glassMat, 2);
  windshieldGlassInst.name = 'LeadCarWindshields';
  windshieldGlassInst.renderOrder = 3;
  windshieldGlassInst.userData.skipAnimeOutline = true;
  setLargeBoundingSphere(windshieldGlassInst);

  const flatGlassInst = new THREE.InstancedMesh(proto.unitGlass, proto.glassMat, 32);
  flatGlassInst.name = 'AllSideAndDoorGlass';
  flatGlassInst.renderOrder = 3;
  flatGlassInst.userData.skipAnimeOutline = true;
  setLargeBoundingSphere(flatGlassInst);

  // 5-6. 车身涂装铭牌 + 驾驶台数字屏 + LZ-01 鼻徽 + 路线图 + 暖蜜橡木拼花地板
  const leadLiveryInst = new THREE.InstancedMesh(proto.lead.livery, proto.liveryMat, 2);
  leadLiveryInst.name = 'LeadCarLiveryConsoleFloor';
  leadLiveryInst.receiveShadow = true;
  leadLiveryInst.userData.skipAnimeOutline = true;
  setLargeBoundingSphere(leadLiveryInst);

  const midLiveryMesh = new THREE.Mesh(proto.mid.livery, proto.liveryMat);
  midLiveryMesh.name = 'MidCarLiveryFloor';
  midLiveryMesh.receiveShadow = true;
  midLiveryMesh.userData.skipAnimeOutline = true;

  // 7-9. 赛博流光条 + 双层车灯 + 暖色顶棚暗槽 + 复古奶白玻璃壁灯
  const frontGlowMesh = new THREE.Mesh(proto.lead.frontGlow, proto.glowMat);
  frontGlowMesh.name = 'FrontCarGlow';
  frontGlowMesh.userData.skipAnimeOutline = true;

  const midGlowMesh = new THREE.Mesh(proto.mid.glow, proto.glowMat);
  midGlowMesh.name = 'MidCarGlow';
  midGlowMesh.userData.skipAnimeOutline = true;

  const rearGlowMesh = new THREE.Mesh(proto.lead.rearGlow, proto.glowMat);
  rearGlowMesh.name = 'RearCarGlow';
  rearGlowMesh.userData.skipAnimeOutline = true;

  // 10. 柔性贯通风挡（2 处关节合批 1 Draw Call）
  const bellowsInst = new THREE.InstancedMesh(proto.bellows, proto.bodyMat, 2);
  bellowsInst.name = 'GangwayBellows';
  bellowsInst.receiveShadow = true;
  setLargeBoundingSphere(bellowsInst);

  // 11. 全部 12 扇电动双开移门门框（3 节 × 2 侧 × 2 扇 = 12，仅占 1 Draw Call！）
  const doorsFrameInst = new THREE.InstancedMesh(proto.door.frame, proto.bodyMat, 12);
  doorsFrameInst.name = 'SlidingDoorFrames';
  doorsFrameInst.receiveShadow = true;
  setLargeBoundingSphere(doorsFrameInst);

  // 12-13. LOD0 精雕内饰（日式全景驾驶台 + 分段复古绒面长椅 + 核桃木窗台/遮阳帘盒 + 扶手吊环，零假人，>110m 自动隐藏！）
  const leadInteriorInst = new THREE.InstancedMesh(proto.lead.interior, proto.interiorMat, 2);
  leadInteriorInst.name = 'LeadCarInteriorLOD0';
  leadInteriorInst.receiveShadow = true;
  setLargeBoundingSphere(leadInteriorInst);

  const midInteriorMesh = new THREE.Mesh(proto.mid.interior, proto.interiorMat);
  midInteriorMesh.name = 'MidCarInteriorLOD0';
  midInteriorMesh.receiveShadow = true;

  // 14. 夜间前照暖白柔光锥 + 尾部宝石红光晕（InstancedMesh x2，仅夜间 LOD0 可见，0 实时光源）
  const lightConesInst = new THREE.InstancedMesh(proto.lightCone, proto.lightConeMat, 2);
  lightConesInst.name = 'NightHeadTailLightCones';
  lightConesInst.setColorAt(0, _coneWarmColor);
  lightConesInst.setColorAt(1, _coneRubyColor);
  if (lightConesInst.instanceColor) lightConesInst.instanceColor.needsUpdate = true;
  lightConesInst.visible = false;
  lightConesInst.renderOrder = 4;
  lightConesInst.userData.skipAnimeOutline = true;
  setLargeBoundingSphere(lightConesInst, 36.0);

  trainGroup.add(
    leadBodyInst,
    midBodyMesh,
    windshieldGlassInst,
    flatGlassInst,
    leadLiveryInst,
    midLiveryMesh,
    frontGlowMesh,
    midGlowMesh,
    rearGlowMesh,
    bellowsInst,
    doorsFrameInst,
    leadInteriorInst,
    midInteriorMesh,
    lightConesInst
  );

  // 每节车厢实时姿态缓存（供 getCarTransform / localToWorld / worldToLocal 零分配读取）
  const cars = [0, 1, 2].map((carIndex) => ({
    carIndex,
    sOffset: CAR_S_OFFSETS[carIndex],
    position: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    forward: new THREE.Vector3(0, 0, 1),
    left: new THREE.Vector3(1, 0, 0),
    right: new THREE.Vector3(-1, 0, 0),
    up: new THREE.Vector3(0, 1, 0),
    yaw: 0,
    roll: 0,
    floorY: TRAIN_DIMS.floorOffsetY,
  }));

  return {
    trainIndex,
    group: trainGroup,
    cars,
    state: null,
    openLocalXSign: 1,
    doorOpen: 0,
    lod: 0,
    meshes: {
      leadBodyInst,
      midBodyMesh,
      windshieldGlassInst,
      flatGlassInst,
      leadLiveryInst,
      midLiveryMesh,
      frontGlowMesh,
      midGlowMesh,
      rearGlowMesh,
      bellowsInst,
      doorsFrameInst,
      leadInteriorInst,
      midInteriorMesh,
      lightConesInst,
    },
  };
}

// ---------------------------------------------------------------------------
// 主工厂函数：创建全部 5 列「龙城云轨」3 编组全景单轨列车
// ---------------------------------------------------------------------------
export function createSkyMonorailTrains({ route } = {}) {
  if (!route || typeof route.sampleAtDistance !== 'function') {
    throw new Error('[SkyMonorailTrain] Valid route with sampleAtDistance() is required.');
  }

  const proto = getTrainPrototype();
  const rootGroup = new THREE.Group();
  rootGroup.name = 'SkyMonorailTrainsLayer';

  const trainCount = Math.max(
    1,
    Number(route.config?.trainCount ?? route.trainCount ?? 5)
  );
  const beamTopOffsetY = resolveBeamTopOffsetY(route);

  const trains = [];
  for (let i = 0; i < trainCount; i++) {
    const t = createSingleTrainInstance(i, proto);
    trains.push(t);
    rootGroup.add(t.group);
  }

  let latestStates = [];

  const TRAIN_CULL_DIST_SQ = TRAIN_DIMS.cullDistance * TRAIN_DIMS.cullDistance;
  const TRAIN_PLAYER_KEEP_DIST_SQ = 160.0 * 160.0;

  /**
   * 同步单列车的 3 节车厢姿态、柔性风挡、全车玻璃、12 扇电动移门、LOD1 降级与夜间光锥
   * 距相机 >900m（且不在玩家 160m 碰撞安全半径内）自动远距裁剪并跳过 instanceMatrix.needsUpdate GPU 上传
   */
  function syncSingleTrain(train, state, dt, nightFactor, cameraPos, playerPos = null, forceActive = false) {
    train.state = state;
    const sCenter = Number(state?.s ?? 0);
    const speed = Number(state?.speed ?? 0);
    const doorOpen = THREE.MathUtils.clamp(Number(state?.doorOpen ?? 0), 0, 1);
    train.doorOpen = doorOpen;

    // 1. 先更新中段车厢（Car 1）中心姿态，既供地图图标读取，也用于远距裁剪距离判定
    poseCarFromBogies(route, sCenter + CAR_S_OFFSETS[1], beamTopOffsetY, speed, dt, train.cars[1]);
    const anchor = train.cars[1].position;

    let distCamSq = 0;
    let culled = false;
    if (cameraPos) {
      const dx = anchor.x - cameraPos.x;
      const dy = anchor.y - cameraPos.y;
      const dz = anchor.z - cameraPos.z;
      distCamSq = dx * dx + dy * dy + dz * dz;
      if (!forceActive && distCamSq > TRAIN_CULL_DIST_SQ) {
        let nearPlayer = false;
        if (playerPos) {
          const px = anchor.x - playerPos.x;
          const pz = anchor.z - playerPos.z;
          nearPlayer = px * px + pz * pz <= TRAIN_PLAYER_KEEP_DIST_SQ;
        }
        if (!nearPlayer) {
          culled = true;
        }
      }
    }

    if (culled) {
      if (train.group.visible) train.group.visible = false;
      train.culled = true;
      return;
    }

    if (!train.group.visible) train.group.visible = true;
    train.culled = false;

    // 补全前后车厢（Car 0 / Car 2）转向架姿态
    poseCarFromBogies(route, sCenter + CAR_S_OFFSETS[0], beamTopOffsetY, speed, dt, train.cars[0]);
    poseCarFromBogies(route, sCenter + CAR_S_OFFSETS[2], beamTopOffsetY, speed, dt, train.cars[2]);

    // 2. 以 Car 1 中心作为 trainGroup 锚点，确保精准视锥裁剪 & 大地图无浮点抖动
    train.group.position.copy(anchor);

    // 3. 判定当前停靠站台相对车厢的开闭侧（仅站台侧车门打开！）
    train.openLocalXSign = resolveOpenLocalXSign(route, state, train.cars[1]);

    // 4. 距相机 LOD 判定（>110m 隐藏内饰、扶手吊环与光锥；玩家正乘坐该列车时强制保持 LOD0 杜绝闪烁）
    let lod = 0;
    if (!forceActive && cameraPos && distCamSq > TRAIN_DIMS.lod1Distance * TRAIN_DIMS.lod1Distance) {
      lod = 1;
    }
    train.lod = lod;

    const m = train.meshes;
    const showInterior = lod === 0;
    const showLightCones = lod === 0 && nightFactor > 0.12;
    m.leadInteriorInst.visible = showInterior;
    m.midInteriorMesh.visible = showInterior;
    m.lightConesInst.visible = showLightCones;
    m.leadBodyInst.castShadow = lod === 0;
    m.midBodyMesh.castShadow = lod === 0;

    // 5. 更新 Car 0（前导车）与 Car 2（尾导车，绕 Y 旋转 180° 复用几何）矩阵
    const car0 = train.cars[0];
    const car1 = train.cars[1];
    const car2 = train.cars[2];

    // Car 0 相对锚点矩阵
    _tmpRelPos.subVectors(car0.position, anchor);
    _tmpMat4.compose(_tmpRelPos, car0.quaternion, _tmpScale);
    m.leadBodyInst.setMatrixAt(0, _tmpMat4);
    m.windshieldGlassInst.setMatrixAt(0, _tmpMat4);
    m.leadLiveryInst.setMatrixAt(0, _tmpMat4);
    m.leadInteriorInst.setMatrixAt(0, _tmpMat4);
    m.frontGlowMesh.position.copy(_tmpRelPos);
    m.frontGlowMesh.quaternion.copy(car0.quaternion);
    if (showLightCones) m.lightConesInst.setMatrixAt(0, _tmpMat4);

    // Car 2 相对锚点矩阵（车尾鼻锥朝 -Z，故绕车厢局部 Y 旋转 180°）
    _tmpRelPos.subVectors(car2.position, anchor);
    _tmpQuat.copy(car2.quaternion).multiply(_rotY180);
    _tmpMat4.compose(_tmpRelPos, _tmpQuat, _tmpScale);
    m.leadBodyInst.setMatrixAt(1, _tmpMat4);
    m.windshieldGlassInst.setMatrixAt(1, _tmpMat4);
    m.leadLiveryInst.setMatrixAt(1, _tmpMat4);
    m.leadInteriorInst.setMatrixAt(1, _tmpMat4);
    m.rearGlowMesh.position.copy(_tmpRelPos);
    m.rearGlowMesh.quaternion.copy(_tmpQuat);
    if (showLightCones) m.lightConesInst.setMatrixAt(1, _tmpMat4);

    m.leadBodyInst.instanceMatrix.needsUpdate = true;
    m.windshieldGlassInst.instanceMatrix.needsUpdate = true;
    m.leadLiveryInst.instanceMatrix.needsUpdate = true;
    if (showInterior) m.leadInteriorInst.instanceMatrix.needsUpdate = true;
    if (showLightCones) m.lightConesInst.instanceMatrix.needsUpdate = true;

    // 6. 更新 Car 1（中段全景观光车，位于锚点原点）
    m.midBodyMesh.position.set(0, 0, 0);
    m.midBodyMesh.quaternion.copy(car1.quaternion);
    m.midLiveryMesh.position.set(0, 0, 0);
    m.midLiveryMesh.quaternion.copy(car1.quaternion);
    m.midGlowMesh.position.set(0, 0, 0);
    m.midGlowMesh.quaternion.copy(car1.quaternion);
    if (showInterior) {
      m.midInteriorMesh.position.set(0, 0, 0);
      m.midInteriorMesh.quaternion.copy(car1.quaternion);
    }

    // 7. 更新 2 处柔性折叠贯通风挡（精准桥接 Car 0↔Car 1 与 Car 1↔Car 2 端面）
    const halfL = TRAIN_DIMS.carLength * 0.5;
    for (let j = 0; j < 2; j++) {
      const cFront = train.cars[j];
      const cBack = train.cars[j + 1];
      _tmpVecA.copy(cFront.position).addScaledVector(cFront.forward, -halfL);
      _tmpVecB.copy(cBack.position).addScaledVector(cBack.forward, halfL);
      _tmpPos.addVectors(_tmpVecA, _tmpVecB).multiplyScalar(0.5).sub(anchor);

      _tmpBellowsDir.subVectors(_tmpVecA, _tmpVecB);
      if (_tmpBellowsDir.lengthSq() < 1e-6) {
        _tmpBellowsDir.copy(cFront.forward);
      } else {
        _tmpBellowsDir.normalize();
      }
      _tmpLeft.crossVectors(_upWorld, _tmpBellowsDir);
      if (_tmpLeft.lengthSq() < 1e-6) _tmpLeft.set(1, 0, 0);
      else _tmpLeft.normalize();
      _tmpUp.crossVectors(_tmpBellowsDir, _tmpLeft).normalize();
      // 继承前后车厢平均过弯内倾，杜绝风挡接口扭转错缝
      const avgRoll = (cFront.roll + cBack.roll) * 0.5;
      if (Math.abs(avgRoll) > 1e-5) {
        const cr = Math.cos(avgRoll), sr = Math.sin(avgRoll);
        _tmpVecA.copy(_tmpLeft).multiplyScalar(cr).addScaledVector(_tmpUp, sr);
        _tmpVecB.copy(_tmpUp).multiplyScalar(cr).addScaledVector(_tmpLeft, -sr);
        _tmpLeft.copy(_tmpVecA).normalize();
        _tmpUp.copy(_tmpVecB).normalize();
      }
      _tmpRotMat.makeBasis(_tmpLeft, _tmpUp, _tmpBellowsDir);
      _tmpQuat.setFromRotationMatrix(_tmpRotMat);

      _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
      m.bellowsInst.setMatrixAt(j, _tmpMat4);
    }
    m.bellowsInst.instanceMatrix.needsUpdate = true;

    // 8. 更新全车 20 块平直全景侧窗 + 12 扇电动双开移门与门窗玻璃（侧窗+门窗合一 1 Draw Call！）
    let glassIdx = 0;
    const winMidY = (TRAIN_DIMS.windowBottomY + TRAIN_DIMS.windowTopY) * 0.5; // 2.20
    const winH = TRAIN_DIMS.windowTopY - TRAIN_DIMS.windowBottomY - 0.04; // 1.86
    const glassOffsetX = TRAIN_DIMS.halfWidth - 0.055;

    for (let c = 0; c < 3; c++) {
      const car = train.cars[c];
      const bays = c === 1 ? MID_WINDOW_BAYS : LEAD_WINDOW_BAYS;
      const zFlip = c === 2 ? -1 : 1; // Car 2 车头朝 -Z
      for (const sideSign of [1, -1]) {
        for (let b = 0; b < bays.length; b++) {
          const zMid = bays[b][0] * zFlip;
          const zLen = bays[b][1];
          _tmpPos
            .copy(car.position)
            .sub(anchor)
            .addScaledVector(car.left, sideSign * glassOffsetX)
            .addScaledVector(car.up, winMidY)
            .addScaledVector(car.forward, zMid);
          _tmpPaneScale.set(1, winH, zLen);
          _tmpMat4.compose(_tmpPos, car.quaternion, _tmpPaneScale);
          m.flatGlassInst.setMatrixAt(glassIdx++, _tmpMat4);
        }
      }
    }

    const smoothOpen = doorOpen * doorOpen * (3 - 2 * doorOpen);
    const doorHalfW = TRAIN_DIMS.doorWidth * 0.25; // 单扇中心距门中线 = 0.50m
    const doorPaneH = TRAIN_DIMS.doorHeight - 0.92; // 1.33m
    const doorPaneW = TRAIN_DIMS.doorWidth * 0.5 - 0.09; // 0.91m
    const doorPaneY = TRAIN_DIMS.floorOffsetY + 0.76 + doorPaneH * 0.5;
    let doorIdx = 0;
    for (let c = 0; c < 3; c++) {
      const car = train.cars[c];
      for (const sideSign of [1, -1]) {
        const isActiveSide = sideSign === train.openLocalXSign;
        const slide = isActiveSide ? smoothOpen * TRAIN_DIMS.doorOpenSlide : 0;
        const outPop = isActiveSide && smoothOpen > 0.01 ? Math.min(1, smoothOpen * 4) * 0.042 : 0;
        const localX = sideSign * (TRAIN_DIMS.halfWidth - 0.055 + outPop);

        if (sideSign > 0) _tmpQuat.copy(car.quaternion);
        else _tmpQuat.copy(car.quaternion).multiply(_rotY180);

        for (const leafSign of [-1, 1]) {
          const localZ = leafSign * (doorHalfW + slide);
          // 门框
          _tmpPos
            .copy(car.position)
            .sub(anchor)
            .addScaledVector(car.left, localX)
            .addScaledVector(car.up, TRAIN_DIMS.floorOffsetY)
            .addScaledVector(car.forward, localZ);
          _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
          m.doorsFrameInst.setMatrixAt(doorIdx++, _tmpMat4);

          // 门窗玻璃（并入 flatGlassInst）
          _tmpPos
            .copy(car.position)
            .sub(anchor)
            .addScaledVector(car.left, localX)
            .addScaledVector(car.up, doorPaneY)
            .addScaledVector(car.forward, localZ);
          _tmpPaneScale.set(1, doorPaneH, doorPaneW);
          _tmpMat4.compose(_tmpPos, car.quaternion, _tmpPaneScale);
          m.flatGlassInst.setMatrixAt(glassIdx++, _tmpMat4);
        }
      }
    }
    m.doorsFrameInst.instanceMatrix.needsUpdate = true;
    m.flatGlassInst.instanceMatrix.needsUpdate = true;
  }

  /**
   * 每帧更新全部 5 列单轨列车状态、姿态、光带昼夜响应与 LOD
   */
  function update(dt, worldTimeSec = 0, nightFactor = 0, cameraPos = null, playerPos = null, ridingTrainIndex = -1) {
    const nf = THREE.MathUtils.clamp(Number(nightFactor) || 0, 0, 1);

    // 昼夜赛博光带 + 珍珠银外壳月光提亮 + 车厢暖琥珀内景辉光（0 动态光源）
    const pulse = 1.0 + Math.sin(worldTimeSec * 2.1) * 0.05 * nf;
    const glowGain = THREE.MathUtils.lerp(0.88, 1.78, nf) * pulse;
    proto.glowMat.color.setRGB(glowGain, glowGain, glowGain);
    const warmInteriorRamp = THREE.MathUtils.smoothstep(nf, 0.16, 0.92);
    proto.bodyMat.emissiveIntensity = warmInteriorRamp * 0.24; // 夜间保持珍珠银清透轮廓，杜绝发黑脏蓝
    proto.interiorMat.emissiveIntensity = warmInteriorRamp * 0.58;
    proto.liveryMat.emissiveIntensity = warmInteriorRamp * 0.46;
    proto.lightConeMat.opacity = nf > 0.12 ? THREE.MathUtils.smoothstep(nf, 0.12, 0.85) * 0.46 : 0.0;

    // 从路由查询全部列车确定性状态
    let states;
    if (typeof route.getAllTrainStates === 'function') {
      states = route.getAllTrainStates(worldTimeSec);
    } else {
      states = [];
      for (let i = 0; i < trainCount; i++) {
        states.push(
          typeof route.getTrainState === 'function'
            ? route.getTrainState(i, worldTimeSec)
            : { trainIndex: i, s: 0, t: 0, speed: 0, phase: 'cruising', stationIndex: 0, nextStationIndex: 1, dwellProgress: 0, doorOpen: 0, etaNextSec: 0 }
        );
      }
    }
    latestStates = states;

    for (let i = 0; i < trainCount; i++) {
      syncSingleTrain(trains[i], states[i], dt, nf, cameraPos, playerPos, i === ridingTrainIndex);
    }
    return latestStates;
  }

  // 初始化第 0 秒位置，确保场景首帧渲染前即已正确贴合轨道
  update(0, 0, 0, null);

  // -------------------------------------------------------------------------
  // 坐标变换 & 乘车/观景座/登车查询接口（供 integrator 无缝驱动）
  // -------------------------------------------------------------------------
  function getCarTransform(trainIndex, carIndex = 1) {
    const t = trains[trainIndex];
    if (!t) return null;
    const c = t.cars[THREE.MathUtils.clamp(carIndex | 0, 0, 2)];
    return {
      position: c.position,
      quaternion: c.quaternion,
      forward: c.forward,
      left: c.left,
      right: c.right,
      up: c.up,
      yaw: c.yaw,
      roll: c.roll,
      floorY: c.floorY,
    };
  }

  /**
   * 车厢局部坐标 (lx, ly, lz) -> 世界坐标。
   * - 若 carIndex 为 0/1/2，则 lz 为该节车厢局部 Z；
   * - 若 carIndex 为 null/undefined，则自动将 lz 视为全车连续坐标 trainZ ∈ [-16.8, +16.8] 并路由至对应车厢。
   */
  function localToWorld(trainIndex, carIndex, lx = 0, ly = TRAIN_DIMS.floorOffsetY, lz = 0, out = new THREE.Vector3()) {
    const t = trains[trainIndex];
    if (!t) return out.set(0, 0, 0);

    let resolvedCarIdx = carIndex;
    let carLocalZ = lz;
    if (resolvedCarIdx === null || resolvedCarIdx === undefined) {
      if (lz > TRAIN_DIMS.carPitch * 0.5) {
        resolvedCarIdx = 0;
        carLocalZ = lz - CAR_S_OFFSETS[0];
      } else if (lz < -TRAIN_DIMS.carPitch * 0.5) {
        resolvedCarIdx = 2;
        carLocalZ = lz - CAR_S_OFFSETS[2];
      } else {
        resolvedCarIdx = 1;
        carLocalZ = lz;
      }
    }

    const car = t.cars[THREE.MathUtils.clamp(resolvedCarIdx | 0, 0, 2)];
    return out
      .copy(car.position)
      .addScaledVector(car.left, lx)
      .addScaledVector(car.up, ly)
      .addScaledVector(car.forward, carLocalZ);
  }

  /**
   * 世界坐标 -> 最近车厢局部坐标 + 全车连续 trainZ
   */
  function worldToLocal(trainIndex, worldPos, out = {}) {
    const t = trains[trainIndex];
    if (!t || !worldPos) return null;

    let bestCar = t.cars[1];
    let bestDistSq = Infinity;
    for (let c = 0; c < 3; c++) {
      const car = t.cars[c];
      const dSq = car.position.distanceToSquared(worldPos);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestCar = car;
      }
    }

    _tmpVecA.subVectors(worldPos, bestCar.position);
    const localX = _tmpVecA.dot(bestCar.left);
    const localY = _tmpVecA.dot(bestCar.up);
    const localZ = _tmpVecA.dot(bestCar.forward);
    const trainZ = localZ + CAR_S_OFFSETS[bestCar.carIndex];

    out.carIndex = bestCar.carIndex;
    out.localX = localX;
    out.localY = localY;
    out.localZ = localZ;
    out.trainZ = trainZ;
    out.floorLocalY = localY - TRAIN_DIMS.floorOffsetY;
    return out;
  }

  function getCabinBounds() {
    return {
      halfWidth: TRAIN_DIMS.cabinHalfWidth,
      minLocalZ: TRAIN_DIMS.cabinMinLocalZ,
      maxLocalZ: TRAIN_DIMS.cabinMaxLocalZ,
      floorOffsetY: TRAIN_DIMS.floorOffsetY,
      carLength: TRAIN_DIMS.carLength,
      carGap: TRAIN_DIMS.carGap,
      carPitch: TRAIN_DIMS.carPitch,
      localToWorld,
      worldToLocal,
    };
  }

  /**
   * 返回指定列车的全景观景座列表（坐姿局部坐标 + 推荐视角偏航偏移）
   * 注：lookYawOffset 遵循 PlayerController 约定（0 = 车头前进 +Z，+PI/2 = 朝左侧 +X，-PI/2 = 朝右侧 -X）
   */
  function getScenicSeats(trainIndex = 0) {
    const yFloor = TRAIN_DIMS.floorOffsetY;
    const seatBaseY = yFloor + 0.36; // 坐垫基准高度
    const eyeY = yFloor + 1.24; // 坐姿人眼高度（正对 1.25..3.15 落地全景巨窗黄金视界）
    return [
      {
        id: 'front-panoramic',
        label: '车头全景观景位',
        trainIndex,
        carIndex: 0,
        localPos: new THREE.Vector3(0, seatBaseY, 3.05),
        eyeLocalPos: new THREE.Vector3(0, eyeY, 3.15),
        lookYawOffset: 0,
      },
      {
        id: 'left-window',
        label: '左侧全景窗座',
        trainIndex,
        carIndex: 1,
        // 坐于右侧复古丝绒长椅，隔暖木走廊直望巨幅左侧全景窗（兼具《千与千寻》车厢氛围与开阔江景）
        localPos: new THREE.Vector3(-0.98, seatBaseY, -2.25),
        eyeLocalPos: new THREE.Vector3(-0.88, eyeY, -2.25),
        lookYawOffset: Math.PI * 0.5,
      },
      {
        id: 'right-window',
        label: '右侧全景窗座',
        trainIndex,
        carIndex: 1,
        // 坐于左侧复古丝绒长椅，直望巨幅右侧全景窗
        localPos: new THREE.Vector3(0.98, seatBaseY, -2.25),
        eyeLocalPos: new THREE.Vector3(0.88, eyeY, -2.25),
        lookYawOffset: -Math.PI * 0.5,
      },
    ];
  }

  /**
   * 查找玩家附近处于开门状态且可登车的列车车门（仅检测朝向站台的开启侧车门）
   */
  function findNearbyOpenTrain(playerPos, maxDist = 4.2) {
    if (!playerPos) return null;
    let best = null;
    let bestDist = maxDist;

    for (let i = 0; i < trainCount; i++) {
      const train = trains[i];
      const st = train.state;
      if (!st || (st.doorOpen ?? 0) < 0.45) continue;

      const sideSign = train.openLocalXSign;
      for (let c = 0; c < 3; c++) {
        const car = train.cars[c];
        _tmpDoorPos
          .copy(car.position)
          .addScaledVector(car.left, sideSign * TRAIN_DIMS.halfWidth)
          .addScaledVector(car.up, TRAIN_DIMS.floorOffsetY);

        const dy = Math.abs(playerPos.y - _tmpDoorPos.y);
        if (dy > 2.6) continue;
        const dist = playerPos.distanceTo(_tmpDoorPos);
        if (dist <= bestDist) {
          bestDist = dist;
          best = {
            trainIndex: i,
            carIndex: c,
            stationIndex: st.stationIndex,
            doorWorldPos: _tmpDoorPos.clone(),
            doorLocalXSign: sideSign,
            interiorEntryLocal: {
              carIndex: c,
              x: sideSign * 0.52,
              y: TRAIN_DIMS.floorOffsetY,
              z: 0,
              trainZ: CAR_S_OFFSETS[c],
            },
            state: st,
            distance: dist,
          };
        }
      }
    }
    return best;
  }

  // 体检统计（按规范第 5 节 measureAsset 测量单列与全编组指标）
  const singleMetrics = measureAsset(trains[0].group);
  const allMetrics = measureAsset(rootGroup);
  const stats = {
    trainCount,
    perTrainLod0VisibleMeshes: singleMetrics.visMeshes,
    perTrainTotalMeshes: singleMetrics.meshes,
    perTrainTriangles: singleMetrics.tris,
    perTrainMaxPartTris: singleMetrics.maxPartTris,
    perTrainShadows: singleMetrics.shadows,
    perTrainLights: singleMetrics.lights,
    totalVisibleMeshes: allMetrics.visMeshes,
    totalTriangles: allMetrics.tris,
    uniqueMaterials: allMetrics.uniqueMats,
    uniqueGeometries: allMetrics.uniqueGeos,
  };

  function dispose() {
    for (const t of trains) {
      safeDisposeInstance(t.group, { removeFromParent: true });
    }
    if (rootGroup.parent) rootGroup.parent.remove(rootGroup);
  }

  return {
    group: rootGroup,
    trainCount,
    trains,
    update,
    getCarTransform,
    getCabinBounds,
    localToWorld,
    worldToLocal,
    getScenicSeats,
    findNearbyOpenTrain,
    stats,
    dispose,
  };
}

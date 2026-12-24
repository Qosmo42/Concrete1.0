import * as THREE from 'three';
import {
  createAnimeToonMaterial,
  createAnimeMetalMaterial,
} from '../../engine/ClayToonMaterials.js';
import { mergeWithVertexColors } from '../../player/ProceduralAssetUtils.js';

/**
 * 「龙城云轨」高架跨座式单轨箱梁、检修栈道、赛博霓虹光带与 Y 型桥墩/水上承台系统
 *
 * 严格遵循 AGENT.md 铁律 #2/#9/#10 与 docs/MULTIPLAYER_ASSET_SPEC.md：
 * - 1.2m × 1.8m 八角倒角跨座式箱梁（顶面凹槽防滑跑道面 + 中央 3D 金属导电轨 + 6 分块合批支持视锥裁剪）
 * - 单侧 0.75m 实体 3D 检修栈道（钢格栅走道 + 边缘踢脚线 + 3D 悬臂托架与斜撑 + 双道实体 3D 方形护栏与立柱，零纸片）
 * - 梁底双侧连续赛博霓虹导引光带（柳江青 #24e8d8 + 紫荆紫 #df72ff + 滚动脉冲贴图 + 142 座水上桥墩夜光水线环）
 * - 全城 214 座 Y 型跨座桥墩严格控制 <= 3 Draw Calls（InstancedMesh：Y 型墩帽+支座 / 槽纹变高墩身 / 水上破冰承台与陆地基座）
 * - 总计 16 Draw Calls（<= 18 预算红线），0 动态实时光源（严禁 PointLight / SpotLight）
 */

const TRACK_CHUNKS = 6;
const NEON_CHUNKS = 3;
const SAMPLE_STEP_M = 5.8;
const BRACKET_STEP_M = 4.6;
const CATWALK_SIDE = 1; // +right 侧（与 5/8 座车站错开；其余 3 座同侧站台区间自动整齐断开封头）
const STATION_CATWALK_CLEAR_HALF = 23.5; // 站台半长 21m + 2.5m 衔接净空

// 配色基准（对接全城三渲二赛璐璐暖瓷白 / 柳江青 / 紫荆紫）
const COLORS = Object.freeze({
  girderTop: 0xede8df,
  girderSide: 0xe2dcd2,
  girderLower: 0xcbc4b8,
  girderBottom: 0xbcb5a8,
  runningDeck: 0x3f4756,
  runningGroove: 0x2e3542,
  conductorRail: 0xc4d2e0,
  conductorSide: 0x8d9cad,
  catwalkTopA: 0x7e8a9a,
  catwalkTopB: 0x717d8d,
  catwalkCurb: 0x566170,
  catwalkBottom: 0x454f5e,
  guardrailTop: 0xe6ecf3,
  guardrailMid: 0xcad3de,
  bracketSteel: 0x627080,
  bracketDark: 0x46515f,
  stanchionPost: 0xd9e1ea,
  pierConcreteLight: 0xe6e0d6,
  pierConcreteMid: 0xd6cfc3,
  pierConcreteFlute: 0xc2bab0,
  pierBearingDark: 0x2e3642,
  pierCaissonCap: 0xdfd9ce,
  pierCaissonWet: 0x8f9aa0,
  neonCyan: 0x24e8d8,
  neonCyanBase: 0x7af4ea,
  neonViolet: 0xdf72ff,
  neonVioletBase: 0xe6a8ff,
});

// ---------------------------------------------------------------------------
// 1. 顶点色非索引网格构建器（自带外法线定向校核与平滑 U 坐标）
// ---------------------------------------------------------------------------
const _tmpCol = new THREE.Color();

class ColoredTrackBuilder {
  constructor(withUv = false) {
    this.withUv = withUv;
    this.positions = [];
    this.normals = [];
    this.colors = [];
    this.uvs = withUv ? [] : null;
  }

  get isEmpty() {
    return this.positions.length === 0;
  }

  get triangleCount() {
    return Math.floor(this.positions.length / 9);
  }

  pushTriRaw(a, b, c, nx, ny, nz, r, g, bl, uva, uvb, uvc) {
    this.positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    this.colors.push(r, g, bl, r, g, bl, r, g, bl);
    if (this.withUv) {
      this.uvs.push(uva[0], uva[1], uvb[0], uvb[1], uvc[0], uvc[1]);
    }
  }

  /**
   * 压入定向四边形，自动按期望外法线 (nx, ny, nz) 校正绕序，杜绝背面剔除透空。
   */
  pushQuadOriented(a, b, c, d, nx, ny, nz, colorHex, u0 = 0, u1 = 1) {
    _tmpCol.setHex(colorHex);
    const cr = _tmpCol.r;
    const cg = _tmpCol.g;
    const cb = _tmpCol.b;

    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const abz = b[2] - a[2];
    const acx = c[0] - a[0];
    const acy = c[1] - a[1];
    const acz = c[2] - a[2];

    let cx = aby * acz - abz * acy;
    let cy = abz * acx - abx * acz;
    let cz = abx * acy - aby * acx;
    const len = Math.hypot(cx, cy, cz);
    if (len < 1e-8) return;

    const dot = cx * nx + cy * ny + cz * nz;
    let fnx = cx / len;
    let fny = cy / len;
    let fnz = cz / len;

    const uvA = [u0, 0];
    const uvB = [u0, 1];
    const uvC = [u1, 1];
    const uvD = [u1, 0];

    if (dot >= 0) {
      this.pushTriRaw(a, b, c, fnx, fny, fnz, cr, cg, cb, uvA, uvB, uvC);
      this.pushTriRaw(a, c, d, fnx, fny, fnz, cr, cg, cb, uvA, uvC, uvD);
    } else {
      fnx = -fnx;
      fny = -fny;
      fnz = -fnz;
      this.pushTriRaw(a, c, b, fnx, fny, fnz, cr, cg, cb, uvA, uvC, uvB);
      this.pushTriRaw(a, d, c, fnx, fny, fnz, cr, cg, cb, uvA, uvD, uvC);
    }
  }

  /**
   * 压入闭合截面端盖（扇形三角化，用于检修栈道与护栏在车站断开处的实心封口）
   */
  pushRingCap(ringPts, normalDir, colorHex) {
    const m = ringPts.length;
    if (m < 3) return;
    _tmpCol.setHex(colorHex);
    const cr = _tmpCol.r;
    const cg = _tmpCol.g;
    const cb = _tmpCol.b;

    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let i = 0; i < m; i++) {
      cx += ringPts[i][0];
      cy += ringPts[i][1];
      cz += ringPts[i][2];
    }
    const center = [cx / m, cy / m, cz / m];
    const nl = Math.hypot(normalDir[0], normalDir[1], normalDir[2]) || 1;
    const nx = normalDir[0] / nl;
    const ny = normalDir[1] / nl;
    const nz = normalDir[2] / nl;
    const uv0 = [0, 0.5];

    for (let i = 0; i < m; i++) {
      const a = ringPts[i];
      const b = ringPts[(i + 1) % m];
      const abx = a[0] - center[0];
      const aby = a[1] - center[1];
      const abz = a[2] - center[2];
      const acx = b[0] - center[0];
      const acy = b[1] - center[1];
      const acz = b[2] - center[2];
      const dot =
        (aby * acz - abz * acy) * nx +
        (abz * acx - abx * acz) * ny +
        (abx * acy - aby * acx) * nz;
      if (dot >= 0) {
        this.pushTriRaw(center, a, b, nx, ny, nz, cr, cg, cb, uv0, uv0, uv0);
      } else {
        this.pushTriRaw(center, b, a, nx, ny, nz, cr, cg, cb, uv0, uv0, uv0);
      }
    }
  }

  toBufferGeometry(name = 'TrackGeo') {
    if (this.positions.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.name = name;
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    if (this.withUv) {
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    }
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }
}

// ---------------------------------------------------------------------------
// 2. 扫描断面定义（全部为逆时针闭合 2D 断面 [r, u]，r 沿 right，u 沿 up）
// ---------------------------------------------------------------------------

/**
 * 1.2m × 1.8m 八角倒角跨座式箱梁断面（含顶面凹槽跑道 + 中央 3D 凸起金属导电轨）
 * 每条边带独立材质/顶点色，确保顶面、侧面、倒角、导电轨层次分明。
 */
const BOX_GIRDER_PROFILE = Object.freeze([
  // 底部 -> 右侧 -> 顶面凹槽与导电轨 -> 左侧（CCW，2D 外法线 = (du, -dr)）
  { r: -0.42, u: -0.90, edgeColor: COLORS.girderBottom },  // 0->1 底面
  { r: +0.42, u: -0.90, edgeColor: COLORS.girderLower },   // 1->2 右下倒角
  { r: +0.60, u: -0.70, edgeColor: COLORS.girderSide },    // 2->3 右腹板
  { r: +0.60, u: +0.76, edgeColor: COLORS.girderTop },     // 3->4 右上倒角
  { r: +0.50, u: +0.90, edgeColor: COLORS.girderTop },     // 4->5 右顶缘混凝土台肩
  { r: +0.41, u: +0.90, edgeColor: COLORS.runningGroove }, // 5->6 右凹槽台阶
  { r: +0.39, u: +0.855, edgeColor: COLORS.runningDeck },  // 6->7 右侧防滑走行面
  { r: +0.10, u: +0.855, edgeColor: COLORS.conductorSide },// 7->8 导电轨右斜面
  { r: +0.08, u: +0.92, edgeColor: COLORS.conductorRail }, // 8->9 中央金属导电轨顶面
  { r: -0.08, u: +0.92, edgeColor: COLORS.conductorSide }, // 9->10 导电轨左斜面
  { r: -0.10, u: +0.855, edgeColor: COLORS.runningDeck },  // 10->11 左侧防滑走行面
  { r: -0.39, u: +0.855, edgeColor: COLORS.runningGroove },// 11->12 左凹槽台阶
  { r: -0.41, u: +0.90, edgeColor: COLORS.girderTop },     // 12->13 左顶缘混凝土台肩
  { r: -0.50, u: +0.90, edgeColor: COLORS.girderTop },     // 13->14 左上倒角
  { r: -0.60, u: +0.76, edgeColor: COLORS.girderSide },    // 14->15 左腹板
  { r: -0.60, u: -0.70, edgeColor: COLORS.girderLower },   // 15->0 左下倒角
]);

/**
 * 侧向 0.75m 检修栈道断面（位于 r ∈ [1.64, 2.39]，净离列车 1.55m 车体包络 0.09m，含内外挡脚边与厚实底板）
 */
function makeCatwalkDeckProfile(side) {
  const s = side >= 0 ? 1 : -1;
  const rIn = 1.64;
  const rOut = 2.39;
  const curbW = 0.07;
  const uBot = -0.69;
  const uTop = -0.57;
  const uCurb = -0.46;
  const raw = [
    { r: rIn, u: uBot, edgeColor: COLORS.catwalkBottom },
    { r: rOut, u: uBot, edgeColor: COLORS.catwalkCurb },
    { r: rOut, u: uCurb, edgeColor: COLORS.catwalkCurb },
    { r: rOut - curbW, u: uCurb, edgeColor: COLORS.catwalkCurb },
    { r: rOut - curbW, u: uTop, edgeColor: 'catwalkTop' },
    { r: rIn + curbW, u: uTop, edgeColor: COLORS.catwalkCurb },
    { r: rIn + curbW, u: uCurb, edgeColor: COLORS.catwalkCurb },
    { r: rIn, u: uCurb, edgeColor: COLORS.catwalkCurb },
  ];
  if (s > 0) return raw;
  // 镜像到 -right 时反转顺序以维持 CCW
  const mirrored = [];
  for (let i = raw.length - 1; i >= 0; i--) {
    const prevIdx = (i - 1 + raw.length) % raw.length;
    mirrored.push({
      r: -raw[i].r,
      u: raw[i].u,
      edgeColor: raw[prevIdx].edgeColor,
    });
  }
  return mirrored;
}

/**
 * 3D 方形截面管断面生成器（用于实体护栏横杆、霓虹灯条等，杜绝零厚度纸片）
 */
function makeRectProfile(rCenter, uCenter, halfW, halfH, colorHex) {
  return [
    { r: rCenter - halfW, u: uCenter - halfH, edgeColor: colorHex },
    { r: rCenter + halfW, u: uCenter - halfH, edgeColor: colorHex },
    { r: rCenter + halfW, u: uCenter + halfH, edgeColor: colorHex },
    { r: rCenter - halfW, u: uCenter + halfH, edgeColor: colorHex },
  ];
}

// ---------------------------------------------------------------------------
// 3. 沿样条扫掠辅助（按样本环生成实体管体）
// ---------------------------------------------------------------------------
function evalProfileRing(sample, profile) {
  const px = sample.pos.x;
  const py = sample.pos.y;
  const pz = sample.pos.z;
  const rx = sample.right.x;
  const ry = sample.right.y;
  const rz = sample.right.z;
  const ux = sample.up.x;
  const uy = sample.up.y;
  const uz = sample.up.z;

  const ring = new Array(profile.length);
  for (let k = 0; k < profile.length; k++) {
    const pr = profile[k].r;
    const pu = profile[k].u;
    ring[k] = [
      px + rx * pr + ux * pu,
      py + ry * pr + uy * pu,
      pz + rz * pr + uz * pu,
    ];
  }
  return ring;
}

function sweepProfileBetweenSamples(builder, s0, s1, profile, opts = {}) {
  const r0 = evalProfileRing(s0, profile);
  const r1 = evalProfileRing(s1, profile);
  const m = profile.length;
  const uvScale = opts.uvScale ?? 0.02;
  const u0 = (s0.s ?? 0) * uvScale;
  const u1 = ((s1.s ?? 0) >= (s0.s ?? 0) ? (s1.s ?? 0) : (s0.s ?? 0) + (opts.fallbackSegLen ?? 6)) * uvScale;
  const altBand = opts.altBand ? 1 : 0;

  // 段中点局部基，用于解析计算每条边的外法线
  const mrx = (s0.right.x + s1.right.x) * 0.5;
  const mry = (s0.right.y + s1.right.y) * 0.5;
  const mrz = (s0.right.z + s1.right.z) * 0.5;
  const mux = (s0.up.x + s1.up.x) * 0.5;
  const muy = (s0.up.y + s1.up.y) * 0.5;
  const muz = (s0.up.z + s1.up.z) * 0.5;

  for (let k = 0; k < m; k++) {
    const kn = (k + 1) % m;
    const dr = profile[kn].r - profile[k].r;
    const du = profile[kn].u - profile[k].u;
    // CCW 轮廓边 (dr, du) 的二维外法线为 (du, -dr)
    const nx = mrx * du - mux * dr;
    const ny = mry * du - muy * dr;
    const nz = mrz * du - muz * dr;

    let col = profile[k].edgeColor;
    if (col === 'catwalkTop') {
      col = altBand ? COLORS.catwalkTopA : COLORS.catwalkTopB;
    }
    builder.pushQuadOriented(r0[k], r0[kn], r1[kn], r1[k], nx, ny, nz, col, u0, u1);
  }

  return { r0, r1 };
}

// ---------------------------------------------------------------------------
// 4. 霓虹行波脉冲 DataTexture（0 Shader 风险，scroll offset.x 即产生流畅光脉）
// ---------------------------------------------------------------------------
function createPulseEmissiveTexture(name, { minVal = 0.72, pulseAmp = 0.28, pulses = 2, phaseShift = 0 } = {}) {
  const width = 64;
  const data = new Uint8Array(width * 4);
  for (let i = 0; i < width; i++) {
    const u = i / width;
    const wave = 0.5 + 0.5 * Math.sin((u * pulses + phaseShift) * Math.PI * 2);
    // 锐化波峰形成赛博流光节点，同时保持全线连续发光不断档
    const crest = Math.pow(wave, 2.2);
    const v = Math.min(1, Math.max(0, minVal + pulseAmp * crest));
    const byte = Math.round(v * 255);
    const o = i * 4;
    data[o] = byte;
    data[o + 1] = byte;
    data[o + 2] = byte;
    data[o + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, width, 1, THREE.RGBAFormat);
  tex.name = name;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// 5. 检修栈道 3D 悬臂托架 + 斜撑 + 护栏立柱共享原型几何（InstancedMesh，1 Draw Call）
// ---------------------------------------------------------------------------
function buildCatwalkBracketAndStanchionGeometry(side = 1) {
  const s = side >= 0 ? 1 : -1;
  const entries = [];

  // 1) 梁侧锚固钢板（贴合箱梁 r = 0.60m 腹板）
  const plateGeo = new THREE.BoxGeometry(0.08, 0.42, 0.26);
  entries.push({
    geo: plateGeo,
    pos: [s * 0.61, -0.66, 0],
    color: COLORS.bracketDark,
    disposeSource: true,
  });

  // 2) 水平钢悬臂横梁（从箱梁腹板伸至栈道外缘，真 3D 矩形梁体）
  const armLen = 1.84;
  const armGeo = new THREE.BoxGeometry(armLen, 0.13, 0.12);
  entries.push({
    geo: armGeo,
    pos: [s * (0.58 + armLen * 0.5), -0.74, 0],
    color: COLORS.bracketSteel,
    disposeSource: true,
  });

  // 3) 45° 斜向支撑肋（从箱梁下倒角斜托悬臂梁，增强近景工程结构美感）
  const ax = s * 0.52;
  const ay = -0.89;
  const bx = s * 1.94;
  const by = -0.73;
  const braceLen = Math.hypot(bx - ax, by - ay);
  const braceAng = Math.atan2(by - ay, bx - ax);
  const braceGeo = new THREE.BoxGeometry(braceLen, 0.09, 0.09);
  entries.push({
    geo: braceGeo,
    pos: [(ax + bx) * 0.5, (ay + by) * 0.5, 0],
    rot: [0, 0, braceAng],
    color: COLORS.bracketDark,
    disposeSource: true,
  });

  // 4) 栈道外缘 3D 护栏立柱（真 0.072m × 0.072m 方钢柱 + 底座加强法兰 + 顶帽）
  const postR = s * 2.35;
  const postH = 1.24; // u = -0.69 -> +0.55
  const postGeo = new THREE.BoxGeometry(0.072, postH, 0.072);
  entries.push({
    geo: postGeo,
    pos: [postR, -0.69 + postH * 0.5, 0],
    color: COLORS.stanchionPost,
    disposeSource: true,
  });

  const flangeGeo = new THREE.BoxGeometry(0.13, 0.10, 0.15);
  entries.push({
    geo: flangeGeo,
    pos: [postR, -0.64, 0],
    color: COLORS.bracketDark,
    disposeSource: true,
  });

  const capGeo = new THREE.BoxGeometry(0.10, 0.045, 0.10);
  entries.push({
    geo: capGeo,
    pos: [postR, 0.565, 0],
    color: COLORS.guardrailTop,
    disposeSource: true,
  });

  return mergeWithVertexColors(entries, { name: 'MonorailCatwalkBracketProto' });
}

// ---------------------------------------------------------------------------
// 6. Y 型跨座桥墩三大共享原型几何（全城 214 墩严格 <= 3 Draw Calls）
// ---------------------------------------------------------------------------

/**
 * 构造八边形倒角截面环 [x, z]（局部 +Z 沿线路切向，±X 沿线路横向）
 */
function makeChamferOctagonXZ(halfX, halfZ, chamfer) {
  const c = Math.min(chamfer, halfX * 0.45, halfZ * 0.45);
  return [
    [-halfX + c, -halfZ],
    [+halfX - c, -halfZ],
    [+halfX, -halfZ + c],
    [+halfX, +halfZ - c],
    [+halfX - c, +halfZ],
    [-halfX + c, +halfZ],
    [-halfX, +halfZ - c],
    [-halfX, -halfZ + c],
  ];
}

/**
 * 构造双端半圆跑道形（圆端破冰承台轮廓，圆端沿 ±Z 延伸）
 */
function makeRoundedCaissonXZ(halfX, halfZ, arcSegs = 6) {
  const rx = Math.max(0.4, halfX);
  const straightZ = Math.max(0.05, halfZ - rx);
  const ring = [];
  for (let i = 0; i <= arcSegs; i++) {
    const ang = (Math.PI * i) / arcSegs; // 0 -> PI: +X -> +Z -> -X
    ring.push([Math.cos(ang) * rx, straightZ + Math.sin(ang) * rx]);
  }
  for (let i = 0; i <= arcSegs; i++) {
    const ang = Math.PI + (Math.PI * i) / arcSegs; // PI -> 2PI: -X -> -Z -> +X
    ring.push([Math.cos(ang) * rx, -straightZ + Math.sin(ang) * rx]);
  }
  return ring;
}

/**
 * 由多道水平截面层放样出实体棱台/承台（自动计算外法线与顶点色）
 */
function buildLoftedPrismGeometry(layers, name) {
  const builder = new ColoredTrackBuilder(false);
  const ringLen = layers[0].ring.length;

  for (let li = 0; li < layers.length - 1; li++) {
    const l0 = layers[li];
    const l1 = layers[li + 1];
    const col = l0.sideColor ?? COLORS.pierConcreteMid;

    for (let i = 0; i < ringLen; i++) {
      const j = (i + 1) % ringLen;
      const b0 = [l0.ring[i][0], l0.y, l0.ring[i][1]];
      const b1 = [l0.ring[j][0], l0.y, l0.ring[j][1]];
      const t1 = [l1.ring[j][0], l1.y, l1.ring[j][1]];
      const t0 = [l1.ring[i][0], l1.y, l1.ring[i][1]];

      // 用面片质心相对轴线外向矢量作为外法线提示
      const nx = (b0[0] + b1[0] + t0[0] + t1[0]) * 0.25;
      const nz = (b0[2] + b1[2] + t0[2] + t1[2]) * 0.25;
      const ny = (l1.ring[i][0] - l0.ring[i][0]) === 0 && (l1.ring[i][1] - l0.ring[i][1]) === 0
        ? 0
        : (l1.y > l0.y ? 0.15 : -0.15);
      builder.pushQuadOriented(b0, b1, t1, t0, nx, ny, nz, col);
    }
  }

  // 顶底封口
  const first = layers[0];
  const last = layers[layers.length - 1];
  builder.pushRingCap(
    first.ring.map(([x, z]) => [x, first.y, z]),
    [0, -1, 0],
    first.capColor ?? COLORS.pierConcreteFlute
  );
  builder.pushRingCap(
    last.ring.map(([x, z]) => [x, last.y, z]),
    [0, 1, 0],
    last.capColor ?? COLORS.pierConcreteLight
  );

  return builder.toBufferGeometry(name);
}

/**
 * 桥墩原型 #1：Y 型倒角墩帽 + 橡胶支座垫块 + 抱梁侧翼 + 柱顶收分颈环
 * 原点 y = 0 对齐 pier.topY（箱梁底面），局部 +Z 沿切线方向。
 */
function buildPierCapitalGeometry() {
  const entries = [];

  // 1) 主 Y 型倒角过渡墩帽（从底部颈环 y=-1.80m 向上舒展至托梁顶面 y=-0.10m）
  const haunchGeo = buildLoftedPrismGeometry(
    [
      { y: -1.82, ring: makeChamferOctagonXZ(0.60, 0.66, 0.18), sideColor: COLORS.pierConcreteMid, capColor: COLORS.pierConcreteFlute },
      { y: -1.20, ring: makeChamferOctagonXZ(0.72, 0.72, 0.20), sideColor: COLORS.pierConcreteLight },
      { y: -0.42, ring: makeChamferOctagonXZ(0.96, 0.80, 0.22), sideColor: COLORS.pierConcreteLight },
      { y: -0.10, ring: makeChamferOctagonXZ(0.98, 0.82, 0.20), sideColor: COLORS.pierConcreteLight, capColor: COLORS.pierConcreteLight },
    ],
    'PierCapitalHaunch'
  );
  entries.push({ geo: haunchGeo, disposeSource: true });

  // 2) 左右 Y 型抱梁斜翼（托抱箱梁底倒角，使箱梁视觉稳固坐落在 Y 槽内）
  for (const s of [-1, 1]) {
    const wingGeo = new THREE.BoxGeometry(0.28, 0.44, 1.32);
    entries.push({
      geo: wingGeo,
      pos: [s * 0.76, 0.05, 0],
      rot: [0, 0, s * -0.22],
      color: COLORS.pierConcreteLight,
      disposeSource: true,
    });
  }

  // 3) 深色盆式橡胶支座与防震挡块（略微深入梁底 +0.06m，确保坡道段零缝隙）
  const bearingGeo = new THREE.BoxGeometry(0.96, 0.18, 1.06);
  entries.push({
    geo: bearingGeo,
    pos: [0, -0.02, 0],
    color: COLORS.pierBearingDark,
    disposeSource: true,
  });

  // 4) 墩帽底颈装饰环箍（自然遮蔽墩帽与变高墩身之间的拼接缝）
  const collarGeo = buildLoftedPrismGeometry(
    [
      { y: -2.06, ring: makeChamferOctagonXZ(0.66, 0.72, 0.18), sideColor: COLORS.pierConcreteFlute },
      { y: -1.96, ring: makeChamferOctagonXZ(0.72, 0.78, 0.20), sideColor: COLORS.pierConcreteLight },
      { y: -1.78, ring: makeChamferOctagonXZ(0.72, 0.78, 0.20), sideColor: COLORS.pierConcreteMid },
      { y: -1.70, ring: makeChamferOctagonXZ(0.64, 0.70, 0.18), sideColor: COLORS.pierConcreteLight },
    ],
    'PierNeckCollar'
  );
  entries.push({ geo: collarGeo, disposeSource: true });

  return mergeWithVertexColors(entries, { name: 'MonorailPierCapitalProto' });
}

/**
 * 桥墩原型 #2：单位高度（y ∈ [0, 1]）竖向凹槽倒角混凝土墩身（按实例 Y 轴缩放直抵河床/地基）
 */
function buildPierShaftGeometry() {
  const builder = new ColoredTrackBuilder(false);
  // 16 点带竖向建筑凹槽的倒角柱断面（4 个面各有浅凹槽，近景立体感极佳）
  const hx = 0.56;
  const hz = 0.62;
  const ch = 0.16;
  const gHalf = 0.16;
  const gDepth = 0.055;

  const ring = [
    // -Z 面（含凹槽）
    { x: -hx + ch, z: -hz, col: COLORS.pierConcreteLight },
    { x: -gHalf, z: -hz, col: COLORS.pierConcreteFlute },
    { x: -gHalf + 0.02, z: -hz + gDepth, col: COLORS.pierConcreteFlute },
    { x: +gHalf - 0.02, z: -hz + gDepth, col: COLORS.pierConcreteFlute },
    { x: +gHalf, z: -hz, col: COLORS.pierConcreteLight },
    { x: +hx - ch, z: -hz, col: COLORS.pierConcreteMid },
    // +X 面（含凹槽）
    { x: +hx, z: -hz + ch, col: COLORS.pierConcreteLight },
    { x: +hx, z: -gHalf, col: COLORS.pierConcreteFlute },
    { x: +hx - gDepth, z: -gHalf + 0.02, col: COLORS.pierConcreteFlute },
    { x: +hx - gDepth, z: +gHalf - 0.02, col: COLORS.pierConcreteFlute },
    { x: +hx, z: +gHalf, col: COLORS.pierConcreteLight },
    { x: +hx, z: +hz - ch, col: COLORS.pierConcreteMid },
    // +Z 面（含凹槽）
    { x: +hx - ch, z: +hz, col: COLORS.pierConcreteLight },
    { x: +gHalf, z: +hz, col: COLORS.pierConcreteFlute },
    { x: +gHalf - 0.02, z: +hz - gDepth, col: COLORS.pierConcreteFlute },
    { x: -gHalf + 0.02, z: +hz - gDepth, col: COLORS.pierConcreteFlute },
    { x: -gHalf, z: +hz, col: COLORS.pierConcreteLight },
    { x: -hx + ch, z: +hz, col: COLORS.pierConcreteMid },
    // -X 面（含凹槽）
    { x: -hx, z: +hz - ch, col: COLORS.pierConcreteLight },
    { x: -hx, z: +gHalf, col: COLORS.pierConcreteFlute },
    { x: -hx + gDepth, z: +gHalf - 0.02, col: COLORS.pierConcreteFlute },
    { x: -hx + gDepth, z: -gHalf + 0.02, col: COLORS.pierConcreteFlute },
    { x: -hx, z: -gHalf, col: COLORS.pierConcreteLight },
    { x: -hx, z: -hz + ch, col: COLORS.pierConcreteMid },
  ];

  const m = ring.length;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    const a = [ring[i].x, 0, ring[i].z];
    const b = [ring[j].x, 0, ring[j].z];
    const c = [ring[j].x, 1, ring[j].z];
    const d = [ring[i].x, 1, ring[i].z];
    const ex = b[0] - a[0];
    const ez = b[2] - a[2];
    // CCW 轮廓在 XZ 平面中，检查外法线方向指向远离原点
    let nx = ez;
    let nz = -ex;
    const mx = (a[0] + b[0]) * 0.5;
    const mz = (a[2] + b[2]) * 0.5;
    if (nx * mx + nz * mz < 0) {
      nx = -nx;
      nz = -nz;
    }
    builder.pushQuadOriented(a, b, c, d, nx, 0, nz, ring[i].col);
  }

  return builder.toBufferGeometry('MonorailPierShaftProto');
}

/**
 * 桥墩原型 #3：圆端破冰水上承台 / 陆地阶梯混凝土基座（共享 1 个 InstancedMesh）
 * 原点 y = 0 位于承台肩部，向上收分至 y = +0.45m，向下深扎至 y = -2.40m（底部深色潮湿水线裙边）。
 */
function buildPierBaseCollarGeometry() {
  const rBottom = makeRoundedCaissonXZ(1.18, 1.56, 6);
  const rMid = makeRoundedCaissonXZ(1.12, 1.48, 6);
  const rShoulder = makeRoundedCaissonXZ(1.06, 1.38, 6);
  const rCap = makeRoundedCaissonXZ(0.84, 1.06, 6);

  return buildLoftedPrismGeometry(
    [
      { y: -2.40, ring: rBottom, sideColor: COLORS.pierCaissonWet, capColor: COLORS.pierCaissonWet },
      { y: -0.95, ring: rMid, sideColor: COLORS.pierCaissonWet },
      { y: 0.00, ring: rShoulder, sideColor: COLORS.pierCaissonCap },
      { y: 0.45, ring: rCap, sideColor: COLORS.pierCaissonCap, capColor: COLORS.pierConcreteLight },
    ],
    'MonorailPierBaseProto'
  );
}

/**
 * 将单座水上桥墩的夜光水线标示环（实心 3D 环形光带）并入对应分块的青色霓虹收集器（0 额外 Draw Call）
 */
function pushWaterlineGlowRing(builder, pier, waterY) {
  const scaleX = 1.32;
  const scaleZ = 1.58;
  // 紧贴水上承台水线位置外廓（rMid = 1.12 × 1.48 再外扩 0.06m，确保 360° 完整露出零穿模）
  const localRing = makeRoundedCaissonXZ(1.12 * scaleX + 0.06, 1.48 * scaleZ + 0.06, 6);
  const yaw = Math.atan2(pier.tangentX, pier.tangentZ);
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);

  const yBot = waterY + 0.14;
  const yTop = waterY + 0.34;
  const m = localRing.length;

  const worldBot = new Array(m);
  const worldTop = new Array(m);
  const worldInnerTop = new Array(m);

  for (let i = 0; i < m; i++) {
    const lx = localRing[i][0];
    const lz = localRing[i][1];
    // 局部 (lx, lz) 绕 Y 旋转 yaw：x' = lx*cosY + lz*sinY, z' = -lx*sinY + lz*cosY
    const wx = pier.x + lx * cosY + lz * sinY;
    const wz = pier.z - lx * sinY + lz * cosY;
    const wxIn = pier.x + lx * 0.92 * cosY + lz * 0.92 * sinY;
    const wzIn = pier.z - lx * 0.92 * sinY + lz * 0.92 * cosY;
    worldBot[i] = [wx, yBot, wz];
    worldTop[i] = [wx, yTop, wz];
    worldInnerTop[i] = [wxIn, yTop + 0.03, wzIn];
  }

  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    const a = worldBot[i];
    const b = worldBot[j];
    const c = worldTop[j];
    const d = worldTop[i];
    const mx = (a[0] + b[0]) * 0.5 - pier.x;
    const mz = (a[2] + b[2]) * 0.5 - pier.z;
    const u0 = i / m;
    const u1 = (i + 1) / m;
    // 外立面光环
    builder.pushQuadOriented(a, b, c, d, mx, 0.15, mz, COLORS.neonCyan, u0, u1);
    // 顶斜面光带（从桥上与高空视角同样清晰可见）
    builder.pushQuadOriented(d, c, worldInnerTop[j], worldInnerTop[i], mx * 0.3, 1.0, mz * 0.3, COLORS.neonCyan, u0, u1);
  }
}

// ---------------------------------------------------------------------------
// 7. 辅助：判定孤长 s 是否位于同侧车站站台净空区（用于栈道整齐断开）
// ---------------------------------------------------------------------------
function isInsideSameSideStation(s, stations, totalLength, side) {
  if (!Array.isArray(stations) || stations.length === 0) return false;
  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    if (st.platformSide !== side) continue;
    const ds = Math.abs(s - st.s);
    const circDs = Math.min(ds, totalLength - ds);
    if (circDs < STATION_CATWALK_CLEAR_HALF) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// 8. 材质创建（对齐 ClayToonMaterials.js 三渲二标准，支持白膜与昼夜切换）
// ---------------------------------------------------------------------------
function createTrackMaterials(materialLib) {
  // 1) 轨道混凝土 + 走行面 + 栈道 + 护栏（统一顶点色三渲二材质）
  const trackStructuralMat = createAnimeToonMaterial(0xffffff, {
    gradient: 'crisp3',
    specStrength: 0.14,
    specThreshold: 0.89,
    rimStrength: 0.18,
    clayColor: 0xebe6dc,
  });
  trackStructuralMat.name = 'MonorailTrackStructural';
  trackStructuralMat.vertexColors = true;

  // 2) Y 型桥墩与承台混凝土（略高质感、清晰明暗转折）
  const pierConcreteMat = createAnimeToonMaterial(0xffffff, {
    gradient: 'crisp3',
    specStrength: 0.08,
    specThreshold: 0.91,
    rimStrength: 0.20,
    clayColor: 0xdfd9ce,
  });
  pierConcreteMat.name = 'MonorailPierConcrete';
  pierConcreteMat.vertexColors = true;

  // 3) 检修栈道钢托架与立柱（带微金属动漫高光）
  const bracketMetalMat = createAnimeMetalMaterial(0xffffff, {
    roughness: 0.38,
    clayColor: 0xd0cbc2,
  });
  bracketMetalMat.name = 'MonorailBracketMetal';
  bracketMetalMat.vertexColors = true;

  // 4) 赛博柳江青光带（白天呈冷青金属阳极镶条，黄昏/夜晚流光溢彩）
  const cyanPulseTex = createPulseEmissiveTexture('MonorailCyanPulse', {
    minVal: 0.72,
    pulseAmp: 0.28,
    pulses: 2,
    phaseShift: 0,
  });
  const neonCyanMat = new THREE.MeshStandardMaterial({
    name: 'MonorailNeonCyan',
    color: COLORS.neonCyanBase,
    emissive: new THREE.Color(COLORS.neonCyan),
    emissiveMap: cyanPulseTex,
    emissiveIntensity: 0.14,
    roughness: 0.24,
    metalness: 0.42,
    toneMapped: false,
  });
  neonCyanMat.userData.skipAnimeOutline = true;

  // 5) 赛博紫荆紫辅光带（反相慢速流光脉动）
  const violetPulseTex = createPulseEmissiveTexture('MonorailVioletPulse', {
    minVal: 0.68,
    pulseAmp: 0.32,
    pulses: 3,
    phaseShift: 0.35,
  });
  const neonVioletMat = new THREE.MeshStandardMaterial({
    name: 'MonorailNeonViolet',
    color: COLORS.neonVioletBase,
    emissive: new THREE.Color(COLORS.neonViolet),
    emissiveMap: violetPulseTex,
    emissiveIntensity: 0.10,
    roughness: 0.26,
    metalness: 0.40,
    toneMapped: false,
  });
  neonVioletMat.userData.skipAnimeOutline = true;

  // 若接入全局 ClayToonMaterialLibrary，自动响应白膜/三渲二切换
  let isClayMode = false;
  let unsubMode = null;
  if (materialLib && typeof materialLib.onModeChange === 'function') {
    const syncMode = (mode) => {
      isClayMode = mode === 'clay';
      trackStructuralMat.vertexColors = !isClayMode;
      trackStructuralMat.color.setHex(isClayMode ? 0xebe6dc : 0xffffff);
      trackStructuralMat.needsUpdate = true;

      pierConcreteMat.vertexColors = !isClayMode;
      pierConcreteMat.color.setHex(isClayMode ? 0xdfd9ce : 0xffffff);
      pierConcreteMat.needsUpdate = true;

      bracketMetalMat.vertexColors = !isClayMode;
      bracketMetalMat.color.setHex(isClayMode ? 0xd0cbc2 : 0xffffff);
      bracketMetalMat.needsUpdate = true;

      neonCyanMat.color.setHex(isClayMode ? 0xd6d2c9 : COLORS.neonCyanBase);
      neonVioletMat.color.setHex(isClayMode ? 0xcbc6bd : COLORS.neonVioletBase);
      if (isClayMode) {
        neonCyanMat.emissiveIntensity = 0;
        neonVioletMat.emissiveIntensity = 0;
      }
      neonCyanMat.needsUpdate = true;
      neonVioletMat.needsUpdate = true;
    };
    syncMode(materialLib.mode);
    unsubMode = materialLib.onModeChange(syncMode);
  }

  return {
    trackStructuralMat,
    pierConcreteMat,
    bracketMetalMat,
    neonCyanMat,
    neonVioletMat,
    cyanPulseTex,
    violetPulseTex,
    isClay: () => isClayMode,
    disposeModeSub: () => {
      if (unsubMode) unsubMode();
    },
  };
}

// ---------------------------------------------------------------------------
// 9. 主入口：createSkyMonorailTrack({ route, mapCtx, materials })
// ---------------------------------------------------------------------------
export function createSkyMonorailTrack({ route, mapCtx = null, materials = null } = {}) {
  if (!route || typeof route.sampleAtDistance !== 'function') {
    throw new Error('[SkyMonorailTrack] Valid route from createMonorailRoute(mapCtx) is required.');
  }

  const group = new THREE.Group();
  group.name = 'SkyMonorailTrack';

  const totalLength = route.totalLength;
  const stations = route.stations || [];
  const piers = typeof route.getPierPlacements === 'function' ? route.getPierPlacements() : [];
  const waterY = mapCtx && Number.isFinite(mapCtx.waterY) ? mapCtx.waterY : -5.0;
  const materialLib = materials || mapCtx?.materials || mapCtx?.materialLib || null;
  const mats = createTrackMaterials(materialLib);

  // 预构造断面模板
  const catwalkDeckProfile = makeCatwalkDeckProfile(CATWALK_SIDE);
  const railR = CATWALK_SIDE * 2.35;
  const topRailProfile = makeRectProfile(railR, +0.50, 0.032, 0.032, COLORS.guardrailTop);
  const midRailProfile = makeRectProfile(railR, -0.04, 0.023, 0.023, COLORS.guardrailMid);

  // 双侧赛博霓虹导引光带断面（嵌入箱梁下倒角外侧，真 3D 截面光条）
  const neonCyanProfiles = [
    makeRectProfile(+0.575, -0.73, 0.032, 0.042, COLORS.neonCyan),
    makeRectProfile(-0.575, -0.73, 0.032, 0.042, COLORS.neonCyan),
  ];
  const neonVioletProfiles = [
    makeRectProfile(+0.495, -0.835, 0.028, 0.032, COLORS.neonViolet),
    makeRectProfile(-0.495, -0.835, 0.028, 0.032, COLORS.neonViolet),
  ];
  const catwalkFasciaVioletProfile = makeRectProfile(
    CATWALK_SIDE * 2.415,
    -0.625,
    0.020,
    0.030,
    COLORS.neonViolet
  );

  // 构建 6 个结构分块收集器 + 3 个青色霓虹分块 + 3 个紫色霓虹分块
  const trackBuilders = Array.from({ length: TRACK_CHUNKS }, () => new ColoredTrackBuilder(false));
  const cyanBuilders = Array.from({ length: NEON_CHUNKS }, () => new ColoredTrackBuilder(true));
  const violetBuilders = Array.from({ length: NEON_CHUNKS }, () => new ColoredTrackBuilder(true));

  // 全环均匀采样（保证首尾精确闭环）
  const segCount = Math.max(TRACK_CHUNKS * 12, Math.round(totalLength / SAMPLE_STEP_M));
  const segLen = totalLength / segCount;
  const samples = new Array(segCount);
  for (let i = 0; i < segCount; i++) {
    samples[i] = route.sampleAtDistance(i * segLen);
  }

  // 记录检修栈道激活段，供精确布置悬臂托架与端头封口立柱
  const activeCatwalkSegs = new Uint8Array(segCount);
  for (let i = 0; i < segCount; i++) {
    const midS = (i + 0.5) * segLen;
    activeCatwalkSegs[i] = isInsideSameSideStation(midS, stations, totalLength, CATWALK_SIDE) ? 0 : 1;
  }

  // 扫掠全环箱梁、检修栈道、双层 3D 护栏横杆、赛博霓虹导引光带
  for (let i = 0; i < segCount; i++) {
    const iNext = (i + 1) % segCount;
    const s0 = samples[i];
    const s1 = samples[iNext];
    const midS = (i + 0.5) * segLen;
    const frac = midS / totalLength;
    const trackChunkIdx = Math.min(TRACK_CHUNKS - 1, Math.floor(frac * TRACK_CHUNKS));
    const neonChunkIdx = Math.min(NEON_CHUNKS - 1, Math.floor(frac * NEON_CHUNKS));

    const tb = trackBuilders[trackChunkIdx];
    const cb = cyanBuilders[neonChunkIdx];
    const vb = violetBuilders[neonChunkIdx];

    // 1) 八角倒角箱梁 + 顶面凹槽防滑跑道 + 中央 3D 导电轨
    sweepProfileBetweenSamples(tb, s0, s1, BOX_GIRDER_PROFILE, { fallbackSegLen: segLen });

    // 2) 检修栈道与双层实体 3D 护栏（避开同侧车站站台，断口自动实心封头）
    if (activeCatwalkSegs[i]) {
      const prevActive = activeCatwalkSegs[(i - 1 + segCount) % segCount];
      const nextActive = activeCatwalkSegs[iNext];
      const altBand = (i & 1) === 1;

      const deckSweep = sweepProfileBetweenSamples(tb, s0, s1, catwalkDeckProfile, {
        altBand,
        fallbackSegLen: segLen,
      });
      const topSweep = sweepProfileBetweenSamples(tb, s0, s1, topRailProfile, {
        fallbackSegLen: segLen,
      });
      const midSweep = sweepProfileBetweenSamples(tb, s0, s1, midRailProfile, {
        fallbackSegLen: segLen,
      });

      if (!prevActive) {
        const backN = [-s0.tangent.x, -s0.tangent.y, -s0.tangent.z];
        tb.pushRingCap(deckSweep.r0, backN, COLORS.catwalkCurb);
        tb.pushRingCap(topSweep.r0, backN, COLORS.guardrailTop);
        tb.pushRingCap(midSweep.r0, backN, COLORS.guardrailMid);
      }
      if (!nextActive) {
        const fwdN = [s1.tangent.x, s1.tangent.y, s1.tangent.z];
        tb.pushRingCap(deckSweep.r1, fwdN, COLORS.catwalkCurb);
        tb.pushRingCap(topSweep.r1, fwdN, COLORS.guardrailTop);
        tb.pushRingCap(midSweep.r1, fwdN, COLORS.guardrailMid);
      }

      // 栈道外缘赛博紫荆紫间断流光镶条（每 3 段亮 1 段，形成韵律感）
      if (i % 3 === 0) {
        sweepProfileBetweenSamples(vb, s0, s1, catwalkFasciaVioletProfile, {
          uvScale: 0.018,
          fallbackSegLen: segLen,
        });
      }
    }

    // 3) 梁底双侧连续赛博霓虹导引光带（柳江青 + 紫荆紫双层嵌套）
    for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
      sweepProfileBetweenSamples(cb, s0, s1, neonCyanProfiles[sideIdx], {
        uvScale: 0.016,
        fallbackSegLen: segLen,
      });
      sweepProfileBetweenSamples(vb, s0, s1, neonVioletProfiles[sideIdx], {
        uvScale: 0.022,
        fallbackSegLen: segLen,
      });
    }
  }

  // 将全部 142 座水上桥墩的夜光水线环并入对应分块的青色霓虹网格（0 额外 Draw Call）
  for (let i = 0; i < piers.length; i++) {
    const pier = piers[i];
    if (!pier.isWater) continue;
    const frac = Math.max(0, Math.min(0.9999, (pier.s ?? 0) / totalLength));
    const neonChunkIdx = Math.min(NEON_CHUNKS - 1, Math.floor(frac * NEON_CHUNKS));
    pushWaterlineGlowRing(cyanBuilders[neonChunkIdx], pier, waterY);
  }

  // 生成分块静态 Mesh（支持视锥裁剪）
  let drawCalls = 0;
  let totalTriangles = 0;

  for (let c = 0; c < TRACK_CHUNKS; c++) {
    const geo = trackBuilders[c].toBufferGeometry(`MonorailTrack_Chunk_${c}`);
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, mats.trackStructuralMat);
    mesh.name = `MonorailTrack_Chunk_${c}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.userData.walkable = false;
    mesh.userData.obstacle = false;
    mesh.userData.noMerge = true;
    group.add(mesh);
    drawCalls++;
    totalTriangles += trackBuilders[c].triangleCount;
  }

  for (let c = 0; c < NEON_CHUNKS; c++) {
    const cyanGeo = cyanBuilders[c].toBufferGeometry(`MonorailNeonCyan_Chunk_${c}`);
    if (cyanGeo) {
      const mesh = new THREE.Mesh(cyanGeo, mats.neonCyanMat);
      mesh.name = `MonorailNeonCyan_Chunk_${c}`;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.matrixAutoUpdate = false;
      mesh.userData.walkable = false;
      mesh.userData.obstacle = false;
      mesh.userData.skipAnimeOutline = true;
      mesh.userData.noMerge = true;
      group.add(mesh);
      drawCalls++;
      totalTriangles += cyanBuilders[c].triangleCount;
    }

    const violetGeo = violetBuilders[c].toBufferGeometry(`MonorailNeonViolet_Chunk_${c}`);
    if (violetGeo) {
      const mesh = new THREE.Mesh(violetGeo, mats.neonVioletMat);
      mesh.name = `MonorailNeonViolet_Chunk_${c}`;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.matrixAutoUpdate = false;
      mesh.userData.walkable = false;
      mesh.userData.obstacle = false;
      mesh.userData.skipAnimeOutline = true;
      mesh.userData.noMerge = true;
      group.add(mesh);
      drawCalls++;
      totalTriangles += violetBuilders[c].triangleCount;
    }
  }

  // -------------------------------------------------------------------------
  // 检修栈道 3D 悬臂钢托架 + 斜撑 + 护栏立柱（单 InstancedMesh = 1 Draw Call）
  // -------------------------------------------------------------------------
  const bracketSamples = [];
  const bracketCountEst = Math.round(totalLength / BRACKET_STEP_M);
  const actualBracketStep = totalLength / bracketCountEst;
  for (let i = 0; i < bracketCountEst; i++) {
    const s = i * actualBracketStep;
    if (isInsideSameSideStation(s, stations, totalLength, CATWALK_SIDE)) continue;
    bracketSamples.push(route.sampleAtDistance(s));
  }
  // 在同侧车站断口两端各补 1 根收口端柱
  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    if (st.platformSide !== CATWALK_SIDE) continue;
    bracketSamples.push(route.sampleAtDistance(st.s - STATION_CATWALK_CLEAR_HALF - 0.15));
    bracketSamples.push(route.sampleAtDistance(st.s + STATION_CATWALK_CLEAR_HALF + 0.15));
  }

  if (bracketSamples.length > 0) {
    const bracketProto = buildCatwalkBracketAndStanchionGeometry(CATWALK_SIDE);
    const bracketInst = new THREE.InstancedMesh(bracketProto, mats.bracketMetalMat, bracketSamples.length);
    bracketInst.name = 'MonorailCatwalkBrackets';
    bracketInst.castShadow = false;
    bracketInst.receiveShadow = true;
    bracketInst.frustumCulled = false; // 跨全城 8.5km，禁止按原点单体包围球误裁
    bracketInst.userData.walkable = false;
    bracketInst.userData.obstacle = false;
    bracketInst.userData.noMerge = true;

    const basisMat = new THREE.Matrix4();
    const negTangent = new THREE.Vector3();
    for (let i = 0; i < bracketSamples.length; i++) {
      const smp = bracketSamples[i];
      // 右手正交基：right × up = -tangent，保证 determinant = +1 避免镜像反转面法线
      negTangent.copy(smp.tangent).negate();
      basisMat.makeBasis(smp.right, smp.up, negTangent);
      basisMat.setPosition(smp.pos);
      bracketInst.setMatrixAt(i, basisMat);
    }
    bracketInst.instanceMatrix.needsUpdate = true;
    group.add(bracketInst);
    drawCalls++;

    const protoTris = Math.round(
      bracketProto.index ? bracketProto.index.count / 3 : bracketProto.attributes.position.count / 3
    );
    totalTriangles += protoTris * bracketSamples.length;
  }

  // -------------------------------------------------------------------------
  // Y 型跨座桥墩 + 槽纹墩身 + 水上破冰承台/陆地基座 + 跨路门式横梁
  // -------------------------------------------------------------------------
  let waterPierCount = 0;
  let landPierCount = 0;
  const landPierBases = [];
  if (piers.length > 0) {
    const capitalGeo = buildPierCapitalGeometry();
    const shaftGeo = buildPierShaftGeometry();
    const baseGeo = buildPierBaseCollarGeometry();

    // 展开实际落地墩柱表（普通单柱桥墩 1 根；跨路门式桥墩 2 根路外立柱或单侧 L 型悬臂柱，确保 0 墩柱落入机动车道）
    const columnSpecs = [];
    const portalBeamBuilder = new ColoredTrackBuilder(false);
    const pushPortalBox = (cx, cy, cz, dirX, dirZ, rx, rz, halfAlong, halfH, halfSpan, colTop, colSide) => {
      const y0 = cy - halfH;
      const y1 = cy + halfH;
      const mk = (a, s, y) => [cx + dirX * a + rx * s, y, cz + dirZ * a + rz * s];
      const b0 = mk(-halfAlong, -halfSpan, y0);
      const b1 = mk(+halfAlong, -halfSpan, y0);
      const b2 = mk(+halfAlong, +halfSpan, y0);
      const b3 = mk(-halfAlong, +halfSpan, y0);
      const t0 = mk(-halfAlong, -halfSpan, y1);
      const t1 = mk(+halfAlong, -halfSpan, y1);
      const t2 = mk(+halfAlong, +halfSpan, y1);
      const t3 = mk(-halfAlong, +halfSpan, y1);
      portalBeamBuilder.pushQuadOriented(t0, t1, t2, t3, 0, 1, 0, colTop);
      portalBeamBuilder.pushQuadOriented(b0, b3, b2, b1, 0, -1, 0, COLORS.pierConcreteFlute);
      portalBeamBuilder.pushQuadOriented(b0, b1, t1, t0, -rx, 0, -rz, colSide);
      portalBeamBuilder.pushQuadOriented(b2, b3, t3, t2, rx, 0, rz, colSide);
      portalBeamBuilder.pushQuadOriented(b1, b2, t2, t1, dirX, 0, dirZ, colSide);
      portalBeamBuilder.pushQuadOriented(b3, b0, t0, t3, -dirX, 0, -dirZ, colSide);
    };

    for (let i = 0; i < piers.length; i++) {
      const p = piers[i];
      const yaw = Math.atan2(p.tangentX, p.tangentZ);
      const shaftTop = p.topY - 1.78;
      if (Array.isArray(p.portalLegs) && p.portalLegs.length > 0) {
        const rx = -p.tangentZ;
        const rz = p.tangentX;
        let minOff = 0;
        let maxOff = 0;
        for (let li = 0; li < p.portalLegs.length; li++) {
          const leg = p.portalLegs[li];
          if (leg.offset < minOff) minOff = leg.offset;
          if (leg.offset > maxOff) maxOff = leg.offset;
          columnSpecs.push({
            x: leg.x,
            z: leg.z,
            yaw,
            shaftTop: shaftTop - 0.55,
            bottomY: leg.bottomY,
            isWater: false,
          });
        }
        // 门式/悬臂高空横梁（距地 >= 10m，不阻碍下方机动车道通行）
        const spanMin = minOff - 0.85;
        const spanMax = maxOff + 0.85;
        const midOff = (spanMin + spanMax) * 0.5;
        const halfSpan = (spanMax - spanMin) * 0.5;
        pushPortalBox(
          p.x + rx * midOff,
          shaftTop - 0.58,
          p.z + rz * midOff,
          p.tangentX,
          p.tangentZ,
          rx,
          rz,
          0.74,
          0.64,
          halfSpan,
          COLORS.pierConcreteLight,
          COLORS.pierConcreteMid
        );
      } else {
        columnSpecs.push({
          x: p.x,
          z: p.z,
          yaw,
          shaftTop,
          bottomY: p.bottomY,
          isWater: p.isWater,
        });
      }
    }

    const capitalInst = new THREE.InstancedMesh(capitalGeo, mats.pierConcreteMat, piers.length);
    capitalInst.name = 'MonorailPierCapitals';
    capitalInst.castShadow = true;
    capitalInst.receiveShadow = true;
    capitalInst.frustumCulled = false;
    capitalInst.userData.walkable = false;
    capitalInst.userData.obstacle = false;
    capitalInst.userData.noMerge = true;

    const shaftInst = new THREE.InstancedMesh(shaftGeo, mats.pierConcreteMat, columnSpecs.length);
    shaftInst.name = 'MonorailPierShafts';
    shaftInst.castShadow = true;
    shaftInst.receiveShadow = true;
    shaftInst.frustumCulled = false;
    shaftInst.userData.walkable = false;
    shaftInst.userData.obstacle = true;
    shaftInst.userData.noMerge = true;

    const baseInst = new THREE.InstancedMesh(baseGeo, mats.pierConcreteMat, columnSpecs.length);
    baseInst.name = 'MonorailPierBases';
    baseInst.castShadow = false;
    baseInst.receiveShadow = true;
    baseInst.frustumCulled = false;
    baseInst.userData.walkable = false;
    baseInst.userData.obstacle = true;
    baseInst.userData.noMerge = true;

    const dummyPos = new THREE.Vector3();
    const dummyQuat = new THREE.Quaternion();
    const dummyScale = new THREE.Vector3();
    const upAxis = new THREE.Vector3(0, 1, 0);
    const instMat = new THREE.Matrix4();

    for (let i = 0; i < piers.length; i++) {
      const p = piers[i];
      const yaw = Math.atan2(p.tangentX, p.tangentZ);
      dummyQuat.setFromAxisAngle(upAxis, yaw);
      // 1) Y 型墩帽：原点紧贴箱梁底面 pier.topY
      dummyPos.set(p.x, p.topY, p.z);
      dummyScale.set(1, 1, 1);
      instMat.compose(dummyPos, dummyQuat, dummyScale);
      capitalInst.setMatrixAt(i, instMat);
    }

    for (let i = 0; i < columnSpecs.length; i++) {
      const c = columnSpecs[i];
      dummyQuat.setFromAxisAngle(upAxis, c.yaw);

      // 2) 槽纹混凝土墩身
      const shaftH = Math.max(0.8, c.shaftTop - c.bottomY);
      dummyPos.set(c.x, c.bottomY, c.z);
      dummyScale.set(1, shaftH, 1);
      instMat.compose(dummyPos, dummyQuat, dummyScale);
      shaftInst.setMatrixAt(i, instMat);

      // 3) 水上圆端破冰承台 / 陆地阶梯混凝土基座
      if (c.isWater) {
        waterPierCount++;
        dummyPos.set(c.x, waterY + 0.85, c.z);
        dummyScale.set(1.32, 1.25, 1.58);
      } else {
        landPierCount++;
        const terrainY = c.bottomY + 2.0;
        dummyPos.set(c.x, terrainY + 0.42, c.z);
        dummyScale.set(1.06, 0.85, 1.06);
        landPierBases.push({
          x: c.x,
          z: c.z,
          cos: Math.cos(c.yaw),
          sin: Math.sin(c.yaw),
          halfW: 1.14,
          halfL: 1.48,
          topY: terrainY + 0.42 + 0.45 * 0.85,
          baseY: terrainY - 0.5,
        });
      }
      instMat.compose(dummyPos, dummyQuat, dummyScale);
      baseInst.setMatrixAt(i, instMat);
    }

    capitalInst.instanceMatrix.needsUpdate = true;
    shaftInst.instanceMatrix.needsUpdate = true;
    baseInst.instanceMatrix.needsUpdate = true;

    group.add(capitalInst, shaftInst, baseInst);
    drawCalls += 3;

    const portalGeo = portalBeamBuilder.toBufferGeometry('MonorailPortalCrossbeams_Geo');
    if (portalGeo) {
      const portalMesh = new THREE.Mesh(portalGeo, mats.pierConcreteMat);
      portalMesh.name = 'MonorailPortalCrossbeams';
      portalMesh.castShadow = true;
      portalMesh.receiveShadow = true;
      portalMesh.matrixAutoUpdate = false;
      portalMesh.userData.walkable = false;
      portalMesh.userData.obstacle = false; // collision-allow-passthrough: high overhead monorail portal crossbeam >= 10m above road
      portalMesh.userData.noMerge = true;
      group.add(portalMesh);
      drawCalls += 1;
      totalTriangles += portalBeamBuilder.triangleCount;
    }

    const countGeoTris = (g) =>
      Math.round(g.index ? g.index.count / 3 : (g.attributes?.position?.count || 0) / 3);
    totalTriangles +=
      countGeoTris(capitalGeo) * piers.length +
      (countGeoTris(shaftGeo) + countGeoTris(baseGeo)) * columnSpecs.length;
  }

  // -------------------------------------------------------------------------
  // 昼夜与赛博流光动画更新（零分配、零动态光源）
  // -------------------------------------------------------------------------
  let lastWorldTime = 0;

  function update(dt = 0, nightFactor = 0, worldTimeSec = undefined) {
    if (Number.isFinite(worldTimeSec)) {
      lastWorldTime = worldTimeSec;
    } else if (Number.isFinite(dt)) {
      lastWorldTime += dt;
    }

    if (mats.isClay()) {
      mats.neonCyanMat.emissiveIntensity = 0;
      mats.neonVioletMat.emissiveIntensity = 0;
      return;
    }

    const nf = Math.max(0, Math.min(1, Number(nightFactor) || 0));
    // 平滑 S 曲线，让黄昏（0.45..0.7）即浮现迷人的江面赛博光河
    const glowCurve = nf * nf * (3 - 2 * nf);
    const pulseA = 1.0 + 0.11 * Math.sin(lastWorldTime * 1.55);
    const pulseB = 1.0 + 0.13 * Math.sin(lastWorldTime * 1.15 + 1.8);

    // 白天为克制的阳极金属光泽，黄昏与夜晚转为高饱和发光云轨光带
    mats.neonCyanMat.emissiveIntensity = (0.14 + glowCurve * 2.15) * (1.0 - glowCurve * 0.12 + glowCurve * 0.12 * pulseA);
    mats.neonVioletMat.emissiveIntensity = (0.10 + glowCurve * 1.80) * (1.0 - glowCurve * 0.14 + glowCurve * 0.14 * pulseB);

    // 滚动 1D 脉冲纹理，营造沿 8.5km 环线流动的能量光脉
    mats.cyanPulseTex.offset.x = -((lastWorldTime * 0.085) % 1);
    mats.violetPulseTex.offset.x = (lastWorldTime * 0.055) % 1;
  }

  // 初始化为白天状态
  update(0, 0, 0);

  const stats = Object.freeze({
    drawCalls,
    triangles: totalTriangles,
    pierCount: piers.length,
    waterPierCount,
    landPierCount,
    bracketCount: bracketSamples.length,
    trackChunks: TRACK_CHUNKS,
    neonChunks: NEON_CHUNKS,
    lights: 0,
  });

  group.userData.stats = stats;

  function dispose() {
    mats.disposeModeSub?.();
    mats.cyanPulseTex?.dispose?.();
    mats.violetPulseTex?.dispose?.();
    mats.trackStructuralMat?.dispose?.();
    mats.pierConcreteMat?.dispose?.();
    mats.bracketMetalMat?.dispose?.();
    mats.neonCyanMat?.dispose?.();
    mats.neonVioletMat?.dispose?.();
    group.traverse((obj) => {
      if (obj.isMesh && obj.geometry) {
        obj.geometry.dispose();
      }
    });
    if (group.parent) group.parent.remove(group);
  }

  return {
    group,
    landPierBases,
    update,
    disposeModeSub: mats.disposeModeSub,
    dispose,
    stats,
  };
}

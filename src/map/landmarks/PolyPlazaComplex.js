import { addBench } from '../RestSpots.js';
import * as THREE from 'three';
import {
  createAnimeToonMaterial,
  createAnimeGlassMaterial,
} from '../../engine/ClayToonMaterials.js';
import {
  getOrCreateCached,
  mergeWithVertexColors,
  measureAsset,
} from '../../player/ProceduralAssetUtils.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';
import { getRealisticTreeBundle } from '../urban/RealisticFoliageHelper.js';

/**
 * 保利商业广场 + 保利国际中心（PolyPlazaComplex）1:1 VR 实景精雕滨江地标综合体
 * （src/map/landmarks/PolyPlazaComplex.js）
 *
 * 严格对标大美柳州 VR 全景 (`vr_zone_d_poly_plaza_center.png`) 与 `geometry.json` / `urban-districts.json`
 * 实测轮廓（`b#5181` 保利商业广场、`b#5182` 保利国际中心及前场低矮商业亭 `b#5210/5202/5212/5253`）：
 *
 * 1. 精确实景方位（+X 东朝柳江/滨江东路/双渔汇，-X 西朝白沙路，-Z 北朝保利大江郡，+Z 南朝潭中中路/壶东大桥西引道）：
 *    - 保利商业广场（`b#5181`, 117.6×64.5m, h=24.4m）：
 *      * 标志性圆弧双叶曲面体块，外包 1024×512 Canvas 2D 高清「银白与暖灰褐交错叶脉/菱形鳞片幕墙」3D 闭合外壳（0 纸片！）；
 *      * 西立面弧形主正面高挂金色「P 保利商业广场 POLY PLAZA」大标 + 正下方巨型鲜红金户外 LED 视频大屏；
 *      * 底层深退双层暗青玻璃底商长廊（含醒目肯德基 KFC 鲜红店招与星巴克咖啡入口门头）+ 屋面采光天窗与集群 HVAC 设备；
 *    - 保利国际中心（`b#5182`, 8 点切角钻石平面 47.2×50.2m, 实景校准高度 184m）：
 *      * 深蓝青高反射全玻璃幕墙 + 八面通高 3D 银灰金属竖向遮阳翅片肋条 + 分段深色水平设备百叶带 + 阶梯顶冠与航空信标；
 *      * 西南入口标志性大悬挑银钢玻璃雨棚与斜拉钢索（`overhang obstacle=false`）+ 「保利国际中心」门头；
 *    - 可步行花岗岩前场与滨江商业广场（`walkable=true, obstacle=false`）：
 *      * 涵盖 `b#5210/5253/5212/5202` 滨江低层精品商业亭、斜坡蓝绿玻璃地下车库扶梯采光亭、阶梯深绿/金黄修剪灌木花池
 *        （`curbH=0.50m` + 实心绿篱核 `obstacle=true`）、弧形落客区防撞护桩（`isThinBarrier=true`）与常绿乔木列；
 *      * 严避白沙路、滨江东路、潭中中路/壶东桥西引道、`hudong-north-covered-walk` 及北侧保利大江郡高层。
 * 2. 性能与碰撞硬红线：
 *    - 11 个可见 Mesh（<= 12），0 实时动态光源，`mergeWithVertexColors` 合批，0 NaN 顶点，完整 `clay`/`toon` 与昼夜自发光同步。
 */

const PROTO_CACHE = new Map();
const MAT_CACHE = new Map();
const TEX_CACHE = new Map();

// ---------------------------------------------------------------------------
// 0. 精确排斥区导出（仅剔除 b#5181, b#5182, b#5202, b#5210, b#5212, b#5253 共 6 栋！）
//    严避白沙路(X≤-205)、滨江东路(X≥88)、hudong-north-covered-walk(X≥95)、潭中/壶东引道(Z≥-2458)及保利大江郡(Z≤-2582)
// ---------------------------------------------------------------------------

export const POLY_PLAZA_EXCLUSION = Object.freeze({
  id: 'poly-plaza',
  name: '保利商业广场与保利国际中心（叶脉鳞片商业体/184m钻石主塔/花岗岩前场）',
  stage4Dir: 'src/map/landmarks/PolyPlazaComplex.js',
  minX: -198.0,
  maxX: 78.0,
  minZ: -2588.5,
  maxZ: -2462.0,
  polygon: Object.freeze([
    Object.freeze([-198.0, -2581.5]),
    Object.freeze([54.0, -2581.5]),
    Object.freeze([54.0, -2588.5]),
    Object.freeze([78.0, -2588.5]),
    Object.freeze([78.0, -2464.0]),
    Object.freeze([-75.0, -2464.0]),
    Object.freeze([-180.0, -2462.0]),
    Object.freeze([-198.0, -2464.5]),
  ]),
});

// ---------------------------------------------------------------------------
// 1. 实测精准建筑轮廓（100% 对齐 geometry.json）
// ---------------------------------------------------------------------------

// 保利商业广场主商城 b#5181 实测 20 点轮廓（顺时针闭合，略圆润倒角形成真实双叶流线造型）
const POLY_MALL_RING = [
  [-32.3, -2547.7], [-38.1, -2554.0], [-125.4, -2554.3], [-127.1, -2549.9],
  [-125.2, -2548.4], [-129.2, -2544.3], [-148.6, -2543.4], [-149.3, -2526.3],
  [-143.7, -2521.2], [-131.2, -2533.6], [-123.6, -2533.6], [-103.4, -2513.2],
  [-102.4, -2501.9], [-113.1, -2490.6], [-65.0, -2489.8], [-60.0, -2495.7],
  [-53.0, -2495.7], [-53.0, -2502.0], [-44.0, -2511.8], [-31.7, -2511.8],
];

// 保利国际中心主塔 b#5182 实测 8 点切角钻石轮廓（cx = -139.1, cz = -2503.5）
const POLY_TOWER_RING = [
  [-132.5, -2478.8], [-115.5, -2496.6], [-116.6, -2508.0], [-136.9, -2528.6],
  [-144.6, -2528.6], [-162.7, -2510.8], [-162.5, -2496.0], [-141.9, -2478.4],
];

const POLY_TOWER_CX = -139.1;
const POLY_TOWER_CZ = -2503.5;
const POLY_TOWER_HEIGHT = 184.0; // VR 实景 46F 滨江地标超高层（傲视北侧 100m 保利大江郡！）
const POLY_MALL_HEIGHT = 24.4;   // 实景 5F 商业综合体

// ---------------------------------------------------------------------------
// 2. 地形采样与实心几何辅助工具
// ---------------------------------------------------------------------------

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

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function getSharedGeos() {
  return getOrCreateCached(PROTO_CACHE, 'polyPlazaComplexGeos_v2', () => {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const unitCyl8 = new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1, false);
    const unitSphere = new THREE.SphereGeometry(0.5, 10, 7);
    const unitShrub = new THREE.IcosahedronGeometry(0.5, 1);

    const treeTrunkGeo = new THREE.CylinderGeometry(0.18, 0.30, 3.6, 8, 1, false);
    treeTrunkGeo.translate(0, 1.8, 0);

    const crownParts = [
      { geo: new THREE.IcosahedronGeometry(2.15, 1), pos: [0, 1.05, 0], scale: [1.14, 0.80, 1.12], color: 0x3f843a },
      { geo: new THREE.IcosahedronGeometry(1.68, 1), pos: [1.22, 0.42, 0.78], scale: [1.05, 0.74, 1.02], color: 0x4f9444 },
      { geo: new THREE.IcosahedronGeometry(1.62, 1), pos: [-1.20, 0.46, 0.72], scale: [1.04, 0.74, 1.04], color: 0x347030 },
      { geo: new THREE.IcosahedronGeometry(1.58, 1), pos: [0.74, 0.36, -1.14], scale: [1.02, 0.72, 1.04], color: 0x468b3e },
      { geo: new THREE.IcosahedronGeometry(1.56, 1), pos: [-1.02, 0.38, -0.94], scale: [1.00, 0.72, 1.00], color: 0x377633 },
    ];
    const treeCrownGeo = mergeWithVertexColors(crownParts);
    for (const p of crownParts) p.geo.dispose();

    return { unitBox, unitCyl8, unitSphere, unitShrub, treeTrunkGeo, treeCrownGeo };
  });
}

function pushBox(bucket, geos, x0, x1, y0, y1, z0, z1, color) {
  const sx = x1 - x0;
  const sy = y1 - y0;
  const sz = z1 - z0;
  if (!(sx > 0.004 && sy > 0.004 && sz > 0.004)) return;
  bucket.push({
    geo: geos.unitBox,
    pos: [(x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5],
    scale: [sx, sy, sz],
    color,
  });
}

function pushRotBox(bucket, geos, cx, cy, cz, sx, sy, sz, rotY, color, rotX = 0, rotZ = 0) {
  if (!(sx > 0.004 && sy > 0.004 && sz > 0.004)) return;
  bucket.push({
    geo: geos.unitBox,
    pos: [cx, cy, cz],
    rot: [rotX, rotY, rotZ, 'YXZ'],
    scale: [sx, sy, sz],
    color,
  });
}

function pushCyl(bucket, geos, x, y0, y1, z, r, color) {
  const h = y1 - y0;
  if (!(h > 0.004 && r > 0.004)) return;
  bucket.push({
    geo: geos.unitCyl8,
    pos: [x, (y0 + y1) * 0.5, z],
    scale: [r * 2, h, r * 2],
    color,
  });
}

function pushSphere(bucket, geos, x, y, z, rx, ry, rz, color) {
  if (!(rx > 0.004 && ry > 0.004 && rz > 0.004)) return;
  bucket.push({
    geo: geos.unitSphere,
    pos: [x, y, z],
    scale: [rx * 2, ry * 2, rz * 2],
    color,
  });
}

function pushShrub(bucket, geos, x, y, z, rx, ry, rz, color, rotY = 0) {
  if (!(rx > 0.004 && ry > 0.004 && rz > 0.004)) return;
  bucket.push({
    geo: geos.unitShrub,
    pos: [x, y, z],
    rot: [0, rotY, 0],
    scale: [rx * 2, ry * 2, rz * 2],
    color,
  });
}

function pushStrut3D(bucket, geos, pA, pB, thickW, thickD, color) {
  const dx = pB[0] - pA[0];
  const dy = pB[1] - pA[1];
  const dz = pB[2] - pA[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 0.02) return;
  const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const mat = new THREE.Matrix4().compose(
    new THREE.Vector3((pA[0] + pB[0]) * 0.5, (pA[1] + pB[1]) * 0.5, (pA[2] + pB[2]) * 0.5),
    quat,
    new THREE.Vector3(thickW, len + 0.04, thickD)
  );
  bucket.push({ geo: geos.unitBox, matrix: mat, color });
}

function makeExtrudedPolygonGeo(ringXZ, y0, y1) {
  const shape = new THREE.Shape();
  for (let i = 0; i < ringXZ.length; i++) {
    const [x, z] = ringXZ[i];
    if (i === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.05, y1 - y0),
    bevelEnabled: false,
    curveSegments: 1,
  });
  geo.rotateX(-Math.PI * 0.5);
  geo.translate(0, y0, 0);
  geo.computeVertexNormals();
  return geo;
}

/** 围绕质心按比例缩放闭合多边形环（用于内缩玻璃幕墙或外挑檐口） */
function scaleRingAbout(ring, cx, cz, factor) {
  return ring.map(([x, z]) => [cx + (x - cx) * factor, cz + (z - cz) * factor]);
}

/** 将折线多边形按 Chaikin 平滑圆角（1:1 呈现保利商业广场优雅流线弧角，告别呆板尖角！） */
function smoothClosedRing(ring, rounds = 2) {
  let pts = ring.slice();
  for (let r = 0; r < rounds; r++) {
    const next = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // 保留长直边中段比例，仅柔化转角 18%
      const f = Math.min(0.24, Math.max(0.08, 3.8 / Math.max(len, 1.0)));
      next.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
      next.push([b[0] - (b[0] - a[0]) * f, b[1] - (b[1] - a[1]) * f]);
    }
    pts = next;
  }
  return pts;
}

/** 计算多边形有符号面积（XZ 平面；>0 表示从上方看逆时针，<0 表示顺时针） */
function signedAreaXZ(ring) {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a * 0.5;
}

/**
 * 构建带连续弧长 UV 映射的真实 3D 闭合雕塑幕墙外壳（用于保利商业广场银白叶脉鳞片幕墙！）：
 * 外壁 + 内壁（内缩 wallThick）+ 顶檐封口 + 底檐封口全闭合，0 纸片，外法线自动校准严格朝外！
 */
function makeTexturedClosedShellGeo(ring, yBot, yTop, wallThick, uTileMeters, vTileMeters) {
  const area = signedAreaXZ(ring);
  // 统一为 XZ 平面“顺时针”（area < 0 时沿边 (dx, dz) 向左法线 (dz, -dx) 朝外？先检验！）
  // 检验正方形 [0,0]->[1,0]->[1,1]->[0,1] (在 X右 Z下 坐标系里是顺时针):
  // area = (0*0-1*0)+(1*1-1*0)+(1*1-0*1)+(0*0-0*1) = +1 > 0!
  // 边 [0,0]->[1,0] (dx=1,dz=0) 的外法线是 (0,-1) = (dz, -dx)!
  // 因此 area > 0 时，外法线 = (+dz, -dx) / len；area < 0 时先反转数组！
  const pts = area > 0 ? ring.slice() : ring.slice().reverse();
  const n = pts.length;

  // 计算每个顶点的平均单位外法线（用于内缩壁厚与微小波浪起伏）
  const vNorm = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const cur = pts[i];
    const next = pts[(i + 1) % n];
    const d1x = cur[0] - prev[0], d1z = cur[1] - prev[1], l1 = Math.hypot(d1x, d1z) || 1;
    const d2x = next[0] - cur[0], d2z = next[1] - cur[1], l2 = Math.hypot(d2x, d2z) || 1;
    const n1x = d1z / l1, n1z = -d1x / l1;
    const n2x = d2z / l2, n2z = -d2x / l2;
    let mx = n1x + n2x, mz = n1z + n2z;
    const ml = Math.hypot(mx, mz) || 1;
    vNorm.push([mx / ml, mz / ml]);
  }

  const pos = [];
  const uv = [];
  const pushTri = (a, b, c, ua, va, ub, vb, uc, vc) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uv.push(ua, va, ub, vb, uc, vc);
  };

  const h = yTop - yBot;
  const vMax = h / vTileMeters;
  let arc = 0;

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = pts[i][0], az = pts[i][1];
    const bx = pts[j][0], bz = pts[j][1];
    const segLen = Math.hypot(bx - ax, bz - az);
    if (segLen < 0.05) continue;

    const u0 = arc / uTileMeters;
    const u1 = (arc + segLen) / uTileMeters;
    arc += segLen;

    // 微微上宽下收的雕塑感（顶部略外探 0.35m，还原保利商业广场饱满圆润的“花瓣”体量）
    const outBot = 0.0;
    const outTop = 0.32;
    const aB = [ax + vNorm[i][0] * outBot, yBot, az + vNorm[i][1] * outBot];
    const bB = [bx + vNorm[j][0] * outBot, yBot, bz + vNorm[j][1] * outBot];
    const aT = [ax + vNorm[i][0] * outTop, yTop, az + vNorm[i][1] * outTop];
    const bT = [bx + vNorm[j][0] * outTop, yTop, bz + vNorm[j][1] * outTop];

    const aBi = [ax - vNorm[i][0] * wallThick, yBot, az - vNorm[i][1] * wallThick];
    const bBi = [bx - vNorm[j][0] * wallThick, yBot, bz - vNorm[j][1] * wallThick];
    const aTi = [ax - vNorm[i][0] * wallThick, yTop, az - vNorm[i][1] * wallThick];
    const bTi = [bx - vNorm[j][0] * wallThick, yTop, bz - vNorm[j][1] * wallThick];

    // 校验外立面绕序：(bB - aB) x (bT - aB) = (dx,0,dz) x (dx,h,dz) = (-h*dz, 0, h*dx) -> 朝内！
    // 故 (aB, bT, bB) 与 (aB, aT, bT) 的法线为 (+h*dz, 0, -h*dx) -> 严格朝外！
    pushTri(aB, bT, bB, u0, 0, u1, vMax, u1, 0);
    pushTri(aB, aT, bT, u0, 0, u0, vMax, u1, vMax);

    // 内壁（反向绕序闭合实体）
    pushTri(aBi, bBi, bTi, 0, 0, 0.05, 0, 0.05, 0.05);
    pushTri(aBi, bTi, aTi, 0, 0, 0.05, 0.05, 0, 0.05);

    // 顶封口 (+Y)
    pushTri(aT, aTi, bTi, 0, 0.96, 0, 1.0, 0.05, 1.0);
    pushTri(aT, bTi, bT, 0, 0.96, 0.05, 1.0, 0.05, 0.96);

    // 底封口 (-Y)
    pushTri(aB, bB, bBi, 0, 0, 0.05, 0, 0.05, 0.04);
    pushTri(aB, bBi, aBi, 0, 0, 0.05, 0.04, 0, 0.04);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

/** 推入单面朝向 (nx, 0, nz) 的高清招牌四边形（0 镜像，正法线朝外） */
function pushSignQuad(signBuf, cx, cy, cz, nx, nz, w, h, uvRect) {
  const len = Math.hypot(nx, nz) || 1;
  const ux = nx / len;
  const uz = nz / len;
  const rx = uz;
  const rz = -ux;
  const hw = w * 0.5;
  const hh = h * 0.5;
  const ax = cx - rx * hw, az = cz - rz * hw;
  const bx = cx + rx * hw, bz = cz + rz * hw;
  const y0 = cy - hh, y1 = cy + hh;

  signBuf.pos.push(
    ax, y0, az, bx, y0, bz, bx, y1, bz,
    ax, y0, az, bx, y1, bz, ax, y1, az
  );
  signBuf.uv.push(
    uvRect.u0, uvRect.v0, uvRect.u1, uvRect.v0, uvRect.u1, uvRect.v1,
    uvRect.u0, uvRect.v0, uvRect.u1, uvRect.v1, uvRect.u0, uvRect.v1
  );
}

// ---------------------------------------------------------------------------
// 3. Canvas 2D 高清纹理生成：
//    ① 1024×512 保利商业广场「银白/暖灰褐叶脉鳞片幕墙」无接缝平铺纹理
//    ② 2048×1024 保利广场/保利国际中心招牌、巨型红金 LED 大屏与 KFC/星巴克底商总图集（0 Emoji，严控 maxWidth！）
// ---------------------------------------------------------------------------

function makeFallbackTex(r, g, b, a = 255) {
  const tex = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 1:1 复刻 vr_zone_d_poly_plaza_center.png 保利商业广场最具辨识度的幕墙肌理：
 * 竖向交错编织的「纯白凸起叶片椭圆 + 暖灰褐/深青灰阴影菱格鳞片」无缝金属穿孔幕墙！
 */
function getPolyLeafMosaicTexture() {
  return getOrCreateCached(TEX_CACHE, 'polyPlazaLeafMosaic_v1', () => {
    const surf = createScaledCanvas2D(1024, 512);
    if (!surf) return makeFallbackTex(205, 204, 200);
    const { canvas, ctx } = surf;

    // 底层深暖炭灰阴影背景（透出镂空叶片之间的深邃景深！）
    ctx.fillStyle = '#4e5258';
    ctx.fillRect(0, 0, 1024, 512);

    // 16 列 × 6 行无缝交错叶片鳞片网格（每 1024×512 瓦片可无限四方连续！）
    const cols = 16;
    const rows = 6;
    const cw = 1024 / cols;
    const ch = 512 / rows;

    const hash2 = (x, y) => {
      const n = Math.sin(x * 91.7 + y * 243.1) * 43758.5453;
      return n - Math.floor(n);
    };

    const drawLeaf = (cx, cy, rx, ry, fillA, fillB, strokeCol) => {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx, cy - ry);
      ctx.quadraticCurveTo(cx + rx, cy - ry * 0.25, cx + rx * 0.85, cy);
      ctx.quadraticCurveTo(cx + rx, cy + ry * 0.25, cx, cy + ry);
      ctx.quadraticCurveTo(cx - rx, cy + ry * 0.25, cx - rx * 0.85, cy);
      ctx.quadraticCurveTo(cx - rx, cy - ry * 0.25, cx, cy - ry);
      ctx.closePath();

      const g = ctx.createLinearGradient(cx - rx, cy - ry * 0.5, cx + rx, cy + ry * 0.5);
      g.addColorStop(0, fillA);
      g.addColorStop(1, fillB);
      ctx.fillStyle = g;
      ctx.fill();

      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 2.0;
      ctx.stroke();

      // 叶片中轴微亮折痕线
      ctx.beginPath();
      ctx.moveTo(cx, cy - ry * 0.82);
      ctx.lineTo(cx, cy + ry * 0.82);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    };

    // 先铺底层暖灰褐菱形底叶（错半格）
    for (let r = -1; r <= rows + 1; r++) {
      for (let c = -1; c <= cols + 1; c++) {
        const cx = (c + (r % 2 === 0 ? 0.5 : 0)) * cw;
        const cy = (r + 0.5) * ch;
        const j = hash2(((c % cols) + cols) % cols, ((r % rows) + rows) % rows);
        const shadeA = j > 0.55 ? '#96938c' : j > 0.25 ? '#84837f' : '#6e7176';
        const shadeB = j > 0.55 ? '#7c7a74' : '#62666c';
        drawLeaf(cx, cy, cw * 0.48, ch * 0.54, shadeA, shadeB, 'rgba(38, 42, 48, 0.55)');
      }
    }

    // 再叠表层标志性亮银白铝板叶片鳞片（1:1 还原照片中极具节奏感的银白与暖灰交替编织感！）
    for (let r = -1; r <= rows + 1; r++) {
      for (let c = -1; c <= cols + 1; c++) {
        const cx = (c + (r % 2 === 0 ? 0 : 0.5)) * cw;
        const cy = r * ch;
        const j = hash2(((c % cols) + cols) % cols + 17, ((r % rows) + rows) % rows + 31);
        const isBright = (c + r) % 3 !== 1 || j > 0.42;
        if (isBright) {
          drawLeaf(cx, cy, cw * 0.44, ch * 0.52, '#f4f5f7', '#dce0e5', 'rgba(72, 78, 86, 0.45)');
        } else {
          drawLeaf(cx, cy, cw * 0.44, ch * 0.52, '#c5c2ba', '#aba8a0', 'rgba(65, 68, 74, 0.48)');
        }
      }
    }

    // 顶部与底部精细金属收口压条
    ctx.fillStyle = '#dde1e6';
    ctx.fillRect(0, 0, 1024, 12);
    ctx.fillRect(0, 500, 1024, 12);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}

const POLY_SIGN_UV = Object.freeze({
  // y: 0..256 — 保利商业广场大标 & 保利国际中心顶/门标
  polyHeroLogo:    { u0: 0 / 2048,    u1: 1024 / 2048, v0: 1 - 256 / 1024,  v1: 1 - 0 / 1024 },
  polyTowerHeader: { u0: 1024 / 2048, u1: 2048 / 2048, v0: 1 - 256 / 1024,  v1: 1 - 0 / 1024 },
  // y: 256..704 — 巨型鲜红金户外 LED 视频大屏（1:1 复刻照片核心焦点！）+ 滨江商业街招牌
  polyRedLed:      { u0: 0 / 2048,    u1: 1024 / 2048, v0: 1 - 704 / 1024,  v1: 1 - 256 / 1024 },
  polyStripA:      { u0: 1024 / 2048, u1: 2048 / 2048, v0: 1 - 480 / 1024,  v1: 1 - 256 / 1024 },
  polyStripB:      { u0: 1024 / 2048, u1: 2048 / 2048, v0: 1 - 704 / 1024,  v1: 1 - 480 / 1024 },
  // y: 704..1024 — 1F KFC/星巴克底商门头 + 西北主入口暗金门头
  polyKfcRetail:   { u0: 0 / 2048,    u1: 1024 / 2048, v0: 1 - 1024 / 1024, v1: 1 - 704 / 1024 },
  polyNwCanopy:    { u0: 1024 / 2048, u1: 2048 / 2048, v0: 1 - 1024 / 1024, v1: 1 - 704 / 1024 },
});

/** 绘制经典保利圆角方框「P」徽标（0 Emoji） */
function drawPolyPEmblem(ctx, cx, cy, size, boxColor, pColor) {
  ctx.save();
  ctx.translate(cx, cy);
  const hs = size * 0.5;
  const rad = size * 0.22;
  ctx.beginPath();
  ctx.moveTo(-hs + rad, -hs);
  ctx.lineTo(hs - rad, -hs);
  ctx.quadraticCurveTo(hs, -hs, hs, -hs + rad);
  ctx.lineTo(hs, hs - rad);
  ctx.quadraticCurveTo(hs, hs, hs - rad, hs);
  ctx.lineTo(-hs + rad, hs);
  ctx.quadraticCurveTo(-hs, hs, -hs, hs - rad);
  ctx.lineTo(-hs, -hs + rad);
  ctx.quadraticCurveTo(-hs, -hs, -hs + rad, -hs);
  ctx.closePath();
  ctx.fillStyle = boxColor;
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = pColor;
  ctx.font = `900 ${Math.round(size * 0.78)}px "Helvetica Neue", "Arial Black", sans-serif`;
  ctx.fillText('P', 2, 4);
  ctx.restore();
}

function getPolySignageTexture() {
  return getOrCreateCached(TEX_CACHE, 'polyPlazaSignAtlas_v1', () => {
    const surf = createScaledCanvas2D(2048, 1024);
    if (!surf) return makeFallbackTex(210, 48, 42);
    const { canvas, ctx } = surf;

    ctx.fillStyle = '#242b33';
    ctx.fillRect(0, 0, 2048, 1024);
    ctx.textBaseline = 'middle';

    // -----------------------------------------------------------------------
    // 1. polyHeroLogo (0..1024, 0..256): 叶脉浅银底 + 白圆方「P」+ 暖金立体「保利商业广场 POLY PLAZA」
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#d4d6d9';
    ctx.fillRect(0, 0, 1024, 256);
    // 细微叶片灰底衬，完美融入叶脉幕墙
    ctx.strokeStyle = 'rgba(80, 84, 92, 0.24)';
    ctx.lineWidth = 2;
    for (let x = 24; x < 1024; x += 64) {
      ctx.beginPath();
      ctx.ellipse(x, 128, 22, 68, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    drawPolyPEmblem(ctx, 134, 128, 138, '#ffffff', '#60666e');
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(42, 30, 12, 0.42)';
    ctx.font = '900 102px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('保利商业广场', 238, 106, 756);
    ctx.fillStyle = '#e6aa2c';
    ctx.fillText('保利商业广场', 234, 102, 756);
    ctx.fillStyle = '#a87c24';
    ctx.font = '800 40px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('P O L Y   P L A Z A', 238, 192, 740);

    // -----------------------------------------------------------------------
    // 2. polyTowerHeader (1024..2048, 0..256): 深蓝青金属门头「P 保利国际中心 · POLY INTERNATIONAL CENTER」
    // -----------------------------------------------------------------------
    const gTw = ctx.createLinearGradient(1024, 0, 2048, 256);
    gTw.addColorStop(0, '#122c3c');
    gTw.addColorStop(0.5, '#1b4056');
    gTw.addColorStop(1, '#102636');
    ctx.fillStyle = gTw;
    ctx.fillRect(1024, 0, 1024, 256);
    ctx.strokeStyle = '#9bb8c8';
    ctx.lineWidth = 5;
    ctx.strokeRect(1034, 10, 1004, 236);
    drawPolyPEmblem(ctx, 1134, 128, 118, '#f0f5f8', '#15384c');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 94px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('保利国际中心', 1226, 102, 780);
    ctx.fillStyle = '#b6d8eb';
    ctx.font = '700 32px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('POLY  INTERNATIONAL  CENTER', 1230, 188, 770);

    // -----------------------------------------------------------------------
    // 3. polyRedLed (0..1024, 256..704): 1:1 复刻照片西立面巨型鲜红金户外 LED 大屏！
    // -----------------------------------------------------------------------
    const gLed = ctx.createLinearGradient(0, 256, 1024, 704);
    gLed.addColorStop(0.0, '#b8161a');
    gLed.addColorStop(0.45, '#e22622');
    gLed.addColorStop(0.82, '#c81c1e');
    gLed.addColorStop(1.0, '#8a1216');
    ctx.fillStyle = gLed;
    ctx.fillRect(0, 256, 1024, 448);
    // 上方亮金节庆光晕与 5 只红金圆碟/灯笼视觉构图（高度还原 vr_zone_d_poly_plaza_center.png LED 画面色块！）
    const gGlow = ctx.createRadialGradient(512, 340, 20, 512, 380, 420);
    gGlow.addColorStop(0, 'rgba(255, 224, 112, 0.55)');
    gGlow.addColorStop(0.6, 'rgba(255, 130, 48, 0.22)');
    gGlow.addColorStop(1, 'rgba(180, 20, 24, 0)');
    ctx.fillStyle = gGlow;
    ctx.fillRect(0, 256, 1024, 448);
    // 醒目白边金纹圆盘群（呼应照片 LED 画面中经典圆盘美食视觉焦点）
    const discs = [
      [216, 516, 78], [400, 484, 72], [584, 486, 76], [768, 520, 74], [492, 594, 82],
    ];
    for (const [dx, dy, r] of discs) {
      ctx.beginPath();
      ctx.ellipse(dx, dy, r, r * 0.56, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#fff3d6';
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(dx, dy - 4, r * 0.80, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#b42b1c';
      ctx.fill();
    }
    // 顶部清晰鎏金大字标题
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe58a';
    ctx.font = '900 72px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('保利商业广场 · 滨江潮享季', 512, 336, 940);
    ctx.fillStyle = '#fff5dc';
    ctx.font = '700 30px "PingFang SC", sans-serif';
    ctx.fillText('百里柳江核心商业主场  ·  美食  ·  影城  ·  潮奢', 512, 404, 920);
    // 深炭黑屏幕外框
    ctx.strokeStyle = '#181e26';
    ctx.lineWidth = 18;
    ctx.strokeRect(9, 265, 1006, 430);

    // -----------------------------------------------------------------------
    // 4. polyStripA & polyStripB (1024..2048, 256..704): 滨江广场商业亭暗金店招
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#1e242c';
    ctx.fillRect(1024, 256, 1024, 224);
    ctx.strokeStyle = '#d4a644';
    ctx.lineWidth = 4;
    ctx.strokeRect(1034, 266, 1004, 204);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5cb66';
    ctx.font = '900 58px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('保利江景商业金街  ·  特色餐饮', 1536, 344, 940);
    ctx.fillStyle = '#d8e4ee';
    ctx.font = '700 28px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('POLY  RIVERFRONT  DINING  &  LIFESTYLE', 1536, 418, 920);

    ctx.fillStyle = '#252c36';
    ctx.fillRect(1024, 480, 1024, 224);
    ctx.fillStyle = '#14583c';
    ctx.fillRect(1040, 496, 480, 192);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 44px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('STARBUCKS', 1280, 568, 440);
    ctx.font = '700 24px "PingFang SC", sans-serif';
    ctx.fillText('星巴克江景臻选店', 1280, 628, 440);
    ctx.fillStyle = '#9c2228';
    ctx.fillRect(1536, 496, 496, 192);
    ctx.fillStyle = '#ffe598';
    ctx.font = '900 46px "PingFang SC", sans-serif';
    ctx.fillText('保利国际影城', 1784, 568, 450);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 24px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('POLY  CINEMA  ·  4F', 1784, 628, 450);

    // -----------------------------------------------------------------------
    // 5. polyKfcRetail (0..1024, 704..1024): 1F LED 正下方标志性鲜红 KFC 肯德基 + 精品底商（1:1 复刻照片！）
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#1c262e';
    ctx.fillRect(0, 704, 1024, 320);
    // 左半：鲜亮肯德基大红门头 + 温暖内透橱窗（vr_zone_d_poly_plaza_center.png 底部正中最醒目细节！）
    ctx.fillStyle = '#d41c24';
    ctx.fillRect(16, 720, 484, 128);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 72px "Helvetica Neue", "Arial Black", sans-serif';
    ctx.fillText('KFC  肯德基', 258, 786, 450);
    const gKfc = ctx.createLinearGradient(0, 854, 0, 1008);
    gKfc.addColorStop(0, '#ffe8c2');
    gKfc.addColorStop(1, '#a8845c');
    ctx.fillStyle = gKfc;
    ctx.fillRect(16, 854, 484, 152);
    // 右半：现代轻奢潮牌旗舰橱窗
    ctx.fillStyle = '#243442';
    ctx.fillRect(520, 720, 488, 128);
    ctx.fillStyle = '#f2cc6c';
    ctx.font = '900 44px "PingFang SC", sans-serif';
    ctx.fillText('潮流服饰 · 国际名品', 764, 786, 450);
    ctx.fillStyle = '#e8dfd0';
    ctx.fillRect(520, 854, 488, 152);

    // -----------------------------------------------------------------------
    // 6. polyNwCanopy (1024..2048, 704..1024): 西北主入口黑色门廊雨棚金标「P 保利商业广场」
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#1c222a';
    ctx.fillRect(1024, 704, 1024, 320);
    ctx.strokeStyle = '#d8a63c';
    ctx.lineWidth = 6;
    ctx.strokeRect(1036, 716, 1000, 296);
    drawPolyPEmblem(ctx, 1148, 864, 128, '#ffffff', '#1c222a');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f2c14e';
    ctx.font = '900 94px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('保利商业广场', 1244, 836, 760);
    ctx.fillStyle = '#e0e6ee';
    ctx.font = '700 36px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('POLY  PLAZA  ·  MAIN  ENTRANCE', 1248, 932, 750);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}

// ---------------------------------------------------------------------------
// 4. 共享材质库（完整兼容 clay / toon 双态与昼夜自发光，0 动态光源）
// ---------------------------------------------------------------------------

function getPolyMaterials() {
  return getOrCreateCached(MAT_CACHE, 'polyPlazaComplexMats_v1', () => {
    const mallSolidMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.16,
      specThreshold: 0.86,
      rimStrength: 0.20,
      shadowLift: new THREE.Color(0.14, 0.14, 0.14),
      indirectShadowTint: new THREE.Color(0.92, 0.93, 0.96),
      clayColor: 0xebe6dd,
    });
    mallSolidMat.vertexColors = true;
    mallSolidMat.name = 'PolyPlazaMallSolidVC';

    const towerSolidMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.26,
      specThreshold: 0.84,
      rimStrength: 0.24,
      shadowLift: new THREE.Color(0.14, 0.16, 0.18),
      indirectShadowTint: new THREE.Color(0.90, 0.94, 0.98),
      clayColor: 0xedeae4,
    });
    towerSolidMat.vertexColors = true;
    towerSolidMat.name = 'PolyPlazaTowerSolidVC';

    const leafTex = getPolyLeafMosaicTexture();
    const leafShellMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: leafTex,
      roughness: 0.42,
      metalness: 0.22,
      side: THREE.FrontSide,
    });
    leafShellMat.name = 'PolyPlazaLeafMosaicMat';

    // 白膜模式专用无 vertexColors 叶片壳体材质（避免无 color 属性的 leafShellGeo 切换白膜黑屏）
    const clayLeafMat = createAnimeToonMaterial(0xebe6dd, {
      specStrength: 0.14,
      specThreshold: 0.86,
      rimStrength: 0.18,
      shadowLift: new THREE.Color(0.14, 0.14, 0.14),
      indirectShadowTint: new THREE.Color(0.92, 0.93, 0.96),
      clayColor: 0xebe6dd,
    });
    clayLeafMat.name = 'PolyPlazaLeafClayMat';

    const walkableMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.04,
      rimStrength: 0.06,
      shadowLift: new THREE.Color(0.13, 0.13, 0.12),
      indirectShadowTint: new THREE.Color(0.94, 0.93, 0.91),
      clayColor: 0xe5e0d6,
    });
    walkableMat.vertexColors = true;
    walkableMat.name = 'PolyPlazaWalkableVC';

    const glassMat = createAnimeGlassMaterial({
      color: 0xffffff,
      opacity: 0.86,
      roughness: 0.10,
      metalness: 0.34,
      envMapIntensity: 1.85,
      clayColor: 0xb2c8d8,
      clayOpacity: 0.44,
    });
    glassMat.vertexColors = true;
    glassMat.name = 'PolyPlazaGlassVC';

    const emissiveMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: new THREE.Color(0xffcc72),
      emissiveIntensity: 0.22,
      roughness: 0.26,
      metalness: 0.05,
    });
    emissiveMat.name = 'PolyPlazaEmissiveVC';
    emissiveMat.userData.skipAnimeOutline = true;

    const signTex = getPolySignageTexture();
    const signMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: signTex,
      emissive: new THREE.Color(0xfff4de),
      emissiveMap: signTex,
      emissiveIntensity: 0.20,
      roughness: 0.38,
      metalness: 0.06,
      side: THREE.FrontSide,
    });
    signMat.name = 'PolyPlazaSignAtlasMat';
    signMat.userData.skipAnimeOutline = true;

    const trunkMat = createAnimeToonMaterial(0x5e4432, {
      specStrength: 0.03,
      rimStrength: 0.08,
      clayColor: 0xd4cdc2,
    });
    trunkMat.name = 'PolyPlazaTrunkMat';

    const crownMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.0,
    });
    crownMat.name = 'PolyPlazaCrownMat';
    crownMat.userData.skipAnimeOutline = true;

    return {
      mallSolidMat,
      towerSolidMat,
      leafShellMat,
      clayLeafMat,
      walkableMat,
      glassMat,
      emissiveMat,
      signMat,
      trunkMat,
      crownMat,
    };
  });
}

// ---------------------------------------------------------------------------
// 5. 保利商业广场（b#5181，24.4m 雕塑圆角双叶叶脉鳞片商业体）
// ---------------------------------------------------------------------------

function buildPolyMall(baseY, geos, buckets, signBuf, tempGeos) {
  const solid = buckets.mallSolid;
  const glass = buckets.glass;
  const overhang = buckets.overhangs;
  const foliage = buckets.foliage;
  const emissive = buckets.emissive;

  const DARK_FRAME   = 0x222a32;
  const RETAIL_GLASS = 0x22404a;
  const ROOF_DECK    = 0xa8a6a0;
  const PARAPET_LT   = 0xd8dce0;
  const HVAC_LIGHT   = 0xcfd4da;
  const SKYLIGHT_GL  = 0x6ea6b8;
  const LED_WARM     = 0xffd682;

  const yFoot = baseY - 1.5;
  const yGround = baseY + 0.16;
  const yRetailTop = yGround + 5.2;
  const yRoof = yGround + POLY_MALL_HEIGHT;

  // 1) 圆润流线化 20 点实测轮廓（1:1 复刻照片柔美双叶圆角体量！）
  const smoothOuter = smoothClosedRing(POLY_MALL_RING, 2);
  const mallCx = -90.5;
  const mallCz = -2522.1;
  const smooth1F = scaleRingAbout(smoothOuter, mallCx, mallCz, 0.965);

  // 底层实心基础与 1F 内退深青玻璃商铺核心
  const baseGeo = makeExtrudedPolygonGeo(smoothOuter, yFoot, yGround + 0.25);
  tempGeos.push(baseGeo);
  solid.push({ geo: baseGeo, color: DARK_FRAME });

  const core1FGeo = makeExtrudedPolygonGeo(smooth1F, yGround + 0.1, yRetailTop + 0.1);
  tempGeos.push(core1FGeo);
  solid.push({ geo: core1FGeo, color: DARK_FRAME });

  // 1F 外围双层通透深青玻璃底商橱窗环（内缩 1.1m 于叶脉外壳之下，打造实景悬浮景深！）
  const glass1FRing = scaleRingAbout(smoothOuter, mallCx, mallCz, 0.982);
  const glass1FGeo = makeExtrudedPolygonGeo(glass1FRing, yGround + 0.25, yRetailTop - 0.15);
  tempGeos.push(glass1FGeo);
  glass.push({ geo: glass1FGeo, color: RETAIL_GLASS });

  // 2–5F 实心内芯（支撑屋面、完全封闭 0 透空）+ 浅灰屋顶防水层
  const upperCoreRing = scaleRingAbout(smoothOuter, mallCx, mallCz, 0.97);
  const upperCoreGeo = makeExtrudedPolygonGeo(upperCoreRing, yRetailTop - 0.1, yRoof - 0.35);
  tempGeos.push(upperCoreGeo);
  solid.push({ geo: upperCoreGeo, color: ROOF_DECK });

  // 2) 标志性「银白/暖灰褐叶脉鳞片幕墙」3D 闭合雕塑外壳（yRetailTop .. yRoof，独立纹理网格！）
  const leafShellGeo = makeTexturedClosedShellGeo(smoothOuter, yRetailTop, yRoof, 1.4, 15.0, 9.5);
  buckets.leafShellGeo = leafShellGeo;

  // 3) 屋顶女儿墙边框 + 采光天窗 + 集群 HVAC 空调机组（1:1 呼应照片屋面俯视！）
  pushBox(solid, geos, -124.0, -44.0, yRoof - 0.25, yRoof + 1.05, -2548.0, -2538.0, PARAPET_LT);
  pushBox(glass, geos, -122.0, -46.0, yRoof + 1.0, yRoof + 1.9, -2547.0, -2539.0, SKYLIGHT_GL);
  pushBox(solid, geos, -96.0, -48.0, yRoof - 0.25, yRoof + 1.05, -2524.0, -2514.0, PARAPET_LT);
  pushBox(glass, geos, -94.0, -50.0, yRoof + 1.0, yRoof + 1.85, -2523.0, -2515.0, SKYLIGHT_GL);

  const hvacBoxes = [
    [-142, -130, -2538, -2530, 2.2],
    [-116, -98, -2532, -2524, 2.4],
    [-82, -62, -2508, -2498, 2.5],
    [-58, -42, -2534, -2520, 2.2],
  ];
  for (const [x0, x1, z0, z1, h] of hvacBoxes) {
    pushBox(solid, geos, x0, x1, yRoof - 0.2, yRoof + h, z0, z1, HVAC_LIGHT);
    pushBox(solid, geos, x0 + 1.2, x1 - 1.2, yRoof + h, yRoof + h + 0.45, z0 + 1.2, z1 - 1.2, DARK_FRAME);
  }

  // 4) 西立面弧形主正面标志性元素（直面 白沙路 与 zone-d-before-02 玩家视角！X ≈ -149.4, Z ∈ [-2543 .. -2526]）
  {
    const frontX = -149.7;
    const frontZ = -2534.6;

    // (a) 巨型鲜红金户外 LED 视频大屏（1:1 复刻 vr_zone_d_poly_plaza_center.png 核心焦点，深嵌曲墙 0 侧缝！）
    const ledW = 14.6;
    const ledH = 7.4;
    const ledY = yGround + 11.4;
    pushBox(overhang, geos, frontX - 0.55, -148.4, ledY - ledH * 0.5 - 0.35, ledY + ledH * 0.5 + 0.35, frontZ - ledW * 0.5 - 0.35, frontZ + ledW * 0.5 + 0.35, DARK_FRAME);
    pushSignQuad(signBuf, frontX - 0.60, ledY, frontZ, -1, 0, ledW, ledH, POLY_SIGN_UV.polyRedLed);

    // (b) LED 大屏上方醒目「P 保利商业广场 POLY PLAZA」大标（深嵌曲墙 0 侧缝）
    const logoW = 14.8;
    const logoH = 3.6;
    const logoY = yGround + 20.0;
    pushBox(overhang, geos, frontX - 0.42, -148.4, logoY - logoH * 0.5, logoY + logoH * 0.5, frontZ - logoW * 0.5, frontZ + logoW * 0.5, PARAPET_LT);
    pushSignQuad(signBuf, frontX - 0.48, logoY, frontZ, -1, 0, logoW, logoH, POLY_SIGN_UV.polyHeroLogo);

    // (c) 1F 正下方标志性鲜红 KFC 肯德基 + 潮流底商橱窗门头（严格紧贴 1F 退台玻璃面 x=-148.00，0 悬空！）
    pushBox(solid, geos, -148.04, -147.82, yGround + 0.35, yGround + 4.95, frontZ - 7.3, frontZ + 7.3, DARK_FRAME);
    pushSignQuad(signBuf, -148.10, yGround + 2.65, frontZ, -1, 0, 14.2, 4.4, POLY_SIGN_UV.polyKfcRetail);
    // 1F 挑檐底部暖光灯槽
    pushBox(emissive, geos, frontX + 0.35, -148.2, yRetailTop - 0.14, yRetailTop + 0.02, frontZ - 7.5, frontZ + 7.5, LED_WARM);
  }

  // 5) 西北双叶凹口主入口门廊雨棚（「P 保利商业广场」黑底金字弧檐，严丝合缝嵌于西北凹角，1:1 复刻照片中左！）
  {
    const nwX = -132.5;
    const nwZ = -2547.8;
    const nwNx = -0.7071, nwNz = -0.7071; // 精确 45° 朝西北面对前广场与白沙路北
    const nwYaw = Math.atan2(nwNx, nwNz);
    pushRotBox(overhang, geos, nwX, yGround + 5.2, nwZ, 12.6, 1.35, 4.6, nwYaw, DARK_FRAME);
    pushSignQuad(signBuf, nwX + nwNx * 2.38, yGround + 5.25, nwZ + nwNz * 2.38, nwNx, nwNz, 11.8, 1.85, POLY_SIGN_UV.polyNwCanopy);
    pushRotBox(emissive, geos, nwX + nwNx * 1.5, yGround + 4.45, nwZ + nwNz * 1.5, 11.0, 0.10, 0.25, nwYaw, LED_WARM);

    // 北叶上部也挂一幅「P 保利商业广场」大标（面朝北侧大江郡与白沙路来向，深嵌曲墙 0 侧缝）
    pushBox(overhang, geos, -95.0, -75.0, yGround + 18.2, yGround + 22.0, -2555.0, -2553.2, PARAPET_LT);
    pushSignQuad(signBuf, -85.0, yGround + 20.1, -2555.06, 0, -1, 19.2, 3.6, POLY_SIGN_UV.polyHeroLogo);

    // 东滨江面（朝柳江 & 东岸）挂一幅「P 保利商业广场」，江对岸远眺极具辨识度！
    pushBox(overhang, geos, -32.8, -31.0, yGround + 17.5, yGround + 21.5, -2540.0, -2520.0, PARAPET_LT);
    pushSignQuad(signBuf, -30.94, yGround + 19.5, -2530.0, 1, 0, 19.2, 3.8, POLY_SIGN_UV.polyHeroLogo);
  }
}

// ---------------------------------------------------------------------------
// 6. 保利国际中心（b#5182，184m 8 点切角钻石摩天大楼，1:1 复刻 vr_zone_d_poly_plaza_center.png！）
// ---------------------------------------------------------------------------

function buildPolyInternationalTower(baseY, geos, buckets, signBuf, tempGeos) {
  const solid = buckets.towerSolid;
  const glass = buckets.glass;
  const overhang = buckets.overhangs;
  const foliage = buckets.foliage;
  const emissive = buckets.emissive;

  const CORE_NAVY      = 0x102230;
  const GLASS_TEAL_A   = 0x184356; // 实景深邃蓝青高反射玻璃幕墙！
  const GLASS_TEAL_B   = 0x1d5066;
  const FIN_SILVER     = 0xc9d2dc; // 标志性 3D 银灰金属竖向遮阳翅片肋条！
  const FIN_LIGHT      = 0xdde5ee;
  const MECH_BAND      = 0x1c2b38;
  const CROWN_SILVER   = 0xdce4ec;
  const CANOPY_STEEL   = 0xd4dbe3;
  const CANOPY_GLASS   = 0x6296ae;
  const BEACON_RED     = 0xff3b3b;
  const WIN_WARM       = 0xffd584;

  const yFoot = baseY - 1.5;
  const yGround = baseY + 0.16;
  const yLobbyTop = yGround + 11.0;
  const yShaftTop = yGround + POLY_TOWER_HEIGHT - 9.0; // 175m 主幕墙顶
  const yCrownTop = yGround + POLY_TOWER_HEIGHT;       // 184m 阶梯机械冠顶

  // 1) 实心切角钻石结构内筒（内收 0.92，深入地下防浮空、杜绝任何透光！）
  const coreRing = scaleRingAbout(POLY_TOWER_RING, POLY_TOWER_CX, POLY_TOWER_CZ, 0.92);
  const coreGeo = makeExtrudedPolygonGeo(coreRing, yFoot, yShaftTop + 1.5);
  tempGeos.push(coreGeo);
  solid.push({ geo: coreGeo, color: CORE_NAVY });

  // 2) 全 8 面深蓝青高反射幕墙玻璃外壳（分 3 段微妙渐变色调，还原超高层天空反射层次！）
  const glassRing = scaleRingAbout(POLY_TOWER_RING, POLY_TOWER_CX, POLY_TOWER_CZ, 0.988);
  const tiers = [
    [yGround + 0.2, yGround + 62.0, GLASS_TEAL_A],
    [yGround + 62.0, yGround + 124.0, GLASS_TEAL_B],
    [yGround + 124.0, yShaftTop + 0.5, GLASS_TEAL_A],
  ];
  for (const [ya, yb, col] of tiers) {
    const gTier = makeExtrudedPolygonGeo(glassRing, ya, yb);
    tempGeos.push(gTier);
    glass.push({ geo: gTier, color: col });
  }
  // 玻璃幕墙内衬微暖室内楼板影深带 + 外表横向金属楼层横梁分格（增强近景幕墙真实建筑层次！）
  const spandrelRing = scaleRingAbout(POLY_TOWER_RING, POLY_TOWER_CX, POLY_TOWER_CZ, 0.992);
  const interiorDeckRing = scaleRingAbout(POLY_TOWER_RING, POLY_TOWER_CX, POLY_TOWER_CZ, 0.954);
  for (let fy = yLobbyTop + 6.0; fy < yShaftTop - 4.0; fy += 8.0) {
    const spGeo = makeExtrudedPolygonGeo(spandrelRing, fy - 0.22, fy + 0.22);
    tempGeos.push(spGeo);
    solid.push({ geo: spGeo, color: 0x1c2c38 });
    const idGeo = makeExtrudedPolygonGeo(interiorDeckRing, fy + 0.8, fy + 2.3);
    tempGeos.push(idGeo);
    solid.push({ geo: idGeo, color: 0x3b4248 });
  }

  // 3) 标志性八面通高 3D 银灰金属竖向遮阳翅片肋条（1:1 复刻照片右侧摩天大楼极具雕塑感的银灰竖棱！）
  const area = signedAreaXZ(POLY_TOWER_RING);
  const pts = area > 0 ? POLY_TOWER_RING.slice() : POLY_TOWER_RING.slice().reverse();
  const n = pts.length;

  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 1.0) continue;
    const nx = dz / len;
    const nz = -dx / len;
    const yaw = Math.atan2(nx, nz);

    // 宽斜边（~26m）排 7 根通高银灰竖翅，窄切角（~10m）排 3 根粗银灰角柱
    const finCount = len > 18 ? 7 : 3;
    const isWide = len > 18;
    for (let k = 0; k <= finCount; k++) {
      const f = k / finCount;
      const fx = a[0] + dx * f;
      const fz = a[1] + dz * f;
      const isCorner = k === 0 || k === finCount;
      const finW = isCorner ? 0.85 : 0.34;
      const finD = isCorner ? 0.95 : (isWide ? 0.78 : 0.56);
      const col = isCorner ? FIN_LIGHT : FIN_SILVER;
      // 竖向遮阳翅片从 11m 大堂顶直贯 175m 顶冠！
      pushRotBox(
        solid, geos,
        fx + nx * (finD * 0.35), (yLobbyTop + yShaftTop) * 0.5, fz + nz * (finD * 0.35),
        finW, yShaftTop - yLobbyTop, finD,
        yaw, col
      );
      // 底层大堂转角结构立柱落地（obstacle=true）
      if (isCorner) {
        pushRotBox(
          solid, geos,
          fx + nx * 0.25, (yFoot + yLobbyTop) * 0.5, fz + nz * 0.25,
          1.15, yLobbyTop - yFoot, 1.15,
          yaw, FIN_LIGHT
        );
      }
    }

    // 3 道水平暗灰机械设备避难层百叶环带（每 14 层一道，增强 184m 超高层比例感！）
    for (const mechH of [58.0, 114.0, 168.0]) {
      const mx = (a[0] + b[0]) * 0.5;
      const mz = (a[1] + b[1]) * 0.5;
      pushRotBox(solid, geos, mx + nx * 0.18, yGround + mechH, mz + nz * 0.18, len + 0.4, 2.8, 0.72, yaw, MECH_BAND);
      pushRotBox(solid, geos, mx + nx * 0.36, yGround + mechH + 1.55, mz + nz * 0.36, len + 0.5, 0.42, 0.88, yaw, FIN_SILVER);
    }

    // 夜景克制暖金高层办公亮灯窗片（每面分布 6 处，0 动态光源！）
    if (isWide) {
      for (let w = 0; w < 6; w++) {
        const wy = yGround + 24.0 + w * 24.5 + (i % 3) * 6.5;
        const frac = 0.25 + ((w * 3 + i * 2) % 4) * 0.16;
        const wx = a[0] + dx * frac + nx * 0.05;
        const wz = a[1] + dz * frac + nz * 0.05;
        pushRotBox(emissive, geos, wx, wy, wz, 4.6, 1.5, 0.16, yaw, WIN_WARM);
      }
    }
  }

  // 4) 阶梯式银灰玻璃顶冠（yShaftTop .. yCrownTop，175m -> 184m，河畔天际线收冠利落挺拔！）
  const crownRimRing = scaleRingAbout(POLY_TOWER_RING, POLY_TOWER_CX, POLY_TOWER_CZ, 1.005);
  const crownRimGeo = makeExtrudedPolygonGeo(crownRimRing, yShaftTop - 0.5, yShaftTop + 4.2);
  tempGeos.push(crownRimGeo);
  solid.push({ geo: crownRimGeo, color: CROWN_SILVER });

  const crownInnerRing = scaleRingAbout(POLY_TOWER_RING, POLY_TOWER_CX, POLY_TOWER_CZ, 0.76);
  const crownInnerGeo = makeExtrudedPolygonGeo(crownInnerRing, yShaftTop + 3.8, yCrownTop);
  tempGeos.push(crownInnerGeo);
  solid.push({ geo: crownInnerGeo, color: MECH_BAND });

  const crownCapRing = scaleRingAbout(POLY_TOWER_RING, POLY_TOWER_CX, POLY_TOWER_CZ, 0.78);
  const crownCapGeo = makeExtrudedPolygonGeo(crownCapRing, yCrownTop - 0.9, yCrownTop + 0.2);
  tempGeos.push(crownCapGeo);
  solid.push({ geo: crownCapGeo, color: CROWN_SILVER });

  // 顶冠四角航空红灯微光球（纯自发光几何，0 动态光源）
  for (const [bx, bz] of [
    [-139.1, -2482.5], [-139.1, -2524.5], [-158.5, -2503.5], [-119.5, -2503.5],
  ]) {
    pushSphere(emissive, geos, bx, yShaftTop + 4.6, bz, 0.42, 0.42, 0.42, BEACON_RED);
  }

  // 5) 顶部四向「保利国际中心」高空塔冠铭牌（SW/NW/SE/NE 四大主斜边全覆盖，全城远眺皆清晰可辨！）
  const towerSignFaces = [
    // SW 面对白沙路/潭中交口: (-162.5,-2496.0) -> (-141.9,-2478.4)
    { a: [-162.5, -2496.0], b: [-141.9, -2478.4], nx: -0.650, nz: 0.760 },
    // NW 面对白沙路北/保利广场前: (-144.6,-2528.6) -> (-162.7,-2510.8)
    { a: [-144.6, -2528.6], b: [-162.7, -2510.8], nx: -0.701, nz: -0.713 },
    // SE 面对壶东大桥与东岸: (-115.5,-2496.6) -> (-132.5,-2478.8)
    { a: [-115.5, -2496.6], b: [-132.5, -2478.8], nx: 0.723, nz: 0.691 },
    // NE 面对柳江北滨江与商业广场顶: (-136.9,-2528.6) -> (-116.6,-2508.0)
    { a: [-136.9, -2528.6], b: [-116.6, -2508.0], nx: 0.712, nz: -0.702 },
  ];
  for (const sf of towerSignFaces) {
    const mx = (sf.a[0] + sf.b[0]) * 0.5;
    const mz = (sf.a[1] + sf.b[1]) * 0.5;
    const fYaw = Math.atan2(sf.nx, sf.nz);
    const cy = yShaftTop - 4.8;
    pushRotBox(solid, geos, mx + sf.nx * 0.45, cy, mz + sf.nz * 0.45, 22.0, 5.4, 0.65, fYaw, MECH_BAND);
    pushSignQuad(signBuf, mx + sf.nx * 0.84, cy, mz + sf.nz * 0.84, sf.nx, sf.nz, 21.2, 5.0, POLY_SIGN_UV.polyTowerHeader);
  }

  // 6) 标志性西南大堂入口大悬挑银钢玻璃门廊雨棚 + 斜拉钢索（1:1 复刻照片右下角！）
  {
    const a = [-162.5, -2496.0];
    const b = [-141.9, -2478.4];
    const mx = (a[0] + b[0]) * 0.5;
    const mz = (a[1] + b[1]) * 0.5;
    const nx = -0.650, nz = 0.760; // 严格垂直西南立面向外！
    const cYaw = Math.atan2(nx, nz);
    const canopyY = yGround + 6.2;
    const proj = 8.4; // 大悬挑 8.4m 遮雨落客门廊！

    // 悬挑银钢外框与玻璃雨棚顶（高空 6.2m，overhang obstacle=false，玩家自由穿行大堂！）
    const cx = mx + nx * (proj * 0.5);
    const cz = mz + nz * (proj * 0.5);
    pushRotBox(overhang, geos, cx, canopyY, cz, 21.0, 0.55, proj, cYaw, CANOPY_STEEL);
    pushRotBox(overhang, geos, cx, canopyY + 0.30, cz, 19.6, 0.14, proj - 1.0, cYaw, CANOPY_GLASS);
    // 门廊前檐精致「保利国际中心」铭牌
    pushSignQuad(signBuf, mx + nx * (proj + 0.08), canopyY + 0.05, mz + nz * (proj + 0.08), nx, nz, 12.6, 1.55, POLY_SIGN_UV.polyTowerHeader);
    // 4 根精致斜拉钢索（自塔身 y = 13.8m 拉至悬挑雨棚外沿，1:1 还原照片！）
    const tx = (b[0] - a[0]) / Math.hypot(b[0] - a[0], b[1] - a[1]);
    const tz = (b[1] - a[1]) / Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (const u of [-7.5, -2.5, 2.5, 7.5]) {
      const topPt = [mx + tx * u + nx * 0.2, canopyY + 7.6, mz + tz * u + nz * 0.2];
      const tipPt = [mx + tx * u + nx * (proj - 0.8), canopyY + 0.25, mz + tz * u + nz * (proj - 0.8)];
      pushStrut3D(overhang, geos, topPt, tipPt, 0.12, 0.12, CANOPY_STEEL);
    }
    // 门廊底面暖金迎宾灯条
    pushRotBox(emissive, geos, cx, canopyY - 0.30, cz, 17.0, 0.08, 0.28, cYaw, 0xffe4a8);
  }
}

// ---------------------------------------------------------------------------
// 7. 可步行花岗岩前场广场、4 栋滨江低层商业亭（b#5210/5253/5212/5202）、
//    斜坡蓝玻璃扶梯采光亭、阶梯绿化花池、防撞桩与乔木
// ---------------------------------------------------------------------------

function buildPlazaAndPavilions(baseY, geos, buckets, signBuf, treeSpots, tempGeos, root) {
  const solid = buckets.mallSolid;
  const glass = buckets.glass;
  const walkable = buckets.walkable;
  const thin = buckets.thinBarriers;
  const overhang = buckets.overhangs;
  const foliage = buckets.foliage;
  const emissive = buckets.emissive;

  const GRANITE_A      = 0xd6d4cf;
  const GRANITE_B      = 0xcbc9c3;
  const GRANITE_BAND   = 0x90949c;
  const DROP_APRON     = 0xb8bcc2;
  const PAVILION_DARK  = 0x262c34;
  const PAVILION_GOLD  = 0xc99c4e;
  const PAVILION_CREAM = 0xe8e2d6;
  const GLASS_TEAL     = 0x2a5662;
  const SKYLIGHT_BLUE  = 0x529cb0;
  const CURB_STONE     = 0x8c9096;
  const HEDGE_DARK     = 0x2f6b2e;
  const HEDGE_GOLD     = 0x86a834; // 实景照片花池标志性黄绿+深绿双色模纹灌木！
  const BOLLARD_STEEL  = 0x9aa4b0;
  const LED_WARM       = 0xffe29e;

  const yPlaza = baseY + 0.16;

  // -------------------------------------------------------------------------
  // A. 地形贴合大面积浅灰花岗岩可步行广场（严格内收于 POLY_PLAZA_EXCLUSION 内，0 越界、0 重叠！）
  //    分两块无重叠拼接：主块 [-196.5..+76.5, -2580.5..-2465.0] + 东角小块 [55..76.5, -2587.5..-2580.5]
  // -------------------------------------------------------------------------
  function buildFlatGridSlab(x0, x1, z0, z1, nx, nz, yTop, skirtDrop, colorFn) {
    const pos = [];
    const col = [];
    const cTmp = new THREE.Color();
    const pushTri = (ax, ay, az, bx, by, bz, cx, cy, cz, hex) => {
      cTmp.setHex(hex);
      pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      col.push(cTmp.r, cTmp.g, cTmp.b, cTmp.r, cTmp.g, cTmp.b, cTmp.r, cTmp.g, cTmp.b);
    };
    const dx = (x1 - x0) / nx;
    const dz = (z1 - z0) / nz;
    for (let j = 0; j < nz; j++) {
      const za = z0 + j * dz, zb = za + dz;
      for (let i = 0; i < nx; i++) {
        const xa = x0 + i * dx, xb = xa + dx;
        const hex = colorFn(i, j, (xa + xb) * 0.5, (za + zb) * 0.5);
        pushTri(xa, yTop, za, xa, yTop, zb, xb, yTop, zb, hex);
        pushTri(xa, yTop, za, xb, yTop, zb, xb, yTop, za, hex);
      }
    }
    const yBot = yTop - skirtDrop;
    const curbHex = 0x868a90;
    const pushEdge = (ax, az, bx, bz) => {
      pushTri(ax, yBot, az, bx, yBot, bz, bx, yTop, bz, curbHex);
      pushTri(ax, yBot, az, bx, yTop, bz, ax, yTop, az, curbHex);
    };
    pushEdge(x1, z0, x0, z0); // north
    pushEdge(x0, z1, x1, z1); // south
    pushEdge(x0, z0, x0, z1); // west
    pushEdge(x1, z1, x1, z0); // east

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }

  const mainPlazaGeo = buildFlatGridSlab(
    -196.5, 76.5, -2580.5, -2465.5, 32, 16, yPlaza, 1.2,
    (i, j, mx, mz) => {
      // 西侧弧形落客车道/迎宾前场浅暖灰纹理（X ∈ [-196..-165], Z ∈ [-2545..-2472]）
      if (mx < -166 && mz > -2548 && mz < -2470) return (i + j) % 2 === 0 ? DROP_APRON : GRANITE_B;
      if (i % 4 === 0 || j % 4 === 0) return GRANITE_BAND;
      return (i + j) % 2 === 0 ? GRANITE_A : GRANITE_B;
    }
  );
  tempGeos.push(mainPlazaGeo);
  walkable.push({ geo: mainPlazaGeo });

  const nePlazaGeo = buildFlatGridSlab(
    55.0, 76.5, -2587.5, -2580.5, 4, 2, yPlaza, 1.2,
    (i, j) => ((i + j) % 2 === 0 ? GRANITE_A : GRANITE_B)
  );
  tempGeos.push(nePlazaGeo);
  walkable.push({ geo: nePlazaGeo });

  // -------------------------------------------------------------------------
  // B. 4 栋滨江前场低矮商业亭（b#5210 / b#5253 / b#5212 / b#5202，取代原 h=8 平庸方块！）
  // -------------------------------------------------------------------------
  const pavilionSpecs = [
    // b#5210: 北侧长条形 2F 精品商业廊（紧邻保利大江郡南侧商业步街）
    { x0: -162.5, x1: -75.0, z0: -2579.2, z1: -2569.8, h: 8.6, signUv: POLY_SIGN_UV.polyStripA, signFace: 'south' },
    // b#5253: 中东段 2F 滨江风情餐饮亭
    { x0: -58.5, x1: -36.0, z0: -2572.4, z1: -2564.4, h: 8.2, signUv: POLY_SIGN_UV.polyStripB, signFace: 'south' },
    // b#5212: 东段 2F 滨江咖啡酒廊
    { x0: -18.5, x1: 12.2, z0: -2567.2, z1: -2557.8, h: 8.4, signUv: POLY_SIGN_UV.polyStripA, signFace: 'south' },
    // b#5202: 最东端临滨江东路 2F 观江休闲亭
    { x0: 60.0, x1: 73.2, z0: -2586.8, z1: -2566.5, h: 8.0, signUv: POLY_SIGN_UV.polyStripB, signFace: 'west' },
  ];
  for (const pv of pavilionSpecs) {
    const cx = (pv.x0 + pv.x1) * 0.5;
    const cz = (pv.z0 + pv.z1) * 0.5;
    const w = pv.x1 - pv.x0;
    const d = pv.z1 - pv.z0;
    // 暗铜钢构主体 + 浅米石材挑檐 + 双层深青玻璃幕墙 + 屋顶绿篱点缀
    pushBox(solid, geos, pv.x0, pv.x1, baseY - 0.8, yPlaza + pv.h, pv.z0, pv.z1, PAVILION_DARK);
    pushBox(solid, geos, pv.x0 - 0.35, pv.x1 + 0.35, yPlaza + pv.h - 0.65, yPlaza + pv.h + 0.15, pv.z0 - 0.35, pv.z1 + 0.35, PAVILION_GOLD);
    pushBox(solid, geos, pv.x0 - 0.25, pv.x1 + 0.25, yPlaza + 4.0, yPlaza + 4.55, pv.z0 - 0.25, pv.z1 + 0.25, PAVILION_CREAM);
    pushBox(glass, geos, pv.x0 + 0.6, pv.x1 - 0.6, yPlaza + 0.2, yPlaza + pv.h - 0.9, pv.z0 - 0.08, pv.z1 + 0.08, GLASS_TEAL);
    pushBox(glass, geos, pv.x0 - 0.08, pv.x1 + 0.08, yPlaza + 0.26, yPlaza + pv.h - 0.96, pv.z0 + 0.6, pv.z1 - 0.6, GLASS_TEAL);
    if (pv.signFace === 'south') {
      pushSignQuad(signBuf, cx, yPlaza + pv.h - 2.1, pv.z1 + 0.14, 0, 1, Math.min(w - 2.0, 22.0), 2.3, pv.signUv);
    } else {
      pushSignQuad(signBuf, pv.x0 - 0.14, yPlaza + pv.h - 2.1, cz, -1, 0, Math.min(d - 2.0, 16.0), 2.3, pv.signUv);
    }
  }

  // -------------------------------------------------------------------------
  // C. 标志性斜坡蓝绿玻璃地下车库/地铁扶梯采光亭（1:1 复刻照片中左下角玻璃斜顶！）
  // -------------------------------------------------------------------------
  {
    const sx0 = -164.0, sx1 = -142.0, sz0 = -2563.5, sz1 = -2555.5;
    // 实心矮石围墙（curbH = 0.85m, obstacle=true）
    pushBox(solid, geos, sx0, sx1, baseY - 0.6, yPlaza + 0.85, sz0, sz1, CURB_STONE);
    // 倾斜通透青蓝玻璃采光雨棚与钢肋（西高东低优雅坡面）
    pushRotBox(glass, geos, (sx0 + sx1) * 0.5, yPlaza + 2.35, (sz0 + sz1) * 0.5, sx1 - sx0, 0.26, sz1 - sz0 - 0.4, 0, SKYLIGHT_BLUE, 0, -0.11);
    for (let x = sx0 + 1.0; x <= sx1 - 0.5; x += 4.2) {
      pushBox(solid, geos, x - 0.16, x + 0.16, yPlaza + 0.8, yPlaza + 3.4, sz0 + 0.25, sz0 + 0.65, PAVILION_DARK);
      pushBox(solid, geos, x - 0.16, x + 0.16, yPlaza + 0.8, yPlaza + 3.4, sz1 - 0.65, sz1 - 0.25, PAVILION_DARK);
    }
    pushBox(emissive, geos, sx0 + 2.0, sx1 - 2.0, yPlaza + 1.8, yPlaza + 1.95, (sz0 + sz1) * 0.5 - 0.2, (sz0 + sz1) * 0.5 + 0.2, LED_WARM);
  }

  // -------------------------------------------------------------------------
  // D. 实景双色修剪花池（深绿 + 明黄绿模纹灌木，curbH = 0.52m + 实心绿篱核 obstacle=true！）
  // -------------------------------------------------------------------------
  const planters = [
    // 西广场迎宾双弧形阶梯花池（1:1 复刻照片底部中央明黄绿波浪灌木岛！）
    { x: -178.0, z: -2534.0, w: 7.5, d: 22.0 },
    { x: -178.0, z: -2502.0, w: 7.5, d: 18.0 },
    // 商业广场西主墙脚花坛（紧靠 KFC 两侧）
    { x: -156.5, z: -2526.0, w: 3.6, d: 10.5 },
    // 东侧临滨江大道开阔绿化花坛
    { x: 24.0, z: -2520.0, w: 28.0, d: 16.0 },
    { x: 24.0, z: -2484.0, w: 28.0, d: 14.0 },
    // 南侧临壶东桥引道隔音绿化花池
    { x: -78.0, z: -2474.0, w: 38.0, d: 6.5 },
  ];
  const polyGreens = [0x357c3a, 0x479644, 0x5db04e, 0x76c257, 0x418d40];
  const polyEdgeGreens = [0x67b54a, 0x7ec44e, 0x54a247];
  const polyBlossoms = [0xeb8bb0, 0xf3aec7, 0xf7e7cb];
  for (let pi = 0; pi < planters.length; pi++) {
    const pl = planters[pi];
    const hw = pl.w * 0.5;
    const hd = pl.d * 0.5;
    // 实心花岗岩花池壁 + 微挑压顶石缘 + 培土边
    pushBox(solid, geos, pl.x - hw, pl.x + hw, baseY - 0.6, yPlaza + 0.52, pl.z - hd, pl.z + hd, CURB_STONE);
    pushBox(solid, geos, pl.x - hw - 0.08, pl.x + hw + 0.08, yPlaza + 0.49, yPlaza + 0.56, pl.z - hd - 0.08, pl.z + hd + 0.08, 0xd8d4cc);
    pushBox(solid, geos, pl.x - hw + 0.14, pl.x + hw - 0.14, yPlaza + 0.46, yPlaza + 0.55, pl.z - hd + 0.14, pl.z + hd - 0.14, 0x3b3329);
    // 实心双阶修剪灌木核（上阶达 yPlaza + 1.28m > 跳跃顶点+0.24m，距石缘仅 0.26m < 人物半径 0.36m！）+ 内部十字实心隔板 + 全幅内嵌 walkable 顶板
    const inX = Math.max(0.4, hw - 0.26);
    const inZ = Math.max(0.4, hd - 0.26);
    pushBox(solid, geos, pl.x - hw + 0.20, pl.x + hw - 0.20, yPlaza + 0.48, yPlaza + 0.98, pl.z - hd + 0.20, pl.z + hd - 0.20, 0x2f6d34);
    pushBox(solid, geos, pl.x - inX, pl.x + inX, yPlaza + 0.92, yPlaza + 1.28, pl.z - inZ, pl.z + inZ, 0x397b3a);
    pushBox(solid, geos, pl.x - 0.18, pl.x + 0.18, yPlaza + 0.48, yPlaza + 1.28, pl.z - inZ, pl.z + inZ, 0x2d6832);
    pushBox(solid, geos, pl.x - inX, pl.x + inX, yPlaza + 0.48, yPlaza + 1.28, pl.z - 0.18, pl.z + 0.18, 0x2d6832);
    pushBox(walkable, geos, pl.x - hw + 0.18, pl.x + hw - 0.18, yPlaza + 0.92, yPlaza + 0.98, pl.z - hd + 0.18, pl.z + hd - 0.18, 0x3f8440);
    // 绵密柔和日漫灌木云团（丝绒漫反射材质 + 圆润球冠严密包裹四角与边缘，零硬棱零反光洋葱环！）
    const stepX = pl.w <= 10 ? 1.50 : 2.35;
    const stepZ = pl.d <= 24 ? 1.55 : 2.25;
    const nx = Math.max(3, Math.min(11, Math.round((pl.w - 0.6) / stepX)));
    const nz = Math.max(3, Math.min(13, Math.round((pl.d - 0.6) / stepZ)));
    const sx = (pl.w - 0.65) / nx;
    const sz = (pl.d - 0.65) / nz;
    for (let ix = 0; ix < nx; ix++) {
      for (let iz = 0; iz < nz; iz++) {
        const isEdge = ix === 0 || ix === nx - 1 || iz === 0 || iz === nz - 1;
        const h1 = Math.abs(Math.sin((ix * 13.7 + iz * 29.3 + pi * 7.1) * 12.9898) * 43758.5453) % 1;
        const h2 = Math.abs(Math.sin((ix * 7.3 + iz * 17.9 + pi * 3.7) * 78.233) * 43758.5453) % 1;
        const mx = pl.x - (pl.w - 0.65) * 0.5 + (ix + 0.5) * sx + (h1 - 0.5) * Math.min(0.45, sx * 0.34);
        const mz = pl.z - (pl.d - 0.65) * 0.5 + (iz + 0.5) * sz + (h2 - 0.5) * Math.min(0.45, sz * 0.34);
        const rx = Math.max(0.88, Math.min(1.62, sx * 0.78 * (0.88 + h1 * 0.28)));
        const rz = Math.max(0.88, Math.min(1.62, sz * 0.78 * (0.88 + h2 * 0.28)));
        const ry = Math.max(0.56, Math.min(0.84, (rx + rz) * 0.36 * (isEdge ? 0.94 : 1.12)));
        const my = isEdge ? yPlaza + 0.94 + h1 * 0.16 : yPlaza + 1.12 + h2 * 0.24;
        const col = isEdge ? polyEdgeGreens[(ix + iz + pi) % polyEdgeGreens.length] : polyGreens[(ix + iz + pi) % polyGreens.length];
        pushSphere(foliage, geos, mx, my, mz, rx, ry, rz, col);
        if ((ix + iz + pi) % 6 === 2) {
          pushSphere(foliage, geos, mx + (h2 - 0.5) * 0.28, my + ry * 0.80, mz + (h1 - 0.5) * 0.28, 0.28, 0.20, 0.28, polyBlossoms[(ix + pi) % polyBlossoms.length]);
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // E. 防撞护桩、花岗岩坐凳与广场灯柱（thinBarriers: obstacle=true, isThinBarrier=true；0 动态光源）
  // -------------------------------------------------------------------------
  // 沿白沙路西广场前缘防撞护桩列（X = -192.5）
  for (let z = -2566.0; z <= -2474.0; z += 4.6) {
    pushCyl(thin, geos, -192.5, yPlaza, yPlaza + 0.72, z, 0.14, BOLLARD_STEEL);
  }
  // 广场休憩花岗岩木面坐凳
  const benches = [
    [-168.0, -2548.0, 0], [-168.0, -2520.0, 0],
    [-108.0, -2562.0, Math.PI * 0.5], [-68.0, -2562.0, Math.PI * 0.5],
    [-14.0, -2508.0, 0], [52.0, -2508.0, 0],
  ];
  for (const [bx, bz, rot] of benches) {
    addBench(root, bx, yPlaza + 0.51, bz, rot + Math.PI / 2, 2.95, '保利广场长椅');
    const ux = Math.cos(rot);
    const uz = -Math.sin(rot);
    const rx = Math.sin(rot);
    const rz = Math.cos(rot);
    // 两端石材坐凳墩脚 + 3 条拼木板坐面（质感层次远胜单块平棕板！）
    for (const sgn of [-1, 1]) {
      pushRotBox(thin, geos, bx + rx * sgn * 1.02, yPlaza + 0.22, bz + rz * sgn * 1.02, 0.58, 0.44, 0.34, rot, CURB_STONE);
    }
    for (let sl = -1; sl <= 1; sl++) {
      const off = sl * 0.21;
      pushRotBox(thin, geos, bx + ux * off, yPlaza + 0.47, bz + uz * off, 0.16, 0.08, 2.95, rot, sl === 0 ? 0xcba879 : 0xbd9868);
    }
  }
  // 广场现代庭院双头灯柱（实心柱放 solid，发光灯球放 emissive，0 动态光源）
  const lamps = [
    [-187, -2558], [-187, -2534], [-187, -2510], [-187, -2484],
    [-124, -2563], [-82, -2563], [-24, -2542], [46, -2542], [46, -2486], [-42, -2476],
  ];
  for (const [lx, lz] of lamps) {
    pushCyl(solid, geos, lx, yPlaza, yPlaza + 4.8, lz, 0.10, PAVILION_DARK);
    pushBox(solid, geos, lx - 0.52, lx + 0.52, yPlaza + 4.75, yPlaza + 4.90, lz - 0.12, lz + 0.12, PAVILION_DARK);
    pushSphere(emissive, geos, lx - 0.46, yPlaza + 5.02, lz, 0.18, 0.18, 0.18, LED_WARM);
    pushSphere(emissive, geos, lx + 0.46, yPlaza + 5.02, lz, 0.18, 0.18, 0.18, LED_WARM);
  }

  // -------------------------------------------------------------------------
  // F. 广场常绿香樟与观赏乔木列（严避白沙路/滨江东路/壶东引道及建筑主入口视线！）
  // -------------------------------------------------------------------------
  const rawTrees = [
    // 西广场花池点景树（留出保利商业广场 LED 大屏与保利国际中心主入口宽阔视廊！）
    [-178.0, -2541.0, 0.95], [-178.0, -2526.0, 0.90], [-178.0, -2496.0, 0.96],
    [-172.0, -2564.0, 1.04], [-184.0, -2572.0, 1.00],
    // 东侧临滨江观景草坪树阵（面向柳江形成清爽滨江口袋公园！）
    [16.0, -2525.0, 1.08], [32.0, -2525.0, 1.12], [24.0, -2514.0, 1.04],
    [16.0, -2486.0, 1.10], [32.0, -2486.0, 1.06], [48.0, -2502.0, 1.12],
    [58.0, -2530.0, 1.08], [58.0, -2476.0, 1.05],
    // 南侧临潭中/壶东引道绿化屏障树
    [-92.0, -2474.0, 1.08], [-78.0, -2474.0, 1.12], [-64.0, -2474.0, 1.06],
    [-22.0, -2474.0, 1.04], [0.0, -2474.0, 1.08],
  ];
  for (let i = 0; i < rawTrees.length; i++) {
    const [tx, tz, sc] = rawTrees[i];
    treeSpots.push({
      x: tx,
      y: yPlaza + 0.40,
      z: tz,
      scale: sc,
      rot: (i * 1.618) % (Math.PI * 2),
    });
  }
}

function buildInstancedTrees(treeSpots, _geos, _mats, materialLib = null) {
  const count = treeSpots.length;
  const bundle = getRealisticTreeBundle(materialLib);
  const trunks = new THREE.InstancedMesh(bundle.geometries.treeTrunkGeo, bundle.materials.treeTrunkMat, count);
  trunks.name = 'PolyPlaza_TreeTrunks';
  trunks.castShadow = true;
  trunks.receiveShadow = true;
  trunks.userData.obstacle = true;
  trunks.userData.walkable = false;
  trunks.userData.skipAnimeOutline = true;

  const canopies = new THREE.InstancedMesh(bundle.geometries.treeCamphorCrownGeo, bundle.materials.treeCamphorCrownMat, count);
  canopies.name = 'PolyPlaza_TreeCanopies';
  canopies.castShadow = true;
  canopies.receiveShadow = true;
  canopies.userData.obstacle = false; // collision-allow-passthrough: elevated botanical leaf-card tree canopy
  canopies.userData.walkable = false;
  canopies.userData.skipAnimeOutline = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const t = treeSpots[i];
    const s = t.scale * 1.05;
    dummy.position.set(t.x, t.y - 0.16, t.z);
    dummy.rotation.set(0, t.rot, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    canopies.setMatrixAt(i, dummy.matrix);
  }
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  return { trunks, canopies };
}

// ---------------------------------------------------------------------------
// 8. 主入口导出：createPolyPlazaComplex(mapCtx, materialLib)
// ---------------------------------------------------------------------------

export function createPolyPlazaComplex(mapCtx, materialLib = null) {
  const root = new THREE.Group();
  root.name = 'PolyPlazaComplex';

  const baseY = sampleGroundY(mapCtx, -90.5, -2522.1, -2.2);
  const geos = getSharedGeos();
  const mats = getPolyMaterials();

  const buckets = {
    mallSolid: [],
    towerSolid: [],
    glass: [],
    walkable: [],
    thinBarriers: [],
    overhangs: [],
    foliage: [],
    emissive: [],
    leafShellGeo: null,
  };
  const signBuf = { pos: [], uv: [] };
  const treeSpots = [];
  const tempGeos = [];

  buildPolyMall(baseY, geos, buckets, signBuf, tempGeos);
  buildPolyInternationalTower(baseY, geos, buckets, signBuf, tempGeos);
  buildPlazaAndPavilions(baseY, geos, buckets, signBuf, treeSpots, tempGeos, root);

  const addMerged = (entries, mat, name, opts = {}) => {
    if (!entries.length) return null;
    const geo = mergeWithVertexColors(entries);
    if (!geo) return null;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = Boolean(opts.castShadow);
    mesh.receiveShadow = opts.receiveShadow !== false;
    mesh.userData.walkable = Boolean(opts.walkable);
    mesh.userData.obstacle = Boolean(opts.obstacle);
    if (opts.isThinBarrier) mesh.userData.isThinBarrier = true;
    if (opts.skipOutline) {
      mesh.userData.skipAnimeOutline = true;
      mesh.userData.noOutline = true;
    }
    root.add(mesh);
    return mesh;
  };

  // 1–7) 静态合批网格
  addMerged(buckets.mallSolid,    mats.mallSolidMat,  'PolyPlaza_MallSolid',     { castShadow: true,  obstacle: true,  walkable: false });
  addMerged(buckets.towerSolid,   mats.towerSolidMat, 'PolyPlaza_TowerSolid',    { castShadow: true,  obstacle: true,  walkable: false });
  addMerged(buckets.glass,        mats.glassMat,      'PolyPlaza_CurtainGlass',  { castShadow: false, obstacle: true,  walkable: false });
  addMerged(buckets.walkable,     mats.walkableMat,   'PolyPlaza_WalkablePlaza', { castShadow: false, obstacle: false, walkable: true });
  addMerged(buckets.thinBarriers, mats.mallSolidMat,  'PolyPlaza_ThinBarriers',  { castShadow: false, obstacle: true,  isThinBarrier: true, walkable: false });
  addMerged(buckets.overhangs,    mats.mallSolidMat,  'PolyPlaza_Overhangs',     { castShadow: false, obstacle: false, walkable: false });
  addMerged(buckets.foliage,      mats.crownMat,      'PolyPlaza_Foliage',       { castShadow: true,  obstacle: false, walkable: false, skipOutline: true });
  addMerged(buckets.emissive,     mats.emissiveMat,   'PolyPlaza_Emissive',      { castShadow: false, obstacle: false, walkable: false, skipOutline: true });

  // 8) 保利商业广场 3D 闭合银白叶脉鳞片幕墙壳体（实体 obstacle=true！）
  let leafMesh = null;
  if (buckets.leafShellGeo) {
    leafMesh = new THREE.Mesh(buckets.leafShellGeo, mats.leafShellMat);
    leafMesh.name = 'PolyPlaza_MallLeafShell';
    leafMesh.castShadow = true;
    leafMesh.receiveShadow = true;
    leafMesh.userData.walkable = false;
    leafMesh.userData.obstacle = true;
    root.add(leafMesh);
  }

  // 9) 高清 2048×1024 招牌与巨型红金 LED 大屏图集
  let signMesh = null;
  if (signBuf.pos.length >= 9) {
    const signGeo = new THREE.BufferGeometry();
    signGeo.setAttribute('position', new THREE.Float32BufferAttribute(signBuf.pos, 3));
    signGeo.setAttribute('uv', new THREE.Float32BufferAttribute(signBuf.uv, 2));
    signGeo.computeVertexNormals();
    signMesh = new THREE.Mesh(signGeo, mats.signMat);
    signMesh.name = 'PolyPlaza_SignageAtlas';
    signMesh.castShadow = false;
    signMesh.receiveShadow = true;
    signMesh.userData.walkable = false;
    signMesh.userData.obstacle = false;
    signMesh.userData.skipAnimeOutline = true;
    signMesh.userData.noOutline = true;
    root.add(signMesh);
  }

  // 10–11) 实例化乔木（总计 11 可见 Mesh <= 12！）
  if (treeSpots.length > 0) {
    const { trunks, canopies } = buildInstancedTrees(treeSpots, geos, mats, materialLib);
    root.add(trunks);
    root.add(canopies);
  }

  // 释放临时非共享几何原型
  for (const g of tempGeos) {
    if (g && typeof g.dispose === 'function') g.dispose();
  }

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
    mats.emissiveMat.emissiveIntensity = 0.20 + nf * 1.48;
    mats.signMat.emissiveIntensity = 0.18 + nf * 0.92;
  };
  root.userData.setTimeOfDay = syncTod;
  syncTod('day');

  // 白膜 / 三渲二双模式自动同步
  if (materialLib && typeof materialLib.onModeChange === 'function') {
    const syncMode = (mode) => {
      const isClay = mode === 'clay';
      if (signMesh) signMesh.visible = !isClay;
      if (leafMesh) leafMesh.material = isClay ? mats.clayLeafMat : mats.leafShellMat;
    };
    materialLib.onModeChange(syncMode);
    syncMode(materialLib.mode);
  }

  root.userData.meta = {
    name: '保利商业广场 & 保利国际中心',
    englishName: 'Poly Plaza & Poly International Center',
    mallCenter: { x: -90.5, z: -2522.1, height: POLY_MALL_HEIGHT },
    towerCenter: { x: POLY_TOWER_CX, z: POLY_TOWER_CZ, height: POLY_TOWER_HEIGHT },
    westPlazaFront: { x: -175.0, y: +(baseY + 0.16).toFixed(2), z: -2520.0 },
  };
  root.userData.stats = measureAsset(root);

  return root;
}

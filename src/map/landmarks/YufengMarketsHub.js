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
 * 鱼峰南岸双核心商圈地标（YufengMarketsHub）：
 *   ① 鱼峰大润发 / 小桃源广场（屏山大道 185 号，屏山大道 × 荣军路东北角，`residential_124`）
 *   ② 南方花鸟市场（荣军路 158 号，荣军路 × 银桐路东北角，严格裁剪于 `Z <= 1920 << 1995`）
 * （src/map/landmarks/YufengMarketsHub.js）
 *
 * 1:1 对标大美柳州 VR 全景 (`vr_zone_e_yufeng_rtmart_pingshan.png` & `vr_zone_e_huaniao_market_rongjun.png`)
 * 与 `geometry.json` 实测地形/轮廓：
 *
 * 1. 鱼峰大润发 / 小桃源广场（`yufeng-rtmart-xiaotaoyuan`）：
 *    - 4 栋纯白 U 型围合院落式 6–7F 商住体块（`b#7749/7751/7752/7753`）+ 2 栋北侧背景楼（`b#7750/7702`），
 *      全部配真实 3D **深海蓝坡屋顶（`#155799`）+ 韵律排布纯白三角形老虎窗山墙（白山墙）**，贴合驾鹤山脚实测 5m 西低东高坡地！
 *    - 西南主转角（直面 Shot 3 屏山大道 × 荣军路视角！）：标志性**天蓝彩钢斜顶裙楼雨棚**（`b#7761`）+
 *      南/西双面鲜红白字 **「大润发 RT-MART」** 主门头 + 沿屏山大道繁华彩色底商长廊（`恰货铺子 零食超市` / `牙冠口腔` / `益丰大药房` / `小桃源美食街`）；
 *    - 全贴地地形随形浅灰花岗岩电瓶车停放前场广场 + 东西商业内街步巷（`walkable=true, obstacle=false`，严避 `park_016` 驾鹤书院与屏山大道）。
 * 2. 南方花鸟市场（`yufeng-huaniao-market`，荣军路 × 银桐路东北侧三角地块）：
 *    - 临荣军路正对西南方向矗立宏伟 **重檐灰瓦中式牌坊大门**（暗漆红金匾额「南方花鸟市场」+ 3 盏红灯笼；实心石墩木柱 `obstacle=true`，
 *      上部挑檐横梁 `obstacle=false`，开阔 6.4m 净宽可自由步行/驾车穿行！）；
 *    - 牌坊北侧紧邻标志性 **三层深木色六角飞檐亭**（真六边形 3 层叠落反翘灰瓦飞檐 + 金顶宝刹 + 白石雕栏围墙）；
 *    - 牌坊南侧紧邻白墙红招 **「装裱 · 奇石盆景」** 铺面（天蓝条纹雨棚）与标志性 2.9m 褐黄 **柳州奇石立石**；
 *    - 市场内部沿实测 `b#11998/12105`、`b#8378`、`b#12001` 构筑 **白红撞色 3F 奇石精品馆**、**巨型鲜亮天蓝彩钢花木温室棚**、
 *      标志性红砖人行前场与开阔灰砖市场步行内院（`walkable=true, obstacle=false`，严避荣军路、银桐路及周边高楼 `b#12187`）。
 * 3. 性能与碰撞硬红线：
 *    - 仅 **9 个可见 Mesh（<= 14）**，**0 实时动态光源**，`mergeWithVertexColors` 合批，`outOfPlinthVerts === 0`，
 *      完整 `clay`/`toon` 模式与昼夜自发光同步。
 */

const PROTO_CACHE = new Map();
const MAT_CACHE = new Map();
const TEX_CACHE = new Map();

// ---------------------------------------------------------------------------
// 0. 精确双排斥区导出（严格剔除小桃源 13 栋 + 南方花鸟市场 4 栋，严避驾鹤书院、所有道路及周边高层！）
// ---------------------------------------------------------------------------

const YUFENG_RTMART_EXCLUSION = Object.freeze({
  id: 'yufeng-rtmart-xiaotaoyuan',
  name: '鱼峰大润发与小桃源广场（深海蓝坡顶白山墙群/大润发鲜红门头/贴地电瓶车前场）',
  stage4Dir: 'src/map/landmarks/YufengMarketsHub.js',
  minX: 376.0,
  maxX: 550.0,
  minZ: 968.0,
  maxZ: 1117.0,
  polygon: Object.freeze([
    Object.freeze([376.0, 1000.0]),
    Object.freeze([395.0, 972.0]),
    Object.freeze([514.0, 968.0]),
    Object.freeze([546.0, 1044.0]),
    Object.freeze([550.0, 1105.0]),
    Object.freeze([376.0, 1117.0]),
  ]),
});

const YUFENG_HUANIAO_EXCLUSION = Object.freeze({
  id: 'yufeng-huaniao-market',
  name: '南方花鸟市场（重檐灰瓦牌坊/三层六角飞檐亭/奇石立石/天蓝花木大棚）',
  stage4Dir: 'src/map/landmarks/YufengMarketsHub.js',
  minX: 718.0,
  maxX: 910.0,
  minZ: 1730.0,
  maxZ: 1916.0,
  polygon: Object.freeze([
    Object.freeze([718.0, 1776.0]),
    Object.freeze([742.0, 1756.0]),
    Object.freeze([798.0, 1730.0]),
    Object.freeze([818.0, 1753.0]),
    Object.freeze([788.0, 1788.0]),
    Object.freeze([822.0, 1791.0]),
    Object.freeze([855.0, 1833.0]),
    Object.freeze([880.0, 1831.0]),
    Object.freeze([886.0, 1846.0]),
    Object.freeze([906.0, 1836.0]),
    Object.freeze([910.0, 1844.0]),
    Object.freeze([897.5, 1860.5]),
    Object.freeze([854.0, 1889.0]),
    Object.freeze([795.0, 1916.0]),
    Object.freeze([750.0, 1852.0]),
  ]),
});

export const YUFENG_MARKETS_EXCLUSIONS = Object.freeze([
  YUFENG_RTMART_EXCLUSION,
  YUFENG_HUANIAO_EXCLUSION,
]);

// ---------------------------------------------------------------------------
// 1. 地形采样与实心 3D 几何原型工具（含真双坡屋顶三棱柱 & 真六角反翘飞檐屋面！）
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

/** 构造闭合、严格外法线的单位双坡屋顶三棱柱（X∈[-0.5,0.5] 脊方向, Z∈[-0.5,0.5] 跨度, Y∈[0,1]） */
function createUnitGablePrismGeo() {
  const FL = [-0.5, 0, 0.5];
  const FR = [0.5, 0, 0.5];
  const BL = [-0.5, 0, -0.5];
  const BR = [0.5, 0, -0.5];
  const LR = [-0.5, 1, 0];
  const RR = [0.5, 1, 0];
  const pos = [];
  const pushTri = (a, b, c) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  // 前坡 (+Y, +Z)
  pushTri(FL, FR, RR);
  pushTri(FL, RR, LR);
  // 后坡 (+Y, -Z)
  pushTri(BR, BL, LR);
  pushTri(BR, LR, RR);
  // 左山墙 (-X)
  pushTri(BL, FL, LR);
  // 右山墙 (+X)
  pushTri(FR, BR, RR);
  // 底封口 (-Y)
  pushTri(FL, BL, BR);
  pushTri(FL, BR, FR);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 构造真实中国传统六角反翘攒尖飞檐屋顶（单位高度 Y∈[0,1]，底部外径=1.0，3段内凹曲面+6个反翘檐角+底封口）
 */
function createUnitHexPagodaRoofGeo() {
  const segs = 6;
  // 4层剖面（从顶到底：[r, y]），底部外扩微翘呈现经典中式飞檐弧度！
  const rings = [
    { r: 0.04, y: 1.00, cornerLift: 0.00 },
    { r: 0.34, y: 0.62, cornerLift: 0.02 },
    { r: 0.72, y: 0.22, cornerLift: 0.05 },
    { r: 1.00, y: 0.04, cornerLift: 0.14 },
  ];
  const pos = [];
  const pushTri = (a, b, c) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };

  // 每条棱再细分1个中点，让角部反翘更生动！
  const ringPts = rings.map((rg) => {
    const pts = [];
    const n = segs * 2;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2;
      const isCorner = i % 2 === 0;
      const rad = isCorner ? rg.r * 1.06 : rg.r * 0.90;
      const y = rg.y + (isCorner ? rg.cornerLift : 0);
      pts.push([Math.cos(ang) * rad, y, Math.sin(ang) * rad]);
    }
    return pts;
  });

  const n = segs * 2;
  for (let k = 0; k < ringPts.length - 1; k++) {
    const top = ringPts[k];
    const bot = ringPts[k + 1];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      // 校验外法线：沿角度递增(cos, sin)在XZ中顺时针，故 (top[i], top[j], bot[j]) 法线朝外上！
      pushTri(top[i], top[j], bot[j]);
      pushTri(top[i], bot[j], bot[i]);
    }
  }
  // 顶封口 + 底封口（闭合实体，0纸片）
  const apex = [0, 1.02, 0];
  const botCenter = [0, 0.0, 0];
  const topRing = ringPts[0];
  const botRing = ringPts[ringPts.length - 1];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    pushTri(apex, topRing[j], topRing[i]);
    pushTri(botCenter, botRing[i], botRing[j]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

function getSharedGeos() {
  return getOrCreateCached(PROTO_CACHE, 'yufengMarketsHubGeos_v1', () => {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const unitCyl8 = new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1, false);
    const unitHex = new THREE.CylinderGeometry(1, 1, 1, 6, 1, false);
    const unitSphere = new THREE.SphereGeometry(0.5, 8, 6);
    const unitGable = createUnitGablePrismGeo();
    const unitHexRoof = createUnitHexPagodaRoofGeo();

    // 柳州奇石立石雕塑原型（自然喀斯特峰石棱面，非呆板方盒！）
    const rockGeo = new THREE.DodecahedronGeometry(1.0, 1);
    const rp = rockGeo.getAttribute('position');
    for (let i = 0; i < rp.count; i++) {
      const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i);
      const wave = 1.0 + 0.16 * Math.sin(y * 3.8 + x * 2.4) + 0.10 * Math.cos(z * 4.2 - y * 2.1);
      const taper = y > 0 ? 1.0 - y * 0.28 : 1.0 + Math.abs(y) * 0.12;
      rp.setXYZ(i, x * 0.62 * wave * taper, (y + 0.85) * 0.72, z * 0.42 * wave * taper);
    }
    rockGeo.computeVertexNormals();

    const treeTrunkGeo = new THREE.CylinderGeometry(0.18, 0.30, 3.6, 8, 1, false);
    treeTrunkGeo.translate(0, 1.8, 0);

    const crownParts = [
      { geo: new THREE.IcosahedronGeometry(2.15, 1), pos: [0, 1.05, 0], scale: [1.14, 0.80, 1.12], color: 0x3b8036 },
      { geo: new THREE.IcosahedronGeometry(1.68, 1), pos: [1.22, 0.42, 0.78], scale: [1.05, 0.74, 1.02], color: 0x4e9442 },
      { geo: new THREE.IcosahedronGeometry(1.62, 1), pos: [-1.20, 0.46, 0.72], scale: [1.04, 0.74, 1.04], color: 0x326e2d },
      { geo: new THREE.IcosahedronGeometry(1.58, 1), pos: [0.74, 0.36, -1.14], scale: [1.02, 0.72, 1.04], color: 0x458b3c },
      { geo: new THREE.IcosahedronGeometry(1.56, 1), pos: [-1.02, 0.38, -0.94], scale: [1.00, 0.72, 1.00], color: 0x367430 },
    ];
    const treeCrownGeo = mergeWithVertexColors(crownParts);
    for (const p of crownParts) p.geo.dispose();

    return {
      unitBox,
      unitCyl8,
      unitHex,
      unitSphere,
      unitGable,
      unitHexRoof,
      rockGeo,
      treeTrunkGeo,
      treeCrownGeo,
    };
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

function pushGable(bucket, geos, cx, yBase, cz, lenX, ridgeH, depthZ, rotY, color) {
  if (!(lenX > 0.05 && ridgeH > 0.05 && depthZ > 0.05)) return;
  bucket.push({
    geo: geos.unitGable,
    pos: [cx, yBase, cz],
    rot: [0, rotY, 0, 'YXZ'],
    scale: [lenX, ridgeH, depthZ],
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

/** 推入单面朝向 (nx, 0, nz) 的高清招牌四边形（0 镜像，正法线严格朝外！） */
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

/**
 * 构建贴合局部起伏地形的可步行四边形铺装板（每个顶点实时采样 sampleGroundY + lift，深埋裙边防悬空！）
 */
function buildTerrainQuadSlab(mapCtx, corners, nu, nv, lift, skirtDrop, colorFn) {
  // corners = [p00(NW), p10(NE), p11(SE), p01(SW)]
  const [p00, p10, p11, p01] = corners;
  const pos = [];
  const col = [];
  const cTmp = new THREE.Color();
  const pushTri = (a, b, c, hex) => {
    cTmp.setHex(hex);
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    col.push(cTmp.r, cTmp.g, cTmp.b, cTmp.r, cTmp.g, cTmp.b, cTmp.r, cTmp.g, cTmp.b);
  };

  const grid = [];
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    const row = [];
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const x = (1 - u) * (1 - v) * p00[0] + u * (1 - v) * p10[0] + u * v * p11[0] + (1 - u) * v * p01[0];
      const z = (1 - u) * (1 - v) * p00[1] + u * (1 - v) * p10[1] + u * v * p11[1] + (1 - u) * v * p01[1];
      const y = sampleGroundY(mapCtx, x, z, -2.2) + lift;
      row.push([x, y, z]);
    }
    grid.push(row);
  }

  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = grid[j][i];
      const b = grid[j + 1][i];
      const c = grid[j + 1][i + 1];
      const d = grid[j][i + 1];
      const hex = colorFn(i, j, (a[0] + c[0]) * 0.5, (a[2] + c[2]) * 0.5);
      // 校验法线：(b-a) x (c-a) 若 p00=NW, p10=NE, p11=SE, p01=SW -> (0,0,+dz) x (+dx,0,+dz) = (0,+Y,0)！
      // 通用处理：先计算叉积确保顶面法线严格朝 +Y！
      const ex1 = b[0] - a[0], ez1 = b[2] - a[2];
      const ex2 = c[0] - a[0], ez2 = c[2] - a[2];
      const crossY = ez1 * ex2 - ex1 * ez2;
      if (crossY >= 0) {
        pushTri(a, b, c, hex);
        pushTri(a, c, d, hex);
      } else {
        pushTri(a, c, b, hex);
        pushTri(a, d, c, hex);
      }
    }
  }

  // 外周深埋石材裙边（杜绝任意高差悬空缝隙）
  const curbHex = 0x80858c;
  const pushEdge = (pA, pB) => {
    const aBot = [pA[0], pA[1] - skirtDrop, pA[2]];
    const bBot = [pB[0], pB[1] - skirtDrop, pB[2]];
    pushTri(aBot, bBot, pB, curbHex);
    pushTri(aBot, pB, pA, curbHex);
  };
  for (let i = 0; i < nu; i++) {
    pushEdge(grid[0][i + 1], grid[0][i]);
    pushEdge(grid[nv][i], grid[nv][i + 1]);
  }
  for (let j = 0; j < nv; j++) {
    pushEdge(grid[j][0], grid[j + 1][0]);
    pushEdge(grid[j + 1][nu], grid[j][nu]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// 2. Canvas 2D 高清 2048×1024 双商圈统一招牌总图集（0 Emoji，每个 fillText 严控 maxWidth！）
// ---------------------------------------------------------------------------

function makeFallbackTex(r, g, b, a = 255) {
  const tex = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const YUFENG_SIGN_UV = Object.freeze({
  // Row 0 (y: 0..256): 大润发鲜红白字主门头 + 南方花鸟市场传统黑金牌坊匾额
  rtMartHero:    { u0: 0 / 2048,    u1: 1024 / 2048, v0: 1 - 256 / 1024,  v1: 1 - 0 / 1024 },
  huaniaoArch:   { u0: 1024 / 2048, u1: 2048 / 2048, v0: 1 - 256 / 1024,  v1: 1 - 0 / 1024 },
  // Row 1 (y: 256..512): 小桃源西段繁华彩色底商条（恰货铺子/牙冠口腔/大润发生活超市）+ 小桃源东段商铺条
  rtRetailWest:  { u0: 0 / 2048,    u1: 1024 / 2048, v0: 1 - 512 / 1024,  v1: 1 - 256 / 1024 },
  rtRetailEast:  { u0: 1024 / 2048, u1: 2048 / 2048, v0: 1 - 512 / 1024,  v1: 1 - 256 / 1024 },
  // Row 2 (y: 512..768): 装裱·奇石盆景鲜红门头 + 南方花鸟奇石城精品馆匾额
  zhuangbiao:    { u0: 0 / 2048,    u1: 1024 / 2048, v0: 1 - 768 / 1024,  v1: 1 - 512 / 1024 },
  huaniaoHall:   { u0: 1024 / 2048, u1: 2048 / 2048, v0: 1 - 768 / 1024,  v1: 1 - 512 / 1024 },
  // Row 3 (y: 768..1024): 鲜花绿植观赏鱼温室大棚标 + 柳州小桃源广场立牌
  flowerShed:    { u0: 0 / 2048,    u1: 1024 / 2048, v0: 1 - 1024 / 1024, v1: 1 - 768 / 1024 },
  xiaotaoyuan:   { u0: 1024 / 2048, u1: 2048 / 2048, v0: 1 - 1024 / 1024, v1: 1 - 768 / 1024 },
});

function getYufengSignageTexture() {
  return getOrCreateCached(TEX_CACHE, 'yufengMarketsSignAtlas_v1', () => {
    const surf = createScaledCanvas2D(2048, 1024);
    if (!surf) return makeFallbackTex(210, 36, 36);
    const { canvas, ctx } = surf;

    ctx.fillStyle = '#20262e';
    ctx.fillRect(0, 0, 2048, 1024);
    ctx.textBaseline = 'middle';

    // -----------------------------------------------------------------------
    // 1. rtMartHero (0..1024, 0..256): 1:1 复刻鱼峰大润发（文惠桥店）标志性鲜红白字主门头！
    // -----------------------------------------------------------------------
    const gRt = ctx.createLinearGradient(0, 0, 1024, 256);
    gRt.addColorStop(0, '#c8141c');
    gRt.addColorStop(0.5, '#e21f26');
    gRt.addColorStop(1, '#b61018');
    ctx.fillStyle = gRt;
    ctx.fillRect(0, 0, 1024, 256);
    // 顶部白色双饰条 + 左下经典黄红标志圆徽
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 1024, 14);
    ctx.fillRect(0, 242, 1024, 14);
    ctx.beginPath();
    ctx.arc(138, 128, 72, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(138, 128, 58, 0, Math.PI * 2);
    ctx.fillStyle = '#e01e24';
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe552';
    ctx.font = '900 44px "Helvetica Neue", "Arial Black", sans-serif';
    ctx.fillText('RT', 138, 130, 100);
    // 醒目特粗纯白「大润发」+ 副标
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(70, 0, 0, 0.35)';
    ctx.font = '900 124px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('大润发', 248, 114, 520);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('大润发', 242, 108, 520);
    ctx.fillStyle = '#ffe97a';
    ctx.font = '900 44px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('RT-MART', 656, 98, 330);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 32px "PingFang SC", sans-serif';
    ctx.fillText('屏山大道 185 号 · 文惠桥旗舰店', 246, 200, 740);

    // -----------------------------------------------------------------------
    // 2. huaniaoArch (1024..2048, 0..256): 1:1 复刻南方花鸟市场重檐牌坊「南方花鸟市场」红金书法匾额！
    // -----------------------------------------------------------------------
    const gArch = ctx.createLinearGradient(1024, 0, 2048, 256);
    gArch.addColorStop(0, '#2a1a12');
    gArch.addColorStop(0.5, '#3b2419');
    gArch.addColorStop(1, '#261710');
    ctx.fillStyle = gArch;
    ctx.fillRect(1024, 0, 1024, 256);
    // 传统雕花回纹金边
    ctx.strokeStyle = '#d49e42';
    ctx.lineWidth = 8;
    ctx.strokeRect(1038, 14, 996, 228);
    ctx.strokeStyle = '#9c2420';
    ctx.lineWidth = 4;
    ctx.strokeRect(1052, 28, 968, 200);
    // 沉稳大气朱红镶金书法大字「南方花鸟市场」
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f2c258';
    ctx.font = '900 116px "Songti SC", "STSong", "PingFang SC", serif';
    ctx.fillText('南方花鸟市场', 1536, 134, 920);
    ctx.fillStyle = '#d63026';
    ctx.fillText('南方花鸟市场', 1533, 130, 920);

    // -----------------------------------------------------------------------
    // 3. rtRetailWest (0..1024, 256..512): 1:1 复刻 vr_zone_e_yufeng_rtmart_pingshan.png 底层彩色商铺条！
    // -----------------------------------------------------------------------
    const westShops = [
      { x: 0,   w: 224, bg: '#1d58c4', fg: '#ffffff', title: '益丰大药房', sub: '24H 便民医药' },
      { x: 224, w: 148, bg: '#e65a8a', fg: '#ffffff', title: '蜜雪茶饮', sub: '甜品奶茶' },
      { x: 372, w: 300, bg: '#d61c24', fg: '#fff480', title: '恰货铺子', sub: '大型量贩零食超市' },
      { x: 672, w: 176, bg: '#f4f7fa', fg: '#155a9c', title: '牙冠口腔', sub: '专业口腔门诊' },
      { x: 848, w: 176, bg: '#1996d8', fg: '#ffffff', title: '大润发入口', sub: '小桃源广场' },
    ];
    for (const s of westShops) {
      ctx.fillStyle = s.bg;
      ctx.fillRect(s.x, 256, s.w, 256);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.strokeRect(s.x + 2, 258, s.w - 4, 252);
      ctx.textAlign = 'center';
      ctx.fillStyle = s.fg;
      ctx.font = '900 50px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(s.title, s.x + s.w * 0.5, 356, s.w - 28);
      ctx.font = '700 26px "PingFang SC", sans-serif';
      ctx.fillText(s.sub, s.x + s.w * 0.5, 434, s.w - 28);
    }

    // -----------------------------------------------------------------------
    // 4. rtRetailEast (1024..2048, 256..512): 小桃源东翼沿屏山大道彩色商铺条（青绿/暖黄/鲜红）
    // -----------------------------------------------------------------------
    const eastShops = [
      { x: 1024, w: 260, bg: '#18a89a', fg: '#ffffff', title: '小桃源美食', sub: '柳州特色螺蛳粉' },
      { x: 1284, w: 252, bg: '#e8b024', fg: '#2a1c0a', title: '皇冠烘焙坊', sub: '现烤面包咖啡' },
      { x: 1536, w: 256, bg: '#2268b8', fg: '#ffffff', title: '名品眼镜城', sub: '验光配镜中心' },
      { x: 1792, w: 256, bg: '#cc242c', fg: '#ffe88a', title: '桂林银行', sub: '屏山社区支行' },
    ];
    for (const s of eastShops) {
      ctx.fillStyle = s.bg;
      ctx.fillRect(s.x, 256, s.w, 256);
      ctx.strokeStyle = '#f2f4f7';
      ctx.lineWidth = 4;
      ctx.strokeRect(s.x + 2, 258, s.w - 4, 252);
      ctx.textAlign = 'center';
      ctx.fillStyle = s.fg;
      ctx.font = '900 48px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(s.title, s.x + s.w * 0.5, 356, s.w - 28);
      ctx.font = '700 26px "PingFang SC", sans-serif';
      ctx.fillText(s.sub, s.x + s.w * 0.5, 434, s.w - 28);
    }

    // -----------------------------------------------------------------------
    // 5. zhuangbiao (0..1024, 512..768): 1:1 复刻花鸟市场右侧红底金字「装裱 · 奇石盆景」店招！
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#c81c20';
    ctx.fillRect(0, 512, 1024, 256);
    ctx.strokeStyle = '#f6cc52';
    ctx.lineWidth = 8;
    ctx.strokeRect(12, 524, 1000, 232);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe568';
    ctx.font = '900 104px "Songti SC", "PingFang SC", serif';
    ctx.fillText('装裱 · 奇石盆景', 512, 616, 940);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 34px "PingFang SC", sans-serif';
    ctx.fillText('字画装裱  ·  柳州奇石  ·  古玩根雕', 512, 712, 920);

    // -----------------------------------------------------------------------
    // 6. huaniaoHall (1024..2048, 512..768): 内院白红综合楼标「南方花鸟奇石城 · 精品馆」
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#f2f4f7';
    ctx.fillRect(1024, 512, 1024, 256);
    ctx.fillStyle = '#a82228';
    ctx.fillRect(1024, 512, 1024, 28);
    ctx.fillRect(1024, 740, 1024, 28);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9e1c22';
    ctx.font = '900 84px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('南方花鸟奇石城 · 精品馆', 1536, 622, 950);
    ctx.fillStyle = '#3c4a58';
    ctx.font = '700 32px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('SOUTHERN  FLOWER  BIRD  &  KARST  STONE  GALLERY', 1536, 696, 940);

    // -----------------------------------------------------------------------
    // 7. flowerShed (0..1024, 768..1024): 鲜亮蓝绿温室花木大棚标
    // -----------------------------------------------------------------------
    const gFl = ctx.createLinearGradient(0, 768, 1024, 1024);
    gFl.addColorStop(0, '#0f68ba');
    gFl.addColorStop(1, '#1888d4');
    ctx.fillStyle = gFl;
    ctx.fillRect(0, 768, 1024, 256);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.strokeRect(14, 782, 996, 228);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 80px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('鲜花绿植 · 观赏鱼水族区', 512, 870, 940);
    ctx.fillStyle = '#ffe98a';
    ctx.font = '700 34px "PingFang SC", sans-serif';
    ctx.fillText('花卉批发  ·  多肉园艺  ·  宠物流通中心', 512, 952, 920);

    // -----------------------------------------------------------------------
    // 8. xiaotaoyuan (1024..2048, 768..1024): 小桃源广场蓝白标识牌
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#155799';
    ctx.fillRect(1024, 768, 1024, 256);
    ctx.strokeStyle = '#d8e6f6';
    ctx.lineWidth = 6;
    ctx.strokeRect(1038, 782, 996, 228);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 84px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('小桃源广场 · 鱼峰大润发', 1536, 870, 940);
    ctx.fillStyle = '#a8d4ff';
    ctx.font = '700 34px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('XIAOTAOYUAN  PLAZA  ·  RT-MART  YUFENG', 1536, 952, 920);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}

// ---------------------------------------------------------------------------
// 3. 共享材质库（完整兼容 clay / toon 与昼夜自发光，0 动态光源）
// ---------------------------------------------------------------------------

function getYufengMaterials() {
  return getOrCreateCached(MAT_CACHE, 'yufengMarketsHubMats_v1', () => {
    const solidMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.12,
      specThreshold: 0.88,
      rimStrength: 0.16,
      shadowLift: new THREE.Color(0.14, 0.14, 0.14),
      indirectShadowTint: new THREE.Color(0.93, 0.93, 0.95),
      clayColor: 0xebe6dd,
    });
    solidMat.vertexColors = true;
    solidMat.name = 'YufengMarketsSolidVC';

    const roofMat = createAnimeToonMaterial(0xffffff, {
      // 严控动漫硬切高光强度，防止 14:30 阳光在 30° 坡屋面上触发整片纯白高光过曝（保持深海蓝与传统灰瓦浓郁本色！）
      specStrength: 0.02,
      specThreshold: 0.96,
      rimStrength: 0.04,
      shadowLift: new THREE.Color(0.14, 0.16, 0.20),
      indirectShadowTint: new THREE.Color(0.88, 0.92, 0.98),
      clayColor: 0xddd9d0,
    });
    roofMat.vertexColors = true;
    roofMat.name = 'YufengMarketsRoofVC';

    const walkableMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.04,
      rimStrength: 0.06,
      shadowLift: new THREE.Color(0.13, 0.13, 0.12),
      indirectShadowTint: new THREE.Color(0.94, 0.93, 0.91),
      clayColor: 0xe5e0d6,
    });
    walkableMat.vertexColors = true;
    walkableMat.name = 'YufengMarketsWalkableVC';

    const glassMat = createAnimeGlassMaterial({
      color: 0xffffff,
      opacity: 0.84,
      roughness: 0.12,
      metalness: 0.28,
      envMapIntensity: 1.65,
      clayColor: 0xb2c8d8,
      clayOpacity: 0.44,
    });
    glassMat.vertexColors = true;
    glassMat.name = 'YufengMarketsGlassVC';

    const emissiveMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: new THREE.Color(0xffbe5c),
      emissiveIntensity: 0.24,
      roughness: 0.26,
      metalness: 0.05,
    });
    emissiveMat.name = 'YufengMarketsEmissiveVC';
    emissiveMat.userData.skipAnimeOutline = true;

    const signTex = getYufengSignageTexture();
    const signMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: signTex,
      emissive: new THREE.Color(0xfff4de),
      emissiveMap: signTex,
      emissiveIntensity: 0.18,
      roughness: 0.36,
      metalness: 0.05,
      side: THREE.FrontSide,
    });
    signMat.name = 'YufengMarketsSignAtlasMat';
    signMat.userData.skipAnimeOutline = true;

    const trunkMat = createAnimeToonMaterial(0x5c4230, {
      specStrength: 0.03,
      rimStrength: 0.08,
      clayColor: 0xd4cdc2,
    });
    trunkMat.name = 'YufengMarketsTrunkMat';

    const crownMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.0,
    });
    crownMat.name = 'YufengMarketsCrownMat';
    crownMat.userData.skipAnimeOutline = true;

    return {
      solidMat,
      roofMat,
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
// 4. Hub 1: 鱼峰大润发 / 小桃源广场（屏山大道 185 号，1:1 复刻深海蓝坡顶白山墙群！）
// ---------------------------------------------------------------------------

function buildYufengRTMartXiaotaoyuan(mapCtx, geos, buckets, signBuf, treeSpots, tempGeos) {
  const solid = buckets.solidWalls;
  const roofs = buckets.solidRoofs;
  const overhang = buckets.overhangs;
  const foliage = buckets.foliage;
  const glass = buckets.glass;
  const walkable = buckets.walkable;
  const thin = buckets.thinBarriers;
  const emissive = buckets.emissive;

  // 实景 1:1 色彩体系（取色自 vr_zone_e_yufeng_rtmart_pingshan.png）
  const WALL_WHITE     = 0xf1f3f6; // 洁白住宅外墙
  const WALL_CREAM     = 0xe4e2dc; // 檐口/线脚暖白
  const BALCONY_DARK   = 0x2f3b46; // 阳台凹槽与栏杆阴影
  const COBALT_BLUE    = 0x155799; // 核心辨识度：深海蓝坡屋顶！
  const COBALT_LIGHT   = 0x1c69b5; // 屋顶次面亮海蓝
  const SKY_CANOPY     = 0x5ab6e2; // 大润发西南角标志性天蓝彩钢雨棚！
  const RTMART_RED     = 0xd41c24; // 大润发主红框
  const DARK_STEEL     = 0x28303a;
  const RETAIL_GLASS   = 0x244652;
  const PLAZA_TILE_A   = 0xbcc1c6; // 浅灰前场电瓶车停放铺装
  const PLAZA_TILE_B   = 0xb0b5bc;
  const PLAZA_LINE     = 0xd8dce0;
  const CURB_STONE     = 0x868c94;
  const HEDGE_GREEN    = 0x3b7c36;
  const BOLLARD_STEEL  = 0xa4aeb8;
  const WARM_LED       = 0xffe092;

  // 小桃源建筑群统一与屏山大道平行（微倾 -0.080 rad ≈ -4.58°）
  // 本地 +U 朝东偏北 (cos, -sin), 本地 +V 朝南偏东 (sin, cos)
  const theta = -0.080;
  const cosT = Math.cos(theta); // 0.9968
  const sinT = Math.sin(theta); // -0.0799
  // 东向单位向量 ux, uz；南向（朝屏山大道）单位向量 vx, vz
  const ux = cosT, uz = sinT;       // (0.9968, -0.0799)
  const vx = -sinT, vz = cosT;      // (0.0799,  0.9968)
  // pushRotBox 旋转角：当 box 本地 +X 对齐 (ux, uz)、本地 +Z 对齐 (vx, vz) 时，rotY = atan2(vx, vz) = +0.080 rad!
  const rotY = Math.atan2(vx, vz);

  // 辅助：由小桃源局部坐标 (lu, lv)（原点设于 SW 屏山路前角 (382.0, 1100.0)）转世界 XZ
  const OX = 382.0;
  const OZ = 1100.0;
  const toWorld = (lu, lv) => [OX + ux * lu + vx * lv, OZ + uz * lu + vz * lv];

  /**
   * 建造一栋小桃源标志性「纯白商住条楼 + 深海蓝双坡顶 + 韵律白山墙老虎窗」单元！
   * - lengthU: 沿 +U（东西）长度；depthV: 沿 +V（南北）进深；floorsH: 檐口总高（m）；
   * - ridgeH: 深海蓝坡顶脊高；dormerCount: 沿南檐均匀排列的白色三角形山墙数！
   */
  const addBlueRoofWing = (luC, lvC, lengthU, depthV, floorsH, ridgeH, dormerCount, orientAlongV = false) => {
    const [wx, wz] = toWorld(luC, lvC);
    const yC = sampleGroundY(mapCtx, wx, wz, 1.5);
    const [xA, zA] = toWorld(luC - (orientAlongV ? depthV * 0.5 : lengthU * 0.5), lvC - (orientAlongV ? lengthU * 0.5 : depthV * 0.5));
    const [xB, zB] = toWorld(luC + (orientAlongV ? depthV * 0.5 : lengthU * 0.5), lvC + (orientAlongV ? lengthU * 0.5 : depthV * 0.5));
    const yMin = Math.min(yC, sampleGroundY(mapCtx, xA, zA, yC), sampleGroundY(mapCtx, xB, zB, yC));
    const yFoot = yMin - 2.6;
    const yEave = yC + floorsH;
    const wingRot = orientAlongV ? rotY - Math.PI * 0.5 : rotY;

    // 主体纯白实心墙体（深入斜坡地基 -2.6m 杜绝悬空！）
    pushRotBox(solid, geos, wx, (yFoot + yEave) * 0.5, wz, lengthU, yEave - yFoot, depthV, wingRot, WALL_WHITE);

    // 底层 1F 暖灰石材裙座线脚 + 顶层白色出挑檐口
    pushRotBox(solid, geos, wx, yC + 4.3, wz, lengthU + 0.35, 0.45, depthV + 0.35, wingRot, WALL_CREAM);
    pushRotBox(solid, geos, wx, yEave - 0.25, wz, lengthU + 0.65, 0.55, depthV + 0.65, wingRot, WALL_WHITE);

    // 2F–顶层韵律凹窗与浅色水平阳台板（前后立面）
    const floorCount = Math.max(3, Math.round((floorsH - 4.2) / 3.1));
    for (let fl = 0; fl < floorCount; fl++) {
      const fy = yC + 5.7 + fl * 3.05;
      if (fy > yEave - 1.2) break;
      // 水平阳台板条
      pushRotBox(solid, geos, wx, fy - 1.1, wz, lengthU + 0.24, 0.24, depthV + 0.42, wingRot, WALL_CREAM);
      // 深色窗带玻璃
      pushRotBox(glass, geos, wx, fy, wz, lengthU - 1.4, 1.55, depthV + 0.14, wingRot, RETAIL_GLASS);
    }
    // 竖向白色分隔窗间柱（每 ~7.5m 一根，打散长条立面）
    const bayCols = Math.max(2, Math.round(lengthU / 7.8));
    const axX = orientAlongV ? vx : ux;
    const axZ = orientAlongV ? vz : uz;
    for (let c = 1; c < bayCols; c++) {
      const off = -lengthU * 0.5 + (c / bayCols) * lengthU;
      pushRotBox(
        solid, geos,
        wx + axX * off, (yC + 4.4 + yEave) * 0.5, wz + axZ * off,
        0.95, yEave - (yC + 4.4), depthV + 0.32,
        wingRot, WALL_WHITE
      );
    }

    // 核心标志：深海蓝真实 3D 双坡屋顶（#155799，略外挑 0.7m 屋檐！）
    pushGable(roofs, geos, wx, yEave, wz, lengthU + 1.1, ridgeH, depthV + 1.3, wingRot, COBALT_BLUE);
    // 屋脊白色细压顶条
    pushRotBox(roofs, geos, wx, yEave + ridgeH + 0.08, wz, lengthU + 0.9, 0.22, 0.38, wingRot, WALL_WHITE);

    // 标志性纯白三角形山墙老虎窗（沿屋檐等距分布，1:1 还原 vr_zone_e_yufeng_rtmart_pingshan.png！）
    if (dormerCount > 0) {
      const nX = orientAlongV ? -ux : vx;
      const nZ = orientAlongV ? -uz : vz;
      for (let d = 0; d < dormerCount; d++) {
        const frac = (d + 0.5) / dormerCount - 0.5;
        const off = frac * (lengthU - 5.5);
        const dx = wx + axX * off + nX * (depthV * 0.5 - 0.3);
        const dz = wz + axZ * off + nZ * (depthV * 0.5 - 0.3);
        // 纯白三角山墙凸出体（旋转 90° 与主脊正交）
        pushGable(solid, geos, dx, yEave - 0.1, dz, 3.6, ridgeH * 0.84, 3.4, wingRot + Math.PI * 0.5, WALL_WHITE);
        // 老虎窗顶部人字深海蓝瓦帽
        pushGable(roofs, geos, dx, yEave + 0.22, dz, 3.9, ridgeH * 0.80, 3.65, wingRot + Math.PI * 0.5, COBALT_LIGHT);
      }
    }

    // 两端山墙白色阶梯女儿墙（封住蓝色坡顶两端，典型小桃源徽派改良白山墙！）
    for (const endSign of [-1, 1]) {
      const ex = wx + axX * (endSign * (lengthU * 0.5 + 0.15));
      const ez = wz + axZ * (endSign * (lengthU * 0.5 + 0.15));
      pushGable(solid, geos, ex, yEave - 0.05, ez, 0.72, ridgeH + 0.32, depthV + 0.95, wingRot, WALL_WHITE);
    }

    // 少量柔和夜间室内暖光窗点缀（0 动态光源）
    for (let w = 0; w < 3; w++) {
      const off = (-0.32 + w * 0.32) * lengthU;
      const wy = yC + 8.8 + (w % 2) * 6.1;
      if (wy < yEave - 2.0) {
        const nX = orientAlongV ? -ux : vx;
        const nZ = orientAlongV ? -uz : vz;
        pushRotBox(
          emissive, geos,
          wx + axX * off + nX * (depthV * 0.5 + 0.10), wy, wz + axZ * off + nZ * (depthV * 0.5 + 0.10),
          2.6, 1.35, 0.10, wingRot, WARM_LED
        );
      }
    }
  };

  // -------------------------------------------------------------------------
  // A. 4 栋 U 型围合院落商住楼 + 2 栋北背景楼（100% 对应 b#7749/7751/7752/7753/7750/7702！）
  // -------------------------------------------------------------------------
  // 1) 西南旗舰块（b#7749 + b#7761，面向屏山大道 × 荣军路 Shot 3 核心视角！）
  //    南主翼（X≈402..454, Z≈1088..1099 -> lu∈[20..73], lv∈[-13..-1]）
  addBlueRoofWing(46.5, -7.2, 52.0, 12.2, 20.8, 3.6, 5, false);
  //    东翼（X≈441..454, Z≈1057..1094 -> lu∈[58..71], lv∈[-40..-10]）
  addBlueRoofWing(65.0, -25.0, 29.0, 11.4, 20.8, 3.4, 2, true);
  //    北连翼（X≈382..452, Z≈1057..1069 -> lu∈[3..71], lv∈[-37..-27]）
  addBlueRoofWing(37.0, -33.0, 68.0, 10.6, 20.8, 3.4, 4, false);
  //    西 5F 独立白山墙转角翼（紧靠大润发蓝棚后方，X≈381..393, Z≈1062..1082 -> lu∈[1..13], lv∈[-34..-17]）
  addBlueRoofWing(7.2, -25.2, 18.0, 11.2, 18.2, 3.0, 0, true);

  // 2) 西北 U 型块（b#7751 + b#7755，X≈380..451, Z≈1003..1047 -> lu∈[3..73], lv∈[-94..-53]）
  addBlueRoofWing(38.0, -59.5, 68.0, 11.2, 22.8, 3.6, 5, false);
  addBlueRoofWing(66.0, -75.0, 26.0, 11.0, 22.8, 3.4, 2, true);
  addBlueRoofWing(39.0, -88.5, 63.0, 10.8, 22.8, 3.6, 4, false);

  // 3) 东南块（b#7753 + b#7760，面向屏山大道东段，X≈470..544, Z≈1048..1094 -> lu∈[91..164], lv∈[-44..-1]）
  addBlueRoofWing(117.0, -6.5, 51.0, 12.2, 22.5, 3.6, 4, false);
  addBlueRoofWing(96.5, -24.0, 28.0, 11.2, 22.5, 3.4, 2, true);
  addBlueRoofWing(128.0, -36.5, 69.0, 11.0, 22.5, 3.6, 5, false);
  addBlueRoofWing(156.0, -23.0, 25.0, 11.4, 22.5, 3.4, 2, true);

  // 4) 东北块（b#7752 + b#7758，X≈467..529, Z≈996..1041 -> lu∈[89..151], lv∈[-94..-54]）
  addBlueRoofWing(120.0, -60.5, 60.0, 11.2, 23.0, 3.6, 4, false);
  addBlueRoofWing(95.0, -75.0, 25.0, 10.8, 23.0, 3.4, 2, true);
  addBlueRoofWing(118.0, -89.0, 56.0, 10.8, 23.0, 3.6, 4, false);

  // 5) 北侧驾鹤山脚背景两栋（b#7750 & b#7702）
  addBlueRoofWing(55.5, -112.5, 34.0, 11.8, 19.6, 3.2, 3, false);
  addBlueRoofWing(112.5, -112.5, 44.0, 12.0, 19.8, 3.2, 3, false);

  // -------------------------------------------------------------------------
  // B. 西南角标志性「鱼峰大润发 RT-MART」天蓝彩钢斜顶裙楼 + 鲜红双面大标（Shot 3 第一眼主角！）
  //    对应 b#7761 SW 突出裙房（lu ∈ [1..21], lv ∈ [-16..+1.5]）
  // -------------------------------------------------------------------------
  {
    const [rx, rz] = toWorld(10.6, -7.2);
    const yRt = sampleGroundY(mapCtx, rx, rz, 0.1);
    const yFoot = yRt - 2.4;
    const hAnnex = 7.2;

    // 1–2F 大润发入口裙楼实体（深灰金属框 + 宽阔通透玻璃门厅）
    pushRotBox(solid, geos, rx, (yFoot + yRt + hAnnex) * 0.5, rz, 19.6, hAnnex + 2.4, 16.5, rotY, WALL_CREAM);
    // 南面与西面通透玻璃入口橱窗
    pushRotBox(glass, geos, rx + vx * 8.15, yRt + 2.25, rz + vz * 8.15, 16.8, 4.1, 0.45, rotY, RETAIL_GLASS);
    pushRotBox(glass, geos, rx - ux * 9.72, yRt + 2.25, rz - uz * 9.72, 0.45, 4.1, 13.8, rotY, RETAIL_GLASS);

    // 标志性「浅天蓝彩钢单坡斜顶 + 白色檐边」（1:1 复刻 vr_zone_e_yufeng_rtmart_pingshan.png 左下蓝棚！）
    pushRotBox(roofs, geos, rx, yRt + hAnnex + 0.65, rz, 20.6, 0.55, 17.6, rotY, SKY_CANOPY, 0.08, 0);
    // 外挑遮雨入场门廊（overhang obstacle=false，玩家自由走入大润发门前！）
    pushRotBox(overhang, geos, rx + vx * 9.8, yRt + 4.85, rz + vz * 9.8, 20.4, 0.42, 3.4, rotY, SKY_CANOPY);
    pushRotBox(emissive, geos, rx + vx * 9.4, yRt + 4.58, rz + vz * 9.4, 18.0, 0.08, 0.24, rotY, WARM_LED);

    // 南立面（朝屏山大道）醒目鲜红白字「大润发 RT-MART」主门头
    const [sx, sz] = toWorld(10.6, 1.35);
    pushRotBox(solid, geos, sx, yRt + 5.75, sz, 19.4, 2.35, 0.65, rotY, RTMART_RED);
    pushSignQuad(signBuf, sx + vx * 0.39, yRt + 5.75, sz + vz * 0.39, vx, vz, 18.8, 2.15, YUFENG_SIGN_UV.rtMartHero);

    // 西立面（直面荣军路与 Shot 3 视角！）鲜红白字「大润发 RT-MART」超大招牌！
    const [wx2, wz2] = toWorld(0.65, -7.2);
    pushRotBox(solid, geos, wx2, yRt + 5.75, wz2, 0.65, 2.50, 15.8, rotY, RTMART_RED);
    pushSignQuad(signBuf, wx2 - ux * 0.39, yRt + 5.75, wz2 - uz * 0.39, -ux, -uz, 15.2, 2.25, YUFENG_SIGN_UV.rtMartHero);

    // 大润发蓝棚后方西白楼上部挂一幅蓝白「小桃源广场 · 鱼峰大润发」立面标识（西向面对 Shot 3！）
    const [tx, tz] = toWorld(1.5, -25.2);
    const yTower = sampleGroundY(mapCtx, tx, tz, 0.2);
    pushRotBox(solid, geos, tx, yTower + 14.5, tz, 0.50, 3.0, 12.6, rotY, COBALT_BLUE);
    pushSignQuad(signBuf, tx - ux * 0.32, yTower + 14.5, tz - uz * 0.32, -ux, -uz, 12.0, 2.7, YUFENG_SIGN_UV.xiaotaoyuan);
  }

  // -------------------------------------------------------------------------
  // C. 沿屏山大道 1–2F 繁华彩色商业底商连廊（恰货铺子/牙冠口腔/大润发入口 + 东翼美食商业街）
  // -------------------------------------------------------------------------
  const addStreetRetailStrip = (luStart, luEnd, lvFront, uvRect) => {
    const luMid = (luStart + luEnd) * 0.5;
    const len = luEnd - luStart;
    const [cx, cz] = toWorld(luMid, lvFront);
    const yL = sampleGroundY(mapCtx, toWorld(luStart, lvFront)[0], toWorld(luStart, lvFront)[1], 1.2);
    const yR = sampleGroundY(mapCtx, toWorld(luEnd, lvFront)[0], toWorld(luEnd, lvFront)[1], 2.0);
    const yMin = Math.min(yL, yR);
    const yMid = (yL + yR) * 0.5;
    // 1F 底商退台深色门框与玻璃橱窗（实体 obstacle=true）
    pushRotBox(solid, geos, cx - vx * 1.4, (yMin - 2.0 + yMid + 4.9) * 0.5, cz - vz * 1.4, len, yMid + 6.9 - yMin, 3.2, rotY, DARK_STEEL);
    pushRotBox(glass, geos, cx + vx * 0.15, yMid + 1.85, cz + vz * 0.15, len - 1.2, 3.3, 0.36, rotY, RETAIL_GLASS);
    // 1F 外挑现代铝板商铺雨棚（overhang obstacle=false）
    pushRotBox(overhang, geos, cx + vx * 1.35, yMid + 3.65, cz + vz * 1.35, len + 0.4, 0.28, 2.3, rotY, WALL_CREAM);
    pushRotBox(emissive, geos, cx + vx * 1.20, yMid + 3.48, cz + vz * 1.20, len - 1.0, 0.08, 0.20, rotY, WARM_LED);
    // 高清彩色商铺招牌条（严格共面于实体背框前 +0.08m，0 穿插！）
    pushRotBox(solid, geos, cx + vx * 0.35, yMid + 4.75, cz + vz * 0.35, len, 2.05, 0.52, rotY, DARK_STEEL);
    pushSignQuad(signBuf, cx + vx * 0.68, yMid + 4.75, cz + vz * 0.68, vx, vz, len - 0.6, 1.85, uvRect);
  };

  // 西翼底商（紧接大润发红门头以东：益丰大药房 / 蜜雪 / 恰货铺子 / 牙冠口腔 / 大润发入口）
  addStreetRetailStrip(21.2, 72.5, 0.2, YUFENG_SIGN_UV.rtRetailWest);
  // 东翼底商（跨中央商业巷东侧：小桃源美食 / 烘焙 / 眼镜城 / 桂林银行）
  addStreetRetailStrip(91.5, 143.5, 0.6, YUFENG_SIGN_UV.rtRetailEast);

  // -------------------------------------------------------------------------
  // D. 全地形贴合可步行浅灰花岗岩前场（电瓶车停放格 + 中央南北商业步巷，0 越界、0 浮空！）
  // -------------------------------------------------------------------------
  // 1) 主前场（沿屏山大道北侧，严避屏山大道 r#718 路缘与 park_016）
  const frontCorners = [
    toWorld(-2.5, -1.0),   // NW
    toWorld(166.0, -1.0),  // NE
    toWorld(166.0, 16.5),  // SE (贴近屏山大道北缘，严格留 >4.5m 安全距！)
    toWorld(-2.5, 16.5),   // SW
  ];
  const frontPlazaGeo = buildTerrainQuadSlab(mapCtx, frontCorners, 28, 4, 0.14, 2.6, (i, j) => {
    if (j === 2 && i % 2 === 0) return PLAZA_LINE; // 真实电瓶车/行人停放标线纹理
    return (i + j) % 2 === 0 ? PLAZA_TILE_A : PLAZA_TILE_B;
  });
  tempGeos.push(frontPlazaGeo);
  walkable.push({ geo: frontPlazaGeo });

  // 2) 中央南北商业步巷（介于西院 7749/7751 与东院 7753/7752 之间，lu∈[73..90], lv∈[-96..-1]）
  const alleyCorners = [
    toWorld(73.5, -96.0),
    toWorld(89.5, -96.0),
    toWorld(89.5, -1.0),
    toWorld(73.5, -1.0),
  ];
  const alleyPlazaGeo = buildTerrainQuadSlab(mapCtx, alleyCorners, 3, 14, 0.13, 2.6, (i, j) =>
    ((i + j) % 2 === 0 ? PLAZA_TILE_B : PLAZA_TILE_A)
  );
  tempGeos.push(alleyPlazaGeo);
  walkable.push({ geo: alleyPlazaGeo });

  // 前场防撞护桩（沿屏山大道一侧 lv = 14.5，跳过中央巷口 lu∈[74..89] 便于进出！）
  for (let lu = 2.0; lu <= 162.0; lu += 5.0) {
    if (lu >= 73.0 && lu <= 90.0) continue;
    if (lu >= 6.0 && lu <= 16.0) continue; // 留出大润发主入口宽步口
    const [bx, bz] = toWorld(lu, 14.8);
    const by = sampleGroundY(mapCtx, bx, bz, 1.0) + 0.14;
    pushCyl(thin, geos, bx, by, by + 0.72, bz, 0.13, BOLLARD_STEEL);
  }

  // 前场绿化树池（curbH=0.52m + 实心灌木核 obstacle=true + 内嵌 walkable 顶板防跳陷 + 有机日漫灌木团）与遮荫乔木
  const rtPlanters = [
    [34.0, 12.6], [64.0, 12.6], [104.0, 12.6], [136.0, 12.6], [156.0, 12.6],
  ];
  const rtGreens = [0x459241, 0x5db04e, 0x387d3a, 0x73bf59];
  const rtBlossoms = [0xeb8bb0, 0xf3aec7, 0xf7e7cb];
  for (let pi = 0; pi < rtPlanters.length; pi++) {
    const [lu, lv] = rtPlanters[pi];
    const [px, pz] = toWorld(lu, lv);
    const py = sampleGroundY(mapCtx, px, pz, 1.0) + 0.14;
    // 花岗岩树池壁 + 微挑压顶石缘 + 双阶实心绿篱芯（至 +1.26m > 跳跃顶点+0.24m，彻底杜绝起跳潜入！）+ 中轴竖隔板
    pushRotBox(solid, geos, px, py + 0.26, pz, 3.6, 0.52, 2.6, rotY, CURB_STONE);
    pushRotBox(solid, geos, px, py + 0.53, pz, 3.74, 0.06, 2.74, rotY, 0xd4d0c8);
    pushRotBox(solid, geos, px, py + 0.72, pz, 3.16, 0.46, 2.16, rotY, 0x337037);
    pushRotBox(solid, geos, px, py + 1.09, pz, 3.04, 0.34, 2.04, rotY, 0x3d803e);
    pushRotBox(solid, geos, px, py + 0.88, pz, 0.36, 0.76, 1.96, rotY, 0x2f6833);
    // 全幅内嵌可行走顶板（藏于叶团与绿篱核内，高处落上 100% 稳落，彻底消灭中空跳陷！）
    pushRotBox(walkable, geos, px, py + 0.92, pz, 3.22, 0.06, 2.22, rotY, 0x418641);
    // 丰盈圆润丝绒日漫灌木云团（四角+四边+中心全包裹内部绿篱硬棱，零直角方盒外露！）
    const cornerOffs = [
      [-1.08, -0.66], [1.08, -0.66], [-1.08, 0.66], [1.08, 0.66],
      [0.0, -0.72], [0.0, 0.72], [-1.18, 0.0], [1.18, 0.0],
    ];
    for (let m = 0; m < cornerOffs.length; m++) {
      const [ou, ov] = cornerOffs[m];
      const sx = px + ux * ou + vx * ov;
      const sz = pz + uz * ou + vz * ov;
      pushSphere(foliage, geos, sx, py + 0.96 + (m % 2) * 0.10, sz, 1.02 + (m % 3) * 0.06, 0.62 + (m % 2) * 0.06, 0.94 + (m % 2) * 0.06, rtGreens[(m + pi) % rtGreens.length]);
    }
    pushSphere(foliage, geos, px - ux * 0.45, py + 1.18, pz - uz * 0.45, 0.96, 0.58, 0.88, rtGreens[(pi + 1) % rtGreens.length]);
    pushSphere(foliage, geos, px + ux * 0.45, py + 1.20, pz + uz * 0.45, 0.94, 0.58, 0.88, rtGreens[(pi + 2) % rtGreens.length]);
    pushSphere(foliage, geos, px + ux * 0.72 + vx * 0.25, py + 1.50, pz + uz * 0.72 + vz * 0.25, 0.28, 0.20, 0.28, rtBlossoms[pi % rtBlossoms.length]);
    treeSpots.push({ x: px, y: py + 0.42, z: pz, scale: 0.94, rot: lu * 0.17 });
  }
  // 院内点景常绿乔木（间距 >= 12m，0 重叠！）
  for (const [lu, lv, sc] of [
    [28.0, -18.5, 0.96], [42.0, -72.0, 1.02], [116.0, -21.0, 0.98], [122.0, -73.0, 1.04],
  ]) {
    const [tx, tz] = toWorld(lu, lv);
    const ty = sampleGroundY(mapCtx, tx, tz, 1.8);
    treeSpots.push({ x: tx, y: ty + 0.15, z: tz, scale: sc, rot: (lu + lv) * 0.11 });
  }
}

// ---------------------------------------------------------------------------
// 5. Hub 2: 南方花鸟市场（荣军路 158 号，1:1 复刻重檐牌坊 + 三层六角飞檐亭 + 奇石立石 + 天蓝温室！）
// ---------------------------------------------------------------------------

function buildSouthernFlowerBirdMarket(mapCtx, geos, buckets, signBuf, treeSpots, tempGeos) {
  const solid = buckets.solidWalls;
  const roofs = buckets.solidRoofs;
  const overhang = buckets.overhangs;
  const foliage = buckets.foliage;
  const glass = buckets.glass;
  const walkable = buckets.walkable;
  const thin = buckets.thinBarriers;
  const emissive = buckets.emissive;

  // 实景 1:1 色彩体系（取色自 vr_zone_e_huaniao_market_rongjun.png）
  const WOOD_DARK       = 0x462d20; // 牌坊与三层六角亭深棕红木构
  const WOOD_BEAM       = 0x5c3926; // 斗拱/额枋暖栗木
  const TILE_GREY       = 0x454d56; // 传统小青瓦深灰屋面
  const TILE_RIDGE      = 0xcad0d6; // 白灰屋脊压条与翘角饰线
  const STONE_WHITE     = 0xdcdad4; // 白石柱础/栏板
  const BRICK_RED_A     = 0xc46b5c; // 标志性荣军路门前红砖人行道！
  const BRICK_RED_B     = 0xb45d4f;
  const COURT_GREY_A    = 0xc6c8cc; // 市场内院灰砖地面
  const COURT_GREY_B    = 0xb8bcc2;
  const HALL_WHITE      = 0xf1f3f6; // 内院综合楼纯白立面
  const HALL_CRIMSON    = 0xa82428; // 内院综合楼标志性朱红立柱与装裱招牌
  const SHED_BLUE       = 0x1474cc; // 标志性鲜亮钴/天蓝彩钢花卉温室棚！
  const SHED_SKY        = 0x2a94de; // 装裱店天蓝遮阳篷 & 次棚
  const KARST_STONE     = 0xb69558; // 门前标志性褐黄柳州奇石立石！
  const GLASS_DARK      = 0x264856;
  const LANTERN_RED     = 0xe62420; // 牌坊三盏大红灯笼
  const GOLD_FINIAL     = 0xdca840; // 六角亭顶铜金宝刹
  const HEDGE_GREEN     = 0x387834;
  const WARM_LED        = 0xffd278;

  const baseY = sampleGroundY(mapCtx, 795.0, 1845.0, -2.2);
  const yFloor = baseY + 0.14;
  const yFoot = baseY - 1.6;

  // 沿荣军路 r#81 ((708.1, 1802.1) -> (809.1, 1933.7)) 精确建立市场本地坐标系！
  //   tDir (SE沿路): (+0.609, +0.793)
  //   outN (SW朝荣军路正面): (-0.793, +0.609)
  //   inN  (NE深入市场内院): (+0.793, -0.609)
  const tx = 0.609, tz = 0.793;
  const outX = -0.793, outZ = 0.609;
  const inX = 0.793, inZ = -0.609;
  // pushRotBox 本地 +Z 对齐 outN=(-0.793, +0.609) 时，rotY = atan2(outX, outZ) = -0.9158 rad！
  // 校验：rotY = -0.9158 时，本地 +X 向量为 (cos(rotY), -sin(rotY)) = (+0.609, +0.793) = tDir (SE)！
  const gateYaw = Math.atan2(outX, outZ);

  // 大门锚点：位于 r#81 中线 t=0.56 (764.7, 1875.8) 东北偏移 +14.8m -> (776.4, 1866.8)（距机动车道边 9.5m！）
  const GX = 776.4;
  const GZ = 1866.8;
  // 本地坐标 (s沿SE荣军路, d沿NE入场深度) -> 世界 XZ
  const mPt = (s, d) => [GX + tx * s + inX * d, GZ + tz * s + inZ * d];

  // -------------------------------------------------------------------------
  // A. 标志性「重檐灰瓦中式牌坊大门」（南方花鸟市场主入口，宽 6.4m × 高 4.3m 完全可自由通行！）
  // -------------------------------------------------------------------------
  {
    const [cx, cz] = mPt(0, 0);
    const spanHalf = 3.55; // 左右主立柱间距 7.1m，柱净距 6.5m，宽敞过人过车！

    // 1) 4 根实体石墩 + 深栗木牌坊立柱（主柱 ±3.55m，侧副柱 ±5.15m，全部 obstacle=true！）
    for (const sOff of [-5.15, -spanHalf, spanHalf, 5.15]) {
      const isMain = Math.abs(sOff) < 4.0;
      const [px, pz] = mPt(sOff, 0);
      const colH = isMain ? 5.9 : 4.6;
      const colW = isMain ? 0.56 : 0.44;
      // 雕刻白石抱鼓柱础（curbH=0.82m）
      pushRotBox(solid, geos, px, (yFoot + yFloor + 0.82) * 0.5, pz, colW + 0.36, 0.82 + (yFloor - yFoot), colW + 0.52, gateYaw, STONE_WHITE);
      // 实心深栗红木方柱
      pushRotBox(solid, geos, px, yFloor + 0.82 + (colH - 0.82) * 0.5, pz, colW, colH - 0.82, colW, gateYaw, WOOD_DARK);
    }

    // 2) 牌坊上层横梁、斗拱与重檐灰瓦屋顶（全部在 y >= 4.25m 高空，放入 overhang obstacle=false，0 撞头！）
    //    主横额枋
    pushRotBox(overhang, geos, cx, yFloor + 4.55, cz, 10.9, 0.72, 0.72, gateYaw, WOOD_BEAM);
    //    中央匾额背板 + 双面（西南朝路 & 东北朝内院）高清「南方花鸟市场」红金书法大匾（严控于下檐 y=5.25 以下，0 遮挡！）
    pushRotBox(overhang, geos, cx, yFloor + 4.58, cz, 6.6, 1.16, 1.08, gateYaw, WOOD_DARK);
    pushSignQuad(signBuf, cx + outX * 0.60, yFloor + 4.58, cz + outZ * 0.60, outX, outZ, 6.3, 1.04, YUFENG_SIGN_UV.huaniaoArch);
    pushSignQuad(signBuf, cx + inX * 0.60, yFloor + 4.58, cz + inZ * 0.60, inX, inZ, 6.3, 1.04, YUFENG_SIGN_UV.huaniaoArch);

    //    下层灰瓦宽飞檐（全跨 11.8m，底缘抬至 yFloor + 5.25 完整露出「南方花鸟市场」大匾！）
    pushGable(overhang, geos, cx, yFloor + 5.25, cz, 11.8, 1.08, 2.6, gateYaw, TILE_GREY);
    pushRotBox(overhang, geos, cx, yFloor + 6.35, cz, 11.9, 0.16, 0.28, gateYaw, TILE_RIDGE);
    //    中段抬升明楼颈部 + 上层重檐灰瓦飞檐（宽 6.6m，经典牌坊三楼重檐剪影！）
    pushRotBox(overhang, geos, cx, yFloor + 6.52, cz, 5.4, 0.65, 1.15, gateYaw, WOOD_BEAM);
    pushGable(overhang, geos, cx, yFloor + 6.82, cz, 6.6, 1.28, 2.35, gateYaw, TILE_GREY);
    pushRotBox(overhang, geos, cx, yFloor + 8.12, cz, 6.8, 0.18, 0.30, gateYaw, TILE_RIDGE);
    //    两翼翘角脊兽点缀
    for (const sEnd of [-3.35, 3.35]) {
      const [ex, ez] = mPt(sEnd, 0);
      pushSphere(overhang, geos, ex, yFloor + 8.22, ez, 0.20, 0.24, 0.20, TILE_RIDGE);
    }

    // 3) 门洞正中下方 3 盏标志性大红灯笼（1:1 复刻 vr_zone_e_huaniao_market_rongjun.png，0 动态光源！）
    for (const sLan of [-1.7, 0, 1.7]) {
      const [lx, lz] = mPt(sLan, 0);
      pushCyl(overhang, geos, lx, yFloor + 3.92, yFloor + 4.22, lz, 0.04, GOLD_FINIAL);
      pushSphere(emissive, geos, lx, yFloor + 3.68, lz, 0.32, 0.28, 0.32, LANTERN_RED);
      pushCyl(overhang, geos, lx, yFloor + 3.22, yFloor + 3.42, lz, 0.06, GOLD_FINIAL);
    }
  }

  // -------------------------------------------------------------------------
  // B. 牌坊北侧（左翼）标志性「三层深木色六角飞檐亭」+ 白石花窗矮墙（1:1 复刻照片中左！）
  //    中心位于 mPt(-11.2, 4.6) -> 紧挨红砖步道与大门左侧！
  // -------------------------------------------------------------------------
  {
    const [px, pz] = mPt(-11.2, 4.6);

    // 1) 六角白石底座台基（curbH=0.72m，实心 obstacle=true）
    solid.push({
      geo: geos.unitHex,
      pos: [px, (yFoot + yFloor + 0.72) * 0.5, pz],
      rot: [0, gateYaw, 0, 'YXZ'],
      scale: [4.6, 0.72 + (yFloor - yFoot), 4.6],
      color: STONE_WHITE,
    });
    // 2) 一层深红木六角亭身 + 6 根角柱（y=0.72..4.15m，实心 obstacle=true）
    solid.push({
      geo: geos.unitHex,
      pos: [px, yFloor + 2.40, pz],
      rot: [0, gateYaw, 0, 'YXZ'],
      scale: [3.65, 3.40, 3.65],
      color: WOOD_DARK,
    });
    //    一层外围 6 根朱棕木檐柱
    for (let k = 0; k < 6; k++) {
      const ang = gateYaw + (k / 6) * Math.PI * 2;
      pushCyl(solid, geos, px + Math.cos(ang) * 4.15, yFloor + 0.70, yFloor + 4.05, pz + Math.sin(ang) * 4.15, 0.16, WOOD_BEAM);
    }
    // 3) 一层反翘灰瓦六角大飞檐（overhang obstacle=false）
    overhang.push({
      geo: geos.unitHexRoof,
      pos: [px, yFloor + 3.88, pz],
      rot: [0, gateYaw, 0, 'YXZ'],
      scale: [5.55, 1.55, 5.55],
      color: TILE_GREY,
    });
    // 4) 二层收分六角木亭身（y=5.15..7.95m）+ 二层六角飞檐
    solid.push({
      geo: geos.unitHex,
      pos: [px, yFloor + 6.50, pz],
      rot: [0, gateYaw, 0, 'YXZ'],
      scale: [2.75, 2.75, 2.75],
      color: WOOD_DARK,
    });
    overhang.push({
      geo: geos.unitHexRoof,
      pos: [px, yFloor + 7.65, pz],
      rot: [0, gateYaw, 0, 'YXZ'],
      scale: [4.35, 1.45, 4.35],
      color: TILE_GREY,
    });
    // 5) 三层收分六角亭顶身（y=8.85..11.05m）+ 陡峭攒尖六角顶 + 铜金宝顶（总高 13.8m！）
    solid.push({
      geo: geos.unitHex,
      pos: [px, yFloor + 9.95, pz],
      rot: [0, gateYaw, 0, 'YXZ'],
      scale: [1.85, 2.25, 1.85],
      color: WOOD_BEAM,
    });
    overhang.push({
      geo: geos.unitHexRoof,
      pos: [px, yFloor + 10.85, pz],
      rot: [0, gateYaw, 0, 'YXZ'],
      scale: [3.20, 2.05, 3.20],
      color: TILE_GREY,
    });
    pushCyl(overhang, geos, px, yFloor + 12.80, yFloor + 13.75, pz, 0.18, GOLD_FINIAL);
    pushSphere(emissive, geos, px, yFloor + 13.60, pz, 0.26, 0.30, 0.26, GOLD_FINIAL);

    // 亭前临红砖步道传统白石雕花矮围墙（obstacle=true, isThinBarrier=true！）
    const [wx, wz] = mPt(-12.2, -0.35);
    pushRotBox(thin, geos, wx, yFloor + 0.62, wz, 12.8, 1.24, 0.34, gateYaw, STONE_WHITE);
    pushRotBox(thin, geos, wx, yFloor + 1.32, wz, 13.0, 0.20, 0.54, gateYaw, TILE_GREY);
  }

  // -------------------------------------------------------------------------
  // C. 牌坊南侧（右翼）白墙红招「装裱 · 奇石盆景」铺 + 天蓝雨棚 + 2.9m 奇石立石（1:1 复刻照片中右！）
  // -------------------------------------------------------------------------
  {
    const [sx, sz] = mPt(10.6, 4.2);
    // 2F 白墙实体铺面（10.4 × 8.2m, h=7.2m）
    pushRotBox(solid, geos, sx, (yFoot + yFloor + 7.2) * 0.5, sz, 10.4, 7.2 + (yFloor - yFoot), 8.2, gateYaw, HALL_WHITE);
    pushGable(roofs, geos, sx, yFloor + 7.15, sz, 10.8, 1.55, 8.6, gateYaw, TILE_GREY);
    // 1F 玻璃橱窗 + 2F 住宅小窗
    pushRotBox(glass, geos, sx + outX * 4.05, yFloor + 1.7, sz + outZ * 4.05, 8.6, 3.0, 0.30, gateYaw, GLASS_DARK);
    pushRotBox(glass, geos, sx + outX * 4.05, yFloor + 5.5, sz + outZ * 4.05, 6.2, 1.4, 0.28, gateYaw, GLASS_DARK);
    // 标志性「红底金字 装裱·奇石盆景」门头 + 亮天蓝倾斜条纹雨棚（overhang obstacle=false！）
    pushRotBox(solid, geos, sx + outX * 4.25, yFloor + 3.95, sz + outZ * 4.25, 9.6, 1.35, 0.42, gateYaw, HALL_CRIMSON);
    pushSignQuad(signBuf, sx + outX * 4.52, yFloor + 3.95, sz + outZ * 4.52, outX, outZ, 9.2, 1.22, YUFENG_SIGN_UV.zhuangbiao);
    pushRotBox(overhang, geos, sx + outX * 5.35, yFloor + 3.05, sz + outZ * 5.35, 9.6, 0.22, 2.35, gateYaw, SHED_SKY, 0.22, 0);

    // 标志性 2.9m 高褐黄「柳州奇石立石」（矗立在装裱铺西南转角前坪！实体 obstacle=true）
    const [kx, kz] = mPt(14.5, -0.4);
    pushRotBox(solid, geos, kx, (yFoot + yFloor + 0.48) * 0.5, kz, 1.9, 0.48 + (yFloor - yFoot), 1.4, gateYaw, STONE_WHITE);
    solid.push({
      geo: geos.rockGeo,
      pos: [kx, yFloor + 0.46, kz],
      rot: [0, gateYaw + 0.25, 0, 'YXZ'],
      scale: [1.55, 1.85, 1.35],
      color: KARST_STONE,
    });
  }

  // -------------------------------------------------------------------------
  // D. 市场核心三大内院建筑群（精准对齐 geometry.json b#11998/12105、b#8378、b#12001！）
  // -------------------------------------------------------------------------

  // 1) 正对大门内院白红撞色 3F「南方花鸟奇石城 · 精品馆」（覆盖 b#11998 + b#12105，cx=822, cz=1822）
  {
    const cx = 822.0, cz = 1822.0;
    const wHall = 45.0, dHall = 23.0, hHall = 12.2;
    // 洁白 3F 主体框架
    pushRotBox(solid, geos, cx, (yFoot + yFloor + hHall) * 0.5, cz, wHall, hHall + (yFloor - yFoot), dHall, gateYaw, HALL_WHITE);
    // 标志性深朱红竖向立柱壁龛（1:1 复刻照片牌坊正后方白红撞色商业楼！）
    for (let u = -17.0; u <= 17.0; u += 8.5) {
      const px = cx + tx * u + outX * (dHall * 0.5 + 0.12);
      const pz = cz + tz * u + outZ * (dHall * 0.5 + 0.12);
      pushRotBox(solid, geos, px, yFloor + 7.2, pz, 2.2, 8.2, 0.55, gateYaw, HALL_CRIMSON);
    }
    // 1–3F 玻璃通廊窗带
    pushRotBox(glass, geos, cx + outX * (dHall * 0.49), yFloor + 2.2, cz + outZ * (dHall * 0.49), wHall - 3.0, 3.6, 0.35, gateYaw, GLASS_DARK);
    pushRotBox(glass, geos, cx + outX * (dHall * 0.49), yFloor + 7.4, cz + outZ * (dHall * 0.49), wHall - 4.0, 5.2, 0.30, gateYaw, GLASS_DARK);
    // 屋顶檐口红饰带 + 浅蓝钢顶
    pushRotBox(solid, geos, cx, yFloor + hHall + 0.35, cz, wHall + 0.6, 0.72, dHall + 0.6, gateYaw, HALL_WHITE);
    pushGable(roofs, geos, cx, yFloor + hHall + 0.68, cz, wHall - 2.0, 2.0, dHall - 2.0, gateYaw, SHED_BLUE);
    // 正对牌坊入口醒目白底朱红「南方花鸟奇石城 · 精品馆」匾额
    pushRotBox(solid, geos, cx + outX * (dHall * 0.5 + 0.25), yFloor + 10.6, cz + outZ * (dHall * 0.5 + 0.25), 22.0, 2.5, 0.55, gateYaw, HALL_WHITE);
    pushSignQuad(signBuf, cx + outX * (dHall * 0.5 + 0.60), yFloor + 10.6, cz + outZ * (dHall * 0.5 + 0.60), outX, outZ, 21.2, 2.3, YUFENG_SIGN_UV.huaniaoHall);

    // 内院中心小型朱红抽象雕塑花坛（curbH=0.52m + 实心核至+1.26m + 全幅可行走顶板防跳陷 + 有机环绕灌木与花簇！）
    const [fx, fz] = mPt(-1.5, 22.5);
    pushCyl(solid, geos, fx, yFloor, yFloor + 0.52, fz, 2.6, STONE_WHITE);
    pushCyl(solid, geos, fx, yFloor + 0.50, yFloor + 0.56, fz, 2.68, 0xe4e0d8);
    pushCyl(solid, geos, fx, yFloor + 0.48, yFloor + 0.96, fz, 2.34, 0x337037);
    pushCyl(solid, geos, fx, yFloor + 0.92, yFloor + 1.26, fz, 2.24, 0x3b7d3c);
    pushCyl(walkable, geos, fx, yFloor + 0.88, yFloor + 0.94, fz, 2.38, 0x418641);
    const ringGreens = [0x479443, 0x5eb14e, 0x3b7f3e, 0x74c15b];
    const ringFlowers = [0xeb8bb0, 0xf6e6c8, 0xf2a8c2];
    for (let m = 0; m < 10; m++) {
      const a = (m / 10) * Math.PI * 2;
      const mx = fx + Math.cos(a) * 1.55;
      const mz = fz + Math.sin(a) * 1.55;
      pushSphere(foliage, geos, mx, yFloor + 1.06 + (m % 2) * 0.08, mz, 1.02, 0.62, 1.02, ringGreens[m % ringGreens.length]);
      if (m % 2 === 0) {
        pushSphere(foliage, geos, fx + Math.cos(a + 0.25) * 1.62, yFloor + 1.50, fz + Math.sin(a + 0.25) * 1.62, 0.28, 0.20, 0.28, ringFlowers[m % ringFlowers.length]);
      }
    }
    pushRotBox(solid, geos, fx, yFloor + 2.15, fz, 0.65, 2.6, 0.65, gateYaw + 0.4, HALL_CRIMSON, 0, 0.14);
    pushRotBox(solid, geos, fx, yFloor + 2.55, fz, 2.2, 0.55, 0.55, gateYaw - 0.3, HALL_CRIMSON, 0, -0.18);
  }

  // 2) 西北巨型鲜亮天蓝彩钢花卉温室棚（精确贴合 b#8378 8 点轮廓！紧靠三层六角亭北后方！）
  {
    const shedRing8378 = [
      [724.5, 1771.8], [741.3, 1761.5], [748.9, 1770.8], [795.8, 1733.8],
      [813.8, 1752.8], [764.1, 1803.5], [738.4, 1774.8], [727.5, 1779.2],
    ];
    const base8378 = makeExtrudedPolygonGeo(shedRing8378, yFoot, yFloor + 6.4);
    tempGeos.push(base8378);
    solid.push({ geo: base8378, color: HALL_WHITE });

    const roofCap8378 = makeExtrudedPolygonGeo(shedRing8378, yFloor + 6.3, yFloor + 7.2);
    tempGeos.push(roofCap8378);
    roofs.push({ geo: roofCap8378, color: SHED_BLUE });

    // 主翼 2 连跨高脊钴蓝彩钢双坡大棚（严格平行于 b#8378 NE-SW 长轴 +0.668 rad，0 越界！）
    const ridgeYaw = Math.atan2(1770.8 - 1733.8, 795.8 - 748.9); // +0.668 rad -> 本地+X对齐(+0.785,-0.620)!
    pushGable(roofs, geos, 779.5, yFloor + 7.1, 1764.0, 50.0, 2.7, 13.5, ridgeYaw, SHED_BLUE);
    pushGable(roofs, geos, 767.0, yFloor + 7.1, 1777.0, 38.0, 2.4, 11.5, ridgeYaw, SHED_SKY);
    // 面向荣军路与前院的「鲜花绿植 · 观赏鱼水族区」蓝色大标（严格共面贴合 b#8378 西南墙段 [764.1,1803.5]->[738.4,1774.8]，0 穿墙截断！）
    const swAx = 738.4, swAz = 1774.8, swBx = 764.1, swBz = 1803.5;
    const swLen = Math.hypot(swBx - swAx, swBz - swAz);
    const swNx = -(swBz - swAz) / swLen; // -0.745（严格朝西南！）
    const swNz = (swBx - swAx) / swLen;  // +0.667
    const swYaw = Math.atan2(swNx, swNz);
    const swMx = (swAx + swBx) * 0.5;
    const swMz = (swAz + swBz) * 0.5;
    pushRotBox(solid, geos, swMx + swNx * 0.22, yFloor + 4.9, swMz + swNz * 0.22, 16.4, 2.25, 0.55, swYaw, SHED_BLUE);
    pushSignQuad(signBuf, swMx + swNx * 0.56, yFloor + 4.9, swMz + swNz * 0.56, swNx, swNz, 15.8, 2.05, YUFENG_SIGN_UV.flowerShed);
  }

  // 3) 东南临银桐路天蓝花卉宠物流通大棚（精确贴合 b#12001，严格避开 b#12187 24m 塔楼与银桐路！）
  {
    const shedRing12001 = [
      [842.0, 1859.8], [854.6, 1882.8], [893.8, 1858.0], [889.5, 1849.4],
      [905.5, 1840.2], [904.4, 1838.2], [886.5, 1847.2], [880.0, 1836.0],
    ];
    const base12001 = makeExtrudedPolygonGeo(shedRing12001, yFoot, yFloor + 6.6);
    tempGeos.push(base12001);
    solid.push({ geo: base12001, color: HALL_WHITE });

    const roof12001 = makeExtrudedPolygonGeo(shedRing12001, yFloor + 6.5, yFloor + 7.3);
    tempGeos.push(roof12001);
    roofs.push({ geo: roof12001, color: SHED_BLUE });

    // 沿银桐路方向双坡天蓝彩钢顶（角度严格平行 (854.6,1882.8)->(893.8,1858.0)）
    const ytYaw = Math.atan2(1882.8 - 1858.0, 893.8 - 854.6); // +0.564 rad
    pushGable(roofs, geos, 868.0, yFloor + 7.2, 1861.5, 40.0, 2.5, 16.5, ytYaw, SHED_BLUE);
    // 临银桐路东南立面招牌（紧贴外墙，严格位于排斥区内！）
    const ytNx = Math.sin(ytYaw), ytNz = Math.cos(ytYaw);
    pushRotBox(solid, geos, 874.2 + ytNx * 0.25, yFloor + 5.1, 1870.4 + ytNz * 0.25, 18.0, 2.2, 0.55, ytYaw, SHED_BLUE);
    pushSignQuad(signBuf, 874.2 + ytNx * 0.58, yFloor + 5.1, 1870.4 + ytNz * 0.58, ytNx, ytNz, 17.2, 2.0, YUFENG_SIGN_UV.flowerShed);
  }

  // -------------------------------------------------------------------------
  // E. 标志性门前红砖人行步道 + 开阔灰砖市场步行内院（walkable=true, obstacle=false！）
  //    严控在 YUFENG_HUANIAO_EXCLUSION 内，0 越界、0 重叠！
  // -------------------------------------------------------------------------
  // 1) 门前红砖人行前场（严格位于牌坊外侧，d ∈ [-6.5..+1.5], s ∈ [-24..+26]）
  const redBrickCorners = [
    mPt(-22.0, 1.5),
    mPt(24.0, 1.5),
    mPt(24.0, -5.8),
    mPt(-22.0, -5.8),
  ];
  const redBrickGeo = buildTerrainQuadSlab(mapCtx, redBrickCorners, 14, 3, 0.14, 1.4, (i, j) =>
    ((i + j) % 2 === 0 ? BRICK_RED_A : BRICK_RED_B)
  );
  tempGeos.push(redBrickGeo);
  walkable.push({ geo: redBrickGeo });

  // 2) 牌坊后宽阔灰砖市场内院（无缝衔接红砖前场 d=1.5 -> d=40.0，贯通三大花鸟馆！）
  const courtCorners = [
    mPt(-24.0, 41.0),
    mPt(28.0, 41.0),
    mPt(28.0, 1.5),
    mPt(-24.0, 1.5),
  ];
  const courtGeo = buildTerrainQuadSlab(mapCtx, courtCorners, 12, 10, 0.13, 1.4, (i, j) =>
    ((i + j) % 2 === 0 ? COURT_GREY_A : COURT_GREY_B)
  );
  tempGeos.push(courtGeo);
  walkable.push({ geo: courtGeo });

  // 市场内院两侧盆景花池（curbH=0.52m + 实心核 + 全幅可行走顶板防跳陷 + 有机雕塑日漫灌木与花簇！）与门前防撞桩
  const courtGreens = [0x459241, 0x5eb14e, 0x3a7e3c, 0x73bf59];
  const courtFlowers = [0xeb8bb0, 0xf2a8c2, 0xf7e7cb];
  const courtPlanters = [[-12.0, 22.0], [16.0, 20.0], [22.0, 32.0]];
  for (let pi = 0; pi < courtPlanters.length; pi++) {
    const [s, d] = courtPlanters[pi];
    const [px, pz] = mPt(s, d);
    pushRotBox(solid, geos, px, yFloor + 0.26, pz, 4.4, 0.52, 2.8, gateYaw, STONE_WHITE);
    pushRotBox(solid, geos, px, yFloor + 0.53, pz, 4.54, 0.06, 2.94, gateYaw, 0xe4e0d8);
    pushRotBox(solid, geos, px, yFloor + 0.72, pz, 3.92, 0.46, 2.32, gateYaw, 0x337037);
    pushRotBox(solid, geos, px, yFloor + 1.09, pz, 3.82, 0.34, 2.22, gateYaw, 0x3b7d3c);
    pushRotBox(solid, geos, px, yFloor + 0.88, pz, 0.36, 0.76, 2.15, gateYaw, 0x2f6833);
    pushRotBox(walkable, geos, px, yFloor + 0.92, pz, 3.96, 0.06, 2.36, gateYaw, 0x418641);
    const cOffs = [
      [-1.42, -0.76], [1.42, -0.76], [-1.42, 0.76], [1.42, 0.76],
      [0.0, -0.82], [0.0, 0.82], [-1.52, 0.0], [1.52, 0.0],
    ];
    for (let m = 0; m < cOffs.length; m++) {
      const [os, od] = cOffs[m];
      const sx = px + tx * os + inX * od;
      const sz = pz + tz * os + inZ * od;
      pushSphere(foliage, geos, sx, yFloor + 0.98 + (m % 2) * 0.10, sz, 1.08, 0.64, 0.96, courtGreens[(m + pi) % courtGreens.length]);
      if (m % 3 === 1) {
        pushSphere(foliage, geos, sx + tx * 0.20, yFloor + 1.50, sz + tz * 0.20, 0.28, 0.20, 0.28, courtFlowers[(m + pi) % courtFlowers.length]);
      }
    }
    pushSphere(foliage, geos, px, yFloor + 1.18, pz, 1.12, 0.62, 0.96, courtGreens[(pi + 1) % courtGreens.length]);
  }
  // 门前红砖侧沿防撞桩（避开中央 7.5m 牌坊车行/步行入口）
  for (const sB of [-20, -16, -12, -8, 8, 12, 18, 22]) {
    const [bx, bz] = mPt(sB, -4.8);
    pushCyl(thin, geos, bx, yFloor, yFloor + 0.70, bz, 0.13, STONE_WHITE);
  }
  // 庭院复古景观灯柱（0 动态光源）
  for (const [sL, dL] of [[-7.2, 10.0], [7.2, 10.0], [-7.2, 28.0], [7.2, 28.0]]) {
    const [lx, lz] = mPt(sL, dL);
    pushCyl(solid, geos, lx, yFloor, yFloor + 4.2, lz, 0.10, WOOD_DARK);
    pushSphere(emissive, geos, lx, yFloor + 4.35, lz, 0.22, 0.24, 0.22, WARM_LED);
  }

  // 市场门前与内院浓荫古榕/香樟乔木（1:1 复刻照片中牌坊两侧大榕树冠，间距 >= 8.5m，0 重叠！）
  const marketTrees = [
    [-20.5, 4.0, 1.15], // 六角亭北侧大榕树
    [19.5, 2.5, 1.18],  // 装裱店南侧标志性参天大榕树（照片右侧！）
    [22.5, 14.0, 1.08], // 东侧荫树
    [-15.0, 30.0, 1.05], // 内院西北大树
    [18.0, 30.0, 1.04], // 内院东南大树
  ];
  for (const [sT, dT, sc] of marketTrees) {
    const [tx2, tz2] = mPt(sT, dT);
    treeSpots.push({ x: tx2, y: yFloor + 0.16, z: tz2, scale: sc, rot: (sT + dT) * 0.21 });
  }
}

function buildInstancedTrees(treeSpots, _geos, _mats, materialLib = null) {
  const count = treeSpots.length;
  const bundle = getRealisticTreeBundle(materialLib);
  const trunks = new THREE.InstancedMesh(bundle.geometries.treeTrunkGeo, bundle.materials.treeTrunkMat, count);
  trunks.name = 'YufengMarkets_TreeTrunks';
  trunks.castShadow = true;
  trunks.receiveShadow = true;
  trunks.userData.obstacle = true;
  trunks.userData.walkable = false;
  trunks.userData.skipAnimeOutline = true;

  const canopies = new THREE.InstancedMesh(bundle.geometries.treeCamphorCrownGeo, bundle.materials.treeCamphorCrownMat, count);
  canopies.name = 'YufengMarkets_TreeCanopies';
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
// 6. 主入口导出：createYufengMarketsHub(mapCtx, materialLib)
// ---------------------------------------------------------------------------

export function createYufengMarketsHub(mapCtx, materialLib = null) {
  const root = new THREE.Group();
  root.name = 'YufengMarketsHub';

  const geos = getSharedGeos();
  const mats = getYufengMaterials();

  const buckets = {
    solidWalls: [],
    solidRoofs: [],
    overhangs: [],
    foliage: [],
    glass: [],
    walkable: [],
    thinBarriers: [],
    emissive: [],
  };
  const signBuf = { pos: [], uv: [] };
  const treeSpots = [];
  const tempGeos = [];

  buildYufengRTMartXiaotaoyuan(mapCtx, geos, buckets, signBuf, treeSpots, tempGeos);
  buildSouthernFlowerBirdMarket(mapCtx, geos, buckets, signBuf, treeSpots, tempGeos);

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
  addMerged(buckets.solidWalls,   mats.solidMat,    'YufengMarkets_SolidWalls',     { castShadow: true,  obstacle: true,  walkable: false });
  addMerged(buckets.solidRoofs,   mats.roofMat,     'YufengMarkets_SolidRoofs',     { castShadow: true,  obstacle: true,  walkable: false });
  addMerged(buckets.overhangs,    mats.roofMat,     'YufengMarkets_Overhangs',      { castShadow: false, obstacle: false, walkable: false });
  addMerged(buckets.foliage,      mats.crownMat,    'YufengMarkets_Foliage',        { castShadow: true,  obstacle: false, walkable: false, skipOutline: true });
  addMerged(buckets.glass,        mats.glassMat,    'YufengMarkets_CurtainGlass',   { castShadow: false, obstacle: true,  walkable: false });
  addMerged(buckets.walkable,     mats.walkableMat, 'YufengMarkets_WalkablePlazas', { castShadow: false, obstacle: false, walkable: true });
  addMerged(buckets.thinBarriers, mats.solidMat,    'YufengMarkets_ThinBarriers',   { castShadow: false, obstacle: true,  isThinBarrier: true, walkable: false });
  addMerged(buckets.emissive,     mats.emissiveMat, 'YufengMarkets_Emissive',       { castShadow: false, obstacle: false, walkable: false, skipOutline: true });

  // 8) 高清 2048×1024 双商圈招牌图集
  let signMesh = null;
  if (signBuf.pos.length >= 9) {
    const signGeo = new THREE.BufferGeometry();
    signGeo.setAttribute('position', new THREE.Float32BufferAttribute(signBuf.pos, 3));
    signGeo.setAttribute('uv', new THREE.Float32BufferAttribute(signBuf.uv, 2));
    signGeo.computeVertexNormals();
    signMesh = new THREE.Mesh(signGeo, mats.signMat);
    signMesh.name = 'YufengMarkets_SignageAtlas';
    signMesh.castShadow = false;
    signMesh.receiveShadow = true;
    signMesh.userData.walkable = false;
    signMesh.userData.obstacle = false;
    signMesh.userData.skipAnimeOutline = true;
    signMesh.userData.noOutline = true;
    root.add(signMesh);
  }

  // 9–10) 实例化乔木（总计仅 10 个可见 Mesh <= 14！）
  if (treeSpots.length > 0) {
    const { trunks, canopies } = buildInstancedTrees(treeSpots, geos, mats, materialLib);
    root.add(trunks);
    root.add(canopies);
  }

  // 释放临时非共享几何
  for (const g of tempGeos) {
    if (g && typeof g.dispose === 'function') g.dispose();
  }

  // 昼夜自发光柔和联动（0 动态光源）
  const syncTod = (tod) => {
    let nf = 0;
    if (typeof tod === 'number' && Number.isFinite(tod)) {
      nf = clamp01(tod);
    } else if (tod === 'night') {
      nf = 1.0;
    } else if (tod === 'sunset' || tod === 'dusk') {
      nf = 0.48;
    }
    mats.emissiveMat.emissiveIntensity = 0.22 + nf * 1.45;
    mats.signMat.emissiveIntensity = 0.16 + nf * 0.88;
  };
  root.userData.setTimeOfDay = syncTod;
  syncTod('day');

  // 白膜 / 三渲二双模式自动同步
  if (materialLib && typeof materialLib.onModeChange === 'function') {
    const syncMode = (mode) => {
      const isClay = mode === 'clay';
      if (signMesh) signMesh.visible = !isClay;
    };
    materialLib.onModeChange(syncMode);
    syncMode(materialLib.mode);
  }

  root.userData.meta = {
    name: '鱼峰大润发/小桃源广场 & 南方花鸟市场',
    rtMartCenter: { x: 462.0, z: 1034.0 },
    huaniaoGate: { x: 776.4, z: 1866.8 },
  };
  root.userData.stats = measureAsset(root);

  return root;
}

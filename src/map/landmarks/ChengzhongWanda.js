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
 * 城中万达广场（Chengzhong Wanda Plaza）1:1 VR 实景精雕商业综合体
 * （src/map/landmarks/ChengzhongWanda.js）
 *
 * 严格对标大美柳州 VR 全景 (`vr_zone_b_chengzhong_wanda.png`) 与 `geometry.json` / `urban-districts.json`
 * 实测三栋轮廓（`b#9972` 主购物中心 286×118m、`b#10165` 西塔 35.2×35.2m h=140m、`b#10166` 东塔 35.2×35.3m h=140m）：
 *
 * 1. 精确实景方位（+X 东，-X 西，+Z 南，-Z 北）：
 *    - 北立面（-Z，朝康顺路与广西科技大学，1:1 复刻 vr_zone_b_chengzhong_wanda.png）：
 *      * 东段主入口广场湾（X ∈ [2666.8, 2723.5], Z ≈ -1848.5，实测内退 20m）：
 *        标志性白色半圆肋拱大拱门主入口 + 深退暗框玻璃门厅 + 屋顶正中鲜红立体「万达广场 WANDA PLAZA」
 *        + 东北角深炭灰平顶地下车库出入口亭 + 放射状暖米/浅灰扇形铺装主广场；
 *      * 中央雕塑波浪前凸段（X ∈ [2470.2, 2666.8], Z ≈ -1869.5）：
 *        真实 3D 立体斜切菱面银灰拉丝铝板波浪外壳（0 纸片！内外闭合实心厚度）+ 东端大弧前凸波峰挂金属蓝「万达影城 IMAX」
 *        + 上沿与下檐双道「玫红 → 珊瑚橙 → 香槟金」炫彩菱形马赛克流动光带（Canvas 2D 高清纹理）
 *        + 中西段金色「万达宝贝王 KIDSPLACE」/「冠超市」与三联品牌大灯箱广告牌 + 1F 连续底商橱窗与招牌；
 *      * 前场空间：白杆十球玉兰/莲花高杆广场主灯 + 弧形浅蓝矮墙地下车库坡道入口 + 阶梯步行前场与秋色/常绿行道树列。
 *    - 西北斜切转角 & 西立面（-X，X ≈ 2439.0，朝东环大道 1 号门主干道）：
 *      * 银灰波浪幕墙与双道玫红-琥珀菱格马赛克流带无缝环绕西北 42m 大斜切面延伸至西立面；
 *      * 西立面居中设 1 号门白色肋拱入口门廊、屋顶鲜红「万达广场 WANDA PLAZA」、底商橱窗、品牌灯箱与可步行东环前场广场（严避东环大道车行道）。
 *    - 南立面（+Z，朝万达金街 b#9984）与东立面（+X）：完整 1–2F 商业店面与金属分格幕墙，屋面配双条采光玻璃天窗与集群空调冷却塔/风管设备。
 * 2. 双子地标条纹写字楼（b#10165 西塔 & b#10166 东塔，140m 高，35.2×35.3m）：
 *    - 28 层立体纯白水平百叶出挑腰带（带实景交错阶梯波浪凹凸韵律！）交替深蓝灰幕墙玻璃带 + 顶部白色机械冠层
 *    - 北/西/南立面顶冠醒目鲜红圆形万达徽标 +「万达广场 WANDA PLAZA」。
 * 3. 性能与碰撞硬红线：
 *    - 0 实时动态光源（严禁 PointLight / SpotLight / RectAreaLight）
 *    - 11 个可见 Mesh（9 静态合批 + 2 InstancedMesh 乔木，<= 12）
 *    - 严格遵循 collision-contract.md：实墙/塔楼/玻璃/树干/花池矮墙(>=0.48m) obstacle=true；防撞桩/栏杆/坐凳 obstacle=true + isThinBarrier=true；可步行广场与台阶 walkable=true + obstacle=false；高空雨棚/招牌/马赛克/自发光/树冠 obstacle=false。
 */

const PROTO_CACHE = new Map();
const MAT_CACHE = new Map();
const TEX_CACHE = new Map();

// ---------------------------------------------------------------------------
// 0. 精确排斥区导出（严格对齐 urban-districts.json `mall_004`，仅剔除 b#9972 / b#10165 / b#10166）
//    与东环大道(X≤2400)、康顺路(Z≤-1902)、文兴路、gxust-wenchang(Z≤-1923)、万达华城(Z≥-1738)均零重叠！
// ---------------------------------------------------------------------------

export const CHENGZHONG_WANDA_EXCLUSION = Object.freeze({
  id: 'chengzhong-wanda',
  name: '城中万达广场（主购物中心波浪立面/双子写字楼/前场步行广场）',
  stage4Dir: 'src/map/landmarks/ChengzhongWanda.js',
  minX: 2406.5,
  maxX: 2731.3,
  minZ: -1897.9,
  maxZ: -1746.6,
  polygon: Object.freeze([
    Object.freeze([2410.8, -1756.8]),
    Object.freeze([2411.9, -1752.0]),
    Object.freeze([2416.3, -1748.4]),
    Object.freeze([2420.6, -1747.2]),
    Object.freeze([2720.4, -1746.6]),
    Object.freeze([2724.8, -1747.8]),
    Object.freeze([2728.0, -1751.4]),
    Object.freeze([2731.3, -1868.5]),
    Object.freeze([2728.0, -1875.7]),
    Object.freeze([2723.7, -1881.6]),
    Object.freeze([2718.2, -1882.8]),
    Object.freeze([2588.5, -1895.7]),
    Object.freeze([2514.4, -1897.9]),
    Object.freeze([2427.2, -1896.6]),
    Object.freeze([2416.3, -1893.0]),
    Object.freeze([2409.7, -1885.8]),
    Object.freeze([2406.5, -1879.8]),
  ]),
});

// 实测主商业体与双塔核心坐标锚点（与 geometry.json 1:1 吻合）
const MALL_X0 = 2438.5;
const MALL_X1 = 2723.2;
const MALL_Z_SOUTH = -1751.5;
const MALL_Z_NORTH_MAIN = -1868.4;
const MALL_Z_NORTH_EAST = -1848.5;
const MALL_EAST_STEP_X = 2666.8;
const MALL_NW_CHAMFER_X = 2470.2;
const MALL_NW_CHAMFER_Z = -1840.8;
const MALL_CX = 2580.5;
const MALL_CZ = -1809.6;

const MALL_ROOF_H = 23.6;

const TOWER_SPECS = Object.freeze([
  { id: 'west', x0: 2480.7, x1: 2515.9, z0: -1868.2, z1: -1833.0, height: 140.0 }, // b#10165
  { id: 'east', x0: 2569.6, x1: 2604.8, z0: -1868.0, z1: -1832.7, height: 140.0 }, // b#10166
]);

// ---------------------------------------------------------------------------
// 1. 地形采样与基础几何构建辅助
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

/** 北侧广场安全北边界 Z(x)：严守 mall_004 北界内退 1.5m，绝对不侵占康顺路车行道与人行道 */
function northPlazaSafeZ(x) {
  if (x <= 2427.2) {
    const t = Math.max(0, Math.min(1, (x - 2412.0) / 15.2));
    return -1886.0 - t * 9.0; // -1886.0 -> -1895.0
  }
  if (x <= 2514.4) {
    const t = (x - 2427.2) / (2514.4 - 2427.2);
    return -1895.0 - t * 1.2; // -1895.0 -> -1896.2
  }
  if (x <= 2588.5) {
    const t = (x - 2514.4) / (2588.5 - 2514.4);
    return -1896.2 + t * 2.2; // -1896.2 -> -1894.0
  }
  const t = Math.max(0, Math.min(1, (x - 2588.5) / (2720.0 - 2588.5)));
  return -1894.0 + t * 13.0; // -1894.0 -> -1881.0
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function getSharedGeos() {
  return getOrCreateCached(PROTO_CACHE, 'chengzhongWandaGeos_v1', () => {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const unitCyl8 = new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1, false);
    const unitCyl12 = new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1, false);
    const unitSphere = new THREE.SphereGeometry(0.5, 8, 6);

    // 树干（微收分 8 边圆柱）
    const treeTrunkGeo = new THREE.CylinderGeometry(0.20, 0.34, 3.8, 8, 1, false);
    treeTrunkGeo.translate(0, 1.9, 0);

    // 有机蓬松多团乔木树冠（默认常绿，配合 InstancedMesh instanceColor 混合秋冬暖琥珀色与苍翠绿！）
    const crownParts = [
      { geo: new THREE.IcosahedronGeometry(2.35, 1), pos: [0, 1.15, 0], scale: [1.14, 0.80, 1.12], color: 0xeaf0e6 },
      { geo: new THREE.IcosahedronGeometry(1.85, 1), pos: [1.35, 0.45, 0.85], scale: [1.06, 0.76, 1.02], color: 0xd6e2d2 },
      { geo: new THREE.IcosahedronGeometry(1.78, 1), pos: [-1.30, 0.52, 0.78], scale: [1.05, 0.74, 1.04], color: 0xc8d8c4 },
      { geo: new THREE.IcosahedronGeometry(1.72, 1), pos: [0.80, 0.38, -1.25], scale: [1.04, 0.74, 1.06], color: 0xcedcca },
      { geo: new THREE.IcosahedronGeometry(1.70, 1), pos: [-1.10, 0.42, -1.05], scale: [1.02, 0.72, 1.00], color: 0xc2d2be },
    ];
    const treeCrownGeo = mergeWithVertexColors(crownParts);
    for (const p of crownParts) p.geo.dispose();

    return {
      unitBox,
      unitCyl8,
      unitCyl12,
      unitSphere,
      treeTrunkGeo,
      treeCrownGeo,
    };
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

function pushCyl(bucket, geos, x, y0, y1, z, r, color, smooth = false) {
  const h = y1 - y0;
  if (!(h > 0.004 && r > 0.004)) return;
  bucket.push({
    geo: smooth ? geos.unitCyl12 : geos.unitCyl8,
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

/**
 * 构建闭合外法线实心四边形柱体（给定顶/底 4 个 XZ 点与 y0/y1），用于主商业体异形多边形封口。
 */
function makeExtrudedPolygonGeo(ringXZ, y0, y1) {
  // THREE.Shape 坐标系为 (x, y)，绕 X 旋转 +PI/2 后 (x, y, z_ext) -> (x, -z_ext, y)
  // 因此将 shape 的 y 设为 -z，再 rotateX(-PI/2) -> (x, z_ext, z)！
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

/**
 * 构建真实 3D 闭合波浪铝板壳体（绝无纸片！内外双面 + 顶/底/两端全封闭，三角菱面自带微妙金属光泽色彩层次）。
 *
 * evalPoint(u, v) 返回 { x, y, z, nx, nz }，其中：
 * - u ∈ [0, 1] 沿立面水平展开（按从面对立面的“左 → 右”顺序，使外法线朝 (nx, 0, nz)）
 * - v ∈ [0, 1] 沿高度从底到顶
 * - thickness 为向内 (-nx, -nz) 的实体厚度（默认 1.6m）
 */
function makeClosedWaveShellGeo(nu, nv, evalPoint, thickness, colorFn) {
  const pos = [];
  const col = [];
  const cTmp = new THREE.Color();

  const outer = [];
  const inner = [];
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    const rowOut = [];
    const rowIn = [];
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const pt = evalPoint(u, v);
      const len = Math.hypot(pt.nx, pt.nz) || 1;
      const nx = pt.nx / len;
      const nz = pt.nz / len;
      const th = typeof thickness === 'function' ? thickness(u, v) : thickness;
      rowOut.push([pt.x, pt.y, pt.z]);
      rowIn.push([pt.x - nx * th, pt.y, pt.z - nz * th]);
    }
    outer.push(rowOut);
    inner.push(rowIn);
  }

  const pushTri = (a, b, c, hex) => {
    cTmp.setHex(hex);
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    col.push(cTmp.r, cTmp.g, cTmp.b, cTmp.r, cTmp.g, cTmp.b, cTmp.r, cTmp.g, cTmp.b);
  };

  // 确保面向外法线 (nx, 0, nz)：检查一个参考格子的法线方向自动校准绕序，彻底杜绝反转！
  const midI = Math.floor(nu * 0.5);
  const midJ = Math.floor(nv * 0.5);
  const refPt = evalPoint((midI + 0.5) / nu, (midJ + 0.5) / nv);
  const p00 = outer[midJ][midI];
  const p10 = outer[midJ][midI + 1];
  const p01 = outer[midJ + 1][midI];
  const e1x = p10[0] - p00[0], e1y = p10[1] - p00[1], e1z = p10[2] - p00[2];
  const e2x = p01[0] - p00[0], e2y = p01[1] - p00[1], e2z = p01[2] - p00[2];
  const cx = e1y * e2z - e1z * e2y;
  const cz = e1x * e2y - e1y * e2x;
  const flip = (cx * refPt.nx + cz * refPt.nz) < 0;

  const pushQuadOriented = (a, b, c, d, hexA, hexB, invert = false) => {
    const rev = flip ? !invert : invert;
    if (!rev) {
      pushTri(a, b, c, hexA);
      pushTri(a, c, d, hexB);
    } else {
      pushTri(a, c, b, hexA);
      pushTri(a, d, c, hexB);
    }
  };

  // 1) 外表面（交替菱面金属色，1:1 凸显城中万达铝板斜切折面质感）
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = outer[j][i];
      const b = outer[j][i + 1];
      const c = outer[j + 1][i + 1];
      const d = outer[j + 1][i];
      const hA = colorFn(i, j, 0);
      const hB = colorFn(i, j, 1);
      pushQuadOriented(a, b, c, d, hA, hB, false);
    }
  }
  // 2) 内表面（反向绕序闭合实体）
  const backHex = 0x767e88;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      pushQuadOriented(inner[j][i], inner[j][i + 1], inner[j + 1][i + 1], inner[j + 1][i], backHex, backHex, true);
    }
  }
  // 3) 顶封边 (j = nv)
  const capHex = 0xaeb6bf;
  for (let i = 0; i < nu; i++) {
    pushQuadOriented(outer[nv][i], outer[nv][i + 1], inner[nv][i + 1], inner[nv][i], capHex, capHex, false);
  }
  // 4) 底封边 (j = 0)
  const soffitHex = 0x6f7782;
  for (let i = 0; i < nu; i++) {
    pushQuadOriented(inner[0][i], inner[0][i + 1], outer[0][i + 1], outer[0][i], soffitHex, soffitHex, false);
  }
  // 5) 左右端封口 (i = 0, i = nu)
  for (let j = 0; j < nv; j++) {
    pushQuadOriented(inner[j][0], outer[j][0], outer[j + 1][0], inner[j + 1][0], backHex, backHex, false);
    pushQuadOriented(outer[j][nu], inner[j][nu], inner[j + 1][nu], outer[j + 1][nu], backHex, backHex, false);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 构建贴合 3D 曲面波浪的 UV 纹理流带几何（用于玫红→珊瑚→香槟金菱格马赛克双光带，带微厚收口边缘防浮片）。
 */
function pushCurvedRibbonToBuf(buf, nu, nv, evalPoint, uRepeat = 1.0) {
  const grid = [];
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    const row = [];
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      row.push(evalPoint(u, v));
    }
    grid.push(row);
  }

  // 自动校验法线与预期外法线同向
  const mi = Math.floor(nu * 0.5);
  const mj = Math.floor(nv * 0.5);
  const ref = evalPoint((mi + 0.5) / nu, (mj + 0.5) / nv);
  const p00 = grid[mj][mi], p10 = grid[mj][mi + 1], p01 = grid[mj + 1][mi];
  const e1x = p10.x - p00.x, e1y = p10.y - p00.y, e1z = p10.z - p00.z;
  const e2x = p01.x - p00.x, e2y = p01.y - p00.y, e2z = p01.z - p00.z;
  const cx = e1y * e2z - e1z * e2y;
  const cz = e1x * e2y - e1y * e2x;
  const flip = (cx * ref.nx + cz * ref.nz) < 0;

  const pushTri = (a, b, c, ua, va, ub, vb, uc, vc) => {
    buf.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    buf.uv.push(ua, va, ub, vb, uc, vc);
  };

  for (let j = 0; j < nv; j++) {
    const v0 = j / nv;
    const v1 = (j + 1) / nv;
    for (let i = 0; i < nu; i++) {
      const u0 = (i / nu) * uRepeat;
      const u1 = ((i + 1) / nu) * uRepeat;
      const a = grid[j][i], b = grid[j][i + 1], c = grid[j + 1][i + 1], d = grid[j + 1][i];
      if (!flip) {
        pushTri(a, b, c, u0, v0, u1, v0, u1, v1);
        pushTri(a, c, d, u0, v0, u1, v1, u0, v1);
      } else {
        pushTri(a, c, b, u0, v0, u1, v1, u1, v0);
        pushTri(a, d, c, u0, v0, u0, v1, u1, v1);
      }
    }
  }
}

/** 推入单面朝向 (nx, 0, nz) 的高清招牌四边形 */
function pushSignQuad(signBuf, cx, cy, cz, nx, nz, w, h, uvRect) {
  const len = Math.hypot(nx, nz) || 1;
  const ux = nx / len;
  const uz = nz / len;
  // 右向向量 r = (uz, 0, -ux)，保证 (B-A)x(C-A) 严格指向 (ux, 0, uz)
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
// 2. Canvas 2D 高清纹理生成（① 炫彩玫红-琥珀菱形马赛克流带 ② 2048×1024 实景招牌图集，0 Emoji）
// ---------------------------------------------------------------------------

function makeFallbackTex(r, g, b, a = 255) {
  const tex = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 1:1 复刻 vr_zone_b_chengzhong_wanda.png 招牌元素：
 * 炫彩「玫紫红 → 玫瑰粉 → 珊瑚橘 → 暖香槟金」金属菱格马赛克渐变流带纹理！
 */
function getMosaicRibbonTexture() {
  return getOrCreateCached(TEX_CACHE, 'chengzhongWandaMosaicRibbon_v1', () => {
    const surf = createScaledCanvas2D(1024, 512);
    if (!surf) return makeFallbackTex(210, 96, 148);
    const { canvas, ctx } = surf;

    // 底层流动炫彩渐变（沿水平方向由亮玫红自然过渡至珊瑚粉与暖香槟金，还原阳光下双色折射！）
    const bgGrad = ctx.createLinearGradient(0, 0, 1024, 512);
    bgGrad.addColorStop(0.0, '#c83b84');
    bgGrad.addColorStop(0.28, '#dd588f');
    bgGrad.addColorStop(0.54, '#e78273');
    bgGrad.addColorStop(0.78, '#dfb27f');
    bgGrad.addColorStop(1.0, '#c94c8a');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 1024, 512);

    // 交错菱形金属砖块（每一块独立明暗微偏 + 高光斜棱）
    const cols = 32;
    const rows = 10;
    const cw = 1024 / cols;
    const ch = 512 / rows;

    // 确定性伪随机函数，保证多端一致
    const hash2 = (x, y) => {
      const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      return n - Math.floor(n);
    };

    const paletteAt = (t, jitter) => {
      // 0..1 沿水平：深玫红 -> 粉红 -> 暖珊瑚 -> 香槟金 -> 浅珍珠粉
      const s = (t + jitter * 0.16 + 1.0) % 1.0;
      const stops = [
        [188, 42, 118],
        [222, 82, 138],
        [236, 128, 118],
        [232, 178, 124],
        [214, 132, 144],
        [188, 42, 118],
      ];
      const f = s * (stops.length - 1);
      const idx = Math.floor(f);
      const frac = f - idx;
      const a = stops[idx];
      const b = stops[Math.min(stops.length - 1, idx + 1)];
      const shade = 0.86 + jitter * 0.28;
      const r = Math.min(255, Math.round((a[0] + (b[0] - a[0]) * frac) * shade));
      const g = Math.min(255, Math.round((a[1] + (b[1] - a[1]) * frac) * shade));
      const bl = Math.min(255, Math.round((a[2] + (b[2] - a[2]) * frac) * shade));
      return `rgb(${r},${g},${bl})`;
    };

    for (let r = -1; r <= rows + 1; r++) {
      for (let c = -1; c <= cols + 1; c++) {
        const cx = (c + (r % 2 === 0 ? 0 : 0.5)) * cw;
        const cy = r * ch;
        const t = ((c / cols) + 1) % 1;
        const j = hash2(c + 11, r + 23);

        ctx.beginPath();
        ctx.moveTo(cx, cy - ch * 0.52);
        ctx.lineTo(cx + cw * 0.52, cy);
        ctx.lineTo(cx, cy + ch * 0.52);
        ctx.lineTo(cx - cw * 0.52, cy);
        ctx.closePath();

        ctx.fillStyle = paletteAt(t, j);
        ctx.fill();

        // 上半菱面金属柔光折射
        if (j > 0.45) {
          ctx.beginPath();
          ctx.moveTo(cx, cy - ch * 0.46);
          ctx.lineTo(cx + cw * 0.44, cy);
          ctx.lineTo(cx - cw * 0.44, cy);
          ctx.closePath();
          ctx.fillStyle = 'rgba(255, 245, 236, 0.18)';
          ctx.fill();
        }

        // 精细浅银铝格嵌缝
        ctx.strokeStyle = 'rgba(240, 235, 242, 0.42)';
        ctx.lineWidth = 2.0;
        ctx.stroke();
      }
    }

    // 上下收口银灰金属压边（让光带在银灰波浪墙面上干脆利落收口）
    ctx.fillStyle = '#c8cdd4';
    ctx.fillRect(0, 0, 1024, 16);
    ctx.fillRect(0, 496, 1024, 16);
    ctx.fillStyle = 'rgba(40, 46, 56, 0.35)';
    ctx.fillRect(0, 16, 1024, 6);
    ctx.fillRect(0, 490, 1024, 6);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}

// 2048×1024 实景招牌总图集 UV 槽位
const WANDA_SIGN_UV = Object.freeze({
  // y: 0..256
  wandaRoofRed:   { u0: 0 / 2048,    u1: 768 / 2048,  v0: 1 - 256 / 1024, v1: 1 - 0 / 1024 },
  wandaTowerRed:  { u0: 768 / 2048,  u1: 1472 / 2048, v0: 1 - 256 / 1024, v1: 1 - 0 / 1024 },
  wandaImax:      { u0: 1472 / 2048, u1: 2048 / 2048, v0: 1 - 256 / 1024, v1: 1 - 0 / 1024 },
  // y: 256..640
  wandaKids:      { u0: 0 / 2048,    u1: 512 / 2048,  v0: 1 - 640 / 1024, v1: 1 - 256 / 1024 },
  billboardA:     { u0: 512 / 2048,  u1: 1024 / 2048, v0: 1 - 640 / 1024, v1: 1 - 256 / 1024 },
  billboardB:     { u0: 1024 / 2048, u1: 1536 / 2048, v0: 1 - 640 / 1024, v1: 1 - 256 / 1024 },
  billboardC:     { u0: 1536 / 2048, u1: 2048 / 2048, v0: 1 - 640 / 1024, v1: 1 - 256 / 1024 },
  // y: 640..1024
  archHeader:     { u0: 0 / 2048,    u1: 768 / 2048,  v0: 1 - 832 / 1024, v1: 1 - 640 / 1024 },
  gate1Header:    { u0: 0 / 2048,    u1: 768 / 2048,  v0: 1 - 1024 / 1024, v1: 1 - 832 / 1024 },
  retailFasciaA:  { u0: 768 / 2048,  u1: 1408 / 2048, v0: 1 - 832 / 1024, v1: 1 - 640 / 1024 },
  retailFasciaB:  { u0: 768 / 2048,  u1: 1408 / 2048, v0: 1 - 1024 / 1024, v1: 1 - 832 / 1024 },
  totemPylon:     { u0: 1408 / 2048, u1: 2048 / 2048, v0: 1 - 1024 / 1024, v1: 1 - 640 / 1024 },
});

/** 绘制经典万达圆形双波浪徽标（矢量 Canvas 2D，0 Emoji） */
function drawWandaEmblem(ctx, cx, cy, r, ringColor, innerFill = null) {
  ctx.save();
  ctx.translate(cx, cy);
  if (innerFill) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = innerFill;
    ctx.fill();
  }
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = r * 0.16;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
  ctx.stroke();

  // 内部双曲浪丝带（模拟万达经典蓝/红圆标「W」浪花结构）
  ctx.fillStyle = ringColor;
  ctx.beginPath();
  ctx.moveTo(-r * 0.56, r * 0.12);
  ctx.quadraticCurveTo(-r * 0.25, -r * 0.54, 0, -r * 0.08);
  ctx.quadraticCurveTo(r * 0.25, -r * 0.54, r * 0.56, r * 0.12);
  ctx.quadraticCurveTo(r * 0.22, r * 0.44, 0, r * 0.16);
  ctx.quadraticCurveTo(-r * 0.22, r * 0.44, -r * 0.56, r * 0.12);
  ctx.closePath();
  ctx.fill();

  // 中间负形浪纹
  ctx.strokeStyle = innerFill || '#f4f6f9';
  ctx.lineWidth = r * 0.10;
  ctx.beginPath();
  ctx.moveTo(-r * 0.40, r * 0.12);
  ctx.quadraticCurveTo(0, -r * 0.20, r * 0.40, r * 0.12);
  ctx.stroke();
  ctx.restore();
}

function getWandaSignageTexture() {
  return getOrCreateCached(TEX_CACHE, 'chengzhongWandaSignAtlas_v1', () => {
    const surf = createScaledCanvas2D(2048, 1024);
    if (!surf) return makeFallbackTex(210, 48, 52);
    const { canvas, ctx } = surf;

    ctx.fillStyle = '#8f969f';
    ctx.fillRect(0, 0, 2048, 1024);
    ctx.textBaseline = 'middle';

    // -----------------------------------------------------------------------
    // 1. wandaRoofRed (0..768, 0..256): 屋顶白/浅灰底醒目鲜红「万达广场 WANDA PLAZA」
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#e7ebef';
    ctx.fillRect(0, 0, 768, 256);
    ctx.strokeStyle = '#c4cbd4';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 760, 248);
    drawWandaEmblem(ctx, 118, 128, 72, '#d82228', '#f6f8fa');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#8b141a';
    ctx.font = '900 112px "PingFang SC", "Microsoft YaHei", "Hiragino Sans GB", sans-serif';
    ctx.fillText('万达广场', 216, 104);
    ctx.fillStyle = '#de2329';
    ctx.fillText('万达广场', 212, 100);
    ctx.fillStyle = '#b91e25';
    ctx.font = '800 44px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('W A N D A   P L A Z A', 218, 194);

    // -----------------------------------------------------------------------
    // 2. wandaTowerRed (768..1472, 0..256): 写字楼顶冠蓝灰幕墙白百叶底 + 鲜红「万达广场」
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#eef2f6';
    ctx.fillRect(768, 0, 704, 256);
    // 细密水平暗蓝玻璃条，融入写字楼百叶立面
    ctx.fillStyle = '#2c4a64';
    for (let y = 18; y < 250; y += 54) {
      ctx.fillRect(768, y, 704, 20);
    }
    // 略带半透明浅白底托提升高空百米清晰度
    ctx.fillStyle = 'rgba(244, 247, 250, 0.86)';
    ctx.fillRect(786, 26, 668, 204);
    drawWandaEmblem(ctx, 882, 128, 66, '#d91f26', '#ffffff');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#d91f26';
    ctx.font = '900 106px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('万达广场', 968, 104);
    ctx.fillStyle = '#25394d';
    ctx.font = '800 40px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('W A N D A   P L A Z A', 974, 190);

    // -----------------------------------------------------------------------
    // 3. wandaImax (1472..2048, 0..256): 银灰波浪幕墙挂「万达影城 WANDA CINEMA · IMAX」
    // -----------------------------------------------------------------------
    const gIm = ctx.createLinearGradient(1472, 0, 2048, 256);
    gIm.addColorStop(0, '#8d949e');
    gIm.addColorStop(0.5, '#99a0aa');
    gIm.addColorStop(1, '#848c96');
    ctx.fillStyle = gIm;
    ctx.fillRect(1472, 0, 576, 256);
    // 细斜向铝板拼缝肌理
    ctx.strokeStyle = 'rgba(235, 242, 248, 0.22)';
    ctx.lineWidth = 2;
    for (let x = 1440; x < 2080; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 64, 256);
      ctx.stroke();
    }
    drawWandaEmblem(ctx, 1522, 124, 34, '#f0c058', '#22384e');
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(18, 26, 36, 0.45)';
    ctx.font = '900 58px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('万达影城', 1568, 112);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('万达影城', 1565, 108);
    ctx.fillStyle = '#e5eef6';
    ctx.font = '700 22px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('W A N D A   C I N E M A', 1568, 162);
    // 鲜亮电光金属蓝 IMAX（1:1 复刻 vr_zone_b_chengzhong_wanda.png 中左最亮标识！）
    ctx.fillStyle = 'rgba(12, 34, 62, 0.55)';
    ctx.font = '900 76px "Helvetica Neue", "Arial Black", sans-serif';
    ctx.fillText('IMAX', 1824, 134);
    ctx.fillStyle = '#1896eb';
    ctx.fillText('IMAX', 1820, 130);

    // -----------------------------------------------------------------------
    // 4. wandaKids (0..512, 256..640): 银灰墙挂金色「万达宝贝王 KIDSPLACE」+ 下方「冠超市」
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#8b929c';
    ctx.fillRect(0, 256, 512, 384);
    ctx.strokeStyle = 'rgba(230, 236, 244, 0.18)';
    ctx.lineWidth = 2;
    for (let x = -40; x < 540; x += 46) {
      ctx.beginPath(); ctx.moveTo(x, 256); ctx.lineTo(x + 70, 640); ctx.stroke();
    }
    // 宝贝王暖金皇冠徽章
    ctx.fillStyle = '#f5c236';
    ctx.beginPath();
    ctx.arc(96, 392, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8c3b10';
    ctx.beginPath();
    ctx.arc(82, 384, 6, 0, Math.PI * 2);
    ctx.arc(110, 384, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8c3b10';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(96, 396, 18, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(30, 24, 18, 0.42)';
    ctx.font = '900 66px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('万达宝贝王', 158, 382);
    ctx.fillStyle = '#ffd047';
    ctx.fillText('万达宝贝王', 154, 378);
    ctx.fillStyle = '#fff0b8';
    ctx.font = '800 30px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('K I D S P L A C E', 158, 434);

    // 下方「冠超市」标识（实景图宝贝王正下方）
    ctx.fillStyle = '#f5f6f8';
    ctx.textAlign = 'center';
    ctx.font = '900 54px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('冠 超 市', 256, 556);
    ctx.fillStyle = '#d4e2ee';
    ctx.font = '700 22px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('G U A N   S U P E R M A R K E T', 256, 602);

    // -----------------------------------------------------------------------
    // 5. billboardA (512..1024, 256..640): 左灯箱（纯白时尚极简穿搭海报，复刻实景图第一幅白底灯箱）
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#eef2f6';
    ctx.fillRect(512, 256, 512, 384);
    ctx.strokeStyle = '#252c36';
    ctx.lineWidth = 14;
    ctx.strokeRect(519, 263, 498, 370);
    // 极简时尚暗色廓形色块
    ctx.fillStyle = '#20262e';
    ctx.fillRect(584, 316, 118, 178);
    ctx.fillStyle = '#384658';
    ctx.fillRect(722, 304, 108, 190);
    ctx.fillStyle = '#c8343c';
    ctx.fillRect(850, 332, 92, 162);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#1d242c';
    ctx.font = '900 44px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('WANDA FASHION', 768, 548);
    ctx.fillStyle = '#5c6672';
    ctx.font = '700 26px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('城 中 万 达 · 潮 奢 精 品 季', 768, 598);

    // -----------------------------------------------------------------------
    // 6. billboardB (1024..1536, 256..640): 中灯箱（暖琥珀金饮食/珠宝生活海报，复刻实景图第二幅暖金灯箱）
    // -----------------------------------------------------------------------
    const gBb = ctx.createLinearGradient(1024, 256, 1536, 640);
    gBb.addColorStop(0, '#5a2d14');
    gBb.addColorStop(0.48, '#b56322');
    gBb.addColorStop(1, '#e8a848');
    ctx.fillStyle = gBb;
    ctx.fillRect(1024, 256, 512, 384);
    ctx.strokeStyle = '#252c36';
    ctx.lineWidth = 14;
    ctx.strokeRect(1031, 263, 498, 370);
    ctx.fillStyle = 'rgba(255, 240, 200, 0.22)';
    ctx.beginPath();
    ctx.arc(1280, 412, 118, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff5dc';
    ctx.font = '900 62px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('赏 味 龙 城', 1280, 408);
    ctx.fillStyle = '#ffe19e';
    ctx.font = '700 30px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('3F-4F 环球美食 · 欢聚主场', 1280, 488);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 24px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('CHENGZHONG  WANDA  DINING', 1280, 566);

    // -----------------------------------------------------------------------
    // 7. billboardC (1536..2048, 256..640): 右灯箱（深炭黑活力运动旗舰海报，复刻实景图第三幅深色运动灯箱）
    // -----------------------------------------------------------------------
    const gBc = ctx.createLinearGradient(1536, 256, 2048, 640);
    gBc.addColorStop(0, '#141a24');
    gBc.addColorStop(0.55, '#1d324a');
    gBc.addColorStop(1, '#102438');
    ctx.fillStyle = gBc;
    ctx.fillRect(1536, 256, 512, 384);
    ctx.strokeStyle = '#252c36';
    ctx.lineWidth = 14;
    ctx.strokeRect(1543, 263, 498, 370);
    // 活力蓝斜条光束
    ctx.fillStyle = '#0e7ad6';
    ctx.beginPath();
    ctx.moveTo(1560, 460);
    ctx.lineTo(1990, 310);
    ctx.lineTo(2016, 368);
    ctx.lineTo(1584, 518);
    ctx.closePath();
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 58px "Helvetica Neue", "Arial Black", sans-serif';
    ctx.fillText('SPORT PRO', 1792, 412);
    ctx.fillStyle = '#b4dcff';
    ctx.font = '700 30px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('运动潮流旗舰馆 · 燃动全城', 1792, 510);
    ctx.fillStyle = '#6ec2ff';
    ctx.font = '800 24px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('LIUZHOU  WANDA  SPORTS', 1792, 574);

    // -----------------------------------------------------------------------
    // 8. archHeader (0..768, 640..832): 北主拱门玻璃门头「城中万达广场 · 2号门」
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#1b242f';
    ctx.fillRect(0, 640, 768, 192);
    ctx.strokeStyle = '#d64882';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 648, 752, 176);
    drawWandaEmblem(ctx, 108, 736, 48, '#eb3238', '#ffffff');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 54px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('城中万达广场', 180, 718);
    ctx.fillStyle = '#f2c774';
    ctx.font = '700 26px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('CHENGZHONG  WANDA  PLAZA  ·  GATE 2', 182, 778);

    // -----------------------------------------------------------------------
    // 9. gate1Header (0..768, 832..1024): 西东环大道 1 号门主入口门头
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#1b242f';
    ctx.fillRect(0, 832, 768, 192);
    ctx.strokeStyle = '#e5b869';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 840, 752, 176);
    drawWandaEmblem(ctx, 108, 928, 48, '#eb3238', '#ffffff');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 54px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('万达广场 · 1号门', 180, 910);
    ctx.fillStyle = '#f2c774';
    ctx.font = '700 26px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('DONGHUAN  AVE  MAIN  ENTRANCE', 182, 970);

    // -----------------------------------------------------------------------
    // 10. retailFasciaA (768..1408, 640..832): 1F 底层亮色品牌店招条（鲜红旗舰 + 暖白精品 + 暗金 KTV）
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#1e252e';
    ctx.fillRect(768, 640, 640, 192);
    // 左段：亮红潮流店招（对应实景图底部左侧亮红门头！）
    ctx.fillStyle = '#cf242b';
    ctx.fillRect(776, 650, 206, 172);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 40px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('UNIQLO', 879, 718);
    ctx.font = '700 24px "PingFang SC", sans-serif';
    ctx.fillText('潮牌旗舰店', 879, 768);
    // 中段：暖白轻奢咖啡店招
    ctx.fillStyle = '#f2ede4';
    ctx.fillRect(990, 650, 198, 172);
    ctx.fillStyle = '#1e5b40';
    ctx.font = '900 32px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('STARBUCKS', 1089, 718);
    ctx.fillStyle = '#3a424c';
    ctx.font = '700 22px "PingFang SC", sans-serif';
    ctx.fillText('臻选咖啡馆', 1089, 768);
    // 右段：深炭底「星聚会 KTV」
    ctx.fillStyle = '#252c38';
    ctx.fillRect(1196, 650, 204, 172);
    ctx.strokeStyle = '#6ec2ff';
    ctx.lineWidth = 4;
    ctx.strokeRect(1202, 656, 192, 160);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 38px "PingFang SC", sans-serif';
    ctx.fillText('星聚会 KTV', 1298, 736);

    // -----------------------------------------------------------------------
    // 11. retailFasciaB (768..1408, 832..1024): 1F 底层品牌店招条 B（酒店大堂 / 黄金珠宝 / 数码）
    // -----------------------------------------------------------------------
    ctx.fillStyle = '#1f2630';
    ctx.fillRect(768, 832, 640, 192);
    ctx.fillStyle = '#153b6e';
    ctx.fillRect(776, 842, 206, 172);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 32px "PingFang SC", sans-serif';
    ctx.fillText('万达瑞华', 879, 908);
    ctx.fillStyle = '#8ec8ff';
    ctx.font = '700 22px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('PLAZA HOTEL', 879, 956);

    ctx.fillStyle = '#2b241d';
    ctx.fillRect(990, 842, 198, 172);
    ctx.fillStyle = '#f0c86e';
    ctx.font = '900 34px "PingFang SC", sans-serif';
    ctx.fillText('周大福珠宝', 1089, 926);

    ctx.fillStyle = '#eceff3';
    ctx.fillRect(1196, 842, 204, 172);
    ctx.fillStyle = '#182433';
    ctx.font = '900 34px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('DIGITAL', 1298, 908);
    ctx.font = '700 22px "PingFang SC", sans-serif';
    ctx.fillText('数码体验中心', 1298, 956);

    // -----------------------------------------------------------------------
    // 12. totemPylon (1408..2048, 640..1024): 东环大道×康顺路广场竖向精神堡垒主碑
    // -----------------------------------------------------------------------
    const gTp = ctx.createLinearGradient(1408, 640, 1408, 1024);
    gTp.addColorStop(0, '#2a3442');
    gTp.addColorStop(0.55, '#3b4656');
    gTp.addColorStop(1, '#202833');
    ctx.fillStyle = gTp;
    ctx.fillRect(1408, 640, 640, 384);
    ctx.strokeStyle = '#d84a86';
    ctx.lineWidth = 8;
    ctx.strokeRect(1420, 652, 616, 360);
    drawWandaEmblem(ctx, 1728, 728, 48, '#ef3238', '#ffffff');
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 66px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('城 中 万 达 广 场', 1728, 840);
    ctx.fillStyle = '#f5ca72';
    ctx.font = '800 30px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('CHENGZHONG  WANDA  PLAZA', 1728, 906);
    ctx.fillStyle = '#c4d4e4';
    ctx.font = '700 24px "PingFang SC", sans-serif';
    ctx.fillText('万达影城 IMAX  ·  冠超市  ·  万达宝贝王', 1728, 964);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  });
}

// ---------------------------------------------------------------------------
// 3. 共享材质库（完整兼容 clay / toon 双态与昼夜自发光，0 动态光源）
// ---------------------------------------------------------------------------

function getWandaMaterials() {
  return getOrCreateCached(MAT_CACHE, 'chengzhongWandaMats_v1', () => {
    const solidMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.22,
      specThreshold: 0.85,
      rimStrength: 0.24,
      // 北立面与西立面微提亮平衡：保持拉丝银灰与纯白写字楼在背光面依旧干净通透，绝不发黑
      shadowLift: new THREE.Color(0.14, 0.14, 0.15),
      indirectShadowTint: new THREE.Color(0.91, 0.93, 0.98),
      clayColor: 0xebe8e2,
    });
    solidMat.vertexColors = true;
    solidMat.name = 'ChengzhongWandaSolidVC';

    const towerMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.18,
      specThreshold: 0.86,
      rimStrength: 0.22,
      shadowLift: new THREE.Color(0.16, 0.16, 0.17),
      indirectShadowTint: new THREE.Color(0.92, 0.94, 0.98),
      clayColor: 0xf0eee9,
    });
    towerMat.vertexColors = true;
    towerMat.name = 'ChengzhongWandaTowerVC';

    const walkableMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.04,
      rimStrength: 0.06,
      shadowLift: new THREE.Color(0.12, 0.11, 0.10),
      indirectShadowTint: new THREE.Color(0.94, 0.92, 0.90),
      clayColor: 0xe6e0d6,
    });
    walkableMat.vertexColors = true;
    walkableMat.name = 'ChengzhongWandaWalkableVC';

    const glassMat = createAnimeGlassMaterial({
      color: 0xffffff,
      opacity: 0.86,
      roughness: 0.12,
      metalness: 0.28,
      envMapIntensity: 1.7,
      clayColor: 0xb6cad8,
      clayOpacity: 0.44,
    });
    glassMat.vertexColors = true;
    glassMat.name = 'ChengzhongWandaGlassVC';

    const mosaicTex = getMosaicRibbonTexture();
    const mosaicMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: mosaicTex,
      emissive: new THREE.Color(0xff9cc8),
      emissiveMap: mosaicTex,
      emissiveIntensity: 0.18,
      roughness: 0.28,
      metalness: 0.36,
      side: THREE.FrontSide,
    });
    mosaicMat.name = 'ChengzhongWandaMosaicRibbonMat';
    mosaicMat.userData.skipAnimeOutline = true;

    const signTex = getWandaSignageTexture();
    const signMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: signTex,
      emissive: new THREE.Color(0xfff4e2),
      emissiveMap: signTex,
      emissiveIntensity: 0.16,
      roughness: 0.42,
      metalness: 0.08,
      side: THREE.FrontSide,
    });
    signMat.name = 'ChengzhongWandaSignAtlasMat';
    signMat.userData.skipAnimeOutline = true;

    const emissiveMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: new THREE.Color(0xffc978),
      emissiveIntensity: 0.22,
      roughness: 0.26,
      metalness: 0.05,
    });
    emissiveMat.name = 'ChengzhongWandaEmissiveVC';
    emissiveMat.userData.skipAnimeOutline = true;

    const trunkMat = createAnimeToonMaterial(0x634a38, {
      specStrength: 0.03,
      rimStrength: 0.08,
      clayColor: 0xd4cdc2,
    });
    trunkMat.name = 'ChengzhongWandaTrunkMat';

    const crownMat = createAnimeToonMaterial(0xffffff, {
      specStrength: 0.05,
      rimStrength: 0.18,
      shadowLift: new THREE.Color(0.10, 0.10, 0.08),
      clayColor: 0xd9e0d2,
    });
    crownMat.vertexColors = true;
    crownMat.name = 'ChengzhongWandaCrownMat';
    crownMat.userData.skipAnimeOutline = true;

    return {
      solidMat,
      towerMat,
      walkableMat,
      glassMat,
      mosaicMat,
      signMat,
      emissiveMat,
      trunkMat,
      crownMat,
    };
  });
}

// ---------------------------------------------------------------------------
// 4. 城中万达主购物中心（b#9972，286m × 118m，高 ~24–26.8m）精雕构建
//    - 真实 3D 立体波浪铝板幕墙 + 白色半圆大拱门（北主入口 & 西 1 号门）
//    - 双道炫彩玫红-琥珀菱形马赛克流带 + 屋面双天窗与集群 HVAC 设备
// ---------------------------------------------------------------------------

/** 评估北立面雕塑波浪前沿 Z 与顶冠高度 topH（x ∈ [2470.2 .. 2723.2]） */
function evalNorthWaveProfile(x) {
  // 东段主入口内退区（X > 2666.8）：Z 停留在 -1848.5，形成开阔拱门前广场
  // 中央前凸大波浪（X ∈ [2650 .. 2668]）：优雅 S 曲线戏剧性向前凸出 21.5m 至 Z = -1870.2！
  // 西中段长波浪（X ∈ [2470 .. 2650]）：沿 Z ≈ -1869.4 舒展起伏，包裹双子塔北脚
  const prowT = smoothstep(2669.5, 2651.5, x);
  const baseZ = MALL_Z_NORTH_EAST + (MALL_Z_NORTH_MAIN - 1.2 - MALL_Z_NORTH_EAST) * prowT;

  // 水平柔波（严格向北 -Z 舒展隆起，确保全程 1.5–2.8m 包裹双子塔 b#10165/b#10166 北脚，绝不穿插！）
  const wavePhase = 0.5 + 0.5 * Math.sin(((x - 2470.0) / 180.0) * Math.PI * 2.2);
  const gentleUndulate = prowT * (
    -1.25 * wavePhase
    - 1.05 * Math.exp(-Math.pow((x - 2654.0) / 16.0, 2))
  );
  // 东拱门翼两侧轻微张扬收角
  const eastFlare = (1 - prowT) * (-1.1 * Math.pow(clamp01((x - 2698.0) / 25.0), 1.6));
  const zLine = baseZ + gentleUndulate + eastFlare;

  // 顶冠起伏轮廓：在中央波峰（X ≈ 2658）昂扬挑高至 26.6m，在拱门顶优雅平缓 23.6m，向西舒缓流泻至 22.0m
  const crestBump = 3.1 * Math.exp(-Math.pow((x - 2658.0) / 24.0, 2));
  const westFlow = 2.0 * Math.sin(((x - 2470.0) / 195.0) * Math.PI * 1.15);
  const eastCornerLift = 1.4 * Math.pow(clamp01((x - 2704.0) / 19.0), 1.5);
  const topH = 21.8 + crestBump + westFlow + eastCornerLift;

  return { zLine, topH, prowT };
}

function buildMainMall(baseY, geos, buckets, signBuf, mosaicBuf, tempGeos) {
  const solid = buckets.mallSolid;
  const glass = buckets.glass;
  const overhang = buckets.overhangs;
  const emissive = buckets.emissive;

  // 实景金属与建筑色板（严格校对 vr_zone_b_chengzhong_wanda.png）
  const SILVER_FACET_A = 0x9aa2ac;
  const SILVER_FACET_B = 0xa7afb9;
  const SILVER_FACET_C = 0x8d95a0;
  const SILVER_FACET_HI = 0xb8c0ca;
  const ARCH_WHITE     = 0xf3f5f8;
  const ARCH_RIB_WHITE = 0xe3e7ee;
  const CORE_GREY      = 0x868e98;
  const DARK_FRAME     = 0x262d36;
  const RETAIL_GLASS   = 0x243b4e;
  const SKYLIGHT_GLASS = 0x7cb6c4;
  const ROOF_DECK      = 0xbac3c1;
  const ROOF_PARAPET   = 0xdce1e6;
  const HVAC_LIGHT     = 0xd2d7dc;
  const HVAC_MID       = 0x9da5ae;
  const HVAC_RUST      = 0xa47458; // 屋顶暖铜/风管设备色块（实景航拍可见的管廊点缀）
  const LED_WARM       = 0xffd58a;
  const LED_PINK_GOLD  = 0xff94c2;

  const yFoot = baseY - 1.4; // 深入地下防浮空
  const yGround = baseY + 0.18;
  const yRetailTop = yGround + 5.0;
  const yRoof = yGround + MALL_ROOF_H;

  // -------------------------------------------------------------------------
  // A. 严格贴合 b#9972 实测轮廓的实心主体商业内核（0 透空、0 缝隙）
  // -------------------------------------------------------------------------
  const coreRing = [
    [2440.5, -1761.0],
    [2440.5, -1840.2],
    [2470.8, -1867.2],
    [2665.2, -1867.0],
    [2667.2, -1849.0],
    [2722.4, -1849.0],
    [2722.4, -1761.0],
    [2714.0, -1752.4],
    [2576.0, -1751.6],
    [2483.5, -1760.8],
    [2445.5, -1759.6],
  ];
  // 地下勒脚基座 + 主体商业盒体
  const coreBaseGeo = makeExtrudedPolygonGeo(coreRing, yFoot, yGround + 0.35);
  tempGeos.push(coreBaseGeo);
  solid.push({ geo: coreBaseGeo, color: DARK_FRAME });

  // 1F 内退商铺实心核（内收 1.8m 为底商玻璃橱窗留出立体景深）
  const core1FRing = [
    [2442.8, -1762.5],
    [2442.8, -1839.4],
    [2472.2, -1865.0],
    [2664.0, -1864.8],
    [2666.0, -1846.8],
    [2720.8, -1846.8],
    [2720.8, -1762.4],
    [2713.2, -1754.2],
    [2576.0, -1753.4],
    [2483.5, -1762.4],
  ];
  const core1FGeo = makeExtrudedPolygonGeo(core1FRing, yGround + 0.2, yRetailTop);
  tempGeos.push(core1FGeo);
  solid.push({ geo: core1FGeo, color: DARK_FRAME });

  // 2F–4F 主商业体实心核（屋顶平齐 yRoof）
  const coreUpperGeo = makeExtrudedPolygonGeo(coreRing, yRetailTop - 0.1, yRoof);
  tempGeos.push(coreUpperGeo);
  solid.push({ geo: coreUpperGeo, color: CORE_GREY });

  // 屋顶浅暖灰防水层 + 四周实体女儿墙（1:1 还原实景航拍屋面）
  const roofDeckGeo = makeExtrudedPolygonGeo(core1FRing, yRoof - 0.08, yRoof + 0.25);
  tempGeos.push(roofDeckGeo);
  solid.push({ geo: roofDeckGeo, color: ROOF_DECK });

  // 屋顶南/东/西沿女儿墙收口
  pushBox(solid, geos, 2445.0, 2716.0, yRoof, yRoof + 1.35, -1754.2, -1752.4, ROOF_PARAPET);
  pushBox(solid, geos, 2721.2, 2722.6, yRoof, yRoof + 1.45, -1849.2, -1760.5, ROOF_PARAPET);

  // -------------------------------------------------------------------------
  // B. 北立面（-Z，朝康顺路）：标志性 3D 雕塑波浪银灰铝板幕墙 + 双道玫红琥珀菱格流带
  // -------------------------------------------------------------------------
  const ARCH_N_CX = 2689.5;
  const ARCH_N_HALF_W = 14.5; // 拱门总宽 29m
  const ARCH_N_H = 14.8;      // 拱顶高度 14.8m

  /** 计算北立面雕塑外壳上任意点 (x, y) 的外表面坐标（真实 3D 曲面隆起） */
  function evalNorthWaveWall(x, yLocal) {
    const { zLine, topH, prowT } = evalNorthWaveProfile(x);
    const vNorm = clamp01((yLocal - 4.8) / Math.max(1, topH - 4.8));

    // 中部向外柔和饱满鼓出（+0.9m~2.1m，形成实景中极具雕塑感的波浪腹面！）
    const bellyBulge = (0.75 + 1.35 * prowT) * Math.sin(vNorm * Math.PI);
    // 顶部波峰轻微前探，增强立面张力
    const crestCant = 0.75 * prowT * Math.pow(vNorm, 2.2);
    // 沿立面斜向暗涌波纹（对应铝板斜格曲面起伏）
    const ripple = 0.28 * Math.sin(x * 0.095 + yLocal * 0.22);

    const z = zLine - bellyBulge - crestCant - ripple;
    // 近似外法线（主要朝 -Z，在波峰过渡段略偏东 +X）
    const dzdx = (evalNorthWaveProfile(x + 1.0).zLine - evalNorthWaveProfile(x - 1.0).zLine) * 0.5;
    return { x, y: yGround + yLocal, z, nx: dzdx, nz: -1.0 };
  }

  // B1) 北立面中/西段主波浪铝板壳（X ∈ [2470.2 .. 2675.0]，完整实心闭合 3D 壳体！）
  {
    const xStart = 2470.2;
    const xEnd = 2675.2;
    const waveMainGeo = makeClosedWaveShellGeo(
      52,
      8,
      (u, v) => {
        const x = xStart + u * (xEnd - xStart);
        const { topH } = evalNorthWaveProfile(x);
        // 底部自 y = 4.9m 挑起（为 1F 商业橱窗与大门留出净空）
        const yBot = 4.9 + 0.65 * Math.sin(u * Math.PI * 1.4);
        const yLoc = yBot + v * (topH - yBot);
        return evalNorthWaveWall(x, yLoc);
      },
      1.75,
      (i, j, tri) => {
        // 斜向分格菱面银灰明暗跳色，让赛璐璐光影自然勾勒铝板折面！
        const diag = (i + j + tri) % 4;
        if (j === 7) return SILVER_FACET_HI;
        return diag === 0 ? SILVER_FACET_B : diag === 2 ? SILVER_FACET_C : SILVER_FACET_A;
      }
    );
    tempGeos.push(waveMainGeo);
    solid.push({ geo: waveMainGeo, color: 0xffffff });
  }

  // B2) 北立面东段大拱门上方与右侧波浪铝板翼（X ∈ [2674.8 .. 2723.5]，自动沿半圆拱门上缘避让镂空！）
  {
    const xStart = 2674.8;
    const xEnd = 2723.4;
    const waveEastGeo = makeClosedWaveShellGeo(
      24,
      6,
      (u, v) => {
        const x = xStart + u * (xEnd - xStart);
        const { topH } = evalNorthWaveProfile(x);
        const dx = (x - ARCH_N_CX) / ARCH_N_HALF_W;
        let yBot = 4.9;
        if (Math.abs(dx) < 1.0) {
          // 紧贴白色大拱门外弧上缘起墙，绝不遮挡半圆拱门！
          yBot = Math.max(4.9, ARCH_N_H * Math.sqrt(Math.max(0, 1 - dx * dx)) + 0.35);
        }
        const yLoc = yBot + v * Math.max(1.2, topH - yBot);
        return evalNorthWaveWall(x, yLoc);
      },
      1.65,
      (i, j, tri) => {
        const diag = (i + j + tri) % 4;
        return diag === 0 ? SILVER_FACET_B : diag === 2 ? SILVER_FACET_C : SILVER_FACET_A;
      }
    );
    tempGeos.push(waveEastGeo);
    solid.push({ geo: waveEastGeo, color: 0xffffff });
  }

  // B3) 北立面标志性「白色半圆肋拱大拱门主入口」（X = 2689.5, 宽 29m, 高 14.8m）
  {
    const archZOuter = MALL_Z_NORTH_EAST - 1.35; // -1849.85
    const archZInner = MALL_Z_NORTH_EAST + 4.4;  // -1844.1（6m 深退门厅景深！）
    const segs = 16;

    // 半圆白拱筒外壳与立体白肋（上半高空部分放 overhang 避让通行，底脚实墩放 solid obstacle=true！）
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI;
      const a1 = ((s + 1) / segs) * Math.PI;
      const am = (a0 + a1) * 0.5;
      const x0 = ARCH_N_CX - Math.cos(a0) * ARCH_N_HALF_W;
      const y0 = Math.sin(a0) * ARCH_N_H;
      const x1 = ARCH_N_CX - Math.cos(a1) * ARCH_N_HALF_W;
      const y1 = Math.sin(a1) * ARCH_N_H;
      const xm = (x0 + x1) * 0.5;
      const ym = (y0 + y1) * 0.5;
      const segLen = Math.hypot(x1 - x0, y1 - y0) + 0.16;
      const rotZ = Math.atan2(y1 - y0, x1 - x0);
      const isLowFoot = ym < 4.4;
      const targetBucket = isLowFoot ? solid : overhang;

      // 白色厚重拱壳段
      pushRotBox(
        targetBucket, geos,
        xm, yGround + ym, (archZOuter + archZInner) * 0.5,
        segLen, 0.78, (archZInner - archZOuter),
        0, ARCH_WHITE, 0, rotZ
      );
      // 拱面外沿凸出纯白放射肋条（还原照片中雪白拱壳上的精细径向肋纹！）
      pushRotBox(
        targetBucket, geos,
        xm, yGround + ym, archZOuter - 0.16,
        segLen * 0.96, 1.02, 0.42,
        0, ARCH_RIB_WHITE, 0, rotZ
      );
      // 拱腹暖金暗藏洗墙灯带（仅高空段）
      if (!isLowFoot && s >= 2 && s <= segs - 3) {
        pushRotBox(
          emissive, geos,
          xm, yGround + ym - 0.46, archZOuter + 0.55,
          segLen * 0.84, 0.16, 0.24,
          0, LED_WARM, 0, rotZ
        );
      }
    }

    // 拱门两侧落地实心入口石材门墩（obstacle=true，高 5.0m 稳固撑起白拱脚）
    pushBox(solid, geos, ARCH_N_CX - ARCH_N_HALF_W - 1.3, ARCH_N_CX - ARCH_N_HALF_W + 0.7, yFoot, yGround + 5.0, archZOuter - 0.3, archZInner + 0.6, ARCH_RIB_WHITE);
    pushBox(solid, geos, ARCH_N_CX + ARCH_N_HALF_W - 0.7, ARCH_N_CX + ARCH_N_HALF_W + 1.3, yFoot, yGround + 5.0, archZOuter - 0.3, archZInner + 0.6, ARCH_RIB_WHITE);

    // 拱门内深退暗灰幕墙玻璃主门厅（glass obstacle=true，退在 archZInner 处）
    pushBox(glass, geos, ARCH_N_CX - ARCH_N_HALF_W + 0.8, ARCH_N_CX + ARCH_N_HALF_W - 0.8, yGround + 0.1, yGround + ARCH_N_H - 1.2, archZInner - 0.45, archZInner + 0.25, RETAIL_GLASS);
    // 门厅黑钢横竖门框与自动旋转门立挺
    for (let dx = -10.5; dx <= 10.5; dx += 3.5) {
      pushBox(solid, geos, ARCH_N_CX + dx - 0.14, ARCH_N_CX + dx + 0.14, yGround, yGround + 11.5, archZInner - 0.6, archZInner - 0.15, DARK_FRAME);
    }
    pushBox(solid, geos, ARCH_N_CX - 12.8, ARCH_N_CX + 12.8, yGround + 4.35, yGround + 4.75, archZInner - 0.7, archZInner, DARK_FRAME);
    pushBox(solid, geos, ARCH_N_CX - 11.2, ARCH_N_CX + 11.2, yGround + 8.4, yGround + 8.75, archZInner - 0.65, archZInner, DARK_FRAME);

    // 入口悬挑深色门头雨棚（位于 y = 4.65m，高空 overhang obstacle=false，玩家自由穿行！）+ 发光门头牌
    pushBox(overhang, geos, ARCH_N_CX - 10.8, ARCH_N_CX + 10.8, yGround + 4.45, yGround + 5.25, archZOuter - 0.4, archZInner - 0.2, DARK_FRAME);
    pushBox(emissive, geos, ARCH_N_CX - 9.8, ARCH_N_CX + 9.8, yGround + 4.36, yGround + 4.46, archZOuter + 0.2, archZOuter + 0.9, LED_WARM);
    pushSignQuad(signBuf, ARCH_N_CX, yGround + 4.86, archZOuter - 0.44, 0, -1, 14.2, 1.55, WANDA_SIGN_UV.archHeader);
  }

  // B4) 北立面双道标志性「玫红 → 珊瑚 → 香槟金」炫彩菱形马赛克流带（1:1 复刻照片视觉灵魂！）
  //   1) 上沿长波浪马赛克带（从中央波峰 X=2660 一路扫至西端 X=2476）
  pushCurvedRibbonToBuf(
    mosaicBuf,
    46,
    3,
    (u, v) => {
      const x = 2476.0 + u * (2660.0 - 2476.0);
      const { topH } = evalNorthWaveProfile(x);
      // 随波浪在东波峰变宽、中段流畅收束，完全吻合实景图顶部玫红→暖金渐宽飘带！
      const bandH = 3.2 + 2.3 * Math.sin(u * Math.PI * 0.92 + 0.25);
      const yTop = topH - 0.45 - 0.4 * (1 - u);
      const yLoc = yTop - bandH + v * bandH;
      const p = evalNorthWaveWall(x, yLoc);
      return { x: p.x, y: p.y, z: p.z - 0.16, nx: p.nx, nz: p.nz };
    },
    3.6
  );
  //   2) 下沿波浪雨棚马赛克带（X ∈ [2562 .. 2666]，紧贴 1F 底商上方如波浪裙摆展开！）
  pushCurvedRibbonToBuf(
    mosaicBuf,
    32,
    3,
    (u, v) => {
      const x = 2562.0 + u * (2666.0 - 2562.0);
      const bandH = 2.6 + 2.2 * Math.sin(u * Math.PI);
      const yBot = 5.15;
      const yLoc = yBot + v * bandH;
      const p = evalNorthWaveWall(x, yLoc);
      // 下檐向北多探出 0.45m 形成飘逸弧形门廊檐裙
      const flare = (1 - v) * 0.65 * Math.sin(u * Math.PI);
      return { x: p.x, y: p.y, z: p.z - 0.22 - flare, nx: p.nx, nz: p.nz };
    },
    2.2
  );
  //   3) 东角顶部玫红马赛克转角光带（照片左上角东翼转角可见的一抹玫红菱格！）
  pushCurvedRibbonToBuf(
    mosaicBuf,
    10,
    2,
    (u, v) => {
      const x = 2705.0 + u * (2723.0 - 2705.0);
      const { topH } = evalNorthWaveProfile(x);
      const bandH = 2.8 + 1.6 * u;
      const yLoc = topH - 0.35 - bandH + v * bandH;
      const p = evalNorthWaveWall(x, yLoc);
      return { x: p.x, y: p.y, z: p.z - 0.16, nx: p.nx, nz: p.nz };
    },
    0.75
  );

  // 波浪顶沿与下檐纤细自发光灯槽（白天淡雅，夜幕勾勒流畅建筑波浪轮廓）
  for (let i = 0; i < 36; i++) {
    const x0 = 2476.0 + (i / 36) * (2662.0 - 2476.0);
    const x1 = 2476.0 + ((i + 1) / 36) * (2662.0 - 2476.0);
    const xm = (x0 + x1) * 0.5;
    const { topH } = evalNorthWaveProfile(xm);
    const pTop = evalNorthWaveWall(xm, topH - 0.22);
    const pBot = evalNorthWaveWall(xm, 5.1);
    pushBox(emissive, geos, x0, x1, pTop.y - 0.14, pTop.y + 0.14, pTop.z - 0.28, pTop.z - 0.08, LED_PINK_GOLD);
    if (xm >= 2560) {
      pushBox(emissive, geos, x0, x1, pBot.y - 0.12, pBot.y + 0.12, pBot.z - 0.32, pBot.z - 0.12, LED_WARM);
    }
  }

  // B5) 北立面 1F 连续通透底商玻璃橱窗 + 实体立柱 + 高清店铺招牌（X ∈ [2472 .. 2666] & [2706 .. 2722]）
  {
    // 中西段 1F 商业橱窗（退于波浪裙底内侧，Z ≈ -1867.0）
    const zShop = MALL_Z_NORTH_MAIN + 1.3;
    pushBox(glass, geos, 2472.5, 2664.5, yGround + 0.12, yRetailTop - 0.45, zShop - 0.35, zShop + 0.35, RETAIL_GLASS);
    // 1F 实体分隔结构柱（每 12m 一根，obstacle=true）
    for (let px = 2474.0; px <= 2664.0; px += 12.0) {
      pushBox(solid, geos, px - 0.42, px + 0.42, yFoot, yRetailTop + 0.2, zShop - 0.65, zShop + 0.35, DARK_FRAME);
    }
    // 1F 底部高亮商业店招横幅（贴于 zShop 前沿，对应实景图底部红/白/蓝/KTV 商铺招牌！）
    const shopCenters = [2648, 2624, 2600, 2576, 2552, 2528, 2504, 2484];
    for (let k = 0; k < shopCenters.length; k++) {
      const sx = shopCenters[k];
      const uv = k % 2 === 0 ? WANDA_SIGN_UV.retailFasciaA : WANDA_SIGN_UV.retailFasciaB;
      pushSignQuad(signBuf, sx, yGround + 3.85, zShop - 0.72, 0, -1, 18.5, 1.55, uv);
    }
    // 东翼拱门东侧 1F 小商铺橱窗
    pushBox(glass, geos, 2705.2, 2721.8, yGround + 0.12, yRetailTop - 0.45, MALL_Z_NORTH_EAST + 0.2, MALL_Z_NORTH_EAST + 0.85, RETAIL_GLASS);
    pushSignQuad(signBuf, 2713.5, yGround + 3.85, MALL_Z_NORTH_EAST - 0.12, 0, -1, 14.0, 1.45, WANDA_SIGN_UV.retailFasciaA);
  }

  // B6) 北立面标志性招牌集群（位置 1:1 对齐 vr_zone_b_chengzhong_wanda.png！）
  {
    // 1) 屋顶正中拱门上方鲜红立体「万达广场 WANDA PLAZA」
    const roofSignX = ARCH_N_CX;
    const roofSignY = yRoof + 3.0;
    const roofSignZ = MALL_Z_NORTH_EAST - 0.85;
    pushBox(overhang, geos, roofSignX - 13.8, roofSignX + 13.8, roofSignY - 2.65, roofSignY + 2.65, roofSignZ, roofSignZ + 0.95, ARCH_RIB_WHITE);
    // 屋顶钢构斜撑支架
    for (const dx of [-10, -3.5, 3.5, 10]) {
      pushBox(overhang, geos, roofSignX + dx - 0.25, roofSignX + dx + 0.25, yRoof - 0.1, roofSignY + 2.2, roofSignZ + 0.8, roofSignZ + 1.5, DARK_FRAME);
    }
    pushSignQuad(signBuf, roofSignX, roofSignY, roofSignZ - 0.05, 0, -1, 26.8, 5.1, WANDA_SIGN_UV.wandaRoofRed);

    // 2) 中央波峰前凸面：电光金属蓝「万达影城 IMAX」
    const imaxX = 2642.5;
    const imaxP = evalNorthWaveWall(imaxX, 17.5);
    pushBox(overhang, geos, imaxX - 10.6, imaxX + 10.6, imaxP.y - 2.35, imaxP.y + 2.35, imaxP.z - 0.12, imaxP.z + 0.65, SILVER_FACET_C);
    pushSignQuad(signBuf, imaxX, imaxP.y, imaxP.z - 0.18, 0, -1, 20.6, 4.5, WANDA_SIGN_UV.wandaImax);

    // 3) 中西段：金色「万达宝贝王 KIDSPLACE」+「冠超市」
    const kidsX = 2606.0;
    const kidsP = evalNorthWaveWall(kidsX, 13.2);
    pushBox(overhang, geos, kidsX - 5.4, kidsX + 5.4, kidsP.y - 3.9, kidsP.y + 3.9, kidsP.z - 0.12, kidsP.z + 0.65, SILVER_FACET_C);
    pushSignQuad(signBuf, kidsX, kidsP.y, kidsP.z - 0.18, 0, -1, 10.4, 7.5, WANDA_SIGN_UV.wandaKids);

    // 4) 紧邻宝贝王右侧的三联巨幅品牌广告灯箱（白底时尚 / 暖金美食 / 暗黑运动，1:1 复刻照片！）
    const bbSpecs = [
      { x: 2591.0, uv: WANDA_SIGN_UV.billboardA },
      { x: 2579.2, uv: WANDA_SIGN_UV.billboardB },
      { x: 2567.4, uv: WANDA_SIGN_UV.billboardC },
    ];
    for (const bb of bbSpecs) {
      const p = evalNorthWaveWall(bb.x, 12.6);
      pushBox(overhang, geos, bb.x - 5.1, bb.x + 5.1, p.y - 4.5, p.y + 4.5, p.z - 0.16, p.z + 0.72, DARK_FRAME);
      pushSignQuad(signBuf, bb.x, p.y, p.z - 0.22, 0, -1, 9.6, 8.4, bb.uv);
    }

    // 5) 西段波浪（双塔之间及西塔前）再增设一对品牌大灯箱，保持 286m 长立面节奏充盈
    const westBbs = [
      { x: 2528.0, uv: WANDA_SIGN_UV.billboardB },
      { x: 2515.5, uv: WANDA_SIGN_UV.billboardA },
    ];
    for (const bb of westBbs) {
      const p = evalNorthWaveWall(bb.x, 12.8);
      pushBox(overhang, geos, bb.x - 5.2, bb.x + 5.2, p.y - 4.3, p.y + 4.3, p.z - 0.16, p.z + 0.72, DARK_FRAME);
      pushSignQuad(signBuf, bb.x, p.y, p.z - 0.22, 0, -1, 9.8, 8.0, bb.uv);
    }
  }

  // -------------------------------------------------------------------------
  // C. 西北 42m 斜切转角 + 西立面（-X，朝东环大道 1 号门主干道！）
  //    无缝延续银灰波浪幕墙、双道玫红琥珀菱格马赛克流带、白色 1 号门拱廊与屋顶红标！
  // -------------------------------------------------------------------------
  {
    // C1) 西北 42m 斜切波浪幕墙：(2470.2, -1868.6) -> (2439.0, -1840.8)
    const chDx = MALL_X0 - MALL_NW_CHAMFER_X; // -31.7
    const chDz = MALL_NW_CHAMFER_Z - MALL_Z_NORTH_MAIN; // +27.6
    const chLen = Math.hypot(chDx, chDz);
    const chNx = -chDz / chLen; // ~ -0.656 (-X)
    const chNz = chDx / chLen;  // ~ -0.754 (-Z)

    const evalChamfer = (u, yLocal) => {
      const x0 = MALL_NW_CHAMFER_X + u * chDx;
      const z0 = MALL_Z_NORTH_MAIN + u * chDz;
      const vNorm = clamp01((yLocal - 4.9) / 18.0);
      // 饱满圆润的外凸转角波峰
      const bulge = 1.65 * Math.sin(u * Math.PI) * Math.sin(vNorm * Math.PI) + 0.85 * Math.sin(vNorm * Math.PI);
      return {
        x: x0 + chNx * bulge,
        y: yGround + yLocal,
        z: z0 + chNz * bulge,
        nx: chNx,
        nz: chNz,
      };
    };

    const chamferGeo = makeClosedWaveShellGeo(
      16,
      6,
      (u, v) => {
        const topH = 22.6 + 1.8 * Math.sin(u * Math.PI);
        return evalChamfer(u, 4.9 + v * (topH - 4.9));
      },
      1.75,
      (i, j, tri) => ((i + j + tri) % 3 === 0 ? SILVER_FACET_B : SILVER_FACET_A)
    );
    tempGeos.push(chamferGeo);
    solid.push({ geo: chamferGeo, color: 0xffffff });

    // 西北斜切面顶部与底部炫彩马赛克流带
    pushCurvedRibbonToBuf(
      mosaicBuf,
      14,
      2,
      (u, v) => {
        const topH = 22.6 + 1.8 * Math.sin(u * Math.PI);
        const yLoc = topH - 3.6 + v * 3.1;
        const p = evalChamfer(u, yLoc);
        return { x: p.x + chNx * 0.16, y: p.y, z: p.z + chNz * 0.16, nx: chNx, nz: chNz };
      },
      1.2
    );

    // 西北斜切 1F 玻璃幕墙与结构立柱
    const midChX = (MALL_NW_CHAMFER_X + MALL_X0) * 0.5 - chNx * 1.4;
    const midChZ = (MALL_Z_NORTH_MAIN + MALL_NW_CHAMFER_Z) * 0.5 - chNz * 1.4;
    const chYaw = Math.atan2(-chDx, -chDz);
    pushRotBox(glass, geos, midChX, yGround + 2.55, midChZ, 0.5, 4.8, chLen - 2.0, chYaw, RETAIL_GLASS);

    // C2) 西立面（X = 2438.5，Z ∈ [-1840.8 .. -1761.0]，面朝东环大道！）
    const ARCH_W_CZ = -1801.0;
    const ARCH_W_HALF = 11.5;
    const ARCH_W_H = 13.6;

    const evalWestWave = (z, yLocal) => {
      const u = clamp01((z - MALL_NW_CHAMFER_Z) / (-1761.0 - MALL_NW_CHAMFER_Z));
      const vNorm = clamp01((yLocal - 4.9) / 18.5);
      const bulge = 1.45 * Math.sin(vNorm * Math.PI) + 0.65 * Math.sin(u * Math.PI * 2.0);
      const ripple = 0.22 * Math.sin(z * 0.11 + yLocal * 0.2);
      return {
        x: MALL_X0 - 0.8 - bulge - ripple,
        y: yGround + yLocal,
        z,
        nx: -1.0,
        nz: 0.0,
      };
    };

    const westWaveGeo = makeClosedWaveShellGeo(
      26,
      6,
      (u, v) => {
        const z = MALL_NW_CHAMFER_Z + u * (-1761.0 - MALL_NW_CHAMFER_Z);
        const topH = 22.8 + 1.8 * Math.sin(u * Math.PI);
        const dz = (z - ARCH_W_CZ) / ARCH_W_HALF;
        let yBot = 4.9;
        if (Math.abs(dz) < 1.0) {
          yBot = Math.max(4.9, ARCH_W_H * Math.sqrt(Math.max(0, 1 - dz * dz)) + 0.3);
        }
        return evalWestWave(z, yBot + v * Math.max(1.2, topH - yBot));
      },
      1.7,
      (i, j, tri) => {
        const d = (i + j + tri) % 4;
        return j === 5 ? SILVER_FACET_HI : d === 0 ? SILVER_FACET_B : d === 2 ? SILVER_FACET_C : SILVER_FACET_A;
      }
    );
    tempGeos.push(westWaveGeo);
    solid.push({ geo: westWaveGeo, color: 0xffffff });

    // 西立面顶部炫彩马赛克流带（让东环大道车辆一眼认出万达广场！）
    pushCurvedRibbonToBuf(
      mosaicBuf,
      20,
      2,
      (u, v) => {
        const z = -1838.0 + u * (-1764.0 - -1838.0);
        const topH = 22.8 + 1.8 * Math.sin(u * Math.PI);
        const yLoc = topH - 3.6 + v * 3.1;
        const p = evalWestWave(z, yLoc);
        return { x: p.x - 0.16, y: p.y, z: p.z, nx: -1.0, nz: 0.0 };
      },
      2.0
    );

    // 西立面 1 号门白色半圆大拱门（朝东环大道 -X）
    const archWOuterX = MALL_X0 - 1.45;
    const archWInnerX = MALL_X0 + 3.6;
    const wSegs = 14;
    for (let s = 0; s < wSegs; s++) {
      const a0 = (s / wSegs) * Math.PI;
      const a1 = ((s + 1) / wSegs) * Math.PI;
      const z0 = ARCH_W_CZ - Math.cos(a0) * ARCH_W_HALF;
      const y0 = Math.sin(a0) * ARCH_W_H;
      const z1 = ARCH_W_CZ - Math.cos(a1) * ARCH_W_HALF;
      const y1 = Math.sin(a1) * ARCH_W_H;
      const zm = (z0 + z1) * 0.5;
      const ym = (y0 + y1) * 0.5;
      const segLen = Math.hypot(z1 - z0, y1 - y0) + 0.16;
      const rotX = -Math.atan2(y1 - y0, z1 - z0);
      const target = ym < 4.4 ? solid : overhang;
      pushRotBox(
        target, geos,
        (archWOuterX + archWInnerX) * 0.5, yGround + ym, zm,
        archWInnerX - archWOuterX, 0.75, segLen,
        0, ARCH_WHITE, rotX, 0
      );
      pushRotBox(
        target, geos,
        archWOuterX - 0.14, yGround + ym, zm,
        0.38, 0.96, segLen * 0.95,
        0, ARCH_RIB_WHITE, rotX, 0
      );
    }
    // 1 号门落地石墩、深退暗玻璃大门与高空门头雨棚
    pushBox(solid, geos, archWOuterX - 0.25, archWInnerX + 0.4, yFoot, yGround + 4.8, ARCH_W_CZ - ARCH_W_HALF - 1.1, ARCH_W_CZ - ARCH_W_HALF + 0.6, ARCH_RIB_WHITE);
    pushBox(solid, geos, archWOuterX - 0.25, archWInnerX + 0.4, yFoot, yGround + 4.8, ARCH_W_CZ + ARCH_W_HALF - 0.6, ARCH_W_CZ + ARCH_W_HALF + 1.1, ARCH_RIB_WHITE);
    pushBox(glass, geos, archWInnerX - 0.4, archWInnerX + 0.3, yGround + 0.12, yGround + ARCH_W_H - 1.0, ARCH_W_CZ - ARCH_W_HALF + 0.6, ARCH_W_CZ + ARCH_W_HALF - 0.6, RETAIL_GLASS);
    pushBox(overhang, geos, archWOuterX - 0.5, archWInnerX - 0.2, yGround + 4.45, yGround + 5.2, ARCH_W_CZ - 8.6, ARCH_W_CZ + 8.6, DARK_FRAME);
    pushSignQuad(signBuf, archWOuterX - 0.54, yGround + 4.84, ARCH_W_CZ, -1, 0, 12.6, 1.45, WANDA_SIGN_UV.gate1Header);

    // 西立面 1F 底商橱窗、招牌与上层屋顶红标「万达广场 WANDA PLAZA」
    pushBox(glass, geos, MALL_X0 - 0.3, MALL_X0 + 0.4, yGround + 0.12, yRetailTop - 0.45, -1839.0, ARCH_W_CZ - ARCH_W_HALF - 1.2, RETAIL_GLASS);
    pushBox(glass, geos, MALL_X0 - 0.3, MALL_X0 + 0.4, yGround + 0.12, yRetailTop - 0.45, ARCH_W_CZ + ARCH_W_HALF + 1.2, -1762.5, RETAIL_GLASS);
    pushSignQuad(signBuf, MALL_X0 - 0.42, yGround + 3.85, -1826.5, -1, 0, 18.0, 1.5, WANDA_SIGN_UV.retailFasciaA);
    pushSignQuad(signBuf, MALL_X0 - 0.42, yGround + 3.85, -1776.5, -1, 0, 18.0, 1.5, WANDA_SIGN_UV.retailFasciaB);

    // 西立面 2 块品牌大灯箱 + 屋顶朝东环大道红标
    const wBb1 = evalWestWave(-1825.5, 13.0);
    const wBb2 = evalWestWave(-1776.5, 13.0);
    pushBox(overhang, geos, wBb1.x - 0.18, wBb1.x + 0.65, wBb1.y - 4.2, wBb1.y + 4.2, -1830.5, -1820.5, DARK_FRAME);
    pushSignQuad(signBuf, wBb1.x - 0.24, wBb1.y, -1825.5, -1, 0, 9.4, 7.8, WANDA_SIGN_UV.billboardA);
    pushBox(overhang, geos, wBb2.x - 0.18, wBb2.x + 0.65, wBb2.y - 4.2, wBb2.y + 4.2, -1781.5, -1771.5, DARK_FRAME);
    pushSignQuad(signBuf, wBb2.x - 0.24, wBb2.y, -1776.5, -1, 0, 9.4, 7.8, WANDA_SIGN_UV.billboardC);

    // 西屋顶鲜红「万达广场 WANDA PLAZA」
    pushBox(overhang, geos, MALL_X0 - 1.1, MALL_X0 - 0.15, yRoof + 0.3, yRoof + 5.6, ARCH_W_CZ - 12.8, ARCH_W_CZ + 12.8, ARCH_RIB_WHITE);
    pushSignQuad(signBuf, MALL_X0 - 1.15, yRoof + 2.95, ARCH_W_CZ, -1, 0, 24.6, 4.9, WANDA_SIGN_UV.wandaRoofRed);
  }

  // -------------------------------------------------------------------------
  // D. 南立面（朝万达金街 b#9984）& 东立面：现代商铺街面与金属分格墙
  // -------------------------------------------------------------------------
  {
    // 南立面 1F-2F 金街商业橱窗与遮阳挑檐
    pushBox(glass, geos, 2462.0, 2710.0, yGround + 0.15, yGround + 7.2, MALL_Z_SOUTH - 0.6, MALL_Z_SOUTH + 0.1, RETAIL_GLASS);
    for (let x = 2464.0; x <= 2708.0; x += 14.0) {
      pushBox(solid, geos, x - 0.45, x + 0.45, yFoot, yRoof, MALL_Z_SOUTH - 0.8, MALL_Z_SOUTH + 0.25, SILVER_FACET_C);
    }
    pushBox(overhang, geos, 2460.0, 2712.0, yGround + 7.2, yGround + 7.75, MALL_Z_SOUTH - 0.2, MALL_Z_SOUTH + 1.6, DARK_FRAME);
    // 南立面上部横向铝板装饰腰线
    for (const ly of [11.8, 16.4, 20.8]) {
      pushBox(solid, geos, 2450.0, 2714.0, yGround + ly - 0.22, yGround + ly + 0.22, MALL_Z_SOUTH - 0.35, MALL_Z_SOUTH + 0.28, SILVER_FACET_HI);
    }

    // 东立面（X = 2722.4，Z ∈ [-1849 .. -1761]）1F 店面与竖向格栅装饰带
    pushBox(glass, geos, 2722.0, 2722.9, yGround + 0.15, yGround + 6.4, -1844.0, -1764.0, RETAIL_GLASS);
    for (let z = -1844.0; z <= -1764.0; z += 10.0) {
      pushBox(solid, geos, 2721.8, 2723.15, yFoot, yRoof, z - 0.4, z + 0.4, SILVER_FACET_C);
    }
    pushBox(overhang, geos, 2722.2, 2723.9, yGround + 6.4, yGround + 6.95, -1846.0, -1762.0, DARK_FRAME);
  }

  // -------------------------------------------------------------------------
  // E. 屋顶实景采光天窗 + 集群 HVAC 空调冷却塔与设备管廊（航拍极高辨识度！）
  // -------------------------------------------------------------------------
  {
    // 1) 室内主中庭双段长条形采光玻璃天窗（浅青绿磨砂玻璃 + 白铝骨架）
    const skylights = [
      { x0: 2478.0, x1: 2560.0, z0: -1816.0, z1: -1802.0 },
      { x0: 2592.0, x1: 2694.0, z0: -1816.0, z1: -1802.0 },
      { x0: 2628.0, x1: 2678.0, z0: -1838.0, z1: -1826.0 },
    ];
    for (const sk of skylights) {
      pushBox(solid, geos, sk.x0, sk.x1, yRoof + 0.1, yRoof + 1.15, sk.z0, sk.z1, ROOF_PARAPET);
      pushBox(glass, geos, sk.x0 + 0.9, sk.x1 - 0.9, yRoof + 1.1, yRoof + 2.05, sk.z0 + 0.9, sk.z1 - 0.9, SKYLIGHT_GLASS);
      // 天窗横向肋条
      for (let rx = sk.x0 + 6.0; rx < sk.x1 - 3.0; rx += 7.5) {
        pushBox(solid, geos, rx - 0.2, rx + 0.2, yRoof + 1.95, yRoof + 2.25, sk.z0 + 0.5, sk.z1 - 0.5, ROOF_PARAPET);
      }
    }

    // 2) 中央圆拱采光罩（位于东西主中庭交汇处）
    pushCyl(solid, geos, 2576.0, yRoof + 0.1, yRoof + 1.4, -1809.0, 9.2, ROOF_PARAPET, true);
    pushCyl(glass, geos, 2576.0, yRoof + 1.35, yRoof + 2.6, -1809.0, 8.2, SKYLIGHT_GLASS, true);

    // 3) 集群式 HVAC 设备间、冷却塔、风管与排烟机组（1:1 呼应 vr_zone_b_chengzhong_wanda.png 屋面肌理）
    const hvacBoxes = [
      [2618, 2650, -1790, -1772, 2.8, HVAC_LIGHT],
      [2662, 2698, -1788, -1770, 2.6, HVAC_LIGHT],
      [2528, 2562, -1790, -1772, 2.9, HVAC_LIGHT],
      [2472, 2504, -1792, -1774, 2.5, HVAC_MID],
      [2524, 2558, -1846, -1832, 3.0, HVAC_LIGHT],
      [2618, 2654, -1854, -1842, 2.6, HVAC_MID],
      [2680, 2712, -1828, -1816, 2.4, HVAC_LIGHT],
      [2452, 2472, -1824, -1802, 2.6, HVAC_MID],
    ];
    for (const [x0, x1, z0, z1, h, col] of hvacBoxes) {
      pushBox(solid, geos, x0, x1, yRoof + 0.15, yRoof + h, z0, z1, col);
      // 顶部百叶罩壳与暖铜色管廊细节
      pushBox(solid, geos, x0 + 1.5, x1 - 1.5, yRoof + h, yRoof + h + 0.55, z0 + 1.8, z1 - 1.8, DARK_FRAME);
      pushBox(solid, geos, x0 - 2.0, x1 + 2.0, yRoof + 0.5, yRoof + 1.2, z1 + 0.8, z1 + 2.1, HVAC_RUST);
    }

    // 圆形冷却塔阵列
    const coolingTowers = [
      [2664, -1796], [2671, -1796], [2678, -1796],
      [2536, -1796], [2543, -1796], [2550, -1796],
      [2482, -1822], [2489, -1822],
    ];
    for (const [cx, cz] of coolingTowers) {
      pushCyl(solid, geos, cx, yRoof + 0.15, yRoof + 2.8, cz, 2.2, HVAC_LIGHT, false);
      pushCyl(solid, geos, cx, yRoof + 2.8, yRoof + 3.15, cz, 1.55, DARK_FRAME, false);
    }
  }
}

// ---------------------------------------------------------------------------
// 5. 双子地标条纹写字楼（b#10165 西塔 & b#10166 东塔，h = 140m，35.2m × 35.3m）
//    1:1 复刻 vr_zone_b_chengzhong_wanda.png 白色立体交错水平百叶 + 深蓝灰幕墙 + 红标顶冠！
// ---------------------------------------------------------------------------

function buildTwinOfficeTowers(baseY, geos, buckets, signBuf) {
  const towerSolid = buckets.towersSolid;
  const glass = buckets.glass;
  const emissive = buckets.emissive;

  const LOUVER_WHITE   = 0xf3f5f8;
  const LOUVER_STEP    = 0xe4eaf1;
  const LOUVER_MECH    = 0xd2dae4;
  const CORE_NAVY      = 0x1c2f42;
  const GLASS_BLUE_A   = 0x26435e;
  const GLASS_BLUE_B   = 0x1e3850;
  const MULLION_DARK   = 0x243342;
  const CROWN_WHITE    = 0xf5f7fa;
  const CROWN_DARK     = 0x2b3642;
  const BEACON_RED     = 0xff3b3b;
  const WINDOW_WARM    = 0xffd382;

  const yFoot = baseY - 1.4;
  const yStart = baseY + MALL_ROOF_H + 1.4; // 略高于波浪铝板顶冠（25.0m）无缝破出，杜绝与波浪幕墙任何交错穿模！

  for (let tIdx = 0; tIdx < TOWER_SPECS.length; tIdx++) {
    const t = TOWER_SPECS[tIdx];
    const cx = (t.x0 + t.x1) * 0.5;
    const cz = (t.z0 + t.z1) * 0.5;
    const w = t.x1 - t.x0; // ~35.2m
    const d = t.z1 - t.z0; // ~35.2m
    const yTop = baseY + t.height; // baseY + 140.0
    const yShaftTop = yTop - 5.2;  // 134.8m 写字楼主体檐口，上方 5.2m 为机械冠层

    // 1) 实心核心筒（直扎地下至屋顶，杜绝任何缝隙透光）
    pushBox(towerSolid, geos, t.x0 + 0.7, t.x1 - 0.7, yFoot, yShaftTop, t.z0 + 0.7, t.z1 - 0.7, CORE_NAVY);

    // 2) 四周深蓝灰连续幕墙玻璃体块（外退 0.25m 于白色水平百叶内侧）
    pushBox(glass, geos, t.x0 + 0.25, t.x1 - 0.25, yStart, yShaftTop - 0.4, t.z0 + 0.25, t.z0 + 0.8, GLASS_BLUE_A);
    pushBox(glass, geos, t.x0 + 0.25, t.x1 - 0.25, yStart, yShaftTop - 0.4, t.z1 - 0.8, t.z1 - 0.25, GLASS_BLUE_B);
    pushBox(glass, geos, t.x0 + 0.25, t.x0 + 0.8, yStart, yShaftTop - 0.4, t.z0 + 0.25, t.z1 - 0.25, GLASS_BLUE_B);
    pushBox(glass, geos, t.x1 - 0.8, t.x1 - 0.25, yStart, yShaftTop - 0.4, t.z0 + 0.25, t.z1 - 0.25, GLASS_BLUE_A);

    // 四面竖向深灰铝合金立挺（清晰切分写字楼 7 跨玻璃幕墙）
    const mullionCount = 7;
    for (let m = 1; m < mullionCount; m++) {
      const mx = t.x0 + (w * m) / mullionCount;
      const mz = t.z0 + (d * m) / mullionCount;
      pushBox(towerSolid, geos, mx - 0.16, mx + 0.16, yStart, yShaftTop - 0.4, t.z0 + 0.12, t.z0 + 0.55, MULLION_DARK);
      pushBox(towerSolid, geos, mx - 0.16, mx + 0.16, yStart, yShaftTop - 0.4, t.z1 - 0.55, t.z1 - 0.12, MULLION_DARK);
      pushBox(towerSolid, geos, t.x0 + 0.12, t.x0 + 0.55, yStart, yShaftTop - 0.4, mz - 0.16, mz + 0.16, MULLION_DARK);
      pushBox(towerSolid, geos, t.x1 - 0.55, t.x1 - 0.12, yStart, yShaftTop - 0.4, mz - 0.16, mz + 0.16, MULLION_DARK);
    }

    // 3) 28 层标志性纯白水平出挑百叶腰带（带实景照片中的错落阶梯波浪凹凸节奏！）
    const floorPitch = 3.92;
    const numBands = Math.floor((yShaftTop - (yStart + 2.2)) / floorPitch);
    for (let fl = 0; fl <= numBands; fl++) {
      const fy = yStart + 2.2 + fl * floorPitch;
      if (fy > yShaftTop - 0.5) break;
      const isMech = fl > 0 && fl % 9 === 0;
      const bandH = isMech ? 1.85 : 1.48;
      const out = isMech ? 0.65 : 0.48;
      const bandCol = isMech ? LOUVER_MECH : LOUVER_WHITE;

      // 四周贯通纯白水平百叶主带
      pushBox(towerSolid, geos, t.x0 - out, t.x1 + out, fy - bandH * 0.5, fy + bandH * 0.5, t.z0 - out, t.z0 + 0.35, bandCol);
      pushBox(towerSolid, geos, t.x0 - out, t.x1 + out, fy - bandH * 0.5, fy + bandH * 0.5, t.z1 - 0.35, t.z1 + out, bandCol);
      pushBox(towerSolid, geos, t.x0 - out, t.x0 + 0.35, fy - bandH * 0.5, fy + bandH * 0.5, t.z0 - out, t.z1 + out, bandCol);
      pushBox(towerSolid, geos, t.x1 - 0.35, t.x1 + out, fy - bandH * 0.5, fy + bandH * 0.5, t.z0 - out, t.z1 + out, bandCol);

      // 实景标志性错落波浪凸块（每一层沿水平微妙平移的 2 段加深挑板，1:1 复刻照片中白色条带的动态编织感！）
      if (!isMech && fl < numBands - 2) {
        const shift = Math.sin(fl * 0.72 + tIdx * 1.4) * 5.2;
        const ribW = 11.5;
        const rxA0 = Math.max(t.x0 + 1.0, cx - 10.5 + shift * 0.6);
        const rxA1 = Math.min(t.x1 - 1.0, rxA0 + ribW);
        pushBox(towerSolid, geos, rxA0, rxA1, fy - bandH * 0.58, fy + bandH * 0.58, t.z0 - out - 0.34, t.z0 - out + 0.05, LOUVER_STEP);
        pushBox(towerSolid, geos, rxA0, rxA1, fy - bandH * 0.58, fy + bandH * 0.58, t.z1 + out - 0.05, t.z1 + out + 0.34, LOUVER_STEP);

        const rzA0 = Math.max(t.z0 + 1.0, cz - 10.5 - shift * 0.6);
        const rzA1 = Math.min(t.z1 - 1.0, rzA0 + ribW);
        pushBox(towerSolid, geos, t.x0 - out - 0.34, t.x0 - out + 0.05, fy - bandH * 0.58, fy + bandH * 0.58, rzA0, rzA1, LOUVER_STEP);
        pushBox(towerSolid, geos, t.x1 + out - 0.05, t.x1 + out + 0.34, fy - bandH * 0.58, fy + bandH * 0.58, rzA0, rzA1, LOUVER_STEP);
      }

      // 夜景暖金写字楼亮灯窗口点缀（克制分布，0 动态光源！）
      if ((fl + tIdx * 3) % 3 === 1 && fl < numBands - 3) {
        const winY = fy + floorPitch * 0.5;
        const offsetX = ((fl * 7 + tIdx * 5) % 5 - 2) * 5.2;
        pushBox(emissive, geos, cx + offsetX - 3.6, cx + offsetX + 3.6, winY - 0.68, winY + 0.68, t.z0 + 0.16, t.z0 + 0.24, WINDOW_WARM);
        pushBox(emissive, geos, t.x0 + 0.16, t.x0 + 0.24, winY - 0.68, winY + 0.68, cz + offsetX - 3.6, cz + offsetX + 3.6, WINDOW_WARM);
      }
    }

    // 4) 顶部机械冠层与白色女儿墙框（yShaftTop .. yTop）
    pushBox(towerSolid, geos, t.x0 - 0.55, t.x1 + 0.55, yShaftTop - 0.4, yShaftTop + 2.4, t.z0 - 0.55, t.z0 + 0.7, CROWN_WHITE);
    pushBox(towerSolid, geos, t.x0 - 0.55, t.x1 + 0.55, yShaftTop - 0.4, yShaftTop + 2.4, t.z1 - 0.7, t.z1 + 0.55, CROWN_WHITE);
    pushBox(towerSolid, geos, t.x0 - 0.55, t.x0 + 0.7, yShaftTop - 0.4, yShaftTop + 2.4, t.z0 - 0.55, t.z1 + 0.55, CROWN_WHITE);
    pushBox(towerSolid, geos, t.x1 - 0.7, t.x1 + 0.55, yShaftTop - 0.4, yShaftTop + 2.4, t.z0 - 0.55, t.z1 + 0.55, CROWN_WHITE);
    // 冠层暗色屋面底板 + 内退白色电梯机房核心盒（最高达 140m）
    pushBox(towerSolid, geos, t.x0 + 0.5, t.x1 - 0.5, yShaftTop - 0.2, yShaftTop + 0.6, t.z0 + 0.5, t.z1 - 0.5, CROWN_DARK);
    pushBox(towerSolid, geos, cx - 9.2, cx + 9.2, yShaftTop + 0.4, yTop, cz - 8.8, cz + 8.8, CROWN_WHITE);
    pushBox(towerSolid, geos, cx - 8.4, cx + 8.4, yTop - 1.1, yTop - 0.3, cz - 9.0, cz + 9.0, CROWN_DARK);
    // 冠层四角航空红色警示微光球（纯自发光几何，0 动态光源）
    for (const [bx, bz] of [[t.x0 + 0.3, t.z0 + 0.3], [t.x1 - 0.3, t.z0 + 0.3], [t.x0 + 0.3, t.z1 - 0.3], [t.x1 - 0.3, t.z1 - 0.3]]) {
      pushSphere(emissive, geos, bx, yShaftTop + 2.7, bz, 0.38, 0.38, 0.38, BEACON_RED);
    }

    // 5) 顶部三向鲜红「万达广场 WANDA PLAZA」巨型塔冠标牌（北 -Z / 西 -X / 南 +Z，河东千米可见！）
    const signCy = yShaftTop - 4.2;
    const signW = 24.5;
    const signH = 6.2;
    // 北立面（正对康顺路与 vr_zone_b_chengzhong_wanda.png 视角）
    pushBox(towerSolid, geos, cx - signW * 0.52, cx + signW * 0.52, signCy - signH * 0.52, signCy + signH * 0.52, t.z0 - 0.92, t.z0 - 0.35, CROWN_WHITE);
    pushSignQuad(signBuf, cx, signCy, t.z0 - 0.96, 0, -1, signW, signH, WANDA_SIGN_UV.wandaTowerRed);
    // 西立面（正对东环大道与文昌路方向！）
    pushBox(towerSolid, geos, t.x0 - 0.92, t.x0 - 0.35, signCy - signH * 0.52, signCy + signH * 0.52, cz - signW * 0.52, cz + signW * 0.52, CROWN_WHITE);
    pushSignQuad(signBuf, t.x0 - 0.96, signCy, cz, -1, 0, signW, signH, WANDA_SIGN_UV.wandaTowerRed);
    // 南立面（正对万达华城与文昌路东段远眺）
    pushBox(towerSolid, geos, cx - signW * 0.52, cx + signW * 0.52, signCy - signH * 0.52, signCy + signH * 0.52, t.z1 + 0.35, t.z1 + 0.92, CROWN_WHITE);
    pushSignQuad(signBuf, cx, signCy, t.z1 + 0.96, 0, 1, signW, signH, WANDA_SIGN_UV.wandaTowerRed);
  }
}

// ---------------------------------------------------------------------------
// 6. 可步行前场广场、阶梯入口、弧形浅蓝地下车库坡道、莲花高杆灯、花池、防撞桩与行道树
// ---------------------------------------------------------------------------

/** 构建闭合带地下裙边的可步行石材铺装网格（严格贴合道路弯曲边界，0 浮空、0 侵入车道） */
function buildWalkablePolygonGrid(x0, x1, zMinFn, zMaxFn, nx, nz, yTop, skirtDrop, colorFn) {
  const pos = [];
  const col = [];
  const cTmp = new THREE.Color();

  const gx = [];
  const gz = [];
  for (let j = 0; j <= nz; j++) {
    const rowX = [];
    const rowZ = [];
    const tj = j / nz;
    for (let i = 0; i <= nx; i++) {
      const ti = i / nx;
      const vx = x0 + ti * (x1 - x0);
      const za = typeof zMinFn === 'function' ? zMinFn(vx) : zMinFn;
      const zb = typeof zMaxFn === 'function' ? zMaxFn(vx) : zMaxFn;
      rowX.push(vx);
      rowZ.push(za + tj * (zb - za));
    }
    gx.push(rowX);
    gz.push(rowZ);
  }

  const pushTri = (ax, ay, az, bx, by, bz, cx, cy, cz, hex) => {
    cTmp.setHex(hex);
    pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    col.push(cTmp.r, cTmp.g, cTmp.b, cTmp.r, cTmp.g, cTmp.b, cTmp.r, cTmp.g, cTmp.b);
  };

  // 顶面可行走格网 (+Y CCW)
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const ax = gx[j][i], az = gz[j][i];
      const bx = gx[j][i + 1], bz = gz[j][i + 1];
      const cx = gx[j + 1][i + 1], cz = gz[j + 1][i + 1];
      const dx = gx[j + 1][i], dz = gz[j + 1][i];
      const mx = (ax + bx + cx + dx) * 0.25;
      const mz = (az + bz + cz + dz) * 0.25;
      const hex = colorFn(i, j, mx, mz);
      pushTri(ax, yTop, az, dx, yTop, dz, cx, yTop, cz, hex);
      pushTri(ax, yTop, az, cx, yTop, cz, bx, yTop, bz, hex);
    }
  }

  // 四周地下收口裙墙
  const curbHex = 0x8f8a82;
  const yBot = yTop - skirtDrop;
  for (let i = 0; i < nx; i++) {
    // North edge (j=0)
    pushTri(gx[0][i + 1], yBot, gz[0][i + 1], gx[0][i], yBot, gz[0][i], gx[0][i], yTop, gz[0][i], curbHex);
    pushTri(gx[0][i + 1], yBot, gz[0][i + 1], gx[0][i], yTop, gz[0][i], gx[0][i + 1], yTop, gz[0][i + 1], curbHex);
    // South edge (j=nz)
    pushTri(gx[nz][i], yBot, gz[nz][i], gx[nz][i + 1], yBot, gz[nz][i + 1], gx[nz][i + 1], yTop, gz[nz][i + 1], curbHex);
    pushTri(gx[nz][i], yBot, gz[nz][i], gx[nz][i + 1], yTop, gz[nz][i + 1], gx[nz][i], yTop, gz[nz][i], curbHex);
  }
  for (let j = 0; j < nz; j++) {
    // West edge (i=0)
    pushTri(gx[j][0], yBot, gz[j][0], gx[j + 1][0], yBot, gz[j + 1][0], gx[j + 1][0], yTop, gz[j + 1][0], curbHex);
    pushTri(gx[j][0], yBot, gz[j][0], gx[j + 1][0], yTop, gz[j + 1][0], gx[j][0], yTop, gz[j][0], curbHex);
    // East edge (i=nx)
    pushTri(gx[j + 1][nx], yBot, gz[j + 1][nx], gx[j][nx], yBot, gz[j][nx], gx[j][nx], yTop, gz[j][nx], curbHex);
    pushTri(gx[j + 1][nx], yBot, gz[j + 1][nx], gx[j][nx], yTop, gz[j][nx], gx[j + 1][nx], yTop, gz[j + 1][nx], curbHex);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildPlazasAndStreetscape(baseY, geos, buckets, signBuf, treeSpots, tempGeos, root) {
  const solid = buckets.mallSolid;
  const thin = buckets.thinBarriers;
  const walkable = buckets.walkable;
  const glass = buckets.glass;
  const emissive = buckets.emissive;

  const SANDSTONE_A   = 0xdad2c6;
  const SANDSTONE_B   = 0xcdc4b7;
  const ROSE_BAND     = 0xcba69b; // 实景北广场标志性暖浅粉/陶红放射石材弧带！
  const GRANITE_LIGHT = 0xc6c9ce;
  const GRANITE_DARK  = 0x7a8088;
  const STEP_STONE    = 0xd6d2ca;
  const CURB_STONE    = 0x8e9298;
  const RAMP_BLUE     = 0x7ab4d8; // 实景弧形浅蓝地下车库矮墙！
  const RAMP_WHITE    = 0xeef2f6;
  const RAMP_DARK     = 0x262d36;
  const HEDGE_GREEN   = 0x3b7638;
  const HEDGE_LIGHT   = 0x4e8c45;
  const MAST_WHITE    = 0xf0f3f7;
  const LAMP_DARK     = 0x2a313a;
  const LED_WARM      = 0xffe4a8;
  const BOLLARD_STEEL = 0x9aa4b0;

  const yPlaza = baseY + 0.16;

  // -------------------------------------------------------------------------
  // A. 北侧主步行广场（X ∈ [2441.5 .. 2726]，严贴 康顺路 弧线边界，与西广场在 X=2441.5 无缝拼接零重叠！）
  //    东段大拱门前采用实景放射同心暖沙石/浅粉弧带，中段为清晰灰米几何格网！
  // -------------------------------------------------------------------------
  const northPlazaGeo = buildWalkablePolygonGrid(
    2441.5,
    2723.0,
    (x) => northPlazaSafeZ(x) + 1.2,
    (x) => (x >= 2666.0 ? MALL_Z_NORTH_EAST + 0.6 : MALL_Z_NORTH_MAIN + 1.5),
    42,
    12,
    yPlaza,
    1.15,
    (i, j, mx, mz) => {
      // 东主拱门前（X ≈ 2689.5, Z ≈ -1849）放射同心暖石与浅陶粉弧带（1:1 复刻照片！）
      const distArch = Math.hypot(mx - 2689.5, mz - (-1849.0));
      if (distArch < 36.0 && mx > 2652.0) {
        const ring = Math.floor(distArch / 4.2);
        if (ring % 3 === 1) return ROSE_BAND;
        return ring % 2 === 0 ? SANDSTONE_A : GRANITE_LIGHT;
      }
      // 几何深灰镶边格网线
      if (i % 4 === 0 || j === 3 || j === 8) return GRANITE_DARK;
      return (i + j) % 2 === 0 ? SANDSTONE_A : SANDSTONE_B;
    }
  );
  tempGeos.push(northPlazaGeo);
  walkable.push({ geo: northPlazaGeo });

  // 康顺路沿线平缓可步行过渡石台阶（与人行道平顺衔接，walkable=true, obstacle=false）
  const northStepGeo = buildWalkablePolygonGrid(
    2441.5,
    2722.0,
    (x) => northPlazaSafeZ(x),
    (x) => northPlazaSafeZ(x) + 1.2,
    34,
    2,
    baseY + 0.08,
    0.95,
    (i) => (i % 2 === 0 ? STEP_STONE : GRANITE_LIGHT)
  );
  tempGeos.push(northStepGeo);
  walkable.push({ geo: northStepGeo });

  // -------------------------------------------------------------------------
  // B. 西侧东环大道前场步行广场（X ∈ [2412.2 .. 2441.5], 严贴西北圆角与东环大道东缘，零重叠零侵占车道！）
  // -------------------------------------------------------------------------
  const westPlazaGeo = buildWalkablePolygonGrid(
    2412.2,
    2441.5,
    (x) => northPlazaSafeZ(x) + 1.2,
    () => -1755.5,
    6,
    26,
    yPlaza,
    1.15,
    (i, j, mx, mz) => {
      // 正对 1 号门主入口中轴暖粉石毯（Z ∈ [-1812 .. -1790]）
      if (mz >= -1812.0 && mz <= -1790.0) return i % 2 === 0 ? ROSE_BAND : SANDSTONE_A;
      if (j % 4 === 0 || i === 2) return GRANITE_DARK;
      return (i + j) % 2 === 0 ? SANDSTONE_A : SANDSTONE_B;
    }
  );
  tempGeos.push(westPlazaGeo);
  walkable.push({ geo: westPlazaGeo });

  // 西北转角外缘与西侧外缘平缓步行台阶带（无缝衔接北台阶与东环东侧人行道）
  const nwStepGeo = buildWalkablePolygonGrid(
    2412.2,
    2441.5,
    (x) => northPlazaSafeZ(x),
    (x) => northPlazaSafeZ(x) + 1.2,
    6,
    2,
    baseY + 0.08,
    0.95,
    () => STEP_STONE
  );
  tempGeos.push(nwStepGeo);
  walkable.push({ geo: nwStepGeo });

  const westStepGeo = buildWalkablePolygonGrid(
    2411.0,
    2412.2,
    () => -1884.0,
    () => -1757.5,
    2,
    16,
    baseY + 0.08,
    0.95,
    () => STEP_STONE
  );
  tempGeos.push(westStepGeo);
  walkable.push({ geo: westStepGeo });

  // 南侧万达金街衔接干净石铺边带（Z ∈ [-1753.5 .. -1748.2]，X=2441.5 起与西广场零重叠且 100% 落于排斥区内）
  const southApronGeo = buildWalkablePolygonGrid(
    2441.5,
    2720.0,
    () => -1753.5,
    () => -1748.2,
    26,
    2,
    baseY + 0.12,
    0.95,
    (i) => (i % 3 === 0 ? GRANITE_DARK : GRANITE_LIGHT)
  );
  tempGeos.push(southApronGeo);
  walkable.push({ geo: southApronGeo });

  // 东侧窄街干净石铺边带（X ∈ [2722.2 .. 2727.4], Z ∈ [-1847.9 .. -1752.2]，与北广场零重叠）
  const eastApronGeo = buildWalkablePolygonGrid(
    2722.2,
    2727.4,
    () => -1847.9,
    () => -1752.2,
    2,
    14,
    baseY + 0.12,
    0.95,
    (i, j) => (j % 4 === 0 ? GRANITE_DARK : SANDSTONE_B)
  );
  tempGeos.push(eastApronGeo);
  walkable.push({ geo: eastApronGeo });

  // -------------------------------------------------------------------------
  // C. 实景标志性北广场细节（1:1 对照 vr_zone_b_chengzhong_wanda.png！）
  // -------------------------------------------------------------------------

  // C1) 东北角深炭灰平顶地下车库步梯/电梯亭（照片左下角紧靠拱门广场东缘！）
  {
    const kx0 = 2708.5, kx1 = 2720.5, kz0 = -1879.0, kz1 = -1872.0;
    const kTop = yPlaza + 3.45;
    pushBox(solid, geos, kx0, kx1, baseY - 0.8, yPlaza + 0.25, kz0, kz1, RAMP_DARK);
    pushBox(solid, geos, kx0 + 0.3, kx1 - 0.3, yPlaza + 0.2, kTop - 0.35, kz0 + 0.3, kz1 - 0.3, 0x353c46);
    pushBox(glass, geos, kx0 + 0.8, kx1 - 0.8, yPlaza + 0.3, kTop - 0.65, kz0 + 0.1, kz0 + 0.45, 0x243b4e);
    // 外挑深色扁平金属屋盖
    pushBox(solid, geos, kx0 - 0.55, kx1 + 0.55, kTop - 0.38, kTop + 0.08, kz0 - 0.55, kz1 + 0.55, RAMP_DARK);
    pushBox(emissive, geos, kx0 + 0.6, kx1 - 0.6, kTop - 0.45, kTop - 0.36, kz0 - 0.35, kz0 - 0.1, LED_WARM);
  }

  // C2) 标志性弧形浅蓝矮墙地下车库坡道入口（照片中下部沿康顺路弧形展开的浅蓝坡道围墙！）
  {
    const rampStartX = 2594.0;
    const rampEndX = 2648.0;
    const rampSegs = 12;
    for (let s = 0; s < rampSegs; s++) {
      const t0 = s / rampSegs;
      const t1 = (s + 1) / rampSegs;
      const tm = (t0 + t1) * 0.5;
      const x0 = rampStartX + t0 * (rampEndX - rampStartX);
      const x1 = rampStartX + t1 * (rampEndX - rampStartX);
      const xm = (x0 + x1) * 0.5;
      const zCenter0 = northPlazaSafeZ(x0) + 5.4;
      const zCenter1 = northPlazaSafeZ(x1) + 5.4;
      const zM = (zCenter0 + zCenter1) * 0.5;
      const segLen = Math.hypot(x1 - x0, zCenter1 - zCenter0) + 0.14;
      const yaw = -Math.atan2(zCenter1 - zCenter0, x1 - x0);
      const wallH = 1.05 + 0.35 * Math.sin(tm * Math.PI);

      // 北侧弧形浅蓝实心矮墙（obstacle=true, curbH >= 1.0m）+ 白色顶压条 + 顶沿安全细栏杆（thinBarrier）
      pushRotBox(solid, geos, xm, yPlaza + wallH * 0.5, zM - 2.35, segLen, wallH, 0.46, yaw, RAMP_BLUE);
      pushRotBox(solid, geos, xm, yPlaza + wallH + 0.08, zM - 2.35, segLen, 0.16, 0.54, yaw, RAMP_WHITE);
      pushRotBox(thin, geos, xm, yPlaza + wallH + 0.42, zM - 2.35, segLen, 0.10, 0.10, yaw, RAMP_WHITE);

      // 南侧弧形浅蓝实心矮墙（围合车库下沉坡道口，防玩家跌入或穿模）
      pushRotBox(solid, geos, xm, yPlaza + wallH * 0.5, zM + 2.35, segLen, wallH, 0.46, yaw, RAMP_BLUE);
      pushRotBox(solid, geos, xm, yPlaza + wallH + 0.08, zM + 2.35, segLen, 0.16, 0.54, yaw, RAMP_WHITE);
      pushRotBox(thin, geos, xm, yPlaza + wallH + 0.42, zM + 2.35, segLen, 0.10, 0.10, yaw, RAMP_WHITE);

      // 内部深暗车行坡道底板（防透空）
      pushRotBox(solid, geos, xm, yPlaza + 0.12, zM, segLen, 0.36, 4.3, yaw, RAMP_DARK);
    }
    // 坡道东端闭合入口门架（横跨坡道口，高 2.8m，带浅蓝白框顶檐）
    const endZ = northPlazaSafeZ(rampEndX) + 5.4;
    pushBox(solid, geos, rampEndX - 0.6, rampEndX + 0.6, yPlaza, yPlaza + 2.8, endZ - 2.6, endZ + 2.6, RAMP_DARK);
    pushBox(solid, geos, rampEndX - 0.9, rampEndX + 0.9, yPlaza + 2.65, yPlaza + 3.15, endZ - 2.85, endZ + 2.85, RAMP_BLUE);
  }

  // C3) 标志性白色多球莲花高杆广场主灯（照片正中波峰前最醒目的地标灯柱！0 动态光源）
  {
    const mx = 2667.2;
    const mz = -1874.2;
    // 实心白石基座 + 14.5m 高白钢管柱（obstacle=true）
    pushCyl(solid, geos, mx, yPlaza, yPlaza + 0.72, mz, 0.52, CURB_STONE, true);
    pushCyl(solid, geos, mx, yPlaza + 0.65, yPlaza + 14.8, mz, 0.22, MAST_WHITE, true);
    // 顶部放射状 10 支白色灯臂 + 发光白球（莲花盛放造型）
    const armCount = 10;
    for (let k = 0; k < armCount; k++) {
      const ang = (k / armCount) * Math.PI * 2;
      const rad = 1.65;
      const gx = mx + Math.cos(ang) * rad;
      const gz = mz + Math.sin(ang) * rad;
      const gy = yPlaza + 14.45 + (k % 2 === 0 ? 0.55 : -0.15);
      pushRotBox(solid, geos, (mx + gx) * 0.5, gy - 0.25, (mz + gz) * 0.5, rad, 0.09, 0.09, -ang, MAST_WHITE);
      pushSphere(emissive, geos, gx, gy, gz, 0.34, 0.34, 0.34, LED_WARM);
    }
    pushSphere(emissive, geos, mx, yPlaza + 15.35, mz, 0.42, 0.42, 0.42, LED_WARM);
  }

  // C4) 西北角「城中万达广场」独立精神堡垒主碑（X = 2418.5, Z = -1886.0，面向东环大道×康顺路十字路口！）
  {
    const px = 2418.5;
    const pz = -1885.5;
    const pRot = Math.PI * 0.25; // 45° 斜对西北十字路口
    pushRotBox(solid, geos, px, yPlaza + 0.45, pz, 4.6, 0.9, 1.8, pRot, CURB_STONE);
    pushRotBox(solid, geos, px, yPlaza + 5.4, pz, 3.8, 9.2, 1.15, pRot, RAMP_DARK);
    // 顶部玫红亮条收冠
    pushRotBox(emissive, geos, px, yPlaza + 10.05, pz, 3.9, 0.38, 1.25, pRot, 0xe85a98);
    // 西北面高清招牌贴面
    const nx = -Math.SQRT1_2, nz = -Math.SQRT1_2;
    pushSignQuad(signBuf, px + nx * 0.62, yPlaza + 5.8, pz + nz * 0.62, nx, nz, 3.5, 5.2, WANDA_SIGN_UV.totemPylon);
    pushSignQuad(signBuf, px - nx * 0.62, yPlaza + 5.8, pz - nz * 0.62, -nx, -nz, 3.5, 5.2, WANDA_SIGN_UV.totemPylon);
  }

  // C5) 高品质实体绿化花池（curbH = 0.52m >= 0.44m + 实心灌木核 +0.85m，彻底杜绝穿模与中空盒！）
  const planters = [
    // 北广场沿康顺路绿化隔离带花池（严守主入口与车库坡道通道畅通！）
    { x: 2662.0, z: northPlazaSafeZ(2662.0) + 4.2, w: 12.0, d: 3.4 },
    { x: 2576.0, z: northPlazaSafeZ(2576.0) + 4.4, w: 16.0, d: 3.6 },
    { x: 2536.0, z: northPlazaSafeZ(2536.0) + 4.4, w: 18.0, d: 3.6 },
    { x: 2494.0, z: northPlazaSafeZ(2494.0) + 4.4, w: 18.0, d: 3.6 },
    { x: 2452.0, z: northPlazaSafeZ(2452.0) + 4.4, w: 16.0, d: 3.6 },
    // 西广场东环大道两侧门庭对称花池（留出 1 号门宽阔通道！）
    { x: 2418.0, z: -1832.0, w: 4.2, d: 16.0 },
    { x: 2418.0, z: -1772.0, w: 4.2, d: 16.0 },
  ];
  const wandaGreens = [0x418d40, 0x57aa4c, 0x357a38, 0x70bd57];
  const wandaBlossoms = [0xeb8bb0, 0xf3aec7, 0xf7e7cb];
  for (let pi = 0; pi < planters.length; pi++) {
    const pl = planters[pi];
    const hw = pl.w * 0.5;
    const hd = pl.d * 0.5;
    const inX = Math.max(0.4, hw - 0.26);
    const inZ = Math.max(0.4, hd - 0.26);
    // 实心石材花池台座（h = 0.52m >= 0.44m）+ 微挑石压顶边
    pushBox(solid, geos, pl.x - hw, pl.x + hw, baseY - 0.6, yPlaza + 0.52, pl.z - hd, pl.z + hd, CURB_STONE);
    pushBox(solid, geos, pl.x - hw - 0.08, pl.x + hw + 0.08, yPlaza + 0.49, yPlaza + 0.56, pl.z - hd - 0.08, pl.z + hd + 0.08, 0xd8d4cc);
    // 双阶实心绿篱核（至 yPlaza + 1.28m > 跳跃顶点+0.24m，彻底阻断起跳钻入！）+ 内部隔板 + 内嵌 walkable 顶板
    pushBox(solid, geos, pl.x - hw + 0.20, pl.x + hw - 0.20, yPlaza + 0.48, yPlaza + 0.98, pl.z - hd + 0.20, pl.z + hd - 0.20, HEDGE_GREEN);
    pushBox(solid, geos, pl.x - inX, pl.x + inX, yPlaza + 0.92, yPlaza + 1.28, pl.z - inZ, pl.z + inZ, 0x357638);
    pushBox(solid, geos, pl.x - 0.18, pl.x + 0.18, yPlaza + 0.48, yPlaza + 1.28, pl.z - inZ, pl.z + inZ, 0x2e6a33);
    pushBox(solid, geos, pl.x - inX, pl.x + inX, yPlaza + 0.48, yPlaza + 1.28, pl.z - 0.18, pl.z + 0.18, 0x2e6a33);
    pushBox(walkable, geos, pl.x - hw + 0.18, pl.x + hw - 0.18, yPlaza + 0.92, yPlaza + 0.98, pl.z - hd + 0.18, pl.z + hd - 0.18, 0x459241);
    // 丰盈圆润交错日漫灌木叶团与柔和花簇（严密包裹实心绿篱核！）
    const longAlongX = pl.w >= pl.d;
    const span = longAlongX ? pl.w : pl.d;
    const cross = longAlongX ? pl.d : pl.w;
    const nM = Math.max(5, Math.round(span / 1.55));
    for (let m = 0; m < nM; m++) {
      const frac = (m + 0.5) / nM - 0.5;
      const h1 = Math.abs(Math.sin((m * 11.3 + pi * 5.7) * 12.9898) * 43758.5453) % 1;
      const lat = (m % 2 === 0 ? 1 : -1) * cross * 0.22;
      const mx = pl.x + (longAlongX ? frac * (span - 1.3) : lat);
      const mz = pl.z + (longAlongX ? lat : frac * (span - 1.3));
      const rMain = Math.min(cross * 0.38, 1.25) * (0.88 + h1 * 0.24);
      pushSphere(buckets.overhangs, geos, mx, yPlaza + 1.12 + (m % 2) * 0.08, mz, rMain, 0.56, rMain, wandaGreens[(m + pi) % wandaGreens.length]);
      if ((m + pi) % 4 === 1) {
        pushSphere(buckets.overhangs, geos, mx + 0.18, yPlaza + 1.54, mz - 0.14, 0.28, 0.20, 0.28, wandaBlossoms[(m + pi) % wandaBlossoms.length]);
      }
    }
  }

  // C6) 广场装饰防撞石桩 / 不锈钢护桩与花岗岩休憩坐凳（thinBarriers: obstacle=true, isThinBarrier=true）
  // 东拱门前广场弧形防撞护桩列
  for (let x = 2672.0; x <= 2706.0; x += 3.4) {
    const bz = northPlazaSafeZ(x) + 2.4;
    pushCyl(thin, geos, x, yPlaza, yPlaza + 0.72, bz, 0.14, BOLLARD_STEEL, false);
  }
  // 西 1 号门广场防撞护桩列
  for (let z = -1818.0; z <= -1784.0; z += 3.4) {
    pushCyl(thin, geos, 2414.2, yPlaza, yPlaza + 0.72, z, 0.14, BOLLARD_STEEL, false);
  }
  // 广场现代石材木面坐凳（避让主入口人流动线）
  const benches = [
    [2675.0, -1868.5, 0],
    [2702.0, -1867.5, 0],
    [2556.0, -1880.5, 0],
    [2515.0, -1880.5, 0],
    [2427.5, -1820.0, Math.PI * 0.5],
    [2427.5, -1782.0, Math.PI * 0.5],
  ];
  for (const [bx, bz, rot] of benches) {
    addBench(root, bx, yPlaza + 0.51, bz, rot, 2.95, '万达广场长椅');
    const ux = Math.cos(rot);
    const uz = -Math.sin(rot);
    const rx = Math.sin(rot);
    const rz = Math.cos(rot);
    for (const sgn of [-1, 1]) {
      pushRotBox(thin, geos, bx + ux * sgn * 1.02, yPlaza + 0.22, bz + uz * sgn * 1.02, 0.34, 0.44, 0.58, rot, CURB_STONE);
    }
    for (let sl = -1; sl <= 1; sl++) {
      const off = sl * 0.21;
      pushRotBox(thin, geos, bx + rx * off, yPlaza + 0.47, bz + rz * off, 2.95, 0.08, 0.16, rot, sl === 0 ? 0xcba879 : 0xbd9868);
    }
  }

  // C7) 广场现代庭院灯柱列（实心柱放 solid，发光灯头放 emissive，0 动态光源）
  const lampPts = [
    [2696.0, -1874.5],
    [2680.0, -1875.5],
    [2640.0, -1878.5],
    [2612.0, -1880.0],
    [2584.0, -1881.5],
    [2546.0, -1882.5],
    [2506.0, -1882.5],
    [2466.0, -1882.0],
    [2426.0, -1856.0],
    [2426.0, -1814.0],
    [2426.0, -1788.0],
    [2426.0, -1762.0],
  ];
  for (const [lx, lz] of lampPts) {
    pushCyl(solid, geos, lx, yPlaza, yPlaza + 4.6, lz, 0.10, LAMP_DARK, false);
    pushBox(solid, geos, lx - 0.48, lx + 0.48, yPlaza + 4.55, yPlaza + 4.70, lz - 0.12, lz + 0.12, LAMP_DARK);
    pushSphere(emissive, geos, lx - 0.42, yPlaza + 4.82, lz, 0.18, 0.18, 0.18, LED_WARM);
    pushSphere(emissive, geos, lx + 0.42, yPlaza + 4.82, lz, 0.18, 0.18, 0.18, LED_WARM);
  }

  // C8) 前场秋色与常绿行道乔木列（1:1 呼应 vr_zone_b_chengzhong_wanda.png 前景红枫/秋黄与常绿树列！）
  //     严避主拱门正前中轴、车库坡道口、1 号门中轴及市政行道树
  const rawTrees = [
    // 北广场沿康顺路行道点景树（[x, z, scale, tone: 0=evergreen, 1=warmAutumn, 2=russet]）
    [2704.0, northPlazaSafeZ(2704.0) + 4.0, 0.96, 1],
    [2662.0, northPlazaSafeZ(2662.0) + 4.2, 1.04, 0],
    [2654.0, northPlazaSafeZ(2654.0) + 4.3, 0.95, 2],
    [2582.0, northPlazaSafeZ(2582.0) + 4.4, 1.02, 0],
    [2570.0, northPlazaSafeZ(2570.0) + 4.4, 0.96, 1],
    [2542.0, northPlazaSafeZ(2542.0) + 4.4, 1.06, 0],
    [2530.0, northPlazaSafeZ(2530.0) + 4.4, 0.98, 2],
    [2500.0, northPlazaSafeZ(2500.0) + 4.4, 1.05, 0],
    [2488.0, northPlazaSafeZ(2488.0) + 4.4, 0.96, 1],
    [2458.0, northPlazaSafeZ(2458.0) + 4.4, 1.04, 0],
    [2446.0, northPlazaSafeZ(2446.0) + 4.4, 0.96, 0],
    [2432.0, northPlazaSafeZ(2432.0) + 5.2, 1.00, 1],
    // 西广场沿东环大道行道树（在花池中错落种植，完全敞开 1 号门拱门视线！）
    [2418.0, -1837.5, 1.02, 0],
    [2418.0, -1826.5, 0.96, 1],
    [2418.0, -1777.5, 1.04, 0],
    [2418.0, -1766.5, 0.95, 2],
  ];
  for (let i = 0; i < rawTrees.length; i++) {
    const [tx, tz, sc, tone] = rawTrees[i];
    treeSpots.push({
      x: tx,
      y: yPlaza + 0.45,
      z: tz,
      scale: sc,
      tone,
      rot: (i * 1.618) % (Math.PI * 2),
    });
  }
}

function buildInstancedTrees(treeSpots, _geos, _mats, materialLib = null) {
  const count = treeSpots.length;
  const bundle = getRealisticTreeBundle(materialLib);
  const trunks = new THREE.InstancedMesh(bundle.geometries.treeTrunkGeo, bundle.materials.treeTrunkMat, count);
  trunks.name = 'ChengzhongWanda_TreeTrunks';
  trunks.castShadow = true;
  trunks.receiveShadow = true;
  trunks.userData.obstacle = true;
  trunks.userData.walkable = false;
  trunks.userData.skipAnimeOutline = true;

  const canopies = new THREE.InstancedMesh(bundle.geometries.treeCamphorCrownGeo, bundle.materials.treeCamphorCrownMat, count);
  canopies.name = 'ChengzhongWanda_TreeCanopies';
  canopies.castShadow = true;
  canopies.receiveShadow = true;
  canopies.userData.obstacle = false; // collision-allow-passthrough: elevated botanical leaf-card tree canopy
  canopies.userData.walkable = false;
  canopies.userData.skipAnimeOutline = true;

  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  const tonePalette = [0xffffff, 0xe8d49c, 0xdfb490]; // 自然常绿香樟 / 暖黄秋叶 / 柔红秋枫微调

  for (let i = 0; i < count; i++) {
    const t = treeSpots[i];
    const s = t.scale * 1.05;
    dummy.position.set(t.x, t.y - 0.15, t.z);
    dummy.rotation.set(0, t.rot, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    canopies.setMatrixAt(i, dummy.matrix);

    cTmp.setHex(tonePalette[t.tone] || tonePalette[0]);
    canopies.setColorAt(i, cTmp);
  }
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
  return { trunks, canopies };
}

// ---------------------------------------------------------------------------
// 7. 主入口导出：createChengzhongWanda(mapCtx, materialLib)
// ---------------------------------------------------------------------------

export function createChengzhongWanda(mapCtx, materialLib = null) {
  const root = new THREE.Group();
  root.name = 'ChengzhongWanda';

  const baseY = sampleGroundY(mapCtx, MALL_CX, MALL_CZ, -2.2);
  const geos = getSharedGeos();
  const mats = getWandaMaterials();

  const buckets = {
    mallSolid: [],
    towersSolid: [],
    glass: [],
    walkable: [],
    thinBarriers: [],
    overhangs: [],
    emissive: [],
  };
  const signBuf = { pos: [], uv: [] };
  const mosaicBuf = { pos: [], uv: [] };
  const treeSpots = [];
  const tempGeos = [];

  buildMainMall(baseY, geos, buckets, signBuf, mosaicBuf, tempGeos);
  buildTwinOfficeTowers(baseY, geos, buckets, signBuf);
  buildPlazasAndStreetscape(baseY, geos, buckets, signBuf, treeSpots, tempGeos, root);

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

  // 7 个静态合批网格（清晰分层标记碰撞属性）
  addMerged(buckets.mallSolid,    mats.solidMat,    'ChengzhongWanda_MallSolid',     { castShadow: true,  obstacle: true,  walkable: false });
  addMerged(buckets.towersSolid,  mats.towerMat,    'ChengzhongWanda_TowersSolid',   { castShadow: true,  obstacle: true,  walkable: false });
  addMerged(buckets.glass,        mats.glassMat,    'ChengzhongWanda_CurtainGlass',  { castShadow: false, obstacle: true,  walkable: false });
  addMerged(buckets.walkable,     mats.walkableMat, 'ChengzhongWanda_WalkablePlaza', { castShadow: false, obstacle: false, walkable: true });
  addMerged(buckets.thinBarriers, mats.solidMat,    'ChengzhongWanda_ThinBarriers',  { castShadow: false, obstacle: true,  isThinBarrier: true, walkable: false });
  addMerged(buckets.overhangs,    mats.solidMat,    'ChengzhongWanda_Overhangs',     { castShadow: false, obstacle: false, walkable: false });
  addMerged(buckets.emissive,     mats.emissiveMat, 'ChengzhongWanda_Emissive',      { castShadow: false, obstacle: false, walkable: false, skipOutline: true });

  // 8) 3D 曲面炫彩玫红-琥珀菱形马赛克流带网格
  let mosaicMesh = null;
  if (mosaicBuf.pos.length >= 9) {
    const mosaicGeo = new THREE.BufferGeometry();
    mosaicGeo.setAttribute('position', new THREE.Float32BufferAttribute(mosaicBuf.pos, 3));
    mosaicGeo.setAttribute('uv', new THREE.Float32BufferAttribute(mosaicBuf.uv, 2));
    mosaicGeo.computeVertexNormals();
    mosaicMesh = new THREE.Mesh(mosaicGeo, mats.mosaicMat);
    mosaicMesh.name = 'ChengzhongWanda_MosaicRibbons';
    mosaicMesh.castShadow = false;
    mosaicMesh.receiveShadow = true;
    mosaicMesh.userData.walkable = false;
    mosaicMesh.userData.obstacle = false;
    mosaicMesh.userData.skipAnimeOutline = true;
    mosaicMesh.userData.noOutline = true;
    root.add(mosaicMesh);
  }

  // 9) 高清 2048×1024 实景招牌图集网格
  let signMesh = null;
  if (signBuf.pos.length >= 9) {
    const signGeo = new THREE.BufferGeometry();
    signGeo.setAttribute('position', new THREE.Float32BufferAttribute(signBuf.pos, 3));
    signGeo.setAttribute('uv', new THREE.Float32BufferAttribute(signBuf.uv, 2));
    signGeo.computeVertexNormals();
    signMesh = new THREE.Mesh(signGeo, mats.signMat);
    signMesh.name = 'ChengzhongWanda_SignageAtlas';
    signMesh.castShadow = false;
    signMesh.receiveShadow = true;
    signMesh.userData.walkable = false;
    signMesh.userData.obstacle = false;
    signMesh.userData.skipAnimeOutline = true;
    signMesh.userData.noOutline = true;
    root.add(signMesh);
  }

  // 10–11) 实例化乔木（2 Draw Calls -> 总计 11 可见 Mesh <= 12！）
  if (treeSpots.length > 0) {
    const { trunks, canopies } = buildInstancedTrees(treeSpots, geos, mats, materialLib);
    root.add(trunks);
    root.add(canopies);
  }

  // 释放临时非共享原型几何（已完全合批至静态网格）
  for (const g of tempGeos) {
    if (g && typeof g.dispose === 'function') g.dispose();
  }

  // 昼夜柔和自发光联动（同时兼容字符串 'day'|'sunset'|'night' 与数值 nightFactor，0 动态光源）
  const syncTod = (tod) => {
    let nf = 0;
    if (typeof tod === 'number' && Number.isFinite(tod)) {
      nf = clamp01(tod);
    } else if (tod === 'night') {
      nf = 1.0;
    } else if (tod === 'sunset' || tod === 'dusk') {
      nf = 0.48;
    }
    mats.emissiveMat.emissiveIntensity = 0.20 + nf * 1.45;
    mats.signMat.emissiveIntensity = 0.14 + nf * 0.88;
    mats.mosaicMat.emissiveIntensity = 0.16 + nf * 0.68;
  };
  root.userData.setTimeOfDay = syncTod;
  syncTod('day');

  // 白膜 / 三渲二双模式自动同步
  if (materialLib && typeof materialLib.onModeChange === 'function') {
    const syncMode = (mode) => {
      const isClay = mode === 'clay';
      if (signMesh) signMesh.visible = !isClay;
      if (mosaicMesh) mosaicMesh.visible = !isClay;
    };
    materialLib.onModeChange(syncMode);
    syncMode(materialLib.mode);
  }

  root.userData.meta = {
    name: '城中万达广场',
    englishName: 'Chengzhong Wanda Plaza',
    center: { x: MALL_CX, z: MALL_CZ },
    northArchEntrance: { x: 2689.5, y: +(baseY + 0.16).toFixed(2), z: -1856.0 },
    westGate1Entrance: { x: 2425.0, y: +(baseY + 0.16).toFixed(2), z: -1801.0 },
    towers: TOWER_SPECS.map((t) => ({
      id: t.id,
      cx: +((t.x0 + t.x1) * 0.5).toFixed(1),
      cz: +((t.z0 + t.z1) * 0.5).toFixed(1),
      height: t.height,
    })),
  };
  root.userData.stats = measureAsset(root);

  return root;
}

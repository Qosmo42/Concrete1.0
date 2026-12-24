import { addLocalBench } from '../../RestSpots.js';
import * as THREE from 'three';
import {
  createAnimeToonMaterial,
  createAnimeGlassMaterial,
} from '../../../engine/ClayToonMaterials.js';
import {
  getOrCreateCached,
  mergeWithVertexColors,
  safeDisposeInstance,
  measureAsset,
} from '../../../player/ProceduralAssetUtils.js';
import { getGxustFlagTexture } from '../gxust/GxustTextures.js';
import {
  LONGCHENG_ATLAS_UV,
  getLongchengGateSignTexture,
  getLongchengSignageAtlasTexture,
} from './LongchengTextures.js';
import {
  emitGalleryTeachingBlock,
  emitCampusHallOrLab,
} from '../SchoolBuildingKit.js';

/**
 * 柳州市龙城中学（本部 · 东台路 44 号）1:1 零造假实景校园构建器（LongchengCampus.js）
 *
 * 严格对照 docs/references/schools/longcheng-ms/arcgis-longcheng-ms-grid.png、
 * SURVEY.md 与 verified/01–04 全部实拍照片 1:1 精雕：
 * - 东台路 44 号正大门（东南门 259.6, -201.1）：右侧三根倾斜米黄圆柱（#efe2c0）+ 紫藕底座（#b58fa6）
 *   + 三只立体金色展翅飞鸽雕塑 + 斜置朱红花岗岩「龙城中学」校名墙（#c42828）+ 白边绿篱花坛；
 *   左侧米黄紫带门卫室（青灰石基座+浅粉坡屋顶+前廊圆柱）；中间 8.8m 畅通车道与平整退界前坪，
 *   围墙无缝接拢左右门翼并完整闭合全校 45 顶点红线；
 * - 中心 U 型「主教学楼」与方格升旗广场（155, -172）：
 *   - 灰白石砖深灰条纹方格广场 + 红花岗岩升旗台 + 15.5m 迎风红旗 + 校训石 + 校园广播塔
 *   - 5 层白瓷砖朱红栏杆「主教学楼」（可玩主楼 + 1F 架空列柱 + 红色 LED 屏 + 三道红字标语
 *     + 西侧室外红砖大台阶 + 「主教学楼」牌匾 + 16.3m 实景露天观景天台）
 *   - 东侧标志性「前倾斜柱翼 + 顶层二层玻璃阁楼」（verified/03–04 精确还原）
 *   - 西南 #6891 理念山墙教学楼（竖排红字「以人为本…」+ 4 格宣传栏 + 空中连廊）
 * - 亮白大跨度屋顶体育馆 #6759 + 东北 250m 红跑道足球场 + 2 片蓝底篮球场 + 全校其余 6 栋实测楼
 *   （全部采用 SchoolBuildingKit.js 白砖朱红风貌精雕，0 灰白火柴盒）
 * - 严格性能预算：<= 16 可见网格，0 动态光源，0 NaN 顶点，距离裁剪 <= 700m。
 */

const PROTO_CACHE = new Map();
const MAT_CACHE = new Map();

// 龙城中学专属实景建筑色板（白瓷砖 + 朱红铁艺栏杆 + 暖灰屋顶）
const LONGCHENG_KIT_PALETTE = {
  wallMain: 0xf1f3f6,
  wallDeep: 0xdfe4ea,
  plinth: 0xc2c6cc,
  slab: 0xf7f8fa,
  pillar: 0xf4f6f9,
  accent: 0xb82c2c,
  accentDark: 0x8e2020,
  roof: 0xd8dce2,
  parapet: 0xeaeef3,
  windowFrame: 0x3b4450,
  glassTint: 0x3b586e,
  warmAccent: 0xb58fa6,
};

const LONGCHENG_PERIMETER = [
  [50.2, -150.4], [76.3, -105.1], [81.8, -105.1], [85.0, -102.7], [134.0, -29.8], [138.4, -25.1],
  [141.7, -25.1], [155.8, -34.6], [158.0, -38.2], [156.9, -45.4], [141.7, -69.3], [142.8, -72.9],
  [173.2, -93.2], [184.1, -111.1], [187.4, -125.5], [186.3, -139.8], [187.4, -143.4], [242.9, -182.8],
  [286.5, -230.7], [289.7, -236.6], [289.7, -241.4], [286.5, -249.8], [251.6, -299.9], [225.5, -346.5],
  [222.2, -346.5], [114.4, -287.9], [114.4, -279.5], [106.8, -272.3], [106.8, -268.8], [113.3, -246.1],
  [114.4, -230.5], [121.0, -224.6], [122.1, -221.0], [121.0, -211.4], [123.1, -204.3], [113.4, -176.8],
  [111.2, -173.2], [102.5, -167.2], [94.8, -167.2], [87.2, -169.6], [78.5, -179.1], [72.0, -182.7],
  [67.6, -180.3], [51.3, -164.8], [49.1, -160.0],
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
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

function sampleMaxGroundInRect(mapCtx, cx, cz, rotY, halfW, halfD, steps = 4, fallback = -2.2) {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  let maxY = -Infinity;
  for (let i = -steps; i <= steps; i++) {
    const lx = (i / steps) * halfW;
    for (let j = -steps; j <= steps; j++) {
      const lz = (j / steps) * halfD;
      const wx = cx + lx * c + lz * s;
      const wz = cz - lx * s + lz * c;
      const y = sampleGroundY(mapCtx, wx, wz, fallback);
      if (y > maxY) maxY = y;
    }
  }
  return Number.isFinite(maxY) ? maxY : fallback;
}

function localToWorldXZ(cx, cz, rotY, lx, lz) {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return {
    x: cx + lx * c + lz * s,
    z: cz - lx * s + lz * c,
  };
}

function createLocalCollector(originX, originY, originZ, rotY = 0) {
  const entries = [];
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const qParent = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
  const qLocal = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();

  function add(geo, colorHex, lx, ly, lz, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, disposeGeo = false) {
    const wx = originX + lx * c + lz * s;
    const wz = originZ - lx * s + lz * c;
    const wy = originY + ly;
    pos.set(wx, wy, wz);
    euler.set(rx, ry, rz, 'XYZ');
    qLocal.setFromEuler(euler);
    const q = qParent.clone().multiply(qLocal);
    scl.set(sx, sy, sz);
    const matrix = new THREE.Matrix4().compose(pos, q, scl);
    entries.push({ geo, matrix, color: colorHex, _disposeGeo: disposeGeo });
  }

  function box(geos, colorHex, lx, ly, lz, w, h, d, rx = 0, ry = 0, rz = 0) {
    add(geos.box, colorHex, lx, ly, lz, w, h, d, rx, ry, rz, false);
  }

  function groundedBox(geos, colorHex, lx, yBase, lz, w, h, d, skirt = 0.85, rx = 0, ry = 0, rz = 0) {
    const totalH = h + skirt;
    add(geos.box, colorHex, lx, yBase + h * 0.5 - skirt * 0.5, lz, w, totalH, d, rx, ry, rz, false);
  }

  function cyl(geos, colorHex, lx, yBase, lz, r, h, smooth = false, rx = 0, ry = 0, rz = 0) {
    add(smooth ? geos.cyl16 : geos.cyl8, colorHex, lx, yBase + h * 0.5, lz, r, h, r, rx, ry, rz, false);
  }

  function sphere(geos, colorHex, lx, ly, lz, dia) {
    add(geos.sphere, colorHex, lx, ly, lz, dia, dia, dia, 0, 0, 0, false);
  }

  return { entries, add, box, groundedBox, cyl, sphere };
}

function disposeTempGeos(entries) {
  for (const e of entries) {
    if (e._disposeGeo && e.geo && typeof e.geo.dispose === 'function') {
      e.geo.dispose();
    }
  }
}

function makeUvPlane(w, h, uvRect) {
  const geo = new THREE.PlaneGeometry(w, h);
  if (uvRect) {
    const [u0, v0, u1, v1] = uvRect;
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      uv.setXY(i, u0 + u * (u1 - u0), v0 + v * (v1 - v0));
    }
    uv.needsUpdate = true;
  }
  return geo;
}

function getSharedGeos() {
  return {
    box: getOrCreateCached(PROTO_CACHE, 'lc_box', () => new THREE.BoxGeometry(1, 1, 1)),
    cyl8: getOrCreateCached(PROTO_CACHE, 'lc_cyl8', () => new THREE.CylinderGeometry(1, 1, 1, 8)),
    cyl16: getOrCreateCached(PROTO_CACHE, 'lc_cyl16', () => new THREE.CylinderGeometry(1, 1, 1, 16)),
    sphere: getOrCreateCached(PROTO_CACHE, 'lc_sphere', () => new THREE.SphereGeometry(0.5, 10, 8)),
    torus: getOrCreateCached(PROTO_CACHE, 'lc_torus', () => new THREE.TorusGeometry(1.0, 0.08, 8, 24)),
    flagGeo: getOrCreateCached(PROTO_CACHE, 'lc_flag', () => {
      const g = new THREE.PlaneGeometry(2.6, 1.72, 6, 2);
      g.translate(1.3, 0, 0);
      return g;
    }),
    treeTrunk: getOrCreateCached(PROTO_CACHE, 'lc_trunk', () => {
      const g = new THREE.CylinderGeometry(0.20, 0.34, 3.8, 7);
      g.translate(0, 1.9, 0);
      return g;
    }),
    treeCanopy: getOrCreateCached(PROTO_CACHE, 'lc_canopy', () => {
      const g = new THREE.DodecahedronGeometry(2.4, 1);
      g.scale(1.18, 0.78, 1.18);
      return g;
    }),
  };
}

function getSharedMaterials() {
  const solidMat = getOrCreateCached(MAT_CACHE, 'lc_solid', () => {
    const m = createAnimeToonMaterial(0xffffff, {
      gradient: 'brightSakura',
      shadowLift: new THREE.Color(0.24, 0.22, 0.17),
      indirectShadowTint: new THREE.Color(1.03, 0.99, 0.93),
      emissive: 0xfff3de,
      emissiveIntensity: 0.18,
    });
    m.vertexColors = true;
    return m;
  });

  const groundMat = getOrCreateCached(MAT_CACHE, 'lc_ground', () => {
    const m = createAnimeToonMaterial(0xffffff, {
      gradient: 'brightSakura',
      shadowLift: new THREE.Color(0.22, 0.21, 0.17),
      indirectShadowTint: new THREE.Color(1.02, 0.99, 0.95),
      emissive: 0xfdf5e6,
      emissiveIntensity: 0.12,
    });
    m.vertexColors = true;
    return m;
  });

  const glassMat = getOrCreateCached(MAT_CACHE, 'lc_glass', () => {
    const m = createAnimeGlassMaterial(0x7ca6c4, {
      opacity: 0.78,
      emissive: 0x243b52,
      emissiveIntensity: 0.14,
    });
    m.vertexColors = true;
    return m;
  });

  const glowMat = getOrCreateCached(MAT_CACHE, 'lc_glow', () => {
    const m = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
    });
    return m;
  });

  const gateSignMat = getOrCreateCached(MAT_CACHE, 'lc_gateSign', () => {
    const tex = getLongchengGateSignTexture();
    return new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.35,
      metalness: 0.15,
      emissive: 0xffe4b0,
      emissiveMap: tex,
      emissiveIntensity: 0.22,
    });
  });

  const signMat = getOrCreateCached(MAT_CACHE, 'lc_signAtlas', () => {
    const tex = getLongchengSignageAtlasTexture();
    return new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.45,
      metalness: 0.05,
      emissive: 0xfff2dc,
      emissiveMap: tex,
      emissiveIntensity: 0.14,
    });
  });

  const flagMat = getOrCreateCached(MAT_CACHE, 'lc_flagMat', () => new THREE.MeshBasicMaterial({
    map: getGxustFlagTexture(),
    side: THREE.DoubleSide,
  }));

  const paPulseMat = getOrCreateCached(MAT_CACHE, 'lc_paPulse', () => new THREE.MeshBasicMaterial({
    color: 0xffd252,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  }));

  const trunkMat = getOrCreateCached(MAT_CACHE, 'lc_trunkMat', () => {
    const m = createAnimeToonMaterial(0x6e5540, {
      gradient: 'brightSakura',
      shadowLift: new THREE.Color(0.18, 0.16, 0.14),
    });
    return m;
  });

  const canopyMat = getOrCreateCached(MAT_CACHE, 'lc_canopyMat', () => {
    const m = createAnimeToonMaterial(0xffffff, {
      gradient: 'brightSakura',
      shadowLift: new THREE.Color(0.20, 0.20, 0.15),
    });
    return m;
  });

  return {
    solidMat,
    groundMat,
    glassMat,
    glowMat,
    gateSignMat,
    signMat,
    flagMat,
    paPulseMat,
    trunkMat,
    canopyMat,
  };
}

function mountMerged(parent, entries, material, name, opts = {}) {
  if (!entries || entries.length === 0) return null;
  if (opts.keepUv) {
    for (const e of entries) {
      e.keepUv = true;
      e.bakeVertexColor = false;
    }
  }
  const geo = mergeWithVertexColors(entries);
  disposeTempGeos(entries);
  if (!geo) return null;
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = name;
  mesh.castShadow = opts.castShadow ?? false;
  mesh.receiveShadow = opts.receiveShadow ?? true;
  mesh.userData.walkable = Boolean(opts.walkable);
  mesh.userData.obstacle = Boolean(opts.obstacle);
  if (opts.isThinBarrier) mesh.userData.isThinBarrier = true;
  if (opts.skipOutline) mesh.userData.skipAnimeOutline = true;
  parent.add(mesh);
  return mesh;
}

/**
 * 雕刻一只展翅金色飞鸽（贴附在倾斜米黄圆柱上部，verified/01 标志性雕塑）
 */
function addGoldenDove(col, geos, lx, ly, lz, scale = 1.0, yaw = 0) {
  const goldMain = 0xe8c158;
  const goldBright = 0xf4d97c;
  const goldShade = 0xc59732;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const put = (color, dx, dy, dz, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
    const rxp = dx * c + dz * s;
    const rzp = -dx * s + dz * c;
    col.box(geos, color, lx + rxp * scale, ly + dy * scale, lz + rzp * scale,
      sx * scale, sy * scale, sz * scale, rx, yaw + ry, rz);
  };
  // 流线机身 + 胸腹 + 尾羽 + 鸽首
  put(goldMain, 0, 0, 0, 0.44, 0.26, 0.92, -0.14, 0, 0);
  put(goldBright, 0, 0.12, 0.44, 0.22, 0.20, 0.34, -0.25, 0, 0);
  put(goldShade, 0, -0.04, -0.58, 0.46, 0.08, 0.44, 0.16, 0, 0);
  // 左侧双段展翅
  put(goldBright, -0.58, 0.18, 0.04, 0.92, 0.08, 0.48, 0.08, 0.18, 0.34);
  put(goldMain, -1.24, 0.40, -0.08, 0.78, 0.07, 0.36, 0.06, 0.30, 0.22);
  // 右侧双段展翅
  put(goldBright, 0.58, 0.18, 0.04, 0.92, 0.08, 0.48, 0.08, -0.18, -0.34);
  put(goldMain, 1.24, 0.40, -0.08, 0.78, 0.07, 0.36, 0.06, -0.30, -0.22);
}

/**
 * 1. 东台路 44 号正大门（东南门 259.6, -201.1）1:1 精雕（verified/01）
 *    - 左侧（-X）：米黄紫带门卫房 + 青灰毛面砖基座 + 浅粉坡屋顶 + 前廊米黄紫座圆柱
 *    - 中部（[-4.4, +4.4]）：8.8m 零障碍畅通车行主通道 + 平整退界入校前坪
 *    - 右侧（+X）：三根前倾米黄圆柱（#efe2c0）+ 紫藕基座（#b58fa6）+ 三只立体金色飞鸽
 *    - 最右（+8.0..+14.8）：斜置朱红花岗岩「龙城中学」校名墙（#c42828）+ 白边修剪绿篱花坛
 */
function buildLongchengMainGate(mapCtx, geos, buckets, treeSpots) {
  const gx = 259.6;
  const gz = -201.1;
  const rotY = 0.8328;
  const baseY = sampleMaxGroundInRect(mapCtx, gx, gz, rotY, 15.0, 10.0, 4, -2.2) + 0.08;

  const col = createLocalCollector(gx, baseY, gz, rotY);
  const gnd = createLocalCollector(gx, baseY, gz, rotY);
  const gls = createLocalCollector(gx, baseY, gz, rotY);
  const sgn = createLocalCollector(gx, baseY, gz, rotY);
  const glw = createLocalCollector(gx, baseY, gz, rotY);

  // A. 激光平整退界入校前坪 + 入校林荫大道（lz ∈ [-58, +5.6]，无缝接入东台路人行道）
  gnd.groundedBox(geos, 0xd8d5ce, 1.2, 0.0, -4.5, 29.0, 0.14, 20.4, 0.85);
  // 东台路衔接顺坡前缘（lz ∈ [+5.6, +9.0] 轻缓贴合路缘）
  gnd.groundedBox(geos, 0xd1cec7, 0.0, -0.02, 7.2, 24.0, 0.10, 3.6, 0.85);
  // 校内入校主干道（沿 -Z 直入中心广场区）
  gnd.groundedBox(geos, 0xd3d0c9, -1.8, 0.0, -34.0, 11.2, 0.12, 42.0, 0.85);
  // 左侧路肩绿带边石 & 右侧路肩边石
  gnd.groundedBox(geos, 0xe4e0d8, -7.8, 0.02, -34.0, 0.55, 0.14, 40.0, 0.65);
  gnd.groundedBox(geos, 0xe4e0d8, 4.2, 0.02, -34.0, 0.55, 0.14, 40.0, 0.65);

  // B. 左侧（localX ∈ [-9.6, -4.6]）：米黄门卫房 + 青灰砖基座 + 紫藕檐带 + 浅粉坡屋顶 + 前廊圆柱
  const creamWall = 0xf0e4c8;
  const creamBright = 0xf5ebd2;
  const mauveTrim = 0xb58fa6;
  const stoneBase = 0x6f757e;
  const roofPink = 0xe8d8dc;

  // 青灰石砖基座（下探 0.85m 防悬空）
  col.groundedBox(geos, stoneBase, -7.45, 0.0, -0.55, 4.5, 1.22, 4.7, 0.85);
  // 门卫室主体米黄墙体
  col.box(geos, creamWall, -7.45, 2.38, -0.55, 4.4, 2.32, 4.55);
  // 门卫室正面与东侧面紫藕色横向檐带 + 顶挑檐
  col.box(geos, mauveTrim, -6.90, 3.68, 0.15, 5.75, 0.28, 6.1);
  col.box(geos, creamBright, -6.90, 3.96, 0.15, 5.90, 0.26, 6.25);
  // 浅粉灰双坡/单坡檐顶（严格对照 verified/01 倾斜屋面）
  col.box(geos, roofPink, -6.90, 4.42, 0.05, 5.95, 0.72, 6.3, 0.16, 0, 0);
  col.box(geos, mauveTrim, -6.90, 4.82, -2.95, 5.98, 0.18, 0.24);
  // 门卫室正面窗与东侧值班窗（玻璃 + 深灰窗框）
  col.box(geos, 0x3b424c, -7.55, 2.22, 1.78, 1.75, 1.28, 0.14);
  gls.box(geos, 0x58768c, -7.55, 2.22, 1.82, 1.52, 1.08, 0.08);
  col.box(geos, 0x3b424c, -5.22, 2.22, -0.45, 0.14, 1.28, 1.65);
  gls.box(geos, 0x58768c, -5.18, 2.22, -0.45, 0.08, 1.08, 1.44);
  // 门卫室前廊米黄粗圆柱 + 紫藕底箍（verified/01 紧邻通道左侧）
  col.cyl(geos, mauveTrim, -4.88, -0.15, 1.95, 0.45, 1.55, true);
  col.cyl(geos, creamWall, -4.88, 1.38, 1.95, 0.43, 2.28, true);
  // 左侧接围墙过渡端柱（flush 于 localX = -9.75）
  col.groundedBox(geos, creamWall, -9.70, 0.0, 0.0, 0.72, 2.85, 0.72, 0.85);
  col.box(geos, mauveTrim, -9.70, 2.92, 0.0, 0.84, 0.20, 0.84);

  // C. 右侧（localX ∈ [+4.9, +7.9]）：三根高低错落前倾米黄圆柱 + 紫藕底箍 + 三只立体金色飞鸽（verified/01 核心地标）
  const tiltZ = 0.165; // 向左（-X 通道方向）优雅倾斜 ~9.5°
  const slantedCols = [
    { x: 5.42, z: 0.32, r: 0.50, h: 10.6, collarH: 1.90, doveY: 8.35, doveDx: -0.78, doveYaw: -0.35 },
    { x: 6.72, z: -0.42, r: 0.48, h: 9.1, collarH: 1.82, doveY: 7.35, doveDx: 0.65, doveYaw: 0.25 },
    { x: 6.18, z: 1.06, r: 0.45, h: 7.4, collarH: 1.68, doveY: 6.25, doveDx: -0.05, doveYaw: 0.02 },
  ];
  for (const sc of slantedCols) {
    // 紫藕色底层基段（倾斜）
    const midCollarY = sc.collarH * 0.5 - 0.15;
    const dxCollar = -Math.sin(tiltZ) * midCollarY;
    col.add(geos.cyl16, mauveTrim, sc.x + dxCollar, midCollarY, sc.z,
      sc.r * 1.02, sc.collarH + 0.35, sc.r * 1.02, 0, 0, tiltZ);
    // 米黄色高耸主体斜圆柱
    const shaftH = sc.h - sc.collarH;
    const midShaftY = sc.collarH + shaftH * 0.5;
    const dxShaft = -Math.sin(tiltZ) * midShaftY;
    col.add(geos.cyl16, creamWall, sc.x + dxShaft, midShaftY, sc.z,
      sc.r, shaftH, sc.r, 0, 0, tiltZ);
    // 顶部斜切收口帽
    const topY = sc.h + 0.06;
    const dxTop = -Math.sin(tiltZ) * topY;
    col.add(geos.cyl16, creamBright, sc.x + dxTop, topY, sc.z,
      sc.r * 0.96, 0.26, sc.r * 0.96, 0.18, 0, tiltZ + 0.24);
    // 挂饰立体金色展翅飞鸽雕塑
    const dxDove = -Math.sin(tiltZ) * sc.doveY;
    addGoldenDove(col, geos, sc.x + dxDove + sc.doveDx, sc.doveY, sc.z + 0.55, 0.92, sc.doveYaw);
  }
  // 折叠收拢的不锈钢伸缩门（紧贴右柱后侧，绝不阻挡 8.8m 车行主通道）
  col.box(geos, 0xc8ced6, 4.72, 0.78, -1.65, 0.48, 1.56, 2.25);

  // D. 最右侧（localX ∈ [+8.0, +14.8]）：斜置朱红花岗岩「龙城中学」校名墙 + 白边绿篱花坛（verified/01）
  const crimsonWall = 0xc42828;
  const wallCenterX = 11.45;
  const wallCenterZ = 0.25;
  const wallYaw = -0.09;
  // 厚实 3D 朱红石材校名墙本体（带略微上扬斜顶造型）
  col.groundedBox(geos, crimsonWall, wallCenterX, 0.0, wallCenterZ, 6.85, 3.05, 0.82, 0.85, 0, wallYaw, 0.035);
  col.box(geos, 0xa81f20, wallCenterX, 3.12, wallCenterZ, 6.95, 0.18, 0.88, 0, wallYaw, 0.035);
  // 正面 UV 校名板「龙城中学」（keepUv 保留完整清晰金色行书）
  const signGeo = makeUvPlane(6.35, 2.38, null);
  const sinW = Math.sin(wallYaw);
  const cosW = Math.cos(wallYaw);
  sgn.add(signGeo, 0xffffff,
    wallCenterX + sinW * 0.44, 1.72, wallCenterZ + cosW * 0.44,
    1, 1, 1, 0, wallYaw, 0.035, true);
  // 墙前白石边花坛 + 5 丛饱满修剪灌木球
  col.groundedBox(geos, 0xe8e4db, wallCenterX + 0.15, 0.0, wallCenterZ + 1.18, 7.15, 0.48, 1.38, 0.65, 0, wallYaw, 0);
  col.box(geos, 0x564436, wallCenterX + 0.15, 0.46, wallCenterZ + 1.18, 6.75, 0.08, 1.05, 0, wallYaw, 0);
  for (let i = 0; i < 5; i++) {
    const sx = wallCenterX - 2.4 + i * 1.24;
    const sz = wallCenterZ + 1.18 + (i % 2 === 0 ? 0.06 : -0.04);
    col.sphere(geos, i % 2 === 0 ? 0x3b7b3c : 0x4b8f44, sx, 0.86, sz, 1.32);
  }
  // 最右端接围墙过渡端柱（flush 于 localX = +14.9）
  col.groundedBox(geos, creamWall, 14.95, 0.0, 0.0, 0.72, 2.85, 0.72, 0.85);
  col.box(geos, mauveTrim, 14.95, 2.92, 0.0, 0.84, 0.20, 0.84);

  // 门卫室檐口柔暖夜光灯带
  glw.box(geos, 0xffe4aa, -6.90, 3.50, 3.05, 4.8, 0.08, 0.10);

  // 校门两侧棕榈与浓荫榕树（严格放在门翼外侧与墙后，0 遮挡前坪与车行道）
  for (const [lx, lz, sc] of [
    [-11.8, 2.4, 0.92],
    [11.2, -3.2, 1.08],
    [14.2, -2.5, 0.95],
    [-9.2, -11.5, 1.22],
    [7.2, -13.5, 1.18],
    [-9.8, -26.0, 1.25],
    [6.6, -27.5, 1.16],
  ]) {
    const wp = localToWorldXZ(gx, gz, rotY, lx, lz);
    treeSpots.push({ x: wp.x, z: wp.z, scale: sc });
  }

  buckets.gateSolid.push(...col.entries);
  buckets.walkableGround.push(...gnd.entries);
  buckets.glass.push(...gls.entries);
  buckets.gateSign.push(...sgn.entries);
  buckets.glow.push(...glw.entries);

  const gatePos = { x: gx, y: baseY, z: gz };
  const tpXZ = localToWorldXZ(gx, gz, rotY, 0.0, 11.2);
  const teleportPos = { x: tpXZ.x, y: sampleGroundY(mapCtx, tpXZ.x, tpXZ.z, baseY), z: tpXZ.z };
  return {
    gatePos,
    gateYaw: rotY,
    teleportPos,
    teleportYaw: rotY + Math.PI, // 面向校门正前方
  };
}

/**
 * 2. 全校 45 顶点闭合 3D 校园围墙（严丝合缝衔接正大门左右两翼 [-9.7, +14.95]）
 */
function buildLongchengPerimeterWalls(mapCtx, geos, buckets) {
  const gx = 259.6;
  const gz = -201.1;
  const rotY = 0.8328;
  const cG = Math.cos(rotY);
  const sG = Math.sin(rotY);

  // 其余次门缺口（东门、南门、东南1门）
  const auxGates = [
    { x: 175.5, z: -97.0, halfW: 3.4 },
    { x: 152.2, z: -32.1, halfW: 3.4 },
    { x: 288.7, z: -234.8, halfW: 3.4 },
  ];

  const entries = [];
  const fenceEntries = [];
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();

  const emitSeg = (x0, z0, x1, z1) => {
    const totalDx = x1 - x0;
    const totalDz = z1 - z0;
    const totalLen = Math.hypot(totalDx, totalDz);
    if (totalLen < 0.6) return;
    // 分段 <= 20m（防单块超长斜墙 spanArea 过大且精准贴坡）
    if (totalLen > 24.0) {
      const subs = Math.ceil(totalLen / 20.0);
      for (let s = 0; s < subs; s++) {
        emitSeg(
          x0 + totalDx * (s / subs), z0 + totalDz * (s / subs),
          x0 + totalDx * ((s + 1) / subs), z0 + totalDz * ((s + 1) / subs)
        );
      }
      return;
    }
    const dx = totalDx;
    const dz = totalDz;
    const len = totalLen;
    const mx = (x0 + x1) * 0.5;
    const mz = (z0 + z1) * 0.5;
    const y0 = sampleGroundY(mapCtx, x0, z0, -2.2);
    const y1 = sampleGroundY(mapCtx, x1, z1, -2.2);
    const baseY = Math.max(y0, y1) + 0.02;
    const segYaw = Math.atan2(-dz, dx);
    q.setFromAxisAngle(up, segYaw);

    // 底层石材基墙（h=1.10m + 0.75m 下探防悬空）
    pos.set(mx, baseY + 0.18, mz);
    scl.set(len, 1.85, 0.36);
    entries.push({ geo: geos.box, matrix: new THREE.Matrix4().compose(pos, q, scl), color: 0xe6e1d7 });

    // 朱红压顶线脚
    pos.set(mx, baseY + 1.16, mz);
    scl.set(len + 0.06, 0.14, 0.44);
    entries.push({ geo: geos.box, matrix: new THREE.Matrix4().compose(pos, q, scl), color: 0xa63434 });

    // 顶部铁艺栏杆上下横梁（独立 fenceEntries 桶 + isThinBarrier）
    pos.set(mx, baseY + 2.22, mz);
    scl.set(len, 0.07, 0.09);
    fenceEntries.push({ geo: geos.box, matrix: new THREE.Matrix4().compose(pos, q, scl), color: 0x353c45 });
    pos.set(mx, baseY + 1.40, mz);
    scl.set(len, 0.06, 0.08);
    fenceEntries.push({ geo: geos.box, matrix: new THREE.Matrix4().compose(pos, q, scl), color: 0x353c45 });

    // 实体 3D 铁艺竖栅与砖柱
    const pierStep = 6.4;
    const numPiers = Math.max(1, Math.floor(len / pierStep));
    for (let k = 0; k <= numPiers; k++) {
      const t = k / numPiers;
      const px = x0 + dx * t;
      const pz = z0 + dz * t;
      const py = sampleGroundY(mapCtx, px, pz, baseY);
      pos.set(px, py + 0.90, pz);
      scl.set(0.46, 3.05, 0.46);
      entries.push({ geo: geos.box, matrix: new THREE.Matrix4().compose(pos, q, scl), color: 0xede8df });
      pos.set(px, py + 2.46, pz);
      scl.set(0.56, 0.14, 0.56);
      entries.push({ geo: geos.box, matrix: new THREE.Matrix4().compose(pos, q, scl), color: 0xa63434 });
    }
    const picketCount = Math.min(28, Math.max(2, Math.floor(len / 0.85)));
    for (let k = 1; k < picketCount; k++) {
      const t = k / picketCount;
      const px = x0 + dx * t;
      const pz = z0 + dz * t;
      pos.set(px, baseY + 1.72, pz);
      scl.set(0.055, 1.02, 0.055);
      fenceEntries.push({ geo: geos.box, matrix: new THREE.Matrix4().compose(pos, q, scl), color: 0x353c45 });
    }
  };

  for (let i = 0; i < LONGCHENG_PERIMETER.length; i++) {
    const a = LONGCHENG_PERIMETER[i];
    const b = LONGCHENG_PERIMETER[(i + 1) % LONGCHENG_PERIMETER.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const segLen = Math.hypot(dx, dz);
    if (segLen < 0.5) continue;

    // 收集本段上所有需要裁开的门洞区间 [t0, t1]
    const gaps = [];

    // 检查是否为主大门所在边（[242.9,-182.8] → [286.5,-230.7]）
    const mx = (a[0] + b[0]) * 0.5;
    const mz = (a[1] + b[1]) * 0.5;
    const toGateDist = Math.hypot(mx - gx, mz - gz);
    if (toGateDist < 42.0) {
      // 将线段端点投到主大门本地坐标
      const dxa = a[0] - gx, dza = a[1] - gz;
      const dxb = b[0] - gx, dzb = b[1] - gz;
      const lza = dxa * sG + dza * cG;
      const lzb = dxb * sG + dzb * cG;
      if (Math.abs(lza) < 3.5 && Math.abs(lzb) < 3.5) {
        const lxa = dxa * cG - dza * sG;
        const lxb = dxb * cG - dzb * sG;
        // 主大门实景占 localX ∈ [-9.65, +14.90]
        const tA = (-9.65 - lxa) / (lxb - lxa);
        const tB = (14.90 - lxa) / (lxb - lxa);
        const g0 = clamp(Math.min(tA, tB), 0, 1);
        const g1 = clamp(Math.max(tA, tB), 0, 1);
        if (g1 - g0 > 0.01) gaps.push([g0, g1]);
      }
    }

    // 检查次门开口
    for (const ag of auxGates) {
      const tProj = ((ag.x - a[0]) * dx + (ag.z - a[1]) * dz) / (segLen * segLen);
      if (tProj >= -0.05 && tProj <= 1.05) {
        const px = a[0] + dx * clamp(tProj, 0, 1);
        const pz = a[1] + dz * clamp(tProj, 0, 1);
        if (Math.hypot(px - ag.x, pz - ag.z) < 4.5) {
          const dt = ag.halfW / segLen;
          gaps.push([clamp(tProj - dt, 0, 1), clamp(tProj + dt, 0, 1)]);
        }
      }
    }

    if (gaps.length === 0) {
      emitSeg(a[0], a[1], b[0], b[1]);
    } else {
      gaps.sort((u, v) => u[0] - v[0]);
      let cur = 0;
      for (const [g0, g1] of gaps) {
        if (g0 > cur + 0.005) {
          emitSeg(a[0] + dx * cur, a[1] + dz * cur, a[0] + dx * g0, a[1] + dz * g0);
        }
        cur = Math.max(cur, g1);
      }
      if (cur < 0.995) {
        emitSeg(a[0] + dx * cur, a[1] + dz * cur, b[0], b[1]);
      }
    }
  }

  buckets.gateSolid.push(...entries);
  buckets.perimeterFence.push(...fenceEntries);
}

/**
 * 3. 中心方格升旗广场 + 红花岗岩国旗台 + 校训石 + 校园广播塔（verified/02）
 */
function buildLongchengFlagPlaza(mapCtx, geos, buckets) {
  const px = 155.0;
  const pz = -172.0;
  const rotY = 0.618;
  const baseY = sampleMaxGroundInRect(mapCtx, px, pz, rotY, 24.0, 20.0, 4, -2.2) + 0.09;

  const gnd = createLocalCollector(px, baseY, pz, rotY);
  const col = createLocalCollector(px, baseY, pz, rotY);
  const sgn = createLocalCollector(px, baseY, pz, rotY);

  // A. 灰白石砖大网格广场（46m × 38m，严格复刻 verified/02–04 浅灰方块 + 深灰条纹网格）
  gnd.groundedBox(geos, 0xd8dce0, 0, 0.0, 0, 46.0, 0.14, 38.0, 0.85);
  // 深灰纵横网格分缝线（5m 间距）
  for (let gx = -20; gx <= 20; gx += 5) {
    gnd.box(geos, 0x525861, gx, 0.15, 0, 0.34, 0.025, 37.6);
  }
  for (let gz = -15; gz <= 15; gz += 5) {
    gnd.box(geos, 0x525861, 0, 0.15, gz, 45.6, 0.025, 0.34);
  }

  // B. 广场中心红花岗岩升旗台（verified/02：宽大朱红花岗岩长方台座，偏北贴近主教学楼前）
  const fx = -2.2;
  const fz = -11.5;
  col.groundedBox(geos, 0xa83832, fx, 0.14, fz, 8.8, 0.96, 4.4, 0.55);
  // 台面深红抛光顶板 + 两侧白玉踏步
  col.box(geos, 0xbe473e, fx, 1.14, fz, 8.95, 0.10, 4.55);
  col.box(geos, 0xd8d6d0, fx - 4.7, 0.42, fz, 0.72, 0.56, 2.2);
  col.box(geos, 0xd8d6d0, fx + 4.7, 0.42, fz, 0.72, 0.56, 2.2);
  // 15.6m 锥形金属国旗杆 + 金球杆顶
  col.cyl(geos, 0xdbe0e6, fx, 1.18, fz, 0.11, 15.6, true);
  col.sphere(geos, 0xf2ca52, fx, 16.92, fz, 0.36);

  // C. 校训石「团结 · 诚实 · 勤奋 · 求实」（广场东南花坛边，绝不遮挡方格广场中心）
  const mx = 14.5;
  const mz = 11.8;
  col.groundedBox(geos, 0xe2dfd7, mx, 0.14, mz, 5.2, 0.44, 2.2, 0.55);
  col.box(geos, 0x457d3e, mx, 0.62, mz, 4.7, 0.12, 1.7);
  col.box(geos, 0xcac2b4, mx, 1.56, mz, 3.65, 1.85, 0.78, 0, -0.18, 0.02);
  col.box(geos, 0xbfb5a5, mx - 1.55, 1.25, mz, 0.68, 1.25, 0.72, 0, -0.18, 0.12);
  col.box(geos, 0xbfb5a5, mx + 1.55, 1.32, mz, 0.64, 1.38, 0.70, 0, -0.18, -0.10);
  const mottoGeo = makeUvPlane(3.25, 1.15, LONGCHENG_ATLAS_UV.mottoStone);
  sgn.add(mottoGeo, 0xffffff, mx - Math.sin(-0.18) * 0.41, 1.62, mz + Math.cos(-0.18) * 0.41, 1, 1, 1, 0, -0.18, 0, true);

  // D. 校园大广播塔（广场西侧绿化带旁）
  const pax = -19.5;
  const paz = 9.5;
  col.groundedBox(geos, 0x9aa2ab, pax, 0.14, paz, 0.85, 0.55, 0.85, 0.55);
  col.cyl(geos, 0xd4dae0, pax, 0.68, paz, 0.11, 7.6, true);
  col.box(geos, 0xe8edf2, pax - 0.52, 7.95, paz, 0.56, 0.34, 0.34, 0, 0, 0.25);
  col.box(geos, 0xe8edf2, pax + 0.52, 7.95, paz, 0.56, 0.34, 0.34, 0, 0, -0.25);

  buckets.walkableGround.push(...gnd.entries);
  buckets.detailSolid.push(...col.entries);
  buckets.signAtlas.push(...sgn.entries);

  const flagW = localToWorldXZ(px, pz, rotY, fx, fz);
  const paW = localToWorldXZ(px, pz, rotY, pax, paz);
  return {
    plazaPos: { x: px, y: baseY + 0.15, z: pz },
    flagAnchor: { x: flagW.x, y: baseY + 15.85, z: flagW.z, rotY: rotY + 0.35 },
    paSpeakerPos: { x: paW.x, y: baseY + 8.15, z: paW.z },
  };
}

/**
 * 4. 可互动核心英雄建筑群：
 *    - 中心「主教学楼」北翼（148.0, -203.0, 56×15m, 5F, 可玩入口 doorPos + 16.3m 实景露天观景天台）
 *    - 东侧标志性「前倾斜柱翼 + 顶层二层玻璃阁楼」（175.0, -172.0, verified/03–04 精确还原）
 *    - 西南 #6891 「理念山墙教学楼」（115.9, -123.3, 竖排红字「以人为本…」+ 4 格宣传栏 + 空中连廊）
 */
function buildLongchengHeroTeachingComplex(mapCtx, geos, buckets, group) {
  // === 4A. 主教学楼北翼（可玩主楼，5F，56m×15m，rotY = 0.618） ===
  const bx = 148.0;
  const bz = -203.0;
  const rotY = 0.618;
  const baseY = -2.2;
  const totalH = 18.5; // roofSlabY = 16.3m, roofY = 16.6m
  const floorH = 3.7;
  const bW = 56.0;
  const bD = 15.0;

  const sol = createLocalCollector(bx, baseY, bz, rotY);
  const gls = createLocalCollector(bx, baseY, bz, rotY);
  const sgn = createLocalCollector(bx, baseY, bz, rotY);
  const glw = createLocalCollector(bx, baseY, bz, rotY);
  const roofWalk = createLocalCollector(bx, baseY, bz, rotY);
  const roofPara = createLocalCollector(bx, baseY, bz, rotY);

  const whiteTile = 0xf2f4f7;
  const whiteTrim = 0xf7f9fb;
  const crimson = 0xb82c2c;
  const darkRecess = 0x363e48;
  const glassCol = 0x45637a;

  // 底层实心后半段主体（lz ∈ [-7.5, +4.0]）+ 开放架空前廊（lz ∈ [+4.0, +7.5]）
  sol.groundedBox(geos, whiteTile, 0, 0, -1.75, bW - 10.0, floorH, 11.5, 0.85);
  // 底层架空前廊列柱（lx = 0 处留宽 10m 畅通门厅迎合 doorPos）
  for (const cx of [-20.0, -15.0, -10.0, -5.2, 5.2, 10.0, 15.0, 20.0, 25.0]) {
    sol.groundedBox(geos, whiteTrim, cx, 0, 7.05, 0.56, floorH, 0.56, 0.65);
  }
  // 1F 正中互动主入口门框 + 雨棚 + 铭牌（正对 doorX: 152.6, doorZ: -196.5 -> local (0, 0, +7.96)）
  sol.box(geos, crimson, 0, 3.22, 7.65, 5.4, 0.34, 1.35);
  sol.box(geos, whiteTrim, -2.55, 1.60, 7.25, 0.38, 3.20, 0.45);
  sol.box(geos, whiteTrim, 2.55, 1.60, 7.25, 0.38, 3.20, 0.45);
  gls.box(geos, 0x5c809c, 0, 1.55, 4.08, 4.6, 2.95, 0.14);
  glw.box(geos, 0xffe6a6, 0, 3.04, 7.90, 4.6, 0.10, 0.14);
  // 入口铭牌「龙城中学 · 主教学楼」
  const doorPlaqueGeo = makeUvPlane(4.4, 0.86, LONGCHENG_ATLAS_UV.doorPlaque);
  sgn.add(doorPlaqueGeo, 0xffffff, 0, 3.24, 8.35, 1, 1, 1, 0, 0, 0, true);
  // 1F 架空层上方深色 LED 滚动欢迎屏（verified/02 居中标志）
  sol.box(geos, 0x20242a, 1.8, 3.62, 7.56, 15.6, 0.98, 0.24);
  const ledGeo = makeUvPlane(15.2, 0.82, LONGCHENG_ATLAS_UV.ledBanner);
  sgn.add(ledGeo, 0xffffff, 1.8, 3.62, 7.70, 1, 1, 1, 0, 0, 0, true);

  // 2–5 层主体（白瓷砖内退教室墙 + 深蓝通长窗带 + 外廊楼板 + 朱红铁艺栏杆，verified/02）
  const bodyW = 46.0;
  const bodyCenterX = 2.0;
  sol.box(geos, whiteTile, bodyCenterX, floorH + (totalH - floorH) * 0.5, -1.65, bodyW, totalH - floorH, 11.7);
  // 背面窗带与立柱
  for (let f = 1; f < 5; f++) {
    const wy = f * floorH + 2.05;
    gls.box(geos, glassCol, bodyCenterX, wy, -7.54, bodyW - 2.4, 1.65, 0.12);
    sol.box(geos, whiteTrim, bodyCenterX, f * floorH, -7.52, bodyW + 0.3, 0.34, 0.35);
  }
  // 正面（SE 广场侧）每层外廊楼板 + 白栏板 + 朱红栏杆 + 廊柱 + 教室窗带
  for (let f = 1; f <= 4; f++) {
    const fy = f * floorH;
    // 外廊挑出楼板
    sol.box(geos, whiteTrim, bodyCenterX, fy, 5.75, bodyW + 0.4, 0.36, 3.65);
    // 白瓷砖下栏板
    sol.box(geos, whiteTile, bodyCenterX, fy + 0.56, 7.46, bodyW + 0.2, 0.78, 0.22);
    // 标志性朱红钢栏杆扶手与中杆（#b82c2c）
    sol.box(geos, crimson, bodyCenterX, fy + 1.18, 7.46, bodyW + 0.24, 0.10, 0.12);
    sol.box(geos, crimson, bodyCenterX, fy + 0.98, 7.46, bodyW + 0.20, 0.06, 0.08);
    // 教室外墙通长窗带（内退在走廊里侧）
    gls.box(geos, glassCol, bodyCenterX, fy + 2.08, 4.24, bodyW - 1.8, 1.72, 0.12);
    sol.box(geos, darkRecess, bodyCenterX, fy + 2.08, 4.18, bodyW - 1.4, 1.82, 0.08);
    // 外廊细白方柱与朱红竖栏
    for (let cx = -18.5; cx <= 22.5; cx += 5.1) {
      sol.box(geos, whiteTrim, cx, fy + floorH * 0.5, 7.28, 0.34, floorH, 0.34);
    }
    for (let rx = -20.0; rx <= 24.0; rx += 2.2) {
      sol.box(geos, crimson, rx, fy + 1.06, 7.46, 0.06, 0.28, 0.06);
    }
  }
  // 顶层 5F 屋檐白女儿墙 + 朱红顶栏
  sol.box(geos, whiteTile, bodyCenterX, totalH + 0.55, 7.46, bodyW + 0.4, 1.12, 0.26);
  sol.box(geos, crimson, bodyCenterX, totalH + 1.18, 7.46, bodyW + 0.44, 0.12, 0.14);

  // 外廊三道实拍红色标语牌（5F 爱祖国… / 4F 爱生… / 2F 尊师…，verified/02）
  const sloganSpecs = [
    { y: totalH + 0.55, uv: LONGCHENG_ATLAS_UV.sloganTop },
    { y: 3 * floorH + 0.56, uv: LONGCHENG_ATLAS_UV.sloganMid },
    { y: 1 * floorH + 0.56, uv: LONGCHENG_ATLAS_UV.sloganLow },
  ];
  for (const sp of sloganSpecs) {
    const sg = makeUvPlane(36.0, 0.72, sp.uv);
    sgn.add(sg, 0xffffff, bodyCenterX, sp.y, 7.62, 1, 1, 1, 0, 0, 0, true);
  }

  // 左端（SW）垂直白色楼梯塔楼 + 挑出层叠转角走廊 + 「主教学楼」黑字牌匾 + 室外红砖大台阶（verified/02）
  sol.groundedBox(geos, whiteTile, -26.2, 0, 0.5, 7.6, totalH + 2.6, 15.8, 0.85);
  gls.box(geos, glassCol, -25.4, totalH * 0.56, 8.44, 2.1, totalH - 2.2, 0.12);
  // 转角叠层白阳台与红栏杆（lx ∈ [-22.5, -17.5]）
  for (let f = 1; f <= 4; f++) {
    const fy = f * floorH;
    sol.box(geos, whiteTile, -20.2, fy + 0.42, 8.4, 6.2, 0.88, 3.2);
    sol.box(geos, crimson, -20.2, fy + 1.04, 9.96, 6.2, 0.10, 0.10);
  }
  // 二层左翼「主教学楼」牌匾（verified/02）
  const mainSignGeo = makeUvPlane(4.6, 0.82, LONGCHENG_ATLAS_UV.mainBuildingSign);
  sgn.add(mainSignGeo, 0xffffff, -20.2, floorH + 0.48, 10.06, 1, 1, 1, 0, 0, 0, true);
  // 室外红砖大台阶（10 级实体阶梯，直上二层）
  const stairSteps = 10;
  for (let st = 0; st < stairSteps; st++) {
    const t = st / stairSteps;
    const sy = (st + 1) * (floorH / stairSteps);
    const sz = 14.8 - t * 5.8;
    sol.groundedBox(geos, 0xb0483a, -21.8, 0, sz, 5.4, sy, 0.72, 0.45);
  }
  // 大台阶两侧红扶手斜栏板
  sol.box(geos, 0xe8ecf0, -18.95, 2.05, 11.9, 0.34, 1.15, 6.6, -0.52, 0, 0);
  sol.box(geos, crimson, -18.95, 2.70, 11.9, 0.16, 0.14, 6.8, -0.52, 0, 0);

  // === 4A-Roof: 可行走实景露天观景天台（SchoolRooftopWalkableDeck_longcheng-ms） ===
  const roofW = 26.0;
  const roofD = 11.0;
  const roofDeckLocalY = totalH; // world Y = -2.2 + 18.5 = 16.3m
  roofWalk.box(geos, 0xcfd4da, 0, roofDeckLocalY - 0.12, 0, roofW, 0.24, roofD);
  // 屋面防滑地砖网格线装饰
  roofWalk.box(geos, 0xb8bec6, 0, roofDeckLocalY + 0.015, 0, roofW - 1.2, 0.02, roofD - 1.2);

  // 天台 1.56m 实心围栏女儿墙 + 朱红钢护栏（SchoolRooftopParapet_longcheng-ms，防坠落）
  const pH = 1.56;
  const pT = 0.36;
  roofPara.box(geos, whiteTile, 0, roofDeckLocalY + pH * 0.5, roofD * 0.5 + pT * 0.5, roofW + pT * 2, pH, pT);
  roofPara.box(geos, whiteTile, 0, roofDeckLocalY + pH * 0.5, -roofD * 0.5 - pT * 0.5, roofW + pT * 2, pH, pT);
  roofPara.box(geos, whiteTile, -roofW * 0.5 - pT * 0.5, roofDeckLocalY + pH * 0.5, 0, pT, pH, roofD);
  roofPara.box(geos, whiteTile, roofW * 0.5 + pT * 0.5, roofDeckLocalY + pH * 0.5, 0, pT, pH, roofD);
  // 顶部朱红安全栏杆
  roofPara.box(geos, crimson, 0, roofDeckLocalY + pH + 0.08, roofD * 0.5 + pT * 0.5, roofW + pT * 2, 0.12, 0.12);
  roofPara.box(geos, crimson, 0, roofDeckLocalY + pH + 0.08, -roofD * 0.5 - pT * 0.5, roofW + pT * 2, 0.12, 0.12);
  // 天台楼梯间小屋（天台铁门，置于西端 lx = -10.5，远离中心出生点保证第三人称 0 遮挡）
  roofPara.box(geos, whiteTile, -10.4, roofDeckLocalY + 1.55, -2.4, 3.6, 3.1, 4.2);
  roofPara.box(geos, 0x4c5a68, -8.56, roofDeckLocalY + 1.15, -2.4, 0.16, 2.25, 1.35);
  // 天台观景木长椅与空调外机（靠北端边缘，完全不挡视线）
  addLocalBench(group, bx, baseY + roofDeckLocalY, bz, rotY, 6.5, 0.53, -3.6, 0, 2.6, '天台长椅');
  roofPara.box(geos, 0x9b663f, 6.5, roofDeckLocalY + 0.45, -3.6, 2.6, 0.16, 0.65);
  roofPara.box(geos, 0x565c64, 5.5, roofDeckLocalY + 0.22, -3.6, 0.14, 0.44, 0.55);
  roofPara.box(geos, 0x565c64, 7.5, roofDeckLocalY + 0.22, -3.6, 0.14, 0.44, 0.55);
  roofPara.box(geos, 0xd4dae0, 10.6, roofDeckLocalY + 0.65, -3.8, 1.5, 1.25, 0.85);

  buckets.heroBldgs.push(...sol.entries);
  buckets.glass.push(...gls.entries);
  buckets.signAtlas.push(...sgn.entries);
  buckets.glow.push(...glw.entries);
  buckets.rooftopDeck.push(...roofWalk.entries);
  buckets.rooftopParapet.push(...roofPara.entries);

  // === 4B. 东侧标志性「前倾斜柱翼 + 顶层二层玻璃阁楼」（verified/03–04 精雕） ===
  {
    const ex = 175.0;
    const ez = -172.0;
    const eRot = -0.953; // local +Z 朝 SW 方格广场，local +X 朝 SE 镜头方向
    const eSol = createLocalCollector(ex, baseY, ez, eRot);
    const eGls = createLocalCollector(ex, baseY, ez, eRot);
    const eW = 34.0;
    const eD = 12.6;
    const eH = 18.5;

    // 东翼主体退台阶梯楼身（面向 SE 端逐层内缩，配合标志性斜柱）
    for (let f = 0; f < 5; f++) {
      const fy = f * floorH;
      const shrink = f * 0.78;
      const segW = eW - shrink;
      const cx = -shrink * 0.5;
      // 楼层体量与白瓷砖楼板
      eSol.box(geos, whiteTile, cx, fy + floorH * 0.5, -1.0, segW, floorH, eD - 2.2);
      eSol.box(geos, whiteTrim, cx, fy + 0.18, 0.2, segW + 0.3, 0.36, eD);
      if (f >= 1) {
        // 面向广场一侧外廊与朱红栏杆
        eSol.box(geos, whiteTile, cx, fy + 0.56, eD * 0.5 + 0.1, segW + 0.2, 0.72, 0.22);
        eSol.box(geos, crimson, cx, fy + 1.12, eD * 0.5 + 0.1, segW + 0.24, 0.10, 0.12);
        eGls.box(geos, glassCol, cx, fy + 2.08, eD * 0.5 - 2.0, segW - 2.2, 1.65, 0.12);
        // 东南端面大开间朱红栏杆 + 落地窗（verified/04 正对镜头的斜立面）
        eSol.box(geos, crimson, cx + segW * 0.5 + 0.08, fy + 1.05, 0.0, 0.14, 0.12, eD - 1.0);
        eGls.box(geos, glassCol, cx + segW * 0.5 - 1.1, fy + 2.05, 0.0, 0.14, 2.05, eD - 2.2);
      } else {
        // 底层通高柱廊大窗
        eGls.box(geos, glassCol, cx + segW * 0.5 - 1.3, 2.05, 0.0, 0.14, 3.2, eD - 2.4);
      }
    }
    // 标志性 4 根前倾白色结构斜柱（从地面倾斜攀升至 5 层檐口，verified/03–04 灵魂特征）
    const slantAng = 0.205; // 沿 -X 向内倾
    for (const lzCol of [-5.8, -1.9, 1.9, 5.8]) {
      const midY = eH * 0.5;
      const colX = eW * 0.5 - Math.sin(slantAng) * midY + 0.25;
      eSol.add(geos.box, whiteTrim, colX, midY, lzCol, 0.62, eH + 0.6, 0.62, 0, 0, slantAng);
    }
    // 顶层二层挑高玻璃幕墙阁楼（+6.2m，白色混凝土框格 + 通透大玻璃，verified/04）
    const pavH = 6.2;
    const pavW = 10.5;
    const pavD = eD + 0.2;
    const pavX = eW * 0.5 - 8.8;
    eSol.box(geos, whiteTile, pavX - pavW * 0.5, eH + pavH * 0.5, 0, 0.65, pavH, pavD);
    eSol.box(geos, whiteTile, pavX, eH + pavH - 0.35, 0, pavW + 0.5, 0.72, pavD + 0.2);
    eSol.box(geos, whiteTrim, pavX + pavW * 0.5, eH + pavH * 0.5, -pavD * 0.5 + 0.35, 0.65, pavH, 0.7);
    eSol.box(geos, whiteTrim, pavX + pavW * 0.5, eH + pavH * 0.5, pavD * 0.5 - 0.35, 0.65, pavH, 0.7);
    eSol.box(geos, whiteTrim, pavX + pavW * 0.5, eH + pavH * 0.5, 0, 0.45, pavH, 0.45);
    eSol.box(geos, whiteTrim, pavX + pavW * 0.5, eH + pavH * 0.5, 0, 0.40, 0.36, pavD);
    eGls.box(geos, 0x6488a6, pavX + pavW * 0.5 - 0.25, eH + pavH * 0.5, 0, 0.18, pavH - 0.8, pavD - 1.2);
    eGls.box(geos, 0x6488a6, pavX, eH + pavH * 0.5, pavD * 0.5 - 0.18, pavW - 1.2, pavH - 0.8, 0.16);

    buckets.heroBldgs.push(...eSol.entries);
    buckets.glass.push(...eGls.entries);
  }

  // === 4C. 西南 #6891 理念山墙教学楼（115.9, -123.3，竖排红字「以人为本…」+ 4 格宣传栏 + 空中连廊） ===
  {
    const wx = 115.9;
    const wz = -123.3;
    const wRot = -2.4944;
    const wH = 16.5;
    emitGalleryTeachingBlock(
      { solid: buckets.heroBldgs, glass: buckets.glass, boxGeo: geos.box },
      {
        cx: wx, cz: wz, baseY, w: 62.2, d: 19.0, h: wH, rotY: wRot,
        floors: 5, palette: LONGCHENG_KIT_PALETTE, frontSide: 1,
      },
    );
    // 东北端高大山墙白砖面 + 竖排红字办学理念 + 底层 4 格宣传栏（facing 方格广场）
    // 注意 wRot = -2.4944 => local -X 指向 NE（正对方格广场与镜头，verified/03–04）
    const gSol = createLocalCollector(wx, baseY, wz, wRot);
    const gSgn = createLocalCollector(wx, baseY, wz, wRot);
    gSol.groundedBox(geos, whiteTile, -31.15, 0, 0, 0.55, wH + 0.6, 18.8, 0.85);
    const philGeo = makeUvPlane(13.5, 11.8, LONGCHENG_ATLAS_UV.philosophyGable);
    gSgn.add(philGeo, 0xffffff, -31.52, 9.6, 0, 1, 1, 1, 0, -Math.PI * 0.5, 0, true);
    // 底层 4 格玻璃宣传栏
    gSol.box(geos, 0xc2c8d0, -31.72, 1.55, 0, 0.32, 2.35, 13.6);
    const nbGeo = makeUvPlane(13.0, 1.95, LONGCHENG_ATLAS_UV.noticeBoard);
    gSgn.add(nbGeo, 0xffffff, -31.92, 1.55, 0, 1, 1, 1, 0, -Math.PI * 0.5, 0, true);

    // 连接 #6891 与主教学楼左塔的多层白色外廊连桥（verified/03 清晰可见）
    for (let f = 1; f <= 3; f++) {
      const fy = f * 3.6;
      gSol.box(geos, whiteTile, -30.5, fy + 0.45, 15.8, 4.2, 0.85, 13.5);
      gSol.box(geos, crimson, -32.55, fy + 1.05, 15.8, 0.12, 0.12, 13.5);
    }
    buckets.heroBldgs.push(...gSol.entries);
    buckets.signAtlas.push(...gSgn.entries);
  }

  // 返回互动主门与露天观景天台精确锚点
  const doorPos = { x: 152.6, y: sampleGroundY(mapCtx, 152.6, -196.5, baseY), z: -196.5 };
  const roofSpawnWorld = localToWorldXZ(bx, bz, rotY, 2.0, 1.2);
  const roofExitWorld = localToWorldXZ(bx, bz, rotY, -7.2, -2.4);
  return {
    doorPos,
    doorYaw: rotY,
    rooftopSpawnPos: { x: roofSpawnWorld.x, y: baseY + roofDeckLocalY + 0.25, z: roofSpawnWorld.z },
    rooftopSpawnYaw: rotY, // 朝 SE 俯瞰方格广场、柳侯公园与柳江
    rooftopExitPos: { x: roofExitWorld.x, y: baseY + roofDeckLocalY + 0.25, z: roofExitWorld.z },
    rooftopExitYaw: rotY + Math.PI * 0.5,
    rooftopBounds: {
      cx: bx,
      cz: bz,
      rotY,
      halfW: roofW * 0.5 - 0.6,
      halfD: roofD * 0.5 - 0.6,
      deckY: baseY + roofDeckLocalY,
    },
  };
}

/**
 * 5. 亮白大屋顶体育馆 #6759 + 东北 250m 红跑道 + 2 片蓝底篮球场 + 其余全校实测楼群
 */
function buildLongchengSportsAndSupportBuildings(mapCtx, geos, buckets, treeSpots) {
  const baseY = -2.2;
  const kitEmit = { solid: buckets.supportBldgs, glass: buckets.glass, boxGeo: geos.box };

  // A. 亮白色大跨度屋顶体育馆 #6759（146.5, -266.8, 46.8×34.5m, rotY = -2.5417, 卫片最醒目地标）
  {
    const gx = 146.5;
    const gz = -266.8;
    const gRot = -2.5417;
    const gW = 46.8;
    const gD = 34.5;
    const gH = 12.2;
    const col = createLocalCollector(gx, baseY, gz, gRot);
    const gls = createLocalCollector(gx, baseY, gz, gRot);
    // 主体灰白高墙 + 外露白色结构扶壁柱
    col.groundedBox(geos, 0xedeff2, 0, 0, 0, gW, gH, gD, 0.85);
    col.box(geos, 0xc8ced6, 0, 1.4, 0, gW + 0.35, 2.8, gD + 0.35);
    for (let x = -20; x <= 20; x += 6.6) {
      col.box(geos, 0xf6f8fa, x, gH * 0.5, gD * 0.5 + 0.25, 0.65, gH, 0.55);
      col.box(geos, 0xf6f8fa, x, gH * 0.5, -gD * 0.5 - 0.25, 0.65, gH, 0.55);
    }
    // 高侧采光长条玻璃窗
    gls.box(geos, 0x5c809c, 0, gH - 2.0, gD * 0.5 + 0.08, gW - 4.0, 2.2, 0.14);
    gls.box(geos, 0x5c809c, 0, gH - 2.0, -gD * 0.5 - 0.08, gW - 4.0, 2.2, 0.14);
    // 标志性亮白大跨度阶梯拱顶 + 屋面白色钢肋（完美呼应卫片亮白巨顶）
    col.box(geos, 0xf8f9fb, 0, gH + 0.55, 0, gW + 1.4, 1.0, gD + 1.4);
    col.box(geos, 0xfafbfc, 0, gH + 1.45, 0, gW + 0.4, 1.1, gD * 0.72);
    col.box(geos, 0xffffff, 0, gH + 2.25, 0, gW - 1.0, 0.85, gD * 0.42);
    for (let x = -21; x <= 21; x += 4.2) {
      col.box(geos, 0xe2e6ec, x, gH + 2.75, 0, 0.26, 0.22, gD * 0.92);
    }
    buckets.supportBldgs.push(...col.entries);
    buckets.glass.push(...gls.entries);
  }

  // B. 东北 250m 红跑道足球场 + 2 片蓝底篮球场（严格按 arcgis-longcheng-ms-grid.png 实测方位）
  {
    const tx = 212.0;
    const tz = -296.0;
    const tRot = -0.95;
    const ty = sampleMaxGroundInRect(mapCtx, tx, tz, tRot, 54.0, 30.0, 4, -2.2) + 0.08;
    const gnd = createLocalCollector(tx, ty, tz, tRot);
    // 砖红塑胶跑道（直道 + 两端圆弧弯道）
    const straightL = 48.0;
    const outerR = 27.5;
    const innerR = 19.8;
    gnd.groundedBox(geos, 0xba5144, 0, 0, 0, straightL, 0.12, outerR * 2, 0.75);
    gnd.cyl(geos, 0xba5144, -straightL * 0.5, -0.35, 0, outerR, 0.47, true);
    gnd.cyl(geos, 0xba5144, straightL * 0.5, -0.35, 0, outerR, 0.47, true);
    // 白色跑道分道标线
    for (const lz of [-25.5, -22.5, 22.5, 25.5]) {
      gnd.box(geos, 0xf2f4f6, 0, 0.135, lz, straightL, 0.02, 0.16);
    }
    // 绿草足球场内场（深浅条纹草坪）
    gnd.box(geos, 0x568c4d, 0, 0.10, 0, straightL + 16.0, 0.06, innerR * 2 - 2.0);
    for (let sx = -24; sx <= 24; sx += 8) {
      gnd.box(geos, 0x629957, sx, 0.132, 0, 4.0, 0.015, innerR * 2 - 3.0);
    }
    // 中线与球门区白线
    gnd.box(geos, 0xf4f6f8, 0, 0.145, 0, 0.24, 0.02, innerR * 2 - 3.6);
    gnd.box(geos, 0xf4f6f8, -28.0, 0.145, 0, 0.22, 0.02, 16.0);
    gnd.box(geos, 0xf4f6f8, 28.0, 0.145, 0, 0.22, 0.02, 16.0);
    buckets.walkableGround.push(...gnd.entries);

    // 紧邻体育馆与跑道之间的 2 片蓝底红边标准篮球场（174.0, -278.0，卫片极清晰！）
    const bx = 175.0;
    const bz = -278.5;
    const bRot = -0.95;
    const by = sampleMaxGroundInRect(mapCtx, bx, bz, bRot, 22.0, 16.0, 3, -2.2) + 0.09;
    const bgnd = createLocalCollector(bx, by, bz, bRot);
    const bdet = createLocalCollector(bx, by, bz, bRot);
    bgnd.groundedBox(geos, 0xb54b42, 0, 0, 0, 40.0, 0.12, 22.0, 0.75);
    for (const cx of [-9.6, 9.6]) {
      bgnd.box(geos, 0x3b6ca6, cx, 0.13, 0, 16.2, 0.04, 19.6);
      bgnd.box(geos, 0xf2f4f7, cx, 0.155, 0, 15.8, 0.018, 0.18);
      // 3D 篮球架（立柱 + 挑臂 + 透明篮板框）
      for (const side of [-1, 1]) {
        const hz = side * 9.8;
        bdet.cyl(geos, 0x38424d, cx, 0.12, hz, 0.10, 3.25, false);
        bdet.box(geos, 0x38424d, cx, 3.20, hz - side * 0.65, 0.14, 0.14, 1.35);
        bdet.box(geos, 0xf2f5f8, cx, 3.30, hz - side * 1.25, 1.80, 1.10, 0.08);
        bdet.box(geos, 0xd8462c, cx, 2.98, hz - side * 1.50, 0.50, 0.06, 0.50);
      }
    }
    buckets.walkableGround.push(...bgnd.entries);
    buckets.detailSolid.push(...bdet.entries);
  }

  // C. 全校其余实测建筑（全部使用 SchoolBuildingKit.js 实景立面，0 灰白方盒）
  // #6897 体育馆北附楼
  emitCampusHallOrLab(kitEmit, {
    cx: 137.7, cz: -296.2, baseY, w: 26.2, d: 19.4, h: 12.0, rotY: 0.5922,
    floors: 3, palette: LONGCHENG_KIT_PALETTE,
  });
  // #6900 主楼西北连体翼
  emitGalleryTeachingBlock(kitEmit, {
    cx: 139.1, cz: -205.3, baseY, w: 23.2, d: 14.2, h: 16.0, rotY: 0.6032,
    floors: 4, palette: LONGCHENG_KIT_PALETTE, frontSide: 1,
  });
  // #6756 东侧林荫小院北轻薄教学翼（严格遵照 SURVEY 留出浓荫中庭，勿遮绿荫）
  emitGalleryTeachingBlock(kitEmit, {
    cx: 204.0, cz: -234.5, baseY, w: 32.0, d: 11.2, h: 13.5, rotY: -2.4707,
    floors: 4, palette: LONGCHENG_KIT_PALETTE, frontSide: 1,
  });
  // #6895 东侧教学行政翼（校门入校左侧）
  emitGalleryTeachingBlock(kitEmit, {
    cx: 228.1, cz: -193.1, baseY, w: 41.0, d: 12.6, h: 14.5, rotY: 0.7214,
    floors: 4, palette: LONGCHENG_KIT_PALETTE, frontSide: -1,
  });
  // #6896 校门北侧门房/配楼（退离校门右翼确保 0 冲突）
  emitCampusHallOrLab(kitEmit, {
    cx: 266.9, cz: -224.6, baseY, w: 30.0, d: 10.5, h: 11.5, rotY: 0.7963,
    floors: 3, palette: LONGCHENG_KIT_PALETTE,
  });
  // 西南 L 型旧教学楼（卫片清晰可见位于 #6891 西北，88.0, -148.0）
  emitGalleryTeachingBlock(kitEmit, {
    cx: 88.0, cz: -148.0, baseY, w: 52.0, d: 13.6, h: 15.0, rotY: 0.618,
    floors: 4, palette: LONGCHENG_KIT_PALETTE, frontSide: 1,
  });

  // 校园浓荫老榕树与香樟树阵（点缀中庭绿荫、#6756 林荫小院与南门林带，避开主广场与跑道）
  for (const [tx, tz, sc] of [
    [214, -218, 1.35], [220, -226, 1.25], [202, -214, 1.28], [192, -225, 1.22],
    [164, -135, 1.32], [176, -142, 1.24], [148, -118, 1.30], [136, -85, 1.25],
    [122, -68, 1.28], [146, -54, 1.18], [100, -118, 1.22], [74, -132, 1.26],
    [118, -238, 1.22], [176, -242, 1.28], [186, -246, 1.18],
  ]) {
    treeSpots.push({ x: tx, z: tz, scale: sc });
  }
}

function buildLongchengInstancedTrees(mapCtx, treeSpots, mats, geos) {
  const grp = new THREE.Group();
  grp.name = 'Longcheng_CampusTrees';
  if (!treeSpots.length) return grp;

  const trunkInst = new THREE.InstancedMesh(geos.treeTrunk, mats.trunkMat, treeSpots.length);
  trunkInst.name = 'Longcheng_TreeTrunks';
  trunkInst.userData.walkable = false;
  trunkInst.userData.obstacle = true;

  const canopyInst = new THREE.InstancedMesh(geos.treeCanopy, mats.canopyMat, treeSpots.length);
  canopyInst.name = 'Longcheng_TreeCanopies';
  canopyInst.userData.walkable = false;
  canopyInst.userData.obstacle = false;

  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  const greens = [0x4c8848, 0x569650, 0x3f7b40, 0x62a054];

  treeSpots.forEach((t, idx) => {
    const gy = sampleGroundY(mapCtx, t.x, t.z, -2.2);
    const sc = t.scale || 1.0;
    dummy.position.set(t.x, gy - 0.15, t.z);
    dummy.rotation.set(0, (idx * 1.7) % (Math.PI * 2), 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(t.x, gy + 4.35 * sc, t.z);
    dummy.scale.set(sc * 1.05, sc * 0.92, sc * 1.05);
    dummy.updateMatrix();
    canopyInst.setMatrixAt(idx, dummy.matrix);
    cTmp.setHex(greens[idx % greens.length]);
    canopyInst.setColorAt(idx, cTmp);
  });

  trunkInst.instanceMatrix.needsUpdate = true;
  canopyInst.instanceMatrix.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;

  grp.add(trunkInst, canopyInst);
  return grp;
}

export function createLongchengCampus({ mapCtx, school } = {}) {
  const group = new THREE.Group();
  group.name = 'SchoolCampus_longcheng-ms';

  const silhouetteGroup = new THREE.Group();
  silhouetteGroup.name = 'Longcheng_SilhouetteLayer';
  const detailGroup = new THREE.Group();
  detailGroup.name = 'Longcheng_DetailLayer';
  group.add(silhouetteGroup, detailGroup);

  const geos = getSharedGeos();
  const mats = getSharedMaterials();

  const buckets = {
    gateSolid: [],
    heroBldgs: [],
    supportBldgs: [],
    detailSolid: [],
    perimeterFence: [],
    walkableGround: [],
    rooftopDeck: [],
    rooftopParapet: [],
    glass: [],
    glow: [],
    gateSign: [],
    signAtlas: [],
  };
  const treeSpots = [];

  // 1. 正大门 + 闭合 45 顶点围墙
  const gateRes = buildLongchengMainGate(mapCtx, geos, buckets, treeSpots);
  buildLongchengPerimeterWalls(mapCtx, geos, buckets);

  // 2. 中心方格升旗广场 + 校训石 + 广播塔
  const plazaRes = buildLongchengFlagPlaza(mapCtx, geos, buckets);

  // 3. 英雄教学建筑群（可玩主楼 + 斜柱玻璃阁楼翼 + #6891 理念山墙翼）
  const tbRes = buildLongchengHeroTeachingComplex(mapCtx, geos, buckets, group);

  // 4. 白顶体育馆 #6759 + 250m 跑道 + 2 蓝篮球场 + 全校实测配楼
  buildLongchengSportsAndSupportBuildings(mapCtx, geos, buckets, treeSpots);

  // 静态合批（严格控制可见网格 <= 16，0 动态光源，标牌保留完整 UV）
  mountMerged(silhouetteGroup, buckets.gateSolid, mats.solidMat, 'Longcheng_MainGateAndWalls', {
    castShadow: true, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(silhouetteGroup, buckets.heroBldgs, mats.solidMat, 'Longcheng_HeroTeachingComplex', {
    castShadow: true, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(silhouetteGroup, buckets.supportBldgs, mats.solidMat, 'Longcheng_SupportBuildings', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(silhouetteGroup, buckets.walkableGround, mats.groundMat, 'Longcheng_WalkablePlazasAndTrack', {
    castShadow: false, receiveShadow: true, walkable: true, obstacle: false, skipOutline: true,
  });
  mountMerged(silhouetteGroup, buckets.rooftopDeck, mats.groundMat, 'SchoolRooftopWalkableDeck_longcheng-ms', {
    castShadow: false, receiveShadow: true, walkable: true, obstacle: false, skipOutline: true,
  });
  mountMerged(silhouetteGroup, buckets.rooftopParapet, mats.solidMat, 'SchoolRooftopParapet_longcheng-ms', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true, isThinBarrier: true,
  });
  mountMerged(detailGroup, buckets.perimeterFence, mats.solidMat, 'Longcheng_PerimeterFenceRails', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true, isThinBarrier: true,
  });
  mountMerged(silhouetteGroup, buckets.gateSign, mats.gateSignMat, 'Longcheng_MainGateSignMesh', {
    castShadow: false, receiveShadow: false, walkable: false, obstacle: false, skipOutline: true, keepUv: true,
  });
  mountMerged(detailGroup, buckets.signAtlas, mats.signMat, 'Longcheng_SignageAtlasMesh', {
    castShadow: false, receiveShadow: false, walkable: false, obstacle: false, skipOutline: true, keepUv: true,
  });
  mountMerged(detailGroup, buckets.detailSolid, mats.solidMat, 'Longcheng_CampusDetailProps', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(detailGroup, buckets.glass, mats.glassMat, 'Longcheng_GlassCurtains', {
    castShadow: false, receiveShadow: false, walkable: false, obstacle: false, skipOutline: true,
  });
  mountMerged(detailGroup, buckets.glow, mats.glowMat, 'Longcheng_NightGlowAccents', {
    castShadow: false, receiveShadow: false, walkable: false, obstacle: false, skipOutline: true,
  });

  // 实例化校园树阵
  const treesGroup = buildLongchengInstancedTrees(mapCtx, treeSpots, mats, geos);
  detailGroup.add(treesGroup);

  // 动态件 1：迎风飘扬五星红旗
  const flagPivot = new THREE.Group();
  flagPivot.name = 'SchoolFlagPivot_longcheng-ms';
  flagPivot.position.set(plazaRes.flagAnchor.x, plazaRes.flagAnchor.y, plazaRes.flagAnchor.z);
  flagPivot.rotation.y = plazaRes.flagAnchor.rotY;
  const flagMesh = new THREE.Mesh(geos.flagGeo, mats.flagMat);
  flagMesh.name = 'SchoolFlagMesh_longcheng-ms';
  flagMesh.userData.walkable = false;
  flagMesh.userData.obstacle = false;
  flagPivot.add(flagMesh);
  detailGroup.add(flagPivot);

  // 动态件 2：广播声波脉冲光环
  const paPulseRing = new THREE.Mesh(geos.torus, mats.paPulseMat);
  paPulseRing.name = 'SchoolPaPulseRing_longcheng-ms';
  paPulseRing.position.set(plazaRes.paSpeakerPos.x, plazaRes.paSpeakerPos.y, plazaRes.paSpeakerPos.z);
  paPulseRing.visible = false;
  paPulseRing.userData.walkable = false;
  paPulseRing.userData.obstacle = false;
  paPulseRing.userData.skipAnimeOutline = true;
  detailGroup.add(paPulseRing);

  // 校区包围盒（严格 <= 700m 距离裁剪）
  const bboxMinX = 48, bboxMaxX = 292, bboxMinZ = -348, bboxMaxZ = -24;
  let elapsed = 0;
  let lastNight = -1;
  let pulseTimer = 0;

  function triggerBroadcastPulse(durationSec = 9.0) {
    pulseTimer = Math.max(pulseTimer, durationSec);
    return true;
  }

  function update(dt = 0.016, nightFactor = 0, cameraPos = null, isBroadcastActive = false) {
    const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.1);
    elapsed += safeDt;
    const nf = clamp(Number.isFinite(nightFactor) ? nightFactor : 0, 0, 1);

    if (Math.abs(nf - lastNight) > 0.01) {
      lastNight = nf;
      mats.solidMat.emissiveIntensity = 0.18 * (1 - nf * 0.72);
      mats.groundMat.emissiveIntensity = 0.12 * (1 - nf * 0.70);
      mats.gateSignMat.emissiveIntensity = 0.22 + nf * 0.65;
      mats.signMat.emissiveIntensity = 0.14 + nf * 0.45;
    }

    let showSil = true;
    let showDet = true;
    if (cameraPos && Number.isFinite(cameraPos.x) && Number.isFinite(cameraPos.z)) {
      const dx = cameraPos.x < bboxMinX ? bboxMinX - cameraPos.x : cameraPos.x > bboxMaxX ? cameraPos.x - bboxMaxX : 0;
      const dz = cameraPos.z < bboxMinZ ? bboxMinZ - cameraPos.z : cameraPos.z > bboxMaxZ ? cameraPos.z - bboxMaxZ : 0;
      const edgeDist = Math.hypot(dx, dz);
      showSil = edgeDist <= 700;
      showDet = edgeDist <= 560;
    }

    group.visible = showSil;
    silhouetteGroup.visible = showSil;
    detailGroup.visible = showSil && showDet;

    if (showSil && showDet) {
      const phase = elapsed * 2.15;
      flagPivot.rotation.y = plazaRes.flagAnchor.rotY + Math.sin(phase) * 0.16 + Math.sin(phase * 2.3) * 0.05;
      flagMesh.rotation.z = Math.sin(phase * 1.6) * 0.035;

      const pulsing = Boolean(isBroadcastActive) || pulseTimer > 0;
      if (pulseTimer > 0) pulseTimer = Math.max(0, pulseTimer - safeDt);
      if (pulsing) {
        paPulseRing.visible = true;
        const p = (elapsed * 1.45) % 1.0;
        const s = 0.7 + p * 4.5;
        paPulseRing.scale.set(s, s, s);
        paPulseRing.rotation.x = Math.sin(elapsed * 2.4) * 0.28;
        paPulseRing.rotation.z = Math.cos(elapsed * 1.9) * 0.28;
      } else if (paPulseRing.visible) {
        paPulseRing.visible = false;
      }
    } else if (pulseTimer > 0) {
      pulseTimer = Math.max(0, pulseTimer - safeDt);
    }
  }

  const meta = {
    id: school?.id || 'longcheng-ms',
    districtId: school?.districtId || 'school_011',
    name: school?.name || '柳州市龙城中学',
    shortName: school?.shortName || '龙城中学',
    englishName: school?.englishName || 'LIUZHOU LONGCHENG MIDDLE SCHOOL',
    tier: school?.tier || 'middle_school',
    district: school?.district || '城中区',
    crafted: true,
    flagship: true,
    gateStyle: 'longcheng-1to1',
    motto: school?.motto || '团结、诚实、勤奋、求实',
    founded: school?.founded || '1935年',
    landmarkTag: school?.landmarkTag || '三斜柱飞鸽校门 · 朱红栏杆主教学楼 · 方格国旗广场',
    trivia: school?.trivia || '',
    palette: school?.palette || {},
    gatePos: gateRes.gatePos,
    gateYaw: gateRes.gateYaw,
    teleportPos: gateRes.teleportPos,
    teleportYaw: gateRes.teleportYaw,
    plazaPos: plazaRes.plazaPos,
    paSpeakerPos: plazaRes.paSpeakerPos,
    doorPos: tbRes.doorPos,
    doorYaw: tbRes.doorYaw,
    rooftopSpawnPos: tbRes.rooftopSpawnPos,
    rooftopSpawnYaw: tbRes.rooftopSpawnYaw,
    rooftopExitPos: tbRes.rooftopExitPos,
    rooftopExitYaw: tbRes.rooftopExitYaw,
    rooftopBounds: tbRes.rooftopBounds,
  };

  const assetMetrics = measureAsset(group);

  return {
    id: meta.id,
    group,
    meta,
    update,
    triggerBroadcastPulse,
    metrics: assetMetrics,
    stats: assetMetrics,
    dispose() {
      safeDisposeInstance(group, { removeFromParent: true });
    },
  };
}

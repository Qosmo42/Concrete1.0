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
  LIUZHOU3Z_ATLAS_UV,
  getLiuzhou3zGateBeamTexture,
  getLiuzhou3zSignageAtlasTexture,
} from './Liuzhou3zTextures.js';
import {
  emitGalleryTeachingBlock,
  emitDormitoryBlock,
  emitCampusHallOrLab,
} from '../SchoolBuildingKit.js';

/**
 * 柳州市第三中学（三中路 86 号）1:1 零造假实景校园构建器（Liuzhou3zCampus.js）
 *
 * 严格对照 docs/references/schools/liuzhou-3z/arcgis-liuzhou-3z-grid.png、
 * SURVEY.md 与 verified/01–04 全部实拍照片 1:1 精雕：
 * - 西大门（三中路 86 号主校门 -147.8, -1778.6）：
 *   - 右侧（+X）：三阶高低错落毛面文化石圆柱塔楼（#c4bbb0 + 竖排铜金字「广西示范性普通高中 / 广西首批星级特色高中 / 全国足球特色学校」）
 *     + 门卫值班房 + 门前雕花须弥座白色石雕狮子；
 *   - 中部（10.0m×5.4m 畅通通道）：浅暖灰分缝花岗岩弧角流线悬挑门额横梁（#dcd6ca）+ 立体金字「柳 州 三 中」；
 *   - 左侧（-X）：穿透门额顶部凸出的粗圆柱石墩 + 「柳州市第三中学」竖牌 + 装饰铁艺边门 + 文化石 4 联铜匾荣誉墙；
 *   - 激光平整退界入校前坪无缝对接三中路，两侧成排盛放粉紫洋紫荆花冠（verified/04「紫荆花校园」）；
 *   - 30 顶点闭合 3D 校园围墙无缝衔接正大门左右翼与东侧次门（101.3, -1784.8）；
 * - 中心红砖礼仪升旗广场（-124, -1820）：白花岗岩国旗台 + 迎风红旗 + 「崇德·尚美·自信·立学」校训石 + 广播塔 + 宣传栏；
 * - 可互动西北主教学综合楼 #5640（-120, -1870.9, 5F）：正南畅通入口门（-120, -1859.9）+ 19.2m 实景露天观景天台；
 * - 亮天蓝大跨度金属屋顶体育馆 #5645（37.9, -1832.3, 52.3×41.5m）+ 东西向 400m 红跑道与南看台 #6709 + 4 片绿蓝标准篮球场；
 * - 全校其余 12 栋实测楼群全部采用 SchoolBuildingKit.js 外廊教学楼/阳台宿舍楼（带太阳能热水器）精雕，适配地形微坡（-2.2m → +1.7m）；
 * - 严格性能预算：<= 16 可见网格，0 动态光源，0 NaN 顶点，距离裁剪 <= 700m。
 */

const PROTO_CACHE = new Map();
const MAT_CACHE = new Map();

// 柳州三中校园建筑色板（暖米白墙体 + 晴空蓝饰带 + 浅灰石基座）
const LIUZHOU3Z_ACADEMIC_PALETTE = {
  wallMain: 0xf0ede6,
  wallDeep: 0xdedad0,
  plinth: 0xbeb7aa,
  slab: 0xf7f5f0,
  pillar: 0xf5f3ed,
  accent: 0x4888d4,
  accentDark: 0x2f63a6,
  roof: 0xd2d6dc,
  parapet: 0xeae8e2,
  windowFrame: 0x3b4858,
  glassTint: 0x466b8c,
  warmAccent: 0xd4a63a,
};

const LIUZHOU3Z_DORM_PALETTE = {
  wallMain: 0xf2ece2,
  wallDeep: 0xe2d8ca,
  plinth: 0xbab1a2,
  slab: 0xf8f5ef,
  pillar: 0xf4efe6,
  accent: 0xc27b5c,
  accentDark: 0x94573e,
  roof: 0xd0d4da,
  parapet: 0xebe5da,
  windowFrame: 0x454c54,
  glassTint: 0x4e6c82,
  warmAccent: 0x4888d4,
};

const LIUZHOU3Z_PERIMETER = [
  [-154.6, -1832.4], [-138.2, -1702.2], [-135.0, -1698.6], [-124.1, -1697.5], [-119.7, -1684.3],
  [-114.3, -1681.9], [18.8, -1693.3], [45.8, -1700.2], [92.3, -1699.0], [96.5, -1704.8],
  [97.5, -1727.7], [90.0, -1731.3], [85.5, -1737.1], [72.6, -1738.5], [70.4, -1739.7],
  [69.2, -1743.2], [67.5, -1777.6], [68.6, -1781.2], [71.9, -1784.8], [96.9, -1783.6],
  [101.3, -1784.8], [102.4, -1788.4], [93.7, -1934.2], [88.2, -1936.5], [-112.1, -1929.2],
  [-120.8, -1925.6], [-129.5, -1911.3], [-168.7, -1892.2], [-172.0, -1889.8], [-173.1, -1885.0],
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

  function groundedBox(geos, colorHex, lx, yBase, lz, w, h, d, skirt = 1.25, rx = 0, ry = 0, rz = 0) {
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
    box: getOrCreateCached(PROTO_CACHE, 'lz3_box', () => new THREE.BoxGeometry(1, 1, 1)),
    cyl8: getOrCreateCached(PROTO_CACHE, 'lz3_cyl8', () => new THREE.CylinderGeometry(1, 1, 1, 8)),
    cyl16: getOrCreateCached(PROTO_CACHE, 'lz3_cyl16', () => new THREE.CylinderGeometry(1, 1, 1, 16)),
    sphere: getOrCreateCached(PROTO_CACHE, 'lz3_sphere', () => new THREE.SphereGeometry(0.5, 10, 8)),
    torus: getOrCreateCached(PROTO_CACHE, 'lz3_torus', () => new THREE.TorusGeometry(1.0, 0.08, 8, 24)),
    flagGeo: getOrCreateCached(PROTO_CACHE, 'lz3_flag', () => {
      const g = new THREE.PlaneGeometry(2.6, 1.72, 6, 2);
      g.translate(1.3, 0, 0);
      return g;
    }),
    treeTrunk: getOrCreateCached(PROTO_CACHE, 'lz3_trunk', () => {
      const g = new THREE.CylinderGeometry(0.20, 0.34, 3.8, 7);
      g.translate(0, 1.9, 0);
      return g;
    }),
    treeCanopy: getOrCreateCached(PROTO_CACHE, 'lz3_canopy', () => {
      const g = new THREE.DodecahedronGeometry(2.45, 1);
      g.scale(1.18, 0.78, 1.18);
      return g;
    }),
  };
}

function getSharedMaterials() {
  // 西向正大门强暖阳阴影提亮（杜绝冷灰蓝死黑影）
  const solidMat = getOrCreateCached(MAT_CACHE, 'lz3_solid', () => {
    const m = createAnimeToonMaterial(0xffffff, {
      gradient: 'brightSakura',
      shadowLift: new THREE.Color(0.24, 0.22, 0.17),
      indirectShadowTint: new THREE.Color(1.03, 0.99, 0.93),
      emissive: 0xfff3de,
      emissiveIntensity: 0.19,
    });
    m.vertexColors = true;
    return m;
  });

  const groundMat = getOrCreateCached(MAT_CACHE, 'lz3_ground', () => {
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

  const glassMat = getOrCreateCached(MAT_CACHE, 'lz3_glass', () => {
    const m = createAnimeGlassMaterial(0x7ca6c4, {
      opacity: 0.78,
      emissive: 0x243b52,
      emissiveIntensity: 0.14,
    });
    m.vertexColors = true;
    return m;
  });

  const glowMat = getOrCreateCached(MAT_CACHE, 'lz3_glow', () => new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
  }));

  const gateSignMat = getOrCreateCached(MAT_CACHE, 'lz3_gateBeam', () => {
    const tex = getLiuzhou3zGateBeamTexture();
    return new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.42,
      metalness: 0.12,
      emissive: 0xfff0d4,
      emissiveMap: tex,
      emissiveIntensity: 0.20,
    });
  });

  const signMat = getOrCreateCached(MAT_CACHE, 'lz3_signAtlas', () => {
    const tex = getLiuzhou3zSignageAtlasTexture();
    return new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.45,
      metalness: 0.08,
      emissive: 0xfff2dc,
      emissiveMap: tex,
      emissiveIntensity: 0.14,
    });
  });

  const flagMat = getOrCreateCached(MAT_CACHE, 'lz3_flagMat', () => new THREE.MeshBasicMaterial({
    map: getGxustFlagTexture(),
    side: THREE.DoubleSide,
  }));

  const paPulseMat = getOrCreateCached(MAT_CACHE, 'lz3_paPulse', () => new THREE.MeshBasicMaterial({
    color: 0x7bc4ff,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  }));

  const trunkMat = getOrCreateCached(MAT_CACHE, 'lz3_trunkMat', () => createAnimeToonMaterial(0x6c5440, {
    gradient: 'brightSakura',
    shadowLift: new THREE.Color(0.18, 0.16, 0.14),
  }));

  const canopyMat = getOrCreateCached(MAT_CACHE, 'lz3_canopyMat', () => createAnimeToonMaterial(0xffffff, {
    gradient: 'brightSakura',
    shadowLift: new THREE.Color(0.22, 0.20, 0.18),
  }));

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
 * 雕刻一尊汉白玉坐姿石狮子（三中路西大门右侧三阶石塔前，verified/01–02 实拍标志）
 */
function addWhiteGuardianLion(col, geos, lx, yBase, lz) {
  const marble = 0xeeeae2;
  const marbleShade = 0xded9cf;
  const plinthStone = 0xcac4b8;
  // 双层须弥石座
  col.groundedBox(geos, plinthStone, lx, yBase, lz, 1.48, 0.24, 1.72, 0.55);
  col.box(geos, marbleShade, lx, yBase + 0.56, lz, 1.24, 0.58, 1.46);
  col.box(geos, marble, lx, yBase + 0.90, lz, 1.32, 0.14, 1.54);
  // 坐姿狮身 + 雄健胸膛 + 后腿
  col.box(geos, marble, lx, yBase + 1.42, lz - 0.12, 0.72, 0.86, 0.96, -0.22, 0, 0);
  col.sphere(geos, marble, lx, yBase + 1.56, lz + 0.18, 0.78);
  // 前肢与脚下绣球
  col.cyl(geos, marble, lx - 0.26, yBase + 0.96, lz + 0.34, 0.14, 0.72, false);
  col.cyl(geos, marble, lx + 0.26, yBase + 0.96, lz + 0.34, 0.14, 0.72, false);
  col.sphere(geos, marbleShade, lx - 0.26, yBase + 1.08, lz + 0.48, 0.34);
  // 狮首与一圈立体螺髻鬃毛
  col.sphere(geos, marble, lx, yBase + 2.04, lz + 0.28, 0.68);
  col.box(geos, marbleShade, lx, yBase + 1.94, lz + 0.56, 0.38, 0.26, 0.26);
  for (let a = 0; a < 8; a++) {
    const ang = (a / 8) * Math.PI * 2;
    col.sphere(geos, marbleShade, lx + Math.cos(ang) * 0.30, yBase + 2.06 + Math.sin(ang) * 0.26, lz + 0.14, 0.24);
  }
}

/**
 * 1. 三中路 86 号正大门（西门 -147.8, -1778.6, rotY = -1.4455）1:1 精雕（verified/01–04）
 */
function buildLiuzhou3zMainGate(mapCtx, geos, buckets, treeSpots) {
  const gx = -147.8;
  const gz = -1778.6;
  const rotY = -1.4455;
  const baseY = sampleMaxGroundInRect(mapCtx, gx, gz, rotY, 16.0, 13.0, 4, -2.2) + 0.08;

  const col = createLocalCollector(gx, baseY, gz, rotY);
  const gnd = createLocalCollector(gx, baseY, gz, rotY);
  const gls = createLocalCollector(gx, baseY, gz, rotY);
  const beamSgn = createLocalCollector(gx, baseY, gz, rotY);
  const atlasSgn = createLocalCollector(gx, baseY, gz, rotY);
  const glw = createLocalCollector(gx, baseY, gz, rotY);

  // A. 激光平整退界入校前坪（lz ∈ [-26, +13.5]，平滑衔接三中路人行道与校内主轴）
  gnd.groundedBox(geos, 0xd4d2cc, -0.5, 0.0, -4.5, 31.0, 0.14, 36.0, 1.05);
  // 门前醒目黄色网格禁停标线（verified/01 门前路面细节）
  gnd.box(geos, 0xe2b844, 0.0, 0.15, 7.6, 13.0, 0.015, 0.22);
  gnd.box(geos, 0xe2b844, 0.0, 0.15, 11.4, 13.0, 0.015, 0.22);
  // 校内向北弯往礼仪广场的平整主路
  gnd.groundedBox(geos, 0xd0cec8, -12.0, 0.0, -28.0, 26.0, 0.14, 24.0, 1.05);

  const stoneWarm = 0xc5bcb0;
  const stoneBand = 0xaba194;
  const stoneLight = 0xdcd6ca;
  const stoneDark = 0x8f877d;
  const colGranite = 0xa8a095;

  // B. 右侧（localX ∈ [+5.2, +10.8]）：三阶毛面文化石圆柱塔楼 + 门卫值班房 + 白色石雕狮子（verified/01–02）
  // 后方文化石门卫堡垒本体
  col.groundedBox(geos, stoneWarm, 7.95, 0.0, -1.55, 5.5, 6.75, 4.9, 1.25);
  // 门卫室西向通道侧窗口 + 内侧遮雨钢玻棚
  col.box(geos, 0x353b42, 5.18, 2.35, -1.55, 0.16, 1.55, 2.35);
  gls.box(geos, 0x4f6d82, 5.14, 2.35, -1.55, 0.08, 1.35, 2.12);
  col.box(geos, 0x444c56, 4.55, 3.65, -2.85, 1.45, 0.12, 3.4, 0, 0, -0.14);
  gls.box(geos, 0x6286a0, 4.55, 3.74, -2.85, 1.38, 0.06, 3.25, 0, 0, -0.14);

  // 三根高低错落并列文化石圆柱塔（内高 → 中 → 外低，verified/01–02 灵魂造型）
  const turrets = [
    { x: 6.18, z: 0.92, r: 0.96, h: 9.85, uv: LIUZHOU3Z_ATLAS_UV.towerTitle1, textH: 6.2 },
    { x: 7.88, z: 1.04, r: 0.96, h: 9.00, uv: LIUZHOU3Z_ATLAS_UV.towerTitle2, textH: 5.8 },
    { x: 9.58, z: 0.92, r: 0.96, h: 7.95, uv: LIUZHOU3Z_ATLAS_UV.towerTitle3, textH: 5.2 },
  ];
  for (const t of turrets) {
    col.cyl(geos, stoneWarm, t.x, -0.45, t.z, t.r, t.h + 0.45, true);
    // 文化石块水平凹凸分缝环带
    for (let ry = 1.2; ry < t.h - 0.5; ry += 1.35) {
      col.cyl(geos, stoneBand, t.x, ry, t.z, t.r + 0.035, 0.14, true);
    }
    // 顶冠石帽
    col.cyl(geos, stoneLight, t.x, t.h, t.z, t.r + 0.05, 0.22, true);
    // 塔身正面竖排荣誉铜字牌面
    const tg = makeUvPlane(0.92, t.textH, t.uv);
    atlasSgn.add(tg, 0xffffff, t.x, t.h * 0.54, t.z + t.r + 0.04, 1, 1, 1, 0, 0, 0, true);
  }
  // 塔楼右端衔接围墙转接石柱（flush 于 localX = +10.85）
  col.groundedBox(geos, stoneWarm, 10.75, 0.0, 0.0, 0.72, 3.35, 0.78, 1.25);
  col.box(geos, stoneLight, 10.75, 3.42, 0.0, 0.84, 0.18, 0.88);

  // 塔前汉白玉坐姿石狮子（verified/01–02）
  addWhiteGuardianLion(col, geos, 7.05, 0.14, 3.25);

  // C. 中部（localX ∈ [-8.5, +5.4], 净高 5.40m 畅通门洞）：弧角流线浅暖灰花岗岩悬挑门额横梁（verified/01–03）
  const beamBot = 5.40;
  const beamH = 2.15;
  const beamMidY = beamBot + beamH * 0.5;
  // 主直线横梁段（连接右塔至左侧弧角起点 x ∈ [-3.0, +5.4]）
  col.box(geos, stoneLight, 1.20, beamMidY, 0.55, 8.50, beamH, 2.50);
  // 门额下底白石吊顶面 + 夜景暖光带
  col.box(geos, 0xedeae2, 1.20, beamBot + 0.06, 0.55, 8.35, 0.12, 2.30);
  glw.box(geos, 0xffe4ad, 1.15, beamBot + 0.02, 0.85, 7.4, 0.06, 0.14);
  // 门额正面 UV 干挂花岗岩 + 立体金色行书「柳  州  三  中」（keepUv = true）
  const beamSignGeo = makeUvPlane(8.05, 2.02, null);
  beamSgn.add(beamSignGeo, 0xffffff, 1.20, beamMidY, 1.83, 1, 1, 1, 0, 0, 0, true);

  // 左侧优雅前突弧角段（S 型平滑多段曲线从 z=+0.55 过渡到 z=+1.68，环抱左圆柱后悬挑至 -8.45）
  const curvePts = [
    { x: -3.25, z: 0.64, ry: -0.22, w: 1.05 },
    { x: -4.15, z: 0.94, ry: -0.34, w: 1.10 },
    { x: -5.05, z: 1.32, ry: -0.24, w: 1.10 },
    { x: -5.95, z: 1.58, ry: -0.06, w: 1.25 },
  ];
  for (const cp of curvePts) {
    col.box(geos, stoneLight, cp.x, beamMidY, cp.z, cp.w, beamH, 2.50, 0, cp.ry, 0);
  }
  // 最左悬挑直段（环抱左圆柱并向左挑出 2.3m，verified/02）
  col.box(geos, stoneLight, -7.25, beamMidY, 1.64, 2.45, beamH, 2.50);
  col.box(geos, 0xedeae2, -7.25, beamBot + 0.06, 1.64, 2.30, 0.12, 2.30);

  // D. 左侧（localX ∈ [-12.6, -5.5]）：穿透门额的粗圆柱石墩 + 「柳州市第三中学」竖牌 + 装饰铁边门 + 文化石荣誉墙
  // 粗圆花岗岩石墩（从地面直贯门额顶并向上突出 1.8m 成塔冠，verified/01–03）
  col.cyl(geos, 0x353a40, -6.10, -0.30, 1.55, 0.64, 0.95, true);
  col.cyl(geos, colGranite, -6.10, 0.62, 1.55, 0.60, 8.70, true);
  col.cyl(geos, stoneLight, -6.10, 9.28, 1.55, 0.62, 0.16, true);
  // 左柱正面竖挂黑金铭牌「柳州市第三中学」
  col.box(geos, 0x8f7432, -6.10, 2.65, 2.15, 0.66, 2.96, 0.08);
  const colPlaqueGeo = makeUvPlane(0.58, 2.86, LIUZHOU3Z_ATLAS_UV.leftColumnPlaque);
  atlasSgn.add(colPlaqueGeo, 0xffffff, -6.10, 2.65, 2.21, 1, 1, 1, 0, 0, 0, true);
  // 折叠收拢的不锈钢电动伸缩门（贴左柱后侧，留足 9.8m 畅通主通道）
  col.box(geos, 0xc8ced6, -5.15, 0.78, -0.55, 0.45, 1.56, 2.15);

  // 左侧装饰小铁门框（localX ∈ [-8.8, -6.7]）
  col.box(geos, 0x3a4048, -7.75, 2.18, 0.45, 2.10, 0.10, 0.10);
  col.box(geos, 0x3a4048, -7.75, 0.52, 0.45, 2.10, 0.08, 0.08);
  for (let px = -8.6; px <= -6.9; px += 0.28) {
    col.box(geos, 0x3a4048, px, 1.35, 0.45, 0.05, 1.68, 0.05);
  }

  // 最左端文化石荣誉墙（localX ∈ [-12.6, -8.8]，斜顶石壁 + 4 块铜质竖匾，flush 衔接北围墙）
  col.groundedBox(geos, stoneWarm, -10.75, 0.0, 0.45, 3.85, 3.45, 0.95, 1.25);
  col.box(geos, stoneLight, -10.75, 3.52, 0.45, 3.98, 0.22, 1.08);
  // 荣誉墙正面 4 块铜质荣誉牌（keepUv = true）
  const honorGeo = makeUvPlane(2.85, 2.05, LIUZHOU3Z_ATLAS_UV.honorWall);
  atlasSgn.add(honorGeo, 0xffffff, -10.75, 2.02, 0.96, 1, 1, 1, 0, 0, 0, true);
  // 墙左端转接石柱（flush 于 localX = -12.65）
  col.groundedBox(geos, stoneWarm, -12.65, 0.0, 0.0, 0.72, 3.35, 0.78, 1.25);

  // 三中路门外洋紫荆花树阵（盛开粉紫花冠，置于 ±11.5m 外侧人行道，0 遮挡校门车道与相机，verified/04）
  for (const [lx, lz, sc, bauhinia] of [
    [-12.5, 11.4, 1.05, true],
    [-20.5, 11.6, 1.12, true],
    [-29.0, 11.8, 1.08, true],
    [12.2, 11.4, 1.08, true],
    [20.2, 11.6, 1.15, true],
    [28.5, 11.8, 1.06, true],
    // 校门内浓密绿荫大榕树（verified/02–03 门额背后绿荫）
    [-11.5, -9.5, 1.32, false],
    [10.2, -9.0, 1.28, false],
    [-2.5, -14.5, 1.22, false],
    [8.8, -19.0, 1.24, false],
  ]) {
    const wp = localToWorldXZ(gx, gz, rotY, lx, lz);
    treeSpots.push({ x: wp.x, z: wp.z, scale: sc, bauhinia });
  }

  buckets.gateSolid.push(...col.entries);
  buckets.walkableGround.push(...gnd.entries);
  buckets.glass.push(...gls.entries);
  buckets.gateSign.push(...beamSgn.entries);
  buckets.signAtlas.push(...atlasSgn.entries);
  buckets.glow.push(...glw.entries);

  const gatePos = { x: gx, y: baseY, z: gz };
  const tpXZ = localToWorldXZ(gx, gz, rotY, 0.0, 12.2);
  const teleportPos = { x: tpXZ.x, y: sampleGroundY(mapCtx, tpXZ.x, tpXZ.z, baseY), z: tpXZ.z };
  return {
    gatePos,
    gateYaw: rotY,
    teleportPos,
    teleportYaw: rotY + Math.PI,
  };
}

/**
 * 2. 全校 30 顶点闭合 3D 校园围墙（严丝合缝衔接西大门 [-12.65, +10.8] 与东侧次门）
 */
function buildLiuzhou3zPerimeterWalls(mapCtx, geos, buckets) {
  const gx = -147.8;
  const gz = -1778.6;
  const rotY = -1.4455;
  const cG = Math.cos(rotY);
  const sG = Math.sin(rotY);

  // 东侧次门（原标南门 101.3, -1784.8, 8.0m 敞开通道）
  const eastGate = { x: 101.3, z: -1784.8, halfW: 4.0 };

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

    // 文化石矮墙基座（带 1.4m 深裙边适配缓坡）
    pos.set(mx, baseY - 0.15, mz);
    scl.set(len, 2.55, 0.38);
    entries.push({ geo: geos.box, matrix: new THREE.Matrix4().compose(pos, q, scl), color: 0xc8bfb2 });
    // 压顶浅暖灰石线
    pos.set(mx, baseY + 1.18, mz);
    scl.set(len + 0.06, 0.14, 0.46);
    entries.push({ geo: geos.box, matrix: new THREE.Matrix4().compose(pos, q, scl), color: 0xded9cf });
    // 顶部铁艺栏杆上下横杆（独立 fenceEntries 桶 + isThinBarrier，防被 MIN_WALL_HEIGHT 过滤）
    pos.set(mx, baseY + 2.26, mz);
    scl.set(len, 0.07, 0.09);
    fenceEntries.push({ geo: geos.box, matrix: new THREE.Matrix4().compose(pos, q, scl), color: 0x353c45 });
    pos.set(mx, baseY + 1.44, mz);
    scl.set(len, 0.06, 0.08);
    fenceEntries.push({ geo: geos.box, matrix: new THREE.Matrix4().compose(pos, q, scl), color: 0x353c45 });

    // 实体石柱
    const pierStep = 6.8;
    const numPiers = Math.max(1, Math.floor(len / pierStep));
    for (let k = 0; k <= numPiers; k++) {
      const t = k / numPiers;
      const px = x0 + dx * t;
      const pz = z0 + dz * t;
      const py = sampleGroundY(mapCtx, px, pz, baseY);
      pos.set(px, py + 0.65, pz);
      scl.set(0.48, 3.65, 0.48);
      entries.push({ geo: geos.box, matrix: new THREE.Matrix4().compose(pos, q, scl), color: 0xd0c8bc });
      pos.set(px, py + 2.52, pz);
      scl.set(0.58, 0.16, 0.58);
      entries.push({ geo: geos.box, matrix: new THREE.Matrix4().compose(pos, q, scl), color: 0xe6e2d8 });
    }
    const picketCount = Math.min(28, Math.max(2, Math.floor(len / 0.88)));
    for (let k = 1; k < picketCount; k++) {
      const t = k / picketCount;
      const px = x0 + dx * t;
      const pz = z0 + dz * t;
      pos.set(px, baseY + 1.76, pz);
      scl.set(0.055, 1.02, 0.055);
      fenceEntries.push({ geo: geos.box, matrix: new THREE.Matrix4().compose(pos, q, scl), color: 0x353c45 });
    }
  };

  for (let i = 0; i < LIUZHOU3Z_PERIMETER.length; i++) {
    const a = LIUZHOU3Z_PERIMETER[i];
    const b = LIUZHOU3Z_PERIMETER[(i + 1) % LIUZHOU3Z_PERIMETER.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const segLen = Math.hypot(dx, dz);
    if (segLen < 0.5) continue;

    const gaps = [];

    // 检测西大门所在边（[-154.6,-1832.4] → [-138.2,-1702.2]）
    const dxa = a[0] - gx, dza = a[1] - gz;
    const dxb = b[0] - gx, dzb = b[1] - gz;
    const lza = dxa * sG + dza * cG;
    const lzb = dxb * sG + dzb * cG;
    if (Math.abs(lza) < 3.5 && Math.abs(lzb) < 3.5) {
      const lxa = dxa * cG - dza * sG;
      const lxb = dxb * cG - dzb * sG;
      // 西大门实景占 localX ∈ [-12.60, +10.75]
      const tA = (-12.60 - lxa) / (lxb - lxa);
      const tB = (10.75 - lxa) / (lxb - lxa);
      const g0 = clamp(Math.min(tA, tB), 0, 1);
      const g1 = clamp(Math.max(tA, tB), 0, 1);
      if (g1 - g0 > 0.01) gaps.push([g0, g1]);
    }

    // 检测东侧次门开口
    const tProj = ((eastGate.x - a[0]) * dx + (eastGate.z - a[1]) * dz) / (segLen * segLen);
    if (tProj >= -0.05 && tProj <= 1.05) {
      const px = a[0] + dx * clamp(tProj, 0, 1);
      const pz = a[1] + dz * clamp(tProj, 0, 1);
      if (Math.hypot(px - eastGate.x, pz - eastGate.z) < 4.5) {
        const dt = eastGate.halfW / segLen;
        gaps.push([clamp(tProj - dt, 0, 1), clamp(tProj + dt, 0, 1)]);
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
 * 3. 西门北侧红砖礼仪升旗广场（-124.0, -1820.0）+ 校训石 + 广播塔 + 紫荆宣传栏
 */
function buildLiuzhou3zFlagPlaza(mapCtx, geos, buckets) {
  const px = -124.0;
  const pz = -1820.0;
  const rotY = -0.0033;
  const baseY = sampleMaxGroundInRect(mapCtx, px, pz, rotY, 16.0, 16.0, 4, -1.6) + 0.10;

  const gnd = createLocalCollector(px, baseY, pz, rotY);
  const col = createLocalCollector(px, baseY, pz, rotY);
  const sgn = createLocalCollector(px, baseY, pz, rotY);

  // 红砖礼仪铺装广场（卫片西门入校北侧清晰可见的砖红石坪，连接至 #5640 正门）
  gnd.groundedBox(geos, 0xc68a78, 0, 0.0, -8.0, 30.0, 0.16, 46.0, 1.45);
  // 浅暖灰礼仪步道十字镶边
  gnd.box(geos, 0xdedad2, 0, 0.17, -8.0, 5.2, 0.025, 44.0);
  gnd.box(geos, 0xdedad2, 0, 0.17, 0.0, 28.0, 0.025, 4.6);

  // 三级白花岗岩国旗升旗台 + 红地毯 + 15.6m 金属旗杆
  const fx = 0.0;
  const fz = -2.0;
  col.groundedBox(geos, 0xe8e4dc, fx, 0.16, fz, 7.6, 0.34, 5.4, 0.85);
  col.box(geos, 0xefece4, fx, 0.66, fz, 6.2, 0.34, 4.2);
  col.box(geos, 0xf6f4ef, fx, 0.98, fz, 4.8, 0.32, 3.0);
  col.box(geos, 0xb63632, fx, 1.15, fz, 1.45, 0.03, 4.8);
  col.cyl(geos, 0xdce2e8, fx, 1.14, fz - 0.6, 0.11, 15.6, true);
  col.sphere(geos, 0xf2cb52, fx, 16.86, fz - 0.6, 0.36);

  // 校训石「崇德 · 尚美 · 自信 · 立学」（广场东侧绿篱边，距中轴 > 9m 零遮挡）
  const mx = 10.8;
  const mz = 4.5;
  col.groundedBox(geos, 0xe2ddd4, mx, 0.16, mz, 5.2, 0.44, 2.2, 0.85);
  col.box(geos, 0x457d3e, mx, 0.64, mz, 4.7, 0.12, 1.7);
  col.box(geos, 0xcac2b4, mx, 1.56, mz, 3.65, 1.85, 0.78, 0, -0.35, 0.02);
  const mottoGeo = makeUvPlane(3.25, 1.15, LIUZHOU3Z_ATLAS_UV.mottoStone);
  sgn.add(mottoGeo, 0xffffff, mx - Math.sin(-0.35) * 0.42, 1.62, mz + Math.cos(-0.35) * 0.42, 1, 1, 1, 0, -0.35, 0, true);

  // 紫荆花校园宣传栏（广场西侧）
  const nbx = -11.8;
  const nbz = -4.0;
  col.groundedBox(geos, 0x3b6ea8, nbx, 0.16, nbz, 0.55, 2.55, 7.6, 0.85);
  col.box(geos, 0x2c568a, nbx, 2.80, nbz, 1.15, 0.22, 8.2);
  const nbGeo = makeUvPlane(7.0, 1.85, LIUZHOU3Z_ATLAS_UV.noticeBoard);
  sgn.add(nbGeo, 0xffffff, nbx + 0.30, 1.55, nbz, 1, 1, 1, 0, Math.PI * 0.5, 0, true);

  // 校园广播塔
  const pax = 11.8;
  const paz = -12.5;
  col.groundedBox(geos, 0x9aa2ab, pax, 0.16, paz, 0.85, 0.55, 0.85, 0.85);
  col.cyl(geos, 0xd4dae0, pax, 0.70, paz, 0.11, 7.8, true);
  col.box(geos, 0xe8edf2, pax - 0.52, 8.15, paz, 0.56, 0.34, 0.34, 0, 0, 0.25);
  col.box(geos, 0xe8edf2, pax + 0.52, 8.15, paz, 0.56, 0.34, 0.34, 0, 0, -0.25);

  buckets.walkableGround.push(...gnd.entries);
  buckets.detailSolid.push(...col.entries);
  buckets.signAtlas.push(...sgn.entries);

  const flagW = localToWorldXZ(px, pz, rotY, fx, fz - 0.6);
  const paW = localToWorldXZ(px, pz, rotY, pax, paz);
  return {
    plazaPos: { x: px, y: baseY + 0.16, z: pz },
    flagAnchor: { x: flagW.x, y: baseY + 15.80, z: flagW.z, rotY: rotY + 0.4 },
    paSpeakerPos: { x: paW.x, y: baseY + 8.35, z: paW.z },
  };
}

/**
 * 4. 可互动西北主教学综合楼 #5640（-120.0, -1870.9, 60.8×20.9m, 5F, roofSlabY = 19.2m）
 *    + 19.2m 实景露天观景天台（俯瞰 400m 跑道、天蓝体育馆 #5645 与三中路紫荆花道）
 */
function buildLiuzhou3zHeroTeachingBuilding(mapCtx, geos, buckets, group) {
  const bx = -120.0;
  const bz = -1870.9;
  const rotY = -0.0033;
  const bW = 60.8;
  const bD = 20.9;
  const baseY = -0.8;
  const totalH = 20.0; // roofSlabY = 19.2m, roofY = 19.5m
  const floorH = 4.0;

  const sol = createLocalCollector(bx, baseY, bz, rotY);
  const gls = createLocalCollector(bx, baseY, bz, rotY);
  const sgn = createLocalCollector(bx, baseY, bz, rotY);
  const glw = createLocalCollector(bx, baseY, bz, rotY);
  const roofWalk = createLocalCollector(bx, baseY, bz, rotY);
  const roofPara = createLocalCollector(bx, baseY, bz, rotY);

  const ivoryWall = 0xf2efe8;
  const ivoryTrim = 0xf8f6f1;
  const skyBlue = 0x4888d4;
  const deepBlue = 0x2f60a0;
  const glassCol = 0x476a88;

  // 底层深裙边实心主体（适配微坡，前廊退让留出畅通入口门厅）
  sol.groundedBox(geos, ivoryWall, 0, 0, -1.6, bW, floorH, bD - 3.2, 2.2);
  // 底层南面柱廊（正中 lx = 0 处留宽 10m 畅通通道迎合 doorPos (-120, -1859.9)）
  for (const cx of [-28.0, -21.0, -14.0, -5.5, 5.5, 14.0, 21.0, 28.0]) {
    sol.groundedBox(geos, ivoryTrim, cx, 0, bD * 0.5 - 0.55, 0.62, floorH, 0.62, 1.8);
  }
  // 南面中央大气互动入口门廊雨棚 + 发光门框 + 蓝金铭牌「柳州三中 · 第一教学楼」
  sol.box(geos, deepBlue, 0, 4.05, bD * 0.5 + 0.45, 6.4, 0.42, 1.85);
  sol.box(geos, ivoryTrim, -3.15, 2.00, bD * 0.5 + 0.10, 0.42, 4.00, 0.52);
  sol.box(geos, ivoryTrim, 3.15, 2.00, bD * 0.5 + 0.10, 0.42, 4.00, 0.52);
  gls.box(geos, 0x628cb0, 0, 1.92, bD * 0.5 - 3.08, 5.2, 3.65, 0.14);
  glw.box(geos, 0xffe8b0, 0, 3.80, bD * 0.5 + 0.95, 5.4, 0.10, 0.14);
  const doorPlaqueGeo = makeUvPlane(5.2, 1.05, LIUZHOU3Z_ATLAS_UV.doorPlaque);
  sgn.add(doorPlaqueGeo, 0xffffff, 0, 4.08, bD * 0.5 + 1.42, 1, 1, 1, 0, 0, 0, true);

  // 2–5 层现代米白晴空蓝外廊教学楼主体
  sol.box(geos, ivoryWall, 0, floorH + (totalH - floorH) * 0.5, -1.5, bW, totalH - floorH, bD - 3.0);
  // 中央突出的晴空蓝垂直玻璃采光塔（严格从 2F floorH = 4.0m 起立，底层门厅 100% 畅通无碰头）
  sol.box(geos, ivoryTrim, 0, floorH + (totalH - floorH) * 0.5, bD * 0.5 - 0.4, 8.6, totalH - floorH, 1.25);
  gls.box(geos, 0x5c8ab5, 0, floorH + (totalH - floorH) * 0.5, bD * 0.5 + 0.25, 6.2, totalH - floorH - 1.2, 0.14);
  sol.box(geos, skyBlue, 0, totalH + 0.55, bD * 0.5 + 0.15, 9.2, 1.15, 1.45);

  // 每层东西双翼通长外廊 + 晴空蓝檐带 + 实心廊柱 + 玻璃窗带
  for (let f = 1; f <= 4; f++) {
    const fy = f * floorH;
    // 外廊水平挑板
    sol.box(geos, ivoryTrim, 0, fy, bD * 0.5 - 1.5, bW + 0.4, 0.38, 3.4);
    // 左右翼外廊下栏板 + 晴空蓝饰线
    for (const side of [-1, 1]) {
      const wingX = side * 17.5;
      const wingW = 24.8;
      sol.box(geos, ivoryWall, wingX, fy + 0.58, bD * 0.5 - 0.12, wingW, 0.84, 0.24);
      sol.box(geos, skyBlue, wingX, fy + 1.06, bD * 0.5 - 0.10, wingW + 0.1, 0.14, 0.26);
      gls.box(geos, glassCol, wingX, fy + 2.15, bD * 0.5 - 3.02, wingW - 1.2, 1.85, 0.12);
    }
    // 外廊立柱
    for (const cx of [-28.0, -21.0, -14.0, -7.2, 7.2, 14.0, 21.0, 28.0]) {
      sol.box(geos, ivoryTrim, cx, fy + floorH * 0.5, bD * 0.5 - 0.22, 0.36, floorH, 0.36);
    }
    // 北背面通长窗带
    gls.box(geos, glassCol, 0, fy + 2.15, -bD * 0.5 - 0.06, bW - 3.0, 1.80, 0.12);
    sol.box(geos, ivoryTrim, 0, fy, -bD * 0.5 - 0.05, bW + 0.3, 0.34, 0.36);
  }
  // 顶层挑檐与晴空蓝顶饰
  sol.box(geos, ivoryTrim, 0, totalH + 0.22, 0, bW + 0.8, 0.44, bD + 0.8);
  sol.box(geos, skyBlue, 0, totalH + 0.65, bD * 0.5 + 0.35, bW + 0.8, 0.28, 0.24);

  // === 可行走实景露天观景天台（SchoolRooftopWalkableDeck_liuzhou-3z，roofW = 30, roofD = 13） ===
  const roofW = 30.0;
  const roofD = 13.0;
  const roofDeckLocalY = totalH; // world Y = -0.8 + 20.0 = 19.2m
  roofWalk.box(geos, 0xd4d8de, 0, roofDeckLocalY - 0.12, 0, roofW, 0.24, roofD);
  roofWalk.box(geos, 0xc0c6ce, 0, roofDeckLocalY + 0.015, 0, roofW - 1.4, 0.02, roofD - 1.4);

  // 天台 1.56m 实心女儿墙 + 晴空蓝安全扶手（SchoolRooftopParapet_liuzhou-3z）
  const pH = 1.56;
  const pT = 0.38;
  roofPara.box(geos, ivoryWall, 0, roofDeckLocalY + pH * 0.5, roofD * 0.5 + pT * 0.5, roofW + pT * 2, pH, pT);
  roofPara.box(geos, ivoryWall, 0, roofDeckLocalY + pH * 0.5, -roofD * 0.5 - pT * 0.5, roofW + pT * 2, pH, pT);
  roofPara.box(geos, ivoryWall, -roofW * 0.5 - pT * 0.5, roofDeckLocalY + pH * 0.5, 0, pT, pH, roofD);
  roofPara.box(geos, ivoryWall, roofW * 0.5 + pT * 0.5, roofDeckLocalY + pH * 0.5, 0, pT, pH, roofD);
  roofPara.box(geos, skyBlue, 0, roofDeckLocalY + pH + 0.08, roofD * 0.5 + pT * 0.5, roofW + pT * 2, 0.12, 0.12);
  roofPara.box(geos, skyBlue, 0, roofDeckLocalY + pH + 0.08, -roofD * 0.5 - pT * 0.5, roofW + pT * 2, 0.12, 0.12);
  // 天台楼梯间小屋（天台铁门，置于西端 lx = -12.0，保证出生点后方 0 第三人称相机遮挡）
  roofPara.box(geos, ivoryWall, -12.0, roofDeckLocalY + 1.55, -2.5, 3.8, 3.1, 4.4);
  roofPara.box(geos, 0x45586c, -10.05, roofDeckLocalY + 1.15, -2.5, 0.16, 2.25, 1.35);
  // 观景木长椅 + 屋顶太阳能设备（靠北边缘）
  addLocalBench(group, bx, baseY + roofDeckLocalY, bz, rotY, 7.5, 0.53, -4.4, 0, 2.8, '天台长椅');
  roofPara.box(geos, 0x9c6840, 7.5, roofDeckLocalY + 0.45, -4.4, 2.8, 0.16, 0.65);
  roofPara.box(geos, 0x525a64, 6.4, roofDeckLocalY + 0.22, -4.4, 0.14, 0.44, 0.55);
  roofPara.box(geos, 0x525a64, 8.6, roofDeckLocalY + 0.22, -4.4, 0.14, 0.44, 0.55);
  roofPara.box(geos, 0xd4dae0, 12.2, roofDeckLocalY + 0.65, -4.4, 1.6, 1.25, 0.85);

  buckets.heroBldgs.push(...sol.entries);
  buckets.glass.push(...gls.entries);
  buckets.signAtlas.push(...sgn.entries);
  buckets.glow.push(...glw.entries);
  buckets.rooftopDeck.push(...roofWalk.entries);
  buckets.rooftopParapet.push(...roofPara.entries);

  const doorPos = { x: -120.0, y: sampleGroundY(mapCtx, -120.0, -1859.9, baseY), z: -1859.9 };
  const roofSpawnWorld = localToWorldXZ(bx, bz, rotY, 2.0, 1.5);
  const roofExitWorld = localToWorldXZ(bx, bz, rotY, -8.5, -2.5);
  return {
    doorPos,
    doorYaw: rotY,
    rooftopSpawnPos: { x: roofSpawnWorld.x, y: baseY + roofDeckLocalY + 0.25, z: roofSpawnWorld.z },
    rooftopSpawnYaw: rotY, // 朝南俯瞰 400m 跑道与天蓝体育馆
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
 * 5. 天蓝大屋顶体育馆 #5645 + 400m 红跑道 + 4 片绿蓝篮球场 + 全校其余 13 栋实测楼群
 */
function buildLiuzhou3zSportsAndBuildings(mapCtx, geos, buckets, treeSpots) {
  const kitEmit = { solid: buckets.supportBldgs, glass: buckets.glass, boxGeo: geos.box };

  // A. 标志性亮天蓝金属大跨度屋顶体育馆 #5645（37.9, -1832.3, 52.3×41.5m, rotY = 0.0382，卫片最醒目蓝顶地标！）
  {
    const gx = 37.9;
    const gz = -1832.3;
    const gRot = 0.0382;
    const gW = 52.3;
    const gD = 41.5;
    const gH = 12.2;
    const gY = sampleGroundY(mapCtx, gx, gz, -0.7);
    const col = createLocalCollector(gx, gY, gz, gRot);
    const gls = createLocalCollector(gx, gY, gz, gRot);

    // 暖米白高墙 + 深底裙边（适配缓坡）
    col.groundedBox(geos, 0xf0ede6, 0, 0, 0, gW, gH, gD, 2.2);
    col.groundedBox(geos, 0xc8c2b8, 0, 0, 0, gW + 0.4, 2.6, gD + 0.4, 1.8);
    // 周边白色结构扶壁柱
    for (let x = -22; x <= 22; x += 7.3) {
      col.box(geos, 0xf7f5f0, x, gH * 0.5, gD * 0.5 + 0.28, 0.72, gH, 0.58);
      col.box(geos, 0xf7f5f0, x, gH * 0.5, -gD * 0.5 - 0.28, 0.72, gH, 0.58);
    }
    // 高侧采光长窗
    gls.box(geos, 0x5c84a8, 0, gH - 2.1, gD * 0.5 + 0.08, gW - 5.0, 2.3, 0.14);
    gls.box(geos, 0x5c84a8, 0, gH - 2.1, -gD * 0.5 - 0.08, gW - 5.0, 2.3, 0.14);
    // 标志性亮天蓝金属大拱顶（#4888d4 / #599be6，带白色钢拱肋与醒目蓝挑檐）
    col.box(geos, 0x4888d4, 0, gH + 0.55, 0, gW + 2.2, 1.05, gD + 2.2);
    col.box(geos, 0x5494de, 0, gH + 1.55, 0, gW + 0.8, 1.15, gD * 0.74);
    col.box(geos, 0x62a2ea, 0, gH + 2.45, 0, gW - 0.8, 0.90, gD * 0.44);
    for (let x = -23; x <= 23; x += 4.6) {
      col.box(geos, 0xe8eff8, x, gH + 2.96, 0, 0.26, 0.20, gD * 0.96);
    }
    // 面向 400m 跑道的南向主入口挑檐门厅
    col.box(geos, 0x4888d4, 0, 4.4, gD * 0.5 + 1.6, 12.0, 0.48, 3.2);
    gls.box(geos, 0x5c84a8, 0, 2.1, gD * 0.5 + 0.14, 9.6, 3.8, 0.14);

    buckets.heroBldgs.push(...col.entries);
    buckets.glass.push(...gls.entries);
  }

  // B. 东西向 400m 红塑胶跑道足球场 + 南看台 #6709（-24.0, -1754.0, 175×95m）
  {
    const tx = -24.0;
    const tz = -1754.0;
    const tRot = 0.03;
    const ty = sampleMaxGroundInRect(mapCtx, tx, tz, tRot, 86.0, 46.0, 5, -1.8) + 0.09;
    const gnd = createLocalCollector(tx, ty, tz, tRot);
    const det = createLocalCollector(tx, ty, tz, tRot);

    const straightL = 82.0;
    const outerR = 45.0;
    const innerR = 34.5;
    // 暗红塑胶跑道（直道 + 两端标准圆弧弯道，带深裙边防地形穿帮）
    gnd.groundedBox(geos, 0xb84f42, 0, 0, 0, straightL, 0.14, outerR * 2, 1.45);
    gnd.cyl(geos, 0xb84f42, -straightL * 0.5, -0.75, 0, outerR, 0.89, true);
    gnd.cyl(geos, 0xb84f42, straightL * 0.5, -0.75, 0, outerR, 0.89, true);
    // 跑道白分道线
    for (const lz of [-42.2, -39.2, -36.2, 36.2, 39.2, 42.2]) {
      gnd.box(geos, 0xf2f4f6, 0, 0.155, lz, straightL, 0.02, 0.16);
    }
    // 绿草足球场内场（深浅条纹草皮，全国足球特色学校！）
    gnd.box(geos, 0x4e8647, 0, 0.11, 0, straightL + 22.0, 0.07, innerR * 2 - 2.4);
    for (let sx = -44; sx <= 44; sx += 11) {
      gnd.box(geos, 0x5c9653, sx, 0.15, 0, 5.5, 0.015, innerR * 2 - 3.6);
    }
    // 足球场中线、禁区白线与两端球门
    gnd.box(geos, 0xf4f6f8, 0, 0.165, 0, 0.26, 0.02, innerR * 2 - 4.0);
    gnd.box(geos, 0xf4f6f8, -46.0, 0.165, 0, 0.24, 0.02, 24.0);
    gnd.box(geos, 0xf4f6f8, 46.0, 0.165, 0, 0.24, 0.02, 24.0);
    for (const side of [-1, 1]) {
      const gx = side * 51.0;
      det.cyl(geos, 0xf4f6f8, gx, 0.16, -3.6, 0.08, 2.55, false);
      det.cyl(geos, 0xf4f6f8, gx, 0.16, 3.6, 0.08, 2.55, false);
      det.box(geos, 0xf4f6f8, gx, 2.68, 0, 0.14, 0.14, 7.3);
    }
    buckets.walkableGround.push(...gnd.entries);
    buckets.detailSolid.push(...det.entries);

    // #6709 南侧小看台/主席台（-27.6, -1695.8, 21.4×6.3m, rotY = 0.028）
    const sy = sampleGroundY(mapCtx, -27.6, -1695.8, -2.0);
    const stCol = createLocalCollector(-27.6, sy, -1695.8, 0.028);
    stCol.groundedBox(geos, 0xe8e4dc, 0, 0, 0, 21.4, 3.6, 6.3, 1.45);
    for (let step = 0; step < 4; step++) {
      stCol.box(geos, step % 2 === 0 ? 0x4888d4 : 0xf4f2ec, 0, 0.55 + step * 0.55, -2.6 + step * 1.15, 20.6, 0.42, 1.05);
    }
    stCol.box(geos, 0xf6f4ee, 0, 4.95, -0.4, 22.0, 0.34, 7.2, -0.08, 0, 0);
    for (const px of [-9.5, -3.2, 3.2, 9.5]) {
      stCol.cyl(geos, 0xd0d6dc, px, 2.2, 2.6, 0.14, 2.8, false);
    }
    buckets.supportBldgs.push(...stCol.entries);
  }

  // C. 操场北侧 4 座绿底蓝边标准篮球场（X = -86, -63, -40, -17, Z = -1828，卫片清晰可见）
  {
    const bcx = -51.5;
    const bcz = -1828.0;
    const bRot = 0.02;
    const bcy = sampleMaxGroundInRect(mapCtx, bcx, bcz, bRot, 48.0, 18.0, 4, -1.2) + 0.10;
    const bgnd = createLocalCollector(bcx, bcy, bcz, bRot);
    const bdet = createLocalCollector(bcx, bcy, bcz, bRot);
    // 红砖底坪边框 + 4 片标准绿底蓝边篮球场
    bgnd.groundedBox(geos, 0xc47e6c, 0, 0, 0, 94.0, 0.16, 33.0, 1.45);
    for (const cx of [-34.5, -11.5, 11.5, 34.5]) {
      bgnd.box(geos, 0x3b6ca8, cx, 0.17, 0, 18.2, 0.04, 29.5);
      bgnd.box(geos, 0x3f845e, cx, 0.19, 0, 15.6, 0.03, 26.8);
      bgnd.box(geos, 0xf2f4f7, cx, 0.21, 0, 15.2, 0.015, 0.18);
      // 3D 篮球架
      for (const side of [-1, 1]) {
        const hz = side * 13.4;
        bdet.cyl(geos, 0x38424d, cx, 0.16, hz, 0.10, 3.25, false);
        bdet.box(geos, 0x38424d, cx, 3.22, hz - side * 0.65, 0.14, 0.14, 1.35);
        bdet.box(geos, 0xf2f5f8, cx, 3.32, hz - side * 1.25, 1.80, 1.10, 0.08);
        bdet.box(geos, 0xd8462c, cx, 3.00, hz - side * 1.50, 0.50, 0.06, 0.50);
      }
    }
    buckets.walkableGround.push(...bgnd.entries);
    buckets.detailSolid.push(...bdet.entries);
  }

  // D. 全校其余 12 栋实测建筑（100% SchoolBuildingKit.js 实景立面，按实测高程落座 + 深裙边，0 灰白方盒）
  const emitBuilding = (type, spec) => {
    const gy = sampleGroundY(mapCtx, spec.cx, spec.cz, spec.fallbackY);
    const opts = {
      cx: spec.cx,
      cz: spec.cz,
      baseY: gy - 0.35, // 微压入地面确保缓坡四脚 100% 扎实贴地
      w: spec.w,
      d: spec.d,
      h: spec.h + 0.35,
      rotY: spec.rotY,
      floors: spec.floors,
      palette: spec.palette || LIUZHOU3Z_ACADEMIC_PALETTE,
      frontSide: spec.frontSide ?? 1,
    };
    if (type === 'dorm') emitDormitoryBlock(kitEmit, opts);
    else if (type === 'hall') emitCampusHallOrLab(kitEmit, opts);
    else emitGalleryTeachingBlock(kitEmit, opts);
  };

  // #5647 西北教学楼北附翼（与 #5640 构成 L 型合院）
  emitBuilding('teach', { cx: -101.5, cz: -1892.0, w: 38.5, d: 24.0, h: 18.0, rotY: -1.563, floors: 5, fallbackY: -0.2 });
  // #5642 北排主教学楼（中）
  emitBuilding('teach', { cx: 2.1, cz: -1912.6, w: 63.3, d: 13.2, h: 19.0, rotY: -0.0016, floors: 5, fallbackY: 1.7 });
  // #5641 中排教学楼（面向 4 片篮球场）
  emitBuilding('teach', { cx: 15.7, cz: -1877.2, w: 58.5, d: 12.2, h: 19.0, rotY: 0.0359, floors: 5, fallbackY: 0.9 });
  // #5643 东北 6 层实验楼
  emitBuilding('hall', { cx: 65.8, cz: -1906.5, w: 48.7, d: 14.3, h: 21.0, rotY: -3.1313, floors: 6, fallbackY: 1.5 });
  // #5758 / #5757 / #5761 中北排教学/宿舍楼群
  emitBuilding('teach', { cx: -58.4, cz: -1915.4, w: 44.3, d: 11.4, h: 18.0, rotY: -3.1416, floors: 5, fallbackY: 0.6 });
  emitBuilding('teach', { cx: -58.6, cz: -1877.2, w: 34.6, d: 11.1, h: 17.0, rotY: -3.1416, floors: 5, fallbackY: 0.3 });
  emitBuilding('hall', { cx: -66.8, cz: -1893.8, w: 17.2, d: 12.3, h: 11.0, rotY: -3.1416, floors: 3, fallbackY: 0.4 });
  // #5766 / #6701 东/东南学生宿舍公寓楼（带 3D 阳台与屋顶太阳能热水器）
  emitBuilding('dorm', { cx: 88.7, cz: -1806.0, w: 30.3, d: 28.9, h: 18.0, rotY: 0.0267, floors: 5, fallbackY: -1.3, palette: LIUZHOU3Z_DORM_PALETTE });
  emitBuilding('dorm', { cx: 76.4, cz: -1718.0, w: 41.9, d: 17.1, h: 16.0, rotY: 0.0389, floors: 5, fallbackY: -2.2, palette: LIUZHOU3Z_DORM_PALETTE });
  // #5764 / #5778 / #5782 西北后勤/东侧配套小楼
  emitBuilding('hall', { cx: -163.0, cz: -1882.5, w: 23.7, d: 9.9, h: 8.0, rotY: -1.4349, floors: 2, fallbackY: -1.2 });
  emitBuilding('hall', { cx: 90.2, cz: -1859.4, w: 19.3, d: 11.0, h: 7.5, rotY: 1.5708, floors: 2, fallbackY: -0.4 });
  emitBuilding('hall', { cx: 76.8, cz: -1836.6, w: 31.7, d: 6.3, h: 7.5, rotY: -1.5487, floors: 2, fallbackY: -0.7 });

  // 校内成片绿荫大榕树 + 盛开粉紫洋紫荆（「紫荆花校园」氛围，严格避开跑道、球场与建筑）
  for (const [tx, tz, sc, bauhinia] of [
    // 操场北侧与教学楼间紫荆花荫道
    [-98, -1808, 1.18, true], [-76, -1806, 1.15, true], [-52, -1806, 1.20, true],
    [-28, -1806, 1.14, true], [-4, -1806, 1.18, true], [18, -1806, 1.16, true],
    // 操场西侧与西南浓荫榕树林
    [-124, -1732, 1.32, false], [-126, -1716, 1.28, false], [-112, -1706, 1.25, false],
    [-132, -1748, 1.22, true], [-134, -1764, 1.16, true],
    // 教学楼间中庭绿树
    [-88, -1860, 1.22, false], [-58, -1858, 1.24, false], [-22, -1858, 1.20, false],
    [16, -1858, 1.22, true], [52, -1864, 1.26, false], [64, -1886, 1.18, true],
    // 东北与东南绿带
    [82, -1888, 1.20, false], [68, -1756, 1.22, true], [54, -1716, 1.20, false],
  ]) {
    treeSpots.push({ x: tx, z: tz, scale: sc, bauhinia });
  }
}

function buildLiuzhou3zInstancedTrees(mapCtx, treeSpots, mats, geos) {
  const grp = new THREE.Group();
  grp.name = 'Liuzhou3z_CampusTrees';
  if (!treeSpots.length) return grp;

  const trunkInst = new THREE.InstancedMesh(geos.treeTrunk, mats.trunkMat, treeSpots.length);
  trunkInst.name = 'Liuzhou3z_TreeTrunks';
  trunkInst.userData.walkable = false;
  trunkInst.userData.obstacle = true;

  const canopyInst = new THREE.InstancedMesh(geos.treeCanopy, mats.canopyMat, treeSpots.length);
  canopyInst.name = 'Liuzhou3z_TreeCanopies';
  canopyInst.userData.walkable = false;
  canopyInst.userData.obstacle = false;

  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  const greens = [0x4b8747, 0x56964f, 0x3f7b40, 0x62a054];
  const pinks = [0xe89bc4, 0xf2b2d5, 0xde82b5, 0xedb0d0];

  treeSpots.forEach((t, idx) => {
    const gy = sampleGroundY(mapCtx, t.x, t.z, -1.6);
    const sc = t.scale || 1.0;
    dummy.position.set(t.x, gy - 0.15, t.z);
    dummy.rotation.set(0, (idx * 1.9) % (Math.PI * 2), 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(t.x, gy + 4.35 * sc, t.z);
    dummy.scale.set(sc * 1.06, sc * 0.92, sc * 1.06);
    dummy.updateMatrix();
    canopyInst.setMatrixAt(idx, dummy.matrix);
    cTmp.setHex(t.bauhinia ? pinks[idx % pinks.length] : greens[idx % greens.length]);
    canopyInst.setColorAt(idx, cTmp);
  });

  trunkInst.instanceMatrix.needsUpdate = true;
  canopyInst.instanceMatrix.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;

  grp.add(trunkInst, canopyInst);
  return grp;
}

export function createLiuzhou3zCampus({ mapCtx, school } = {}) {
  const group = new THREE.Group();
  group.name = 'SchoolCampus_liuzhou-3z';

  const silhouetteGroup = new THREE.Group();
  silhouetteGroup.name = 'Liuzhou3z_SilhouetteLayer';
  const detailGroup = new THREE.Group();
  detailGroup.name = 'Liuzhou3z_DetailLayer';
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

  // 1. 三中路西大门（三阶文化石圆塔+白石狮+弧角门额金字「柳州三中」+左圆石柱+荣誉墙）+ 闭合 30 顶点围墙
  const gateRes = buildLiuzhou3zMainGate(mapCtx, geos, buckets, treeSpots);
  buildLiuzhou3zPerimeterWalls(mapCtx, geos, buckets);

  // 2. 西门北侧红砖礼仪升旗广场 + 校训石 + 紫荆宣传栏 + 广播塔
  const plazaRes = buildLiuzhou3zFlagPlaza(mapCtx, geos, buckets);

  // 3. 可互动西北主教学楼 #5640 + 19.2m 实景露天观景天台
  const tbRes = buildLiuzhou3zHeroTeachingBuilding(mapCtx, geos, buckets, group);

  // 4. 亮天蓝大屋顶体育馆 #5645 + 400m 红跑道 + 4 片篮球场 + 全校 12 栋实测校舍
  buildLiuzhou3zSportsAndBuildings(mapCtx, geos, buckets, treeSpots);

  // 静态合批（严格控制可见网格 <= 16，0 动态光源，标牌完整保留 UV）
  mountMerged(silhouetteGroup, buckets.gateSolid, mats.solidMat, 'Liuzhou3z_MainGateAndWalls', {
    castShadow: true, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(silhouetteGroup, buckets.heroBldgs, mats.solidMat, 'Liuzhou3z_HeroBuildings', {
    castShadow: true, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(silhouetteGroup, buckets.supportBldgs, mats.solidMat, 'Liuzhou3z_SupportBuildings', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(silhouetteGroup, buckets.walkableGround, mats.groundMat, 'Liuzhou3z_WalkablePlazasAndTrack', {
    castShadow: false, receiveShadow: true, walkable: true, obstacle: false, skipOutline: true,
  });
  mountMerged(silhouetteGroup, buckets.rooftopDeck, mats.groundMat, 'SchoolRooftopWalkableDeck_liuzhou-3z', {
    castShadow: false, receiveShadow: true, walkable: true, obstacle: false, skipOutline: true,
  });
  mountMerged(silhouetteGroup, buckets.rooftopParapet, mats.solidMat, 'SchoolRooftopParapet_liuzhou-3z', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true, isThinBarrier: true,
  });
  mountMerged(detailGroup, buckets.perimeterFence, mats.solidMat, 'Liuzhou3z_PerimeterFenceRails', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true, isThinBarrier: true,
  });
  mountMerged(silhouetteGroup, buckets.gateSign, mats.gateSignMat, 'Liuzhou3z_MainGateSignMesh', {
    castShadow: false, receiveShadow: false, walkable: false, obstacle: false, skipOutline: true, keepUv: true,
  });
  mountMerged(detailGroup, buckets.signAtlas, mats.signMat, 'Liuzhou3z_SignageAtlasMesh', {
    castShadow: false, receiveShadow: false, walkable: false, obstacle: false, skipOutline: true, keepUv: true,
  });
  mountMerged(detailGroup, buckets.detailSolid, mats.solidMat, 'Liuzhou3z_CampusDetailProps', {
    castShadow: false, receiveShadow: true, walkable: false, obstacle: true,
  });
  mountMerged(detailGroup, buckets.glass, mats.glassMat, 'Liuzhou3z_GlassCurtains', {
    castShadow: false, receiveShadow: false, walkable: false, obstacle: false, skipOutline: true,
  });
  mountMerged(detailGroup, buckets.glow, mats.glowMat, 'Liuzhou3z_NightGlowAccents', {
    castShadow: false, receiveShadow: false, walkable: false, obstacle: false, skipOutline: true,
  });

  // 实例化洋紫荆花树与校园浓荫乔木
  const treesGroup = buildLiuzhou3zInstancedTrees(mapCtx, treeSpots, mats, geos);
  detailGroup.add(treesGroup);

  // 动态件 1：迎风飘扬五星红旗
  const flagPivot = new THREE.Group();
  flagPivot.name = 'SchoolFlagPivot_liuzhou-3z';
  flagPivot.position.set(plazaRes.flagAnchor.x, plazaRes.flagAnchor.y, plazaRes.flagAnchor.z);
  flagPivot.rotation.y = plazaRes.flagAnchor.rotY;
  const flagMesh = new THREE.Mesh(geos.flagGeo, mats.flagMat);
  flagMesh.name = 'SchoolFlagMesh_liuzhou-3z';
  flagMesh.userData.walkable = false;
  flagMesh.userData.obstacle = false;
  flagPivot.add(flagMesh);
  detailGroup.add(flagPivot);

  // 动态件 2：广播声波脉冲光环
  const paPulseRing = new THREE.Mesh(geos.torus, mats.paPulseMat);
  paPulseRing.name = 'SchoolPaPulseRing_liuzhou-3z';
  paPulseRing.position.set(plazaRes.paSpeakerPos.x, plazaRes.paSpeakerPos.y, plazaRes.paSpeakerPos.z);
  paPulseRing.visible = false;
  paPulseRing.userData.walkable = false;
  paPulseRing.userData.obstacle = false;
  paPulseRing.userData.skipAnimeOutline = true;
  detailGroup.add(paPulseRing);

  // 校区包围盒（严格 <= 700m 距离裁剪）
  const bboxMinX = -175, bboxMaxX = 105, bboxMinZ = -1938, bboxMaxZ = -1680;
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
      mats.solidMat.emissiveIntensity = 0.19 * (1 - nf * 0.72);
      mats.groundMat.emissiveIntensity = 0.12 * (1 - nf * 0.70);
      mats.gateSignMat.emissiveIntensity = 0.20 + nf * 0.65;
      mats.signMat.emissiveIntensity = 0.14 + nf * 0.48;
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
    id: school?.id || 'liuzhou-3z',
    districtId: school?.districtId || 'school_004',
    name: school?.name || '柳州市第三中学',
    shortName: school?.shortName || '柳州三中',
    englishName: school?.englishName || 'LIUZHOU NO.3 HIGH SCHOOL',
    tier: school?.tier || 'high_school',
    district: school?.district || '城中区',
    crafted: true,
    flagship: true,
    gateStyle: 'liuzhou-3z-1to1',
    motto: school?.motto || '崇德、尚美、自信、立学',
    founded: school?.founded || '1955年',
    landmarkTag: school?.landmarkTag || '三阶文化石堡校门 · 天蓝体育馆 · 紫荆花校园',
    trivia: school?.trivia || '',
    palette: school?.palette || {},
    gatePos: gateRes.gatePos,
    gateYaw: gateRes.gateYaw,
    teleportPos: gateRes.teleportPos,
    teleportYaw: gateRes.teleportYaw,
    eastGatePos: { x: 101.3, y: sampleGroundY(mapCtx, 101.3, -1784.8, -1.6), z: -1784.8 },
    eastGateYaw: 1.304,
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

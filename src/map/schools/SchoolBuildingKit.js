import * as THREE from 'three';

/**
 * 柳州实景校园建筑精雕组件库（src/map/schools/SchoolBuildingKit.js）
 *
 * 为《网上柳州》所有 1:1 实景精雕校园（广西科技大学文昌校区、柳州铁一中学城站校区，
 * 以及后续龙城中学、柳州高中、三中、八中、柳职大等）提供统一、立体、低面数的广西校园建筑原型，
 * 彻底消灭校园内部的平板贴条灰盒子：
 *
 * 1. `emitGalleryTeachingBlock(emit, opts)` — 广西经典外廊式教学楼 / 实验楼
 *    真实内退核心体 + 逐层出挑开放式外廊板 + 1.02m 栏板 + 深色金属扶手 + 通高白结构柱 +
 *    内凹教室玻璃窗带 + 凸出楼梯间通高玻璃竖井 + 底层挑檐雨棚与石阶 + 凹陷屋顶女儿墙与楼梯间顶屋
 * 2. `emitDormitoryBlock(emit, opts)` — 广西经典阳台式学生宿舍楼
 *    逐层出挑阳台板 + 通高分户隔墙翼片（真实立体分间阳台）+ 实心矮栏板与深色铁艺上栏杆 +
 *    内凹推拉门窗 + 空调外机块 + 屋顶倾斜深蓝集热板与银白集热水箱（广西校园标志性屋顶太阳能群）
 * 3. `emitCampusHallOrLab(emit, opts)` — 校园食堂 / 艺术楼 / 科技配楼 / 大礼堂
 *    挑高大片格栅玻璃幕墙 + 3D 竖向窗挺 + 水平建筑遮阳百叶翼片 + 宽体底层悬挑入口雨棚与大石阶 +
 *    四面屋顶女儿墙与屋顶新风机组
 *
 * 性能与架构铁律：
 * - 单栋仅 ~420–1,080 三角面（零圆球/高面数圆柱），0 动态实时光源，0 新增 DrawCall（直接并入校园 solid / glass 桶）；
 * - 支持两种 `emit` 传入方式：
 *   A) 桶对象：`{ solid: buckets.campusEast, glass: buckets.glass, boxGeo: geos.box }`（零样板代码，内部自动合成 Matrix4 并压入）；
 *   B) 回调函数：`emitBox(wx, wy, wz, w, h, d, hex, rotY, targetBucket, rx, rz)`（兼容自定义世界坐标网格发射器）。
 */

export const CAMPUS_PALETTES = Object.freeze({
  // 广西科技大学文昌校区：洁白暖米白学院教学楼 + 灰蓝窗饰线脚
  gxustAcademic: Object.freeze({
    wall: 0xf3eee3,
    trim: 0xfbf9f3,
    accent: 0x4b6e8e,
    parapet: 0xe5dfd2,
    plinth: 0xc9c2b6,
    roof: 0xc7c2b8,
    glass: 0x2f4d68,
    darkMetal: 0x35404c,
    canopy: 0xd9dee4,
    acUnit: 0xd7dce0,
  }),
  // 广西科技大学文昌校区：暖米白 + 浅陶红腰线学生宿舍
  gxustDormWarm: Object.freeze({
    wall: 0xf5ede0,
    trim: 0xfbf7f0,
    accent: 0xd69a7d,
    parapet: 0xe6dac9,
    plinth: 0xc7bdb0,
    roof: 0xc6beb2,
    glass: 0x354d61,
    darkMetal: 0x3b3d40,
    canopy: 0xdfd7ca,
    acUnit: 0xd8dce0,
  }),
  // 柳州铁一中学（城站校区）：暖米白 + 经典钴蓝饰带教学楼
  liutieCreamBlue: Object.freeze({
    wall: 0xf4eee0,
    trim: 0xfbfaf5,
    accent: 0x316296,
    parapet: 0xe6dfd0,
    plinth: 0xc8c2b6,
    roof: 0xc9c6be,
    glass: 0x2e4e6e,
    darkMetal: 0x343d48,
    canopy: 0xdce1e6,
    acUnit: 0xd7dce0,
  }),
  // 柳州铁一中学（城站校区）：暖阳米杏 + 陶土红学生宿舍
  liutieDormTerracotta: Object.freeze({
    wall: 0xf3eadb,
    trim: 0xf9f5ed,
    accent: 0xcd8b69,
    parapet: 0xe4d9c7,
    plinth: 0xc5bbb0,
    roof: 0xc4bdb2,
    glass: 0x354c60,
    darkMetal: 0x393b40,
    canopy: 0xded6c9,
    acUnit: 0xd7dce0,
  }),
  // 通用现代校园食堂 / 艺术楼 / 科技配楼
  campusHallModern: Object.freeze({
    wall: 0xf2efe8,
    trim: 0xfaf8f2,
    accent: 0x426482,
    parapet: 0xe2ddd2,
    plinth: 0xc2bcb2,
    roof: 0xbeb9b0,
    glass: 0x2d4e6b,
    darkMetal: 0x323b45,
    canopy: 0xd7dce2,
    acUnit: 0xd5dadf,
  }),
});

let _fallbackBoxGeo = null;
function getSharedUnitBoxGeo() {
  if (!_fallbackBoxGeo) {
    _fallbackBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  }
  return _fallbackBoxGeo;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * 将 `{ solid, glass, boxGeo }` 桶对象封装为标准世界坐标 `emitBox` 回调，
 * 也支持直接透传用户自定义函数 `emit(wx, wy, wz, w, h, d, hex, rotY, targetBucket, rx, rz)`。
 */
export function createBucketEmitter(solidBucket, glassBucket, boxGeo = null) {
  const geo = boxGeo || getSharedUnitBoxGeo();
  const pos = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();

  return function emitBox(wx, wy, wz, w, h, d, hex, rotY = 0, targetBucket = 'solid', rx = 0, rz = 0) {
    if (
      !Number.isFinite(wx) ||
      !Number.isFinite(wy) ||
      !Number.isFinite(wz) ||
      !Number.isFinite(w) ||
      !Number.isFinite(h) ||
      !Number.isFinite(d) ||
      w <= 0.005 ||
      h <= 0.005 ||
      d <= 0.005
    ) {
      return;
    }
    const bucket = targetBucket === 'glass' ? glassBucket : solidBucket;
    if (!bucket) return;
    pos.set(wx, wy, wz);
    euler.set(rx || 0, rotY || 0, rz || 0, 'YXZ');
    quat.setFromEuler(euler);
    scl.set(w, h, d);
    const matrix = new THREE.Matrix4().compose(pos, quat, scl);
    bucket.push({ geo, matrix, color: hex });
  };
}

function resolveEmitter(emit) {
  if (typeof emit === 'function') return emit;
  if (emit && typeof emit === 'object') {
    return createBucketEmitter(emit.solid || emit.solidBucket, emit.glass || emit.glassBucket, emit.boxGeo || null);
  }
  throw new Error('[SchoolBuildingKit] emit must be a callback function or { solid, glass, boxGeo? }');
}

function makeLocalPlacer(emitFn, cx, baseY, cz, rotY) {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return {
    box(lx, ly, lz, w, h, d, hex, bucket = 'solid', localRx = 0, localRy = 0, localRz = 0) {
      if (w <= 0.01 || h <= 0.01 || d <= 0.01) return;
      const wx = cx + lx * c + lz * s;
      const wz = cz - lx * s + lz * c;
      const wy = baseY + ly;
      emitFn(wx, wy, wz, w, h, d, hex, rotY + localRy, bucket, localRx, localRz);
    },
    grounded(lx, yBottom, lz, w, h, d, hex, skirt = 0.85, bucket = 'solid') {
      const totalH = h + skirt;
      this.box(lx, yBottom + h * 0.5 - skirt * 0.5, lz, w, totalH, d, hex, bucket);
    },
  };
}

function resolvePalette(basePalette, overrides) {
  if (!overrides) return basePalette;
  return { ...basePalette, ...overrides };
}

function emitRoofParapetAndPenthouse(place, w, d, h, pal, stairX, hasPenthouse = true) {
  const parH = clamp(h * 0.065, 0.72, 1.05);
  const parT = 0.34;
  const roofY = h;

  // 凹陷屋顶板 + 四面立体女儿墙（告别平板盖子）
  place.box(0, roofY - 0.14, 0, w - parT * 1.4, 0.28, d - parT * 1.4, pal.roof);
  place.box(0, roofY + parH * 0.5, d * 0.5 - parT * 0.5, w + 0.18, parH, parT, pal.parapet);
  place.box(0, roofY + parH * 0.5, -d * 0.5 + parT * 0.5, w + 0.18, parH, parT, pal.parapet);
  place.box(-w * 0.5 + parT * 0.5, roofY + parH * 0.5, 0, parT, parH, Math.max(0.5, d - parT * 2), pal.parapet);
  place.box(w * 0.5 - parT * 0.5, roofY + parH * 0.5, 0, parT, parH, Math.max(0.5, d - parT * 2), pal.parapet);

  // 顶部压顶线脚（前后面提亮轮廓）
  place.box(0, roofY + parH + 0.08, d * 0.5 - parT * 0.5, w + 0.34, 0.16, parT + 0.14, pal.trim);
  place.box(0, roofY + parH + 0.08, -d * 0.5 + parT * 0.5, w + 0.34, 0.16, parT + 0.14, pal.trim);

  if (hasPenthouse && w >= 14 && d >= 8) {
    const pw = clamp(w * 0.14, 3.6, 5.8);
    const pd = clamp(d * 0.34, 3.2, 5.2);
    const ph = 2.55;
    const px = clamp(stairX, -w * 0.5 + pw * 0.5 + 1.4, w * 0.5 - pw * 0.5 - 1.4);
    place.box(px, roofY + ph * 0.5, 0, pw, ph, pd, pal.wall);
    place.box(px, roofY + ph + 0.12, 0, pw + 0.55, 0.24, pd + 0.55, pal.trim);
  }
}

function emitEntranceCanopy(place, w, d, floorH, sideSign, pal, entryX = 0) {
  if (w < 10) return;
  const canopyW = clamp(w * 0.22, 4.4, 8.0);
  const canopyD = clamp(d * 0.16, 2.2, 3.2);
  const canopyH = clamp(floorH * 1.02, 3.1, 4.1);
  const faceZ = sideSign * (d * 0.5);
  const outZ = faceZ + sideSign * (canopyD * 0.5);

  // 底层石阶（2 级）
  place.grounded(entryX, 0, faceZ + sideSign * 0.85, canopyW + 0.8, 0.34, 1.7, pal.plinth, 0.65);
  place.box(entryX, 0.44, faceZ + sideSign * 0.48, canopyW + 0.2, 0.18, 0.96, pal.trim);

  // 挑檐雨棚板 + 装饰檐口 + 双立柱
  place.box(entryX, canopyH, outZ, canopyW + 0.6, 0.34, canopyD, pal.canopy);
  place.box(entryX, canopyH + 0.22, outZ + sideSign * (canopyD * 0.45), canopyW + 0.72, 0.14, 0.22, pal.accent);
  const colOff = canopyW * 0.42;
  const colZ = faceZ + sideSign * (canopyD - 0.36);
  place.grounded(entryX - colOff, 0.32, colZ, 0.34, canopyH - 0.34, 0.34, pal.trim, 0.55);
  place.grounded(entryX + colOff, 0.32, colZ, 0.34, canopyH - 0.34, 0.34, pal.trim, 0.55);

  // 门厅深色双开玻璃门
  const doorH = Math.min(canopyH - 0.65, 2.55);
  place.box(entryX, 0.52 + doorH * 0.5, faceZ - sideSign * 0.08, Math.min(canopyW * 0.62, 3.8), doorH, 0.18, pal.glass, 'glass');
}

function emitStairwellGlassBay(place, w, d, h, floors, faceSign, stairX, pal) {
  if (w < 16 || h < 7) return;
  const bayW = clamp(w * 0.085, 2.8, 4.0);
  const proj = 0.62;
  const zMid = faceSign * (d * 0.5 + proj * 0.5 - 0.08);
  const bayH = h - 0.4;

  // 左右砖石竖框 + 顶部挑檐
  place.grounded(stairX - bayW * 0.5 - 0.18, 0, zMid, 0.36, bayH + 0.5, proj + 0.16, pal.trim, 0.75);
  place.grounded(stairX + bayW * 0.5 + 0.18, 0, zMid, 0.36, bayH + 0.5, proj + 0.16, pal.trim, 0.75);
  place.box(stairX, bayH + 0.45, zMid + faceSign * 0.08, bayW + 0.9, 0.30, proj + 0.32, pal.accent);

  // 通高竖向楼梯间深蓝玻璃
  place.box(stairX, 0.55 + (bayH - 0.45) * 0.5, faceSign * (d * 0.5 + proj - 0.16), bayW - 0.14, bayH - 0.55, 0.14, pal.glass, 'glass');

  // 楼梯休息平台横向压条
  const floorH = h / floors;
  for (let fl = 1; fl < floors; fl++) {
    place.box(stairX, fl * floorH, faceSign * (d * 0.5 + proj - 0.04), bayW + 0.16, 0.16, 0.16, pal.trim);
  }
}

/**
 * 1. 外廊式教学楼 / 实验楼（广西校园最核心教学建筑原型）
 * - 真实 3D 内退核心体 + 逐层出挑开放式外廊地板 + 1.02m 栏板 + 深色金属扶手 + 通高结构白柱
 * - 教室玻璃窗带 + 凸出楼梯间玻璃竖井 + 底层悬挑雨棚入口 + 凹陷屋顶女儿墙与楼梯间顶屋
 * - 单栋约 50–68 盒（~600–820 三角面）
 */
export function emitGalleryTeachingBlock(emit, opts = {}) {
  const emitFn = resolveEmitter(emit);
  const {
    cx = 0,
    cz = 0,
    baseY = 0,
    w = 36,
    d = 14,
    h = 17.5,
    rotY = 0,
    slopeSkirt = 0.95,
    hasEntrance = true,
    entranceSide = 1,
    doubleGallery = false,
    hasStairwell = true,
    stairSide = 1,
    palette: paletteOverride = null,
  } = opts;

  const pal = resolvePalette(CAMPUS_PALETTES.gxustAcademic, paletteOverride);
  const floors = opts.floors || clamp(Math.round(h / 3.45), 2, 7);
  const floorH = h / floors;
  const sideSign = entranceSide >= 0 ? 1 : -1;
  const dual = Boolean(doubleGallery && d >= 16);
  const galD = clamp(d * 0.14, 1.35, 2.15);
  const place = makeLocalPlacer(emitFn, cx, baseY, cz, rotY);

  // 1) 落地台阶基座（-slopeSkirt 深裙，斜坡绝不悬空）
  place.grounded(0, 0, 0, w + 0.45, 0.52, d + 0.45, pal.plinth, slopeSkirt);

  // 2) 内退教学楼核心主体（在外廊面真实内退 galD，形成清晰走廊立体纵深与阴影！）
  const coreD = dual ? Math.max(4.0, d - galD * 2) : Math.max(4.5, d - galD);
  const coreZ = dual ? 0 : -sideSign * (galD * 0.5);
  place.grounded(0, 0.48, coreZ, w - 0.12, h - 0.48, coreD, pal.wall, 0.35);

  // 3) 两侧端头山墙实体翼（封住外廊两端，避免侧面看穿）
  const endWallT = clamp(w * 0.045, 1.2, 2.4);
  for (const sx of [-1, 1]) {
    place.grounded(sx * (w * 0.5 - endWallT * 0.5), 0.48, 0, endWallT, h - 0.48, d, pal.wall, 0.35);
    // 山墙装饰竖向窗带
    if (d >= 10 && h >= 8) {
      place.box(sx * (w * 0.5 + 0.04), 0.8 + (h - 1.6) * 0.5, coreZ, 0.12, h - 2.2, clamp(coreD * 0.28, 1.8, 3.6), pal.glass, 'glass');
    }
  }

  // 4) 逐层真实 3D 外廊（挑板 + 1.02m 栏板 + 深色金属上扶手 + 内壁教室玻璃窗带）
  const innerSpanW = Math.max(4.0, w - endWallT * 2);
  const gallerySides = dual ? [sideSign, -sideSign] : [sideSign];

  for (let gi = 0; gi < gallerySides.length; gi++) {
    const gs = gallerySides[gi];
    const edgeZ = gs * (d * 0.5);
    const galMidZ = edgeZ - gs * (galD * 0.5);
    const innerWallZ = edgeZ - gs * galD;

    for (let fl = 0; fl < floors; fl++) {
      const fy = fl * floorH;
      if (fl > 0) {
        // 挑出外廊楼板
        place.box(0, fy + 0.12, galMidZ, innerSpanW + 0.24, 0.24, galD + 0.16, pal.trim);
        // 实心 0.88m 外廊矮栏板 + 0.16m 顶扶手（总高 ~1.10m）
        place.box(0, fy + 0.24 + 0.44, edgeZ - gs * 0.11, innerSpanW + 0.12, 0.88, 0.20, pal.parapet);
        place.box(0, fy + 1.28, edgeZ - gs * 0.10, innerSpanW + 0.16, 0.08, 0.08, pal.darkMetal);
      }
      // 内退外廊内壁上的教室窗带
      const winH = clamp(floorH * 0.44, 1.15, 1.65);
      place.box(0, fy + floorH * 0.56, innerWallZ + gs * 0.06, innerSpanW - 0.8, winH, 0.12, pal.glass, 'glass');
    }

    // 顶层外廊顶檐板（与主体女儿墙齐平收口）
    place.box(0, h - 0.14, galMidZ, w + 0.28, 0.28, galD + 0.24, pal.trim);

    // 通高白色结构立柱（每 5.5~6.8m 一根，上限 8 根，立体感极强且超省面！）
    const colCount = clamp(Math.round(innerSpanW / 6.0) + 1, 3, 8);
    for (let ci = 0; ci < colCount; ci++) {
      const t = colCount > 1 ? ci / (colCount - 1) : 0.5;
      const lx = -innerSpanW * 0.46 + t * (innerSpanW * 0.92);
      place.grounded(lx, 0.48, edgeZ - gs * 0.18, 0.38, h - 0.52, 0.38, pal.trim, 0.35);
    }
  }

  // 5) 背面（单面外廊时）：实体水平挑檐遮阳带 + 内凹教室玻璃窗 + 竖向窗间白柱
  if (!dual) {
    const backS = -sideSign;
    const backZ = backS * (d * 0.5);
    const backWinW = Math.max(4.0, w - 3.2);
    for (let fl = 0; fl < floors; fl++) {
      const fy = fl * floorH;
      if (fl > 0) {
        place.box(0, fy + 0.10, backZ + backS * 0.14, w + 0.16, 0.22, 0.34, pal.accent);
      }
      const winH = clamp(floorH * 0.44, 1.15, 1.65);
      place.box(0, fy + floorH * 0.56, backZ + backS * 0.05, backWinW, winH, 0.12, pal.glass, 'glass');
    }
    const mullionCount = clamp(Math.round(backWinW / 6.5), 2, 7);
    for (let mi = 1; mi < mullionCount; mi++) {
      const lx = -backWinW * 0.5 + (mi / mullionCount) * backWinW;
      place.box(lx, h * 0.5 + 0.24, backZ + backS * 0.10, 0.32, h - 0.52, 0.24, pal.trim);
    }
  }

  // 6) 凸出楼梯间通高玻璃竖井
  const stairX = (stairSide >= 0 ? 1 : -1) * (w * 0.32);
  if (hasStairwell && w >= 18) {
    emitStairwellGlassBay(place, w, d, h, floors, -sideSign, stairX, pal);
  }

  // 7) 底层挑檐入口雨棚
  if (hasEntrance) {
    emitEntranceCanopy(place, w, d, floorH, sideSign, pal, 0);
  }

  // 8) 凹陷屋顶女儿墙 + 楼梯间屋顶小房
  emitRoofParapetAndPenthouse(place, w, d, h, pal, stairX, true);
}

/**
 * 2. 广西经典阳台式学生宿舍楼
 * - 暖米白 / 浅陶红暖阳墙体 + 落地台阶基座
 * - 逐层 3D 分间学生阳台（出挑阳台板 + 通高分户隔墙翼片 + 实心矮栏板 + 铁艺上扶手 + 内凹推拉玻璃门窗 + 空调外机块）
 * - 屋顶广西特色太阳能热水器阵列（倾斜深蓝集热板 + 银白横置水箱 + 支架，总计仅 ~96 三角面！）+ 四面女儿墙
 * - 单栋约 62–88 盒（~740–1,050 三角面）
 */
export function emitDormitoryBlock(emit, opts = {}) {
  const emitFn = resolveEmitter(emit);
  const {
    cx = 0,
    cz = 0,
    baseY = 0,
    w = 48,
    d = 12.5,
    h = 19.5,
    rotY = 0,
    slopeSkirt = 1.0,
    hasEntrance = true,
    entranceSide = 1,
    balconyBothSides = true,
    hasSolarHeaters = true,
    hasStairwell = true,
    palette: paletteOverride = null,
  } = opts;

  const pal = resolvePalette(CAMPUS_PALETTES.gxustDormWarm, paletteOverride);
  const floors = opts.floors || clamp(Math.round(h / 3.2), 2, 7);
  const floorH = h / floors;
  const sideSign = entranceSide >= 0 ? 1 : -1;
  const dual = Boolean(balconyBothSides && d >= 9.5);
  const balcD = clamp(d * 0.125, 1.15, 1.60);
  const place = makeLocalPlacer(emitFn, cx, baseY, cz, rotY);

  // 1) 落地基座 + 内退宿舍主体核心
  place.grounded(0, 0, 0, w + 0.42, 0.48, d + 0.42, pal.plinth, slopeSkirt);
  const coreD = dual ? Math.max(4.5, d - balcD * 2) : Math.max(4.5, d - balcD);
  const coreZ = dual ? 0 : -sideSign * (balcD * 0.5);
  place.grounded(0, 0.44, coreZ, w - 0.10, h - 0.44, coreD, pal.wall, 0.35);

  // 端头实体山墙（包边收口）
  const endT = clamp(w * 0.04, 1.1, 2.0);
  for (const sx of [-1, 1]) {
    place.grounded(sx * (w * 0.5 - endT * 0.5), 0.44, 0, endT, h - 0.44, d, pal.wall, 0.35);
    place.box(sx * (w * 0.5 + 0.04), h * 0.52, 0, 0.12, h - 2.4, clamp(coreD * 0.24, 1.4, 2.6), pal.glass, 'glass');
  }

  // 2) 分间阳台立面（每 4.0~5.0m 一间，通高隔墙翼片 + 逐层阳台板/矮栏板/铁艺扶手/推拉窗）
  const innerSpanW = Math.max(4.0, w - endT * 2);
  const balcSides = dual ? [sideSign, -sideSign] : [sideSign];
  const bayCount = clamp(Math.round(innerSpanW / 4.4), 3, 9);
  const bayW = innerSpanW / bayCount;

  for (let bi = 0; bi < balcSides.length; bi++) {
    const bs = balcSides[bi];
    const edgeZ = bs * (d * 0.5);
    const midZ = edgeZ - bs * (balcD * 0.5);
    const innerZ = edgeZ - bs * balcD;

    for (let fl = 0; fl < floors; fl++) {
      const fy = fl * floorH;
      if (fl > 0) {
        // 挑出阳台楼板
        place.box(0, fy + 0.11, midZ, innerSpanW + 0.16, 0.22, balcD + 0.10, pal.trim);
        // 暖陶红/米白实心阳台矮栏板（0.74m）+ 上部深色铁艺栏杆（+0.34m）
        place.box(0, fy + 0.22 + 0.37, edgeZ - bs * 0.10, innerSpanW + 0.08, 0.74, 0.18, pal.accent);
        place.box(0, fy + 1.24, edgeZ - bs * 0.09, innerSpanW + 0.10, 0.07, 0.07, pal.darkMetal);
      }
      // 内凹宿舍推拉玻璃门窗
      const winH = clamp(floorH * 0.56, 1.35, 1.95);
      place.box(0, fy + 0.26 + winH * 0.5, innerZ + bs * 0.05, innerSpanW - 0.6, winH, 0.12, pal.glass, 'glass');
    }

    // 顶层挑檐封顶板
    place.box(0, h - 0.12, midZ, w + 0.24, 0.24, balcD + 0.20, pal.trim);

    // 通高分户隔墙翼片（一次贯通所有楼层，真实立体分隔每间宿舍阳台！）
    for (let k = 1; k < bayCount; k++) {
      const lx = -innerSpanW * 0.5 + k * bayW;
      place.box(lx, 0.44 + (h - 0.44) * 0.5, midZ, 0.24, h - 0.48, balcD + 0.04, pal.trim);
    }

    // 精选空调外机块（仅在正面/隔间错落摆放，控制在 4–6 台，极富广西校园生活感且省面）
    if (bi === 0 && floors >= 3) {
      const acStep = Math.max(2, Math.ceil(bayCount / 3));
      for (let k = 0; k < bayCount; k += acStep) {
        const fl = 1 + ((k * 2) % Math.max(1, floors - 1));
        const acX = -innerSpanW * 0.5 + (k + 0.22) * bayW;
        const acY = fl * floorH + 0.62;
        place.box(acX, acY, edgeZ - bs * 0.34, 0.78, 0.54, 0.32, pal.acUnit);
      }
    }
  }

  // 单面阳台时的背面走廊窗带
  if (!dual) {
    const backS = -sideSign;
    const backZ = backS * (d * 0.5);
    for (let fl = 0; fl < floors; fl++) {
      const fy = fl * floorH;
      if (fl > 0) place.box(0, fy + 0.10, backZ + backS * 0.10, w + 0.14, 0.20, 0.24, pal.accent);
      place.box(0, fy + floorH * 0.55, backZ + backS * 0.05, innerSpanW, clamp(floorH * 0.42, 1.1, 1.5), 0.12, pal.glass, 'glass');
    }
  }

  // 3) 凸出楼梯间玻璃竖井 + 底层入口小雨棚
  const stairX = -w * 0.34;
  if (hasStairwell && w >= 20) {
    emitStairwellGlassBay(place, w, d, h, floors, -sideSign, stairX, pal);
  }
  if (hasEntrance) {
    emitEntranceCanopy(place, Math.min(w, 28), d, floorH, sideSign, pal, 0);
  }

  // 4) 屋顶四面女儿墙 + 楼梯间小帽
  emitRoofParapetAndPenthouse(place, w, d, h, pal, stairX, true);

  // 5) 广西校园标志性屋顶太阳能热水器阵列（倾斜深蓝真空集热板 + 银白水箱，仅 8 盒 = 96 三角面！）
  if (hasSolarHeaters && w >= 16 && d >= 8) {
    const bankCount = w >= 34 ? 2 : 1;
    const bankW = clamp(w * 0.22, 4.6, 8.8);
    const panelD = clamp(d * 0.24, 1.8, 2.5);
    const roofY = h + 0.05;
    for (let si = 0; si < bankCount; si++) {
      const bx = bankCount === 2 ? (si === 0 ? -w * 0.10 : w * 0.24) : w * 0.12;
      const bz = (si % 2 === 0 ? 1 : -1) * Math.min(1.1, d * 0.09);
      // 倾斜深蓝集热板（30° 仰角朝南/外）
      place.box(bx, roofY + 0.72, bz, bankW, 0.12, panelD, 0x203b58, 'solid', 0.42, 0, 0);
      // 顶部银白横置圆柱保温水箱（用扁棱柱盒超低面表现）
      place.box(bx, roofY + 1.38, bz - panelD * 0.42, bankW + 0.15, 0.52, 0.52, 0xe8edf2);
      // 两侧镀锌支架
      place.box(bx - bankW * 0.36, roofY + 0.65, bz - panelD * 0.38, 0.14, 1.25, 0.14, pal.darkMetal);
      place.box(bx + bankW * 0.36, roofY + 0.65, bz - panelD * 0.38, 0.14, 1.25, 0.14, pal.darkMetal);
    }
  }
}

/**
 * 3. 校园食堂 / 艺术楼 / 科技配楼 / 大礼堂
 * - 挑高大片格栅玻璃幕墙 + 3D 竖向窗挺 + 水平遮阳百叶翼片
 * - 宽体底层悬挑入口雨棚 + 花岗岩大台阶 + 四面屋顶女儿墙与屋顶新风机组
 * - 单栋约 42–56 盒（~500–670 三角面）
 */
export function emitCampusHallOrLab(emit, opts = {}) {
  const emitFn = resolveEmitter(emit);
  const {
    cx = 0,
    cz = 0,
    baseY = 0,
    w = 34,
    d = 20,
    h = 12.5,
    rotY = 0,
    slopeSkirt = 0.95,
    hasEntrance = true,
    entranceSide = 1,
    hasLouvers = true,
    palette: paletteOverride = null,
  } = opts;

  const pal = resolvePalette(CAMPUS_PALETTES.campusHallModern, paletteOverride);
  const floors = opts.floors || clamp(Math.round(h / 4.0), 2, 5);
  const floorH = h / floors;
  const sideSign = entranceSide >= 0 ? 1 : -1;
  const place = makeLocalPlacer(emitFn, cx, baseY, cz, rotY);

  // 1) 宽体花岗岩落地基座 + 主建筑体量
  place.grounded(0, 0, 0, w + 0.7, 0.62, d + 0.7, pal.plinth, slopeSkirt);
  place.grounded(0, 0.58, 0, w - 0.16, h - 0.58, d - 0.16, pal.wall, 0.35);

  // 四角厚重石材转角墩（增加大建筑稳重体块感）
  const cornerW = clamp(w * 0.065, 1.4, 2.8);
  const cornerD = clamp(d * 0.08, 1.2, 2.4);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      place.grounded(
        sx * (w * 0.5 - cornerW * 0.5),
        0.58,
        sz * (d * 0.5 - cornerD * 0.5),
        cornerW,
        h - 0.58,
        cornerD,
        pal.trim,
        0.35
      );
    }
  }

  // 2) 前后主立面挑高格栅玻璃幕墙 + 3D 竖向结构窗挺 + 层间横向挑梁
  const glassW = Math.max(4.0, w - cornerW * 2 - 0.6);
  const glassH = Math.max(2.6, h - 1.7);
  const mullionCount = clamp(Math.round(glassW / 5.2), 3, 8);

  for (const fs of [sideSign, -sideSign]) {
    const faceZ = fs * (d * 0.5);
    // 挑高整片反光幕墙
    place.box(0, 0.95 + glassH * 0.5, faceZ - fs * 0.04, glassW, glassH, 0.14, pal.glass, 'glass');

    // 通高 3D 竖向结构窗挺
    for (let mi = 0; mi <= mullionCount; mi++) {
      const lx = -glassW * 0.5 + (mi / mullionCount) * glassW;
      place.box(lx, 0.95 + glassH * 0.5, faceZ + fs * 0.14, 0.30, glassH + 0.2, 0.34, pal.darkMetal);
    }

    // 层间横向装饰梁 + 水平遮阳百叶翼片
    for (let fl = 1; fl < floors; fl++) {
      const fy = fl * floorH;
      place.box(0, fy, faceZ + fs * 0.24, glassW + 0.8, 0.42, 0.52, pal.trim);
      if (hasLouvers) {
        place.box(0, fy + floorH * 0.48, faceZ + fs * 0.34, glassW + 0.4, 0.14, 0.62, pal.accent);
      }
    }
  }

  // 左右侧立面高窗带（大跨礼堂/食堂四周不留大白墙）
  if (d >= 12) {
    const sideGlassW = Math.max(3.5, d - cornerD * 2 - 1.0);
    for (const sx of [-1, 1]) {
      const faceX = sx * (w * 0.5);
      place.box(faceX - sx * 0.04, h * 0.58, 0, 0.14, Math.max(2.2, h * 0.48), sideGlassW, pal.glass, 'glass');
      place.box(faceX + sx * 0.22, h * 0.84, 0, 0.52, 0.24, sideGlassW + 0.6, pal.accent);
    }
  }

  // 3) 屋顶大挑檐线脚 + 四面女儿墙 + 屋顶中央空调新风机组
  place.box(0, h + 0.08, 0, w + 1.1, 0.30, d + 1.1, pal.trim);
  emitRoofParapetAndPenthouse(place, w, d, h + 0.18, pal, w * 0.28, false);
  const hvacY = h + 0.18 + 0.72;
  place.box(-w * 0.18, hvacY, 0, clamp(w * 0.14, 2.8, 5.2), 1.35, clamp(d * 0.16, 2.2, 3.6), pal.acUnit);
  place.box(w * 0.16, hvacY - 0.15, -d * 0.08, clamp(w * 0.10, 2.2, 3.8), 1.05, clamp(d * 0.12, 1.8, 2.8), pal.acUnit);

  // 4) 宽体底层悬挑入口雨棚与石阶
  if (hasEntrance) {
    emitEntranceCanopy(place, Math.max(w, 26), d, Math.min(floorH, 4.1), sideSign, pal, 0);
  }
}

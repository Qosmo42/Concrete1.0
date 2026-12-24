import * as THREE from 'three';
import { addRiverArcade } from './FengqingRiverArcade.js';
import {
  LIUJIANG_RD_CLEAR_HALF_W,
  resolveFengqingDatums,
  sampleLiujiangRoadZ,
  distToLiujiangRoad,
  createCollector,
  addMeshWithEdges,
  buildRailingRun,
} from './FengqingKit.js';

/**
 * 阶段 4.1「风情港全区精雕」— 中轴浮雕门楼、跨路停车楼、东露台与滨江弧形回旋坡道
 * Clean-Slate 模块化建筑精雕实现（FengqingGatehouseAndParking.js）
 *
 * 导出 3 个独立命名子组：
 * 1. FengqingReliefGatehouse    — 立新路口标志性三层退台纯 3D 石雕城楼大门（含纯 3D 东立面浅浮雕龛与圆形石鼓亭）
 * 2. FengqingParkingHall        — 跨柳江路 52.6m 停车楼、北侧沿街底商、南侧通透列柱廊与亲水前场
 * 3. FengqingEastTerraceAndRamp — +2.65m 东露台无重叠拼花铺装与 4.6m 宽弧形滨江无障碍回旋坡道
 *
 * 质量铁律：
 * - 零照片贴图：全量使用 ClayToonMaterials 纯 3D 建筑几何体块雕琢，白膜/三渲二双态风格 100% 统一；
 * - 零 Z-fighting：所有相邻构件严格分面/去盖或沿法线阶梯错开 >= 0.08m，绝无共面重叠；
 * - 柳江路车行道中心线 ±5.2m 内：0 立柱侵入、0 地面/沥青重铺（完整保留 Stage-1 路面）；
 * - 门墩、停车楼柱基与坡道实心石材侧墙深埋至 -3.2m 以下，绝不悬空；
 * - X = -344.0 西端与上层大平台东侧跌级台地 / 中层通廊平顺对接，零重面、零阻挡护栏。
 */

const PARKING_START_X = -344.0;
const GATE_EAST_X = -291.4;
const GATE_EXTENT = 33.4; // X: -291.4 向西延展至 -324.8
const GATE_OPENING_HALF_W = 8.3; // 底层门洞净宽 16.6m (±8.3m)
const GATE_PIER_DEPTH = 3.2; // 东口门墩进深 3.2m (X: -291.4 .. -294.6)
const APRON_WIDTH = 7.0; // 南侧亲水石材前场宽 7m
const ROAD_PARKING_INNER_EDGE = 5.38; // 停车区地坪内缘距路中 >= 5.38m（严格避让 ±5.2m 车道）
const COL_SOUTH_INNER_OFFSET = 6.35; // 南内排圆柱偏移（圆心 > 6.2m，柱面距路中 > 5.7m）

const EAST_TERRACE_BEND_X = -333.8;
const EAST_TERRACE_EAST_X = -327.0;
const EAST_TERRACE_NORTH_TOE_Z = 408.4;
const WEST_OPEN_JOIN_MIN_Z = 433.0; // X=-344 与 UpperPlaza zoneDRing 无缝对接段 Z 起点
const RAMP_MOUTH_WEST_X = -338.5;
const RAMP_MOUTH_CREST_X = -327.0;
const RAMP_WIDTH = 4.6;
const RAMP_FILL_START_X = -307.0;

function mix(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/** 停车楼沿柳江路半宽分段曲线：14.8m -> 17.5m -> 12.5m */
function parkingHalfWidth(x) {
  if (x <= -326.0) {
    const t = Math.max(0, Math.min(1, (x - PARKING_START_X) / (-326.0 - PARKING_START_X)));
    return mix(14.8, 17.5, t);
  }
  if (x <= -312.0) return 17.5;
  const t = Math.max(0, Math.min(1, (x - -312.0) / (GATE_EAST_X - -312.0)));
  return mix(17.5, 12.5, t);
}

/** 城楼主体中轴 Z 线（东口与柳江路中心精确重合，向西按 0.131 斜率微偏南对齐屋顶石鼓亭） */
function makeGateAxisFn(eastZ) {
  return (x) => eastZ + (GATE_EAST_X - x) * 0.131;
}

/** 城楼各退台半宽随西向进深展开 */
function gatePlanHalfWidth(depth) {
  return 11.92 + 0.089 * depth;
}

/** 东露台北侧收边 Z（西段平接东夜市 408.4，东段收拢至停车楼北缘） */
function eastTerraceNorthZ(x) {
  const hallNorth = (qx) => sampleLiujiangRoadZ(qx) - parkingHalfWidth(qx);
  if (x <= EAST_TERRACE_BEND_X) return EAST_TERRACE_NORTH_TOE_Z;
  if (x < EAST_TERRACE_EAST_X) {
    const t = (x - EAST_TERRACE_BEND_X) / (EAST_TERRACE_EAST_X - EAST_TERRACE_BEND_X);
    return mix(EAST_TERRACE_NORTH_TOE_Z, hallNorth(EAST_TERRACE_EAST_X), t);
  }
  return hallNorth(x);
}

/** 安全查询地形高程 */
function sampleGroundY(mapCtx, x, z, fallbackY) {
  if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
    const h = mapCtx.sampleHeight(x, z);
    if (Number.isFinite(h)) return h;
  }
  return fallbackY;
}

/** 创建多材质几何收集器桶并一键装配为带折痕描边的网格 */
function createMaterialBuckets() {
  const map = new Map();
  return {
    get(key) {
      let col = map.get(key);
      if (!col) {
        col = createCollector();
        map.set(key, col);
      }
      return col;
    },
    flushToGroup(group, materialLib, prefix, optsByMat = {}) {
      for (const [key, col] of map.entries()) {
        if (col.isEmpty()) continue;
        const geo = col.toGeometry();
        if (!geo) continue;
        const mat = materialLib.get(key);
        const overrides = optsByMat[key] || {};
        addMeshWithEdges(group, geo, mat, materialLib, {
          name: `${prefix}_${key}`,
          edgeAngle: 24,
          ...overrides,
        });
      }
    },
  };
}

/**
 * 压入一个可选择性跳过任意朝向封面的轴对齐实体方箱，杜绝贴合面共面 Z-fighting。
 */
function pushSelectiveAABB(col, minX, minY, minZ, maxX, maxY, maxZ, skip = {}) {
  const x0 = Math.min(minX, maxX);
  const x1 = Math.max(minX, maxX);
  const y0 = Math.min(minY, maxY);
  const y1 = Math.max(minY, maxY);
  const z0 = Math.min(minZ, maxZ);
  const z1 = Math.max(minZ, maxZ);
  if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4 || z1 - z0 < 1e-4) return;

  const p000 = [x0, y0, z0];
  const p100 = [x1, y0, z0];
  const p101 = [x1, y0, z1];
  const p001 = [x0, y0, z1];
  const p010 = [x0, y1, z0];
  const p110 = [x1, y1, z0];
  const p111 = [x1, y1, z1];
  const p011 = [x0, y1, z1];

  if (!skip.top) col.pushQuad(p010, p011, p111, p110, [0, 1, 0]);
  if (!skip.bottom) col.pushQuad(p000, p100, p101, p001, [0, -1, 0]);
  if (!skip.posZ) col.pushQuad(p001, p101, p111, p011, [0, 0, 1]);
  if (!skip.negZ) col.pushQuad(p100, p000, p010, p110, [0, 0, -1]);
  if (!skip.posX) col.pushQuad(p101, p100, p110, p111, [1, 0, 0]);
  if (!skip.negX) col.pushQuad(p000, p001, p011, p010, [-1, 0, 0]);
}

/**
 * 为 CCW 四边形环的某条立面边构建局部建筑立面坐标系：
 * - 沿边切向量 u = (ux, uz)（长度 len）
 * - 严格朝外法向量 out = (-uz, ux)
 * - 局部点 pt(s, y, recess)：recess > 0 向墙内凹进，recess < 0 向墙外凸出
 */
function createFacadeFrame(ring, edgeIdx) {
  const a = ring[edgeIdx];
  const b = ring[(edgeIdx + 1) % ring.length];
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  const outX = -uz;
  const outZ = ux;
  const inX = uz;
  const inZ = -ux;

  const pt = (s, y, recess = 0) => [
    a[0] + ux * s + inX * recess,
    y,
    a[1] + uz * s + inZ * recess,
  ];

  function pushFacePlane(col, l, r, lo, hi, recess = 0) {
    if (r - l < 1e-4 || hi - lo < 1e-4) return;
    // 默认生成带 0.24m 内厚的实体外墙（当 recess === 0 时），杜绝任何视角背面剔除透空
    if (Math.abs(recess) < 1e-5) {
      pushFacadeBlock(col, l, r, lo, hi, 0.0, 0.24, { top: true, bottom: true });
      return;
    }
    col.pushQuad(
      pt(l, lo, recess),
      pt(r, lo, recess),
      pt(r, hi, recess),
      pt(l, hi, recess),
      [outX, 0, outZ]
    );
  }

  /**
   * 压入与立面完全贴齐的实体构件（dFront < dBack，负值朝墙外突出）。
   * 支持 skip: { back, bottom, top, front, left, right } 彻底避免贴壁背面/底面共面重叠！
   */
  function pushFacadeBlock(col, l, r, lo, hi, dFront, dBack, skip = {}) {
    if (r - l < 1e-4 || hi - lo < 1e-4 || dBack - dFront < 1e-4) return;
    const fBL = pt(l, lo, dFront);
    const fBR = pt(r, lo, dFront);
    const fTR = pt(r, hi, dFront);
    const fTL = pt(l, hi, dFront);

    const bBL = pt(l, lo, dBack);
    const bBR = pt(r, lo, dBack);
    const bTR = pt(r, hi, dBack);
    const bTL = pt(l, hi, dBack);

    if (!skip.front) col.pushQuad(fBL, fBR, fTR, fTL, [outX, 0, outZ]);
    if (!skip.back) col.pushQuad(bBR, bBL, bTL, bTR, [inX, 0, inZ]);
    if (!skip.top) col.pushQuad(fTL, fTR, bTR, bTL, [0, 1, 0]);
    if (!skip.bottom) col.pushQuad(bBL, bBR, fBR, fBL, [0, -1, 0]);
    if (!skip.left) col.pushQuad(bBL, fBL, fTL, bTL, [-ux, 0, -uz]);
    if (!skip.right) col.pushQuad(fBR, bBR, bTR, fTR, [ux, 0, uz]);
  }

  /** 压入带四边石材窗套/洞口侧壁的内凹洞口 */
  function pushRecessedOpening(
    buckets,
    l,
    r,
    lo,
    hi,
    depth,
    backMatKey,
    sideMatKey = 'fqPortalUpper',
    sillMatKey = 'fqStoneLight'
  ) {
    const sideCol = buckets.get(sideMatKey);
    const sillCol = buckets.get(sillMatKey);
    const backCol = buckets.get(backMatKey);

    sideCol.pushQuad(pt(l, lo, 0), pt(l, lo, depth), pt(l, hi, depth), pt(l, hi, 0), [ux, 0, uz]);
    sideCol.pushQuad(pt(r, lo, depth), pt(r, lo, 0), pt(r, hi, 0), pt(r, hi, depth), [-ux, 0, -uz]);
    sillCol.pushQuad(pt(l, lo, 0), pt(r, lo, 0), pt(r, lo, depth), pt(l, lo, depth), [0, 1, 0]);
    sillCol.pushQuad(pt(l, hi, depth), pt(r, hi, depth), pt(r, hi, 0), pt(l, hi, 0), [0, -1, 0]);
    pushFacePlane(backCol, l, r, lo, hi, depth);
  }

  return {
    len,
    ux,
    uz,
    outX,
    outZ,
    pt,
    pushFacePlane,
    pushFacadeBlock,
    pushRecessedOpening,
  };
}

/**
 * 构建零共面重叠的退台檐口、女儿墙与城墙垛口：
 * - 檐口挑板位于 [y - slabThick, y]，向外挑出至 dFront = -0.18，绝不与下方墙面 (recess=0) 贴合重面；
 * - 女儿墙底座严格坐于 [y, y + plinthH] 且 skip.bottom=true，绝不与露台顶面 (Y=y) 共面；
 * - 城垛坐于 [y + plinthH, mTop] 且 skip.bottom=true，压顶坐于 [mTop, mTop + 0.06] 且 skip.bottom=true。
 */
function buildTierParapet(buckets, ring, y, slabThick, tall, skipEastMerlons = false) {
  const upperCol = buckets.get('fqPortalUpper');
  const copingCol = buckets.get('fqStoneLight');
  const plinthH = tall ? 0.54 : 0.32;
  const merlonH = tall ? 0.50 : 0.32;

  for (let i = 0; i < 4; i++) {
    const face = createFacadeFrame(ring, i);

    // 檐口外挑线脚（严格从 recess=0 向外挑出 0.18m，高度对齐露台厚边 [y - slabThick, y]）
    face.pushFacadeBlock(copingCol, -0.18, face.len + 0.18, y - slabThick, y, -0.18, 0.0, {
      back: true,
    });

    // 女儿墙实心基座（坐落于露台外缘 [0, 0.34] 之上，skip.bottom 防与露台面共面）
    face.pushFacadeBlock(upperCol, 0.0, face.len, y, y + plinthH, 0.0, 0.34, {
      bottom: true,
    });

    if (skipEastMerlons && i === 3) {
      // 一层东立面浮雕正上方采用庄重连续石材平压顶（无垛口遮挡视线）
      face.pushFacadeBlock(copingCol, -0.06, face.len + 0.06, y + plinthH, y + plinthH + 0.09, -0.06, 0.40, {
        bottom: true,
      });
      continue;
    }

    const bayStep = tall ? 1.84 : 1.58;
    const bays = Math.max(4, Math.round(face.len / bayStep));
    const pitch = face.len / bays;
    for (let j = 0; j < bays; j++) {
      const s0 = j * pitch + 0.05;
      const s1 = j * pitch + pitch * 0.68;
      const mTop = y + plinthH + merlonH;
      face.pushFacadeBlock(upperCol, s0, s1, y + plinthH, mTop, 0.0, 0.34, { bottom: true });
      face.pushFacadeBlock(copingCol, s0 - 0.03, s1 + 0.03, mTop, mTop + 0.06, -0.05, 0.39, {
        bottom: true,
      });
    }
  }
}

/** 铺设外环与内环之间的退台屋面环形石材露台（仅铺单一顶面，绝不与其他构件共面） */
function buildTerraceRingCap(col, outerRing, innerRing, y) {
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    col.pushQuad(
      [outerRing[i][0], y, outerRing[i][1]],
      [outerRing[j][0], y, outerRing[j][1]],
      [innerRing[j][0], y, innerRing[j][1]],
      [innerRing[i][0], y, innerRing[i][1]],
      [0, 1, 0]
    );
  }
}

/**
 * 构建纯 3D 雕塑感东立面浅浮雕大龛（零照片贴图！100% 统一白膜/三渲二建筑风格）
 * - 严格按 +X 方向分 4 个阶梯深层，每层净距 >= 0.08m，彻底杜绝任何 Z-fighting：
 *   L0: 凹龛石雕背板 X = -292.20
 *   L1: 远景喀斯特层叠峰峦 + 上下回字纹底框 X = -292.20 -> -292.10 (+0.10m)
 *   L2: 中景柳江叠浪石雕条 + 中心拱桥剪影 + 回字纹主凸筋 X = -292.10 -> -292.00 (+0.10m)
 *   L3: 4 根古典竖向分格壁柱 + 中央太阳/云纹徽饰 + 外挑条石画框 X = -292.00 -> -291.74 (+0.12..+0.26m)
 */
function buildPure3DEastReliefNiche(buckets, eastZ, panelBaseY, panelWidth, panelHeight, headerEastX) {
  const masonryCol = buckets.get('fqPortalMasonry');
  const upperCol = buckets.get('fqPortalUpper');
  const lightCol = buckets.get('fqStoneLight');
  const darkCol = buckets.get('fqStoneDark');
  const bronzeCol = buckets.get('fqBronzeFrame');
  const metalCol = buckets.get('fqMetalDark');

  const halfW = panelWidth * 0.5; // 8.22m
  const zMin = eastZ - halfW;
  const zMax = eastZ + halfW;
  const y0 = panelBaseY; // +2.94m
  const y1 = panelBaseY + panelHeight; // +6.81m

  // 基准深度层（向东递增，相邻层间距 >= 0.08m，全部 skip.negX 杜绝贴背共面）
  const xBack = headerEastX - 0.16; // -292.20（凹龛背板）
  const xL1 = xBack + 0.10;         // -292.10（浅浮雕第一层）
  const xL2 = xL1 + 0.10;           // -292.00（浅浮雕第二层）
  const xPilaster = xL2 + 0.12;     // -291.88（壁柱与中心浮雕徽饰）
  const xOuterFrame = headerEastX + 0.28; // -291.76（外围深灰条石立体大画框）

  // 1) 凹龛实体背板（由 -294.60 贯通至 xBack = -292.20，严密封闭门洞上方腔体）
  pushSelectiveAABB(darkCol, GATE_EAST_X - GATE_PIER_DEPTH, y0, zMin, xBack, y1, zMax, {
    top: true,
    bottom: true,
    posZ: true,
    negZ: true,
  });

  // 2) 四周深凹石材内斜框（框在 [zMin..zMax] × [y0..y1] 外缘一圈，深度 xBack -> headerEastX）
  const recessRim = 0.16;
  // 内框四壁：仅露朝向凹龛内侧与东正面的可见面
  pushSelectiveAABB(lightCol, xBack, y1 - recessRim, zMin, headerEastX, y1, zMax, {
    negX: true,
    top: true,
  });
  pushSelectiveAABB(lightCol, xBack, y0, zMin, headerEastX, y0 + recessRim, zMax, {
    negX: true,
    bottom: true,
  });
  pushSelectiveAABB(lightCol, xBack, y0 + recessRim, zMin, headerEastX, y1 - recessRim, zMin + recessRim, {
    negX: true,
    top: true,
    bottom: true,
    negZ: true,
  });
  pushSelectiveAABB(lightCol, xBack, y0 + recessRim, zMax - recessRim, headerEastX, y1 - recessRim, zMax, {
    negX: true,
    top: true,
    bottom: true,
    posZ: true,
  });

  // 3) 外围厚重深灰条石立体线脚画框（在 headerEastX = -292.04 之外，绝不侵入凹龛内）
  const frameThick = 0.22;
  // 顶檐线脚（y1 .. y1 + 0.18，止于 firstTerraceY - 0.12 以下零碰撞）
  pushSelectiveAABB(
    masonryCol,
    headerEastX,
    y1,
    zMin - frameThick,
    xOuterFrame,
    y1 + 0.14,
    zMax + frameThick,
    { negX: true }
  );
  // 底台线脚（y0 - 0.20 .. y0）
  pushSelectiveAABB(
    masonryCol,
    headerEastX,
    y0 - 0.20,
    zMin - frameThick,
    xOuterFrame,
    y0,
    zMax + frameThick,
    { negX: true }
  );
  // 南北两侧立挺画框
  pushSelectiveAABB(
    masonryCol,
    headerEastX,
    y0,
    zMin - frameThick,
    xOuterFrame - 0.04,
    y1,
    zMin,
    { negX: true, top: true, bottom: true }
  );
  pushSelectiveAABB(
    masonryCol,
    headerEastX,
    y0,
    zMax,
    xOuterFrame - 0.04,
    y1,
    zMax + frameThick,
    { negX: true, top: true, bottom: true }
  );

  // 4) 凹龛内部 5 跨古典韵律竖向壁柱（4 根柱身 + 柱头/柱础）
  const innerZ0 = zMin + recessRim;
  const innerZ1 = zMax - recessRim;
  const innerY0 = y0 + recessRim; // +3.10m
  const innerY1 = y1 - recessRim; // +6.65m
  const innerSpanZ = innerZ1 - innerZ0;
  const bayCount = 5;
  const bayW = innerSpanZ / bayCount;
  const pilasterHalfW = 0.13;

  for (let b = 1; b < bayCount; b++) {
    const pz = innerZ0 + b * bayW;
    // 壁柱基座与柱头（突出至 xPilaster + 0.05）
    pushSelectiveAABB(lightCol, xBack, innerY0, pz - 0.18, xPilaster + 0.05, innerY0 + 0.24, pz + 0.18, {
      negX: true,
      bottom: true,
    });
    pushSelectiveAABB(lightCol, xBack, innerY1 - 0.24, pz - 0.18, xPilaster + 0.05, innerY1, pz + 0.18, {
      negX: true,
      top: true,
    });
    // 壁柱主体（严格夹在基座与柱头之间，零重叠）
    pushSelectiveAABB(
      upperCol,
      xBack,
      innerY0 + 0.24,
      pz - pilasterHalfW,
      xPilaster,
      innerY1 - 0.24,
      pz + pilasterHalfW,
      { negX: true, top: true, bottom: true }
    );
    // 壁柱中轴浅凹竖槽饰条
    pushSelectiveAABB(
      bronzeCol,
      xPilaster,
      innerY0 + 0.44,
      pz - 0.04,
      xPilaster + 0.04,
      innerY1 - 0.44,
      pz + 0.04,
      { negX: true }
    );
  }

  // 5) 每跨内部纯 3D 建筑浅浮雕：上下回字纹饰带 + 层叠喀斯特群峰 + 柳江叠浪石雕条
  const topFretY0 = innerY1 - 0.40;
  const topFretY1 = innerY1 - 0.06;
  const botFretY0 = innerY0 + 0.06;
  const botFretY1 = innerY0 + 0.40;
  const artY0 = botFretY1 + 0.08; // +3.58m
  const artY1 = topFretY0 - 0.08; // +6.17m
  const artH = artY1 - artY0;     // 2.59m

  // 5 跨山峰高度谱（中央主峰最高，两侧对称呼应柳州山水画卷）
  const bayPeakProfiles = [
    [0.52, 0.72, 0.46], // 跨 0（北端）
    [0.64, 0.82, 0.58], // 跨 1
    [0.74, 0.94, 0.74], // 跨 2（中轴主跨）
    [0.58, 0.82, 0.64], // 跨 3
    [0.46, 0.72, 0.52], // 跨 4（南端）
  ];

  for (let b = 0; b < bayCount; b++) {
    const bz0 = innerZ0 + b * bayW + (b === 0 ? 0.14 : pilasterHalfW + 0.10);
    const bz1 = innerZ0 + (b + 1) * bayW - (b === bayCount - 1 ? 0.14 : pilasterHalfW + 0.10);
    const bLen = bz1 - bz0;
    const bzMid = (bz0 + bz1) * 0.5;

    // 5a) 上下两道纯 3D 回字纹几何饰带（每跨 3 组立体回纹，L1 底座 + L2 凸筋）
    for (const [fy0, fy1] of [
      [topFretY0, topFretY1],
      [botFretY0, botFretY1],
    ]) {
      const fCount = 3;
      const fPitch = bLen / fCount;
      for (let k = 0; k < fCount; k++) {
        const fz0 = bz0 + k * fPitch + 0.06;
        const fz1 = bz0 + (k + 1) * fPitch - 0.06;
        const fw = fz1 - fz0;
        // 立体回字纹外环 + 折钩（从 xBack 突出至 xL1，零自交）
        pushSelectiveAABB(masonryCol, xBack, fy0, fz0, xL1, fy0 + 0.07, fz1, { negX: true });
        pushSelectiveAABB(masonryCol, xBack, fy1 - 0.07, fz0, xL1, fy1, fz0 + fw * 0.76, { negX: true });
        pushSelectiveAABB(masonryCol, xBack, fy0 + 0.07, fz0, xL1, fy1 - 0.07, fz0 + 0.07, {
          negX: true,
          top: true,
          bottom: true,
        });
        pushSelectiveAABB(
          bronzeCol,
          xBack,
          fy0 + 0.13,
          fz0 + fw * 0.34,
          xL1 + 0.04,
          fy1 - 0.13,
          fz0 + fw * 0.76,
          { negX: true }
        );
      }
    }

    // 5b) 浮雕画心分隔细框线（上下横条分隔回字纹与山水浮雕区）
    pushSelectiveAABB(metalCol, xBack, artY0 - 0.06, bz0, xL1, artY0, bz1, { negX: true });
    pushSelectiveAABB(metalCol, xBack, artY1, bz0, xL1, artY1 + 0.06, bz1, { negX: true });

    // 5c) 第一浮雕层（L1: xBack -> xL1，浅暖石）：阶梯状抽象喀斯特峰峦剪影
    const peaks = bayPeakProfiles[b];
    const peakStep = bLen / peaks.length;
    for (let p = 0; p < peaks.length; p++) {
      const pzc = bz0 + (p + 0.5) * peakStep;
      const pTopY = artY0 + artH * peaks[p];
      const baseHalf = peakStep * 0.44;
      const midHalf = peakStep * 0.30;
      const topHalf = peakStep * 0.15;
      const yMid1 = mix(artY0, pTopY, 0.46);
      const yMid2 = mix(artY0, pTopY, 0.78);
      // 三级阶梯石雕山体（严格互不重叠，层层收分形成干脆折痕阴影）
      pushSelectiveAABB(upperCol, xBack, artY0 + 0.56, pzc - baseHalf, xL1, yMid1, pzc + baseHalf, {
        negX: true,
      });
      pushSelectiveAABB(upperCol, xBack, yMid1, pzc - midHalf, xL1, yMid2, pzc + midHalf, {
        negX: true,
        bottom: true,
      });
      pushSelectiveAABB(upperCol, xBack, yMid2, pzc - topHalf, xL1, pTopY, pzc + topHalf, {
        negX: true,
        bottom: true,
      });
    }

    // 5d) 第二浮雕层（L2: xL1 -> xL2，亮白石材）：百里柳江层叠水平浪纹石雕条
    const waveRows = [
      { yLo: artY0 + 0.04, yHi: artY0 + 0.22, inset: 0.02, mat: lightCol },
      { yLo: artY0 + 0.28, yHi: artY0 + 0.44, inset: 0.14, mat: upperCol },
      { yLo: artY0 + 0.50, yHi: artY0 + 0.64, inset: 0.28, mat: lightCol },
    ];
    for (const row of waveRows) {
      pushSelectiveAABB(
        row.mat,
        xBack,
        row.yLo,
        bz0 + row.inset,
        xL2,
        row.yHi,
        bz1 - row.inset,
        { negX: true }
      );
    }

    // 5e) 中央主跨（b === 2）：雕塑级几何拱桥浮雕 + 旭日古铜圆形浮雕徽章
    if (b === 2) {
      const bridgeY0 = artY0 + 0.66;
      const bridgeY1 = artY0 + 1.04;
      // 桥墩与弧拱桥身（严格从 xL1 突出至 xL2 + 0.08 = -291.92）
      pushSelectiveAABB(lightCol, xL1, bridgeY0, bz0 + 0.24, xL2 + 0.08, bridgeY1 - 0.12, bz0 + 0.68, {
        negX: true,
      });
      pushSelectiveAABB(lightCol, xL1, bridgeY0, bz1 - 0.68, xL2 + 0.08, bridgeY1 - 0.12, bz1 - 0.24, {
        negX: true,
      });
      pushSelectiveAABB(lightCol, xL1, bridgeY1 - 0.12, bz0 + 0.14, xL2 + 0.08, bridgeY1, bz1 - 0.14, {
        negX: true,
      });
      pushSelectiveAABB(bronzeCol, xL2 + 0.08, bridgeY1 - 0.08, bz0 + 0.18, xPilaster + 0.04, bridgeY1, bz1 - 0.18, {
        negX: true,
      });

      // 中央主峰上方古铜几何太阳/祥云浮雕章
      const emblemY = artY1 - 0.42;
      pushSelectiveAABB(bronzeCol, xL1, emblemY - 0.24, bzMid - 0.24, xL2 + 0.06, emblemY + 0.24, bzMid + 0.24, {
        negX: true,
      });
      pushSelectiveAABB(lightCol, xL2 + 0.06, emblemY - 0.12, bzMid - 0.12, xPilaster + 0.04, emblemY + 0.12, bzMid + 0.12, {
        negX: true,
      });
    }
  }
}

/**
 * ============================================================================
 * 子组 1：FengqingReliefGatehouse（立新路口三层退台纯 3D 浮雕城楼大门）
 * ============================================================================
 */
function buildReliefGatehouse(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'FengqingReliefGatehouse';

  const buckets = createMaterialBuckets();
  const masonryCol = buckets.get('fqPortalMasonry');
  const upperCol = buckets.get('fqPortalUpper');
  const lightCol = buckets.get('fqStoneLight');
  const darkCol = buckets.get('fqStoneDark');
  const redCol = buckets.get('fqPortalAccentRed');
  const metalCol = buckets.get('fqMetalDark');
  const bronzeCol = buckets.get('fqBronzeFrame');

  const eastZ = sampleLiujiangRoadZ(GATE_EAST_X); // 434.45m
  const gateAxisZ = makeGateAxisFn(eastZ);
  const deepBaseY = Math.min(datums.groundY - 1.0, -3.2);
  const soffitY = datums.underpassClearY; // +2.22m
  const marketY = datums.marketLevel; // +2.65m
  const terraceSlabT = 0.14; // 各层退台露台结构边厚，彻底隔离墙体与露台顶面零重面
  const firstTerraceY = soffitY + 4.85; // +7.07m
  const middleTerraceY = firstTerraceY + 3.14; // +10.21m
  const roofTerraceY = middleTerraceY + 2.18; // +12.39m
  const wEast = parkingHalfWidth(GATE_EAST_X); // 12.5m
  const headerEastX = GATE_EAST_X - 0.64; // -292.04m

  // -------------------------------------------------------------------------
  // 1) 底层南北收分厚重条石门墩（深埋至 -3.2m，顶面止于 firstTerraceY - terraceSlabT 零共面）
  // -------------------------------------------------------------------------
  const lowerWallTopY = firstTerraceY - terraceSlabT; // +6.93m

  for (const s of [-1, 1]) {
    const zIn0 = eastZ + s * GATE_OPENING_HALF_W;
    const zOut0 = eastZ + s * wEast;
    const zInTop = eastZ + s * (GATE_OPENING_HALF_W + 0.16);
    const zOutTop = eastZ + s * (wEast - 0.45);

    const makeSection = (xFront, zIn, zOut) => {
      const zMin = Math.min(zIn, zOut);
      const zMax = Math.max(zIn, zOut);
      return [
        [xFront, zMin],
        [GATE_EAST_X - GATE_PIER_DEPTH, zMin],
        [GATE_EAST_X - GATE_PIER_DEPTH, zMax],
        [xFront, zMax],
      ];
    };

    // 地下至路面台基（直插 -3.2m，skip capTop 避免与上方收分门墩底面共面）
    const baseRing = makeSection(GATE_EAST_X - 0.01, zIn0, zOut0);
    masonryCol.pushExtrudedPolygon(baseRing, deepBaseY, datums.roadY + 0.06, { capTop: false });

    // 地上收分厚重条石门墩（止于 lowerWallTopY = +6.93m，绝不触碰 +7.07m 露台顶面）
    const topRing = makeSection(headerEastX, zInTop, zOutTop);
    masonryCol.pushPrism(baseRing, datums.roadY + 0.06, topRing, lowerWallTopY, {
      capBottom: false,
      capTop: false,
    });

    // 门墩底部厚重石材防撞勒脚（在基础外侧突出 >= 0.12m）
    const zMid = (zIn0 + zOut0) * 0.5;
    const pierW = Math.abs(zOut0 - zIn0);
    darkCol.pushBox(
      GATE_EAST_X - GATE_PIER_DEPTH * 0.5,
      datums.roadY + 0.30,
      zMid,
      GATE_PIER_DEPTH + 0.20,
      0.48,
      pierW + 0.22
    );
  }

  // -------------------------------------------------------------------------
  // 2) 门洞顶板与纵横暗梁（净空底板严守 underpassClearY = +2.22m，零共面分层）
  // -------------------------------------------------------------------------
  const cofferCeilingY = soffitY + 0.24; // +2.46m
  const headerBottomY = soffitY + 0.48;  // +2.70m

  // 门洞结构顶板（Y = +2.46 .. +2.70）
  pushSelectiveAABB(
    lightCol,
    GATE_EAST_X - GATE_PIER_DEPTH,
    cofferCeilingY,
    eastZ - GATE_OPENING_HALF_W - 0.12,
    headerEastX,
    headerBottomY,
    eastZ + GATE_OPENING_HALF_W + 0.12,
    { top: true }
  );
  // 门洞内横向暗梁（3 道，Y = +2.22 .. +2.46，西端首梁齐平 X=-294.60 严密封闭停车楼 +2.22m 至门洞 +2.46m 高差！）
  const beamXs = [GATE_EAST_X - 0.88, GATE_EAST_X - 1.92, GATE_EAST_X - GATE_PIER_DEPTH + 0.16];
  for (const bx of beamXs) {
    pushSelectiveAABB(
      darkCol,
      bx - 0.16,
      soffitY,
      eastZ - GATE_OPENING_HALF_W,
      bx + 0.16,
      cofferCeilingY,
      eastZ + GATE_OPENING_HALF_W,
      { top: true }
    );
  }
  // 门洞内纵向暗梁（分段夹在横梁之间，Y = +2.28 .. +2.46，零相交重面）
  const lonSpans = [
    [beamXs[2] + 0.16, beamXs[1] - 0.16],
    [beamXs[1] + 0.16, beamXs[0] - 0.16],
  ];
  for (const [lx0, lx1] of lonSpans) {
    for (const dz of [-6.0, -3.0, 0, 3.0, 6.0]) {
      pushSelectiveAABB(
        darkCol,
        lx0,
        soffitY + 0.06,
        eastZ + dz - 0.12,
        lx1,
        cofferCeilingY,
        eastZ + dz + 0.12,
        { top: true, posX: true, negX: true }
      );
    }
  }

  // -------------------------------------------------------------------------
  // 3) 门洞上方东立面实心墙框 + 纯 3D 浮雕大龛（严格切分上下墙带，零重叠背墙）
  // -------------------------------------------------------------------------
  const panelBaseY = soffitY + 0.72; // +2.94m
  const panelWidth = 16.44;          // Z: eastZ ± 8.22m
  const panelHeight = 3.87;          // Y: +2.94 .. +6.81m
  const panelTopY = panelBaseY + panelHeight;

  // 浮雕龛下方门楣实心石墙（Y = +2.70 .. +2.94）
  pushSelectiveAABB(
    masonryCol,
    GATE_EAST_X - GATE_PIER_DEPTH,
    headerBottomY,
    eastZ - GATE_OPENING_HALF_W - 0.16,
    headerEastX,
    panelBaseY,
    eastZ + GATE_OPENING_HALF_W + 0.16,
    { bottom: true }
  );
  // 浮雕龛上方过梁石墙（Y = +6.81 .. +6.93 = lowerWallTopY）
  pushSelectiveAABB(
    masonryCol,
    GATE_EAST_X - GATE_PIER_DEPTH,
    panelTopY,
    eastZ - GATE_OPENING_HALF_W - 0.16,
    headerEastX,
    lowerWallTopY,
    eastZ + GATE_OPENING_HALF_W + 0.16,
    { top: true }
  );

  // 构建纯 3D 雕塑感东立面浅浮雕大龛（零照片贴图！）
  buildPure3DEastReliefNiche(buckets, eastZ, panelBaseY, panelWidth, panelHeight, headerEastX);

  // -------------------------------------------------------------------------
  // 4) 三层退台城楼平面轮廓（精确 CCW 绕序：[NE, NW, SW, SE]）
  // -------------------------------------------------------------------------
  function makeTierOutline(nearDepth, farDepth, sideSetback) {
    const ptAt = (depth, side) => {
      const x = GATE_EAST_X - depth;
      return [x, gateAxisZ(x) + side * (gatePlanHalfWidth(depth) - sideSetback)];
    };
    return [
      ptAt(nearDepth, -1), // NE
      ptAt(farDepth, -1),  // NW
      ptAt(farDepth, 1),   // SW
      ptAt(nearDepth, 1),  // SE
    ];
  }

  // 一层外轮廓东缘严格对齐 headerEastX (depth = 0.64)，与门墩收顶零错缝、零重面
  const lowerRing = makeTierOutline(0.64, GATE_EXTENT, 0);
  const middleRing = makeTierOutline(2.80, GATE_EXTENT - 2.35, 1.68);
  const upperRing = makeTierOutline(5.60, GATE_EXTENT - 5.10, 3.84);

  // -------------------------------------------------------------------------
  // 5) 第一层城台（Y = +2.65 .. +6.93m）：北侧东夜市朱红中门 + 双侧纯 3D 浅浮雕石板框
  //    四角与东南/东北门墩咬合封实（>= 0.65m 墙厚 + 实体角墩，彻底消除垂直漏光裂缝！）
  // -------------------------------------------------------------------------
  const lowerWallBaseY = marketY; // 从东露台 +2.65m 起墙，不侵入下方停车楼底板
  const pierTrimS = GATE_PIER_DEPTH - 0.64; // 2.56m：用于外凸勒脚避开门墩收分斜边

  /** 为任意梯形退台环的 4 个转角补入内切斜接实心石柱，杜绝斜角墙体拼接微小透光缝与共面闪面 */
  function sealRingCorners(col, ring, yBot, yTop, inset = 0.03, leg = 0.65) {
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const prev = ring[(i - 1 + n) % n];
      const curr = ring[i];
      const next = ring[(i + 1) % n];
      const v1x = prev[0] - curr[0];
      const v1z = prev[1] - curr[1];
      const l1 = Math.hypot(v1x, v1z) || 1;
      const u1x = v1x / l1;
      const u1z = v1z / l1;
      const v2x = next[0] - curr[0];
      const v2z = next[1] - curr[1];
      const l2 = Math.hypot(v2x, v2z) || 1;
      const u2x = v2x / l2;
      const u2z = v2z / l2;
      // 沿两条相邻内边向内退缩 inset，形成严密咬合两边墙体的内切实心角柱
      const c0 = [curr[0] + (u1x + u2x) * inset, curr[1] + (u1z + u2z) * inset];
      const c1 = [c0[0] + u1x * leg, c0[1] + u1z * leg];
      const c3 = [c0[0] + u2x * leg, c0[1] + u2z * leg];
      const c2 = [c0[0] + (u1x + u2x) * leg, c0[1] + (u1z + u2z) * leg];
      col.pushExtrudedPolygon([c0, c1, c2, c3], yBot, yTop, { capTop: false, capBottom: false });
    }
  }

  for (let i = 0; i < 3; i++) {
    // i = 3（东立面）已由门墩 + 过梁 + 纯 3D 浮雕大龛 100% 严密封闭，严禁再叠一层东墙！
    const face = createFacadeFrame(lowerRing, i);
    if (i === 0) {
      // 北立面（NE -> NW）：墙体直通至东口门墩后缘 (sStart = 0.05) 并加厚至 0.65m 严密咬合东北门墩！
      const sStart = 0.05;
      const doorBaseY = marketY;
      const doorHeadY = marketY + 2.75; // +5.40m
      const doorL = face.len * 0.455;
      const doorR = face.len * 0.550;
      const doorMid = (doorL + doorR) * 0.5;
      const panelL = Math.max(pierTrimS + 1.4, face.len * 0.155);
      const panelR = face.len * 0.845;

      // 主墙体（加厚 0.65m 实心墙，严密咬合门墩杜绝任何漏光缝）
      face.pushFacadeBlock(masonryCol, sStart, doorL, lowerWallBaseY, lowerWallTopY, 0.0, 0.65, { top: true, bottom: true });
      face.pushFacadeBlock(masonryCol, doorR, face.len, lowerWallBaseY, lowerWallTopY, 0.0, 0.65, { top: true, bottom: true });
      face.pushFacadeBlock(masonryCol, doorL, doorR, doorHeadY, lowerWallTopY, 0.0, 0.65, { top: true, bottom: true });

      // 中门深凹朱红门洞 + 立体门框门扇细部（门洞门槛免底面 sill 防与 +2.65m 东露台共面）
      const sideCol = buckets.get('fqPortalMasonry');
      const sillCol = buckets.get('fqStoneLight');
      sideCol.pushQuad(face.pt(doorL, doorBaseY, 0), face.pt(doorL, doorBaseY, 0.32), face.pt(doorL, doorHeadY, 0.32), face.pt(doorL, doorHeadY, 0), [face.ux, 0, face.uz]);
      sideCol.pushQuad(face.pt(doorR, doorBaseY, 0.32), face.pt(doorR, doorBaseY, 0), face.pt(doorR, doorHeadY, 0), face.pt(doorR, doorHeadY, 0.32), [-face.ux, 0, -face.uz]);
      sillCol.pushQuad(face.pt(doorL, doorHeadY, 0.32), face.pt(doorR, doorHeadY, 0.32), face.pt(doorR, doorHeadY, 0), face.pt(doorL, doorHeadY, 0), [0, -1, 0]);
      face.pushFacePlane(redCol, doorL, doorR, doorBaseY, doorHeadY, 0.32);

      face.pushFacadeBlock(redCol, doorL - 0.16, doorL, doorBaseY, doorHeadY + 0.22, -0.18, 0.0, {
        back: true,
        bottom: true,
      });
      face.pushFacadeBlock(redCol, doorR, doorR + 0.16, doorBaseY, doorHeadY + 0.22, -0.18, 0.0, {
        back: true,
        bottom: true,
      });
      face.pushFacadeBlock(redCol, doorL - 0.18, doorR + 0.18, doorHeadY, doorHeadY + 0.22, -0.20, 0.0, {
        back: true,
        bottom: true,
      });
      face.pushFacadeBlock(metalCol, doorMid - 0.03, doorMid + 0.03, doorBaseY, doorHeadY, 0.22, 0.32, {
        back: true,
        bottom: true,
        top: true,
      });
      for (const hOff of [-0.20, 0.20]) {
        face.pushFacadeBlock(
          bronzeCol,
          doorMid + hOff - 0.025,
          doorMid + hOff + 0.025,
          doorBaseY + 0.92,
          doorBaseY + 1.24,
          0.14,
          0.26
        );
      }
      // 门楣上方石材牌匾框（阶梯错开 >= 0.08m，skip.back）
      face.pushFacadeBlock(lightCol, doorL - 0.16, doorR + 0.16, doorHeadY + 0.28, lowerWallTopY - 0.18, -0.10, 0.0, {
        back: true,
      });
      face.pushFacadeBlock(darkCol, doorL - 0.02, doorR + 0.02, doorHeadY + 0.42, lowerWallTopY - 0.32, -0.18, -0.10, {
        back: true,
      });

      // 中门两侧浅浮雕石板框（各 3 格纯 3D 层次雕刻石板，每层严格外移 >= 0.08m）
      for (const [rl, rr] of [
        [panelL, doorL - 0.28],
        [doorR + 0.28, panelR],
      ]) {
        const lo = doorBaseY + 0.14;
        const hi = lowerWallTopY - 0.18;
        face.pushFacadeBlock(darkCol, rl, rr, lo, hi, -0.10, 0.0, { back: true });
        face.pushFacadeBlock(lightCol, rl + 0.14, rr - 0.14, lo + 0.14, hi - 0.14, -0.18, -0.10, {
          back: true,
        });
        const innerW = rr - rl - 0.28;
        const subCount = 3;
        const subStep = innerW / subCount;
        for (let k = 0; k < subCount; k++) {
          const sl = rl + 0.14 + k * subStep + 0.10;
          const sr = rl + 0.14 + (k + 1) * subStep - 0.10;
          const sMid = (sl + sr) * 0.5;
          const hSpan = hi - lo - 0.28;
          face.pushFacadeBlock(upperCol, sl + 0.08, sr - 0.08, lo + 0.28, lo + 0.28 + hSpan * 0.28, -0.26, -0.18, {
            back: true,
          });
          face.pushFacadeBlock(
            upperCol,
            sMid - (sr - sl) * 0.24,
            sMid + (sr - sl) * 0.24,
            lo + 0.28 + hSpan * 0.28,
            lo + 0.28 + hSpan * 0.58,
            -0.26,
            -0.18,
            { back: true, bottom: true }
          );
          face.pushFacadeBlock(darkCol, sl + 0.14, sr - 0.14, hi - 0.36, hi - 0.26, -0.26, -0.18, {
            back: true,
          });
        }
      }
    } else if (i === 1) {
      // 西立面（NW -> SW，加厚 0.65m 实心墙）
      face.pushFacadeBlock(masonryCol, 0, face.len, lowerWallBaseY, lowerWallTopY, 0.0, 0.65, { top: true, bottom: true });
      face.pushFacadeBlock(darkCol, 0, face.len, marketY + 0.06, marketY + 0.30, -0.09, 0.0, {
        back: true,
      });
    } else if (i === 2) {
      // 南立面（SW -> SE）：实心墙直通至东口门墩后缘 (face.len - 0.05) 并加厚至 0.65m，彻底封死东南角垂直漏光缝！
      const sWallEnd = Math.max(0.5, face.len - 0.05);
      const sPlinthEnd = Math.max(0.5, face.len - pierTrimS - 0.10);
      face.pushFacadeBlock(masonryCol, 0, sWallEnd, lowerWallBaseY, lowerWallTopY, 0.0, 0.65, { top: true, bottom: true });
      face.pushFacadeBlock(darkCol, 0, sPlinthEnd, marketY + 0.06, marketY + 0.30, -0.09, 0.0, {
        back: true,
      });
    }
  }

  // 一层四角内切实心角柱 + 东南/东北门墩内接实心封堵块（100% 封死门墩与南北斜墙交接，零透光、零共面！）
  sealRingCorners(masonryCol, lowerRing, lowerWallBaseY, lowerWallTopY, 0.03, 0.85);
  // 东南角门墩-南墙咬合实心内块（X ∈ [-295.0, -292.10], Z ∈ [445.60, 446.46]）
  pushSelectiveAABB(masonryCol, GATE_EAST_X - GATE_PIER_DEPTH - 0.40, lowerWallBaseY, eastZ + 11.15, headerEastX - 0.06, lowerWallTopY, eastZ + 12.01, {
    top: true,
    bottom: true,
  });
  // 东北角门墩-北墙咬合实心内块（X ∈ [-295.0, -292.10], Z ∈ [422.58, 423.45]）
  pushSelectiveAABB(masonryCol, GATE_EAST_X - GATE_PIER_DEPTH - 0.40, lowerWallBaseY, eastZ - 11.87, headerEastX - 0.06, lowerWallTopY, eastZ - 11.00, {
    top: true,
    bottom: true,
  });

  // 一层退台单一顶面（Y = +7.07m）+ 檐口线脚 + 女儿墙城垛（东面免垛口）
  buildTerraceRingCap(lightCol, lowerRing, middleRing, firstTerraceY);
  buildTierParapet(buckets, lowerRing, firstTerraceY, terraceSlabT, false, true);

  // -------------------------------------------------------------------------
  // 6) 第二层退台（Y = +7.07 .. +10.21m）：浅暖石百叶立柱通廊 + 城垛 + 北面展馆立体匾额框
  // -------------------------------------------------------------------------
  const midWallTopY = middleTerraceY - terraceSlabT; // +10.07m

  for (let i = 0; i < 4; i++) {
    const face = createFacadeFrame(middleRing, i);
    const openL = face.len * 0.15;
    const openR = face.len * 0.85;
    const openLo = firstTerraceY + 0.68;
    const openHi = midWallTopY - 0.32;

    face.pushFacePlane(upperCol, 0, face.len, firstTerraceY, openLo);
    face.pushFacePlane(upperCol, 0, openL, openLo, openHi);
    face.pushFacePlane(upperCol, openR, face.len, openLo, openHi);
    face.pushFacePlane(upperCol, 0, face.len, openHi, midWallTopY);

    // 深凹通廊窗洞 + 外挑窗楣（skip.back 零重叠）
    face.pushRecessedOpening(buckets, openL, openR, openLo, openHi, 0.50, 'fqMetalDark', 'fqPortalUpper', 'fqStoneLight');
    face.pushFacadeBlock(lightCol, openL - 0.16, openR + 0.16, openHi, openHi + 0.14, -0.22, 0.0, {
      back: true,
    });

    // 水平遮阳百叶条（7 道，置于洞口内 depth ∈ [0.22, 0.38]）
    const louverBaseY = i === 0 ? openLo + (openHi - openLo) * 0.42 : openLo + 0.12;
    const louverCount = 7;
    for (let j = 0; j < louverCount; j++) {
      const ly = louverBaseY + (j * (openHi - louverBaseY - 0.16)) / Math.max(1, louverCount - 1);
      face.pushFacadeBlock(darkCol, openL + 0.10, openR - 0.10, ly, ly + 0.06, 0.24, 0.38);
    }

    // 韵律石材通廊立柱（置于百叶前方 depth ∈ [0.06, 0.22]，与百叶错开零重叠）
    for (let s = openL + 2.1; s < openR - 0.4; s += 2.1) {
      face.pushFacadeBlock(upperCol, s - 0.09, s + 0.09, openLo, openHi, 0.06, 0.22, {
        top: true,
        bottom: true,
      });
    }
  }

  sealRingCorners(upperCol, middleRing, firstTerraceY, midWallTopY, 0.03, 0.55);
  buildTerraceRingCap(lightCol, middleRing, upperRing, middleTerraceY);
  buildTierParapet(buckets, middleRing, middleTerraceY, terraceSlabT, false, false);

  // 北面展馆立体匾额框（安装于二层北立面女墙外侧，严格分层错开 >= 0.08m）
  {
    const northFace = createFacadeFrame(middleRing, 0);
    const signL = northFace.len * 0.07;
    const signR = northFace.len * 0.93;
    const signLo = middleTerraceY + 0.14;
    const signHi = middleTerraceY + 1.18;

    // 背板坐落于女墙外缘前方（recess = -0.20 .. 0.0，skip.back）
    northFace.pushFacadeBlock(masonryCol, signL, signR, signLo, signHi, -0.20, 0.0, { back: true });
    northFace.pushFacadeBlock(lightCol, signL - 0.08, signR + 0.08, signHi, signHi + 0.09, -0.28, 0.0, {
      back: true,
      bottom: true,
    });
    northFace.pushFacadeBlock(lightCol, signL - 0.08, signR + 0.08, signLo - 0.09, signLo, -0.28, 0.0, {
      back: true,
      top: true,
    });
    northFace.pushFacadeBlock(lightCol, signL - 0.08, signL, signLo, signHi, -0.26, 0.0, {
      back: true,
      top: true,
      bottom: true,
    });
    northFace.pushFacadeBlock(lightCol, signR, signR + 0.08, signLo, signHi, -0.26, 0.0, {
      back: true,
      top: true,
      bottom: true,
    });

    // 朱红立体字标牌体块（严格从 -0.20 外凸至 -0.29，古铜饰条从 -0.29 外凸至 -0.35）
    const blocks = [
      [0.10, 0.33, 0.24, 0.84, 4],
      [0.39, 0.62, 0.24, 0.84, 4],
      [0.68, 0.90, 0.34, 0.74, 7],
    ];
    for (const [f0, f1, yRel0, yRel1, count] of blocks) {
      const spanL = northFace.len * f0;
      const spanR = northFace.len * f1;
      const step = (spanR - spanL) / count;
      const hLo = signLo + (signHi - signLo) * yRel0;
      const hHi = signLo + (signHi - signLo) * yRel1;
      for (let c = 0; c < count; c++) {
        const cl = spanL + c * step + step * 0.14;
        const cr = spanL + (c + 1) * step - step * 0.14;
        northFace.pushFacadeBlock(redCol, cl, cr, hLo, hHi, -0.29, -0.20, { back: true });
        northFace.pushFacadeBlock(
          bronzeCol,
          cl + (cr - cl) * 0.18,
          cr - (cr - cl) * 0.18,
          hLo + (hHi - hLo) * 0.18,
          hHi - (hHi - hLo) * 0.18,
          -0.35,
          -0.29,
          { back: true }
        );
      }
    }
  }

  // -------------------------------------------------------------------------
  // 7) 第三层高退台（Y = +10.21 .. +12.39m）：回字纹腰线 + 箭窗狭缝 + 顶部高城垛
  // -------------------------------------------------------------------------
  const upperWallTopY = roofTerraceY - terraceSlabT; // +12.25m

  for (let i = 0; i < 4; i++) {
    const face = createFacadeFrame(upperRing, i);
    if (i === 0) {
      const l = face.len * 0.16;
      const r = face.len * 0.84;
      const lo = middleTerraceY + 0.22;
      const hi = upperWallTopY - 0.56;
      face.pushFacePlane(upperCol, 0, l, middleTerraceY, upperWallTopY);
      face.pushFacePlane(upperCol, r, face.len, middleTerraceY, upperWallTopY);
      face.pushFacePlane(upperCol, l, r, middleTerraceY, lo);
      face.pushFacePlane(upperCol, l, r, hi, upperWallTopY);
      face.pushRecessedOpening(buckets, l, r, lo, hi, 0.66, 'fqMetalDark', 'fqPortalUpper', 'fqStoneLight');
      face.pushFacadeBlock(lightCol, l - 0.14, r + 0.14, hi, hi + 0.42, -0.20, 0.0, { back: true });

      const bays = 6;
      const bayW = (r - l) / bays;
      for (let j = 0; j < bays; j++) {
        const s = l + (j + 0.12) * bayW;
        const w = bayW * 0.76;
        face.pushFacadeBlock(masonryCol, s, s + w, hi + 0.07, hi + 0.14, -0.28, -0.20, { back: true });
        face.pushFacadeBlock(masonryCol, s, s + 0.08, hi + 0.14, hi + 0.34, -0.28, -0.20, {
          back: true,
          bottom: true,
        });
        face.pushFacadeBlock(masonryCol, s + 0.08, s + w * 0.72, hi + 0.27, hi + 0.34, -0.28, -0.20, {
          back: true,
        });
        face.pushFacadeBlock(masonryCol, s + w * 0.72 - 0.07, s + w * 0.72, hi + 0.18, hi + 0.27, -0.28, -0.20, {
          back: true,
          top: true,
        });
      }
    } else {
      const slots = Math.max(5, Math.round(face.len / 1.76));
      const pitch = face.len / slots;
      const slotLo = middleTerraceY + 0.38;
      const slotHi = slotLo + 0.34;
      face.pushFacePlane(upperCol, 0, face.len, middleTerraceY, slotLo);
      face.pushFacePlane(upperCol, 0, face.len, slotHi, upperWallTopY);
      for (let j = 0; j < slots; j++) {
        const c = (j + 0.5) * pitch;
        face.pushFacePlane(upperCol, j * pitch, c - 0.18, slotLo, slotHi);
        face.pushRecessedOpening(buckets, c - 0.18, c + 0.18, slotLo, slotHi, 0.26, 'fqMetalDark', 'fqPortalUpper', 'fqStoneLight');
        face.pushFacePlane(upperCol, c + 0.18, (j + 1) * pitch, slotLo, slotHi);
      }

      // 连续立体回字纹暗雕腰线（从墙面 recess=0 外凸 0.09m，零共面）
      const fLo = upperWallTopY - 0.72;
      const fHi = upperWallTopY - 0.36;
      const margin = 0.80;
      const count = Math.max(4, Math.round((face.len - 2 * margin) / 1.65));
      const span = (face.len - 2 * margin) / count;
      for (let k = 0; k < count; k++) {
        const s = margin + k * span;
        face.pushFacadeBlock(masonryCol, s, s + span * 0.80, fLo, fLo + 0.07, -0.09, 0.0, { back: true });
        face.pushFacadeBlock(masonryCol, s, s + 0.075, fLo + 0.07, fHi, -0.09, 0.0, {
          back: true,
          bottom: true,
        });
        face.pushFacadeBlock(masonryCol, s + 0.075, s + span * 0.58, fHi - 0.07, fHi, -0.09, 0.0, {
          back: true,
        });
        face.pushFacadeBlock(masonryCol, s + span * 0.58 - 0.07, s + span * 0.58, fLo + 0.16, fHi - 0.07, -0.09, 0.0, {
          back: true,
          top: true,
        });
      }
    }
  }

  sealRingCorners(upperCol, upperRing, middleTerraceY, upperWallTopY, 0.03, 0.45);
  // 三层屋顶平台单一封顶（仅顶面 Y = +12.39m，边缘由 parapet 檐口封闭）
  lightCol.pushQuad(
    [upperRing[0][0], roofTerraceY, upperRing[0][1]],
    [upperRing[1][0], roofTerraceY, upperRing[1][1]],
    [upperRing[2][0], roofTerraceY, upperRing[2][1]],
    [upperRing[3][0], roofTerraceY, upperRing[3][1]],
    [0, 1, 0]
  );
  buildTierParapet(buckets, upperRing, roofTerraceY, terraceSlabT, true, false);

  // -------------------------------------------------------------------------
  // 8) 屋顶中央标志性圆形石鼓亭（中心 (-309.15, 436.78)，总高 +2.28m 至 +14.67m）
  // -------------------------------------------------------------------------
  const drumX = GATE_EAST_X - 17.75; // -309.15
  const drumZ = gateAxisZ(drumX);    // 436.775 (~436.78)
  const drumSegs = 28;

  // 各层圆柱严格 skip capBottom 杜绝层间水平圆面共面重面
  lightCol.pushCylinder(drumX, roofTerraceY, drumZ, 3.12, 3.10, 0.20, drumSegs, { capBottom: false });
  masonryCol.pushCylinder(drumX, roofTerraceY + 0.20, drumZ, 2.94, 2.75, 0.25, drumSegs, { capBottom: false });
  upperCol.pushCylinder(drumX, roofTerraceY + 0.45, drumZ, 2.68, 2.50, 1.46, drumSegs, { capBottom: false });

  // 鼓身 12 根立体竖向壁柱（向外挑出至 R=2.76，绝不与鼓身表面共面）
  const pilasterCount = 12;
  for (let k = 0; k < pilasterCount; k++) {
    const ang = (k / pilasterCount) * Math.PI * 2;
    const px = drumX + Math.cos(ang) * 2.68;
    const pz = drumZ + Math.sin(ang) * 2.68;
    lightCol.pushBox(px, roofTerraceY + 1.18, pz, 0.16, 1.38, 0.24, -ang);
  }
  lightCol.pushCylinder(drumX, roofTerraceY + 1.91, drumZ, 2.56, 2.74, 0.14, drumSegs, { capBottom: false });
  masonryCol.pushCylinder(drumX, roofTerraceY + 2.05, drumZ, 2.74, 2.50, 0.11, drumSegs, { capBottom: false });
  upperCol.pushCylinder(drumX, roofTerraceY + 2.16, drumZ, 2.48, 0.72, 0.04, drumSegs, { capBottom: false });
  bronzeCol.pushCylinder(drumX, roofTerraceY + 2.20, drumZ, 0.62, 0.16, 0.08, 16, { capBottom: false });

  buckets.flushToGroup(group, materialLib, 'Gatehouse');
  return group;
}

/**
 * ============================================================================
 * 子组 2：FengqingParkingHall（跨柳江路 52.6m 停车楼与南侧通透列柱廊）
 * ============================================================================
 */
function buildParkingHall(datums, mapCtx, materialLib) {
  const group = new THREE.Group();
  group.name = 'FengqingParkingHall';

  const buckets = createMaterialBuckets();
  const darkCol = buckets.get('fqStoneDark');
  const warmCol = buckets.get(
    materialLib && materialLib.materials && materialLib.materials.fqStoneWarm ? 'fqStoneWarm' : 'fqStoneLight'
  );
  const lightCol = buckets.get('fqStoneLight');
  const whiteCol = buckets.get('fqTowerWhite');
  const glassCol = buckets.get('fqTowerGlass');
  const bronzeCol = buckets.get('fqBronzeFrame');
  const metalCol = buckets.get('fqMetalDark');
  const markCol = buckets.get('roadMarkingWhite');
  const arcade = { windows: [], beams: [] };

  const soffitY = datums.underpassClearY; // +2.22m
  const roadY = datums.roadY;             // -2.02m
  const bayFloorY = roadY + 0.05;         // -1.97m
  const deepBaseY = Math.min(datums.groundY - 1.0, -3.2);

  const knots = [
    PARKING_START_X,
    -338.5,
    -333.8,
    -327.0,
    -326.0,
    -319.0,
    -312.0,
    -307.0,
    -299.0,
    GATE_EAST_X - GATE_PIER_DEPTH, // -294.6（城楼门洞藻井顶板起点）
    GATE_EAST_X,
  ];
  const rows = knots.map((x) => {
    const z = sampleLiujiangRoadZ(x);
    const hw = parkingHalfWidth(x);
    const apronOuterZ = z + hw + APRON_WIDTH;
    const apronOuterY = sampleGroundY(mapCtx, x, apronOuterZ, datums.groundY) + 0.05;
    return { x, z, hw, apronOuterZ, apronOuterY };
  });

  // -------------------------------------------------------------------------
  // 1) 道路南北两侧停泊区地坪（明快 fqStoneWarm，严守柳江路 ±5.2m 零侵入）+ 全封闭实心前场与背墙
  // -------------------------------------------------------------------------
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1];
    const b = rows[i];

    // 北侧停泊区地坪（offset ∈ [-hw, -ROAD_PARKING_INNER_EDGE]，明快浅暖石材 fqStoneWarm）
    const nRing = [
      [a.x, a.z - a.hw],
      [b.x, b.z - b.hw],
      [b.x, b.z - ROAD_PARKING_INNER_EDGE],
      [a.x, a.z - ROAD_PARKING_INNER_EDGE],
    ];
    warmCol.pushExtrudedPolygon(nRing, deepBaseY, bayFloorY, { capBottom: false });

    // 南侧停泊区地坪（offset ∈ [+ROAD_PARKING_INNER_EDGE, +hw]，明快浅暖石材 fqStoneWarm）
    const sRing = [
      [a.x, a.z + ROAD_PARKING_INNER_EDGE],
      [b.x, b.z + ROAD_PARKING_INNER_EDGE],
      [b.x, b.z + b.hw],
      [a.x, a.z + a.hw],
    ];
    warmCol.pushExtrudedPolygon(sRing, deepBaseY, bayFloorY, { capBottom: false });

    // 南北两侧人行/停泊路缘石（位于 ±5.38m 外侧，严格坐落于 bayFloorY 之上且 skip capBottom）
    for (const side of [-1, 1]) {
      const o0 = side * ROAD_PARKING_INNER_EDGE;
      const o1 = side * (ROAD_PARKING_INNER_EDGE + 0.24);
      const curbRing = [
        [a.x, a.z + Math.min(o0, o1)],
        [b.x, b.z + Math.min(o0, o1)],
        [b.x, b.z + Math.max(o0, o1)],
        [a.x, a.z + Math.max(o0, o1)],
      ];
      lightCol.pushExtrudedPolygon(curbRing, bayFloorY, bayFloorY + 0.10, { capBottom: false });
    }

    // 南侧 7m 宽亲水石材前场（100% 实心封闭体块，东西南三面封实深插 -3.2m，无单面纸片）
    const apronRing = [
      [a.x, a.z + a.hw],
      [b.x, b.z + b.hw],
      [b.x, b.apronOuterZ],
      [a.x, a.apronOuterZ],
    ];
    lightCol.pushExtrudedPolygon(apronRing, deepBaseY, bayFloorY, {
      capBottom: false,
      topYFn: (qx, qz) => {
        const rz = sampleLiujiangRoadZ(qx);
        const hw = parkingHalfWidth(qx);
        const u = Math.max(0, Math.min(1, (qz - (rz + hw)) / APRON_WIDTH));
        const outerY = sampleGroundY(mapCtx, qx, rz + hw + APRON_WIDTH, datums.groundY) + 0.05;
        return mix(bayFloorY, outerY, u);
      },
    });

    // 停车楼顶板底面（仅铺至 X = -294.60，东侧门洞段 [-294.60, -291.40] 交由门楼藻井暗梁独享，零共面！）
    if (b.x <= GATE_EAST_X - GATE_PIER_DEPTH + 0.01) {
      lightCol.pushQuad(
        [a.x, soffitY, a.z - a.hw],
        [b.x, soffitY, b.z - b.hw],
        [b.x, soffitY, b.z + b.hw],
        [a.x, soffitY, a.z + a.hw],
        [0, -1, 0]
      );
    }

    // 北侧外包实心 0.48m 厚石材背墙（双向封闭！玩家从车行道透过玻璃橱窗绝不看到背面透空）
    const backWallRing = [
      [a.x, a.z - a.hw],
      [b.x, b.z - b.hw],
      [b.x, b.z - b.hw + 0.48],
      [a.x, a.z - a.hw + 0.48],
    ];
    warmCol.pushExtrudedPolygon(backWallRing, deepBaseY, soffitY, { capTop: false, capBottom: false });
  }

  // 西端北侧下穿回折实心隔墙（X ∈ [-344.0, -343.52]，封闭停车楼北侧至 UpperPlaza 下穿北商街 Z=roadZ-6.6 之间的 8.2m 端面空腔！）
  {
    const westRoadZ = sampleLiujiangRoadZ(PARKING_START_X);
    const westHw = parkingHalfWidth(PARKING_START_X);
    const zNorth = westRoadZ - westHw + 0.48; // 428.10
    const zSouth = westRoadZ - 6.60;          // 435.82（严格在 ±5.2m 车道保护带之外，对接 UpperPlaza 北商街！）
    if (zSouth - zNorth > 0.5) {
      pushSelectiveAABB(warmCol, PARKING_START_X, deepBaseY, zNorth, PARKING_START_X + 0.48, soffitY, zSouth, {
        top: true,
        bottom: true,
      });
      // 端墙建筑壁柱与检修门框细部（面向停车楼内部 +X）
      const zMid = (zNorth + zSouth) * 0.5;
      pushSelectiveAABB(lightCol, PARKING_START_X + 0.48, bayFloorY, zNorth + 0.4, PARKING_START_X + 0.58, soffitY, zNorth + 0.85, {
        negX: true, top: true, bottom: true,
      });
      pushSelectiveAABB(lightCol, PARKING_START_X + 0.48, bayFloorY, zSouth - 0.85, PARKING_START_X + 0.58, soffitY, zSouth - 0.4, {
        negX: true, top: true, bottom: true,
      });
      pushSelectiveAABB(darkCol, PARKING_START_X + 0.48, bayFloorY, zMid - 0.95, PARKING_START_X + 0.56, bayFloorY + 2.45, zMid + 0.95, {
        negX: true, bottom: true,
      });
    }
  }

  // 注：X = -344.0 处不再重复生成西端封板（交由 EastTerrace 与 UpperPlaza zoneDRing 无缝对接，零 Z-fighting）

  // -------------------------------------------------------------------------
  // 2) 停车位划线（严格置于 ±5.8m ~ ±10.6m 停泊区内，绝不侵入柳江路 ±5.2m）
  // -------------------------------------------------------------------------
  for (let x = PARKING_START_X + 1.5; x < GATE_EAST_X - 4.0; x += 2.65) {
    const z = sampleLiujiangRoadZ(x);
    const hw = parkingHalfWidth(x);
    const markY = bayFloorY + 0.024;
    for (const side of [-1, 1]) {
      const inner = 5.75;
      const outer = Math.min(hw - 1.8, 10.65);
      if (outer - inner < 2.2) continue;
      const z0 = z + side * inner;
      const z1 = z + side * outer;
      markCol.pushQuad(
        [x - 0.05, markY, Math.min(z0, z1)],
        [x - 0.05, markY, Math.max(z0, z1)],
        [x + 0.05, markY, Math.max(z0, z1)],
        [x + 0.05, markY, Math.min(z0, z1)],
        [0, 1, 0]
      );
    }
  }

  // -------------------------------------------------------------------------
  // 3) 3 排规整柱网（每 8m 一跨，全部柱体严格位于 |dist| > 5.6m！）+ 纵横托梁（零重面）
  // -------------------------------------------------------------------------
  const columnXs = [-340.5, -332.5, -324.5, -316.5, -308.5, -300.5];
  const beamBotY = soffitY - 0.44; // +1.78m（相对路面净空 3.80m）
  const beamHalfX = 0.34;

  // 纵向肋梁严格分段置于横向主梁之间（skip.top 绝不与 soffitY 共面）
  const ribSpans = [
    [PARKING_START_X + 0.1, columnXs[0] - beamHalfX],
    ...columnXs.slice(0, -1).map((cx, idx) => [cx + beamHalfX, columnXs[idx + 1] - beamHalfX]),
    [columnXs[columnXs.length - 1] + beamHalfX, GATE_EAST_X - GATE_PIER_DEPTH],
  ];
  for (const [rx0, rx1] of ribSpans) {
    if (rx1 - rx0 < 0.3) continue;
    const z0 = sampleLiujiangRoadZ(rx0);
    const z1 = sampleLiujiangRoadZ(rx1);
    for (const ribOff of [-8.8, -3.2, 2.4, 8.0]) {
      const rRing = [
        [rx0, z0 + ribOff - 0.14],
        [rx1, z1 + ribOff - 0.14],
        [rx1, z1 + ribOff + 0.14],
        [rx0, z0 + ribOff + 0.14],
      ];
      lightCol.pushExtrudedPolygon(rRing, soffitY - 0.22, soffitY, { capTop: false });
    }
  }

  for (const cx of columnXs) {
    const czRoad = sampleLiujiangRoadZ(cx);
    const hw = parkingHalfWidth(cx);
    const storefrontZ = czRoad - hw + 1.30;

    // 主横向混凝土托梁（顶面止于 soffitY 且 skip.top，零共面重面）
    pushSelectiveAABB(
      lightCol,
      cx - beamHalfX,
      beamBotY,
      czRoad - hw + 0.10,
      cx + beamHalfX,
      soffitY,
      czRoad + hw - 0.10,
      { top: true }
    );

    arcade.beams.push({ x: cx, z: czRoad, bottom: beamBotY, half: beamHalfX, extent: hw - .10 });
    const colSpecs = [
      [storefrontZ + 0.55, false, 0.58],             // 北排方柱
      [czRoad + COL_SOUTH_INNER_OFFSET, true, 0.56], // 南内排圆柱（|dist| > 5.7m）
      [czRoad + hw - 0.92, true, 0.56],              // 南外排通透滨江圆柱
    ];

    for (const [colZ, isRound, radius] of colSpecs) {
      if (distToLiujiangRoad(cx, colZ) - radius <= LIUJIANG_RD_CLEAR_HALF_W) {
        continue;
      }
      const capBotY = beamBotY - 0.18; // +1.60m
      const colH = capBotY - deepBaseY;
      if (isRound) {
        whiteCol.pushCylinder(cx, deepBaseY, colZ, radius, radius, colH, 16, { capTop: false });
        darkCol.pushCylinder(cx, bayFloorY, colZ, radius + 0.10, radius + 0.08, 0.34, 16, { capBottom: false });
        pushSelectiveAABB(lightCol, cx - 0.62, capBotY, colZ - 0.68, cx + 0.62, beamBotY, colZ + 0.68, {
          top: true,
        });
      } else {
        pushSelectiveAABB(
          whiteCol,
          cx - radius,
          deepBaseY,
          colZ - radius,
          cx + radius,
          capBotY,
          colZ + radius,
          { top: true }
        );
        pushSelectiveAABB(
          darkCol,
          cx - radius - 0.08,
          bayFloorY,
          colZ - radius - 0.08,
          cx + radius + 0.08,
          bayFloorY + 0.34,
          colZ + radius + 0.08,
          { bottom: true }
        );
        pushSelectiveAABB(lightCol, cx - 0.66, capBotY, colZ - 0.69, cx + 0.66, beamBotY, colZ + 0.69, {
          top: true,
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // 4) 北侧沿街底商橱窗立面（X ∈ [-344, -295]，每 7.8m 一间规整商铺）
  // -------------------------------------------------------------------------
  const shopBayW = 7.8;
  const shopEndX = GATE_EAST_X - GATE_PIER_DEPTH - 0.4; // -295.0
  for (let x0 = PARKING_START_X; x0 < shopEndX - 0.4; x0 += shopBayW) {
    const x1 = Math.min(shopEndX, x0 + shopBayW);
    const xm = (x0 + x1) * 0.5;
    const zFront = sampleLiujiangRoadZ(xm) - parkingHalfWidth(xm) + 1.30;
    const span = x1 - x0;
    const shopTopY = soffitY;

    // 商铺间实心壁柱（留 0.02m 建筑伸缩缝防相邻商铺壁柱共面）
    pushSelectiveAABB(lightCol, x0 + 0.02, bayFloorY, zFront - 0.42, x0 + 0.38, shopTopY, zFront + 0.12, {
      top: true,
      bottom: true,
    });
    pushSelectiveAABB(lightCol, x1 - 0.38, bayFloorY, zFront - 0.42, x1 - 0.02, shopTopY, zFront + 0.12, {
      top: true,
      bottom: true,
    });

    const innerSpan = span - 0.78;
    if (innerSpan > 1.2) {
      const iMinX = xm - innerSpan * 0.5;
      const iMaxX = xm + innerSpan * 0.5;
      const sillTopY = bayFloorY + 0.36;
      const glassHi = bayFloorY + 2.46;

      pushSelectiveAABB(lightCol, iMinX, bayFloorY, zFront - 0.44, iMaxX, sillTopY, zFront - 0.14, {
        bottom: true,
      });
      // 商铺室内暖石实心衬墙（位于玻璃后 0.40m，确保透过玻璃橱窗看到明亮实心室内而非虚空！）
      pushSelectiveAABB(warmCol, iMinX - 0.02, bayFloorY, zFront - 0.84, iMaxX + 0.02, shopTopY, zFront - 0.62, {
        top: true,
        bottom: true,
      });
      arcade.windows.push({
        a: [iMinX + .02, zFront - .29], b: [iMaxX - .02, zFront - .29], bottom: sillTopY, top: glassHi,
      });
      glassCol.pushBox(xm, (sillTopY + glassHi) * 0.5, zFront - 0.32, innerSpan - 0.04, glassHi - sillTopY, 0.06);
      metalCol.pushBox(xm - innerSpan * 0.16, (sillTopY + glassHi) * 0.5, zFront - 0.24, 0.08, glassHi - sillTopY, 0.08);
      metalCol.pushBox(xm + innerSpan * 0.18, (sillTopY + glassHi) * 0.5, zFront - 0.24, 0.08, glassHi - sillTopY, 0.08);
      metalCol.pushBox(xm, bayFloorY + 1.15, zFront - 0.23, innerSpan - 0.04, 0.06, 0.06);
      metalCol.pushBox(xm, glassHi + 0.04, zFront - 0.24, innerSpan, 0.08, 0.16);
    }

    // 沿街商铺统一挑出招牌门头灯箱带（错开上下石墙零重面）
    const fasciaLo = bayFloorY + 2.52;
    const fasciaHi = bayFloorY + 3.04;
    bronzeCol.pushBox(xm, (fasciaLo + fasciaHi) * 0.5, zFront + 0.10, span - 0.10, fasciaHi - fasciaLo, 0.24);
    if (shopTopY - fasciaHi > 0.08) {
      pushSelectiveAABB(lightCol, x0 + 0.02, fasciaHi, zFront - 0.34, x1 - 0.02, shopTopY, zFront + 0.06, {
        top: true,
        bottom: true,
      });
    }
  }

  addRiverArcade(group, materialLib, arcade);
  buckets.flushToGroup(group, materialLib, 'ParkingHall', {
    roadMarkingWhite: { edges: false, castShadow: false },
    fqTowerGlass: { softEdges: true, edgeAngle: 32 },
  });
  return group;
}

/**
 * ============================================================================
 * 子组 3：FengqingEastTerraceAndRamp（+2.65m 东露台无重叠拼花铺装 + 滨江弧形回旋坡道）
 * ============================================================================
 */
function buildEastTerraceAndRamp(datums, mapCtx, materialLib) {
  const group = new THREE.Group();
  group.name = 'FengqingEastTerraceAndRamp';

  const buckets = createMaterialBuckets();
  const lightCol = buckets.get('fqStoneLight');
  const warmCol = buckets.get(
    materialLib && materialLib.materials && materialLib.materials.fqStoneWarm ? 'fqStoneWarm' : 'fqStoneLight'
  );
  const darkCol = buckets.get('fqStoneDark');
  const whiteCol = buckets.get('fqTowerWhite');
  const railGreenCol = buckets.get('fqRailingGreen');
  const metalCol = buckets.get('fqMetalDark');

  const marketY = datums.marketLevel; // +2.65m
  const soffitY = datums.underpassClearY; // +2.22m
  const deepBaseY = Math.min(datums.groundY - 1.0, -3.2);

  // -------------------------------------------------------------------------
  // 1) +2.65m 东露台纯平无重叠拼花石材铺装（零 Z-fighting！X=-344 西端直连中层通廊）
  // -------------------------------------------------------------------------
  const terraceXs = [
    PARKING_START_X, // -344.0
    RAMP_MOUTH_WEST_X, // -338.5
    EAST_TERRACE_BEND_X, // -333.8
    EAST_TERRACE_EAST_X, // -327.0
    -326.0,
    -319.0,
    -312.0,
    RAMP_FILL_START_X, // -307.0
    -299.0,
    GATE_EAST_X, // -291.4
  ];

  const tSections = terraceXs.map((x) => {
    const roadZ = sampleLiujiangRoadZ(x);
    const hw = parkingHalfWidth(x);
    return {
      x,
      north: eastTerraceNorthZ(x),
      hallNorth: roadZ - hw,
      south: roadZ + hw,
    };
  });

  const borderW = 1.15;
  const dividerHalfW = 0.16; // 0.32m 宽纯平深色石材拼花分格带（严格裁剪主石板，完全不重叠！）

  const sampleTerraceBounds = (x) => {
    const roadZ = sampleLiujiangRoadZ(x);
    const hw = parkingHalfWidth(x);
    return {
      north: eastTerraceNorthZ(x),
      south: roadZ + hw,
    };
  };

  for (let i = 1; i < tSections.length; i++) {
    const a = tSections[i - 1];
    const b = tSections[i];
    const segLen = b.x - a.x;
    const hasLeftStrip = i > 1 && segLen > 1.2;
    const hasRightStrip = i < tSections.length - 1 && segLen > 1.2;

    const xMain0 = hasLeftStrip ? a.x + dividerHalfW : a.x;
    const xMain1 = hasRightStrip ? b.x - dividerHalfW : b.x;

    // 1a) 左半拼接深色分格条（紧贴 a.x .. xMain0，与主石板 0 重叠）
    if (hasLeftStrip) {
      const b0 = sampleTerraceBounds(a.x);
      const b1 = sampleTerraceBounds(xMain0);
      darkCol.pushQuad(
        [a.x, marketY, b0.north],
        [a.x, marketY, b0.south - borderW],
        [xMain0, marketY, b1.south - borderW],
        [xMain0, marketY, b1.north],
        [0, 1, 0]
      );
    }

    // 1b) 主露台浅暖石材面层（xMain0 .. xMain1，与深色分格条无缝拼接、零共面！）
    {
      const b0 = sampleTerraceBounds(xMain0);
      const b1 = sampleTerraceBounds(xMain1);
      lightCol.pushQuad(
        [xMain0, marketY, b0.north],
        [xMain0, marketY, b0.south - borderW],
        [xMain1, marketY, b1.south - borderW],
        [xMain1, marketY, b1.north],
        [0, 1, 0]
      );
    }

    // 1c) 右半拼接深色分格条（xMain1 .. b.x）
    if (hasRightStrip) {
      const b0 = sampleTerraceBounds(xMain1);
      const b1 = sampleTerraceBounds(b.x);
      darkCol.pushQuad(
        [xMain1, marketY, b0.north],
        [xMain1, marketY, b0.south - borderW],
        [b.x, marketY, b1.south - borderW],
        [b.x, marketY, b1.north],
        [0, 1, 0]
      );
    }

    // 1d) 南缘 1.15m 宽滨江亮白石材压顶漫步带（仅顶面）
    whiteCol.pushQuad(
      [a.x, marketY, a.south - borderW],
      [a.x, marketY, a.south],
      [b.x, marketY, b.south],
      [b.x, marketY, b.south - borderW],
      [0, 1, 0]
    );

    // 1e) 南缘外露双面实心檐口（避开 X ∈ [-344.0, -327.0] 坡道西平顶顺接段，杜绝重面）
    const inRampLanding = a.x >= PARKING_START_X - 0.01 && b.x <= RAMP_MOUTH_CREST_X + 0.01;
    if (!inRampLanding) {
      warmCol.pushQuad([a.x, soffitY, a.south], [b.x, soffitY, b.south], [b.x, marketY, b.south], [a.x, marketY, a.south], [0, 0, 1]);
      warmCol.pushQuad([b.x, soffitY, b.south - 0.38], [a.x, soffitY, a.south - 0.38], [a.x, marketY, a.south - 0.38], [b.x, marketY, b.south - 0.38], [0, 0, -1]);
    }

    // 1f) 北缘外露双面实心檐口（仅 x >= -327 处露于停车楼北缘之上，0.38m 厚双向封闭）
    if (a.x >= EAST_TERRACE_EAST_X - 0.01) {
      warmCol.pushQuad([b.x, soffitY, b.north], [a.x, soffitY, a.north], [a.x, marketY, a.north], [b.x, marketY, b.north], [0, 0, -1]);
      warmCol.pushQuad([a.x, soffitY, a.north + 0.38], [b.x, soffitY, b.north + 0.38], [b.x, marketY, b.north + 0.38], [a.x, marketY, a.north + 0.38], [0, 0, 1]);
    }

    // 1g) 西北侧（停车楼北缘之外至东夜市 408.4 之间）全实心 0.50m 厚落地挡墙（直插 -3.2m 防悬空与单面透空）
    if (a.north < a.hallNorth - 0.05 || b.north < b.hallNorth - 0.05) {
      const northRetainRing = [
        [a.x, a.north],
        [b.x, b.north],
        [b.x, b.north + 0.50],
        [a.x, a.north + 0.50],
      ];
      warmCol.pushExtrudedPolygon(northRetainRing, deepBaseY, marketY, { capTop: false, capBottom: false });

      // X = -344.0 北侧非通廊段 (Z ∈ [408.4, 427.62]) 实心 0.48m 厚西端挡墙（绝不挡住 Z ∈ [433, 457] 中层通廊！）
      if (i === 1) {
        const westCloseMaxZ = Math.min(a.hallNorth, WEST_OPEN_JOIN_MIN_Z);
        pushSelectiveAABB(warmCol, a.x, deepBaseY, a.north + 0.50, a.x + 0.48, marketY, westCloseMaxZ, {
          top: true,
          bottom: true,
        });
      }
    }
  }

  // 东露台东缘檐口实心封边（X = -291.4，仅封门墩外侧，0.36m 厚双向封闭）
  {
    const eastSec = tSections[tSections.length - 1];
    pushSelectiveAABB(warmCol, eastSec.x - 0.36, soffitY, eastSec.south - 0.42, eastSec.x, marketY, eastSec.south, {
      top: true,
      bottom: true,
    });
  }

  // 东露台南缘通透墨绿四杠护栏（西段 X ∈ [-344.0, -327.0] 与坡道平顶段外缘顺滑融合无内折；东段从 X = -327.0 延至城楼东口）
  const southRailEastPts = [];
  for (const s of tSections) {
    if (s.x >= RAMP_MOUTH_CREST_X - 0.001) {
      southRailEastPts.push([s.x, marketY, s.south - 0.24]);
    }
  }
  const railOpts = {
    height: 1.08,
    bars: 4,
    postSpacing: 2.2,
    railRadius: 0.026,
    topRailRadius: 0.048,
    postRadius: 0.038,
    bottomClearance: 0.22,
    segments: 6,
  };
  buildRailingRun(railGreenCol, southRailEastPts, 0, railOpts);

  // -------------------------------------------------------------------------
  // 2) 标志性 4.6m 宽滨江弧形回旋无障碍坡道（X ∈ [-344.0, -277.2]，西端 0.000m 顺接 zoneD）
  // -------------------------------------------------------------------------
  const rampFootY = datums.roadY + 0.04; // -1.98m，顺接立新路口人行道标高
  const rampSlabThickness = marketY - soffitY; // 0.43m：与停车楼底板 +2.22m 0.00m 齐平，彻底消除平接段缝隙！

  const straightXs = [
    PARKING_START_X,    // -344.0（0.000m 顺接 UpperPlaza zoneD 南缘 Z=462.10，消除 Z 字直角折弯！）
    RAMP_MOUTH_WEST_X,  // -338.5
    -333.8,
    RAMP_MOUTH_CREST_X, // -327.0（坡道下坡起点）
    -322.5,
    -317.5,
    -312.0,
    RAMP_FILL_START_X, // -307.0（东段实心挡墙起点）
    -301.8,
    -296.6,
    GATE_EAST_X, // -291.4
  ];

  const rampSections = straightXs.map((x) => {
    const zIn = sampleLiujiangRoadZ(x) + parkingHalfWidth(x);
    // 西端 X = -344.0 外缘精确对齐 zoneD 东端 (-344.0, 462.10)，彻底消除折弯与接缝
    const zOut = Math.abs(x - PARKING_START_X) < 1e-3 ? 462.10 : zIn + RAMP_WIDTH;
    return {
      inner: [x, marketY, zIn],
      outer: [x, marketY, zOut],
      xTag: x,
    };
  });

  const curveAnchors = [
    { inner: [-289.8, marketY, 446.75], outer: [-288.9, marketY, 451.20], xTag: -289.8 },
    { inner: [-288.4, marketY, 446.25], outer: [-286.6, marketY, 450.35], xTag: -288.4 },
    { inner: [-286.8, marketY, 445.35], outer: [-284.2, marketY, 448.90], xTag: -286.8 },
    { inner: [-285.4, marketY, 444.30], outer: [-281.9, marketY, 447.20], xTag: -285.4 },
    { inner: [-284.0, marketY, 443.15], outer: [-279.8, marketY, 445.05], xTag: -284.0 },
    { inner: [-283.1, marketY, 442.25], outer: [-278.4, marketY, 442.90], xTag: -283.1 },
    { inner: [-282.5, rampFootY, 441.53], outer: [-277.2, rampFootY, 440.80], xTag: -277.2 },
  ];
  rampSections.push(...curveAnchors);

  const centers = rampSections.map((s) => [
    (s.inner[0] + s.outer[0]) * 0.5,
    (s.inner[2] + s.outer[2]) * 0.5,
  ]);
  const arcLens = [0];
  for (let i = 1; i < centers.length; i++) {
    arcLens.push(arcLens[i - 1] + Math.hypot(centers[i][0] - centers[i - 1][0], centers[i][1] - centers[i - 1][1]));
  }
  const crestIdx = rampSections.findIndex((s) => Math.abs(s.xTag - RAMP_MOUTH_CREST_X) < 1e-3);
  const crestArc = arcLens[Math.max(0, crestIdx)];
  const totalArc = arcLens[arcLens.length - 1];
  const dropSpan = Math.max(1e-3, totalArc - crestArc);

  for (let i = 0; i < rampSections.length; i++) {
    const t = Math.max(0, (arcLens[i] - crestArc) / dropSpan);
    const y = mix(marketY, rampFootY, smoothstep(t));
    rampSections[i].inner[1] = y;
    rampSections[i].outer[1] = y;
  }

  const outerRailPath = [];
  const innerRailPath = [];

  for (let i = 0; i < rampSections.length; i++) {
    const s = rampSections[i];
    const ux = s.outer[0] - s.inner[0];
    const uz = s.outer[2] - s.inner[2];
    const uLen = Math.hypot(ux, uz) || 1;
    const nx = ux / uLen;
    const nz = uz / uLen;

    // 西平顶段（X <= -327.0）护栏内缩 0.24m、底座齐平 marketY (+2.65m)，0.000m 焊合 zoneD 护栏 (-344.0, +2.65, 461.86)！
    const isFlatWest = s.xTag <= RAMP_MOUTH_CREST_X + 0.01;
    const inset = isFlatWest ? 0.24 : 0.16;
    const yLift = isFlatWest ? 0.0 : 0.08;
    outerRailPath.push([s.outer[0] - nx * inset, s.outer[1] + yLift, s.outer[2] - nz * inset]);
    if (s.xTag >= RAMP_MOUTH_CREST_X - 0.01) {
      innerRailPath.push([s.inner[0] + nx * 0.16, s.inner[1] + 0.08, s.inner[2] + nz * 0.16]);
    }
  }

  for (let i = 1; i < rampSections.length; i++) {
    const prev = rampSections[i - 1];
    const curr = rampSections[i];
    const a = prev.inner;
    const b = prev.outer;
    const c = curr.inner;
    const d = curr.outer;

    const isSolidFilled = prev.xTag >= RAMP_FILL_START_X - 0.01;
    const baseOf = (pt) => [pt[0], isSolidFilled ? deepBaseY : pt[1] - rampSlabThickness, pt[2]];

    const dirPrevX = (b[0] - a[0]) / (Math.hypot(b[0] - a[0], b[2] - a[2]) || 1);
    const dirPrevZ = (b[2] - a[2]) / (Math.hypot(b[0] - a[0], b[2] - a[2]) || 1);
    const dirCurrX = (d[0] - c[0]) / (Math.hypot(d[0] - c[0], d[2] - c[2]) || 1);
    const dirCurrZ = (d[2] - c[2]) / (Math.hypot(d[0] - c[0], d[2] - c[2]) || 1);

    const curbW = 0.28;
    const isDescending = prev.xTag >= RAMP_MOUTH_CREST_X - 0.01;
    const curbH = isDescending ? 0.08 : 0.0;
    const hasInnerCurb = isDescending;

    // 坡道中央步行铺装面严格裁剪在两侧护缘之间，0 重叠！
    const aWalk = hasInnerCurb ? [a[0] + dirPrevX * curbW, a[1], a[2] + dirPrevZ * curbW] : a;
    const cWalk = hasInnerCurb ? [c[0] + dirCurrX * curbW, c[1], c[2] + dirCurrZ * curbW] : c;
    const bWalk = [b[0] - dirPrevX * curbW, b[1], b[2] - dirPrevZ * curbW];
    const dWalk = [d[0] - dirCurrX * curbW, d[1], d[2] - dirCurrZ * curbW];
    lightCol.pushQuad(aWalk, bWalk, dWalk, cWalk, [0, 1, 0]);

    // 外侧护缘（西平顶段采用纯平亮白石材压顶边，下坡段抬升 0.08m 防滑护缘）
    const boTop = [b[0], b[1] + curbH, b[2]];
    const biTop = [bWalk[0], bWalk[1] + curbH, bWalk[2]];
    const doTop = [d[0], d[1] + curbH, d[2]];
    const diTop = [dWalk[0], dWalk[1] + curbH, dWalk[2]];
    (isDescending ? darkCol : whiteCol).pushQuad(biTop, boTop, doTop, diTop, [0, 1, 0]);
    if (curbH > 1e-3) {
      darkCol.pushQuad(bWalk, dWalk, diTop, biTop, [-dirPrevX, 0, -dirPrevZ]);
    }

    // 外侧实心石材侧墙（明快 fqStoneWarm，由 deepBaseY / 桥板底直通护缘顶 boTop，单面无接缝）
    const bBot = baseOf(b);
    const dBot = baseOf(d);
    warmCol.pushQuad(bBot, dBot, doTop, boTop, [dirPrevX, 0, dirPrevZ]);

    // 内侧护缘 + 内侧实心石材侧墙（下坡段，明快 fqStoneWarm）
    const aBot = baseOf(a);
    const cBot = baseOf(c);
    if (hasInnerCurb) {
      const aoTop = [a[0], a[1] + curbH, a[2]];
      const aiTop = [aWalk[0], aWalk[1] + curbH, aWalk[2]];
      const coTop = [c[0], c[1] + curbH, c[2]];
      const ciTop = [cWalk[0], cWalk[1] + curbH, cWalk[2]];
      darkCol.pushQuad(aoTop, aiTop, ciTop, coTop, [0, 1, 0]);
      darkCol.pushQuad(aWalk, aiTop, ciTop, cWalk, [dirPrevX, 0, dirPrevZ]);
      warmCol.pushQuad(cBot, aBot, aoTop, coTop, [-dirPrevX, 0, -dirPrevZ]);
    }

    if (!isSolidFilled) {
      lightCol.pushQuad(aBot, cBot, dBot, bBot, [0, -1, 0]);
    }
    // 注：西端 X = -344.0 直接 0.000m 对接 zoneD（不再封堵西端垂直面，零共面 Z-fighting！）
    if (Math.abs(prev.xTag - RAMP_FILL_START_X) < 0.05) {
      const aDeckBot = [a[0], a[1] - rampSlabThickness, a[2]];
      const bDeckBot = [b[0], b[1] - rampSlabThickness, b[2]];
      warmCol.pushQuad(aDeckBot, bDeckBot, bBot, aBot, [-1, 0, 0]);
    }
    if (i === rampSections.length - 1) {
      warmCol.pushQuad(c, d, dBot, cBot, [1, 0, -1]);
      // 实心接地过渡石楔（深埋至 deepBaseY = -3.2m，全向封闭零单面！）
      const landY = sampleGroundY(mapCtx, (c[0] + d[0]) * 0.5, (c[2] + d[2]) * 0.5, datums.groundY) + 0.04;
      const extX = 0.55;
      const extZ = -0.55;
      const landRing = [
        [c[0], c[2]],
        [d[0], d[2]],
        [d[0] + extX, d[2] + extZ],
        [c[0] + extX, c[2] + extZ],
      ];
      lightCol.pushExtrudedPolygon(landRing, deepBaseY, rampFootY, {
        capBottom: false,
        topYFn: (qx, qz) => {
          const d0 = Math.hypot(qx - c[0], qz - c[2]);
          const d1 = Math.hypot(qx - d[0], qz - d[2]);
          const dFront = Math.min(d0, d1);
          return mix(rampFootY, landY, Math.min(1, dFront / 0.78));
        },
      });
    }
  }

  // 西段高架坡道支承圆墩（4 根深埋至 -3.2m，含西延段 X=-338.5 支墩）
  for (const pierX of [-338.5, -333.8, -322.5, -312.0]) {
    const sec = rampSections.find((s) => Math.abs(s.xTag - pierX) < 0.05);
    if (!sec) continue;
    const px = mix(sec.inner[0], sec.outer[0], 0.72);
    const pz = mix(sec.inner[2], sec.outer[2], 0.72);
    const topY = sec.inner[1] - rampSlabThickness;
    if (distToLiujiangRoad(px, pz) > LIUJIANG_RD_CLEAR_HALF_W + 1.0) {
      const capBotY = topY - 0.20;
      whiteCol.pushCylinder(px, deepBaseY, pz, 0.30, 0.28, capBotY - deepBaseY, 14, { capTop: false });
      darkCol.pushCylinder(px, datums.groundY, pz, 0.38, 0.34, 0.36, 14, { capBottom: false });
      pushSelectiveAABB(lightCol, px - 0.39, capBotY, pz - 0.39, px + 0.39, topY, pz + 0.39, { top: true });
    }
  }

  // 双侧防滑扶手栏杆（外侧自 (-344.0, +2.65, 461.86) 无缝直连至立新路口，无 90° 短竖栏！）
  buildRailingRun(railGreenCol, outerRailPath, 0, { ...railOpts, postSpacing: 2.0 });
  buildRailingRun(railGreenCol, innerRailPath, 0, { ...railOpts, postSpacing: 2.0 });

  // 扶手顶部细金属防滑握杆（仅下坡段增设防滑金属扶手，避免与西端平滑绿栏顶管出现台阶）
  const descOuterPath = outerRailPath.filter((_, idx) => rampSections[idx].xTag >= RAMP_MOUTH_CREST_X - 0.01);
  for (const path of [descOuterPath, innerRailPath]) {
    for (let i = 1; i < path.length; i++) {
      const p0 = [path[i - 1][0], path[i - 1][1] + 1.13, path[i - 1][2]];
      const p1 = [path[i][0], path[i][1] + 1.13, path[i][2]];
      metalCol.pushTube(p0, p1, 0.026, 6);
    }
  }

  buckets.flushToGroup(group, materialLib, 'EastTerraceRamp');
  return group;
}

/**
 * 阶段 4.1 导出入口：创建风情港中轴浮雕门楼、跨路停车楼、东露台与滨江弧形坡道总成
 * @param {object | null} datums resolveFengqingDatums(mapCtx) 统一标高字典
 * @param {object | null} mapCtx createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @returns {THREE.Group} FengqingGatehouseAndParkingGroup
 */
export function createFengqingGatehouseAndParking(datums, mapCtx, materialLib) {
  const resolvedDatums = datums || resolveFengqingDatums(mapCtx);

  const root = new THREE.Group();
  root.name = 'FengqingGatehouseAndParkingGroup';

  const gatehouseGroup = buildReliefGatehouse(resolvedDatums, materialLib);
  const parkingGroup = buildParkingHall(resolvedDatums, mapCtx, materialLib);
  const terraceRampGroup = buildEastTerraceAndRamp(resolvedDatums, mapCtx, materialLib);

  root.add(gatehouseGroup);
  root.add(parkingGroup);
  root.add(terraceRampGroup);

  return root;
}

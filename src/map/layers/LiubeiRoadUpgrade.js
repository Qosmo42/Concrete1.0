import * as THREE from 'three';
import { mergeWithVertexColors } from '../../player/ProceduralAssetUtils.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';
import { mountRealisticTreeGroves } from '../urban/RealisticFoliageHelper.js';
import { computeRoadBBox, createZoneRoadLookup, createRoadUpgradeClearanceGuard } from './RoadUpgradeClearance.js';

/**
 * 柳北核心大道、立交枢纽与跨江北桥引道实景精修模块（Zone D: Liubei Road & Viaduct Upgrade）
 * （src/map/layers/LiubeiRoadUpgrade.js）
 *
 * 严格对标「大美柳州 VR 全景」（保利广场 / 柳州图书馆 / 白沙大桥西引道 / 跃进路 / 潭中立交桥 / 壶西·壶东大桥引道 / 潭中西路 / 北雀路）
 * 与 `geometry.json` 坐标，严格裁剪于底座边界 `X ∈ [-3180, 950], Z ∈ [-3980, -1100]` 内，
 * 由 `RoadNetworkLayer.js` 与 `ViaductAndCreekBridgeLayer.js` 直接挂载（零改动 `src/main.js`）：
 * 1. 跃进路（X∈[-784..-575], Z∈[-3980..-1568]）：
 *    - 彻底消灭 4km 错位的「↑风情港 →窑埠古镇」随机龙门、双份双黄线与零碎短护栏；
 *    - 升级为 6 车道柳北南北主轴：1.85m 宽花岗岩立体绿化中分带（curbH=0.46m + 实心灌木芯 +0.86m + 内缩顶面 + 香樟/洋紫荆行道树，
 *      临近潭中立交与锦绣路渐变为细长白蓝钢护栏与黄黑防撞柱）、多车道转向箭头、黄色港湾公交站、双臂银灰 LED 路灯与真实柳北蓝龙门。
 * 2. 白沙大桥西引道（r#786/559 地面 + r#753/1299 高架 + r#747 跃进北立交环岛）与锦绣路：
 *    - 彻底清除横切白沙大桥白色倒 U 主塔的全部水泥电线杆、架空黑电线与双份双黄线；
 *    - 6 车道大桥门户大道（3EB+3WB 白虚线 + 连续白蓝中分带 + 指向白沙大桥的醒目直行箭头 + 流线银灰单臂桥灯 + 白沙大桥专属蓝龙门）。
 * 3. 白沙路（保利商业广场 & 保利国际中心前坪）与三中路（柳州图书馆 & 柳州三中前）：
 *    - 清除保利广场与柳州图书馆正面全部水泥电线杆、黑电线与杂乱垃圾桶/花坛；
 *    - 白沙路升级为 6 车道白蓝钢护栏大道（避让 hudong-north/south-covered-walk）；
 *    - 三中路保持 VR 实景 4 车道双黄实线 + 柳州三中与柳州图书馆门口「黄色网状禁停网格线」。
 * 4. 潭中中路、潭中立交桥（3 层环形高架）、壶西/壶东大桥引道、潭中西路与北雀路：
 *    - 高架逐顶点邻域多段贴坡箭头（segLen>=0.45，0 沉陷/0 悬空）、白色多车道虚实线、匝道汇流三角斜纹导流岛、
 *      白蓝护栏反光帽带、居民区外翼通透天蓝隔音屏、单臂高架 LED 路灯与 4 座跨高架真实目的地蓝龙门；
 *    - 潭中西路 8 车道大动脉（4EB+4WB 白蓝护栏 + 路口绿化岛）与北雀路 6 车道商业干道精修。
 */

export const LIUBEI_ZONE_BOUNDS = Object.freeze({
  minX: -3180,
  maxX: 950,
  minZ: -3980,
  maxZ: -1100,
});

// 严格底座裁切盒（严禁生成任何超出 X<-3180 或 Z<-3980 的几何体）
function isInsideLiubeiPlinth(x, z, margin = 6) {
  return (
    x >= LIUBEI_ZONE_BOUNDS.minX + margin &&
    x <= LIUBEI_ZONE_BOUNDS.maxX - margin &&
    z >= LIUBEI_ZONE_BOUNDS.minZ + margin &&
    z <= LIUBEI_ZONE_BOUNDS.maxZ
  );
}

// Zone D 全部 5 所校园校门净空保护 + 既有精雕河岸步道保护
const LIUBEI_PROTECTED_GATES = Object.freeze([
  { x: -147.8, z: -1778.6, r: 22 },  // 柳州市第三中学（1:1 旗舰校西大门）
  { x: -2270.3, z: -2662.7, r: 20 }, // 柳州市壶西实验中学
  { x: -400.8, z: -2732.3, r: 18 },  // 柳州市第三十五中学
  { x: -578.4, z: -1798.9, r: 18 },  // 柳州市第三十五中学北站校区
  { x: -1151.2, z: -3903.9, r: 20 }, // 柳州市二十六中及附小
  { x: -152.0, z: -1617.0, r: 18 },  // 柳州图书馆东大门
]);

function isNearLiubeiProtectedGate(x, z, extraR = 0) {
  for (let i = 0; i < LIUBEI_PROTECTED_GATES.length; i++) {
    const g = LIUBEI_PROTECTED_GATES[i];
    const rr = g.r + extraR;
    const dx = x - g.x;
    const dz = z - g.z;
    if (dx * dx + dz * dz <= rr * rr) return true;
  }
  return false;
}

// 严禁侵入既有的壶东桥西风雨长廊（hudong-north/south-covered-walk）、十雾东门与保利商业广场核心建筑群
function isInLiubeiLandmarkKeepClear(x, z) {
  if (x >= 90 && x <= 118 && z >= -2485 && z <= -2318) return true; // hudong-north/south-covered-walk
  if (x >= -190 && x <= -25 && z >= -2565 && z <= -2465) return true; // Poly Plaza & Poly International Tower footprint
  if (x >= -278 && x <= -152 && z >= -1660 && z <= -1570) return true; // Liuzhou Library footprint
  if (x >= 165 && x <= 320 && z >= -1590 && z <= -1445) return true; // shiwu-east-gate
  return false;
}

function polylineLength(pts) {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  return len;
}

/* ============================================================================
 * 1. Zone D 分路宽度、单向车道数与内侧人行道/排水箅子精准校准表
 * ============================================================================ */

export function getLiubeiRoadProfile(road) {
  if (!road || !road.path || road.path.length < 2) return null;
  if (road.bridge) return null;

  const pts = road.path;
  const bb = computeRoadBBox(pts);
  if (
    bb.maxX < LIUBEI_ZONE_BOUNDS.minX - 60 ||
    bb.minX > LIUBEI_ZONE_BOUNDS.maxX ||
    bb.maxZ < LIUBEI_ZONE_BOUNDS.minZ - 60 ||
    bb.minZ > LIUBEI_ZONE_BOUNDS.maxZ
  ) {
    return null;
  }

  const name = String(road.name || '').trim();
  const len = polylineLength(pts);

  // --- A. 跃进路（r#647/1852 北, r#1846/679 中 Pose 3 核心, r#1864/1909 南, sep=10.6..12.0m） ---
  if (name === '跃进路' && bb.minX >= -800 && bb.maxX <= -560 && bb.minZ <= -1550) {
    if (len < 22) {
      return {
        isLiubei: true,
        width: 9.8,
        oneWay: true,
        lanes: 3,
        suppressSidewalkSides: [-1, 1],
        suppressDefaultCenterGuardrail: true,
      };
    }
    return {
      isLiubei: true,
      width: 9.6,
      oneWay: true,
      lanes: 3,
      laneBiasOuter: 0.25,
      hasBusLane: false,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- B. 白沙路（r#1301/1844 保利广场前 Pose 2 核心, r#1300/1854 北, r#1903/2097 南, sep=9.6..11.5m） ---
  if (name === '白沙路' && bb.minX >= -360 && bb.maxX <= -50 && bb.minZ <= -2040) {
    if (len < 20) {
      return {
        isLiubei: true,
        width: 9.4,
        oneWay: true,
        lanes: 3,
        suppressSidewalkSides: [-1, 1],
        suppressDefaultCenterGuardrail: true,
      };
    }
    return {
      isLiubei: true,
      width: 9.6,
      oneWay: true,
      lanes: 3,
      laneBiasOuter: 0.20,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- C. 白沙大桥西引道地面主双幅（无名 secondary r#786 EB / r#559 WB, X∈[-190..65], Z∈[-3862..-3838], sep=13.6m, Pose 4 核心！） ---
  if (!name && road.kind === 'secondary' && bb.minX >= -195 && bb.maxX <= 70 && bb.minZ >= -3864 && bb.maxZ <= -3836 && len > 120) {
    return {
      isLiubei: true,
      width: 11.2,
      oneWay: true,
      lanes: 3,
      laneBiasOuter: 0.15,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- D. 潭中中路地面落地衔接双幅（壶东桥西 r#9/430/1901/2100 sep=7.4m & 壶西桥东 r#558/21 sep=8.3m） ---
  if (name === '潭中中路' && bb.minX >= -1375 && bb.maxX <= -5 && bb.minZ >= -2495 && bb.maxZ <= -2375) {
    return {
      isLiubei: true,
      width: 8.6,
      oneWay: true,
      lanes: 2,
      laneBiasOuter: 0.22,
      forceEdgeLines: true,
      suppressSidewalkSides: len < 24 ? [-1, 1] : [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- E. 潭中西路（r#1521 WB / r#1526 EB, X∈[-3860..-2055], Z∈[-2520..-2465], sep=11.7m，8 车道大动脉！） ---
  if (name === '潭中西路' && bb.minX <= -2050 && bb.minZ >= -2525 && bb.maxZ <= -2460) {
    return {
      isLiubei: true,
      width: 11.2,
      oneWay: true,
      lanes: 4,
      laneBiasOuter: 0.25,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- F. 北雀路（r#218/1756/2056/2060/1932/2064, X∈[-1450..-1115], Z∈[-4160..-2365], sep=7.2m） ---
  if (name === '北雀路' && bb.minX >= -1455 && bb.maxX <= -1115 && bb.maxZ <= -2360) {
    return {
      isLiubei: true,
      width: 8.6,
      oneWay: true,
      lanes: 3,
      laneBiasOuter: 0.25,
      forceEdgeLines: true,
      suppressSidewalkSides: len < 35 ? [-1, 1] : [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- G. 三中路（柳州三中与柳州图书馆门前 r#484/r#10 sep=7.5m + 北横段 r#395/1910 sep=8.9m，VR 实景 4 车道！） ---
  if (name === '三中路' && bb.minX >= -760 && bb.maxX <= -120 && bb.minZ >= -2180 && bb.maxZ <= -885) {
    if (len < 20) {
      return {
        isLiubei: true,
        width: 7.6,
        oneWay: true,
        lanes: 2,
        suppressSidewalkSides: [-1, 1],
        suppressDefaultCenterGuardrail: true,
      };
    }
    return {
      isLiubei: true,
      width: 7.6,
      oneWay: true,
      lanes: 2,
      laneBiasOuter: 0.16,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- H. 锦绣路（r#1758/1759 双幅 sep=5.4m + r#269 东单幅 w=10） & 庆丰路（r#270/930 双幅 sep=5.6m） ---
  if (name === '锦绣路' && bb.minX >= -670 && bb.maxX <= 185 && bb.minZ >= -3475 && bb.maxZ <= -3400) {
    if (bb.maxX > -325 && len > 320) {
      // r#269 东段双向 4 车道
      return {
        isLiubei: true,
        width: 12.6,
        oneWay: false,
        lanes: 4,
        forceEdgeLines: true,
      };
    }
    return {
      isLiubei: true,
      width: 7.2,
      oneWay: true,
      lanes: 2,
      laneBiasOuter: 0.18,
      forceEdgeLines: true,
      suppressSidewalkSides: len < 24 ? [-1, 1] : [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }
  if (name === '庆丰路' && bb.minX >= -1525 && bb.maxX <= -645 && bb.minZ >= -3300 && bb.maxZ <= -3250) {
    if (len < 25) {
      return {
        isLiubei: true,
        width: 7.4,
        oneWay: true,
        lanes: 2,
        suppressSidewalkSides: [-1, 1],
        suppressDefaultCenterGuardrail: true,
      };
    }
    return {
      isLiubei: true,
      width: 7.2,
      oneWay: true,
      lanes: 2,
      laneBiasOuter: 0.16,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- I. 八一路（r#480/1514, 接跃进路南口, sep=10.8m） ---
  if (name === '八一路' && bb.minX >= -795 && bb.maxX <= -745 && bb.minZ >= -1580 && bb.maxZ <= -785) {
    return {
      isLiubei: true,
      width: 9.8,
      oneWay: true,
      lanes: 3,
      laneBiasOuter: 0.18,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- J. 磨滩路（西岸 6 车道主干道 r#879/674） & 雅儒路（r#393） ---
  if (name === '磨滩路' && bb.minX >= -3220 && bb.maxX <= -2090 && bb.minZ >= -2515 && bb.maxZ <= -1060) {
    return {
      isLiubei: true,
      width: 14.2,
      oneWay: false,
      lanes: 4,
      forceEdgeLines: true,
    };
  }
  if (name === '雅儒路' && bb.minX >= -1415 && bb.maxX <= -1130 && bb.minZ >= -2470 && bb.maxZ <= -1095) {
    return {
      isLiubei: true,
      width: 12.2,
      oneWay: false,
      lanes: 4,
      forceEdgeLines: true,
    };
  }

  // --- K. 潭中立交与壶西/壶东桥下无名地面单向辅道（r#1753, r#398, r#404, r#1784, r#1785, r#75, r#683） ---
  if (
    (name === '潭中立交桥' || (!name && road.kind === 'secondary')) &&
    bb.minX >= -1300 &&
    bb.maxX <= -205 &&
    bb.minZ >= -2780 &&
    bb.maxZ <= -2155 &&
    len > 22
  ) {
    return {
      isLiubei: true,
      width: 7.8,
      oneWay: true,
      lanes: 2,
      forceEdgeLines: true,
      suppressDefaultCenterGuardrail: true,
    };
  }

  return null;
}

/* ============================================================================
 * 2. Zone D 错位碎斑马线抑制（保留主干路口、保利广场、白沙路与三中路正常斑马线）
 * ============================================================================ */

export function shouldSuppressLiubeiCrosswalk(cx, cz) {
  // 1. 潭中立交桥下与壶西桥东复杂辅道分岔三角区
  if (cx >= -765 && cx <= -670 && cz >= -2495 && cz <= -2395) return true;
  if (cx >= -1165 && cx <= -1128 && cz >= -2492 && cz <= -2452) return true;
  // 2. 白沙大桥西引道地面短接驳夹角
  if (cx >= -195 && cx <= -172 && cz >= -3864 && cz <= -3836) return true;
  return false;
}

/* ============================================================================
 * 3. 标线与几何原语（逐顶点采样高程，0 沉陷、0 闪烁）
 * ============================================================================ */

function pushStripLocal(arr, a, b, rx0, rz0, rx1, rz1, ya, yb, offset, halfWidth) {
  const oL = offset - halfWidth;
  const oR = offset + halfWidth;
  const ax = a[0] + rx0 * oL;
  const az = a[1] + rz0 * oL;
  const bx = a[0] + rx0 * oR;
  const bz = a[1] + rz0 * oR;
  const cx = b[0] + rx1 * oR;
  const cz = b[1] + rz1 * oR;
  const dx = b[0] + rx1 * oL;
  const dz = b[1] + rz1 * oL;
  const cross = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  if (cross <= 0) {
    arr.push(ax, ya, az, bx, ya, bz, cx, yb, cz);
    arr.push(ax, ya, az, cx, yb, cz, dx, yb, dz);
  } else {
    arr.push(ax, ya, az, cx, yb, cz, bx, ya, bz);
    arr.push(ax, ya, az, dx, yb, dz, cx, yb, cz);
  }
}

function pushOrientedRect(arr, cx, cz, fx, fz, rx, rz, halfW, halfL, yFn) {
  const ax = cx - rx * halfW - fx * halfL;
  const az = cz - rz * halfW - fz * halfL;
  const bx = cx + rx * halfW - fx * halfL;
  const bz = cz + rz * halfW - fz * halfL;
  const c2x = cx + rx * halfW + fx * halfL;
  const c2z = cz + rz * halfW + fz * halfL;
  const dx = cx - rx * halfW + fx * halfL;
  const dz = cz - rz * halfW + fz * halfL;
  const ya = yFn(ax, az);
  const yb = yFn(bx, bz);
  const yc = yFn(c2x, c2z);
  const yd = yFn(dx, dz);
  const cross = (bx - ax) * (c2z - az) - (bz - az) * (c2x - ax);
  if (cross <= 0) {
    arr.push(ax, ya, az, bx, yb, bz, c2x, yc, c2z);
    arr.push(ax, ya, az, c2x, yc, c2z, dx, yd, dz);
  } else {
    arr.push(ax, ya, az, c2x, yc, c2z, bx, yb, bz);
    arr.push(ax, ya, az, dx, yd, dz, c2x, yc, c2z);
  }
}

function pushOrientedTri(arr, x0, z0, x1, z1, x2, z2, yFn) {
  const y0 = yFn(x0, z0);
  const y1 = yFn(x1, z1);
  const y2 = yFn(x2, z2);
  const cross = (x1 - x0) * (z2 - z0) - (z1 - z0) * (x2 - x0);
  if (cross <= 0) {
    arr.push(x0, y0, z0, x1, y1, z1, x2, y2, z2);
  } else {
    arr.push(x0, y0, z0, x2, y2, z2, x1, y1, z1);
  }
}

function pushDirectionalArrow(arr, cx, cz, fx, fz, rx, rz, kind, yFn, scale = 1.0) {
  const s = scale;
  const pt = (u, v) => [cx + rx * u * s + fx * v * s, cz + rz * u * s + fz * v * s];
  if (kind === 'S' || kind === 'SL' || kind === 'SR') {
    pushOrientedRect(arr, cx - fx * 0.42 * s, cz - fz * 0.42 * s, fx, fz, rx, rz, 0.14 * s, 1.55 * s, yFn);
    const [t0x, t0z] = pt(0, 2.15);
    const [t1x, t1z] = pt(-0.56, 0.92);
    const [t2x, t2z] = pt(0.56, 0.92);
    pushOrientedTri(arr, t0x, t0z, t1x, t1z, t2x, t2z, yFn);
  }
  if (kind === 'L' || kind === 'SL') {
    if (kind === 'L') {
      pushOrientedRect(arr, cx - fx * 0.52 * s, cz - fz * 0.52 * s, fx, fz, rx, rz, 0.14 * s, 1.25 * s, yFn);
    }
    const [ax, az] = pt(-0.34, 0.48);
    pushOrientedRect(arr, ax, az, rx, rz, -fx, -fz, 0.13 * s, 0.42 * s, yFn);
    const [l0x, l0z] = pt(-1.05, 0.48);
    const [l1x, l1z] = pt(-0.52, 0.96);
    const [l2x, l2z] = pt(-0.52, 0.0);
    pushOrientedTri(arr, l0x, l0z, l1x, l1z, l2x, l2z, yFn);
  }
  if (kind === 'R' || kind === 'SR') {
    if (kind === 'R') {
      pushOrientedRect(arr, cx - fx * 0.52 * s, cz - fz * 0.52 * s, fx, fz, rx, rz, 0.14 * s, 1.25 * s, yFn);
    }
    const [ax, az] = pt(0.34, 0.48);
    pushOrientedRect(arr, ax, az, rx, rz, -fx, -fz, 0.13 * s, 0.42 * s, yFn);
    const [r0x, r0z] = pt(1.05, 0.48);
    const [r1x, r1z] = pt(0.52, 0.0);
    const [r2x, r2z] = pt(0.52, 0.96);
    pushOrientedTri(arr, r0x, r0z, r1x, r1z, r2x, r2z, yFn);
  }
}

/* ============================================================================
 * 4. Zone D 地面路段精细标线（单向多车道白虚线 + 边线 + 外侧非机动车道分隔）
 * ============================================================================ */

export function emitLiubeiSegmentMarkings({
  road,
  profile,
  a,
  b,
  rx0,
  rz0,
  rx1,
  rz1,
  ya,
  yb,
  halfW,
  distAccum,
  markLift,
  emittedSide,
  footprint,
  markingCtx = null,
  segIdx,
  buckets,
}) {
  if (!profile || !profile.isLiubei) return false;
  const lanes = Math.max(2, profile.lanes || 3);
  const yA = ya + markLift;
  const yB = yb + markLift;

  const emitLine = (bucket, off, halfWidth, opts = null) => {
    if (markingCtx) {
      markingCtx.emitSafeStrip(bucket, road, segIdx, a, b, rx0, rz0, rx1, rz1, yA, yB, off, halfWidth * 2, opts);
      return;
    }
    const midX = (a[0] + b[0]) * 0.5 + (rx0 + rx1) * 0.5 * off;
    const midZ = (a[1] + b[1]) * 0.5 + (rz0 + rz1) * 0.5 * off;
    if (footprint && footprint.isInsideOther(midX, midZ, road.id, segIdx, opts?.otherMargin ?? 0.52, 1)) return;
    pushStripLocal(bucket, a, b, rx0, rz0, rx1, rz1, yA, yB, off, halfWidth);
  };

  // 1) 外侧与内侧连续白实边线（端点+中点+斑马线 OBB 全程净空校验）
  if (profile.forceEdgeLines) {
    const outerOff = halfW - 0.24;
    if (emittedSide['1']) {
      emitLine(buckets.markingWhite, outerOff, 0.075, { otherMargin: 0.52 });
    }
    if (!profile.oneWay) {
      if (emittedSide['-1']) {
        emitLine(buckets.markingWhite, -outerOff, 0.075, { otherMargin: 0.52 });
      }
    } else if (profile.suppressSidewalkSides && profile.suppressSidewalkSides.includes(-1)) {
      const innerOff = -(halfW - 0.46);
      emitLine(buckets.markingWhite, innerOff, 0.07, { otherMargin: 0.45 });
    } else if (emittedSide['-1']) {
      emitLine(buckets.markingWhite, -(halfW - 0.24), 0.075, { otherMargin: 0.52 });
    }
  }

  // 2) 双向干道（磨滩路、雅儒路、锦绣路东段）：中央双黄实线 + 与箭头对齐的两侧白虚线
  if (!profile.oneWay) {
    for (const off of [-0.14, 0.14]) {
      emitLine(buckets.markingYellow, off, 0.075, { otherMargin: 0.55 });
    }
    const phase = distAccum % 9.0;
    if (phase < 3.8 && halfW >= 4.8) {
      for (const side of [-1, 1]) {
        const layout = markingCtx ? markingCtx.computeTwoWayLaneLayout(road, side) : null;
        if (layout) {
          for (const dOff of layout.dividerOffs) {
            emitLine(buckets.markingWhite, side * dOff, 0.075, { otherMargin: 0.55 });
          }
        } else {
          emitLine(buckets.markingWhite, side * (halfW * 0.5), 0.075, { otherMargin: 0.55 });
        }
      }
    }
    return true;
  }

  // 3) 单向分幅干道：清晰白色多车道虚线
  const bias = profile.laneBiasOuter || 0;
  const usableW = Math.max(4.4, halfW * 2 - 0.68);
  const startOff = -usableW * 0.5 + bias;
  const laneW = usableW / lanes;
  const phase = distAccum % 9.2;
  if (phase < 3.8) {
    for (let k = 1; k < lanes; k++) {
      const off = startOff + k * laneW;
      if (Math.abs(off) >= halfW - 0.50) continue;
      emitLine(buckets.markingWhite, off, 0.075, { otherMargin: 0.52 });
    }
  }

  return true;
}

/* ============================================================================
 * 5. 合批几何与 1-DC Canvas 2D 交通蓝龙门指路牌图集助手
 * ============================================================================ */

function pushBox(list, cx, cy, cz, sx, sy, sz, yaw, color, pitch = 0) {
  const geo = new THREE.BoxGeometry(sx, sy, sz);
  if (pitch !== 0) geo.rotateX(pitch);
  if (yaw !== 0) geo.rotateY(yaw);
  geo.translate(cx, cy, cz);
  list.push({ geo, color, disposeSource: true });
}

function pushCyl(list, cx, cy, cz, rTop, rBot, h, segs, color, openEnded = false) {
  const geo = new THREE.CylinderGeometry(rTop, rBot, h, segs, 1, openEnded);
  geo.translate(cx, cy, cz);
  list.push({ geo, color, disposeSource: true });
}

function pushGlowQuad(list, cx, cy, cz, sx, sz, yaw, color) {
  const geo = new THREE.PlaneGeometry(sx, sz);
  geo.rotateX(Math.PI * 0.5);
  if (yaw !== 0) geo.rotateY(yaw);
  geo.translate(cx, cy, cz);
  list.push({ geo, color, disposeSource: true });
}

function pushSphere(list, cx, cy, cz, r, color, scaleY = 1.0, scaleX = 1.0, scaleZ = 1.0, yaw = 0) {
  // 7×3 光滑上半球冠（35 面圆润双过渡环直达 122°，沿路向椭圆柔和延展完全包裹内芯；小花簇用 8 面八面体）
  const geo = r <= 0.30
    ? new THREE.OctahedronGeometry(r, 0)
    : new THREE.SphereGeometry(r, 7, 3, 0, Math.PI * 2, 0, Math.PI * 0.68);
  if (scaleX !== 1.0 || scaleY !== 1.0 || scaleZ !== 1.0) geo.scale(scaleX, scaleY, scaleZ);
  if (yaw !== 0) geo.rotateY(yaw);
  geo.translate(cx, cy, cz);
  list.push({ geo, color, disposeSource: true });
}

function buildMergedMesh(items, name, matProps, opts = {}) {
  if (!items || items.length === 0) return null;
  const geo = mergeWithVertexColors(items);
  if (!geo) return null;
  const mat = matProps.isBasic
    ? new THREE.MeshBasicMaterial({
        vertexColors: true,
        toneMapped: matProps.toneMapped ?? false,
        transparent: matProps.transparent ?? false,
        opacity: matProps.opacity ?? 1.0,
        side: matProps.side ?? THREE.FrontSide,
      })
    : new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: matProps.roughness ?? 0.65,
        metalness: matProps.metalness ?? 0.15,
        transparent: matProps.transparent ?? false,
        opacity: matProps.opacity ?? 1.0,
        side: matProps.side ?? THREE.FrontSide,
        depthWrite: matProps.depthWrite ?? true,
      });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  mesh.castShadow = opts.castShadow ?? false;
  mesh.receiveShadow = opts.receiveShadow ?? true;
  mesh.userData = {
    obstacle: opts.obstacle ?? false,
    walkable: opts.walkable ?? false,
    ...(opts.isThinBarrier ? { isThinBarrier: true } : {}),
    ...(opts.extraObstacle ? { extraObstacle: true } : {}),
  };
  return mesh;
}

function createLiubeiGantryAtlasTexture(rowsSpec) {
  const rows = rowsSpec.length;
  const cellW = 1024;
  const cellH = 224;
  const { canvas, ctx } = createScaledCanvas2D(cellW, cellH * rows);

  for (let r = 0; r < rows; r++) {
    const spec = rowsSpec[r];
    const y0 = r * cellH;
    ctx.fillStyle = '#0d56a6';
    ctx.fillRect(0, y0, cellW, cellH);

    const grad = ctx.createLinearGradient(0, y0, 0, y0 + cellH);
    grad.addColorStop(0, 'rgba(255,255,255,0.10)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.0)');
    grad.addColorStop(1, 'rgba(0,18,48,0.18)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y0, cellW, cellH);

    ctx.strokeStyle = '#f2f7ff';
    ctx.lineWidth = 7;
    ctx.strokeRect(12, y0 + 12, cellW - 24, cellH - 24);

    const panels = spec.panels || [];
    const nP = panels.length || 1;
    const padX = 24;
    const colW = (cellW - padX * 2) / nP;

    for (let i = 0; i < nP; i++) {
      const p = panels[i];
      const cx = padX + colW * (i + 0.5);
      if (i > 0) {
        ctx.strokeStyle = 'rgba(242,247,255,0.55)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(padX + colW * i, y0 + 28);
        ctx.lineTo(padX + colW * i, y0 + cellH - 28);
        ctx.stroke();
      }
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 42px "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(p.title, cx, y0 + 66, colW - 28);

      ctx.fillStyle = '#d7ecff';
      ctx.font = '600 23px "PingFang SC", "Noto Sans SC", sans-serif';
      ctx.fillText(p.sub || '', cx, y0 + 112, colW - 28);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 54px sans-serif';
      ctx.fillText(p.arrow || '↑', cx, y0 + 168);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  optimizeStaticCanvasTexture(tex);
  return { tex, rows };
}

function appendGantrySignQuad(posArr, uvArr, cx, cy, cz, yaw, boardW, boardH, rowIdx, totalRows, frontOffset = 0.13) {
  const vTop = 1 - rowIdx / totalRows;
  const vBot = 1 - (rowIdx + 1) / totalRows;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const fx = sinY;
  const fz = cosY;
  const rx = cosY;
  const rz = -sinY;
  const hw = boardW * 0.5;
  const hh = boardH * 0.5;

  for (const dir of [1, -1]) {
    const px = cx + fx * frontOffset * dir;
    const pz = cz + fz * frontOffset * dir;
    const rSign = dir;
    const lx = px - rx * hw * rSign;
    const lz = pz - rz * hw * rSign;
    const rxp = px + rx * hw * rSign;
    const rzp = pz + rz * hw * rSign;
    const yTop = cy + hh;
    const yBot = cy - hh;

    posArr.push(
      lx, yBot, lz,
      rxp, yBot, rzp,
      rxp, yTop, rzp,
      lx, yBot, lz,
      rxp, yTop, rzp,
      lx, yTop, lz
    );
    uvArr.push(
      0, vBot,
      1, vBot,
      1, vTop,
      0, vBot,
      1, vTop,
      0, vTop
    );
  }
}

/* ============================================================================
 * 6. 道路采样与配对工具
 * ============================================================================ */

function samplePolylinePoint(pts, dist) {
  let acc = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const sl = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (sl < 1e-4) continue;
    if (acc + sl >= dist || i === pts.length - 2) {
      const t = Math.max(0, Math.min(1, (dist - acc) / sl));
      const fx = (b[0] - a[0]) / sl;
      const fz = (b[1] - a[1]) / sl;
      return {
        x: a[0] + (b[0] - a[0]) * t,
        z: a[1] + (b[1] - a[1]) * t,
        fx,
        fz,
        rx: -fz,
        rz: fx,
      };
    }
    acc += sl;
  }
  return null;
}

function projectPointOnPolyline(x, z, pts) {
  let bestD = Infinity;
  let bestX = x;
  let bestZ = z;
  let bestFx = 1;
  let bestFz = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const ax = pts[i][0];
    const az = pts[i][1];
    const bx = pts[i + 1][0];
    const bz = pts[i + 1][1];
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz;
    if (l2 < 1e-6) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    const px = ax + dx * t;
    const pz = az + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < bestD) {
      const l = Math.sqrt(l2);
      bestD = d;
      bestX = px;
      bestZ = pz;
      bestFx = dx / l;
      bestFz = dz / l;
    }
  }
  return { dist: bestD, x: bestX, z: bestZ, fx: bestFx, fz: bestFz };
}

/* ============================================================================
 * 7. Zone D 地面立体街景（跃进路绿化中分带、白沙路/白沙桥西/潭中西路护栏、三中路网格线、公交站、双臂路灯与 9 座龙门）
 * ============================================================================ */

export function buildLiubeiRoadUpgrades({
  group,
  groundRoads,
  terrainSampler,
  mapCtx,
  buckets,
  materialLib,
  markingCtx = null,
  footprint = null,
  roadGuard = createRoadUpgradeClearanceGuard(footprint, groundRoads),
}) {
  const findZoneDRoads = createZoneRoadLookup(groundRoads, {
    ...LIUBEI_ZONE_BOUNDS, minX: LIUBEI_ZONE_BOUNDS.minX - 60, minZ: LIUBEI_ZONE_BOUNDS.minZ - 60,
  });
  const upgradeGroup = new THREE.Group();
  upgradeGroup.name = 'LiubeiRoadUpgradeGroup';
  group.add(upgradeGroup);

  const solidObstacleItems = [];  // obstacle=true, extraObstacle=true (跃进路/潭中西路绿化中分带实心石缘与灌木芯、龙门立柱、树干、候车亭背板)
  const thinBarrierItems = [];    // obstacle=true, isThinBarrier=true, extraObstacle=true (白蓝钢中央护栏、人行道护栏、防撞柱、路灯下段)
  const overheadVisualItems = []; // obstacle=false (龙门横梁、候车亭顶棚、路灯上臂)
  const foliageItems = [];        // obstacle=false (香樟/洋紫荆树冠与修剪表层绿篱)
  const lampGlowItems = [];       // obstacle=false (纯自发光暖白 LED 灯头，0 动态光源)
  const walkableCapPos = [];      // obstacle=false, walkable=true (中分带花坛内缩安全顶面)
  const asphaltSeamPos = [];      // 双幅中缝平滑沥青补面
  const gantrySignPos = [];
  const gantrySignUv = [];

  const sampleGroundY = (x, z) => {
    const h = terrainSampler ? terrainSampler.sample(x, z) : mapCtx.sampleHeight(x, z);
    return Number.isFinite(h) ? h : 0;
  };
  const sampleRoadY = (x, z) => sampleGroundY(x, z) + 0.186;
  const arrowYFn = (x, z) => sampleRoadY(x, z) + 0.032;

  const realisticTrees = [];
  function addTree(tx, ty, tz, scale = 1.0, isBauhinia = false) {
    realisticTrees.push({
      x: tx,
      y: ty,
      z: tz,
      scale: scale * 0.96,
      species: isBauhinia ? 'bauhinia' : 'camphor',
    });
  }

  // --- 7.1 连续 3D 花岗岩绿化中分带（跃进路核心段 + 潭中西路路口段；curbH=0.46m + 实心灌木芯 +0.86m + 内缩顶面） ---
  function emitLandscapedMedian(midPts, options = {}) {
    if (!midPts || midPts.length < 2) return;
    const totalLen = polylineLength(midPts);
    if (totalLen < 18) return;
    const width = options.width || 1.75;
    const skipFn = options.skipFn || null;
    const step = 11.5;

    let prev = null;
    let treeAccum = 8;
    let treeIdx = 0;

    for (let d = 2.0; d <= totalLen - 2.0; d += step) {
      const cur = samplePolylinePoint(midPts, d);
      if (!cur) continue;
      const blocked =
        !isInsideLiubeiPlinth(cur.x, cur.z, 8) ||
        mapCtx.isInRiver(cur.x, cur.z) ||
        isInLiubeiLandmarkKeepClear(cur.x, cur.z) ||
        isNearLiubeiProtectedGate(cur.x, cur.z, 3) ||
        roadGuard.isMedianBlockedByCrossingRoad(cur.x, cur.z, cur.fx, cur.fz, midPts.parentName || null, 2.0) ||
        (skipFn && skipFn(cur.x, cur.z));

      if (blocked) {
        prev = null;
        continue;
      }

      if (prev) {
        const dx = cur.x - prev.x;
        const dz = cur.z - prev.z;
        const sl = Math.hypot(dx, dz);
        if (sl > 0.5 && sl < 16.0) {
          const mx = (cur.x + prev.x) * 0.5;
          const mz = (cur.z + prev.z) * 0.5;
          const yA = sampleRoadY(prev.x, prev.z);
          const yB = sampleRoadY(cur.x, cur.z);
          const ym = (yA + yB) * 0.5;
          const yaw = Math.atan2(dx, dz);
          const pitch = -Math.atan2(yB - yA, sl);

          // 1) 外圈花岗岩实心石缘（curbH=0.46m）+ 双阶实心修剪绿篱芯（上达 +1.24m > 跳跃顶点+0.24m，彻底杜绝步行与起跳潜入！）
          pushBox(solidObstacleItems, mx, ym + 0.23, mz, width, 0.46, sl + 0.06, yaw, 0xbec5ce, pitch);
          pushBox(solidObstacleItems, mx, ym + 0.68, mz, width - 0.28, 0.48, sl + 0.02, yaw, 0x336d37, pitch);
          pushBox(solidObstacleItems, mx, ym + 1.06, mz, Math.max(0.40, width - 0.44), 0.36, sl + 0.02, yaw, 0x3c7f3e, pitch);
          if (width >= 1.8) {
            pushBox(solidObstacleItems, mx, ym + 0.84, mz, 0.36, 0.80, sl, yaw, 0x2e6833, pitch);
          }

          // 2) 全宽内嵌安全可行走顶面（藏于实心绿篱与叶团内，高处落下 100% 稳落不卡空壳！）
          const capHW = Math.max(0.24, (width - 0.22) * 0.48);
          const capHL = sl * 0.49;
          const fx = dx / sl;
          const fz = dz / sl;
          const rx = -fz;
          const rz = fx;
          pushOrientedRect(walkableCapPos, mx, mz, fx, fz, rx, rz, capHW, capHL, () => ym + 0.88);

          // 3) 连续交错圆润日漫灌木团 + 零星洋紫荆/米白碎花簇（7×3 光滑上半球冠沿路向纵长饱满包裹，零棱角零断节！）
          const segIdx = Math.floor(d / step);
          const bGreens = [0x4b9948, 0x62b453, 0x3d823f, 0x74c15c];
          const bBlossoms = [0xeb8bb0, 0xf3aec7, 0xf7e7cb];
          const nM = Math.max(4, Math.round(sl / 2.65));
          for (let m = 0; m < nM; m++) {
            const along = ((m + 0.5) / nM - 0.5) * sl * 0.96;
            const lat = ((segIdx + m) % 2 === 0 ? 1 : -1) * Math.min(0.20, width * 0.12);
            const mr = Math.min(width * 0.52, 0.78) * (0.94 + ((segIdx + m) % 3) * 0.05);
            pushSphere(foliageItems, mx + fx * along + rx * lat, ym + 1.04 + (m % 2) * 0.05, mz + fz * along + rz * lat, mr, bGreens[(segIdx + m) % bGreens.length], 0.76, 1.06, 1.62, yaw);
          }
          if (segIdx % 2 === 0) {
            pushSphere(foliageItems, mx + fx * 0.65, ym + 1.46, mz + fz * 0.65, 0.24, bBlossoms[segIdx % bBlossoms.length], 0.66);
          }

          // 4) 每 18m 交替种植香樟与洋紫荆花树
          treeAccum += sl;
          if (treeAccum >= 18.0 && options.trees !== false) {
            treeAccum %= 18.0;
            addTree(mx, ym + 0.82, mz, 0.92, treeIdx++ % 2 === 0);
          }
        }
      }
      prev = cur;
    }
  }

  // --- 7.2 细长白蓝烤漆钢质中央护栏 + 黄黑防撞柱鼻头 ---
  function emitWhiteBlueSteelGuardrail(midPts, options = {}) {
    if (!midPts || midPts.length < 2) return;
    const totalLen = polylineLength(midPts);
    if (totalLen < 12) return;
    const skipFn = options.skipFn || null;
    const step = 8.0;

    let runStart = null;
    let prevPt = null;

    function addBollardNose(pt, dirX, dirZ) {
      if (!isInsideLiubeiPlinth(pt.x, pt.z, 8)) return;
      const y = sampleRoadY(pt.x, pt.z);
      const yaw = Math.atan2(dirX, dirZ);
      pushBox(thinBarrierItems, pt.x, y + 0.42, pt.z, 0.24, 0.84, 0.24, yaw, 0xf2b705);
    }

    function flushCenterRailRun(ptsRun) {
      if (ptsRun.length < 2) return;
      let i = 0;
      while (i < ptsRun.length - 1) {
        const a = ptsRun[i];
        let j = i + 1;
        const dx0 = ptsRun[j].x - a.x;
        const dz0 = ptsRun[j].z - a.z;
        const l0 = Math.hypot(dx0, dz0) || 1;
        const ux0 = dx0 / l0;
        const uz0 = dz0 / l0;
        const slope0 = (ptsRun[j].y - a.y) / l0;
        while (j + 1 < ptsRun.length) {
          const nxt = ptsRun[j + 1];
          if (Math.hypot(nxt.x - a.x, nxt.z - a.z) > 40.0) break;
          const sdx = nxt.x - ptsRun[j].x;
          const sdz = nxt.z - ptsRun[j].z;
          const sl = Math.hypot(sdx, sdz) || 1;
          if ((sdx / sl) * ux0 + (sdz / sl) * uz0 < 0.985) break;
          if (Math.abs((nxt.y - ptsRun[j].y) / sl - slope0) > 0.05) break;
          j++;
        }
        const b = ptsRun[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const segL = Math.hypot(dx, dz);
        if (segL > 0.4) {
          const mx = (a.x + b.x) * 0.5;
          const mz = (a.z + b.z) * 0.5;
          const ym = (a.y + b.y) * 0.5;
          const yaw = Math.atan2(dx, dz);
          const pitch = -Math.atan2(b.y - a.y, segL);
          pushBox(thinBarrierItems, mx, ym + 0.46, mz, 0.11, 0.58, segL + 0.04, yaw, 0xf0f4f9, pitch);
          const nPosts = Math.max(1, Math.round(segL / 15.0));
          for (let p = 1; p <= nPosts; p++) {
            const f = p / nPosts;
            pushBox(thinBarrierItems, a.x + dx * f, a.y + (b.y - a.y) * f + 0.42, a.z + dz * f, 0.15, 0.84, 0.15, yaw, 0x1664c0);
          }
        }
        i = j;
      }
    }

    let runPts = [];
    for (let d = 2.0; d <= totalLen - 2.0; d += step) {
      const cur = samplePolylinePoint(midPts, d);
      if (!cur) continue;
      const blocked =
        !isInsideLiubeiPlinth(cur.x, cur.z, 8) ||
        mapCtx.isInRiver(cur.x, cur.z) ||
        isInLiubeiLandmarkKeepClear(cur.x, cur.z) ||
        isNearLiubeiProtectedGate(cur.x, cur.z, 2) ||
        roadGuard.isMedianBlockedByCrossingRoad(cur.x, cur.z, cur.fx, cur.fz, midPts.parentName || null, 2.0) ||
        (skipFn && skipFn(cur.x, cur.z));

      if (blocked) {
        if (prevPt && runStart) {
          flushCenterRailRun(runPts);
          addBollardNose(prevPt, prevPt.fx, prevPt.fz);
        }
        runStart = null;
        prevPt = null;
        runPts = [];
        continue;
      }

      if (!runStart) {
        runStart = cur;
        addBollardNose(cur, -cur.fx, -cur.fz);
      }

      if (prevPt && Math.hypot(cur.x - prevPt.x, cur.z - prevPt.z) >= 12.0) {
        flushCenterRailRun(runPts);
        runPts = [];
      }
      runPts.push({ x: cur.x, y: sampleRoadY(cur.x, cur.z), z: cur.z });
      prevPt = cur;
    }
    if (prevPt && runStart) {
      flushCenterRailRun(runPts);
      addBollardNose(prevPt, prevPt.fx, prevPt.fz);
    }
  }

  // --- 7.3 连续白色人行道防跨越护栏（定时留宽敞开口，合并共线直段减面！） ---
  function emitSidewalkRailing(road, options = {}) {
    const pts = road.pts;
    const totalLen = polylineLength(pts);
    if (totalLen < 32) return;
    const hw = (road.width || 9.5) * 0.5;
    const edgeOff = hw + 0.34;
    const step = 4.8;
    const skipFn = options.skipFn || null;

    function flushSwRun(runPts) {
      if (runPts.length < 2) return;
      let i = 0;
      while (i < runPts.length - 1) {
        const a = runPts[i];
        let j = i + 1;
        const dx0 = runPts[j].x - a.x;
        const dz0 = runPts[j].z - a.z;
        const l0 = Math.hypot(dx0, dz0) || 1;
        const ux0 = dx0 / l0;
        const uz0 = dz0 / l0;
        const slope0 = (runPts[j].y - a.y) / l0;
        while (j + 1 < runPts.length) {
          const nxt = runPts[j + 1];
          if (Math.hypot(nxt.x - a.x, nxt.z - a.z) > 40.0) break;
          const sdx = nxt.x - runPts[j].x;
          const sdz = nxt.z - runPts[j].z;
          const sl = Math.hypot(sdx, sdz) || 1;
          if ((sdx / sl) * ux0 + (sdz / sl) * uz0 < 0.985) break;
          if (Math.abs((nxt.y - runPts[j].y) / sl - slope0) > 0.05) break;
          j++;
        }
        const b = runPts[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const sl = Math.hypot(dx, dz);
        if (sl > 0.5 && roadGuard.isSpanClearOfOtherRoads(a.x, a.z, b.x, b.z, road.id, 0.45)) {
          const mx = (a.x + b.x) * 0.5;
          const mz = (a.z + b.z) * 0.5;
          const ym = (a.y + b.y) * 0.5;
          const yaw = Math.atan2(dx, dz);
          const pitch = -Math.atan2(b.y - a.y, sl);
          pushBox(thinBarrierItems, mx, ym + 0.56, mz, 0.075, 0.58, sl + 0.04, yaw, 0xeef3f8, pitch);
          const nPosts = Math.max(1, Math.round(sl / 15.0));
          for (let p = 0; p <= nPosts; p++) {
            const f = p / nPosts;
            pushBox(thinBarrierItems, a.x + dx * f, a.y + (b.y - a.y) * f + 0.45, a.z + dz * f, 0.11, 0.90, 0.11, yaw, 0x2465b5);
          }
        }
        i = j;
      }
    }

    let runPts = [];
    for (let d = 14; d <= totalLen - 14; d += step) {
      if (d % 34 > 26) {
        flushSwRun(runPts);
        runPts = [];
        continue;
      }
      const p = samplePolylinePoint(pts, d);
      if (!p) {
        flushSwRun(runPts);
        runPts = [];
        continue;
      }
      const rx = p.x + p.rx * edgeOff;
      const rz = p.z + p.rz * edgeOff;
      if (
        !isInsideLiubeiPlinth(rx, rz, 8) ||
        mapCtx.isInRiver(rx, rz) ||
        isInLiubeiLandmarkKeepClear(rx, rz) ||
        isNearLiubeiProtectedGate(rx, rz, 4) ||
        !roadGuard.isPointClearOfOtherRoads(rx, rz, road.id, 0.65) ||
        (skipFn && skipFn(rx, rz))
      ) {
        flushSwRun(runPts);
        runPts = [];
        continue;
      }
      const y = sampleRoadY(rx, rz) + 0.15;
      if (runPts.length > 0) {
        const last = runPts[runPts.length - 1];
        if (Math.hypot(rx - last.x, rz - last.z) >= 7.2) {
          flushSwRun(runPts);
          runPts = [];
        }
      }
      runPts.push({ x: rx, y, z: rz });
    }
    flushSwRun(runPts);
  }

  // --- 7.4 双幅大道中心线配对 + 中缝无缝沥青补面 ---
  function pairDualRibbons(roadsA, roadsB, opts = {}) {
    const midLines = [];
    for (const itemA of roadsA) {
      const pA = itemA.road.pts;
      const lenA = polylineLength(pA);
      if (lenA < 25) continue;
      const step = 9.0;
      const midPts = [];
      for (let d = 0; d <= lenA; d += step) {
        const sp = samplePolylinePoint(pA, Math.min(lenA, d));
        if (!sp || !isInsideLiubeiPlinth(sp.x, sp.z, 4)) continue;
        let best = null;
        for (const itemB of roadsB) {
          const pr = projectPointOnPolyline(sp.x, sp.z, itemB.road.pts);
          if (pr.dist < (opts.maxSep || 18.0) && (!best || pr.dist < best.dist)) {
            best = { ...pr, roadB: itemB.road };
          }
        }
        if (!best || best.dist < 4.0) continue;
        midPts.push([(sp.x + best.x) * 0.5, (sp.z + best.z) * 0.5, best.dist, itemA.road.width || 9, best.roadB.width || 9]);
      }

      let curRun = [];
      for (let i = 0; i < midPts.length; i++) {
        const p = midPts[i];
        if (curRun.length > 0) {
          const last = curRun[curRun.length - 1];
          if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 14) {
            if (curRun.length >= 2) {
              curRun.parentName = itemA.road.name || '';
              midLines.push(curRun);
            }
            curRun = [];
          }
        }
        curRun.push(p);
      }
      if (curRun.length >= 2) {
        curRun.parentName = itemA.road.name || '';
        midLines.push(curRun);
      }
    }

    if (opts.fillSeam !== false) {
      for (const run of midLines) {
        for (let i = 0; i + 1 < run.length; i++) {
          const a = run[i];
          const b = run[i + 1];
          const sl = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (sl < 0.2 || sl > 13) continue;
          const sep = (a[2] + b[2]) * 0.5;
          const halfCombined = ((a[3] + a[4]) * 0.25 + (b[3] + b[4]) * 0.25) * 0.5;
          const gapW = Math.max(1.2, sep - halfCombined * 1.35 + 1.5);
          if (gapW > 9.5) continue;
          const fx = (b[0] - a[0]) / sl;
          const fz = (b[1] - a[1]) / sl;
          const rx = -fz;
          const rz = fx;
          const yA = sampleRoadY(a[0], a[1]) - 0.005;
          const yB = sampleRoadY(b[0], b[1]) - 0.005;
          pushStripLocal(asphaltSeamPos, a, b, rx, rz, rx, rz, yA, yB, 0, gapW * 0.5);
        }
      }
    }
    return midLines;
  }

  // === 配对并构建 Zone D 全部主干双幅中分带与护栏 ===

  // 1) 跃进路（Pose 3 核心：中段与南段为 1.85m 立体花岗岩香樟洋紫荆绿化中分带，临近潭中立交/锦绣路/北段渐变为白蓝钢护栏！）
  const yuejinNB = findZoneDRoads((r) => r.name === '跃进路' && r.pts[0][1] > r.pts[r.pts.length - 1][1]);
  const yuejinSB = findZoneDRoads((r) => r.name === '跃进路' && r.pts[0][1] < r.pts[r.pts.length - 1][1]);
  const yuejinMids = pairDualRibbons(yuejinNB, yuejinSB, { maxSep: 16.0 });
  for (const run of yuejinMids) {
    const pts2 = run.map((p) => [p[0], p[1]]);
    // 中段（Z∈[-3405..-2790]，横穿 Pose 3！）与南段（Z∈[-2110..-1615]）：立体花岗岩香樟洋紫荆绿化中分带
    emitLandscapedMedian(pts2, {
      width: 1.82,
      skipFn: (x, z) =>
        !(
          (z >= -3405 && z <= -2790 && !(z >= -2912 && z <= -2875) && !(z >= -3305 && z <= -3262)) ||
          (z >= -2110 && z <= -1615)
        ),
    });
    // 锦绣路以北（Z∈[-3968..-3490]）及路口渐变段：细长白蓝钢质中央护栏 + 黄黑防撞柱
    emitWhiteBlueSteelGuardrail(pts2, {
      skipFn: (x, z) =>
        (z >= -3405 && z <= -2790 && !(z >= -2912 && z <= -2875) && !(z >= -3305 && z <= -3262)) ||
        (z >= -2110 && z <= -1615) ||
        (z >= -2765 && z <= -2175) || // 潭中立交桥下净空
        (z >= -3482 && z <= -3435) || // 锦绣路交叉口净空
        (z >= -2915 && z <= -2872) || // 跃进路东三巷路口净空
        (z >= -3308 && z <= -3258) || // 庆丰路路口净空
        (z >= -3905 && z <= -3800),   // 跃进北立交环岛 r#747 净空
    });
  }
  for (const item of [...yuejinNB, ...yuejinSB]) {
    emitSidewalkRailing(item.road, {
      skipFn: (x, z) => (z >= -2760 && z <= -2180) || (z >= -3040 && z <= -2995),
    });
  }

  // 2) 白沙路（Pose 2 核心：6 车道 + 细长白蓝钢护栏，在保利广场正口 Z≈-2508 与潭中中路/锦绣路口干脆留口！）
  const baishaNB = findZoneDRoads((r) => r.name === '白沙路' && r.pts[0][1] > r.pts[r.pts.length - 1][1]);
  const baishaSB = findZoneDRoads((r) => r.name === '白沙路' && r.pts[0][1] < r.pts[r.pts.length - 1][1]);
  const baishaMids = pairDualRibbons(baishaNB, baishaSB, { maxSep: 16.5 });
  for (const run of baishaMids) {
    emitWhiteBlueSteelGuardrail(run.map((p) => [p[0], p[1]]), {
      skipFn: (x, z) =>
        (z >= -2440 && z <= -2370) || // 潭中中路/壶东桥西十字路口
        (z >= -2526 && z <= -2504) || // 保利商业广场正门行人过街口
        (z >= -3465 && z <= -3422) || // 锦绣路交叉口
        (z >= -3875 && z <= -3825) || // 白沙大桥西引道立交口
        z > -2075,
    });
  }

  // 3) 白沙大桥西引道地面段（r#786 EB <-> r#559 WB, Pose 4 核心！sep=13.6m，中间 1.7m 低矮修剪绿篱+白蓝护栏直指白沙大桥！）
  const baishaBrEB = findZoneDRoads((r, bb) => !r.name && r.coreProfile?.isLiubei && bb.minX >= -195 && bb.maxX <= 70 && bb.minZ >= -3864 && bb.maxZ <= -3836 && r.pts[0][0] < r.pts[r.pts.length - 1][0]);
  const baishaBrWB = findZoneDRoads((r, bb) => !r.name && r.coreProfile?.isLiubei && bb.minX >= -195 && bb.maxX <= 70 && bb.minZ >= -3864 && bb.maxZ <= -3836 && r.pts[0][0] > r.pts[r.pts.length - 1][0]);
  const baishaBrMids = pairDualRibbons(baishaBrEB, baishaBrWB, { maxSep: 17.0 });
  for (const run of baishaBrMids) {
    const pts2 = run.map((p) => [p[0], p[1]]);
    // 中央细长白蓝金属防撞护栏从 X=-178 连续延伸至 X=+28，末端平滑过渡为上桥双黄实线（无遮挡白沙大桥白塔视线！）
    emitWhiteBlueSteelGuardrail(pts2, {
      skipFn: (x, z) => x > 28 || x < -176,
    });
    // X∈[28..58] 上桥衔接双黄实线（贴合桥头实测 yDeckArr 高程，零沉陷！）
    const brYFn = baishaBrEB[0]?.road ? makeRoadDeckYFn(baishaBrEB[0].road, 0.038) : arrowYFn;
    const len = polylineLength(pts2);
    for (let d = 0; d < len - 1; d += 3.5) {
      const p0 = samplePolylinePoint(pts2, d);
      const p1 = samplePolylinePoint(pts2, Math.min(len, d + 3.5));
      if (!p0 || !p1 || p0.x < 26 || p1.x > 62) continue;
      for (const off of [-0.16, 0.16]) {
        pushStripLocal(
          buckets.markingYellow,
          [p0.x, p0.z],
          [p1.x, p1.z],
          p0.rx,
          p0.rz,
          p1.rx,
          p1.rz,
          brYFn(p0.x, p0.z),
          brYFn(p1.x, p1.z),
          off,
          0.11
        );
      }
    }
  }
  for (const item of [...baishaBrEB, ...baishaBrWB]) {
    emitSidewalkRailing(item.road, { skipFn: (x) => x > 42 || x < -174 });
  }

  // 4) 潭中西路（r#1521 WB <-> r#1526 EB, X∈[-3180..-2062], 8 车道主干道：细长白蓝中央护栏 + 磨滩路口绿化岛！）
  const tanzhongWestWB = findZoneDRoads((r) => r.name === '潭中西路' && r.pts[0][0] > r.pts[r.pts.length - 1][0]);
  const tanzhongWestEB = findZoneDRoads((r) => r.name === '潭中西路' && r.pts[0][0] < r.pts[r.pts.length - 1][0]);
  const tanzhongWestMids = pairDualRibbons(tanzhongWestWB, tanzhongWestEB, { maxSep: 19.0 });
  for (const run of tanzhongWestMids) {
    const pts2 = run.map((p) => [p[0], p[1]]);
    emitLandscapedMedian(pts2, {
      width: 1.75,
      trees: false, // 保持 8 车道视野通透，采用低矮常绿修剪灌木中分岛（VR 实景！）
      skipFn: (x) => !((x >= -2360 && x <= -2140) || (x >= -2850 && x <= -2640)),
    });
    emitWhiteBlueSteelGuardrail(pts2, {
      skipFn: (x) =>
        (x >= -2360 && x <= -2140) ||
        (x >= -2850 && x <= -2640) ||
        (x >= -2125 && x <= -2078) ||
        (x >= -2280 && x <= -2238) ||
        (x >= -3010 && x <= -2955) ||
        x > -2075,
    });
  }

  // 5) 北雀路（r#218 NB <-> r#1756 SB, 6 车道商业干道：细长白蓝护栏，严格避开 26 中校门与潭中路口）
  const beiqueNB = findZoneDRoads((r) => r.name === '北雀路' && r.pts[0][1] > r.pts[r.pts.length - 1][1]);
  const beiqueSB = findZoneDRoads((r) => r.name === '北雀路' && r.pts[0][1] < r.pts[r.pts.length - 1][1]);
  const beiqueMids = pairDualRibbons(beiqueNB, beiqueSB, { maxSep: 15.0 });
  for (const run of beiqueMids) {
    emitWhiteBlueSteelGuardrail(run.map((p) => [p[0], p[1]]), {
      skipFn: (x, z) => (z >= -2565 && z <= -2435) || (z >= -3295 && z <= -3245),
    });
  }

  // 6) 三中路（VR 实景 4 车道 + 中央双黄实线 + 柳州三中与柳州图书馆门口「黄色网状禁停网格线」，绝不立中央花坛！）
  const sanzhongNB = findZoneDRoads((r) => r.name === '三中路' && r.pts[0][1] > r.pts[r.pts.length - 1][1]);
  const sanzhongSB = findZoneDRoads((r) => r.name === '三中路' && r.pts[0][1] < r.pts[r.pts.length - 1][1]);
  const sanzhongMids = pairDualRibbons(sanzhongNB, sanzhongSB, { maxSep: 12.0 });
  for (const run of sanzhongMids) {
    const pts2 = run.map((p) => [p[0], p[1]]);
    const len = polylineLength(pts2);
    for (let d = 0; d < len - 1; d += 4.0) {
      const p0 = samplePolylinePoint(pts2, d);
      const p1 = samplePolylinePoint(pts2, Math.min(len, d + 4.0));
      if (!p0 || !p1 || p0.z > -1105) continue;
      for (const off of [-0.14, 0.14]) {
        pushStripLocal(
          buckets.markingYellow,
          [p0.x, p0.z],
          [p1.x, p1.z],
          p0.rx,
          p0.rz,
          p1.rx,
          p1.rz,
          sampleRoadY(p0.x, p0.z) + 0.032,
          sampleRoadY(p1.x, p1.z) + 0.032,
          off,
          0.105
        );
      }
    }
  }

  // 在柳州三中校门口 (-152, -1778) 与柳州图书馆大门口 (-152, -1617) 绘制经典「黄色网格禁停线」
  function emitYellowKeepClearBox(cx, cz, fx, fz, halfW, halfL, yFn) {
    const rx = -fz;
    const rz = fx;
    pushOrientedRect(buckets.markingYellow, cx - rx * halfW, cz - rz * halfW, fx, fz, rx, rz, 0.11, halfL, yFn);
    pushOrientedRect(buckets.markingYellow, cx + rx * halfW, cz + rz * halfW, fx, fz, rx, rz, 0.11, halfL, yFn);
    pushOrientedRect(buckets.markingYellow, cx - fx * halfL, cz - fz * halfL, rx, rz, -fx, -fz, 0.11, halfW, yFn);
    pushOrientedRect(buckets.markingYellow, cx + fx * halfL, cz + fz * halfL, rx, rz, -fx, -fz, 0.11, halfW, yFn);
    const sx = (fx + rx) * 0.7071;
    const sz = (fz + rz) * 0.7071;
    const srx = -sz;
    const srz = sx;
    const diagL = Math.min(halfW, halfL) * 1.15;
    for (const shift of [-halfL * 0.45, 0, halfL * 0.45]) {
      const px = cx + fx * shift;
      const pz = cz + fz * shift;
      pushOrientedRect(buckets.markingYellow, px, pz, sx, sz, srx, srz, 0.09, diagL, yFn);
      pushOrientedRect(buckets.markingYellow, px, pz, srx, srz, -sx, -sz, 0.09, diagL, yFn);
    }
  }
  for (const gatePt of [[-151.5, -1778.5], [-152.0, -1617.0]]) {
    let best = null;
    for (const item of sanzhongNB) {
      const pr = projectPointOnPolyline(gatePt[0], gatePt[1], item.road.pts);
      if (!best || pr.dist < best.dist) best = { ...pr, road: item.road };
    }
    if (best && best.dist < 22) {
      emitYellowKeepClearBox(best.x - 3.6, best.z, best.fx, best.fz, 5.8, 7.0, makeRoadDeckYFn(best.road, 0.036));
    }
  }

  // 7) 锦绣路西 & 庆丰路 & 八一路双幅配对与细长白蓝护栏
  const jinxiuEB = findZoneDRoads((r) => r.name === '锦绣路' && r.coreProfile?.oneWay && r.pts[0][0] < r.pts[r.pts.length - 1][0]);
  const jinxiuWB = findZoneDRoads((r) => r.name === '锦绣路' && r.coreProfile?.oneWay && r.pts[0][0] > r.pts[r.pts.length - 1][0]);
  for (const run of pairDualRibbons(jinxiuEB, jinxiuWB, { maxSep: 10.0 })) {
    emitWhiteBlueSteelGuardrail(run.map((p) => [p[0], p[1]]), {
      skipFn: (x) => x > -365 || x < -625,
    });
  }
  const bayiluNB = findZoneDRoads((r) => r.name === '八一路' && r.pts[0][1] > r.pts[r.pts.length - 1][1]);
  const bayiluSB = findZoneDRoads((r) => r.name === '八一路' && r.pts[0][1] < r.pts[r.pts.length - 1][1]);
  for (const run of pairDualRibbons(bayiluNB, bayiluSB, { maxSep: 15.0 })) {
    emitWhiteBlueSteelGuardrail(run.map((p) => [p[0], p[1]]), {
      skipFn: (x, z) => z < -1540 || z > -1120,
    });
  }

  // --- 7.5 精准多车道地面转向箭头（严格投影插值 road.frames.yDeckArr，杜绝局部路面抬升处箭头沉陷！） ---
  function makeRoadDeckYFn(road, lift = 0.036) {
    const pts = road.pts;
    const yArr = road.frames && road.frames.yDeckArr;
    if (!yArr || yArr.length !== pts.length) {
      return (x, z) => sampleRoadY(x, z) + lift;
    }
    return (px, pz) => {
      let bestD2 = Infinity;
      let bestY = NaN;
      for (let j = 0; j + 1 < pts.length; j++) {
        const ax = pts[j][0];
        const az = pts[j][1];
        const dx = pts[j + 1][0] - ax;
        const dz = pts[j + 1][1] - az;
        const l2 = dx * dx + dz * dz;
        if (l2 < 1e-6) continue;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
        const qx = ax + dx * t;
        const qz = az + dz * t;
        const d2 = (px - qx) * (px - qx) + (pz - qz) * (pz - qz);
        if (d2 < bestD2) {
          bestD2 = d2;
          bestY = yArr[j] + (yArr[j + 1] - yArr[j]) * t;
        }
      }
      const rawY = sampleRoadY(px, pz);
      return (Number.isFinite(bestY) ? Math.max(bestY, rawY) : rawY) + lift;
    };
  }

  function emitMultiLaneArrowsOnRoad(road, distList, laneKinds, scale = 0.92) {
    const totalLen = polylineLength(road.pts);
    const hw = (road.width || 9.5) * 0.5;
    const bias = road.coreProfile?.laneBiasOuter || 0;
    const lanes = laneKinds.length;
    const usableW = Math.max(4.4, hw * 2 - 0.68);
    const startOff = -usableW * 0.5 + bias;
    const laneW = usableW / lanes;
    const deckYFn = makeRoadDeckYFn(road, 0.038);

    for (const d of distList) {
      const dd = d >= 0 ? d : totalLen + d;
      if (dd < 12 || dd > totalLen - 12) continue;
      const p = samplePolylinePoint(road.pts, dd);
      if (!p || !isInsideLiubeiPlinth(p.x, p.z, 10) || mapCtx.isInRiver(p.x, p.z)) continue;
      const pPrev = samplePolylinePoint(road.pts, Math.max(0, dd - 3.0));
      const pNext = samplePolylinePoint(road.pts, Math.min(totalLen, dd + 3.0));
      if (pPrev && pNext && pPrev.fx * pNext.fx + pPrev.fz * pNext.fz < 0.94) continue;
      for (let k = 0; k < lanes; k++) {
        const off = startOff + (k + 0.5) * laneW;
        const ax = p.x + p.rx * off;
        const az = p.z + p.rz * off;
        const kind = laneKinds[k];
        if (
          markingCtx &&
          !markingCtx.tryPlaceArrow({
            x: ax,
            z: az,
            fx: p.fx,
            fz: p.fz,
            rx: p.rx,
            rz: p.rz,
            roadId: road.id,
            kind: 'arrow',
            halfLen: 2.4 * scale,
            halfW: (kind === 'S' ? 0.65 : 1.05) * scale,
            otherMargin: 1.05,
            flankMargin: 0.55,
            cwMargin: 0.65,
            requireOnAsphalt: true,
            laneW,
            latOff: off,
            source: 'liubei_manual',
          })
        ) {
          continue;
        }
        pushDirectionalArrow(buckets.markingWhite, ax, az, p.fx, p.fz, p.rx, p.rz, kind, deckYFn, scale);
      }
    }
  }

  for (const item of [...yuejinNB, ...yuejinSB]) {
    const len = polylineLength(item.road.pts);
    if (len < 150) continue;
    const ds = [];
    for (let d = 55; d < len - 45; d += 125) ds.push(d);
    emitMultiLaneArrowsOnRoad(item.road, ds, ['L', 'S', 'SR'], 0.92);
  }
  for (const item of [...baishaNB, ...baishaSB]) {
    const len = polylineLength(item.road.pts);
    if (len < 150) continue;
    const ds = [];
    for (let d = 48; d < len - 45; d += 135) ds.push(d);
    emitMultiLaneArrowsOnRoad(item.road, ds, ['SL', 'S', 'SR'], 0.90);
  }
  // 白沙大桥西引道 Pose 4 视角：醒目 3 车道直行箭头直指白沙大桥白色倒 U 主塔！
  for (const item of [...baishaBrEB, ...baishaBrWB]) {
    emitMultiLaneArrowsOnRoad(item.road, [42, 96, 155, -34], ['S', 'S', 'S'], 0.96);
  }
  for (const item of [...tanzhongWestWB, ...tanzhongWestEB]) {
    const len = polylineLength(item.road.pts);
    const ds = [];
    for (let d = 65; d < Math.min(len - 45, 1150); d += 155) ds.push(d);
    emitMultiLaneArrowsOnRoad(item.road, ds, ['L', 'S', 'S', 'SR'], 0.92);
  }
  for (const item of [...beiqueNB, ...beiqueSB]) {
    const len = polylineLength(item.road.pts);
    if (len < 150) continue;
    const ds = [];
    for (let d = 60; d < len - 55; d += 180) ds.push(d);
    emitMultiLaneArrowsOnRoad(item.road, ds, ['SL', 'S', 'SR'], 0.88);
  }
  for (const item of [...sanzhongNB, ...sanzhongSB]) {
    const len = polylineLength(item.road.pts);
    if (len < 200) continue;
    emitMultiLaneArrowsOnRoad(item.road, [85, 240, 420, 620, 820], ['SL', 'SR'], 0.86);
  }

  // --- 7.6 港湾式黄色公交标线 + 现代钢玻候车亭（跃进路、白沙路保利北、北雀路） ---
  function placeBusShelterOnRoad(roadsList, targetX, targetZ, lengthM = 12.5) {
    let best = null;
    for (const item of roadsList) {
      const pr = projectPointOnPolyline(targetX, targetZ, item.road.pts);
      if (!best || pr.dist < best.dist) best = { ...pr, road: item.road };
    }
    if (!best || best.dist > 36) return;
    const rx = -best.fz;
    const rz = best.fx;
    const hw = (best.road.width || 9.5) * 0.5;
    const cx = best.x + rx * (hw + 2.15);
    const cz = best.z + rz * (hw + 2.15);
    if (!isInsideLiubeiPlinth(cx, cz, 12) || isInLiubeiLandmarkKeepClear(cx, cz) || isNearLiubeiProtectedGate(cx, cz, 6)) return;
    if (!roadGuard.isShelterFootprintClear(cx, cz, best.fx, best.fz, rx, rz, lengthM, 1.85, 0.5)) return;

    const y = sampleRoadY(cx, cz) + 0.14;
    const yaw = Math.atan2(best.fx, best.fz);
    const depth = 1.75;
    const h = 2.78;

    // 路边黄色港湾标线
    const laneEdgeX = cx - rx * (depth * 0.5 + 1.05);
    const laneEdgeZ = cz - rz * (depth * 0.5 + 1.05);
    pushOrientedRect(buckets.markingYellow, laneEdgeX, laneEdgeZ, best.fx, best.fz, rx, rz, 0.14, lengthM * 0.62, arrowYFn);
    for (const endSign of [-1, 1]) {
      const ex = laneEdgeX + best.fx * (lengthM * 0.62) * endSign;
      const ez = laneEdgeZ + best.fz * (lengthM * 0.62) * endSign;
      pushOrientedRect(buckets.markingYellow, ex + rx * 0.65, ez + rz * 0.65, rx, rz, -best.fx, -best.fz, 0.13, 0.72, arrowYFn);
    }

    // 站亭竖向立柱 + 背板（obstacle=true）
    const colCount = 4;
    for (let i = 0; i < colCount; i++) {
      const t = i / (colCount - 1) - 0.5;
      const px = cx + best.fx * (t * (lengthM - 0.8)) + rx * (depth * 0.38);
      const pz = cz + best.fz * (t * (lengthM - 0.8)) + rz * (depth * 0.38);
      pushBox(thinBarrierItems, px, y + h * 0.5, pz, 0.14, h, 0.14, yaw, 0xd9e1ea);
    }
    pushBox(solidObstacleItems, cx + rx * (depth * 0.42), y + 1.32, cz + rz * (depth * 0.42), 0.16, 1.48, lengthM * 0.58, yaw, 0xe8f1fa);
    // 顶部金属遮阳棚（obstacle=false）+ 暖白灯带
    pushBox(overheadVisualItems, cx, y + h + 0.08, cz, depth + 0.35, 0.16, lengthM + 0.6, yaw, 0xf2f6fa);
    pushBox(overheadVisualItems, cx - rx * (depth * 0.52), y + h + 0.10, cz - rz * (depth * 0.52), 0.14, 0.24, lengthM + 0.62, yaw, 0x1664c0);
    pushBox(lampGlowItems, cx, y + h - 0.02, cz, 0.22, 0.04, lengthM * 0.84, yaw, 0xfff4d6);
  }

  placeBusShelterOnRoad(yuejinNB, -672, -3015, 13.0);
  placeBusShelterOnRoad(yuejinSB, -685, -3015, 13.0);
  placeBusShelterOnRoad(baishaNB, -238, -2675, 12.5);
  placeBusShelterOnRoad(beiqueNB, -1235, -3050, 12.0);
  placeBusShelterOnRoad(beiqueSB, -1245, -3050, 12.0);

  // --- 7.7 现代流线双臂/单臂银灰 LED 路灯（0 动态光源） ---
  function addModernBoulevardLamp(x, z, yaw, isDouble = true) {
    if (!isInsideLiubeiPlinth(x, z, 8) || mapCtx.isInRiver(x, z) || isInLiubeiLandmarkKeepClear(x, z)) return;
    const y = sampleRoadY(x, z) + 0.12;
    const poleColor = 0xcfd7e2;
    const accentColor = 0x354456;
    const totalH = 8.4;

    pushCyl(thinBarrierItems, x, y + 1.85, z, 0.088, 0.15, 3.7, 4, poleColor, true);
    pushCyl(overheadVisualItems, x, y + 3.7 + (totalH - 3.7) * 0.5, z, 0.065, 0.088, totalH - 3.7, 4, poleColor, true);

    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const armLen = 1.92;
    if (isDouble) {
      pushBox(overheadVisualItems, x, y + totalH + 0.02, z, armLen * 2.0 + 0.55, 0.09, 0.16, yaw, poleColor);
    } else {
      pushBox(overheadVisualItems, x - rx * (armLen * 0.5 + 0.15), y + totalH + 0.02, z - rz * (armLen * 0.5 + 0.15), armLen + 0.35, 0.09, 0.16, yaw, poleColor);
    }
    const sides = isDouble ? [-1, 1] : [-1];
    for (const side of sides) {
      const headX = x + rx * side * armLen;
      const headZ = z + rz * side * armLen;
      pushGlowQuad(lampGlowItems, headX, y + totalH - 0.03, headZ, 0.58, 0.20, yaw, 0xfff5dc);
    }
  }

  function populateLampsOnRoads(roadsList, spacing = 36, offsetExtra = 0.85, isDouble = true, skipFn = null) {
    for (const item of roadsList) {
      const len = polylineLength(item.road.pts);
      if (len < 40) continue;
      const hw = (item.road.width || 9.5) * 0.5;
      for (let d = 18; d <= len - 16; d += spacing) {
        const p = samplePolylinePoint(item.road.pts, d);
        if (!p) continue;
        const lx = p.x + p.rx * (hw + offsetExtra);
        const lz = p.z + p.rz * (hw + offsetExtra);
        if (!isInsideLiubeiPlinth(lx, lz, 10) || isNearLiubeiProtectedGate(lx, lz, 4)) continue;
        if (skipFn && skipFn(lx, lz)) continue;
        if (!roadGuard.isPointClearOfAllRoads(lx, lz, 0.65)) continue;
        addModernBoulevardLamp(lx, lz, Math.atan2(p.fx, p.fz), isDouble);
      }
    }
  }

  populateLampsOnRoads([...yuejinNB, ...yuejinSB], 68, 0.9, true, (x, z) => z >= -2740 && z <= -2190);
  populateLampsOnRoads([...baishaNB, ...baishaSB], 68, 0.85, true, (x, z) => z >= -2520 && z <= -2445);
  populateLampsOnRoads([...baishaBrEB, ...baishaBrWB], 62, 0.9, false);
  populateLampsOnRoads([...tanzhongWestWB, ...tanzhongWestEB], 74, 0.9, true);
  populateLampsOnRoads([...beiqueNB, ...beiqueSB], 76, 0.85, false);

  // --- 7.8 9 座真实柳北目的地交通蓝双桁架龙门指路牌（1-DC Canvas 2D 图集，彻底消灭错位龙门！） ---
  const groundGantryRows = [
    {
      // 0: Pose 3 核心（跃进路北行，替代 4km 错位的「风情港 / 窑埠古镇」！）
      panels: [
        { title: '北雀路 / 雀儿山公园', sub: 'Beique Rd · Queershan Park', arrow: '←' },
        { title: '跃进路 / 白沙大桥', sub: 'Yuejin Rd · Baisha Bridge', arrow: '↑' },
        { title: '锦绣路 / 保利大江郡', sub: 'Jinxiu Rd · Poly Dajiangjun', arrow: '→' },
      ],
    },
    {
      // 1: 跃进路南行
      panels: [
        { title: '保利广场 / 壶东大桥', sub: 'Poly Plaza · Hudong Bridge', arrow: '←' },
        { title: '跃进路 / 潭中立交 / 广场路', sub: 'Yuejin Rd · Tanzhong Int.', arrow: '↑' },
        { title: '壶西大桥 / 潭中西路', sub: 'Huxi Bridge · Tanzhong W. Rd', arrow: '→' },
      ],
    },
    {
      // 2: Pose 4 核心（白沙大桥西引道东行，正对白沙大桥倒 U 白塔！）
      panels: [
        { title: '滨江北路 / 科创大厦', sub: 'Binjiang N. Rd · Kechuang', arrow: '←' },
        { title: '白沙大桥 / 河东新区', sub: 'Baisha Bridge · Hedong Dist.', arrow: '↑' },
        { title: '白沙路 / 保利广场', sub: 'Baisha Rd · Poly Plaza', arrow: '→' },
      ],
    },
    {
      // 3: Pose 2 周边（白沙路北行过保利广场）
      panels: [
        { title: '锦绣路 / 跃进路', sub: 'Jinxiu Rd · Yuejin Rd', arrow: '←' },
        { title: '白沙路 / 白沙大桥', sub: 'Baisha Rd · Baisha Bridge', arrow: '↑' },
        { title: '保利广场 / 壶东大桥', sub: 'Poly Plaza · Hudong Bridge', arrow: '→' },
      ],
    },
    {
      // 4: 潭中西路东行（近壶西大桥西）
      panels: [
        { title: '磨滩路 / 中国铁建', sub: 'Motan Rd · CRCC Int’l City', arrow: '←' },
        { title: '壶西大桥 / 潭中中路', sub: 'Huxi Bridge · Tanzhong Mid Rd', arrow: '↑' },
        { title: '西堤路 / 广雅大桥', sub: 'Xidi Rd · Guangya Bridge', arrow: '→' },
      ],
    },
    {
      // 5: 北雀路北行
      panels: [
        { title: '雀儿山公园 / 胜利路', sub: 'Queershan Park · Shengli Rd', arrow: '←' },
        { title: '北雀路 / 柳北片区', sub: 'Beique Rd · Liubei Dist.', arrow: '↑' },
        { title: '锦绣路 / 白沙大桥', sub: 'Jinxiu Rd · Baisha Bridge', arrow: '→' },
      ],
    },
    {
      // 6: 三中路（柳州三中 / 柳州图书馆门前）
      panels: [
        { title: '柳州图书馆 / 雅儒路', sub: 'Liuzhou Library · Yaru Rd', arrow: '←' },
        { title: '三中路 / 柳州三中', sub: 'Sanzhong Rd · No.3 High Sch.', arrow: '↑' },
        { title: '壶东大桥 / 保利广场', sub: 'Hudong Bridge · Poly Plaza', arrow: '→' },
      ],
    },
    {
      // 7: 跃进路北段（锦绣路以北）
      panels: [
        { title: '北雀路 / 雀儿山公园', sub: 'Beique Rd · Queershan Park', arrow: '←' },
        { title: '白沙大桥 / 跃进北立交', sub: 'Baisha Br. · Yuejin N. Int.', arrow: '↑' },
        { title: '白沙路 / 滨江东路', sub: 'Baisha Rd · Binjiang E. Rd', arrow: '→' },
      ],
    },
  ];

  const { tex: gantryTex, rows: gantryRowsCount } = createLiubeiGantryAtlasTexture(groundGantryRows);

  function addGroundDoubleTrussGantry(cx, cz, yaw, spanW, rowIdx) {
    if (!isInsideLiubeiPlinth(cx, cz, 12)) return;
    const resolved = roadGuard.resolveDoubleTrussGantry(cx, cz, yaw, spanW, 0.75);
    if (!resolved) return;
    cx = resolved.cx;
    cz = resolved.cz;
    spanW = resolved.spanW;
    const y = sampleRoadY(cx, cz);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const halfSpan = spanW * 0.5;
    const clearH = 6.2;
    const trussH = 0.72;

    for (const side of [-1, 1]) {
      const px = cx + rx * side * halfSpan;
      const pz = cz + rz * side * halfSpan;
      const py = sampleRoadY(px, pz);
      pushCyl(solidObstacleItems, px, py + (clearH + trussH) * 0.5, pz, 0.24, 0.28, clearH + trussH, 8, 0xd4dce6);
      pushBox(solidObstacleItems, px, py + 0.35, pz, 0.74, 0.70, 0.74, yaw, 0x8f9aa8);
    }

    const beamY = y + clearH + trussH * 0.5;
    pushBox(overheadVisualItems, cx, beamY + trussH * 0.38, cz, spanW + 0.5, 0.14, 0.24, yaw, 0xdce4ee);
    pushBox(overheadVisualItems, cx, beamY - trussH * 0.38, cz, spanW + 0.5, 0.14, 0.24, yaw, 0xdce4ee);
    const braceCount = Math.max(6, Math.round(spanW / 2.4));
    for (let i = 0; i <= braceCount; i++) {
      const u = -halfSpan + (i / braceCount) * spanW;
      pushBox(overheadVisualItems, cx + rx * u, beamY, cz + rz * u, 0.09, trussH, 0.14, yaw, 0xc0cbd8);
    }

    const boardW = Math.min(spanW - 2.2, 11.8);
    const boardH = 2.45;
    const boardY = y + clearH + 0.35;
    pushBox(overheadVisualItems, cx, boardY, cz, boardW + 0.18, boardH + 0.16, 0.22, yaw, 0x0b488d);
    appendGantrySignQuad(gantrySignPos, gantrySignUv, cx, boardY, cz, yaw, boardW, boardH, rowIdx, gantryRowsCount, 0.13);
  }

  function placeGantryOnPairedRoad(roadsList, targetX, targetZ, spanW, rowIdx, offsetToCenter = 0) {
    let best = null;
    for (const item of roadsList) {
      const pr = projectPointOnPolyline(targetX, targetZ, item.road.pts);
      if (!best || pr.dist < best.dist) best = pr;
    }
    if (!best || best.dist > 55) return;
    const rx = -best.fz;
    const rz = best.fx;
    const cx = best.x + rx * offsetToCenter;
    const cz = best.z + rz * offsetToCenter;
    addGroundDoubleTrussGantry(cx, cz, Math.atan2(best.fx, best.fz), spanW, rowIdx);
  }

  // 1) Pose 3 核心龙门（跃进路 Z≈-3048，距 Pose 3 (-677,-2960) 正前方 88m，视野完美居中！）
  placeGantryOnPairedRoad(yuejinNB, -672, -3048, 22.8, 0, -5.8);
  // 2) 跃进路南行龙门（Z≈-2830）
  placeGantryOnPairedRoad(yuejinSB, -692, -2830, 22.8, 1, -5.8);
  // 3) 跃进路北段龙门（Z≈-3640）
  placeGantryOnPairedRoad(yuejinNB, -626, -3640, 22.4, 7, -5.3);
  // 4) Pose 4 核心龙门（白沙大桥西引道 X≈-42，距 Pose 4 (-120,-3844) 正前方 78m，优雅框住白色倒 U 白沙大桥主塔！）
  placeGantryOnPairedRoad(baishaBrEB, -42, -3843, 25.8, 2, -6.8);
  // 5) 白沙路北行过保利广场龙门（Z≈-2625）
  placeGantryOnPairedRoad(baishaNB, -230, -2625, 21.6, 3, -5.0);
  // 6) 白沙路北段龙门（Z≈-3210）
  placeGantryOnPairedRoad(baishaNB, -305, -3210, 21.6, 3, -5.0);
  // 7) 潭中西路东行龙门（X≈-2390）
  placeGantryOnPairedRoad(tanzhongWestEB, -2390, -2476, 25.0, 4, -5.8);
  // 8) 北雀路龙门（Z≈-2940）
  placeGantryOnPairedRoad(beiqueNB, -1220, -2940, 19.6, 5, -3.6);
  // 9) 三中路（柳州图书馆南侧 Z≈-1540，绝不挡图书馆东正面！）
  placeGantryOnPairedRoad(sanzhongNB, -155, -1540, 17.8, 6, -3.8);

  // --- 7.9 装配全部合批网格并导出 extraObstacles ---
  const extraObstacles = [];

  if (asphaltSeamPos.length > 0) {
    const seamGeo = new THREE.BufferGeometry();
    seamGeo.setAttribute('position', new THREE.Float32BufferAttribute(asphaltSeamPos, 3));
    seamGeo.computeVertexNormals();
    const posArr = seamGeo.attributes.position.array;
    const uvArr = new Float32Array((posArr.length / 3) * 2);
    for (let i = 0; i < posArr.length / 3; i++) {
      uvArr[i * 2] = posArr[i * 3] * 0.25;
      uvArr[i * 2 + 1] = posArr[i * 3 + 2] * 0.25;
    }
    seamGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    const seamMesh = new THREE.Mesh(seamGeo, materialLib.get('roadAsphalt'));
    seamMesh.name = 'LiubeiDualRibbonAsphaltSeam';
    seamMesh.receiveShadow = true;
    seamMesh.userData = { obstacle: false, walkable: true };
    upgradeGroup.add(seamMesh);
  }

  const solidMesh = buildMergedMesh(
    solidObstacleItems,
    'LiubeiSolidObstacles',
    { roughness: 0.72, metalness: 0.14 },
    { castShadow: true, receiveShadow: true, obstacle: true, walkable: false, extraObstacle: true }
  );
  if (solidMesh) {
    upgradeGroup.add(solidMesh);
    extraObstacles.push(solidMesh);
  }

  const thinMesh = buildMergedMesh(
    thinBarrierItems,
    'LiubeiThinBarriers',
    { roughness: 0.42, metalness: 0.45 },
    { castShadow: false, receiveShadow: true, obstacle: true, isThinBarrier: true, walkable: false, extraObstacle: true }
  );
  if (thinMesh) {
    thinMesh.userData.cullDetail = true;
    upgradeGroup.add(thinMesh);
    extraObstacles.push(thinMesh);
  }

  const overheadMesh = buildMergedMesh(
    overheadVisualItems,
    'LiubeiOverheadVisual',
    { roughness: 0.45, metalness: 0.42 },
    { castShadow: false, receiveShadow: true, obstacle: false, walkable: false }
  );
  if (overheadMesh) upgradeGroup.add(overheadMesh);

  const foliageMesh = buildMergedMesh(
    foliageItems,
    'LiubeiFoliage',
    { roughness: 0.85, metalness: 0.02 },
    { castShadow: false, receiveShadow: true, obstacle: false, walkable: false }
  );
  if (foliageMesh) {
    foliageMesh.userData.cullDetail = true;
    upgradeGroup.add(foliageMesh);
  }

  const lampGlowMesh = buildMergedMesh(
    lampGlowItems,
    'LiubeiLampGlow',
    { isBasic: true, toneMapped: false, side: THREE.DoubleSide },
    { castShadow: false, receiveShadow: false, obstacle: false, walkable: false }
  );
  if (lampGlowMesh) upgradeGroup.add(lampGlowMesh);

  if (walkableCapPos.length > 0) {
    const capGeo = new THREE.BufferGeometry();
    capGeo.setAttribute('position', new THREE.Float32BufferAttribute(walkableCapPos, 3));
    capGeo.computeVertexNormals();
    const capMesh = new THREE.Mesh(capGeo, new THREE.MeshBasicMaterial({ visible: false }));
    capMesh.name = 'RaisedSidewalks3D_LiubeiWalkableCaps';
    capMesh.userData = { obstacle: false, walkable: true };
    upgradeGroup.add(capMesh);
  }

  if (gantrySignPos.length > 0) {
    const signGeo = new THREE.BufferGeometry();
    signGeo.setAttribute('position', new THREE.Float32BufferAttribute(gantrySignPos, 3));
    signGeo.setAttribute('uv', new THREE.Float32BufferAttribute(gantrySignUv, 2));
    signGeo.computeVertexNormals();
    const signMat = new THREE.MeshStandardMaterial({
      map: gantryTex,
      roughness: 0.36,
      metalness: 0.12,
      emissive: new THREE.Color(0x0c3468),
      emissiveIntensity: 0.16,
    });
    const signMesh = new THREE.Mesh(signGeo, signMat);
    signMesh.name = 'LiubeiGantrySigns';
    signMesh.castShadow = false;
    signMesh.receiveShadow = true;
    signMesh.userData = { obstacle: false, walkable: false };
    upgradeGroup.add(signMesh);
  }

  const treeGroves = mountRealisticTreeGroves(upgradeGroup, realisticTrees, {
    prefix: 'LiubeiBoulevardTrees',
    materialLib,
  });
  for (const m of treeGroves.extraObstacles) extraObstacles.push(m);

  const zoneBox = new THREE.Box3();
  upgradeGroup.traverse((obj) => {
    if ((obj.isMesh || obj.isInstancedMesh) && obj.geometry) {
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      if (obj.geometry.boundingBox && !obj.geometry.boundingBox.isEmpty()) {
        zoneBox.union(obj.geometry.boundingBox);
      }
    }
  });
  if (!zoneBox.isEmpty()) {
    upgradeGroup.userData.zoneCullBounds = {
      minX: Math.floor(zoneBox.min.x),
      maxX: Math.ceil(zoneBox.max.x),
      minZ: Math.floor(zoneBox.min.z),
      maxZ: Math.ceil(zoneBox.max.z),
    };
  }

  return { group: upgradeGroup, extraObstacles };
}

/* ============================================================================
 * 8. Zone D 专属高架增强钩子（挂载于 ViaductAndCreekBridgeLayer.js）
 *    覆盖：1) 潭中中路高架 / 潭中立交桥 3 层环岛 / 壶西·壶东大桥引道（X∈[-1375..-10], Z∈[-2745..-2175]）
 *         2) 白沙大桥西高架 / 跃进北立交环岛 r#747 与匝道（X∈[-675..-175], Z∈[-3980..-3585]）
 * ============================================================================ */

export function isLiubeiEnhancedViaduct(midX, midZ) {
  if (midX >= -1375 && midX <= -10 && midZ >= -2745 && midZ <= -2175) return true;
  if (midX >= -675 && midX <= -175 && midZ >= -3980 && midZ <= -3585) return true;
  return false;
}

function isTanzhongCorridorViaduct(midX, midZ) {
  return midX >= -1375 && midX <= -10 && midZ >= -2745 && midZ <= -2175;
}

/**
 * 逐顶点局部多段贴坡高架标线 + 2 段分裂防沉陷箭头 + 匝道汇流三角斜纹导流岛（直接合批写入 ViaductMarkingsWhite / Yellow，0 新增 Draw Call！）
 */
export function emitLiubeiViaductMarkings({ viaductRecords, markWhitePos, markYellowPos }) {
  if (!viaductRecords || viaductRecords.length === 0) return;

  for (const rec of viaductRecords) {
    const { v, wallOk } = rec;
    const pts = v.pts;
    const segCount = pts.length - 1;
    if (segCount < 1) continue;
    const halfW = v.width * 0.5;
    const lanes = halfW >= 5.0 ? 3 : 2;
    const usableW = Math.max(4.0, v.width - 0.64);
    const laneW = usableW / lanes;

    function sampleViaductDeckY(px, pz, centerIdx) {
      const j0 = Math.max(0, centerIdx - 4);
      const j1 = Math.min(segCount - 1, centerIdx + 4);
      let bestD2 = Infinity;
      let bestY = v.yArr[centerIdx];
      for (let j = j0; j <= j1; j++) {
        const ax = pts[j][0];
        const az = pts[j][1];
        const dx = pts[j + 1][0] - ax;
        const dz = pts[j + 1][1] - az;
        const l2 = dx * dx + dz * dz;
        if (l2 < 1e-6) continue;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
        const qx = ax + dx * t;
        const qz = az + dz * t;
        const d2 = (px - qx) * (px - qx) + (pz - qz) * (pz - qz);
        if (d2 < bestD2) {
          bestD2 = d2;
          bestY = v.yArr[j] + (v.yArr[j + 1] - v.yArr[j]) * t;
        }
      }
      return bestY + 0.040;
    }

    function pushViaductSlopedArrow(cx, cz, fx, fz, rx, rz, kind, centerIdx, scale = 0.92) {
      const yFn = (px, pz) => sampleViaductDeckY(px, pz, centerIdx);
      const s = scale;
      const pt = (u, w) => [cx + rx * u * s + fx * w * s, cz + rz * u * s + fz * w * s];
      if (kind === 'S' || kind === 'SR') {
        pushOrientedRect(markWhitePos, cx - fx * 1.195 * s, cz - fz * 1.195 * s, fx, fz, rx, rz, 0.145 * s, 0.78 * s, yFn);
        pushOrientedRect(markWhitePos, cx + fx * 0.355 * s, cz + fz * 0.355 * s, fx, fz, rx, rz, 0.145 * s, 0.78 * s, yFn);
        const [t0x, t0z] = pt(0, 2.20);
        const [t1x, t1z] = pt(-0.58, 0.94);
        const [t2x, t2z] = pt(0.58, 0.94);
        pushOrientedTri(markWhitePos, t0x, t0z, t1x, t1z, t2x, t2z, yFn);
      }
      if (kind === 'SR') {
        const [ax, az] = pt(0.36, 0.48);
        pushOrientedRect(markWhitePos, ax, az, rx, rz, -fx, -fz, 0.13 * s, 0.42 * s, yFn);
        const [r0x, r0z] = pt(1.08, 0.48);
        const [r1x, r1z] = pt(0.54, 0.0);
        const [r2x, r2z] = pt(0.54, 0.96);
        pushOrientedTri(markWhitePos, r0x, r0z, r1x, r1z, r2x, r2z, yFn);
      }
    }

    let arrowAccum = 24;
    let goreAccum = 0;

    for (let i = 0; i < segCount; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const segLen = v.cumLen[i + 1] - v.cumLen[i];
      if (segLen < 0.15) continue;
      const midX = (a[0] + b[0]) * 0.5;
      const midZ = (a[1] + b[1]) * 0.5;
      if (!isLiubeiEnhancedViaduct(midX, midZ)) continue;

      const rx0 = v.nxArr[i];
      const rz0 = v.nzArr[i];
      const rx1 = v.nxArr[i + 1];
      const rz1 = v.nzArr[i + 1];
      const ya = v.yArr[i] + 0.030;
      const yb = v.yArr[i + 1] + 0.030;

      // 1) 左右连续白实边线（护栏内侧 0.24m）
      for (const side of [-1, 1]) {
        if (wallOk[String(side)][i] === 1) {
          pushStripLocal(markWhitePos, a, b, rx0, rz0, rx1, rz1, ya, yb, side * (halfW - 0.24), 0.095);
        }
      }

      // 2) 单向多车道白色虚线
      const phase = v.cumLen[i] % 9.2;
      if (phase < 3.9) {
        for (let k = 1; k < lanes; k++) {
          const off = -usableW * 0.5 + k * laneW;
          pushStripLocal(markWhitePos, a, b, rx0, rz0, rx1, rz1, ya, yb, off, 0.105);
        }
      }

      // 3) 同层齐平双幅中线（side=-1 无护栏时）：绘连续双黄实线（1:1 对标 VR 潭中中路高架中线！）；
      //    外侧护栏开口过渡区（side=+1 护栏起止 14m 内）：绘规范白黄三角导流斜纹
      if (isTanzhongCorridorViaduct(midX, midZ)) {
        if (wallOk['-1'][i] === 0 && wallOk['1'][i] === 1) {
          pushStripLocal(markYellowPos, a, b, rx0, rz0, rx1, rz1, ya + 0.002, yb + 0.002, -(halfW - 0.16), 0.105);
        } else if (wallOk['1'][i] === 0 && wallOk['-1'][i] === 1) {
          // 仅在真正匝道分合流口（距护栏端点 14m 内）绘制精炼白色斜纹导流带，绝不侵入混凝土端墙
          let nearWallTransition = false;
          for (let dIdx = -5; dIdx <= 5; dIdx++) {
            const ni = i + dIdx;
            if (ni >= 0 && ni < segCount && wallOk['1'][ni] === 1) {
              nearWallTransition = true;
              break;
            }
          }
          if (nearWallTransition) {
            goreAccum += segLen;
            if (goreAccum >= 2.6) {
              goreAccum %= 2.6;
              const fx = (b[0] - a[0]) / segLen;
              const fz = (b[1] - a[1]) / segLen;
              const rx = -fz;
              const rz = fx;
              const gx = midX + rx * (halfW - 0.62);
              const gz = midZ + rz * (halfW - 0.62);
              const sx = (fx + rx) * 0.7071;
              const sz = (fz + rz) * 0.7071;
              const srx = -sz;
              const srz = sx;
              const yFn = (px, pz) => sampleViaductDeckY(px, pz, i);
              pushOrientedRect(markWhitePos, gx, gz, sx, sz, srx, srz, 0.13, 0.56, yFn);
            }
          }
        }
      }

      // 4) 逐顶点贴坡多车道导向箭头（segLen >= 0.45 彻底适配 <=2.3m 加密采样，局部邻域多段插值！）
      arrowAccum += segLen;
      if (arrowAccum >= 52 && segLen >= 0.45 && v.cumLen[i] > 14 && v.totalLen - v.cumLen[i + 1] > 14) {
        const iPrev = Math.max(0, i - 2);
        const iNext = Math.min(segCount, i + 3);
        const pdx = pts[i][0] - pts[iPrev][0];
        const pdz = pts[i][1] - pts[iPrev][1];
        const ndx = pts[iNext][0] - pts[i + 1][0];
        const ndz = pts[iNext][1] - pts[i + 1][1];
        const pL = Math.hypot(pdx, pdz);
        const nL = Math.hypot(ndx, ndz);
        const smoothCurve = pL < 0.1 || nL < 0.1 || (pdx * ndx + pdz * ndz) / (pL * nL) >= 0.92;
        if (smoothCurve) {
          arrowAccum %= 52;
          const fx = (b[0] - a[0]) / segLen;
          const fz = (b[1] - a[1]) / segLen;
          const rx = -fz;
          const rz = fx;
          for (let k = 0; k < lanes; k++) {
            const off = -usableW * 0.5 + (k + 0.5) * laneW;
            const ax = midX + rx * off;
            const az = midZ + rz * off;
            const kind = lanes === 3 && k === 2 ? 'SR' : 'S';
            pushViaductSlopedArrow(ax, az, fx, fz, rx, rz, kind, i, 0.90);
          }
        }
      }
    }
  }
}

/**
 * 构建 Zone D 高架标志性设施（护栏白蓝反光警示帽带、居民区段天蓝声屏障、流线单臂高架 LED 路灯与 4 座跨高架蓝色龙门牌）
 */
export function buildLiubeiViaductFixtures({ viaductRecords, subGroup }) {
  if (!viaductRecords || viaductRecords.length === 0) return;

  const postObstacleItems = []; // obstacle=true, isThinBarrier=true, extraObstacle=true
  const bluePanelItems = [];    // obstacle=true, isThinBarrier=true, extraObstacle=true
  const overheadItems = [];     // obstacle=false
  const lampGlowItems = [];     // obstacle=false (0 dynamic lights)
  const gantrySignPos = [];
  const gantrySignUv = [];

  const viaductGantryRows = [
    {
      // 0: Pose 5 核心高架龙门（潭中中路西行 X≈-1240，正对壶西大桥双塔！）
      panels: [
        { title: '雅儒路 / 广雅大桥', sub: 'Yaru Rd · Guangya Bridge', arrow: '←' },
        { title: '壶西大桥 / 潭中西路', sub: 'Huxi Bridge · Tanzhong W. Rd', arrow: '↑' },
        { title: '北雀路 / 潭中人民医院', sub: 'Beique Rd · Tanzhong Hosp.', arrow: '→' },
      ],
    },
    {
      // 1: 潭中立交东行高架龙门（X≈-555）
      panels: [
        { title: '白沙路 / 保利广场', sub: 'Baisha Rd · Poly Plaza', arrow: '←' },
        { title: '壶东大桥 / 潭中东路', sub: 'Hudong Bridge · Tanzhong E.', arrow: '↑' },
        { title: '跃进路 / 广场路', sub: 'Yuejin Rd · Guangchang Rd', arrow: '→' },
      ],
    },
    {
      // 2: 壶东大桥西引道高架龙门（X≈-215）
      panels: [
        { title: '保利商业广场 / 白沙路', sub: 'Poly Plaza · Baisha Rd', arrow: '←' },
        { title: '壶东大桥 / 河东新区', sub: 'Hudong Bridge · Hedong Dist.', arrow: '↑' },
        { title: '三中路 / 柳州图书馆', sub: 'Sanzhong Rd · Liuzhou Lib.', arrow: '→' },
      ],
    },
    {
      // 3: 白沙大桥西高架龙门（X≈-235, Z≈-3849）
      panels: [
        { title: '跃进路 / 北雀路', sub: 'Yuejin Rd · Beique Rd', arrow: '←' },
        { title: '白沙大桥 / 河东新区', sub: 'Baisha Bridge · Hedong Dist.', arrow: '↑' },
        { title: '白沙路 / 保利广场', sub: 'Baisha Rd · Poly Plaza', arrow: '→' },
      ],
    },
  ];
  const { tex: vGantryTex, rows: vGantryRowsCount } = createLiubeiGantryAtlasTexture(viaductGantryRows);

  // 在紧邻老旧居民楼的潭中中路高架区段外侧（side=+1）设置半通透天蓝隔音屏（避开 Pose 5 近景以保壶西大桥开阔视野！）
  function shouldMountSoundBarrier(midX, midZ, clearMid) {
    if (clearMid < 2.2) return false;
    if (midZ >= -2495 && midZ <= -2395) {
      if (midX >= -1075 && midX <= -955) return true;
      if (midX >= -495 && midX <= -335) return true;
    }
    return false;
  }

  const placedGantries = { pose5: false, tanzhongMid: false, hudongWest: false, baishaHigh: false };

  for (const rec of viaductRecords) {
    const { v, deckL, deckR, outL, outR, wallOk, parapetHArr, wallWidthScale } = rec;
    const pts = v.pts;
    const segCount = pts.length - 1;
    if (segCount < 1) continue;

    function parapetPtAt(side, idx) {
      const sk = String(side);
      const segRef = Math.min(idx, segCount - 1);
      const inC = side === -1 ? deckL : deckR;
      const fullOutC = side === -1 ? outL : outR;
      const wScale = wallWidthScale[sk][segRef];
      return [
        inC[idx][0] + (fullOutC[idx][0] - inC[idx][0]) * wScale * 0.52,
        inC[idx][1] + (fullOutC[idx][1] - inC[idx][1]) * wScale * 0.52,
      ];
    }

    // 1) 合并相邻 3 段构建护栏白蓝反光警示帽带与局部声屏障（低面数高顺滑）
    for (const side of [-1, 1]) {
      const sk = String(side);
      let i = 0;
      let toggle = 0;
      while (i < segCount) {
        if (wallOk[sk][i] !== 1) {
          i++;
          continue;
        }
        const m0x = (pts[i][0] + pts[i + 1][0]) * 0.5;
        const m0z = (pts[i][1] + pts[i + 1][1]) * 0.5;
        if (!isLiubeiEnhancedViaduct(m0x, m0z)) {
          i++;
          continue;
        }
        const clr0 = (v.clearArr[i] + v.clearArr[i + 1]) * 0.5;
        const isBlue = side === 1 && shouldMountSoundBarrier(m0x, m0z, clr0);

        let end = i + 1;
        while (end < segCount && end - i < 3) {
          if (wallOk[sk][end] !== 1) break;
          const emx = (pts[end][0] + pts[end + 1][0]) * 0.5;
          const emz = (pts[end][1] + pts[end + 1][1]) * 0.5;
          if (!isLiubeiEnhancedViaduct(emx, emz)) break;
          const eclr = (v.clearArr[end] + v.clearArr[end + 1]) * 0.5;
          if ((side === 1 && shouldMountSoundBarrier(emx, emz, eclr)) !== isBlue) break;
          end++;
        }

        const pA = parapetPtAt(side, i);
        const pB = parapetPtAt(side, end);
        const dxB = pB[0] - pA[0];
        const dzB = pB[1] - pA[1];
        const spanL = Math.hypot(dxB, dzB);
        if (spanL >= 0.35) {
          const yA = v.yArr[i] + parapetHArr[i];
          const yB = v.yArr[end] + parapetHArr[end];
          const yM = (yA + yB) * 0.5;
          const mxB = (pA[0] + pB[0]) * 0.5;
          const mzB = (pA[1] + pB[1]) * 0.5;
          const yawB = Math.atan2(dxB, dzB);
          const pitchB = -Math.atan2(yB - yA, spanL);

          if (isBlue) {
            const barrierH = 2.0;
            pushBox(postObstacleItems, mxB, yM + 0.22, mzB, 0.14, 0.44, spanL + 0.04, yawB, 0x265fa8, pitchB);
            pushBox(postObstacleItems, mxB, yM + barrierH + 0.04, mzB, 0.12, 0.10, spanL + 0.04, yawB, 0xd8e2ee, pitchB);
            pushBox(bluePanelItems, mxB, yM + 0.44 + 0.76, mzB, 0.075, 1.52, spanL + 0.03, yawB, 0x1d70e0, pitchB);
            pushBox(postObstacleItems, pB[0], yB + barrierH * 0.5, pB[1], 0.14, barrierH + 0.10, 0.14, yawB, 0xcad5e2);
          } else {
            const stripeHex = toggle++ % 2 === 0 ? 0x1b6ad4 : 0xf0f4fa;
            pushBox(overheadItems, mxB, yM + 0.09, mzB, 0.18, 0.14, spanL + 0.04, yawB, stripeHex, pitchB);
          }
        }
        i = end;
      }
    }

    // 2) 流线银灰单臂高架 LED 路灯 + 4 座跨高架真实蓝色目的地龙门牌
    let lampAccum = 14;
    for (let i = 0; i < segCount; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const segLen = v.cumLen[i + 1] - v.cumLen[i];
      if (segLen < 0.25) continue;
      const midX = (a[0] + b[0]) * 0.5;
      const midZ = (a[1] + b[1]) * 0.5;
      if (!isLiubeiEnhancedViaduct(midX, midZ)) continue;

      const ym = (v.yArr[i] + v.yArr[i + 1]) * 0.5;
      const clearMid = (v.clearArr[i] + v.clearArr[i + 1]) * 0.5;
      const pHM = (parapetHArr[i] + parapetHArr[i + 1]) * 0.5;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const yaw = Math.atan2(dx, dz);

      lampAccum += segLen;
      if (lampAccum >= 34 && clearMid > 1.2) {
        const lampSide = wallOk['1'][i] === 1 ? 1 : wallOk['-1'][i] === 1 ? -1 : 0;
        if (lampSide !== 0) {
          lampAccum %= 34;
          const pA = parapetPtAt(lampSide, i);
          const pB = parapetPtAt(lampSide, i + 1);
          const lx = (pA[0] + pB[0]) * 0.5;
          const lz = (pA[1] + pB[1]) * 0.5;
          const baseY = ym + pHM;
          const poleH = 6.5;
          pushCyl(postObstacleItems, lx, baseY + 1.35, lz, 0.085, 0.11, 2.7, 6, 0xd2dce8);
          pushCyl(overheadItems, lx, baseY + 2.7 + (poleH - 2.7) * 0.5, lz, 0.065, 0.085, poleH - 2.7, 6, 0xdce4ee);
          const inNx = -lampSide * v.nxArr[i];
          const inNz = -lampSide * v.nzArr[i];
          const armL = 2.0;
          const armYaw = Math.atan2(inNx, inNz);
          pushBox(overheadItems, lx + inNx * (armL * 0.5), baseY + poleH + 0.08, lz + inNz * (armL * 0.5), 0.09, 0.08, armL, armYaw, 0xdce4ee);
          pushBox(overheadItems, lx + inNx * armL, baseY + poleH + 0.14, lz + inNz * armL, 0.24, 0.09, 0.68, armYaw, 0x2e4a70);
          pushBox(lampGlowItems, lx + inNx * armL, baseY + poleH + 0.08, lz + inNz * armL, 0.19, 0.04, 0.58, armYaw, 0xfff5dc);
        }
      }

      function mountViaductGantry(rowIdx, spanW, shiftInward = 0) {
        const gRx = v.nxArr[i];
        const gRz = v.nzArr[i];
        const gCx = midX + gRx * shiftInward;
        const gCz = midZ + gRz * shiftInward;
        const halfSpan = spanW * 0.5;
        const clearH = 5.95;
        const trussH = 0.68;

        for (const s of [-1, 1]) {
          const lx = gCx + gRx * s * halfSpan;
          const lz = gCz + gRz * s * halfSpan;
          pushCyl(postObstacleItems, lx, ym + 2.0, lz, 0.22, 0.25, 4.0, 6, 0xd4dde8);
          pushCyl(overheadItems, lx, ym + 4.0 + (clearH + trussH - 4.0) * 0.5, lz, 0.20, 0.22, clearH + trussH - 4.0, 6, 0xd4dde8);
        }
        const beamY = ym + clearH + trussH * 0.5;
        pushBox(overheadItems, gCx, beamY + trussH * 0.36, gCz, spanW + 0.4, 0.14, 0.24, yaw, 0xe0e7f0);
        pushBox(overheadItems, gCx, beamY - trussH * 0.36, gCz, spanW + 0.4, 0.14, 0.24, yaw, 0xe0e7f0);

        const boardW = Math.min(spanW - 1.4, 11.4);
        const boardH = 2.35;
        const boardY = ym + clearH + 0.35;
        pushBox(overheadItems, gCx, boardY, gCz, boardW + 0.16, boardH + 0.14, 0.20, yaw, 0x0b488d);
        appendGantrySignQuad(gantrySignPos, gantrySignUv, gCx, boardY, gCz, yaw, boardW, boardH, rowIdx, vGantryRowsCount, 0.12);
      }

      // (a) Pose 5 英雄高架龙门（潭中中路西行 r#68 X∈[-1255..-1230]，距 Pose 5 (-1160,-2470) 前方约 82m，框住壶西大桥双塔！）
      if (!placedGantries.pose5 && midX >= -1258 && midX <= -1228 && midZ >= -2488 && midZ <= -2464 && dx < 0) {
        placedGantries.pose5 = true;
        mountViaductGantry(0, 17.6, -3.9);
      }
      // (b) 潭中立交东行高架龙门（X∈[-575..-540]）
      if (!placedGantries.tanzhongMid && midX >= -575 && midX <= -540 && midZ >= -2445 && midZ <= -2410 && dx > 0) {
        placedGantries.tanzhongMid = true;
        mountViaductGantry(1, 17.2, -3.6);
      }
      // (c) 壶东大桥西引道高架龙门（X∈[-228..-198]）
      if (!placedGantries.hudongWest && midX >= -228 && midX <= -198 && midZ >= -2415 && midZ <= -2385 && dx > 0) {
        placedGantries.hudongWest = true;
        mountViaductGantry(2, 18.8, -3.6);
      }
      // (d) 白沙大桥西高架龙门（X∈[-248..-218], Z≈-3842）
      if (!placedGantries.baishaHigh && midX >= -248 && midX <= -218 && midZ >= -3850 && midZ <= -3836 && dx > 0) {
        placedGantries.baishaHigh = true;
        mountViaductGantry(3, 25.4, -7.1);
      }
    }
  }

  const vGroup = new THREE.Group();
  vGroup.name = 'LiubeiViaductEnhancements';

  const postMesh = buildMergedMesh(
    postObstacleItems,
    'LiubeiViaductPostsObstacle',
    { roughness: 0.44, metalness: 0.45 },
    { castShadow: true, receiveShadow: true, obstacle: true, isThinBarrier: true, walkable: false, extraObstacle: true }
  );
  if (postMesh) vGroup.add(postMesh);

  const bluePanelMesh = buildMergedMesh(
    bluePanelItems,
    'LiubeiViaductBlueAcousticPanels',
    { roughness: 0.22, metalness: 0.14, transparent: true, opacity: 0.80, side: THREE.DoubleSide, depthWrite: true },
    { castShadow: false, receiveShadow: true, obstacle: true, isThinBarrier: true, walkable: false, extraObstacle: true }
  );
  if (bluePanelMesh) vGroup.add(bluePanelMesh);

  const overheadMesh = buildMergedMesh(
    overheadItems,
    'LiubeiViaductOverheadVisual',
    { roughness: 0.42, metalness: 0.42 },
    { castShadow: true, receiveShadow: true, obstacle: false, walkable: false }
  );
  if (overheadMesh) vGroup.add(overheadMesh);

  const glowMesh = buildMergedMesh(
    lampGlowItems,
    'LiubeiViaductLampGlow',
    { isBasic: true, toneMapped: false },
    { castShadow: false, receiveShadow: false, obstacle: false, walkable: false }
  );
  if (glowMesh) vGroup.add(glowMesh);

  if (gantrySignPos.length > 0) {
    const signGeo = new THREE.BufferGeometry();
    signGeo.setAttribute('position', new THREE.Float32BufferAttribute(gantrySignPos, 3));
    signGeo.setAttribute('uv', new THREE.Float32BufferAttribute(gantrySignUv, 2));
    signGeo.computeVertexNormals();
    const signMat = new THREE.MeshStandardMaterial({
      map: vGantryTex,
      roughness: 0.36,
      metalness: 0.12,
      emissive: new THREE.Color(0x0c3468),
      emissiveIntensity: 0.18,
    });
    const signMesh = new THREE.Mesh(signGeo, signMat);
    signMesh.name = 'LiubeiViaductGantrySigns';
    signMesh.castShadow = false;
    signMesh.receiveShadow = true;
    signMesh.userData = { obstacle: false, walkable: false };
    vGroup.add(signMesh);
  }

  if (vGroup.children.length > 0) {
    subGroup.add(vGroup);
  }
}

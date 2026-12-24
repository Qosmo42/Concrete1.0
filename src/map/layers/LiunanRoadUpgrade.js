import { addBench } from '../RestSpots.js';
import * as THREE from 'three';
import { mergeWithVertexColors } from '../../player/ProceduralAssetUtils.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';
import { mountRealisticTreeGroves } from '../urban/RealisticFoliageHelper.js';
import { computeRoadBBox, createZoneRoadLookup, createRoadUpgradeClearanceGuard } from './RoadUpgradeClearance.js';

/**
 * 柳南核心轴、立交枢纽与柳州火车站实景道路与高架精修模块（Zone C: Liunan Road & Viaduct Upgrade）
 * （src/map/layers/LiunanRoadUpgrade.js）
 *
 * 严格对标「大美柳州 VR 全景」（柳州火车站东广场 / 飞鹅立交桥 / 红光大桥南引道 / 飞鹅路 / 飞鹅二路谷埠街段 / 广雅大桥西引道）
 * 与 `geometry.json` 坐标，由 `RoadNetworkLayer.js` 与 `ViaductAndCreekBridgeLayer.js` 直接挂载（零改动 `src/main.js`）：
 * 1. 分路实景宽度与单向分幅校准：
 *    - 飞鹅二路（r#1323/1324, X∈[-1380..-600]）：单向分幅 6 车道商业大道，彻底消除双份双黄线与内侧孤立排水箅子；
 *    - 飞鹅路全段（r#1092/1314/1870/1886、r#1729/1721、r#642/1091、r#954/955、r#644/776 及辅道 r#956/781/697/1105）：
 *      8 车道（4EB+4WB）双向主辅走廊，消除 Pose 3 脚下中线错位排水箅子与双份双黄线，西段接近柳州站转为白色斜纹导流缓冲区；
 *    - 柳州火车站东广场弧形落客环路（r#645/763）与站前南弧（r#1726/2013）、南站路、鹅山路、鱼峰路、红光路、城站路、西堤路、广雅路单向化精修；
 *    - 严守 谷埠街（r#2080, 6m）净空不侵占中央拱门，严守柳铁一中等 9 所校园校门净空，严守柳州火车站东广场核心（[-2788..-2645, 676..820]）。
 * 2. 标志性柳南立体街景与立交增强（0 动态光源，低 Draw Call 合批，100% 遵循 Collision Contract）：
 *    - 细长白蓝烤漆钢质中央隔离护栏 + 路口黄黑防撞柱/导流鼻头（obstacle=true, isThinBarrier=true, extraObstacle=true）；
 *    - 白色人行道护栏、谷埠街/飞鹅路黄色划线港湾式公交站台与玻璃候车亭、柳州站外侧雨棚出租车/公交上客通道；
 *    - 飞鹅立交桥四象限匝道环内实心花岗岩树池绿岛（curbH=0.46m + 实心灌木芯 +0.86m + 内缩可行走顶面）；
 *    - 现代双臂银灰 LED 大道路灯与西堤路 Y 字型滨江路灯（纯自发光灯头，0 动态光源）；
 *    - 8 座地面真实柳南目的地交通蓝双桁架龙门指路牌（1-DC Canvas 2D 图集）；
 *    - 红光大桥南引道 / 飞鹅立交桥与广雅大桥西引道高架精修（贴合 v.yArr 逐顶点贴坡多车道标线与转向箭头、标志性通透钴蓝隔音屏、
 *      高架内侧白蓝反光警示带、流线银灰单臂高架路灯与 3 座跨高架实景蓝色目的地龙门牌）。
 */

export const LIUNAN_ZONE_BOUNDS = Object.freeze({
  minX: -3195,
  maxX: -540,
  minZ: -1290,
  maxZ: 1995,
});

// 柳南/老城 9 所校园校门净空保护（严禁放护栏/花坛/候车亭阻挡入校通道）
const LIUNAN_SCHOOL_GATE_GUARDS = Object.freeze([
  { x: -2620.0, z: 1444.7, r: 22 }, // 柳州铁一中学（城站校区）
  { x: -1219.0, z: 1151.6, r: 18 }, // 柳州市第十七中学
  { x: -2633.5, z: 1252.5, r: 18 }, // 柳州市第二十一中学
  { x: -1212.5, z: -837.3, r: 18 }, // 柳州市第十五中学
  { x: -2755.7, z: -14.6, r: 18 },  // 柳州市铁五中学
  { x: -698.5, z: -97.4, r: 18 },   // 柳州市龙城中学（映山校区）
  { x: -1035.0, z: 1906.7, r: 18 }, // 柳州市第十八中学
  { x: -3055.0, z: 1787.2, r: 18 }, // 柳州市第四十六中学
]);

// 柳州火车站东广场核心（由 LiuzhouRailwayStation.js 专属精雕）
function isInsideStationCorePlaza(x, z, pad = 2.0) {
  return (
    x >= -2788 - pad &&
    x <= -2645 + pad &&
    z >= 676 - pad &&
    z <= 820 + pad
  );
}

// 谷埠街中央商业步行街入口与街体（严守 @wanda-builder 拱门与街景净空）
function isNearGubuStreetMouth(x, z) {
  return x >= -822 && x <= -766 && z >= 852 && z <= 915;
}

function isNearLiunanSchoolGate(x, z, extraR = 0) {
  for (let i = 0; i < LIUNAN_SCHOOL_GATE_GUARDS.length; i++) {
    const g = LIUNAN_SCHOOL_GATE_GUARDS[i];
    const rr = g.r + extraR;
    const dx = x - g.x;
    const dz = z - g.z;
    if (dx * dx + dz * dz <= rr * rr) return true;
  }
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
 * 1. Zone C 分路宽度、单向车道数与内侧人行道/排水箅子精准校准表
 * ============================================================================ */

export function getLiunanRoadProfile(road) {
  if (!road || !road.path || road.path.length < 2) return null;
  if (road.bridge) return null;

  const pts = road.path;
  const bb = computeRoadBBox(pts);
  if (
    bb.maxX < LIUNAN_ZONE_BOUNDS.minX ||
    bb.minX > LIUNAN_ZONE_BOUNDS.maxX ||
    bb.maxZ < LIUNAN_ZONE_BOUNDS.minZ ||
    bb.minZ > LIUNAN_ZONE_BOUNDS.maxZ
  ) {
    return null;
  }

  const name = String(road.name || '').trim();
  const len = polylineLength(pts);

  // 绝不改动谷埠街 6m 步行商业小街（保持拱门下畅通）
  if (name === '谷埠街') return null;

  // --- A. 飞鹅二路（r#1323 WB / r#1324 EB / r#1661，双幅间距 6.2..9.5m，谷埠街核心商业大道） ---
  if (name === '飞鹅二路' && bb.minX >= -1395 && bb.maxX <= -590 && bb.minZ >= 850 && bb.maxZ <= 1015) {
    if (len < 22) {
      return {
        isLiunan: true,
        width: 8.8,
        oneWay: true,
        lanes: 3,
        suppressSidewalkSides: [-1, 1],
        suppressDefaultCenterGuardrail: true,
      };
    }
    return {
      isLiunan: true,
      width: 8.6,
      oneWay: true,
      lanes: 3,
      laneBiasOuter: 0.28,
      hasBusLane: true,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- B. 飞鹅路全段（r#1092/1314/1870/1886、r#1729/1721、r#642/1091、r#954/955、r#644/776 及主辅连接） ---
  if (name === '飞鹅路' && bb.minX >= -2630 && bb.maxX <= -915 && bb.minZ >= 705 && bb.maxZ <= 1165) {
    // 短路口连接段（r#764 / r#2008 / r#1923）
    if (len < 25) {
      return {
        isLiunan: true,
        width: 9.2,
        oneWay: true,
        lanes: 3,
        suppressSidewalkSides: [-1, 1],
        suppressDefaultCenterGuardrail: true,
      };
    }

    // 1) 飞鹅路东段主幅（r#1092 WB / r#1314 EB / r#1870 / r#1886, Pose 3 核心区 X∈[-1700..-1315]）
    //    主辅双带合共 8 车道商业主干道，抑制内侧人行道（side=-1）彻底消除 Pose 3 脚下排水箅子与双份双黄线！
    if (road.kind === 'primary' && bb.minX >= -1705 && bb.maxX <= -1310) {
      return {
        isLiunan: true,
        width: 11.4,
        oneWay: true,
        lanes: 3,
        laneBiasOuter: 0.20,
        forceEdgeLines: true,
        suppressSidewalkSides: [-1],
        suppressDefaultCenterGuardrail: true,
      };
    }

    // 2) 飞鹅路东延单幅（r#641, X∈[-1325..-920], Z∈[1005..1158]，双向 4 车道宽幅商街）
    if (road.kind === 'primary' && bb.maxX > -1315) {
      return {
        isLiunan: true,
        width: 13.6,
        oneWay: false,
        lanes: 4,
        forceEdgeLines: true,
        suppressDefaultCenterGuardrail: true,
      };
    }

    // 3) 飞鹅路中段主幅（r#1729/1721, X∈[-2045..-1740], sep=9.7m）
    if (road.kind === 'primary' && bb.minX >= -2050 && bb.maxX <= -1735) {
      return {
        isLiunan: true,
        width: 10.2,
        oneWay: true,
        lanes: 3,
        laneBiasOuter: 0.16,
        forceEdgeLines: true,
        suppressSidewalkSides: [-1],
        suppressDefaultCenterGuardrail: true,
      };
    }

    // 4) 飞鹅路中西主幅（r#642/1091, X∈[-2265..-1980], sep=17.4m）
    if (road.kind === 'primary' && bb.minX >= -2275 && bb.maxX <= -1975) {
      return {
        isLiunan: true,
        width: 12.2,
        oneWay: true,
        lanes: 3,
        hasBusLane: true,
        forceEdgeLines: true,
        suppressSidewalkSides: [-1],
        suppressDefaultCenterGuardrail: true,
      };
    }

    // 5) 飞鹅路西段 & 火车站门户段（r#954/955 sep=11.1m, r#644/776 sep=13.5m）
    if (bb.minX >= -2625 && bb.maxX <= -2250) {
      const isStationApproach = bb.minX <= -2380;
      return {
        isLiunan: true,
        width: isStationApproach ? 11.2 : 10.4,
        oneWay: true,
        lanes: 3,
        chevronBufferInner: isStationApproach,
        forceEdgeLines: true,
        suppressSidewalkSides: [-1],
        suppressDefaultCenterGuardrail: true,
      };
    }

    // 6) 飞鹅路立交地面辅道（r#956/781/697/1105/1089/1102/1722/1724）
    if (road.kind === 'secondary') {
      return {
        isLiunan: true,
        width: 8.0,
        oneWay: true,
        lanes: 2,
        forceEdgeLines: true,
        suppressDefaultCenterGuardrail: true,
      };
    }
  }

  // --- C. 鱼峰路（r#680/1914/1714/1869/1884，接柳江大桥南与飞鹅二路东口，sep=9.7m） ---
  if (name === '鱼峰路' && bb.minX >= -730 && bb.maxX <= -590 && bb.minZ >= 880 && bb.maxZ <= 1245) {
    return {
      isLiunan: true,
      width: 9.6,
      oneWay: true,
      lanes: 3,
      laneBiasOuter: 0.14,
      forceEdgeLines: true,
      suppressSidewalkSides: len < 35 ? [-1, 1] : [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- D. 红光路地面双幅（飞鹅立交桥下与南延段，r#1082/1084, r#1090/1101/1103/1106, r#1097/1098/2021/2086） ---
  if (name === '红光路' && bb.minX >= -1760 && bb.maxX <= -1560 && bb.minZ >= 470 && bb.maxZ <= 1520) {
    if (bb.maxZ <= 575) {
      // r#1080 滨江衔接单幅
      return {
        isLiunan: true,
        width: 11.6,
        oneWay: false,
        lanes: 4,
        forceEdgeLines: true,
      };
    }
    const isSouthWide = bb.minZ >= 1405;
    return {
      isLiunan: true,
      width: isSouthWide ? 10.6 : 9.6,
      oneWay: true,
      lanes: isSouthWide ? 3 : 2,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- E. 柳州火车站东广场弧形落客环路（无名 secondary r#645 / r#763）与站前南弧（r#1726 / r#2013）与立交无名辅道 ---
  if (!name && road.kind === 'secondary') {
    // 1) 火车站东广场弧形落客环路（r#645 内环 & r#763 外环，X∈[-2752..-2595], Z∈[478..738]）
    if (bb.minX >= -2755 && bb.maxX <= -2595 && bb.minZ >= 475 && bb.maxZ <= 740 && len > 80) {
      const isOuter = road.width >= 9.5;
      return {
        isLiunan: true,
        width: isOuter ? 10.6 : 9.6,
        oneWay: true,
        lanes: 3,
        forceEdgeLines: true,
        suppressDefaultCenterGuardrail: true,
      };
    }
    // 2) 站前短接驳口（r#445 / r#777）
    if (bb.minX >= -2625 && bb.maxX <= -2580 && bb.minZ >= 705 && bb.maxZ <= 740 && len < 30) {
      return {
        isLiunan: true,
        width: 8.6,
        oneWay: true,
        lanes: 2,
        suppressSidewalkSides: [-1, 1],
        suppressDefaultCenterGuardrail: true,
      };
    }
    // 3) 站前东南向双幅（r#1726 / r#2013, sep=10.2m）及南站连接（r#773/774/775/1946/771/1644）
    if (bb.minX >= -2980 && bb.maxX <= -2595 && bb.minZ >= 720 && bb.maxZ <= 1030 && len > 35) {
      return {
        isLiunan: true,
        width: 9.2,
        oneWay: true,
        lanes: 2,
        forceEdgeLines: true,
        suppressSidewalkSides: [-1],
        suppressDefaultCenterGuardrail: true,
      };
    }
    // 4) 鹅山路北站连接双幅（r#580 / r#582）
    if (bb.minX >= -2655 && bb.maxX <= -2415 && bb.minZ >= 455 && bb.maxZ <= 638 && len > 100) {
      return {
        isLiunan: true,
        width: 9.2,
        oneWay: true,
        lanes: 2,
        forceEdgeLines: true,
        suppressSidewalkSides: [-1],
        suppressDefaultCenterGuardrail: true,
      };
    }
    // 5) 飞鹅立交地面匝道/辅道无名段（r#19/20/24/201/780/1087/1088/1104）
    if (bb.minX >= -2050 && bb.maxX <= -1425 && bb.minZ >= 825 && bb.maxZ <= 1115 && len > 35) {
      return {
        isLiunan: true,
        width: 7.8,
        oneWay: true,
        lanes: 2,
        forceEdgeLines: true,
        suppressDefaultCenterGuardrail: true,
      };
    }
  }

  // --- F. 南站路（r#765/796 北双幅，r#766/767/772 南双幅） ---
  if (name === '南站路' && bb.minX >= -3160 && bb.maxX <= -2610 && bb.minZ >= 450 && bb.maxZ <= 1385) {
    if (bb.minZ >= 1175) {
      return {
        isLiunan: true,
        width: 11.4,
        oneWay: false,
        lanes: 4,
        forceEdgeLines: true,
      };
    }
    return {
      isLiunan: true,
      width: 9.2,
      oneWay: true,
      lanes: 2,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- G. 鹅山路（r#1505/1506、r#915/916、r#649/650） ---
  if (name === '鹅山路' && bb.minX >= -3210 && bb.maxX <= -2240 && bb.minZ >= -470 && bb.maxZ <= 820) {
    if (len < 40) {
      return {
        isLiunan: true,
        width: 9.8,
        oneWay: true,
        lanes: 3,
        suppressSidewalkSides: [-1, 1],
        suppressDefaultCenterGuardrail: true,
      };
    }
    const isMidWide = road.width >= 13.0;
    return {
      isLiunan: true,
      width: isMidWide ? 12.6 : 10.4,
      oneWay: true,
      lanes: 3,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- H. 广雅路 & 河西路（广雅大桥东西落地衔接段） ---
  if (name === '广雅路' && bb.minX >= -2670 && bb.maxX <= -1275 && bb.minZ >= -1075 && bb.maxZ <= -1035) {
    if (bb.maxX <= -2510) {
      // 西落地主幅 r#657（双向 4 车道宽幅）
      return {
        isLiunan: true,
        width: 15.6,
        oneWay: false,
        lanes: 4,
        forceEdgeLines: true,
      };
    }
    // 东落地双幅 r#1930 / r#2012
    return {
      isLiunan: true,
      width: 10.6,
      oneWay: true,
      lanes: 3,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- I. 城站路（柳州铁一中门前东西向主干道 + 南段双幅） ---
  if (name === '城站路' && bb.minX >= -2835 && bb.maxX <= -1315 && bb.minZ >= 1375 && bb.maxZ <= 2075) {
    if (bb.minZ >= 1670) {
      return {
        isLiunan: true,
        width: 9.8,
        oneWay: true,
        lanes: 3,
        forceEdgeLines: true,
        suppressSidewalkSides: [-1],
        suppressDefaultCenterGuardrail: true,
      };
    }
    return {
      isLiunan: true,
      width: 14.0,
      oneWay: false,
      lanes: 4,
      forceEdgeLines: true,
    };
  }

  // --- J. 西堤路广雅大桥西岸双幅段（r#667 / r#668, sep=3.9m） ---
  if (name === '西堤路' && bb.minX >= -2085 && bb.maxX <= -2002 && bb.minZ >= -1270 && bb.maxZ <= -830 && len < 480) {
    return {
      isLiunan: true,
      width: 7.4,
      oneWay: true,
      lanes: 2,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  return null;
}

/* ============================================================================
 * 2. Zone C 错位/碎裂斑马线抑制（保留真实主干道与校门/火车站正口斑马线）
 * ============================================================================ */

export function shouldSuppressLiunanCrosswalk(cx, cz) {
  // 1. 飞鹅立交正下方多幅辅道交织核心内的小碎斑马线
  if (cx >= -1768 && cx <= -1642 && cz >= 892 && cz <= 958) return true;
  // 2. 飞鹅路/站前短连接口（r#764/445/777）重叠三角区
  if (cx >= -2618 && cx <= -2586 && cz >= 710 && cz <= 736) return true;
  // 3. 飞鹅二路与鱼峰路内侧极近双幅夹角残片
  if (cx >= -618 && cx <= -598 && cz >= 880 && cz <= 896) return true;
  return false;
}

/* ============================================================================
 * 3. 通用几何与贴坡标线原语（逐顶点采样高程，0 沉陷、0 纸片、0 闪烁）
 * ============================================================================ */

function pushQuadUp(arr, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) {
  arr.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  arr.push(ax, ay, az, cx, cy, cz, dx, dy, dz);
}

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
    // 实心主箭杆 + 锋利直行箭头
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
 * 4. Zone C 地面路段精细标线（单向多车道白虚线 + 边线 + 公交/斜纹导流区）
 * ============================================================================ */

export function emitLiunanSegmentMarkings({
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
  if (!profile || !profile.isLiunan) return false;
  const lanes = Math.max(2, profile.lanes || 3);
  const midX = (a[0] + b[0]) * 0.5;
  const midZ = (a[1] + b[1]) * 0.5;
  const midRx = (rx0 + rx1) * 0.5;
  const midRz = (rz0 + rz1) * 0.5;
  const yA = ya + markLift;
  const yB = yb + markLift;

  const emitLine = (bucket, off, halfWidth, opts = null) => {
    if (markingCtx) {
      markingCtx.emitSafeStrip(bucket, road, segIdx, a, b, rx0, rz0, rx1, rz1, yA, yB, off, halfWidth * 2, opts);
      return;
    }
    const lx = midX + midRx * off;
    const lz = midZ + midRz * off;
    if (footprint && footprint.isInsideOther(lx, lz, road.id, segIdx, opts?.otherMargin ?? 0.52, 1)) return;
    pushStripLocal(bucket, a, b, rx0, rz0, rx1, rz1, yA, yB, off, halfWidth);
  };

  // 1) 外侧与内侧实线边缘标线（端点+中点+斑马线 OBB 全程净空校验）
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
      const innerOff = -(halfW - 0.55);
      emitLine(buckets.markingWhite, innerOff, 0.07, { otherMargin: 0.45 });
    } else if (emittedSide['-1']) {
      emitLine(buckets.markingWhite, -(halfW - 0.24), 0.075, { otherMargin: 0.52 });
    }
  }

  // 2) 双向宽干道（城站路、飞鹅路东延 r#641、广雅路西 r#657）：中央双黄实线 + 与箭头对齐的两侧白虚线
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

  // 3) 单向分幅主干道：清晰白色车道虚线（可选外侧黄色公交专用道虚线）
  const bias = profile.laneBiasOuter || 0;
  const usableW = Math.max(4.6, halfW * 2 - 0.72);
  const startOff = -usableW * 0.5 + bias;
  const laneW = usableW / lanes;
  const phase = distAccum % 9.2;
  if (phase < 3.8) {
    for (let k = 1; k < lanes; k++) {
      const off = startOff + k * laneW;
      if (Math.abs(off) >= halfW - 0.55) continue;
      const isOuterBusDivider = profile.hasBusLane && k === lanes - 1;
      const targetBucket = isOuterBusDivider ? buckets.markingYellow : buckets.markingWhite;
      emitLine(targetBucket, off, isOuterBusDivider ? 0.085 : 0.075, { otherMargin: 0.52 });
    }
  }

  // 4) 飞鹅路西段（approaching 柳州站）：内侧白色斜纹导流缓冲区（VR 实景特征，避让交叉口与斑马线）
  if (profile.chevronBufferInner && midX <= -2455 && midX >= -2590) {
    const chevronPhase = distAccum % 3.6;
    if (chevronPhase < 1.3) {
      const cOff = -(halfW - 0.95);
      const cx = midX + midRx * cOff;
      const cz = midZ + midRz * cOff;
      if (
        !footprint.isInsideOther(cx, cz, road.id, segIdx, 0.55, 1) &&
        !(markingCtx?.crosswalkIndex?.isInBox(cx, cz, 0.45, 0.28))
      ) {
        const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const fx = (b[0] - a[0]) / segLen;
        const fz = (b[1] - a[1]) / segLen;
        // 45° 斜条
        const sx = (fx + midRx) * 0.7071;
        const sz = (fz + midRz) * 0.7071;
        const srx = -sz;
        const srz = sx;
        const ym = (yA + yB) * 0.5 + 0.004;
        pushOrientedRect(buckets.markingWhite, cx, cz, sx, sz, srx, srz, 0.14, 0.68, () => ym);
      }
    }
  }

  return true;
}

/* ============================================================================
 * 5. 合批几何体构建助手（mergeWithVertexColors 严格传 { geo, color, disposeSource: true }）
 * ============================================================================ */

function pushBox(list, cx, cy, cz, sx, sy, sz, yaw, color, pitch = 0) {
  const geo = new THREE.BoxGeometry(sx, sy, sz);
  if (pitch !== 0) geo.rotateX(pitch);
  if (yaw !== 0) geo.rotateY(yaw);
  geo.translate(cx, cy, cz);
  list.push({ geo, color, disposeSource: true });
}

function pushCyl(list, cx, cy, cz, rTop, rBot, h, segs, color, rotX = 0, rotY = 0, rotZ = 0, openEnded = false) {
  const geo = new THREE.CylinderGeometry(rTop, rBot, h, segs, 1, openEnded);
  if (rotX !== 0) geo.rotateX(rotX);
  if (rotZ !== 0) geo.rotateZ(rotZ);
  if (rotY !== 0) geo.rotateY(rotY);
  geo.translate(cx, cy, cz);
  list.push({ geo, color, disposeSource: true });
}

function pushGlowQuad(list, cx, cy, cz, sx, sz, yaw, color) {
  // 2 面朝下自发光面片替代 12 面实心盒（灯头光源面数直降 6×，配合 DoubleSide 360° 清晰可见！）
  const geo = new THREE.PlaneGeometry(sx, sz);
  geo.rotateX(Math.PI * 0.5);
  if (yaw !== 0) geo.rotateY(yaw);
  geo.translate(cx, cy, cz);
  list.push({ geo, color, disposeSource: true });
}

function pushSphere(list, cx, cy, cz, r, color, scaleY = 1.0) {
  // 7×3 光滑上半球冠（35 面圆润双过渡环直达 122°，小花簇 r<=0.45 用 8 面八面体）
  const geo = r <= 0.45
    ? new THREE.OctahedronGeometry(r, 0)
    : new THREE.SphereGeometry(r, 7, 3, 0, Math.PI * 2, 0, Math.PI * 0.68);
  if (scaleY !== 1.0) geo.scale(1, scaleY, 1);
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

/* ============================================================================
 * 6. 1-DC Canvas 2D 交通蓝龙门指路牌图集（真实柳南目的地 + 高架目的地）
 * ============================================================================ */

function createLiunanGantryAtlasTexture(rowsSpec) {
  const cols = 1;
  const rows = rowsSpec.length;
  const cellW = 1024;
  const cellH = 224;
  const { canvas, ctx } = createScaledCanvas2D(cellW * cols, cellH * rows);

  for (let r = 0; r < rows; r++) {
    const spec = rowsSpec[r];
    const y0 = r * cellH;

    // 国家标准交通蓝底色（GB 5768）
    ctx.fillStyle = '#0d56a6';
    ctx.fillRect(0, y0, cellW, cellH);

    // 柔和顶部反光渐变
    const grad = ctx.createLinearGradient(0, y0, 0, y0 + cellH);
    grad.addColorStop(0, 'rgba(255,255,255,0.10)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.0)');
    grad.addColorStop(1, 'rgba(0,18,48,0.18)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y0, cellW, cellH);

    // 外圈双白边框
    ctx.strokeStyle = '#f2f7ff';
    ctx.lineWidth = 7;
    ctx.strokeRect(12, y0 + 12, cellW - 24, cellH - 24);

    // 3 栏分区布局（左转 / 直行 / 右转）
    const panels = spec.panels || [];
    const nP = panels.length || 1;
    const padX = 24;
    const innerW = cellW - padX * 2;
    const colW = innerW / nP;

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

      // 主中文地名
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 42px "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(p.title, cx, y0 + 66, colW - 28);

      // 副地名或英文路名
      ctx.fillStyle = '#d7ecff';
      ctx.font = '600 24px "PingFang SC", "Noto Sans SC", sans-serif';
      ctx.fillText(p.sub || '', cx, y0 + 112, colW - 28);

      // 醒目白色方向箭头（底部）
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

function appendGantrySignQuad(posArr, uvArr, cx, cy, cz, yaw, boardW, boardH, rowIdx, totalRows, frontOffset = 0.24) {
  const vTop = 1 - rowIdx / totalRows;
  const vBot = 1 - (rowIdx + 1) / totalRows;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  // 牌面面向 +Z 旋转 yaw 后的前向 (sinY, cosY)，右向 (cosY, -sinY)
  const fx = sinY;
  const fz = cosY;
  const rx = cosY;
  const rz = -sinY;
  const hw = boardW * 0.5;
  const hh = boardH * 0.5;

  // 双面显示（正反两面皆可读，杜绝背面黑板）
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
 * 7. 道路采样与中心线配对助手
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

function buildZoneCRoadClearanceFn(groundRoads) {
  const CELL = 24;
  const INV_CELL = 1 / CELL;
  const segs = [];
  const grid = new Map();
  for (let i = 0; i < groundRoads.length; i++) {
    const r = groundRoads[i];
    if (!r || !r.pts || r.pts.length < 2) continue;
    const bb = computeRoadBBox(r.pts);
    if (
      bb.maxX < LIUNAN_ZONE_BOUNDS.minX - 40 ||
      bb.minX > LIUNAN_ZONE_BOUNDS.maxX + 40 ||
      bb.maxZ < LIUNAN_ZONE_BOUNDS.minZ - 40 ||
      bb.minZ > LIUNAN_ZONE_BOUNDS.maxZ + 40
    ) {
      continue;
    }
    const hw = (r.width || 8) * 0.5;
    for (let j = 0; j + 1 < r.pts.length; j++) {
      const a = r.pts[j];
      const b = r.pts[j + 1];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const l2 = dx * dx + dz * dz || 1;
      const minX = (a[0] < b[0] ? a[0] : b[0]) - hw - 18;
      const maxX = (a[0] > b[0] ? a[0] : b[0]) + hw + 18;
      const minZ = (a[1] < b[1] ? a[1] : b[1]) - hw - 18;
      const maxZ = (a[1] > b[1] ? a[1] : b[1]) + hw + 18;
      const id = segs.length;
      segs.push({
        ax: a[0],
        az: a[1],
        dx,
        dz,
        invL2: 1 / l2,
        hw,
        minX,
        maxX,
        minZ,
        maxZ,
      });
      const gx0 = Math.floor(minX * INV_CELL);
      const gx1 = Math.floor(maxX * INV_CELL);
      const gz0 = Math.floor(minZ * INV_CELL);
      const gz1 = Math.floor(maxZ * INV_CELL);
      for (let gx = gx0; gx <= gx1; gx++) {
        const rowBase = (gx + 32768) * 65536;
        for (let gz = gz0; gz <= gz1; gz++) {
          const ikey = rowBase + (gz + 32768);
          let list = grid.get(ikey);
          if (!list) {
            list = [];
            grid.set(ikey, list);
          }
          list.push(id);
        }
      }
    }
  }
  return (x, z) => {
    const gx = Math.floor(x * INV_CELL);
    const gz = Math.floor(z * INV_CELL);
    const list = grid.get((gx + 32768) * 65536 + (gz + 32768));
    if (!list) return Infinity;
    let best = Infinity;
    for (let i = 0; i < list.length; i++) {
      const s = segs[list[i]];
      if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
      let t = ((x - s.ax) * s.dx + (z - s.az) * s.dz) * s.invL2;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const d = Math.hypot(x - (s.ax + s.dx * t), z - (s.az + s.dz * t)) - s.hw;
      if (d < best) best = d;
    }
    return best;
  };
}

/* ============================================================================
 * 8. Zone C 地面立体街景、中央白蓝护栏、公交站、绿岛、路灯与 8 座龙门指路牌
 * ============================================================================ */

export function buildLiunanRoadUpgrades({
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
  const findZoneCRoads = createZoneRoadLookup(groundRoads, LIUNAN_ZONE_BOUNDS);
  const upgradeGroup = new THREE.Group();
  upgradeGroup.name = 'LiunanRoadUpgradeGroup';
  group.add(upgradeGroup);

  const solidObstacleItems = [];  // obstacle=true, extraObstacle=true (绿岛石缘与实心灌木芯、龙门立柱、树干、候车亭立柱)
  const thinBarrierItems = [];    // obstacle=true, isThinBarrier=true, extraObstacle=true (中央白蓝钢护栏、人行道护栏、防撞柱、路灯底杆)
  const overheadVisualItems = []; // obstacle=false (龙门横梁、雨棚顶盖、路灯上臂)
  const foliageItems = [];        // obstacle=false (香樟/洋紫荆树冠与修剪表层绿篱)
  const lampGlowItems = [];       // obstacle=false (纯自发光暖白 LED 灯头，0 动态光源)
  const walkableCapPos = [];      // obstacle=false, walkable=true (绿岛内缩安全顶面)
  const asphaltSeamPos = [];      // 双幅中缝平滑沥青补面（yDeck - 0.005，杜绝露底与 Z-fighting）
  const gantrySignPos = [];
  const gantrySignUv = [];

  const sampleGroundY = (x, z) => {
    const h = terrainSampler ? terrainSampler.sample(x, z) : mapCtx.sampleHeight(x, z);
    return Number.isFinite(h) ? h : 0;
  };
  const sampleRoadY = (x, z) => sampleGroundY(x, z) + 0.186;
  const queryRoadClr = buildZoneCRoadClearanceFn(groundRoads);

  // --- 8.1 构造细长白蓝烤漆钢质中央护栏 + 路口黄黑防撞导流鼻头 ---
  function emitWhiteBlueSteelGuardrail(midPts, options = {}) {
    if (!midPts || midPts.length < 2) return;
    const totalLen = polylineLength(midPts);
    if (totalLen < 12) return;
    const skipFn = options.skipFn || null;
    const step = 8.0;

    let runStart = null;
    let prevPt = null;

    function addBollardNose(pt, dirX, dirZ) {
      const y = sampleRoadY(pt.x, pt.z);
      const yaw = Math.atan2(dirX, dirZ);
      // 紧凑黄黑警示防撞柱（12 面立体柱体，obstacle=true, isThinBarrier=true）
      pushBox(thinBarrierItems, pt.x, y + 0.42, pt.z, 0.24, 0.84, 0.24, yaw, 0xf2b705);
    }

    function flushRailRun(ptsRun) {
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
          const totL = Math.hypot(nxt.x - a.x, nxt.z - a.z);
          if (totL > 40.0) break;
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
        mapCtx.isInRiver(cur.x, cur.z) ||
        isInsideStationCorePlaza(cur.x, cur.z, 4) ||
        isNearGubuStreetMouth(cur.x, cur.z) ||
        isNearLiunanSchoolGate(cur.x, cur.z, 2) ||
        roadGuard.isMedianBlockedByCrossingRoad(cur.x, cur.z, cur.fx, cur.fz, midPts.parentName || null, 2.0) ||
        (skipFn && skipFn(cur.x, cur.z));

      if (blocked) {
        if (prevPt && runStart) {
          flushRailRun(runPts);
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
        flushRailRun(runPts);
        runPts = [];
      }
      runPts.push({ x: cur.x, y: sampleRoadY(cur.x, cur.z), z: cur.z });
      prevPt = cur;
    }
    if (prevPt && runStart) {
      flushRailRun(runPts);
      addBollardNose(prevPt, prevPt.fx, prevPt.fz);
    }
  }

  // --- 8.2 构造白色人行道防跨越护栏（沿外侧路缘，定时留宽敞行人开口，合并共线直段减面！） ---
  function emitSidewalkPedestrianRailing(road, options = {}) {
    const pts = road.pts;
    const totalLen = polylineLength(pts);
    if (totalLen < 32) return;
    const hw = (road.width || 9) * 0.5;
    const edgeOff = hw + 0.32;
    const step = 4.8;
    const skipFn = options.skipFn || null;

    function flushSidewalkRun(runPts) {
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
          pushBox(thinBarrierItems, mx, ym + 0.56, mz, 0.075, 0.60, sl + 0.04, yaw, 0xeef3f8, pitch);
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
      if (d % 32 > 25) {
        flushSidewalkRun(runPts);
        runPts = [];
        continue;
      }
      const p = samplePolylinePoint(pts, d);
      if (!p) {
        flushSidewalkRun(runPts);
        runPts = [];
        continue;
      }
      const rx = p.x + p.rx * edgeOff;
      const rz = p.z + p.rz * edgeOff;
      if (
        mapCtx.isInRiver(rx, rz) ||
        isInsideStationCorePlaza(rx, rz, 5) ||
        isNearGubuStreetMouth(rx, rz) ||
        isNearLiunanSchoolGate(rx, rz, 4) ||
        !roadGuard.isPointClearOfOtherRoads(rx, rz, road.id, 0.65) ||
        (skipFn && skipFn(rx, rz))
      ) {
        flushSidewalkRun(runPts);
        runPts = [];
        continue;
      }
      const y = sampleRoadY(rx, rz) + 0.15;
      if (runPts.length > 0) {
        const last = runPts[runPts.length - 1];
        if (Math.hypot(rx - last.x, rz - last.z) >= 7.0) {
          flushSidewalkRun(runPts);
          runPts = [];
        }
      }
      runPts.push({ x: rx, y, z: rz });
    }
    flushSidewalkRun(runPts);
  }

  // --- 8.3 双幅大道无缝中缝沥青补面 + 中心线提取 ---
  function pairDualRibbonsAndEnhance(roadsA, roadsB, opts = {}) {
    const midLines = [];
    for (const itemA of roadsA) {
      const pA = itemA.road.pts;
      const lenA = polylineLength(pA);
      if (lenA < 25) continue;
      const step = 9.0;
      const midPts = [];
      for (let d = 0; d <= lenA; d += step) {
        const sp = samplePolylinePoint(pA, Math.min(lenA, d));
        if (!sp) continue;
        // 寻找最近的配对道路点
        let best = null;
        for (const itemB of roadsB) {
          const pr = projectPointOnPolyline(sp.x, sp.z, itemB.road.pts);
          if (pr.dist < (opts.maxSep || 18.0) && (!best || pr.dist < best.dist)) {
            best = { ...pr, roadB: itemB.road };
          }
        }
        if (!best || best.dist < 4.5) continue;
        const mx = (sp.x + best.x) * 0.5;
        const mz = (sp.z + best.z) * 0.5;
        midPts.push([mx, mz, best.dist, itemA.road.width || 9, best.roadB.width || 9]);
      }

      // 将连续中心点切片并补齐无缝沥青中缝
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

    for (const run of midLines) {
      // 补齐中缝无缝沥青（防止双幅间露绿地或地砖）
      if (opts.fillSeam !== false) {
        for (let i = 0; i + 1 < run.length; i++) {
          const a = run[i];
          const b = run[i + 1];
          const sl = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (sl < 0.2 || sl > 12) continue;
          const sep = (a[2] + b[2]) * 0.5;
          const halfCombined = ((a[3] + a[4]) * 0.25 + (b[3] + b[4]) * 0.25) * 0.5;
          const gapW = Math.max(1.2, sep - halfCombined * 1.45 + 1.4);
          if (gapW > 9.0) continue;
          const fx = (b[0] - a[0]) / sl;
          const fz = (b[1] - a[1]) / sl;
          const rx = -fz;
          const rz = fx;
          const yA = sampleRoadY(a[0], a[1]) - 0.005;
          const yB = sampleRoadY(b[0], b[1]) - 0.005;
          pushStripLocal(asphaltSeamPos, a, b, rx, rz, rx, rz, yA, yB, 0, gapW * 0.5);
        }
      }

      if (opts.guardrail !== false) {
        emitWhiteBlueSteelGuardrail(
          run.map((p) => [p[0], p[1]]),
          { skipFn: opts.guardrailSkipFn }
        );
      }
    }
    return midLines;
  }

  // 1) 飞鹅二路（r#1323 WB <-> r#1324 EB, Pose 2 核心！）
  const feie2WB = findZoneCRoads((r, bb) => r.name === '飞鹅二路' && r.pts[0][0] > r.pts[r.pts.length - 1][0] && bb.maxX < -590);
  const feie2EB = findZoneCRoads((r, bb) => r.name === '飞鹅二路' && r.pts[0][0] < r.pts[r.pts.length - 1][0] && bb.maxX < -590);
  pairDualRibbonsAndEnhance(feie2WB, feie2EB, {
    maxSep: 14.0,
    guardrailSkipFn: (x, z) => x > -636 || x < -1356 || (x >= -815 && x <= -772),
  });
  for (const item of [...feie2WB, ...feie2EB]) {
    emitSidewalkPedestrianRailing(item.road, {
      skipFn: (x, z) => (x >= -885 && x <= -825) || (x >= -815 && x <= -770), // 留出谷埠街公交港湾与谷埠街北口
    });
  }

  // 2) 飞鹅路主双幅（东段 r#1092/1314 Pose 3 核心、中段 r#1729/1721、中西 r#642/1091、西段 r#954/955/644/776）
  const feieMainWB = findZoneCRoads(
    (r, bb) =>
      r.name === '飞鹅路' &&
      r.coreProfile?.oneWay &&
      (r.kind === 'primary' || bb.maxX <= -2250) &&
      r.pts[0][0] > r.pts[r.pts.length - 1][0]
  );
  const feieMainEB = findZoneCRoads(
    (r, bb) =>
      r.name === '飞鹅路' &&
      r.coreProfile?.oneWay &&
      (r.kind === 'primary' || bb.maxX <= -2250) &&
      r.pts[0][0] < r.pts[r.pts.length - 1][0]
  );
  pairDualRibbonsAndEnhance(feieMainWB, feieMainEB, {
    maxSep: 22.0,
    guardrailSkipFn: (x, z) =>
      (x >= -1768 && x <= -1668) || // 飞鹅立交核心净空
      (x >= -2280 && x <= -2238) || // 飞鹅路×鹅山路路口净空
      (x >= -2390 && x <= -2340) || // 小桥口净空
      x < -2475 ||                  // 西接近柳州站改为白色斜纹导流带（无铁栏阻挡站前导流）
      x > -1388,
  });
  for (const item of [...feieMainWB, ...feieMainEB]) {
    emitSidewalkPedestrianRailing(item.road, {
      skipFn: (x, z) =>
        (x >= -1765 && x <= -1645) ||
        (x >= -1510 && x <= -1440) ||
        (x >= -2565 && x <= -2485),
    });
  }

  // 3) 鱼峰路双幅（r#680 NB <-> r#1914 SB）
  const yufengNB = findZoneCRoads((r) => r.name === '鱼峰路' && r.pts[0][1] > r.pts[r.pts.length - 1][1]);
  const yufengSB = findZoneCRoads((r) => r.name === '鱼峰路' && r.pts[0][1] < r.pts[r.pts.length - 1][1]);
  pairDualRibbonsAndEnhance(yufengNB, yufengSB, {
    maxSep: 15.0,
    guardrailSkipFn: (x, z) => z < 922 || z > 1185,
  });

  // 4) 红光路地面双幅（r#1082/1090 SB <-> r#1084/1103 NB）
  const hongguangSB = findZoneCRoads((r) => r.name === '红光路' && r.coreProfile?.oneWay && r.pts[0][1] < r.pts[r.pts.length - 1][1]);
  const hongguangNB = findZoneCRoads((r) => r.name === '红光路' && r.coreProfile?.oneWay && r.pts[0][1] > r.pts[r.pts.length - 1][1]);
  pairDualRibbonsAndEnhance(hongguangSB, hongguangNB, {
    maxSep: 25.0,
    fillSeam: false, // 桥下多为桥墩/绿化空间，不硬铺宽缝沥青
    guardrailSkipFn: (x, z) => (z >= 815 && z <= 1015) || z < 595 || z > 1210,
  });

  // 5) 鹅山路双幅（r#1505/915 <-> r#1506/916）
  const eshanA = findZoneCRoads((r) => r.name === '鹅山路' && r.coreProfile?.oneWay && r.pts[0][1] < r.pts[r.pts.length - 1][1]);
  const eshanB = findZoneCRoads((r) => r.name === '鹅山路' && r.coreProfile?.oneWay && r.pts[0][1] > r.pts[r.pts.length - 1][1]);
  pairDualRibbonsAndEnhance(eshanA, eshanB, {
    maxSep: 20.0,
    guardrailSkipFn: (x, z) => z > 240 || z < -420,
  });

  // 6) 城站路南双幅（r#1926 <-> r#2034）
  const chengzhanA = findZoneCRoads((r, bb) => r.name === '城站路' && bb.minZ >= 1670 && r.pts[0][1] > r.pts[r.pts.length - 1][1]);
  const chengzhanB = findZoneCRoads((r, bb) => r.name === '城站路' && bb.minZ >= 1670 && r.pts[0][1] < r.pts[r.pts.length - 1][1]);
  pairDualRibbonsAndEnhance(chengzhanA, chengzhanB, {
    maxSep: 15.0,
    guardrailSkipFn: (x, z) => z < 1705 || z > 1975,
  });

  // 7) 火车站东南接驳双幅（r#1726 <-> r#2013）
  const stationSeA = findZoneCRoads((r, bb) => !r.name && r.coreProfile?.oneWay && bb.minX >= -2700 && bb.maxX <= -2595 && bb.minZ >= 722 && bb.maxZ <= 860 && r.pts[0][1] < r.pts[r.pts.length - 1][1]);
  const stationSeB = findZoneCRoads((r, bb) => !r.name && r.coreProfile?.oneWay && bb.minX >= -2700 && bb.maxX <= -2595 && bb.minZ >= 722 && bb.maxZ <= 860 && r.pts[0][1] > r.pts[r.pts.length - 1][1]);
  pairDualRibbonsAndEnhance(stationSeA, stationSeB, {
    maxSep: 14.0,
    guardrailSkipFn: (x, z) => z < 752 || z > 830,
  });

  // --- 8.4 精准多车道地面转向箭头（飞鹅二路、飞鹅路、火车站弧形环路、鱼峰路、鹅山路） ---
  const arrowYFn = (x, z) => sampleRoadY(x, z) + 0.032;

  function emitMultiLaneArrowsOnRoad(road, distList, laneKinds, scale = 1.0) {
    const totalLen = polylineLength(road.pts);
    const hw = (road.width || 9) * 0.5;
    const bias = road.coreProfile?.laneBiasOuter || 0;
    const lanes = laneKinds.length;
    const usableW = Math.max(4.6, hw * 2 - 0.72);
    const startOff = -usableW * 0.5 + bias;
    const laneW = usableW / lanes;

    for (const d of distList) {
      const dd = d >= 0 ? d : totalLen + d;
      if (dd < 12 || dd > totalLen - 12) continue;
      const p = samplePolylinePoint(road.pts, dd);
      if (!p) continue;
      if (mapCtx.isInRiver(p.x, p.z)) continue;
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
            source: 'liunan_manual',
          })
        ) {
          continue;
        }
        pushDirectionalArrow(buckets.markingWhite, ax, az, p.fx, p.fz, p.rx, p.rz, kind, arrowYFn, scale);
      }
    }
  }

  // 飞鹅二路 Pose 2 视角：东口驶向谷埠街/飞鹅立交 + 东向驶向柳江大桥
  for (const item of feie2WB) {
    if (polylineLength(item.road.pts) > 200) {
      emitMultiLaneArrowsOnRoad(item.road, [42, 130, 260, 420, -110, -34], ['SL', 'S', 'SR'], 0.88);
    }
  }
  for (const item of feie2EB) {
    if (polylineLength(item.road.pts) > 200) {
      emitMultiLaneArrowsOnRoad(item.road, [45, 220, 460, -135, -52, -26], ['L', 'S', 'SR'], 0.88);
    }
  }

  // 飞鹅路主双幅（含 Pose 3 镜头前方 3-4 车道清晰转向箭头！）
  for (const item of [...feieMainWB, ...feieMainEB]) {
    const len = polylineLength(item.road.pts);
    if (len < 75) continue;
    const ds = len > 200 ? [38, len * 0.45, -82, -32] : [28, -28];
    emitMultiLaneArrowsOnRoad(item.road, ds, ['L', 'S', 'SR'], 0.92);
  }

  // 柳州火车站东广场弧形落客环路（r#645 & r#763，Pose 4 镜头前景！）+ 宽斑马线
  const stationLoops = findZoneCRoads(
    (r, bb) => !r.name && r.coreProfile?.oneWay && bb.minX >= -2755 && bb.maxX <= -2595 && bb.minZ >= 475 && bb.maxZ <= 740 && polylineLength(r.pts) > 100
  );
  for (const item of stationLoops) {
    const len = polylineLength(item.road.pts);
    emitMultiLaneArrowsOnRoad(item.road, [38, len * 0.36, len * 0.62, -45], ['SL', 'S', 'SR'], 0.84);
    // 在东广场正口弧顶（d ≈ len * 0.72 或 0.28）绘 1 条醒目宽人行斑马线，衔接站前圆环广场与出租车上客区
    const cwDist = item.road.width >= 10.0 ? len * 0.22 : len * 0.76;
    const cp = samplePolylinePoint(item.road.pts, cwDist);
    if (cp) {
      const cwW = item.road.width - 0.5;
      const stripeCount = Math.max(5, Math.floor(cwW / 0.85));
      for (let s = 0; s < stripeCount; s++) {
        const off = -cwW * 0.5 + (s + 0.5) * (cwW / stripeCount);
        const sx = cp.x + cp.rx * off;
        const sz = cp.z + cp.rz * off;
        pushOrientedRect(buckets.markingWhite, sx, sz, cp.fx, cp.fz, cp.rx, cp.rz, 0.24, 2.2, arrowYFn);
      }
      if (markingCtx?.crosswalkIndex?.addBox) {
        markingCtx.crosswalkIndex.addBox({
          x: cp.x,
          z: cp.z,
          ux: cp.fx,
          uz: cp.fz,
          rx: cp.rx,
          rz: cp.rz,
          halfW: cwW * 0.5 + 0.2,
          uMin: -2.4,
          uMax: 2.4,
        });
      }
    }
  }

  // 鱼峰路、鹅山路多车道箭头
  for (const item of [...yufengNB, ...yufengSB, ...eshanA, ...eshanB]) {
    const len = polylineLength(item.road.pts);
    if (len < 120) continue;
    emitMultiLaneArrowsOnRoad(item.road, [42, len * 0.55, -36], ['SL', 'S', 'SR'], 0.88);
  }

  // --- 8.5 港湾式黄色公交标线 + 现代钢玻候车亭 + 柳州站外侧雨棚出租车/公交上客通道 ---
  function buildModernBusOrTaxiShelter(cx, cz, fx, fz, rx, rz, lengthM, isTaxiCanopy = false) {
    const y = sampleRoadY(cx, cz) + 0.14;
    const yaw = Math.atan2(fx, fz);
    const depth = isTaxiCanopy ? 2.55 : 1.75;
    const h = isTaxiCanopy ? 3.25 : 2.75;
    const accentHex = isTaxiCanopy ? 0x1664c0 : 0x1e74cf;

    // 路边黄色港湾标线（沿车道外侧边缘）
    const laneEdgeX = cx - rx * (depth * 0.5 + 1.05);
    const laneEdgeZ = cz - rz * (depth * 0.5 + 1.05);
    pushOrientedRect(buckets.markingYellow, laneEdgeX, laneEdgeZ, fx, fz, rx, rz, 0.14, lengthM * 0.62, arrowYFn);
    // 港湾前后斜框线
    for (const endSign of [-1, 1]) {
      const ex = laneEdgeX + fx * (lengthM * 0.62) * endSign;
      const ez = laneEdgeZ + fz * (lengthM * 0.62) * endSign;
      pushOrientedRect(buckets.markingYellow, ex + rx * 0.65, ez + rz * 0.65, rx, rz, -fx, -fz, 0.13, 0.72, arrowYFn);
    }

    // 站亭竖向立柱（obstacle=true, isThinBarrier=true, extraObstacle=true）
    const colCount = Math.max(3, Math.round(lengthM / 3.8) + 1);
    for (let i = 0; i < colCount; i++) {
      const t = i / (colCount - 1) - 0.5;
      const px = cx + fx * (t * (lengthM - 0.8)) + rx * (depth * 0.38);
      const pz = cz + fz * (t * (lengthM - 0.8)) + rz * (depth * 0.38);
      pushBox(thinBarrierItems, px, y + h * 0.5, pz, 0.14, h, 0.14, yaw, 0xd9e1ea);
      // 柱脚不锈钢墩
      pushBox(thinBarrierItems, px, y + 0.12, pz, 0.24, 0.24, 0.24, yaw, 0x4b5563);
    }

    // 站亭后背透明灯箱/站牌栏（留出人行道后侧通行空间）
    pushBox(solidObstacleItems, cx + rx * (depth * 0.42), y + 1.32, cz + rz * (depth * 0.42), 0.16, 1.48, lengthM * 0.58, yaw, 0xe8f1fa);
    // 顶部金属遮阳棚（高于 2.75m，不构成地面碰撞）
    pushBox(overheadVisualItems, cx, y + h + 0.08, cz, depth + 0.35, 0.16, lengthM + 0.6, yaw, 0xf2f6fa);
    pushBox(overheadVisualItems, cx - rx * (depth * 0.52), y + h + 0.10, cz - rz * (depth * 0.52), 0.14, 0.24, lengthM + 0.62, yaw, accentHex);
    // 棚底暖白 LED 节能灯带（0 动态光源）
    pushBox(lampGlowItems, cx, y + h - 0.02, cz, 0.22, 0.04, lengthM * 0.84, yaw, 0xfff4d6);

    // 候车长凳（低矮薄实体 obstacle=true, isThinBarrier=true）
    if (!isTaxiCanopy) {
      addBench(upgradeGroup, cx + rx * (depth * 0.14), y + 0.51, cz + rz * (depth * 0.14), Math.atan2(-rx, -rz), lengthM * 0.44, '候车长椅');
      pushBox(thinBarrierItems, cx + rx * (depth * 0.14), y + 0.46, cz + rz * (depth * 0.14), 0.44, 0.10, lengthM * 0.44, yaw, 0xb98a58);
      for (const ls of [-0.18, 0.18]) {
        pushBox(thinBarrierItems, cx + rx * (depth * 0.14) + fx * lengthM * ls, y + 0.22, cz + rz * (depth * 0.14) + fz * lengthM * ls, 0.36, 0.44, 0.08, yaw, 0x3b4450);
      }
    }
  }

  function placeShelterOnRoad(roadsList, targetX, targetZ, lengthM, isTaxiCanopy = false, extraOut = 2.1) {
    let best = null;
    for (const item of roadsList) {
      const pr = projectPointOnPolyline(targetX, targetZ, item.road.pts);
      if (!best || pr.dist < best.dist) {
        best = { ...pr, road: item.road };
      }
    }
    if (!best || best.dist > 35) return;
    const rx = -best.fz;
    const rz = best.fx;
    const hw = (best.road.width || 9) * 0.5;
    const sx = best.x + rx * (hw + extraOut);
    const sz = best.z + rz * (hw + extraOut);
    if (isInsideStationCorePlaza(sx, sz, 3.0) || isNearLiunanSchoolGate(sx, sz, 6.0)) return;
    if (!roadGuard.isShelterFootprintClear(sx, sz, best.fx, best.fz, rx, rz, lengthM, 2.0, 0.5)) return;
    buildModernBusOrTaxiShelter(sx, sz, best.fx, best.fz, rx, rz, lengthM, isTaxiCanopy);
  }

  // 谷埠街商城北站 & 南站（飞鹅二路 Pose 2 前方）
  placeShelterOnRoad(feie2WB, -855, 868, 12.0, false, 2.0);
  placeShelterOnRoad(feie2EB, -860, 878, 12.0, false, 2.0);
  // 飞鹅商城 / 新时代商业港站（飞鹅路 Pose 3 两侧）
  placeShelterOnRoad(feieMainWB, -1480, 965, 13.5, false, 2.1);
  placeShelterOnRoad(feieMainEB, -1485, 976, 13.5, false, 2.1);
  // 柳州火车站外侧出租车/公交上客雨棚（严格位于 r#763 东外侧与飞鹅路西 r#776 南外侧，100% 避开东广场核心！）
  const stationOuterLoop = stationLoops.filter((item) => item.road.width >= 10.0);
  placeShelterOnRoad(stationOuterLoop, -2676, 682, 16.0, true, 2.45);
  placeShelterOnRoad(stationOuterLoop, -2708, 622, 14.0, true, 2.45);
  placeShelterOnRoad(feieMainEB, -2520, 748, 15.0, true, 2.35);

  // --- 8.6 飞鹅立交四象限匝道环内实心花岗岩树池绿岛（严格经净空核验，curbH=0.46m + 实心灌木芯 +0.86m） ---
  const feieGreenIslands = [
    { x: -1673, z: 845, r: 6.2 },  // 东北匝道绿岛（净距道路 10.7m、建筑 10.1m）
    { x: -1787, z: 861, r: 7.4 },  // 西北匝道绿岛（净距道路 18.8m、建筑 10.8m）
    { x: -1605, z: 1019, r: 9.2 }, // 东南匝道大绿岛（净距道路 46.5m、建筑 37.9m，Pose 3 左侧近景！）
    { x: -1783, z: 1017, r: 8.6 }, // 西南匝道大绿岛（净距道路 35.0m、建筑 35.3m）
  ];

  const realisticTrees = [];
  function addCamphorOrBauhiniaTree(tx, ty, tz, scale = 1.0, isBauhinia = false) {
    realisticTrees.push({
      x: tx,
      y: ty,
      z: tz,
      scale: scale * 1.02,
      species: isBauhinia ? 'bauhinia' : 'camphor',
    });
  }

  for (let idx = 0; idx < feieGreenIslands.length; idx++) {
    const isl = feieGreenIslands[idx];
    const roadClr = queryRoadClr(isl.x, isl.z);
    const safeR = Math.min(isl.r, Math.max(0, roadClr - 2.4));
    if (safeR < 3.6) continue;

    const yBase = sampleGroundY(isl.x, isl.z) + 0.05;
    const curbH = 0.46;
    const hedgeCoreH = 1.26; // > 跳跃顶点+0.24m (1.142m)，彻底阻断步行与起跳穿入！

    // 1) 外圈花岗岩实心路缘 + 内部实心土层与实心灌木芯 + 十字实心隔板（obstacle=true, extraObstacle=true）
    pushCyl(solidObstacleItems, isl.x, yBase + curbH * 0.5, isl.z, safeR, safeR + 0.16, curbH, 16, 0xb8bec7);
    pushCyl(solidObstacleItems, isl.x, yBase + hedgeCoreH * 0.5, isl.z, safeR - 0.30, safeR - 0.24, hedgeCoreH, 16, 0x356938);
    pushBox(solidObstacleItems, isl.x, yBase + hedgeCoreH * 0.5, isl.z, 0.38, hedgeCoreH, (safeR - 0.35) * 2, 0, 0x2f6333);
    pushBox(solidObstacleItems, isl.x, yBase + hedgeCoreH * 0.5, isl.z, (safeR - 0.35) * 2, hedgeCoreH, 0.38, 0, 0x2f6333);

    // 2) 全幅内嵌安全可行走顶面（藏于实心绿篱与叶团内，高处落下 100% 稳落不卡空腔！）
    const capR = Math.max(1.2, safeR - 0.22);
    const capY = yBase + 0.90;
    const segs = 14;
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2;
      const a1 = ((s + 1) / segs) * Math.PI * 2;
      const x0 = isl.x + Math.cos(a0) * capR;
      const z0 = isl.z + Math.sin(a0) * capR;
      const x1 = isl.x + Math.cos(a1) * capR;
      const z1 = isl.z + Math.sin(a1) * capR;
      walkableCapPos.push(isl.x, capY, isl.z, x1, capY, z1, x0, capY, z0);
    }

    // 3) 丰盈圆润多层次雕塑灌木丛 + 清雅洋紫荆/三角梅碎花簇（彻底告别平直大块粉红圆饼！）
    pushCyl(foliageItems, isl.x, yBase + 1.18, isl.z, safeR - 0.26, safeR - 0.16, 0.28, 16, 0x489146);
    const moundCols = [0x4c9b48, 0x62b453, 0x3c833e, 0x77c45e];
    const flowerCols = [0xeb8bb0, 0xf3acc6, 0xf7e7cb];
    const moundCount = Math.max(8, Math.round(safeR * 1.8));
    for (let m = 0; m < moundCount; m++) {
      const a = (m / moundCount) * Math.PI * 2 + idx * 0.45;
      const rDist = safeR * (0.44 + (m % 2) * 0.28);
      const mx = isl.x + Math.cos(a) * rDist;
      const mz = isl.z + Math.sin(a) * rDist;
      const mr = Math.min(1.90, safeR * 0.30) * (0.88 + ((m * 37) % 10) * 0.03);
      pushSphere(foliageItems, mx, yBase + 1.16 + (m % 2) * 0.12, mz, mr, moundCols[(m + idx) % moundCols.length], 0.58);
      if ((m + idx) % 3 === 0) {
        pushSphere(foliageItems, mx + Math.cos(a + 0.4) * mr * 0.35, yBase + 1.56, mz + Math.sin(a + 0.4) * mr * 0.35, mr * 0.34, flowerCols[(m + idx) % flowerCols.length], 0.62);
      }
    }

    addCamphorOrBauhiniaTree(isl.x, yBase + 0.82, isl.z, 1.15, idx % 2 === 1);
    const ringCount = safeR >= 7.0 ? 4 : 3;
    for (let t = 0; t < ringCount; t++) {
      const ang = (t / ringCount) * Math.PI * 2 + idx * 0.7;
      const tr = safeR * 0.56;
      addCamphorOrBauhiniaTree(
        isl.x + Math.cos(ang) * tr,
        yBase + 0.82,
        isl.z + Math.sin(ang) * tr,
        0.92,
        (t + idx) % 2 === 0
      );
    }
  }

  // --- 8.7 现代双臂银灰 LED 大道路灯（0 动态光源）+ 西堤路 Y 字型滨江灯 ---
  function addDoubleArmLamp(x, z, yaw, isYSilverBlue = false) {
    if (mapCtx.isInRiver(x, z) || isInsideStationCorePlaza(x, z, 3.0)) return;
    const y = sampleRoadY(x, z) + 0.12;
    const poleColor = isYSilverBlue ? 0xd2dce8 : 0xcbd3de;
    const accentColor = isYSilverBlue ? 0x2072d0 : 0x3b4858;

    // 底座与下半段实心立柱（4 边开口立杆，obstacle=true, isThinBarrier=true）
    pushCyl(thinBarrierItems, x, y + 1.90, z, 0.09, 0.16, 3.8, 4, poleColor, 0, 0, 0, true);

    // 上半段立柱与整根贯通双臂横担（>3.8m 净空，合并双臂减半横臂面数 + 2 面朝下自发光灯片！）
    const totalH = isYSilverBlue ? 7.6 : 8.4;
    pushCyl(overheadVisualItems, x, y + 3.8 + (totalH - 3.8) * 0.5, z, 0.065, 0.088, totalH - 3.8, 4, poleColor, 0, 0, 0, true);

    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const armLen = isYSilverBlue ? 1.55 : 1.95;
    const headY = y + totalH + (isYSilverBlue ? 0.14 : 0.04);
    pushBox(overheadVisualItems, x, headY + 0.03, z, armLen * 2.0 + 0.55, 0.09, 0.16, yaw, poleColor);
    for (const side of [-1, 1]) {
      const headX = x + rx * side * armLen;
      const headZ = z + rz * side * armLen;
      pushGlowQuad(lampGlowItems, headX, headY - 0.02, headZ, 0.58, 0.20, yaw, 0xfff5dc);
    }
  }

  function populateLampsAlongRoads(roadsList, spacing = 34, sideOffsetExtra = 0.85, isYSilverBlue = false, skipFn = null) {
    for (const item of roadsList) {
      const len = polylineLength(item.road.pts);
      if (len < 36) continue;
      const hw = (item.road.width || 9) * 0.5;
      for (let d = 16; d <= len - 14; d += spacing) {
        const p = samplePolylinePoint(item.road.pts, d);
        if (!p) continue;
        const lx = p.x + p.rx * (hw + sideOffsetExtra);
        const lz = p.z + p.rz * (hw + sideOffsetExtra);
        if (skipFn && skipFn(lx, lz)) continue;
        if (isNearLiunanSchoolGate(lx, lz, 3)) continue;
        if (!roadGuard.isPointClearOfAllRoads(lx, lz, 0.65)) continue;
        addDoubleArmLamp(lx, lz, Math.atan2(p.fx, p.fz), isYSilverBlue);
      }
    }
  }

  populateLampsAlongRoads([...feie2WB, ...feie2EB], 64, 0.85, false, (x, z) => isNearGubuStreetMouth(x, z));
  populateLampsAlongRoads([...feieMainWB, ...feieMainEB], 66, 0.9, false, (x, z) => x >= -1760 && x <= -1655);
  populateLampsAlongRoads(stationLoops, 58, 0.9, false, (x, z) => isInsideStationCorePlaza(x, z, 2.5) || (x >= -2648 && x <= -2618 && z >= 704 && z <= 736));
  populateLampsAlongRoads([...yufengNB, ...yufengSB], 66, 0.85, false);

  // 西堤路 Y 字型银蓝滨江路灯（Z∈[-1240..-240]）
  const xidiRoads = findZoneCRoads((r, bb) => r.name === '西堤路' && bb.minZ >= -1300 && bb.maxZ <= -100);
  populateLampsAlongRoads(xidiRoads, 70, 0.95, true, (x, z) => z < -1245 || z > -220);

  // --- 8.8 8 座真实柳南交通蓝双桁架龙门指路牌（1-DC Canvas 2D 图集，零通用错误地名） ---
  const groundGantryRows = [
    {
      // 0: Pose 2 核心（飞鹅二路东口看西）
      panels: [
        { title: '鱼峰路 / 谷埠街', sub: 'Yufeng Rd · Gubu St', arrow: '←' },
        { title: '飞鹅立交 / 柳州火车站', sub: 'Feie Interchange · Railway Sta.', arrow: '↑' },
        { title: '柳江大桥 / 城中区', sub: 'Liujiang Bridge · Chengzhong', arrow: '→' },
      ],
    },
    {
      // 1: 飞鹅二路西段
      panels: [
        { title: '新时代商业港 / 飞鹅商城', sub: 'Xinshidai Mall · Feie Market', arrow: '←' },
        { title: '飞鹅立交 / 红光大桥', sub: 'Feie Interchange · Hongguang Br.', arrow: '↑' },
        { title: '谷埠街国际商城', sub: 'Gubujie Int’l Mall', arrow: '→' },
      ],
    },
    {
      // 2: Pose 3 核心（飞鹅路东 approaching 飞鹅立交）
      panels: [
        { title: '红光路 / 汽车南站', sub: 'Hongguang Rd · South Bus Sta.', arrow: '←' },
        { title: '飞鹅立交 / 柳州火车站', sub: 'Feie Interchange · Liuzhou Sta.', arrow: '↑' },
        { title: '红光大桥 / 城中区', sub: 'Hongguang Bridge · City Center', arrow: '→' },
      ],
    },
    {
      // 3: 飞鹅路西段（飞鹅立交以西）
      panels: [
        { title: '鹅山路 / 城站路', sub: 'Eshan Rd · Chengzhan Rd', arrow: '←' },
        { title: '柳州火车站东广场', sub: 'Liuzhou Railway Station East Sq.', arrow: '↑' },
        { title: '广雅大桥 / 柳北区', sub: 'Guangya Bridge · Liubei Dist.', arrow: '→' },
      ],
    },
    {
      // 4: Pose 4 门户（火车站东广场进站环路）
      panels: [
        { title: '出租车 / 公交上客区', sub: 'Taxi & Bus Pick-up Zone', arrow: '←' },
        { title: '柳州火车站 (进站口)', sub: 'Liuzhou Railway Station', arrow: '↑' },
        { title: '鹅山路 / 广雅大桥', sub: 'Eshan Rd · Guangya Bridge', arrow: '→' },
      ],
    },
    {
      // 5: 鱼峰路（谷埠街东侧）
      panels: [
        { title: '谷埠街 / 飞鹅二路', sub: 'Gubujie · Feie 2nd Rd', arrow: '←' },
        { title: '柳江大桥 / 城中区', sub: 'Liujiang Bridge · Chengzhong', arrow: '↑' },
        { title: '鱼峰公园 / 屏山大道', sub: 'Yufeng Park · Pingshan Ave', arrow: '→' },
      ],
    },
    {
      // 6: 城站路（柳州铁一中方向）
      panels: [
        { title: '柳州铁一中 / 南站路', sub: 'Liutie No.1 High · Nanzhan Rd', arrow: '←' },
        { title: '柳州火车站', sub: 'Liuzhou Railway Station', arrow: '↑' },
        { title: '红光路 / 文笔路', sub: 'Hongguang Rd · Wenbi Rd', arrow: '→' },
      ],
    },
    {
      // 7: 鹅山路南段
      panels: [
        { title: '柳州火车站 / 飞鹅路', sub: 'Liuzhou Station · Feie Rd', arrow: '←' },
        { title: '鹅山公园 / 广雅大桥', sub: 'Eshan Park · Guangya Bridge', arrow: '↑' },
        { title: '河西路 / 潭中西路', sub: 'Hexi Rd · Tanzhong W. Rd', arrow: '→' },
      ],
    },
  ];

  const { tex: gantryTex, rows: gantryRowsCount } = createLiunanGantryAtlasTexture(groundGantryRows);

  function addGroundDoubleTrussGantry(cx, cz, yaw, spanW, rowIdx) {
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

    // 左右双钢柱（obstacle=true, extraObstacle=true，置于两侧人行道外缘，绝不占车行道！）
    for (const side of [-1, 1]) {
      const px = cx + rx * side * halfSpan;
      const pz = cz + rz * side * halfSpan;
      const py = sampleRoadY(px, pz);
      pushCyl(solidObstacleItems, px, py + (clearH + trussH) * 0.5, pz, 0.24, 0.28, clearH + trussH, 10, 0xd4dce6);
      pushBox(solidObstacleItems, px, py + 0.35, pz, 0.74, 0.70, 0.74, yaw, 0x8f9aa8);
    }

    // 顶部双层钢桁架横梁（高于 6.2m，不构成地面碰撞体）
    const beamY = y + clearH + trussH * 0.5;
    pushBox(overheadVisualItems, cx, beamY + trussH * 0.38, cz, spanW + 0.5, 0.14, 0.24, yaw, 0xdce4ee);
    pushBox(overheadVisualItems, cx, beamY - trussH * 0.38, cz, spanW + 0.5, 0.14, 0.24, yaw, 0xdce4ee);
    const braceCount = Math.max(6, Math.round(spanW / 2.2));
    for (let i = 0; i <= braceCount; i++) {
      const u = -halfSpan + (i / braceCount) * spanW;
      pushBox(overheadVisualItems, cx + rx * u, beamY, cz + rz * u, 0.09, trussH, 0.14, yaw, 0xc0cbd8);
    }

    // 交通蓝金属背板壳体 + 双面 Canvas 2D 清晰指路牌面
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
    if (!best || best.dist > 60) return;
    const rx = -best.fz;
    const rz = best.fx;
    const cx = best.x + rx * offsetToCenter;
    const cz = best.z + rz * offsetToCenter;
    if (isInsideStationCorePlaza(cx, cz, 3.0)) return;
    addGroundDoubleTrussGantry(cx, cz, Math.atan2(best.fx, best.fz), spanW, rowIdx);
  }

  // 1) Pose 2 核心龙门（飞鹅二路 X≈-712，正对 Pose 2 (-630,892) 西向视线！）
  placeGantryOnPairedRoad(feie2WB, -712, 875, 19.2, 0, -4.1);
  // 2) 飞鹅二路西段龙门（X≈-1145）
  placeGantryOnPairedRoad(feie2WB, -1145, 945, 19.2, 1, -4.1);
  // 3) Pose 3 核心龙门（飞鹅路 X≈-1616，正对 Pose 3 (-1560,956) 西向视线！）
  placeGantryOnPairedRoad(feieMainWB, -1616, 942, 23.6, 2, -4.8);
  // 4) 飞鹅路西段龙门（X≈-1875）
  placeGantryOnPairedRoad(feieMainWB, -1875, 886, 22.0, 3, -4.9);
  // 5) Pose 4 火车站门户龙门（r#763 弧形外环中段 near (-2716, 646)，远景优雅框住进站环路，绝不裁切右上角！）
  placeGantryOnPairedRoad(stationOuterLoop, -2716, 646, 14.2, 4, 0);
  // 6) 飞鹅路站前龙门（X≈-2455）
  placeGantryOnPairedRoad(feieMainWB, -2455, 749, 23.2, 4, -6.5);
  // 7) 鱼峰路龙门（(-652, 1020)）
  placeGantryOnPairedRoad(yufengNB, -652, 1020, 20.6, 5, -4.8);
  // 8) 城站路龙门（(-2180, 1445)，严格避开柳铁一中校门 (-2620, 1444.7)）
  const chengzhanMain = findZoneCRoads((r, bb) => r.name === '城站路' && bb.minZ < 1600);
  placeGantryOnPairedRoad(chengzhanMain, -2180, 1445, 16.4, 6, 0);
  // 9) 鹅山路龙门（(-2825, 180)）
  placeGantryOnPairedRoad(eshanA, -2825, 180, 24.0, 7, -7.2);

  // --- 8.9 装配全部合批网格并导出 extraObstacles ---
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
    seamMesh.name = 'LiunanDualRibbonAsphaltSeam';
    seamMesh.receiveShadow = true;
    seamMesh.userData = { obstacle: false, walkable: true };
    upgradeGroup.add(seamMesh);
  }

  const solidMesh = buildMergedMesh(
    solidObstacleItems,
    'LiunanSolidObstacles',
    { roughness: 0.72, metalness: 0.14 },
    { castShadow: true, receiveShadow: true, obstacle: true, walkable: false, extraObstacle: true }
  );
  if (solidMesh) {
    upgradeGroup.add(solidMesh);
    extraObstacles.push(solidMesh);
  }

  const thinMesh = buildMergedMesh(
    thinBarrierItems,
    'LiunanThinBarriers',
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
    'LiunanOverheadVisual',
    { roughness: 0.45, metalness: 0.42 },
    { castShadow: false, receiveShadow: true, obstacle: false, walkable: false }
  );
  if (overheadMesh) upgradeGroup.add(overheadMesh);

  const foliageMesh = buildMergedMesh(
    foliageItems,
    'LiunanFoliage',
    { roughness: 0.85, metalness: 0.02 },
    { castShadow: false, receiveShadow: true, obstacle: false, walkable: false }
  );
  if (foliageMesh) {
    foliageMesh.userData.cullDetail = true;
    upgradeGroup.add(foliageMesh);
  }

  const lampGlowMesh = buildMergedMesh(
    lampGlowItems,
    'LiunanLampGlow',
    { isBasic: true, toneMapped: false, side: THREE.DoubleSide },
    { castShadow: false, receiveShadow: false, obstacle: false, walkable: false }
  );
  if (lampGlowMesh) upgradeGroup.add(lampGlowMesh);

  if (walkableCapPos.length > 0) {
    const capGeo = new THREE.BufferGeometry();
    capGeo.setAttribute('position', new THREE.Float32BufferAttribute(walkableCapPos, 3));
    capGeo.computeVertexNormals();
    const capMesh = new THREE.Mesh(
      capGeo,
      new THREE.MeshBasicMaterial({ visible: false })
    );
    capMesh.name = 'RaisedSidewalks3D_LiunanWalkableCaps';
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
    signMesh.name = 'LiunanGantrySigns';
    signMesh.castShadow = false;
    signMesh.receiveShadow = true;
    signMesh.userData = { obstacle: false, walkable: false };
    upgradeGroup.add(signMesh);
  }

  const treeGroves = mountRealisticTreeGroves(upgradeGroup, realisticTrees, {
    prefix: 'LiunanIslandTrees',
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
 * 9. Zone C 专属高架增强钩子（挂载于 ViaductAndCreekBridgeLayer.js）
 *    覆盖：红光大桥南引道 / 飞鹅立交桥（X∈[-1925..-1510], Z∈[525..1330]）
 *         广雅大桥西引道（X∈[-2535..-1995], Z∈[-1075..-1035]）
 * ============================================================================ */

export function isLiunanEnhancedViaduct(midX, midZ) {
  // 1. 红光大桥南引道 & 飞鹅立交桥全部高架与匝道
  if (midX >= -1925 && midX <= -1505 && midZ >= 525 && midZ <= 1335) return true;
  // 2. 广雅大桥西岸陆上引道（r#658/670/671/386）
  if (midX >= -2535 && midX <= -1990 && midZ >= -1075 && midZ <= -1032) return true;
  return false;
}

function isHongguangFeieViaduct(midX, midZ) {
  return midX >= -1925 && midX <= -1505 && midZ >= 525 && midZ <= 1335;
}

function isGuangyaWestViaduct(midX, midZ) {
  return midX >= -2535 && midX <= -1990 && midZ >= -1075 && midZ <= -1032;
}

/**
 * 贴合高架逐顶点 yArr 的高精度多车道标线与贴坡转向箭头（直接写入 ViaductMarkingsWhite，0 新增 Draw Call！）
 */
export function emitLiunanViaductMarkings({ viaductRecords, markWhitePos }) {
  if (!viaductRecords || viaductRecords.length === 0) return;

  for (const rec of viaductRecords) {
    const { v, deckL, deckR, wallOk } = rec;
    const pts = v.pts;
    const segCount = pts.length - 1;
    if (segCount < 1) continue;
    const halfW = v.width * 0.5;
    const isGuangya = halfW >= 5.5;
    const lanes = isGuangya ? 3 : 2;
    const usableW = Math.max(4.4, v.width - 0.68);
    const laneW = usableW / lanes;

    // 贴坡高程采样器：在局部相邻折线段窗口内精确投影插值 v.yArr，杜绝凸竖曲线（如红光南引道坡顶）箭头沉陷或悬空！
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
        // 两段贴坡箭杆（[-1.97..-0.42] 与 [-0.42..+1.13]），跨越竖曲线坡顶亦 100% 严丝合缝零沉陷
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

    let arrowAccum = 28;

    for (let i = 0; i < segCount; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const segLen = v.cumLen[i + 1] - v.cumLen[i];
      if (segLen < 0.15) continue;
      const midX = (a[0] + b[0]) * 0.5;
      const midZ = (a[1] + b[1]) * 0.5;
      if (!isLiunanEnhancedViaduct(midX, midZ)) continue;

      const rx0 = v.nxArr[i];
      const rz0 = v.nzArr[i];
      const rx1 = v.nxArr[i + 1];
      const rz1 = v.nzArr[i + 1];
      const ya = v.yArr[i] + 0.030;
      const yb = v.yArr[i + 1] + 0.030;

      // 1) 左右白色连续边缘实线（紧贴护栏内侧 0.24m，清晰界定车道宽度）
      for (const side of [-1, 1]) {
        if (wallOk[String(side)][i] === 1) {
          pushStripLocal(markWhitePos, a, b, rx0, rz0, rx1, rz1, ya, yb, side * (halfW - 0.24), 0.095);
        }
      }

      // 2) 清晰单向车道白虚线（红光/飞鹅双幅各 2 车道 = 4 车道高架；广雅西双幅各 3 车道 = 6 车道高架）
      const phase = v.cumLen[i] % 9.5;
      if (phase < 4.0) {
        for (let k = 1; k < lanes; k++) {
          const off = -usableW * 0.5 + k * laneW;
          pushStripLocal(markWhitePos, a, b, rx0, rz0, rx1, rz1, ya, yb, off, 0.105);
        }
      }

      // 3) 逐顶点贴坡高架导向箭头（适配高架 <=2.3m 加密采样，局部邻域多段插值 v.yArr，杜绝沉陷与逆向！）
      arrowAccum += segLen;
      if (arrowAccum >= 58 && segLen >= 0.45 && v.cumLen[i] > 16 && v.totalLen - v.cumLen[i + 1] > 16) {
        // 避开急弯匝道尖点：要求局部前后切向顺直（dot >= 0.94）
        const iPrev = Math.max(0, i - 2);
        const iNext = Math.min(segCount, i + 3);
        const pdx = pts[i][0] - pts[iPrev][0];
        const pdz = pts[i][1] - pts[iPrev][1];
        const ndx = pts[iNext][0] - pts[i + 1][0];
        const ndz = pts[iNext][1] - pts[i + 1][1];
        const pL = Math.hypot(pdx, pdz);
        const nL = Math.hypot(ndx, ndz);
        const smoothCurve = pL < 0.1 || nL < 0.1 || (pdx * ndx + pdz * ndz) / (pL * nL) >= 0.94;
        if (smoothCurve) {
          arrowAccum %= 58;
          const fx = (b[0] - a[0]) / segLen;
          const fz = (b[1] - a[1]) / segLen;
          const rx = -fz;
          const rz = fx;

          for (let k = 0; k < lanes; k++) {
            const off = -usableW * 0.5 + (k + 0.5) * laneW;
            const ax = midX + rx * off;
            const az = midZ + rz * off;
            const kind = lanes === 3 && k === 2 ? 'SR' : 'S';
            pushViaductSlopedArrow(ax, az, fx, fz, rx, rz, kind, i, 0.94);
          }
        }
      }
    }
  }
}

/**
 * 构建 Zone C 标志性高架设施（钴蓝色声屏障隔音屏、内侧白蓝防撞反光带、单臂高架 LED 路灯与 3 座跨高架蓝色龙门牌）
 */
export function buildLiunanViaductFixtures({ viaductRecords, subGroup }) {
  if (!viaductRecords || viaductRecords.length === 0) return;

  const acousticPostItems = [];    // obstacle=true, isThinBarrier=true, extraObstacle=true（隔音屏钢立柱、横梁、路灯基杆、龙门立柱）
  const bluePanelItems = [];       // obstacle=true, isThinBarrier=true, extraObstacle=true（标志性通透钴蓝隔音屏亚克力板）
  const overheadItems = [];        // obstacle=false（高架路灯曲臂、龙门高空横梁、内侧白蓝反光警示带）
  const lampGlowItems = [];        // obstacle=false（纯自发光 LED 灯头，0 动态光源）
  const gantrySignPos = [];
  const gantrySignUv = [];

  const viaductGantryRows = [
    {
      // 0: Pose 5 核心高架龙门（红光大桥南引道 Z≈588，面朝北行车辆！）
      panels: [
        { title: '飞鹅路 / 谷埠街', sub: 'Feie Rd · Gubujie', arrow: '←' },
        { title: '红光大桥 / 城中区', sub: 'Hongguang Bridge · Chengzhong', arrow: '↑' },
        { title: '广雅路 / 柳北区', sub: 'Guangya Rd · Liubei Dist.', arrow: '→' },
      ],
    },
    {
      // 1: 飞鹅立交南高架龙门（Z≈1055）
      panels: [
        { title: '柳州火车站 / 鹅山路', sub: 'Liuzhou Station · Eshan Rd', arrow: '←' },
        { title: '红光大桥 / 飞鹅立交', sub: 'Hongguang Br. · Feie Interchange', arrow: '↑' },
        { title: '谷埠街 / 柳江大桥', sub: 'Gubujie · Liujiang Bridge', arrow: '→' },
      ],
    },
    {
      // 2: 广雅大桥西引道高架龙门（X≈-2210）
      panels: [
        { title: '河西路 / 潭中西路', sub: 'Hexi Rd · Tanzhong W. Rd', arrow: '←' },
        { title: '广雅大桥 / 城中区', sub: 'Guangya Bridge · City Center', arrow: '↑' },
        { title: '西堤路 / 柳江风光带', sub: 'Xidi Rd · Liujiang Riverfront', arrow: '→' },
      ],
    },
  ];
  const { tex: vGantryTex, rows: vGantryRowsCount } = createLiunanGantryAtlasTexture(viaductGantryRows);

  // 判断高架某段是否属于需要安装「钴蓝隔音屏」的紧邻居民区外侧护栏（side = +1）
  function shouldMountBlueAcousticBarrier(v, midX, midZ, clearMid) {
    if (clearMid < 1.8) return false;
    if (isGuangyaWestViaduct(midX, midZ)) {
      return midX >= -2465 && midX <= -2045;
    }
    if (!isHongguangFeieViaduct(midX, midZ)) return false;
    // 红光南引道两侧最外缘匝道（r#415 东侧 & r#416 西侧）与南北主跨靠近居民楼区段全部安装标志性钴蓝隔音屏！
    // 在 Pose 5 (Z∈[580..860]) 中，外翼匝道 r#415 (X>-1663) 与 r#416 (X<-1680) 精准位于两侧，
    // 主桥 r#18/r#548 则在 Z<590（近红光大桥头）与 Z>895（南跨）加装隔音屏，避免阻挡主匝道之间视野！
    if (midZ >= 610 && midZ <= 875) {
      const isOuterFlankWing = midX > -1664 || midX < -1678;
      return isOuterFlankWing;
    }
    return midZ >= 548 && midZ <= 1285;
  }

  // 记录已安装的跨高架龙门位置，防止双幅各自重复立龙门
  const placedGantries = { pose5: false, feieSouth: false, guangyaWest: false };

  for (const rec of viaductRecords) {
    const { v, deckL, deckR, outL, outR, wallOk, parapetHArr, wallWidthScale } = rec;
    const pts = v.pts;
    const segCount = pts.length - 1;
    if (segCount < 1) continue;

    let lampAccum = 14;
    let postAccum = 0;

    // 合并相邻连续 3 段（~5.4m）构建高架声屏障与内侧反光条，面数骤降 3 倍且曲率完全顺滑！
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

    // 1) 合并批次构建外侧钴蓝隔音屏与两侧反光警示带（步长 3 段合并为 1 块 ~5.5m 单元）
    for (const side of [-1, 1]) {
      const sk = String(side);
      let i = 0;
      let stripToggle = 0;
      while (i < segCount) {
        if (wallOk[sk][i] !== 1) {
          i++;
          continue;
        }
        const m0x = (pts[i][0] + pts[i + 1][0]) * 0.5;
        const m0z = (pts[i][1] + pts[i + 1][1]) * 0.5;
        if (!isLiunanEnhancedViaduct(m0x, m0z)) {
          i++;
          continue;
        }
        const clr0 = (v.clearArr[i] + v.clearArr[i + 1]) * 0.5;
        const isBlue = side === 1 && shouldMountBlueAcousticBarrier(v, m0x, m0z, clr0);

        // 向前最多合并 3 段同类型护栏段（约 5.5m）
        let end = i + 1;
        while (end < segCount && end - i < 3) {
          if (wallOk[sk][end] !== 1) break;
          const emx = (pts[end][0] + pts[end + 1][0]) * 0.5;
          const emz = (pts[end][1] + pts[end + 1][1]) * 0.5;
          if (!isLiunanEnhancedViaduct(emx, emz)) break;
          const eclr = (v.clearArr[end] + v.clearArr[end + 1]) * 0.5;
          const eBlue = side === 1 && shouldMountBlueAcousticBarrier(v, emx, emz, eclr);
          if (eBlue !== isBlue) break;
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
            const barrierH = 2.15;
            // 底部蓝钢基座 + 顶部银灰导声框 + 通透钴蓝亚克力声屏障主屏 + 内倾导声檐
            pushBox(acousticPostItems, mxB, yM + 0.24, mzB, 0.14, 0.48, spanL + 0.05, yawB, 0x265fa8, pitchB);
            pushBox(acousticPostItems, mxB, yM + barrierH + 0.05, mzB, 0.13, 0.10, spanL + 0.05, yawB, 0xd8e2ee, pitchB);
            pushBox(bluePanelItems, mxB, yM + 0.48 + 0.81, mzB, 0.08, 1.62, spanL + 0.03, yawB, 0x1b6ae2, pitchB);
            const midIdx = Math.floor((i + end) * 0.5);
            const inNx = -v.nxArr[midIdx];
            const inNz = -v.nzArr[midIdx];
            pushBox(bluePanelItems, mxB + inNx * 0.18, yM + barrierH + 0.24, mzB + inNz * 0.18, 0.38, 0.08, spanL + 0.03, yawB, 0x1e6ee6, pitchB);
            // 单元末端银灰工字钢立柱
            pushBox(acousticPostItems, pB[0], yB + barrierH * 0.5, pB[1], 0.15, barrierH + 0.12, 0.14, yawB, 0xcad5e2);
          } else {
            const stripeHex = stripToggle++ % 2 === 0 ? 0x1b6ad4 : 0xf0f4fa;
            pushBox(overheadItems, mxB, yM + 0.09, mzB, 0.18, 0.14, spanL + 0.04, yawB, stripeHex, pitchB);
          }
        }
        i = end;
      }
    }

    for (let i = 0; i < segCount; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const segLen = v.cumLen[i + 1] - v.cumLen[i];
      if (segLen < 0.25) continue;
      const midX = (a[0] + b[0]) * 0.5;
      const midZ = (a[1] + b[1]) * 0.5;
      if (!isLiunanEnhancedViaduct(midX, midZ)) continue;

      const ya = v.yArr[i];
      const yb = v.yArr[i + 1];
      const ym = (ya + yb) * 0.5;
      const clearMid = (v.clearArr[i] + v.clearArr[i + 1]) * 0.5;
      const pHM = (parapetHArr[i] + parapetHArr[i + 1]) * 0.5;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const yaw = Math.atan2(dx, dz);

      function parapetEdgeMid(side) {
        const pA = parapetPtAt(side, i);
        const pB = parapetPtAt(side, i + 1);
        return { mx: (pA[0] + pB[0]) * 0.5, mz: (pA[1] + pB[1]) * 0.5 };
      }

      // 3) 流线银灰单臂高架 LED 路灯（每 36m 一座，设于高架外侧或中央护栏，0 动态光源）
      lampAccum += segLen;
      if (lampAccum >= 36 && clearMid > 1.5) {
        const lampSide = wallOk['1'][i] === 1 ? 1 : wallOk['-1'][i] === 1 ? -1 : 0;
        if (lampSide !== 0) {
          lampAccum %= 36;
          const pe = parapetEdgeMid(lampSide);
          const baseY = ym + pHM;
          const poleH = 6.6;
          pushCyl(acousticPostItems, pe.mx, baseY + 1.4, pe.mz, 0.085, 0.11, 2.8, 6, 0xd2dce8);
          pushCyl(overheadItems, pe.mx, baseY + 2.8 + (poleH - 2.8) * 0.5, pe.mz, 0.065, 0.085, poleH - 2.8, 6, 0xdce4ee);
          const inNx = -lampSide * v.nxArr[i];
          const inNz = -lampSide * v.nzArr[i];
          const armL = 2.05;
          const armYaw = Math.atan2(inNx, inNz);
          pushBox(overheadItems, pe.mx + inNx * (armL * 0.5), baseY + poleH + 0.08, pe.mz + inNz * (armL * 0.5), 0.09, 0.08, armL, armYaw, 0xdce4ee);
          pushBox(overheadItems, pe.mx + inNx * armL, baseY + poleH + 0.14, pe.mz + inNz * armL, 0.24, 0.09, 0.68, armYaw, 0x2e4a70);
          pushBox(lampGlowItems, pe.mx + inNx * armL, baseY + poleH + 0.08, pe.mz + inNz * armL, 0.19, 0.04, 0.58, armYaw, 0xfff5dc);
        }
      }

      // 4) 3 座跨高架实景蓝色目的地龙门牌（严格垂直道路朝向、双幅通跨不遮挡行驶视线！）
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
          // 支柱立于护栏外缘，下半截计入 thinBarrier 碰撞体，上截计入高空视觉
          pushCyl(acousticPostItems, lx, ym + 2.0, lz, 0.22, 0.25, 4.0, 8, 0xd4dde8);
          pushCyl(overheadItems, lx, ym + 4.0 + (clearH + trussH - 4.0) * 0.5, lz, 0.20, 0.22, clearH + trussH - 4.0, 8, 0xd4dde8);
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

      // (a) Pose 5 英雄高架龙门：立于北行主桥 r#18 约 Z∈[595..612]（距 Pose 5 (-1670,675) 正前方约 68m！）
      if (
        !placedGantries.pose5 &&
        midX >= -1668 &&
        midX <= -1640 &&
        midZ >= 595 &&
        midZ <= 616 &&
        dz < 0 // 北行面向红光大桥
      ) {
        placedGantries.pose5 = true;
        // 跨越双幅主桥 r#18 + r#548（向西偏 -4.8m 跨度 18.2m）
        mountViaductGantry(0, 18.2, -4.8);
      }

      // (b) 飞鹅立交南高架龙门：Z∈[1055..1075]
      if (
        !placedGantries.feieSouth &&
        midX >= -1722 &&
        midX <= -1700 &&
        midZ >= 1052 &&
        midZ <= 1078 &&
        dz < 0
      ) {
        placedGantries.feieSouth = true;
        mountViaductGantry(1, 17.6, -4.6);
      }

      // (c) 广雅大桥西引道高架龙门：X∈[-2225..-2195]
      if (
        !placedGantries.guangyaWest &&
        isGuangyaWestViaduct(midX, midZ) &&
        midX >= -2230 &&
        midX <= -2190 &&
        dx > 0 // 东行面向广雅大桥
      ) {
        placedGantries.guangyaWest = true;
        mountViaductGantry(2, 26.8, -6.4);
      }
    }
  }

  const vGroup = new THREE.Group();
  vGroup.name = 'LiunanViaductEnhancements';

  const postMesh = buildMergedMesh(
    acousticPostItems,
    'LiunanViaductAcousticPostsObstacle',
    { roughness: 0.44, metalness: 0.45 },
    { castShadow: true, receiveShadow: true, obstacle: true, isThinBarrier: true, walkable: false, extraObstacle: true }
  );
  if (postMesh) vGroup.add(postMesh);

  const bluePanelMesh = buildMergedMesh(
    bluePanelItems,
    'LiunanViaductBlueAcousticPanels',
    { roughness: 0.22, metalness: 0.14, transparent: true, opacity: 0.80, side: THREE.DoubleSide, depthWrite: true },
    { castShadow: false, receiveShadow: true, obstacle: true, isThinBarrier: true, walkable: false, extraObstacle: true }
  );
  if (bluePanelMesh) vGroup.add(bluePanelMesh);

  const overheadMesh = buildMergedMesh(
    overheadItems,
    'LiunanViaductOverheadVisual',
    { roughness: 0.42, metalness: 0.42 },
    { castShadow: true, receiveShadow: true, obstacle: false, walkable: false }
  );
  if (overheadMesh) vGroup.add(overheadMesh);

  const glowMesh = buildMergedMesh(
    lampGlowItems,
    'LiunanViaductLampGlow',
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
    signMesh.name = 'LiunanViaductGantrySigns';
    signMesh.castShadow = false;
    signMesh.receiveShadow = true;
    signMesh.userData = { obstacle: false, walkable: false };
    vGroup.add(signMesh);
  }

  if (vGroup.children.length > 0) {
    subGroup.add(vGroup);
  }
}

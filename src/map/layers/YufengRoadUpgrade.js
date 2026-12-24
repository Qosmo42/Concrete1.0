import * as THREE from 'three';
import { mergeWithVertexColors } from '../../player/ProceduralAssetUtils.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';
import { mountRealisticTreeGroves } from '../urban/RealisticFoliageHelper.js';
import { computeRoadBBox, createZoneRoadLookup, createRoadUpgradeClearanceGuard } from './RoadUpgradeClearance.js';

/**
 * 鱼峰南岸收官片区实景道路与立体街景精修模块（Zone E: Yufeng South-Bank Road Upgrade）
 * （src/map/layers/YufengRoadUpgrade.js）
 *
 * 严格对标「大美柳州 VR 全景」（文惠桥南引道 / 驾鹤路 / 屏山大道 / 大润发 / 荣军路 / 南方花鸟市场 / 蟠龙路·窑埠古镇 / 柳石路 / 屏山×东环×西江×燎原立交）
 * 与 `geometry.json` 坐标，严格裁剪于底座边界 `X ∈ [-720, 4190], Z ∈ [-520, 1990]` 内（outOfPlinthVerts === 0），
 * 由 `RoadNetworkLayer.js` 直接挂载（零改动 `src/main.js`）：
 * 1. 屏山大道（鱼峰东西 1 号 8 车道大动脉，Pose 3 & Pose 5）：
 *    - 双向 6 机动车道 + 两侧 2 条约 2.6m 专用非机动车道，两侧连续白色烤漆钢质「机非隔离护栏」（obstacle=true, isThinBarrier=true）
 *      + 中央细长白蓝钢质护栏（路口、斑马线、广西机电、柳州八中及大润发前坪自动留口）；
 *    - 贴合 `yDeckArr` 的 3 机动车道转向箭头 + 非机动车道白色引导标线 + 现代钢玻公交候车亭 + 双臂银灰 LED 路灯。
 * 2. 荣军路（鱼峰南北 6 车道林荫主轴，Pose 2 & Pose 4 & 南方花鸟市场）：
 *    - 6 车道 + 细长白蓝钢质中央护栏（文惠桥南落坡平滑双黄线衔接，驾鹤路/屏山大道/岩村路/银桐路干脆留口）；
 *    - 两侧连续花岗岩路缘「金叶修剪绿篱机非绿化带」（curbH=0.46m + 实心灌木芯 +0.86m + 内缩顶面 + 香樟/洋紫荆行道树）
 *      + 外侧红砖质感人行道带 + 标志性白色弯曲双臂弧形路灯；
 *    - 荣军路 × 银桐路（南方花鸟市场旁）与屏山大道 × 荣军路四向醒目「红色非机动车过街通道」（#c83b2e）。
 * 3. 蟠龙路（窑埠古镇大门前 6 车道 + 白色虚线待行区）、柳石路北段（4 车道双黄实线 + 白色菱形人行横道预告标线）、
 *    驾鹤路、东环大道南段、燎原路、西江路、屏山×东环×西江×燎原立交全组地面匝道（导流三角斜纹 + 贴坡箭头）、
 *    银桐路、静兰路南段、德润路南段、白云路、静园路、天山路、箭盘路与社湾路全面精修（严守夫子路下穿文庙 0 遮挡）。
 * 4. 8 座鱼峰真实目的地交通蓝双桁架龙门指路牌（1-DC Canvas 2D 图集，全文本显式 maxWidth 防截断）。
 */

export const YUFENG_ZONE_BOUNDS = Object.freeze({
  minX: -720,
  maxX: 4190,
  minZ: -520,
  maxZ: 1990,
});

// 严格底座裁切盒（严禁生成任何超出 X>4190 或 Z>1990 的几何体）
function isInsideYufengPlinth(x, z, margin = 6) {
  return (
    x >= YUFENG_ZONE_BOUNDS.minX + margin &&
    x <= YUFENG_ZONE_BOUNDS.maxX - margin &&
    z >= YUFENG_ZONE_BOUNDS.minZ + margin &&
    z <= YUFENG_ZONE_BOUNDS.maxZ - margin
  );
}

// Zone E 全部 10 所公办学校校门 + 核心商业/文旅地标出入口净空保护（严禁护栏/立柱/行道树阻挡）
const YUFENG_PROTECTED_GATES = Object.freeze([
  { x: 2857.0, z: 1345.3, r: 22 }, // 柳州职业技术学院官塘/社湾校区 (lzpu-a)
  { x: 618.8, z: 1162.7, r: 20 },  // 广西机电技师学院 (gx-jidian-tech)
  { x: 1872.7, z: 818.6, r: 20 },  // 广西科大医学部箭盘校区 (gxust-med-jianpan)
  { x: 2068.0, z: 1214.6, r: 20 }, // 柳州市第八中学 (liuzhou-8z)
  { x: 2878.9, z: 52.9, r: 20 },   // 德润中学 (derun-ms)
  { x: -363.2, z: 1946.3, r: 20 }, // 柳州市第六中学 (liuzhou-6z)
  { x: 259.6, z: -201.1, r: 18 },  // 龙城中学 (longcheng-ms)
  { x: 2733.7, z: 635.7, r: 18 },  // 柳州八中东校区 (liuzhou-8z-east)
  { x: 230.1, z: 1596.8, r: 18 },  // 柳州市第十四中学 (liuzhou-14z)
  { x: 1362.3, z: 996.6, r: 18 },  // 柳州市第二十五中学 (liuzhou-25z)
  { x: 462.0, z: 1095.0, r: 24 },  // 小桃源/大润发屏山北前坪
  { x: 806.0, z: 1942.0, r: 26 },  // 南方花鸟市场荣军×银桐入口牌楼
  { x: 1326.0, z: -270.0, r: 20 }, // 窑埠古镇蟠龙路主牌坊口
  { x: 560.0, z: 640.0, r: 24 },   // 柳州文庙大门及夫子路下穿
]);

function isNearYufengProtectedGate(x, z, extraR = 0) {
  for (let i = 0; i < YUFENG_PROTECTED_GATES.length; i++) {
    const g = YUFENG_PROTECTED_GATES[i];
    const rr = g.r + extraR;
    const dx = x - g.x;
    const dz = z - g.z;
    if (dx * dx + dz * dz <= rr * rr) return true;
  }
  return false;
}

// 保护既有精雕地标（文庙/窑埠/马鞍山/鱼峰山/驾鹤书院/大润发主体建筑群）
function isInYufengLandmarkKeepClear(x, z) {
  if (x >= 492 && x <= 700 && z >= 394 && z <= 672) return true;   // liuzhou-wenmiao & 夫子路下穿
  if (x >= 875 && x <= 1298 && z >= -690 && z <= -145) return true; // yaobu-ancient-town 核心区
  if (x >= 325 && x <= 405 && z >= 925 && z <= 1042) return true;   // park_016 驾鹤书院
  if (x >= 402 && x <= 538 && z >= 990 && z <= 1118) return true;   // 小桃源 / 大润发主商业体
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
 * 1. Zone E 分路宽度、单向车道数、非机动车道与内侧人行道精准校准表
 * ============================================================================ */

export function getYufengRoadProfile(road) {
  if (!road || !road.path || road.path.length < 2) return null;
  if (road.bridge) return null;

  const pts = road.path;
  const bb = computeRoadBBox(pts);
  if (
    bb.maxX < YUFENG_ZONE_BOUNDS.minX ||
    bb.minX > YUFENG_ZONE_BOUNDS.maxX + 650 ||
    bb.maxZ < YUFENG_ZONE_BOUNDS.minZ ||
    bb.minZ > YUFENG_ZONE_BOUNDS.maxZ + 900
  ) {
    return null;
  }

  const name = String(road.name || '').trim();
  const len = polylineLength(pts);

  // 严守夫子路下穿文庙原样不动
  if (name === '夫子路') return null;

  // --- A. 屏山大道（8 车道大动脉：3 机动车道 + 1 外侧专用非机动车道，sep=11.8..12.9m，Pose 3 & Pose 5 核心！） ---
  // 注：r#380/718 中段北弯至 Z=1052，故 minZ 放宽至 1030 以完整覆盖东西全段！
  if (name === '屏山大道' && bb.minX >= -710 && bb.maxX <= 2470 && bb.minZ >= 1030 && bb.maxZ <= 1300) {
    if (len < 22) {
      return {
        isYufeng: true,
        width: 10.8,
        oneWay: true,
        lanes: 4,
        hasOuterBikeLane: false,
        suppressSidewalkSides: [-1, 1],
        suppressDefaultCenterGuardrail: true,
      };
    }
    return {
      isYufeng: true,
      width: 10.8,
      oneWay: true,
      lanes: 4,
      hasOuterBikeLane: true,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- B. 荣军路（文惠桥南 → 屏山大道 → 银桐路 6 车道林荫主轴，sep=13.1..13.4m，Pose 2 & Pose 4 核心！） ---
  if (name === '荣军路' && bb.minX >= 210 && bb.maxX <= 1410 && bb.minZ >= 785) {
    if (len < 24) {
      return {
        isYufeng: true,
        width: 10.6,
        oneWay: true,
        lanes: 3,
        suppressSidewalkSides: [-1, 1],
        suppressDefaultCenterGuardrail: true,
      };
    }
    return {
      isYufeng: true,
      width: 10.6,
      oneWay: true,
      lanes: 3,
      laneBiasOuter: 0.16,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- C. 驾鹤路（r#17/1980/1322/1973/1976，sep=6.9m，4 车道东西干道，Pose 2 衔接！） ---
  if (name === '驾鹤路' && bb.minX >= -620 && bb.maxX <= 265 && bb.minZ >= 825 && bb.maxZ <= 920) {
    return {
      isYufeng: true,
      width: 6.8,
      oneWay: true,
      lanes: 2,
      laneBiasOuter: 0.12,
      forceEdgeLines: true,
      suppressSidewalkSides: len < 22 ? [-1, 1] : [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- D. 蟠龙路（r#136/688/1971/1972/1983/1984，sep=8.8m，窑埠古镇前 6 车道主干道！） ---
  if (name === '蟠龙路' && bb.minX >= 1000 && bb.maxX <= 1905 && bb.maxZ <= 525) {
    return {
      isYufeng: true,
      width: 8.4,
      oneWay: true,
      lanes: 3,
      laneBiasOuter: 0.14,
      forceEdgeLines: true,
      suppressSidewalkSides: len < 25 ? [-1, 1] : [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- E. 柳石路北段（r#1150/1537/1538，sep=8.0m，VR 实景 4 车道双黄实线！） ---
  if (name === '柳石路' && bb.minX >= -810 && bb.maxX <= 75 && bb.minZ >= 1490) {
    return {
      isYufeng: true,
      width: 7.8,
      oneWay: true,
      lanes: 2,
      laneBiasOuter: 0.12,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- F. 东环大道南段（Z > -360，严守 Zone B Hedong 边界 Z <= -355！sep=12.1m，6 车道！） ---
  if (name === '东环大道' && bb.minX >= 2390 && bb.maxX <= 2475 && bb.maxZ > -355) {
    return {
      isYufeng: true,
      width: 11.4,
      oneWay: true,
      lanes: 3,
      laneBiasOuter: 0.18,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- G. 燎原路（r#1191/1192/55/497/499/1689，sep=11.7m+，6 车道！） ---
  if (name === '燎原路' && bb.minX >= 2240 && bb.maxX <= 2460 && bb.minZ >= 1265) {
    return {
      isYufeng: true,
      width: 11.2,
      oneWay: true,
      lanes: 3,
      laneBiasOuter: 0.18,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- H. 西江路（r#1960/1995/1996/2112/400/521/3/1665/1676/2134，实测建筑最小退界 9.7m -> w=9.8m 安全无穿模！） ---
  if (name === '西江路' && bb.minX >= 2410 && bb.minZ >= 235 && bb.maxZ <= 1260) {
    return {
      isYufeng: true,
      width: 9.8,
      oneWay: true,
      lanes: 3,
      laneBiasOuter: 0.15,
      forceEdgeLines: true,
      suppressSidewalkSides: len < 35 ? [-1, 1] : [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- I. 屏山×东环×西江×燎原立交无名地面匝道（r#53/54/56/308/496/542/1905/1961/1994/2111，Pose 5 核心！） ---
  if (
    !name &&
    road.kind === 'primary' &&
    bb.minX >= 2340 &&
    bb.maxX <= 2510 &&
    bb.minZ >= 1000 &&
    bb.maxZ <= 1505 &&
    len > 25
  ) {
    return {
      isYufeng: true,
      width: 8.6,
      oneWay: true,
      lanes: 2,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1, 1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- J. 银桐路（r#76/406/70/412，sep=13.1m，南方花鸟市场横向 6 车道！） ---
  if (name === '银桐路' && bb.minX >= -640 && bb.maxX <= 2070 && bb.minZ >= 1740) {
    return {
      isYufeng: true,
      width: 9.8,
      oneWay: true,
      lanes: 3,
      laneBiasOuter: 0.14,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- K. 静兰路南段 / 德润路南段 / 白云路 / 静园路（双幅分幅干道） ---
  if (name === '静兰路' && bb.minX >= 3775 && bb.maxX <= 3995 && bb.maxZ > -350) {
    return {
      isYufeng: true,
      width: 10.6,
      oneWay: true,
      lanes: 3,
      laneBiasOuter: 0.15,
      forceEdgeLines: true,
      suppressSidewalkSides: len < 65 ? [-1, 1] : [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }
  if (name === '德润路' && bb.minX >= 2995 && bb.maxX <= 3035 && bb.maxZ > -350) {
    return {
      isYufeng: true,
      width: 8.2,
      oneWay: true,
      lanes: 2,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }
  if (name === '白云路' && road.kind === 'secondary' && bb.minX >= 2020 && bb.maxX <= 2700 && bb.minZ >= 1740) {
    return {
      isYufeng: true,
      width: 9.0,
      oneWay: true,
      lanes: 2,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }
  if (name === '静园路' && bb.minX >= 2420 && bb.maxX <= 3910 && bb.minZ >= -120 && bb.maxZ <= 95) {
    return {
      isYufeng: true,
      width: 8.0,
      oneWay: true,
      lanes: 2,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- L. 天山路 / 箭盘路 / 社湾路（双向 4 车道双黄实线干道） ---
  if (name === '天山路' && bb.minX >= 775 && bb.maxX <= 1645 && bb.minZ >= 305 && bb.maxZ <= 1115 && len > 25) {
    return {
      isYufeng: true,
      width: 11.4,
      oneWay: false,
      lanes: 4,
      forceEdgeLines: true,
    };
  }
  if (name === '箭盘路' && bb.minX >= 1760 && bb.maxX <= 2060 && bb.minZ >= -385 && bb.maxZ <= 1245) {
    return {
      isYufeng: true,
      width: 12.6,
      oneWay: false,
      lanes: 4,
      forceEdgeLines: true,
    };
  }
  if (name === '社湾路' && bb.minX >= 2660 && bb.minZ >= 1165 && len > 25) {
    return {
      isYufeng: true,
      width: 11.2,
      oneWay: false,
      lanes: 4,
      forceEdgeLines: true,
    };
  }

  return null;
}

/* ============================================================================
 * 2. Zone E 畸形夹角碎斑马线抑制（保留所有主干正常斑马线！）
 * ============================================================================ */

export function shouldSuppressYufengCrosswalk(cx, cz) {
  // 1. 屏山×东环×西江×燎原多匝道立交中心分岔三角区（严防乱贴斜向碎斑马线）
  if (cx >= 2368 && cx <= 2494 && cz >= 1185 && cz <= 1295) return true;
  // 2. 屏山×荣军 11m 短连接角 r#1882/1887 内部（保留外围四向完整斑马线）
  if (cx >= 306 && cx <= 326 && cz >= 1129 && cz <= 1148) return true;
  // 3. 文惠桥南端紧贴桥台短接头 r#1979 桥头 15m 内
  if (cx >= 220 && cx <= 248 && cz >= 794 && cz <= 816) return true;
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
 * 4. Zone E 地面路段精细标线（屏山大道 3+1 机非实线分隔、单向多车道白虚线、双向双黄实线）
 * ============================================================================ */

export function emitYufengSegmentMarkings({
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
  if (!profile || !profile.isYufeng) return false;
  const midX = (a[0] + b[0]) * 0.5;
  const midZ = (a[1] + b[1]) * 0.5;
  if (!isInsideYufengPlinth(midX, midZ, 2)) return true;

  const yA = ya + markLift;
  const yB = yb + markLift;

  const emitLine = (bucket, off, halfWidth, opts = null) => {
    if (markingCtx) {
      markingCtx.emitSafeStrip(bucket, road, segIdx, a, b, rx0, rz0, rx1, rz1, yA, yB, off, halfWidth * 2, opts);
      return;
    }
    const lx = midX + (rx0 + rx1) * 0.5 * off;
    const lz = midZ + (rz0 + rz1) * 0.5 * off;
    if (footprint && footprint.isInsideOther(lx, lz, road.id, segIdx, opts?.otherMargin ?? 0.52, 1)) return;
    pushStripLocal(bucket, a, b, rx0, rz0, rx1, rz1, yA, yB, off, halfWidth);
  };

  // 1) 外侧与内侧连续白实边线（端点+中点+斑马线 OBB 全程净空校验）
  if (profile.forceEdgeLines) {
    const outerOff = halfW - 0.22;
    if (emittedSide['1']) {
      emitLine(buckets.markingWhite, outerOff, 0.075, { otherMargin: 0.52 });
    }
    if (!profile.oneWay) {
      if (emittedSide['-1']) {
        emitLine(buckets.markingWhite, -outerOff, 0.075, { otherMargin: 0.52 });
      }
    } else if (profile.suppressSidewalkSides && profile.suppressSidewalkSides.includes(-1)) {
      const innerOff = -(halfW - 0.42);
      emitLine(buckets.markingWhite, innerOff, 0.07, { otherMargin: 0.45 });
    } else if (emittedSide['-1']) {
      emitLine(buckets.markingWhite, -(halfW - 0.22), 0.075, { otherMargin: 0.52 });
    }
  }

  // 2) 双向干道（天山路、箭盘路、社湾路）：中央双黄实线 + 与箭头对齐的两侧白虚线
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

  // 3) 屏山大道专属：内侧 3 条机动车道白虚线 + 外侧 +2.65m 连续白色实线机非分隔（护栏正下方！）
  if (profile.hasOuterBikeLane) {
    emitLine(buckets.markingWhite, 2.65, 0.085, { otherMargin: 0.52 });
    const phase = distAccum % 9.2;
    if (phase < 3.8) {
      for (const off of [-2.45, 0.10]) {
        emitLine(buckets.markingWhite, off, 0.075, { otherMargin: 0.52 });
      }
    }
    return true;
  }

  // 4) 标准单向多车道干道：清晰白色多车道虚线
  const lanes = Math.max(2, profile.lanes || 3);
  const bias = profile.laneBiasOuter || 0;
  const usableW = Math.max(4.4, halfW * 2 - 0.64);
  const startOff = -usableW * 0.5 + bias;
  const laneW = usableW / lanes;
  const phase = distAccum % 9.2;
  if (phase < 3.8) {
    for (let k = 1; k < lanes; k++) {
      const off = startOff + k * laneW;
      if (Math.abs(off) >= halfW - 0.48) continue;
      emitLine(buckets.markingWhite, off, 0.075, { otherMargin: 0.52 });
    }
  }

  return true;
}

/* ============================================================================
 * 5. 合批几何与 1-DC Canvas 2D 鱼峰交通蓝龙门指路牌图集助手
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

function createYufengGantryAtlasTexture(rowsSpec) {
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
      ctx.font = 'bold 40px "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(p.title, cx, y0 + 66, colW - 28);

      ctx.fillStyle = '#d7ecff';
      ctx.font = '600 22px "PingFang SC", "Noto Sans SC", sans-serif';
      ctx.fillText(p.sub || '', cx, y0 + 112, colW - 28);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 52px sans-serif';
      ctx.fillText(p.arrow || '↑', cx, y0 + 168, colW - 28);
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
 * 7. Zone E 鱼峰全区立体街景装配
 * ============================================================================ */

export function buildYufengRoadUpgrades({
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
  const findZoneERoads = createZoneRoadLookup(groundRoads, {
    ...YUFENG_ZONE_BOUNDS, maxX: YUFENG_ZONE_BOUNDS.maxX + 650, maxZ: YUFENG_ZONE_BOUNDS.maxZ + 900,
  });
  const upgradeGroup = new THREE.Group();
  upgradeGroup.name = 'YufengRoadUpgradeGroup';
  group.add(upgradeGroup);

  const solidObstacleItems = [];  // obstacle=true, extraObstacle=true (荣军路机非绿化带石缘与实心灌木芯、龙门立柱、树干、候车亭背板)
  const thinBarrierItems = [];    // obstacle=true, isThinBarrier=true, extraObstacle=true (白蓝/纯白钢中央护栏、屏山大道机非隔离护栏、路灯下段)
  const overheadVisualItems = []; // obstacle=false (龙门横梁、候车亭顶棚、弯曲双臂灯上臂)
  const foliageItems = [];        // obstacle=false (香樟/洋紫荆树冠与金叶修剪绿篱冠层)
  const lampGlowItems = [];       // obstacle=false (纯自发光暖白 LED 灯头，0 动态光源)
  const walkableCapPos = [];      // obstacle=false, walkable=true (绿篱带内缩防卡安全顶面)
  const asphaltSeamPos = [];      // 双幅中缝平滑沥青补面
  const redCrossingPos = [];      // 荣军×银桐 & 屏山×荣军 鲜红色非机动车过街通道 (#c83b2e)
  const redBrickPos = [];         // 荣军路两侧红砖质感外侧慢行道带 (#b86452)
  const gantrySignPos = [];
  const gantrySignUv = [];

  const sampleGroundY = (x, z) => {
    const h = terrainSampler ? terrainSampler.sample(x, z) : mapCtx.sampleHeight(x, z);
    return Number.isFinite(h) ? h : 0;
  };
  const sampleRoadY = (x, z) => sampleGroundY(x, z) + 0.186;
  const arrowYFn = (x, z) => sampleRoadY(x, z) + 0.032;

  function makeRoadDeckYFn(road, lift = 0.038) {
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

  const realisticTrees = [];
  function addTree(tx, ty, tz, scale = 1.0, isBauhinia = false) {
    if (!isInsideYufengPlinth(tx, tz, 10)) return;
    realisticTrees.push({
      x: tx,
      y: ty,
      z: tz,
      scale: scale * 0.98,
      species: isBauhinia ? 'bauhinia' : 'camphor',
    });
  }

  // --- 7.1 细长白蓝/纯白烤漆钢质中央护栏 + 黄黑防撞柱鼻头 ---
  function emitCenterSteelGuardrail(midPts, options = {}) {
    if (!midPts || midPts.length < 2) return;
    const totalLen = polylineLength(midPts);
    if (totalLen < 12) return;
    const skipFn = options.skipFn || null;
    const pureWhite = Boolean(options.pureWhite);
    const step = 9.0;

    let runStart = null;
    let prevPt = null;

    function addBollardNose(pt, dirX, dirZ) {
      if (!isInsideYufengPlinth(pt.x, pt.z, 8)) return;
      const y = sampleRoadY(pt.x, pt.z);
      const yaw = Math.atan2(dirX, dirZ);
      pushBox(thinBarrierItems, pt.x, y + 0.42, pt.z, 0.24, 0.84, 0.24, yaw, 0xf2b705);
    }

    const lowerCol = pureWhite ? 0xd9e3ef : 0x1664c0;
    const postCol = pureWhite ? 0xd0dce8 : 0x1664c0;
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
          pushBox(thinBarrierItems, mx, ym + 0.46, mz, 0.11, 0.58, segL + 0.04, yaw, 0xf2f6fa, pitch);
          const nPosts = Math.max(1, Math.round(segL / 18.5));
          for (let p = 1; p <= nPosts; p++) {
            const f = p / nPosts;
            pushBox(thinBarrierItems, a.x + dx * f, a.y + (b.y - a.y) * f + 0.44, a.z + dz * f, 0.15, 0.88, 0.15, yaw, postCol);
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
        !isInsideYufengPlinth(cur.x, cur.z, 8) ||
        mapCtx.isInRiver(cur.x, cur.z) ||
        isInYufengLandmarkKeepClear(cur.x, cur.z) ||
        isNearYufengProtectedGate(cur.x, cur.z, 2) ||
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

      if (prevPt && Math.hypot(cur.x - prevPt.x, cur.z - prevPt.z) >= 13.5) {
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

  // --- 7.2 屏山大道专属：外侧连续白色烤漆钢质「机非隔离护栏」（精确压于 +2.65m 机非白实线上，合并共线直段减面！） ---
  function emitPingshanBikeLaneGuardrail(road, options = {}) {
    const pts = road.pts;
    const totalLen = polylineLength(pts);
    if (totalLen < 28) return;
    const divOff = 2.65;
    const step = 9.0;
    const skipFn = options.skipFn || null;
    const deckYFn = makeRoadDeckYFn(road, 0.0);

    function flushBikeRailRun(runPts) {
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
          pushBox(thinBarrierItems, mx, ym + 0.48, mz, 0.09, 0.54, sl + 0.04, yaw, 0xf2f6fa, pitch);
          const nPosts = Math.max(1, Math.round(sl / 18.5));
          for (let p = 0; p <= nPosts; p++) {
            const f = p / nPosts;
            pushBox(thinBarrierItems, a.x + dx * f, a.y + (b.y - a.y) * f + 0.44, a.z + dz * f, 0.12, 0.88, 0.12, yaw, 0x1968c4);
          }
        }
        i = j;
      }
    }

    let runPts = [];
    for (let d = 14; d <= totalLen - 14; d += step) {
      const p = samplePolylinePoint(pts, d);
      if (!p) {
        flushBikeRailRun(runPts);
        runPts = [];
        continue;
      }
      const rx = p.x + p.rx * divOff;
      const rz = p.z + p.rz * divOff;
      if (
        !isInsideYufengPlinth(rx, rz, 8) ||
        mapCtx.isInRiver(rx, rz) ||
        isInYufengLandmarkKeepClear(rx, rz) ||
        isNearYufengProtectedGate(rx, rz, 5) ||
        !roadGuard.isPointClearOfOtherRoads(rx, rz, road.id, 0.65) ||
        (skipFn && skipFn(rx, rz))
      ) {
        flushBikeRailRun(runPts);
        runPts = [];
        continue;
      }
      const y = deckYFn(rx, rz);
      if (runPts.length > 0) {
        const last = runPts[runPts.length - 1];
        if (Math.hypot(rx - last.x, rz - last.z) >= 13.5) {
          flushBikeRailRun(runPts);
          runPts = [];
        }
      }
      runPts.push({ x: rx, y, z: rz });
    }
    flushBikeRailRun(runPts);
  }

  // --- 7.3 荣军路专属：外侧路缘「金叶修剪绿篱机非绿化带」+ 红砖人行道带 + 香樟/洋紫荆行道树 ---
  function emitRongjunCurbedHedgeStrip(road, options = {}) {
    const pts = road.pts;
    const totalLen = polylineLength(pts);
    if (totalLen < 28) return;
    const hw = (road.width || 10.6) * 0.5;
    const hedgeOff = hw + 0.86;   // 中心位于 6.16m，内缘 5.62m，外缘 6.70m（距最近建筑 13.0m 留足 >6m 红砖道！）
    const hedgeW = 1.08;
    const brickOff = hw + 2.55;   // 外侧 2.15m 宽红砖质感人行道带（中心 7.85m）
    const brickW = 2.15;
    const step = 11.5;
    const skipFn = options.skipFn || null;
    const deckYFn = makeRoadDeckYFn(road, 0.0);

    let prev = null;
    let treeAccum = 10;
    let treeIdx = 0;

    for (let d = 14; d <= totalLen - 14; d += step) {
      const p = samplePolylinePoint(pts, d);
      if (!p) {
        prev = null;
        continue;
      }
      const hx = p.x + p.rx * hedgeOff;
      const hz = p.z + p.rz * hedgeOff;
      if (
        !isInsideYufengPlinth(hx, hz, 10) ||
        mapCtx.isInRiver(hx, hz) ||
        isInYufengLandmarkKeepClear(hx, hz) ||
        isNearYufengProtectedGate(hx, hz, 6) ||
        !roadGuard.isPointClearOfOtherRoads(hx, hz, road.id, 0.90) ||
        (skipFn && skipFn(hx, hz))
      ) {
        prev = null;
        continue;
      }
      const y = deckYFn(hx, hz);
      if (prev) {
        const dx = hx - prev.x;
        const dz = hz - prev.z;
        const sl = Math.hypot(dx, dz);
        if (sl > 0.5 && sl < 16.0 && roadGuard.isSpanClearOfOtherRoads(prev.x, prev.z, hx, hz, road.id, 0.70)) {
          const mx = (hx + prev.x) * 0.5;
          const mz = (hz + prev.z) * 0.5;
          const ym = (y + prev.y) * 0.5;
          const yaw = Math.atan2(dx, dz);
          const pitch = -Math.atan2(y - prev.y, sl);
          const fx = dx / sl;
          const fz = dz / sl;
          const rx = -fz;
          const rz = fx;

          // 1) 花岗岩实心石缘 (curbH=0.46m) + 双阶实心灌木芯（上达 +1.24m > 跳跃顶点+0.24m，彻底杜绝步行与起跳穿模！）
          pushBox(solidObstacleItems, mx, ym + 0.23, mz, hedgeW + 0.04, 0.46, sl + 0.06, yaw, 0xc3cacf, pitch);
          pushBox(solidObstacleItems, mx, ym + 0.68, mz, hedgeW - 0.20, 0.48, sl + 0.02, yaw, 0x357438, pitch);
          pushBox(solidObstacleItems, mx, ym + 1.06, mz, hedgeW - 0.36, 0.36, sl + 0.02, yaw, 0x458d40, pitch);

          // 2) 全宽内嵌安全可行走顶面（藏于实心绿篱与叶团内，高处落下 100% 稳落不卡空壳！）
          pushOrientedRect(walkableCapPos, mx, mz, fx, fz, rx, rz, (hedgeW - 0.16) * 0.48, sl * 0.49, () => ym + 0.88);

          // 3) VR 实景金叶假连翘连续圆润日漫绿篱丛（7×3 光滑上半球冠沿路向纵长饱满包裹内芯，柔和蓬松且无缝连续！）
          const segIdx = Math.floor(d / step);
          const durantaCols = [0x68ae45, 0x86c442, 0x549a41, 0x97ce50];
          const nM = Math.max(4, Math.round(sl / 2.65));
          for (let m = 0; m < nM; m++) {
            const along = ((m + 0.5) / nM - 0.5) * sl * 0.96;
            const lat = ((segIdx + m) % 2 === 0 ? 1 : -1) * 0.05;
            const mr = 0.76 + ((segIdx + m) % 3) * 0.04;
            pushSphere(foliageItems, mx + fx * along + rx * lat, ym + 0.96 + (m % 2) * 0.05, mz + fz * along + rz * lat, mr, durantaCols[(segIdx + m) % durantaCols.length], 0.76, 0.96, 1.72, yaw);
          }
          if (segIdx % 2 === 1) {
            pushSphere(foliageItems, mx + fx * 0.40, ym + 1.44, mz + fz * 0.40, 0.20, 0xf6e6c8, 0.66);
          }

          // 4) 外侧红砖质感人行道带（walkable=true, obstacle=false，稳居人行道面之上零 Z-fighting！）
          const bx0 = prev.x + rx * (brickOff - hedgeOff);
          const bz0 = prev.z + rz * (brickOff - hedgeOff);
          const bx1 = hx + rx * (brickOff - hedgeOff);
          const bz1 = hz + rz * (brickOff - hedgeOff);
          if (isInsideYufengPlinth(bx0, bz0, 8) && isInsideYufengPlinth(bx1, bz1, 8)) {
            const by0 = Math.max(prev.y, sampleRoadY(bx0, bz0)) + 0.205;
            const by1 = Math.max(y, sampleRoadY(bx1, bz1)) + 0.205;
            pushStripLocal(redBrickPos, [bx0, bz0], [bx1, bz1], rx, rz, rx, rz, by0, by1, 0, brickW * 0.5);
          }

          // 5) 每 24m 交替种植高大法桐/香樟与洋紫荆花树
          treeAccum += sl;
          if (treeAccum >= 24.0) {
            treeAccum %= 24.0;
            addTree(mx, ym + 0.82, mz, 0.96, treeIdx++ % 3 === 0);
          }
        }
      }
      prev = { x: hx, z: hz, y };
    }
  }

  // --- 7.4 双幅大道中心线配对 + 中缝无缝沥青补面 ---
  function pairDualRibbons(roadsA, roadsB, opts = {}) {
    const midLines = [];
    for (const itemA of roadsA) {
      const pA = itemA.road.pts;
      const lenA = polylineLength(pA);
      if (lenA < 22) continue;
      const step = 9.0;
      const midPts = [];
      for (let d = 0; d <= lenA; d += step) {
        const sp = samplePolylinePoint(pA, Math.min(lenA, d));
        if (!sp || !isInsideYufengPlinth(sp.x, sp.z, 4)) continue;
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

  // === 配对并构建 Zone E 全区核心主干双幅护栏、机非隔离与标线 ===

  // 1) 屏山大道（8 车道：中央纯白钢护栏 + 两侧连续纯白机非隔离护栏，严格在所有路口留口！）
  const pingshanEB = findZoneERoads((r) => r.name === '屏山大道' && r.pts[0][0] < r.pts[r.pts.length - 1][0]);
  const pingshanWB = findZoneERoads((r) => r.name === '屏山大道' && r.pts[0][0] > r.pts[r.pts.length - 1][0]);
  const pingshanSkipX = (x) =>
    (x >= -435 && x <= -400) ||  // 光明路
    (x >= -228 && x <= -182) ||  // 红锋路
    (x >= 20 && x <= 62) ||      // 岩村路
    (x >= 292 && x <= 352) ||    // 屏山×荣军十字大路口
    (x >= 445 && x <= 535) ||    // 小桃源/大润发正前坪
    (x >= 605 && x <= 652) ||    // 广西机电技师学院校门
    (x >= 790 && x <= 832) ||    // r#286
    (x >= 945 && x <= 985) ||    // r#849
    (x >= 1495 && x <= 1540) ||  // 京港路
    (x >= 1752 && x <= 1802) ||  // 箭盘路 / 白云路
    (x >= 1982 && x <= 2020) ||  // r#417
    (x >= 2050 && x <= 2090) ||  // 柳州八中校门
    (x >= 2210 && x <= 2248) ||  // 屏山大道北四巷 r#304 / r#847（紧邻 Pose 5 背后，保证 Pose 5 前方齐整起段！）
    x >= 2348 ||
    x <= -640;

  const pingshanMids = pairDualRibbons(pingshanEB, pingshanWB, { maxSep: 17.5 });
  for (const run of pingshanMids) {
    emitCenterSteelGuardrail(run.map((p) => [p[0], p[1]]), {
      pureWhite: true,
      skipFn: (x) => pingshanSkipX(x),
    });
  }
  for (const item of [...pingshanEB, ...pingshanWB]) {
    emitPingshanBikeLaneGuardrail(item.road, {
      skipFn: (x) => pingshanSkipX(x),
    });
  }

  // 2) 荣军路（文惠桥南 → 屏山大道 → 银桐路 6 车道：白蓝钢质中分护栏 + 两侧金叶修剪机非绿化带 + 红砖人行道！）
  const rongjunSB = findZoneERoads((r) => r.name === '荣军路' && r.pts[0][1] < r.pts[r.pts.length - 1][1]);
  const rongjunNB = findZoneERoads((r) => r.name === '荣军路' && r.pts[0][1] > r.pts[r.pts.length - 1][1]);
  const rongjunSkipZ = (z) =>
    z < 892 ||                    // 文惠桥南落地与驾鹤路大路口
    (z >= 1038 && z <= 1072) ||   // r#1388 支路口
    (z >= 1104 && z <= 1176) ||   // 屏山大道×荣军路大路口
    (z >= 1462 && z <= 1505) ||   // 岩村路 T 型路口（Pose 4 前方留口！）
    (z >= 1906 && z <= 1982) ||   // 银桐路×荣军路（南方花鸟市场大路口！）
    z > 1978;

  const rongjunMids = pairDualRibbons(rongjunSB, rongjunNB, { maxSep: 17.5 });
  for (const run of rongjunMids) {
    const pts2 = run.map((p) => [p[0], p[1]]);
    emitCenterSteelGuardrail(pts2, {
      skipFn: (x, z) => rongjunSkipZ(z),
    });
    // 文惠桥南落坡至驾鹤路口（Z∈[802..834]）：平滑贴坡双黄实线过渡（绝不立栏堵住文惠桥头！）
    const len = polylineLength(pts2);
    for (let d = 0; d < len - 1; d += 3.2) {
      const p0 = samplePolylinePoint(pts2, d);
      const p1 = samplePolylinePoint(pts2, Math.min(len, d + 3.2));
      if (!p0 || !p1 || p0.z < 801 || p1.z > 834) continue;
      for (const off of [-0.15, 0.15]) {
        pushStripLocal(
          buckets.markingYellow,
          [p0.x, p0.z],
          [p1.x, p1.z],
          p0.rx,
          p0.rz,
          p1.rx,
          p1.rz,
          sampleRoadY(p0.x, p0.z) + 0.036,
          sampleRoadY(p1.x, p1.z) + 0.036,
          off,
          0.105
        );
      }
    }
  }
  for (const item of [...rongjunSB, ...rongjunNB]) {
    emitRongjunCurbedHedgeStrip(item.road, {
      skipFn: (x, z) => rongjunSkipZ(z) || (z >= 890 && z <= 924) || z >= 1894,
    });
  }

  // 3) 驾鹤路（r#17/1980/1973 EB <-> r#1322/1976 WB，白蓝钢护栏）
  const jiaheEB = findZoneERoads((r) => r.name === '驾鹤路' && r.pts[0][0] < r.pts[r.pts.length - 1][0]);
  const jiaheWB = findZoneERoads((r) => r.name === '驾鹤路' && r.pts[0][0] > r.pts[r.pts.length - 1][0]);
  for (const run of pairDualRibbons(jiaheEB, jiaheWB, { maxSep: 12.0 })) {
    emitCenterSteelGuardrail(run.map((p) => [p[0], p[1]]), {
      skipFn: (x) => x > 210 || (x >= 112 && x <= 148) || (x >= -265 && x <= -225) || x < -575,
    });
  }

  // 4) 蟠龙路（窑埠古镇前 6 车道：北段双黄线过渡至南段白蓝钢护栏 + 窑埠牌坊正前「待行区」白虚线方框！）
  const panlongSB = findZoneERoads((r) => r.name === '蟠龙路' && r.pts[0][1] < r.pts[r.pts.length - 1][1]);
  const panlongNB = findZoneERoads((r) => r.name === '蟠龙路' && r.pts[0][1] > r.pts[r.pts.length - 1][1]);
  const panlongMids = pairDualRibbons(panlongSB, panlongNB, { maxSep: 14.0 });
  for (const run of panlongMids) {
    const pts2 = run.map((p) => [p[0], p[1]]);
    emitCenterSteelGuardrail(pts2, {
      skipFn: (x, z) => z < -225 || (z >= 295 && z <= 345) || z > 480,
    });
    const len = polylineLength(pts2);
    for (let d = 0; d < len - 1; d += 3.8) {
      const p0 = samplePolylinePoint(pts2, d);
      const p1 = samplePolylinePoint(pts2, Math.min(len, d + 3.8));
      if (!p0 || !p1 || p1.z > -268 || p0.z < -455) continue;
      for (const off of [-0.14, 0.14]) {
        pushStripLocal(
          buckets.markingYellow,
          [p0.x, p0.z],
          [p1.x, p1.z],
          p0.rx,
          p0.rz,
          p1.rx,
          p1.rz,
          sampleRoadY(p0.x, p0.z) + 0.036,
          sampleRoadY(p1.x, p1.z) + 0.036,
          off,
          0.10
        );
      }
    }
  }
  // 窑埠古镇大门前（1328, -268）白色虚线「待行区」方框
  function emitDashedWaitingBox(cx, cz, fx, fz, halfW, halfL, yFn) {
    const rx = -fz;
    const rz = fx;
    for (const side of [-1, 1]) {
      for (let v = -halfL + 0.55; v <= halfL - 0.45; v += 1.55) {
        pushOrientedRect(
          buckets.markingWhite,
          cx + rx * side * halfW + fx * v,
          cz + rz * side * halfW + fz * v,
          fx,
          fz,
          rx,
          rz,
          0.09,
          0.46,
          yFn
        );
      }
    }
    pushOrientedRect(buckets.markingWhite, cx + fx * halfL, cz + fz * halfL, rx, rz, -fx, -fz, 0.12, halfW, yFn);
  }
  for (const item of panlongSB) {
    const pr = projectPointOnPolyline(1328, -268, item.road.pts);
    if (pr.dist < 30) {
      const deckY = makeRoadDeckYFn(item.road, 0.038);
      emitDashedWaitingBox(pr.x, pr.z, pr.fx, pr.fz, 1.55, 5.2, deckY);
    }
  }

  // 5) 柳石路北段（Z∈[1503..1982]：VR 实景 4 车道连续双黄实线 + 醒目白色菱形人行横道预告标线 ◇！）
  const liushiSB = findZoneERoads((r) => r.name === '柳石路' && r.pts[0][1] < r.pts[r.pts.length - 1][1]);
  const liushiNB = findZoneERoads((r) => r.name === '柳石路' && r.pts[0][1] > r.pts[r.pts.length - 1][1]);
  for (const run of pairDualRibbons(liushiSB, liushiNB, { maxSep: 12.5 })) {
    const pts2 = run.map((p) => [p[0], p[1]]);
    const len = polylineLength(pts2);
    for (let d = 0; d < len - 1; d += 4.0) {
      const p0 = samplePolylinePoint(pts2, d);
      const p1 = samplePolylinePoint(pts2, Math.min(len, d + 4.0));
      if (!p0 || !p1 || !isInsideYufengPlinth(p0.x, p0.z, 8) || !isInsideYufengPlinth(p1.x, p1.z, 8)) continue;
      for (const off of [-0.14, 0.14]) {
        pushStripLocal(
          buckets.markingYellow,
          [p0.x, p0.z],
          [p1.x, p1.z],
          p0.rx,
          p0.rz,
          p1.rx,
          p1.rz,
          sampleRoadY(p0.x, p0.z) + 0.036,
          sampleRoadY(p1.x, p1.z) + 0.036,
          off,
          0.105
        );
      }
    }
  }
  function emitPedestrianDiamond(cx, cz, fx, fz, rx, rz, yFn) {
    // 规范 2.5m × 5.0m 白色空心菱形人行横道预告标线（4 条斜边）
    const hw = 0.78;
    const hl = 1.95;
    const edges = [
      [[0, hl], [hw, 0]],
      [[hw, 0], [0, -hl]],
      [[0, -hl], [-hw, 0]],
      [[-hw, 0], [0, hl]],
    ];
    for (const [pA, pB] of edges) {
      const ax = cx + rx * pA[0] + fx * pA[1];
      const az = cz + rz * pA[0] + fz * pA[1];
      const bx = cx + rx * pB[0] + fx * pB[1];
      const bz = cz + rz * pB[0] + fz * pB[1];
      const sl = Math.hypot(bx - ax, bz - az);
      if (sl < 0.1) continue;
      const efx = (bx - ax) / sl;
      const efz = (bz - az) / sl;
      pushOrientedRect(buckets.markingWhite, (ax + bx) * 0.5, (az + bz) * 0.5, efx, efz, -efz, efx, 0.105, sl * 0.52, yFn);
    }
  }
  for (const item of [...liushiSB, ...liushiNB]) {
    const len = polylineLength(item.road.pts);
    const deckY = makeRoadDeckYFn(item.road, 0.038);
    for (let d = 55; d < len - 35; d += 125) {
      const p = samplePolylinePoint(item.road.pts, d);
      if (!p || !isInsideYufengPlinth(p.x, p.z, 14)) continue;
      emitPedestrianDiamond(p.x + p.rx * -1.7, p.z + p.rz * -1.7, p.fx, p.fz, p.rx, p.rz, deckY);
      emitPedestrianDiamond(p.x + p.rx * 1.9, p.z + p.rz * 1.9, p.fx, p.fz, p.rx, p.rz, deckY);
    }
  }

  // 6) 东环大道南段 / 燎原路 / 西江路 / 银桐路 / 静兰路南 / 德润路南 / 白云路 / 静园路 双幅白蓝中央护栏
  const donghuanSB = findZoneERoads((r) => r.name === '东环大道' && r.coreProfile?.isYufeng && r.pts[0][1] < r.pts[r.pts.length - 1][1]);
  const donghuanNB = findZoneERoads((r) => r.name === '东环大道' && r.coreProfile?.isYufeng && r.pts[0][1] > r.pts[r.pts.length - 1][1]);
  for (const run of pairDualRibbons(donghuanSB, donghuanNB, { maxSep: 18.0 })) {
    emitCenterSteelGuardrail(run.map((p) => [p[0], p[1]]), {
      skipFn: (x, z) => (z >= 45 && z <= 98) || (z >= 995 && z <= 1045) || z >= 1175 || z <= -345,
    });
  }

  const liaoyuanNB = findZoneERoads((r) => r.name === '燎原路' && r.pts[0][1] > r.pts[r.pts.length - 1][1]);
  const liaoyuanSB = findZoneERoads((r) => r.name === '燎原路' && r.pts[0][1] < r.pts[r.pts.length - 1][1]);
  for (const run of pairDualRibbons(liaoyuanNB, liaoyuanSB, { maxSep: 18.0 })) {
    emitCenterSteelGuardrail(run.map((p) => [p[0], p[1]]), {
      skipFn: (x, z) => z < 1300 || (z >= 1465 && z <= 1515) || z >= 1890,
    });
  }

  const xijiangEB = findZoneERoads((r) => r.name === '西江路' && r.pts[0][0] < r.pts[r.pts.length - 1][0]);
  const xijiangWB = findZoneERoads((r) => r.name === '西江路' && r.pts[0][0] > r.pts[r.pts.length - 1][0]);
  for (const run of pairDualRibbons(xijiangEB, xijiangWB, { maxSep: 17.0 })) {
    emitCenterSteelGuardrail(run.map((p) => [p[0], p[1]]), {
      skipFn: (x) => x < 2515 || (x >= 2652 && x <= 2705) || (x >= 3930 && x <= 4010) || x > 4170,
    });
  }

  const yintongEB = findZoneERoads((r) => r.name === '银桐路' && r.pts[0][0] < r.pts[r.pts.length - 1][0]);
  const yintongWB = findZoneERoads((r) => r.name === '银桐路' && r.pts[0][0] > r.pts[r.pts.length - 1][0]);
  for (const run of pairDualRibbons(yintongEB, yintongWB, { maxSep: 17.5 })) {
    emitCenterSteelGuardrail(run.map((p) => [p[0], p[1]]), {
      skipFn: (x) => (x >= 770 && x <= 845) || x > 2005 || x < 340,
    });
  }

  const jinglanSB = findZoneERoads((r) => r.name === '静兰路' && r.coreProfile?.isYufeng && r.pts[0][1] < r.pts[r.pts.length - 1][1]);
  const jinglanNB = findZoneERoads((r) => r.name === '静兰路' && r.coreProfile?.isYufeng && r.pts[0][1] > r.pts[r.pts.length - 1][1]);
  for (const run of pairDualRibbons(jinglanSB, jinglanNB, { maxSep: 17.0 })) {
    emitCenterSteelGuardrail(run.map((p) => [p[0], p[1]]), {
      skipFn: (x, z) => z < -340 || z > 190 || (z >= -105 && z <= -35),
    });
  }

  const derunSB = findZoneERoads((r) => r.name === '德润路' && r.coreProfile?.isYufeng && r.pts[0][1] < r.pts[r.pts.length - 1][1]);
  const derunNB = findZoneERoads((r) => r.name === '德润路' && r.coreProfile?.isYufeng && r.pts[0][1] > r.pts[r.pts.length - 1][1]);
  for (const run of pairDualRibbons(derunSB, derunNB, { maxSep: 13.0 })) {
    emitCenterSteelGuardrail(run.map((p) => [p[0], p[1]]), {
      skipFn: (x, z) => (z >= 35 && z <= 95) || z < -340 || z > 445,
    });
  }

  const jingyuanEB = findZoneERoads((r) => r.name === '静园路' && r.pts[0][0] < r.pts[r.pts.length - 1][0]);
  const jingyuanWB = findZoneERoads((r) => r.name === '静园路' && r.pts[0][0] > r.pts[r.pts.length - 1][0]);
  for (const run of pairDualRibbons(jingyuanEB, jingyuanWB, { maxSep: 14.0 })) {
    emitCenterSteelGuardrail(run.map((p) => [p[0], p[1]]), {
      skipFn: (x) => x < 2465 || (x >= 2720 && x <= 2765) || (x >= 2990 && x <= 3040) || x > 3840,
    });
  }

  // --- 7.5 鲜红色非机动车过街通道（荣军路×银桐路 南方花鸟市场四向 + 屏山大道×荣军路四向，严禁多段重复叠加与切压斑马线！） ---
  const placedRedPads = [];
  function emitRedBikeCrossingPad(road, targetX, targetZ, shiftAlong = 0, bandW = 2.8) {
    const pts = road.pts;
    const totalLen = polylineLength(pts);
    if (totalLen < 38) return; // 过滤路口内部 11m 短接驳段，彻底杜绝斜向重复叠条！

    // 沿实际折线精确计算最近投影里程 dTarget
    let bestD = Infinity;
    let bestDistAlong = 0;
    let acc = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const ax = pts[i][0], az = pts[i][1];
      const dx = pts[i + 1][0] - ax, dz = pts[i + 1][1] - az;
      const l2 = dx * dx + dz * dz;
      const l = Math.sqrt(l2);
      if (l < 1e-4) continue;
      const t = Math.max(0, Math.min(1, ((targetX - ax) * dx + (targetZ - az) * dz) / l2));
      const d = Math.hypot(targetX - (ax + dx * t), targetZ - (az + dz * t));
      if (d < bestD) {
        bestD = d;
        bestDistAlong = acc + l * t;
      }
      acc += l;
    }
    if (bestD > 26) return;

    const dPad = bestDistAlong + shiftAlong;
    if (dPad < 6.0 || dPad > totalLen - 6.0) return; // 严格落在当前支路有效路段内，绝不射出端头！
    const p = samplePolylinePoint(pts, dPad);
    if (!p || !isInsideYufengPlinth(p.x, p.z, 8)) return;

    const cx = p.x;
    const cz = p.z;
    // 去重：8.5m 内已有红色过街色带则跳过
    for (const ex of placedRedPads) {
      if (Math.hypot(cx - ex.x, cz - ex.z) < 8.5) return;
    }
    // 避让已存在的斑马线和其他道路交叉口核心，若正好碰上斑马线则沿路段向外微移 4.2m 紧贴斑马线内/外缘齐平落位！
    let finalX = cx;
    let finalZ = cz;
    let finalP = p;
    if (markingCtx?.crosswalkIndex?.isInBox(finalX, finalZ, 0.35, 0.25)) {
      const dirSign = shiftAlong >= 0 ? 1 : -1;
      const altD = dPad + dirSign * 4.4;
      if (altD < 6.0 || altD > totalLen - 6.0) return;
      const altP = samplePolylinePoint(pts, altD);
      if (!altP || markingCtx.crosswalkIndex.isInBox(altP.x, altP.z, 0.35, 0.25)) return;
      finalX = altP.x;
      finalZ = altP.z;
      finalP = altP;
    }
    if (markingCtx?.footprint?.isInsideOther(finalX, finalZ, road.id, -999, 0.65, 1)) return;
    for (const ex of placedRedPads) {
      if (Math.hypot(finalX - ex.x, finalZ - ex.z) < 8.5) return;
    }

    const rx = -finalP.fz;
    const rz = finalP.fx;
    const hw = (road.width || 10.6) * 0.49;
    const deckY = makeRoadDeckYFn(road, 0.044);
    const borderY = makeRoadDeckYFn(road, 0.056);
    // 鲜红色非机动车过街色带（#d43c2e，高程与 polygonOffset 稳压 MajorRoadCarriageway (-2,-2) 之上！）
    pushOrientedRect(redCrossingPos, finalX, finalZ, finalP.fx, finalP.fz, rx, rz, hw, bandW * 0.5, deckY);
    // 两侧白色边框线 + 中央白色自行车通道虚线
    for (const endS of [-1, 1]) {
      pushOrientedRect(
        buckets.markingWhite,
        finalX + finalP.fx * (bandW * 0.5 - 0.09) * endS,
        finalZ + finalP.fz * (bandW * 0.5 - 0.09) * endS,
        finalP.fx,
        finalP.fz,
        rx,
        rz,
        hw,
        0.10,
        borderY
      );
    }
    for (let u = -hw + 1.4; u <= hw - 1.4; u += 2.6) {
      pushOrientedRect(buckets.markingWhite, finalX + rx * u, finalZ + rz * u, rx, rz, -finalP.fx, -finalP.fz, 0.15, 0.56, borderY);
    }
    placedRedPads.push({ x: finalX, z: finalZ });
    if (markingCtx?.crosswalkIndex?.addBox) {
      markingCtx.crosswalkIndex.addBox({
        x: finalX,
        z: finalZ,
        ux: finalP.fx,
        uz: finalP.fz,
        rx,
        rz,
        halfW: hw + 0.2,
        uMin: -bandW * 0.55,
        uMax: bandW * 0.55,
      });
    }
  }

  // 荣军路 × 银桐路（805, 1940 南方花鸟市场四向鲜红非机动车过街通道，紧贴斑马线外缘！）
  for (const item of [...rongjunSB, ...rongjunNB]) {
    emitRedBikeCrossingPad(item.road, 805, 1940, -19.0, 3.0);
    emitRedBikeCrossingPad(item.road, 805, 1940, 19.0, 3.0);
  }
  for (const item of [...yintongEB, ...yintongWB]) {
    emitRedBikeCrossingPad(item.road, 805, 1940, -19.0, 3.0);
    emitRedBikeCrossingPad(item.road, 805, 1940, 19.0, 3.0);
  }
  // 屏山大道 × 荣军路（316, 1139 四向鲜红非机动车过街通道！）
  for (const item of [...pingshanEB, ...pingshanWB]) {
    emitRedBikeCrossingPad(item.road, 316, 1139, -19.5, 2.8);
    emitRedBikeCrossingPad(item.road, 316, 1139, 19.5, 2.8);
  }
  for (const item of [...rongjunSB, ...rongjunNB]) {
    emitRedBikeCrossingPad(item.road, 316, 1139, -19.5, 2.8);
    emitRedBikeCrossingPad(item.road, 316, 1139, 19.5, 2.8);
  }

  // --- 7.6 屏山×东环×西江×燎原立交匝道分合流三角斜纹导流岛（Pose 5 实景精修！） ---
  function emitRampChevronGore(cx, cz, fx, fz, lengthM = 14, widthM = 3.2) {
    if (!isInsideYufengPlinth(cx, cz, 10)) return;
    const rx = -fz;
    const rz = fx;
    const yFn = (x, z) => sampleRoadY(x, z) + 0.036;
    const steps = 6;
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const halfSpan = widthM * 0.5 * t;
      if (halfSpan < 0.35) continue;
      const px = cx + fx * (t * lengthM);
      const pz = cz + fz * (t * lengthM);
      for (const s of [-1, 1]) {
        const dx = (fx * 0.65 + rx * s * 0.76);
        const dz = (fz * 0.65 + rz * s * 0.76);
        const dl = Math.hypot(dx, dz) || 1;
        pushOrientedRect(
          buckets.markingWhite,
          px + rx * s * halfSpan * 0.52,
          pz + rz * s * halfSpan * 0.52,
          dx / dl,
          dz / dl,
          -dz / dl,
          dx / dl,
          0.11,
          halfSpan * 0.68,
          yFn
        );
      }
    }
  }
  emitRampChevronGore(2362, 1237, 0.99, 0.14, 13, 3.0);   // 屏山 EB -> 东环/西江分流口
  emitRampChevronGore(2434, 1198, 0.04, 0.999, 12, 2.8);  // 东环 SB -> 屏山/西江汇流口
  emitRampChevronGore(2480, 1226, -0.97, 0.24, 13, 3.0);  // 西江 WB -> 屏山/东环分流口
  emitRampChevronGore(2428, 1278, 0.28, -0.96, 12, 2.8);  // 燎原 NB -> 东环/西江汇流口

  // --- 7.7 精准贴合 yDeckArr 多车道转向箭头（杜绝任何沉陷与悬空！） ---
  function emitMultiLaneArrowsOnRoad(road, distList, laneKinds, scale = 0.92, customOffsets = null) {
    const totalLen = polylineLength(road.pts);
    const hw = (road.width || 9.8) * 0.5;
    const bias = road.coreProfile?.laneBiasOuter || 0;
    const lanes = laneKinds.length;
    const usableW = Math.max(4.4, hw * 2 - 0.64);
    const startOff = -usableW * 0.5 + bias;
    const laneW = usableW / lanes;
    const deckYFn = makeRoadDeckYFn(road, 0.038);

    for (const d of distList) {
      const dd = d >= 0 ? d : totalLen + d;
      if (dd < 10 || dd > totalLen - 10) continue;
      const p = samplePolylinePoint(road.pts, dd);
      if (!p || !isInsideYufengPlinth(p.x, p.z, 10) || mapCtx.isInRiver(p.x, p.z)) continue;
      const pPrev = samplePolylinePoint(road.pts, Math.max(0, dd - 3.0));
      const pNext = samplePolylinePoint(road.pts, Math.min(totalLen, dd + 3.0));
      if (pPrev && pNext && pPrev.fx * pNext.fx + pPrev.fz * pNext.fz < 0.94) continue;
      for (let k = 0; k < lanes; k++) {
        const off = customOffsets ? customOffsets[k] : startOff + (k + 0.5) * laneW;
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
            source: 'yufeng_manual',
          })
        ) {
          continue;
        }
        pushDirectionalArrow(buckets.markingWhite, ax, az, p.fx, p.fz, p.rx, p.rz, kind, deckYFn, scale);
      }
    }
  }

  // 屏山大道：仅在内侧 3 条机动车道绘制箭头（-3.75, -1.18, +1.38），外侧非机动车道保持纯洁自行车通道！
  const pingshanMotorLaneOffsets = [-3.75, -1.18, 1.38];
  for (const item of [...pingshanEB, ...pingshanWB]) {
    const len = polylineLength(item.road.pts);
    if (len < 60) continue;
    const ds = [];
    for (let d = 36; d < len - 28; d += 110) ds.push(d);
    if (len > 120 && (ds.length === 0 || (len - 38) - ds[ds.length - 1] >= 48)) {
      ds.push(len - 38);
    }
    emitMultiLaneArrowsOnRoad(item.road, ds, ['L', 'S', 'SR'], 0.92, pingshanMotorLaneOffsets);
  }
  // 荣军路：全段 3 车道转向箭头（含 Pose 2 r#1948/1916 与 Pose 4 r#374 正前方！）
  for (const item of [...rongjunSB, ...rongjunNB]) {
    const len = polylineLength(item.road.pts);
    if (len < 34) continue;
    const ds = len < 80 ? [18] : [26];
    if (len >= 80) {
      for (let d = 88; d < len - 32; d += 112) ds.push(d);
    }
    emitMultiLaneArrowsOnRoad(item.road, ds, ['L', 'S', 'SR'], 0.90);
  }
  // 驾鹤路 / 蟠龙路 / 柳石路 / 东环南 / 燎原路 / 西江路 / 银桐路 / 立交匝道
  for (const item of [...jiaheEB, ...jiaheWB]) {
    const len = polylineLength(item.road.pts);
    if (len < 70) continue;
    emitMultiLaneArrowsOnRoad(item.road, [42, len * 0.5, len - 36], ['SL', 'SR'], 0.86);
  }
  for (const item of [...panlongSB, ...panlongNB]) {
    const len = polylineLength(item.road.pts);
    if (len < 120) continue;
    const ds = [];
    for (let d = 48; d < len - 40; d += 135) ds.push(d);
    emitMultiLaneArrowsOnRoad(item.road, ds, ['L', 'S', 'S'], 0.88);
  }
  for (const item of [...liushiSB, ...liushiNB]) {
    const len = polylineLength(item.road.pts);
    const ds = [];
    for (let d = 42; d < len - 38; d += 135) ds.push(d);
    emitMultiLaneArrowsOnRoad(item.road, ds, ['SL', 'SR'], 0.86);
  }
  for (const item of [...donghuanSB, ...donghuanNB, ...liaoyuanNB, ...liaoyuanSB, ...xijiangEB, ...xijiangWB]) {
    const len = polylineLength(item.road.pts);
    if (len < 90) continue;
    const ds = [];
    for (let d = 46; d < len - 36; d += 145) ds.push(d);
    emitMultiLaneArrowsOnRoad(item.road, ds, ['L', 'S', 'SR'], 0.92);
  }
  for (const item of [...yintongEB, ...yintongWB]) {
    const len = polylineLength(item.road.pts);
    if (len < 140) continue;
    const ds = [];
    for (let d = 55; d < len - 45; d += 165) ds.push(d);
    emitMultiLaneArrowsOnRoad(item.road, ds, ['L', 'S', 'SR'], 0.88);
  }
  // 屏山×东环×西江×燎原立交 10 条无名匝道贴坡直行/转向箭头
  const interchangeRamps = findZoneERoads(
    (r, bb) => !r.name && r.coreProfile?.isYufeng && bb.minX >= 2340 && bb.maxX <= 2510 && bb.minZ >= 1000 && bb.maxZ <= 1505
  );
  for (const item of interchangeRamps) {
    const len = polylineLength(item.road.pts);
    if (len < 36) continue;
    const ds = len > 140 ? [34, len * 0.5, len - 34] : [len * 0.48];
    emitMultiLaneArrowsOnRoad(item.road, ds, ['S', 'SR'], 0.88);
  }

  // --- 7.8 港湾式黄色公交标线 + 现代钢玻候车亭（屏山大道 & 荣军路 & 东环南 & 蟠龙路） ---
  function placeBusShelterOnRoad(roadsList, targetX, targetZ, lengthM = 12.5, extraOffset = 2.05) {
    let best = null;
    for (const item of roadsList) {
      const pr = projectPointOnPolyline(targetX, targetZ, item.road.pts);
      if (!best || pr.dist < best.dist) best = { ...pr, road: item.road };
    }
    if (!best || best.dist > 40) return;
    const rx = -best.fz;
    const rz = best.fx;
    const hw = (best.road.width || 10.6) * 0.5;
    const cx = best.x + rx * (hw + extraOffset);
    const cz = best.z + rz * (hw + extraOffset);
    if (!isInsideYufengPlinth(cx, cz, 12) || isInYufengLandmarkKeepClear(cx, cz) || isNearYufengProtectedGate(cx, cz, 6)) return;
    if (!roadGuard.isShelterFootprintClear(cx, cz, best.fx, best.fz, rx, rz, lengthM, 1.85, 0.5)) return;

    const y = sampleRoadY(cx, cz) + 0.14;
    const yaw = Math.atan2(best.fx, best.fz);
    const depth = 1.75;
    const h = 2.78;
    const deckY = makeRoadDeckYFn(best.road, 0.036);

    // 路边黄色港湾标线
    const laneEdgeX = best.x + rx * (hw - 0.35);
    const laneEdgeZ = best.z + rz * (hw - 0.35);
    pushOrientedRect(buckets.markingYellow, laneEdgeX, laneEdgeZ, best.fx, best.fz, rx, rz, 0.14, lengthM * 0.62, deckY);
    for (const endSign of [-1, 1]) {
      const ex = laneEdgeX + best.fx * (lengthM * 0.62) * endSign;
      const ez = laneEdgeZ + best.fz * (lengthM * 0.62) * endSign;
      pushOrientedRect(buckets.markingYellow, ex - rx * 0.55, ez - rz * 0.55, rx, rz, -best.fx, -best.fz, 0.13, 0.65, deckY);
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

  placeBusShelterOnRoad(pingshanEB, 715, 1140, 13.0, 2.05);  // 屏山大道大润发东站
  placeBusShelterOnRoad(pingshanWB, 715, 1126, 13.0, 2.05);
  placeBusShelterOnRoad(pingshanEB, 1890, 1214, 13.0, 2.05); // 屏山大道柳州八中西站
  placeBusShelterOnRoad(pingshanWB, 1890, 1202, 13.0, 2.05);
  placeBusShelterOnRoad(rongjunSB, 615, 1650, 12.5, 2.45);   // 荣军路岩村南站
  placeBusShelterOnRoad(rongjunNB, 628, 1644, 12.5, 2.45);
  placeBusShelterOnRoad(panlongSB, 1460, 10, 12.0, 1.95);    // 蟠龙路窑埠南站

  // --- 7.9 标志性白色弯曲双臂弧形路灯（荣军路 VR 同款！）+ 现代银灰双臂 LED 路灯（0 动态光源） ---
  function addCurvedBoulevardLamp(x, z, yaw, isCurvedWhite = false, isDouble = true) {
    if (!isInsideYufengPlinth(x, z, 8) || mapCtx.isInRiver(x, z) || isInYufengLandmarkKeepClear(x, z)) return;
    const y = sampleRoadY(x, z) + 0.12;
    const poleColor = isCurvedWhite ? 0xf0f4f8 : 0xcfd7e2;
    const accentColor = isCurvedWhite ? 0x3b4d63 : 0x354456;
    const totalH = isCurvedWhite ? 8.8 : 8.4;

    pushCyl(thinBarrierItems, x, y + 1.85, z, 0.088, 0.15, 3.7, 4, poleColor, true);
    pushCyl(overheadVisualItems, x, y + 3.7 + (totalH - 3.7) * 0.5, z, 0.065, 0.088, totalH - 3.7, 4, poleColor, true);

    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const armY = isCurvedWhite ? y + totalH + 0.04 : y + totalH - 0.04;
    if (isDouble) {
      // 合并左右悬臂与灯座为单根贯通横担（2.15m 内臂 + 1.55m 外臂 + 端头余量）
      pushBox(overheadVisualItems, x - rx * 0.30, armY + 0.04, z - rz * 0.30, 4.25, 0.09, 0.16, yaw, poleColor);
    } else {
      pushBox(overheadVisualItems, x - rx * 1.15, armY + 0.04, z - rz * 1.15, 2.50, 0.09, 0.16, yaw, poleColor);
    }
    const sides = isDouble ? [-1, 1] : [-1];
    for (const side of sides) {
      const armLen = side === -1 ? 2.15 : 1.55;
      const headX = x + rx * side * armLen;
      const headZ = z + rz * side * armLen;
      pushGlowQuad(lampGlowItems, headX, armY - 0.02, headZ, 0.58, 0.20, yaw, 0xfff5dc);
    }
  }

  function populateLampsOnRoads(roadsList, spacing = 54, offsetExtra = 0.85, isCurvedWhite = false, isDouble = true, skipFn = null) {
    for (const item of roadsList) {
      const len = polylineLength(item.road.pts);
      if (len < 36) continue;
      const hw = (item.road.width || 10.6) * 0.5;
      for (let d = 18; d <= len - 16; d += spacing) {
        const p = samplePolylinePoint(item.road.pts, d);
        if (!p) continue;
        const lx = p.x + p.rx * (hw + offsetExtra);
        const lz = p.z + p.rz * (hw + offsetExtra);
        if (!isInsideYufengPlinth(lx, lz, 10) || isNearYufengProtectedGate(lx, lz, 4)) continue;
        if (skipFn && skipFn(lx, lz)) continue;
        if (!roadGuard.isPointClearOfAllRoads(lx, lz, 0.65)) continue;
        addCurvedBoulevardLamp(lx, lz, Math.atan2(p.fx, p.fz), isCurvedWhite, isDouble);
      }
    }
  }

  populateLampsOnRoads([...rongjunSB, ...rongjunNB], 66, 0.86, true, true, (x, z) => (z >= 830 && z <= 890) || (z >= 1110 && z <= 1168) || (z >= 1910 && z <= 1975));
  populateLampsOnRoads([...pingshanEB, ...pingshanWB], 68, 0.90, false, true, (x) => (x >= 295 && x <= 345) || x >= 2350);
  populateLampsOnRoads([...jiaheEB, ...jiaheWB], 72, 0.85, true, false);
  populateLampsOnRoads([...panlongSB, ...panlongNB], 72, 0.85, true, true);
  populateLampsOnRoads([...donghuanSB, ...donghuanNB, ...xijiangEB, ...xijiangWB, ...liaoyuanNB, ...liaoyuanSB], 92, 0.90, false, true);
  populateLampsOnRoads([...yintongEB, ...yintongWB], 92, 0.85, false, false);

  // --- 7.10 8 座鱼峰真实目的地交通蓝双桁架龙门指路牌（1-DC Canvas 2D 图集，全文本 maxWidth！） ---
  const groundGantryRows = [
    {
      // 0: Pose 2 核心（荣军路北 / 文惠桥南，正对 Pose 2 (228,814) yaw=0.24 视角！）
      panels: [
        { title: '柳州文庙 / 窑埠古镇', sub: 'Wenmiao · Yaobu Town', arrow: '←' },
        { title: '荣军路 / 屏山大道 / 大润发', sub: 'Rongjun Rd · Pingshan Ave', arrow: '↑' },
        { title: '驾鹤路 / 马鞍山公园', sub: 'Jiahe Rd · Ma’anshan Park', arrow: '→' },
      ],
    },
    {
      // 1: Pose 3 核心（屏山大道 EB 荣军路口前，正对 Pose 3 (245,1150.6) yaw=1.66 视角！）
      panels: [
        { title: '柳州文庙 / 驾鹤路', sub: 'Wenmiao · Jiahe Rd', arrow: '←' },
        { title: '屏山大道 / 东环大道 / 柳州八中', sub: 'Pingshan Ave · Donghuan', arrow: '↑' },
        { title: '荣军路 / 龙潭公园', sub: 'Rongjun Rd · Longtan Park', arrow: '→' },
      ],
    },
    {
      // 2: 屏山大道 WB（东向西过箭盘路）
      panels: [
        { title: '荣军路 / 龙潭公园', sub: 'Rongjun Rd · Longtan Park', arrow: '←' },
        { title: '屏山大道 / 文惠大桥 / 鱼峰公园', sub: 'Pingshan Ave · Wenhui Br.', arrow: '↑' },
        { title: '箭盘路 / 窑埠古镇', sub: 'Jianpan Rd · Yaobu Town', arrow: '→' },
      ],
    },
    {
      // 3: Pose 4 核心（荣军路 SB 岩村路南，正对 Pose 4 (485,1440.4) yaw=0.52 视角！）
      panels: [
        { title: '银桐路 / 燎原路', sub: 'Yintong Rd · Liaoyuan Rd', arrow: '←' },
        { title: '荣军路 / 花鸟市场 / 龙潭公园', sub: 'Rongjun Rd · Flower Mkt', arrow: '↑' },
        { title: '柳石路 / 马鞍山公园', sub: 'Liushi Rd · Ma’anshan', arrow: '→' },
      ],
    },
    {
      // 4: Pose 5 核心（屏山大道东 EB 逼近屏山×东环×西江×燎原立交，正对 Pose 5 (2245,1238.8) yaw=1.54！）
      panels: [
        { title: '东环大道(北) / 万象城', sub: 'Donghuan Ave N · MixC', arrow: '←' },
        { title: '西江路 / 静兰大桥 / 社湾路', sub: 'Xijiang Rd · Jinglan Br.', arrow: '↑' },
        { title: '燎原路 / 东环大道(南)', sub: 'Liaoyuan Rd · Donghuan S', arrow: '→' },
      ],
    },
    {
      // 5: 蟠龙路 SB（窑埠古镇与盛天悦景台前）
      panels: [
        { title: '箭盘路 / 盛天悦景台', sub: 'Jianpan Rd · Shengtian', arrow: '←' },
        { title: '屏山大道 / 天山路', sub: 'Pingshan Ave · Tianshan Rd', arrow: '↑' },
        { title: '窑埠古镇 / 柳州文庙', sub: 'Yaobu Town · Wenmiao', arrow: '→' },
      ],
    },
    {
      // 6: 东环大道南 SB
      panels: [
        { title: '静园路 / 德润中学', sub: 'Jingyuan Rd · Derun Sch.', arrow: '←' },
        { title: '东环大道 / 燎原路', sub: 'Donghuan Ave · Liaoyuan', arrow: '↑' },
        { title: '屏山大道 / 鱼峰区', sub: 'Pingshan Ave · Yufeng', arrow: '→' },
      ],
    },
    {
      // 7: 西江路 EB（静兰大桥方向）
      panels: [
        { title: '静兰路 / 河东新区', sub: 'Jinglan Rd · Hedong Dist.', arrow: '←' },
        { title: '西江路 / 静兰大桥', sub: 'Xijiang Rd · Jinglan Br.', arrow: '↑' },
        { title: '社湾路 / 柳州职院', sub: 'Shewan Rd · LZPU', arrow: '→' },
      ],
    },
  ];

  const { tex: gantryTex, rows: gantryRowsCount } = createYufengGantryAtlasTexture(groundGantryRows);

  function addGroundDoubleTrussGantry(cx, cz, yaw, spanW, rowIdx) {
    if (!isInsideYufengPlinth(cx, cz, 12)) return;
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

    const boardW = Math.min(spanW - 2.4, 12.2);
    const boardH = 2.48;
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
    addGroundDoubleTrussGantry(cx, cz, Math.atan2(best.fx, best.fz), spanW, rowIdx);
  }

  // 1) Pose 2 核心龙门（荣军路北 Z≈902，距文惠桥南 Pose 2 正前方 ~90m，过驾鹤路口清晰居中！）
  placeGantryOnPairedRoad(rongjunSB, 250, 902, 25.4, 0, -6.5);
  // 2) Pose 3 核心龙门（屏山大道 EB X≈292，距 Pose 3 (245,1150.6) 正前方 ~48m，位于屏山×荣军路口前！）
  placeGantryOnPairedRoad(pingshanEB, 292, 1146, 24.8, 1, -5.8);
  // 3) 屏山大道 WB 龙门（X≈1660）
  placeGantryOnPairedRoad(pingshanWB, 1660, 1190, 24.8, 2, -5.8);
  // 4) Pose 4 核心龙门（荣军路 SB Z≈1525，距 Pose 4 (485,1440.4) 正前方 ~106m，过岩村路口居中！）
  placeGantryOnPairedRoad(rongjunSB, 540, 1525, 25.4, 3, -6.4);
  // 5) Pose 5 核心龙门（屏山大道东 EB X≈2325，距 Pose 5 (2245,1238.8) 正前方 ~80m，直指屏山×东环×西江立交！）
  placeGantryOnPairedRoad(pingshanEB, 2325, 1236, 24.8, 4, -5.8);
  // 6) 蟠龙路 SB 龙门（窑埠古镇南侧 Z≈-145）
  placeGantryOnPairedRoad(panlongSB, 1390, -145, 20.6, 5, -4.4);
  // 7) 东环大道南 SB 龙门（Z≈620）
  placeGantryOnPairedRoad(donghuanSB, 2426, 620, 24.6, 6, -6.0);
  // 8) 西江路 EB 龙门（X≈3180）
  placeGantryOnPairedRoad(xijiangEB, 3180, 825, 22.8, 7, -5.4);

  // --- 7.11 装配全部低 Draw Call 合批网格并导出 extraObstacles ---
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
    seamMesh.name = 'YufengDualRibbonAsphaltSeam';
    seamMesh.receiveShadow = true;
    seamMesh.userData = { obstacle: false, walkable: true };
    upgradeGroup.add(seamMesh);
  }

  if (redCrossingPos.length > 0) {
    const redGeo = new THREE.BufferGeometry();
    redGeo.setAttribute('position', new THREE.Float32BufferAttribute(redCrossingPos, 3));
    redGeo.computeVertexNormals();
    const redMat = new THREE.MeshStandardMaterial({
      color: 0xd43c2e,
      roughness: 0.78,
      metalness: 0.04,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2.6,
      polygonOffsetUnits: -2.6,
    });
    const redMesh = new THREE.Mesh(redGeo, redMat);
    redMesh.name = 'YufengRedBikeCrossings';
    redMesh.receiveShadow = true;
    redMesh.castShadow = false;
    redMesh.renderOrder = 1;
    redMesh.userData = { obstacle: false, walkable: true, skipAnimeOutline: true };
    upgradeGroup.add(redMesh);
  }

  if (redBrickPos.length > 0) {
    const brickGeo = new THREE.BufferGeometry();
    brickGeo.setAttribute('position', new THREE.Float32BufferAttribute(redBrickPos, 3));
    brickGeo.computeVertexNormals();
    const brickMat = new THREE.MeshStandardMaterial({
      color: 0xb8614e,
      roughness: 0.86,
      metalness: 0.03,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const brickMesh = new THREE.Mesh(brickGeo, brickMat);
    brickMesh.name = 'YufengRedBrickSidewalks';
    brickMesh.receiveShadow = true;
    brickMesh.castShadow = false;
    brickMesh.renderOrder = 1;
    brickMesh.userData = { obstacle: false, walkable: true, skipAnimeOutline: true };
    upgradeGroup.add(brickMesh);
  }

  const solidMesh = buildMergedMesh(
    solidObstacleItems,
    'YufengSolidObstacles',
    { roughness: 0.72, metalness: 0.14 },
    { castShadow: true, receiveShadow: true, obstacle: true, walkable: false, extraObstacle: true }
  );
  if (solidMesh) {
    upgradeGroup.add(solidMesh);
    extraObstacles.push(solidMesh);
  }

  const thinMesh = buildMergedMesh(
    thinBarrierItems,
    'YufengThinBarriers',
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
    'YufengOverheadVisual',
    { roughness: 0.45, metalness: 0.42 },
    { castShadow: false, receiveShadow: true, obstacle: false, walkable: false }
  );
  if (overheadMesh) upgradeGroup.add(overheadMesh);

  const foliageMesh = buildMergedMesh(
    foliageItems,
    'YufengFoliage',
    { roughness: 0.85, metalness: 0.02 },
    { castShadow: false, receiveShadow: true, obstacle: false, walkable: false }
  );
  if (foliageMesh) {
    foliageMesh.userData.cullDetail = true;
    upgradeGroup.add(foliageMesh);
  }

  const lampGlowMesh = buildMergedMesh(
    lampGlowItems,
    'YufengLampGlow',
    { isBasic: true, toneMapped: false, side: THREE.DoubleSide },
    { castShadow: false, receiveShadow: false, obstacle: false, walkable: false }
  );
  if (lampGlowMesh) upgradeGroup.add(lampGlowMesh);

  if (walkableCapPos.length > 0) {
    const capGeo = new THREE.BufferGeometry();
    capGeo.setAttribute('position', new THREE.Float32BufferAttribute(walkableCapPos, 3));
    capGeo.computeVertexNormals();
    const capMesh = new THREE.Mesh(capGeo, new THREE.MeshBasicMaterial({ visible: false }));
    capMesh.name = 'RaisedSidewalks3D_YufengWalkableCaps';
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
    signMesh.name = 'YufengGantrySigns';
    signMesh.castShadow = false;
    signMesh.receiveShadow = true;
    signMesh.userData = { obstacle: false, walkable: false };
    upgradeGroup.add(signMesh);
  }

  const treeGroves = mountRealisticTreeGroves(upgradeGroup, realisticTrees, {
    prefix: 'YufengBoulevardTrees',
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

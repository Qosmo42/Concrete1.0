import { addBench, mountRestSpots } from '../RestSpots.js';
import * as THREE from 'three';
import { mergeWithVertexColors } from '../../player/ProceduralAssetUtils.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';
import { mountRealisticTreeGroves } from '../urban/RealisticFoliageHelper.js';
import { computeRoadBBox, createRoadUpgradeClearanceGuard } from './RoadUpgradeClearance.js';

/**
 * 河东文昌现代中轴与 CBD 实景道路与街景精修模块（Zone B: Hedong Axis Road Upgrade）
 * （src/map/layers/HedongAxisRoadUpgrade.js）
 *
 * 严格对标「大美柳州 VR 全景」（市政府 / 阳光100 / 城中万达广场 / 科技大学 / 华润万象城 / 双鱼汇 / 文昌桥）
 * 与 `geometry.json` 坐标，由 `RoadNetworkLayer.js` 直接挂载（不修改 `src/main.js`）：
 * 1. 分路实景宽度与单向分幅校准：
 *    - 文昌路西段（r#58/1674/1701/1703）、中段（r#614/1520/693）、东段（r#1895/1732/1969/1985/1717/2120/1681/296/1667）：
 *      4 车道单向主干幅（3 机动车道 + 1 外侧黄色虚线公交专用道），抑制内侧孤立人行道彻底消除东段中间光秃地砖条与双份双黄线；
 *    - 文昌路下穿东环大道地面辅道（r#1699/1896/539/696/1739/1705）：保持 7.8m 净宽严守 WenchangUnderpass 挡墙净距，
 *      改单向 2 车道彻底消除错误双黄线、巨型箭头与切入下穿挡墙的错位斑马线；
 *    - 桂中大道（r#382/615/2121）、东环大道（r#1706/1716/1734/1737/1738/1897/1899/2090/617/2114）、
 *      潭中东路、静兰路、学院路、康顺路、文兴路、东堤路与喇叭口匝道单向化精修。
 * 2. 标志性河东大道立体街景（0 动态光源，低 Draw Call 合批，严格遵守 Collision Contract）：
 *    - 细长白蓝市政金属中央护栏 + 路口黄黑斜纹防撞导流鼻头（obstacle=true, isThinBarrier=true, extraObstacle=true）；
 *    - 4 组 60m 天蓝色拱顶 X 交叉白钢架 BRT/超级公交站（市民广场/阳光100站、市人民医院站、万象城西/广西科大站、广西科大东/万象城北站，零重叠 LiuzhouMixC 既有南侧 BRT）；
 *    - 醒目砖红色塑胶专用非机动车道（文昌桥东 r#537/r#1224、文昌路中/东段、东环大道南段与桂中大道红色过街通道）；
 *    - 标志性 5 球白玉兰多球大道玉兰路灯（纯自发光球体，0 动态光源）；
 *    - 东环大道万达以北 4.2m 宽花岗岩棕榈香樟绿化中分带与文昌路东段低矮修剪绿篱隔离带（curbH>=0.44m + 实心绿篱芯 +0.86m，人车均不可穿墙）；
 *    - 10 座真实河东目的地交通蓝双桁架龙门指路牌（1-DC 8 行 Canvas 2D 图集，彻底替代错误跨江指路牌）；
 *    - 文昌桥东落坡高架（X∈[1155..1360]）全幅 4EB/3WB 车道虚线、边线与箭头精补。
 */

export const HEDONG_AXIS_BOUNDS = Object.freeze({
  minX: 740,
  maxX: 3980,
  minZ: -3170,
  maxZ: -350,
});

/* ============================================================================
 * 1. Zone B 分路宽度、单向车道数、公交专用道与内侧人行道校准表
 * ============================================================================ */

export function getHedongRoadProfile(road) {
  if (!road || !road.path || road.path.length < 2) return null;
  if (road.bridge) return null;
  const pts = road.path;
  const bb = computeRoadBBox(pts);
  if (
    bb.maxX < HEDONG_AXIS_BOUNDS.minX ||
    bb.minX > HEDONG_AXIS_BOUNDS.maxX ||
    bb.maxZ < HEDONG_AXIS_BOUNDS.minZ ||
    bb.minZ > HEDONG_AXIS_BOUNDS.maxZ
  ) {
    return null;
  }

  const name = String(road.name || '').trim();
  const p0 = pts[0];
  const pN = pts[pts.length - 1];
  const dx = pN[0] - p0[0];
  const dz = pN[1] - p0[1];
  const len = Math.hypot(dx, dz);

  // --- A. 文昌路全段（西段 / 中段 / 下穿地面辅道 / 东段） ---
  if (name === '文昌路' && bb.minX >= 1345 && bb.maxX <= 3660 && bb.minZ >= -1210 && bb.maxZ <= -975) {
    // 1) 文昌路下穿东环大道地面辅道（secondary, w=7.8, X∈[2115..2708]）：
    //    严格保留 7.8m 宽度绝不侵占 WenchangUnderpass 0.72m 挡墙，仅改为单向 2 车道并抑制贴挡墙内侧人行道（side=-1）
    if (road.kind === 'secondary' && bb.minX >= 2110 && bb.maxX <= 2715) {
      return {
        isHedong: true,
        width: 7.8,
        oneWay: true,
        lanes: 2,
        forceEdgeLines: true,
        suppressSidewalkSides: [-1],
        suppressDefaultCenterGuardrail: true,
      };
    }

    // 2) 短路口核心连接段（桂中大道 r#1701/1703、康顺路 r#1969/1985、科大南门 r#2120、静兰路 r#1667）
    if (len < 22) {
      return {
        isHedong: true,
        width: 14.8,
        oneWay: true,
        lanes: 4,
        hasBusLane: false,
        forceEdgeLines: false,
        suppressSidewalkSides: [-1, 1],
        suppressDefaultCenterGuardrail: true,
      };
    }

    // 3) 文昌路西段（r#58 EB / r#1674 WB, X∈[1355..1535], sep=15.4m）
    if (bb.maxX <= 1545) {
      return {
        isHedong: true,
        width: 14.8,
        oneWay: true,
        lanes: 4,
        hasBusLane: true,
        forceEdgeLines: true,
        suppressSidewalkSides: [-1],
        suppressDefaultCenterGuardrail: true,
      };
    }

    // 4) 文昌路中段（r#614 EB / r#1520 WB / r#693 WB, X∈[1540..2130], sep=16.9m）
    if (bb.minX >= 1535 && bb.maxX <= 2135) {
      return {
        isHedong: true,
        width: 15.2,
        oneWay: true,
        lanes: 4,
        hasBusLane: true,
        forceEdgeLines: true,
        suppressSidewalkSides: [-1],
        suppressDefaultCenterGuardrail: true,
      };
    }

    // 5) 文昌路东段（r#1895/1732/1717/1681/296, X∈[2700..3640], sep=15.4..17.6m）：
    //    4 车道单向宽幅 + 外侧黄色虚线公交专用道 + 仅抑制内侧人行道（side=-1），彻底消灭中间裸地砖条与双份双黄线！
    if (bb.minX >= 2695) {
      return {
        isHedong: true,
        width: 15.0,
        oneWay: true,
        lanes: 4,
        hasBusLane: true,
        forceEdgeLines: true,
        suppressSidewalkSides: [-1],
        suppressDefaultCenterGuardrail: true,
      };
    }
  }

  // --- B. 桂中大道（r#382/615/2121/1673/1702, X≈1520..1545, sep=14.8m） ---
  if (name === '桂中大道' && bb.minX >= 1515 && bb.maxX <= 1550) {
    if (len < 25) {
      return {
        isHedong: true,
        width: 14.4,
        oneWay: true,
        lanes: 4,
        suppressSidewalkSides: [-1, 1],
        suppressDefaultCenterGuardrail: true,
      };
    }
    return {
      isHedong: true,
      width: 14.4,
      oneWay: true,
      lanes: 4,
      hasBusLane: true,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- C. 东环大道（motorway 双幅，Z∈[-3160..-360], sep=17.4..20.9m） ---
  if (name === '东环大道' && bb.minX >= 2235 && bb.maxX <= 2435 && bb.maxZ <= -355) {
    if (len < 40) {
      return {
        isHedong: true,
        width: 14.2,
        oneWay: true,
        lanes: 4,
        suppressSidewalkSides: [-1, 1],
        suppressDefaultCenterGuardrail: true,
      };
    }
    return {
      isHedong: true,
      width: 14.2,
      oneWay: true,
      lanes: 4,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- D. 潭中东路（双幅主干道 Z≈-2470..-2400, sep=13.4m） ---
  if (name === '潭中东路' && bb.minX >= 780 && bb.maxX <= 3025) {
    return {
      isHedong: true,
      width: 12.6,
      oneWay: true,
      lanes: 3,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- E. 静兰路 & 学院路（文昌东口南北向双幅主干道） ---
  if (name === '静兰路' && bb.minX >= 3610 && bb.maxX <= 3970) {
    return {
      isHedong: true,
      width: 13.6,
      oneWay: true,
      lanes: 3,
      forceEdgeLines: true,
      suppressSidewalkSides: len < 28 ? [-1, 1] : [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }
  if (name === '学院路' && bb.minX >= 2985 && bb.maxX <= 3645 && bb.maxZ >= -2475) {
    return {
      isHedong: true,
      width: 11.4,
      oneWay: true,
      lanes: 3,
      forceEdgeLines: true,
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- F. 康顺路（万达南侧 & 文昌东段交汇） & 文兴路（万达北侧双幅） & 晨华路 ---
  if (name === '康顺路' && bb.minX >= 2375 && bb.maxX <= 3025) {
    return {
      isHedong: true,
      width: len < 22 ? 8.2 : 8.8,
      oneWay: true,
      lanes: 2,
      forceEdgeLines: true,
      suppressSidewalkSides: len < 22 ? [-1, 1] : [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }
  if (name === '文兴路' && bb.minX >= 810 && bb.maxX <= 2395) {
    return {
      isHedong: true,
      width: 9.8,
      oneWay: true,
      lanes: 3,
      forceEdgeLines: true,
      suppressSidewalkSides: len < 28 ? [-1, 1] : [-1],
      suppressDefaultCenterGuardrail: true,
    };
  }
  if (name === '晨华路' && bb.minX >= 1965 && bb.maxX <= 1985) {
    return {
      isHedong: true,
      width: 14.0,
      oneWay: false,
      lanesPerDir: 2,
      forceEdgeLines: true,
      outerBikeLineBoth: true,
      outerBikeColor: 'white',
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- G. 东堤路 & 平行西幅 r#2（江滨现代双幅） ---
  if ((name === '东堤路' || (!name && road.kind === 'secondary' && bb.minX >= 742 && bb.maxX <= 1035 && bb.minZ >= -2420 && bb.maxZ <= -960)) && len > 40) {
    return {
      isHedong: true,
      width: 8.6,
      oneWay: true,
      lanes: 2,
      forceEdgeLines: true,
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- H. 文昌桥东南北两侧专用非机动车道（r#537 北侧就在 Shot 3 前景！& r#1224 南侧） ---
  if (!name && road.kind === 'service' && bb.minX >= 1020 && bb.maxX <= 1520 && bb.minZ >= -1042 && bb.maxZ <= -940 && len > 250) {
    return {
      isHedong: true,
      width: 4.4,
      oneWay: true,
      lanes: 1,
      isTerracottaBikeway: true,
      forceEdgeLines: true,
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- I. 河东主轴单向转弯匝道与喇叭口辅道（彻底消除单向匝道画双黄线） ---
  if (!name && road.kind === 'secondary' && bb.minZ >= -1240 && bb.maxZ <= -900) {
    // 1) 文昌桥东喇叭口地面衔接段（r#392/1669/1677/1678）
    const isTrumpetGround = bb.minX >= 1004 && bb.maxX <= 1192 && bb.minZ >= -1048 && bb.maxZ <= -902;
    // 2) 晨华路 × 文昌路转弯辅道（r#438/526/133/694/1367）
    const isChenhuaSlip = bb.minX >= 1860 && bb.maxX <= 2036 && bb.minZ >= -1110 && bb.maxZ <= -1010;
    // 3) 文昌路 → 东环大道右转匝道（r#695）
    const isDonghuanSlip = bb.minX >= 2325 && bb.maxX <= 2392 && bb.minZ >= -1065 && bb.maxZ <= -1012;
    // 4) 文昌路 × 学院路 × 静兰路四角转弯辅道（r#1805..1808）
    const isJinglanSlip = bb.minX >= 3580 && bb.maxX <= 3685 && bb.minZ >= -1235 && bb.maxZ <= -1135;
    if (isTrumpetGround || isChenhuaSlip || isDonghuanSlip || isJinglanSlip) {
      return {
        isHedong: true,
        width: 7.8,
        oneWay: true,
        lanes: 2,
        forceEdgeLines: true,
        suppressDefaultCenterGuardrail: true,
      };
    }
  }

  return null;
}

/**
 * 抑制河东文昌轴上畸形斑马线：
 * 1) 彻底清除 `zone-b-before-04` 里直直切入 WenchangUnderpass 混凝土挡墙的错位斑马线（X∈[2312..2346], Z∈[-1068..-1048]）
 *    及东口下穿挡墙拐角处畸形斑马线（X∈[2620..2685], Z∈[-1124..-1075]）；
 * 2) 清除 r#1699/r#696 贴下穿西起坡口分流点（X∈[2110..2185]）与东汇合点（X∈[2694..2714]）的无意义半幅斑马线；
 * 3) 清除文昌路中段晨华路分流匝道零散半幅斑马线（X∈[1858..1938]）。
 */
export function shouldSuppressHedongCrosswalk(cx, cz) {
  if (cx >= 2285 && cx <= 2354 && cz >= -1078 && cz <= -1042) return true; // Shot 4 切入下穿挡墙错位斑马线
  if (cx >= 2618 && cx <= 2688 && cz >= -1124 && cz <= -1075) return true; // 下穿东侧贴挡墙错位斑马线
  if (cx >= 2110 && cx <= 2188 && cz >= -1082 && cz <= -1042) return true; // 下穿西口起坡分流点
  if (cx >= 2692 && cx <= 2716 && cz >= -1124 && cz <= -1094) return true; // 下穿东口汇合点
  if (cx >= 1858 && cx <= 1940 && cz >= -1062 && cz <= -1010) return true; // 晨华路分流口零散短斑马线
  if (cx >= 3245 && cx <= 3272 && cz >= -1165 && cz <= -1138) return true; // r#2120 微短段畸形半幅斑马线（由下方统一全宽斑马线替代）
  return false;
}

/* ============================================================================
 * 2. 几何辅助 & 单段多车道标线（含 VR 实景外侧黄色虚线公交专用道！）
 * ============================================================================ */

function pushUpQuadLocal(positions, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) {
  const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
  if (ny >= 0) {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    positions.push(ax, ay, az, cx, cy, cz, dx, dy, dz);
  } else {
    positions.push(ax, ay, az, cx, cy, cz, bx, by, bz);
    positions.push(ax, ay, az, dx, dy, dz, cx, cy, cz);
  }
}

function pushUpTriLocal(positions, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
  if (ny >= 0) {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  } else {
    positions.push(ax, ay, az, cx, cy, cz, bx, by, bz);
  }
}

function pushStripLocal(positions, a, b, rx0, rz0, rx1, rz1, ya, yb, centerOffset, stripWidth) {
  const hw = stripWidth * 0.5;
  const o0 = centerOffset - hw;
  const o1 = centerOffset + hw;
  pushUpQuadLocal(
    positions,
    a[0] + rx0 * o0, ya, a[1] + rz0 * o0,
    a[0] + rx0 * o1, ya, a[1] + rz0 * o1,
    b[0] + rx1 * o1, yb, b[1] + rz1 * o1,
    b[0] + rx1 * o0, yb, b[1] + rz1 * o0
  );
}

function pushOrientedRectLocal(positions, cx, yOrFn, cz, ux, uz, lenU, rx, rz, lenR) {
  const hu = lenU * 0.5;
  const hr = lenR * 0.5;
  const evalY = typeof yOrFn === 'function' ? yOrFn : () => yOrFn;
  const ax = cx - ux * hu - rx * hr, az = cz - uz * hu - rz * hr;
  const bx = cx - ux * hu + rx * hr, bz = cz - uz * hu + rz * hr;
  const cxx = cx + ux * hu + rx * hr, czz = cz + uz * hu + rz * hr;
  const dx = cx + ux * hu - rx * hr, dz = cz + uz * hu - rz * hr;
  pushUpQuadLocal(
    positions,
    ax, evalY(ax, az), az,
    bx, evalY(bx, bz), bz,
    cxx, evalY(cxx, czz), czz,
    dx, evalY(dx, dz), dz
  );
}

/**
 * 供 `RoadNetworkLayer.js` 调用：为河东中轴单向/双向大道绘制真实多车道标线：
 * - 4 车道大道外侧（side=+1，最靠路缘车道）使用中国国标 **黄色虚线公交专用道分道线**（完全复刻 VR `07`/`13`！）
 * - 内侧 3 条机动车道使用清晰白色虚线
 * - 绝不在单向分幅上画双黄线！
 */
export function emitHedongSegmentMarkings({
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
  footprint,
  markingCtx = null,
  segIdx,
  buckets,
}) {
  if (!profile || !profile.isHedong) return false;
  const yA = ya + markLift;
  const yB = yb + markLift;
  const isDash = (distAccum % 9.5) < 4.0;
  const isBusDash = (distAccum % 8.0) < 4.0;

  const emitLine = (bucket, off, stripWidth, opts = null) => {
    if (markingCtx) {
      markingCtx.emitSafeStrip(bucket, road, segIdx, a, b, rx0, rz0, rx1, rz1, yA, yB, off, stripWidth, opts);
      return;
    }
    const midX = (a[0] + b[0]) * 0.5 + (rx0 + rx1) * 0.5 * off;
    const midZ = (a[1] + b[1]) * 0.5 + (rz0 + rz1) * 0.5 * off;
    if (footprint && footprint.isInsideOther(midX, midZ, road.id, segIdx, opts?.otherMargin ?? 0.52, 1)) return;
    pushStripLocal(bucket, a, b, rx0, rz0, rx1, rz1, yA, yB, off, stripWidth);
  };

  // 1) 外/内实心白边线（端点+中点+斑马线 OBB 全程净空校验）
  if (profile.forceEdgeLines && halfW >= 2.0) {
    for (const side of [-1, 1]) {
      const off = side * (halfW - 0.24);
      emitLine(buckets.markingWhite, off, 0.11, { otherMargin: 0.48 });
    }
  }

  // 2) 专用非机动车道（r#537 / r#1224）：画白色中心虚线指引双向慢行
  if (profile.isTerracottaBikeway) {
    if ((distAccum % 6.0) < 2.4) {
      if (markingCtx) {
        markingCtx.emitSafeStrip(buckets.markingWhite, road, segIdx, a, b, rx0, rz0, rx1, rz1, yA + 0.015, yB + 0.015, 0, 0.09, { otherMargin: 0.45 });
      } else {
        pushStripLocal(buckets.markingWhite, a, b, rx0, rz0, rx1, rz1, yA + 0.015, yB + 0.015, 0, 0.09);
      }
    }
    return true;
  }

  // 3) 单向分幅多车道标线（2..4 车道 + 最外侧公交专用道黄虚线！）
  if (profile.oneWay) {
    const lanes = Math.max(1, Math.min(4, profile.lanes || 3));
    if (lanes >= 2) {
      const usableHalf = halfW - 0.32;
      for (let li = 1; li < lanes; li++) {
        const isBusDivider = Boolean(profile.hasBusLane && lanes >= 3 && li === lanes - 1);
        if (isBusDivider ? !isBusDash : !isDash) continue;
        // li=1..lanes-1 从内侧 (-usableHalf) 到外侧 (+usableHalf)
        const frac = -1 + (2 * li) / lanes;
        const off = usableHalf * frac;
        const bucket = isBusDivider ? buckets.markingYellow : buckets.markingWhite;
        emitLine(bucket, off, isBusDivider ? 0.14 : 0.12, { otherMargin: 0.52 });
      }
    }
    return true;
  }

  // 4) 双向道路（如晨华路）：双黄实线 + 非机动车道白实线 + 与箭头 100% 对齐的白色虚线分道线
  for (const off of [-0.14, 0.14]) {
    emitLine(buckets.markingYellow, off, 0.11, { otherMargin: 0.55 });
  }
  if (profile.outerBikeLineBoth && halfW >= 5.2) {
    for (const side of [-1, 1]) {
      emitLine(buckets.markingWhite, side * (halfW - 1.95), 0.12, { otherMargin: 0.52 });
    }
  }
  if (isDash) {
    for (const side of [-1, 1]) {
      const layout = markingCtx ? markingCtx.computeTwoWayLaneLayout(road, side) : null;
      if (layout) {
        for (const dOff of layout.dividerOffs) {
          emitLine(buckets.markingWhite, side * dOff, 0.11, { otherMargin: 0.55 });
        }
      } else if ((profile.lanesPerDir || 2) >= 2) {
        const motorHalf = Math.max(3.2, halfW - 1.95);
        const off = side * (0.28 + (motorHalf - 0.28) * 0.5);
        emitLine(buckets.markingWhite, off, 0.11, { otherMargin: 0.55 });
      }
    }
  }
  return true;
}

/* ============================================================================
 * 3. 3D 立体构件基元工具（0 纸片，100% 实心合批，支持 clay/toon 模式同步）
 * ============================================================================ */

function pushDirectionalArrow(positions, cx, yOrFn, cz, fx, fz, rightX, rightZ, type = 'straight') {
  const evalY = typeof yOrFn === 'function' ? yOrFn : () => yOrFn;
  const hasStraight = type === 'straight' || type === 'straight_left' || type === 'straight_right';
  const hasLeft = type === 'left' || type === 'straight_left';
  const hasRight = type === 'right' || type === 'straight_right';

  const stemLen = hasStraight ? 3.2 : 2.15;
  const stemCenterOff = hasStraight ? -0.35 : -0.78;
  pushOrientedRectLocal(
    positions,
    cx + fx * stemCenterOff,
    evalY,
    cz + fz * stemCenterOff,
    fx,
    fz,
    stemLen,
    rightX,
    rightZ,
    0.26
  );

  if (hasStraight) {
    const headBaseX = cx + fx * 1.15;
    const headBaseZ = cz + fz * 1.15;
    const tipX = cx + fx * 2.45;
    const tipZ = cz + fz * 2.45;
    const ax = headBaseX - rightX * 0.64, az = headBaseZ - rightZ * 0.64;
    const bx = headBaseX + rightX * 0.64, bz = headBaseZ + rightZ * 0.64;
    pushUpTriLocal(
      positions,
      ax, evalY(ax, az), az,
      bx, evalY(bx, bz), bz,
      tipX, evalY(tipX, tipZ), tipZ
    );
  }
  if (hasLeft) {
    const fOff = hasStraight ? 0.18 : 0.48;
    const armCx = cx + fx * fOff - rightX * 0.52;
    const armCz = cz + fz * fOff - rightZ * 0.52;
    pushOrientedRectLocal(positions, armCx, evalY, armCz, -rightX, -rightZ, 0.96, fx, fz, 0.24);
    const lBaseX = cx + fx * fOff - rightX * 0.94;
    const lBaseZ = cz + fz * fOff - rightZ * 0.94;
    const lTipX = cx + fx * fOff - rightX * 1.56;
    const lTipZ = cz + fz * fOff - rightZ * 1.56;
    const ax = lBaseX - fx * 0.38, az = lBaseZ - fz * 0.38;
    const bx = lBaseX + fx * 0.38, bz = lBaseZ + fz * 0.38;
    pushUpTriLocal(
      positions,
      ax, evalY(ax, az), az,
      bx, evalY(bx, bz), bz,
      lTipX, evalY(lTipX, lTipZ), lTipZ
    );
  }
  if (hasRight) {
    const fOff = hasStraight ? 0.18 : 0.48;
    const armCx = cx + fx * fOff + rightX * 0.52;
    const armCz = cz + fz * fOff + rightZ * 0.52;
    pushOrientedRectLocal(positions, armCx, evalY, armCz, rightX, rightZ, 0.96, fx, fz, 0.24);
    const rBaseX = cx + fx * fOff + rightX * 0.94;
    const rBaseZ = cz + fz * fOff + rightZ * 0.94;
    const rTipX = cx + fx * fOff + rightX * 1.56;
    const rTipZ = cz + fz * fOff + rightZ * 1.56;
    const ax = rBaseX - fx * 0.38, az = rBaseZ - fz * 0.38;
    const bx = rBaseX + fx * 0.38, bz = rBaseZ + fz * 0.38;
    pushUpTriLocal(
      positions,
      ax, evalY(ax, az), az,
      bx, evalY(bx, bz), bz,
      rTipX, evalY(rTipX, rTipZ), rTipZ
    );
  }
}

/** 绘制全宽斑马线 + 停止线 */
function pushZebraCrosswalk(positions, cx, cz, axisX, axisZ, spanWidth, stripeLen = 4.6, y = -1.96) {
  const rx = -axisZ;
  const rz = axisX;
  const pitch = 1.02;
  const nStripes = Math.max(4, Math.floor(spanWidth / pitch));
  const halfSpan = (nStripes - 1) * pitch * 0.5;
  for (let i = 0; i < nStripes; i++) {
    const u = -halfSpan + i * pitch;
    pushOrientedRectLocal(positions, cx + rx * u, y, cz + rz * u, axisX, axisZ, stripeLen, rx, rz, 0.46);
  }
}

/** 绘制黄色/白色斜纹导流岛鼻头（VR 文昌路东段中分护栏端头标配！） */
function pushChevronNose(positions, tipX, tipZ, dirX, dirZ, length, baseHalfW, y) {
  const rx = -dirZ;
  const rz = dirX;
  const baseLX = tipX + dirX * length - rx * baseHalfW;
  const baseLZ = tipZ + dirZ * length - rz * baseHalfW;
  const baseRX = tipX + dirX * length + rx * baseHalfW;
  const baseRZ = tipZ + dirZ * length + rz * baseHalfW;
  const drawEdge = (ax, az, bx, bz, w = 0.18) => {
    const dx = bx - ax;
    const dz = bz - az;
    const l = Math.hypot(dx, dz);
    if (l < 0.15) return;
    const ux = dx / l;
    const uz = dz / l;
    pushOrientedRectLocal(positions, (ax + bx) * 0.5, y, (az + bz) * 0.5, ux, uz, l, -uz, ux, w);
  };
  drawEdge(tipX, tipZ, baseLX, baseLZ, 0.18);
  drawEdge(tipX, tipZ, baseRX, baseRZ, 0.18);
  drawEdge(baseLX, baseLZ, baseRX, baseRZ, 0.18);
  const steps = Math.max(3, Math.floor(length / 0.95));
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const lx = tipX + (baseLX - tipX) * t;
    const lz = tipZ + (baseLZ - tipZ) * t;
    const rxx = tipX + (baseRX - tipX) * t;
    const rzz = tipZ + (baseRZ - tipZ) * t;
    drawEdge(lx, lz, rxx, rzz, 0.30);
  }
}

/** 绘制公交专用道黄色网格停靠框（VR 文昌路中/东段公交站前） */
function pushYellowBusBayBox(positions, cx, cz, ux, uz, length, width, y) {
  const rx = -uz;
  const rz = ux;
  const hl = length * 0.5;
  const hw = width * 0.5;
  pushOrientedRectLocal(positions, cx - rx * hw, y, cz - rz * hw, ux, uz, length, rx, rz, 0.16);
  pushOrientedRectLocal(positions, cx + rx * hw, y, cz + rz * hw, ux, uz, length, rx, rz, 0.16);
  pushOrientedRectLocal(positions, cx - ux * hl, y, cz - uz * hl, rx, rz, width, ux, uz, 0.16);
  pushOrientedRectLocal(positions, cx + ux * hl, y, cz + uz * hl, rx, rz, width, ux, uz, 0.16);
  const nBars = Math.max(4, Math.floor(length / 4.2));
  for (let i = 0; i < nBars; i++) {
    const u0 = -hl + (i / nBars) * length;
    const u1 = -hl + ((i + 1) / nBars) * length;
    const ax = cx + ux * u0 - rx * (hw - 0.12);
    const az = cz + uz * u0 - rz * (hw - 0.12);
    const bx = cx + ux * u1 + rx * (hw - 0.12);
    const bz = cz + uz * u1 + rz * (hw - 0.12);
    const dx = bx - ax;
    const dz = bz - az;
    const dl = Math.hypot(dx, dz) || 1;
    pushOrientedRectLocal(positions, (ax + bx) * 0.5, y, (az + bz) * 0.5, dx / dl, dz / dl, dl, -dz / dl, dx / dl, 0.14);
  }
}

/** 绘制路口待行区虚线框 */
function pushWaitingBox(positions, cx, cz, ux, uz, length, width, y) {
  const rx = -uz;
  const rz = ux;
  const hw = width * 0.5;
  const hl = length * 0.5;
  pushOrientedRectLocal(positions, cx + ux * hl, y, cz + uz * hl, ux, uz, 0.24, rx, rz, width);
  const nDash = Math.max(2, Math.floor(length / 1.65));
  for (let i = 0; i < nDash; i++) {
    const u = -hl + (i + 0.5) * (length / nDash);
    for (const sgn of [-1, 1]) {
      pushOrientedRectLocal(positions, cx + ux * u + rx * sgn * hw, y, cz + uz * u + rz * sgn * hw, ux, uz, 0.80, rx, rz, 0.14);
    }
  }
}

function createClaySyncedVertexMaterial(materialLib, { roughness = 0.78, metalness = 0.08, clayHex = 0xd8d3c9 } = {}) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness,
    metalness,
  });
  const sync = (mode) => {
    const isClay = mode === 'clay';
    mat.vertexColors = !isClay;
    mat.color.setHex(isClay ? clayHex : 0xffffff);
    mat.needsUpdate = true;
  };
  if (materialLib && typeof materialLib.onModeChange === 'function') {
    if (materialLib.mode === 'clay') sync('clay');
    materialLib.onModeChange(sync);
  }
  return mat;
}

const _tmpMatrix = new THREE.Matrix4();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();
const _tmpPos = new THREE.Vector3();
const _tmpScale = new THREE.Vector3();

function pushBox(list, w, h, d, x, y, z, hex, yaw = 0, pitch = 0, roll = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  _tmpEuler.set(pitch, yaw, roll, 'YXZ');
  _tmpQuat.setFromEuler(_tmpEuler);
  _tmpPos.set(x, y, z);
  _tmpScale.set(1, 1, 1);
  _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
  g.applyMatrix4(_tmpMatrix);
  list.push({ geo: g, color: hex, disposeSource: true });
}

function pushCyl(list, rTop, rBot, h, segs, x, y, z, hex, yaw = 0, pitch = 0, roll = 0, openEnded = false) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, segs, 1, openEnded);
  _tmpEuler.set(pitch, yaw, roll, 'YXZ');
  _tmpQuat.setFromEuler(_tmpEuler);
  _tmpPos.set(x, y, z);
  _tmpScale.set(1, 1, 1);
  _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
  g.applyMatrix4(_tmpMatrix);
  list.push({ geo: g, color: hex, disposeSource: true });
}

function pushIco(list, radius, detail, x, y, z, sx, sy, sz, hex, yaw = 0, hemi = false) {
  // 地面低灌木使用 7×3 光滑上半球冠（35 面圆润双过渡环直达 122°，无棱角且省去埋入底面）；
  // 空中树冠用 7×4 平滑球冠，点缀花簇与玉兰灯球用 8 面八面体。
  const g = detail >= 1
    ? (hemi
        ? new THREE.SphereGeometry(radius, 7, 3, 0, Math.PI * 2, 0, Math.PI * 0.68)
        : new THREE.SphereGeometry(radius, 7, 4))
    : new THREE.OctahedronGeometry(radius, 0);
  _tmpEuler.set(0, yaw, 0, 'YXZ');
  _tmpQuat.setFromEuler(_tmpEuler);
  _tmpPos.set(x, y, z);
  _tmpScale.set(sx, sy, sz);
  _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
  g.applyMatrix4(_tmpMatrix);
  list.push({ geo: g, color: hex, disposeSource: true });
}

/** 两点间 3D 圆柱斜撑（供 BRT X-truss 钢架与玉兰灯弧臂使用，4 边开口高效低面） */
function pushStrut(list, ax, ay, az, bx, by, bz, radius, hex) {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len = Math.hypot(dx, dy, dz);
  if (len < 0.05) return;
  const g = new THREE.CylinderGeometry(radius, radius, len, 4, 1, true);
  const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
  _tmpQuat.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  _tmpPos.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
  _tmpScale.set(1, 1, 1);
  _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
  g.applyMatrix4(_tmpMatrix);
  list.push({ geo: g, color: hex, disposeSource: true });
}

/* ============================================================================
 * 4. 河东实景立体资产：花岗岩绿篱中分带、白蓝金属护栏、60m 天蓝 BRT 站、5 球白玉兰路灯
 * ============================================================================ */

/** 实心花岗岩镶边绿化带（严格沿用 #16/#19 实心绿篱芯经验：curbH>=0.44m + 实心绿篱至 +0.86m，人车绝不穿墙，顶板内收不露灰边） */
function emitCurbedPlanterSegment({
  ax,
  az,
  bx,
  bz,
  yA,
  yB,
  width,
  curbH = 0.46,
  wallThick = 0.24,
  solidList,
  walkableCapPos,
  foliageList,
  shrubStyle = 'clipped',
  seed = 1,
}) {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 1.5) return;
  const ux = dx / len;
  const uz = dz / len;
  const rx = -uz;
  const rz = ux;
  const yaw = Math.atan2(ux, uz);
  const cx = (ax + bx) * 0.5;
  const cz = (az + bz) * 0.5;
  const yMid = (yA + yB) * 0.5;
  const slopePitch = -Math.atan2(yB - yA, len);
  const halfW = width * 0.5;

  const curbBodyHex = 0xb5b1a8;
  const curbCapHex = 0xc6c2b9;
  const soilDarkHex = 0x54483c;

  // 左右及两端实心花岗岩石墙（向下扎根 0.14m）
  const wallH = curbH + 0.14;
  const wallCenterY = yMid + curbH * 0.5 - 0.07;
  for (const sgn of [-1, 1]) {
    const off = sgn * (halfW - wallThick * 0.5);
    pushBox(solidList, wallThick, wallH, len, cx + rx * off, wallCenterY, cz + rz * off, curbBodyHex, yaw, slopePitch);
    pushBox(solidList, wallThick + 0.04, 0.06, len + 0.02, cx + rx * off, yMid + curbH - 0.02, cz + rz * off, curbCapHex, yaw, slopePitch);
  }
  for (const endSgn of [-1, 1]) {
    const ex = endSgn < 0 ? ax + ux * (wallThick * 0.5) : bx - ux * (wallThick * 0.5);
    const ez = endSgn < 0 ? az + uz * (wallThick * 0.5) : bz - uz * (wallThick * 0.5);
    const ey = endSgn < 0 ? yA : yB;
    pushBox(solidList, width, wallH, wallThick, ex, ey + curbH * 0.5 - 0.07, ez, curbBodyHex, yaw);
    pushBox(solidList, width + 0.04, 0.06, wallThick + 0.04, ex, ey + curbH - 0.02, ez, curbCapHex, yaw);
  }

  const innerW = Math.max(0.32, width - wallThick * 2);
  const hedgeW = Math.max(0.42, innerW * 0.94);
  const hedgeLen = Math.max(0.4, len - wallThick * 2 - 0.08);
  const upperTopH = Math.max(1.24, curbH + 0.74);
  const upperW = Math.max(0.38, Math.min(hedgeW * 0.90, width - 0.50));
  const midTopH = curbH + 0.42;

  // 实心土台 + 双阶修剪常绿绿篱芯（上达 >=1.24m > 跳跃顶点+0.24m，彻底杜绝起跳潜入！）+ 中轴实心隔板
  pushBox(solidList, innerW, curbH, Math.max(0.2, len - wallThick * 2), cx, yMid + curbH * 0.5, cz, soilDarkHex, yaw, slopePitch);
  pushBox(solidList, hedgeW, midTopH - curbH + 0.04, hedgeLen, cx, yMid + (curbH + midTopH) * 0.5 - 0.02, cz, 0x326e37, yaw, slopePitch);
  pushBox(solidList, upperW, upperTopH - midTopH + 0.04, Math.max(0.3, hedgeLen - 0.14), cx, yMid + (midTopH + upperTopH) * 0.5 - 0.02, cz, 0x3d813f, yaw, slopePitch);
  if (innerW >= 1.2) {
    pushBox(solidList, 0.36, upperTopH - curbH, Math.max(0.3, hedgeLen - 0.20), cx, yMid + (curbH + upperTopH) * 0.5, cz, 0x2e6833, yaw, slopePitch);
  }

  // 柔化收窄的顶层绿篱基垫（藏于叶团下方，零硬楞条外露）
  pushBox(foliageList, upperW * 0.84, 0.14, Math.max(0.25, hedgeLen - 0.30), cx, yMid + upperTopH - 0.08, cz, 0x458e42, yaw, slopePitch);

  // 全宽内嵌高台顶板（藏于实心绿篱与叶团内，高处落上 100% 稳落花坛顶零卡陷！）
  const capHalfW = Math.max(0.22, innerW * 0.48);
  const endInset = Math.min(len * 0.20, wallThick + 0.08);
  const cAx = ax + ux * endInset;
  const cAz = az + uz * endInset;
  const cBx = bx - ux * endInset;
  const cBz = bz - uz * endInset;
  const fracInset = len > 0.01 ? endInset / len : 0;
  const cYa = yA + (yB - yA) * fracInset + midTopH;
  const cYb = yB - (yB - yA) * fracInset + midTopH;
  pushUpQuadLocal(
    walkableCapPos,
    cAx - rx * capHalfW, cYa, cAz - rz * capHalfW,
    cAx + rx * capHalfW, cYa, cAz + rz * capHalfW,
    cBx + rx * capHalfW, cYb, cBz + rz * capHalfW,
    cBx - rx * capHalfW, cYb, cBz - rz * capHalfW
  );

  // 连续交错圆润日漫灌木叶团与柔和花簇点缀（7×3 光滑上半球冠 + 纵长饱满重叠，柔润无棱角且高效！）
  const tuftStep = shrubStyle === 'lush' ? 2.75 : 3.25;
  const nTufts = Math.max(2, Math.floor((len - 0.5) / tuftStep));
  const greens = [0x459241, 0x5cae4d, 0x397c3c, 0x73bf59];
  const blossoms = [0xeb8bb0, 0xf2a8c2, 0xf6e6c8];
  const wideRow = innerW >= 1.6;
  const latOff = wideRow ? Math.min(hedgeW * 0.25, 0.72) : Math.max(0.06, hedgeW * 0.16);
  for (let t = 0; t < nTufts; t++) {
    const h1 = Math.abs(Math.sin((t + seed * 3.1) * 12.9898) * 43758.5453) % 1;
    const h2 = Math.abs(Math.sin((t * 2.7 + seed * 1.9) * 78.233) * 43758.5453) % 1;
    const frac = (t + 0.35 + h1 * 0.30) / nTufts;
    const baseYAtT = yA + (yB - yA) * frac;
    const rad = Math.min(wideRow ? hedgeW * 0.42 : hedgeW * 0.56, (shrubStyle === 'lush' ? 0.76 : 0.62) * (0.94 + h2 * 0.20));
    const rows = wideRow ? [-latOff, latOff] : [((t % 2 === 0 ? 1 : -1) * latOff)];
    for (let ri = 0; ri < rows.length; ri++) {
      const lat = rows[ri] + (h2 - 0.5) * 0.12;
      const tx = ax + dx * frac + rx * lat;
      const tz = az + dz * frac + rz * lat;
      const ty = baseYAtT + upperTopH - 0.16 + h1 * 0.12;
      pushIco(foliageList, rad, 1, tx, ty, tz, 1.24, 0.78, 1.56, greens[(t + seed + ri * 2) % greens.length], yaw + (h1 - 0.5) * 0.35, true);
    }
    if (wideRow && t % 2 === 0) {
      pushIco(foliageList, rad * 1.08, 1, ax + dx * frac, baseYAtT + upperTopH + 0.01 + h2 * 0.08, az + dz * frac, 1.24, 0.74, 1.54, greens[(t + seed) % greens.length], yaw + (h2 - 0.5) * 0.35, true);
    }
    if (shrubStyle !== 'low' && (t + seed) % 4 === 2) {
      const fCol = blossoms[(t + seed) % blossoms.length];
      const fxLat = (t % 2 === 0 ? 1 : -1) * latOff * 0.65;
      pushIco(foliageList, Math.min(0.28, rad * 0.40), 0, ax + dx * frac + rx * fxLat, baseYAtT + upperTopH + 0.34 + h1 * 0.08, az + dz * frac + rz * fxLat, 1.15, 0.65, 1.05, fCol, h2 * Math.PI);
    }
  }
}

/** 真实 3D 羽状椰枣棕榈树（12 片三段弧垂羽叶，东环大道/文昌路绿化带标志） */
function emitMedianDatePalm(x, y, z, scale, yaw, solidList, foliageList) {
  const trunkH = 5.4 * scale;
  pushCyl(solidList, 0.22 * scale, 0.34 * scale, trunkH * 0.34, 7, x, y + trunkH * 0.17, z, 0x6b523d);
  pushCyl(solidList, 0.19 * scale, 0.23 * scale, trunkH * 0.36, 7, x, y + trunkH * 0.51, z, 0x795f48);
  pushCyl(solidList, 0.25 * scale, 0.19 * scale, trunkH * 0.32, 7, x, y + trunkH * 0.84, z, 0x644c38);
  pushIco(foliageList, 0.42 * scale, 1, x, y + trunkH + 0.14 * scale, z, 1.05, 0.72, 1.05, 0x456e35, yaw);

  const topY = y + trunkH + 0.20 * scale;
  const fronds = [
    ...Array.from({ length: 6 }, (_, i) => ({
      ang: yaw + (i / 6) * Math.PI * 2,
      p0: -0.04, p1: 0.56,
      len: 2.65 * scale,
      col0: 0x39793c, col1: 0x5ca44d,
      yOff: -0.02 * scale,
    })),
    ...Array.from({ length: 4 }, (_, i) => ({
      ang: yaw + 0.44 + (i / 4) * Math.PI * 2,
      p0: -0.42, p1: 0.18,
      len: 2.10 * scale,
      col0: 0x4b9046, col1: 0x72bc58,
      yOff: 0.26 * scale,
    })),
  ];
  for (const f of fronds) {
    const dirX = Math.sin(f.ang);
    const dirZ = Math.cos(f.ang);
    const segL = f.len * 0.54;
    const d1 = f.len * 0.27;
    const y1 = topY + f.yOff - Math.sin(f.p0) * d1;
    pushBox(foliageList, 0.48 * scale, 0.08 * scale, segL, x + dirX * d1, y1, z + dirZ * d1, f.col0, f.ang, f.p0);
    const d2 = f.len * 0.74;
    const y2 = y1 - Math.sin(f.p1) * (f.len * 0.44);
    pushBox(foliageList, 0.34 * scale, 0.07 * scale, segL * 0.96, x + dirX * d2, y2, z + dirZ * d2, f.col1, f.ang, f.p1);
  }
}

/** 宽冠常绿香樟 / 粉花洋紫荆 */
function emitMedianCanopyTree(x, y, z, scale, yaw, isBauhinia, solidList, foliageList) {
  pushCyl(solidList, 0.16 * scale, 0.26 * scale, 2.85 * scale, 7, x, y + 1.42 * scale, z, 0x5c4637);
  for (let b = 0; b < 3; b++) {
    const a = yaw + (b * Math.PI * 2) / 3;
    pushCyl(solidList, 0.06 * scale, 0.12 * scale, 1.35 * scale, 5, x + Math.sin(a) * 0.40 * scale, y + 3.05 * scale, z + Math.cos(a) * 0.40 * scale, 0x674f3e, a, 0.48);
  }
  const palette = isBauhinia ? [0xffc6df, 0xffdced, 0xefa5c9, 0xffeef6] : [0x39783e, 0x4d9247, 0x65ae54, 0x7ac262];
  const crownY = y + 4.35 * scale;
  pushIco(foliageList, 1.65 * scale, 1, x, crownY + 0.24 * scale, z, 1.14, 0.84, 1.14, palette[1], yaw);
  for (let k = 0; k < 5; k++) {
    const a = yaw + (k / 5) * Math.PI * 2;
    const r = (1.14 + (k % 2) * 0.30) * scale;
    pushIco(foliageList, (1.10 + (k % 2) * 0.18) * scale, 1, x + Math.sin(a) * r, crownY - 0.12 * scale + (k % 2) * 0.40 * scale, z + Math.cos(a) * r, 1.10, 0.78, 1.10, palette[k % palette.length], a);
  }
}

/** 中国市政白蓝细金属中央护栏（含低矮水泥压条 + 方管立柱 + 上下白横梁 + 交通蓝顶栏 + 端头黄黑警示柱；长段优化为 3.0m/跨降面数保帧率） */
function emitHedongMetalGuardrailRun({
  points,
  sampleY,
  thinList,
  withPlinth = true,
  withEndBollards = true,
  pedestrianStyle = false,
  bayLen = 3.2,
}) {
  if (!points || points.length < 2) return;
  const pureWhite = 0xf0f3f7;
  const roadBlue = 0x1858b4;
  const plinthGrey = 0xb8b5ad;
  const darkFoot = 0x3b4553;
  const warnYellow = 0xf4bf2a;
  const warnBlack = 0x22262d;

  const emitWarningBollard = (bx, by, bz) => {
    pushCyl(thinList, 0.11, 0.13, 0.80, 5, bx, by + 0.42, bz, warnYellow);
    pushCyl(thinList, 0.15, 0.17, 0.10, 5, bx, by + 0.05, bz, darkFoot);
  };

  if (withEndBollards && !pedestrianStyle) {
    const p0 = points[0];
    const pLast = points[points.length - 1];
    emitWarningBollard(p0[0], sampleY(p0[0], p0[1]), p0[1]);
    emitWarningBollard(pLast[0], sampleY(pLast[0], pLast[1]), pLast[1]);
  }

  const effBayLen = Math.max(10.5, bayLen);
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const segLen = Math.hypot(dx, dz);
    if (segLen < 1.2) continue;
    const ux = dx / segLen;
    const uz = dz / segLen;
    const yaw = Math.atan2(ux, uz);
    const baseLift = 0.04;
    const topCol = pedestrianStyle ? pureWhite : roadBlue;

    // 合并直段连续横栏（每 <=36m 合为整体白护栏主体+交通蓝顶栏，连续护栏碰撞 100% 完整！）
    const nSpans = Math.max(1, Math.ceil(segLen / 36.0));
    const spanStep = segLen / nSpans;
    for (let s = 0; s < nSpans; s++) {
      const s0 = s * spanStep;
      const s1 = (s + 1) * spanStep;
      const sm = (s0 + s1) * 0.5;
      const mx = a[0] + ux * sm;
      const mz = a[1] + uz * sm;
      const y0 = sampleY(a[0] + ux * s0, a[1] + uz * s0);
      const y1 = sampleY(a[0] + ux * s1, a[1] + uz * s1);
      const ym = (y0 + y1) * 0.5;
      const pitch = -Math.atan2(y1 - y0, spanStep);
      pushBox(thinList, 0.072, 0.50, spanStep + 0.02, mx, ym + baseLift + 0.45, mz, pureWhite, yaw, pitch);
      pushBox(thinList, 0.080, 0.090, spanStep + 0.02, mx, ym + baseLift + 0.77, mz, topCol, yaw, pitch);
    }

    const nBays = Math.max(1, Math.round(segLen / effBayLen));
    const step = segLen / nBays;
    for (let k = 0; k <= nBays; k++) {
      const sk = k * step;
      const px = a[0] + ux * sk;
      const pz = a[1] + uz * sk;
      const yk = sampleY(px, pz);
      pushBox(thinList, 0.095, 0.84, 0.095, px, yk + 0.44, pz, topCol, yaw);
    }
  }
}

/** 河东标志性 5 球白玉兰大道玉兰路灯（1:1 复刻 VR 文昌路/市民广场 `白玉兰多球路灯`，超轻量化 0 动态光源！） */
function emitMagnoliaStreetlamp({ x, z, y, yaw = 0, thinList, overheadList, emissiveList }) {
  const poleCol = 0xdbe0e6;
  const baseCol = 0x5c6672;
  const globeCol = 0xfff9ec;

  // 实心方基座 + 整段 5 边开口立柱（放入 thinList 显式 obstacle=true, isThinBarrier=true，较原 3 截封口圆柱减面 68%！）
  pushBox(thinList, 0.38, 0.54, 0.38, x, y + 0.27, z, baseCol, yaw);
  pushCyl(thinList, 0.09, 0.16, 6.95, 5, x, y + 3.98, z, poleCol, 0, 0, 0, true);

  // 顶部中央主玉兰花球（y = 7.65m，8 面轻量化高光灯球）
  pushIco(emissiveList, 0.28, 0, x, y + 7.68, z, 1.0, 1.08, 1.0, globeCol, yaw);

  // 四周 4 支弧形优雅玉兰花臂 + 4 颗白玉兰发光灯球（y ≈ 6.95m）
  for (let k = 0; k < 4; k++) {
    const a = yaw + k * (Math.PI * 0.5) + Math.PI * 0.25;
    const dx = Math.sin(a);
    const dz = Math.cos(a);
    const armR = 0.92;
    pushStrut(overheadList, x, y + 6.38, z, x + dx * armR, y + 6.90, z + dz * armR, 0.038, poleCol);
    pushIco(emissiveList, 0.22, 0, x + dx * armR, y + 7.12, z + dz * armR, 1.0, 1.05, 1.0, globeCol, a);
  }
}

/** 河东文昌桥东高架单臂弧形银灰桥梁路灯（0 动态光源） */
function emitBridgeCurvedLamp({ x, z, y, armDirX, armDirZ, thinList, overheadList, emissiveList }) {
  const steel = 0xcfd6de;
  const darkBase = 0x525c68;
  const len = Math.hypot(armDirX, armDirZ) || 1;
  const ax = armDirX / len;
  const az = armDirZ / len;
  const yaw = Math.atan2(ax, az);

  pushCyl(thinList, 0.08, 0.14, 6.45, 5, x, y + 3.22, z, steel, 0, 0, 0, true);
  // 弧形外挑灯臂 + LED 灯头（overheadList + emissiveList）
  pushStrut(overheadList, x, y + 6.35, z, x + ax * 2.25, y + 7.05, z + az * 2.25, 0.052, steel);
  pushBox(overheadList, 0.32, 0.10, 0.68, x + ax * 2.35, y + 7.08, z + az * 2.35, darkBase, yaw);
  pushBox(emissiveList, 0.26, 0.06, 0.56, x + ax * 2.35, y + 7.01, z + az * 2.35, 0xfff6df, yaw);
}

/**
 * 标志性 60m 柳州天蓝色拱顶 X 交叉钢架 BRT / 超级公交站
 * （1:1 复刻 `vr_zone_b_wenchang_east_mixc.png` 与 `LiuzhouMixC.js` 风格！）
 * - 站台微抬石面 -> walkableCapPos（walkable=true, obstacle=false）
 * - 白色立柱、X 交叉斜撑与半高玻璃围栏框架 -> thinList（obstacle=true, isThinBarrier=true, extraObstacle=true）
 * - 天蓝半透明拱顶玻璃 + 围栏蓝玻 -> glassList（obstacle=false）
 * - 顶部白钢桁架纵梁 -> overheadList（obstacle=false）
 * - 檐下暖光灯带 -> emissiveList（0 动态光源）
 * - 站名蓝白牌 -> brtSignPanelsData（1-DC Canvas 图集）
 */
function emitHedongBrtStation({
  cx,
  cz,
  ux,
  uz,
  roadSideSign, // +1 表示车行道在 +right 方向，-1 表示车行道在 -right 方向
  length = 58.0,
  width = 3.8,
  stationRow = 0, // 0..3
  sampleY,
  thinList,
  overheadList,
  glassList,
  emissiveList,
  walkableCapPos,
  brtSignPanelsData,
}) {
  const rx = -uz;
  const rz = ux;
  const yaw = Math.atan2(ux, uz);
  const hl = length * 0.5;
  const hw = width * 0.5;
  const baseY = sampleY(cx, cz);
  const platH = 0.16;
  const roofH = 3.38;
  const whiteSteel = 0xf2f5f9;
  const blueGlass = 0x3db5e6;
  const blueTrim = 0x1a72b8;
  const warmLed = 0xfff3d4;

  // 1) 抬高石材候车岛顶面（walkableCapPos，比周边路面高 0.16m，无缝步上零绊脚）
  const pAx = cx - ux * (hl + 0.8);
  const pAz = cz - uz * (hl + 0.8);
  const pBx = cx + ux * (hl + 0.8);
  const pBz = cz + uz * (hl + 0.8);
  const yA = sampleY(pAx, pAz) + platH;
  const yB = sampleY(pBx, pBz) + platH;
  pushUpQuadLocal(
    walkableCapPos,
    pAx - rx * (hw + 0.45), yA, pAz - rz * (hw + 0.45),
    pAx + rx * (hw + 0.45), yA, pAz + rz * (hw + 0.45),
    pBx + rx * (hw + 0.45), yB, pBz + rz * (hw + 0.45),
    pBx - rx * (hw + 0.45), yB, pBz - rz * (hw + 0.45)
  );
  // 站台实心外缘低矮路缘（0.16m 仅装饰不挡步行，放 overheadList/walkable 旁薄边）
  pushBox(overheadList, width + 0.9, 0.16, length + 1.6, cx, baseY + 0.07, cz, 0xc4c1b8, yaw);

  // 2) 天蓝色拱顶三段式弧形玻璃雨棚（真实 3D 厚度，零纸片！y >= 3.25m）
  const yMid = (yA + yB) * 0.5;
  const pitch = -Math.atan2(yB - yA, length + 1.6);
  pushBox(glassList, width * 0.52, 0.14, length, cx, yMid + roofH + 0.12, cz, blueGlass, yaw, pitch);
  pushBox(glassList, width * 0.34, 0.12, length, cx - rx * (width * 0.36), yMid + roofH - 0.02, cz - rz * (width * 0.36), blueGlass, yaw, pitch, 0.24);
  pushBox(glassList, width * 0.34, 0.12, length, cx + rx * (width * 0.36), yMid + roofH - 0.02, cz + rz * (width * 0.36), blueGlass, yaw, pitch, -0.24);

  // 3) 纵贯两侧白色双弦檐口钢梁 + 天蓝色品牌檐饰条（overheadList，y >= 3.1m）
  for (const sgn of [-1, 1]) {
    const ox = rx * sgn * (hw - 0.14);
    const oz = rz * sgn * (hw - 0.14);
    pushBox(overheadList, 0.18, 0.22, length + 0.3, cx + ox, yMid + roofH - 0.14, cz + oz, whiteSteel, yaw, pitch);
    pushBox(overheadList, 0.08, 0.14, length + 0.34, cx + rx * sgn * (hw - 0.04), yMid + roofH - 0.12, cz + rz * sgn * (hw - 0.04), blueTrim, yaw, pitch);
  }

  // 4) 白色双排钢管立柱 + 标志性 X 交叉斜撑框架 + 靠车道侧半高蓝色玻璃登车护栏（留出 3 个宽大登车口！）
  const bays = 9;
  const bayLen = length / bays;
  const colOff = hw - 0.28;
  const roadEdgeOff = roadSideSign * (hw - 0.24);
  const backEdgeOff = -roadSideSign * (hw - 0.28);

  for (let i = 0; i <= bays; i++) {
    const u = -hl + i * bayLen;
    const bx = cx + ux * u;
    const bz = cz + uz * u;
    const by = sampleY(bx, bz) + platH;

    // 后排与前排白色圆柱立柱（5 边开口，thinList obstacle=true, isThinBarrier=true）
    pushCyl(thinList, 0.085, 0.095, roofH - 0.18, 5, bx + rx * backEdgeOff, by + (roofH - 0.18) * 0.5, bz + rz * backEdgeOff, whiteSteel, 0, 0, 0, true);
    if (i % 2 === 0 || i === bays) {
      pushCyl(thinList, 0.085, 0.095, roofH - 0.18, 5, bx + rx * roadEdgeOff, by + (roofH - 0.18) * 0.5, bz + rz * roadEdgeOff, whiteSteel, 0, 0, 0, true);
    }

    // 屋顶横向拱肋
    pushBox(overheadList, width - 0.12, 0.12, 0.14, bx, by + roofH - 0.06, bz, whiteSteel, yaw);

    if (i < bays) {
      const uNext = u + bayLen;
      const nx = cx + ux * uNext;
      const nz = cz + uz * uNext;
      const ny = sampleY(nx, nz) + platH;
      const mx = (bx + nx) * 0.5;
      const mz = (bz + nz) * 0.5;
      const my = (by + ny) * 0.5;

      // 标志性 X 交叉白钢架（在后排隔跨安装，1:1 复刻 VR `vr_zone_b_wenchang_east_mixc.png` 左上角 BRT 廊架！）
      if (i % 3 === 0 || i === bays - 1) {
        const bx0 = bx + rx * backEdgeOff;
        const bz0 = bz + rz * backEdgeOff;
        const nx0 = nx + rx * backEdgeOff;
        const nz0 = nz + rz * backEdgeOff;
        pushStrut(thinList, bx0, by + 0.18, bz0, nx0, ny + roofH - 0.26, nz0, 0.062, whiteSteel);
        pushStrut(thinList, nx0, ny + 0.18, nz0, bx0, by + roofH - 0.26, bz0, 0.062, whiteSteel);
      }

      // 靠车道侧半高蓝色玻璃登车隔离栏（i=2,5,8,10 留 4 个 4.8m 宽敞登车门，其余封闭防误闯机动车道）
      const isBoardingDoor = (i === 2 || i === 5 || i === 8 || i === 10);
      if (!isBoardingDoor) {
        const gx = mx + rx * roadEdgeOff;
        const gz = mz + rz * roadEdgeOff;
        pushBox(thinList, 0.08, 0.08, bayLen - 0.16, gx, my + 1.06, gz, whiteSteel, yaw);
        pushBox(thinList, 0.08, 0.08, bayLen - 0.16, gx, my + 0.24, gz, whiteSteel, yaw);
        pushBox(glassList, 0.06, 0.78, bayLen - 0.24, gx, my + 0.65, gz, blueGlass, yaw);
      }

      // 候车长椅（放在后排 X-truss 跨内侧）
      if (i === 3 || i === 7) {
        const sx = mx + rx * (backEdgeOff + roadSideSign * 0.65);
        const sz = mz + rz * (backEdgeOff + roadSideSign * 0.65);
        addBench(
          brtSignPanelsData,
          sx,
          my + 0.49,
          sz,
          Math.atan2(rx * roadSideSign, rz * roadSideSign),
          2.4,
          '快速公交候车椅'
        );
        pushBox(thinList, 0.52, 0.08, 2.4, sx, my + 0.45, sz, 0xdfe4ea, yaw);
        pushBox(thinList, 0.44, 0.44, 0.12, sx - ux * 0.9, my + 0.22, sz - uz * 0.9, 0x4b5563, yaw);
        pushBox(thinList, 0.44, 0.44, 0.12, sx + ux * 0.9, my + 0.22, sz + uz * 0.9, 0x4b5563, yaw);
      }

      // 檐下暖白 LED 线灯（emissiveList，0 动态光源）
      if (i % 2 === 0) {
        pushBox(emissiveList, 0.16, 0.06, bayLen * 0.62, mx, my + roofH - 0.20, mz, warmLed, yaw);
      }
    }
  }

  // 5) 站名蓝底白字灯箱牌（站台中央面对车行道 + 面对人行道双面）
  brtSignPanelsData.push({
    cx: cx + rx * (roadSideSign * (hw + 0.06)),
    cy: yMid + roofH + 0.14,
    cz: cz + rz * (roadSideSign * (hw + 0.06)),
    yaw: Math.atan2(rx * roadSideSign, rz * roadSideSign),
    w: 7.2,
    h: 0.72,
    row: stationRow,
  });
  brtSignPanelsData.push({
    cx: cx - rx * (roadSideSign * (hw + 0.06)),
    cy: yMid + roofH + 0.14,
    cz: cz - rz * (roadSideSign * (hw + 0.06)),
    yaw: Math.atan2(-rx * roadSideSign, -rz * roadSideSign),
    w: 7.2,
    h: 0.72,
    row: stationRow,
  });
}

/* ============================================================================
 * 5. 河东真实目的地交通蓝龙门指路牌（8 行 Canvas 2D 图集 + 双桁架悬臂）
 * ============================================================================ */

const HEDONG_GANTRY_PANELS = Object.freeze([
  // 0: 文昌路西段 EB（Shot 2 视野）
  { leftDir: 'left', leftZh: '桂中大道', leftEn: 'Guizhong Ave', midDir: 'up', midZh: '文昌路 东环', midEn: 'Wenchang Rd', rightDir: 'right', rightZh: '工业博物馆', rightEn: 'Ind. Museum' },
  // 1: 文昌路中段 EB（逼近东环下穿）
  { leftDir: 'left', leftZh: '城中万达', leftEn: 'Wanda Plaza', midDir: 'up', midZh: '文昌路下穿', midEn: 'Underpass', rightDir: 'right', rightZh: '东环大道', rightEn: 'Donghuan Ave' },
  // 2: 文昌路下穿南辅道 EB（Shot 4 视野）
  { leftDir: 'left', leftZh: '东环大道(北)', leftEn: 'Donghuan N', midDir: 'up', midZh: '市人民医院', midEn: 'Peoples Hosp', rightDir: 'right', rightZh: '东环大道(南)', rightEn: 'Donghuan S' },
  // 3: 文昌路东段 EB（Shot 5 视野，彻底替代错误跨江牌！）
  { leftDir: 'left', leftZh: '广西科技大学', leftEn: 'GXUST South', midDir: 'up', midZh: '静兰大桥', midEn: 'Jinglan Br', rightDir: 'right', rightZh: '华润万象城', rightEn: 'Liuzhou MixC' },
  // 4: 文昌路东段 WB
  { leftDir: 'left', leftZh: '华润路', leftEn: 'Huarun Rd', midDir: 'up', midZh: '东环 文昌桥', midEn: 'Wenchang Br', rightDir: 'right', rightZh: '市人民医院', rightEn: 'Peoples Hosp' },
  // 5: 文昌路中段 WB（逼近桂中大道）
  { leftDir: 'left', leftZh: '窑埠古镇', leftEn: 'Yaobu Town', midDir: 'up', midZh: '文昌大桥', midEn: 'Wenchang Br', rightDir: 'right', rightZh: '市民广场', rightEn: 'Civic Square' },
  // 6: 桂中大道 NB（市民广场东）
  { leftDir: 'left', leftZh: '柳州市政府', leftEn: 'City Hall', midDir: 'up', midZh: '潭中东路', midEn: 'Tanzhong E', rightDir: 'right', rightZh: '阳光100', rightEn: 'Sunshine 100' },
  // 7: 东环大道 SB（万达/广西科大西）
  { leftDir: 'left', leftZh: '广西科大', leftEn: 'GXUST West', midDir: 'up', midZh: '东环大道', midEn: 'Donghuan Ave', rightDir: 'right', rightZh: '城中万达', rightEn: 'Wanda Plaza' },
]);

const HEDONG_BRT_NAMES = Object.freeze([
  { zh: '市民广场 · 阳光100站', en: 'Civic Square / Sunshine 100 BRT' },
  { zh: '柳州市人民医院站', en: 'Liuzhou Peoples Hospital BRT' },
  { zh: '万象城西 · 广西科大站', en: 'MixC West / GXUST South BRT' },
  { zh: '广西科大南门 · 万象城站', en: 'GXUST South Gate / MixC BRT' },
]);

function drawGantryVectorArrow(ctx, cx, cy, size, dir) {
  ctx.save();
  ctx.translate(cx, cy);
  if (dir === 'right') ctx.rotate(Math.PI * 0.5);
  else if (dir === 'left') ctx.rotate(-Math.PI * 0.5);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.54);
  ctx.lineTo(size * 0.45, -size * 0.04);
  ctx.lineTo(size * 0.17, -size * 0.04);
  ctx.lineTo(size * 0.17, size * 0.54);
  ctx.lineTo(-size * 0.17, size * 0.54);
  ctx.lineTo(-size * 0.17, -size * 0.04);
  ctx.lineTo(-size * 0.45, -size * 0.04);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

let _cachedHedongGantryTex = null;
function getHedongGantryAtlasTexture() {
  if (_cachedHedongGantryTex) return _cachedHedongGantryTex;
  const W = 1024;
  const H = 2048;
  const rowH = H / 8;
  const surf = createScaledCanvas2D(W, H);
  if (!surf) return null;
  const { canvas, ctx } = surf;

  for (let i = 0; i < 8; i++) {
    const p = HEDONG_GANTRY_PANELS[i];
    const y0 = i * rowH;

    const grad = ctx.createLinearGradient(0, y0, 0, y0 + rowH);
    grad.addColorStop(0, '#1c66cc');
    grad.addColorStop(1, '#124a9e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y0, W, rowH);

    ctx.strokeStyle = '#f6faff';
    ctx.lineWidth = 8;
    ctx.strokeRect(16, y0 + 16, W - 32, rowH - 32);

    const colW = W / 3;
    ctx.fillStyle = 'rgba(255,255,255,0.46)';
    ctx.fillRect(colW - 2, y0 + 34, 4, rowH - 68);
    ctx.fillRect(colW * 2 - 2, y0 + 34, 4, rowH - 68);

    const cols = [
      { x0: 0, dir: p.leftDir, zh: p.leftZh, en: p.leftEn },
      { x0: colW, dir: p.midDir, zh: p.midZh, en: p.midEn },
      { x0: colW * 2, dir: p.rightDir, zh: p.rightZh, en: p.rightEn },
    ];
    for (const c of cols) {
      const cx = c.x0 + colW * 0.5;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 42px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
      ctx.fillText(c.zh, cx, y0 + rowH * 0.30);
      ctx.fillStyle = 'rgba(232,243,255,0.92)';
      ctx.font = '600 21px "Inter", "Helvetica Neue", Arial, sans-serif';
      ctx.fillText(c.en, cx, y0 + rowH * 0.53);
      drawGantryVectorArrow(ctx, cx, y0 + rowH * 0.77, 44, c.dir);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  _cachedHedongGantryTex = optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 16 });
  return _cachedHedongGantryTex;
}

let _cachedHedongBrtTex = null;
function getHedongBrtSignAtlasTexture() {
  if (_cachedHedongBrtTex) return _cachedHedongBrtTex;
  const W = 1024;
  const H = 512;
  const rowH = H / 4;
  const surf = createScaledCanvas2D(W, H);
  if (!surf) return null;
  const { canvas, ctx } = surf;

  for (let i = 0; i < 4; i++) {
    const item = HEDONG_BRT_NAMES[i];
    const y0 = i * rowH;
    const grad = ctx.createLinearGradient(0, y0, W, y0);
    grad.addColorStop(0, '#0f5fa8');
    grad.addColorStop(0.5, '#1978c8');
    grad.addColorStop(1, '#0f5fa8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y0, W, rowH);

    // 左侧醒目天蓝 BRT 徽标块
    ctx.fillStyle = '#3cc0f0';
    ctx.fillRect(24, y0 + 18, 120, rowH - 36);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 38px "Inter", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('BRT', 84, y0 + rowH * 0.52);

    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, y0 + 10, W - 20, rowH - 20);

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.font = '700 44px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
    ctx.fillText(item.zh, 174, y0 + rowH * 0.38);
    ctx.fillStyle = 'rgba(225,244,255,0.92)';
    ctx.font = '600 22px "Inter", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText(item.en, 176, y0 + rowH * 0.74);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  _cachedHedongBrtTex = optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 16 });
  return _cachedHedongBrtTex;
}

function emitHedongGantrySign({
  x,
  z,
  y,
  armDirX,
  armDirZ,
  armLen = 7.4,
  panelW = 5.6,
  panelH = 1.85,
  panelRow = 0,
  thinList,
  overheadList,
  panelMeshesData,
}) {
  const steel = 0xd0d7e1;
  const collar = 0x525d6b;
  const backPlate = 0x7b8796;
  const len = Math.hypot(armDirX, armDirZ) || 1;
  const ax = armDirX / len;
  const az = armDirZ / len;
  const yaw = Math.atan2(ax, az);

  // 1) 立柱（thinList obstacle=true, isThinBarrier=true, extraObstacle=true）
  pushCyl(thinList, 0.34, 0.38, 0.22, 10, x, y + 0.11, z, collar);
  pushCyl(thinList, 0.23, 0.27, 1.05, 10, x, y + 0.72, z, 0x9aa4b2);
  pushCyl(thinList, 0.15, 0.20, 6.05, 10, x, y + 4.18, z, steel);
  pushCyl(thinList, 0.17, 0.17, 0.14, 10, x, y + 7.26, z, collar);

  // 2) 高空双弦悬臂钢桁架（y >= 6.25m, overheadList obstacle=false）
  const armCx = x + ax * (armLen * 0.5);
  const armCz = z + az * (armLen * 0.5);
  pushCyl(overheadList, 0.075, 0.090, armLen, 8, armCx, y + 6.92, armCz, steel, yaw, Math.PI * 0.5);
  pushCyl(overheadList, 0.075, 0.090, armLen, 8, armCx, y + 6.32, armCz, steel, yaw, Math.PI * 0.5);
  for (let d = 0.8; d < armLen - 0.4; d += 1.0) {
    pushCyl(overheadList, 0.028, 0.028, 0.60, 6, x + ax * d, y + 6.62, z + az * d, collar);
    if (d + 1.0 < armLen - 0.3) {
      pushCyl(overheadList, 0.022, 0.022, 1.12, 6, x + ax * (d + 0.5), y + 6.62, z + az * (d + 0.5), steel, yaw, 0.98);
    }
  }

  // 3) 实心金属背框 + 双面贴图牌面
  const boardDist = armLen - panelW * 0.5 - 0.25;
  const bx = x + ax * boardDist;
  const bz = z + az * boardDist;
  const by = y + 7.16;
  pushBox(overheadList, 0.10, panelH + 0.08, panelW + 0.08, bx, by, bz, backPlate, yaw);

  panelMeshesData.push({ bx, by, bz, yaw, panelW, panelH, panelRow });
}

function buildHedongGantryPanelsMesh(panelMeshesData, materialLib) {
  if (!panelMeshesData || panelMeshesData.length === 0) return null;
  const positions = [];
  const normals = [];
  const uvs = [];
  const _mat = new THREE.Matrix4();
  const _quat = new THREE.Quaternion();
  const _euler = new THREE.Euler();
  const _pos = new THREE.Vector3();
  const _nrm = new THREE.Vector3();
  const _scale = new THREE.Vector3(1, 1, 1);

  for (const pm of panelMeshesData) {
    const hw = pm.panelW * 0.5;
    const hh = pm.panelH * 0.5;
    const vMax = 1.0 - pm.panelRow * 0.125;
    const vMin = vMax - 0.125;

    _euler.set(0, pm.yaw, 0);
    _quat.setFromEuler(_euler);
    _pos.set(pm.bx, pm.by, pm.bz);
    _mat.compose(_pos, _quat, _scale);

    const faces = [
      {
        nx: 1,
        verts: [
          [0.062, -hh, hw, 0, vMin],
          [0.062, -hh, -hw, 1, vMin],
          [0.062, hh, -hw, 1, vMax],
          [0.062, hh, hw, 0, vMax],
        ],
      },
      {
        nx: -1,
        verts: [
          [-0.062, -hh, -hw, 0, vMin],
          [-0.062, -hh, hw, 1, vMin],
          [-0.062, hh, hw, 1, vMax],
          [-0.062, hh, -hw, 0, vMax],
        ],
      },
    ];
    for (const f of faces) {
      _nrm.set(f.nx, 0, 0).applyQuaternion(_quat).normalize();
      for (const idx of [0, 1, 2, 0, 2, 3]) {
        const v = f.verts[idx];
        _pos.set(v[0], v[1], v[2]).applyMatrix4(_mat);
        positions.push(_pos.x, _pos.y, _pos.z);
        normals.push(_nrm.x, _nrm.y, _nrm.z);
        uvs.push(v[3], v[4]);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const tex = getHedongGantryAtlasTexture();
  const mat = new THREE.MeshStandardMaterial({
    color: tex ? 0xffffff : 0x1858b4,
    map: tex,
    emissive: tex ? 0xffffff : 0x1858b4,
    emissiveMap: tex,
    emissiveIntensity: 0.16,
    roughness: 0.36,
    metalness: 0.08,
  });
  if (materialLib && typeof materialLib.onModeChange === 'function') {
    const sync = (mode) => {
      mat.map = mode === 'clay' ? null : tex;
      mat.emissiveMap = mode === 'clay' ? null : tex;
      mat.color.setHex(mode === 'clay' ? 0xd2d6dc : 0xffffff);
      mat.emissiveIntensity = mode === 'clay' ? 0.0 : 0.16;
      mat.needsUpdate = true;
    };
    if (materialLib.mode === 'clay') sync('clay');
    materialLib.onModeChange(sync);
  }

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'HedongGantrySignPanels';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.obstacle = false; // collision-allow-passthrough: overhead gantry traffic sign panels at y >= 6.2m
  mesh.userData.skipAnimeOutline = true;
  return mesh;
}

function buildHedongBrtSignPanelsMesh(brtSignPanelsData, materialLib) {
  if (!brtSignPanelsData || brtSignPanelsData.length === 0) return null;
  const positions = [];
  const normals = [];
  const uvs = [];
  const _mat = new THREE.Matrix4();
  const _quat = new THREE.Quaternion();
  const _euler = new THREE.Euler();
  const _pos = new THREE.Vector3();
  const _nrm = new THREE.Vector3();
  const _scale = new THREE.Vector3(1, 1, 1);

  for (const pm of brtSignPanelsData) {
    const hw = pm.w * 0.5;
    const hh = pm.h * 0.5;
    const vMax = 1.0 - pm.row * 0.25;
    const vMin = vMax - 0.25;
    _euler.set(0, pm.yaw, 0);
    _quat.setFromEuler(_euler);
    _pos.set(pm.cx, pm.cy, pm.cz);
    _mat.compose(_pos, _quat, _scale);

    _nrm.set(0, 0, 1).applyQuaternion(_quat).normalize();
    const verts = [
      [-hw, -hh, 0.02, 0, vMin],
      [hw, -hh, 0.02, 1, vMin],
      [hw, hh, 0.02, 1, vMax],
      [-hw, hh, 0.02, 0, vMax],
    ];
    for (const idx of [0, 1, 2, 0, 2, 3]) {
      const v = verts[idx];
      _pos.set(v[0], v[1], v[2]).applyMatrix4(_mat);
      positions.push(_pos.x, _pos.y, _pos.z);
      normals.push(_nrm.x, _nrm.y, _nrm.z);
      uvs.push(v[3], v[4]);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const tex = getHedongBrtSignAtlasTexture();
  const mat = new THREE.MeshStandardMaterial({
    color: tex ? 0xffffff : 0x1978c8,
    map: tex,
    emissive: tex ? 0xffffff : 0x1978c8,
    emissiveMap: tex,
    emissiveIntensity: 0.20,
    roughness: 0.34,
    metalness: 0.08,
  });
  if (materialLib && typeof materialLib.onModeChange === 'function') {
    const sync = (mode) => {
      mat.map = mode === 'clay' ? null : tex;
      mat.emissiveMap = mode === 'clay' ? null : tex;
      mat.color.setHex(mode === 'clay' ? 0xd2d6dc : 0xffffff);
      mat.emissiveIntensity = mode === 'clay' ? 0.0 : 0.20;
      mat.needsUpdate = true;
    };
    if (materialLib.mode === 'clay') sync('clay');
    materialLib.onModeChange(sync);
  }

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'HedongBrtSignPanels';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.obstacle = false; // collision-allow-passthrough: overhead BRT station fascia signboards at y >= 3.2m
  mesh.userData.skipAnimeOutline = true;
  return mesh;
}

// 材质监听会存活到退出游戏。单独建作用域，避免连带保留整张河东高程表、
// 路口避让索引以及已合批的原件。
function bindHedongMaterial(lib, material, kind) {
  if (typeof lib?.onModeChange !== 'function') return;
  function sync(mode) {
    const clay = mode === 'clay';
    if (kind === 'glass') {
      material.vertexColors = !clay;
      material.color.setHex(clay ? 0xd2dce4 : 0xffffff);
      material.opacity = clay ? 0.85 : 0.72;
    } else if (kind === 'emissive') {
      material.emissiveIntensity = clay ? 0 : 0.68;
    } else {
      material.color.setHex(clay ? 0xcac2bc : 0xb7554c);
    }
    material.needsUpdate = true;
  }
  if (lib.mode === 'clay') sync('clay');
  lib.onModeChange(sync);
}

/* ============================================================================
 * 6. 精确路面标高采样器 + 文昌桥东高架精确 S 曲线高程函数（实测校验 0 误差）
 * ============================================================================ */

function buildHedongDeckSampler(groundRoads, terrainSampler, mapCtx) {
  const segs = [];
  const CELL = 24.0;
  const SEARCH_R = 20.0;
  const SEARCH_R_SQ = SEARCH_R * SEARCH_R;
  const grid = new Map();

  for (const r of groundRoads || []) {
    if (!r || !r.pts || r.pts.length < 2 || !r.frames?.yDeckArr || r.spec.rank < 1) continue;
    const pts = r.pts;
    const yArr = r.frames.yDeckArr;
    for (let i = 0; i + 1 < pts.length; i++) {
      const ax = pts[i][0];
      const az = pts[i][1];
      const bx = pts[i + 1][0];
      const bz = pts[i + 1][1];
      if (
        Math.max(ax, bx) < HEDONG_AXIS_BOUNDS.minX - 25 ||
        Math.min(ax, bx) > HEDONG_AXIS_BOUNDS.maxX + 25 ||
        Math.max(az, bz) < HEDONG_AXIS_BOUNDS.minZ - 25 ||
        Math.min(az, bz) > HEDONG_AXIS_BOUNDS.maxZ + 25
      ) {
        continue;
      }
      const dx = bx - ax;
      const dz = bz - az;
      const l2 = dx * dx + dz * dz;
      if (l2 < 0.04) continue;
      const id = segs.length;
      segs.push({ ax, az, dx, dz, l2, ya: yArr[i], yb: yArr[i + 1] });

      const gx0 = Math.floor((ax < bx ? ax : bx) / CELL);
      const gx1 = Math.floor((ax > bx ? ax : bx) / CELL);
      const gz0 = Math.floor((az < bz ? az : bz) / CELL);
      const gz1 = Math.floor((az > bz ? az : bz) / CELL);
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

  const visited = new Uint32Array(segs.length);
  let stamp = 0;

  return function sampleDeckY(x, z) {
    stamp += 1;
    if (stamp === 0xffffffff) {
      visited.fill(0);
      stamp = 1;
    }
    let bestDSq = SEARCH_R_SQ;
    let bestId = 0x7fffffff;
    let bestY = null;

    const gx0 = Math.floor((x - SEARCH_R) / CELL);
    const gx1 = Math.floor((x + SEARCH_R) / CELL);
    const gz0 = Math.floor((z - SEARCH_R) / CELL);
    const gz1 = Math.floor((z + SEARCH_R) / CELL);
    for (let gx = gx0; gx <= gx1; gx++) {
      const rowBase = (gx + 32768) * 65536;
      for (let gz = gz0; gz <= gz1; gz++) {
        const list = grid.get(rowBase + (gz + 32768));
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const id = list[k];
          if (visited[id] === stamp) continue;
          visited[id] = stamp;
          const s = segs[id];
          let t = ((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.l2;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
          const ddx = x - (s.ax + t * s.dx);
          const ddz = z - (s.az + t * s.dz);
          const dSq = ddx * ddx + ddz * ddz;
          if (dSq < bestDSq || (dSq === bestDSq && id < bestId)) {
            bestDSq = dSq;
            bestId = id;
            bestY = s.ya + (s.yb - s.ya) * t;
          }
        }
      }
    }
    const baseH = terrainSampler ? terrainSampler.sampleMax(x, z) : mapCtx.sampleHeight(x, z);
    const minY = baseH + 0.186;
    if (bestY === null) return minY;
    return Math.max(bestY, minY - 0.02);
  };
}

/** 实测精确文昌桥东高架落坡顶面高程曲线（1148..1360.5，分段线性插值实测 ViaductDecks 顶面，误差 < 1.5cm！） */
const EAST_VIADUCT_EB_PROF = [
  [1150, 4.184], [1250, 4.186], [1266.6, 4.185], [1270, 4.183], [1280, 3.820],
  [1290, 3.217], [1300, 2.380], [1310, 1.431], [1320, 0.455], [1330, -0.482],
  [1340, -1.255], [1350, -1.801], [1360.5, -1.997],
];
const EAST_VIADUCT_WB_PROF = [
  [1150, 4.184], [1235.6, 4.184], [1250, 3.946], [1270, 2.993], [1290, 1.607],
  [1310, 0.110], [1330, -1.177], [1350, -1.933], [1358.4, -1.997],
];

function samplePiecewiseProfile(prof, x) {
  if (x <= prof[0][0]) return prof[0][1];
  for (let i = 1; i < prof.length; i++) {
    if (x <= prof[i][0]) {
      const [x0, y0] = prof[i - 1];
      const [x1, y1] = prof[i];
      const t = (x - x0) / Math.max(0.001, x1 - x0);
      return y0 + (y1 - y0) * t;
    }
  }
  return prof[prof.length - 1][1];
}

/* ============================================================================
 * 7. 主入口：构建河东文昌现代中轴全套立体路面增强、BRT、砖红慢行道、白玉兰灯与蓝龙门
 * ============================================================================ */

export function buildHedongAxisRoadUpgrades({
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
  if (!group || !buckets || !mapCtx) return null;


  const emitGuardedArrow = (x, yOrFn, z, fx, fz, rx, rz, type = 'straight', opts = {}) => {
    const isWide = type !== 'straight';
    if (
      markingCtx &&
      !markingCtx.tryPlaceArrow({
        x,
        z,
        fx,
        fz,
        rx,
        rz,
        roadId: opts.roadId ?? -1,
        kind: 'arrow',
        halfLen: 2.55,
        halfW: isWide ? 1.15 : 0.65,
        otherMargin: opts.otherMargin ?? 0.55,
        flankMargin: opts.flankMargin ?? 0.35,
        cwMargin: opts.cwMargin ?? 0.65,
        requireOnAsphalt: opts.requireOnAsphalt ?? true,
        isElevated: Boolean(opts.isElevated),
        source: opts.source ?? 'hedong_manual',
      })
    ) {
      return false;
    }
    pushDirectionalArrow(buckets.markingWhite, x, yOrFn, z, fx, fz, rx, rz, type);
    return true;
  };

  const sampleY = buildHedongDeckSampler(groundRoads, terrainSampler, mapCtx);
  const sampleMarkY = (x, z, extraLift = 0.0) => {
    const yRoad = sampleY(x, z);
    const yTerr = terrainSampler ? terrainSampler.sampleMax(x, z) + 0.186 : yRoad;
    return Math.max(yRoad, yTerr) + 0.036 + extraLift;
  };

  const solidList = [];
  const thinList = [];
  const overheadList = [];
  const foliageList = [];
  const glassList = [];
  const emissiveList = [];
  const terracottaBikePos = [];
  const walkableCapPos = [];
  const panelMeshesData = [];
  const brtSignPanelsData = [];
  const realisticTrees = [];

  // 辅助：细分沥青内隙填补带（绝不越界覆盖外侧人行道！）
  const fillAsphaltStrip = (ax, az, bx, bz, halfSpan) => {
    const len = Math.hypot(bx - ax, bz - az) || 1;
    const steps = Math.max(2, Math.ceil(len / 8.0));
    const dx = bx - ax;
    const dz = bz - az;
    const rx = -dz / len;
    const rz = dx / len;
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const x0 = ax + dx * t0;
      const z0 = az + dz * t0;
      const x1 = ax + dx * t1;
      const z1 = az + dz * t1;
      const y0 = sampleY(x0, z0) - 0.004;
      const y1 = sampleY(x1, z1) - 0.004;
      pushUpQuadLocal(
        buckets.majorAsphalt,
        x0 - rx * halfSpan, y0, z0 - rz * halfSpan,
        x0 + rx * halfSpan, y0, z0 + rz * halfSpan,
        x1 + rx * halfSpan, y1, z1 + rz * halfSpan,
        x1 - rx * halfSpan, y1, z1 - rz * halfSpan
      );
    }
  };

  // 辅助：细分铺设醒目砖红塑胶专用非机动车道 + 两侧洁白边线与骑行引导虚线
  const emitTerracottaBikeStrip = (ax, az, bx, bz, width = 2.5, withWhiteEdges = true) => {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 2.0) return;
    const ux = dx / len;
    const uz = dz / len;
    const rx = -uz;
    const rz = ux;
    const steps = Math.max(2, Math.ceil(len / 6.0));
    const hw = width * 0.5;
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const x0 = ax + dx * t0;
      const z0 = az + dz * t0;
      const x1 = ax + dx * t1;
      const z1 = az + dz * t1;
      const y0 = sampleMarkY(x0, z0, -0.012);
      const y1 = sampleMarkY(x1, z1, -0.012);
      pushUpQuadLocal(
        terracottaBikePos,
        x0 - rx * hw, y0, z0 - rz * hw,
        x0 + rx * hw, y0, z0 + rz * hw,
        x1 + rx * hw, y1, z1 + rz * hw,
        x1 - rx * hw, y1, z1 - rz * hw
      );
      if (withWhiteEdges) {
        for (const sgn of [-1, 1]) {
          pushStripLocal(buckets.markingWhite, [x0, z0], [x1, z1], rx, rz, rx, rz, y0 + 0.014, y1 + 0.014, sgn * (hw - 0.09), 0.09);
        }
        if (s % 2 === 0 && width >= 2.2) {
          pushStripLocal(buckets.markingWhite, [x0, z0], [x1, z1], rx, rz, rx, rz, y0 + 0.014, y1 + 0.014, 0, 0.08);
        }
      }
    }
  };

  // 辅助：细分铺设中央双黄实线（每 ~6m 细分紧贴路面，零沉没！）
  const emitSubdividedDoubleYellow = (ax, az, bx, bz, sepOff = 0.28, stripW = 0.11) => {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 1.5) return;
    const rx = -dz / len;
    const rz = dx / len;
    const steps = Math.max(2, Math.ceil(len / 6.0));
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const p0 = [ax + dx * t0, az + dz * t0];
      const p1 = [ax + dx * t1, az + dz * t1];
      if (markingCtx && !markingCtx.isLineSpanClearOfCrosswalks(p0[0], p0[1], p1[0], p1[1], 0.45, 0.28)) continue;
      const y0 = sampleMarkY(p0[0], p0[1], 0.006);
      const y1 = sampleMarkY(p1[0], p1[1], 0.006);
      for (const off of [-sepOff, sepOff]) {
        pushStripLocal(buckets.markingYellow, p0, p1, rx, rz, rx, rz, y0, y1, off, stripW);
      }
    }
  };

  /* --------------------------------------------------------------------------
   * A. 无缝中央沥青垫底（彻底消除双幅大道间的窄缝与碎砖残条，绝不覆及外侧人行道）
   * -------------------------------------------------------------------------- */
  fillAsphaltStrip(1360.5, -995.4, 1529.4, -1011.0, 2.8); // 文昌路西段
  fillAsphaltStrip(1524.0, -1011.0, 1546.0, -1011.6, 13.5); // 桂中大道 × 文昌路大路口核
  fillAsphaltStrip(1541.3, -1011.6, 2121.0, -1057.9, 3.6); // 文昌路中段
  fillAsphaltStrip(2376.0, -1078.5, 2409.0, -1079.5, 16.5); // 东环大道 × 文昌路下穿上方十字地面路口核
  fillAsphaltStrip(2703.5, -1108.6, 3007.2, -1131.5, 3.2); // 文昌路东段（市人民医院前）
  fillAsphaltStrip(3003.0, -1131.5, 3023.0, -1132.6, 11.5); // 康顺路 × 文昌路大路口核
  fillAsphaltStrip(3018.4, -1132.6, 3628.0, -1183.2, 4.4); // 文昌路东段（广西科大南门 / 华润万象城全线，彻底消灭 Shot 5 裸地砖条！）
  fillAsphaltStrip(1533.0, -2420.0, 1534.8, -1020.0, 2.6); // 桂中大道中轴
  fillAsphaltStrip(2414.0, -370.0, 2394.0, -1060.0, 3.6); // 东环大道南段
  fillAsphaltStrip(2392.0, -1095.0, 2373.2, -1917.0, 4.4); // 东环大道中段（万达西/广西科大西）
  fillAsphaltStrip(2373.2, -1920.0, 2323.1, -2430.0, 5.2); // 东环大道北段（万达以北宽绿化中分带底）

  /* --------------------------------------------------------------------------
   * B. 文昌桥东高架落坡段（X∈[1155..1360]，直接升级 `zone-b-before-02`！）
   *    补全 4 车道东行 + 3 车道西行清晰白色分道虚线、白实边线、导向箭头与弧形银灰桥梁路灯
   * -------------------------------------------------------------------------- */
  {
    const ebA = [1152.0, -970.3];
    const ebB = [1360.5, -988.7];
    const ebDx = ebB[0] - ebA[0];
    const ebDz = ebB[1] - ebA[1];
    const ebLen = Math.hypot(ebDx, ebDz);
    const ebUx = ebDx / ebLen;
    const ebUz = ebDz / ebLen;
    const ebRx = -ebUz;
    const ebRz = ebUx;
    const halfW = 6.6; // r#1519 / r#1668 w=13.8m
    const nSeg = Math.ceil(ebLen / 4.5);

    const ebYFn = (vx) => samplePiecewiseProfile(EAST_VIADUCT_EB_PROF, vx) + 0.058;
    for (let s = 0; s < nSeg; s++) {
      const t0 = s / nSeg;
      const t1 = (s + 1) / nSeg;
      const p0 = [ebA[0] + ebDx * t0, ebA[1] + ebDz * t0];
      const p1 = [ebA[0] + ebDx * t1, ebA[1] + ebDz * t1];
      const y0 = ebYFn(p0[0]);
      const y1 = ebYFn(p1[0]);

      // 两侧白实边线
      for (const sgn of [-1, 1]) {
        pushStripLocal(buckets.markingWhite, p0, p1, ebRx, ebRz, ebRx, ebRz, y0, y1, sgn * (halfW - 0.32), 0.13);
      }
      // 4 车道 3 条白色虚线分道线（4.5m 实 / 4.5m 空）
      if (s % 2 === 0) {
        for (const off of [-3.15, 0.0, 3.15]) {
          pushStripLocal(buckets.markingWhite, p0, p1, ebRx, ebRz, ebRx, ebRz, y0, y1, off, 0.13);
        }
      }
    }

    // 东行桥头落地 4 车道清晰导向箭头（↑ ↑ ↑ ↱，逐顶点严密贴齐纵坡曲线，零沉没！）
    for (const xArr of [1220, 1280, 1326]) {
      const frac = (xArr - ebA[0]) / ebDx;
      const zArr = ebA[1] + ebDz * frac;
      const laneSpecs = [
        { off: -4.70, type: 'straight' },
        { off: -1.55, type: 'straight' },
        { off: 1.55, type: 'straight' },
        { off: 4.70, type: xArr >= 1300 ? 'straight_right' : 'straight' },
      ];
      for (const ls of laneSpecs) {
        emitGuardedArrow(
          xArr + ebRx * ls.off,
          ebYFn,
          zArr + ebRz * ls.off,
          ebUx,
          ebUz,
          ebRx,
          ebRz,
          ls.type,
          { isElevated: true, source: 'hedong_viaduct_eb' }
        );
      }
    }

    // 文昌桥东高架外侧弧形银灰单臂路灯（每 36m 一盏，南侧立于外缘护栏边）
    for (let xLamp = 1168; xLamp <= 1348; xLamp += 36) {
      const frac = (xLamp - ebA[0]) / ebDx;
      const zCenter = ebA[1] + ebDz * frac;
      const yDeck = samplePiecewiseProfile(EAST_VIADUCT_EB_PROF, xLamp);
      emitBridgeCurvedLamp({
        x: xLamp + ebRx * (halfW + 0.18),
        z: zCenter + ebRz * (halfW + 0.18),
        y: yDeck + 0.55,
        armDirX: -ebRx,
        armDirZ: -ebRz,
        thinList,
        overheadList,
        emissiveList,
      });
    }

    // 北幅西行桥头（r#2129, X=1235..1358）3 车道白虚线 + 箭头
    const wbA = [1358.4, -1002.1];
    const wbB = [1235.6, -991.1];
    const wbDx = wbB[0] - wbA[0];
    const wbDz = wbB[1] - wbA[1];
    const wbLen = Math.hypot(wbDx, wbDz);
    const wbUx = wbDx / wbLen;
    const wbUz = wbDz / wbLen;
    const wbRx = -wbUz;
    const wbRz = wbUx;
    const wbYFn = (vx) => samplePiecewiseProfile(EAST_VIADUCT_WB_PROF, vx) + 0.064;
    const wbSteps = Math.ceil(wbLen / 4.5);
    for (let s = 0; s < wbSteps; s++) {
      const t0 = s / wbSteps;
      const t1 = (s + 1) / wbSteps;
      const p0 = [wbA[0] + wbDx * t0, wbA[1] + wbDz * t0];
      const p1 = [wbA[0] + wbDx * t1, wbA[1] + wbDz * t1];
      const y0 = wbYFn(p0[0]);
      const y1 = wbYFn(p1[0]);
      // 两侧白实边线
      for (const sgn of [-1, 1]) {
        pushStripLocal(buckets.markingWhite, p0, p1, wbRx, wbRz, wbRx, wbRz, y0, y1, sgn * 3.35, 0.12);
      }
      // 3 车道两条清晰白色分道虚线（无中心干扰虚线）
      if (s % 2 === 0) {
        for (const off of [-1.22, 1.22]) {
          pushStripLocal(buckets.markingWhite, p0, p1, wbRx, wbRz, wbRx, wbRz, y0, y1, off, 0.12);
        }
      }
    }
    for (const xArr of [1315, 1265]) {
      const frac = (xArr - wbA[0]) / wbDx;
      const zArr = wbA[1] + wbDz * frac;
      for (const off of [-2.35, 0.0, 2.35]) {
        emitGuardedArrow(xArr + wbRx * off, wbYFn, zArr + wbRz * off, wbUx, wbUz, wbRx, wbRz, 'straight', { isElevated: true, source: 'hedong_viaduct_wb' });
      }
    }
  }

  /* --------------------------------------------------------------------------
   * C. 文昌路全段中央白蓝市政金属护栏 + 双黄压边线 + 路口黄黑斜纹防撞鼻头
   * -------------------------------------------------------------------------- */
  const wenchangCenterRuns = [
    // 1) 文昌路西段（文昌桥东落地 → 桂中大道）
    { a: [1365.0, -995.8], b: [1513.0, -1009.5] },
    // 2) 文昌路中段西（桂中大道 → 晨华路）
    { a: [1557.0, -1012.9], b: [1952.0, -1044.5] },
    // 3) 文昌路中段东（晨华路 → 东环下穿西口）
    { a: [2002.0, -1048.5], b: [2106.0, -1056.8] },
    // 4) 文昌路东段西（东环下穿东口 → 康顺路，市人民医院前）
    { a: [2716.0, -1109.5], b: [2993.0, -1130.5] },
    // 5) 文昌路东段中（康顺路 → 广西科大南门斑马线，Shot 5 正前方！）
    { a: [3033.0, -1133.7], b: [3246.0, -1151.6] },
    // 6) 文昌路东段东（广西科大南门斑马线 → 静兰路，华润万象城前！）
    { a: [3284.0, -1154.7], b: [3604.0, -1181.2] },
  ];

  for (const seg of wenchangCenterRuns) {
    emitHedongMetalGuardrailRun({
      points: [seg.a, seg.b],
      sampleY,
      thinList,
      withPlinth: true,
      withEndBollards: true,
      bayLen: 3.8,
    });
    emitSubdividedDoubleYellow(seg.a[0], seg.a[1], seg.b[0], seg.b[1], 0.36, 0.11);

    // 两端路口处标志性黄黑斜纹防撞导流鼻头（1:1 复刻 VR `vr_zone_b_wenchang_east_mixc.png` 斑马线端头！）
    const dx = seg.b[0] - seg.a[0];
    const dz = seg.b[1] - seg.a[1];
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len;
    const uz = dz / len;
    pushChevronNose(buckets.markingYellow, seg.a[0] - ux * 3.8, seg.a[1] - uz * 3.8, ux, uz, 3.6, 0.85, sampleMarkY(seg.a[0], seg.a[1], 0.008));
    pushChevronNose(buckets.markingYellow, seg.b[0] + ux * 3.8, seg.b[1] + uz * 3.8, -ux, -uz, 3.6, 0.85, sampleMarkY(seg.b[0], seg.b[1], 0.008));
  }

  /* --------------------------------------------------------------------------
   * D. 桂中大道 & 东环大道中央护栏 + 东环大道万达以北 4.2m 宽棕榈绿化中分带
   * -------------------------------------------------------------------------- */
  const emitGuardedMedianRail = (pts, parentName) => {
    const [a, b] = pts;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 6) return;
    const ux = dx / len;
    const uz = dz / len;
    const step = 4.0;
    let runStart = null;
    let runEnd = null;
    const flushRun = () => {
      if (!runStart || !runEnd) return;
      if (Math.hypot(runEnd[0] - runStart[0], runEnd[1] - runStart[1]) >= 8.0) {
        emitHedongMetalGuardrailRun({
          points: [runStart, runEnd],
          sampleY,
          thinList,
          withPlinth: true,
          withEndBollards: true,
          bayLen: 4.8,
        });
        emitSubdividedDoubleYellow(runStart[0], runStart[1], runEnd[0], runEnd[1], 0.36, 0.11);
      }
      runStart = null;
      runEnd = null;
    };
    for (let d = 0; d <= len; d += step) {
      const c = Math.min(len, d);
      const px = a[0] + ux * c;
      const pz = a[1] + uz * c;
      if (roadGuard.isMedianBlockedByCrossingRoad(px, pz, ux, uz, parentName, 2.0)) {
        flushRun();
        continue;
      }
      if (!runStart) runStart = [px, pz];
      runEnd = [px, pz];
    }
    flushRun();
  };

  // 1) 桂中大道中央白蓝金属护栏（自动避让清和路、文兴路、文华路、瑞安路等全部横向路口）
  const guizhongRuns = [
    [[1535.1, -1034.0], [1533.8, -1286.0]],
    [[1533.5, -1322.0], [1531.6, -1894.0]],
    [[1531.2, -1938.0], [1530.4, -2396.0]],
  ];
  for (const pts of guizhongRuns) {
    emitGuardedMedianRail(pts, '桂中大道');
  }

  // 2) 东环大道南段与中段中央白蓝金属护栏（万达西 / 广西科大西操场旁，自动避让全部横向路口）
  const donghuanRailRuns = [
    [[2413.2, -385.0], [2404.0, -996.0]],
    [[2391.4, -1112.0], [2374.5, -1892.0]],
  ];
  for (const pts of donghuanRailRuns) {
    emitGuardedMedianRail(pts, '东环大道');
  }

  // 3) 东环大道北段（万达/文兴路以北 Z∈[-2415..-1945]，sep≈20.9m）：VR 实景 4.2m 宽花岗岩棕榈香樟绿化中分带！
  //    严密让出广西科大西门（2384.2, -2280, width=22m -> 留出 Z∈[-2302..-2258]）
  const donghuanMedianSegs = [
    [2370.5, -1948.0, 2341.0, -2254.0],
    [2336.0, -2306.0, 2325.2, -2414.0],
  ];
  for (let si = 0; si < donghuanMedianSegs.length; si++) {
    const [ax, az, bx, bz] = donghuanMedianSegs[si];
    emitCurbedPlanterSegment({
      ax, az, bx, bz,
      yA: sampleY(ax, az),
      yB: sampleY(bx, bz),
      width: 4.2,
      curbH: 0.46,
      wallThick: 0.26,
      solidList,
      walkableCapPos,
      foliageList,
      shrubStyle: 'lush',
      seed: 101 + si * 13,
    });
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    const nTrees = Math.max(2, Math.floor((len - 10) / 18.0));
    for (let ti = 0; ti < nTrees; ti++) {
      const frac = (ti + 0.5) / nTrees;
      const tx = ax + dx * frac;
      const tz = az + dz * frac;
      const ty = sampleY(tx, tz) + 0.44;
      if ((ti + si) % 2 === 0) {
        emitMedianDatePalm(tx, ty, tz, 0.96, ti * 1.1, solidList, foliageList);
      } else {
        realisticTrees.push({
          x: tx,
          y: ty,
          z: tz,
          scale: 0.98,
          rotY: ti * 1.6,
          species: ti % 4 === 1 ? 'bauhinia' : 'camphor',
        });
      }
    }
  }

  /* --------------------------------------------------------------------------
   * E. 醒目砖红色塑胶专用非机动车道（`红色塑胶非机动车道`）+ 文昌路东段绿篱分隔带
   * -------------------------------------------------------------------------- */
  // 1) 文昌桥东两侧独立非机动车道（r#537 北侧就在 Shot 3 前景！& r#1224 南侧）
  emitTerracottaBikeStrip(1511.0, -1036.9, 1028.0, -993.1, 4.1, true);
  emitTerracottaBikeStrip(1042.0, -943.8, 1478.0, -982.1, 4.1, true);

  // 2) 文昌路中段南北外侧砖红慢行道（贴于主路人行道外缘，让出桂中大道、晨华路与市民广场 BRT 站）
  const emitWenchangSideRun = (x0, x1, ebZAt, wbZAt, { northOff = -10.8, southOff = 10.8, northBike = true, southBike = true, northHedge = false, southHedge = false } = {}) => {
    const zS0 = ebZAt(x0) + southOff;
    const zS1 = ebZAt(x1) + southOff;
    const zN0 = wbZAt(x0) + northOff;
    const zN1 = wbZAt(x1) + northOff;
    if (southBike) emitTerracottaBikeStrip(x0, zS0, x1, zS1, 2.5, true);
    if (northBike) emitTerracottaBikeStrip(x0, zN0, x1, zN1, 2.5, true);
    if (southHedge) {
      emitCurbedPlanterSegment({
        ax: x0 + 2, az: ebZAt(x0) + 8.75,
        bx: x1 - 2, bz: ebZAt(x1) + 8.75,
        yA: sampleY(x0 + 2, ebZAt(x0) + 8.75),
        yB: sampleY(x1 - 2, ebZAt(x1) + 8.75),
        width: 1.25, curbH: 0.44, wallThick: 0.20,
        solidList, walkableCapPos, foliageList, shrubStyle: 'low', seed: Math.round(x0) % 97,
      });
    }
    if (northHedge) {
      emitCurbedPlanterSegment({
        ax: x0 + 2, az: wbZAt(x0) - 8.75,
        bx: x1 - 2, bz: wbZAt(x1) - 8.75,
        yA: sampleY(x0 + 2, wbZAt(x0) - 8.75),
        yB: sampleY(x1 - 2, wbZAt(x1) - 8.75),
        width: 1.25, curbH: 0.44, wallThick: 0.20,
        solidList, walkableCapPos, foliageList, shrubStyle: 'low', seed: (Math.round(x0) + 31) % 97,
      });
    }
  };

  // 文昌路中段中轴函数（r#614 EB & r#1520/r#693 WB）
  const midEbZ = (x) => -1003.0 + ((x - 1541.3) / 584.0) * (-46.9);
  const midWbZ = (x) => -1020.3 + ((x - 1541.3) / 575.8) * (-45.6);
  emitWenchangSideRun(1568, 1732, midEbZ, midWbZ, { southOff: 10.6, northOff: -10.6 });
  emitWenchangSideRun(1816, 1918, midEbZ, midWbZ, { southOff: 10.6, northOff: -10.6 });
  emitWenchangSideRun(2036, 2104, midEbZ, midWbZ, { southOff: 10.6, northOff: -10.6 });

  // 文昌路东段中轴函数（r#1895/1717/1681 EB & r#1732/296 WB）
  const eastEbZ = (x) => {
    if (x <= 3007.2) return -1101.2 + ((x - 2704.8) / 302.4) * (-22.4);
    if (x <= 3253.4) return -1125.0 + ((x - 3018.6) / 234.8) * (-19.8);
    return -1145.3 + ((x - 3261.7) / 360.5) * (-27.7);
  };
  const eastWbZ = (x) => {
    if (x <= 3007.1) return -1116.1 + ((x - 2702.3) / 304.8) * (-23.3);
    return -1140.3 + ((x - 3018.1) / 616.3) * (-53.1);
  };

  // 文昌路东段（市人民医院前 → 康顺路 → 广西科大南门 → 华润万象城 → 静兰路）：
  // 严密避开：十二中校门（X∈[2705..2752]北）、BRT 站（2835..2895, 3095..3155, 3410..3470北）、康顺路（2998..3034）、
  // 广西科大南门（3242..3298北）、以及华润万象城主体前坪（南侧 X>=3286 保持贴路缘 10.4m 慢行道不侵占万象城建筑与南 BRT）
  emitWenchangSideRun(2756, 2824, eastEbZ, eastWbZ, { southOff: 10.8, northOff: -10.8, southHedge: true, northHedge: true });
  emitWenchangSideRun(2906, 2992, eastEbZ, eastWbZ, { southOff: 10.8, northOff: -10.8, southHedge: true, northHedge: true });
  emitWenchangSideRun(3038, 3086, eastEbZ, eastWbZ, { southOff: 10.8, northOff: -10.8, southHedge: true, northHedge: true });
  emitWenchangSideRun(3166, 3238, eastEbZ, eastWbZ, { southOff: 10.8, northOff: -10.8, southHedge: true, northHedge: true });
  emitWenchangSideRun(3302, 3398, eastEbZ, eastWbZ, { southOff: 10.6, northOff: -10.8, southHedge: false, northHedge: true });
  emitWenchangSideRun(3482, 3578, eastEbZ, eastWbZ, { southOff: 10.6, northOff: -10.8, southHedge: false, northHedge: true });

  // 东环大道中段西侧（万达/广西科大西侧外缘）砖红慢行道
  emitTerracottaBikeStrip(2372.5, -1115.0, 2352.0, -1890.0, 2.5, true);

  // 桂中大道 × 文昌路 & 文昌路 × 康顺路 红色非机动车过街彩绘通道（1:1 复刻 VR 河东红色过街慢行带！）
  emitTerracottaBikeStrip(1514.0, -1028.0, 1554.0, -1031.0, 2.2, false);
  emitTerracottaBikeStrip(1516.0, -992.0, 1556.0, -995.0, 2.2, false);
  emitTerracottaBikeStrip(2996.0, -1148.0, 3032.0, -1150.5, 2.0, false);

  /* --------------------------------------------------------------------------
   * F. 4 组标志性 60m 天蓝色拱顶 X 交叉白钢架 BRT / 超级公交站
   *    （严格零重叠 LiuzhouMixC 既有南侧 BRT [3407..3507]，全线站台可行走且无穿模！）
   * -------------------------------------------------------------------------- */
  const brtSpecs = [
    // 1) 市民广场 · 阳光100站（双侧，文昌路中段 X=1775）
    { cx: 1775, cz: midEbZ(1775) + 10.2, ux: 0.9968, uz: -0.0801, roadSideSign: -1, row: 0 },
    { cx: 1775, cz: midWbZ(1775) - 10.2, ux: 0.9968, uz: -0.0801, roadSideSign: 1, row: 0 },
    // 2) 柳州市人民医院站（双侧，文昌路东段 X=2865）
    { cx: 2865, cz: eastEbZ(2865) + 10.2, ux: 0.9973, uz: -0.0740, roadSideSign: -1, row: 1 },
    { cx: 2865, cz: eastWbZ(2865) - 10.2, ux: 0.9971, uz: -0.0762, roadSideSign: 1, row: 1 },
    // 3) 万象城西 · 广西科大站（双侧，Shot 5 正前方 X=3125，距康顺路 107m，距科大南门 145m，距万象城界 161m！）
    { cx: 3125, cz: eastEbZ(3125) + 10.2, ux: 0.9965, uz: -0.0840, roadSideSign: -1, row: 2 },
    { cx: 3125, cz: eastWbZ(3125) - 10.2, ux: 0.9963, uz: -0.0860, roadSideSign: 1, row: 2 },
    // 4) 广西科大南门 · 万象城北站（仅北侧，隔路呼应 LiuzhouMixC.js 既有南侧 100m BRT 站！）
    { cx: 3440, cz: eastWbZ(3440) - 10.2, ux: 0.9963, uz: -0.0860, roadSideSign: 1, row: 3 },
  ];

  for (const bs of brtSpecs) {
    emitHedongBrtStation({
      cx: bs.cx,
      cz: bs.cz,
      ux: bs.ux,
      uz: bs.uz,
      roadSideSign: bs.roadSideSign,
      length: 56.0,
      width: 3.6,
      stationRow: bs.row,
      sampleY,
      thinList,
      overheadList,
      glassList,
      emissiveList,
      walkableCapPos,
      brtSignPanelsData,
    });
    // 站前公交专用道黄色网格停靠框（在对应最外侧公交车道上，距站台内缩 4.4m）
    const rx = -bs.uz;
    const rz = bs.ux;
    const bayCx = bs.cx + rx * (bs.roadSideSign * 4.4);
    const bayCz = bs.cz + rz * (bs.roadSideSign * 4.4);
    pushYellowBusBayBox(buckets.markingYellow, bayCx, bayCz, bs.ux, bs.uz, 44.0, 2.8, sampleMarkY(bayCx, bayCz, 0.005));
  }

  /* --------------------------------------------------------------------------
   * G. 河东大道 5 球白玉兰多球玉兰路灯（0 动态光源！覆盖文昌路全段、市民广场前、下穿外侧、桂中与东环）
   * -------------------------------------------------------------------------- */
  const lampPoints = [];
  // 1) 文昌路西段（含 Shot 2 落地段 & Shot 3 市民广场前沿 r#537 北侧玉兰大道灯！）
  for (let x = 1380; x <= 1506; x += 46) {
    const zEb = -988.7 + ((x - 1360.5) / 169.2) * (-13.6);
    const zWb = -1002.1 + ((x - 1358.4) / 170.7) * (-17.5);
    lampPoints.push([x, zEb + 8.6, 0.08], [x, zWb - 8.6, 0.08]);
  }
  for (const [lx, lz] of [[1482, -1039.2], [1428, -1034.3]]) {
    lampPoints.push([lx, lz, 0.08]);
  }
  // 2) 文昌路中段（避开 BRT 1742..1808 与晨华路 1930..2025）
  for (let x = 1572; x <= 2096; x += 54) {
    if ((x >= 1736 && x <= 1814) || (x >= 1924 && x <= 2028)) continue;
    lampPoints.push([x, midEbZ(x) + 8.9, 0.08], [x, midWbZ(x) - 8.9, 0.08]);
  }
  // 3) 文昌下穿东环大道地面辅道外侧人行道（Shot 4 视野，严守外侧不入车道！）
  for (const [lx, lz] of [
    [2190, -1042.5], [2255, -1047.5], [2318, -1052.5],
    [2450, -1062.0], [2520, -1068.5], [2585, -1074.5],
    [2190, -1082.8], [2258, -1088.5], [2325, -1094.2],
    [2455, -1104.5], [2530, -1110.5], [2605, -1116.5],
  ]) {
    lampPoints.push([lx, lz, 0.08]);
  }
  // 4) 文昌路东段（市人民医院 → 万象城/广西科大，避开 12中门、BRT、康顺路、科大南门）
  for (let x = 2762; x <= 3574; x += 54) {
    const skipN = (x >= 2826 && x <= 2904) || (x >= 2992 && x <= 3040) || (x >= 3086 && x <= 3164) || (x >= 3238 && x <= 3304) || (x >= 3402 && x <= 3478);
    const skipS = (x >= 2826 && x <= 2904) || (x >= 2992 && x <= 3040) || (x >= 3086 && x <= 3164) || (x >= 3240 && x <= 3292);
    if (!skipS) lampPoints.push([x, eastEbZ(x) + 8.8, 0.08]);
    if (!skipN) lampPoints.push([x, eastWbZ(x) - 8.8, 0.08]);
  }
  // 5) 桂中大道两侧（市民广场东缘与阳光100西缘）
  for (let z = -1880; z <= -1055; z += 60) {
    if (z >= -1325 && z <= -1280) continue;
    lampPoints.push([1518.5, z, 0.0], [1549.5, z, 0.0]);
  }
  // 6) 东环大道万达/广西科大段两侧
  for (let z = -1880; z <= -1135; z += 62) {
    const frac = (z - -1094.4) / (-1922.7 - -1094.4);
    const xE = 2400.9 + frac * (-17.3);
    const xW = 2383.2 + frac * (-20.4);
    lampPoints.push([xE + 8.8, z, 0.0], [xW - 8.8, z, 0.0]);
  }

  for (const [lx, lz, lyaw] of lampPoints) {
    if (!roadGuard.isPointClearOfAllRoads(lx, lz, 0.65)) continue;
    emitMagnoliaStreetlamp({ x: lx, z: lz, y: sampleY(lx, lz), yaw: lyaw, thinList, overheadList, emissiveList });
  }

  /* --------------------------------------------------------------------------
   * H. 河东大路口全宽斑马线、4 车道精细转向箭头（↰ ↑ ↑ ↱）与待行区
   * -------------------------------------------------------------------------- */
  // 1) 文昌路东段（Shot 5 逼近康顺路 & 广西科大南门 & 万象城 & 静兰路）：4 车道清晰单向箭头！
  const wenchangEastArrowXs = [
    { x: 2960, ebTypes: ['left', 'straight', 'straight', 'straight_right'], wbTypes: ['straight_left', 'straight', 'straight', 'straight'] },
    { x: 3060, ebTypes: ['straight', 'straight', 'straight', 'straight'], wbTypes: ['left', 'straight', 'straight', 'straight_right'] },
    { x: 3218, ebTypes: ['left', 'straight', 'straight', 'straight_right'], wbTypes: ['straight', 'straight', 'straight', 'straight'] },
    { x: 3320, ebTypes: ['straight', 'straight', 'straight', 'straight'], wbTypes: ['left', 'straight', 'straight', 'straight_right'] },
    { x: 3565, ebTypes: ['left', 'straight', 'straight', 'straight_right'], wbTypes: ['straight', 'straight', 'straight', 'straight'] },
  ];
  for (const spec of wenchangEastArrowXs) {
    const zEb = eastEbZ(spec.x);
    const zWb = eastWbZ(spec.x);
    const ux = 0.9965;
    const uz = -0.0835;
    const rx = -uz;
    const rz = ux;
    const laneOffs = [-5.3, -1.8, 1.8, 5.3];
    for (let li = 0; li < 4; li++) {
      const ex = spec.x + rx * laneOffs[li];
      const ez = zEb + rz * laneOffs[li];
      emitGuardedArrow(ex, sampleMarkY(ex, ez, 0.006), ez, ux, uz, rx, rz, spec.ebTypes[li], { source: 'hedong_wc_east_eb' });
      const wx = spec.x - rx * laneOffs[li];
      const wz = zWb - rz * laneOffs[li];
      emitGuardedArrow(wx, sampleMarkY(wx, wz, 0.006), wz, -ux, -uz, -rx, -rz, spec.wbTypes[li], { source: 'hedong_wc_east_wb' });
    }
  }

  // 2) 文昌路西段与中段（逼近桂中大道 & 晨华路 & 东环下穿）4 车道单向箭头
  for (const [xPos, ebZFn, wbZFn] of [
    [1475, (x) => -988.7 + ((x - 1360.5) / 169.2) * (-13.6), (x) => -1002.1 + ((x - 1358.4) / 170.7) * (-17.5)],
    [1595, midEbZ, midWbZ],
    [1925, midEbZ, midWbZ],
    [2065, midEbZ, midWbZ],
  ]) {
    const zEb = ebZFn(xPos);
    const zWb = wbZFn(xPos);
    const ux = 0.9968;
    const uz = -0.0802;
    const rx = -uz;
    const rz = ux;
    const laneOffs = [-5.2, -1.75, 1.75, 5.2];
    const ebT = ['left', 'straight', 'straight', 'straight_right'];
    const wbT = ['left', 'straight', 'straight', 'straight_right'];
    for (let li = 0; li < 4; li++) {
      const ex = xPos + rx * laneOffs[li];
      const ez = zEb + rz * laneOffs[li];
      emitGuardedArrow(ex, sampleMarkY(ex, ez, 0.006), ez, ux, uz, rx, rz, ebT[li], { source: 'hedong_wc_mid_eb' });
      const wx = xPos - rx * laneOffs[li];
      const wz = zWb - rz * laneOffs[li];
      emitGuardedArrow(wx, sampleMarkY(wx, wz, 0.006), wz, -ux, -uz, -rx, -rz, wbT[li], { source: 'hedong_wc_mid_wb' });
    }
  }

  // 3) 文昌下穿地面辅道（Shot 4 视野 r#1699/r#1896/r#539/r#696/r#1705）：精巧规范 2 车道单向箭头（替代原先巨型畸形箭头！）
  const frontageArrows = [
    { x: 2295, z: -1056.3, ux: 0.997, uz: -0.071, types: ['straight', 'straight_right'] },
    { x: 2358, z: -1061.0, ux: 0.997, uz: -0.076, types: ['left', 'straight_right'] },
    { x: 2450, z: -1068.3, ux: 0.996, uz: -0.083, types: ['straight', 'straight'] },
    { x: 2355, z: -1090.8, ux: -0.996, uz: 0.085, types: ['straight', 'straight'] },
    { x: 2445, z: -1098.1, ux: -0.996, uz: 0.084, types: ['left', 'straight_right'] },
  ];
  for (const fa of frontageArrows) {
    const rx = -fa.uz;
    const rz = fa.ux;
    for (let li = 0; li < 2; li++) {
      const off = li === 0 ? -1.85 : 1.85;
      const ax = fa.x + rx * off;
      const az = fa.z + rz * off;
      emitGuardedArrow(ax, sampleMarkY(ax, az, 0.006), az, fa.ux, fa.uz, rx, rz, fa.types[li], { source: 'hedong_frontage' });
    }
  }

  // 4) 广西科大南门 × 华润万象城西全宽明亮斑马线 + 停止线（X=3265, 完美衔接科大南门与万象城前坪！并登记至 crosswalkIndex）
  pushZebraCrosswalk(buckets.markingWhite, 3265.0, -1153.2, 0.9965, -0.0835, 31.0, 5.0, sampleMarkY(3265, -1153.2, 0.006));
  if (markingCtx?.crosswalkIndex?.addBox) {
    markingCtx.crosswalkIndex.addBox({
      x: 3265.0,
      z: -1153.2,
      ux: 0.9965,
      uz: -0.0835,
      rx: 0.0835,
      rz: 0.9965,
      halfW: 15.8,
      uMin: -2.8,
      uMax: 2.8,
    });
  }
  // 东环大道 × 文昌路地面十字路口待行区
  pushWaitingBox(buckets.markingWhite, 2388.0, -1079.0, 0.02, -1.0, 12.0, 6.2, sampleMarkY(2388, -1079, 0.006));
  pushWaitingBox(buckets.markingWhite, 2398.0, -1079.0, -0.02, 1.0, 12.0, 6.2, sampleMarkY(2398, -1079, 0.006));
  // 桂中大道 × 文昌路大路口待行区
  pushWaitingBox(buckets.markingWhite, 1535.0, -1011.0, 0.996, -0.08, 10.0, 6.4, sampleMarkY(1535, -1011, 0.006));

  /* --------------------------------------------------------------------------
   * I. 10 座真实河东目的地交通蓝双桁架悬臂龙门指路牌（1-DC 图集，彻底消除错误指路牌！）
   * -------------------------------------------------------------------------- */
  const gantrySpecs = [
    // 1) 文昌路西段 EB（Shot 2 视野正前方！）
    { x: 1396.0, z: -982.4, armDirX: 0.08, armDirZ: -0.997, armLen: 8.6, panelW: 5.8, panelH: 1.9, panelRow: 0 },
    // 2) 文昌路中段 WB（逼近桂中大道 / 市民广场）
    { x: 1648.0, z: -1038.6, armDirX: -0.08, armDirZ: 0.997, armLen: 8.6, panelW: 5.8, panelH: 1.9, panelRow: 5 },
    // 3) 文昌路中段 EB（逼近东环下穿）
    { x: 2046.0, z: -1034.0, armDirX: 0.08, armDirZ: -0.997, armLen: 8.6, panelW: 5.8, panelH: 1.9, panelRow: 1 },
    // 4) 文昌路下穿南辅道 EB（Shot 4 视野正前方！立于南人行道外缘，悬臂越过 r#1896）
    { x: 2348.0, z: -1054.2, armDirX: 0.08, armDirZ: -0.997, armLen: 7.4, panelW: 5.4, panelH: 1.8, panelRow: 2 },
    // 5) 文昌路东段 EB（Shot 5 视野正前方！彻底取代原错位「解放北路/柳州博物馆」牌！）
    { x: 3080.0, z: -1120.5, armDirX: 0.084, armDirZ: -0.996, armLen: 8.8, panelW: 6.0, panelH: 1.95, panelRow: 3 },
    // 6) 文昌路东段 WB（万象城/科大前面向西行）
    { x: 3340.0, z: -1178.4, armDirX: -0.086, armDirZ: 0.996, armLen: 8.8, panelW: 6.0, panelH: 1.95, panelRow: 4 },
    // 7) 文昌路东段 EB（万象城东逼近静兰路）
    { x: 3495.0, z: -1154.0, armDirX: 0.08, armDirZ: -0.997, armLen: 8.6, panelW: 5.8, panelH: 1.9, panelRow: 3 },
    // 8) 桂中大道 NB（市民广场东南）
    { x: 1550.2, z: -1160.0, armDirX: -1.0, armDirZ: 0.0, armLen: 8.4, panelW: 5.8, panelH: 1.9, panelRow: 6 },
    // 9) 东环大道 SB（城中万达西 / 广西科大西）
    { x: 2362.5, z: -1520.0, armDirX: 1.0, armDirZ: 0.02, armLen: 8.4, panelW: 5.8, panelH: 1.9, panelRow: 7 },
    // 10) 东环大道 NB（逼近城中万达）
    { x: 2401.2, z: -1680.0, armDirX: -1.0, armDirZ: -0.02, armLen: 8.4, panelW: 5.8, panelH: 1.9, panelRow: 1 },
  ];

  for (const gs of gantrySpecs) {
    const resolved = roadGuard.resolveCantileverGantry(gs.x, gs.z, gs.armDirX, gs.armDirZ, gs.armLen, 0.75);
    if (!resolved) continue;
    emitHedongGantrySign({
      ...gs,
      x: resolved.x,
      z: resolved.z,
      armLen: resolved.armLen,
      y: sampleY(resolved.x, resolved.z),
      thinList,
      overheadList,
      panelMeshesData,
    });
  }

  /* --------------------------------------------------------------------------
   * J. 统一低 Draw Call 合批装配与严格 Collision Contract 标记
   * -------------------------------------------------------------------------- */
  const upgradeGroup = new THREE.Group();
  upgradeGroup.name = 'HedongAxisRoadUpgradeGroup';
  mountRestSpots(brtSignPanelsData, upgradeGroup);
  const extraObstacles = [];

  const solidMat = createClaySyncedVertexMaterial(materialLib, { roughness: 0.80, metalness: 0.06, clayHex: 0xd6d1c7 });
  const thinMat = createClaySyncedVertexMaterial(materialLib, { roughness: 0.46, metalness: 0.24, clayHex: 0xdfe2e7 });
  const foliageMat = createClaySyncedVertexMaterial(materialLib, { roughness: 0.88, metalness: 0.0, clayHex: 0xc8cdc2 });

  // 1) 实心竖向设施（花岗岩绿篱花坛壁与实心绿篱芯 / 棕榈与香樟树干）
  const solidGeo = mergeWithVertexColors(solidList, { name: 'HedongSolidObstacles_Geo' });
  if (solidGeo) {
    const mesh = new THREE.Mesh(solidGeo, solidMat);
    mesh.name = 'HedongSolidObstacles';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.obstacle = true;
    mesh.userData.extraObstacle = true;
    mesh.userData.walkable = false;
    upgradeGroup.add(mesh);
    extraObstacles.push(mesh);
  }

  // 2) 薄金属护栏 / BRT 立柱与 X 交叉钢架 / 白玉兰灯杆 / 龙门立柱
  const thinGeo = mergeWithVertexColors(thinList, { name: 'HedongThinBarriers_Geo' });
  if (thinGeo) {
    const mesh = new THREE.Mesh(thinGeo, thinMat);
    mesh.name = 'HedongThinBarriers';
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.obstacle = true;
    mesh.userData.isThinBarrier = true;
    mesh.userData.extraObstacle = true;
    mesh.userData.walkable = false;
    mesh.userData.cullDetail = true;
    upgradeGroup.add(mesh);
    extraObstacles.push(mesh);
  }

  // 3) 高空桁架、BRT 屋檐纵梁与玉兰灯高空花臂（obstacle=false）
  const overheadGeo = mergeWithVertexColors(overheadList, { name: 'HedongOverheads_Geo' });
  if (overheadGeo) {
    const mesh = new THREE.Mesh(overheadGeo, thinMat);
    mesh.name = 'HedongOverheads';
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.obstacle = false; // collision-allow-passthrough: overhead gantry trusses, BRT roof beams, and high lamp arms
    upgradeGroup.add(mesh);
  }

  // 4) 绿化灌木表层与树冠（obstacle=false）
  const foliageGeo = mergeWithVertexColors(foliageList, { name: 'HedongMedianFoliage_Geo' });
  if (foliageGeo) {
    const mesh = new THREE.Mesh(foliageGeo, foliageMat);
    mesh.name = 'HedongMedianFoliage';
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.obstacle = false; // collision-allow-passthrough: ornamental tree canopies and top shrub foliage
    mesh.userData.cullDetail = true;
    upgradeGroup.add(mesh);
  }

  // 5) BRT 天蓝色半透明拱顶玻璃与登车玻璃（实体挡栏由 HedongThinBarriers 钢架承担）
  const glassGeo = mergeWithVertexColors(glassList, { name: 'HedongBrtGlass_Geo' });
  if (glassGeo) {
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.16,
      metalness: 0.16,
      transparent: true,
      opacity: 0.72,
    });
    bindHedongMaterial(materialLib, glassMat, 'glass');
    const mesh = new THREE.Mesh(glassGeo, glassMat);
    mesh.name = 'HedongBrtGlass';
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.obstacle = false; // collision-allow-passthrough: translucent BRT canopy glass roof and framed glass infill
    mesh.userData.skipAnimeOutline = true;
    upgradeGroup.add(mesh);
  }

  // 6) 5 球白玉兰路灯发光球体与 BRT 檐下暖光灯带（0 动态光源！）
  const emissiveGeo = mergeWithVertexColors(emissiveList, { name: 'HedongEmissive_Geo' });
  if (emissiveGeo) {
    const emMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: 0xfff0cc,
      emissiveIntensity: 0.68,
      roughness: 0.28,
      metalness: 0.0,
    });
    bindHedongMaterial(materialLib, emMat, 'emissive');
    const mesh = new THREE.Mesh(emissiveGeo, emMat);
    mesh.name = 'HedongEmissive';
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.userData.obstacle = false; // collision-allow-passthrough: elevated streetlight globes at y >= 6.8m and BRT canopy strips
    mesh.userData.skipAnimeOutline = true;
    upgradeGroup.add(mesh);
  }

  // 7) 醒目砖红塑胶专用非机动车道铺装（1 Draw Call，polygonOffset 零 Z-fighting！）
  if (terracottaBikePos.length > 0) {
    const bikeGeo = new THREE.BufferGeometry();
    bikeGeo.setAttribute('position', new THREE.Float32BufferAttribute(terracottaBikePos, 3));
    bikeGeo.computeVertexNormals();
    const bikeMat = new THREE.MeshStandardMaterial({
      color: 0xb7554c,
      roughness: 0.86,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    bindHedongMaterial(materialLib, bikeMat, 'bike');
    const bikeMesh = new THREE.Mesh(bikeGeo, bikeMat);
    bikeMesh.name = 'HedongTerracottaBikeways';
    bikeMesh.castShadow = false;
    bikeMesh.receiveShadow = true;
    bikeMesh.renderOrder = 1;
    bikeMesh.userData.obstacle = false; // collision-allow-passthrough: flush terracotta rubberized bicycle lane surface
    bikeMesh.userData.walkable = true;
    bikeMesh.userData.skipAnimeOutline = true;
    upgradeGroup.add(bikeMesh);
  }

  // 8) BRT 抬高站台与内嵌花坛高台可行走顶板（命名匹配 WorldCollision GROUND_ROAD_WALKABLE_NAME_RE！）
  if (walkableCapPos.length > 0) {
    const capGeo = new THREE.BufferGeometry();
    capGeo.setAttribute('position', new THREE.Float32BufferAttribute(walkableCapPos, 3));
    capGeo.computeVertexNormals();
    const vCount = walkableCapPos.length / 3;
    const uvs = new Float32Array(vCount * 2);
    for (let i = 0; i < vCount; i++) {
      uvs[i * 2] = walkableCapPos[i * 3] * 0.35;
      uvs[i * 2 + 1] = walkableCapPos[i * 3 + 2] * 0.35;
    }
    capGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    const capMesh = new THREE.Mesh(capGeo, materialLib.get('roadSidewalk'));
    capMesh.name = 'RaisedSidewalks3D_HedongWalkableCaps';
    capMesh.castShadow = false;
    capMesh.receiveShadow = true;
    capMesh.userData.walkable = true;
    capMesh.userData.obstacle = false;
    capMesh.userData.skipAnimeOutline = true;
    upgradeGroup.add(capMesh);
  }

  const treeGroves = mountRealisticTreeGroves(upgradeGroup, realisticTrees, {
    prefix: 'HedongMedianTrees',
    materialLib,
  });
  for (const m of treeGroves.extraObstacles) extraObstacles.push(m);

  // 9) 河东目的地交通蓝龙门牌面（1 Draw Call）
  const panelsMesh = buildHedongGantryPanelsMesh(panelMeshesData, materialLib);
  if (panelsMesh) upgradeGroup.add(panelsMesh);

  // 10) BRT 站名蓝白灯箱牌（1 Draw Call）
  const brtPanelsMesh = buildHedongBrtSignPanelsMesh(brtSignPanelsData, materialLib);
  if (brtPanelsMesh) upgradeGroup.add(brtPanelsMesh);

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

  group.add(upgradeGroup);
  return {
    upgradeGroup,
    extraObstacles,
    stats: {
      solidParts: solidList.length,
      thinParts: thinList.length,
      overheadParts: overheadList.length,
      foliageParts: foliageList.length,
      glassParts: glassList.length,
      emissiveParts: emissiveList.length,
      gantryCount: gantrySpecs.length,
      brtCount: brtSpecs.length,
      magnoliaLamps: lampPoints.length,
    },
  };
}

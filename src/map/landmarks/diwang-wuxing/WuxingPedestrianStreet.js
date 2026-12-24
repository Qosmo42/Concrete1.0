import { addBenchRow } from '../../RestSpots.js';
import { FOOD_STALLS } from './WuxingAxis.js';
import { createWuxingFoodEntrance } from './WuxingFoodEntrance.js';
import { createWuxingDepartmentStore } from './WuxingDepartmentStore.js';
import * as THREE from 'three';
import { streetMaterial } from '../../urban/StreetLight.js';
import { getLandmarkExclusionZone } from '../../LandmarkExclusions.js';
import { addWuxingSquare } from './WuxingSquare.js';
import { mountRealisticTreeGroves } from '../../urban/RealisticFoliageHelper.js';
import { addMarketCarts } from '../../urban/MarketCart.js';
import {
  CBD_PROTECTED_ROADS,
  createCollector,
  addMeshWithEdges,
  createInstancedProps,
  ensureCCW,
  ringSignedAreaXZ,
  sampleCbdGroundY,
  sampleRingElevationRange,
  pushChamferedBlock,
  pushSolidWall,
  pushStar3D,
  distToPolyline2D,
  isInCbdProtectedRoad,
} from './CbdKit.js';

// 五一路至曙光中路为解放南路主街。五星街支巷的两端分别接解放南路和中山东路。
// 商厦前城雕、临街路口与美食街入口的实景配准依据见 docs/references/五星街实景校核.md。
const WUXING_ROAD_IDS = [
  'jiefang-south-road',
  'jiefang-south-east-branch',
  'jinyu-lane-north',
  'jinyu-lane-south',
  'wuyi-road',
];

// 北口广场内 Stage-1 无名支步行道（width = 2.8m），额外纳入净空避让确保 0 侵入
const NORTH_PLAZA_FOOTPATH = Object.freeze([
  Object.freeze([-361.9, -277.8]),
  Object.freeze([-367.2, -287.6]),
  Object.freeze([-367.8, -301.1]),
]);

// 商厦转角前圆形基座中心，按卫星影像和正对商厦的实拍共同定位。
const RED_STAR_MONUMENT_POS = Object.freeze([-397.1, 151.9]);

// ============================================================================
// 通用几何、坐标与地形辅助
// ============================================================================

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
        const { material: mat = materialLib.get(key), ...overrides } = optsByMat[key] || {};
        addMeshWithEdges(group, geo, mat, materialLib, {
          name: `${prefix}_${key}`,
          edgeAngle: 26,
          ...overrides,
        });
      }
    },
  };
}

function makeLocalFrame(cx, cz, tx, tz) {
  const len = Math.hypot(tx, tz) || 1;
  const fx = tx / len;
  const fz = tz / len;
  // +Y 向上，前向 (fx, 0, fz)，右侧 right = (-fz, 0, fx)
  const rx = -fz;
  const rz = fx;
  // 与 pushBox yaw 约定一致：局部 +X 指向 (cos(yaw), -sin(yaw))，对齐右侧 (rx, rz)
  const yaw = Math.atan2(-rz, rx);
  const toWorld = (u, y, s) => [
    cx + rx * u + fx * s,
    y,
    cz + rz * u + fz * s,
  ];
  const toWorldXZ = (u, s) => [
    cx + rx * u + fx * s,
    cz + rz * u + fz * s,
  ];
  return { cx, cz, fx, fz, rx, rz, yaw, toWorld, toWorldXZ };
}

function getBuildingRing(b) {
  const raw = b && (b.ring || b.outer || b.points || b.polygon);
  if (!Array.isArray(raw) || raw.length < 3) return null;
  const ccw = ensureCCW(raw);
  return ccw.length >= 3 ? ccw : null;
}

function ringCentroid(ring) {
  let sx = 0;
  let sz = 0;
  for (let i = 0; i < ring.length; i++) {
    sx += ring[i][0];
    sz += ring[i][1];
  }
  return [sx / ring.length, sz / ring.length];
}

function ringAreaAbs(ring) {
  return Math.abs(ringSignedAreaXZ(ring));
}

function ringOBB(ring) {
  const [cx, cz] = ringCentroid(ring);
  let bestLen = 0;
  let bestAng = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > bestLen) {
      bestLen = len;
      bestAng = Math.atan2(b[1] - a[1], b[0] - a[0]);
    }
  }
  const ca = Math.cos(bestAng);
  const sa = Math.sin(bestAng);
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const p of ring) {
    const u = (p[0] - cx) * ca + (p[1] - cz) * sa;
    const v = -(p[0] - cx) * sa + (p[1] - cz) * ca;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const uMid = (minU + maxU) * 0.5;
  const vMid = (minV + maxV) * 0.5;
  const obbCx = cx + uMid * ca - vMid * sa;
  const obbCz = cz + uMid * sa + vMid * ca;
  return {
    cx: obbCx,
    cz: obbCz,
    width: maxU - minU,
    depth: maxV - minV,
    ang: bestAng,
    yaw: -bestAng,
    ca,
    sa,
  };
}

function closestPointOnPolyline(px, pz, polyline) {
  let bestD = Infinity;
  let bestX = px;
  let bestZ = pz;
  for (let i = 0; i < polyline.length - 1; i++) {
    const ax = polyline[i][0];
    const az = polyline[i][1];
    const bx = polyline[i + 1][0];
    const bz = polyline[i + 1][1];
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    let t = lenSq > 1e-9 ? ((px - ax) * dx + (pz - az) * dz) / lenSq : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const qx = ax + t * dx;
    const qz = az + t * dz;
    const d = Math.hypot(px - qx, pz - qz);
    if (d < bestD) {
      bestD = d;
      bestX = qx;
      bestZ = qz;
    }
  }
  return { dist: bestD, qx: bestX, qz: bestZ };
}

/**
 * 校验并自动内缩过近保护道路的建筑轮廓顶点，确保 0 建筑柱脚侵入解放南路/金鱼巷/五一路。
 */
function ensureRingClearOfRoads(ring, extraMargin = 0.35) {
  const roads = CBD_PROTECTED_ROADS.filter((r) => WUXING_ROAD_IDS.includes(r.id));
  const [cx, cz] = ringCentroid(ring);
  const adjusted = ring.map(([px, pz]) => {
    let x = px;
    let z = pz;
    for (let pass = 0; pass < 2; pass++) {
      for (const road of roads) {
        const minAllow = road.halfWidth + extraMargin;
        const hit = closestPointOnPolyline(x, z, road.points);
        if (hit.dist < minAllow) {
          let vx = x - hit.qx;
          let vz = z - hit.qz;
          const vLen = Math.hypot(vx, vz);
          if (vLen > 1e-4) {
            vx /= vLen;
            vz /= vLen;
          } else {
            const toC = Math.hypot(cx - x, cz - z) || 1;
            vx = (cx - x) / toC;
            vz = (cz - z) / toC;
          }
          const push = minAllow - hit.dist + 0.08;
          x += vx * push;
          z += vz * push;
        }
      }
    }
    return [x, z];
  });
  return ensureCCW(adjusted);
}

function segmentsIntersect2D(a, b, c, d) {
  const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  return (
    ((d1 > 1e-6 && d2 < -1e-6) || (d1 < -1e-6 && d2 > 1e-6)) &&
    ((d3 > 1e-6 && d4 < -1e-6) || (d3 < -1e-6 && d4 > 1e-6))
  );
}

function isSimplePolygon(ring) {
  const n = ring.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.12) return false;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsIntersect2D(a, b, ring[j], ring[(j + 1) % n])) return false;
    }
  }
  return true;
}

function insetPolygonByEdgeDistances(ring, edgeInsets) {
  const n = ring.length;
  if (n < 3) return null;

  const lines = [];
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) return null;
    // CCW (signedAreaXZ < 0) 外法线 (-dz, dx), 朝内法线 (+dz, -dx)
    const ix = dz / len;
    const iz = -dx / len;
    const off = edgeInsets[i] || 0;
    lines.push({
      p: [a[0] + ix * off, a[1] + iz * off],
      d: [dx / len, dz / len],
    });
  }

  const out = [];
  for (let i = 0; i < n; i++) {
    const prev = lines[(i - 1 + n) % n];
    const curr = lines[i];
    const det = prev.d[0] * curr.d[1] - prev.d[1] * curr.d[0];
    if (Math.abs(det) < 1e-3) {
      out.push([curr.p[0], curr.p[1]]);
    } else {
      const rx = curr.p[0] - prev.p[0];
      const rz = curr.p[1] - prev.p[1];
      const t = (rx * curr.d[1] - rz * curr.d[0]) / det;
      const clampedT = Math.max(-8, Math.min(8, t));
      out.push([prev.p[0] + prev.d[0] * clampedT, prev.p[1] + prev.d[1] * clampedT]);
    }
  }

  const areaOrig = ringAreaAbs(ring);
  const signedNew = ringSignedAreaXZ(out);
  if (signedNew >= -1.0) return null;
  if (Math.abs(signedNew) < areaOrig * 0.22) return null;
  if (!isSimplePolygon(out)) return null;

  for (let i = 0; i < n; i++) {
    const a0 = ring[i];
    const b0 = ring[(i + 1) % n];
    const a1 = out[i];
    const b1 = out[(i + 1) % n];
    const dot = (b0[0] - a0[0]) * (b1[0] - a1[0]) + (b0[1] - a0[1]) * (b1[1] - a1[1]);
    if (dot <= 0) return null;
  }
  return out;
}

function minDistToWuxingRoads(x, z) {
  let best = Infinity;
  for (const r of CBD_PROTECTED_ROADS) {
    if (!WUXING_ROAD_IDS.includes(r.id)) continue;
    const d = distToPolyline2D(x, z, r.points) - r.halfWidth;
    if (d < best) best = d;
  }
  return best;
}

function isInWuxingAnyRoad(x, z, extraMargin = 0.35) {
  if (isInCbdProtectedRoad(x, z, extraMargin)) return true;
  if (distToPolyline2D(x, z, NORTH_PLAZA_FOOTPATH) < 1.45 + extraMargin) return true;
  return false;
}

/**
 * 构建 100% 实心封闭、带折面棱脊与倾角（roll / pitch）的 3D 立体五角星（专供北口红五角星城雕，棱面受光极佳）。
 */
function pushBeveledStar3D(
  collector,
  cx,
  cy,
  cz,
  outerR,
  innerR,
  edgeDepth,
  centerDepth,
  yaw = 0,
  rollZ = 0,
  pitchX = 0
) {
  const spikes = 5;
  const totalVerts = spikes * 2;
  const rOut = outerR;
  const rIn = innerR;
  const hEdge = edgeDepth * 0.5;
  const hCenter = Math.max(centerDepth * 0.5, hEdge + 0.04);

  const euler = new THREE.Euler(pitchX, yaw, rollZ, 'YXZ');
  const quat = new THREE.Quaternion().setFromEuler(euler);
  const v = new THREE.Vector3();

  const pt = (lx, ly, lz) => {
    v.set(lx, ly, lz).applyQuaternion(quat);
    return [cx + v.x, cy + v.y, cz + v.z];
  };
  const dir = (lx, ly, lz) => {
    v.set(lx, ly, lz).applyQuaternion(quat);
    return [v.x, v.y, v.z];
  };

  const localXY = [];
  for (let i = 0; i < totalVerts; i++) {
    const ang = Math.PI * 0.5 + (i / totalVerts) * Math.PI * 2;
    const r = i % 2 === 0 ? rOut : rIn;
    localXY.push([Math.cos(ang) * r, Math.sin(ang) * r]);
  }

  const frontApex = pt(0, 0, hCenter);
  const backApex = pt(0, 0, -hCenter);
  const frontRing = localXY.map(([lx, ly]) => pt(lx, ly, hEdge));
  const backRing = localXY.map(([lx, ly]) => pt(lx, ly, -hEdge));

  for (let i = 0; i < totalVerts; i++) {
    const j = (i + 1) % totalVerts;
    // 前面斜棱面（+Z 方向大致朝外）
    collector.pushTri(frontApex, frontRing[i], frontRing[j], dir(0, 0, 1));
    // 背面斜棱面（-Z 方向大致朝外）
    collector.pushTri(backApex, backRing[j], backRing[i], dir(0, 0, -1));
    // 实心厚侧壁
    const ex = localXY[j][0] - localXY[i][0];
    const ey = localXY[j][1] - localXY[i][1];
    collector.pushQuad(backRing[i], backRing[j], frontRing[j], frontRing[i], dir(ey, -ex, 0));
  }
}

// ============================================================================
// 1. WuxingFiveStarSculptureAndArch
//    ① 红色大五角星石碑城雕（04 图 #4，彻底拆除杜撰仿古红牌坊）
//    ② 中南段「五星美食街」拱形钢桁架 5 金星 + 亮红立体字牌坊（04 图 #3/#6/#9）
// ============================================================================

function buildRedFiveStarMonument(buckets, mapCtx) {
  const [cx, cz] = RED_STAR_MONUMENT_POS;
  // 朝向解放南路北侧来客。
  const frame = makeLocalFrame(cx, cz, -0.42, -0.91);

  // 采样圆形台座 12 点高程范围，严格适配坡地、深埋 -1.55m
  const sampleRing = [];
  const baseRadius = 3.55;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    sampleRing.push([cx + Math.cos(a) * baseRadius, cz + Math.sin(a) * baseRadius]);
  }
  const elev = sampleRingElevationRange(sampleRing, mapCtx);
  const buryY = elev.minY - 1.55;
  const plinthY = elev.maxY + 0.14;

  const colPedestal = buckets.get('cbdStarPedestal');
  const colRed = buckets.get('cbdSignRed');

  const colStoneWarm = buckets.get('cbdPlazaWarm');
  const colStoneLight = buckets.get('cbdPlazaLight');
  const colMetal = buckets.get('fqMetalDark');


  // 1) 底座两级圆形花岗岩广场台基（深埋至 minY - 1.55m，0 悬空）
  const step1Top = plinthY + 0.24;
  const step2Top = plinthY + 0.46;
  colStoneWarm.pushCylinder(cx, buryY, cz, baseRadius + 0.10, baseRadius, step1Top - buryY, 24);
  colStoneLight.pushCylinder(cx, step1Top, cz, baseRadius - 0.52, baseRadius - 0.56, step2Top - step1Top, 24);

  // 商厦前实拍：浅色圆形池沿、深色台基，以及与红星相嵌的粗面石块。
  const steleBaseY = step2Top;
  const dark=buckets.get('fqStoneDark');
  dark.pushCylinder(cx,step2Top,cz,2.77,2.55,.96,24);
  for(let band=0;band<3;band++) dark.pushCylinder(cx,step2Top+.7+band*.09,cz,2.56,2.56,.04,24);
  const stoneRings = [[-.77,1.05,.94,.71],[-.95,2.05,1.16,.84],[-.9,3.16,.98,.72],[-.6,4.3,1.16,.8],[-.36,5.13,.71,.58]];
  const rings = stoneRings.map(([offset,h,rx,rz],row)=>Array.from({length:7},(_,i)=>{
    const t=i*Math.PI*2/7+(row%2)*.22;
    return frame.toWorld(offset+rx*Math.cos(t),steleBaseY+h+.13*Math.sin(i*2.1+row),rz*Math.sin(t));
  }));
  for(let k=1;k<rings.length;k++) for(let i=0;i<7;i++) {
    const j=(i+1)%7;
    const normal=[rings[k][i][0]-cx,0,rings[k][i][2]-cz];
    colPedestal.pushQuad(rings[k-1][i],rings[k-1][j],rings[k][j],rings[k][i],normal);
  }
  for(let i=1;i<6;i++) colPedestal.pushTri(rings[4][0],rings[4][i],rings[4][i+1],[0,1,0]);

  // 4) 巨型鲜红纯 3D 立体折面五角星（直径 3.8m -> outerR = 1.90m，斜倚/昂立于红褐石碑左肩，100% 实心封闭！）
  const starU = 0.82;
  const starY = steleBaseY + 3.46;
  const starS = 0.26;
  const [stx, sty, stz] = frame.toWorld(starU, starY, starS);

  // 实心深色钢结构支座与穿心锚杆（将巨星牢固连接至红褐主石碑与承托石基，绝不悬空）
  colMetal.pushTube(
    frame.toWorld(0.08, steleBaseY + 3.32, 0.02),
    frame.toWorld(starU - 0.20, starY - 0.08, starS),
    0.16,
    8
  );
  colMetal.pushTube(
    frame.toWorld(1.02, steleBaseY + 2.05, 0.12),
    frame.toWorld(starU + 0.12, starY - 0.85, starS),
    0.15,
    8
  );

  // 3.8m 直径巨型鲜红 3D 立体折面五角星（微倾 13° 呈现雕塑张力，中央折脊厚 0.78m、星缘厚 0.36m）
  pushBeveledStar3D(
    colRed,
    stx,
    sty,
    stz,
    1.90,
    0.74,
    0.36,
    0.78,
    frame.yaw,
    -0.22,
    -0.06
  );


}

function createWuxingFiveStarSculptureAndArchGroup(mapCtx, materialLib, geometryData) {
  const group = new THREE.Group();
  group.name = 'WuxingFiveStarSculptureAndArch';
  const buckets = createMaterialBuckets();

  buildRedFiveStarMonument(buckets, mapCtx);
  group.add(createWuxingFoodEntrance(mapCtx, materialLib, geometryData));

  buckets.flushToGroup(group, materialLib, 'WuxingLandmarkCore', {
    cbdSignGold: { edgeAngle: 28 },
    cbdSignRed: { edgeAngle: 26, material: streetMaterial(materialLib, { color: 0xe93c32, fill: .94 }) },
    cbdStarPedestal: { edgeAngle: 24, material: streetMaterial(materialLib, { color: 0xb8674c, fill: .32 }) },
    fqStoneDark: { material: streetMaterial(materialLib, { color: 0x74524a, fill: .26 }) },
    fqMetalDark: { softEdges: true, edgeAngle: 34 },
    bridgeSteelTruss: { edges: false },
    fqFoliage: { edges: false },
    cbdFlower: { edges: false },
  });
  return group;
}

// ============================================================================
// 2. WuxingCommercialBlocks（17 栋 4~7 层 16m~26m 现代岭南都市商业体与拱廊商厦）
// ============================================================================

function computeQilouArcadeSpec(outerRing, obb) {
  const n = outerRing.length;
  const edgeLens = [];
  const edgeRoadDists = [];
  for (let i = 0; i < n; i++) {
    const a = outerRing[i];
    const b = outerRing[(i + 1) % n];
    edgeLens.push(Math.hypot(b[0] - a[0], b[1] - a[1]));
    edgeRoadDists.push(minDistToWuxingRoads((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5));
  }

  const minDim = Math.min(obb.width, obb.depth);
  const tryConfigs = [];

  if (n === 4 && minDim >= 9.0) {
    tryConfigs.push(new Array(n).fill(2.0));
    tryConfigs.push(new Array(n).fill(1.65));
  } else if (n === 4 && minDim >= 6.8) {
    const bestLong = edgeLens
      .map((l, idx) => ({ l, d: edgeRoadDists[idx], idx }))
      .sort((a, b) => a.d - b.d || b.l - a.l);
    const insets = new Array(n).fill(1.25);
    insets[bestLong[0].idx] = 1.95;
    tryConfigs.push(insets);
    tryConfigs.push(new Array(n).fill(1.35));
  } else if (n === 4) {
    let frontIdx = 0;
    let bestScore = Infinity;
    for (let i = 0; i < n; i++) {
      if (edgeLens[i] >= obb.width * 0.65 && edgeRoadDists[i] < bestScore) {
        bestScore = edgeRoadDists[i];
        frontIdx = i;
      }
    }
    const frontOnly = new Array(n).fill(0);
    frontOnly[frontIdx] = Math.min(1.55, minDim * 0.38);
    tryConfigs.push(frontOnly);
  } else {
    tryConfigs.push(new Array(n).fill(1.9));
    tryConfigs.push(new Array(n).fill(1.4));
    const streetOnly = edgeLens.map((l, i) => (l >= 6.0 && edgeRoadDists[i] < 24 ? 1.45 : 0));
    tryConfigs.push(streetOnly);
    const longestOnly = edgeLens.map((l) => (l >= 9.0 ? 1.25 : 0));
    tryConfigs.push(longestOnly);
  }

  for (const cfg of tryConfigs) {
    if (!cfg.some((v) => v > 0.4)) continue;
    const inner = insetPolygonByEdgeDistances(outerRing, cfg);
    if (inner) {
      return { innerRing: inner, edgeInsets: cfg, edgeLens, edgeRoadDists };
    }
  }

  const [cx, cz] = ringCentroid(outerRing);
  const scaled = outerRing.map(([x, z]) => [cx + (x - cx) * 0.78, cz + (z - cz) * 0.78]);
  return {
    innerRing: ensureCCW(scaled),
    edgeInsets: new Array(n).fill(1.2),
    edgeLens,
    edgeRoadDists,
  };
}

/**
 * 为单栋五星商业体压入 100% 实心封闭 4~7 层都市商厦几何（深埋基座 -> 4.4m 实心可穿行拱券骑楼 -> 2~7层现代商业立面与弧形转角 -> 密集 3D 竖招横招 -> 现代都市顶冠）。
 */
function buildSingleCommercialBlock(buckets, ringRaw, meta, mapCtx) {
  const outerRing = ensureRingClearOfRoads(ringRaw, 0.35);
  if (outerRing.length < 3 || ringAreaAbs(outerRing) < 28) return null;

  const obb = ringOBB(outerRing);
  const elev = sampleRingElevationRange(outerRing, mapCtx);
  const seed = meta.idx;
  const area = ringAreaAbs(outerRing);

  // 严格地形坡度铁律：实心花岗岩基座深埋至 minY - 1.50m，骑楼地坪落在 maxY + 0.08m
  const foundationBottomY = elev.minY - 1.50;
  const arcadeFloorY = elev.maxY + 0.08;
  const arcadeH = 4.40;
  const upperBaseY = arcadeFloorY + arcadeH;

  // 识别紧邻「五星美食街」牌坊的 2 栋核心商业体（b#6950 与 b#6791）
  const isNorthernGlazedFrontage = seed === 6950 || seed === 6791;
  const isTowerPodiumWrap = seed === 6791;
  const isCompact = area < 95 || Math.min(obb.width, obb.depth) < 7.2;

  // 彻底告别 2 层村屋：全部升级为真实 4~7 层（总高 16m ~ 26m 错落有致的现代岭南都市商业体！）
  let totalFloors;
  if (isTowerPodiumWrap) {
    totalFloors = 4; // 约 15.8m，与 北段商业塔楼 3~4 层裙房严丝合缝
  } else if (seed === 6950) {
    totalFloors = 6; // 约 22.8m，构成美食街牌坊西侧高耸都市商业峡谷
  } else if (isCompact) {
    totalFloors = 4; // 约 16.0m
  } else if (area >= 650) {
    totalFloors = seed % 2 === 0 ? 7 : 6; // 23.0m ~ 26.2m
  } else if (area >= 260) {
    totalFloors = 5 + (seed % 2); // 19.6m ~ 23.0m
  } else {
    totalFloors = 4 + (seed % 2); // 16.2m ~ 19.6m
  }

  const upperFloors = totalFloors - 1;
  const floorH = upperFloors >= 6 ? 3.52 : upperFloors >= 5 ? 3.60 : 3.72;
  const upperH = upperFloors * floorH;
  const roofY = upperBaseY + upperH;

  // 实景交替外墙材质：暖黄褐（cbdWuxingOchre）与白绿/浅青灰（cbdWuxingMint / cbdQilouPlaster），北段局部采用深灰石材（fqPortalMasonry）
  let wallKey;
  let trimKey;
  if (isNorthernGlazedFrontage) {
    wallKey = 'fqPortalMasonry';
    trimKey = 'cbdBubugaoSilver';
  } else {
    const paletteCycle = ['cbdWuxingOchre', 'cbdWuxingMint', 'cbdQilouPlaster', 'cbdWuxingOchre', 'cbdWuxingMint'];
    wallKey = paletteCycle[seed % paletteCycle.length];
    trimKey = wallKey === 'cbdWuxingMint' ? 'cbdBubugaoCream' : 'cbdPlazaLight';
  }

  const colWall = buckets.get(wallKey);
  const colTrim = buckets.get(trimKey);
  const colPlinth = buckets.get('cbdPlazaWarm');
  const colLightStone = buckets.get('cbdPlazaLight');
  const colRoof = buckets.get('cbdQilouRoof');
  const colMetal = buckets.get('fqMetalDark');
  const colSilver = buckets.get('cbdBubugaoSilver');
  const colGlass = buckets.get('cbdDiwangGlass');
  const colCrystal = buckets.get('cbdBubugaoCrystalGlass');
  const colSignRed = buckets.get('cbdSignRed');
  const colSignGold = buckets.get('cbdSignGold');
  const colSignBlue = buckets.get('ybPlaqueBlue');
  const colScreen = buckets.get('cbdScreenDark');

  const signPalette = [colSignRed, colSignGold, colSignBlue, colMetal];

  const arcade = computeQilouArcadeSpec(outerRing, obb);
  const { innerRing, edgeInsets, edgeLens, edgeRoadDists } = arcade;

  // 1) 实心深埋花岗岩基座与平整骑楼地坪（严格分段无缝叠合，0 共面 Z-fighting）
  colPlinth.pushExtrudedPolygon(outerRing, foundationBottomY, arcadeFloorY);

  // 2) 底层退进实心封闭内商铺核心体块（顶面严格贴合吊顶底面，钻入骑楼 0 单面透空！）
  const ceilingBotY = upperBaseY - 0.28;
  colWall.pushExtrudedPolygon(innerRing, arcadeFloorY, ceilingBotY);

  // 底层内商铺高挑通透商业玻璃橱窗与深色门框
  for (let i = 0; i < innerRing.length; i++) {
    const a = innerRing[i];
    const b = innerRing[(i + 1) % innerRing.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 2.8) continue;
    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz;
    const nz = ux;
    const yaw = Math.atan2(-uz, ux);
    const midX = (a[0] + b[0]) * 0.5;
    const midZ = (a[1] + b[1]) * 0.5;

    // 底层商铺踢脚石裙
    colPlinth.pushBox(midX + nx * 0.06, arcadeFloorY + 0.24, midZ + nz * 0.06, len - 0.14, 0.48, 0.12, yaw);

    const bayCount = Math.max(1, Math.floor((len - 0.5) / 3.8));
    const baySpan = (len - 0.5) / bayCount;
    for (let k = 0; k < bayCount; k++) {
      const tMid = 0.25 + (k + 0.5) * baySpan;
      const bx = a[0] + ux * tMid;
      const bz = a[1] + uz * tMid;
      const winW = Math.min(3.05, baySpan - 0.52);
      if (winW < 0.95) continue;
      const isDoor = k % 2 === 1;
      const winY0 = isDoor ? arcadeFloorY + 0.04 : arcadeFloorY + 0.48;
      const winY1 = arcadeFloorY + 3.46;
      const winH = winY1 - winY0;
      const winYc = (winY0 + winY1) * 0.5;

      colMetal.pushBox(bx + nx * 0.07, winYc, bz + nz * 0.07, winW + 0.16, winH + 0.14, 0.14, yaw);
      colCrystal.pushBox(bx + nx * 0.12, winYc, bz + nz * 0.12, winW - 0.06, winH - 0.08, 0.08, yaw);
      // 商铺门楣发光横条与竖向窗梃
      colSilver.pushBox(bx + nx * 0.15, arcadeFloorY + 2.86, bz + nz * 0.15, winW, 0.09, 0.09, yaw);
      if (winW > 1.8) {
        colMetal.pushBox(bx + nx * 0.15, winYc, bz + nz * 0.15, 0.07, winH - 0.08, 0.09, yaw);
      }
    }
  }

  // 3) 底层外轮廓 4.4m 真三维实心拱券/方柱骑楼柱廊
  const placedCornerCols = new Set();
  for (let i = 0; i < outerRing.length; i++) {
    const insetAmt = edgeInsets[i] || 0;
    const a = outerRing[i];
    const b = outerRing[(i + 1) % outerRing.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.8 || insetAmt <= 0.35) continue;

    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz;
    const nz = ux;
    const yaw = Math.atan2(-uz, ux);
    const colIn = 0.30;
    const spans = Math.max(1, Math.round(len / 4.3));

    for (let k = 0; k <= spans; k++) {
      if (k === 0 && placedCornerCols.has(i)) continue;
      if (k === spans && placedCornerCols.has((i + 1) % outerRing.length)) continue;
      if (k === 0) placedCornerCols.add(i);
      if (k === spans) placedCornerCols.add((i + 1) % outerRing.length);

      const uDist = (k / spans) * len;
      const px = a[0] + ux * uDist - nx * colIn;
      const pz = a[1] + uz * uDist - nz * colIn;

      // 实心花岗岩柱础 + 商业骑楼方柱身 + 叠级柱头（净高 ~3.6m 畅通穿行）
      colPlinth.pushBox(px, arcadeFloorY + 0.42, pz, 0.72, 0.84, 0.72, yaw);
      colWall.pushBox(px, arcadeFloorY + 2.38, pz, 0.56, 3.08, 0.56, yaw);
      colTrim.pushBox(px, upperBaseY - 0.46, pz, 0.72, 0.36, 0.72, yaw);
    }

    // 连续实心楣梁
    const beamCx = (a[0] + b[0]) * 0.5 - nx * colIn;
    const beamCz = (a[1] + b[1]) * 0.5 - nz * colIn;
    colTrim.pushBox(beamCx, upperBaseY - 0.36, beamCz, len, 0.72, 0.54, yaw);

    // 每跨柱间双级拱券角托（复刻 04 图 #5 拱廊骑楼优雅韵律）
    const spanLen = len / spans;
    if (spanLen >= 2.4) {
      for (let k = 0; k < spans; k++) {
        for (const side of [-1, 1]) {
          const uBase = k * spanLen + (side < 0 ? 0.48 : spanLen - 0.48);
          const hx1 = a[0] + ux * uBase - nx * colIn;
          const hz1 = a[1] + uz * uBase - nz * colIn;
          colTrim.pushBox(hx1, upperBaseY - 0.84, hz1, 0.44, 0.32, 0.48, yaw);

          const uStep2 = k * spanLen + (side < 0 ? 0.82 : spanLen - 0.82);
          const hx2 = a[0] + ux * uStep2 - nx * colIn;
          const hz2 = a[1] + uz * uStep2 - nz * colIn;
          colTrim.pushBox(hx2, upperBaseY - 0.68, hz2, 0.34, 0.22, 0.44, yaw);
        }
      }
    }
  }

  // 骑楼廊顶实心封闭吊顶板（严格位于 [ceilingBotY, upperBaseY]）
  colTrim.pushExtrudedPolygon(outerRing, ceilingBotY, upperBaseY);

  // 4) 2~7 层实心封闭现代岭南都市商业体主体
  colWall.pushExtrudedPolygon(outerRing, upperBaseY, roofY);

  // 筛选最临街的 1~2 条主商业立面
  const edgeOrder = edgeLens
    .map((len, idx) => ({ idx, len, roadD: edgeRoadDists[idx] }))
    .filter((e) => e.len >= 5.5)
    .sort((a, b) => a.roadD - b.roadD || b.len - a.len);
  const primaryEdgeIdx = edgeOrder.length > 0 ? edgeOrder[0].idx : 0;
  const secondaryEdgeIdx = edgeOrder.length > 1 && edgeOrder[1].len >= 7.5 ? edgeOrder[1].idx : -1;

  // 若为主商业街角（4 边大中型商业体），在最临街转角增设标志性「弧形转角玻璃商厦楼面」（复刻 04 图 #2/#4/#8）
  if (outerRing.length === 4 && area >= 220 && !isTowerPodiumWrap) {
    // 找到离保护道路最近的街角顶点
    let bestCornerIdx = 0;
    let bestCornerD = Infinity;
    for (let i = 0; i < outerRing.length; i++) {
      const d = minDistToWuxingRoads(outerRing[i][0], outerRing[i][1]);
      if (d < bestCornerD) {
        bestCornerD = d;
        bestCornerIdx = i;
      }
    }
    if (bestCornerD < 14.0) {
      const [cxRing, czRing] = ringCentroid(outerRing);
      const vPt = outerRing[bestCornerIdx];
      const toInX = cxRing - vPt[0];
      const toInZ = czRing - vPt[1];
      const toInL = Math.hypot(toInX, toInZ) || 1;
      // 弧形转角鼓楼圆心略向内收 1.2m，使实心圆柱转角无缝融入主体且不越界道路
      const drumR = 1.65;
      const dcx = vPt[0] + (toInX / toInL) * 1.15;
      const dcz = vPt[1] + (toInZ / toInL) * 1.15;
      if (!isInWuxingAnyRoad(dcx, dcz, drumR + 0.15)) {
        const drumTop = roofY + 1.35;
        colCrystal.pushCylinder(dcx, upperBaseY, dcz, drumR, drumR, drumTop - upperBaseY, 12);
        // 转角弧形水平楼层飘带
        for (let fl = 0; fl <= upperFloors; fl++) {
          const by = upperBaseY + fl * floorH;
          colTrim.pushCylinder(dcx, by - 0.14, dcz, drumR + 0.16, drumR + 0.16, 0.28, 12);
        }
        colTrim.pushCylinder(dcx, drumTop - 0.16, dcz, drumR + 0.22, drumR + 0.22, 0.34, 12);
      }
    }
  }

  // 逐面精雕 2~7 层现代都市商业立面、通高橱窗、水平阳台线脚与密集 3D 立体商铺招牌
  for (let i = 0; i < outerRing.length; i++) {
    const a = outerRing[i];
    const b = outerRing[(i + 1) % outerRing.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 3.0) continue;
    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz;
    const nz = ux;
    const yaw = Math.atan2(-uz, ux);
    const midX = (a[0] + b[0]) * 0.5;
    const midZ = (a[1] + b[1]) * 0.5;
    const isPrimary = i === primaryEdgeIdx || i === secondaryEdgeIdx;

    // 水平楼层阳台挑檐线脚（2F 商厦主挑板加厚，顶层设都市大檐口）
    for (let fl = 0; fl <= upperFloors; fl++) {
      const bandY = upperBaseY + fl * floorH;
      const proj = fl === upperFloors ? 0.42 : fl === 0 ? 0.34 : 0.24;
      const bandH = fl === upperFloors ? 0.38 : fl === 0 ? 0.30 : 0.22;
      colTrim.pushBox(
        midX + nx * (proj * 0.5),
        bandY,
        midZ + nz * (proj * 0.5),
        len + proj * 0.6,
        bandH,
        proj,
        yaw
      );
    }

    const bayCount = Math.max(1, Math.floor((len - 0.8) / 3.4));
    const baySpan = (len - 0.8) / bayCount;

    // 竖向商业立面壁柱/铝板竖挺
    for (let k = 0; k <= bayCount; k++) {
      if (k !== 0 && k !== bayCount && k % 2 !== 0) continue;
      const uDist = 0.4 + k * baySpan;
      const px = a[0] + ux * uDist + nx * 0.09;
      const pz = a[1] + uz * uDist + nz * 0.09;
      colTrim.pushBox(px, (upperBaseY + roofY) * 0.5, pz, 0.34, upperH - 0.14, 0.18, yaw);
    }

    for (let fl = 0; fl < upperFloors; fl++) {
      const flY = upperBaseY + fl * floorH;
      // 2F~3F 采用现代商业通高玻璃橱窗（复刻 04 图 #2/#4/#7/#8 商厦大窗带）
      const isCommercialPodiumFl = fl <= 1 && isPrimary;

      if (isCommercialPodiumFl && len >= 6.5) {
        const winY0 = flY + 0.38;
        const winY1 = flY + floorH - 0.34;
        const winH = winY1 - winY0;
        const winYc = (winY0 + winY1) * 0.5;
        colMetal.pushBox(midX + nx * 0.06, winYc, midZ + nz * 0.06, len - 0.55, winH + 0.08, 0.12, yaw);
        colCrystal.pushBox(midX + nx * 0.11, winYc, midZ + nz * 0.11, len - 0.72, winH - 0.06, 0.07, yaw);
        // 商业玻璃竖向银灰立挺
        for (let k = 1; k < bayCount; k++) {
          const uDist = 0.4 + k * baySpan;
          colSilver.pushBox(a[0] + ux * uDist + nx * 0.15, winYc, a[1] + uz * uDist + nz * 0.15, 0.10, winH, 0.08, yaw);
        }
      } else {
        for (let k = 0; k < bayCount; k++) {
          const uDist = 0.4 + (k + 0.5) * baySpan;
          const wx = a[0] + ux * uDist;
          const wz = a[1] + uz * uDist;
          const winW = Math.min(2.15, baySpan - 0.72);
          if (winW < 0.75) continue;

          const winY0 = flY + 0.68;
          const winY1 = flY + floorH - 0.52;
          const winH = winY1 - winY0;
          const winYc = (winY0 + winY1) * 0.5;

          colTrim.pushBox(wx + nx * 0.12, winY0 - 0.07, wz + nz * 0.12, winW + 0.28, 0.13, 0.24, yaw);
          colTrim.pushBox(wx + nx * 0.11, winY1 + 0.08, wz + nz * 0.11, winW + 0.30, 0.15, 0.22, yaw);
          colMetal.pushBox(wx + nx * 0.06, winYc, wz + nz * 0.06, winW + 0.10, winH + 0.06, 0.12, yaw);
          colGlass.pushBox(wx + nx * 0.11, winYc, wz + nz * 0.11, winW - 0.06, winH - 0.06, 0.07, yaw);
          if (isPrimary) {
            colSilver.pushBox(wx + nx * 0.14, winYc, wz + nz * 0.14, 0.06, winH - 0.06, 0.06, yaw);
          }

          // 4F~5F 临街错落现代挑出阳台与深色金属栏杆
          const hasBalcony =
            isPrimary &&
            !isNorthernGlazedFrontage &&
            bayCount >= 2 &&
            (fl === 2 || fl === 3) &&
            (k + fl + seed) % 2 === 0;
          if (hasBalcony) {
            const balW = Math.min(2.75, baySpan - 0.45);
            const balD = 0.82;
            const balFloorY = flY + 0.08;
            colLightStone.pushBox(wx + nx * (balD * 0.5), balFloorY, wz + nz * (balD * 0.5), balW, 0.18, balD, yaw);
            const railTopY = balFloorY + 0.96;
            const frontOff = balD - 0.05;
            colMetal.pushBox(wx + nx * frontOff, railTopY, wz + nz * frontOff, balW, 0.07, 0.07, yaw);
            colMetal.pushBox(wx + nx * frontOff, balFloorY + 0.16, wz + nz * frontOff, balW, 0.06, 0.06, yaw);
            for (const side of [-1, 1]) {
              const su = side * (balW * 0.5 - 0.04);
              colMetal.pushBox(wx + ux * su + nx * (balD * 0.5), railTopY, wz + uz * su + nz * (balD * 0.5), 0.07, 0.07, balD, yaw);
            }
            const pickets = Math.max(3, Math.round(balW / 0.5));
            for (let p = 0; p <= pickets; p++) {
              const pu = -balW * 0.5 + 0.06 + (p / pickets) * (balW - 0.12);
              colMetal.pushBox(wx + ux * pu + nx * frontOff, (balFloorY + 0.14 + railTopY) * 0.5, wz + uz * pu + nz * frontOff, 0.045, 0.82, 0.045, yaw);
            }
          }
        }
      }
    }

    // 5) 沿街密排 3D 立体商铺招牌灯箱框（1F 骑楼上沿满排横招 + 2~5F 醒目竖向灯箱刀旗，红/金/深蓝克制配色，0 照片贴图）
    if (isPrimary && len >= 5.5) {
      // (a) 底层骑楼楣梁处密排水平商业灯箱横招（复刻 04 图 #2/#4/#7/#8 连绵商铺招牌带！）
      const hSlots = Math.min(7, Math.max(1, Math.floor(len / 5.4)));
      const hSpan = len / hSlots;
      for (let sIdx = 0; sIdx < hSlots; sIdx++) {
        const uDist = (sIdx + 0.5) * hSpan;
        const sx = a[0] + ux * uDist;
        const sz = a[1] + uz * uDist;
        const signW = Math.min(4.6, hSpan * 0.82);
        const signH = 0.94;
        const signY = upperBaseY + 0.34;
        const colFrame = signPalette[(seed + sIdx) % signPalette.length];
        const colInner = (seed + sIdx) % 3 === 0 ? colSignGold : colTrim;

        colFrame.pushBox(sx + nx * 0.16, signY, sz + nz * 0.16, signW, signH, 0.28, yaw);
        colInner.pushBox(sx + nx * 0.28, signY, sz + nz * 0.28, signW - 0.24, signH - 0.22, 0.08, yaw);
        // 立体字形模拟横条与角标
        colFrame.pushBox(sx + nx * 0.33, signY, sz + nz * 0.33, signW * 0.62, 0.18, 0.06, yaw);
      }

      // (b) 2F~3F 偶发商业 LED 大屏/广告灯箱框（大立面商厦标配）
      if (len >= 18.0 && upperFloors >= 4 && !isNorthernGlazedFrontage) {
        const adW = Math.min(8.2, len * 0.32);
        const adH = floorH * 1.45;
        const adY = upperBaseY + floorH * 1.55;
        colMetal.pushBox(midX + nx * 0.16, adY, midZ + nz * 0.16, adW + 0.36, adH + 0.36, 0.28, yaw);
        colScreen.pushBox(midX + nx * 0.28, adY, midZ + nz * 0.28, adW, adH, 0.08, yaw);
        colSignGold.pushBox(midX + nx * 0.33, adY + adH * 0.32, midZ + nz * 0.33, adW * 0.72, 0.14, 0.05, yaw);
      }

      // (c) 沿街外挑 3D 竖向招牌灯箱（竖招，每隔 ~11m 悬挂于 2F~5F，红/金/深蓝克制呼应）
      if (len >= 9.0) {
        const bladeCount = Math.min(4, Math.max(1, Math.floor(len / 11.5)));
        for (let bIdx = 0; bIdx < bladeCount; bIdx++) {
          const bladeU = ((bIdx + 0.5) / bladeCount) * len;
          const outCheckX = a[0] + ux * bladeU + nx * 1.25;
          const outCheckZ = a[1] + uz * bladeU + nz * 1.25;
          if (isInWuxingAnyRoad(outCheckX, outCheckZ, 0.15)) continue;

          const bladeH = Math.min(upperH * 0.56, 3.2 + ((seed + bIdx) % 3) * 1.15);
          const bladeYc = upperBaseY + Math.min(upperH - bladeH * 0.5 - 0.6, 2.4 + (bIdx % 2) * 1.6);
          const bx = a[0] + ux * bladeU + nx * 0.64;
          const bz = a[1] + uz * bladeU + nz * 0.64;
          const colBlade = signPalette[(seed + bIdx * 2) % 3]; // 红/金/深蓝

          // 双道金属固定悬臂
          for (const dyOff of [-bladeH * 0.34, bladeH * 0.34]) {
            colMetal.pushBox(
              a[0] + ux * bladeU + nx * 0.28,
              bladeYc + dyOff,
              a[1] + uz * bladeU + nz * 0.28,
              0.08,
              0.10,
              0.56,
              yaw
            );
          }
          // 立体竖向灯箱主体 + 双面亮色内芯
          colBlade.pushBox(bx, bladeYc, bz, 0.24, bladeH, 0.82, yaw);
          colTrim.pushBox(bx, bladeYc, bz, 0.28, bladeH - 0.36, 0.60, yaw);
          colSignGold.pushBox(bx, bladeYc + bladeH * 0.5 + 0.06, bz, 0.28, 0.12, 0.86, yaw);
        }
      }
    }

    // 7) 现代都市商厦女儿墙与顶部建筑冠饰（立体商业压顶 + 局部岭南几何山花冠，彻底告别低矮农房）
    const paraH = 1.24;
    pushSolidWall(colWall, a, b, roofY, roofY + paraH, 0.38, { extendStart: 0.18, extendEnd: 0.18 });
    pushSolidWall(colTrim, a, b, roofY + paraH, roofY + paraH + 0.20, 0.50, { extendStart: 0.22, extendEnd: 0.22 });

    if (isPrimary && len >= 9.0 && !isTowerPodiumWrap) {
      const crownW = Math.min(10.5, len * 0.44);
      const cBaseY = roofY + paraH + 0.18;
      // 现代都市商业阶梯冠顶（配顶部醒目红金商业标志框）
      colWall.pushBox(midX, cBaseY + 0.62, midZ, crownW, 1.24, 0.44, yaw);
      colTrim.pushBox(midX, cBaseY + 1.32, midZ, crownW + 0.36, 0.18, 0.56, yaw);
      colWall.pushBox(midX, cBaseY + 1.78, midZ, crownW * 0.58, 0.74, 0.44, yaw);
      colTrim.pushBox(midX, cBaseY + 2.22, midZ, crownW * 0.64, 0.16, 0.54, yaw);
      const colAccent = seed % 2 === 0 ? colSignRed : colSignGold;
      colAccent.pushBox(midX + nx * 0.24, cBaseY + 0.76, midZ + nz * 0.24, crownW * 0.62, 0.44, 0.16, yaw);
    }
  }

  // 8) 实心屋面封盖 + 严格对照 arcgis-03 精雕现代都市商厦屋顶灰阶、长条玻璃天窗肋棚、设备间与局部屋顶绿化（严格自 roofY 向上，0 Z-fighting）
  const roofCapKeys = ['cbdQilouRoof', 'fqStoneDark', 'cbdPlazaWarm', 'cbdBubugaoSilver'];
  const colRoofCap = isNorthernGlazedFrontage ? buckets.get('cbdQilouRoof') : buckets.get(roofCapKeys[seed % roofCapKeys.length]);
  colRoofCap.pushExtrudedPolygon(outerRing, roofY, roofY + 0.16);

  if (isTowerPodiumWrap) {
    // b#6791 紧抱五星百货/工贸大厦 b#6790 西北裙房：增设呼应 13-wuxing-gongmao-grid.png 的香槟金多边形折面天窗檐冠
    const colAccentGold = buckets.get('cbdBubugaoAccent');
    const colBronzeFrame = buckets.get('fqBronzeFrame');
    const padW = Math.min(11.0, obb.width * 0.42);
    const padD = Math.min(5.2, obb.depth * 0.24);
    if (padW >= 3.0 && padD >= 2.2) {
      colAccentGold.pushBox(obb.cx, roofY + 0.86, obb.cz, padW, 1.40, padD, obb.yaw);
      colBronzeFrame.pushBox(obb.cx, roofY + 1.62, obb.cz, padW + 0.36, 0.18, padD + 0.36, obb.yaw);
      colGlass.pushBox(obb.cx, roofY + 0.92, obb.cz, padW * 0.78, 0.72, padD + 0.10, obb.yaw);
    }
  } else if (area >= 260) {
    // 大中型商业体：严格复刻 arcgis-03 航拍中极具辨识度的「长条形肋骨玻璃采光天窗顶棚 + 阶梯灰调设备机房 + 屋顶绿化池」
    const skyLen = Math.min(obb.width * 0.64, Math.max(8.5, obb.width - 7.0));
    const skyW = Math.min(obb.depth * 0.44, Math.max(4.0, obb.depth * 0.38));
    const skyH = totalFloors >= 6 ? 2.45 : 1.90;
    const skyY0 = roofY + 0.16;

    if (skyLen >= 6.5 && skyW >= 3.2) {
      const ca = Math.cos(obb.yaw);
      const sa = Math.sin(obb.yaw);
      const roofPt = (lx, ly, lz) => [
        obb.cx + lx * ca + lz * sa,
        ly,
        obb.cz - lx * sa + lz * ca,
      ];
      // 1) 实心梯形玻璃采光天窗主体（棱台截顶，零单面透空）
      const botQuad = ensureCCW([
        [obb.cx - (skyLen * 0.5) * ca - (skyW * 0.5) * sa, obb.cz + (skyLen * 0.5) * sa - (skyW * 0.5) * ca],
        [obb.cx + (skyLen * 0.5) * ca - (skyW * 0.5) * sa, obb.cz - (skyLen * 0.5) * sa - (skyW * 0.5) * ca],
        [obb.cx + (skyLen * 0.5) * ca + (skyW * 0.5) * sa, obb.cz - (skyLen * 0.5) * sa + (skyW * 0.5) * ca],
        [obb.cx - (skyLen * 0.5) * ca + (skyW * 0.5) * sa, obb.cz + (skyLen * 0.5) * sa + (skyW * 0.5) * ca],
      ]);
      const topQuad = ensureCCW([
        [obb.cx - (skyLen * 0.47) * ca - (skyW * 0.24) * sa, obb.cz + (skyLen * 0.47) * sa - (skyW * 0.24) * ca],
        [obb.cx + (skyLen * 0.47) * ca - (skyW * 0.24) * sa, obb.cz - (skyLen * 0.47) * sa - (skyW * 0.24) * ca],
        [obb.cx + (skyLen * 0.47) * ca + (skyW * 0.24) * sa, obb.cz - (skyLen * 0.47) * sa + (skyW * 0.24) * ca],
        [obb.cx - (skyLen * 0.47) * ca + (skyW * 0.24) * sa, obb.cz + (skyLen * 0.47) * sa + (skyW * 0.24) * ca],
      ]);
      colGlass.pushPrism(botQuad, skyY0, topQuad, skyY0 + skyH);
      // 天窗纵向脊梁与横向银灰框架肋条（复刻 arcgis-03 航拍规则格栅天窗肌理！）
      const [rx0, ry0, rz0] = roofPt(0, skyY0 + skyH + 0.08, 0);
      colSilver.pushBox(rx0, ry0, rz0, skyLen * 0.96, 0.16, skyW * 0.50, obb.yaw);
      const ribN = Math.max(3, Math.min(12, Math.round(skyLen / 3.4)));
      for (let r = 0; r <= ribN; r++) {
        const lx = -skyLen * 0.48 + (r / ribN) * (skyLen * 0.96);
        const [bx, by, bz] = roofPt(lx, skyY0 + skyH * 0.52, 0);
        colSilver.pushBox(bx, by, bz, 0.18, skyH + 0.12, skyW + 0.16, obb.yaw);
      }

      // 2) 紧邻天窗一端的规整暖灰机电设备房与百叶冷却塔组
      const mechW = Math.min(5.2, Math.max(2.6, (obb.width - skyLen) * 0.42));
      const mechD = Math.min(5.6, skyW * 0.92);
      if (mechW >= 2.2 && mechD >= 2.2) {
        const mechLx = skyLen * 0.5 + mechW * 0.5 + 0.55;
        if (mechLx + mechW * 0.5 < obb.width * 0.48) {
          const [mx, my, mz] = roofPt(mechLx, skyY0 + 1.05, 0);
          colRoof.pushBox(mx, my, mz, mechW, 2.10, mechD, obb.yaw);
          colTrim.pushBox(mx, skyY0 + 2.18, mz, mechW + 0.24, 0.16, mechD + 0.24, obb.yaw);
          colMetal.pushBox(mx, skyY0 + 1.12, mz, mechW + 0.08, 0.72, mechD * 0.72, obb.yaw);
        }
      }

      // 3) 大面积商厦另端增设屋顶绿化花坛（呼应 arcgis-03 底部可见的屋顶绿岛！）
      if (area >= 440) {
        const grLx = -(skyLen * 0.5 + 2.2);
        if (Math.abs(grLx) + 1.8 < obb.width * 0.47) {
          const colRoofGreen = buckets.get('ybForestMid');
          const [gx, gy, gz] = roofPt(grLx, skyY0 + 0.34, 0);
          colLightStone.pushBox(gx, gy, gz, 3.2, 0.68, Math.min(5.8, skyW * 0.85), obb.yaw);
          colRoofGreen.pushBox(gx, skyY0 + 0.82, gz, 2.7, 0.42, Math.min(5.2, skyW * 0.74), obb.yaw);
          colRoofGreen.pushCylinder(gx, skyY0 + 0.96, gz, 0.95, 0.55, 0.88, 7);
        }
      }
    }
  } else if (area >= 100) {
    const pentW = Math.min(9.5, obb.width * 0.44);
    const pentD = Math.min(6.4, obb.depth * 0.38);
    const pentH = totalFloors >= 6 ? 2.45 : 1.85;
    if (pentW >= 3.0 && pentD >= 2.4) {
      colRoof.pushBox(obb.cx, roofY + 0.16 + pentH * 0.5, obb.cz, pentW, pentH, pentD, obb.yaw);
      colTrim.pushBox(obb.cx, roofY + 0.16 + pentH + 0.10, obb.cz, pentW + 0.30, 0.18, pentD + 0.30, obb.yaw);
      colGlass.pushBox(obb.cx, roofY + 0.16 + pentH * 0.56, obb.cz, pentW + 0.08, pentH * 0.38, pentD + 0.08, obb.yaw);
    }
  }

  return {
    idx: seed,
    outerRing,
    elev,
    foundationBottomY,
    arcadeFloorY,
    roofY,
    totalFloors,
  };
}

function createWuxingCommercialBlocksGroup(mapCtx, materialLib, geometryData, excludedTowerIdx) {
  const group = new THREE.Group();
  group.name = 'WuxingCommercialBlocks';
  const buckets = createMaterialBuckets();
  const builtBlocks = [];

  const buildings = (geometryData && geometryData.buildings) || [];
  for (let i = 0; i < buildings.length; i++) {
    if (i === excludedTowerIdx) continue;
    const b = buildings[i];
    const ring = getBuildingRing(b);
    if (!ring) continue;
    const [cx, cz] = ringCentroid(ring);
    const zone = getLandmarkExclusionZone(cx, cz, ring);
    if (!zone || zone.id !== 'wuxing-pedestrian') continue;
    const h = Number(b.height ?? b.h ?? 8);
    if (h >= 40 || ringAreaAbs(ring) < 28) continue;

    const info = buildSingleCommercialBlock(buckets, ring, { idx: i, height: h }, mapCtx);
    if (info) builtBlocks.push(info);
  }

  buckets.flushToGroup(group, materialLib, 'WuxingCommercial', {
    cbdDiwangGlass: { edges: false },
    cbdBubugaoCrystalGlass: { edges: false },
    glass: { edges: false, castShadow: false },
    cbdQilouRoof: { edgeAngle: 24 },
    fqStoneDark: { edgeAngle: 26 },
    fqMetalDark: { edges: false },
    cbdScreenDark: { edges: false },
    ybPlaqueBlue: { edgeAngle: 28 },
    ybForestMid: { edges: false },
  });

  group.userData.buildingCount = builtBlocks.length;
  return { group, builtBlocks };
}

// ============================================================================
// 3. WuxingCommercialTower（北段商业塔楼，b#6790）
// ============================================================================

function findWuxingTowerBuilding(geometryData) {
  const buildings = (geometryData && geometryData.buildings) || [];
  let best = null;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const ring = getBuildingRing(b);
    if (!ring) continue;
    const [cx, cz] = ringCentroid(ring);
    const zone = getLandmarkExclusionZone(cx, cz, ring);
    if (!zone || zone.id !== 'wuxing-pedestrian') continue;
    const h = Number(b.height ?? b.h ?? 0);
    if (h >= 40 && (!best || h > best.height)) {
      best = { idx: i, ring, height: h };
    }
  }
  return best;
}

/**
 * 构建 100% 实心封闭的三角形多边形折面体块（专供工贸大厦/五星百货香槟金/古铜色折面大屋盖，0 开口 0 单面透空）。
 */
function pushFoldedOrigamiWedge(colFace, colRib, pA, pB, pC, baseY, addRibs = true) {
  const bA = [pA[0], baseY, pA[2]];
  const bB = [pB[0], baseY, pB[2]];
  const bC = [pC[0], baseY, pC[2]];
  const midX = (pA[0] + pB[0] + pC[0]) / 3;
  const midZ = (pA[2] + pB[2] + pC[2]) / 3;

  // 顶折面（朝上）与底封盖（朝下）
  colFace.pushTri(pA, pB, pC, [0, 1, 0]);
  colFace.pushTri(bA, bC, bB, [0, -1, 0]);

  // 三侧实心封合立面
  const edges = [
    [pA, pB, bA, bB],
    [pB, pC, bB, bC],
    [pC, pA, bC, bA],
  ];
  for (const [t0, t1, l0, l1] of edges) {
    const ex = t1[0] - t0[0];
    const ez = t1[2] - t0[2];
    const emx = (t0[0] + t1[0]) * 0.5;
    const emz = (t0[2] + t1[2]) * 0.5;
    let nx = -ez;
    let nz = ex;
    if (nx * (emx - midX) + nz * (emz - midZ) < 0) {
      nx = -nx;
      nz = -nz;
    }
    colFace.pushQuad(l0, l1, t1, t0, [nx, 0, nz]);
  }

  // 折面棱脊装饰古铜肋条（凸显 13-wuxing-gongmao-grid.png 标志性折纸雕塑感）
  if (addRibs && colRib) {
    colRib.pushTube(pA, pB, 0.11, 6);
    colRib.pushTube(pB, pC, 0.11, 6);
    colRib.pushTube(pC, pA, 0.11, 6);
  }
}

function createWuxingCommercialTowerGroup(mapCtx, materialLib, geometryData) {
  const group = new THREE.Group();
  group.name = 'WuxingCommercialTower';
  const buckets = createMaterialBuckets();

  const found = findWuxingTowerBuilding(geometryData);
  const fallbackRing = ensureCCW([
    [-383.2, -196.7],
    [-375.3, -215.7],
    [-372.3, -217.3],
    [-369.2, -216.5],
    [-367.6, -220.5],
    [-353.2, -216.4],
    [-361.6, -189.0],
  ]);

  const rawRing = found ? found.ring : fallbackRing;
  const podiumRing = ensureRingClearOfRoads(rawRing, 0.45);
  const obb = ringOBB(podiumRing);
  const elev = sampleRingElevationRange(podiumRing, mapCtx);

  const foundationBottomY = elev.minY - 1.65;
  const baseY = elev.maxY + 0.08;
  const totalHeight = 64.0;
  const podiumH = 15.2;
  const arcadeH = 4.6;
  const podiumTopY = baseY + podiumH;
  const towerTopY = baseY + totalHeight;

  const colPlinth = buckets.get('cbdPlazaWarm');
  const colStone = buckets.get('cbdWuxingOchre');
  const colCream = buckets.get('cbdBubugaoCream');
  const colSilver = buckets.get('cbdBubugaoSilver');
  const colChampagne = buckets.get('cbdBubugaoAccent');
  const colBronzeGlass = buckets.get('fqBronzeGlass');
  const colBronzeFrame = buckets.get('fqBronzeFrame');
  const colGlass = buckets.get('cbdDiwangGlass');
  const colCrystal = buckets.get('cbdBubugaoCrystalGlass');
  const colCanopyGlass = buckets.get('glass');
  const colRefuge = buckets.get('cbdDiwangRefuge');
  const colTrim = buckets.get('cbdDiwangTrim');
  const colRoof = buckets.get('cbdQilouRoof');
  const colMetal = buckets.get('fqMetalDark');
  const colScreen = buckets.get('cbdScreenDark');
  const colRed = buckets.get('cbdSignRed');
  const colGold = buckets.get('cbdSignGold');

  // 1) 深埋实心花岗岩裙房基座（至 minY - 1.65m）
  colPlinth.pushExtrudedPolygon(podiumRing, foundationBottomY, baseY);

  // 2) 3 层现代弧角玻璃影城商业裙房（含 4.6m 底层实心可穿行骑楼柱廊 + 2~3 层深蓝晶体玻璃商业立面）
  const innerPodium =
    insetPolygonByEdgeDistances(podiumRing, new Array(podiumRing.length).fill(1.95)) ||
    podiumRing.map(([x, z]) => [obb.cx + (x - obb.cx) * 0.84, obb.cz + (z - obb.cz) * 0.84]);

  const podiumCeilBotY = baseY + arcadeH - 0.28;
  colStone.pushExtrudedPolygon(innerPodium, baseY, podiumCeilBotY);
  colCream.pushExtrudedPolygon(podiumRing, podiumCeilBotY, baseY + arcadeH);
  colStone.pushExtrudedPolygon(podiumRing, baseY + arcadeH, podiumTopY);

  for (let i = 0; i < podiumRing.length; i++) {
    const a = podiumRing[i];
    const b = podiumRing[(i + 1) % podiumRing.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 2.2) continue;
    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz;
    const nz = ux;
    const yaw = Math.atan2(-uz, ux);
    const midX = (a[0] + b[0]) * 0.5;
    const midZ = (a[1] + b[1]) * 0.5;

    const spans = Math.max(1, Math.round(len / 4.6));
    for (let k = 0; k <= spans; k++) {
      const uDist = (k / spans) * len;
      const px = a[0] + ux * uDist - nx * 0.36;
      const pz = a[1] + uz * uDist - nz * 0.36;
      colPlinth.pushBox(px, baseY + 0.45, pz, 0.82, 0.90, 0.82, yaw);
      colCream.pushBox(px, baseY + 2.55, pz, 0.68, 3.30, 0.68, yaw);
      colBronzeFrame.pushBox(
        a[0] + ux * uDist + nx * 0.13,
        baseY + arcadeH + (podiumH - arcadeH) * 0.5,
        a[1] + uz * uDist + nz * 0.13,
        0.48,
        podiumH - arcadeH,
        0.24,
        yaw
      );
    }

    for (const flY of [baseY + arcadeH + 0.40, baseY + arcadeH + 5.20]) {
      colMetal.pushBox(midX + nx * 0.08, flY + 1.95, midZ + nz * 0.08, len - 0.45, 3.75, 0.14, yaw);
      colCrystal.pushBox(midX + nx * 0.13, flY + 1.95, midZ + nz * 0.13, len - 0.62, 3.55, 0.08, yaw);
    }
    colChampagne.pushBox(midX + nx * 0.28, baseY + arcadeH + 0.14, midZ + nz * 0.28, len + 0.4, 0.40, 0.56, yaw);
    colSilver.pushBox(midX + nx * 0.28, baseY + arcadeH + 4.95, midZ + nz * 0.28, len + 0.4, 0.38, 0.56, yaw);
    colChampagne.pushBox(midX + nx * 0.36, podiumTopY - 0.26, midZ + nz * 0.36, len + 0.65, 0.56, 0.72, yaw);
  }

  // 裙房顶实心露台封盖 + 标志性「香槟金/古铜色多边形折面大屋盖（影城商业裙房）」（1:1 对照 13-wuxing-gongmao-grid.png！）
  colRoof.pushExtrudedPolygon(podiumRing, podiumTopY, podiumTopY + 0.14);

  const towerCx = obb.cx;
  const towerCz = obb.cz;
  const towerW = Math.min(24.0, obb.width * 0.84);
  const towerD = Math.min(18.2, obb.depth * 0.80);
  const towerCut = 2.85;
  const towerYaw = obb.yaw;
  const cosY = Math.cos(towerYaw);
  const sinY = Math.sin(towerYaw);
  const towerPt = (lx, ly, lz) => [
    towerCx + lx * cosY + lz * sinY,
    ly,
    towerCz - lx * sinY + lz * cosY,
  ];
  const pushTowerBox = (col, lx, y0, y1, lz, sx, sz) => {
    const [wx, wy, wz] = towerPt(lx, (y0 + y1) * 0.5, lz);
    col.pushBox(wx, wy, wz, sx, y1 - y0, sz, towerYaw);
  };

  // 沿裙房轮廓构建环绕主塔的实心多边形折纸大屋盖（香槟金 cbdBubugaoAccent 与古铜 fqBronzeGlass 交替受光折面 + fqBronzeFrame 折脊！）
  {
    const baseRoofY = podiumTopY + 0.12;
    const nP = podiumRing.length;
    // 略向外微挑 0.35m（仅在非侵路安全点），形成犀利折面挑檐
    const eavePts = podiumRing.map(([px, pz], idx) => {
      const vx = px - towerCx;
      const vz = pz - towerCz;
      const vl = Math.hypot(vx, vz) || 1;
      const candX = px + (vx / vl) * 0.36;
      const candZ = pz + (vz / vl) * 0.36;
      const safe = !isInWuxingAnyRoad(candX, candZ, 0.35);
      const ex = safe ? candX : px;
      const ez = safe ? candZ : pz;
      // 折檐高低起伏（+0.65m .. +1.55m），赋予强烈雕塑折纸棱角
      const eaveH = 0.72 + ((idx * 3) % 3) * 0.38;
      return [ex, baseRoofY + eaveH, ez];
    });
    // 内圈高折脊环（紧抱塔楼底座，高出裙房顶 +3.2m .. +4.8m，呈多边形折面斜坡汇向塔身！）
    const ridgePts = podiumRing.map(([px, pz], idx) => {
      const rx = towerCx + (px - towerCx) * 0.56;
      const rz = towerCz + (pz - towerCz) * 0.56;
      const ridgeH = idx % 2 === 0 ? 4.65 : 3.35;
      return [rx, baseRoofY + ridgeH, rz];
    });

    for (let i = 0; i < nP; i++) {
      const j = (i + 1) % nP;
      const e0 = eavePts[i];
      const e1 = eavePts[j];
      const r0 = ridgePts[i];
      const r1 = ridgePts[j];
      // 每段裙房边界拆分为 2 块反折三角折面（交替香槟金/暖古铜，立体折纸肌理清晰震撼！）
      const colA = i % 2 === 0 ? colChampagne : colBronzeGlass;
      const colB = i % 2 === 0 ? colBronzeGlass : colChampagne;
      pushFoldedOrigamiWedge(colA, colBronzeFrame, e0, e1, r0, baseRoofY, true);
      pushFoldedOrigamiWedge(colB, colBronzeFrame, e1, r1, r0, baseRoofY, true);
      // 折面内部精致金色折缝压条
      const midE = [(e0[0] + e1[0]) * 0.5, (e0[1] + e1[1]) * 0.5 + 0.05, (e0[2] + e1[2]) * 0.5];
      const midR = [(r0[0] + r1[0]) * 0.5, (r0[1] + r1[1]) * 0.5 + 0.05, (r0[2] + r1[2]) * 0.5];
      colGold.pushTube(midE, midR, 0.055, 6);
    }

    // 西北侧（面向五星步行街/美食街一侧）再叠加一座标志性斜切钻石影城屋冠折面（13 图右下金顶影城特写！）
    const cinemaPeak = towerPt(-towerW * 0.34, baseRoofY + 5.65, -towerD * 0.44);
    const cE1 = towerPt(-towerW * 0.56, baseRoofY + 1.45, -towerD * 0.58);
    const cE2 = towerPt(-towerW * 0.08, baseRoofY + 1.25, -towerD * 0.62);
    const cE3 = towerPt(-towerW * 0.58, baseRoofY + 1.15, -towerD * 0.14);
    if (
      !isInWuxingAnyRoad(cE1[0], cE1[2], 0.35) &&
      !isInWuxingAnyRoad(cE2[0], cE2[2], 0.35) &&
      !isInWuxingAnyRoad(cE3[0], cE3[2], 0.35)
    ) {
      pushFoldedOrigamiWedge(colChampagne, colBronzeFrame, cE1, cE2, cinemaPeak, baseRoofY, true);
      pushFoldedOrigamiWedge(colBronzeGlass, colBronzeFrame, cE3, cE1, cinemaPeak, baseRoofY, true);
      pushFoldedOrigamiWedge(colGold, colBronzeFrame, cE2, cE3, cinemaPeak, baseRoofY, true);
    }
  }

  // 3) 弧角玻璃主入口雨棚 + 五星百货/工贸大厦立体红金主招牌与现代 LED 屏幕框
  let entryEdgeIdx = 0;
  let bestEntryD = Infinity;
  for (let i = 0; i < podiumRing.length; i++) {
    const a = podiumRing[i];
    const b = podiumRing[(i + 1) % podiumRing.length];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 8.0) continue;
    const mx = (a[0] + b[0]) * 0.5;
    const mz = (a[1] + b[1]) * 0.5;
    const d = Math.hypot(mx - -382, mz - -212);
    if (d < bestEntryD) {
      bestEntryD = d;
      entryEdgeIdx = i;
    }
  }
  {
    const a = podiumRing[entryEdgeIdx];
    const b = podiumRing[(entryEdgeIdx + 1) % podiumRing.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz;
    const nz = ux;
    const yaw = Math.atan2(-uz, ux);
    const mx = (a[0] + b[0]) * 0.5;
    const mz = (a[1] + b[1]) * 0.5;

    const canopyOut = 3.2;
    const canopyW = Math.min(12.0, len * 0.64);
    const canopyY = baseY + arcadeH + 0.12;
    const cxCan = mx + nx * (canopyOut * 0.5);
    const czCan = mz + nz * (canopyOut * 0.5);

    if (!isInCbdProtectedRoad(mx + nx * canopyOut, mz + nz * canopyOut, 0.5, WUXING_ROAD_IDS)) {
      pushChamferedBlock(colChampagne, cxCan, czCan, canopyW, canopyOut, 1.15, canopyY - 0.16, canopyY + 0.16, yaw);
      pushChamferedBlock(
        colCanopyGlass,
        cxCan,
        czCan,
        canopyW - 0.85,
        canopyOut - 0.72,
        0.82,
        canopyY + 0.14,
        canopyY + 0.24,
        yaw
      );
      for (const sOff of [-0.38, -0.14, 0.14, 0.38]) {
        const uOff = sOff * canopyW;
        colMetal.pushTube(
          [mx + ux * uOff + nx * 0.16, canopyY + 2.75, mz + uz * uOff + nz * 0.16],
          [mx + ux * uOff + nx * (canopyOut - 0.45), canopyY + 0.12, mz + uz * uOff + nz * (canopyOut - 0.45)],
          0.048,
          6
        );
      }
      colMetal.pushBox(mx + nx * 0.24, baseY + arcadeH + 5.2, mz + nz * 0.24, canopyW * 0.66, 4.4, 0.24, yaw);
      colScreen.pushBox(mx + nx * 0.35, baseY + arcadeH + 5.2, mz + nz * 0.35, canopyW * 0.61, 3.95, 0.08, yaw);

      colRed.pushBox(mx + nx * 0.36, podiumTopY - 1.38, mz + nz * 0.36, canopyW * 0.80, 1.54, 0.38, yaw);
      colGold.pushBox(mx + nx * 0.56, podiumTopY - 1.38, mz + nz * 0.56, canopyW * 0.74, 1.20, 0.12, yaw);
      pushStar3D(colRed, mx + nx * 0.64, podiumTopY - 1.38, mz + nz * 0.64, 0.44, 0.18, 0.10, yaw);
    }
  }

  // 4) 上部标志性「菱形/三角形折面网格玻璃幕墙旗舰塔楼」（H = 15.2 .. 57.2m，1:1 复刻 13-wuxing-gongmao-grid.png！）
  const midRefugeY0 = baseY + 35.4;
  const midRefugeY1 = baseY + 37.8;
  const mainShaftTopY = baseY + 57.2;

  // 下段深蓝晶体玻璃主核 + 中段避难层收腰 + 上段冷蓝低辐射玻璃收分主核
  pushChamferedBlock(colCrystal, towerCx, towerCz, towerW, towerD, towerCut, podiumTopY + 0.14, midRefugeY0, towerYaw);
  pushChamferedBlock(
    colRefuge,
    towerCx,
    towerCz,
    towerW - 0.45,
    towerD - 0.45,
    towerCut - 0.15,
    midRefugeY0,
    midRefugeY1,
    towerYaw
  );
  pushChamferedBlock(
    colBronzeFrame,
    towerCx,
    towerCz,
    towerW + 0.38,
    towerD + 0.38,
    towerCut + 0.08,
    midRefugeY0 - 0.22,
    midRefugeY0 + 0.12,
    towerYaw
  );
  pushChamferedBlock(
    colBronzeFrame,
    towerCx,
    towerCz,
    towerW + 0.38,
    towerD + 0.38,
    towerCut + 0.08,
    midRefugeY1 - 0.12,
    midRefugeY1 + 0.22,
    towerYaw
  );

  const upperW = towerW - 0.55;
  const upperD = towerD - 0.55;
  const upperCut = towerCut - 0.15;
  pushChamferedBlock(colGlass, towerCx, towerCz, upperW, upperD, upperCut, midRefugeY1, mainShaftTopY, towerYaw);

  // 全高 3D 菱形/三角形斜交折面网格外骨（Diagrid Exoskeleton）：覆盖四正立面与四斜切角，纯 3D 实心方柱！
  const buildDiagridFace = (yBot, yTop, wCur, dCur, cutCur) => {
    const tiers = Math.max(2, Math.round((yTop - yBot) / 5.2));
    const tierH = (yTop - yBot) / tiers;
    const hx = wCur * 0.5;
    const hz = dCur * 0.5;
    const out = 0.20;

    // 8 边形面定义：[pStart(lx, lz), pEnd(lx, lz), nx, nz, colCount, isChamfer]
    const faces = [
      { a: [-hx + cutCur, hz], b: [hx - cutCur, hz], nx: 0, nz: 1, cols: 4, chamfer: false },
      { a: [hx - cutCur, -hz], b: [-hx + cutCur, -hz], nx: 0, nz: -1, cols: 4, chamfer: false },
      { a: [hx, hz - cutCur], b: [hx, -hz + cutCur], nx: 1, nz: 0, cols: 3, chamfer: false },
      { a: [-hx, -hz + cutCur], b: [-hx, hz - cutCur], nx: -1, nz: 0, cols: 3, chamfer: false },
      // 4 个标志性斜切角面（古铜斜交网格加强）
      { a: [hx - cutCur, hz], b: [hx, hz - cutCur], nx: 0.707, nz: 0.707, cols: 1, chamfer: true },
      { a: [hx, -hz + cutCur], b: [hx - cutCur, -hz], nx: 0.707, nz: -0.707, cols: 1, chamfer: true },
      { a: [-hx + cutCur, -hz], b: [-hx, -hz + cutCur], nx: -0.707, nz: -0.707, cols: 1, chamfer: true },
      { a: [-hx, hz - cutCur], b: [-hx + cutCur, hz], nx: -0.707, nz: 0.707, cols: 1, chamfer: true },
    ];

    for (let t = 0; t < tiers; t++) {
      const y0 = yBot + t * tierH;
      const y1 = y0 + tierH;
      const yMid = (y0 + y1) * 0.5;

      // 节点层横向三角网格弦杆（银白环箍）
      pushChamferedBlock(colSilver, towerCx, towerCz, wCur + 0.30, dCur + 0.30, cutCur + 0.06, y0 - 0.11, y0 + 0.11, towerYaw);

      for (let fIdx = 0; fIdx < faces.length; fIdx++) {
        const f = faces[fIdx];
        const ribCol = f.chamfer ? colChampagne : colSilver;
        const strutW = f.chamfer ? 0.24 : 0.20;
        const strutD = f.chamfer ? 0.30 : 0.26;
        const ox = f.nx * out;
        const oz = f.nz * out;

        for (let c = 0; c < f.cols; c++) {
          const u0 = c / f.cols;
          const u1 = (c + 1) / f.cols;
          const um = (u0 + u1) * 0.5;

          const lerpXZ = (u) => [
            f.a[0] + (f.b[0] - f.a[0]) * u + ox,
            f.a[1] + (f.b[1] - f.a[1]) * u + oz,
          ];
          const [x0, z0] = lerpXZ(u0);
          const [x1, z1] = lerpXZ(u1);
          const [xm, zm] = lerpXZ(um);

          // 菱形/三角形斜交主肋（下中 -> 左上/右上，左上/右上 -> 上中，形成密实 ◇ / △ 折面肌理！）
          const pBotL = towerPt(x0, y0, z0);
          const pBotR = towerPt(x1, y0, z1);
          const pTopL = towerPt(x0, y1, z0);
          const pTopR = towerPt(x1, y1, z1);
          const pMidC = towerPt(xm, yMid, zm);

          ribCol.pushStrut(pBotL, pTopR, strutW, strutD);
          ribCol.pushStrut(pBotR, pTopL, strutW, strutD);

          // 隔层在斜切角与主面菱形中心压入香槟古铜折面微凸三角翼片（复刻 13 图古铜折面钻石闪光！）
          if (f.chamfer || (t + c + fIdx) % 3 === 0) {
            const pApex = towerPt(xm + f.nx * 0.22, yMid, zm + f.nz * 0.22);
            const pB = towerPt(xm, y0 + 0.18, zm);
            const pT = towerPt(xm, y1 - 0.18, zm);
            const colFacet = f.chamfer ? colBronzeGlass : colChampagne;
            colFacet.pushStrut(pB, pApex, 0.22, 0.22);
            colFacet.pushStrut(pApex, pT, 0.22, 0.22);
            if (f.chamfer) {
              colGold.pushStrut(pMidC, pApex, 0.26, 0.26);
            }
          }
        }
      }
    }
  };

  buildDiagridFace(podiumTopY + 0.2, midRefugeY0 - 0.2, towerW, towerD, towerCut);
  buildDiagridFace(midRefugeY1 + 0.2, mainShaftTopY - 0.2, upperW, upperD, upperCut);

  // 5) 折面晶体冠顶 + 现代规整屋顶设备/玻璃采光天窗格栅（H = 57.2 .. 64.0m，俯视/仰视双优！）
  const tier1Y0 = mainShaftTopY;
  const tier1Y1 = baseY + 60.8;
  const t1W = upperW - 1.8;
  const t1D = upperD - 1.6;

  // 顶冠香槟金折角挑檐与折面晶体幕墙
  pushChamferedBlock(
    colChampagne,
    towerCx,
    towerCz,
    upperW + 0.62,
    upperD + 0.62,
    upperCut + 0.14,
    tier1Y0 - 0.20,
    tier1Y0 + 0.42,
    towerYaw
  );
  pushChamferedBlock(colCrystal, towerCx, towerCz, t1W, t1D, 2.2, tier1Y0 + 0.40, tier1Y1, towerYaw);
  // 冠顶斜交折面骨架 + 顶缘双道香槟金冠环（精准达 towerTopY = baseY + 64.0m）
  buildDiagridFace(tier1Y0 + 0.42, tier1Y1, t1W, t1D, 2.2);

  // 高挑镂空折冠女儿墙框（tier1Y1 .. towerTopY）
  const crownW = t1W + 0.2;
  const crownD = t1D + 0.2;
  for (let i = 0; i <= 4; i++) {
    const lx = -crownW * 0.42 + (i / 4) * (crownW * 0.84);
    for (const sSide of [-1, 1]) {
      pushTowerBox(colSilver, lx, tier1Y1, towerTopY, sSide * (crownD * 0.5), 0.34, 0.38);
    }
  }
  for (let i = 0; i <= 3; i++) {
    const lz = -crownD * 0.38 + (i / 3) * (crownD * 0.76);
    for (const xSide of [-1, 1]) {
      pushTowerBox(colSilver, xSide * (crownW * 0.5), tier1Y1, towerTopY, lz, 0.38, 0.34);
    }
  }
  // 顶冠环梁与折角香槟金顶檐
  for (const ringY of [towerTopY - 1.10, towerTopY - 0.22]) {
    for (const sSide of [-1, 1]) {
      pushTowerBox(colGold, 0, ringY - 0.18, ringY + 0.18, sSide * (crownD * 0.5), crownW + 0.36, 0.38);
    }
    for (const xSide of [-1, 1]) {
      pushTowerBox(colGold, xSide * (crownW * 0.5), ringY - 0.18, ringY + 0.18, 0, 0.38, crownD + 0.36);
    }
  }

  // 规整现代屋顶机电设备格栅 + 采光天窗中庭（arcgis-03 正射顶视清晰精致！）
  const deckY = tier1Y1 + 0.04;
  pushChamferedBlock(colRoof, towerCx, towerCz, t1W - 0.4, t1D - 0.4, 2.0, tier1Y1 - 0.06, deckY + 0.16, towerYaw);
  // 屋顶一侧：规整玻璃中庭天窗格栅
  pushTowerBox(colGlass, -t1W * 0.18, deckY + 0.16, deckY + 1.35, 0, t1W * 0.42, t1D * 0.52);
  for (let r = -2; r <= 2; r++) {
    pushTowerBox(colSilver, -t1W * 0.18 + r * (t1W * 0.095), deckY + 0.16, deckY + 1.44, 0, 0.16, t1D * 0.55);
  }
  // 屋顶另一侧：规整暖灰机电冷却塔百叶房
  pushTowerBox(colRefuge, t1W * 0.24, deckY + 0.16, deckY + 2.25, 0, t1W * 0.32, t1D * 0.54);
  pushTowerBox(colTrim, t1W * 0.24, deckY + 2.25, deckY + 2.42, 0, t1W * 0.34, t1D * 0.56);
  for (const lzOff of [-t1D * 0.14, t1D * 0.14]) {
    const [fx, fy, fz] = towerPt(t1W * 0.24, deckY + 2.42, lzOff);
    colMetal.pushCylinder(fx, fy, fz, 1.05, 0.95, 0.52, 10);
  }

  buckets.flushToGroup(group, materialLib, 'WuxingCommercialTower', {
    cbdDiwangGlass: { edges: false },
    cbdBubugaoCrystalGlass: { edges: false },
    fqBronzeGlass: { edgeAngle: 24 },
    fqBronzeFrame: { edgeAngle: 28 },
    cbdBubugaoAccent: { edgeAngle: 24 },
    glass: { edges: false, castShadow: false },
    cbdScreenDark: { edges: false },
    cbdDiwangTrim: { edgeAngle: 28 },
    cbdSignGold: { edgeAngle: 28 },
    fqMetalDark: { softEdges: true, edgeAngle: 32 },
  });

  group.userData.towerBuildingIdx = found ? found.idx : -1;
  group.userData.height = totalHeight;
  return { group, towerIdx: found ? found.idx : -1, podiumRing };
}

// ============================================================================
// 4. WuxingPalmBoulevardAndStalls
//    - 沿解放南路 ~28 棵高大标志性大王棕榈树林荫大道（04 图 #2/#7/#8）
//    - 温暖复古球形街灯 + 石木长椅
//    - 五星美食街牌坊下方及邻段 12~16 座街头美食摊车与小雨棚（中央净空 >= 5.0m！）
// ============================================================================

/**
 * 沿三维弧线连续扫掠 100% 实心封闭人字折翼截面，保证棕榈羽叶从树冠中心连续弯拱至叶尖（0 断开、0 悬空碎片）。
 */
function pushSweptPalmFrond(collector, spinePts, azimuth, maxHalfW) {
  const n = spinePts.length;
  if (n < 2) return;
  const ca = Math.cos(azimuth);
  const sa = Math.sin(azimuth);
  // 水平侧向单位向量（垂直于羽叶伸展方向）
  const sx = -sa;
  const sz = ca;

  const rings = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const p = spinePts[i];
    // 局部切线（指向叶尖）
    const pPrev = spinePts[Math.max(0, i - 1)];
    const pNext = spinePts[Math.min(n - 1, i + 1)];
    const tx = pNext[0] - pPrev[0];
    const ty = pNext[1] - pPrev[1];
    const tz = pNext[2] - pPrev[2];
    const tLen = Math.hypot(tx, ty, tz) || 1;
    const tux = tx / tLen;
    const tuy = ty / tLen;
    const tuz = tz / tLen;

    // 局部法向 up = side × tangent（保证沿弧面始终大致朝上）
    let ux = 0 * tuz - sz * tuy;
    let uy = sz * tux - sx * tuz;
    let uz = sx * tuy - 0 * tux;
    const uLen = Math.hypot(ux, uy, uz) || 1;
    ux /= uLen;
    uy /= uLen;
    uz /= uLen;
    if (uy < 0) {
      ux = -ux;
      uy = -uy;
      uz = -uz;
    }

    // 羽叶宽度包络：叶柄稳扎冠心 -> 中段舒展饱满 -> 叶尖优雅收细
    const widthEnv = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const hw = Math.max(0.045, maxHalfW * (0.20 + 0.80 * widthEnv));
    const thick = 0.065 + 0.065 * (1 - t);
    const wingDrop = hw * 0.24;

    const pt = (lat, up) => [
      p[0] + sx * lat + ux * up,
      p[1] + uy * up,
      p[2] + sz * lat + uz * up,
    ];
    // 4 点闭合菱形人字截面（左翼、下脊、右翼、上脊）
    rings.push([
      pt(-hw, -wingDrop),
      pt(0, -thick * 0.55),
      pt(hw, -wingDrop),
      pt(0, thick),
    ]);
  }

  for (let i = 0; i < n - 1; i++) {
    const r0 = rings[i];
    const r1 = rings[i + 1];
    const p0 = spinePts[i];
    const p1 = spinePts[i + 1];
    const mid = [(p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5, (p0[2] + p1[2]) * 0.5];
    for (let k = 0; k < 4; k++) {
      const k2 = (k + 1) % 4;
      const fm = [
        (r0[k][0] + r0[k2][0] + r1[k2][0] + r1[k][0]) * 0.25,
        (r0[k][1] + r0[k2][1] + r1[k2][1] + r1[k][1]) * 0.25,
        (r0[k][2] + r0[k2][2] + r1[k2][2] + r1[k][2]) * 0.25,
      ];
      const hint = [fm[0] - mid[0], fm[1] - mid[1], fm[2] - mid[2]];
      collector.pushQuad(r0[k], r0[k2], r1[k2], r1[k], hint);
    }
  }
  // 封闭叶柄端面与叶尖端面
  const rStart = rings[0];
  const rEnd = rings[n - 1];
  collector.pushQuad(rStart[0], rStart[3], rStart[2], rStart[1], [-ca, 0, -sa]);
  collector.pushQuad(rEnd[0], rEnd[1], rEnd[2], rEnd[3], [ca, -0.4, sa]);
}

/**
 * 构建标志性高大柳州步行街大王棕榈树 3D 原型（基准干高 6.8m，实例缩放至 6.5~8.5m，连续弧弯实心羽叶冠 cbdPalmFrond）。
 */
function buildRoyalPalmPrototypes() {
  const curb = createCollector();
  const trunk = createCollector();
  const frond = createCollector();

  // 1) 深埋八角花岗岩树池座（底部 -0.45m，适配坡地 0 悬空）
  curb.pushCylinder(0, -0.45, 0, 0.78, 0.72, 0.76, 8);
  // 2) 修长略微收分的大王棕榈灰白树干（总干高 6.0m + 翠绿叶鞘颈 1.10m = 7.05m 冠底）
  trunk.pushCylinder(0, 0.24, 0, 0.32, 0.25, 1.35, 8);
  trunk.pushCylinder(0, 1.55, 0, 0.25, 0.21, 1.85, 8);
  trunk.pushCylinder(0, 3.35, 0, 0.21, 0.18, 1.85, 8);
  trunk.pushCylinder(0, 5.15, 0, 0.18, 0.16, 0.95, 8);
  // 标志性翠绿光滑叶鞘颈（Crownshaft）+ 树冠中心芽苞
  const crownY = 7.02;
  frond.pushCylinder(0, 5.98, 0, 0.19, 0.22, 1.12, 8);
  frond.pushCylinder(0, crownY, 0, 0.16, 0.04, 1.35, 6);

  // 3) 12 片两层交错连续扫掠的 3D 实心弧形羽状棕榈大叶片（直接从冠心 r=0.06m 连续弯拱垂展，0 断开悬空！）
  const addContinuousFrond = (azimuth, reach, rise, droop, maxHalfW) => {
    const ca = Math.cos(azimuth);
    const sa = Math.sin(azimuth);
    const segs = 5;
    const spine = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const dist = 0.06 + t * reach;
      const yOff = Math.sin(t * Math.PI * 0.82) * rise - t * t * droop;
      spine.push([ca * dist, crownY + 0.06 + yOff, sa * dist]);
    }
    pushSweptPalmFrond(frond, spine, azimuth, maxHalfW);
  };

  // 下层 7 片舒展大羽叶（外展 2.95m，优雅下垂）
  for (let i = 0; i < 7; i++) {
    const az = (i / 7) * Math.PI * 2 + 0.14;
    addContinuousFrond(az, 2.95, 1.05, 1.42, 0.52);
  }
  // 上层 5 片昂扬新羽叶（交错半角，外展 2.15m，向天空挺立）
  for (let i = 0; i < 5; i++) {
    const az = ((i + 0.5) / 5) * Math.PI * 2 + 0.14;
    addContinuousFrond(az, 2.15, 1.65, 0.68, 0.42);
  }

  return {
    curb: curb.toGeometry(),
    trunk: trunk.toGeometry(),
    frond: frond.toGeometry(),
  };
}

function buildRetroGlobeLampPrototypes() {
  const pole = createCollector();
  const gold = createCollector();
  const globe = createCollector();

  // 深埋铸铁基座与锥形灯柱
  pole.pushCylinder(0, -0.35, 0, 0.22, 0.17, 0.78, 8);
  pole.pushCylinder(0, 0.42, 0, 0.13, 0.085, 0.78, 8);
  pole.pushCylinder(0, 1.18, 0, 0.072, 0.050, 2.68, 8);
  gold.pushCylinder(0, 1.16, 0, 0.11, 0.11, 0.09, 8);
  gold.pushCylinder(0, 3.82, 0, 0.095, 0.095, 0.10, 8);
  pole.pushCylinder(0, 3.88, 0, 0.05, 0.015, 0.38, 6);

  // 对称双弧铁艺挑臂 + 饱满复古发光圆球灯罩（双锥叠合八角球，0 破面）
  for (const side of [-1, 1]) {
    pole.pushTube([0, 3.48, 0], [side * 0.44, 3.74, 0], 0.032, 6);
    pole.pushTube([side * 0.44, 3.74, 0], [side * 0.74, 3.82, 0], 0.028, 6);
    pole.pushTube([0, 3.18, 0], [side * 0.40, 3.60, 0], 0.022, 6);
    gold.pushCylinder(side * 0.74, 3.78, 0, 0.10, 0.14, 0.08, 8);
    // 复古暖光球灯（下半球 + 中带 + 上半球）
    globe.pushCylinder(side * 0.74, 3.84, 0, 0.11, 0.21, 0.14, 8);
    globe.pushCylinder(side * 0.74, 3.98, 0, 0.21, 0.21, 0.12, 8);
    globe.pushCylinder(side * 0.74, 4.10, 0, 0.21, 0.09, 0.14, 8);
  }

  return {
    pole: pole.toGeometry(),
    gold: gold.toGeometry(),
    globe: globe.toGeometry(),
  };
}

function buildBenchPrototypes() {
  const stone = createCollector();
  const wood = createCollector();
  const metal = createCollector();

  for (const side of [-1, 1]) {
    stone.pushBox(side * 0.74, 0.08, 0, 0.18, 0.76, 0.56, 0);
    metal.pushBox(side * 0.84, 0.58, -0.02, 0.06, 0.28, 0.48, 0);
    metal.pushTube([side * 0.72, 0.46, -0.20], [side * 0.72, 0.90, -0.28], 0.028, 6);
  }
  for (const zOff of [-0.14, 0.02, 0.18]) {
    wood.pushBox(0, 0.49, zOff, 1.82, 0.065, 0.13, 0);
  }
  for (const [yOff, zOff] of [
    [0.68, -0.24],
    [0.84, -0.27],
  ]) {
    wood.pushBox(0, yOff, zOff, 1.82, 0.11, 0.055, 0);
  }

  return {
    stone: stone.toGeometry(),
    wood: wood.toGeometry(),
    metal: metal.toGeometry(),
  };
}

/**
 * 对照 arcgis-03-wuxing-street.jpg 在开阔步行广场口袋节点铺设暖石/浅石几何广场拼花铺装（严格避让全部 Stage-1 道路与建筑，深埋石沿 -0.45m 杜绝 Z-fighting）。
 */
function buildWuxingPlazaPavingPads(buckets, mapCtx, allCollisionRings) {
  const colWarm = buckets.get('cbdPlazaWarm');
  const colLight = buckets.get('cbdPlazaLight');
  const colOchre = buckets.get('cbdWuxingOchre');

  const rectPads = [
    // 西北抵达广场口袋（五一路南侧与 b#7212 之间）
    { cx: -388.0, cz: -306.0, w: 9.6, d: 6.4, yaw: 0.08 },
    // 中央步行内院口袋（解放南路西侧 b#7212 与 b#7064 之间开阔庭院）
    { cx: -382.0, cz: -278.0, w: 10.4, d: 7.6, yaw: 0.22 },
    // 解放南路中南段补强：美食街西口对面广场地砖（消解 wuxing-2.webp 中段光秃空地）
    { cx: -447.0, cz: 1.5, w: 22.0, d: 20.0, yaw: 0.14 },
    // 解放南路中段西侧商业前场大广场（z ≈ 86..134，红星城雕与五星商厦北西侧核心步行区）
    { cx: -431.0, cz: 111.0, w: 28.0, d: 34.0, yaw: 0.21 },
    // 解放南路中段沿街口袋拼花铺装
    { cx: -424.5, cz: -35.0, w: 6.5, d: 18.0, yaw: 0.04 },
    { cx: -415.0, cz: 34.0, w: 7.2, d: 14.0, yaw: 0.22 },
    { cx: -424.0, cz: 70.0, w: 8.4, d: 12.0, yaw: 0.22 },
  ];

  for (const pad of rectPads) {
    const ca = Math.cos(pad.yaw);
    const sa = Math.sin(pad.yaw);
    const hw = pad.w * 0.5;
    const hd = pad.d * 0.5;
    const corners = [
      [pad.cx - hw * ca - hd * sa, pad.cz + hw * sa - hd * ca],
      [pad.cx + hw * ca - hd * sa, pad.cz - hw * sa - hd * ca],
      [pad.cx + hw * ca + hd * sa, pad.cz - hw * sa + hd * ca],
      [pad.cx - hw * ca + hd * sa, pad.cz + hw * sa + hd * ca],
    ];
    const checkPts = [
      [pad.cx, pad.cz],
      ...corners,
      [(corners[0][0] + corners[1][0]) * 0.5, (corners[0][1] + corners[1][1]) * 0.5],
      [(corners[1][0] + corners[2][0]) * 0.5, (corners[1][1] + corners[2][1]) * 0.5],
      [(corners[2][0] + corners[3][0]) * 0.5, (corners[2][1] + corners[3][1]) * 0.5],
      [(corners[3][0] + corners[0][0]) * 0.5, (corners[3][1] + corners[0][1]) * 0.5],
    ];
    let safe = true;
    for (const [px, pz] of checkPts) {
      const starDist = Math.hypot(px - RED_STAR_MONUMENT_POS[0], pz - RED_STAR_MONUMENT_POS[1]);
      if (
        starDist < 8.5 ||
        isInWuxingAnyRoad(px, pz, 0.55) ||
        !isPointClearOfRings(px, pz, allCollisionRings, 0.9)
      ) {
        safe = false;
        break;
      }
    }
    if (!safe) continue;

    const elev = sampleRingElevationRange(corners, mapCtx);
    const botY = elev.minY - 0.50;
    const topY = elev.maxY + 0.09;
    colWarm.pushExtrudedPolygon(ensureCCW(corners), botY, topY);
    // 顶部浅石双框几何拼花（微抬 +0.025m 防 Z-fighting）
    colLight.pushBox(pad.cx, topY + 0.015, pad.cz, pad.w - 1.1, 0.03, pad.d - 1.1, pad.yaw);
    colOchre.pushBox(pad.cx, topY + 0.032, pad.cz, pad.w * 0.42, 0.025, pad.d * 0.42, pad.yaw);
  }

  // 解放南路中南段临街低层商业骑楼与岭南景墙（严格避开所有道路、红星城雕与已有建筑轮廓）
  const qilouSpecs = [
    // 美食街西口对面（z ≈ 1.5）：2 层岭南商业骑楼小馆，面朝东侧解放南路
    { cx: -449.5, cz: 1.5, w: 10.5, d: 14.5, h: 7.4, yaw: 0.14, kind: 'qilou' },
    // 中南段西侧空地北段（z ≈ 108）：2 层岭南风情商业骑楼连廊，面朝东侧步行广场
    { cx: -437.5, cz: 109.5, w: 11.2, d: 22.0, h: 7.8, yaw: 0.21, kind: 'qilou' },
    // 中南段广场南侧景墙花坛连廊（z ≈ 128）：低层岭南景墙与遮阴廊架，呼应红星城雕北西广场
    { cx: -427.5, cz: 129.0, w: 13.5, d: 4.2, h: 4.2, yaw: 0.21, kind: 'wall' },
  ];
  const colPlaster = buckets.get('cbdQilouPlaster');
  const colRoof = buckets.get('ybFactoryRed');
  const colGlass = buckets.get('fqBronzeGlass');
  const colDark = buckets.get('fqMetalDark');
  const colSignRed = buckets.get('cbdSignRed');
  const colSignGold = buckets.get('cbdSignGold');

  for (const spec of qilouSpecs) {
    const ca = Math.cos(spec.yaw);
    const sa = Math.sin(spec.yaw);
    const hw = spec.w * 0.5;
    const hd = spec.d * 0.5;
    const toW = (lx, lz) => [spec.cx + lx * ca - lz * sa, spec.cz + lx * sa + lz * ca];
    const corners = [toW(-hw, -hd), toW(hw, -hd), toW(hw, hd), toW(-hw, hd)];
    const checkPts = [
      [spec.cx, spec.cz],
      ...corners,
      toW(0, -hd), toW(0, hd), toW(-hw, 0), toW(hw, 0),
    ];
    let safe = true;
    for (const [px, pz] of checkPts) {
      const starDist = Math.hypot(px - RED_STAR_MONUMENT_POS[0], pz - RED_STAR_MONUMENT_POS[1]);
      if (
        starDist < 10.0 ||
        isInWuxingAnyRoad(px, pz, 1.2) ||
        !isPointClearOfRings(px, pz, allCollisionRings, 1.6)
      ) {
        safe = false;
        break;
      }
    }
    if (!safe) continue;

    const elev = sampleRingElevationRange(corners, mapCtx);
    const gY = elev.maxY + 0.08;
    const locBox = (col, lx, ly, lz, bw, bh, bd) => {
      const [wx, wz] = toW(lx, lz);
      col.pushBox(wx, gY + ly, wz, bw, bh, bd, spec.yaw);
    };

    if (spec.kind === 'qilou') {
      // 基座铺装 + 底层内退柱廊 + 二层悬挑骑楼 + 陶红双坡瓦顶 + 暖光橱窗与红色招牌带
      locBox(colWarm, 0, -0.18, 0, spec.w + 0.8, 0.56, spec.d + 0.8);
      // 底层后退核心体（东侧 +lx 留出 2.1m 骑楼柱廊）
      locBox(colPlaster, -1.05, 1.85, 0, spec.w - 2.1, 3.7, spec.d - 0.2);
      // 二层主体（全宽悬挑盖过骑楼廊）
      locBox(colOchre, 0, 3.7 + (spec.h - 3.7) * 0.5, 0, spec.w, spec.h - 3.7, spec.d);
      locBox(colLight, 0, 3.68, 0, spec.w + 0.28, 0.26, spec.d + 0.28);
      locBox(colLight, 0, spec.h + 0.12, 0, spec.w + 0.36, 0.26, spec.d + 0.36);
      // 东立面骑楼方柱列与红底金边商铺招牌条
      const bays = Math.max(2, Math.round(spec.d / 4.5));
      for (let b = 0; b <= bays; b++) {
        const lz = -hd + 0.35 + ((spec.d - 0.7) * b) / bays;
        locBox(colPlaster, hw - 0.32, 1.85, lz, 0.52, 3.7, 0.52);
        locBox(colLight, hw - 0.32, 0.32, lz, 0.62, 0.64, 0.62);
        if (b < bays) {
          const midZ = lz + (spec.d - 0.7) / (2 * bays);
          const bayW = (spec.d - 0.7) / bays - 0.65;
          // 底层橱窗玻璃 + 招牌带 + 二楼窗洞
          locBox(colGlass, hw - 2.08, 1.65, midZ, 0.16, 2.7, bayW);
          locBox(colSignRed, hw - 0.04, 3.22, midZ, 0.22, 0.72, bayW + 0.2);
          locBox(colSignGold, hw + 0.08, 3.22, midZ, 0.08, 0.36, bayW * 0.6);
          locBox(colGlass, hw + 0.04, 5.55, midZ, 0.16, 1.75, bayW * 0.72);
          locBox(colDark, hw + 0.12, 5.55, midZ, 0.08, 1.75, 0.08);
          locBox(colLight, hw + 0.18, 6.52, midZ, 0.34, 0.12, bayW * 0.80);
        }
      }
      // 陶红双坡瓦屋顶 + 白色岭南脊梁
      const ridgeH = 1.65;
      for (const side of [-1, 1]) {
        const [ex0, ez0] = toW(side * (hw + 0.42), -hd - 0.35);
        const [ex1, ez1] = toW(side * (hw + 0.42), hd + 0.35);
        const [rx0, rz0] = toW(0, -hd - 0.35);
        const [rx1, rz1] = toW(0, hd + 0.35);
        const p0 = [ex0, gY + spec.h + 0.18, ez0];
        const p1 = [ex1, gY + spec.h + 0.18, ez1];
        const p2 = [rx1, gY + spec.h + ridgeH, rz1];
        const p3 = [rx0, gY + spec.h + ridgeH, rz0];
        if (side > 0) colRoof.pushQuad(p0, p1, p2, p3, [0, 1, 0]);
        else colRoof.pushQuad(p1, p0, p3, p2, [0, 1, 0]);
      }
      locBox(colLight, 0, spec.h + ridgeH + 0.08, 0, 0.34, 0.22, spec.d + 0.72);
    } else {
      // 岭南骑楼商业景墙与花坛长廊（含弧形镂空窗与红瓦帽顶）
      locBox(colWarm, 0, 0.25, 0, spec.w, 0.65, spec.d);
      locBox(colPlaster, 0, 2.05, 0, spec.w - 0.6, 3.3, 0.55);
      locBox(colRoof, 0, 3.92, 0, spec.w + 0.35, 0.36, 1.45);
      locBox(colSignRed, 0, 2.55, 0.32, spec.w * 0.46, 0.92, 0.14);
      locBox(colSignGold, 0, 2.55, 0.42, spec.w * 0.36, 0.42, 0.08);
      for (const lx of [-spec.w * 0.38, 0, spec.w * 0.38]) {
        locBox(colOchre, lx, 2.05, 0, 0.68, 3.6, 0.85);
      }
    }
    // 将新补强建筑外廓加入碰撞环，防止后续路灯/树池穿入
    allCollisionRings.push(corners);
  }

  // 解放南路东侧北口圆形开阔口袋广场（实测距路缘 5.91m）
  const eastPocket = [-350.0, -302.0];
  if (
    !isInWuxingAnyRoad(eastPocket[0], eastPocket[1], 4.2) &&
    isPointClearOfRings(eastPocket[0], eastPocket[1], allCollisionRings, 4.0)
  ) {
    const samplePts = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      samplePts.push([eastPocket[0] + Math.cos(a) * 3.8, eastPocket[1] + Math.sin(a) * 3.8]);
    }
    const elev = sampleRingElevationRange(samplePts, mapCtx);
    const botY = elev.minY - 0.50;
    const topY = elev.maxY + 0.09;
    colWarm.pushCylinder(eastPocket[0], botY, eastPocket[1], 3.85, 3.80, topY - botY, 16);
    colLight.pushCylinder(eastPocket[0], topY, eastPocket[1], 3.10, 3.10, 0.03, 16);
    colOchre.pushCylinder(eastPocket[0], topY + 0.03, eastPocket[1], 1.45, 1.45, 0.025, 12);
  }
}

function isPointClearOfRings(px, pz, rings, minClear) {
  for (let i = 0; i < rings.length; i++) {
    const ring = rings[i];
    if (!ring || ring.length < 3) continue;
    const closed = [...ring, ring[0]];
    if (distToPolyline2D(px, pz, closed) < minClear) return false;
    let inside = false;
    for (let k = 0, j = ring.length - 1; k < ring.length; j = k++) {
      const xi = ring[k][0];
      const zi = ring[k][1];
      const xj = ring[j][0];
      const zj = ring[j][1];
      if (zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) {
        inside = !inside;
      }
    }
    if (inside) return false;
  }
  return true;
}

function createWuxingPalmBoulevardAndStallsGroup(
  mapCtx,
  materialLib,
  allCollisionRings,
  reservedClearPts,
  geometryData
) {
  const group = new THREE.Group();
  group.name = 'WuxingPalmBoulevardAndStalls';

  const palmMats = [];
  const broadleafMats = [];
  const stallMats = [];
  const lampMats = [];
  const benchMats = [];
  const occupied = [...reservedClearPts];

  const isSafeSpot = (x, z, roadExtra = 0.45, bldClear = 1.45, propClear = 2.2, isPalm = false) => {
    if (x < -515 || x > -285 || z < -317 || z > 350) return false;
    if (isInWuxingAnyRoad(x, z, roadExtra)) return false;
    if (!isPointClearOfRings(x, z, allCollisionRings, bldClear)) return false;
    // 给商厦前城雕的圆形基座和视线留出空间。
    const starDist = Math.hypot(x - RED_STAR_MONUMENT_POS[0], z - RED_STAR_MONUMENT_POS[1]);
    if (starDist < (isPalm ? 7.2 : 6.6)) return false;

    for (let i = 0; i < occupied.length; i++) {
      if (Math.hypot(x - occupied[i][0], z - occupied[i][1]) < propClear) return false;
    }
    return true;
  };

  // --------------------------------------------------------------------------
  // A0) 先构建开阔步行口袋广场几何铺装与解放南路中南段低层商业骑楼/景墙（确保其轮廓先写入 allCollisionRings，防止后续路灯/树穿入）
  // --------------------------------------------------------------------------
  const plazaBuckets = createMaterialBuckets();
  buildWuxingPlazaPavingPads(plazaBuckets, mapCtx, allCollisionRings);
  plazaBuckets.flushToGroup(group, materialLib, 'WuxingPlazaPads', {
    cbdPlazaWarm: { edgeAngle: 28, walkable: true, castShadow: false },
    cbdPlazaLight: { edges: false, walkable: true, castShadow: false },
    cbdWuxingOchre: { edges: false, walkable: false, obstacle: true },
    cbdQilouPlaster: { edgeAngle: 28, walkable: false, obstacle: true },
    ybFactoryRed: { edgeAngle: 28, walkable: false, obstacle: false },
    fqBronzeGlass: { edges: false, walkable: false, obstacle: false, castShadow: false },
    fqMetalDark: { edges: false, walkable: false, obstacle: false, castShadow: false },
    cbdSignRed: { edges: false, walkable: false, obstacle: false, castShadow: false },
    cbdSignGold: { edges: false, walkable: false, obstacle: false, castShadow: false },
  });

  // --------------------------------------------------------------------------
  // A) 入口四辆餐车，中央净宽大于 4.8 m，摊后留出店员站位。
  for (const site of FOOD_STALLS) {
    const {x,z}=site;
    stallMats.push({...site, y:sampleCbdGroundY(x,z,mapCtx)+.14});
    occupied.push([x,z]);
  }
  // --------------------------------------------------------------------------
  // B) 沿解放南路步行主轴（含北入口广场与东北支线）密植 ~28 棵高大标志性大王棕榈树（6.5~8.5m，04 图 #2/#7/#8）
  // --------------------------------------------------------------------------
  const palmCorridors = [
    { id: 'jiefang-south-road', sideOffs: [4.55, 5.25, 3.95], step: 8.2, startOffset: 3.5 },
    { id: 'jiefang-south-east-branch', sideOffs: [4.05, 4.65], step: 9.2, startOffset: 4.5 },
    { id: 'jinyu-lane-north', sideOffs: [4.85, 5.45], step: 11.5, startOffset: 8.0 },
  ];

  let palmIdx = 0;
  for (const corr of palmCorridors) {
    const road = CBD_PROTECTED_ROADS.find((r) => r.id === corr.id);
    if (!road) continue;
    const pts = road.points;
    let carry = corr.startOffset;

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const segLen = Math.hypot(dx, dz);
      if (segLen < 1.0) continue;
      const ux = dx / segLen;
      const uz = dz / segLen;
      const rx = -uz;
      const rz = ux;

      let dist = carry;
      while (dist < segLen - 1.5 && palmIdx < 30) {
        const bx = a[0] + ux * dist;
        const bz = a[1] + uz * dist;

        for (const side of [-1, 1]) {
          if (palmIdx >= 30) break;
          for (const sOff of corr.sideOffs) {
            const px = bx + rx * (side * sOff);
            const pz = bz + rz * (side * sOff);
            if (isSafeSpot(px, pz, 0.35, 1.35, 3.8, true)) {
              const gy = sampleCbdGroundY(px, pz, mapCtx, 0.0);
              const sY = 0.94 + ((palmIdx * 37) % 10) * 0.032; // 干高 ~6.5m .. 8.5m
              const sXZ = 0.92 + ((palmIdx * 19) % 7) * 0.03;
              const row = corr.id === 'jiefang-south-road' ? broadleafMats : palmMats;
              row.push({
                x: px,
                y: gy,
                z: pz,
                rotY: ((palmIdx * 1.37) % (Math.PI * 2)),
                scaleX: sXZ,
                scaleY: sY,
                scaleZ: sXZ,
              });
              occupied.push([px, pz]);
              palmIdx++;
              break;
            }
          }
        }
        dist += corr.step;
      }
      carry = Math.max(1.8, dist - segLen);
    }
  }

  // 北入口广场外围（严格避让红五角星北向正视廊与半径 7.2m 净空圈）点缀高大棕榈树
  const plazaPalmCandidates = [
    [-376.5, -290.5],
    [-374.0, -284.5],
    [-351.5, -304.5],
    [-351.0, -296.5],
    [-354.5, -284.0],
    [-371.0, -276.0],
    [-382.0, -278.0],
    [-388.5, -283.0],
    [-364.5, -267.0],
  ];
  for (const [px, pz] of plazaPalmCandidates) {
    if (palmMats.length >= 29) break;
    if (isSafeSpot(px, pz, 0.45, 1.5, 4.2, true)) {
      const gy = sampleCbdGroundY(px, pz, mapCtx, -0.8);
      const sY = 0.96 + ((palmIdx * 29) % 9) * 0.032;
      palmMats.push({
        x: px,
        y: gy,
        z: pz,
        rotY: (palmIdx * 1.13) % (Math.PI * 2),
        scaleX: 1.0,
        scaleY: sY,
        scaleZ: 1.0,
      });
      occupied.push([px, pz]);
      palmIdx++;
    }
  }

  // --------------------------------------------------------------------------
  // C) 沿步行主轴与金鱼巷补齐温暖复古球形街灯与石木长椅
  // --------------------------------------------------------------------------
  const flagLamps = [];
  const furnitureCorridors = [
    { id: 'jiefang-south-road', sideOff: 4.45, step: 11.0, startOffset: 7.5 },
    { id: 'jinyu-lane-north', sideOff: 4.95, step: 12.0, startOffset: 6.5 },
    { id: 'jinyu-lane-south', sideOff: 4.95, step: 12.0, startOffset: 6.5 },
  ];

  let fSeq = 0;
  for (const corr of furnitureCorridors) {
    const road = CBD_PROTECTED_ROADS.find((r) => r.id === corr.id);
    if (!road) continue;
    const pts = road.points;
    let carry = corr.startOffset;

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const segLen = Math.hypot(dx, dz);
      if (segLen < 1.0) continue;
      const ux = dx / segLen;
      const uz = dz / segLen;
      const rx = -uz;
      const rz = ux;
      const roadYaw = Math.atan2(-uz, ux);

      let dist = carry;
      while (dist < segLen - 2.0) {
        const bx = a[0] + ux * dist;
        const bz = a[1] + uz * dist;
        for (const side of [-1, 1]) {
          const px = bx + rx * (side * corr.sideOff);
          const pz = bz + rz * (side * corr.sideOff);
          if (isSafeSpot(px, pz, 0.45, 1.35, 2.25)) {
            const gy = sampleCbdGroundY(px, pz, mapCtx, 0.0);
            const faceYaw = side > 0 ? roadYaw : roadYaw + Math.PI;
            occupied.push([px, pz]);
            if ((fSeq + (side > 0 ? 1 : 0)) % 2 === 0) {
              const lamp = { x: px, y: gy, z: pz, rotY: roadYaw + Math.PI * 0.5 };
              lampMats.push(lamp);
            } else {
              benchMats.push({ x: px, y: gy, z: pz, rotY: faceYaw });
            }
          }
        }
        fSeq++;
        dist += corr.step;
      }
      carry = Math.max(2.0, dist - segLen);
    }
  }

  // --------------------------------------------------------------------------
  // C2) 对照 arcgis-03 补齐五一路南缘浓荫林带（Z ≈ -309.5）与中央庭院口袋大榕树 + 广场几何铺装节点
  // --------------------------------------------------------------------------
  const broadleafCandidates = [
    // 五一路南缘连续浓荫林带（X ∈ [-498, -394], Z ≈ -309.5，复刻 arcgis-03 顶部五一路南侧整排深绿乔木！）
    [-496.0, -309.5],
    [-487.5, -309.5],
    [-479.0, -309.5],
    [-470.5, -309.5],
    [-462.0, -309.5],
    [-453.5, -309.5],
    [-445.0, -309.5],
    [-436.5, -309.5],
    [-428.0, -309.5],
    [-419.5, -309.5],
    [-411.0, -309.5],
    [-402.5, -309.5],
    [-394.5, -309.5],
    // 中央步行内院口袋绿荫树团（复刻 arcgis-03 商业体合围的中央绿色树岛）
    [-390.0, -277.0],
    [-385.5, -272.5],
    [-378.5, -273.5],
    [-395.0, -282.5],
    [-404.0, -276.0],
    // 东侧广场外缘点缀大树
    [-345.0, -296.0],
    [-342.0, -307.0],
  ];
  for (let i = 0; i < broadleafCandidates.length; i++) {
    const [tx, tz] = broadleafCandidates[i];
    if (isSafeSpot(tx, tz, 0.55, 1.85, 4.2, true)) {
      const gy = sampleCbdGroundY(tx, tz, mapCtx, -0.9);
      const sc = 0.88 + ((i * 23) % 7) * 0.045;
      broadleafMats.push({
        x: tx,
        y: gy,
        z: tz,
        rotY: (i * 1.61) % (Math.PI * 2),
        scaleX: sc,
        scaleY: sc * 1.04,
        scaleZ: sc,
      });
      occupied.push([tx, tz]);
    }
  }

  // （WuxingPlazaPads 已在步骤 A0 提前装配）

  // --------------------------------------------------------------------------
  // D) 批处理实例化全部棕榈树、阔叶浓荫乔木、街头美食摊车、复古球形街灯与石木长椅
  // --------------------------------------------------------------------------
  // 解放南路南段在底图中是步行道。沿两侧布置棕榈，路口和橱窗前留出视线。
  const southRoad = geometryData?.roads?.find(r => r.name === '解放南路' && r.path.some(p => p[1] > 300));
  for (let i = 1; i < (southRoad?.path.length || 0); i++) {
    const [a,b] = southRoad.path.slice(i-1,i+1);
    const dx=b[0]-a[0], dz=b[1]-a[1], length=Math.hypot(dx,dz);
    // Festival banners appear on paired lamp arms along the shopping street near Zhongshan Road.
    for (let dist=17;dist<length-5;dist+=24) {
      for (const side of [-1,1]) {
        const x=a[0]+(dx*dist-dz*side*6.2)/length;
        const z=a[1]+(dz*dist+dx*side*6.2)/length;
        if (z<62 || z>261 || (z>146 && z<194) || !isSafeSpot(x,z,.45,1.1,2.6)) continue;
        const lamp={x,y:sampleCbdGroundY(x,z,mapCtx),z,rotY:Math.atan2(-dx,dz)};
        flagLamps.push(lamp);
        occupied.push([x,z]);
      }
    }
    for (let dist=10; dist<length-5; dist+=16) {
      for (const side of [-1,1]) {
        const x=a[0]+(dx*dist-dz*side*5.6)/length;
        const z=a[1]+(dz*dist+dx*side*5.6)/length;
        if ((z>146 && z<194) || !isSafeSpot(x,z,.6,2.8,4,true)) continue;
        const trees = z < 186 ? broadleafMats : palmMats;
        trees.push({x,y:sampleCbdGroundY(x,z,mapCtx),z,rotY:dist,scaleX:1,scaleY:1.12,scaleZ:1});
        occupied.push([x,z]);
      }
    }
  }

  // 商厦前场的树池、座椅与球灯错开转角视线，给入口保留连续通行空间。
  for (const [x,z,collection,yaw] of [
    [-384,195,palmMats,.12],[-385,190,lampMats,.19],[-385,186,benchMats,1.38],
    [-412,172,lampMats,.19],[-416,173,benchMats,.19],
  ]) {
    if (!isSafeSpot(x,z,.4,1.2,2.4)) continue;
    collection.push({x,y:sampleCbdGroundY(x,z,mapCtx),z,rotY:yaw});
    occupied.push([x,z]);
  }

  if (palmMats.length > 0) {
    const palmProto = buildRoyalPalmPrototypes();
    createInstancedProps(palmProto.curb, materialLib.get('cbdPlazaWarm'), palmMats, 'WuxingPalmCurb', { group });
    createInstancedProps(palmProto.trunk, materialLib.get('fqStoneWarm'), palmMats, 'WuxingPalmTrunk', { group });
    createInstancedProps(palmProto.frond, materialLib.get('cbdPalmFrond'), palmMats, 'WuxingPalmFrond', { group });
  }

  if (broadleafMats.length > 0) {
    const curb = createCollector();
    curb.pushCylinder(0,-.45,0,.86,.80,.72,8);
    const rings = createInstancedProps(curb.toGeometry(), materialLib.get('cbdPlazaWarm'), broadleafMats, 'WuxingShadeTreeCurb', {group});
    if (rings) rings.userData.obstacle = true;
    const trees = broadleafMats.map(({x,y,z,scaleX,scaleY,scaleZ,rotY},i)=>({
      x,y:y+.15,z,rotY,sx:scaleX,sy:scaleY,sz:scaleZ,
      species:i%5===1?'bauhinia':i%3===0?'camphor':'banyan',
    }));
    mountRealisticTreeGroves(group,trees,{ prefix:'WuxingShade',materialLib,trunkObstacle:true,trunkExtraObstacle:false });
  }

  addMarketCarts(group, materialLib, stallMats, 'WuxingFoodStall');

  if (lampMats.length > 0) {
    const lampProto = buildRetroGlobeLampPrototypes();
    createInstancedProps(lampProto.pole, materialLib.get('fqMetalDark'), lampMats, 'WuxingRetroLampPole', { group });
    createInstancedProps(lampProto.gold, materialLib.get('cbdSignGold'), lampMats, 'WuxingRetroLampTrim', { group });
    createInstancedProps(lampProto.globe, materialLib.get('roadLampHead'), lampMats, 'WuxingRetroLampGlobe', {
      group,
      castShadow: false,
    });
  }

  if (flagLamps.length) {
    const banners=createCollector(),metal=createCollector(),stars=createCollector(),globe=createCollector();
    metal.pushCylinder(0,-.18,0,.13,.065,3.72,8);
    globe.pushCylinder(0,3.54,0,.12,.24,.20,8);
    globe.pushCylinder(0,3.74,0,.24,.13,.22,8);
    for (const side of [-1,1]) {
      metal.pushBox(side*.45,3.34,0,.83,.045,.05);
      banners.pushBox(side*.45,2.88,0,.72,.86,.028);
      for(const [u,v,r] of [[.64,3.14,.094],[.54,3.23,.029],[.48,3.17,.029],[.48,3.09,.029],[.54,3.02,.029]])
        pushStar3D(stars,side*u,v,0,r,r*.382,.035);
    }
    for(const [col,mat,name] of [[banners,'cbdSignRed','WuxingStreetBanners'],[stars,'cbdSignGold','WuxingBannerStars'],
      [metal,'fqMetalDark','WuxingBannerPosts'],[globe,'roadLampHead','WuxingBannerGlobes']])
      createInstancedProps(col.toGeometry(),materialLib.get(mat),flagLamps,name,{group});
  }

  if (benchMats.length > 0) {
    addBenchRow(group, benchMats, 0.523, 1.82, '步行街长椅');
    const benchProto = buildBenchPrototypes();
    createInstancedProps(benchProto.stone, materialLib.get('cbdPlazaWarm'), benchMats, 'WuxingBenchStone', { group });
    createInstancedProps(benchProto.wood, materialLib.get('fqWood'), benchMats, 'WuxingBenchWood', { group });
    createInstancedProps(benchProto.metal, materialLib.get('fqMetalDark'), benchMats, 'WuxingBenchMetal', { group });
  }

  group.userData.counts = {
    palms: palmMats.length,
    shadeTrees: broadleafMats.length,
    stalls: stallMats.length,
    lamps: lampMats.length + flagLamps.length,
    bannerLamps: flagLamps.length,
    benches: benchMats.length,
  };
  return group;
}

// ============================================================================
// 主入口导出函数
// ============================================================================

/**
 * 构建五星商业步行街全区精雕根组（WuxingPedestrianStreetGroup）。
 * @param {object} datums resolveCbdDatums(mapCtx) 返回的共享标高字典
 * @param {object} mapCtx createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @param {object} geometryData public/data/geometry.json 解析对象
 * @returns {THREE.Group}
 */
export function createWuxingPedestrianStreet(datums, mapCtx, materialLib, geometryData) {
  const root = new THREE.Group();
  root.name = 'WuxingPedestrianStreetGroup';

  // 商厦前的红星城雕和中山东路口的美食街牌坊。
  const sculptureAndArchGroup = createWuxingFiveStarSculptureAndArchGroup(mapCtx, materialLib, geometryData);
  root.add(sculptureAndArchGroup);

  // 2) 北段商业塔楼（b#6790）
  const { group: towerGroup, towerIdx, podiumRing } = createWuxingCommercialTowerGroup(
    mapCtx,
    materialLib,
    geometryData
  );

  // 3) 17 栋 4~7 层现代岭南都市商业体与拱廊商厦
  const { group: commercialBlocksGroup, builtBlocks } = createWuxingCommercialBlocksGroup(
    mapCtx,
    materialLib,
    geometryData,
    towerIdx
  );
  root.add(commercialBlocksGroup);
  root.add(towerGroup);
  root.add(createWuxingDepartmentStore(mapCtx, materialLib));

  // 4) 高大棕榈树林荫大道 + 美食街热闹摊车 + 复古球形街灯与长椅（全量避让周边建筑、牌坊柱脚与道路）
  const allCollisionRings = [podiumRing, ...builtBlocks.map((b) => b.outerRing)];
  const mallParcel = getLandmarkExclusionZone(-413,224)?.polygon;
  if (mallParcel) allCollisionRings.push(mallParcel);
  // 同步收集紧邻步行街东侧的 Stage-2 非排斥建筑轮廓，避免棕榈树或摊车穿入东侧邻楼
  const rawBuildings = (geometryData && geometryData.buildings) || [];
  for (let i = 0; i < rawBuildings.length; i++) {
    const r = getBuildingRing(rawBuildings[i]);
    if (!r) continue;
    const [cx, cz] = ringCentroid(r);
    if (cx < -515 || cx > -285 || cz < -335 || cz > 365) continue;
    const zone = getLandmarkExclusionZone(cx, cz, r);
    if (zone && zone.id === 'wuxing-pedestrian') continue;
    allCollisionRings.push(r);
  }

  const reservedClearPts = [RED_STAR_MONUMENT_POS];

  const palmAndStallsGroup = createWuxingPalmBoulevardAndStallsGroup(
    mapCtx,
    materialLib,
    allCollisionRings,
    reservedClearPts,
    geometryData
  );
  root.add(palmAndStallsGroup);
  addWuxingSquare(palmAndStallsGroup, materialLib, geometryData);

  root.userData.stats = {
    commercialBlocks: builtBlocks.length,
    towerIdx,
    boulevardAndStalls: palmAndStallsGroup.userData.counts,
    datumGroundY: datums && Number.isFinite(datums.groundY) ? datums.groundY : -2.2,
  };

  return root;
}

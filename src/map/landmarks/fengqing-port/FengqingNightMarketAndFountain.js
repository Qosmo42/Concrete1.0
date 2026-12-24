import * as THREE from 'three';
import { addBench } from '../../RestSpots.js';
import {
  resolveFengqingDatums,
  sampleLiujiangRoadZ,
  createCollector,
  addMeshWithEdges,
  buildStairFlight,
  buildRailingRun,
  createInstancedProps,
} from './FengqingKit.js';
import {
  createSharedTreePrototypes,
  getBotanicalMaterialPack,
} from '../../urban/UrbanDistrictKit.js';

/**
 * 阶段 4.1「风情港全区精雕」— 东夜市建筑群 & 281.91m 江面音乐喷泉浮台
 * Clean-Slate 模块化实现，导出独立双子组：
 * 1. FengqingEastNightMarket  —— 高台广场、实心挡墙与 3 座落地大踏步、玻璃咖啡亭、
 *                                中轴双花池树阵、6 排实例化帐篷摊位/餐车/桌椅/灯杆、双跨巷主牌坊
 * 2. FengqingMusicalFountain  —— 281.91m × 28.90m 实测 OSM 江心浮台、3 组双同心圆喷环、
 *                                88m 级主喷口基座、全量 InstancedMesh 灯光与喷嘴、半透明艺术水柱弧线
 */

// ---------------------------------------------------------------------------
// 1. 共享几何与辅助工具
// ---------------------------------------------------------------------------

function makeHeightSampler(mapCtx, fallbackY) {
  if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
    return (x, z) => {
      const h = mapCtx.sampleHeight(x, z);
      return Number.isFinite(h) ? h : fallbackY;
    };
  }
  return () => fallbackY;
}

/**
 * 东夜市北缘线（顺应 Stage-1 曙光中路南侧人行道线形，保留 1.1~1.4m 街面净距绝不占道）
 */
function marketNorthEdgeZ(x) {
  if (x <= -348.2) {
    const t = (x - -359.3) / (-348.2 - -359.3);
    return 370.0 + (368.2 - 370.0) * t;
  }
  const t = (x - -348.2) / (-294.0 - -348.2);
  return 368.2 + (363.8 - 368.2) * t;
}

/**
 * 东夜市南缘线（与 FengqingGatehouseAndParking.js 的 eastTerraceNorthZ 0.000m 严丝合缝对接，
 * 零重叠 Z-fighting、零缝隙、零重铺柳江路）
 */
function parkingHalfWidth(x) {
  if (x <= -326.0) {
    const t = Math.max(0, Math.min(1, (x + 344.0) / 18.0));
    return 14.8 + (17.5 - 14.8) * t;
  }
  if (x <= -312.0) return 17.5;
  const t = Math.max(0, Math.min(1, (x + 312.0) / (-291.4 + 312.0)));
  return 17.5 + (12.5 - 17.5) * t;
}

function marketSouthEdgeZ(x) {
  const hallNorth = (qx) => sampleLiujiangRoadZ(qx) - parkingHalfWidth(qx);
  if (x <= -333.8) return 408.4;
  if (x < -327.0) {
    const t = (x - -333.8) / (-327.0 - -333.8);
    return 408.4 + (hallNorth(-327.0) - 408.4) * t;
  }
  return hallNorth(x);
}

/**
 * 生成夜市原型几何体（以局部原点 (0,0,0) 为底面中心，+Z 为正面朝向，供 createInstancedProps 复用）
 */
function buildTentCanopyPrototype() {
  const c = createCollector();
  const w = 3.25;
  const d = 2.95;
  const hw = w * 0.5;
  const hd = d * 0.5;
  const eaveH = 2.20;
  const skirtH = 1.92;
  const peakH = 3.05;

  const eaves = [
    [-hw, eaveH, -hd],
    [hw, eaveH, -hd],
    [hw, eaveH, hd],
    [-hw, eaveH, hd],
  ];
  const skirts = [
    [-hw, skirtH, -hd],
    [hw, skirtH, -hd],
    [hw, skirtH, hd],
    [-hw, skirtH, hd],
  ];
  const peak = [0, peakH, 0];

  // 四坡尖顶外斜面 + 内衬底面（双面实体感，仰视绝不穿帮）
  const slopeNormals = [
    [0, 0.55, -0.84],
    [0.84, 0.55, 0],
    [0, 0.55, 0.84],
    [-0.84, 0.55, 0],
  ];
  const wallNormals = [
    [0, 0, -1],
    [1, 0, 0],
    [0, 0, 1],
    [-1, 0, 0],
  ];

  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const n = slopeNormals[i];
    c.pushTri(eaves[i], eaves[j], peak, n);
    c.pushTri(eaves[j], eaves[i], peak, [-n[0], -n[1], -n[2]]);
    // 四周垂檐裙边（外+内）
    const wn = wallNormals[i];
    c.pushQuad(skirts[i], skirts[j], eaves[j], eaves[i], wn);
    c.pushQuad(skirts[j], skirts[i], eaves[i], eaves[j], [-wn[0], 0, -wn[2]]);
  }
  // 顶部小尖帽盖饰
  c.pushCylinder(0, peakH - 0.04, 0, 0.12, 0.03, 0.14, 6);
  return c.toGeometry();
}

function buildTentFramePrototype() {
  const c = createCollector();
  const hw = 3.25 * 0.5 - 0.06;
  const hd = 2.95 * 0.5 - 0.06;
  const eaveH = 2.20;
  const peakH = 3.05;

  const corners = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ];
  for (const [cx, cz] of corners) {
    // 四角细钢立柱 + 地脚法兰
    c.pushCylinder(cx, 0, cz, 0.036, 0.034, eaveH, 6);
    c.pushBox(cx, 0.025, cz, 0.14, 0.05, 0.14, 0);
    // 顶部斜椽钢骨
    c.pushTube([cx, eaveH - 0.06, cz], [0, peakH - 0.07, 0], 0.024, 5);
  }
  // 檐口横撑钢梁
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    c.pushTube([a[0], eaveH - 0.06, a[1]], [b[0], eaveH - 0.06, b[1]], 0.024, 5);
  }
  // 摊位金属陈列托盘（3 组）
  for (const u of [-0.72, 0, 0.72]) {
    c.pushBox(u, 0.96, 0.44, 0.54, 0.06, 0.42, 0);
  }
  return c.toGeometry();
}

function buildTentCounterLightPrototype() {
  const c = createCollector();
  // 前部主服务台箱体 + 后部备餐操作台
  c.pushBox(0, 0.43, 0.42, 2.80, 0.86, 0.72, 0);
  c.pushBox(0, 0.48, -0.92, 1.56, 0.96, 0.52, 0);
  // 前檐悬挂招牌灯箱面
  c.pushBox(0, 1.66, 1.38, 2.86, 0.36, 0.08, 0);
  return c.toGeometry();
}

function buildTentCounterWoodPrototype() {
  const c = createCollector();
  // 实木吧台台面 + 招牌顶底木饰条
  c.pushBox(0, 0.895, 0.42, 2.94, 0.07, 0.84, 0);
  c.pushBox(0, 0.985, -0.92, 1.66, 0.05, 0.58, 0);
  return c.toGeometry();
}

function buildSnackCartMetalPrototype() {
  const c = createCollector();
  const w = 2.70;
  const d = 1.48;
  // 4 只轮毂（横置圆柱轮轴）
  for (const u of [-0.88, 0.88]) {
    for (const v of [-0.66, 0.66]) {
      c.pushTube([u, 0.22, v - 0.08], [u, 0.22, v + 0.08], 0.21, 8);
    }
  }
  // 底盘横梁与台面围边
  c.pushBox(0, 0.24, 0, w - 0.16, 0.08, d - 0.14, 0);
  c.pushBox(0, 1.21, 0, w + 0.08, 0.06, d + 0.10, 0);
  // 四角雨棚细钢立柱 + 侧面推手
  for (const u of [-w * 0.5 + 0.08, w * 0.5 - 0.08]) {
    for (const v of [-d * 0.5 + 0.08, d * 0.5 - 0.08]) {
      c.pushCylinder(u, 1.22, v, 0.032, 0.032, 1.08, 6);
    }
  }
  c.pushTube([-w * 0.5 - 0.18, 0.95, -0.45], [-w * 0.5 - 0.18, 0.95, 0.45], 0.025, 5);
  c.pushTube([-w * 0.5, 0.95, -0.45], [-w * 0.5 - 0.18, 0.95, -0.45], 0.022, 5);
  c.pushTube([-w * 0.5, 0.95, 0.45], [-w * 0.5 - 0.18, 0.95, 0.45], 0.022, 5);
  return c.toGeometry();
}

function buildSnackCartBodyPrototype() {
  const c = createCollector();
  const w = 2.70;
  const d = 1.48;
  // 车体主箱 + 双坡微翘雨棚顶
  c.pushBox(0, 0.72, 0, w, 0.92, d, 0);
  c.pushBox(0, 2.32, 0, w + 0.22, 0.14, d + 0.28, 0);
  // 前挑遮阳板
  c.pushOrientedBox(0, 2.18, d * 0.5 + 0.24, w + 0.16, 0.06, 0.42, 0.35, 0, 0);
  return c.toGeometry();
}

function buildSnackCartSignPrototype() {
  const c = createCollector();
  const w = 2.70;
  const d = 1.48;
  // 前部上下两道招牌灯箱
  c.pushBox(0, 1.98, d * 0.5 + 0.05, w - 0.16, 0.36, 0.08, 0);
  c.pushBox(0, 0.68, d * 0.5 + 0.04, w * 0.72, 0.44, 0.06, 0);
  return c.toGeometry();
}

function buildDiningWoodPrototype() {
  const c = createCollector();
  // 方桌桌面
  c.pushBox(0, 0.57, 0, 0.90, 0.06, 0.90, 0);
  return c.toGeometry();
}

function buildDiningMetalPrototype() {
  const c = createCollector();
  for (const u of [-0.36, 0.36]) {
    for (const v of [-0.36, 0.36]) {
      c.pushCylinder(u, 0, v, 0.024, 0.024, 0.54, 5);
    }
  }
  c.pushBox(0, 0.22, 0, 0.70, 0.03, 0.03, 0);
  c.pushBox(0, 0.22, 0, 0.03, 0.03, 0.70, 0);
  return c.toGeometry();
}

function buildDiningStoolsPrototype() {
  const c = createCollector();
  for (const [u, v] of [
    [-0.64, 0],
    [0.64, 0],
    [0, -0.64],
    [0, 0.64],
  ]) {
    c.pushBox(u, 0.18, v, 0.30, 0.36, 0.30, 0);
  }
  return c.toGeometry();
}

function buildLampPolePrototype() {
  const c = createCollector();
  // 铸铁底座 + 6.4m 锥形灯杆 + 双侧挑臂
  c.pushCylinder(0, 0, 0, 0.24, 0.18, 0.55, 8);
  c.pushCylinder(0, 0.55, 0, 0.115, 0.072, 5.85, 8);
  c.pushTube([0, 6.22, 0], [-0.72, 6.38, 0], 0.042, 6);
  c.pushTube([0, 6.22, 0], [0.72, 6.38, 0], 0.042, 6);
  c.pushCylinder(0, 6.36, 0, 0.12, 0.04, 0.22, 6);
  return c.toGeometry();
}

function buildLampHeadPrototype() {
  const c = createCollector();
  for (const sx of [-0.72, 0.72]) {
    c.pushCylinder(sx, 6.18, 0, 0.18, 0.24, 0.24, 8);
  }
  return c.toGeometry();
}

function buildTreeTrunkPrototype() {
  const c = createCollector();
  c.pushCylinder(0, 0, 0, 0.16, 0.10, 2.35, 7);
  // 3 根分叉枝干
  c.pushTube([0, 1.95, 0], [0.55, 2.75, 0.35], 0.06, 5);
  c.pushTube([0, 1.95, 0], [-0.52, 2.70, 0.32], 0.06, 5);
  c.pushTube([0, 2.00, 0], [0.05, 2.80, -0.58], 0.06, 5);
  return c.toGeometry();
}

function buildTreeCanopyPrototype() {
  const c = createCollector();
  // 多层折面几何树冠（建筑模型级雕塑感）
  const pushFacetedCrown = (cx, cy, cz, rx, ry, rz) => {
    const ring1 = [];
    const ring2 = [];
    const segs = 7;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const b = a + Math.PI / segs;
      ring1.push([cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]);
      ring2.push([cx + Math.cos(b) * rx * 0.76, cz + Math.sin(b) * rz * 0.76]);
    }
    const baseRing = ring1.map(([x, z]) => [cx + (x - cx) * 0.58, cz + (z - cz) * 0.58]);
    c.pushPrism(baseRing, cy - ry * 0.55, ring1, cy - ry * 0.05, { capTop: false, capBottom: true });
    c.pushPrism(ring1, cy - ry * 0.05, ring2, cy + ry * 0.45, { capTop: false, capBottom: false });
    const tip = [cx, cy + ry * 0.72, cz];
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      c.pushTri(
        [ring2[i][0], cy + ry * 0.45, ring2[i][1]],
        [ring2[j][0], cy + ry * 0.45, ring2[j][1]],
        tip,
        [0, 1, 0]
      );
    }
  };
  pushFacetedCrown(0, 3.25, 0, 1.55, 1.25, 1.55);
  pushFacetedCrown(0.68, 2.95, 0.45, 0.95, 0.80, 0.95);
  pushFacetedCrown(-0.65, 2.88, -0.40, 0.92, 0.78, 0.92);
  return c.toGeometry();
}

function buildHedgeMoundPrototype() {
  const c = createCollector();
  const segs = 8;
  const r0 = [];
  const r1 = [];
  const r2 = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    r0.push([ca * 0.56, sa * 0.70]);
    r1.push([ca * 0.68, sa * 0.84]);
    r2.push([ca * 0.42, sa * 0.52]);
  }
  c.pushPrism(r0, 0, r1, 0.38, { capTop: false, capBottom: true });
  c.pushPrism(r1, 0.38, r2, 0.76, { capTop: true, capBottom: false });
  return c.toGeometry();
}

// ---------------------------------------------------------------------------
// 2. 子组一：FengqingEastNightMarket（东夜市高台 + 落地大踏步 + 咖啡亭 + 摊位牌坊）
// ---------------------------------------------------------------------------

function buildEastNightMarketGroup(datums, mapCtx, materialLib) {
  const group = new THREE.Group();
  group.name = 'FengqingEastNightMarket';

  const marketLevel = datums.marketLevel; // +2.65m
  const siteDatum = datums.siteDatum; // -2.20m
  const plinthBottomY = siteDatum - 1.5; // -3.70m（彻底封实至地下，绝不悬空）
  const sampleH = makeHeightSampler(mapCtx, siteDatum);

  // 各类静态建筑收集器
  const colStoneLight = createCollector();
  const colStoneDark = createCollector();
  const colMetalDark = createCollector();
  const colRailing = createCollector();
  const colPortalRed = createCollector();
  const colWood = createCollector();
  const colGlass = createCollector();
  const colBulbAmber = createCollector();
  const colFoliageStatic = createCollector();

  // --- 2.1 高台基座与 3 处内凹落地大踏步洞口 ---
  // 三座落地大踏步坐标定义：
  // 1) 北西主入口大踏步：X ∈ [-344.0, -334.0]，直对西巷主牌坊 (-339.3, 380.5)
  const nwStairX0 = -344.0;
  const nwStairX1 = -334.0;
  const nwStairZFoot = marketNorthEdgeZ(-339.0); // ~367.45
  const nwStairZTop = 374.05;

  // 2) 北东主入口大踏步：X ∈ [-321.0, -312.0]，直对东巷主牌坊 (-316.5, 377.5)
  //    梯脚内收至曙光中路灯杆 pole#2190 (-318.53, 365.22) 南侧 0.70m+，零穿模
  const neStairX0 = -321.0;
  const neStairX1 = -312.0;
  const neStairZFoot = marketNorthEdgeZ(-316.5) + 0.85; // ~366.47
  const neStairZTop = 372.67;

  // 3) 东向立新路大踏步：Z ∈ [388.0, 399.5]，梯脚内收至 x=-292.2（垫台止于 -291.5），
  //    距立新路西缘灯杆 pole#631 (-289.09, 386.04) 净距 > 3.1m，彻底杜绝灯杆穿模
  const eStairZ0 = 388.0;
  const eStairZ1 = 399.5;
  const eStairZMid = (eStairZ0 + eStairZ1) * 0.5;
  const eStairXFoot = -292.2;
  const eStairXTop = -299.6;

  // 精确凹多边形台地轮廓（精准让出 3 处大踏步凹槽，零重叠、零悬空）
  const terraceRing = [
    [-359.3, 370.0],
    [-348.2, 368.2],
    [nwStairX0, marketNorthEdgeZ(nwStairX0)],
    [nwStairX0, nwStairZTop],
    [nwStairX1, nwStairZTop],
    [nwStairX1, marketNorthEdgeZ(nwStairX1)],
    [neStairX0, marketNorthEdgeZ(neStairX0)],
    [neStairX0, neStairZTop],
    [neStairX1, neStairZTop],
    [neStairX1, marketNorthEdgeZ(neStairX1)],
    [-294.0, 363.8],
    [-294.0, eStairZ0],
    [eStairXTop, eStairZ0],
    [eStairXTop, eStairZ1],
    [-294.0, eStairZ1],
    [-294.0, marketSouthEdgeZ(-294.0)],
    [-304.0, marketSouthEdgeZ(-304.0)],
    [-312.0, marketSouthEdgeZ(-312.0)],
    [-320.0, marketSouthEdgeZ(-320.0)],
    [-327.0, marketSouthEdgeZ(-327.0)],
    [-333.8, marketSouthEdgeZ(-333.8)],
    [-344.0, 408.4],
    [-344.0, 408.2],
    [-350.1, 408.2],
    [-350.1, 426.4],
    [-359.3, 372.4],
  ];

  // 下部深灰实心石材挡墙基座（plinthBottomY -> marketLevel - 0.30）
  colStoneDark.pushExtrudedPolygon(terraceRing, plinthBottomY, marketLevel - 0.30, {
    capTop: false,
    capBottom: true,
  });
  // 上部浅暖石台面压顶板（marketLevel - 0.30 -> marketLevel）
  colStoneLight.pushExtrudedPolygon(terraceRing, marketLevel - 0.30, marketLevel, {
    capTop: true,
    capBottom: false,
  });

  // 挡墙外立面垂直石材壁柱装饰（赋予高挡墙精致建筑韵律）
  const addWallPilaster = (x, z, yaw, wallTopY = marketLevel - 0.30) => {
    const h = wallTopY - plinthBottomY;
    colStoneLight.pushBox(x, plinthBottomY + h * 0.5, z, 0.48, h, 0.24, yaw);
  };
  // 北墙壁柱
  for (const px of [-355.0, -349.5, -331.0, -324.0, -308.0, -301.0, -295.2]) {
    addWallPilaster(px, marketNorthEdgeZ(px) - 0.08, 0.08);
  }
  // 东墙壁柱（精准避让 Z ∈ [388.0, 399.5] 东向大踏步口）
  for (const pz of [367.5, 373.5, 379.5, 385.5, 402.0, 408.5, 415.0]) {
    addWallPilaster(-293.92, pz, Math.PI * 0.5);
  }

  // 台面广场铺装装饰石材嵌边（错高 +0.045m 彻底杜绝斜视角 Z-fighting，清晰划分步行通道与入口前场）
  colStoneDark.pushAABB(-344.0, marketLevel, nwStairZTop, -334.0, marketLevel + 0.045, nwStairZTop + 1.30);
  colStoneDark.pushAABB(-321.0, marketLevel, neStairZTop, -312.0, marketLevel + 0.045, neStairZTop + 1.30);
  colStoneDark.pushAABB(eStairXTop - 1.50, marketLevel, eStairZ0, eStairXTop, marketLevel + 0.045, eStairZ1);
  // 东西中段横贯通廊石材分隔带
  colStoneDark.pushAABB(-346.0, marketLevel, 395.0, eStairXTop - 1.50, marketLevel + 0.045, 395.65);

  // --- 2.2 三座宽敞实心石材落地大踏步（精准贴地 + 石材挡颊 + 双侧与中轴护栏） ---
  const addGrandStair = ({
    start,
    end,
    width,
    yFoot,
    yTop,
    cheekW = 0.46,
    cheekH = 0.30,
    riserHeight = 0.17,
    apronExtend = 1.0,
  }) => {
    const dx = end[0] - start[0];
    const dz = end[1] - start[1];
    const len = Math.hypot(dx, dz) || 1;
    const dirX = dx / len;
    const dirZ = dz / len;
    const rightX = -dirZ;
    const rightZ = dirX;
    const yaw = Math.atan2(dirX, dirZ);

    // 1) 主梯段实体踏步（浅石）
    buildStairFlight(colStoneLight, {
      start,
      end,
      y0: yFoot,
      y1: yTop,
      width,
      riserHeight,
      solidBase: true,
      baseY: plinthBottomY,
      cheekWidth: 0,
    });

    // 2) 两侧厚重深石梯帮挡颊（实心斜坡墙下插至 plinthBottomY）
    for (const side of [-1, 1]) {
      const off = side * (width * 0.5 + cheekW * 0.5);
      const ax = start[0] + rightX * off;
      const az = start[1] + rightZ * off;
      const bx = end[0] + rightX * off;
      const bz = end[1] + rightZ * off;

      // 挡颊斜坡顶面由步进箱体精细构成 + 平滑斜压顶梁
      const segs = 12;
      for (let i = 0; i < segs; i++) {
        const u = (i + 0.5) / segs;
        const cx = ax + (bx - ax) * u;
        const cz = az + (bz - az) * u;
        const topY = yFoot + (yTop - yFoot) * u + cheekH;
        const h = topY - plinthBottomY;
        colStoneDark.pushBox(cx, plinthBottomY + h * 0.5, cz, cheekW, h, len / segs + 0.05, yaw);
      }
      // 挡颊顶面连续斜坡浅石压顶条 + 栏杆
      colStoneLight.pushStrut(
        [ax, yFoot + cheekH + 0.04, az],
        [bx, yTop + cheekH + 0.04, bz],
        cheekW + 0.08,
        0.10
      );
      buildRailingRun(
        colMetalDark,
        [
          [ax, yFoot + cheekH + 0.08, az],
          [bx, yTop + cheekH + 0.08, bz],
        ],
        0,
        {
          height: 0.96,
          bars: 3,
          postSpacing: 1.8,
          railRadius: 0.026,
          topRailRadius: 0.038,
          postRadius: 0.032,
          bottomClearance: 0.22,
        }
      );
    }

    // 3) 大踏步中轴防滑不锈钢扶手
    buildRailingRun(
      colMetalDark,
      [
        [start[0], yFoot + 0.06, start[1]],
        [end[0], yTop + 0.04, end[1]],
      ],
      0,
      {
        height: 0.92,
        bars: 2,
        postSpacing: 2.0,
        railRadius: 0.022,
        topRailRadius: 0.034,
        postRadius: 0.028,
        bottomClearance: 0.45,
      }
    );

    // 4) 梯脚过渡石材平台（深埋至 plinthBottomY，完美消解街面微坡差）
    const apronCx = start[0] - dirX * (apronExtend * 0.5);
    const apronCz = start[1] - dirZ * (apronExtend * 0.5);
    const apronTopY = yFoot + 0.03;
    const apronH = apronTopY - plinthBottomY;
    colStoneLight.pushBox(
      apronCx,
      plinthBottomY + apronH * 0.5,
      apronCz,
      width + cheekW * 2 + 0.2,
      apronH,
      apronExtend + 0.15,
      yaw
    );
  };

  // 梯 1：北西主入口大踏步（精确采样曙光中路南缘标高）
  const nwFootY =
    Math.min(
      sampleH(nwStairX0, nwStairZFoot),
      sampleH(-339.0, nwStairZFoot),
      sampleH(nwStairX1, nwStairZFoot)
    ) - 0.05;
  addGrandStair({
    start: [-339.0, nwStairZFoot],
    end: [-339.0, nwStairZTop],
    width: 9.0,
    yFoot: nwFootY,
    yTop: marketLevel,
    cheekW: 0.48,
    cheekH: 0.28,
    riserHeight: 0.17,
    apronExtend: 1.0,
  });

  // 梯 2：北东主入口大踏步（梯脚退离曙光中路灯杆 pole#2190）
  const neFootY =
    Math.min(
      sampleH(neStairX0, neStairZFoot),
      sampleH(-316.5, neStairZFoot),
      sampleH(neStairX1, neStairZFoot)
    ) - 0.05;
  addGrandStair({
    start: [-316.5, neStairZFoot],
    end: [-316.5, neStairZTop],
    width: 8.0,
    yFoot: neFootY,
    yTop: marketLevel,
    cheekW: 0.48,
    cheekH: 0.28,
    riserHeight: 0.165,
    apronExtend: 0.55,
  });

  // 梯 3：东向立新路大踏步（内收至 x=-292.2 且南移至 Z∈[388.0,399.5]，与立新路灯杆 pole#631 净距 > 3.1m）
  const eFootY =
    Math.min(
      sampleH(eStairXFoot, eStairZ0),
      sampleH(eStairXFoot, eStairZMid),
      sampleH(eStairXFoot, eStairZ1)
    ) - 0.05;
  addGrandStair({
    start: [eStairXFoot, eStairZMid],
    end: [eStairXTop, eStairZMid],
    width: 10.5,
    yFoot: eFootY,
    yTop: marketLevel,
    cheekW: 0.50,
    cheekH: 0.30,
    riserHeight: 0.18,
    apronExtend: 0.70,
  });

  // --- 2.3 未开口北/东台缘护栏与矮石材花池护边（严禁出现悬崖！） ---
  const railInset = 0.22;
  const edgeRailSegments = [
    // 北缘西段（影城东端 -> 北西梯西侧）
    [
      [-359.0, marketNorthEdgeZ(-359.0) + railInset],
      [-348.2, marketNorthEdgeZ(-348.2) + railInset],
      [nwStairX0 - 0.15, marketNorthEdgeZ(nwStairX0) + railInset],
    ],
    // 北缘中段（北西梯东侧 -> 北东梯西侧）
    [
      [nwStairX1 + 0.15, marketNorthEdgeZ(nwStairX1) + railInset],
      [neStairX0 - 0.15, marketNorthEdgeZ(neStairX0) + railInset],
    ],
    // 北缘东段转角至东梯北侧（连续 L 形护栏）
    [
      [neStairX1 + 0.15, marketNorthEdgeZ(neStairX1) + railInset],
      [-294.0 - railInset, 363.8 + railInset],
      [-294.0 - railInset, eStairZ0 - 0.15],
    ],
    // 东缘南段（东梯南侧 -> 停车楼交界）
    [
      [-294.0 - railInset, eStairZ1 + 0.15],
      [-294.0 - railInset, marketSouthEdgeZ(-294.0) - 0.15],
    ],
  ];
  for (const pts of edgeRailSegments) {
    buildRailingRun(colRailing, pts, marketLevel, {
      height: 1.05,
      bars: 4,
      postSpacing: 2.0,
      railRadius: 0.028,
      topRailRadius: 0.044,
      postRadius: 0.036,
      bottomClearance: 0.16,
    });
  }

  // 台缘低矮石材花池护边（北缘中段 + 东缘北/南段，精准避让 Z∈[388.0,399.5] 东向大踏步口）
  const edgePlanters = [
    { cx: -327.5, cz: marketNorthEdgeZ(-327.5) + 0.85, sx: 10.2, sz: 1.15, yaw: 0.08 },
    { cx: -302.5, cz: marketNorthEdgeZ(-302.5) + 0.85, sx: 12.5, sz: 1.15, yaw: 0.08 },
    { cx: -294.9, cz: 376.0, sx: 1.15, sz: 18.5, yaw: 0 },
    { cx: -294.9, cz: 410.2, sx: 1.15, sz: 16.0, yaw: 0 },
  ];
  for (const ep of edgePlanters) {
    colStoneDark.pushBox(ep.cx, marketLevel + 0.21, ep.cz, ep.sx, 0.42, ep.sz, ep.yaw);
    colStoneLight.pushBox(ep.cx, marketLevel + 0.44, ep.cz, ep.sx + 0.08, 0.06, ep.sz + 0.08, ep.yaw);
    colFoliageStatic.pushBox(ep.cx, marketLevel + 0.62, ep.cz, ep.sx - 0.28, 0.36, ep.sz - 0.28, ep.yaw);
  }

  // --- 2.4 西北角玻璃钢构咖啡亭 (-353.2, 376.4), 5.3 × 7.2m, 斜坡玻璃顶 +4.15m ---
  {
    const cx = -353.2;
    const cz = 376.4;
    const w = 5.3;
    const d = 7.2;
    const west = cx - w * 0.5;
    const east = cx + w * 0.5;
    const north = cz - d * 0.5;
    const south = cz + d * 0.5;
    const floorY = marketLevel + 0.16;
    const roofYAt = (x) => marketLevel + 4.15 + (east - x) * 0.105;

    // 钢构抬升基座 + 东侧迎客踏步
    colMetalDark.pushBox(cx, marketLevel + 0.08, cz, w + 0.20, 0.16, d + 0.20, 0);
    colWood.pushBox(cx, floorY + 0.02, cz, w - 0.16, 0.04, d - 0.16, 0);
    colStoneLight.pushBox(east + 0.35, marketLevel + 0.075, cz, 0.55, 0.15, 2.20, 0);

    // 室内主吧台 + 室外沿窗咖啡吧台
    colWood.pushBox(cx - 0.45, floorY + 0.46, cz, w - 1.8, 0.92, 0.80, 0);
    colStoneLight.pushBox(cx - 0.45, floorY + 0.94, cz, w - 1.65, 0.06, 0.92, 0);
    colWood.pushBox(east + 0.42, marketLevel + 0.96, cz - 1.85, 0.44, 0.06, 2.20, 0);
    colMetalDark.pushCylinder(east + 0.42, marketLevel, cz - 2.65, 0.03, 0.03, 0.96, 6);
    colMetalDark.pushCylinder(east + 0.42, marketLevel, cz - 1.05, 0.03, 0.03, 0.96, 6);

    const cornersXZ = [
      [west, north],
      [east, north],
      [east, south],
      [west, south],
    ];
    // 周边钢构框架（立柱 + 顶缘斜梁 + 中腰横档）
    for (let k = 0; k < 4; k++) {
      const a = cornersXZ[k];
      const b = cornersXZ[(k + 1) % 4];
      const divs = k % 2 === 0 ? 3 : 4;
      for (let j = 0; j < divs; j++) {
        const t = j / divs;
        const px = a[0] + (b[0] - a[0]) * t;
        const pz = a[1] + (b[1] - a[1]) * t;
        const isCorner = j === 0;
        const r = isCorner ? 0.082 : 0.055;
        colMetalDark.pushCylinder(px, floorY, pz, r, r, roofYAt(px) - floorY, 6);
      }
      // 屋檐顶框方钢梁（略外挑 0.25m）
      colMetalDark.pushStrut(
        [a[0], roofYAt(a[0]) + 0.06, a[1]],
        [b[0], roofYAt(b[0]) + 0.06, b[1]],
        0.16,
        0.18
      );
      // 门窗中腰横档（y = floorY + 2.55）
      colMetalDark.pushStrut(
        [a[0], floorY + 2.55, a[1]],
        [b[0], floorY + 2.55, b[1]],
        0.07,
        0.09
      );
    }

    // 屋顶横向钢檩条（4 根）
    for (const f of [0.2, 0.4, 0.6, 0.8]) {
      const rz = north + d * f;
      colMetalDark.pushStrut(
        [west - 0.18, roofYAt(west) + 0.02, rz],
        [east + 0.24, roofYAt(east) + 0.02, rz],
        0.08,
        0.11
      );
    }

    // 四面透明玻璃幕墙（内收 0.06m 防与钢柱 Z-fighting）+ 斜坡玻璃天顶
    const inset = 0.06;
    const gCorners = [
      [west + inset, north + inset],
      [east - inset, north + inset],
      [east - inset, south - inset],
      [west + inset, south - inset],
    ];
    const gNormals = [
      [0, 0, -1],
      [1, 0, 0],
      [0, 0, 1],
      [-1, 0, 0],
    ];
    for (let k = 0; k < 4; k++) {
      const a = gCorners[k];
      const b = gCorners[(k + 1) % 4];
      const p0 = [a[0], floorY + 0.04, a[1]];
      const p1 = [b[0], floorY + 0.04, b[1]];
      const p2 = [b[0], roofYAt(b[0]) - 0.04, b[1]];
      const p3 = [a[0], roofYAt(a[0]) - 0.04, a[1]];
      colGlass.pushQuad(p0, p1, p2, p3, gNormals[k]);
      colGlass.pushQuad(p1, p0, p3, p2, [-gNormals[k][0], 0, -gNormals[k][2]]);
    }
    // 斜坡外挑透明玻璃屋顶（略高于檩条 0.08m）
    const ov = 0.24;
    const r0 = [west - ov, roofYAt(west - ov) + 0.10, north - ov];
    const r1 = [east + ov, roofYAt(east + ov) + 0.10, north - ov];
    const r2 = [east + ov, roofYAt(east + ov) + 0.10, south + ov];
    const r3 = [west - ov, roofYAt(west - ov) + 0.10, south + ov];
    colGlass.pushQuad(r0, r3, r2, r1, [0, 1, 0]);
    colGlass.pushQuad(r0, r1, r2, r3, [0, -1, 0]);
  }

  // --- 2.5 中轴两条抬升石材花池绿篱树阵 (X = -327.8, W = 3.2m) ---
  const medianX = -327.8;
  const medianW = 3.2;
  const hedgeMatrices = [];
  const treeMatrices = [];

  for (const [za, zb] of [
    [378.5, 392.0],
    [398.5, 415.5],
  ]) {
    const ml = zb - za;
    const mz = (za + zb) * 0.5;
    // 花池深灰踢脚 + 石材池壁 + 浅色外挑坐凳压顶
    colStoneDark.pushBox(medianX, marketLevel + 0.23, mz, medianW - 0.06, 0.46, ml - 0.06, 0);
    colStoneLight.pushBox(medianX, marketLevel + 0.49, mz, medianW + 0.10, 0.08, ml + 0.10, 0);
    for (const side of [-1, 1]) {
      addBench(
        group,
        medianX + side * (medianW / 2 - 0.025),
        marketLevel + 0.53,
        mz,
        (side * Math.PI) / 2,
        ml - 0.58,
        '花池石凳',
        { front: true }
      );
    }
    // 池内绿篱台面
    colFoliageStatic.pushBox(medianX, marketLevel + 0.54, mz, medianW - 0.44, 0.10, ml - 0.44, 0);

    // 雕塑绿篱灌木群（实例化）
    for (let hz = za + 1.1; hz <= zb - 1.0; hz += 1.85) {
      for (const side of [-0.74, 0.74]) {
        const sc = 0.88 + ((Math.abs(Math.sin(hz * 1.7 + side)) * 0.22) % 0.22);
        hedgeMatrices.push({
          x: medianX + side,
          y: marketLevel + 0.50,
          z: hz,
          rotY: hz * 0.85 + side,
          sx: sc,
          sy: 0.92 + (sc - 0.88) * 0.6,
          sz: sc,
        });
      }
    }

    // 中轴几何乔木树阵（实例化）
    for (let tz = za + 3.1; tz <= zb - 2.6; tz += 5.4) {
      const sc = 0.92 + (Math.abs(Math.sin(tz * 0.41)) * 0.22);
      treeMatrices.push({
        x: medianX,
        y: marketLevel + 0.48,
        z: tz,
        rotY: tz * 0.73,
        sx: sc,
        sy: sc,
        sz: sc,
      });
    }
  }

  // --- 2.6 & 2.7 已按用户要求彻底清除东夜市全部红/蓝/黄/白帐篷摊位、小吃餐车、矮桌凳、灯串架与红色入口牌坊，
  // 保留简洁大气的开放式浅石材高台广场、三座落地石材大踏步、西北角玻璃咖啡亭、中轴景观乔木花池与 6 根高杆广场灯 ---
  const lampTransforms = [
    { x: -334.5, y: marketLevel, z: 376.0, rotY: 0 },
    { x: -321.5, y: marketLevel, z: 376.0, rotY: 0 },
    { x: -334.5, y: marketLevel, z: 418.5, rotY: 0 },
    { x: -321.5, y: marketLevel, z: 418.5, rotY: 0 },
    { x: -301.0, y: marketLevel, z: 376.0, rotY: Math.PI * 0.5 },
    { x: -301.0, y: marketLevel, z: 416.0, rotY: Math.PI * 0.5 },
  ];

  // --- 2.8 装配静态网格（附建筑折痕描边） ---
  addMeshWithEdges(group, colStoneLight.toGeometry(), materialLib.get('fqStoneLight'), materialLib, {
    name: 'EastNightMarket_StoneLight',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, colStoneDark.toGeometry(), materialLib.get('fqStoneDark'), materialLib, {
    name: 'EastNightMarket_StoneDark',
    edgeAngle: 26,
  });
  addMeshWithEdges(group, colMetalDark.toGeometry(), materialLib.get('fqMetalDark'), materialLib, {
    name: 'EastNightMarket_MetalStructure',
    softEdges: true,
    edgeAngle: 30,
  });
  addMeshWithEdges(group, colRailing.toGeometry(), materialLib.get('fqRailingGreen'), materialLib, {
    name: 'EastNightMarket_EdgeRailings',
    edges: false,
  });
  addMeshWithEdges(group, colWood.toGeometry(), materialLib.get('fqWood'), materialLib, {
    name: 'EastNightMarket_WoodDetails',
    softEdges: true,
    edgeAngle: 28,
  });
  addMeshWithEdges(group, colGlass.toGeometry(), materialLib.get('fqTowerGlass'), materialLib, {
    name: 'EastNightMarket_KioskGlass',
    castShadow: false,
    softEdges: true,
    edgeAngle: 28,
  });
  addMeshWithEdges(group, colFoliageStatic.toGeometry(), materialLib.get('fqFoliage'), materialLib, {
    name: 'EastNightMarket_PlanterBeds',
    softEdges: true,
    edgeAngle: 32,
  });

  // --- 2.9 装配保留的广场灯杆与中轴绿化乔木（零摊位、零推车、零桌凳、零牌坊） ---
  createInstancedProps(buildLampPolePrototype(), materialLib.get('fqMetalDark'), lampTransforms, 'EastNightMarket_PlazaLampPoles', { group });
  createInstancedProps(buildLampHeadPrototype(), materialLib.get('fqCanopyWhite'), lampTransforms, 'EastNightMarket_PlazaLampHeads', { group, castShadow: false });

  createInstancedProps(buildHedgeMoundPrototype(), materialLib.get('fqFoliage'), hedgeMatrices, 'EastNightMarket_MedianHedges', { group });
  createInstancedProps(buildTreeTrunkPrototype(), materialLib.get('fqWood'), treeMatrices, 'EastNightMarket_MedianTreeTrunks', { group });

  // 彻底替换东夜市中轴低模多面体树冠为全城统一柔光风格化丰盈叶簇树冠（与树干严密贴合，保留 Clay 白膜同步）
  const nmTreeProtos = createSharedTreePrototypes();
  const nmBotPack = getBotanicalMaterialPack(materialLib);
  const nmCrownTransforms = treeMatrices.map((tf) => {
    const s = tf.sx ?? 1.0;
    return {
      x: tf.x,
      y: tf.y - 0.52 * s,
      z: tf.z,
      rotY: tf.rotY || 0,
      sx: s * 0.80,
      sy: (tf.sy ?? s) * 0.78,
      sz: (tf.sz ?? s) * 0.80,
    };
  });
  const nmCrownMesh = createInstancedProps(
    nmTreeProtos.canopyCamphor.geometry,
    nmBotPack.materials.broadleafLight,
    nmCrownTransforms,
    'EastNightMarket_MedianTreeCrowns',
    { group }
  );
  if (nmCrownMesh) {
    if (nmBotPack.depthMaterials.broadleafLight) {
      nmCrownMesh.customDepthMaterial = nmBotPack.depthMaterials.broadleafLight;
    }
    const c = new THREE.Color();
    for (let i = 0; i < nmCrownTransforms.length; i++) {
      const lum = 0.90 + ((i % 3) * 0.06);
      c.setRGB(lum * 0.97, lum * 1.03, lum * 0.93);
      nmCrownMesh.setColorAt(i, c);
    }
    if (nmCrownMesh.instanceColor) nmCrownMesh.instanceColor.needsUpdate = true;
  }

  return group;
}

// ---------------------------------------------------------------------------
// 3. 子组二：FengqingMusicalFountain（281.91m × 28.90m 江面音乐喷泉浮台）
// ---------------------------------------------------------------------------

function buildLightHousingPrototype() {
  const c = createCollector();
  // 紧贴水线的水下射灯金属灯壳（waterY - 0.04 .. +0.20）
  c.pushCylinder(0, -0.04, 0, 0.25, 0.23, 0.24, 7);
  return c.toGeometry();
}

function buildLightLensPrototype() {
  const c = createCollector();
  c.pushCylinder(0, 0.20, 0, 0.195, 0.18, 0.045, 7);
  return c.toGeometry();
}

function buildNozzleBasePrototype() {
  const c = createCollector();
  c.pushCylinder(0, 0.06, 0, 0.26, 0.20, 0.22, 8);
  return c.toGeometry();
}

function buildNozzleTipPrototype() {
  const c = createCollector();
  c.pushCylinder(0, 0.27, 0, 0.19, 0.11, 0.16, 8);
  return c.toGeometry();
}

function buildMusicalFountainGroup(datums, materialLib) {
  const group = new THREE.Group();
  group.name = 'FengqingMusicalFountain';

  const waterY = datums.waterY; // 严格对齐 -5.0m！

  // 实测 OSM way 1044328365 江心轴线（全程位于深水区，距岸 41.6~49.1m）
  const nearEnd = [-403.0, 555.2];
  const farEnd = [-124.0, 514.8];
  const dx = farEnd[0] - nearEnd[0];
  const dz = farEnd[1] - nearEnd[1];
  const length = Math.hypot(dx, dz); // 281.9100m
  const ux = dx / length;
  const uz = dz / length;
  // 垂直轴线朝江心南侧单位向量
  const vx = -uz;
  const vz = ux;
  // 与 pushBox / InstancedMesh rotY 约定完全一致：局部 +X 沿 (ux, uz)，局部 +Z 沿 (vx, vz)
  const axisYaw = Math.atan2(-dz, dx);

  const halfWidth = 14.45; // 总宽 28.90m
  const outerRadius = 12.2;
  const innerRadius = 8.0;
  const ringUs = [0.21, 0.50, 0.79];
  const ringCenters = ringUs.map((u) => length * u);

  const fPt = (s, v, h) => [
    nearEnd[0] + s * ux + v * vx,
    waterY + h,
    nearEnd[1] + s * uz + v * vz,
  ];
  const fXZ = (s, v) => [
    nearEnd[0] + s * ux + v * vx,
    nearEnd[1] + s * uz + v * vz,
  ];

  const colPontoon = createCollector(); // 深色水下浮箱与主结构墩（fqStoneDark）
  const colPipeMetal = createCollector(); // 露水输水管网与喷环钢肋（fqMetalDark）
  const colNozzleBronze = createCollector(); // 标志性 88m 级中心集束喷头（fqBronzeFrame）

  // --- 3.1 两侧主浮箱 + 输水主管 + 中央输水脊管 + 12 跨横向桁架支管 ---
  const pontoonBot = waterY - 0.55;
  const pontoonTop = waterY + 0.08; // 露出水面 8cm，形成极清透的白膜水线轮廓
  const pontoonH = pontoonTop - pontoonBot;
  const pontoonCy = (pontoonBot + pontoonTop) * 0.5;

  for (const side of [-1, 1]) {
    const vOuter = side * halfWidth;
    const vLightRail = vOuter - side * 0.74;

    // 两侧全长主浮箱（281.91m，两端收窄船首形端帽）
    const midXZ = fXZ(length * 0.5, vOuter);
    colPontoon.pushBox(midXZ[0], pontoonCy, midXZ[1], length, pontoonH, 1.12, axisYaw);
    for (const [endS, dirSign] of [
      [0, -1],
      [length, 1],
    ]) {
      const tipRing = [
        fXZ(endS, vOuter - 0.56),
        fXZ(endS, vOuter + 0.56),
        fXZ(endS + dirSign * 2.8, vOuter + 0.16),
        fXZ(endS + dirSign * 2.8, vOuter - 0.16),
      ];
      colPontoon.pushExtrudedPolygon(tipRing, pontoonBot, pontoonTop);
    }

    // 两侧露水主输水管道（+0.13m）与内侧灯架支管（+0.07m）
    colPipeMetal.pushTube(fPt(0, vOuter, 0.13), fPt(length, vOuter, 0.13), 0.145, 8);
    colPipeMetal.pushTube(fPt(0, vLightRail, 0.07), fPt(length, vLightRail, 0.07), 0.095, 6);
  }

  // 中央主输水浮箱与双排主脊管（沿 v = 0 串联 3 组圆环枢纽）
  {
    const midXZ = fXZ(length * 0.5, 0);
    colPontoon.pushBox(midXZ[0], waterY - 0.25, midXZ[1], length - 4.0, 0.60, 1.16, axisYaw);
    colPipeMetal.pushTube(fPt(0, -0.34, 0.10), fPt(length, -0.34, 0.10), 0.12, 6);
    colPipeMetal.pushTube(fPt(0, 0.34, 0.10), fPt(length, 0.34, 0.10), 0.12, 6);
  }

  // 12 跨横向桁架支管与水下横浮箱（在圆环处自动避让，两端加设斜撑）
  const lightMatrices = [];
  const nozzleMatrices = [];

  for (const side of [-1, 1]) {
    const vOuter = side * halfWidth;
    const vLight = vOuter - side * 0.74;
    // 沿边 84 组灯具（双侧 2 × 84 = 168 盏）+ 沿边 42 × 2 = 84 组边喷嘴
    const sideLightCount = 84;
    for (let i = 0; i < sideLightCount; i++) {
      const s = (length * (i + 0.5)) / sideLightCount;
      const lp = fXZ(s, vLight);
      lightMatrices.push({ x: lp[0], y: waterY, z: lp[1], rotY: axisYaw });
      if (i % 2 === 0) {
        const np = fXZ(s, vOuter);
        nozzleMatrices.push({ x: np[0], y: waterY, z: np[1], rotY: axisYaw });
      }
    }
  }

  for (let bay = 0; bay <= 12; bay++) {
    const s = (length * bay) / 12;
    if (ringCenters.some((c) => Math.abs(c - s) < outerRadius - 1.0)) continue;

    const bayMid = fXZ(s, 0);
    colPontoon.pushBox(bayMid[0], waterY - 0.22, bayMid[1], 0.68, 0.54, halfWidth * 2 - 1.0, axisYaw);
    colPipeMetal.pushTube(fPt(s, -halfWidth, 0.11), fPt(s, halfWidth, 0.11), 0.105, 6);

    // 端跨斜向钢桁架拉杆
    if (bay === 0 || bay === 12) {
      const sInner = bay === 0 ? s + 6.5 : s - 6.5;
      colPipeMetal.pushTube(fPt(s, -halfWidth, 0.10), fPt(sInner, 0, 0.10), 0.085, 6);
      colPipeMetal.pushTube(fPt(s, halfWidth, 0.10), fPt(sInner, 0, 0.10), 0.085, 6);
    }

    // 横向水下灯具
    for (let j = -4; j <= 4; j++) {
      const lp = fXZ(s, j * 2.95);
      lightMatrices.push({ x: lp[0], y: waterY, z: lp[1], rotY: axisYaw });
    }
  }

  // --- 3.2 三组标志性双同心圆喷环 (R = 12.2m / R = 8.0m) + 6 辐射肋 + 中央 88m 级主喷口 ---
  for (let rIdx = 0; rIdx < ringCenters.length; rIdx++) {
    const centerS = ringCenters[rIdx];
    const isMainCenter = rIdx === 1;
    const hubRadius = isMainCenter ? 3.2 : 2.35;
    const centerXZ = fXZ(centerS, 0);

    // 中央八角形设备浮墩（水下 -0.65m .. 水上 +0.16m）
    colPontoon.pushCylinder(centerXZ[0], waterY - 0.65, centerXZ[1], hubRadius + 0.25, hubRadius, 0.81, 8);
    colPipeMetal.pushCylinder(centerXZ[0], waterY + 0.16, centerXZ[1], hubRadius * 0.72, hubRadius * 0.68, 0.08, 8);

    // 6 根辐射钢肋与水下支浮梁
    for (let sp = 0; sp < 6; sp++) {
      const ang = (sp / 6) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const pHub = fPt(centerS + hubRadius * 0.8 * ca, hubRadius * 0.8 * sa, 0.10);
      const pOuter = fPt(centerS + outerRadius * ca, outerRadius * sa, 0.10);
      colPipeMetal.pushTube(pHub, pOuter, 0.115, 6);
      const pHubLow = fPt(centerS + hubRadius * 0.8 * ca, hubRadius * 0.8 * sa, -0.22);
      const pOuterLow = fPt(centerS + outerRadius * ca, outerRadius * sa, -0.22);
      colPontoon.pushStrut(pHubLow, pOuterLow, 0.42, 0.36);
    }

    // 双同心圆浮环（外环 R = 12.2m，内环 R = 8.0m）
    for (const [radius, segs, pipeR] of [
      [outerRadius, 36, 0.135],
      [innerRadius, 24, 0.115],
    ]) {
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const s0 = centerS + radius * Math.cos(a0);
        const v0 = radius * Math.sin(a0);
        const s1 = centerS + radius * Math.cos(a1);
        const v1 = radius * Math.sin(a1);

        // 露水环管（+0.12m）与水下浮箱环（-0.42 .. +0.06m）
        colPipeMetal.pushTube(fPt(s0, v0, 0.12), fPt(s1, v1, 0.12), pipeR, 6);
        colPontoon.pushStrut(fPt(s0, v0, -0.18), fPt(s1, v1, -0.18), 0.56, 0.48);

        // 环向水下灯具
        const lp = fXZ(s0, v0);
        lightMatrices.push({ x: lp[0], y: waterY, z: lp[1], rotY: axisYaw + a0 });

        // 环向喷嘴（外环 12 个、内环 8 个）
        if (i % 3 === 0) {
          const nr = radius - 0.65;
          const np = fXZ(centerS + nr * Math.cos(a0), nr * Math.sin(a0));
          nozzleMatrices.push({ x: np[0], y: waterY, z: np[1], rotY: axisYaw + a0 });
        }
      }
    }

    // 中央喷口基座（中间圆环为标志性 88m 级 R = 0.88m 锥形集束喷头！）
    if (isMainCenter) {
      colPipeMetal.pushCylinder(centerXZ[0], waterY + 0.22, centerXZ[1], 1.15, 0.92, 0.28, 12);
      colNozzleBronze.pushCylinder(centerXZ[0], waterY + 0.48, centerXZ[1], 0.88, 0.56, 0.52, 12);
      colNozzleBronze.pushCylinder(centerXZ[0], waterY + 0.98, centerXZ[1], 0.50, 0.34, 0.26, 10);
      // 6 枚环绕助推集束喷嘴
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const bp = fXZ(centerS + 1.55 * Math.cos(a), 1.55 * Math.sin(a));
        colNozzleBronze.pushCylinder(bp[0], waterY + 0.22, bp[1], 0.24, 0.15, 0.46, 8);
      }
    } else {
      colPipeMetal.pushCylinder(centerXZ[0], waterY + 0.22, centerXZ[1], 0.62, 0.48, 0.22, 10);
      colNozzleBronze.pushCylinder(centerXZ[0], waterY + 0.42, centerXZ[1], 0.42, 0.24, 0.36, 10);
    }
  }

  // --- 3.3 装配浮台实心结构与全量水下灯/喷嘴 InstancedMesh（彻底移除固态硬管水柱！） ---
  addMeshWithEdges(group, colPontoon.toGeometry(), materialLib.get('fqStoneDark'), materialLib, {
    name: 'MusicalFountain_Pontoons',
    castShadow: false,
    receiveShadow: true,
    softEdges: true,
    edgeAngle: 30,
  });
  addMeshWithEdges(group, colPipeMetal.toGeometry(), materialLib.get('fqMetalDark'), materialLib, {
    name: 'MusicalFountain_PipingAndRings',
    castShadow: false,
    receiveShadow: true,
    edges: false,
  });
  addMeshWithEdges(group, colNozzleBronze.toGeometry(), materialLib.get('fqBronzeFrame'), materialLib, {
    name: 'MusicalFountain_MainNozzleHubs',
    castShadow: true,
    receiveShadow: true,
    softEdges: true,
    edgeAngle: 26,
  });

  // 全量 InstancedMesh：水下灯具外壳 + 玻璃灯镜 + 边/环喷嘴座 + 铜质喷嘴头
  createInstancedProps(
    buildLightHousingPrototype(),
    materialLib.get('fqMetalDark'),
    lightMatrices,
    'MusicalFountain_UnderwaterLightHousings',
    { group, castShadow: false, receiveShadow: false }
  );
  createInstancedProps(
    buildLightLensPrototype(),
    materialLib.get('fqTowerGlass'),
    lightMatrices,
    'MusicalFountain_UnderwaterLightLenses',
    { group, castShadow: false, receiveShadow: false }
  );
  createInstancedProps(
    buildNozzleBasePrototype(),
    materialLib.get('fqMetalDark'),
    nozzleMatrices,
    'MusicalFountain_NozzleBases',
    { group, castShadow: false, receiveShadow: false }
  );
  createInstancedProps(
    buildNozzleTipPrototype(),
    materialLib.get('fqBronzeFrame'),
    nozzleMatrices,
    'MusicalFountain_NozzleTips',
    { group, castShadow: false, receiveShadow: false }
  );

  // --- 3.4 真·GPU 百米擎天动态粒子音乐喷泉（32,000 水滴 + 3,600 多高度水雾 + 3 柱高压泡沫芯 + 13 束星夜光柱，<=5 Draw Calls） ---
  const fountainFX = buildMusicalFountainParticleSystem({
    waterY,
    length,
    halfWidth,
    outerRadius,
    innerRadius,
    ringCenters,
    fPt,
    ux,
    uz,
    vx,
    vz,
    lightMatrices,
    materialLib,
  });
  group.add(
    fountainFX.coreSpireMesh,
    fountainFX.waterDropsPoints,
    fountainFX.mistPoints,
    fountainFX.lensPoints,
    fountainFX.lightBeamsMesh
  );
  group.userData.update = fountainFX.update;
  group.userData.setTimeOfDay = fountainFX.setTimeOfDay;
  group.userData.disposeFountainFX = fountainFX.dispose;
  group.userData.particleStats = fountainFX.stats;

  return group;
}

function createFountainRng(seed = 20260501) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 柳江水上音乐喷泉柔和雅致 4 色水舞光效（温润香槟金 → 柔和湖水青 → 淡紫荆粉 → 月白珍珠，低饱和不刺眼）
const FOUNTAIN_CUE = /* glsl */ `
  vec3 showColor(float u, float time) {
    float wave = u * 1.65 + sin(time * 0.26 + u * 6.28318) * 0.14;
    float phase = mod(time * 0.36 + wave * 3.2, 24.0);
    vec3 champagne = vec3(0.95, 0.80, 0.54);
    vec3 aqua      = vec3(0.46, 0.82, 0.86);
    vec3 bauhinia  = vec3(0.90, 0.62, 0.74);
    vec3 pearl     = vec3(0.84, 0.90, 0.96);
    vec3 c = mix(champagne, aqua, smoothstep(3.5, 6.5, phase));
    c = mix(c, bauhinia, smoothstep(9.5, 12.5, phase));
    c = mix(c, pearl,    smoothstep(15.5, 18.5, phase));
    c = mix(c, champagne,smoothstep(21.0, 24.0, phase));
    return c;
  }
`;

// 4 乐章 36 秒音乐喷泉舒展水舞编排（优雅「山」字三峰比例：主峰 30~44m、副峰 18~27m、水幕 8~16m，完整让出马鞍山天际线）
const FOUNTAIN_CHOREO = /* glsl */ `
  float computeFountainHScale(float jetGroup, float uAlong, float t) {
    float cyc = mod(t, 36.0);
    float w1 = (1.0 - smoothstep(7.5, 9.5, cyc)) + smoothstep(34.5, 36.0, cyc); // 0..9s  轻盈江波
    float w2 = smoothstep(7.5, 9.5, cyc) * (1.0 - smoothstep(16.5, 18.5, cyc)); // 9..18s 莲花舒展
    float w3 = smoothstep(16.5, 18.5, cyc) * (1.0 - smoothstep(25.5, 27.5, cyc)); // 18..27s 主峰华彩
    float w4 = smoothstep(25.5, 27.5, cyc) * (1.0 - smoothstep(34.5, 36.0, cyc)); // 27..36s 礼赞齐鸣
    float wSum = max(0.001, w1 + w2 + w3 + w4);
    w1 /= wSum; w2 /= wSum; w3 /= wSum; w4 /= wSum;

    float pulseSlow = sin(t * 0.95);
    float pulseMed  = sin(t * 1.75 + uAlong * 6.28318);
    float dragonWave = 0.5 + 0.5 * sin(t * 2.05 - uAlong * 15.70796);
    float wingAlt = 0.5 + 0.5 * sin(t * 1.45 + (uAlong - 0.5) * 12.56636);

    float s1, s2, s3, s4;
    if (jetGroup < 0.15) {
      // 中央主峰（基准 38m，动态 30m..43m，纤细优雅不冲出画框）
      s1 = 0.80 + 0.10 * pulseSlow;
      s2 = 0.86 + 0.10 * sin(t * 1.35);
      s3 = 1.04 + 0.08 * (0.5 + 0.5 * sin(t * 1.65));
      s4 = 0.98 + 0.10 * (0.5 + 0.5 * sin(t * 1.90));
    } else if (jetGroup < 0.27) {
      // 中央 12 束礼花冠（基准 22m）
      s1 = 0.78 + 0.14 * pulseMed;
      s2 = 0.92 + 0.14 * wingAlt;
      s3 = 1.00 + 0.10 * pulseSlow;
      s4 = 0.96 + 0.12 * (0.5 + 0.5 * sin(t * 1.8));
    } else if (jetGroup < 0.42) {
      // 东西双翼副峰（基准 24m）与副冠（基准 14.5m）
      s1 = 0.78 + 0.16 * dragonWave;
      s2 = 0.88 + 0.18 * wingAlt;
      s3 = 0.90 + 0.12 * (0.5 + 0.5 * sin(t * 1.45 + uAlong * 6.28));
      s4 = 0.98 + 0.12 * (0.5 + 0.5 * sin(t * 2.0 - abs(uAlong - 0.5) * 6.28));
    } else if (jetGroup < 0.70) {
      // 三组双同心圆莲花喷环（11m..19m）
      s1 = 0.74 + 0.24 * dragonWave;
      s2 = 0.84 + 0.22 * (0.5 + 0.5 * sin(t * 1.85 + jetGroup * 12.0 + uAlong * 9.42));
      s3 = 0.86 + 0.16 * (0.5 + 0.5 * pulseMed);
      s4 = 0.94 + 0.16 * (0.5 + 0.5 * sin(t * 2.1 + uAlong * 12.56));
    } else {
      // 281.91m 舒展摇摆江面水幕（8.5m..14.5m）
      s1 = 0.74 + 0.34 * dragonWave;
      s2 = 0.68 + 0.30 * wingAlt;
      s3 = 0.76 + 0.26 * (0.5 + 0.5 * sin(t * 1.90 - abs(uAlong - 0.5) * 18.84));
      s4 = 0.88 + 0.24 * dragonWave;
    }
    return clamp(s1 * w1 + s2 * w2 + s3 * w3 + s4 * w4, 0.58, 1.12);
  }
`;

const FOUNTAIN_DROPS_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aVelocity;
  attribute vec4 aMeta;      // x: phase(0..1), y: lifeSec, z: baseSize, w: jetGroup(0..1)
  attribute vec2 aAxisParam; // x: uAlong(0..1), y: hueSeed(0..1)

  uniform float uTime;
  uniform float uWaterY;
  uniform float uNightFactor;
  uniform float uPixelRatio;

  varying float vNormAge;
  varying float vHeightNorm;
  varying vec2 vAxisParam;
  varying float vJetGroup;

  ${FOUNTAIN_CHOREO}

  void main() {
    float phase = aMeta.x;
    float baseLife = max(aMeta.y, 0.35);
    float baseSize = aMeta.z;
    float jetGroup = aMeta.w;
    float uAlong = aAxisParam.x;

    // 4 乐章 36 秒交响高度倍率（通过 sqrt(hScale) 保证抛物线顶点高度与泡沫芯精确呈线性 1:1 对应！）
    float hScale = computeFountainHScale(jetGroup, uAlong, uTime);
    float vScale = sqrt(max(0.36, hScale));

    vec3 vel = aVelocity;
    vel.y *= vScale;
    // 282m 长龙水幕流畅同步摇摆律动
    if (jetGroup > 0.70) {
      float sway = sin(uTime * 1.75 + uAlong * 18.8495) * 0.85;
      vel.x += sway * 0.32;
      vel.z += sway * 0.92;
    }

    float gravity = 9.8;
    float life = max(baseLife * vScale, 0.55);
    float age = fract(uTime / life + phase) * life;
    float normAge = clamp(age / life, 0.0, 1.0);

    // 真实 GPU 抛物线弹道运动（紧致水丝弧线 → 轻盈顶冠散落）
    vec3 pos = position + vel * age + vec3(0.0, -0.5 * gravity * age * age, 0.0);

    // 克制的高空微风散射：让每束抛物线水丝线条清晰可辨，不再糊成大雪团
    float spraySpread = smoothstep(0.22, 0.92, normAge);
    float seedA = phase * 62.8318 + aAxisParam.y * 19.3;
    float sprayR = (jetGroup < 0.065 ? 0.46 : (jetGroup < 0.15 ? 0.98 : (jetGroup < 0.42 ? 0.60 : 0.34))) * spraySpread;
    pos.x += sin(seedA + uTime * 1.9) * sprayR;
    pos.z += cos(seedA * 1.37 - uTime * 1.6) * sprayR;
    pos.y = max(pos.y, uWaterY + 0.08);

    vNormAge = normAge;
    vHeightNorm = clamp((pos.y - uWaterY) / 44.0, 0.0, 1.0);
    vAxisParam = aAxisParam;
    vJetGroup = jetGroup;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    float dist = max(-mvPos.z, 1.0);
    // 细腻晶莹水珠尺寸（上限 11.5px，杜绝大块雪团/糊点感）
    float ageSize = 0.72 + 0.42 * sin(normAge * 3.14159);
    float distBoost = mix(1.0, 1.18, smoothstep(180.0, 720.0, dist));
    gl_PointSize = clamp(baseSize * ageSize * distBoost * uPixelRatio * (310.0 / dist), 1.5, 11.5);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FOUNTAIN_DROPS_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uNightFactor;
  uniform float uSunsetFactor;

  varying float vNormAge;
  varying float vHeightNorm;
  varying vec2 vAxisParam;
  varying float vJetGroup;

  ${FOUNTAIN_CUE}

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float r2 = dot(p, p);
    if (r2 > 0.25) discard;

    // 细腻晶莹水珠精灵（利落高光水芯 + 轻透雾化边缘，绝不发糊刺眼）
    float softDisc = exp(-r2 * 18.0);
    float core = exp(-r2 * 48.0);
    float lifeFade = smoothstep(0.0, 0.06, vNormAge) * (1.0 - smoothstep(0.82, 1.0, vNormAge));

    // 晴昼：清爽通透的淡江青到雪白水花（不发灰、不成坨）
    vec3 dayBase = mix(vec3(0.74, 0.90, 0.98), vec3(0.99, 1.00, 1.00), clamp(core * 0.62 + vHeightNorm * 0.36, 0.0, 1.0));
    // 日落：温润香槟杏金逆光水丝（严控亮度，不过曝刺眼）
    vec3 sunsetCol = mix(vec3(0.96, 0.74, 0.52), vec3(1.10, 0.92, 0.72), clamp(core * 0.65 + vHeightNorm * 0.32, 0.0, 1.0));
    // 星夜：温润香槟金/湖水青/淡紫荆水灯映照，色彩柔润分明、绝不刺眼过曝
    vec3 ledCol = showColor(vAxisParam.x + vHeightNorm * 0.16, uTime);
    vec3 apexSparkle = mix(ledCol * 1.02, vec3(0.98, 0.96, 0.94), 0.16 + vHeightNorm * 0.12);
    float centerCap = mix(1.0, 0.78, step(vJetGroup, 0.16));
    vec3 nightCol = mix(ledCol * 0.94, apexSparkle, 0.24 + core * 0.22) * centerCap;

    vec3 col = mix(dayBase, sunsetCol, uSunsetFactor);
    col = mix(col, nightCol, uNightFactor);

    float dayAlpha = 0.66;
    float nightAlpha = 0.45;
    float alphaScale = mix(dayAlpha, nightAlpha, uNightFactor * uNightFactor);
    float alpha = clamp((softDisc * 0.66 + core * 0.42) * lifeFade * alphaScale * mix(1.0, centerCap, uNightFactor * 0.45), 0.0, 0.76);
    if (alpha < 0.02) discard;

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const FOUNTAIN_MIST_VERTEX_SHADER = /* glsl */ `
  attribute vec4 aMistParam; // x: phase, y: driftHeight, z: baseSize, w: uAlong
  attribute float aHueSeed;

  uniform float uTime;
  uniform float uPixelRatio;

  varying float vLifeAlpha;
  varying float vUAlong;
  varying float vHueSeed;

  void main() {
    float phase = aMistParam.x;
    float riseH = aMistParam.y;
    float baseSize = aMistParam.z;
    float uAlong = aMistParam.w;

    float cycle = fract(uTime * 0.22 + phase);
    vec3 pos = position;
    pos.y += cycle * riseH;
    pos.x += sin(uTime * 0.58 + phase * 31.4) * (1.6 + cycle * 5.2);
    pos.z += cos(uTime * 0.46 + phase * 23.1) * (1.4 + cycle * 4.4);

    vLifeAlpha = smoothstep(0.0, 0.20, cycle) * (1.0 - smoothstep(0.60, 1.0, cycle));
    vUAlong = uAlong;
    vHueSeed = aHueSeed;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    float dist = max(-mvPos.z, 1.0);
    gl_PointSize = clamp(baseSize * (0.68 + 0.52 * cycle) * uPixelRatio * (220.0 / dist), 2.5, 22.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FOUNTAIN_MIST_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uNightFactor;
  uniform float uSunsetFactor;

  varying float vLifeAlpha;
  varying float vUAlong;
  varying float vHueSeed;

  ${FOUNTAIN_CUE}

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float r2 = dot(p, p);
    if (r2 > 0.25) discard;
    float puff = exp(-r2 * 13.5);

    vec3 dayMist = vec3(0.88, 0.95, 1.00);
    vec3 sunsetMist = vec3(1.02, 0.82, 0.64);
    vec3 nightMist = showColor(vUAlong + vHueSeed * 0.06, uTime) * 0.62;

    vec3 col = mix(dayMist, sunsetMist, uSunsetFactor);
    col = mix(col, nightMist, uNightFactor);

    float alpha = puff * vLifeAlpha * mix(0.072, 0.034, uNightFactor * uNightFactor);
    if (alpha < 0.008) discard;

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// 高压核心喷柱泡沫光膜着色器（1 Draw Call, <360 tris，同步 36s 交响律动，让百米主峰与 68m 副峰昼夜均雄浑厚实！）
const FOUNTAIN_CORE_SHEEN_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aSpireOrigin; // 喷嘴世界位置 (x, waterY, z)
  attribute vec3 aSpireMeta;   // x: jetGroup, y: uAlong, z: baseHeight

  uniform float uTime;
  uniform float uWaterY;

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;
  varying float vUAlong;
  varying float vHeightNorm;

  ${FOUNTAIN_CHOREO}

  void main() {
    float jetGroup = aSpireMeta.x;
    float uAlong = aSpireMeta.y;
    float baseH = aSpireMeta.z;
    float hScale = computeFountainHScale(jetGroup, uAlong, uTime);

    // position 存局部相对圆柱偏移 (lx, normY∈[0,1], lz)
    float hNorm = clamp(position.y, 0.0, 1.0);
    float flutter = sin(uTime * 5.2 - hNorm * 11.0 + uAlong * 12.0) * 0.18 * smoothstep(0.15, 1.0, hNorm);
    float radPulse = 1.0 + 0.08 * sin(uTime * 6.4 - hNorm * 16.0);
    vec3 worldPos = vec3(
      aSpireOrigin.x + position.x * radPulse + flutter,
      uWaterY + 0.75 + hNorm * baseH * hScale,
      aSpireOrigin.z + position.z * radPulse + flutter * 0.65
    );

    vUv = uv;
    vUAlong = uAlong;
    vHeightNorm = hNorm;
    vWorldNormal = normalize(vec3(normal.x, 0.12, normal.z));
    vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
    vViewDir = normalize(cameraPosition - worldPos);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FOUNTAIN_CORE_SHEEN_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uNightFactor;
  uniform float uSunsetFactor;

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;
  varying float vUAlong;
  varying float vHeightNorm;

  ${FOUNTAIN_CUE}

  void main() {
    // 强边缘羽化纤细水丝核心（绝不出现生硬发亮的塑料粗管！）
    float facing = abs(dot(normalize(vWorldNormal), normalize(vViewDir)));
    float cylEdge = pow(clamp(facing, 0.0, 1.0), 1.45);

    // 向上疾驰的细腻水丝纹理
    float s1 = 0.5 + 0.5 * sin(vUv.x * 25.1327 + sin(vHeightNorm * 10.0 - uTime * 5.2) * 1.4);
    float s2 = 0.5 + 0.5 * sin(vHeightNorm * 28.0 - uTime * 10.5 + vUv.x * 12.566);
    float streak = 0.42 + 0.58 * (0.6 * s1 + 0.4 * s2);

    // 底部起喷与顶端轻盈消散
    float vertFade = smoothstep(0.0, 0.08, vHeightNorm) * (1.0 - smoothstep(0.62, 1.0, vHeightNorm));

    vec3 dayFoam = mix(vec3(0.80, 0.93, 1.00), vec3(0.99, 1.00, 1.00), 0.45 + 0.45 * streak);
    vec3 sunsetFoam = mix(vec3(0.98, 0.76, 0.54), vec3(1.08, 0.92, 0.72), streak);
    vec3 symCol = showColor(vUAlong + vHeightNorm * 0.14, uTime);
    vec3 nightFoam = mix(symCol * 0.78, vec3(0.92, 0.95, 0.98), 0.16 + 0.18 * vHeightNorm * streak);

    vec3 col = mix(dayFoam, sunsetFoam, uSunsetFactor);
    col = mix(col, nightFoam, uNightFactor);

    float baseAlpha = mix(0.24, 0.18, uNightFactor);
    float alpha = clamp(cylEdge * streak * vertFade * baseAlpha, 0.0, 0.34);
    if (alpha < 0.015) discard;

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * 构建 3 柱纤细柔和的水丝核心光膜（中央 30m 主峰 + 东西双 19.5m 副峰，轻透收尖不抢戏，1 Draw Call）。
 */
function buildCoreSpireSheenGeometry(ringCenters, length, fPt, waterY) {
  const spires = [
    { cS: ringCenters[1], uAlong: 0.50, jetGroup: 0.05, baseH: 30.0, rProfile: [0.50, 0.60, 0.42, 0.24, 0.09] },
    { cS: ringCenters[0], uAlong: ringCenters[0] / length, jetGroup: 0.30, baseH: 19.5, rProfile: [0.36, 0.44, 0.30, 0.18, 0.07] },
    { cS: ringCenters[2], uAlong: ringCenters[2] / length, jetGroup: 0.30, baseH: 19.5, rProfile: [0.36, 0.44, 0.30, 0.18, 0.07] },
  ];
  const hStops = [0.0, 0.18, 0.48, 0.78, 1.0];
  const radSegs = 12;
  const posArr = [];
  const normArr = [];
  const uvArr = [];
  const origArr = [];
  const metaArr = [];
  const idxArr = [];
  let vBase = 0;

  for (const sp of spires) {
    const origin = fPt(sp.cS, 0, 0);
    const rings = hStops.length;
    for (let r = 0; r < rings; r++) {
      const hN = hStops[r];
      const rad = sp.rProfile[r];
      for (let s = 0; s <= radSegs; s++) {
        const u = s / radSegs;
        const ang = u * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        posArr.push(ca * rad, hN, sa * rad);
        normArr.push(ca, 0.0, sa);
        uvArr.push(u, hN);
        origArr.push(origin[0], waterY, origin[2]);
        metaArr.push(sp.jetGroup, sp.uAlong, sp.baseH);
      }
    }
    const stride = radSegs + 1;
    for (let r = 0; r < rings - 1; r++) {
      for (let s = 0; s < radSegs; s++) {
        const a = vBase + r * stride + s;
        const b = a + 1;
        const c = a + stride + 1;
        const d = a + stride;
        idxArr.push(a, b, c, a, c, d);
      }
    }
    vBase += rings * stride;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  geo.setAttribute('aSpireOrigin', new THREE.Float32BufferAttribute(origArr, 3));
  geo.setAttribute('aSpireMeta', new THREE.Float32BufferAttribute(metaArr, 3));
  geo.setIndex(idxArr);
  const mid = fPt(length * 0.5, 0, 52.0);
  geo.boundingBox = new THREE.Box3(
    new THREE.Vector3(mid[0] - 165, waterY - 2, mid[2] - 48),
    new THREE.Vector3(mid[0] + 165, waterY + 125, mid[2] + 48)
  );
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(mid[0], mid[1], mid[2]), 235.0);
  return geo;
}

/**
 * 构建 281.91m 柳江水上音乐喷泉（32,000 细腻水滴 + 1,800 贴水薄雾 + 3 柱纤细水丝芯 + 柔和贴水 LED，4 Draw Calls）
 * 纯 GPU 抛物线与 36s 四乐章交响编排，零每帧 CPU GC，无刺眼高空光柱，完美融合晴昼/日落/星夜！
 */
function buildMusicalFountainParticleSystem({
  waterY,
  length,
  halfWidth,
  outerRadius,
  innerRadius,
  ringCenters,
  fPt,
  ux,
  uz,
  vx,
  vz,
  lightMatrices,
  materialLib,
}) {
  const rng = createFountainRng(20260718);
  const g = 9.8;

  const DROP_COUNT = 32000;
  const dropPos = new Float32Array(DROP_COUNT * 3);
  const dropVel = new Float32Array(DROP_COUNT * 3);
  const dropMeta = new Float32Array(DROP_COUNT * 4);
  const dropAxis = new Float32Array(DROP_COUNT * 2);

  let idx = 0;
  function emitArcStream(pStart, pEnd, apexH, count, baseSize, jetGroup, uAlong, hueSeed, spreadHoriz = 0.35) {
    const vyBase = Math.sqrt(Math.max(1.0, 2.0 * g * apexH));
    const lifeBase = (2.0 * vyBase) / g;
    const vxBase = (pEnd[0] - pStart[0]) / lifeBase;
    const vzBase = (pEnd[2] - pStart[2]) / lifeBase;

    for (let k = 0; k < count && idx < DROP_COUNT; k++) {
      const o3 = idx * 3;
      const o4 = idx * 4;
      const o2 = idx * 2;
      const jitterR = spreadHoriz * Math.sqrt(rng());
      const jitterAng = rng() * Math.PI * 2;

      dropPos[o3] = pStart[0] + Math.cos(jitterAng) * jitterR * 0.28;
      dropPos[o3 + 1] = pStart[1];
      dropPos[o3 + 2] = pStart[2] + Math.sin(jitterAng) * jitterR * 0.28;

      const vy = vyBase * (0.94 + rng() * 0.13);
      dropVel[o3] = vxBase + (rng() - 0.5) * spreadHoriz;
      dropVel[o3 + 1] = vy;
      dropVel[o3 + 2] = vzBase + (rng() - 0.5) * spreadHoriz;

      dropMeta[o4] = (k + rng() * 0.85) / count;
      dropMeta[o4 + 1] = (2.0 * vy) / g;
      dropMeta[o4 + 2] = baseSize * (0.82 + rng() * 0.44);
      dropMeta[o4 + 3] = jetGroup;

      dropAxis[o2] = uAlong;
      dropAxis[o2 + 1] = hueSeed;
      idx++;
    }
  }

  // 1. 中央「优雅主峰」双层水柱（u = 0.50，动态 25m..36m，比例修长舒展、完整露出身后马鞍山天际线）
  //    1A) 紧致纤细内芯（32m，4,600 滴）+ 1B) 柔和外瀑布羽流（24m，3,000 滴）
  const mainCenterS = ringCenters[1];
  const mainOrigin = fPt(mainCenterS, 0, 1.24);
  emitArcStream(mainOrigin, fPt(mainCenterS, 0, 0.10), 32.0, 4600, 1.24, 0.05, 0.50, 0.10, 0.42);
  emitArcStream(mainOrigin, fPt(mainCenterS, 0, 0.10), 24.0, 3000, 1.12, 0.08, 0.50, 0.35, 1.08);

  // 2. 中央 12 束皇家花冠礼花弧（20m 高，外展 R = 14.5m，清晰抛物线水丝）
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    const p0 = fPt(mainCenterS + 1.8 * Math.cos(a), 1.8 * Math.sin(a), 0.72);
    const p1 = fPt(mainCenterS + 14.5 * Math.cos(a), 14.5 * Math.sin(a), 0.10);
    emitArcStream(p0, p1, 20.0, 270, 1.04, 0.22, 0.50, (k / 12) * 0.85, 0.42);
  }

  // 3. 东西双翼 21m 舒展副峰（动态 16m..24m，与中央主峰构成典雅「山」字三峰）+ 各 8 束 14m 礼冠弧
  for (const rIdx of [0, 2]) {
    const cS = ringCenters[rIdx];
    const uAlong = cS / length;
    const p0 = fPt(cS, 0, 0.88);
    emitArcStream(p0, fPt(cS, 0, 0.10), 21.0, 2200, 1.12, 0.30, uAlong, rIdx === 0 ? 0.28 : 0.76, 0.52);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + 0.2;
      const ps = fPt(cS + 1.45 * Math.cos(a), 1.45 * Math.sin(a), 0.62);
      const pe = fPt(cS + 10.2 * Math.cos(a), 10.2 * Math.sin(a), 0.10);
      emitArcStream(ps, pe, 14.0, 165, 0.94, 0.34, uAlong, (k / 8) + (rIdx === 0 ? 0.1 : 0.6), 0.36);
    }
  }

  // 4. 三组双同心圆莲花喷环（中央外环 16×14.5m + 内环 12×19m；双副环外环 12×11m + 内环 8×14.5m）
  for (let rIdx = 0; rIdx < ringCenters.length; rIdx++) {
    const cS = ringCenters[rIdx];
    const isMain = rIdx === 1;
    const uAlong = cS / length;

    const outerCount = isMain ? 16 : 12;
    const outerApex = isMain ? 14.5 : 11.0;
    const outerPer = isMain ? 125 : 100;
    for (let k = 0; k < outerCount; k++) {
      const a = (k / outerCount) * Math.PI * 2;
      const p0 = fPt(cS + (outerRadius - 0.65) * Math.cos(a), (outerRadius - 0.65) * Math.sin(a), 0.45);
      const p1 = fPt(cS + 4.0 * Math.cos(a), 4.0 * Math.sin(a), 0.10);
      emitArcStream(p0, p1, outerApex, outerPer, isMain ? 0.92 : 0.84, 0.52, uAlong, (k / outerCount) + rIdx * 0.23, 0.28);
    }

    const innerCount = isMain ? 12 : 8;
    const innerApex = isMain ? 19.0 : 14.5;
    const innerPer = isMain ? 155 : 130;
    for (let k = 0; k < innerCount; k++) {
      const a = ((k + 0.5) / innerCount) * Math.PI * 2;
      const p0 = fPt(cS + (innerRadius - 0.65) * Math.cos(a), (innerRadius - 0.65) * Math.sin(a), 0.45);
      const p1 = fPt(cS + 2.4 * Math.cos(a), 2.4 * Math.sin(a), 0.10);
      emitArcStream(p0, p1, innerApex, innerPer, isMain ? 0.98 : 0.90, 0.58, uAlong, ((k + 0.5) / innerCount) + rIdx * 0.31, 0.32);
    }
  }

  // 5. 281.91m 全长舒展摇摆江面水幕（8.5m..14.5m 清爽弧浪）
  const curtainSlots = [];
  const totalBays = 48;
  for (let i = 1; i < totalBays; i++) {
    const s = (length * i) / totalBays;
    if (ringCenters.some((c) => Math.abs(c - s) < outerRadius + 1.6)) continue;
    curtainSlots.push(s);
  }
  const remainDrops = Math.max(0, DROP_COUNT - idx);
  const perWingJet = Math.max(36, Math.floor(remainDrops / Math.max(1, curtainSlots.length * 2)));
  for (let i = 0; i < curtainSlots.length && idx < DROP_COUNT; i++) {
    const s = curtainSlots[i];
    const uAlong = s / length;
    const waveH = 8.5 + 6.0 * (0.5 + 0.5 * Math.sin(uAlong * Math.PI * 5.0));
    const crossTarget = i % 2 === 0 ? -2.4 : 2.6;
    for (const side of [-1, 1]) {
      const p0 = fPt(s, side * (halfWidth - 0.15), 0.42);
      const p1 = fPt(s + (i % 3 - 1) * 1.4, side * crossTarget, 0.08);
      emitArcStream(p0, p1, waveH, perWingJet, 0.86, 0.85, uAlong, uAlong, 0.28);
    }
  }
  // 余量补入主峰轻盈顶冠水花
  if (idx < DROP_COUNT) {
    emitArcStream(mainOrigin, fPt(mainCenterS, 0, 0.10), 33.5, DROP_COUNT - idx, 1.04, 0.05, 0.50, 0.55, 0.68);
  }

  const dropGeo = new THREE.BufferGeometry();
  dropGeo.setAttribute('position', new THREE.BufferAttribute(dropPos, 3));
  dropGeo.setAttribute('aVelocity', new THREE.BufferAttribute(dropVel, 3));
  dropGeo.setAttribute('aMeta', new THREE.BufferAttribute(dropMeta, 4));
  dropGeo.setAttribute('aAxisParam', new THREE.BufferAttribute(dropAxis, 2));
  // 精确包围球覆盖 282m × 125m 宏伟百米空间，绝不误剔除
  const centerWorld = fPt(length * 0.5, 0, 52.0);
  dropGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(centerWorld[0], centerWorld[1], centerWorld[2]), 235.0);

  const dpr = typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
    ? Math.min(window.devicePixelRatio, 2.0)
    : 1.0;

  const dropUniforms = {
    uTime: { value: 0.0 },
    uWaterY: { value: waterY },
    uPixelRatio: { value: dpr },
    uNightFactor: { value: 0.0 },
    uSunsetFactor: { value: 0.0 },
  };
  const dropMat = new THREE.ShaderMaterial({
    name: 'MusicalFountainWaterDropsShader',
    vertexShader: FOUNTAIN_DROPS_VERTEX_SHADER,
    fragmentShader: FOUNTAIN_DROPS_FRAGMENT_SHADER,
    uniforms: dropUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });

  const waterDropsPoints = new THREE.Points(dropGeo, dropMat);
  waterDropsPoints.name = 'MusicalFountain_WaterParticles';
  waterDropsPoints.renderOrder = 4;
  waterDropsPoints.frustumCulled = false;

  // 6. 贴水轻盈飘浮水雾粒子（1,800 颗低矮薄雾，不遮挡水丝轮廓与天际线）
  const MIST_COUNT = 1800;
  const mistPos = new Float32Array(MIST_COUNT * 3);
  const mistParam = new Float32Array(MIST_COUNT * 4);
  const mistHue = new Float32Array(MIST_COUNT);

  for (let i = 0; i < MIST_COUNT; i++) {
    const o3 = i * 3;
    const o4 = i * 4;
    let s;
    let v;
    let baseH = 0.6;
    let riseH = 5.5;
    let sz = 3.6;

    if (i < 540) {
      // 中央主峰贴水轻雾
      const ang = rng() * Math.PI * 2;
      const rad = Math.sqrt(rng()) * (outerRadius + 2.5);
      s = mainCenterS + Math.cos(ang) * rad;
      v = Math.sin(ang) * rad;
      baseH = 0.8 + rng() * 9.0;
      riseH = 5.5 + rng() * 6.5;
      sz = 4.2 + rng() * 3.0;
    } else if (i < 980) {
      // 东西双副峰贴水轻雾
      const rIdx = i < 760 ? 0 : 2;
      const cS = ringCenters[rIdx];
      const ang = rng() * Math.PI * 2;
      const rad = Math.sqrt(rng()) * (outerRadius + 1.5);
      s = cS + Math.cos(ang) * rad;
      v = Math.sin(ang) * rad;
      baseH = 0.6 + rng() * 6.0;
      riseH = 4.5 + rng() * 5.0;
      sz = 3.8 + rng() * 2.5;
    } else {
      // 281.91m 全长江面薄纱水雾
      s = rng() * length;
      v = (rng() - 0.5) * halfWidth * 2.05;
      baseH = 0.35 + rng() * 2.6;
      riseH = 3.5 + rng() * 4.0;
      sz = 3.4 + rng() * 2.2;
    }

    const pt = fPt(s, v, baseH);
    mistPos[o3] = pt[0];
    mistPos[o3 + 1] = pt[1];
    mistPos[o3 + 2] = pt[2];

    mistParam[o4] = rng();
    mistParam[o4 + 1] = riseH;
    mistParam[o4 + 2] = sz;
    mistParam[o4 + 3] = Math.max(0, Math.min(1, s / length));
    mistHue[i] = rng();
  }

  const mistGeo = new THREE.BufferGeometry();
  mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPos, 3));
  mistGeo.setAttribute('aMistParam', new THREE.BufferAttribute(mistParam, 4));
  mistGeo.setAttribute('aHueSeed', new THREE.BufferAttribute(mistHue, 1));
  mistGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(centerWorld[0], centerWorld[1], centerWorld[2]), 235.0);

  const mistUniforms = {
    uTime: { value: 0.0 },
    uPixelRatio: { value: dpr },
    uNightFactor: { value: 0.0 },
    uSunsetFactor: { value: 0.0 },
  };
  const mistMat = new THREE.ShaderMaterial({
    name: 'MusicalFountainMistShader',
    vertexShader: FOUNTAIN_MIST_VERTEX_SHADER,
    fragmentShader: FOUNTAIN_MIST_FRAGMENT_SHADER,
    uniforms: mistUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });

  const mistPoints = new THREE.Points(mistGeo, mistMat);
  mistPoints.name = 'MusicalFountain_MistParticles';
  mistPoints.renderOrder = 5;
  mistPoints.frustumCulled = false;

  // 7. 高压泡沫核心光膜柱（3 柱合批 1 Draw Call, 288 tris）
  const coreSpireGeo = buildCoreSpireSheenGeometry(ringCenters, length, fPt, waterY);
  const coreSpireMat = new THREE.ShaderMaterial({
    name: 'MusicalFountainCoreSpireSheenShader',
    vertexShader: FOUNTAIN_CORE_SHEEN_VERTEX_SHADER,
    fragmentShader: FOUNTAIN_CORE_SHEEN_FRAGMENT_SHADER,
    uniforms: dropUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });
  const coreSpireMesh = new THREE.Mesh(coreSpireGeo, coreSpireMat);
  coreSpireMesh.name = 'MusicalFountain_CoreSpireSheen';
  coreSpireMesh.castShadow = false;
  coreSpireMesh.receiveShadow = false;
  coreSpireMesh.renderOrder = 3;
  coreSpireMesh.frustumCulled = false;
  // collision-allow-passthrough: translucent pressurized fountain water foam sheen
  coreSpireMesh.userData = {
    obstacle: false,
    walkable: false,
    skipOutline: true,
    skipAnimeOutline: true,
    noMerge: true,
    noTile: true,
    noCull: true,
  };

  // 8. 彻底关闭刺眼的 13 束高空冲天光柱（保留占位句柄兼容结构，始终隐藏 0 Draw Call，让夜空与马鞍山天际线纯净通透）
  const lightBeamsGeo = new THREE.BufferGeometry();
  const lightBeamsMat = new THREE.MeshBasicMaterial({ visible: false });
  const lightBeamsMesh = new THREE.Mesh(lightBeamsGeo, lightBeamsMat);
  lightBeamsMesh.name = 'MusicalFountain_LightBeams';
  lightBeamsMesh.visible = false;
  lightBeamsMesh.castShadow = false;
  lightBeamsMesh.receiveShadow = false;
  // collision-allow-passthrough: disabled volumetric beam placeholder
  lightBeamsMesh.userData = {
    obstacle: false,
    walkable: false,
    skipOutline: true,
    skipAnimeOutline: true,
    noMerge: true,
    noTile: true,
    noCull: true,
  };

  const lensGeo = new THREE.BufferGeometry();
  const xyz = [], along = [];
  const start = fPt(0, 0, 0), end = fPt(length, 0, 0);
  for (const p of lightMatrices) {
    xyz.push(p.x, p.y + 0.34, p.z);
    along.push(((p.x - start[0]) * (end[0] - start[0]) + (p.z - start[2]) * (end[2] - start[2])) / (length * length));
  }
  lensGeo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  lensGeo.setAttribute('aAlong', new THREE.Float32BufferAttribute(along, 1));
  const lensMat = new THREE.ShaderMaterial({
    uniforms: dropUniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float aAlong; varying float vAlong; uniform float uPixelRatio;
      void main(){
        vAlong=aAlong;
        vec4 mv=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(420./max(2.,-mv.z),2.0,7.5)*uPixelRatio;
      }`,
    fragmentShader: `
      varying float vAlong; uniform float uTime; uniform float uNightFactor;
      ${FOUNTAIN_CUE}
      void main(){
        float r=length(gl_PointCoord-.5);
        float alpha=(1.-smoothstep(.20,.5,r))*uNightFactor*0.78;
        if(alpha<.025) discard;
        gl_FragColor=vec4(showColor(vAlong,uTime)*0.94+.10*(1.-smoothstep(0.,.22,r)),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const lensPoints = new THREE.Points(lensGeo, lensMat);
  lensPoints.name = 'MusicalFountain_WaterlineLEDs';
  lensPoints.renderOrder = 4;

  // 模式联动：纯白膜隐藏动态水粒子/水丝芯，呈现雕塑级浮台模型；三渲二开启水舞（高空刺眼光柱永久关闭）
  let showFX = true;
  const syncMode = (mode) => {
    showFX = mode !== 'clay';
    coreSpireMesh.visible = showFX;
    waterDropsPoints.visible = showFX;
    mistPoints.visible = showFX;
    lensPoints.visible = showFX;
    lightBeamsMesh.visible = false;
  };
  syncMode(materialLib ? materialLib.mode : 'toon');
  const unsubMode =
    materialLib && typeof materialLib.onModeChange === 'function'
      ? materialLib.onModeChange(syncMode)
      : () => {};

  let currentTod = 'day';
  let elapsedAccum = 0.0;

  const setTimeOfDay = (tod) => {
    currentTod = tod === 'night' || tod === 'sunset' ? tod : 'day';
    const isNight = currentTod === 'night';
    const isSunset = currentTod === 'sunset';
    const nightF = isNight ? 1.0 : (isSunset ? 0.35 : 0.0);
    const sunsetF = isSunset ? 1.0 : 0.0;

    dropUniforms.uNightFactor.value = nightF;
    dropUniforms.uSunsetFactor.value = sunsetF;
    mistUniforms.uNightFactor.value = nightF;
    mistUniforms.uSunsetFactor.value = sunsetF;

    if (mistMat.blending !== THREE.NormalBlending) {
      mistMat.blending = THREE.NormalBlending;
      mistMat.needsUpdate = true;
    }
    return currentTod;
  };

  const update = (dt = 0.016, elapsed, timeOfDay, atmosphere) => {
    if (typeof elapsed === 'number' && Number.isFinite(elapsed)) {
      elapsedAccum = elapsed;
    } else if (typeof dt === 'number' && Number.isFinite(dt)) {
      elapsedAccum += Math.max(0, Math.min(dt, 0.1));
    }
    dropUniforms.uTime.value = elapsedAccum;
    mistUniforms.uTime.value = elapsedAccum;
    if (atmosphere) {
      const sunset = 1 - Math.abs(1 - atmosphere.palettePosition);
      dropUniforms.uNightFactor.value = mistUniforms.uNightFactor.value = atmosphere.nightGlow;
      dropUniforms.uSunsetFactor.value = mistUniforms.uSunsetFactor.value = sunset;
      currentTod = atmosphere.discreteTod;
    } else if (timeOfDay && timeOfDay !== currentTod) {
      setTimeOfDay(timeOfDay);
    }
    // 防外部空间分块误裁剪：每帧依据当前模式保持水丝核心显隐一致（高空刺眼光柱保持关闭）
    if (coreSpireMesh.visible !== showFX) coreSpireMesh.visible = showFX;
    if (lightBeamsMesh.visible) lightBeamsMesh.visible = false;
  };

  return {
    coreSpireMesh,
    waterDropsPoints,
    mistPoints,
    lensPoints,
    lightBeamsMesh,
    update,
    setTimeOfDay,
    dispose: () => {
      unsubMode();
      coreSpireGeo.dispose();
      coreSpireMat.dispose();
      lightBeamsGeo.dispose();
      lightBeamsMat.dispose();
      dropGeo.dispose();
      dropMat.dispose();
      lensGeo.dispose();
      lensMat.dispose();
      mistGeo.dispose();
      mistMat.dispose();
    },
    stats: {
      dropParticles: DROP_COUNT,
      mistParticles: MIST_COUNT,
      coreSpireTris: coreSpireGeo.index.count / 3,
      lightBeamTris: 0,
      drawCalls: 4,
    },
  };
}

// ---------------------------------------------------------------------------
// 4. 统一导出入口
// ---------------------------------------------------------------------------

/**
 * 构建风情港东夜市建筑群与 281.91m 江面音乐喷泉浮台双独立子组。
 * @param {object} datums resolveFengqingDatums(mapCtx) 统一基准标高
 * @param {object} mapCtx createMapContext(geometryData) 上下文
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @returns {THREE.Group} FengqingNightMarketAndFountainGroup
 */
export function createFengqingNightMarketAndFountain(datums, mapCtx, materialLib) {
  const resolvedDatums = datums || resolveFengqingDatums(mapCtx);
  const root = new THREE.Group();
  root.name = 'FengqingNightMarketAndFountainGroup';

  const eastNightMarket = buildEastNightMarketGroup(resolvedDatums, mapCtx, materialLib);
  const musicalFountain = buildMusicalFountainGroup(resolvedDatums, materialLib);

  root.add(eastNightMarket);
  root.add(musicalFountain);
  if (musicalFountain.userData) {
    root.userData.update = musicalFountain.userData.update;
    root.userData.setTimeOfDay = musicalFountain.userData.setTimeOfDay;
    root.userData.particleStats = musicalFountain.userData.particleStats;
  }
  return root;
}

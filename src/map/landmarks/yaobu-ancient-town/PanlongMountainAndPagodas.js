import * as THREE from 'three';
import {
  YAOBU_DEFAULT_DATUMS,
  resolveYaobuDatums,
  createCollector,
  addMeshWithEdges,
  createInstancedProps,
  pushSolidUpturnedRoof,
  pushLotusBalustrade,
  distToPolyline2D,
} from './YaobuKit.js';

/**
 * 阶段 4.3「窑埠古镇实景考证重塑」— 蟠龙山全山喀斯特浓密绿林 × 蟠龙双塔（蟠龙塔/文光塔）× 临江人工瀑布
 * （PanlongMountainAndPagodas.js）
 *
 * 严格对照 docs/references/real-photos/07-yaobu-panlongshan-grid.png 实景航拍与 DEM 实测地形：
 * - PanlongKarstForest：覆盖整座蟠龙山 park#342（X ∈ [700, 1415], Z ∈ [-40, 480], y >= 1.5m）
 *   及窑埠东侧喀斯特背景小山（X ∈ [1260, 1520], Z ∈ [-520, -200], y >= 3.0m），
 *   约 2,600–3,000 株 6.5~11.5m 宽多簇交叠三色调浓荫阔叶树冠（4 个 InstancedMesh 零额外 DrawCall），
 *   彻底消除白山绿点与东肩秃山，精准避让双塔、全部山间道路、建筑与瀑布崖面！
 * - PanlongTwinPagodas：西峰 32m 七层六角蟠龙塔 + 东峰 36m 七层八角文光塔，100% 实心封闭双面飞檐。
 * - PanlongCliffWaterfall：西麓崖壁有机切面喀斯特叠岩 + 湿润深灰岩背壁 + 双层透光碧水飞瀑水幕 +
 *   高于局部地形最高点 +0.75m 的整池清澈碧水潭 + 崖畔绿植，零地形穿插、零生硬方盒！
 *
 * 导出函数：export function createPanlongMountainAndPagodas(datums, mapCtx, materialLib, geometryData)
 * 返回独立命名根组 PanlongMountainGroup，内含 3 个独立子组：
 * 1. PanlongKarstForest
 * 2. PanlongTwinPagodas
 * 3. PanlongCliffWaterfall
 */

// ---------------------------------------------------------------------------
// 0. 精确坐标常量（全量核验 geometry.json 与 mapCtx.sampleHeight）
// ---------------------------------------------------------------------------

// 西峰·蟠龙塔（7 层六角古塔，塔高 32m，实心台基深埋 -6.5m）
const PANLONG_PAGODA_X = 878.0;
const PANLONG_PAGODA_Z = 39.0;
const PANLONG_PAGODA_H = 32.0;

// 东峰·文光塔（7 层八角古塔，塔高 36m，雄踞龙城阁正后方最高峰顶，实心台基深埋 -7.0m）
const WENGUANG_PAGODA_X = 1078.0;
const WENGUANG_PAGODA_Z = 160.0;
const WENGUANG_PAGODA_H = 36.0;

// 森林区 A：整座蟠龙山 park#342（含文光塔后方东肩全山脊）
const PANLONG_FOREST_BOX = Object.freeze({
  minX: 700.0,
  maxX: 1415.0,
  minZ: -40.0,
  maxZ: 480.0,
  minY: 1.5,
});

// 森林区 B：龙城阁正后方窑埠东侧喀斯特背景小山（消灭远景秃包）
const EAST_YAOBU_HILL_BOX = Object.freeze({
  minX: 1260.0,
  maxX: 1520.0,
  minZ: -520.0,
  maxZ: -200.0,
  minY: 3.0,
});

// 临江人工瀑布主跌水与水潭净空区（防止大树长进瀑布水幕与潭水里，但允许绿植紧贴崖畔夹拥）
const WATERFALL_EX_X0 = 778.0;
const WATERFALL_EX_X1 = 846.0;
const WATERFALL_EX_Z0 = 36.0;
const WATERFALL_EX_Z1 = 92.0;

// 兜底山间主要道路关键段（当未传入 geometryData 时仍确保林木严密避让）
const FALLBACK_MOUNTAIN_ROADS = Object.freeze([
  {
    halfWidth: 2.4,
    points: [
      [909.5, -68.2],
      [913.0, 20.0],
      [915.0, 140.0],
      [916.9, 303.9],
    ],
  },
  {
    halfWidth: 1.8,
    points: [
      [878.0, 34.9],
      [845.0, -5.0],
      [813.0, -44.3],
    ],
  },
  {
    halfWidth: 1.8,
    points: [
      [979.5, 54.7],
      [946.3, 144.0],
    ],
  },
  {
    halfWidth: 1.8,
    points: [
      [975.4, 40.3],
      [987.4, -12.2],
    ],
  },
  {
    halfWidth: 1.8,
    points: [
      [900.0, 243.3],
      [955.0, 186.0],
      [1007.0, 129.6],
    ],
  },
]);

// ---------------------------------------------------------------------------
// 1. 通用数学与几何辅助
// ---------------------------------------------------------------------------

/** 确定性伪随机哈希（零 Math.random，确保每次加载与截帧 100% 一致） */
function hash2D(ix, iz, salt = 0) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(salt, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967296;
}

function sampleMountainY(x, z, datums, mapCtx) {
  if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
    const v = mapCtx.sampleHeight(x, z);
    if (Number.isFinite(v)) return v;
  }
  if (datums && typeof datums.sampleGround === 'function') {
    const v = datums.sampleGround(x, z);
    if (Number.isFinite(v)) return v;
  }
  return YAOBU_DEFAULT_DATUMS.groundY;
}

/** 构造正 N 边形二维外环（+Y 俯视 CCW 顺序） */
function makeRegularPolyRing(cx, cz, radius, sides, angleOffset = 0) {
  const ring = [];
  for (let i = 0; i < sides; i++) {
    const ang = angleOffset - (i / sides) * Math.PI * 2;
    ring.push([cx + Math.cos(ang) * radius, cz + Math.sin(ang) * radius]);
  }
  return ring;
}

/** 构造不规则切面喀斯特天然岩石块（多边形变径棱台，实心封闭、绝非呆板方盒） */
function pushKarstBoulder(col, cx, cz, yBot, yTop, rx, rz, yaw = 0, seed = 1) {
  if (!col || yTop <= yBot + 0.1 || rx <= 0.1 || rz <= 0.1) return;
  const sides = 7;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const botRing = [];
  const topRing = [];
  const yTopArr = [];
  const midH = yTop - yBot;

  for (let i = 0; i < sides; i++) {
    const ang = -(i / sides) * Math.PI * 2;
    const jB = 0.84 + hash2D(i, seed, 3) * 0.32;
    const jT = 0.56 + hash2D(i, seed, 7) * 0.28;
    const bx = Math.cos(ang) * rx * jB;
    const bz = Math.sin(ang) * rz * jB;
    const tx = Math.cos(ang + 0.14) * rx * jT;
    const tz = Math.sin(ang + 0.14) * rz * jT;
    botRing.push([cx + bx * cosY + bz * sinY, cz - bx * sinY + bz * cosY]);
    topRing.push([cx + tx * cosY + tz * sinY, cz - tx * sinY + tz * cosY]);
    // 顶部切面轻微高低起伏，塑造真实喀斯特石灰岩崖石轮廓
    yTopArr.push(yTop - midH * (0.04 + hash2D(i, seed, 19) * 0.14));
  }
  col.pushPrism(botRing, yBot, topRing, yTopArr);
}

/** 批量将收集器装配为带折痕描边的 THREE.Mesh */
function flushCollectors(group, materialLib, entries) {
  for (const item of entries) {
    if (!item || !item.collector || item.collector.isEmpty()) continue;
    const geo = item.collector.toGeometry();
    if (!geo) continue;
    addMeshWithEdges(group, geo, materialLib.get(item.matKey), materialLib, {
      name: item.name,
      edges: item.edges !== false,
      softEdges: Boolean(item.softEdges),
      edgeAngle: item.edgeAngle ?? 26,
      castShadow: item.castShadow !== false,
      receiveShadow: item.receiveShadow !== false,
    });
  }
}

/** 提取蟠龙山与窑埠东山范围内的全部真实道路折线与建筑包围盒用于林木精准避让 */
function collectMountainObstacles(geometryData) {
  const roads = [];
  const buildingBoxes = [];
  const minX = Math.min(PANLONG_FOREST_BOX.minX, EAST_YAOBU_HILL_BOX.minX) - 25;
  const maxX = Math.max(PANLONG_FOREST_BOX.maxX, EAST_YAOBU_HILL_BOX.maxX) + 25;
  const minZ = Math.min(PANLONG_FOREST_BOX.minZ, EAST_YAOBU_HILL_BOX.minZ) - 25;
  const maxZ = Math.max(PANLONG_FOREST_BOX.maxZ, EAST_YAOBU_HILL_BOX.maxZ) + 25;

  if (geometryData && Array.isArray(geometryData.roads)) {
    for (let i = 0; i < geometryData.roads.length; i++) {
      const r = geometryData.roads[i];
      const pts = r && (r.path || r.points);
      if (!Array.isArray(pts) || pts.length < 2) continue;
      let touches = false;
      for (let k = 0; k < pts.length; k++) {
        const p = pts[k];
        if (p[0] >= minX && p[0] <= maxX && p[1] >= minZ && p[1] <= maxZ) {
          touches = true;
          break;
        }
      }
      if (!touches) continue;
      const halfWidth = Number.isFinite(r.width) ? Math.max(1.4, r.width * 0.5) : 1.6;
      roads.push({ halfWidth, points: pts });
    }
  } else {
    for (const r of FALLBACK_MOUNTAIN_ROADS) roads.push(r);
  }

  if (geometryData && Array.isArray(geometryData.buildings)) {
    for (let i = 0; i < geometryData.buildings.length; i++) {
      const b = geometryData.buildings[i];
      const ring = b && b.ring;
      if (!Array.isArray(ring) || ring.length < 3) continue;
      let bMinX = Infinity;
      let bMaxX = -Infinity;
      let bMinZ = Infinity;
      let bMaxZ = -Infinity;
      for (let k = 0; k < ring.length; k++) {
        const p = ring[k];
        if (p[0] < bMinX) bMinX = p[0];
        if (p[0] > bMaxX) bMaxX = p[0];
        if (p[1] < bMinZ) bMinZ = p[1];
        if (p[1] > bMaxZ) bMaxZ = p[1];
      }
      if (bMaxX >= minX && bMinX <= maxX && bMaxZ >= minZ && bMinZ <= maxZ) {
        buildingBoxes.push([bMinX - 3.2, bMaxX + 3.2, bMinZ - 3.2, bMaxZ + 3.2]);
      }
    }
  }

  return { roads, buildingBoxes };
}

// ---------------------------------------------------------------------------
// 2. 子组一：PanlongKarstForest（全蟠龙山 + 窑埠东山 ~2,700 株浓密交叠三色调翠绿林）
// ---------------------------------------------------------------------------

/**
 * 构建宽阔丰茂、低裙贴坡的多簇喀斯特阔叶树冠原型（零“白山绿点”稀疏感！）。
 * - 原型宽约 7.6m，低裙落于 localY = +0.25m 紧密贴覆喀斯特山坡，缩放 [0.88..1.52] -> 实宽 6.7~11.6m；
 * - 极精简低多边形（每个原型仅 36~44 面），~2,800 株仍高效流畅、仅 4 个 DrawCall！
 */
function createKarstCrownPrototype(variant = 0) {
  const col = createCollector();
  if (variant === 0) {
    // 宽幅浓荫大榕树多簇合冠（主穹冠 + 两侧饱满叶团，完全覆盖坡面）
    col.pushCylinder(0, 0.25, 0, 3.35, 3.85, 1.85, 6);
    col.pushCylinder(0, 2.10, 0, 3.85, 1.35, 2.15, 6);
    col.pushCylinder(1.85, 0.45, 0.95, 2.25, 2.05, 1.65, 5);
    col.pushCylinder(1.85, 2.10, 0.95, 2.05, 0.55, 1.25, 5);
    col.pushCylinder(-1.75, 0.35, -1.05, 2.15, 1.95, 1.55, 5);
    col.pushCylinder(-1.75, 1.90, -1.05, 1.95, 0.50, 1.15, 5);
  } else if (variant === 1) {
    // 双峰交错浓绿阔叶冠（自然起伏山林剪影）
    col.pushCylinder(-0.85, 0.25, 0.45, 3.15, 3.55, 1.85, 6);
    col.pushCylinder(-0.85, 2.10, 0.45, 3.55, 1.15, 2.05, 6);
    col.pushCylinder(1.55, 0.45, -0.75, 2.55, 2.75, 1.75, 5);
    col.pushCylinder(1.55, 2.20, -0.75, 2.75, 0.85, 1.55, 5);
  } else {
    // 晴光亮绿高挑山脊阔叶冠（丰富顶部受光翠绿层次）
    col.pushCylinder(0, 0.35, 0, 2.95, 3.45, 2.05, 6);
    col.pushCylinder(0, 2.40, 0, 3.45, 1.75, 2.15, 6);
    col.pushCylinder(0, 4.55, 0, 1.75, 0.45, 1.15, 5);
    col.pushCylinder(-1.45, 0.55, 0.85, 1.95, 1.65, 1.45, 5);
  }
  return col.toGeometry();
}

/** 树干原型：底端深埋 localY = -2.6m，顶入树冠 +2.2m，杜绝陡坡悬空 */
function createKarstTrunkPrototype() {
  const col = createCollector();
  col.pushCylinder(0, -2.6, 0, 0.46, 0.26, 4.8, 5);
  return col.toGeometry();
}

function buildPanlongKarstForest(datums, mapCtx, materialLib, geometryData) {
  const group = new THREE.Group();
  group.name = 'PanlongKarstForest';

  const { roads, buildingBoxes } = collectMountainObstacles(geometryData);

  const darkMatrices = [];
  const midMatrices = [];
  const lightMatrices = [];
  const trunkMatrices = [];

  const populateForestZone = (zone, step, zoneSalt) => {
    const cols = Math.floor((zone.maxX - zone.minX) / step);
    const rows = Math.floor((zone.maxZ - zone.minZ) / step);

    for (let ix = 0; ix <= cols; ix++) {
      for (let iz = 0; iz <= rows; iz++) {
        const jx = (hash2D(ix, iz, 11 + zoneSalt) - 0.5) * (step * 0.70);
        const jz = (hash2D(ix, iz, 23 + zoneSalt) - 0.5) * (step * 0.70);
        const x = zone.minX + ix * step + jx;
        const z = zone.minZ + iz * step + jz;

        if (x < zone.minX || x > zone.maxX || z < zone.minZ || z > zone.maxZ) continue;

        const y = sampleMountainY(x, z, datums, mapCtx);
        if (y < zone.minY) continue;

        // 紧贴双塔石砌观景台边缘外留足净空（11.2m / 12.2m，让浓密绿林一直簇拥到宝塔台基脚下！）
        if (Math.hypot(x - PANLONG_PAGODA_X, z - PANLONG_PAGODA_Z) < 11.2) continue;
        if (Math.hypot(x - WENGUANG_PAGODA_X, z - WENGUANG_PAGODA_Z) < 12.2) continue;

        // 留出西麓人工瀑布飞瀑水幕与碧水潭视野（周边崖畔由浓绿乔灌木自然夹拥）
        if (
          x >= WATERFALL_EX_X0 &&
          x <= WATERFALL_EX_X1 &&
          z >= WATERFALL_EX_Z0 &&
          z <= WATERFALL_EX_Z1
        ) {
          continue;
        }

        // 避让全部山间道路（保证树干绝不侵占道路，同时树冠自然垂荫路畔不留宽秃带）
        let hitRoad = false;
        for (let r = 0; r < roads.length; r++) {
          const rd = roads[r];
          if (distToPolyline2D(x, z, rd.points) < rd.halfWidth + 2.0) {
            hitRoad = true;
            break;
          }
        }
        if (hitRoad) continue;

        // 精准避让山脚与山腰建筑
        let hitBld = false;
        for (let b = 0; b < buildingBoxes.length; b++) {
          const bb = buildingBoxes[b];
          if (x >= bb[0] && x <= bb[1] && z >= bb[2] && z <= bb[3]) {
            hitBld = true;
            break;
          }
        }
        if (hitBld) continue;

        // 采样邻域低点，陡坡处适当沉锚使宽阔树冠裙边紧密抱坡不露缝！
        const yMinNeighbor = Math.min(
          y,
          sampleMountainY(x + 3.0, z, datums, mapCtx),
          sampleMountainY(x - 3.0, z, datums, mapCtx),
          sampleMountainY(x, z + 3.0, datums, mapCtx),
          sampleMountainY(x, z - 3.0, datums, mapCtx)
        );
        const anchorY = y - Math.min(1.65, Math.max(0.15, (y - yMinNeighbor) * 0.55));

        const rScale = hash2D(ix, iz, 37 + zoneSalt);
        const rTone = hash2D(ix, iz, 53 + zoneSalt);
        const rotY = hash2D(ix, iz, 71 + zoneSalt) * Math.PI * 2;
        // 冠径 6.7m ~ 11.6m（原型 ~7.6m，scale ∈ [0.88, 1.52]），在 8.8m 网格上形成连续交叠绿毯！
        const sx = 0.88 + rScale * 0.64;
        const sy = 0.86 + hash2D(ix, iz, 89 + zoneSalt) * 0.58;
        const sz = sx * (0.90 + hash2D(ix, iz, 97 + zoneSalt) * 0.20);

        const item = { x, y: anchorY, z, rotY, sx, sy, sz };
        trunkMatrices.push({
          x,
          y: anchorY,
          z,
          rotY,
          sx: Math.min(1.25, sx * 0.85),
          sy: 1.0,
          sz: Math.min(1.25, sz * 0.85),
        });

        // 深绿打底 + 翠绿中层 + 山脊受光浅绿高光（高度还原 07 航拍浓密翠绿山体！）
        const ridgeBias = Math.min(0.16, Math.max(0, (y - 32.0) / 300.0));
        const toneVal = rTone + ridgeBias;
        if (toneVal < 0.44) {
          darkMatrices.push(item);
        } else if (toneVal < 0.82) {
          midMatrices.push(item);
        } else {
          lightMatrices.push(item);
        }
      }
    }
  };

  // 全蟠龙山 park#342（9.8m 步长 + 6.7~11.6m 交叠大冠 -> ~2,550 株密林覆盖西峰、东峰及文光塔东肩全部山脊）
  populateForestZone(PANLONG_FOREST_BOX, 9.8, 0);
  // 龙城阁正后方窑埠东侧喀斯特背景小山（9.2m 步长 -> ~360 株密林彻底消灭窑埠视角秃山！）
  populateForestZone(EAST_YAOBU_HILL_BOX, 9.2, 409);

  const protoDark = createKarstCrownPrototype(0);
  const protoMid = createKarstCrownPrototype(1);
  const protoLight = createKarstCrownPrototype(2);
  const protoTrunk = createKarstTrunkPrototype();

  createInstancedProps(protoDark, materialLib.get('ybForestDark'), darkMatrices, 'PanlongForestCanopyDark', {
    group,
    castShadow: true,
    receiveShadow: true,
  });
  createInstancedProps(protoMid, materialLib.get('ybForestMid'), midMatrices, 'PanlongForestCanopyMid', {
    group,
    castShadow: true,
    receiveShadow: true,
  });
  createInstancedProps(protoLight, materialLib.get('fqFoliage'), lightMatrices, 'PanlongForestCanopyLight', {
    group,
    castShadow: true,
    receiveShadow: true,
  });
  createInstancedProps(protoTrunk, materialLib.get('ybTimberDark'), trunkMatrices, 'PanlongForestTrunks', {
    group,
    castShadow: false,
    receiveShadow: true,
  });

  group.userData.treeCount = trunkMatrices.length;
  return group;
}

// ---------------------------------------------------------------------------
// 3. 子组二：PanlongTwinPagodas（西峰 32m 七层六角蟠龙塔 + 东峰 36m 七层八角文光塔）
// ---------------------------------------------------------------------------

/**
 * 构建 100% 实心封闭 7 层阁楼式仿古宝塔（严格对照 07-yaobu-panlongshan-grid.png 瘦削挺拔剪影）：
 * - 山顶实心石砌挡土台基（深插 -6.5m/-7.0m 防陡坡悬空）+ 莲花望柱环台白石护栏 + 须弥塔座；
 * - 7 层逐级柔和收分砖石塔身（暖灰砖 + 暖黄米壁龛 + 深木拱形佛龛窗 + 红棕原木平座栏杆）
 *   配 7 层实心双面深炭青瓦翘角出檐（pushSolidUpturnedRoof）；
 * - 顶部青铜与鎏金细刹顶（相轮 + 宝珠 + 刹尖），精确命中目标总高 totalHeight！
 */
function emitSevenStoryPagoda(cols, opts) {
  const {
    cx,
    cz,
    groundY,
    sides,
    totalHeight,
    baseRadius,
    buryDepth,
    yaw = 0,
  } = opts;

  const {
    cBrick,
    cStoneLight,
    cStoneWarm,
    cWallCream,
    cTimberRed,
    cTimberDark,
    cTileDark,
    cRidgeWhite,
    cGold,
  } = cols;

  // 与 pushSolidUpturnedRoof 保持 100% 一致的起始角，确保檐角与塔身棱角严丝合缝对齐！
  const startAng = sides % 2 === 0 ? Math.PI / sides : -Math.PI * 0.5;
  const baseBuryY = groundY - buryDepth;

  // --- 3.1 山顶实心石砌观景台基（深埋 -6.5m / -7.0m 彻底消除陡坡露脚）---
  const terraceH = 1.65;
  const terraceY = groundY + terraceH;
  const terraceR = baseRadius * 1.92;
  const outerRing = makeRegularPolyRing(cx, cz, terraceR, sides, startAng);
  const copingRing = makeRegularPolyRing(cx, cz, terraceR + 0.24, sides, startAng);

  cBrick.pushExtrudedPolygon(outerRing, baseBuryY, terraceY - 0.18);
  cStoneLight.pushExtrudedPolygon(copingRing, terraceY - 0.18, terraceY);

  // 环台白石莲花望柱护栏
  const railRing = makeRegularPolyRing(cx, cz, terraceR - 0.26, sides, startAng);
  pushLotusBalustrade(cStoneLight, railRing, terraceY, {
    height: 0.92,
    postSpacing: 2.3,
    postWidth: 0.22,
    closed: true,
    finialCollector: cStoneWarm,
  });

  // 须弥石座
  const pedH = 1.15;
  const towerBaseY = terraceY + pedH;
  cStoneWarm.pushExtrudedPolygon(makeRegularPolyRing(cx, cz, baseRadius * 1.32, sides, startAng), terraceY, terraceY + 0.36);
  cBrick.pushExtrudedPolygon(makeRegularPolyRing(cx, cz, baseRadius * 1.18, sides, startAng), terraceY + 0.36, terraceY + 0.86);
  cStoneLight.pushExtrudedPolygon(makeRegularPolyRing(cx, cz, baseRadius * 1.28, sides, startAng), terraceY + 0.86, towerBaseY);

  // --- 3.2 七层瘦削挺拔古塔主体（逐层收分 + 拱形佛龛窗 + 平座木栏 + 实心深炭青瓦翘角飞檐）---
  const storyCount = 7;
  const spireH = totalHeight * 0.105;
  const crownRoofH = totalHeight * 0.082;
  const storiesTotalH = totalHeight - (towerBaseY - groundY) - spireH - crownRoofH;

  const weights = [1.26, 1.12, 1.04, 0.98, 0.93, 0.87, 0.80];
  const wSum = weights.reduce((a, b) => a + b, 0);

  let curY = towerBaseY;
  for (let k = 0; k < storyCount; k++) {
    const storyH = (storiesTotalH * weights[k]) / wSum;
    const t = k / (storyCount - 1);
    const tNext = Math.min(1, (k + 1) / (storyCount - 1));
    const r = baseRadius * (1.0 - 0.44 * Math.pow(t, 0.92));
    const rNext = baseRadius * (1.0 - 0.44 * Math.pow(tNext, 0.92));
    const isTop = k === storyCount - 1;

    const eaveY = curY + storyH * 0.72;
    const roofH = isTop ? crownRoofH : storyH * 0.36;

    // 1) 实心封闭多边形砖石塔芯
    const shaftTopY = isTop ? eaveY + 0.35 : curY + storyH + 0.30;
    const shaftRing = makeRegularPolyRing(cx, cz, r, sides, startAng);
    cWallCream.pushExtrudedPolygon(shaftRing, curY, shaftTopY);

    // 2) 各棱角竖向青灰砖角柱
    const cornerR = Math.max(0.14, r * 0.075);
    for (let s = 0; s < sides; s++) {
      const ang = startAng - (s / sides) * Math.PI * 2;
      const vx = cx + Math.cos(ang) * r;
      const vz = cz + Math.sin(ang) * r;
      cBrick.pushCylinder(vx, curY, vz, cornerR, cornerR * 0.94, eaveY - curY + 0.12, 6);
    }

    // 3) 各面拱形佛龛窗（实心深木凹框 + 红棕木格，零单面透空）
    const apothem = r * Math.cos(Math.PI / sides);
    const edgeLen = 2 * r * Math.sin(Math.PI / sides);
    const winW = Math.max(0.52, edgeLen * 0.34);
    const winH = Math.max(0.95, (eaveY - curY) * 0.56);
    const winBotY = curY + (eaveY - curY) * 0.16;

    for (let s = 0; s < sides; s++) {
      if (k > 0 && (s + k) % 2 === 1 && sides === 8) continue;
      const a0 = startAng - (s / sides) * Math.PI * 2;
      const a1 = startAng - ((s + 1) / sides) * Math.PI * 2;
      const aMid = (a0 + a1) * 0.5;
      const nx = Math.cos(aMid);
      const nz = Math.sin(aMid);
      const faceYaw = Math.atan2(-nz, nx);
      const fx = cx + nx * (apothem + 0.04);
      const fz = cz + nz * (apothem + 0.04);

      cBrick.pushBox(fx, winBotY + winH * 0.5, fz, 0.14, winH + 0.18, winW + 0.20, faceYaw);
      cTimberDark.pushBox(fx + nx * 0.04, winBotY + winH * 0.48, fz + nz * 0.04, 0.10, winH, winW, faceYaw);
      cTimberRed.pushBox(fx + nx * 0.08, winBotY + winH * 0.48, fz + nz * 0.08, 0.06, winH - 0.14, 0.07, faceYaw);
      cTimberRed.pushBox(fx + nx * 0.08, winBotY + winH * 0.52, fz + nz * 0.08, 0.06, 0.07, winW - 0.12, faceYaw);
    }

    // 4) 二至七层平座回廊（深褐托台 + 红棕原木矮栏杆）
    if (k > 0) {
      const balR = r + 0.42;
      cTimberDark.pushExtrudedPolygon(makeRegularPolyRing(cx, cz, balR, sides, startAng), curY - 0.06, curY + 0.12);
      const balPts = makeRegularPolyRing(cx, cz, balR - 0.08, sides, startAng);
      for (let s = 0; s < sides; s++) {
        const a = balPts[s];
        const b = balPts[(s + 1) % sides];
        const mx = (a[0] + b[0]) * 0.5;
        const mz = (a[1] + b[1]) * 0.5;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const eYaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
        cTimberRed.pushBox(mx, curY + 0.62, mz, len, 0.09, 0.10, eYaw);
        cTimberRed.pushBox(mx, curY + 0.36, mz, len - 0.12, 0.32, 0.05, eYaw);
        cTimberDark.pushCylinder(a[0], curY + 0.10, a[1], 0.07, 0.065, 0.60, 6);
      }
    }

    // 5) 檐下红棕斗拱托带 + 100% 实心双面深炭青瓦翘角出檐
    cTimberRed.pushExtrudedPolygon(makeRegularPolyRing(cx, cz, r + 0.28, sides, startAng), eaveY - 0.24, eaveY + 0.04);

    const roofSpan = r * 2 * (isTop ? 1.56 : 1.48);
    const topSpan = isTop ? 0.0 : rNext * 2 * 1.05;
    pushSolidUpturnedRoof(
      cTileDark,
      cx,
      cz,
      roofSpan,
      roofSpan,
      eaveY,
      topSpan,
      topSpan,
      roofH,
      yaw,
      {
        sides,
        cornerLift: isTop ? 0.56 : 0.44 - t * 0.12,
        cornerFlare: 0.28,
        thickness: 0.20,
        curveSteps: 3,
        edgeSubdiv: 3,
        ridgeCollector: cRidgeWhite,
        ridgeSize: Math.max(0.11, 0.15 - t * 0.04),
      }
    );

    if (isTop) {
      curY = eaveY + roofH + 0.20;
    } else {
      curY += storyH;
    }
  }

  // --- 3.3 顶部青铜与鎏金细塔刹 ---
  const targetTipY = groundY + totalHeight;
  const actualSpireH = Math.max(2.2, targetTipY - curY);
  cTimberDark.pushCylinder(cx, curY - 0.08, cz, 0.56, 0.36, actualSpireH * 0.16, sides);
  cGold.pushCylinder(cx, curY + actualSpireH * 0.14, cz, 0.38, 0.28, actualSpireH * 0.12, 10);
  for (let d = 0; d < 5; d++) {
    const dy = curY + actualSpireH * (0.28 + d * 0.075);
    const dr = 0.38 - d * 0.042;
    cTimberDark.pushCylinder(cx, dy, cz, dr, dr * 0.92, actualSpireH * 0.036, 10);
  }
  cTimberDark.pushCylinder(cx, curY + actualSpireH * 0.24, cz, 0.11, 0.07, actualSpireH * 0.44, 8);
  cGold.pushCylinder(cx, curY + actualSpireH * 0.66, cz, 0.18, 0.26, actualSpireH * 0.08, 10);
  cGold.pushCylinder(cx, curY + actualSpireH * 0.74, cz, 0.26, 0.025, actualSpireH * 0.26, 10);
}

function buildPanlongTwinPagodas(datums, mapCtx, materialLib) {
  const group = new THREE.Group();
  group.name = 'PanlongTwinPagodas';

  const cols = {
    cBrick: createCollector(),
    cStoneLight: createCollector(),
    cStoneWarm: createCollector(),
    cWallCream: createCollector(),
    cTimberRed: createCollector(),
    cTimberDark: createCollector(),
    cTileDark: createCollector(),
    cRidgeWhite: createCollector(),
    cGold: createCollector(),
  };

  // 西峰·蟠龙塔（7 层六角，(878.0, 39.0)，高 32m，深埋 -6.5m）
  const panlongGroundY = sampleMountainY(PANLONG_PAGODA_X, PANLONG_PAGODA_Z, datums, mapCtx);
  emitSevenStoryPagoda(cols, {
    cx: PANLONG_PAGODA_X,
    cz: PANLONG_PAGODA_Z,
    groundY: panlongGroundY,
    sides: 6,
    totalHeight: PANLONG_PAGODA_H,
    baseRadius: 4.15,
    buryDepth: 6.5,
    yaw: 0,
  });

  // 东峰·文光塔（7 层八角，(1078.0, 160.0)，高 36m，深埋 -7.0m）
  const wenguangGroundY = sampleMountainY(WENGUANG_PAGODA_X, WENGUANG_PAGODA_Z, datums, mapCtx);
  emitSevenStoryPagoda(cols, {
    cx: WENGUANG_PAGODA_X,
    cz: WENGUANG_PAGODA_Z,
    groundY: wenguangGroundY,
    sides: 8,
    totalHeight: WENGUANG_PAGODA_H,
    baseRadius: 4.85,
    buryDepth: 7.0,
    yaw: 0,
  });

  flushCollectors(group, materialLib, [
    { name: 'PanlongPagodasBrick', collector: cols.cBrick, matKey: 'ybGreyBrick' },
    { name: 'PanlongPagodasStoneLight', collector: cols.cStoneLight, matKey: 'ybStoneLight' },
    { name: 'PanlongPagodasStoneWarm', collector: cols.cStoneWarm, matKey: 'ybStoneWarm' },
    { name: 'PanlongPagodasWallCream', collector: cols.cWallCream, matKey: 'ybWallCream' },
    { name: 'PanlongPagodasTimberRed', collector: cols.cTimberRed, matKey: 'ybTimberRed' },
    { name: 'PanlongPagodasTimberDark', collector: cols.cTimberDark, matKey: 'ybTimberDark' },
    { name: 'PanlongPagodasTileRoofs', collector: cols.cTileDark, matKey: 'ybTileDark', softEdges: true, edgeAngle: 28 },
    { name: 'PanlongPagodasWhiteRidges', collector: cols.cRidgeWhite, matKey: 'ybRidgeWhite', softEdges: true },
    { name: 'PanlongPagodasGoldSpire', collector: cols.cGold, matKey: 'ybGold', softEdges: true },
  ]);

  return group;
}

// ---------------------------------------------------------------------------
// 4. 子组三：PanlongCliffWaterfall（西麓有机喀斯特叠岩瀑布 + 整池清澈高抬碧水潭 + 崖畔灌木）
// ---------------------------------------------------------------------------

/**
 * 压入一段带真实厚度与柔和外凸弧线的实心飞瀑水幕（零单面纸片！）。
 */
function pushWaterfallRibbon(col, xTop, yTop, xBot, yBot, zCenter, width, thick = 0.50, steps = 6) {
  const hz = width * 0.5;
  const frontPts = [];
  const backPts = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const xCurve = xTop + (xBot - xTop) * Math.pow(u, 0.78);
    const yCurve = yTop + (yBot - yTop) * Math.pow(u, 1.15);
    frontPts.push([xCurve - thick * 0.5, yCurve]);
    backPts.push([xCurve + thick * 0.5, yCurve]);
  }

  for (let i = 0; i < steps; i++) {
    const f0 = frontPts[i];
    const f1 = frontPts[i + 1];
    const b0 = backPts[i];
    const b1 = backPts[i + 1];
    const z0 = zCenter - hz;
    const z1 = zCenter + hz;

    col.pushQuad([f0[0], f0[1], z0], [f0[0], f0[1], z1], [f1[0], f1[1], z1], [f1[0], f1[1], z0], [-1, 0.25, 0]);
    col.pushQuad([b0[0], b0[1], z1], [b0[0], b0[1], z0], [b1[0], b1[1], z0], [b1[0], b1[1], z1], [1, -0.25, 0]);
    col.pushQuad([b0[0], b0[1], z0], [f0[0], f0[1], z0], [f1[0], f1[1], z0], [b1[0], b1[1], z0], [0, 0, -1]);
    col.pushQuad([f0[0], f0[1], z1], [b0[0], b0[1], z1], [b1[0], b1[1], z1], [f1[0], f1[1], z1], [0, 0, 1]);
  }
  const z0 = zCenter - hz;
  const z1 = zCenter + hz;
  col.pushQuad(
    [frontPts[0][0], frontPts[0][1], z0],
    [backPts[0][0], backPts[0][1], z0],
    [backPts[0][0], backPts[0][1], z1],
    [frontPts[0][0], frontPts[0][1], z1],
    [0, 1, 0]
  );
  col.pushQuad(
    [frontPts[steps][0], frontPts[steps][1], z1],
    [backPts[steps][0], backPts[steps][1], z1],
    [backPts[steps][0], backPts[steps][1], z0],
    [frontPts[steps][0], frontPts[steps][1], z0],
    [0, -1, 0]
  );
}

/** 崖畔点景喀斯特低矮灌木丛（与山林配色浑然一体） */
function pushCliffShrub(col, cx, yBase, cz, radius, height, seed = 1) {
  const r1 = radius * (0.85 + hash2D(seed, 1, 5) * 0.25);
  col.pushCylinder(cx, yBase - 0.4, cz, r1 * 0.92, r1, height * 0.55, 6);
  col.pushCylinder(cx, yBase - 0.4 + height * 0.55, cz, r1, r1 * 0.35, height * 0.48, 6);
  col.pushCylinder(cx + r1 * 0.52, yBase - 0.3, cz + r1 * 0.38, r1 * 0.65, r1 * 0.52, height * 0.52, 5);
}

function buildPanlongCliffWaterfall(datums, mapCtx, materialLib) {
  const group = new THREE.Group();
  group.name = 'PanlongCliffWaterfall';

  const cRockDark = createCollector();
  const cRockWarm = createCollector();
  const cStoneLight = createCollector();
  const cPoolWater = createCollector();
  const cWaterJet = createCollector();
  const cShrubDark = createCollector();
  const cShrubMid = createCollector();

  // --- 4.1 精确采样整个山脚水潭范围 X ∈ [780, 800], Z ∈ [38, 90] 的真实最高地形点！---
  // 水池移至坡脚平缓台地并抬升至局部最高地形 +0.75m，深埋围堰至 -2.2m，彻底杜绝米白斜坡吞噬水潭！
  const poolX0 = 780.5;
  const poolX1 = 799.5;
  const poolZ0 = 38.0;
  const poolZ1 = 90.0;
  let poolMaxTerrainY = -Infinity;
  for (let x = poolX0; x <= poolX1 + 2.0; x += 1.0) {
    for (let z = poolZ0; z <= poolZ1; z += 2.0) {
      const ty = sampleMountainY(x, z, datums, mapCtx);
      if (ty > poolMaxTerrainY) poolMaxTerrainY = ty;
    }
  }
  const poolWaterY = Math.max(6.2, poolMaxTerrainY + 0.85); // 高于全池最高地形 +85cm，整池碧水 100% 完整可见！
  const poolFloorY = poolWaterY - 0.65;
  const poolRimY = poolWaterY + 0.42;
  const poolBuryY = -2.4;

  // 采样上层与中层叠崖高度（同样确保高于局部坡面不穿地形）
  let midMaxY = -Infinity;
  for (let z = 42; z <= 86; z += 4) {
    const y = sampleMountainY(821.0, z, datums, mapCtx);
    if (y > midMaxY) midMaxY = y;
  }
  const midLedgeY = Math.max(19.2, midMaxY + 0.6);

  let crestMaxY = -Infinity;
  for (let z = 44; z <= 84; z += 4) {
    const y = sampleMountainY(840.0, z, datums, mapCtx);
    if (y > crestMaxY) crestMaxY = y;
  }
  const crestY = Math.max(31.5, crestMaxY + 0.5);

  // --- 4.2 实心高抬山脚碧水潭与自然叠石池堰（整池无遮挡、无地形穿插！）---
  // 1) 实心池底整板深埋至 -2.4m
  cRockWarm.pushAABB(poolX0 + 0.8, poolBuryY, poolZ0 + 0.8, poolX1 + 2.5, poolFloorY, poolZ1 - 0.8);
  // 2) 西沿弧折挡水观瀑堰墙 + 浅石压顶（外侧自然错落贴坡巨石过渡，彻底消除生硬长方条！）
  cRockDark.pushAABB(poolX0 - 0.6, poolBuryY, poolZ0 + 0.4, poolX0 + 1.4, poolRimY, poolZ1 - 0.4);
  cRockDark.pushAABB(poolX0 - 0.6, poolBuryY, poolZ0 - 0.8, poolX1 + 2.8, poolRimY + 0.2, poolZ0 + 1.4);
  cRockDark.pushAABB(poolX0 - 0.6, poolBuryY, poolZ1 - 1.4, poolX1 + 2.8, poolRimY + 0.2, poolZ1 + 0.8);
  cStoneLight.pushAABB(poolX0 - 0.8, poolRimY, poolZ0 + 0.2, poolX0 + 1.5, poolRimY + 0.22, poolZ1 - 0.2);
  cStoneLight.pushAABB(poolX0 - 0.8, poolRimY + 0.2, poolZ0 - 1.0, poolX1 + 3.0, poolRimY + 0.40, poolZ0 + 1.5);
  cStoneLight.pushAABB(poolX0 - 0.8, poolRimY + 0.2, poolZ1 - 1.5, poolX1 + 3.0, poolRimY + 0.40, poolZ1 + 1.0);

  // 3) 整池清澈碧水镜面（高出池底 +65cm，高出全区最高地形 +78cm -> 100% 澄澈透亮零穿模！）
  cPoolWater.pushAABB(poolX0 + 1.3, poolFloorY + 0.08, poolZ0 + 1.3, poolX1 + 1.5, poolWaterY, poolZ1 - 1.3);

  // 4) 水潭边缘与潭中天然切面喀斯特景石 + 翠绿水畔灌木（完全取代生硬方盒！）
  const poolBoulders = [
    [poolX0 - 0.8, 41.5, 2.8, 3.2, 2.2, 0.3],
    [poolX0 - 1.1, 53.0, 2.4, 2.6, 1.9, -0.4],
    [poolX0 - 0.9, 68.5, 2.6, 3.0, 2.1, 0.5],
    [poolX0 - 1.0, 84.5, 2.9, 3.4, 2.4, -0.2],
    [790.5, 49.5, 2.6, 2.4, 1.6, 0.6], // 潭中景石 1
    [792.0, 75.0, 2.8, 2.5, 1.8, -0.5], // 潭中景石 2
    [788.0, 36.2, 3.6, 4.2, 3.2, 0.25], // 北池角叠岩
    [789.0, 91.8, 3.8, 4.4, 3.4, -0.22], // 南池角叠岩
  ];
  for (let i = 0; i < poolBoulders.length; i++) {
    const [bx, bz, rx, rz, h, yaw] = poolBoulders[i];
    pushKarstBoulder(i % 2 === 0 ? cRockDark : cRockWarm, bx, bz, poolBuryY, poolWaterY + h * 0.72, rx, rz, yaw, 100 + i);
  }

  // --- 4.3 湿润深灰喀斯特斜崖背壁 + 有机切面叠岩挑台（彻底取代生硬灰方盒！）---
  // 东侧下段与上段斜坡暗岩背壁（紧贴瀑布水幕后侧，让透光水流映衬在深灰湿润岩壁上，绝不露米白素土！）
  for (let z = 40; z <= 88; z += 5.5) {
    // 下段跌水背壁阶梯岩块
    pushKarstBoulder(cRockDark, 804.5, z, poolBuryY, poolWaterY + 3.2, 5.2, 4.4, (z % 3) * 0.25, 200 + Math.round(z));
    pushKarstBoulder(cRockWarm, 811.5, z + 1.5, poolBuryY + 2.0, (poolWaterY + midLedgeY) * 0.52 + 1.2, 5.6, 4.6, -0.22, 230 + Math.round(z));
    // 上段跌水背壁阶梯岩块
    pushKarstBoulder(cRockDark, 829.5, z, midLedgeY - 7.0, (midLedgeY + crestY) * 0.50 + 0.8, 5.4, 4.5, 0.18, 260 + Math.round(z));
  }

  // 中层跌水承接叠岩挑台与碧水浅潭（X ∈ [815, 830], Z ∈ [40, 88]）
  cRockDark.pushAABB(816.5, midLedgeY - 8.0, 41.0, 830.5, midLedgeY - 0.15, 87.0);
  cPoolWater.pushAABB(816.8, midLedgeY - 0.20, 42.5, 828.5, midLedgeY + 0.28, 85.5);
  // 顶层堰口蓄水石槽与清澈水带（X ∈ [834, 845], Z ∈ [43, 85]）
  cRockDark.pushAABB(835.5, crestY - 8.0, 43.0, 846.0, crestY - 0.15, 85.0);
  cPoolWater.pushAABB(835.8, crestY - 0.20, 44.5, 844.8, crestY + 0.26, 83.5);

  // 错落切面喀斯特天然岩峰群（取代原先左右生硬方盒，分水岩礁 + 南北自然悬崖巨石）
  const cliffCrags = [
    // 上层堰口南北自然叠石崖肩
    [836.5, 40.2, 5.4, 5.2, crestY - 9.0, crestY + 3.4, 0.35],
    [834.0, 35.8, 4.6, 4.8, crestY - 10.0, crestY + 1.8, -0.25],
    [836.5, 87.8, 5.6, 5.4, crestY - 9.0, crestY + 3.6, -0.32],
    [834.0, 92.4, 4.8, 4.8, crestY - 10.0, crestY + 1.9, 0.28],
    // 中层挑台南北自然峭崖岩群
    [817.5, 38.0, 5.8, 5.4, midLedgeY - 10.0, midLedgeY + 4.2, 0.42],
    [814.5, 33.5, 4.8, 4.6, midLedgeY - 11.0, midLedgeY + 2.1, -0.18],
    [817.5, 90.0, 6.0, 5.6, midLedgeY - 10.0, midLedgeY + 4.4, -0.38],
    [814.5, 94.5, 4.9, 4.8, midLedgeY - 11.0, midLedgeY + 2.2, 0.22],
    // 中层瀑布中央三组自然分水切面岩礁（把飞瀑劈成灵动多股）
    [816.2, 54.5, 3.6, 3.2, midLedgeY - 5.5, midLedgeY + 2.6, 0.55],
    [816.5, 67.5, 3.8, 3.4, midLedgeY - 5.5, midLedgeY + 2.9, -0.45],
    [816.2, 79.0, 3.4, 3.0, midLedgeY - 5.5, midLedgeY + 2.3, 0.30],
    // 上层中央分水小岩礁
    [835.2, 60.5, 3.0, 2.8, crestY - 5.5, crestY + 1.8, -0.40],
    [835.2, 74.0, 3.0, 2.8, crestY - 5.5, crestY + 1.9, 0.45],
  ];
  for (let i = 0; i < cliffCrags.length; i++) {
    const [cx, cz, rx, rz, y0, y1, yaw] = cliffCrags[i];
    pushKarstBoulder(i % 3 === 1 ? cRockWarm : cRockDark, cx, cz, y0, y1, rx, rz, yaw, 300 + i);
  }

  // --- 4.4 崖畔、岩礁与池边翠绿喀斯特灌木（让瀑布与浓密绿山无缝融合！）---
  const shrubSpecs = [
    [837.0, crestY + 2.8, 39.5, 2.6, 2.8],
    [834.5, crestY + 1.4, 35.2, 2.4, 2.5],
    [837.0, crestY + 3.0, 88.5, 2.8, 3.0],
    [834.5, crestY + 1.6, 93.0, 2.5, 2.6],
    [818.0, midLedgeY + 3.6, 37.5, 2.9, 3.2],
    [815.0, midLedgeY + 1.6, 33.2, 2.5, 2.6],
    [818.0, midLedgeY + 3.8, 90.5, 3.0, 3.3],
    [815.0, midLedgeY + 1.8, 94.8, 2.6, 2.8],
    [816.4, midLedgeY + 2.2, 54.5, 1.8, 2.0], // 分水岩礁顶小灌木
    [816.7, midLedgeY + 2.5, 67.5, 2.0, 2.1],
    [835.4, crestY + 1.5, 60.5, 1.6, 1.8],
    [788.0, poolWaterY + 2.0, 35.8, 2.4, 2.4], // 潭北角翠绿丛
    [789.0, poolWaterY + 2.2, 92.2, 2.5, 2.5], // 潭南角翠绿丛
    [779.2, poolWaterY + 1.0, 41.2, 1.9, 1.8],
    [779.2, poolWaterY + 1.0, 85.0, 2.0, 1.9],
  ];
  for (let i = 0; i < shrubSpecs.length; i++) {
    const [sx, sy, sz, sr, sh] = shrubSpecs[i];
    pushCliffShrub(i % 2 === 0 ? cShrubDark : cShrubMid, sx, sy, sz, sr, sh, 400 + i);
  }

  // --- 4.5 双层错落碧水内芯 + 阶梯白沫飞瀑水幕（cbdPlazaWater 内核 + fqWaterJet 表层白浪）---
  const upperRibbons = [
    { z: 48.0, w: 7.4 },
    { z: 55.8, w: 5.2 },
    { z: 66.8, w: 7.8 },
    { z: 79.6, w: 7.0 },
  ];
  for (const rb of upperRibbons) {
    // 碧蓝流水内核（稍退 0.35m）+ 半透明飞瀑白浪表层
    pushWaterfallRibbon(cPoolWater, 835.4, crestY + 0.12, 818.8, midLedgeY + 0.08, rb.z, rb.w * 0.92, 0.36, 6);
    pushWaterfallRibbon(cWaterJet, 834.9, crestY + 0.16, 818.2, midLedgeY + 0.14, rb.z, rb.w, 0.52, 6);
    // 中层跌水冲激多团白沫水雾
    cWaterJet.pushCylinder(817.6, midLedgeY + 0.08, rb.z, rb.w * 0.44, rb.w * 0.24, 1.55, 8);
    cWaterJet.pushCylinder(816.8, midLedgeY + 0.12, rb.z - rb.w * 0.22, rb.w * 0.28, rb.w * 0.14, 1.15, 7);
    cWaterJet.pushCylinder(816.8, midLedgeY + 0.12, rb.z + rb.w * 0.22, rb.w * 0.28, rb.w * 0.14, 1.15, 7);
  }

  const lowerRibbons = [
    { z: 46.2, w: 7.8 },
    { z: 60.8, w: 6.4 },
    { z: 73.2, w: 5.8 },
    { z: 84.2, w: 6.6 },
  ];
  for (const rb of lowerRibbons) {
    pushWaterfallRibbon(cPoolWater, 816.2, midLedgeY + 0.10, 796.8, poolWaterY - 0.10, rb.z, rb.w * 0.92, 0.40, 7);
    pushWaterfallRibbon(cWaterJet, 815.6, midLedgeY + 0.18, 796.0, poolWaterY - 0.02, rb.z, rb.w, 0.58, 7);
    // 山脚碧水潭澎湃浪花白沫群
    cWaterJet.pushCylinder(795.2, poolWaterY - 0.04, rb.z, rb.w * 0.48, rb.w * 0.26, 1.85, 8);
    cWaterJet.pushCylinder(793.8, poolWaterY - 0.04, rb.z - rb.w * 0.25, rb.w * 0.30, rb.w * 0.15, 1.35, 7);
    cWaterJet.pushCylinder(793.8, poolWaterY - 0.04, rb.z + rb.w * 0.25, rb.w * 0.30, rb.w * 0.15, 1.35, 7);
  }

  flushCollectors(group, materialLib, [
    { name: 'PanlongWaterfallCliffRock', collector: cRockDark, matKey: 'ybGreyBrick', softEdges: true, edgeAngle: 28 },
    { name: 'PanlongWaterfallRockLedge', collector: cRockWarm, matKey: 'ybStoneWarm', softEdges: true, edgeAngle: 28 },
    { name: 'PanlongWaterfallPoolCoping', collector: cStoneLight, matKey: 'ybStoneLight' },
    { name: 'PanlongWaterfallShrubsDark', collector: cShrubDark, matKey: 'ybForestDark', softEdges: true, edgeAngle: 32 },
    { name: 'PanlongWaterfallShrubsMid', collector: cShrubMid, matKey: 'ybForestMid', softEdges: true, edgeAngle: 32 },
    {
      name: 'PanlongWaterfallPoolWater',
      collector: cPoolWater,
      matKey: 'cbdPlazaWater',
      edges: false,
      castShadow: false,
    },
    {
      name: 'PanlongWaterfallCurtains',
      collector: cWaterJet,
      matKey: 'fqWaterJet',
      edges: false,
      castShadow: false,
      receiveShadow: false,
    },
  ]);

  return group;
}

// ---------------------------------------------------------------------------
// 5. 主入口导出
// ---------------------------------------------------------------------------

/**
 * 构建阶段 4.3 蟠龙山全山喀斯特浓密绿林、七层蟠龙/文光双塔与临江人工瀑布组。
 * @param {object} [datums] resolveYaobuDatums(mapCtx) 返回的基准字典
 * @param {object} mapCtx createMapContext 返回值（需含 sampleHeight）
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @param {object} [geometryData] 可选 geometry.json 数据（用于精准避让全部山间道路与建筑）
 * @returns {THREE.Group} PanlongMountainGroup
 */
export function createPanlongMountainAndPagodas(datums, mapCtx, materialLib, geometryData = null) {
  const resolvedDatums = datums || resolveYaobuDatums(mapCtx);

  const root = new THREE.Group();
  root.name = 'PanlongMountainGroup';

  const karstForest = buildPanlongKarstForest(resolvedDatums, mapCtx, materialLib, geometryData);
  const twinPagodas = buildPanlongTwinPagodas(resolvedDatums, mapCtx, materialLib);
  const cliffWaterfall = buildPanlongCliffWaterfall(resolvedDatums, mapCtx, materialLib);

  root.add(karstForest);
  root.add(twinPagodas);
  root.add(cliffWaterfall);

  return root;
}

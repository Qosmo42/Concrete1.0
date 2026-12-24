import { LANDMARK_CANOPY_PATCHES, LANDMARK_GROVES } from './LandmarkCanopySurvey.js';
import { LIUJIANG_CANOPY_PATCHES } from './LiujiangCanopySurvey.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clampRoadWidth } from '../layers/RoadNetworkLayer.js';
import {
  buildCutoutAnimeFoliageClusterGeo,
  getAnimeTreeMaterials,
} from '../street/AnimeCityFurniture.js';

/**
 * 百里柳江两岸滨江林带与花境绿带（LiujiangRiversidePlanting — Alpha-Cutout 日漫叶簇升级版）
 *
 * - 全部滨江大乔木（榕树/香樟/洋紫荆）、临江垂坠三角梅、以及东西岸滨江公园低中层观赏灌木与花境绿篱
 *   均采用 2×2 柔和弧面 Alpha-Cutout 日漫叶簇卡（球形穹顶法线 + GPU 微风摇曳 + 纯白模 clay 模式同步），
 *   彻底告别实心球团/低多边形块感！
 * - 严格保留 `RiverTreeTrunks` 的 `obstacle = true`、`extraObstacle = true` 与 `extraObstacleMeshes = [riverTrunksMesh]`。
 */
export function createLiujiangRiversidePlanting(geometryData, mapCtx, guard, existingTrees, materials) {
  const group = new THREE.Group();
  group.name = 'LiujiangRiversidePlanting';

  let seed = 47921;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

  const waterY = Number.isFinite(mapCtx?.waterY) ? mapCtx.waterY : -5.0;
  const greenTrees = [];
  const blossomTrees = [];
  const allTrees = [];
  const shrubs = [];
  const parkShrubs = [];
  const parkFlowers = [];

  const westShore = geometryData.waters[0].rings[0];
  let next = 0;
  for (let i = 0; i < westShore.length; i++) {
    const [x, z] = westShore[i];
    const [ex, ez] = westShore[(i + 1) % westShore.length];
    if (Math.max(x, ex) > 375 || Math.min(x, ex) < 0 || Math.max(z, ez) < -3790 || Math.min(z, ez) > -2440) continue;
    const dx = ex - x;
    const dz = ez - z;
    const len = Math.hypot(dx, dz);
    if (!len) continue;
    for (; next < len; next += 2.35 + rand() * 1.15) {
      const px = x + (dx * next) / len - 1.9;
      const pz = z + (dz * next) / len;
      if (pz < -3780 || pz > -2450 || !guard.isClearForProp(px, pz, 0.67, 0.55, 0.7)) continue;
      shrubs.push({
        x: px,
        y: mapCtx.sampleHeight(px, pz),
        z: pz,
        scale: 0.92 + rand() * 0.36,
        yaw: Math.atan2(dx, dz),
        color:
          rand() < 0.06
            ? 0x587852
            : [0xd83268, 0xe84880, 0xc8265c, 0xf25c92, 0xba2858][Math.floor(rand() * 5)],
      });
    }
    next -= len;
  }

  // 保留码头、地标、路口、桥下和已种行道树的空隙。
  const occupied = new Map();
  const key = (x, z) => Math.floor(x / 10) + ',' + Math.floor(z / 10);
  const occupy = (x, z) => {
    const k = key(x, z);
    if (!occupied.has(k)) occupied.set(k, []);
    occupied.get(k).push([x, z]);
  };
  existingTrees.forEach((t) => occupy(t.x, t.z));

  const shrubOccupied = new Map();
  const shrubKey = (x, z) => Math.floor(x / 6) + ',' + Math.floor(z / 6);
  const isShrubCrowded = (x, z, minD = 3.2) => {
    for (const dx of [-6, 0, 6]) {
      for (const dz of [-6, 0, 6]) {
        const list = shrubOccupied.get(shrubKey(x + dx, z + dz));
        if (list && list.some((p) => Math.hypot(p[0] - x, p[1] - z) < minD)) return true;
      }
    }
    return false;
  };
  const markShrub = (x, z) => {
    const k = shrubKey(x, z);
    if (!shrubOccupied.has(k)) shrubOccupied.set(k, []);
    shrubOccupied.get(k).push([x, z]);
  };

  function isProtectedWaterfrontApron(x, z) {
    // 避开 1802 门前广场/九号提车点、风情港反重力中心广场与钓鱼平台
    if (Math.hypot(x - -56, z - 352) < 26) return true;
    if (Math.hypot(x - -462, z - 450) < 20) return true;
    if (Math.hypot(x - -38, z - 376) < 12) return true;
    return false;
  }

  function tryAddParkShrub(x, z, floweringBias = 0.34, minSpacing = 3.4) {
    if (isProtectedWaterfrontApron(x, z)) return;
    if (isShrubCrowded(x, z, minSpacing)) return;
    if (!guard.isClearForProp(x, z, 1.35, 0.95, 0.55)) return;
    const y = mapCtx.sampleHeight(x, z);
    if (!Number.isFinite(y) || y <= waterY + 0.65) return;
    markShrub(x, z);

    const isFlower = rand() < floweringBias;
    if (isFlower) {
      const fColors = [0xf4a8ce, 0xe84c82, 0xffd2e6, 0xff9f82, 0xfff0f6];
      parkFlowers.push({
        x,
        y,
        z,
        yaw: rand() * Math.PI * 2,
        scale: 0.78 + rand() * 0.52,
        color: fColors[Math.floor(rand() * fColors.length)],
      });
    } else {
      const gColors = [0x6bb064, 0x569a5c, 0x82c268, 0x4b8956, 0x74b570];
      parkShrubs.push({
        x,
        y,
        z,
        yaw: rand() * Math.PI * 2,
        scale: 0.85 + rand() * 0.62,
        color: gColors[Math.floor(rand() * gColors.length)],
      });
    }
  }

  function plant(x, z, west, grove = null) {
    if (!guard.isClearForProp(x, z, 1.8, 1.2, 0.38, grove) || guard.isBlockedByElevatedTreeClearance(x, z)) return;
    for (const dx of [-10, 0, 10]) {
      for (const dz of [-10, 0, 10]) {
        if (occupied.get(key(x + dx, z + dz))?.some((p) => Math.hypot(p[0] - x, p[1] - z) < 5.2)) return;
      }
    }
    occupy(x, z);
    // 四月滨江东路洋紫荆盛花期：形成连绵柔和的粉白紫荆花廊，与江岸翠绿榕树/香樟交错成带
    const blossom = west && Math.sin(z * 0.032) * 0.45 + rand() > 0.36;
    const palette = blossom
      ? [0xfff2f8, 0xffd8ea, 0xf8bedb, 0xffe8f3, 0xf2accf]
      : [0x68ab64, 0x76b868, 0x57985c, 0x84c26e];
    const row = {
      x,
      y: mapCtx.sampleHeight(x, z),
      z,
      yaw: rand() * Math.PI * 2,
      scale: (grove ? 1.38 : 0.84) + rand() * 0.38,
      color: palette[Math.floor(rand() * palette.length)],
      blossom,
    };
    allTrees.push(row);
    if (blossom) blossomTrees.push(row);
    else greenTrees.push(row);

    // 在滨江主游览带的大树脚下自然点缀 1–2 丛中低层观赏灌木/紫荆花丛，打造复层滨江公园绿带
    if (z > -1450 && z < 650 && rand() < 0.62) {
      const ang = rand() * Math.PI * 2;
      const dist = 2.6 + rand() * 2.4;
      tryAddParkShrub(x + Math.cos(ang) * dist, z + Math.sin(ang) * dist, west ? 0.44 : 0.32, 3.2);
    }
  }

  for (const r of geometryData.roads) {
    const west = r.name === '滨江东路';
    if (!(west || r.name === '东堤路' || r.name === '沿江路') || r.bridge || r.tunnel) continue;
    let station = 4;
    for (let i = 1; i < r.path.length; i++) {
      const [ax, az] = r.path[i - 1];
      const [bx, bz] = r.path[i];
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (!len) continue;
      for (; station < len; station += 9.4 + rand() * 3.7) {
        const x = ax + (dx * station) / len;
        const z = az + (dz * station) / len;
        if (z < (west ? -3780 : -3795) || z > (west ? 460 : 540)) continue;
        const edge = clampRoadWidth(r.width, r.kind) / 2;
        for (const side of [-1, 1]) {
          const offset = side * (edge + 5.0 + rand() * 2.0);
          plant(x - (dz * offset) / len, z + (dx * offset) / len, west);
        }
        // 河东临江公园有第二排成熟树冠，林缘深浅随弯道变化。
        if (!west && rand() > 0.22) plant(x - edge - 13 - rand() * 9, z + rand() * 5, false);

        // 东西岸滨江核心草坪带（东堤路/窑埠/金沙角 + 滨江东路/风情港/东门）添置观赏灌木群与花境绿篱
        if (z > -1280 && z < 560 && rand() < 0.78) {
          const nx = -dz / len;
          const nz = dx / len;
          const riverSide = west ? 1 : -1;
          const lawnDist = edge + 6.5 + rand() * 11.5;
          tryAddParkShrub(
            x + nx * riverSide * lawnDist,
            z + nz * riverSide * lawnDist,
            west ? 0.45 : 0.36,
            3.6
          );
          if (rand() < 0.55) {
            const lawnDist2 = edge + 14.0 + rand() * 14.0;
            tryAddParkShrub(
              x + nx * riverSide * lawnDist2,
              z + nz * riverSide * lawnDist2,
              0.38,
              4.0
            );
          }
        }
      }
      station -= len;
    }
  }

  const roadsideCount = allTrees.length;
  for (const [x, z] of LIUJIANG_CANOPY_PATCHES) {
    plant(x, z, x < 450);
    // 沿东西岸滨江实勘林带草坪边缘补种复层低中层灌木花境（彻底告别大片光秃平草皮）
    if (z > -1250 && z < 650 && rand() < 0.68) {
      const ang = rand() * Math.PI * 2;
      const rad = 3.2 + rand() * 4.5;
      tryAddParkShrub(x + Math.cos(ang) * rad, z + Math.sin(ang) * rad, 0.40, 3.6);
    }
  }
  group.userData.surveyTrees = allTrees.length - roadsideCount;

  const beforeLandmarks = allTrees.length;
  for (const [x, z] of LANDMARK_CANOPY_PATCHES) plant(x, z, false);
  for (const [id, samples] of Object.entries(LANDMARK_GROVES)) {
    for (const [x, z] of samples) plant(x, z, false, id);
  }
  group.userData.landmarkEdgeTrees = allTrees.length - beforeLandmarks;

  // 额外沿东西岸核心游览带江岸线（z ∈ [-920, 610]）播撒轻盈花境灌木群，点亮滨江草坡层次
  let edgeNext = 0;
  for (let i = 0; i < westShore.length; i++) {
    const [x, z] = westShore[i];
    const [ex, ez] = westShore[(i + 1) % westShore.length];
    if (Math.max(z, ez) < -940 || Math.min(z, ez) > 640) continue;
    const dx = ex - x;
    const dz = ez - z;
    const len = Math.hypot(dx, dz);
    if (!len) continue;
    for (; edgeNext < len; edgeNext += 11.5 + rand() * 7.5) {
      const sx = x + (dx * edgeNext) / len;
      const sz = z + (dz * edgeNext) / len;
      // 往岸上偏移（法向垂直江岸线，避开水面与步道）
      const nx = -dz / len;
      const nz = dx / len;
      for (const sgn of [-1, 1]) {
        const off = 4.5 + rand() * 8.0;
        const px = sx + nx * sgn * off;
        const pz = sz + nz * sgn * off;
        tryAddParkShrub(px, pz, 0.42, 4.2);
      }
    }
    edgeNext -= len;
  }

  // ---------- 1. 优雅多叉分枝滨江乔木树干（主干 + 4 根舒展大枝 + 4 根次级枝梢） ----------
  const trunkParts = [];
  const trunkTopCol = new THREE.Color(0x6e5948);
  const trunkBotCol = new THREE.Color(0x4b3c31);
  const tmpC = new THREE.Color();
  const tmpM = new THREE.Matrix4();
  const tmpP = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion();
  const tmpE = new THREE.Euler();
  const tmpS = new THREE.Vector3(1, 1, 1);

  function addRiverLimb(rt, rb, h, segs, pos, rot) {
    const g = new THREE.CylinderGeometry(rt, rb, h, segs);
    const nonIdx = g.index ? g.toNonIndexed() : g.clone();
    g.dispose();
    tmpP.set(pos[0], pos[1], pos[2]);
    tmpE.set(rot[0], rot[1], rot[2], 'XYZ');
    tmpQ.setFromEuler(tmpE);
    tmpM.compose(tmpP, tmpQ, tmpS);
    nonIdx.applyMatrix4(tmpM);
    const pa = nonIdx.attributes.position;
    const ca = new Float32Array(pa.count * 3);
    for (let i = 0; i < pa.count; i++) {
      const yT = THREE.MathUtils.clamp(pa.getY(i) / 7.2, 0, 1);
      tmpC.copy(trunkBotCol).lerp(trunkTopCol, yT);
      ca[i * 3] = tmpC.r;
      ca[i * 3 + 1] = tmpC.g;
      ca[i * 3 + 2] = tmpC.b;
    }
    nonIdx.setAttribute('color', new THREE.BufferAttribute(ca, 3));
    for (const k of Object.keys(nonIdx.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color') nonIdx.deleteAttribute(k);
    }
    trunkParts.push(nonIdx);
  }

  addRiverLimb(0.28, 0.44, 1.0, 7, [0, 0.5, 0], [0, 0, 0]);
  addRiverLimb(0.20, 0.29, 4.3, 7, [0.05, 3.05, -0.03], [0.02, 0, -0.03]);
  for (let i = 0; i < 4; i++) {
    const ang = i * (Math.PI * 0.5) + 0.35;
    const cx = Math.cos(ang) * 0.92;
    const cz = Math.sin(ang) * 0.92;
    addRiverLimb(0.08, 0.17, 3.1, 6, [cx, 5.55 + (i % 2) * 0.35, cz], [Math.sin(ang) * 0.56, 0, -Math.cos(ang) * 0.56]);
    addRiverLimb(
      0.035,
      0.075,
      1.8,
      5,
      [cx * 1.95, 6.75 + (i % 2) * 0.35, cz * 1.95],
      [Math.sin(ang) * 0.72, 0, -Math.cos(ang) * 0.72]
    );
  }
  const trunk = mergeGeometries(trunkParts, false);
  trunkParts.forEach((g) => g.dispose());

  // ---------- 2. Alpha-Cutout 弧面叶簇卡滨江树冠（25 片弧面卡 = 200 三角面，球形穹顶法线） ----------
  function makeRiversideCrownCards(rX, rZ, yMin, yMax, cardScale, sOffset) {
    let s = (sOffset * 9973 + 12345) >>> 0;
    const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    const cards = [];
    const spanY = yMax - yMin;
    const midY = (yMin + yMax) * 0.5;
    // 下层 9 片
    for (let i = 0; i < 9; i++) {
      const ang = (i / 9) * Math.PI * 2 + (r() - 0.5) * 0.28;
      const rad = 0.78 + r() * 0.28;
      cards.push([
        Math.cos(ang) * rX * rad,
        yMin + spanY * (0.14 + r() * 0.20),
        Math.sin(ang) * rZ * rad,
        (2.85 + r() * 0.75) * cardScale,
        (2.35 + r() * 0.65) * cardScale,
        -0.25 + (r() - 0.5) * 0.24,
        r() * Math.PI * 2,
        0.38 * cardScale,
      ]);
    }
    // 中层 9 片
    for (let i = 0; i < 9; i++) {
      const ang = ((i + 0.5) / 9) * Math.PI * 2 + (r() - 0.5) * 0.28;
      const rad = 0.55 + r() * 0.32;
      cards.push([
        Math.cos(ang) * rX * rad,
        midY + spanY * (-0.05 + r() * 0.22),
        Math.sin(ang) * rZ * rad,
        (3.05 + r() * 0.75) * cardScale,
        (2.55 + r() * 0.62) * cardScale,
        0.16 + (r() - 0.5) * 0.28,
        r() * Math.PI * 2,
        0.42 * cardScale,
      ]);
    }
    // 顶层 5 片 + 内芯 2 片
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2 + 0.4 + (r() - 0.5) * 0.32;
      const rad = 0.16 + r() * 0.32;
      cards.push([
        Math.cos(ang) * rX * rad,
        yMax - spanY * (0.04 + r() * 0.16),
        Math.sin(ang) * rZ * rad,
        (2.90 + r() * 0.68) * cardScale,
        (2.45 + r() * 0.55) * cardScale,
        0.60 + (r() - 0.5) * 0.22,
        r() * Math.PI * 2,
        0.36 * cardScale,
      ]);
    }
    for (let i = 0; i < 2; i++) {
      const ang = i * Math.PI * 0.5 + 0.45;
      cards.push([
        Math.cos(ang) * 0.22 * rX,
        yMin + spanY * (0.40 + i * 0.18),
        Math.sin(ang) * 0.22 * rZ,
        3.25 * cardScale,
        2.95 * cardScale,
        0.78,
        ang,
        0.30 * cardScale,
      ]);
    }
    return cards;
  }

  // 中性向阳-阴面梯度顶点色，乘以每棵树 instanceColor 后保持纯净绿/粉白发色
  const riverGreenCrown = buildCutoutAnimeFoliageClusterGeo(
    'RiverTreeCutoutCrown',
    makeRiversideCrownCards(3.35, 3.25, 4.9, 10.2, 1.0, 17),
    7.2,
    [0xffffff, 0xe0e8de, 0x9eb2a8],
    1.7
  );
  const riverBauhiniaCrown = buildCutoutAnimeFoliageClusterGeo(
    'RiverBauhiniaCutoutCrown',
    makeRiversideCrownCards(3.15, 3.10, 4.7, 9.8, 0.96, 29),
    7.0,
    [0xffffff, 0xf6e6ee, 0xd8bed0],
    2.9
  );

  // ---------- 3. Alpha-Cutout 临江垂坠三角梅 + 东西岸滨江公园观赏灌木/花境绿篱 ----------
  function makeBougainvilleaCards(yLow, yHigh, zHalf, wScale, sOff) {
    let s = (sOff * 7919 + 54321) >>> 0;
    const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    const cards = [];
    for (let i = 0; i < 14; i++) {
      const frac = i / 13;
      const cz = -zHalf + frac * zHalf * 2 + (r() - 0.5) * 0.35;
      const cx = (r() - 0.5) * 1.15;
      const cy = yLow + (yHigh - yLow) * (0.25 + r() * 0.72);
      cards.push([
        cx,
        cy,
        cz,
        (1.38 + r() * 0.48) * wScale,
        (1.12 + r() * 0.36) * wScale,
        0.18 + (r() - 0.5) * 0.48,
        r() * Math.PI * 2,
        0.22 * wScale,
      ]);
    }
    return cards;
  }

  function makeParkShrubCards(rX, yMin, yMax, sOff) {
    let s = (sOff * 6131 + 31415) >>> 0;
    const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    const cards = [];
    // 低中层团簇观赏灌木（12 片柔和弧面卡 = 96 三角面，饱满立体）
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + (r() - 0.5) * 0.35;
      const rad = 0.55 + r() * 0.38;
      cards.push([
        Math.cos(ang) * rX * rad,
        yMin + (yMax - yMin) * (0.35 + r() * 0.35),
        Math.sin(ang) * rX * rad,
        1.45 + r() * 0.45,
        1.15 + r() * 0.35,
        -0.12 + (r() - 0.5) * 0.35,
        r() * Math.PI * 2,
        0.22,
      ]);
    }
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.4;
      cards.push([
        Math.cos(ang) * rX * 0.28,
        yMax - (yMax - yMin) * (0.08 + r() * 0.18),
        Math.sin(ang) * rX * 0.28,
        1.50 + r() * 0.35,
        1.20 + r() * 0.30,
        0.62 + (r() - 0.5) * 0.24,
        r() * Math.PI * 2,
        0.20,
      ]);
    }
    return cards;
  }

  const leafBase = buildCutoutAnimeFoliageClusterGeo(
    'BougainvilleaCutoutFoliage',
    makeBougainvilleaCards(0.25, 1.35, 1.85, 1.0, 41),
    0.72,
    [0xf4faee, 0xd4e2d2, 0x90a894],
    4.1
  );
  const petals = buildCutoutAnimeFoliageClusterGeo(
    'BougainvilleaCutoutBlossoms',
    makeBougainvilleaCards(0.55, 1.78, 1.80, 0.94, 53),
    1.05,
    [0xffffff, 0xf4dce8, 0xd4b2c6],
    5.3
  );
  const parkShrubGeo = buildCutoutAnimeFoliageClusterGeo(
    'RiversideParkOrnamentalShrub',
    makeParkShrubCards(1.18, 0.20, 1.48, 67),
    0.76,
    [0xffffff, 0xdce6d8, 0x96ae9c],
    6.7
  );
  const parkFlowerGeo = buildCutoutAnimeFoliageClusterGeo(
    'RiversideParkFloweringHedge',
    makeParkShrubCards(1.08, 0.25, 1.56, 79),
    0.84,
    [0xffffff, 0xf6e2ec, 0xd6b4c8],
    7.9
  );

  // 共享 Alpha-Cutout 日漫叶簇材质（自带 GPU 微风摇曳 + clay 模式同步）
  const treeMats = getAnimeTreeMaterials(materials);
  const trunkMat = treeMats.treeTrunkMat;
  const broadleafMat = treeMats.treeGreenCrownMat;
  const blossomMat = treeMats.treeBauhiniaCrownMat;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  function instances(name, geometry, mat, rows, fixedColor, isObstacle = false, passthroughReason = null) {
    if (!rows.length) return null;
    const mesh = new THREE.InstancedMesh(geometry, mat, rows.length);
    mesh.name = name;
    rows.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.setScalar(p.scale);
      dummy.rotation.y = p.yaw;
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, tint.setHex(fixedColor ?? p.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.receiveShadow = true;
    mesh.userData.walkable = false;
    if (isObstacle) {
      mesh.userData.obstacle = true;
      mesh.userData.extraObstacle = true;
    } else {
      mesh.userData.obstacle = false; // collision-allow-passthrough: non-blocking foliage canopy or low park shrub
      if (passthroughReason) mesh.userData.passthroughReason = passthroughReason;
    }
    group.add(mesh);
    return mesh;
  }

  const riverTrunksMesh = instances('RiverTreeTrunks', trunk, trunkMat, allTrees, 0xffffff, true);
  instances('RiverTreeCrowns', riverGreenCrown, broadleafMat, greenTrees, null, false, 'overhead-foliage');
  instances('RiverBauhiniaCrowns', riverBauhiniaCrown, blossomMat, blossomTrees, null, false, 'overhead-foliage');
  instances('BougainvilleaFoliage', leafBase, broadleafMat, shrubs, 0x527d4e, false, 'low-shore-hedge');
  instances('BougainvilleaBlossoms', petals, blossomMat, shrubs, null, false, 'low-shore-hedge');
  instances('RiversideOrnamentalShrubs', parkShrubGeo, broadleafMat, parkShrubs, null, false, 'low-park-shrub');
  instances('RiversideFloweringHedges', parkFlowerGeo, blossomMat, parkFlowers, null, false, 'low-park-hedge');

  group.userData.extraObstacleMeshes = riverTrunksMesh ? [riverTrunksMesh] : [];
  group.userData.trees = allTrees.length;
  group.userData.shrubs = shrubs.length;
  group.userData.parkShrubs = parkShrubs.length;
  group.userData.parkFlowers = parkFlowers.length;
  return group;
}

import { computeYieldSpeed, pedestrianYieldSpeed, easeTrafficSpeed } from './TrafficYield.js';
import { rhythmAt, trafficTarget } from './CityRhythm.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clampRoadWidth, resolveRoadTrafficLaneSpec } from '../map/layers/RoadNetworkLayer.js';
import { isInsidePlinth } from '../map/MapBounds.js';
import { isInsideLandmarkExclusion } from '../map/LandmarkExclusions.js';
import { mergeWithVertexColors } from '../player/ProceduralAssetUtils.js';
import { enamel, coachGlass } from '../player/VehicleFinish.js';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';
import { createLiujiangNightBus } from '../player/LiujiangNightBus.js';
import { isOBBIntersectingProtectionZone } from './VenueProtectionZones.js';
import { trafficOccludesView } from './TrafficSightline.js';
import { createWulingMiniEV } from '../player/WulingMiniEV.js';
import { createLiuzhouTaxi } from '../player/LiuzhouTaxi.js';
import { createEBike } from '../player/EBike.js';
import { getBailiLiujiangFleetPrototypes } from '../map/transit/BailiLiujiangFleet.js';

/**
 * 网上柳州 · 鲜活城市动态车流 + 百里柳江实景船队（CityLivingTraffic）
 *
 * 100% 复用项目原生高精度日漫赛璐璐（MeshToonMaterial + crisp3）资产（零简化盒体、零 MeshStandardMaterial、零动态光源）：
 * - 道路车流（76 辆，与玩家自驾座驾 1:1 同源）：
 *   * 28 辆五菱宏光 MINIEV 马卡龙（复用 src/player/WulingMiniEV.js，奶油白悬浮车顶 + 5 色柔和马卡龙车身实例染色）
 *   * 18 辆柳州翡翠绿白双拼三厢出租车（复用 src/player/LiuzhouTaxi.js，透明车窗+内饰+顶灯）
 *   * 8 辆柳州青白纯电动城市公交车（复用 src/player/LiujiangNightBus.js，全透空客舱+四折门+Canvas 2D 路牌+夜间暖玻）
 *   * 22 辆「柳快送」电动车 + 日漫赛璐璐骑手（复用 src/player/EBike.js + 6 色通勤外套骑手）
 * - 百里柳江实景三大地标船队（12 艘，复用 src/map/transit/BailiLiujiangFleet.js，1:1 真实百里柳江尺度）：
 *   * 6 艘单层 3 元「柳州水上公交」（19.6m × 4.9m，通透观江玻璃舱 + 橘红救生圈 + Canvas 2D 船徽）
 *   * 3 艘三层全景玻璃幕墙游艇「百里柳江 · 非凡1号」（36.0m × 9.6m）
 *   * 3 艘 2.5 层仿古龙首画舫「柳州1号 · 泰升金龙号」（33.6m × 9.1m）
 *   * 共享动态羽化 GLSL 凯尔文波纹泡沫尾浪（零硬边、自动纳入水面反射与纯白模隐藏）
 */

const ROAD_COUNTS = Object.freeze({
  wulingMini: 28,
  liuzhouTaxi: 18,
  cityBus: 8,
  ebikeRider: 22,
});
const MOBILE_ROAD_CAPS = Object.freeze({
  wulingMini: 12,
  liuzhouTaxi: 8,
  cityBus: 4,
  ebikeRider: 10,
});
const TOTAL_ROAD_SLOTS =
  ROAD_COUNTS.wulingMini + ROAD_COUNTS.liuzhouTaxi + ROAD_COUNTS.cityBus + ROAD_COUNTS.ebikeRider;

const BOAT_COUNTS = Object.freeze({
  waterBus: 6,
  feifanYacht: 3,
  jinlongBoat: 3,
});
const TOTAL_BOATS = BOAT_COUNTS.waterBus + BOAT_COUNTS.feifanYacht + BOAT_COUNTS.jinlongBoat;

// 五菱宏光 MINIEV 马卡龙 5 色柔和漆面（与奶油白悬浮车顶自然双拼）
const MINI_PALETTE = Object.freeze([
  0xf2aec4, // 樱花粉（与玩家原车 1:1 一致）
  0xb5dfca, // 牛油果薄荷绿
  0xf5e39c, // 柠檬鹅黄
  0xa8d2ee, // 晴空蓝
  0xf4efe4, // 奶霜白
]);

// 柳州电驴通勤骑手 6 色柔和日漫风外套
const RIDER_JACKET_PALETTE = Object.freeze([
  0x3b8e80, // 柳江青
  0x548ec7, // 晴空蓝
  0xdf896b, // 暖橘杏
  0xdcb862, // 暖麦黄
  0xc8809f, // 浅荆粉
  0xeae5da, // 燕麦白
]);

// 与 4 台原生 src/player/* 实测尺寸 1:1 对齐的碰撞与灯光参数
export const VEHICLE_SPECS = Object.freeze({
  wulingMini: {
    halfW: 0.78,
    halfL: 1.48,
    height: 1.62,
    speedMin: 7.5,
    speedMax: 11.0,
    headZ: 1.48,
    tailZ: -1.48,
    lightY: 0.68,
    lightSpread: 0.54,
    beamWidth: 0.85,
    beamLength: 4.6,
    isEbike: false,
  },
  liuzhouTaxi: {
    halfW: 0.88,
    halfL: 2.20,
    height: 1.66,
    speedMin: 9.0,
    speedMax: 13.0,
    headZ: 2.18,
    tailZ: -2.18,
    lightY: 0.62,
    lightSpread: 0.64,
    beamWidth: 0.96,
    beamLength: 5.4,
    isEbike: false,
  },
  cityBus: {
    halfW: 1.24,
    halfL: 4.35,
    height: 3.08,
    speedMin: 6.8,
    speedMax: 9.4,
    headZ: 4.32,
    tailZ: -4.32,
    lightY: 0.98,
    lightSpread: 0.92,
    beamWidth: 1.24,
    beamLength: 6.2,
    isEbike: false,
  },
  ebikeRider: {
    halfW: 0.42,
    halfL: 1.04,
    height: 1.62,
    speedMin: 5.5,
    speedMax: 8.2,
    headZ: 0.78,
    tailZ: -1.06,
    lightY: 0.92,
    lightSpread: 0.0,
    beamWidth: 0.42,
    beamLength: 3.6,
    isEbike: true,
  },
});

// 出租车 / 五菱 MINIEV 驾驶员柔和通勤配色（高明度低饱和实例染色，保持自然暖肤色不偏色）
const DRIVER_TINT_PALETTE = Object.freeze([
  0xfbf9f4, // 暖象牙白
  0xe4eff8, // 浅天蓝衬衫
  0xf6ece4, // 燕麦米杏
  0xe6f2ea, // 浅薄荷青
  0xf3eaf4, // 淡紫荆灰
  0xf7f1de, // 暖鹅黄
]);

const STREAM_CELL_SIZE = 160;
const STREAM_RADIUS = 480;
const MOBILE_STREAM_RADIUS = 310;
const ROAD_VISIBLE_RADIUS = 220;
const ROAD_VISIBLE_RADIUS_SQ = ROAD_VISIBLE_RADIUS * ROAD_VISIBLE_RADIUS;
const MOBILE_ROAD_VISIBLE_RADIUS = 165;
const MOBILE_ROAD_VISIBLE_RADIUS_SQ = MOBILE_ROAD_VISIBLE_RADIUS * MOBILE_ROAD_VISIBLE_RADIUS;
const MOBILE_CAMERA_CULL_RADIUS = 420;
const MOBILE_CAMERA_CULL_RADIUS_SQ = MOBILE_CAMERA_CULL_RADIUS * MOBILE_CAMERA_CULL_RADIUS;
const MOBILE_DRIVER_VISIBLE_RADIUS_SQ = 55 * 55;
const MOBILE_BOAT_VISIBLE_RADIUS_SQ = 780 * 780;
const RECYCLE_RADIUS = 530;
const MOBILE_RECYCLE_RADIUS = 350;
const OBB_ADD_RADIUS = 28;
const OBB_REMOVE_RADIUS = 32;
const DECK_LIFT = 0.19;
const SIGNAL_CYCLE_SEC = 30.5;
const SIGNAL_GREEN_SEC = 14.0;

// 实测百里柳江连续闭合深水通航环线（41 控点，全程避开风情港音乐喷泉、RiverRushCourse、轻轨水上桥墩、文惠桥桥墩与低净空柳江大桥，零端点跳变）
const RIVER_LOOP_CONTROL_POINTS = Object.freeze([
  // 东行深水南航道（距风情港音乐喷泉 >=129m、距 RiverRushCourse >=63m、距轻轨水上墩 >=21m）
  [-465, 760], [-340, 764], [-210, 770], [-80, 768],
  [35, 720], [104, 636], [144, 554],
  [166, 522], // 文惠桥 2 号主孔东行（箱梁梁底 +3.83m）
  [206, 466], [254, 418], [340, 345], [458, 252],
  [552, 155], [608, 55], [625, -50], [695, -200], [770, -430], [780, -660],
  // 北端宽阔江湾调头（文昌桥 z=-894 以南 600m 宽水域）
  [740, -795], [645, -835], [545, -795],
  // 南行/西行主航道（避让金沙角竹筏码头与东岸轻轨桥墩）
  [535, -640], [580, -400], [588, -180], [555, -20], [545, 95],
  [465, 195], [355, 290], [255, 378], [194, 444],
  [152, 492], // 文惠桥 2 号主孔西行（箱梁梁底 +3.81m）
  [100, 560], [18, 666], [-92, 728], [-225, 728], [-345, 724], [-438, 714],
  // 西端开阔深水调头（柳江大桥 x=-575 以东、风情港水上轻轨站以南）
  [-480, 678], [-524, 674], [-548, 716], [-524, 756],
]);

// 跳过提取的辅助/特效网格名称正则（保留完整车体、轮组、车门、透明玻璃、文字贴图与物理灯具）
const SKIP_MESH_NAME_RE = /BlobShadow|GroundBeam|SpeedNeedle|Middle|LocalFx|RemoteFx|FxAdditive|FxGlow|MeterLive|Kickstand/i;

// ============================================================================
// 1. 原生 src/player/* 载具 InstancedMesh 无损提取器 + 日漫骑手与柔光辅助几何
// ============================================================================

const _vTmp = new THREE.Vector3();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _upY = new THREE.Vector3(0, 1, 0);
const _instMat = new THREE.Matrix4();

function isHierarchyVisible(obj, stopRoot) {
  let cur = obj;
  while (cur) {
    if (cur.visible === false) return false;
    if (cur === stopRoot) break;
    cur = cur.parent;
  }
  return true;
}

/**
 * 将单个 Mesh（含 InstancedMesh 子件或 SkinnedMesh 绑定骨骼件）烘焙至相对 vehicle.group 坐标系
 */
function bakeMeshSubGeometries(mesh, invRoot) {
  const srcGeo = mesh.geometry;
  if (!srcGeo || !srcGeo.attributes?.position) return [];

  const matrices = [];
  if (mesh.isInstancedMesh) {
    const cnt = mesh.count || 0;
    for (let k = 0; k < cnt; k++) {
      mesh.getMatrixAt(k, _instMat);
      const m = new THREE.Matrix4().multiplyMatrices(invRoot, mesh.matrixWorld).multiply(_instMat);
      matrices.push(m);
    }
  } else {
    const m = new THREE.Matrix4().multiplyMatrices(invRoot, mesh.matrixWorld);
    matrices.push(m);
  }

  const out = [];
  for (let mi = 0; mi < matrices.length; mi++) {
    const mat4 = matrices[mi];
    const g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();

    // 若为 SkinnedMesh（如 EBikeLamps），先按当前骨骼姿态烘焙顶点世界偏移，再移除骨骼属性
    if (mesh.isSkinnedMesh && typeof mesh.applyBoneTransform === 'function') {
      const posAttr = g.attributes.position;
      for (let vi = 0; vi < posAttr.count; vi++) {
        _vTmp.fromBufferAttribute(posAttr, vi);
        mesh.applyBoneTransform(srcGeo.index ? srcGeo.index.getX(vi) : vi, _vTmp);
        posAttr.setXYZ(vi, _vTmp.x, _vTmp.y, _vTmp.z);
      }
      posAttr.needsUpdate = true;
    }

    // 清理 InstancedMesh 不使用的骨骼/切线属性
    if (g.attributes.skinIndex) g.deleteAttribute('skinIndex');
    if (g.attributes.skinWeight) g.deleteAttribute('skinWeight');
    if (g.attributes.tangent) g.deleteAttribute('tangent');

    g.applyMatrix4(mat4);
    // WebGL reverses winding for an Object3D with negative scale. Once its
    // transform has been baked, do that here for the mirrored wheel instead.
    if (mat4.determinant() < 0) {
      for (const attr of Object.values(g.attributes)) {
        const n = attr.itemSize;
        for (let j = n; j < attr.array.length; j += n * 3) {
          for (let c = j; c < j + n; c++) {
            const value = attr.array[c];
            attr.array[c] = attr.array[c + n];
            attr.array[c + n] = value;
          }
        }
      }
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    out.push(g);
  }
  return out;
}

/**
 * 将五菱 MINIEV 车漆几何拆分为「可马卡龙染色车身漆面（中和粉底为纯亮灰）」与「固定奶油白悬浮车顶」
 */
function splitMiniEvPaintByHue(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position;
  const norm = g.attributes.normal;
  const col = g.attributes.color;
  if (!pos || !col) return { bodyGeo: g, roofGeo: null };

  const bodyPos = [];
  const bodyNorm = [];
  const bodyCol = [];
  const roofPos = [];
  const roofNorm = [];
  const roofCol = [];

  for (let i = 0; i < pos.count; i += 3) {
    // 计算三角形平均色差：原版粉漆 r 显著高于 g（线性空间差值 > 0.12），奶油白车顶 r ≈ g ≈ b
    let diffSum = 0;
    let rSum = 0;
    for (let k = 0; k < 3; k++) {
      const idx = i + k;
      const r = col.getX(idx);
      const gr = col.getY(idx);
      diffSum += r - gr;
      rSum += r;
    }
    const avgDiff = diffSum / 3;
    const isPinkBody = avgDiff > 0.10;

    for (let k = 0; k < 3; k++) {
      const idx = i + k;
      const px = pos.getX(idx);
      const py = pos.getY(idx);
      const pz = pos.getZ(idx);
      const nx = norm ? norm.getX(idx) : 0;
      const ny = norm ? norm.getY(idx) : 1;
      const nz = norm ? norm.getZ(idx) : 0;
      if (isPinkBody) {
        // 中和粉色基底为中性亮白（深浅两档保留明暗层次），令 instanceColor 精准呈现 5 种马卡龙原色
        const rVal = col.getX(idx);
        const luma = Math.min(1, 0.19 + 0.83 * rVal);
        bodyPos.push(px, py, pz);
        bodyNorm.push(nx, ny, nz);
        bodyCol.push(luma, luma, luma);
      } else {
        roofPos.push(px, py, pz);
        roofNorm.push(nx, ny, nz);
        roofCol.push(col.getX(idx), col.getY(idx), col.getZ(idx));
      }
    }
  }

  const buildSub = (pArr, nArr, cArr) => {
    if (pArr.length === 0) return null;
    const sub = new THREE.BufferGeometry();
    sub.setAttribute('position', new THREE.Float32BufferAttribute(pArr, 3));
    sub.setAttribute('normal', new THREE.Float32BufferAttribute(nArr, 3));
    sub.setAttribute('color', new THREE.Float32BufferAttribute(cArr, 3));
    return sub;
  };

  const bodyGeo = buildSub(bodyPos, bodyNorm, bodyCol);
  const roofGeo = buildSub(roofPos, roofNorm, roofCol);
  if (g !== geo) g.dispose();
  return {
    bodyGeo,
    roofGeo,
  };
}

/**
 * 统一规范同一材质分组内各子几何属性，避免 mergeGeometries 因部分子网格缺少 uv/color 失败
 */
function normalizeGeosForMerge(geos) {
  let anyColor = false;
  let anyUv = false;
  let anyChannel = false;
  for (let i = 0; i < geos.length; i++) {
    const a = geos[i].attributes;
    if (a.color) anyColor = true;
    if (a.uv) anyUv = true;
    if (a.aChannel) anyChannel = true;
  }

  for (let i = 0; i < geos.length; i++) {
    const g = geos[i];
    const count = g.attributes.position.count;
    // 只保留标准共享属性集合，确保所有子网格属性键 100% 对齐
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'color' && key !== 'aChannel') {
        g.deleteAttribute(key);
      }
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    if (anyColor && !g.attributes.color) {
      const c = new Float32Array(count * 3);
      c.fill(1.0);
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    }
    if (anyUv && !g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    if (anyChannel && !g.attributes.aChannel) {
      g.setAttribute('aChannel', new THREE.BufferAttribute(new Float32Array(count), 1));
    }
  }
  return geos;
}

/**
 * 从真实 src/player/* 载具控制器无损提取分层 GPU InstancedMesh 套装
 */
function extractInstancedVehicleLayers(vehicle, count, namePrefix, opts = {}) {
  const {
    parentGroup,
    splitMiniEvMacaron = false,
    tintPalette = null,
    ownedGeometries,
    ownedClonedMaterials,
    clayToonEntries,
    clayHideMeshes,
  } = opts;

  vehicle.setLod?.(0);
  vehicle.group.updateMatrixWorld(true);
  const invRoot = vehicle.group.matrixWorld.clone().invert();

  // 按材质 UUID 分组收集所有可见网格
  const buckets = new Map();
  vehicle.group.traverse((obj) => {
    if (!obj.isMesh) return;
    if (obj.isLight || obj.isLine) return;
    if (!isHierarchyVisible(obj, vehicle.group)) return;
    const meshName = obj.name || '';
    if (SKIP_MESH_NAME_RE.test(meshName)) return;

    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (!mat) return;

    const baked = bakeMeshSubGeometries(obj, invRoot);
    if (baked.length === 0) return;

    let bucket = buckets.get(mat.uuid);
    if (!bucket) {
      bucket = { mat, geos: [], names: [] };
      buckets.set(mat.uuid, bucket);
    }
    for (let i = 0; i < baked.length; i++) bucket.geos.push(baked[i]);
    bucket.names.push(meshName || 'Mesh');
  });

  const layers = [];
  const nightLampMats = [];
  let busGlassMat = null;
  let layerIdx = 0;

  // 若启用五菱 MINIEV 马卡龙双拼拆分，先将奶油白车顶几何汇入 matteTrim 桶，零额外 Draw Call
  let extractedRoofGeo = null;
  if (splitMiniEvMacaron) {
    for (const bucket of buckets.values()) {
      if (bucket.mat.name === 'MiniEvPaintGloss' && bucket.geos.length > 0) {
        normalizeGeosForMerge(bucket.geos);
        const mergedPaint = bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
        if (bucket.geos.length > 1) {
          for (const g of bucket.geos) g.dispose();
        }
        if (mergedPaint) {
          const { bodyGeo, roofGeo } = splitMiniEvPaintByHue(mergedPaint);
          if (bodyGeo && bodyGeo !== mergedPaint) mergedPaint.dispose();
          bucket.geos = bodyGeo ? [bodyGeo] : [];
          if (roofGeo) extractedRoofGeo = roofGeo;
        }
      }
    }
    if (extractedRoofGeo) {
      for (const bucket of buckets.values()) {
        if (bucket.mat.name === 'MiniEvMatteTrim') {
          bucket.geos.push(extractedRoofGeo);
          extractedRoofGeo = null;
          break;
        }
      }
      if (extractedRoofGeo) {
        extractedRoofGeo.dispose();
        extractedRoofGeo = null;
      }
    }
  }

  for (const bucket of buckets.values()) {
    if (bucket.geos.length === 0) continue;
    normalizeGeosForMerge(bucket.geos);
    const mergedGeo = bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
    if (bucket.geos.length > 1) {
      for (const g of bucket.geos) g.dispose();
    }
    if (!mergedGeo) continue;
    ownedGeometries.push(mergedGeo);

    const srcMat = bucket.mat;
    const matName = srcMat.name || '';
    const joinedNames = bucket.names.join(',');
    const isLampLayer = /lamp|light/i.test(matName) || /lamp|light/i.test(joinedNames);
    const isGlassLayer = /glaz|glass/i.test(matName) || /glaz|glass/i.test(joinedNames);
    const isDecalLayer = /lettering|decal/i.test(matName) || /lettering|decal/i.test(joinedNames);

    // 全部提取为独立参数驱动材质，使 4 台高模原型车在提取完毕后即可立刻 dispose() 释放内存！
    let finalMat;
    if (isLampLayer) {
      // MINI stores channel IDs directly. The taxi encodes them in red/8,
      // including its roof sign and meter. Bake both before dropping shaders.
      const taxiEncoded = matName === 'TaxiLampMultiMat' && !!mergedGeo.attributes.color;
      if (mergedGeo.attributes.aChannel || taxiEncoded) {
        const chAttr = taxiEncoded ? mergedGeo.attributes.color : mergedGeo.attributes.aChannel;
        const countV = mergedGeo.attributes.position.count;
        const cols = new Float32Array(countV * 3);
        const palette = [
          [1.0, 0.96, 0.86], // 0: headLED
          [0.35, 0.20, 0.03], // 1: amberHazard
          [0.98, 0.20, 0.24], // 2: tailRed
          [0.98, 0.22, 0.26], // 3: brakeRed
          [0.54, 0.57, 0.62], // 4: reverseWhite
          [1.0, 1.0, 1.0], // 5: drlRing
          taxiEncoded ? [.065, .94, .4] : [.17,.31,.32],
          taxiEncoded ? [.05, .82, .4] : [.17,.31,.32],
        ];
        for (let vi = 0; vi < countV; vi++) {
          const ch = Math.max(0, Math.min(7, Math.round(chAttr.getX(vi) * (taxiEncoded ? 8 : 1))));
          const rgb = palette[ch];
          cols[vi * 3] = rgb[0];
          cols[vi * 3 + 1] = rgb[1];
          cols[vi * 3 + 2] = rgb[2];
        }
        mergedGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
        mergedGeo.deleteAttribute('aChannel');
      }
      finalMat = new THREE.MeshBasicMaterial({
        color: 0x6d747c,
        vertexColors: Boolean(mergedGeo.attributes.color),
        map: srcMat.map && srcMat.map.userData?.__lzShared ? srcMat.map : null,
        toneMapped: false,
      });
      finalMat.name = `${namePrefix}_LampParamMat`;
      ownedClonedMaterials.push(finalMat);
      nightLampMats.push(finalMat);
    } else if (isGlassLayer && namePrefix === 'Traffic_CityBus') {
      finalMat = new THREE.MeshBasicMaterial({
        color: 0x8db9d1,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      finalMat.name = `${namePrefix}_BusGlassParamMat`;
      ownedClonedMaterials.push(finalMat);
      busGlassMat = coachGlass(finalMat);
    } else if (srcMat.isMeshStandardMaterial) {
      // 将五菱玻璃贴花转为零 PBR 赛璐璐 MeshBasicMaterial，保证车流全线零 MeshStandardMaterial
      finalMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: srcMat.map || null,
        transparent: Boolean(srcMat.transparent),
        opacity: Number.isFinite(srcMat.opacity) ? srcMat.opacity : 1.0,
        alphaTest: srcMat.alphaTest || 0.04,
        depthWrite: false,
        side: srcMat.side ?? THREE.DoubleSide,
      });
      finalMat.name = `${namePrefix}_${matName || 'GlassDecal'}`;
      ownedClonedMaterials.push(finalMat);
    } else {
      // 克隆材质并清除 __lzShared 标记，避免白模切换污染玩家共享材质并确保可正常 dispose
      finalMat = srcMat.clone();
      if (finalMat.userData) {
        finalMat.userData = { ...finalMat.userData };
        delete finalMat.userData.__lzShared;
      }
      finalMat.name = `${namePrefix}_${matName || `Layer${layerIdx}`}`;
      if (/PaintGloss/.test(matName) || /LiujiangNightBusBody|EBikeBody/.test(joinedNames)) enamel(finalMat);
      if (finalMat.isMeshToonMaterial && !finalMat.gradientMap) {
        finalMat.gradientMap = getAnimeToonGradient('crisp3');
      }
      ownedClonedMaterials.push(finalMat);
    }

    const suffix = isLampLayer ? 'Lamps' : isGlassLayer ? 'Glass' : isDecalLayer ? 'Decals' : `Body${layerIdx}`;
    const im = new THREE.InstancedMesh(mergedGeo, finalMat, count);
    im.name = `${namePrefix}_${suffix}`;
    im.frustumCulled = false;
    im.castShadow = false;
    im.receiveShadow = false;
    im.count = 0;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.userData.obstacle = false; // collision-allow-passthrough: dynamic moving traffic vehicle instance
    if (isLampLayer || isGlassLayer || isDecalLayer || finalMat.transparent) {
      im.userData.skipAnimeOutline = true;
    }

    // 五菱 MINIEV 马卡龙 5 色车身染色（保存原始槽位色表供紧凑重排时同步 instanceColor）
    if (tintPalette && srcMat.name === 'MiniEvPaintGloss') {
      const slotColors = new Uint32Array(count);
      const c = new THREE.Color();
      for (let i = 0; i < count; i++) {
        const hex = tintPalette[i % tintPalette.length];
        slotColors[i] = hex;
        c.setHex(hex);
        im.setColorAt(i, c);
      }
      im.userData.slotColors = slotColors;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }

    // 登记白模模式同步列表
    if (finalMat.isMeshToonMaterial) {
      clayToonEntries.push({
        mat: finalMat,
        origVertexColors: Boolean(finalMat.vertexColors),
        origMap: finalMat.map || null,
        origColorHex: finalMat.color ? finalMat.color.getHex() : 0xffffff,
      });
    } else if (isLampLayer || isGlassLayer || isDecalLayer || finalMat.transparent) {
      im.userData.isClayHidden = true;
      clayHideMeshes.push(im);
    }

    parentGroup.add(im);
    layers.push(im);
    layerIdx++;
  }

  return { layers, nightLampMats, busGlassMat };
}

/**
 * 构建贴合 EBike.js 真实骑姿坐标（seatY=0.80, seatZ=-0.10, handY=1.12, handZ=0.56, footY=0.37, footZ=0.18）的日漫电驴骑手
 * 拆分为「基础身体+头盔+深色长裤（不染色）」与「外套躯干+双袖（6 色实例色）」两层，避免染色污染肤色与头盔
 */
function buildAnimeEbikeRiderGeos() {
  const baseParts = [];
  const jacketParts = [];

  const skin = 0xf5d6bc;
  const hair = 0x262932;
  const helmet = 0xf4efe4;
  const helmetStripe = 0x387c70;
  const visor = 0x252d38;
  const jeans = 0x2e3b4e;
  const shoe = 0xf0ede6;
  const whiteJacket = 0xffffff;
  const shadowJacket = 0xebeef2;

  const pushSphere = (arr, r, x, y, z, color, sx = 1, sy = 1, sz = 1) => {
    const g = new THREE.SphereGeometry(r, 9, 7);
    if (sx !== 1 || sy !== 1 || sz !== 1) g.scale(sx, sy, sz);
    g.translate(x, y, z);
    arr.push({ geo: g, color, disposeSource: true });
  };
  const pushCapsule = (arr, r, len, x, y, z, color, rx = 0, ry = 0, rz = 0) => {
    const g = new THREE.CapsuleGeometry(r, len, 2, 8);
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    if (rz) g.rotateZ(rz);
    g.translate(x, y, z);
    arr.push({ geo: g, color, disposeSource: true });
  };
  const pushLimb = (arr, a, b, r, color) => {
    _vA.set(a[0], a[1], a[2]);
    _vB.set(b[0], b[1], b[2]);
    const dist = _vA.distanceTo(_vB);
    const len = Math.max(0.02, dist - r * 1.4);
    const g = new THREE.CapsuleGeometry(r, len, 2, 7);
    _vC.subVectors(_vB, _vA).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(_upY, _vC);
    g.applyQuaternion(q);
    g.translate((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5);
    arr.push({ geo: g, color, disposeSource: true });
  };

  // 头部 + 可爱日漫半盔 + 护目镜（位于坐垫 z=-0.10 略前倾）
  pushSphere(baseParts, 0.118, 0, 1.49, -0.02, skin, 0.94, 1.04, 0.96);
  pushSphere(baseParts, 0.132, 0, 1.52, -0.045, helmet, 1.02, 0.96, 1.06);
  pushCapsule(baseParts, 0.024, 0.14, 0, 1.63, -0.04, helmetStripe, Math.PI * 0.5, 0, 0);
  // 护目镜暗玻片 + 脑后短发
  pushSphere(baseParts, 0.125, 0, 1.505, 0.025, visor, 0.95, 0.36, 0.65);
  pushSphere(baseParts, 0.108, 0, 1.44, -0.09, hair, 0.96, 0.80, 0.85);
  // 颈部 + 坐垫臀部牛仔裤
  pushCapsule(baseParts, 0.048, 0.06, 0, 1.37, -0.04, skin, 0.14, 0, 0);
  pushSphere(baseParts, 0.145, 0, 0.89, -0.12, jeans, 1.12, 0.72, 1.05);

  // 双腿自然屈膝踩在脚踏板（footY=0.37, footZ=0.18, footSpread=0.16）
  for (const s of [-1, 1]) {
    const hip = [s * 0.11, 0.88, -0.10];
    const knee = [s * 0.165, 0.72, 0.17];
    const ankle = [s * 0.16, 0.43, 0.17];
    pushLimb(baseParts, hip, knee, 0.068, jeans);
    pushLimb(baseParts, knee, ankle, 0.056, jeans);
    pushCapsule(baseParts, 0.044, 0.11, s * 0.16, 0.39, 0.21, shoe, Math.PI * 0.5, 0, 0);
    // 手掌紧握车把（handY=1.12, handZ=0.56, handSpread=0.28）
    pushSphere(baseParts, 0.036, s * 0.275, 1.12, 0.55, skin);
  }

  // 外套躯干与双臂（纯白顶点色供 6 色实例染色）
  pushCapsule(jacketParts, 0.155, 0.26, 0, 1.14, -0.06, whiteJacket, 0.20, 0, 0);
  pushSphere(jacketParts, 0.148, 0, 1.29, -0.03, shadowJacket, 1.14, 0.62, 0.92);
  for (const s of [-1, 1]) {
    const shoulder = [s * 0.18, 1.29, -0.03];
    const elbow = [s * 0.25, 1.13, 0.24];
    const wrist = [s * 0.275, 1.12, 0.53];
    pushLimb(jacketParts, shoulder, elbow, 0.052, whiteJacket);
    pushLimb(jacketParts, elbow, wrist, 0.044, shadowJacket);
  }

  return {
    baseGeo: mergeWithVertexColors(baseParts, { name: 'AnimeEbikeRiderBaseGeo' }),
    jacketGeo: mergeWithVertexColors(jacketParts, { name: 'AnimeEbikeRiderJacketGeo' }),
  };
}

/**
 * 构建单个舱内坐姿角色部件（头部、发型/司机帽、颈部、躯干外套、伸手扶方向盘或膝上双臂、坐姿大腿）
 */
function buildSeatedCabinOccupantParts({
  x = 0,
  hipY = 0.55,
  torsoY = 0.82,
  headY = 1.15,
  z = 0,
  wheel = null, // { x, y, z, halfSpan }；为 null 时为乘客自然落手坐姿
  shirtColor = 0xf2f4f8,
  shirtShadow = 0xdce2ea,
  pantsColor = 0x2c3648,
  skinColor = 0xf5d6bc,
  hairColor = 0x242832,
  capColor = null,
  capBadgeColor = 0xdcb452,
  collarColor = null,
}) {
  const parts = [];
  const pushSphere = (r, px, py, pz, color, sx = 1, sy = 1, sz = 1) => {
    const g = new THREE.SphereGeometry(r, r < 0.08 ? 6 : 8, r < 0.08 ? 4 : 5);
    if (sx !== 1 || sy !== 1 || sz !== 1) g.scale(sx, sy, sz);
    g.translate(px, py, pz);
    parts.push({ geo: g, color, disposeSource: true });
  };
  const pushCapsule = (r, len, px, py, pz, color, rx = 0, ry = 0, rz = 0) => {
    const g = new THREE.CapsuleGeometry(r, len, 2, 7);
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    if (rz) g.rotateZ(rz);
    g.translate(px, py, pz);
    parts.push({ geo: g, color, disposeSource: true });
  };
  const pushLimb = (a, b, r, color) => {
    _vA.set(a[0], a[1], a[2]);
    _vB.set(b[0], b[1], b[2]);
    const dist = _vA.distanceTo(_vB);
    const len = Math.max(0.015, dist - r * 1.35);
    const g = new THREE.CapsuleGeometry(r, len, 2, 6);
    _vC.subVectors(_vB, _vA).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(_upY, _vC);
    g.applyQuaternion(q);
    g.translate((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5);
    parts.push({ geo: g, color, disposeSource: true });
  };

  // 头部 + 发型（或公交大檐帽）
  pushSphere(0.112, x, headY, z + 0.02, skinColor, 0.94, 1.02, 0.96);
  pushSphere(0.116, x, headY + 0.028, z - 0.012, hairColor, 1.02, 0.90, 1.04);
  if (capColor !== null) {
    pushSphere(0.122, x, headY + 0.068, z - 0.005, capColor, 1.06, 0.44, 1.08);
    // 帽檐前探 + 金色小帽徽
    pushSphere(0.088, x, headY + 0.048, z + 0.085, 0x1b2430, 1.15, 0.16, 0.72);
    pushSphere(0.022, x, headY + 0.082, z + 0.095, capBadgeColor, 1.0, 1.0, 0.5);
  }

  // 颈部 + 躯干衬衫/制服 + 肩部
  const neckY = (headY + torsoY + 0.13) * 0.5;
  pushCapsule(0.044, 0.04, x, neckY, z + 0.005, skinColor, 0.06, 0, 0);
  if (collarColor !== null) {
    pushSphere(0.072, x, neckY - 0.028, z + 0.012, collarColor, 1.25, 0.42, 1.0);
  }
  const torsoLen = Math.max(0.14, (headY - hipY) * 0.34);
  pushCapsule(0.148, torsoLen, x, torsoY, z - 0.01, shirtColor, 0.08, 0, 0);
  pushSphere(0.142, x, torsoY + torsoLen * 0.52, z, shirtShadow, 1.16, 0.56, 0.88);

  // 坐姿臀部与前伸大腿
  pushSphere(0.142, x, hipY, z - 0.02, pantsColor, 1.15, 0.62, 1.05);
  for (const s of [-1, 1]) {
    const hip = [x + s * 0.095, hipY + 0.01, z + 0.01];
    const knee = [x + s * 0.105, hipY + 0.02, z + 0.30];
    pushLimb(hip, knee, 0.062, pantsColor);
  }

  // 双臂：驾驶员扶方向盘 / 乘客自然放膝上
  const shoulderY = torsoY + torsoLen * 0.48;
  for (const s of [-1, 1]) {
    const shoulder = [x + s * 0.175, shoulderY, z + 0.01];
    if (wheel) {
      const hand = [wheel.x + s * wheel.halfSpan, wheel.y, wheel.z];
      const elbow = [
        (shoulder[0] + hand[0]) * 0.5 + s * 0.045,
        (shoulder[1] + hand[1]) * 0.5 - 0.08,
        (shoulder[2] + hand[2]) * 0.5 - 0.02,
      ];
      pushLimb(shoulder, elbow, 0.046, shirtColor);
      pushLimb(elbow, hand, 0.038, shirtShadow);
      pushSphere(0.032, hand[0], hand[1], hand[2], skinColor);
    } else {
      const elbow = [x + s * 0.19, torsoY - 0.02, z + 0.06];
      const hand = [x + s * 0.11, hipY + 0.08, z + 0.24];
      pushLimb(shoulder, elbow, 0.044, shirtColor);
      pushLimb(elbow, hand, 0.036, shirtShadow);
      pushSphere(0.029, hand[0], hand[1], hand[2], skinColor);
    }
  }

  return parts;
}

/** 1) 出租车驾驶员几何（左舵对齐 LiuzhouTaxi 座椅与方向盘） */
function buildTaxiDriverGeo() {
  const parts = buildSeatedCabinOccupantParts({
    x: 0.36,
    hipY: 0.52,
    torsoY: 0.78,
    headY: 1.12,
    z: -0.05,
    wheel: { x: 0.36, y: 0.85, z: 0.36, halfSpan: 0.14 },
    shirtColor: 0xf4f6f9,
    shirtShadow: 0xdde4ee,
    collarColor: 0x387c70,
    pantsColor: 0x263040,
    hairColor: 0x22262e,
  });
  return mergeWithVertexColors(parts, { name: 'TrafficTaxiDriverGeo' });
}

/** 2) 五菱宏光 MINIEV 驾驶员几何（左舵对齐 WulingMiniEV 座椅与方向盘） */
function buildMiniDriverGeo() {
  const parts = buildSeatedCabinOccupantParts({
    x: 0.32,
    hipY: 0.60,
    torsoY: 0.86,
    headY: 1.19,
    z: 0.04,
    wheel: { x: 0.32, y: 0.91, z: 0.40, halfSpan: 0.13 },
    shirtColor: 0xf6f4ee,
    shirtShadow: 0xe3dfd6,
    collarColor: 0xe6e0d4,
    pantsColor: 0x314056,
    hairColor: 0x2c2624,
  });
  return mergeWithVertexColors(parts, { name: 'TrafficMiniDriverGeo' });
}

/** 3) 柳州公交 026 驾驶员（制服+大檐帽）+ 3 位车厢坐姿乘客（合批单几何，0 额外 Draw Call） */
function buildBusOccupantsGeo() {
  const parts = [
    // 司机位（左舵 x=0.70，制服+大檐帽，双手扶方向盘 z=3.63）
    ...buildSeatedCabinOccupantParts({
      x: 0.70,
      hipY: 1.48,
      torsoY: 1.76,
      headY: 2.09,
      z: 3.16,
      wheel: { x: 0.70, y: 1.79, z: 3.63, halfSpan: 0.17 },
      shirtColor: 0x2e4e6e,
      shirtShadow: 0x223b54,
      collarColor: 0xe8eff5,
      pantsColor: 0x1f2a38,
      hairColor: 0x20242c,
      capColor: 0x243b54,
      capBadgeColor: 0xe5bc54,
    }),
    // 乘客 1：前中段右侧靠窗座
    ...buildSeatedCabinOccupantParts({
      x: -0.72,
      hipY: 1.48,
      torsoY: 1.75,
      headY: 2.07,
      z: 1.15,
      wheel: null,
      shirtColor: 0xc26a58,
      shirtShadow: 0xa65546,
      pantsColor: 0x2d3a4c,
      hairColor: 0x2b2422,
    }),
    // 乘客 2：中段左侧靠窗座
    ...buildSeatedCabinOccupantParts({
      x: 0.72,
      hipY: 1.48,
      torsoY: 1.75,
      headY: 2.07,
      z: -0.35,
      wheel: null,
      shirtColor: 0x4b877d,
      shirtShadow: 0x396d64,
      pantsColor: 0x353c48,
      hairColor: 0x242830,
    }),
    // 乘客 3：后排右侧靠窗座
    ...buildSeatedCabinOccupantParts({
      x: -0.72,
      hipY: 1.48,
      torsoY: 1.75,
      headY: 2.07,
      z: -2.55,
      wheel: null,
      shirtColor: 0xd6ae62,
      shirtShadow: 0xb9924d,
      pantsColor: 0x2b3648,
      hairColor: 0x2a2523,
    }),
  ];
  return mergeWithVertexColors(parts, { name: 'TrafficBusOccupantsGeo' });
}

/**
 * 羽化双锥形前照灯地面投光网格（无硬边矩形！）
 * - 局部 z ∈ [0.05, 1.0]，v ∈ [0, 1] 沿前进方向，u ∈ [0, 1] 横跨单锥宽度
 * - 每束光锥由 6×8 细分梯形组成（起点宽 0.42m -> 远端展开 1.95m），保证透视 UV 与羽化柔边 100% 顺滑
 */
function buildHeadlightConeGeo() {
  const segU = 6;
  const segV = 8;
  const positions = [];
  const uvs = [];
  const indices = [];
  let vertBase = 0;

  for (const side of [-1, 1]) {
    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const z = 0.05 + v * 0.95;
      const centerX = side * (0.46 + v * 0.18);
      const halfW = (0.42 + v * (1.95 - 0.42)) * 0.5;
      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        const x = centerX + (u * 2.0 - 1.0) * halfW;
        positions.push(x, 0.055, z);
        uvs.push(u, v);
      }
    }
    const stride = segU + 1;
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = vertBase + iv * stride + iu;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    vertBase += (segV + 1) * (segU + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.name = 'TrafficHeadlightConeGeo';
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** 自定义 GLSL 羽化车灯地面光锥材质（0 硬矩形边、柔暖象牙金核心 -> 暖琥珀外缘、支持 InstancedMesh） */
function createHeadlightConeMaterial() {
  const mat = new THREE.ShaderMaterial({
    name: 'TrafficHeadlightConeShaderMat',
    uniforms: {
      uOpacity: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vDistFade;

      void main() {
        vUv = uv;
        vec4 localPos = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          localPos = instanceMatrix * localPos;
        #endif
        vec4 mvPosition = modelViewMatrix * localPos;
        float dist = length(mvPosition.xyz);
        vDistFade = 1.0 - smoothstep(140.0, 380.0, dist);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vDistFade;

      void main() {
        float lonFade = smoothstep(0.0, 0.09, vUv.y) * pow(max(0.0, 1.0 - vUv.y), 2.35);
        float latDist = abs(vUv.x * 2.0 - 1.0);
        float latFade = pow(max(0.0, 1.0 - latDist * latDist), 2.2);
        float alpha = lonFade * latFade * uOpacity * vDistFade;
        if (alpha <= 0.002) discard;

        vec3 col = mix(vec3(1.0, 0.84, 0.52), vec3(1.0, 0.96, 0.82), latFade * (1.0 - vUv.y * 0.5));
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  mat.userData.isAnimeGlass = true;
  return mat;
}

/** 轻量夜间尾灯柔红光晕（居中位于车尾保险杠原点 z = 0，按实车宽横向缩放，绝不纵向拉伸） */
function buildTaillightGlowGeo() {
  const parts = [];
  for (const side of [-1, 1]) {
    const tail = new THREE.SphereGeometry(0.088, 7, 5);
    tail.scale(1.25, 0.68, 0.36);
    tail.translate(side * 0.56, 0, 0);
    parts.push({ geo: tail, color: 0xff3b47, disposeSource: true });
  }
  return mergeWithVertexColors(parts, { name: 'TrafficTaillightGlowGeo' });
}

/** 雨天高速轮胎水雾几何（车尾左右各一团柔和交叉羽化水汽精灵，0 动态光源） */
function buildRainSprayGeo() {
  const positions = [];
  const uvs = [];
  const indices = [];
  let base = 0;

  const pushQuad = (cx, cy, cz, w, h, rotY = 0) => {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const cs = Math.cos(rotY);
    const sn = Math.sin(rotY);
    const corners = [
      [-hw, -hh],
      [hw, -hh],
      [hw, hh],
      [-hw, hh],
    ];
    for (let k = 0; k < 4; k++) {
      const lx = corners[k][0];
      const ly = corners[k][1];
      positions.push(cx + lx * cs, cy + ly, cz - lx * sn);
    }
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    base += 4;
  };

  for (const side of [-1, 1]) {
    pushQuad(side * 0.52, 0.24, -0.25, 0.72, 0.52, 0);
    pushQuad(side * 0.52, 0.26, -0.52, 0.86, 0.58, side * 0.55);
  }

  const geo = new THREE.BufferGeometry();
  geo.name = 'TrafficRainSprayGeo';
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** 自定义 GLSL 雨天车尾轮胎水雾材质（柔和径向雾团，支持 InstancedMesh，白膜/无雨彻底隐藏） */
function createRainSprayMaterial() {
  const mat = new THREE.ShaderMaterial({
    name: 'TrafficRainSprayShaderMat',
    uniforms: {
      uOpacity: { value: 0.0 },
      uNightGlow: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vDistFade;

      void main() {
        vUv = uv;
        vec4 localPos = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          localPos = instanceMatrix * localPos;
        #endif
        vec4 mvPosition = modelViewMatrix * localPos;
        float dist = length(mvPosition.xyz);
        vDistFade = (1.0 - smoothstep(95.0, 215.0, dist)) * smoothstep(2.0, 5.0, dist);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform float uNightGlow;
      uniform float uTime;

      varying vec2 vUv;
      varying float vDistFade;

      void main() {
        vec2 c = vUv * 2.0 - 1.0;
        float r2 = dot(c, c);
        if (r2 >= 1.0) discard;
        float puff = pow(1.0 - r2, 2.0) * smoothstep(0.0, 0.28, vUv.y);
        float flicker = 0.88 + 0.12 * sin(uTime * 6.0 + vUv.x * 5.0);
        float alpha = puff * uOpacity * vDistFade * flicker;
        if (alpha <= 0.003) discard;

        vec3 daySpray = vec3(0.76, 0.84, 0.91);
        vec3 nightSpray = vec3(0.42, 0.56, 0.72);
        vec3 col = mix(daySpray, nightSpray, uNightGlow);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mat.userData.isAnimeGlass = true;
  return mat;
}

// ============================================================================
// 2. 路网与百里柳江深水航道构建（保留实测主次干道空间网格 + 坡度采样）
// ============================================================================

function buildDrivableRoadNetwork(geometryData) {
  const rawRoads = Array.isArray(geometryData?.roads) ? geometryData.roads : [];
  const runs = [];
  const grid = new Map();

  const bridgeSegGrid = new Map();
  const BRIDGE_SEG_CELL = 48;

  const distPointToSeg2D = (px, pz, ax, az, bx, bz) => {
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    if (lenSq <= 1e-6) return Math.hypot(px - ax, pz - az);
    const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
    return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
  };

  const registerRun = (pts, kind, width, name, isBridge = false, layer = 0, laneSpec = null) => {
    if (pts.length < 2) return;
    const cumLen = [0];
    let total = 0;
    let sumX = 0;
    let sumZ = 0;
    for (let i = 0; i < pts.length; i++) {
      sumX += pts[i][0];
      sumZ += pts[i][1];
      if (i > 0) {
        total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        cumLen.push(total);
      }
    }
    if (total < 34) return;
    const spec =
      laneSpec ||
      resolveRoadTrafficLaneSpec({
        path: pts,
        kind,
        width,
        name,
        bridge: isBridge,
        layer,
      });
    const roadW = Number.isFinite(spec.width) ? spec.width : clampRoadWidth(width, kind);
    const halfW = Number.isFinite(spec.halfW) ? spec.halfW : roadW * 0.5;
    const resolvedLayer = isBridge ? Math.max(1, Math.min(3, Number(layer) || 1)) : 0;
    const run = {
      index: runs.length,
      kind,
      name: name || '',
      isBridge: Boolean(isBridge),
      layer: resolvedLayer,
      pts,
      cumLen,
      len: total,
      cx: sumX / pts.length,
      cz: sumZ / pts.length,
      width: roadW,
      halfW,
      oneWay: Boolean(spec.oneWay),
      oneWayDir: spec.oneWayDir === -1 ? -1 : 1,
      bikeOnly: Boolean(spec.bikeOnly),
      motorLanes: spec.motorLanes || [],
      motorLanesNeg: spec.motorLanesNeg || spec.motorLanes || [],
      busLanes: spec.busLanes || [],
      busLanesNeg: spec.busLanesNeg || spec.busLanes || [],
      ebikeLanes: spec.ebikeLanes || [],
      ebikeLanesNeg: spec.ebikeLanesNeg || spec.ebikeLanes || [],
      dividerOffsets: spec.dividerOffsets || [],
      profileZone: spec.profileZone || 'generic',
      motorOffset:
        spec.motorLanes && spec.motorLanes.length > 0
          ? spec.motorLanes[0]
          : isBridge
            ? Math.max(0.85, Math.min(1.65, halfW * 0.36))
            : Math.max(1.55, Math.min(2.85, halfW * 0.46)),
      ebikeOffset:
        spec.ebikeLanes && spec.ebikeLanes.length > 0
          ? spec.ebikeLanes[0]
          : isBridge
            ? Math.max(1.45, Math.min(2.55, halfW * 0.62))
            : Math.max(2.25, Math.min(4.35, halfW - 0.80)),
      ySamples: null,
      ySampleStep: 4.0,
      ySampleLocked: false,
    };
    runs.push(run);

    if (run.isBridge) {
      const pad = halfW + 5.5;
      for (let i = 0; i < pts.length - 1; i++) {
        const ax = pts[i][0];
        const az = pts[i][1];
        const bx = pts[i + 1][0];
        const bz = pts[i + 1][1];
        const seg = { run, layer: resolvedLayer, ax, az, bx, bz, halfW };
        const minCx = Math.floor((Math.min(ax, bx) - pad) / BRIDGE_SEG_CELL);
        const maxCx = Math.floor((Math.max(ax, bx) + pad) / BRIDGE_SEG_CELL);
        const minCz = Math.floor((Math.min(az, bz) - pad) / BRIDGE_SEG_CELL);
        const maxCz = Math.floor((Math.max(az, bz) + pad) / BRIDGE_SEG_CELL);
        for (let cx = minCx; cx <= maxCx; cx++) {
          for (let cz = minCz; cz <= maxCz; cz++) {
            const bKey = ((cx & 0xffff) << 16) | (cz & 0xffff);
            let bList = bridgeSegGrid.get(bKey);
            if (!bList) {
              bList = [];
              bridgeSegGrid.set(bKey, bList);
            }
            bList.push(seg);
          }
        }
      }
    }

    const visitedCells = new Set();
    for (let i = 0; i < pts.length; i++) {
      const gx = Math.floor(pts[i][0] / STREAM_CELL_SIZE);
      const gz = Math.floor(pts[i][1] / STREAM_CELL_SIZE);
      const key = ((gx & 0xffff) << 16) | (gz & 0xffff);
      if (!visitedCells.has(key)) {
        visitedCells.add(key);
        let list = grid.get(key);
        if (!list) {
          list = [];
          grid.set(key, list);
        }
        list.push(run);
      }
    }
  };

  for (let i = 0; i < rawRoads.length; i++) {
    const r = rawRoads[i];
    if (!r || (r.kind !== 'primary' && r.kind !== 'secondary')) continue;
    // 纳入跨江主干大桥车流（仅跳过地下隧道 r.tunnel），由分层连续高程曲线 sampleRunY 精准托举
    if (r.tunnel) continue;
    const isBridge = Boolean(r.bridge);
    const layer = isBridge ? Math.max(1, Math.min(3, Number(r.layer) || 1)) : (Number(r.layer) || 0);
    const rawPts = r.path || r.points;
    if (!Array.isArray(rawPts) || rawPts.length < 2) continue;
    const laneSpec = resolveRoadTrafficLaneSpec(r);

    let current = [];
    for (let k = 0; k < rawPts.length; k++) {
      const pt = rawPts[k];
      if (!Array.isArray(pt) || pt.length < 2) continue;
      const x = Number(pt[0]);
      const z = Number(pt[1]);
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      const valid = isInsidePlinth(x, z, -16) && (isBridge || !isInsideLandmarkExclusion(x, z));
      if (valid) {
        if (current.length > 0) {
          const prev = current[current.length - 1];
          const segLen = Math.hypot(x - prev[0], z - prev[1]);
          if (segLen < 0.2) continue;
          if (isBridge && segLen > 35 && segLen <= 1400) {
            // 跨江大桥常见 2 点超长跨径（如文惠桥 587m、文昌桥 669m）：按 ~35m 线性细分以写入全部空间网格并平滑采样桥面标高
            const steps = Math.ceil(segLen / 35);
            for (let si = 1; si <= steps; si++) {
              const frac = si / steps;
              current.push([
                prev[0] + (x - prev[0]) * frac,
                prev[1] + (z - prev[1]) * frac,
              ]);
            }
            continue;
          }
          if (segLen > 140) {
            registerRun(current, r.kind, r.width, r.name, isBridge, layer, laneSpec);
            current = [[x, z]];
            continue;
          }
        }
        current.push([x, z]);
      } else {
        if (current.length >= 2) registerRun(current, r.kind, r.width, r.name, isBridge, layer, laneSpec);
        current = [];
      }
    }
    if (current.length >= 2) registerRun(current, r.kind, r.width, r.name, isBridge, layer, laneSpec);
  }

  function hasHigherBridgeOverhead(run, x, z, extraMargin = 5.0) {
    const cx = Math.floor(x / BRIDGE_SEG_CELL);
    const cz = Math.floor(z / BRIDGE_SEG_CELL);
    const bKey = ((cx & 0xffff) << 16) | (cz & 0xffff);
    const list = bridgeSegGrid.get(bKey);
    if (!list) return false;
    const myLayer = run ? run.layer : 0;
    for (let i = 0; i < list.length; i++) {
      const seg = list[i];
      if (seg.run === run) continue;
      if (seg.layer <= myLayer) continue;
      if (distPointToSeg2D(x, z, seg.ax, seg.az, seg.bx, seg.bz) <= seg.halfW + extraMargin) {
        return true;
      }
    }
    return false;
  }

  const _nearSeen = new Set();
  const _nearOut = [];

  function queryNear(ax, az, radius = STREAM_RADIUS) {
    const rCells = Math.ceil(radius / STREAM_CELL_SIZE);
    const cgx = Math.floor(ax / STREAM_CELL_SIZE);
    const cgz = Math.floor(az / STREAM_CELL_SIZE);
    _nearSeen.clear();
    _nearOut.length = 0;
    const maxR2 = (radius + 140) * (radius + 140);
    for (let dx = -rCells; dx <= rCells; dx++) {
      for (let dz = -rCells; dz <= rCells; dz++) {
        const key = (((cgx + dx) & 0xffff) << 16) | ((cgz + dz) & 0xffff);
        const bucket = grid.get(key);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const run = bucket[i];
          if (_nearSeen.has(run.index)) continue;
          _nearSeen.add(run.index);
          const d2 = (run.cx - ax) * (run.cx - ax) + (run.cz - az) * (run.cz - az);
          if (d2 <= maxR2 || run.len > radius) _nearOut.push(run);
        }
      }
    }
    return _nearOut;
  }

  return { runs, queryNear, hasHigherBridgeOverhead };
}

function samplePolylineAt(run, dist, dir, lateralOffset, out) {
  const clamped = Math.max(0, Math.min(run.len, dist));
  const { pts, cumLen } = run;
  let lo = 0;
  let hi = cumLen.length - 2;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cumLen[mid + 1] < clamped) lo = mid + 1;
    else hi = mid;
  }
  const segLen = Math.max(1e-4, cumLen[lo + 1] - cumLen[lo]);
  const t = Math.max(0, Math.min(1, (clamped - cumLen[lo]) / segLen));
  const ax = pts[lo][0];
  const az = pts[lo][1];
  const bx = pts[lo + 1][0];
  const bz = pts[lo + 1][1];
  let fx = (bx - ax) / segLen;
  let fz = (bz - az) / segLen;
  if (dir < 0) {
    fx = -fx;
    fz = -fz;
  }
  const rx = -fz;
  const rz = fx;
  out.x = ax + (bx - ax) * t + rx * lateralOffset;
  out.z = az + (bz - az) * t + rz * lateralOffset;
  out.fx = fx;
  out.fz = fz;
  out.rx = rx;
  out.rz = rz;
  return out;
}

function catmullRomClosed(controlPts, samplesPerSeg = 24) {
  const vecs = controlPts.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(vecs, true, 'centripetal', 0.5);
  const totalSegments = Math.max(controlPts.length, controlPts.length * samplesPerSeg);
  const sampled = curve.getPoints(totalSegments);
  const pts = sampled.map((v) => [v.x, v.z]);
  // 确保首尾严格闭合
  if (pts.length > 1) {
    pts[pts.length - 1] = [pts[0][0], pts[0][1]];
  }
  return pts;
}

function buildSmoothRiverTrack() {
  const pts = catmullRomClosed(RIVER_LOOP_CONTROL_POINTS, 24);
  const cumLen = [0];
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    cumLen.push(len);
  }
  return { pts, cumLen, len };
}

function sampleClosedLoopAt(track, dist, out) {
  const L = track.len;
  const wrapped = L > 1e-4 ? ((dist % L) + L) % L : 0;
  const { pts, cumLen } = track;
  let lo = 0;
  let hi = cumLen.length - 2;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cumLen[mid + 1] < wrapped) lo = mid + 1;
    else hi = mid;
  }
  const segLen = Math.max(1e-4, cumLen[lo + 1] - cumLen[lo]);
  const t = Math.max(0, Math.min(1, (wrapped - cumLen[lo]) / segLen));
  const ax = pts[lo][0];
  const az = pts[lo][1];
  const bx = pts[lo + 1][0];
  const bz = pts[lo + 1][1];
  const fx = (bx - ax) / segLen;
  const fz = (bz - az) / segLen;
  out.x = ax + (bx - ax) * t;
  out.z = az + (bz - az) * t;
  out.fx = fx;
  out.fz = fz;
  out.rx = -fz;
  out.rz = fx;
  return out;
}

// ============================================================================
// 3. 主工厂函数：createCityLivingTraffic
// ============================================================================

export function createCityLivingTraffic({
  crosswalkIndex = null,
  geometryData = null,
  mapCtx = null,
  collision = null,
  waterY = -5.0,
  materials = null,
  qualityTier = 'high',
  mobileLite = false,
} = {}) {
  let currentQualityTier = typeof qualityTier === 'string' && qualityTier ? qualityTier : (mobileLite ? 'mobile' : 'high');
  let isMobileTier = Boolean(mobileLite || currentQualityTier === 'mobile');
  const getRoadCapForKind = (kind) => (isMobileTier ? (MOBILE_ROAD_CAPS[kind] ?? ROAD_COUNTS[kind]) : ROAD_COUNTS[kind]);
  let trafficRhythm = null, trafficIsMobile = null;
  const targetSlots = {...ROAD_COUNTS};
  const isSlotEnabledForTier = (slot) => slot.localIdx < getRoadCapForKind(slot.kind);

  const group = new THREE.Group();
  group.name = 'CityLivingTraffic';

  // 动静分离：道路车流子组跳过江面平面反射 Pass（省去大量倒影 Draw Calls 与三角面），百里柳江游船子组完整参与江面实时倒影！
  const roadTrafficGroup = new THREE.Group();
  roadTrafficGroup.name = 'CityLivingRoadTraffic';
  roadTrafficGroup.userData.skipPlanarReflection = true;
  group.add(roadTrafficGroup);

  const riverFleetGroup = new THREE.Group();
  riverFleetGroup.name = 'BailiLiujiangRiverFleet';
  group.add(riverFleetGroup);
  group.userData.roadTrafficGroup = roadTrafficGroup;
  group.userData.riverFleetGroup = riverFleetGroup;

  const network = buildDrivableRoadNetwork(geometryData);
  const riverTrack = buildSmoothRiverTrack();

  const ownedGeometries = [];
  const ownedClonedMaterials = [];
  const allInstancedMeshes = [];
  const clayToonEntries = [];
  const clayHideMeshes = [];

  // ---------- A. 临时提取 4 类实车分层网格后立即销毁原 LOD-0 原型车（零原型常驻内存，夜间车灯纯参数驱动） ----------
  const extractOptsBase = {
    parentGroup: roadTrafficGroup,
    ownedGeometries,
    ownedClonedMaterials,
    clayToonEntries,
    clayHideMeshes,
  };

  let wulingMiniPack;
  {
    const miniTpl = createWulingMiniEV(materials, { isRemote: true });
    miniTpl.update?.(0, { headlightsOn: false, engineRunning: true, nightFactor: 0 });
    wulingMiniPack = extractInstancedVehicleLayers(miniTpl, ROAD_COUNTS.wulingMini, 'Traffic_WulingMini', {
      ...extractOptsBase,
      splitMiniEvMacaron: true,
      tintPalette: MINI_PALETTE,
    });
    miniTpl.dispose?.();
  }
  let liuzhouTaxiPack;
  {
    const taxiTpl = createLiuzhouTaxi(materials, { isRemote: true });
    taxiTpl.update?.(0, { headlightsOn: false, nightFactor: 0 });
    liuzhouTaxiPack = extractInstancedVehicleLayers(taxiTpl, ROAD_COUNTS.liuzhouTaxi, 'Traffic_LiuzhouTaxi', extractOptsBase);
    taxiTpl.dispose?.();
  }
  let cityBusPack;
  {
    const busTpl = createLiujiangNightBus(materials, { isRemote: true });
    busTpl.update?.(0, { parked: false, headlightsOn: false, nightFactor: 0 });
    cityBusPack = extractInstancedVehicleLayers(busTpl, ROAD_COUNTS.cityBus, 'Traffic_CityBus', extractOptsBase);
    busTpl.dispose?.();
  }
  let ebikePack;
  {
    const ebikeTpl = createEBike(materials, { isRemote: true });
    ebikeTpl.update?.(0, { parked: false, headlightsOn: true, isNight: true });
    ebikePack = extractInstancedVehicleLayers(ebikeTpl, ROAD_COUNTS.ebikeRider, 'Traffic_EBike', extractOptsBase);
    ebikeTpl.dispose?.();
  }
  const allNightLampMats = [
    ...wulingMiniPack.nightLampMats,
    ...liuzhouTaxiPack.nightLampMats,
    ...cityBusPack.nightLampMats,
    ...ebikePack.nightLampMats,
  ];
  const busGlassParamMat = cityBusPack.busGlassMat || null;

  // 为真实「柳快送」电动车叠加日漫赛璐璐骑手（基础身形不染色 + 6 色通勤外套）
  const riderGeos = buildAnimeEbikeRiderGeos();
  ownedGeometries.push(riderGeos.baseGeo, riderGeos.jacketGeo);

  const riderBaseMat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    vertexColors: true,
    gradientMap: getAnimeToonGradient('crisp3'),
  });
  riderBaseMat.name = 'Traffic_EbikeRiderBaseToonMat';
  const riderJacketMat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    vertexColors: true,
    gradientMap: getAnimeToonGradient('crisp3'),
  });
  riderJacketMat.name = 'Traffic_EbikeRiderJacketToonMat';
  ownedClonedMaterials.push(riderBaseMat, riderJacketMat);
  clayToonEntries.push(
    { mat: riderBaseMat, origVertexColors: true, origMap: null, origColorHex: 0xffffff },
    { mat: riderJacketMat, origVertexColors: true, origMap: null, origColorHex: 0xffffff }
  );

  const riderBaseMesh = new THREE.InstancedMesh(riderGeos.baseGeo, riderBaseMat, ROAD_COUNTS.ebikeRider);
  riderBaseMesh.name = 'Traffic_EbikeRider_Base';
  riderBaseMesh.frustumCulled = false;
  riderBaseMesh.castShadow = false;
  riderBaseMesh.receiveShadow = false;
  riderBaseMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  riderBaseMesh.userData.obstacle = false; // collision-allow-passthrough: dynamic moving ebike rider
  roadTrafficGroup.add(riderBaseMesh);

  const riderJacketMesh = new THREE.InstancedMesh(riderGeos.jacketGeo, riderJacketMat, ROAD_COUNTS.ebikeRider);
  riderJacketMesh.name = 'Traffic_EbikeRider_Jacket';
  riderJacketMesh.frustumCulled = false;
  riderJacketMesh.castShadow = false;
  riderJacketMesh.receiveShadow = false;
  riderJacketMesh.count = 0;
  riderJacketMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  riderJacketMesh.userData.obstacle = false; // collision-allow-passthrough: dynamic moving ebike rider jacket
  const riderJacketSlotColors = new Uint32Array(ROAD_COUNTS.ebikeRider);
  const tmpColor = new THREE.Color();
  for (let i = 0; i < ROAD_COUNTS.ebikeRider; i++) {
    const hex = RIDER_JACKET_PALETTE[i % RIDER_JACKET_PALETTE.length];
    riderJacketSlotColors[i] = hex;
    tmpColor.setHex(hex);
    riderJacketMesh.setColorAt(i, tmpColor);
  }
  riderJacketMesh.userData.slotColors = riderJacketSlotColors;
  if (riderJacketMesh.instanceColor) riderJacketMesh.instanceColor.needsUpdate = true;
  roadTrafficGroup.add(riderJacketMesh);

  // 为全部 3 类透明风挡四轮车挂载日漫赛璐璐坐姿驾驶员（公交含 3 位车厢乘客，杜绝无人驾驶空舱！）
  const taxiDriverGeo = buildTaxiDriverGeo();
  const miniDriverGeo = buildMiniDriverGeo();
  const busOccupantsGeo = buildBusOccupantsGeo();
  ownedGeometries.push(taxiDriverGeo, miniDriverGeo, busOccupantsGeo);

  const cabinOccupantMat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    vertexColors: true,
    gradientMap: getAnimeToonGradient('crisp3'),
  });
  cabinOccupantMat.name = 'Traffic_CabinOccupantToonMat';
  ownedClonedMaterials.push(cabinOccupantMat);
  clayToonEntries.push({
    mat: cabinOccupantMat,
    origVertexColors: true,
    origMap: null,
    origColorHex: 0xffffff,
  });

  function makeOccupantInstanced(geo, count, name, tintPalette = null) {
    const im = new THREE.InstancedMesh(geo, cabinOccupantMat, count);
    im.name = name;
    im.frustumCulled = false;
    im.castShadow = false;
    im.receiveShadow = false;
    im.count = 0;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.userData.obstacle = false; // collision-allow-passthrough: seated driver/passenger inside moving vehicle
    if (tintPalette) {
      const slotColors = new Uint32Array(count);
      const c = new THREE.Color();
      for (let i = 0; i < count; i++) {
        const hex = tintPalette[i % tintPalette.length];
        slotColors[i] = hex;
        c.setHex(hex);
        im.setColorAt(i, c);
      }
      im.userData.slotColors = slotColors;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
    roadTrafficGroup.add(im);
    return im;
  }

  const taxiDriverMesh = makeOccupantInstanced(taxiDriverGeo, ROAD_COUNTS.liuzhouTaxi, 'Traffic_TaxiDriver', DRIVER_TINT_PALETTE);
  const miniDriverMesh = makeOccupantInstanced(miniDriverGeo, ROAD_COUNTS.wulingMini, 'Traffic_MiniDriver', DRIVER_TINT_PALETTE);
  const busOccupantsMesh = makeOccupantInstanced(busOccupantsGeo, ROAD_COUNTS.cityBus, 'Traffic_BusOccupants', null);

  const roadLayerGroups = {
    wulingMini: [...wulingMiniPack.layers],
    liuzhouTaxi: [...liuzhouTaxiPack.layers],
    cityBus: [...cityBusPack.layers],
    ebikeRider: [...ebikePack.layers, riderBaseMesh, riderJacketMesh],
  };
  const roadOccupantMeshes = {
    wulingMini: miniDriverMesh,
    liuzhouTaxi: taxiDriverMesh,
    cityBus: busOccupantsMesh,
    ebikeRider: null,
  };
  for (const arr of Object.values(roadLayerGroups)) {
    for (let i = 0; i < arr.length; i++) allInstancedMeshes.push(arr[i]);
  }
  allInstancedMeshes.push(miniDriverMesh, taxiDriverMesh, busOccupantsMesh);

  // 夜间车灯羽化地面光锥（自定义 GLSL ShaderMaterial，0 硬矩形、0 动态点光）+ 保险杠柔红尾灯晕
  const headlightMat = createHeadlightConeMaterial();
  const taillightMat = new THREE.MeshBasicMaterial({
    color: 0xff3b47,
    vertexColors: true,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: true,
  });
  taillightMat.name = 'TrafficTaillightGlowMat';
  taillightMat.userData.isAnimeGlass = true;
  ownedClonedMaterials.push(headlightMat, taillightMat);

  const headlightGeo = buildHeadlightConeGeo();
  const taillightGeo = buildTaillightGlowGeo();
  ownedGeometries.push(headlightGeo, taillightGeo);

  const headlightMesh = new THREE.InstancedMesh(headlightGeo, headlightMat, TOTAL_ROAD_SLOTS);
  headlightMesh.name = 'Traffic_Headlights';
  headlightMesh.frustumCulled = false;
  headlightMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  headlightMesh.userData.obstacle = false; // collision-allow-passthrough: additive night headlight glow
  headlightMesh.userData.skipAnimeOutline = true;
  headlightMesh.visible = false;
  roadTrafficGroup.add(headlightMesh);

  const taillightMesh = new THREE.InstancedMesh(taillightGeo, taillightMat, TOTAL_ROAD_SLOTS);
  taillightMesh.name = 'Traffic_Taillights';
  taillightMesh.frustumCulled = false;
  taillightMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  taillightMesh.userData.obstacle = false; // collision-allow-passthrough: additive night taillight glow
  taillightMesh.userData.skipAnimeOutline = true;
  taillightMesh.visible = false;
  roadTrafficGroup.add(taillightMesh);

  // 雨天高速车尾轮胎水雾（仅 rainIntensity >= 0.25 且非白膜时显示，1 Draw Call）
  const rainSprayGeo = buildRainSprayGeo();
  const rainSprayMat = createRainSprayMaterial();
  ownedGeometries.push(rainSprayGeo);
  ownedClonedMaterials.push(rainSprayMat);

  const rainSprayMesh = new THREE.InstancedMesh(rainSprayGeo, rainSprayMat, TOTAL_ROAD_SLOTS);
  rainSprayMesh.name = 'Traffic_RainSpray';
  rainSprayMesh.frustumCulled = false;
  rainSprayMesh.castShadow = false;
  rainSprayMesh.receiveShadow = false;
  rainSprayMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  rainSprayMesh.userData.obstacle = false; // collision-allow-passthrough: rain tire spray mist behind moving vehicles
  rainSprayMesh.userData.skipAnimeOutline = true;
  rainSprayMesh.visible = false;
  roadTrafficGroup.add(rainSprayMesh);

  allInstancedMeshes.push(headlightMesh, taillightMesh, rainSprayMesh);

  // ---------- B. 挂载百里柳江三大实景地标船队（6 水上公交 + 3 非凡1号 + 3 泰升金龙号 = 12 艘） ----------
  const fleet = getBailiLiujiangFleetPrototypes();
  const fleetProtos = {
    waterBus: fleet.waterBus,
    feifanYacht: fleet.feifanYacht,
    jinlongBoat: fleet.jinlongBoat,
  };

  function makeFleetInstanced(geo, mat, count, name, skipOutline = false) {
    if (!geo || !mat) return null;
    const im = new THREE.InstancedMesh(geo, mat, count);
    im.name = name;
    im.frustumCulled = false;
    im.castShadow = false;
    im.receiveShadow = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.userData.obstacle = false; // collision-allow-passthrough: river vessel sailing on Baili Liujiang
    if (skipOutline) im.userData.skipAnimeOutline = true;
    riverFleetGroup.add(im);
    allInstancedMeshes.push(im);
    return im;
  }

  function mountVesselKind(kind, count, labelPrefix) {
    const p = fleetProtos[kind];
    const body = makeFleetInstanced(p?.body, p?.paint, count, `${labelPrefix}_Body`, false);
    const glass = makeFleetInstanced(p?.glass, p?.glazing, count, `${labelPrefix}_Glass`, true);
    const signs = makeFleetInstanced(p?.signs, p?.lettering, count, `${labelPrefix}_Signs`, true);
    const lamps = makeFleetInstanced(p?.lamps, p?.lampsMat, count, `${labelPrefix}_Lamps`, true);
    if (glass) {
      glass.userData.isClayHidden = true;
      clayHideMeshes.push(glass);
    }
    if (signs) {
      signs.userData.isClayHidden = true;
      clayHideMeshes.push(signs);
    }
    if (lamps) {
      lamps.userData.isClayHidden = true;
      clayHideMeshes.push(lamps);
    }
    const layers = [body, glass, signs, lamps].filter(Boolean);
    return { proto: p, body, glass, signs, lamps, layers };
  }

  const fleetGroups = {
    waterBus: mountVesselKind('waterBus', BOAT_COUNTS.waterBus, 'River_WaterBus'),
    feifanYacht: mountVesselKind('feifanYacht', BOAT_COUNTS.feifanYacht, 'River_FeifanYacht'),
    jinlongBoat: mountVesselKind('jinlongBoat', BOAT_COUNTS.jinlongBoat, 'River_JinlongBoat'),
  };

  const wakeMat = typeof fleet.createWakeMaterial === 'function' ? fleet.createWakeMaterial() : null;
  const wakeMesh =
    fleet.wakeGeo && wakeMat
      ? makeFleetInstanced(fleet.wakeGeo, wakeMat, TOTAL_BOATS, 'River_BoatWake', true)
      : null;
  if (wakeMesh) {
    wakeMesh.renderOrder = 2;
  }

  // ---------- C. 确定性伪随机 & 路面实测高程采样缓存 ----------
  let rngState = 20261204;
  function rand() {
    rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0;
    return rngState / 4294967296;
  }

  const deckYCache = new Map();
  const DECK_CACHE_MAX = 2048;
  const DECK_RAYCAST_RADIUS_SQ = 320 * 320;

  function setDeckYCache(key, val) {
    if (deckYCache.size >= DECK_CACHE_MAX) {
      let drop = 256;
      for (const oldKey of deckYCache.keys()) {
        deckYCache.delete(oldKey);
        if (--drop <= 0) break;
      }
    }
    deckYCache.set(key, val);
  }

  function sampleRoadY(x, z, useDeck = false, isBridge = false, layer = 0, refY = null) {
    let rawY = DECK_LIFT;
    if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
      const h = mapCtx.sampleHeight(x, z);
      if (Number.isFinite(h)) rawY = h + DECK_LIFT;
    }
    if ((useDeck || isBridge) && collision && typeof collision.sampleWalkableY === 'function') {
      const gx = Math.round(x * 0.667);
      const gz = Math.round(z * 0.667);
      const layerTag = isBridge ? Math.max(1, Math.min(3, Number(layer) || 1)) : 0;
      const useCache = !Number.isFinite(refY);
      // 整数键包含 layerTag（0=地面, 1/2/3=高架分层），彻底杜绝多层立交同 XZ 缓存串层污染
      const key = useCache ? ((layerTag << 29) | (((gx & 0x3fff) << 14) | (gz & 0x3fff))) : 0;
      if (useCache) {
        const cached = deckYCache.get(key);
        if (cached !== undefined) {
          return isBridge ? cached : Math.max(rawY, cached);
        }
      }
      if (isBridge) {
        if (Number.isFinite(refY)) {
          const hit = collision.sampleWalkableY(x, z, refY, { stepUp: 1.35 });
          if (hit && !hit.inWaterBlocked && Number.isFinite(hit.y) && Math.abs(hit.y - refY) <= 1.35) {
            return hit.y + 0.015;
          }
          return refY;
        }
        const hit = collision.sampleWalkableY(x, z, 28.0, { stepUp: 28.0 });
        if (hit && !hit.inWaterBlocked && Number.isFinite(hit.y) && hit.y >= waterY + 1.5 && hit.y <= 32.0) {
          const deckY = hit.y + 0.015;
          if (useCache) setDeckYCache(key, deckY);
          return deckY;
        }
        const fallbackBridgeY = Number.isFinite(rawY) && rawY > waterY + 2.0 ? rawY : 6.0;
        if (useCache) setDeckYCache(key, fallbackBridgeY);
        return fallbackBridgeY;
      }
      const maxAboveRaw = Number.isFinite(refY) ? 0.90 : 1.35;
      const hit = collision.sampleWalkableY(x, z, rawY + 0.55, { stepUp: 1.0 });
      if (
        hit &&
        !hit.inWaterBlocked &&
        Number.isFinite(hit.y) &&
        hit.y >= rawY - 0.35 &&
        hit.y <= rawY + maxAboveRaw
      ) {
        const deckY = hit.y + 0.012;
        const resolvedY = Math.max(rawY, deckY);
        if (useCache) setDeckYCache(key, resolvedY);
        return resolvedY;
      }
      if (useCache) setDeckYCache(key, rawY);
      return rawY;
    }
    return isBridge && rawY <= waterY + 2.0 ? 6.0 : rawY;
  }

  // 分层连续高程曲线（Per-Run Elevation Profile）：彻底根治飞鹅立交/潭中立交/文昌桥东/白沙北下层车流误吸附上层高架横穿 Bug
  const _profSampleTmp = { x: 0, z: 0, fx: 0, fz: 1, rx: -1, rz: 0 };
  let runtimeProfilesUnlocked = false;

  function ensureRunElevationProfile(run) {
    if (!run) return null;
    if (run.ySamples && (run.ySampleLocked || !runtimeProfilesUnlocked)) {
      return run.ySamples;
    }
    const step = run.ySampleStep || 4.0;
    const count = Math.max(2, Math.ceil(run.len / step) + 1);
    const yArr = new Float32Array(count);
    const rawArr = new Float32Array(count);
    const pxArr = new Float32Array(count);
    const pzArr = new Float32Array(count);
    const anchor = new Uint8Array(count);
    const canRay = Boolean(collision && typeof collision.sampleWalkableY === 'function');

    for (let k = 0; k < count; k++) {
      const d = k === count - 1 ? run.len : Math.min(run.len, k * step);
      samplePolylineAt(run, d, 1, 0, _profSampleTmp);
      const px = _profSampleTmp.x;
      const pz = _profSampleTmp.z;
      pxArr[k] = px;
      pzArr[k] = pz;
      let rawY = DECK_LIFT;
      if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
        const h = mapCtx.sampleHeight(px, pz);
        if (Number.isFinite(h)) rawY = h + DECK_LIFT;
      }
      rawArr[k] = rawY;
      yArr[k] = run.isBridge && rawY <= waterY + 2.0 ? 6.0 : rawY;
    }

    if (!canRay) {
      run.ySamples = yArr;
      run.ySampleLocked = false;
      return yArr;
    }

    if (!run.isBridge) {
      // 地面道路（layer 0）：严格贴地，下穿桥下/立交下时严禁吸附上方低桥面或引道板
      for (let k = 0; k < count; k++) {
        const px = pxArr[k];
        const pz = pzArr[k];
        const rawY = rawArr[k];
        const underBridge = network.hasHigherBridgeOverhead(run, px, pz, 5.5);
        const cap = underBridge ? 0.85 : 1.35;
        const hit = collision.sampleWalkableY(px, pz, rawY + (underBridge ? 0.35 : 0.6), {
          stepUp: underBridge ? 0.65 : 1.0,
        });
        if (hit && !hit.inWaterBlocked && Number.isFinite(hit.y) && hit.y >= rawY - 0.35 && hit.y <= rawY + cap) {
          yArr[k] = Math.max(rawY, hit.y + 0.012);
        } else {
          yArr[k] = rawY;
        }
      }
    } else {
      // 高架与跨江大桥（layer 1 / 2 / 3）：
      // Pass 1：仅在上方无更高层高架遮挡的安全区段采样真实桥面锚点
      for (let k = 0; k < count; k++) {
        const px = pxArr[k];
        const pz = pzArr[k];
        const rawY = rawArr[k];
        const underHigher = network.hasHigherBridgeOverhead(run, px, pz, 5.5);
        if (!underHigher) {
          const hit = collision.sampleWalkableY(px, pz, 28.0, { stepUp: 28.0 });
          if (hit && !hit.inWaterBlocked && Number.isFinite(hit.y) && hit.y >= waterY + 1.5 && hit.y <= 32.0) {
            yArr[k] = hit.y + 0.015;
            anchor[k] = 1;
          }
        }
      }

      // Pass 2：双向悬崖高台孤岛检测 + 局部尖峰异常锚点剔除（捕获同层交叉如文昌桥东/白沙北及高架挑檐误命中！）
      if (run.layer <= 2) {
        // 2a) 双向垂直悬崖高台检测：真实桥梁坡度 <=10%（每 4m 步 <=0.4m），任何 >2.2m 垂直跃升形成的假高台全部剥离
        const CLIFF_JUMP = 2.2;
        const MAX_ISLAND_SAMPLES = 16; // 覆盖 <=64m 宽的双幅大桥/多层立交跨下区段
        let prevAnchorIdx = -1;
        for (let k = 0; k < count; k++) {
          if (!anchor[k]) continue;
          if (prevAnchorIdx >= 0 && k - prevAnchorIdx <= 3 && yArr[k] - yArr[prevAnchorIdx] > CLIFF_JUMP) {
            const baseY = yArr[prevAnchorIdx];
            let endK = k;
            let droppedBack = false;
            while (endK < count && endK - k < MAX_ISLAND_SAMPLES) {
              if (anchor[endK] && yArr[endK] <= baseY + 1.8) {
                droppedBack = true;
                break;
              }
              endK++;
            }
            if (droppedBack || endK >= count) {
              for (let j = k; j < endK; j++) anchor[j] = 0;
              k = endK - 1;
              continue;
            }
          }
          prevAnchorIdx = k;
        }
        // 反向扫描捕获贴近起点的假高台
        let nextAnchorIdx = -1;
        for (let k = count - 1; k >= 0; k--) {
          if (!anchor[k]) continue;
          if (nextAnchorIdx >= 0 && nextAnchorIdx - k <= 3 && yArr[k] - yArr[nextAnchorIdx] > CLIFF_JUMP) {
            const baseY = yArr[nextAnchorIdx];
            let startK = k;
            let droppedBack = false;
            while (startK >= 0 && k - startK < MAX_ISLAND_SAMPLES) {
              if (anchor[startK] && yArr[startK] <= baseY + 1.8) {
                droppedBack = true;
                break;
              }
              startK--;
            }
            if (droppedBack || startK < 0) {
              for (let j = startK + 1; j <= k; j++) anchor[j] = 0;
              k = startK + 1;
              continue;
            }
          }
          nextAnchorIdx = k;
        }

        // 2b) 二次邻接插值尖峰剔除
        const vals = [];
        for (let k = 0; k < count; k++) {
          if (anchor[k]) vals.push(yArr[k]);
        }
        if (vals.length >= 3) {
          vals.sort((a, b) => a - b);
          const q35 = vals[Math.floor(vals.length * 0.35)];
          for (let k = 0; k < count; k++) {
            if (!anchor[k]) continue;
            if (yArr[k] - q35 > 4.5) {
              let hasLowNeighbor = false;
              for (let j = Math.max(0, k - 4); j <= Math.min(count - 1, k + 4); j++) {
                if (j !== k && anchor[j] && yArr[k] - yArr[j] > 3.2) {
                  hasLowNeighbor = true;
                  break;
                }
              }
              if (hasLowNeighbor) anchor[k] = 0;
            }
          }
          for (let k = 0; k < count; k++) {
            if (!anchor[k]) continue;
            let kL = -1;
            let kR = -1;
            for (let j = k - 1; j >= 0; j--) {
              if (anchor[j]) { kL = j; break; }
            }
            for (let j = k + 1; j < count; j++) {
              if (anchor[j]) { kR = j; break; }
            }
            if (kL >= 0 && kR >= 0) {
              const frac = (k - kL) / (kR - kL);
              const interp = yArr[kL] + (yArr[kR] - yArr[kL]) * frac;
              if (yArr[k] - interp > 3.0) anchor[k] = 0;
            } else if (kL >= 0 && k - kL <= 2 && yArr[k] - yArr[kL] > 4.0) {
              anchor[k] = 0;
            } else if (kR >= 0 && kR - k <= 2 && yArr[k] - yArr[kR] > 4.0) {
              anchor[k] = 0;
            }
          }
        }
      }

      // 若整条短匝道/下穿段完全被上层高架覆盖（0 锚点），按层级低基准参考高度安全探测下层真实路面
      let anchorCount = 0;
      for (let k = 0; k < count; k++) anchorCount += anchor[k];
      if (anchorCount === 0) {
        for (let k = 0; k < count; k++) {
          const rawY = rawArr[k];
          const seedRef = run.layer === 1 ? rawY + 0.6 : run.layer === 2 ? rawY + 6.5 : rawY + 12.0;
          const hit = collision.sampleWalkableY(pxArr[k], pzArr[k], seedRef, { stepUp: 2.0 });
          if (hit && !hit.inWaterBlocked && Number.isFinite(hit.y) && hit.y <= seedRef + 2.2 && hit.y >= waterY + 1.5) {
            yArr[k] = hit.y + 0.015;
          } else {
            yArr[k] = rawY > waterY + 2.0 ? rawY : 6.0;
          }
          anchor[k] = 1;
        }
      }

      // Pass 3：对所有下穿遮挡区段（anchor=0），基于两侧干净桥面线性期望高程 + 严格 stepUp=1.35m 二次贴合下层真实桥面（绝不误吸上层）
      for (let k = 0; k < count; k++) {
        if (anchor[k]) continue;
        let kL = -1;
        let kR = -1;
        for (let j = k - 1; j >= 0; j--) {
          if (anchor[j]) { kL = j; break; }
        }
        for (let j = k + 1; j < count; j++) {
          if (anchor[j]) { kR = j; break; }
        }
        let expectedY = rawArr[k];
        if (kL >= 0 && kR >= 0) {
          const frac = (k - kL) / (kR - kL);
          expectedY = yArr[kL] + (yArr[kR] - yArr[kL]) * frac;
        } else if (kL >= 0) {
          expectedY = yArr[kL];
        } else if (kR >= 0) {
          expectedY = yArr[kR];
        }
        const hit = collision.sampleWalkableY(pxArr[k], pzArr[k], expectedY, { stepUp: 1.35 });
        if (
          hit &&
          !hit.inWaterBlocked &&
          Number.isFinite(hit.y) &&
          Math.abs(hit.y - expectedY) <= 1.35 &&
          hit.y >= waterY + 1.5
        ) {
          yArr[k] = hit.y + 0.015;
        } else {
          yArr[k] = expectedY;
        }
      }
    }

    // Pass 4：最终纵向连续性约束（禁止单步 4m 内出现 >1.2m 垂直悬崖跃迁）
    const maxStepDy = Math.max(0.9, step * 0.28);
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 1; k < count; k++) {
        const diff = yArr[k] - yArr[k - 1];
        if (diff > maxStepDy) yArr[k] = yArr[k - 1] + maxStepDy;
        else if (diff < -maxStepDy) yArr[k] = yArr[k - 1] - maxStepDy;
      }
      for (let k = count - 2; k >= 0; k--) {
        const diff = yArr[k] - yArr[k + 1];
        if (diff > maxStepDy) yArr[k] = yArr[k + 1] + maxStepDy;
        else if (diff < -maxStepDy) yArr[k] = yArr[k + 1] - maxStepDy;
      }
    }

    run.ySamples = yArr;
    run.ySampleLocked = runtimeProfilesUnlocked;
    return yArr;
  }

  function sampleRunY(run, dist) {
    if (!run) return DECK_LIFT;
    const arr = ensureRunElevationProfile(run);
    if (!arr || arr.length === 0) return DECK_LIFT;
    const step = run.ySampleStep || 4.0;
    const clamped = Math.max(0, Math.min(run.len, dist));
    const idxF = clamped / step;
    const i0 = Math.min(arr.length - 1, Math.floor(idxF));
    const i1 = Math.min(arr.length - 1, i0 + 1);
    if (i0 === i1) return arr[i0];
    const frac = idxF - i0;
    return arr[i0] + (arr[i1] - arr[i0]) * frac;
  }

  // ---------- C2. 视线防遮挡与小游戏净空过滤器（Bug 4） ----------
  const sightlineFilter = {
    hasRay: false,
    camX: 0,
    camY: 0,
    camZ: 0,
    tgtX: 0,
    tgtY: 0,
    tgtZ: 0,
    abX: 0,
    abY: 0,
    abZ: 0,
    abLenSq: 1,
    hasZone: false,
    zoneX: 0,
    zoneZ: 0,
    zoneRadius: 0,
    staticZones: null,
  };

  function setSightlineFilter(filter = null) {
    if (!filter || typeof filter !== 'object') {
      sightlineFilter.hasRay = false;
      sightlineFilter.hasZone = false;
      sightlineFilter.staticZones = null;
      return;
    }
    sightlineFilter.staticZones = Array.isArray(filter.staticZones) ? filter.staticZones : null;
    const camPos = filter.camPos;
    const targetPos = filter.targetPos;
    if (
      camPos &&
      targetPos &&
      Number.isFinite(camPos.x) &&
      Number.isFinite(camPos.y) &&
      Number.isFinite(camPos.z) &&
      Number.isFinite(targetPos.x) &&
      Number.isFinite(targetPos.y) &&
      Number.isFinite(targetPos.z)
    ) {
      const abX = targetPos.x - camPos.x;
      const abY = targetPos.y - camPos.y;
      const abZ = targetPos.z - camPos.z;
      const abLenSq = abX * abX + abY * abY + abZ * abZ;
      if (abLenSq > 0.0625) {
        sightlineFilter.hasRay = true;
        sightlineFilter.camX = camPos.x;
        sightlineFilter.camY = camPos.y;
        sightlineFilter.camZ = camPos.z;
        sightlineFilter.tgtX = targetPos.x;
        sightlineFilter.tgtY = targetPos.y;
        sightlineFilter.tgtZ = targetPos.z;
        sightlineFilter.abX = abX;
        sightlineFilter.abY = abY;
        sightlineFilter.abZ = abZ;
        sightlineFilter.abLenSq = abLenSq;
      } else {
        sightlineFilter.hasRay = false;
      }
    } else {
      sightlineFilter.hasRay = false;
    }

    const cz = filter.clearZone;
    if (cz && Number.isFinite(cz.x) && Number.isFinite(cz.z) && Number.isFinite(cz.radius) && cz.radius > 0) {
      sightlineFilter.hasZone = true;
      sightlineFilter.zoneX = cz.x;
      sightlineFilter.zoneZ = cz.z;
      sightlineFilter.zoneRadius = cz.radius;
    } else {
      sightlineFilter.hasZone = false;
    }
  }

  const protectionPad = 0.12;
  function isSlotHiddenBySightline(s) {
    const staticZones = sightlineFilter.staticZones;
    const hasStatic = Boolean(staticZones && staticZones.length > 0);
    if (!sightlineFilter.hasZone && !sightlineFilter.hasRay && !hasStatic) return false;
    if (hasStatic) {
      // 车宽和车长固定。先用相同的外接圆排除远方场地，避免每帧为每对场地与车辆重复求半径。
      for (let i = 0; i < staticZones.length; i++) {
        const zone = staticZones[i];
        if (!zone) continue;
        const dx = s.x - zone.cx;
        const dz = s.z - zone.cz;
        const radius = s.protectedRadius + zone.boundR;
        if (dx * dx + dz * dz > radius * radius) continue;
        if (
          isOBBIntersectingProtectionZone(
            s.x,
            s.z,
            s.spec.halfW,
            s.spec.halfL,
            s.yaw || 0,
            zone,
            s.y,
            protectionPad
          )
        ) {
          return true;
        }
      }
    }
    if (sightlineFilter.hasZone) {
      const dx = s.x - sightlineFilter.zoneX;
      const dz = s.z - sightlineFilter.zoneZ;
      const r = sightlineFilter.zoneRadius + s.bodyRadius;
      if (dx * dx + dz * dz <= r * r) return true;
    }
    return trafficOccludesView(s, sightlineFilter);
  }

  // ---------- D. 初始化 76 个道路交通槽位 ----------
  const roadSlots = [];
  let passingVehicle = null;
  let globalSlotIdx = 0;
  for (const [kind, count] of Object.entries(ROAD_COUNTS)) {
    const spec = VEHICLE_SPECS[kind];
    for (let localIdx = 0; localIdx < count; localIdx++) {
      roadSlots.push({
        slotIndex: globalSlotIdx++,
        kind,
        localIdx,
        spec,
        bodyRadius: Math.hypot(spec.halfW, spec.halfL),
        protectedRadius: Math.hypot(spec.halfW + protectionPad, spec.halfL + protectionPad),
        active: false,
        run: null,
        dir: 1,
        dist: 0,
        lateralOffset: 0,
        cruiseSpeed: spec.speedMin + rand() * (spec.speedMax - spec.speedMin),
        speed: 0,
        x: 0,
        y: -500,
        z: 0,
        fx: 0,
        fz: 1,
        rx: -1,
        rz: 0,
        yaw: 0,
        pitch: 0,
        targetY: -500,
        targetPitch: 0,
        lastSampleX: NaN,
        lastSampleZ: NaN,
        phase: rand() * Math.PI * 2,
      });
    }
  }

  // ---------- E. 初始化 12 艘百里柳江船队槽位（沿闭合环线均匀排布，顺行巡航+安全间距礼让防追尾） ----------
  const boatSchedule = [
    'waterBus',
    'feifanYacht',
    'waterBus',
    'jinlongBoat',
    'waterBus',
    'feifanYacht',
    'waterBus',
    'jinlongBoat',
    'waterBus',
    'feifanYacht',
    'waterBus',
    'jinlongBoat',
  ];
  const localBoatCounters = { waterBus: 0, feifanYacht: 0, jinlongBoat: 0 };
  const boatSlots = [];
  for (let i = 0; i < TOTAL_BOATS; i++) {
    const kind = boatSchedule[i];
    const localIdx = localBoatCounters[kind]++;
    const isWaterBus = kind === 'waterBus';
    const isFeifan = kind === 'feifanYacht';
    const cruiseSpeed = isWaterBus
      ? 5.2 + (localIdx % 3) * 0.45
      : isFeifan
        ? 3.8 + (localIdx % 3) * 0.30
        : 3.1 + (localIdx % 3) * 0.28;
    boatSlots.push({
      index: i,
      kind,
      localIdx,
      dir: 1,
      dist: (i / TOTAL_BOATS) * riverTrack.len,
      cruiseSpeed,
      currentSpeed: cruiseSpeed,
      speed: cruiseSpeed,
      phase: i * 1.17,
      x: 0,
      z: 0,
      yaw: 0,
      proto: fleetProtos[kind],
    });
  }

  const _sampleTmp = { x: 0, z: 0, fx: 0, fz: 1, rx: -1, rz: 0 };
  const _sampleFront = { x: 0, z: 0, fx: 0, fz: 1, rx: -1, rz: 0 };
  const _sampleRear = { x: 0, z: 0, fx: 0, fz: 1, rx: -1, rz: 0 };
  const _dummy = new THREE.Object3D();
  const _hiddenMatrix = new THREE.Matrix4().makeTranslation(0, -9999, 0).scale(new THREE.Vector3(0.0001, 0.0001, 0.0001));
  const activeObbSlots = new Set();

  /**
   * 按路段单源真相车道规格为车辆挑选严格对准标线中心的车道偏移（0 压线 / 0 逆行 / 0 蹭路缘）：
   * - 单向路 (`run.oneWay`)：`pool` 为原始折线右手系有符号偏移；经 `chosen * dir` 换算后传入 `samplePolylineAt`，
   *   使世界坐标 `dir * lateralOffset === chosen` 与所绘标线 1:1 严格重合；
   * - 双向路 (`!run.oneWay`)：`pool` 按行驶方向 `dir` 区分 `pos`/`neg` 侧，返回值恒为右侧正偏移。
   */
  function pickLaneOffset(run, slotKind, dir) {
    if (!run) return null;
    const isNegSide = !run.oneWay && dir < 0;
    let pool;
    if (slotKind === 'ebikeRider') {
      pool = isNegSide ? run.ebikeLanesNeg : run.ebikeLanes;
    } else if (slotKind === 'cityBus') {
      pool = isNegSide ? run.busLanesNeg : run.busLanes;
    } else {
      pool = isNegSide ? run.motorLanesNeg : run.motorLanes;
    }
    if (!pool || pool.length === 0) return null;
    const chosen = pool[Math.floor(rand() * pool.length)];
    if (!Number.isFinite(chosen)) return null;
    return run.oneWay ? chosen * dir : chosen;
  }

  function assignSlotToNearbyRoad(slot, ax, az, px, pz, initialSeed = false) {
    if (network.runs.length === 0) {
      slot.active = false;
      return false;
    }
    let candidates = network.queryNear(ax, az, isMobileTier ? MOBILE_STREAM_RADIUS : STREAM_RADIUS);
    if (candidates.length === 0) candidates = network.runs;

    // 邻近跨江大桥时确保桥面稳定保有适量动态车流（避免 2 条桥面路段被周边 50 条街巷淹没）
    const nearBridges = [];
    for (let k = 0; k < candidates.length; k++) {
      const c = candidates[k];
      if (!c.isBridge) continue;
      const d2 = (c.cx - ax) * (c.cx - ax) + (c.cz - az) * (c.cz - az);
      if (d2 <= 340 * 340) nearBridges.push(c);
    }
    let bridgeActiveCount = 0;
    if (nearBridges.length > 0) {
      for (let j = 0; j < roadSlots.length; j++) {
        if (roadSlots[j].active && roadSlots[j].run?.isBridge) bridgeActiveCount++;
      }
    }

    for (let attempt = 0; attempt < 16; attempt++) {
      const preferBridge = nearBridges.length > 0 && bridgeActiveCount < 8 && attempt < 3 && rand() < 0.35;
      const run = preferBridge
        ? nearBridges[Math.floor(rand() * nearBridges.length)]
        : candidates[Math.floor(rand() * candidates.length)];
      if (!run || run.len < 34) continue;
      if (run.bikeOnly && !slot.spec.isEbike) continue;
      const dir = run.oneWay
        ? run.oneWayDir || 1
        : run.isBridge
          ? 1
          : rand() > 0.5
            ? 1
            : -1;
      const lat = pickLaneOffset(run, slot.kind, dir);
      if (!Number.isFinite(lat)) continue;

      const startDist =
        initialSeed || run.isBridge
          ? rand() * run.len
          : dir > 0
            ? rand() * Math.min(28, run.len * 0.25)
            : run.len - rand() * Math.min(28, run.len * 0.25);
      samplePolylineAt(run, startDist, dir, lat, _sampleTmp);

      const dpSq = (_sampleTmp.x - px) * (_sampleTmp.x - px) + (_sampleTmp.z - pz) * (_sampleTmp.z - pz);
      if (!initialSeed && dpSq < 26 * 26) continue;
      if (initialSeed && dpSq < 12 * 12) continue;

      const myWorldLat = dir * lat;
      let crowded = false;
      for (let j = 0; j < roadSlots.length; j++) {
        const other = roadSlots[j];
        if (!other.active || other === slot || other.run !== run || other.dir !== dir) continue;
        const otherWorldLat = other.dir * other.lateralOffset;
        if (Math.abs(otherWorldLat - myWorldLat) >= 1.75) continue;
        if (Math.abs(other.dist - startDist) < 16) {
          crowded = true;
          break;
        }
      }
      if (crowded) continue;

      slot.active = true;
      slot.run = run;
      slot.dir = dir;
      slot.dist = startDist;
      slot.lateralOffset = lat;
      slot.speed = slot.cruiseSpeed * (initialSeed ? 0.85 : 0.65);
      slot.x = _sampleTmp.x;
      slot.z = _sampleTmp.z;
      slot.fx = _sampleTmp.fx;
      slot.fz = _sampleTmp.fz;
      slot.rx = _sampleTmp.rx;
      slot.rz = _sampleTmp.rz;
      slot.y = sampleRunY(run, startDist);
      slot.targetY = slot.y;
      slot.lastSampleX = slot.x;
      slot.lastSampleZ = slot.z;
      slot.yaw = Math.atan2(slot.fx, slot.fz);
      slot.pitch = 0;
      slot.targetPitch = 0;
      return true;
    }
    return false;
  }

  // 初始围绕东门/曙光东路/滨江路核心区预布道路车流（桌面端 76 辆，移动端按档位裁剪至 34 辆）
  const defaultAnchorX = -60;
  const defaultAnchorZ = 320;
  for (let i = 0; i < roadSlots.length; i++) {
    if (!isSlotEnabledForTier(roadSlots[i])) continue;
    assignSlotToNearbyRoad(roadSlots[i], defaultAnchorX, defaultAnchorZ, defaultAnchorX, defaultAnchorZ, true);
  }

  // ---------- F. 昼夜灯光、雨雾 & 白模（clay）无损同步 ----------
  let currentNightGlow = 0;
  let currentRainIntensity = 0;
  let isClayMode = false;
  let clayMix = 1.0;
  const _ebikeDayLampCol = new THREE.Color(0x6d747c);
  const _ebikeNightLampCol = new THREE.Color(0xffffff);
  const _busDayGlassCol = new THREE.Color(0x8db9d1);
  const _busNightGlassCol = new THREE.Color(0xf4c474);
  const _compactTintCol = new THREE.Color();

  const unsubMode =
    materials && typeof materials.onModeChange === 'function'
      ? materials.onModeChange((mode) => {
          applyClayStyle(mode === 'clay');
        })
      : null;

  function applyClayStyle(clay) {
    isClayMode = Boolean(clay);
    clayMix = isClayMode ? 0 : 1;

    for (let i = 0; i < clayToonEntries.length; i++) {
      const e = clayToonEntries[i];
      e.mat.vertexColors = isClayMode ? false : e.origVertexColors;
      e.mat.map = isClayMode ? null : e.origMap;
      e.mat.color.setHex(isClayMode ? 0xe6e8ec : e.origColorHex);
      e.mat.needsUpdate = true;
    }
    for (let i = 0; i < clayHideMeshes.length; i++) {
      const m = clayHideMeshes[i];
      const hasInst = !m.isInstancedMesh || (m.count || 0) > 0;
      m.visible = !isClayMode && hasInst;
    }
    syncGlowMaterials();
  }

  function syncGlowMaterials() {
    const g = isClayMode ? 0 : Math.max(0, Math.min(1, currentNightGlow)) * clayMix;
    const headOn = g >= 0.16;

    // 1) 纯参数驱动全部 4 类车流夜间车灯与公交暖色车窗（0 原型车常驻内存）
    for (let i = 0; i < allNightLampMats.length; i++) {
      allNightLampMats[i].color.copy(_ebikeDayLampCol).lerp(_ebikeNightLampCol, g);
    }
    if (busGlassParamMat) {
      busGlassParamMat.color.copy(_busDayGlassCol).lerp(_busNightGlassCol, g);
      busGlassParamMat.opacity = 0.16 + 0.16 * g;
    }

    // 2) 同步道路夜间羽化光锥、尾灯柔晕与雨天轮胎水雾（白膜彻底隐藏）
    const showRoadGlow = !isClayMode && g >= 0.10;
    headlightMesh.visible = showRoadGlow;
    taillightMesh.visible = showRoadGlow;
    if (headlightMat.uniforms?.uOpacity) {
      headlightMat.uniforms.uOpacity.value = Math.min(0.34, g * 0.34);
    }
    taillightMat.opacity = Math.min(0.58, g * 0.58);

    const showRainSpray = !isClayMode && currentRainIntensity >= 0.25;
    rainSprayMesh.visible = showRainSpray;
    if (rainSprayMat.uniforms) {
      rainSprayMat.uniforms.uOpacity.value = showRainSpray
        ? Math.min(0.34, (currentRainIntensity - 0.20) * 0.42)
        : 0.0;
      rainSprayMat.uniforms.uNightGlow.value = g;
    }

    // 3) 同步三大百里柳江实景船队昼夜暖窗/灯带/白模与羽化 GLSL 尾浪
    fleetProtos.waterBus?.updateVisuals?.(g, isClayMode);
    fleetProtos.feifanYacht?.updateVisuals?.(g, isClayMode);
    fleetProtos.jinlongBoat?.updateVisuals?.(g, isClayMode);

    if (wakeMesh) {
      wakeMesh.visible = !isClayMode;
    }
    if (wakeMat?.uniforms) {
      if (wakeMat.uniforms.uNightGlow) wakeMat.uniforms.uNightGlow.value = g;
      if (wakeMat.uniforms.uClayMix) wakeMat.uniforms.uClayMix.value = isClayMode ? 0.0 : 1.0;
    }
  }

  if (materials && typeof materials.getMode === 'function' && materials.getMode() === 'clay') {
    applyClayStyle(true);
  } else {
    syncGlowMaterials();
  }

  function setNightGlow(ng) {
    const v = Number(ng);
    if (!Number.isFinite(v)) return;
    currentNightGlow = Math.max(0, Math.min(1, v));
    syncGlowMaterials();
  }

  function setTimeOfDay(tod) {
    if (tod === 'night') setNightGlow(1.0);
    else if (tod === 'sunset' || tod === 'dusk') setNightGlow(0.42);
    else setNightGlow(0.0);
  }

  function setPbrMix(mix) {
    const m = Number(mix);
    if (!Number.isFinite(m)) return;
    applyClayStyle(m <= 0.05);
  }

  function setQualityTier(tier) {
    const norm = typeof tier === 'string' && tier ? tier : 'high';
    const nextMobile = norm === 'mobile';
    currentQualityTier = norm;
    if (nextMobile === isMobileTier) return;
    isMobileTier = nextMobile;
    if (isMobileTier) {
      for (let i = 0; i < roadSlots.length; i++) {
        const s = roadSlots[i];
        if (!isSlotEnabledForTier(s) && s.active) {
          s.active = false;
          s.run = null;
          syncSlotObb(s, Infinity);
        }
      }
    }
  }

  function syncSlotObb(slot, distSqToPlayer) {
    if (!collision || typeof collision.setDynamicOBB !== 'function') return;
    const obbId = `traffic_${slot.slotIndex}`;
    const hasObb = activeObbSlots.has(obbId);
    if (slot.active && distSqToPlayer <= OBB_ADD_RADIUS * OBB_ADD_RADIUS) {
      collision.setDynamicOBB(obbId, {
        cx: slot.x,
        cz: slot.z,
        halfW: slot.spec.halfW,
        halfL: slot.spec.halfL,
        yaw: slot.yaw,
        yMin: slot.y - 0.12,
        yMax: slot.y + slot.spec.height,
        tag: 'traffic',
      });
      activeObbSlots.add(obbId);
    } else if (hasObb && (!slot.active || distSqToPlayer >= OBB_REMOVE_RADIUS * OBB_REMOVE_RADIUS)) {
      collision.removeDynamicOBB?.(obbId);
      activeObbSlots.delete(obbId);
    }
  }

  // ---------- G. 每帧驱动（76 辆道路车流 + 12 艘百里柳江船队） ----------
  let initializedMatrices = false;
  let lastAnchorX = defaultAnchorX;
  let lastAnchorZ = defaultAnchorZ;
  let lastVisibleRoadCount = 0;
  let lastVisibleBoatCount = TOTAL_BOATS;
  const PITCH_SAMPLE_RADIUS_SQ = 110 * 110;
  const slotsByRun = new Map();
  const usedRunBuckets = [];

  function setGroupMatrixAt(layers, idx, matrix, origLocalIdx = undefined) {
    for (let k = 0; k < layers.length; k++) {
      const im = layers[k];
      im.setMatrixAt(idx, matrix);
      const slotColors = im.userData.slotColors;
      if (slotColors && origLocalIdx !== undefined) {
        _compactTintCol.setHex(slotColors[origLocalIdx]);
        im.setColorAt(idx, _compactTintCol);
      }
    }
  }

  function markGroupNeedsUpdate(layers) {
    for (let k = 0; k < layers.length; k++) {
      layers[k].instanceMatrix.needsUpdate = true;
    }
  }

  function commitGroupCompact(layers, visibleCount) {
    for (let k = 0; k < layers.length; k++) {
      const im = layers[k];
      im.count = visibleCount;
      im.visible = visibleCount > 0 && !(isClayMode && im.userData.isClayHidden);
      if (visibleCount > 0) {
        im.instanceMatrix.needsUpdate = true;
        if (im.userData.slotColors && im.instanceColor) {
          im.instanceColor.needsUpdate = true;
        }
      }
    }
  }

  function commitSingleCompact(im, visibleCount) {
    if (!im) return;
    im.count = visibleCount;
    im.visible = visibleCount > 0 && !(isClayMode && im.userData.isClayHidden);
    if (visibleCount > 0) {
      im.instanceMatrix.needsUpdate = true;
      if (im.userData.slotColors && im.instanceColor) {
        im.instanceColor.needsUpdate = true;
      }
    }
  }

  // 启动后路网会释放构建上下文。车辆与运行时巡检只查这一份标线索引。
  function getPedestrianCrossing(x, z, dx = 0, dz = 0) {
    return crosswalkIndex?.pedestrianAt(x, z, dx, dz) ?? null;
  }

  let lastWalkerX = NaN, lastWalkerZ = NaN;

  function update(dt = 0.016, elapsed = 0, ctx = {}) {
    const safeDt = Math.max(0, Math.min(0.1, Number(dt) || 0));
    const tNow = Number.isFinite(Number(elapsed)) ? Number(elapsed) : 0;
    const anchor = ctx?.anchorPos || ctx?.playerPos || null;
    const player = ctx?.playerPos || anchor || null;
    const cam = ctx?.cameraPos || anchor || null;
    const ax = Number.isFinite(anchor?.x) ? anchor.x : defaultAnchorX;
    const az = Number.isFinite(anchor?.z) ? anchor.z : defaultAnchorZ;
    lastAnchorX = ax;
    lastAnchorZ = az;
    const px = Number.isFinite(player?.x) ? player.x : ax;
    const pz = Number.isFinite(player?.z) ? player.z : az;
    const camX = Number.isFinite(cam?.x) ? cam.x : ax;
    const camZ = Number.isFinite(cam?.z) ? cam.z : az;
    const band = Number.isFinite(ctx.hour) ? rhythmAt(ctx.hour) : null;
    if(band!==trafficRhythm || trafficIsMobile!==isMobileTier) {
      trafficRhythm=band;
      trafficIsMobile=isMobileTier;
      for(const kind of Object.keys(ROAD_COUNTS)){
        const cap=getRoadCapForKind(kind);
        targetSlots[kind]=band ? trafficTarget(band,kind,cap) : cap;
      }
    }
    const effRecycleRadius = isMobileTier ? MOBILE_RECYCLE_RADIUS : RECYCLE_RADIUS;
    const effRecycleRadiusSq = effRecycleRadius * effRecycleRadius;
    const effRoadVisRadiusSq = isMobileTier ? MOBILE_ROAD_VISIBLE_RADIUS_SQ : ROAD_VISIBLE_RADIUS_SQ;

    if (wakeMat?.uniforms?.uWakeTime) {
      wakeMat.uniforms.uWakeTime.value = tNow;
    }
    if (wakeMat?.uniforms?.uTime) {
      wakeMat.uniforms.uTime.value = tNow;
    }

    if (ctx && Number.isFinite(Number(ctx.nightGlow))) {
      const nextGlow = Math.max(0, Math.min(1, Number(ctx.nightGlow)));
      if (
        Math.abs(nextGlow - currentNightGlow) > 0.01 ||
        (nextGlow === 0 && currentNightGlow !== 0) ||
        (nextGlow === 1 && currentNightGlow !== 1)
      ) {
        setNightGlow(nextGlow);
      }
    }
    if (ctx && Number.isFinite(Number(ctx.rainIntensity))) {
      const nextRain = Math.max(0, Math.min(1, Number(ctx.rainIntensity)));
      if (Math.abs(nextRain - currentRainIntensity) >= 0.015) {
        currentRainIntensity = nextRain;
        syncGlowMaterials();
      }
    }
    if (rainSprayMat.uniforms?.uTime) {
      rainSprayMat.uniforms.uTime.value = tNow;
    }
    const walking = ctx.onFoot && player;
    const stepX = px - lastWalkerX, stepZ = pz - lastWalkerZ;
    const moved = stepX * stepX + stepZ * stepZ < 4;
    const crossing = walking
      ? getPedestrianCrossing(px, pz, moved ? stepX : 0, moved ? stepZ : 0)
      : null;
    lastWalkerX = walking ? px : NaN;
    lastWalkerZ = walking ? pz : NaN;
    const playerVeh = ctx?.playerVehiclePos || null;
    const pvx = Number.isFinite(playerVeh?.x) ? playerVeh.x : NaN;
    const pvz = Number.isFinite(playerVeh?.z) ? playerVeh.z : NaN;
    const hasPlayerVeh = Number.isFinite(pvx) && Number.isFinite(pvz);

    // ---------- 1) 更新 76 辆城市动态道路车流 ----------
    let recyclesThisFrame = 0;
    const maxRecycles = initializedMatrices ? 4 : TOTAL_ROAD_SLOTS;

    // 先激活空槽并按 run（route）分组，将 O(N^2) 跟车扫描降为同路段 O(K)
    for (let i = 0; i < usedRunBuckets.length; i++) {
      usedRunBuckets[i].length = 0;
    }
    usedRunBuckets.length = 0;

    for (let i = 0; i < roadSlots.length; i++) {
      const s = roadSlots[i];
      // 交班的车先驶出近景，再连同动态碰撞一起退场。
      const offDuty = s.localIdx >= targetSlots[s.kind];
      if (!isSlotEnabledForTier(s) || (offDuty && (!s.active ||
          ((s.x-px)**2+(s.z-pz)**2 > 72*72 && (s.x-camX)**2+(s.z-camZ)**2 > 72*72)))) {
        if (s.active) {
          s.active = false;
          s.run = null;
          syncSlotObb(s, Infinity);
        }
        continue;
      }
      if (!s.active || !s.run) {
        if (recyclesThisFrame < maxRecycles) {
          assignSlotToNearbyRoad(s, ax, az, px, pz, !initializedMatrices);
          recyclesThisFrame++;
        }
      }
      if (s.active && s.run) {
        let bucket = slotsByRun.get(s.run);
        if (!bucket) {
          bucket = [];
          slotsByRun.set(s.run, bucket);
        }
        if (bucket.length === 0) usedRunBuckets.push(bucket);
        bucket.push(s);
      }
    }

    // 紧凑排列可见车辆：仅提交实际可见车辆的实例数（mesh.count = visibleCount），省去远距隐藏车辆的 GPU 顶点着色与缓冲上传
    const visibleCounts = { wulingMini: 0, liuzhouTaxi: 0, cityBus: 0, ebikeRider: 0 };
    const visibleOccupantCounts = { wulingMini: 0, liuzhouTaxi: 0, cityBus: 0 };
    let visibleHeadlights = 0;
    let visibleRainSprays = 0;
    passingVehicle = null;
    let closestPassSq = 15 * 15;
    const HEIGHT_RESAMPLE_SQ = 0.55 * 0.55;

    for (let i = 0; i < roadSlots.length; i++) {
      const s = roadSlots[i];
      if (!isSlotEnabledForTier(s)) continue;
      const layers = roadLayerGroups[s.kind];
      if (s.active && s.run) {
        if (s.hornFlashTimer > 0) s.hornFlashTimer = Math.max(0, s.hornFlashTimer - safeDt);
        if (s.hornYieldTimer > 0) s.hornYieldTimer = Math.max(0, s.hornYieldTimer - safeDt);

        // 1A) 礼让前方玩家与玩家载具（14.5m 平滑减速，6.5m 稳停；鸣笛响应时短暂礼让减速）
        let targetSpeed = walking
          ? pedestrianYieldSpeed(s, player, crossing)
          : computeYieldSpeed(s, px, pz, 1.85, s.cruiseSpeed);
        if (hasPlayerVeh && targetSpeed > 0) {
          targetSpeed = computeYieldSpeed(s, pvx, pvz, 2.2, targetSpeed);
        }
        if (s.hornYieldTimer > 0 && targetSpeed > 0) {
          targetSpeed *= 0.28;
        }

        // 1B) 路口信号灯红黄灯停车排队（30.5s 共享相位：绿 14s / 黄 2.5s / 红 14s，东西向与南北向错开半周期）
        if (!s.run.isBridge && targetSpeed > 0) {
          const distToEnd = s.dir > 0 ? s.run.len - s.dist : s.dist;
          if (distToEnd > 2.0 && distToEnd < 18.0) {
            const axisOffset = Math.abs(s.fx) > Math.abs(s.fz) ? 0.0 : SIGNAL_CYCLE_SEC * 0.5;
            const phaseT = ((tNow + axisOffset) % SIGNAL_CYCLE_SEC + SIGNAL_CYCLE_SEC) % SIGNAL_CYCLE_SEC;
            if (phaseT >= SIGNAL_GREEN_SEC) {
              const stopLine = 3.5;
              if (distToEnd <= stopLine) {
                targetSpeed = 0;
              } else {
                const frac = (distToEnd - stopLine) / 14.5;
                targetSpeed = Math.min(targetSpeed, s.cruiseSpeed * frac * frac);
              }
            }
          }
        }

        // 1C) 同路段同车道跟车防追尾（按真实横向车体间距判定同车道，多车道并行零误刹！）
        const runPeers = slotsByRun.get(s.run);
        if (runPeers && runPeers.length > 1) {
          const myWorldLat = s.dir * s.lateralOffset;
          for (let j = 0; j < runPeers.length; j++) {
            const other = runPeers[j];
            if (other === s || !other.active || other.run !== s.run || other.dir !== s.dir) continue;
            const otherWorldLat = other.dir * other.lateralOffset;
            const sameLaneThresh = Math.min(1.75, s.spec.halfW + other.spec.halfW + 0.35);
            if (Math.abs(otherWorldLat - myWorldLat) >= sameLaneThresh) continue;
            const gap = s.dir > 0 ? other.dist - s.dist : s.dist - other.dist;
            const minGap = s.spec.halfL + other.spec.halfL + 3.2;
            if (gap > 0 && gap < minGap + 9.0) {
              if (gap <= minGap) {
                targetSpeed = 0;
                break;
              }
              const frac = (gap - minGap) / 9.0;
              targetSpeed = Math.min(targetSpeed, Math.min(other.speed, s.cruiseSpeed * frac));
            }
          }
        }

        s.speed = easeTrafficSpeed(s.speed, targetSpeed, safeDt);

        s.dist += s.dir * s.speed * safeDt;
        const outOfRoad = s.dist < 0 || s.dist > s.run.len;
        const daSq = (s.x - ax) * (s.x - ax) + (s.z - az) * (s.z - az);
        const tooFar = daSq > effRecycleRadiusSq;

        const fallbackWrapOrFlip = () => {
          if (s.run.oneWay || s.run.isBridge) {
            // 单向大道与跨江桥严禁掉头逆行，平滑回卷至同向起点
            s.dir = s.run.oneWay ? s.run.oneWayDir || 1 : 1;
            s.dist = s.dir > 0 ? 0.5 : Math.max(0.5, s.run.len - 0.5);
          } else {
            s.dir = -s.dir;
            const nextLat = pickLaneOffset(s.run, s.kind, s.dir);
            if (Number.isFinite(nextLat)) s.lateralOffset = nextLat;
            s.dist = Math.max(0.5, Math.min(s.run.len - 0.5, s.dist));
          }
        };

        if ((outOfRoad || tooFar) && recyclesThisFrame < maxRecycles) {
          recyclesThisFrame++;
          if (!assignSlotToNearbyRoad(s, ax, az, px, pz, false)) {
            fallbackWrapOrFlip();
          }
        } else if (outOfRoad) {
          fallbackWrapOrFlip();
        }

        samplePolylineAt(s.run, s.dist, s.dir, s.lateralOffset, _sampleTmp);
        s.x = _sampleTmp.x;
        s.z = _sampleTmp.z;
        s.fx = _sampleTmp.fx;
        s.fz = _sampleTmp.fz;
        s.rx = _sampleTmp.rx;
        s.rz = _sampleTmp.rz;

        const curAnchorDistSq = (s.x - ax) * (s.x - ax) + (s.z - az) * (s.z - az);
        const curCamDistSq = (s.x - camX) * (s.x - camX) + (s.z - camZ) * (s.z - camZ);
        const isVisibleRoad =
          curAnchorDistSq <= effRoadVisRadiusSq &&
          (!isMobileTier || curCamDistSq <= MOBILE_CAMERA_CULL_RADIUS_SQ);
        const curPlayerDistSq = (px - s.x) * (px - s.x) + (pz - s.z) * (pz - s.z);
        const needHeightSample = isVisibleRoad || curPlayerDistSq <= OBB_ADD_RADIUS * OBB_ADD_RADIUS;
        s.yaw = Math.atan2(s.fx, s.fz);

        if (needHeightSample) {
          runtimeProfilesUnlocked = true;
          const movedSq =
            Number.isFinite(s.lastSampleX)
              ? (s.x - s.lastSampleX) * (s.x - s.lastSampleX) + (s.z - s.lastSampleZ) * (s.z - s.lastSampleZ)
              : Infinity;
          // 按移动阈值 (>0.55m) 触发分层连续高程与俯仰采样，O(1) 零跳变且彻底避免多层立交串层
          if (movedSq >= HEIGHT_RESAMPLE_SQ || !initializedMatrices || !s.run.ySampleLocked) {
            const centerY = sampleRunY(s.run, s.dist);
            s.lastSampleX = s.x;
            s.lastSampleZ = s.z;
            s.targetY = centerY;
            if (curAnchorDistSq <= PITCH_SAMPLE_RADIUS_SQ) {
              const probeSpan = Math.max(1.2, s.spec.halfL * 0.9);
              const frontY = sampleRunY(s.run, s.dist + s.dir * probeSpan);
              const dy = frontY - centerY;
              s.targetPitch = Math.max(-0.16, Math.min(0.16, -Math.atan2(dy, probeSpan)));
            } else {
              s.targetPitch = 0;
            }
          }
          const lerpK = initializedMatrices ? Math.min(1, safeDt * 12) : 1;
          s.y += (s.targetY - s.y) * lerpK;
          s.pitch += (s.targetPitch - s.pitch) * Math.min(1, safeDt * 8 + (initializedMatrices ? 0 : 1));
        }

        syncSlotObb(s, curPlayerDistSq);

        if (isVisibleRoad && !isSlotHiddenBySightline(s)) {
          // 同一轮筛选出将要擦肩而过的真实车辆，不从另一层路面取音。
          if (curPlayerDistSq < closestPassSq && s.speed > 3.5 && Math.abs(s.y - player.y) < 2.5) {
            const approach = (px - s.x) * s.fx + (pz - s.z) * s.fz;
            if (approach > 0 && approach < .6 * s.speed) {
              passingVehicle = s;
              closestPassSq = curPlayerDistSq;
            }
          }
          const outIdx = visibleCounts[s.kind]++;
          _dummy.position.set(s.x, s.y, s.z);
          _dummy.rotation.order = 'YXZ';
          _dummy.rotation.set(s.pitch, s.yaw, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          setGroupMatrixAt(layers, outIdx, _dummy.matrix, s.localIdx);

          const occMesh = roadOccupantMeshes[s.kind];
          if (occMesh && (!isMobileTier || curCamDistSq <= MOBILE_DRIVER_VISIBLE_RADIUS_SQ)) {
            const occIdx = visibleOccupantCounts[s.kind]++;
            occMesh.setMatrixAt(occIdx, _dummy.matrix);
            const occColors = occMesh.userData.slotColors;
            if (occColors) {
              _compactTintCol.setHex(occColors[s.localIdx]);
              occMesh.setColorAt(occIdx, _compactTintCol);
            }
          }

          const hornFlashing = s.hornFlashTimer > 0 && Math.floor(s.hornFlashTimer * 8) % 2 === 0;
          if (headlightMesh.visible || hornFlashing) {
            const hlIdx = visibleHeadlights++;
            const frontOff = s.spec.headZ + 0.04;
            const flashMul = hornFlashing ? 1.38 : 1.0;
            _dummy.position.set(
              s.x + s.fx * frontOff,
              s.y + 0.04,
              s.z + s.fz * frontOff
            );
            _dummy.rotation.order = 'YXZ';
            _dummy.rotation.set(s.pitch, s.yaw, 0);
            _dummy.scale.set(s.spec.beamWidth * flashMul, 1, s.spec.beamLength * flashMul);
            _dummy.updateMatrix();
            headlightMesh.setMatrixAt(hlIdx, _dummy.matrix);

            const rearOff = Math.abs(s.spec.tailZ) + 0.02;
            const tailSx = s.spec.isEbike ? 0.14 : s.spec.lightSpread / 0.56;
            _dummy.position.set(
              s.x - s.fx * rearOff,
              s.y + s.spec.lightY,
              s.z - s.fz * rearOff
            );
            _dummy.rotation.order = 'YXZ';
            _dummy.rotation.set(s.pitch, s.yaw, 0);
            _dummy.scale.set(tailSx * (hornFlashing ? 1.25 : 1.0), 1, 1);
            _dummy.updateMatrix();
            taillightMesh.setMatrixAt(hlIdx, _dummy.matrix);
          }

          if (rainSprayMesh.visible && !s.spec.isEbike && s.speed > 4.0) {
            const rsIdx = visibleRainSprays++;
            const spdFrac = Math.min(1.4, (s.speed - 3.5) / 7.5);
            const sprayOff = Math.abs(s.spec.tailZ) + 0.28;
            _dummy.position.set(
              s.x - s.fx * sprayOff,
              s.y + 0.04,
              s.z - s.fz * sprayOff
            );
            _dummy.rotation.order = 'YXZ';
            _dummy.rotation.set(0, s.yaw, 0);
            _dummy.scale.set(s.spec.halfW * 1.15, 0.8 + spdFrac * 0.45, 0.9 + spdFrac * 0.85);
            _dummy.updateMatrix();
            rainSprayMesh.setMatrixAt(rsIdx, _dummy.matrix);
          }
        }
      } else {
        syncSlotObb(s, Infinity);
      }
    }

    commitGroupCompact(roadLayerGroups.wulingMini, visibleCounts.wulingMini);
    commitGroupCompact(roadLayerGroups.liuzhouTaxi, visibleCounts.liuzhouTaxi);
    commitGroupCompact(roadLayerGroups.cityBus, visibleCounts.cityBus);
    commitGroupCompact(roadLayerGroups.ebikeRider, visibleCounts.ebikeRider);
    commitSingleCompact(roadOccupantMeshes.wulingMini, visibleOccupantCounts.wulingMini);
    commitSingleCompact(roadOccupantMeshes.liuzhouTaxi, visibleOccupantCounts.liuzhouTaxi);
    commitSingleCompact(roadOccupantMeshes.cityBus, visibleOccupantCounts.cityBus);
    lastVisibleRoadCount =
      visibleCounts.wulingMini + visibleCounts.liuzhouTaxi + visibleCounts.cityBus + visibleCounts.ebikeRider;
    const anyHornFlash = visibleHeadlights > 0 && !isClayMode;
    headlightMesh.count = visibleHeadlights;
    taillightMesh.count = visibleHeadlights;
    if (anyHornFlash) {
      if (!headlightMesh.visible) {
        headlightMesh.visible = true;
        taillightMesh.visible = true;
        if (headlightMat.uniforms?.uOpacity && headlightMat.uniforms.uOpacity.value < 0.22) {
          headlightMat.uniforms.uOpacity.value = 0.24;
        }
      }
      headlightMesh.instanceMatrix.needsUpdate = true;
      taillightMesh.instanceMatrix.needsUpdate = true;
    } else if (!isClayMode && currentNightGlow < 0.10) {
      headlightMesh.visible = false;
      taillightMesh.visible = false;
    }
    rainSprayMesh.count = visibleRainSprays;
    if (rainSprayMesh.visible && visibleRainSprays > 0) {
      rainSprayMesh.instanceMatrix.needsUpdate = true;
    }

    // ---------- 2) 更新 12 艘百里柳江三大地标船队（闭合深水环线连续巡航 + 航道防追尾间距控制） ----------
    const loopLen = riverTrack.len;
    const HEADWAY_SLOW_DIST = 132.0;
    const HEADWAY_MIN_DIST = 68.0;
    const visibleBoatCounts = { waterBus: 0, feifanYacht: 0, jinlongBoat: 0 };
    let visibleWakes = 0;

    for (let i = 0; i < boatSlots.length; i++) {
      const b = boatSlots[i];
      let nearestGap = loopLen;
      let aheadSpeed = b.cruiseSpeed;
      for (let j = 0; j < boatSlots.length; j++) {
        if (i === j) continue;
        const other = boatSlots[j];
        const gap = ((other.dist - b.dist) % loopLen + loopLen) % loopLen;
        if (gap > 0.01 && gap < nearestGap) {
          nearestGap = gap;
          aheadSpeed = other.currentSpeed;
        }
      }

      let targetSpeed = b.cruiseSpeed;
      if (nearestGap < HEADWAY_SLOW_DIST) {
        if (nearestGap <= HEADWAY_MIN_DIST) {
          targetSpeed = Math.min(aheadSpeed, 0.35);
        } else {
          const frac = (nearestGap - HEADWAY_MIN_DIST) / (HEADWAY_SLOW_DIST - HEADWAY_MIN_DIST);
          targetSpeed = Math.min(b.cruiseSpeed, aheadSpeed + (b.cruiseSpeed - aheadSpeed) * frac);
        }
      }

      const speedRate = targetSpeed < b.currentSpeed ? 3.2 : 1.6;
      b.currentSpeed += (targetSpeed - b.currentSpeed) * Math.min(1, safeDt * speedRate);
      b.speed = b.currentSpeed;

      let step = b.currentSpeed * safeDt;
      if (nearestGap - step < HEADWAY_MIN_DIST) {
        step = Math.max(0, nearestGap - HEADWAY_MIN_DIST);
      }
      b.dist = ((b.dist + step) % loopLen + loopLen) % loopLen;

      sampleClosedLoopAt(riverTrack, b.dist, _sampleTmp);
      b.x = _sampleTmp.x;
      b.z = _sampleTmp.z;
      b.yaw = Math.atan2(_sampleTmp.fx, _sampleTmp.fz);

      const boatCamDistSq = (b.x - camX) * (b.x - camX) + (b.z - camZ) * (b.z - camZ);
      if (isMobileTier && boatCamDistSq > MOBILE_BOAT_VISIBLE_RADIUS_SQ) {
        continue;
      }

      const isLarge = b.kind !== 'waterBus';
      const bobY = Math.sin(tNow * (isLarge ? 1.15 : 1.48) + b.phase) * (isLarge ? 0.042 : 0.055);
      const rollZ = Math.sin(tNow * (isLarge ? 0.92 : 1.16) + b.phase * 1.3) * (isLarge ? 0.011 : 0.017);
      const pitchX = Math.cos(tNow * (isLarge ? 0.78 : 0.96) + b.phase) * (isLarge ? 0.008 : 0.012);

      _dummy.position.set(b.x, waterY + bobY, b.z);
      _dummy.rotation.order = 'YXZ';
      _dummy.rotation.set(pitchX, b.yaw, rollZ);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();

      const fg = fleetGroups[b.kind];
      if (fg) {
        const boatOutIdx = visibleBoatCounts[b.kind]++;
        setGroupMatrixAt(fg.layers, boatOutIdx, _dummy.matrix);
      }

      if (wakeMesh && !isClayMode) {
        const ws = Array.isArray(b.proto?.wakeScale) ? b.proto.wakeScale : [1, 1, 1];
        const wOff = Number.isFinite(b.proto?.wakeOffsetZ) ? b.proto.wakeOffsetZ : 0;
        _dummy.position.set(b.x + _sampleTmp.fx * wOff, waterY + 0.02, b.z + _sampleTmp.fz * wOff);
        _dummy.rotation.order = 'YXZ';
        _dummy.rotation.set(0, b.yaw, 0);
        _dummy.scale.set(ws[0], ws[1], ws[2]);
        _dummy.updateMatrix();
        wakeMesh.setMatrixAt(visibleWakes++, _dummy.matrix);
      }
    }

    commitGroupCompact(fleetGroups.waterBus.layers, visibleBoatCounts.waterBus);
    commitGroupCompact(fleetGroups.feifanYacht.layers, visibleBoatCounts.feifanYacht);
    commitGroupCompact(fleetGroups.jinlongBoat.layers, visibleBoatCounts.jinlongBoat);
    lastVisibleBoatCount = visibleBoatCounts.waterBus + visibleBoatCounts.feifanYacht + visibleBoatCounts.jinlongBoat;
    if (wakeMesh) {
      wakeMesh.count = visibleWakes;
      wakeMesh.visible = !isClayMode && visibleWakes > 0;
      if (wakeMesh.visible) wakeMesh.instanceMatrix.needsUpdate = true;
    }

    initializedMatrices = true;
  }

  // 初始刷新所有实例矩阵，确保首帧挂载即呈现完整车流与船队
  update(0, 0, { anchorPos: { x: defaultAnchorX, z: defaultAnchorZ } });

  function getSampleTargets() {
    const pickRoad = (kind) => {
      let best = null;
      let bestD2 = Infinity;
      for (let i = 0; i < roadSlots.length; i++) {
        const s = roadSlots[i];
        if (!s.active || s.kind !== kind) continue;
        const d2 = (s.x - lastAnchorX) * (s.x - lastAnchorX) + (s.z - lastAnchorZ) * (s.z - lastAnchorZ);
        if (d2 < bestD2) {
          bestD2 = d2;
          best = s;
        }
      }
      return best
        ? {
            x: Number(best.x.toFixed(2)),
            y: Number(best.y.toFixed(2)),
            z: Number(best.z.toFixed(2)),
            yaw: Number(best.yaw.toFixed(4)),
          }
        : null;
    };
    const pickBoat = (kind) => {
      let best = null;
      let bestD2 = Infinity;
      for (let i = 0; i < boatSlots.length; i++) {
        const b = boatSlots[i];
        if (b.kind !== kind) continue;
        const d2 = (b.x - lastAnchorX) * (b.x - lastAnchorX) + (b.z - lastAnchorZ) * (b.z - lastAnchorZ);
        if (d2 < bestD2) {
          bestD2 = d2;
          best = b;
        }
      }
      return best
        ? {
            x: Number(best.x.toFixed(2)),
            y: Number(waterY.toFixed(2)),
            z: Number(best.z.toFixed(2)),
            yaw: Number(best.yaw.toFixed(4)),
          }
        : null;
    };
    const waterBus = pickBoat('waterBus');
    const feifanYacht = pickBoat('feifanYacht');
    const jinlongBoat = pickBoat('jinlongBoat');
    return {
      waterBus,
      feifanYacht,
      jinlongBoat,
      cruiseBoat: feifanYacht || jinlongBoat,
      cityBus: pickRoad('cityBus'),
      wulingMini: pickRoad('wulingMini'),
      liuzhouTaxi: pickRoad('liuzhouTaxi'),
      ebikeRider: pickRoad('ebikeRider'),
    };
  }

  function getStats() {
    let activeRoad = 0;
    for (let i = 0; i < roadSlots.length; i++) if (roadSlots[i].active) activeRoad++;
    let visibleDrawCalls = 0;
    for (let i = 0; i < allInstancedMeshes.length; i++) {
      if (allInstancedMeshes[i].visible) visibleDrawCalls++;
    }
    return {
      qualityTier: currentQualityTier,
      isMobileTier,
      roadRuns: network.runs.length,
      roadSlots: TOTAL_ROAD_SLOTS,
      activeRoad,
      trafficBand: trafficRhythm?.id,
      targetSlots: {...targetSlots},
      visibleRoad: lastVisibleRoadCount,
      visibleBoats: lastVisibleBoatCount,
      waterBuses: BOAT_COUNTS.waterBus,
      feifanYachts: BOAT_COUNTS.feifanYacht,
      jinlongBoats: BOAT_COUNTS.jinlongBoat,
      cruiseBoats: BOAT_COUNTS.feifanYacht + BOAT_COUNTS.jinlongBoat,
      totalBoats: TOTAL_BOATS,
      riverLoopLength: Number(riverTrack.len.toFixed(1)),
      activeObbs: activeObbSlots.size,
      totalDrawCalls: allInstancedMeshes.length,
      visibleDrawCalls,
      nightGlow: currentNightGlow,
      clayMode: isClayMode,
      samplePositions: getSampleTargets(),
    };
  }

  function dispose() {
    if (typeof unsubMode === 'function') {
      try {
        unsubMode();
      } catch {
        // ignore
      }
    }
    if (collision && typeof collision.removeDynamicOBB === 'function') {
      for (const obbId of activeObbSlots) {
        collision.removeDynamicOBB(obbId);
      }
    }
    activeObbSlots.clear();

    for (let i = 0; i < allInstancedMeshes.length; i++) {
      const m = allInstancedMeshes[i];
      m.parent?.remove(m);
      m.dispose?.();
    }
    for (let i = 0; i < ownedGeometries.length; i++) {
      ownedGeometries[i].dispose?.();
    }
    for (let i = 0; i < ownedClonedMaterials.length; i++) {
      ownedClonedMaterials[i].dispose?.();
    }
    wakeMat?.dispose?.();
    slotsByRun.clear();
    usedRunBuckets.length = 0;
    deckYCache.clear();
  }

  const KIND_LABELS = Object.freeze({
    wulingMini: '五菱 MINIEV',
    liuzhouTaxi: '柳州出租车',
    cityBus: '电动公交车',
    ebikeRider: '街头电驴',
  });

  /**
   * 玩家鸣笛交互：附近 22m 内（优先前方）NPC 车流闪双大灯并礼让短暂减速
   */
  function onPlayerHorn(px, pz, heading = null) {
    const ox = Number(px);
    const oz = Number(pz);
    if (!Number.isFinite(ox) || !Number.isFinite(oz)) return { count: 0, kinds: [] };
    const hasHeading = Number.isFinite(Number(heading));
    const hx = hasHeading ? Math.sin(Number(heading)) : 0;
    const hz = hasHeading ? Math.cos(Number(heading)) : 0;
    let count = 0;
    const kinds = [];
    for (let i = 0; i < roadSlots.length; i++) {
      const s = roadSlots[i];
      if (!s.active || !s.run) continue;
      const dx = s.x - ox;
      const dz = s.z - oz;
      const dSq = dx * dx + dz * dz;
      if (dSq > 24 * 24) continue;
      if (hasHeading && dSq > 9 * 9) {
        const dot = dx * hx + dz * hz;
        if (dot < -4.0) continue;
      }
      s.hornFlashTimer = 1.45;
      s.hornYieldTimer = 1.85;
      count++;
      kinds.push(s.kind);
      if (count >= 4) break;
    }
    return { count, kinds };
  }

  /**
   * 高速擦身超车检测（Near-Miss）：供 PlayerController 驱动连击加分与氮气充能
   * @param {number} px 玩家 X
   * @param {number} pz 玩家 Z
   * @param {number} speedMps 玩家当前车速 (m/s)
   * @param {number|null} [heading] 玩家航向角 (rad)
   */
  function sampleNearMiss(px, pz, speedMps, heading = null) {
    const ox = Number(px);
    const oz = Number(pz);
    const spd = Math.abs(Number(speedMps) || 0);
    if (!Number.isFinite(ox) || !Number.isFinite(oz) || spd < 10.5) return null;

    const nowMs = Date.now();
    const hasHeading = Number.isFinite(Number(heading));
    const hx = hasHeading ? Math.sin(Number(heading)) : 0;
    const hz = hasHeading ? Math.cos(Number(heading)) : 0;

    for (let i = 0; i < roadSlots.length; i++) {
      const s = roadSlots[i];
      if (!s.active || !s.run) continue;
      if (s.lastNearMissMs && nowMs - s.lastNearMissMs < 2600) continue;

      const dx = ox - s.x;
      const dz = oz - s.z;
      const maxR = s.spec.halfL + 3.4;
      if (dx * dx + dz * dz > maxR * maxR) continue;

      // 转换至 NPC 车辆局部坐标系，精确检测侧翼擦身包络
      const along = Math.abs(dx * s.fx + dz * s.fz);
      const side = Math.abs(dx * s.rx + dz * s.rz);
      const latClearance = side - s.spec.halfW;
      if (along <= s.spec.halfL + 0.85 && latClearance >= 0.42 && latClearance <= 2.45) {
        s.lastNearMissMs = nowMs;
        // 被高速超车时 NPC 轻闪大灯回应
        s.hornFlashTimer = Math.max(s.hornFlashTimer || 0, 0.75);
        const oncoming = hasHeading ? hx * s.fx + hz * s.fz < -0.35 : false;
        const speedKmh = Math.round(spd * 3.6);
        const speedDiff = Math.round((oncoming ? spd + s.speed : Math.max(0, spd - s.speed)) * 3.6);
        const bonusCoins = Math.min(20, Math.max(8, Math.round(8 + (speedKmh - 38) * 0.14 + (oncoming ? 4 : 0))));
        const nitroCharge = Math.min(0.42, 0.22 + (latClearance < 1.25 ? 0.1 : 0) + (oncoming ? 0.08 : 0));
        return {
          hit: true,
          dist: Number(latClearance.toFixed(2)),
          kind: s.kind,
          label: oncoming ? `迎面擦身超车 · ${KIND_LABELS[s.kind] || '车流'}` : `贴身丝滑超车 · ${KIND_LABELS[s.kind] || '车流'}`,
          oncoming,
          speedKmh,
          speedDiff,
          bonusCoins,
          nitroCharge: Number(nitroCharge.toFixed(2)),
        };
      }
    }
    return null;
  }

  function getActiveVehiclesSnapshot() {
    const out = [];
    for (let i = 0; i < roadSlots.length; i++) {
      const s = roadSlots[i];
      if (!s.active || !s.run) continue;
      out.push({
        slotIndex: s.slotIndex,
        kind: s.kind,
        x: Number(s.x.toFixed(2)),
        y: Number(s.y.toFixed(2)),
        z: Number(s.z.toFixed(2)),
        yaw: Number(s.yaw.toFixed(3)),
        fx: Number(s.fx.toFixed(3)),
        fz: Number(s.fz.toFixed(3)),
        isBridge: Boolean(s.run.isBridge),
        layer: s.run.layer,
        runIndex: s.run.index,
        runName: s.run.name || '',
        hiddenBySightline: isSlotHiddenBySightline(s),
      });
    }
    return out;
  }

  function getBridgeProfilesReport() {
    runtimeProfilesUnlocked = true;
    const out = [];
    for (let i = 0; i < network.runs.length; i++) {
      const run = network.runs[i];
      if (!run.isBridge) continue;
      const arr = ensureRunElevationProfile(run);
      if (!arr || arr.length === 0) continue;
      let minY = Infinity;
      let maxY = -Infinity;
      let maxStep = 0;
      for (let k = 0; k < arr.length; k++) {
        if (arr[k] < minY) minY = arr[k];
        if (arr[k] > maxY) maxY = arr[k];
        if (k > 0) {
          const d = Math.abs(arr[k] - arr[k - 1]);
          if (d > maxStep) maxStep = d;
        }
      }
      out.push({
        runIndex: run.index,
        name: run.name,
        layer: run.layer,
        len: Number(run.len.toFixed(1)),
        cx: Number(run.cx.toFixed(1)),
        cz: Number(run.cz.toFixed(1)),
        minY: Number(minY.toFixed(2)),
        maxY: Number(maxY.toFixed(2)),
        maxStepDy: Number(maxStep.toFixed(2)),
        samples: arr.length,
      });
    }
    return out;
  }

  function getLaneAlignmentReport() {
    const vehicles = [];
    let straddlingCount = 0;
    let wrongWayCount = 0;
    let curbClipCount = 0;
    for (let i = 0; i < roadSlots.length; i++) {
      const s = roadSlots[i];
      if (!s.active || !s.run) continue;
      const run = s.run;
      const worldLat = s.dir * s.lateralOffset;
      const divs = run.dividerOffsets || [];
      let minDistToDivider = Infinity;
      for (let d = 0; d < divs.length; d++) {
        const dist = Math.abs(worldLat - divs[d]);
        if (dist < minDistToDivider) minDistToDivider = dist;
      }
      const edgeClearance = Number.isFinite(minDistToDivider) ? minDistToDivider - s.spec.halfW : Infinity;
      const straddling = !run.isBridge && Number.isFinite(edgeClearance) && edgeClearance < -0.05;
      const wrongWay = Boolean(run.oneWay) && s.dir !== (run.oneWayDir || 1);
      const curbClearance = run.halfW - (Math.abs(worldLat) + s.spec.halfW);
      const curbClip = !run.isBridge && curbClearance < -0.04;
      if (straddling) straddlingCount++;
      if (wrongWay) wrongWayCount++;
      if (curbClip) curbClipCount++;
      vehicles.push({
        slotIndex: s.slotIndex,
        kind: s.kind,
        roadName: run.name || '',
        profileZone: run.profileZone || 'generic',
        isBridge: Boolean(run.isBridge),
        oneWay: Boolean(run.oneWay),
        dir: s.dir,
        wrongWay,
        halfW: Number(run.halfW.toFixed(2)),
        vehHalfW: s.spec.halfW,
        lateralOffset: Number(s.lateralOffset.toFixed(2)),
        worldLat: Number(worldLat.toFixed(2)),
        minDistToDivider: Number.isFinite(minDistToDivider) ? Number(minDistToDivider.toFixed(2)) : null,
        edgeClearance: Number.isFinite(edgeClearance) ? Number(edgeClearance.toFixed(2)) : null,
        straddling,
        curbClearance: Number(curbClearance.toFixed(2)),
        curbClip,
        x: Number(s.x.toFixed(1)),
        z: Number(s.z.toFixed(1)),
      });
    }
    return {
      totalActive: vehicles.length,
      straddlingCount,
      wrongWayCount,
      curbClipCount,
      vehicles,
    };
  }

  group.userData.setQualityTier = setQualityTier;

  return {
    group,
    roadTrafficGroup,
    riverFleetGroup,
    update,
    setQualityTier,
    setSightlineFilter,
    getPassingVehicle: () => passingVehicle,
    getActiveVehiclesSnapshot,
    getPedestrianCrossing,
    getBridgeProfilesReport,
    getLaneAlignmentReport,
    onPlayerHorn,
    sampleNearMiss,
    setTimeOfDay,
    setNightGlow,
    setPbrMix,
    getSampleTargets,
    getRiverLoopSamples: () => riverTrack.pts,
    getStats,
    dispose,
  };
}

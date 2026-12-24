import * as THREE from 'three';
import { finishBuild, finishBuildAsync } from '../../BuildSteps.js';
import { resolveYaobuDatums } from './YaobuKit.js';
import { createLongchengPavilion } from './LongchengPavilion.js';
import { createPanlongGateAndPanguPlaza } from './PanlongGateAndPanguPlaza.js';
import { createYaobuAncientStreets } from './YaobuAncientStreets.js';
import { createYaobuWaterfrontQuay } from './YaobuWaterfrontQuay.js';
import { createPanlongMountainAndPagodas } from './PanlongMountainAndPagodas.js';

/**
 * 阶段 4.3「窑埠古镇精雕（龙城阁 × 蟠龙门楼 × 盘古文化广场 × 青瓦骑楼古街 × 501m 百里柳江亲水码头 × 蟠龙山绿林双塔瀑布）」
 * 总装配入口（Clean-Slate 模块化组装）
 * - 统一调用 `resolveYaobuDatums(mapCtx)` 同步全区 18 个独立命名子 THREE.Group 的基准标高。
 * - 严格保留全部 18 个独立命名子 Group 并挂入 `userData.subGroups`，支持按名称单独检索、显隐或局部精修。
 */

const MODULE_SPECS = [
  {
    key: 'longchengPavilion',
    label: '龙城阁（礼仪广场/白石高台与丹陛踏步/46m五重檐抱厦宝阁/仪仗园林）',
    factory: createLongchengPavilion,
  },
  {
    key: 'panlongGateAndPanguPlaza',
    label: '蟠龙门楼与盘古文化广场（跨路券石城门/盘古罗盘广场/五重檐侗族鼓楼/古戏台/耐候钢景碑）',
    factory: createPanlongGateAndPanguPlaza,
  },
  {
    key: 'yaobuAncientStreets',
    label: '古镇青瓦骑楼商业街区（北文创红顶3栋/核心青瓦骑楼合院32栋/青石板与浓荫古街）',
    factory: createYaobuAncientStreets,
  },
  {
    key: 'yaobuWaterfrontQuay',
    label: '百里柳江东岸501m亲水码头（莲花望柱观江步道/窑埠古渡牌坊浮码头与乌篷船/南北亲水挑台与六角亭/观江长廊/滨江公园带）',
    factory: createYaobuWaterfrontQuay,
  },
  {
    key: 'panlongMountainAndPagodas',
    label: '蟠龙山喀斯特浓荫绿林、7层双塔（蟠龙塔/文光塔）与临江人工瀑布',
    factory: createPanlongMountainAndPagodas,
  },
];

function measureGroup(group) {
  let triangles = 0;
  let meshes = 0;
  let instancedMeshes = 0;
  let instanceCount = 0;
  let outlineLines = 0;
  let nanVertices = 0;
  const box = new THREE.Box3();
  const tmpBox = new THREE.Box3();

  group.updateMatrixWorld(true);
  group.traverse((obj) => {
    if (obj.isLineSegments) {
      outlineLines++;
      return;
    }
    if (!obj.isMesh || !obj.geometry) return;
    const pos = obj.geometry.getAttribute('position');
    if (!pos) return;

    const count = obj.isInstancedMesh ? obj.count : 1;
    const idx = obj.geometry.getIndex();
    const triPerInst = idx ? idx.count / 3 : pos.count / 3;
    triangles += Math.round(triPerInst * count);

    if (obj.isInstancedMesh) {
      instancedMeshes++;
      instanceCount += obj.count;
    } else {
      meshes++;
    }

    const arr = pos.array;
    for (let i = 0; i < arr.length; i++) {
      if (!Number.isFinite(arr[i])) {
        nanVertices++;
        break;
      }
    }

    if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
    if (obj.isInstancedMesh) {
      if (typeof obj.computeBoundingBox === 'function') obj.computeBoundingBox();
      if (obj.boundingBox) {
        tmpBox.copy(obj.boundingBox).applyMatrix4(obj.matrixWorld);
        box.union(tmpBox);
      }
    } else if (obj.geometry.boundingBox) {
      tmpBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
      box.union(tmpBox);
    }
  });

  const round2 = (v) => Number(v.toFixed(2));
  return {
    name: group.name,
    triangles,
    meshes,
    instancedMeshes,
    instanceCount,
    outlineLines,
    nanVertices,
    bbox: box.isEmpty()
      ? null
      : {
          min: [round2(box.min.x), round2(box.min.y), round2(box.min.z)],
          max: [round2(box.max.x), round2(box.max.y), round2(box.max.z)],
        },
  };
}

/**
 * 构建并装配阶段 4.3 柳州窑埠古镇精雕地标群（龙城阁 × 蟠龙门楼 × 盘古文化广场 × 青瓦骑楼古街 × 501m 亲水码头）。
 * @param {object} geometryData public/data/geometry.json 解析对象
 * @param {object} mapCtx createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @returns {THREE.Group} `'YaobuAncientTownLandmark'`
 */
export function createYaobuAncientTownLayer(geometryData, mapCtx, materialLib) {
  return finishBuild(buildLandmark(geometryData, mapCtx, materialLib));
}

export function createYaobuAncientTownLayerAsync(geometryData, mapCtx, materialLib, yieldIfNeeded) {
  return finishBuildAsync(buildLandmark(geometryData, mapCtx, materialLib), yieldIfNeeded);
}

function* buildLandmark(geometryData, mapCtx, materialLib) {
  const datums = resolveYaobuDatums(mapCtx);

  const layerGroup = new THREE.Group();
  layerGroup.name = 'YaobuAncientTownLandmark';

  const moduleGroups = {};
  const subGroups = {};
  const subGroupStats = [];

  let totalTriangles = 0;
  let totalMeshes = 0;
  let totalInstancedMeshes = 0;
  let totalInstances = 0;
  let totalOutlineLines = 0;
  let totalNanVertices = 0;
  const totalBox = new THREE.Box3();

  for (const spec of MODULE_SPECS) {
    yield;
    const modGroup = spec.factory(datums, mapCtx, materialLib, geometryData);
    if (!modGroup) continue;
    moduleGroups[spec.key] = modGroup;
    layerGroup.add(modGroup);

    // 收集并索引该模块下所有独立命名子 THREE.Group
    for (const child of modGroup.children) {
      if (!child || !child.isGroup || !child.name) continue;
      subGroups[child.name] = child;
      const st = measureGroup(child);
      subGroupStats.push(st);
      totalTriangles += st.triangles;
      totalMeshes += st.meshes;
      totalInstancedMeshes += st.instancedMeshes;
      totalInstances += st.instanceCount;
      totalOutlineLines += st.outlineLines;
      totalNanVertices += st.nanVertices;
      if (st.bbox) {
        totalBox.expandByPoint(new THREE.Vector3(...st.bbox.min));
        totalBox.expandByPoint(new THREE.Vector3(...st.bbox.max));
      }
    }
  }

  layerGroup.userData.datums = datums;
  layerGroup.userData.moduleGroups = moduleGroups;
  layerGroup.userData.subGroups = subGroups;
  layerGroup.userData.stats = {
    name: layerGroup.name,
    moduleCount: Object.keys(moduleGroups).length,
    subGroupCount: subGroupStats.length,
    subGroupNames: subGroupStats.map((s) => s.name),
    totalTriangles,
    totalMeshes,
    totalInstancedMeshes,
    totalInstances,
    totalOutlineLines,
    totalNanVertices,
    bbox: totalBox.isEmpty()
      ? null
      : {
          min: [
            Number(totalBox.min.x.toFixed(2)),
            Number(totalBox.min.y.toFixed(2)),
            Number(totalBox.min.z.toFixed(2)),
          ],
          max: [
            Number(totalBox.max.x.toFixed(2)),
            Number(totalBox.max.y.toFixed(2)),
            Number(totalBox.max.z.toFixed(2)),
          ],
        },
    subGroups: subGroupStats,
  };

  return layerGroup;
}

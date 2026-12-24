import * as THREE from 'three';
import { createFengqingVendors } from './FengqingVendors.js';
import { resolveFengqingDatums } from './FengqingKit.js';
import { createFengqingTowersAndCinema } from './FengqingTowersAndCinema.js';
import { createFengqingPlazaAndQuayside } from './FengqingPlazaAndQuayside.js';
import { createFengqingGatehouseAndParking } from './FengqingGatehouseAndParking.js';
import { createFengqingNightMarketAndFountain } from './FengqingNightMarketAndFountain.js';

/**
 * 阶段 4.1「风情港全区精雕」总装配入口（Clean-Slate 模块化组装）
 * - 统一调用 `resolveFengqingDatums(mapCtx)` 同步全区 14 个独立命名子 THREE.Group 的基准标高。
 * - 严格保留全部 14 个独立命名子 Group，支持按名称单独检索、显隐或局部精修。
 */

const MODULE_SPECS = [
  { key: 'towersAndCinema', label: '北四塔/双钻/商裙/欧秀影城', factory: createFengqingTowersAndCinema },
  { key: 'plazaAndQuayside', label: '弧形大平台/展亭/中廊/观景广场/东滨江公园', factory: createFengqingPlazaAndQuayside },
  { key: 'gatehouseAndParking', label: '中轴浮雕门楼/跨路停车楼/东露台与坡道', factory: createFengqingGatehouseAndParking },
  { key: 'nightMarketAndFountain', label: '东夜市建筑群/281.9m江面音乐喷泉', factory: createFengqingNightMarketAndFountain },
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

  const round3 = (v) => Number(v.toFixed(2));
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
          min: [round3(box.min.x), round3(box.min.y), round3(box.min.z)],
          max: [round3(box.max.x), round3(box.max.y), round3(box.max.z)],
        },
  };
}

/**
 * 构建并装配阶段 4.1 柳州风情港全区精雕地标层。
 * @param {object} geometryData public/data/geometry.json 解析对象
 * @param {object} mapCtx createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @returns {THREE.Group} `'FengqingPortLandmark'`
 */
export function createFengqingPortLayer(geometryData, mapCtx, materialLib) {
  const datums = resolveFengqingDatums(mapCtx);

  const layerGroup = new THREE.Group();
  layerGroup.name = 'FengqingPortLandmark';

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
    const modGroup = spec.factory(datums, mapCtx, materialLib, geometryData);
    if (!modGroup) continue;
    moduleGroups[spec.key] = modGroup;
    layerGroup.add(modGroup);

    // 收集该模块下所有独立命名子 THREE.Group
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

  let vendors;
  layerGroup.userData.attachVendors = (context) => {
    if (!vendors) vendors = createFengqingVendors(layerGroup, materialLib, datums.deckY, context);
  };
  layerGroup.addEventListener('removed', () => {
    vendors?.dispose();
    vendors = null;
  });

  const fountainMod = moduleGroups.nightMarketAndFountain;
  layerGroup.userData.update = (dt, elapsed, timeOfDay, atmosphere) => {
    vendors?.update(dt, elapsed);
    if (fountainMod && fountainMod.userData && typeof fountainMod.userData.update === 'function') {
      fountainMod.userData.update(dt, elapsed, timeOfDay, atmosphere);
    }
  };
  layerGroup.userData.setTimeOfDay = (tod) => {
    if (fountainMod && fountainMod.userData && typeof fountainMod.userData.setTimeOfDay === 'function') {
      return fountainMod.userData.setTimeOfDay(tod);
    }
    return tod;
  };
  layerGroup.userData.particleStats =
    fountainMod && fountainMod.userData ? fountainMod.userData.particleStats || null : null;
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

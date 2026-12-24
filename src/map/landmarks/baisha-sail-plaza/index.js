import * as THREE from 'three';
import { resolveBaishaPlazaDatums } from './BaishaPlazaKit.js';
import { createBaishaSailPavilions } from './BaishaSailPavilions.js';
import { createBaishaWaterfrontTerrace } from './BaishaWaterfrontTerrace.js';
import { createBaishaLandscapeAndPromenade } from './BaishaLandscapeAndPromenade.js';

/**
 * 阶段 4.6「白沙大桥白帆广场（七叶白帆张拉膜亭群 × 弧形拱廊 × 双帆雕塑水景 × 悬挑观江大挑台 × 南侧游船码头 × 滨江树阵）」
 * 总装配入口（Clean-Slate 模块化组装）
 * - 完全解耦于 `src/map/bridges/BaishaBridge.js`，严格退让白沙大桥东桥头（727.57, -3855.19）与周边 4 条 Stage-1 保护道路；
 * - 统一调用 `resolveBaishaPlazaDatums(mapCtx)` 同步全区 3 大模块共 6 个独立命名子 THREE.Group 的基准标高；
 * - 保留全部 6 个独立命名子 Group 并挂入 `userData.subGroups`，统计结构对齐 `maanshan-yufeng/index.js`。
 */

const MODULE_SPECS = [
  {
    key: 'sailPavilions',
    label: '七叶白帆张拉膜亭群、中央白色弧形拱廊、双帆破浪主题雕塑与流线抬升大台基',
    factory: createBaishaSailPavilions,
  },
  {
    key: 'waterfrontTerrace',
    label: '中央悬挑观江大挑台、五级亲水阶梯看台、低水位小码头与南侧游船码头停泊区',
    factory: createBaishaWaterfrontTerrace,
  },
  {
    key: 'landscapeAndPromenade',
    label: '桥头观景暖石广场、滨江多层次绿地台地、曲折慢行步道、三阶乔木树阵与照明长椅',
    factory: createBaishaLandscapeAndPromenade,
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

    if (obj.isInstancedMesh && obj.instanceMatrix && obj.instanceMatrix.array) {
      const mArr = obj.instanceMatrix.array;
      for (let i = 0; i < mArr.length; i++) {
        if (!Number.isFinite(mArr[i])) {
          nanVertices++;
          break;
        }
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
 * 构建并装配阶段 4.6 白沙大桥白帆广场精雕地标群。
 * @param {object} geometryData public/data/geometry.json 解析对象
 * @param {object} mapCtx createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @returns {THREE.Group} `'BaishaSailPlazaLandmark'`
 */
export function createBaishaSailPlazaLayer(geometryData, mapCtx, materialLib) {
  const datums = resolveBaishaPlazaDatums(mapCtx);

  const layerGroup = new THREE.Group();
  layerGroup.name = 'BaishaSailPlazaLandmark';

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

  const bbox = totalBox.isEmpty()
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
      };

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
    triangles: totalTriangles,
    meshes: totalMeshes,
    instancedMeshes: totalInstancedMeshes,
    instanceCount: totalInstances,
    outlineLines: totalOutlineLines,
    nanVertices: totalNanVertices,
    bbox,
    subGroups: subGroupStats,
  };

  return layerGroup;
}

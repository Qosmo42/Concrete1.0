import * as THREE from 'three';
import { resolveShiwuDatums } from './ShiwuEastGateKit.js';
import { createShiwuRetainingWallAndCantilever } from './ShiwuRetainingWallAndCantilever.js';
import { createShiwuRiversidePromenadeAndStairs } from './ShiwuRiversidePromenadeAndStairs.js';
import { createShiwuUpperPlazaAndJiangxinzhou } from './ShiwuUpperPlazaAndJiangxinzhou.js';

/**
 * 阶段 4.6「市委东门高挡墙挑台 × 滨江亲水长廊大台阶 × 市委东门台地庭院 × 江心洲生态绿洲」
 * 总装配入口（Clean-Slate 模块化组装）
 *
 * - 统一调用 `resolveShiwuDatums(mapCtx)` 同步全区 3 大模块共 6 个独立命名子 THREE.Group 的实测基准标高；
 * - 严格保留全部 6 个独立命名子 Group 并挂入 `userData.subGroups`，支持按名称单独检索、显隐或局部精修。
 */

const MODULE_SPECS = [
  {
    key: 'retainingWallAndCantilever',
    label: '市委东门双级条石高挡墙与三大临江悬挑观景台（主半圆挑台/南扇形亲水阶梯台/北直线栈桥挑台/江面水文浮台）',
    factory: createShiwuRetainingWallAndCantilever,
  },
  {
    key: 'riversidePromenadeAndStairs',
    label: '东岸高位防洪观景漫步道、对称亲水大台阶与低位码头、六跨观江花架长廊、八角重檐观江亭及滨江林荫绿带',
    factory: createShiwuRiversidePromenadeAndStairs,
  },
  {
    key: 'upperPlazaAndJiangxinzhou',
    label: '市委东门上层台地广场、礼仪门楼与红瓦庭院亭、3栋高台大院精雕建筑及江心洲生态绿洲密林',
    factory: createShiwuUpperPlazaAndJiangxinzhou,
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
 * 构建并装配阶段 4.6 市委东门高挡墙挑台、滨江亲水长廊大台阶、上层台地庭院与江心洲生态绿洲地标群。
 * @param {object} geometryData public/data/geometry.json 解析对象
 * @param {object} mapCtx createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @returns {THREE.Group} `'ShiwuEastGateLandmark'`
 */
export function createShiwuEastGateLayer(geometryData, mapCtx, materialLib) {
  const datums = resolveShiwuDatums(mapCtx);

  const layerGroup = new THREE.Group();
  layerGroup.name = 'ShiwuEastGateLandmark';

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
    triangles: totalTriangles,
    meshes: totalMeshes,
    instancedMeshes: totalInstancedMeshes,
    instanceCount: totalInstances,
    outlineLines: totalOutlineLines,
    nanVertices: totalNanVertices,
    totalTriangles,
    totalMeshes,
    totalInstancedMeshes,
    totalInstances,
    totalOutlineLines,
    totalNanVertices,
    bbox,
    subGroups: subGroupStats,
  };

  return layerGroup;
}

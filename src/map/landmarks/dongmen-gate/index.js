import * as THREE from 'three';
import { resolveDongmenDatums } from './DongmenKit.js';
import { createDongmenGatehouseAndWall } from './DongmenGatehouseAndWall.js';
import { createDongmenPlazaAndOldStreet } from './DongmenPlazaAndOldStreet.js';
import { createDongmenPierAndEastPark } from './DongmenPierAndEastPark.js';

/**
 * 阶段 4.4「柳州东门城楼 × 明代古城墙 × 东门古码头与东台滨江公园」
 * 总装配入口（Clean-Slate 模块化组装）
 * - 统一调用 `resolveDongmenDatums(mapCtx)` 同步全区 3 大模块共 6 个独立命名子 THREE.Group 的基准标高；
 * - 严格保留全部 6 个独立命名子 Group 并挂入 `userData.subGroups`，支持按名称单独检索、显隐或局部精修。
 */

const MODULE_SPECS = [
  {
    key: 'gatehouseAndWall',
    label: '柳州东门城楼与明代古城墙（收分青砖城台/贯通砖券拱洞/重檐歇山凤翼飞檐/曲折明城墙与登城石阶）',
    factory: createDongmenGatehouseAndWall,
  },
  {
    key: 'plazaAndOldStreet',
    label: '东门历史文化广场与西侧老城青瓦街区（青石广场/文保石碑/28株千年古榕/4栋岭南骑楼民居）',
    factory: createDongmenPlazaAndOldStreet,
  },
  {
    key: 'pierAndEastPark',
    label: '东门古渡口石阶码头与东台滨江公园（古码头踏步栈桥/八角观江亭/文惠桥东滨江绿廊）',
    factory: createDongmenPierAndEastPark,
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
 * 构建并装配阶段 4.4 柳州东门城楼、明代古城墙、东门广场老街与东门古码头东台滨江公园地标群。
 * @param {object} geometryData public/data/geometry.json 解析对象
 * @param {object} mapCtx createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @returns {THREE.Group} `'DongmenGateLandmark'`
 */
export function createDongmenGateLayer(geometryData, mapCtx, materialLib) {
  const datums = resolveDongmenDatums(mapCtx);

  const layerGroup = new THREE.Group();
  layerGroup.name = 'DongmenGateLandmark';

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

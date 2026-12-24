import * as THREE from 'three';
import { resolveXilaiDatums } from './XilaiKit.js';
import { createXilaiReleasePlatform } from './XilaiReleasePlatform.js';
import { createXilaiTempleHalls } from './XilaiTempleHalls.js';
import { createXilaiCourtyardAndGroves } from './XilaiCourtyardAndGroves.js';

/**
 * 阶段 4.6「柳州西来古寺 × 临江悬挑半圆放生台」总装配入口（Clean-Slate 模块化组装）
 *
 * - 统一调用 `resolveXilaiDatums(mapCtx)` 同步全区 3 大模块共 7 个独立命名子 THREE.Group 的基准标高；
 * - 严格保留全部 7 个独立命名子 Group 并挂入 `userData.subGroups`，支持按名称单独检索、显隐或局部精修；
 * - 双模式支持 `clay`（暖瓷白精雕建筑石膏 + 锐利折痕描边）与 `toon`（橙金琉璃瓦/姜黄佛寺墙/朱红廊柱/汉白玉栏杆/青铜宝鼎）。
 */

const MODULE_SPECS = [
  {
    key: 'releasePlatform',
    label: '临江悬挑半圆放生台、汉白玉莲花栏杆、亲水放生石阶、90吨青铜善缘宝鼎与南北琉璃瓦长廊亭',
    factory: createXilaiReleasePlatform,
  },
  {
    key: 'templeHalls',
    label: '山门牌坊与石狮、大雄宝殿重檐歇山飞檐琉璃瓦顶、东西配殿、钟鼓楼、大香炉与三重檐西来宝殿（妙音阁）',
    factory: createXilaiTempleHalls,
  },
  {
    key: 'courtyardAndGroves',
    label: '红黄琉璃瓦寺院围墙、清代洪水石刻六角碑亭、南北传统青瓦厢房民居、千年古榕树群与古典宫灯柱',
    factory: createXilaiCourtyardAndGroves,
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
 * 构建并装配阶段 4.6 柳州西来古寺与临江半圆放生台地标群。
 * @param {object} geometryData public/data/geometry.json 解析对象
 * @param {object} mapCtx createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @returns {THREE.Group} `'XilaiTempleLandmark'`
 */
export function createXilaiTempleLayer(geometryData, mapCtx, materialLib) {
  const datums = resolveXilaiDatums(mapCtx);

  const layerGroup = new THREE.Group();
  layerGroup.name = 'XilaiTempleLandmark';

  const moduleGroups = {};
  const subGroups = {};
  const subGroupStats = [];

  let triangles = 0;
  let meshes = 0;
  let instancedMeshes = 0;
  let instanceCount = 0;
  let outlineLines = 0;
  let nanVertices = 0;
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
      triangles += st.triangles;
      meshes += st.meshes;
      instancedMeshes += st.instancedMeshes;
      instanceCount += st.instanceCount;
      outlineLines += st.outlineLines;
      nanVertices += st.nanVertices;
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
    triangles,
    meshes,
    instancedMeshes,
    instanceCount,
    outlineLines,
    nanVertices,
    totalTriangles: triangles,
    totalMeshes: meshes,
    totalInstancedMeshes: instancedMeshes,
    totalInstances: instanceCount,
    totalOutlineLines: outlineLines,
    totalNanVertices: nanVertices,
    bbox,
    subGroups: subGroupStats,
  };

  return layerGroup;
}

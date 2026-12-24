import * as THREE from 'three';
import { finishBuild, finishBuildAsync } from '../../BuildSteps.js';
import { resolveCbdDatums } from './CbdKit.js';
import { createDiwangTower } from './DiwangTower.js';
import { createBubugaoPlaza } from './BubugaoPlaza.js';
import { createPeoplesSquare } from './PeoplesSquare.js';
import { createWuxingPedestrianStreet } from './WuxingPedestrianStreet.js';

/**
 * 阶段 4.2「城中 CBD 核心地标群（地王大厦 × 步步高广场 × 人民广场 × 五星商业步行街）」
 * 总装配入口（Clean-Slate 模块化组装）
 * - 统一调用 `resolveCbdDatums(mapCtx)` 同步全区 17 个独立命名子 THREE.Group 的基准标高。
 * - 严格保留全部 17 个独立命名子 Group，支持按名称单独检索、显隐或局部精修。
 */

const MODULE_SPECS = [
  { key: 'diwangTower', label: '地王国际财富中心与地王公馆伴生超高层（303m主塔/商业裙房/220m+192m伴生塔群/棕榈前场）', factory: createDiwangTower },
  { key: 'bubugaoPlaza', label: '步步高广场与跨广场路弧形天桥（银灰铝板商综/西南晶体深蓝玻角翼/双天桥/前广场）', factory: createBubugaoPlaza },
  { key: 'peoplesSquare', label: '柳州人民广场（北旗台/130m镜面喷泉池/南太阳广场/东西浓荫森林/周边公园补绿）', factory: createPeoplesSquare },
  { key: 'wuxingPedestrianStreet', label: '五星商业步行街（红五角星城雕/美食街牌坊/4-7层现代商业骑楼/中山中路口五星商厦/棕榈大道与摊车）', factory: createWuxingPedestrianStreet },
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
 * 构建并装配阶段 4.2 柳州城中 CBD 核心地标群（地王 × 步步高 × 人民广场 × 五星步行街）。
 * @param {object} geometryData public/data/geometry.json 解析对象
 * @param {object} mapCtx createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @returns {THREE.Group} `'DiwangWuxingLandmark'`
 */
export function createDiwangWuxingLayer(geometryData, mapCtx, materialLib) {
  return finishBuild(buildLandmark(geometryData, mapCtx, materialLib));
}

export function createDiwangWuxingLayerAsync(geometryData, mapCtx, materialLib, yieldIfNeeded) {
  return finishBuildAsync(buildLandmark(geometryData, mapCtx, materialLib), yieldIfNeeded);
}

function* buildLandmark(geometryData, mapCtx, materialLib) {
  const datums = resolveCbdDatums(mapCtx);

  const layerGroup = new THREE.Group();
  layerGroup.name = 'DiwangWuxingLandmark';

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

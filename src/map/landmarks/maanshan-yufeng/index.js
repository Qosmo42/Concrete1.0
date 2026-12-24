import * as THREE from 'three';
import { finishBuild, finishBuildAsync } from '../../BuildSteps.js';
import { resolveMaanshanYufengDatums } from './MaanshanYufengKit.js';
import { createMaanshanScenicMountain } from './MaanshanScenicMountain.js';
import { createMaanshanKarstForest } from './MaanshanKarstForest.js';
import { createMaanshanSummitAndElevator } from './MaanshanSummitAndElevator.js';
import { createYufengXiaolongtanAndPeak } from './YufengXiaolongtanAndPeak.js';
import { createGexianPlazaAndCourtyards } from './GexianPlazaAndCourtyards.js';
import { createLiujiangCrossRiverCableway } from './LiujiangCrossRiverCableway.js';

/**
 * 阶段 5「柳州双峰马鞍山云端风景圣地 × 百里柳江双线观光缆车 × 鱼峰山精雕」
 * 总装配入口（6 模块清晰分工与全链路元数据透传）
 * 1. MaanshanScenicMountain: 自然双峰喀斯特山体、444.5m 青石登山步梯、三层云端平台地表与烟花观景舞台元数据
 * 2. MaanshanKarstForest: 360 度亚热带喀斯特叠翠绿林与紫荆花径（零悬空树、270° 北向观景锥净空）
 * 3. MaanshanSummitAndElevator: 北门广场、新中式绝壁透明观光电梯、178.6m 悬挑玻璃观景台、爱在柳州双心框、云顶茶寮、阶梯剧场与凌云阁
 * 4. YufengXiaolongtanAndPeak: 小龙潭双红亭、刘三姐像、立鱼峰亭与可乘红黄蓝空中索道（直连马鞍山 T5 换乘站）
 * 5. GexianPlazaAndCourtyards: 歌仙广场放射拼花与山门牌坊、鱼峰公园青瓦四合院与环山古建群落
 * 6. LiujiangCrossRiverCableway: 风情港 — 马鞍山顶 178.6m 跨江全景玻璃缆车（6 节 360° 透明轿厢）
 */

const MODULE_SPECS = [
  {
    key: 'maanshanScenicMountain',
    label: '双峰马鞍山自然喀斯特山体、青石登山步梯与三层云端平台地表',
    factory: createMaanshanScenicMountain,
  },
  {
    key: 'maanshanKarstForest',
    label: '马鞍山 360 度亚热带喀斯特叠翠绿林与北门/步梯紫荆花径',
    factory: createMaanshanKarstForest,
  },
  {
    key: 'maanshanSummit',
    label: '马鞍山北门广场、绝壁透明观光电梯与 178.6m 三阶云端风景剧场',
    factory: createMaanshanSummitAndElevator,
  },
  {
    key: 'yufengXiaolongtanAndPeak',
    label: '小龙潭双红亭与刘三姐像、立鱼峰 84m 喀斯特绝壁峰亭及鱼峰—马鞍山空中索道',
    factory: createYufengXiaolongtanAndPeak,
  },
  {
    key: 'gexianPlazaAndCourtyards',
    label: '歌仙广场放射拼花与山门牌坊、鱼峰公园青瓦四合院与环山古建群落',
    factory: createGexianPlazaAndCourtyards,
  },
  {
    key: 'liujiangCrossRiverCableway',
    label: '风情港—马鞍山顶百里柳江跨江全景玻璃缆车',
    factory: createLiujiangCrossRiverCableway,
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
 * 构建并装配阶段 5 马鞍山云端风景圣地 × 双线观光缆车 × 鱼峰山精雕地标群。
 * @param {object} geometryData public/data/geometry.json 解析对象
 * @param {object} mapCtx createMapContext 返回值
 * @param {object} materialLib ClayToonMaterialLibrary 实例
 * @returns {THREE.Group} `'MaanshanYufengLandmark'`
 */
export function createMaanshanYufengLayer(geometryData, mapCtx, materialLib) {
  return finishBuild(buildLandmark(geometryData, mapCtx, materialLib));
}

export function createMaanshanYufengLayerAsync(geometryData, mapCtx, materialLib, yieldIfNeeded) {
  return finishBuildAsync(buildLandmark(geometryData, mapCtx, materialLib), yieldIfNeeded);
}

function* buildLandmark(geometryData, mapCtx, materialLib) {
  const datums = resolveMaanshanYufengDatums(geometryData, mapCtx);

  const layerGroup = new THREE.Group();
  layerGroup.name = 'MaanshanYufengLandmark';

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

  let mountainDatums = datums;
  const updaters = [];
  const todHandlers = [];

  for (const spec of MODULE_SPECS) {
    yield;
    const useMountainDatums =
      spec.key === 'maanshanKarstForest' ||
      spec.key === 'maanshanSummit' ||
      spec.key === 'liujiangCrossRiverCableway';
    const activeDatums = useMountainDatums ? mountainDatums : datums;
    const modGroup = spec.factory(activeDatums, mapCtx, materialLib, geometryData);
    if (!modGroup) continue;
    moduleGroups[spec.key] = modGroup;
    layerGroup.add(modGroup);

    const modUd = modGroup.userData || {};

    if (modUd.scenicMountainData) {
      layerGroup.userData.scenicMountainData = modUd.scenicMountainData;
      const evalHull = modUd.scenicMountainData.evalHullHeight;
      if (typeof evalHull === 'function') {
        const origSample = typeof datums?.sampleGround === 'function' ? datums.sampleGround : () => 1.4;
        mountainDatums = {
          ...datums,
          hikingWaypoints: modUd.scenicMountainData.hikingWaypoints || datums.hikingWaypoints,
          sampleGround: (x, z) => {
            const h = evalHull(x, z);
            return Number.isFinite(h) ? h : origSample(x, z);
          },
        };
      }
    }

    if (modUd.scenicMeta) {
      layerGroup.userData.scenicMeta = modUd.scenicMeta;
    }
    if (modUd.elevatorStations) {
      layerGroup.userData.elevatorStations = modUd.elevatorStations;
    }
    if (modUd.elevatorShaftPath) {
      layerGroup.userData.elevatorShaftPath = modUd.elevatorShaftPath;
    }
    if (modUd.crossRiverCableway) {
      layerGroup.userData.crossRiverCableway = modUd.crossRiverCableway;
    }
    if (modUd.yufengCableway) {
      layerGroup.userData.yufengCableway = modUd.yufengCableway;
    }

    if (typeof modUd.setTimeOfDay === 'function') {
      todHandlers.push(modUd.setTimeOfDay);
    }
    if (typeof modUd.update === 'function') {
      updaters.push(modUd.update);
    }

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

  if (todHandlers.length > 0) {
    layerGroup.userData.setTimeOfDay = (tod) => {
      for (let i = 0; i < todHandlers.length; i++) {
        todHandlers[i](tod);
      }
    };
  }

  if (updaters.length > 0) {
    layerGroup.userData.update = (dt) => {
      for (let i = 0; i < updaters.length; i++) {
        updaters[i](dt);
      }
    };
  }

  layerGroup.userData.datums = mountainDatums;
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

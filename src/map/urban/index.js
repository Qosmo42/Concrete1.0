import * as THREE from 'three';
import { finishBuild, finishBuildAsync } from '../BuildSteps.js';
import { createUrbanCollisionGuard } from './UrbanDistrictKit.js';
import { buildResidentialCompoundsGroupSteps } from './ResidentialCompoundsBuilder.js';
import { buildSchoolsAndCivicGroupsSteps } from './SchoolsAndCivicBuilder.js';
import { buildCommercialTransitGroups } from './CommercialTransitBuilder.js';
import { buildUrbanParksGroupSteps } from './UrbanParksBuilder.js';

/**
 * 阶段 4.7 全城 8 类实测城市功能区总装配入口（UrbanDistrictsLayer）
 * - 独立 THREE.Group 挂载，与 Stage 1–4 彻底解耦；
 * - 共享一份全城道路/水体/建筑/地标碰撞卫士（createUrbanCollisionGuard），
 *   统一装配 8 个具名子 Group（800m 空间分块合批 + InstancedMesh 树群，60 FPS 预算）：
 *   1. UrbanResidential（住宅小区）
 *   2. UrbanSchools（学校校园）
 *   3. UrbanHospitals（医院院区）
 *   4. UrbanGovernment（政府机关）
 *   5. UrbanMalls（商超综合体）
 *   6. UrbanPlazas（市民广场）
 *   7. UrbanStations（交通枢纽车站）
 *   8. UrbanParks（城市与滨江公园）
 */

function readGroupStats(group) {
  const s = (group && group.userData && group.userData.stats) || {};
  return {
    name: group ? group.name : 'Unknown',
    triangles: s.triangles ?? s.totalTriangles ?? 0,
    staticTriangles: s.staticTriangles ?? 0,
    instancedTriangles: s.instancedTriangles ?? 0,
    meshes: s.meshes ?? s.totalMeshes ?? 0,
    tileCount: s.tileCount ?? 0,
    instancedMeshes: s.instancedMeshes ?? s.totalInstancedMeshes ?? 0,
    instanceCount: s.instanceCount ?? s.totalInstances ?? 0,
    outlineLines: s.outlineLines ?? s.totalOutlineLines ?? 0,
    nanVertices: s.nanVertices ?? s.totalNanVertices ?? 0,
    summary:
      (group &&
        group.userData &&
        (group.userData.summary || group.userData.residentialStats || null)) ||
      null,
  };
}

export function createUrbanDistrictsLayer(...args) {
  return finishBuild(urbanDistrictSteps(...args));
}

export function createUrbanDistrictsLayerAsync(geometryData, urbanData, mapCtx, roadShared, materialLib, yieldIfNeeded) {
  const steps = urbanDistrictSteps(geometryData, urbanData, mapCtx, roadShared, materialLib);
  return finishBuildAsync(steps, yieldIfNeeded);
}

function* urbanDistrictSteps(
  geometryData,
  urbanData,
  mapCtx,
  roadShared,
  materialLib
) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const root = new THREE.Group();
  root.name = 'UrbanDistrictsLayer';

  const guard = createUrbanCollisionGuard(geometryData, mapCtx, roadShared);

  yield '住宅小区';
  const residentialGroup = yield* buildResidentialCompoundsGroupSteps(urbanData, guard, mapCtx, materialLib);
  yield '学校与医院';
  const { schoolsGroup, hospitalsGroup, govGroup } = yield* buildSchoolsAndCivicGroupsSteps(
    urbanData,
    guard,
    mapCtx,
    materialLib
  );
  yield '商业与交通';
  const { mallsGroup, plazasGroup, stationsGroup } = buildCommercialTransitGroups(
    urbanData,
    guard,
    mapCtx,
    materialLib
  );
  yield '城市公园';
  const parksGroup = yield* buildUrbanParksGroupSteps(urbanData, guard, mapCtx, materialLib);

  const categories = {
    residential: residentialGroup,
    schools: schoolsGroup,
    hospitals: hospitalsGroup,
    government: govGroup,
    malls: mallsGroup,
    plazas: plazasGroup,
    stations: stationsGroup,
    parks: parksGroup,
  };

  const orderedGroups = [
    residentialGroup,
    schoolsGroup,
    hospitalsGroup,
    govGroup,
    mallsGroup,
    plazasGroup,
    stationsGroup,
    parksGroup,
  ];

  const categoryStats = {};
  let totalTriangles = 0;
  let totalMeshes = 0;
  let totalInstancedMeshes = 0;
  let totalInstances = 0;
  let totalOutlineLines = 0;
  let totalNanVertices = 0;

  for (const [key, grp] of Object.entries(categories)) {
    if (!grp) continue;
    root.add(grp);
    const st = readGroupStats(grp);
    categoryStats[key] = st;
    totalTriangles += st.triangles;
    totalMeshes += st.meshes;
    totalInstancedMeshes += st.instancedMeshes;
    totalInstances += st.instanceCount;
    totalOutlineLines += st.outlineLines;
    totalNanVertices += st.nanVertices;
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const builtCompoundDistrictIds = new Set();
  const builtCompoundWalls = [];
  const builtCompoundGates = [];
  for (const grp of [residentialGroup, schoolsGroup, hospitalsGroup, govGroup]) {
    if (!grp || !grp.userData) continue;
    if (grp.userData.builtCompoundDistrictIds) {
      for (const id of grp.userData.builtCompoundDistrictIds) {
        builtCompoundDistrictIds.add(id);
      }
    }
    if (Array.isArray(grp.userData.builtCompoundWalls)) {
      for (let i = 0; i < grp.userData.builtCompoundWalls.length; i++) {
        builtCompoundWalls.push(grp.userData.builtCompoundWalls[i]);
      }
    }
    if (Array.isArray(grp.userData.builtCompoundGates)) {
      for (let i = 0; i < grp.userData.builtCompoundGates.length; i++) {
        builtCompoundGates.push(grp.userData.builtCompoundGates[i]);
      }
    }
  }

  root.userData.builtCompoundDistrictIds = builtCompoundDistrictIds;
  root.userData.builtCompoundWalls = builtCompoundWalls;
  root.userData.builtCompoundGates = builtCompoundGates;
  root.userData.categories = categories;
  root.userData.stats = {
    name: 'UrbanDistrictsLayer',
    categoryCount: orderedGroups.filter(Boolean).length,
    categoryNames: orderedGroups.filter(Boolean).map((g) => g.name),
    totalDistricts:
      urbanData && Array.isArray(urbanData.districts) ? urbanData.districts.length : 0,
    standalonePitches:
      urbanData && Array.isArray(urbanData.standalonePitches)
        ? urbanData.standalonePitches.length
        : 0,
    triangles: totalTriangles,
    meshes: totalMeshes,
    instancedMeshes: totalInstancedMeshes,
    instanceCount: totalInstances,
    outlineLines: totalOutlineLines,
    nanVertices: totalNanVertices,
    buildTimeMs: Number((t1 - t0).toFixed(1)),
    categories: categoryStats,
  };

  return root;
}

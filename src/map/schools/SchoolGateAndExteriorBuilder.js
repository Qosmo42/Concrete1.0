import { finishBuild, finishBuildAsync } from '../BuildSteps.js';
import * as THREE from 'three';
import { measureAsset } from '../../player/ProceduralAssetUtils.js';
import {
  LIUZHOU_PUBLIC_SCHOOLS,
  FLAGSHIP_SCHOOL_IDS,
  isCraftedPublicSchool,
} from './LiuzhouSchoolsCatalog.js';
import { createGxustWenchangCampus } from './gxust/GxustWenchangCampus.js';
import { createLiutieYizhongCampus } from './liutie/LiutieYizhongCampus.js';
import { createLongchengCampus } from './longcheng/LongchengCampus.js';
import { createLiuzhou3zCampus } from './liuzhou3z/Liuzhou3zCampus.js';
import { createLiuzhou8zCampus } from './liuzhou8z/Liuzhou8zCampus.js';
import { createLzpuCampus } from './lzpu/LzpuCampus.js';
import { createSurveyedPublicSchoolCampus } from './SurveyedPublicSchoolBuilder.js';

/**
 * 《网上柳州》全市 29 所公办名校实景校园总装配调度器（SchoolGateAndExteriorBuilder.js）
 *
 * 严格遵循「市长城市规划与建筑总准则」（四界分明 / 路归路院归院 / 实拍优先 / 全校精雕 / 0 动态光）：
 * - 6 所 1:1 实拍精雕旗舰校园（`FLAGSHIP_CAMPUS_BUILDERS`）：
 *   广西科技大学文昌校区 (`gxust-wenchang`)、柳州铁一中学城站校区 (`liutie-yizhong`)、
 *   柳州市龙城中学本部 (`longcheng-ms`)、柳州市第三中学 (`liuzhou-3z`)、
 *   柳州市第八中学本部 (`liuzhou-8z`)、柳州职业技术大学社湾校区 (`lzpu-a`)；
 * - 其余 23 所实测公办中小学及职业院校：
 *   统一由 `createSurveyedPublicSchoolCampus` 基于 `urban-districts.json` 真实轮廓/操场 + `geometry.json` 实测楼栋 + `SchoolBuildingKit.js` 构建完整实景校园（0 平板灰盒子、0 悬浮校门、完整可玩教室与露天观景天台）；
 * - 全部 29 所校园内置距离裁剪（<= 700m 活跃可见），确保全城 50–60 FPS 与 0 动态光源。
 */

const FLAGSHIP_CAMPUS_BUILDERS = Object.freeze({
  'gxust-wenchang': createGxustWenchangCampus,
  'liutie-yizhong': createLiutieYizhongCampus,
  'longcheng-ms': createLongchengCampus,
  'liuzhou-3z': createLiuzhou3zCampus,
  'liuzhou-8z': createLiuzhou8zCampus,
  'lzpu-a': createLzpuCampus,
});

export function buildSchoolDistrictLookup(urbanData) {
  const byId = new Map();
  const byName = new Map();
  const schoolDistricts = [];
  const districts = (urbanData && Array.isArray(urbanData.districts) && urbanData.districts) || [];
  for (let i = 0; i < districts.length; i++) {
    const d = districts[i];
    if (!d) continue;
    if (d.id) byId.set(d.id, d);
    if (d.name) byName.set(d.name, d);
    if (d.cat === 'school') schoolDistricts.push(d);
  }
  return function findUrbanDistrict(school) {
    if (!school) return null;
    if (school.districtId && byId.has(school.districtId)) {
      const hit = byId.get(school.districtId);
      if (hit && (!hit.name || hit.name === school.name || hit.cat === 'school')) return hit;
    }
    if (school.name && byName.has(school.name)) return byName.get(school.name);
    if (school.center && Number.isFinite(school.center.x) && Number.isFinite(school.center.z)) {
      let best = null;
      let bestDist = 200;
      for (let i = 0; i < schoolDistricts.length; i++) {
        const d = schoolDistricts[i];
        const dist = Math.hypot((d.cx || 0) - school.center.x, (d.cz || 0) - school.center.z);
        if (dist < bestDist) {
          bestDist = dist;
          best = d;
        }
      }
      return best;
    }
    return null;
  };
}

export function createPublicSchoolsExterior(options) {
  return finishBuild(schoolExteriorSteps(options));
}

export function preparePublicSchoolsExterior(options, yieldIfNeeded) {
  return finishBuildAsync(schoolExteriorSteps(options), yieldIfNeeded);
}

function* schoolExteriorSteps({
  mapCtx = null,
  schools = LIUZHOU_PUBLIC_SCHOOLS,
  geometryData = null,
  urbanData = null,
} = {}) {
  const group = new THREE.Group();
  group.name = 'LiuzhouPublicSchoolsExteriorLayer';

  const schoolList = Array.isArray(schools) && schools.length > 0 ? schools : LIUZHOU_PUBLIC_SCHOOLS;
  const findUrbanDistrict = buildSchoolDistrictLookup(urbanData);
  // 同一栋楼可能被多所学校的区域筛选检查，缓存只在本次装配期间有效。
  const footprints = new WeakMap();
  const craftedInstances = [];
  const campusById = new Map();
  const campusMeta = [];

  for (let i = 0; i < schoolList.length; i++) {
    const s = schoolList[i];
    if (!s || !isCraftedPublicSchool(s.id)) continue;

    let inst = null;
    const flagshipBuilder = FLAGSHIP_CAMPUS_BUILDERS[s.id];
    if (typeof flagshipBuilder === 'function') {
      inst = flagshipBuilder({ mapCtx, school: s });
    } else {
      const urbanDistrict = findUrbanDistrict(s);
      inst = createSurveyedPublicSchoolCampus({
        mapCtx,
        school: s,
        geometryData,
        footprints,
        urbanDistrict,
      });
    }
    if (!inst) continue;

    craftedInstances.push(inst);
    campusById.set(inst.id, inst);
    if (s.districtId) campusById.set(s.districtId, inst);
    campusMeta.push({
      ...inst.meta,
      isFlagship: FLAGSHIP_SCHOOL_IDS.has(s.id),
    });
    group.add(inst.group);
    yield;
  }

  function triggerBroadcastPulse(schoolId, durationSec = 9.0) {
    const inst = campusById.get(schoolId);
    if (!inst || typeof inst.triggerBroadcastPulse !== 'function') return false;
    return inst.triggerBroadcastPulse(durationSec);
  }

  function update(dt = 0.016, nightFactor = 0, cameraPos = null, activeBroadcastSchoolId = null) {
    for (let i = 0; i < craftedInstances.length; i++) {
      const inst = craftedInstances[i];
      const isBroadcastActive = Boolean(
        activeBroadcastSchoolId &&
        (activeBroadcastSchoolId === inst.id || activeBroadcastSchoolId === inst.meta?.districtId)
      );
      inst.update(dt, nightFactor, cameraPos, isBroadcastActive);
    }
  }

  const assetMetrics = measureAsset(group);
  const stats = {
    campusCount: craftedInstances.length,
    flagshipCount: craftedInstances.filter((c) => FLAGSHIP_SCHOOL_IDS.has(c.id)).length,
    surveyedCount: craftedInstances.filter((c) => !FLAGSHIP_SCHOOL_IDS.has(c.id)).length,
    craftedIds: craftedInstances.map((c) => c.id),
    totalMeshes: assetMetrics.meshes,
    visibleMeshes: assetMetrics.visMeshes,
    totalTris: assetMetrics.tris,
    maxPartTris: assetMetrics.maxPartTris,
    lights: assetMetrics.lights,
    uniqueMats: assetMetrics.uniqueMats,
    uniqueGeos: assetMetrics.uniqueGeos,
    getActiveCounts: () => {
      let near = 0;
      for (const inst of craftedInstances) {
        if (inst.group.visible) near++;
      }
      return { near, mid: 0 };
    },
  };

  function dispose() {
    for (const inst of craftedInstances) {
      inst.dispose?.();
    }
  }

  return {
    group,
    campusMeta,
    update,
    triggerBroadcastPulse,
    stats,
    dispose,
  };
}

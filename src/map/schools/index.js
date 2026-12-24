import * as THREE from 'three';
import {
  LIUZHOU_PUBLIC_SCHOOLS,
  CRAFTED_SCHOOL_IDS,
  FLAGSHIP_SCHOOL_IDS,
  CRAFTED_PUBLIC_SCHOOL_NAMES,
  getPublicSchoolById,
  getPublicSchoolByName,
  isCraftedPublicSchool,
  isFlagshipPublicSchool,
} from './LiuzhouSchoolsCatalog.js';
import { buildSchoolDistrictLookup, createPublicSchoolsExterior } from './SchoolGateAndExteriorBuilder.js';
import { surveyedSchoolEntry } from './SurveyedPublicSchoolBuilder.js';
import { createSchoolPlayableInterior } from './SchoolPlayableInteriorBuilder.js';

/**
 * 《网上柳州》全市公办名校实景精雕总控系统（src/map/schools/index.js）
 *
 * 严格遵循「1:1 卫星正射 + 实景照片逐校精雕」架构：
 * - 地图收录 6 所旗舰校园与 23 所实测校园。模型按需加载前即可使用门前落脚点。
 * - 对已完成 1:1 实景精雕的校园自动接入：
 *   1) `WorldCollision.registerWalkableLayer(exterior.group, 'landmark')` + 天台专用可行走表面/女儿墙安全限位；
 *   2) `MeshObstacleGrid.addStaticLayer(exterior.group)` 真 3D 实体建筑与围栏碰撞（校门主车道 0 空气墙）；
 *   3) `IndoorZoneManager` 可进入 3D 多媒体教室 + 走廊 + 校园广播站（黑板粉笔涂鸦持久化、全校广播喊话、手动下课铃）+ 真实露天教学楼天台。
 */

const TIER_LABEL_MAP = Object.freeze({
  university: '公办本科/高校',
  vocational: '公办高职/技师',
  high_school: '公办示范高中',
  middle_school: '公办初中',
});

const TIER_BADGE_MAP = Object.freeze({
  university: '高校',
  vocational: '高职',
  high_school: '高中',
  middle_school: '中学',
});

// 六座定制校门使用各自的门前退距，方向与精度按对应校园构建器处理。
// 地图浏览器测试逐一与实际建成后的坐标核对。其他学校共用实测建筑避让算法。
const FRONT_DISTANCE = {
  'gxust-wenchang': 10.5, 'longcheng-ms': 11.2, 'liuzhou-3z': 12.2,
  'liutie-yizhong': 14.5, 'liuzhou-8z': 14.5, 'lzpu-a': 14.5,
};

function previewArrival(school, mapCtx, district, geometryData) {
  const dist = FRONT_DISTANCE[school.id];
  let x, z, yaw;
  if (dist) {
    const gate = school.mainGate;
    const sin = Math.sin(gate.rotY), cos = Math.cos(gate.rotY);
    // 铁一中向侧面移 1.6 米，避开雨棚。
    const shifted = school.id === 'liutie-yizhong';
    const gx = shifted ? +(gate.x + cos * 1.6).toFixed(2) : gate.x;
    const gz = shifted ? +(gate.z - sin * 1.6).toFixed(2) : gate.z;
    x = gx + sin * dist;
    z = gz + cos * dist;
    yaw = Math.atan2(gx - x, gz - z);
    // 这三所的模型保留原精度。其他定制校门将坐标取到厘米。
    if (school.id === 'gxust-wenchang' || school.id === 'longcheng-ms' || school.id === 'liuzhou-3z') {
      const y = mapCtx?.sampleHeight?.(x, z) ?? 0;
      return { teleportPos: { x, y, z }, teleportYaw: gate.rotY + Math.PI };
    }
  } else {
    const { tpX, tpZ, nx, nz } = surveyedSchoolEntry(school, district, geometryData);
    x = tpX;
    z = tpZ;
    yaw = Math.atan2(-nx, -nz);
  }
  const y = mapCtx?.sampleHeight?.(x, z) ?? 0;
  return { teleportPos: { x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2) }, teleportYaw: +yaw.toFixed(4) };
}

export function buildSchoolPreview(mapCtx, geometryData, urbanData) {
  const findDistrict = buildSchoolDistrictLookup(urbanData);
  return LIUZHOU_PUBLIC_SCHOOLS.map((s) => {
    const g = s.mainGate || s.center || { x: 0, z: 0, rotY: 0 };
    const gy = mapCtx?.sampleHeight?.(g.x, g.z) ?? 0;
    const arrival = previewArrival(s, mapCtx, findDistrict(s), geometryData);
    const sg = s.southGate || null;
    const wg = s.westGate || null;
    const pl = s.plazaAnchor || null;
    return {
      id: s.id,
      districtId: s.districtId,
      name: s.name,
      shortName: s.shortName,
      englishName: s.englishName,
      tier: s.tier,
      tierLabel: TIER_LABEL_MAP[s.tier] || '公办名校',
      tierBadge: FLAGSHIP_SCHOOL_IDS.has(s.id) ? '1:1实景' : '实景校园',
      district: s.district,
      crafted: Boolean(s.crafted),
      gateStyle: s.gateStyle,
      motto: s.motto,
      founded: s.founded,
      landmarkTag: s.landmarkTag,
      trivia: s.trivia,
      isFlagship: FLAGSHIP_SCHOOL_IDS.has(s.id),
      ...arrival,
      gatePos: { x: g.x, y: gy, z: g.z },
      gateYaw: Number.isFinite(g.rotY) ? g.rotY : 0,
      southGatePos: sg ? { x: sg.x, y: gy, z: sg.z } : null,
      southGateTeleportPos: sg ? arrival.teleportPos : null,
      westGatePos: wg ? { x: wg.x, y: gy, z: wg.z } : null,
      plazaPos: pl ? { x: pl.x, y: gy, z: pl.z } : null,
      doorPos: null,
      doorYaw: null,
      rooftopSpawnPos: null,
      rooftopSpawnYaw: null,
    };
  });
}

function resolveRecord(idOrName, byIdMap, list) {
  if (!idOrName) return null;
  if (typeof idOrName === 'object' && idOrName.id && byIdMap.has(idOrName.id)) {
    return byIdMap.get(idOrName.id);
  }
  const key = String(idOrName).trim();
  if (byIdMap.has(key)) return byIdMap.get(key);
  const byCatalog = getPublicSchoolById(key) || getPublicSchoolByName(key);
  if (byCatalog && byIdMap.has(byCatalog.id)) return byIdMap.get(byCatalog.id);
  const lower = key.toLowerCase();
  return (
    list.find(
      (c) =>
        c.id.toLowerCase() === lower ||
        (c.districtId && c.districtId.toLowerCase() === lower) ||
        c.name.toLowerCase().includes(lower) ||
        c.shortName.toLowerCase().includes(lower)
    ) || null
  );
}

export function createPublicSchoolsSystem({
  preparedExterior = null,
  mapCtx = null,
  geometryData = null,
  urbanData = null,
  materials = null,
  worldCollision = null,
  meshObstacles = null,
  indoorManager = null,
  player = null,
  hud = null,
  sound = null,
  progressStore = null,
} = {}) {
  const exterior = preparedExterior || createPublicSchoolsExterior({
    mapCtx,
    geometryData,
    urbanData,
    schools: LIUZHOU_PUBLIC_SCHOOLS,
  });
  const interior = createSchoolPlayableInterior();

  const group = new THREE.Group();
  group.name = 'PublicSchoolsSystem';
  group.add(exterior.group, interior.group);

  // 1) 全市 29 所实景公办学校列表（6 所 1:1 实景旗舰名校 + 23 所实测实景校园，全部支持教学楼入口/黑板/广播/天台）
  const craftedById = new Map();
  const craftedCampusList = exterior.campusMeta.map((meta) => {
    const catalog = getPublicSchoolById(meta.id) || {};
    const mg = catalog.mainGate || {
      x: meta.gatePos?.x || 0,
      z: meta.gatePos?.z || 0,
      nx: -1,
      nz: 0,
      rotY: meta.gateYaw || 0,
    };
    const nLen = Math.hypot(mg.nx || 0, mg.nz || 1) || 1;
    const nx = (mg.nx || 0) / nLen;
    const nz = (mg.nz || 1) / nLen;
    // 站在实景主校门外侧前坪正面仰望校门全貌与校名牌
    const standDist = meta.id === 'gxust-wenchang' ? 8.5 : meta.id === 'liutie-yizhong' ? 11.5 : 8.0;
    const tpX = meta.teleportPos?.x ?? mg.x + nx * standDist;
    const tpZ = meta.teleportPos?.z ?? mg.z + nz * standDist;
    const tpY =
      meta.teleportPos?.y ??
      (typeof mapCtx?.sampleTerrainHeight === 'function' ? mapCtx.sampleTerrainHeight(tpX, tpZ) : meta.gatePos?.y ?? 0);
    const teleportYaw = Number.isFinite(meta.teleportYaw) ? meta.teleportYaw : Math.atan2(-nx, -nz);

    const rb = meta.rooftopBounds;
    const cosR = rb ? Math.cos(rb.rotY || 0) : 1;
    const sinR = rb ? Math.sin(rb.rotY || 0) : 0;
    const isFlagship = isFlagshipPublicSchool(meta.id);

    const enriched = {
      ...meta,
      crafted: true,
      tierLabel: TIER_LABEL_MAP[meta.tier] || '公办名校',
      tierBadge: isFlagship ? '1:1实景' : '实景校园',
      isFlagship,
      teleportPos: { x: tpX, y: Number.isFinite(tpY) ? tpY : 0, z: tpZ },
      teleportYaw,
      _cosR: cosR,
      _sinR: sinR,
      _rooftopMaxR: rb ? Math.hypot(rb.halfW, rb.halfD) + 4.5 : 0,
    };
    craftedById.set(enriched.id, enriched);
    return enriched;
  });

  // 2) 学校地图检索目录。保留未加载学校的兼容处理。
  const allById = new Map();
  const allSchoolRecords = LIUZHOU_PUBLIC_SCHOOLS.map((sc) => {
    const crafted = craftedById.get(sc.id);
    if (crafted) {
      allById.set(sc.id, crafted);
      return crafted;
    }
    const mg = sc.mainGate || { x: sc.center.x, z: sc.center.z, nx: 0, nz: 1, rotY: 0 };
    const nLen = Math.hypot(mg.nx || 0, mg.nz || 1) || 1;
    const nx = (mg.nx || 0) / nLen;
    const nz = (mg.nz || 1) / nLen;
    const tpX = mg.x + nx * 3.8;
    const tpZ = mg.z + nz * 3.8;
    const tpY = typeof mapCtx?.sampleTerrainHeight === 'function' ? mapCtx.sampleTerrainHeight(tpX, tpZ) : 0;
    const rec = {
      id: sc.id,
      districtId: sc.districtId,
      name: sc.name,
      shortName: sc.shortName,
      englishName: sc.englishName,
      tier: sc.tier,
      tierLabel: TIER_LABEL_MAP[sc.tier] || '公办名校',
      tierBadge: TIER_BADGE_MAP[sc.tier] || '名校',
      district: sc.district,
      crafted: false,
      isFlagship: false,
      gateStyle: sc.gateStyle,
      motto: sc.motto,
      founded: sc.founded,
      landmarkTag: sc.landmarkTag,
      trivia: sc.trivia,
      gatePos: { x: mg.x, y: Number.isFinite(tpY) ? tpY : 0, z: mg.z },
      gateYaw: mg.rotY || 0,
      teleportPos: { x: tpX, y: Number.isFinite(tpY) ? tpY : 0, z: tpZ },
      teleportYaw: Math.atan2(-nx, -nz),
    };
    allById.set(sc.id, rec);
    return rec;
  });

  // -------------------------------------------------------------------------
  // 1. 物理碰撞与可行走表面注册（1:1 精雕校广场大台阶/宗元桥/天台 + 真 3D 建筑实体）
  // -------------------------------------------------------------------------
  if (worldCollision && typeof worldCollision.registerWalkableLayer === 'function') {
    // 自动索引所有带 userData.walkable = true 的精雕广场、图书馆花岗岩大台阶、宗元桥与天台地板
    worldCollision.registerWalkableLayer(exterior.group, 'landmark');
  }

  if (worldCollision && typeof worldCollision.registerCustomSurfaceProvider === 'function') {
    const sampleRooftopSurface = (x, z, refY) => {
      if (!Number.isFinite(refY)) return null;
      for (let i = 0; i < craftedCampusList.length; i++) {
        const c = craftedCampusList[i];
        const rb = c.rooftopBounds;
        if (!rb) continue;
        if (refY < rb.y - 3.4 || refY > rb.y + 4.5) continue;
        const dx = x - rb.cx;
        const dz = z - rb.cz;
        if (dx * dx + dz * dz > c._rooftopMaxR * c._rooftopMaxR) continue;

        const lx = dx * c._cosR - dz * c._sinR;
        const lz = dx * c._sinR + dz * c._cosR;
        if (Math.abs(lx) <= rb.halfW + 0.55 && Math.abs(lz) <= rb.halfD + 0.55) {
          return {
            y: rb.y,
            groundY: rb.y,
            surfaceType: 'school-rooftop',
            areaName: `${c.shortName} · 教学楼天台`,
          };
        }
      }
      return null;
    };
    worldCollision.registerCustomSurfaceProvider('public-school-rooftops', {
      sampleSurface: sampleRooftopSurface,
      sample: sampleRooftopSurface,

      resolveHorizontal(x, refY, z, radius = 0.32) {
        if (!Number.isFinite(refY)) return null;
        for (let i = 0; i < craftedCampusList.length; i++) {
          const c = craftedCampusList[i];
          const rb = c.rooftopBounds;
          if (!rb) continue;
          if (Math.abs(refY - rb.y) > 3.2) continue;
          const dx = x - rb.cx;
          const dz = z - rb.cz;
          if (dx * dx + dz * dz > c._rooftopMaxR * c._rooftopMaxR) continue;

          let lx = dx * c._cosR - dz * c._sinR;
          let lz = dx * c._sinR + dz * c._cosR;
          if (Math.abs(lx) > rb.halfW + 2.4 || Math.abs(lz) > rb.halfD + 2.4) continue;

          const r = Math.max(0.28, radius);
          const limX = Math.max(1.2, rb.halfW - r);
          const limZ = Math.max(1.2, rb.halfD - r);
          let blocked = false;

          if (lx < -limX) {
            lx = -limX;
            blocked = true;
          } else if (lx > limX) {
            lx = limX;
            blocked = true;
          }
          if (lz < -limZ) {
            lz = -limZ;
            blocked = true;
          } else if (lz > limZ) {
            lz = limZ;
            blocked = true;
          }

          if (!blocked) return null;
          return {
            x: rb.cx + lx * c._cosR + lz * c._sinR,
            z: rb.cz - lx * c._sinR + lz * c._cosR,
            blocked: true,
            hitGuardrail: true,
          };
        }
        return null;
      },
    });
  }

  // 注册所有 1:1 精雕校建筑墙体、校门门柱、体育馆、围栏与天台女儿墙到 3D 网格障碍
  if (meshObstacles && typeof meshObstacles.addStaticLayer === 'function') {
    meshObstacles.addStaticLayer(exterior.group);
  }

  // -------------------------------------------------------------------------
  // 2. 运行态、广播、下课铃、黑板与共享室内空间状态机（仅对已精雕校园开放）
  // -------------------------------------------------------------------------
  let activeSchoolMeta = craftedCampusList[0] || null;
  let activeBroadcastSchoolId = null;
  let activeBroadcastTimer = 0;
  let lastBroadcastText = '';
  let lastBroadcastSchoolName = '';

  const ROOFTOP_RETURN_SPAWN_POS = [
    interior.bounds.minX + (2406.55 - interior.bounds.minX),
    interior.floorY,
    -3202.15,
  ];
  const ROOFTOP_RETURN_SPAWN_YAW = 0;

  function getSavedChalk(schoolId) {
    const saved = progressStore?.getSchoolChalk?.(schoolId);
    if (saved && typeof saved.text === 'string' && saved.text.trim()) {
      return { text: saved.text, color: saved.color || '#f5f6ee' };
    }
    const mem = interior.getBlackboardState?.(schoolId);
    if (mem && typeof mem.text === 'string' && mem.text.trim()) {
      return { text: mem.text, color: mem.color || '#f5f6ee' };
    }
    return { text: '', color: '#f5f6ee' };
  }

  function setBlackboard(idOrName, text, color = '#f5f6ee') {
    const campus = resolveRecord(idOrName, craftedById, craftedCampusList) || activeSchoolMeta;
    if (!campus) return { ok: false };
    const cleanText = String(text ?? '').trim().slice(0, 120);
    const cleanColor = color || '#f5f6ee';
    interior.setBlackboardContent(campus.id, { text: cleanText, color: cleanColor });
    progressStore?.setSchoolChalk?.(campus.id, { text: cleanText, color: cleanColor });
    return { ok: true, schoolId: campus.id, text: cleanText, color: cleanColor };
  }

  function triggerBroadcast(idOrName, message) {
    const campus = resolveRecord(idOrName, craftedById, craftedCampusList) || activeSchoolMeta;
    const msg = String(message ?? '').trim().slice(0, 90);
    if (!campus || !msg) return { ok: false };
    sound?.playCampusPaChime?.();
    exterior.triggerBroadcastPulse(campus.id, 9.0);
    interior.triggerBroadcastVisual(6.8);
    activeBroadcastSchoolId = campus.id;
    activeBroadcastTimer = 9.0;
    lastBroadcastText = msg;
    lastBroadcastSchoolName = campus.name;
    hud?.showCampusBroadcast?.({
      schoolName: campus.name,
      message: msg,
      durationMs: 6800,
    });
    return { ok: true, schoolId: campus.id, schoolName: campus.name, message: msg };
  }

  function ringBell(idOrName) {
    const campus = resolveRecord(idOrName, craftedById, craftedCampusList) || activeSchoolMeta;
    if (!campus) return { ok: false };
    sound?.playSchoolBell?.();
    exterior.triggerBroadcastPulse(campus.id, 4.8);
    interior.triggerBroadcastVisual(3.6);
    activeBroadcastSchoolId = campus.id;
    activeBroadcastTimer = Math.max(activeBroadcastTimer, 4.8);
    hud?.showCampusBroadcast?.({
      schoolName: campus.name,
      message: '叮铃铃——全校下课铃声已拉响，课间休息时间到！',
      durationMs: 4200,
    });
    hud?.toast?.(`叮铃铃——「${campus.shortName}」全校下课铃已拉响！`, 2800);
    return { ok: true, schoolId: campus.id, schoolName: campus.name };
  }

  function openBlackboardModalFor(campus) {
    const target = campus || activeSchoolMeta;
    if (!target || typeof hud?.openSchoolModal !== 'function') return false;
    const saved = getSavedChalk(target.id);
    hud.openSchoolModal({
      mode: 'blackboard',
      school: target,
      currentText: saved.text,
      currentColor: saved.color,
      onSubmit: ({ text, color }) => {
        setBlackboard(target.id, text, color);
        hud?.toast?.(`已在「${target.shortName}」教室黑板写下粉笔留言！`, 2600);
      },
      onClear: () => {
        setBlackboard(target.id, '', '#f5f6ee');
        hud?.toast?.(`已擦净黑板，恢复「${target.shortName}」校训寄语`, 2400);
      },
    });
    return true;
  }

  function openBroadcastModalFor(campus) {
    const target = campus || activeSchoolMeta;
    if (!target || typeof hud?.openSchoolModal !== 'function') return false;
    hud.openSchoolModal({
      mode: 'broadcast',
      school: target,
      onSubmit: ({ text }) => {
        triggerBroadcast(target.id, text);
      },
      onRingBell: () => {
        ringBell(target.id);
      },
    });
    return true;
  }

  function goToRooftop(idOrName, { silent = false } = {}) {
    const campus = resolveRecord(idOrName, craftedById, craftedCampusList) || activeSchoolMeta;
    if (!campus || !campus.rooftopSpawnPos) return false;
    activeSchoolMeta = campus;
    const rp = campus.rooftopSpawnPos;
    const rYaw = Number.isFinite(campus.rooftopSpawnYaw) ? campus.rooftopSpawnYaw : 0;

    if (player && player.mode !== 'foot') {
      player.dismount?.({ silent: true });
    }
    exterior.update(0.016, 0, rp, activeBroadcastSchoolId);

    if (indoorManager?.isIndoors?.()) {
      indoorManager.exitZone({
        spawnPos: rp,
        spawnYaw: rYaw,
      });
    }
    player?.teleport?.(rp.x, rp.z, rp.y + 0.04, {
      exact: true,
      silent: true,
      yaw: rYaw,
      pitch: 0.02,
    });
    if (!silent) {
      sound?.playUiClick?.();
      const roofViewDesc =
        campus.id === 'gxust-wenchang'
          ? '40m 观景天台，俯瞰宗元广场与柳州万象城！'
          : campus.id === 'liutie-yizhong'
            ? '教学楼露天观景天台，俯瞰 400m 田径场、50年代红砖平房与城站街景！'
            : '教学楼露天观景天台，远眺柳州城景！';
      hud?.toast?.(`推开天台铁门 · 登上「${campus.shortName}」${roofViewDesc}`, 3400);
    }
    return true;
  }

  function exitToCampus({ silent = false } = {}) {
    const campus = activeSchoolMeta;
    if (!campus || !campus.doorPos) return false;
    const dp = campus.doorPos;
    const dYaw = Number.isFinite(campus.doorYaw) ? campus.doorYaw : 0;
    exterior.update(0.016, 0, dp, activeBroadcastSchoolId);
    if (indoorManager?.isIndoors?.()) {
      indoorManager.exitZone({
        spawnPos: dp,
        spawnYaw: dYaw,
      });
    } else {
      player?.teleport?.(dp.x, dp.z, null, { silent: true, yaw: dYaw });
    }
    if (!silent) {
      sound?.playUiClick?.();
      hud?.toast?.(`走出「${campus.shortName}」教学楼，回到校园广场`, 2400);
    }
    return true;
  }

  function buildZoneHandlers(campus) {
    return {
      onEnter: () => interior.setVisible(true),
      onExit: () => interior.setVisible(false),
      blackboard: () => openBlackboardModalFor(campus),
      'pa-mic': () => openBroadcastModalFor(campus),
      'bell-switch': () => ringBell(campus.id),
      'to-rooftop': () => goToRooftop(campus.id),
      'to-campus': () => exitToCampus(),
    };
  }

  if (indoorManager && activeSchoolMeta) {
    indoorManager.registerZone(interior.getIndoorZoneConfig(activeSchoolMeta, buildZoneHandlers(activeSchoolMeta)));
  }

  function enterSchool(idOrName, { fromRooftop = false, silent = false } = {}) {
    const campus = resolveRecord(idOrName, craftedById, craftedCampusList);
    if (!campus || !indoorManager) return false;
    if (player && player.mode !== 'foot') {
      player.dismount?.({ silent: true });
    }
    activeSchoolMeta = campus;
    const saved = getSavedChalk(campus.id);
    interior.setActiveSchool(campus, saved.text ? saved : null);
    indoorManager.registerZone(interior.getIndoorZoneConfig(campus, buildZoneHandlers(campus)));

    const spawnPos = fromRooftop ? ROOFTOP_RETURN_SPAWN_POS : interior.spawnPos;
    const spawnYaw = fromRooftop ? ROOFTOP_RETURN_SPAWN_YAW : interior.spawnYaw;
    const entered = indoorManager.enterZone('school-interior', { spawnPos, spawnYaw });
    if (!entered) return false;

    const visitRes = progressStore?.visitSchool?.(campus.id, 20);
    if (!silent) {
      if (visitRes?.ok && !visitRes.alreadyVisited) {
        sound?.playCoinChime?.();
        hud?.toast?.(
          `首次打卡 1:1 实景名校「${campus.name}」· 奖励 ¥${visitRes.reward}！`,
          3800
        );
      } else {
        hud?.toast?.(
          fromRooftop
            ? `已从天台返回「${campus.shortName}」教学楼 · 多媒体教室与广播站`
            : `欢迎走进「${campus.name}」· 可写黑板、全校广播、拉下课铃或登天台`,
          3200
        );
      }
    }
    return true;
  }

  function teleportToSchool(idOrName, { silent = false } = {}) {
    const target = resolveRecord(idOrName, allById, allSchoolRecords);
    if (!target) return false;
    const tp = target.teleportPos;
    if (indoorManager?.isIndoors?.()) {
      indoorManager.exitZone({
        spawnPos: { x: tp.x, z: tp.z },
        spawnYaw: target.teleportYaw,
      });
    }
    exterior.update(0.016, 0, tp, activeBroadcastSchoolId);
    player?.teleport?.(tp.x, tp.z, null, { yaw: target.teleportYaw, silent: true });
    if (!silent) {
      sound?.playTeleport?.();
      hud?.toast?.(
        target.isFlagship
          ? `已传送至 ${target.name} 1:1 实景主校门`
          : `已传送至 ${target.name} 实景校园正门`,
        2600
      );
    }
    return true;
  }

  // -------------------------------------------------------------------------
  // 3. 室外 F 键靠近交互检测（仅针对已 1:1 实景精雕的校园教学楼正门与真实天台铁门）
  // -------------------------------------------------------------------------
  function findNearbyOutdoorAction(playerPos) {
    if (!playerPos || indoorManager?.isIndoors?.()) return null;
    if (player && player.mode !== 'foot') return null;

    const px = Number(playerPos.x) || 0;
    const py = Number(playerPos.y) || 0;
    const pz = Number(playerPos.z) || 0;

    let best = null;
    let bestDist = Infinity;

    for (let i = 0; i < craftedCampusList.length; i++) {
      const c = craftedCampusList[i];
      const dp = c.doorPos;
      if (dp && Math.abs(py - dp.y) <= 3.2) {
        const d = Math.hypot(px - dp.x, pz - dp.z);
        if (d <= 3.8 && d < bestDist) {
          bestDist = d;
          best = {
            type: 'enter-school',
            key: 'F',
            label: `进入「${c.shortName}」教学楼（多媒体教室 · 广播站 · 天台）`,
            campus: c,
            distance: d,
          };
        }
      }
      const rp = c.rooftopExitPos;
      if (rp && Math.abs(py - rp.y) <= 3.2) {
        const d = Math.hypot(px - rp.x, pz - rp.z);
        if (d <= 3.4 && d < bestDist) {
          bestDist = d;
          best = {
            type: 'rooftop-return',
            key: 'F',
            label: `推开天台铁门 · 返回「${c.shortName}」教学楼内`,
            campus: c,
            distance: d,
          };
        }
      }
    }
    return best;
  }

  function getInteractPrompt(playerPos) {
    const act = findNearbyOutdoorAction(playerPos);
    if (!act) return null;
    return {
      key: act.key,
      label: act.label,
      type: act.type,
      schoolId: act.campus.id,
    };
  }

  function triggerInteract(playerPos) {
    const act = findNearbyOutdoorAction(playerPos);
    if (!act) return false;
    sound?.playUiClick?.();
    if (act.type === 'enter-school') {
      return enterSchool(act.campus.id, { fromRooftop: false });
    }
    if (act.type === 'rooftop-return') {
      return enterSchool(act.campus.id, { fromRooftop: true });
    }
    return false;
  }

  // -------------------------------------------------------------------------
  // 4. 每帧更新与外部只读/调试接口
  // -------------------------------------------------------------------------
  function update(dt, nightFactor = 0, cameraPos = null) {
    const step = Math.min(0.1, Math.max(0, Number(dt) || 0));
    if (activeBroadcastTimer > 0) {
      activeBroadcastTimer = Math.max(0, activeBroadcastTimer - step);
      if (activeBroadcastTimer <= 0) {
        activeBroadcastSchoolId = null;
      }
    }
    const cam = cameraPos || player?.position || null;
    exterior.update(step, nightFactor, cam, activeBroadcastSchoolId);
    interior.update(step, nightFactor);
  }

  function getSchools() {
    const visitedSet = new Set(progressStore?.getVisitedSchools?.() || []);
    return allSchoolRecords.map((c) => ({
      id: c.id,
      districtId: c.districtId,
      name: c.name,
      shortName: c.shortName,
      englishName: c.englishName,
      tier: c.tier,
      tierLabel: c.tierLabel,
      tierBadge: c.tierBadge,
      district: c.district,
      crafted: Boolean(c.crafted),
      gateStyle: c.gateStyle,
      motto: c.motto,
      founded: c.founded,
      landmarkTag: c.landmarkTag,
      trivia: c.trivia,
      isFlagship: Boolean(c.isFlagship),
      visited: visitedSet.has(c.id),
      gatePos: c.gatePos,
      gateYaw: c.gateYaw,
      southGatePos: c.southGatePos || null,
      southGateTeleportPos: c.southGateTeleportPos || null,
      westGatePos: c.westGatePos || null,
      plazaPos: c.plazaPos || null,
      doorPos: c.doorPos || null,
      doorYaw: c.doorYaw ?? null,
      rooftopSpawnPos: c.rooftopSpawnPos || null,
      rooftopSpawnYaw: c.rooftopSpawnYaw ?? null,
      rooftopExitPos: c.rooftopExitPos || null,
      rooftopBounds: c.rooftopBounds || null,
      teleportPos: c.teleportPos,
      teleportYaw: c.teleportYaw,
    }));
  }

  function getState() {
    const inSchoolInterior = Boolean(
      indoorManager?.isIndoors?.() && indoorManager?.getCurrentZone?.()?.id === 'school-interior'
    );
    const p = player?.position || null;
    let onRooftopSchoolId = null;
    if (!inSchoolInterior && p) {
      for (let i = 0; i < craftedCampusList.length; i++) {
        const c = craftedCampusList[i];
        const rb = c.rooftopBounds;
        if (!rb || Math.abs(p.y - rb.y) > 2.8) continue;
        const dx = p.x - rb.cx;
        const dz = p.z - rb.cz;
        const lx = dx * c._cosR - dz * c._sinR;
        const lz = dx * c._sinR + dz * c._cosR;
        if (Math.abs(lx) <= rb.halfW + 0.8 && Math.abs(lz) <= rb.halfD + 0.8) {
          onRooftopSchoolId = c.id;
          break;
        }
      }
    }
    return {
      totalSchools: allSchoolRecords.length,
      craftedCount: craftedCampusList.length,
      craftedIds: craftedCampusList.map((c) => c.id),
      visitedCount: (progressStore?.getVisitedSchools?.() || []).length,
      inSchoolInterior,
      activeSchoolId: activeSchoolMeta?.id || null,
      activeSchoolName: activeSchoolMeta?.name || null,
      activeSchoolShortName: activeSchoolMeta?.shortName || null,
      activeSchoolDistrict: activeSchoolMeta?.district || null,
      activeSchoolDoorPos: activeSchoolMeta?.doorPos || activeSchoolMeta?.gatePos || null,
      onRooftopSchoolId,
      onRooftopSchoolName: onRooftopSchoolId ? craftedById.get(onRooftopSchoolId)?.name || null : null,
      onRooftopSchoolDistrict: onRooftopSchoolId ? craftedById.get(onRooftopSchoolId)?.district || null : null,
      activeBroadcastSchoolId,
      activeBroadcastTimer: Number(activeBroadcastTimer.toFixed(2)),
      lastBroadcastSchoolName,
      lastBroadcastText,
    };
  }

  function getStats() {
    return {
      schoolCount: allSchoolRecords.length,
      craftedCount: craftedCampusList.length,
      craftedIds: Array.from(CRAFTED_SCHOOL_IDS),
      flagshipIds: Array.from(FLAGSHIP_SCHOOL_IDS),
      craftedSchoolNamesCount: CRAFTED_PUBLIC_SCHOOL_NAMES.size,
      exterior: exterior.stats,
      interior: interior.stats,
      visitedCount: (progressStore?.getVisitedSchools?.() || []).length,
    };
  }

  function dispose() {
    worldCollision?.unregisterCustomSurfaceProvider?.('public-school-rooftops');
    exterior.dispose?.();
    interior.dispose?.();
    if (group.parent) group.parent.remove(group);
  }

  return {
    group,
    exterior,
    interior,
    update,
    dispose,
    getInteractPrompt,
    triggerInteract,
    getSchools,
    getCraftedSchools: () => getSchools().filter((s) => s.crafted),
    getSchool: (idOrName) => resolveRecord(idOrName, allById, allSchoolRecords),
    isCrafted: (idOrName) => isCraftedPublicSchool(idOrName),
    getState,
    getStats,
    teleportToSchool,
    enterSchool,
    goToRooftop,
    exitToCampus,
    setBlackboard,
    broadcast: triggerBroadcast,
    ringBell,
    openBlackboardModal: (idOrName) =>
      openBlackboardModalFor(resolveRecord(idOrName, craftedById, craftedCampusList) || activeSchoolMeta),
    openBroadcastModal: (idOrName) =>
      openBroadcastModalFor(resolveRecord(idOrName, craftedById, craftedCampusList) || activeSchoolMeta),
  };
}

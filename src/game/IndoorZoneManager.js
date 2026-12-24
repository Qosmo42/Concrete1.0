/**
 * 全局通用室内空间管理器（IndoorZoneManager.js）
 *
 * 零改动同时支撑：
 * - Stage 0：玩家滨江公寓（柳江湾景公寓 1802 室）
 * - Stage 3+：任意 O2O 门店（螺蛳粉店、奶茶店、社区便利店、车行等）
 *
 * 职责：
 * - 注册室内空间（AABB 边界、地板标高、进入/退出钩子、室内交互点）与室外入口传送门；
 * - 统一调度第一人称室内锁定（`player.setIndoorLock`）、声音室内低通闷音（`sound.setIndoorMuffle`）、
 *   以及室外视角与状态的保存/恢复；
 * - 提供就近交互提示检索（`getNearbyPrompt`）与一键触发（`triggerNearby`，供 `F` 键绑定）。
 */

function toVec3(p) {
  if (!p) return null;
  if (Array.isArray(p)) {
    return {
      x: Number(p[0]) || 0,
      y: Number(p[1]) || 0,
      z: Number(p[2]) || 0,
      hasY: p.length >= 3 && Number.isFinite(p[1]),
    };
  }
  if (typeof p === 'object') {
    return {
      x: Number(p.x) || 0,
      y: Number(p.y) || 0,
      z: Number(p.z) || 0,
      hasY: Number.isFinite(p.y),
    };
  }
  return null;
}

function measureDistance(a, b, maxDy = 3.2, fullVertical = false) {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  const dy = a.hasY && b.hasY ? a.y - b.y : 0;
  // 垂直高度差超过阈值时视为不同楼层（室外门洞 3.2m；复式室内同层 1.85m 防止 1F/2F 交互穿透楼板）
  if (Math.abs(dy) > maxDy) return Infinity;
  return Math.hypot(dx, dz, fullVertical ? dy : dy * 0.5);
}

function readPlayerSnapshot(player) {
  if (!player) return null;
  const snap = { pos: null, yaw: null };
  if (typeof player.getPosition === 'function') {
    const p = toVec3(player.getPosition());
    if (p) snap.pos = [p.x, p.y, p.z];
  } else if (player.position) {
    const p = toVec3(player.position);
    if (p) snap.pos = [p.x, p.y, p.z];
  } else if (player.avatar?.group?.position) {
    const p = toVec3(player.avatar.group.position);
    if (p) snap.pos = [p.x, p.y, p.z];
  }
  if (typeof player.getYaw === 'function') {
    const y = player.getYaw();
    if (Number.isFinite(y)) snap.yaw = y;
  }
  return snap;
}

function movePlayerTo(player, spawnPos, spawnYaw, spawnPitch = null) {
  if (!player) return;
  const p = toVec3(spawnPos);
  if (p) {
    if (typeof player.teleport === 'function') {
      player.teleport(p.x, p.z, p.hasY ? p.y : null, {
        silent: true,
        fromIndoorManager: true,
        yaw: Number.isFinite(spawnYaw) ? spawnYaw : undefined,
        pitch: Number.isFinite(spawnPitch) ? spawnPitch : undefined,
      });
    } else if (typeof player.setPosition === 'function') {
      player.setPosition(p.x, p.y, p.z);
    }
  }
  if (Number.isFinite(spawnYaw)) {
    if (typeof player.setYaw === 'function') {
      player.setYaw(spawnYaw);
    } else if (typeof player.setFacing === 'function') {
      player.setFacing(spawnYaw);
    }
  }
}

export function createIndoorZoneManager({ player = null, sound = null, hud = null } = {}) {
  const zones = new Map();
  const outdoorPortals = new Map();
  let outdoorPortalList = [];
  const listeners = new Set();

  let currentZoneId = null;
  let savedOutdoorState = null;

  function emitZoneChange(payload) {
    for (const fn of listeners) {
      try {
        fn(payload);
      } catch (err) {
        console.error('[IndoorZoneManager] onZoneChange listener error:', err);
      }
    }
  }

  function registerZone(zoneDef) {
    if (!zoneDef || !zoneDef.id) {
      throw new Error('[IndoorZoneManager] registerZone requires a valid zone.id');
    }
    const forceFirstPerson = zoneDef.forceFirstPerson !== false;
    const muffleAudio = zoneDef.muffleAudio ?? forceFirstPerson;
    const showIndoorBadge = zoneDef.showIndoorBadge ?? forceFirstPerson;
    const defaultView =
      zoneDef.defaultView === 'third' || zoneDef.defaultView === 'first'
        ? zoneDef.defaultView
        : forceFirstPerson
          ? 'first'
          : 'third';
    const normalized = {
      id: String(zoneDef.id),
      name: zoneDef.name || String(zoneDef.id),
      bounds: zoneDef.bounds || null,
      floorY: Number.isFinite(zoneDef.floorY) ? zoneDef.floorY : (zoneDef.bounds?.minY ?? 0),
      fov: Number.isFinite(zoneDef.fov) ? zoneDef.fov : 70,
      maxWalkSpeed: Number.isFinite(zoneDef.maxWalkSpeed) ? zoneDef.maxWalkSpeed : 2.35,
      forceFirstPerson,
      muffleAudio: Boolean(muffleAudio),
      showIndoorBadge: Boolean(showIndoorBadge),
      defaultView,
      exitSpawnPos: zoneDef.exitSpawnPos || null,
      exitSpawnYaw: Number.isFinite(zoneDef.exitSpawnYaw) ? zoneDef.exitSpawnYaw : null,
      onEnter: typeof zoneDef.onEnter === 'function' ? zoneDef.onEnter : null,
      onExit: typeof zoneDef.onExit === 'function' ? zoneDef.onExit : null,
      interactions: Array.isArray(zoneDef.interactions)
        ? zoneDef.interactions.map((item) => ({
            id: String(item.id),
            label: item.label || String(item.id),
            key: item.key || 'F',
            pos: item.pos,
            facingTarget: toVec3(item.facingTarget),
            radius: Number.isFinite(item.radius) ? item.radius : 2.2,
            onTrigger: typeof item.onTrigger === 'function' ? item.onTrigger : null,
          }))
        : [],
    };
    zones.set(normalized.id, normalized);
    return normalized;
  }

  function registerOutdoorPortal(portalDef) {
    if (!portalDef || !portalDef.id) {
      throw new Error('[IndoorZoneManager] registerOutdoorPortal requires a valid portal.id');
    }
    const normalized = {
      id: String(portalDef.id),
      label: portalDef.label || String(portalDef.id),
      key: portalDef.key || 'F',
      pos: portalDef.pos,
      radius: Number.isFinite(portalDef.radius) ? portalDef.radius : 2.8,
      onTrigger: typeof portalDef.onTrigger === 'function' ? portalDef.onTrigger : null,
    };
    outdoorPortals.set(normalized.id, normalized);
    outdoorPortalList = Array.from(outdoorPortals.values());
    return normalized;
  }

  function enterZone(id, { spawnPos = null, spawnYaw = null } = {}) {
    const zone = zones.get(String(id));
    if (!zone) {
      console.warn(`[IndoorZoneManager] Unknown zone id: ${id}`);
      return false;
    }

    const prevZone = currentZoneId ? zones.get(currentZoneId) || null : null;
    if (!prevZone) {
      savedOutdoorState = readPlayerSnapshot(player);
    } else if (prevZone.id !== zone.id) {
      prevZone.onExit?.({ zone: prevZone, nextZone: zone });
    }

    currentZoneId = zone.id;

    // 先触发 onEnter（确保室内网格先 visible = true，再传送与加锁）
    zone.onEnter?.({ zone, spawnPos, spawnYaw, prevZone });

    player?.setIndoorLock?.(true, {
      fov: zone.fov,
      maxWalkSpeed: zone.maxWalkSpeed,
      bounds: zone.bounds,
      floorY: zone.floorY,
      forceFirstPerson: zone.forceFirstPerson,
      defaultView: zone.defaultView,
      zoneId: zone.id,
      zoneName: zone.name,
    });

    if (spawnPos || Number.isFinite(spawnYaw)) {
      movePlayerTo(player, spawnPos, spawnYaw);
    }

    sound?.setIndoorMuffle?.(Boolean(zone.muffleAudio));
    hud?.setIndoorZone?.(zone.showIndoorBadge ? zone : null);

    emitZoneChange({
      indoors: true,
      forceFirstPerson: zone.forceFirstPerson,
      showIndoorBadge: zone.showIndoorBadge,
      zone,
      prevZone,
    });

    return true;
  }

  function exitZone({ spawnPos = null, spawnYaw = null, spawnPitch = null, skipTeleport = false, silent = false } = {}) {
    if (!currentZoneId) return false;
    const prevZone = zones.get(currentZoneId) || null;
    currentZoneId = null;

    player?.setIndoorLock?.(false);

    const savedP = toVec3(savedOutdoorState?.pos);
    const b = prevZone?.bounds;
    const savedInsideZone = Boolean(
      savedP &&
      b &&
      (!Number.isFinite(b.minX) || (savedP.x >= b.minX - 0.5 && savedP.x <= b.maxX + 0.5)) &&
      (!Number.isFinite(b.minZ) || (savedP.z >= b.minZ - 0.5 && savedP.z <= b.maxZ + 0.5)) &&
      (!Number.isFinite(b.minY) || !savedP.hasY || (savedP.y >= b.minY - 1.2 && (!Number.isFinite(b.maxY) || savedP.y <= b.maxY + 1.5)))
    );
    const validSavedPos = savedP && !savedInsideZone ? savedOutdoorState.pos : null;
    const targetPos = skipTeleport ? null : (spawnPos || validSavedPos || prevZone?.exitSpawnPos || savedOutdoorState?.pos || null);
    const targetYaw = skipTeleport
      ? null
      : Number.isFinite(spawnYaw)
        ? spawnYaw
        : validSavedPos && Number.isFinite(savedOutdoorState?.yaw)
          ? savedOutdoorState.yaw
          : Number.isFinite(prevZone?.exitSpawnYaw)
            ? prevZone.exitSpawnYaw
            : savedOutdoorState?.yaw;
    if (!skipTeleport && (targetPos || Number.isFinite(targetYaw))) {
      movePlayerTo(player, targetPos, targetYaw, spawnPitch);
    }

    sound?.setIndoorMuffle?.(false);
    hud?.setIndoorZone?.(null);

    prevZone?.onExit?.({
      zone: prevZone,
      spawnPos: targetPos,
      spawnYaw: targetYaw,
      skipTeleport: Boolean(skipTeleport),
      silent: Boolean(silent),
    });
    savedOutdoorState = null;

    emitZoneChange({
      indoors: false,
      forceFirstPerson: false,
      showIndoorBadge: false,
      zone: null,
      prevZone,
      skipTeleport: Boolean(skipTeleport),
    });

    return true;
  }

  function getNearbyPrompt(playerPos) {
    const p = toVec3(playerPos);
    if (!p) return null;

    const inIndoorZone = currentZoneId !== null;
    const candidates = inIndoorZone
      ? (zones.get(currentZoneId)?.interactions || [])
      : outdoorPortalList;
    const maxDy = inIndoorZone ? 1.85 : 3.2;

    let best = null;
    let bestDist = Infinity;
    let bestInFocus = false;

    for (let i = 0; i < candidates.length; i++) {
      const item = candidates[i];
      const target = toVec3(item.pos);
      if (!target) continue;
      const dist = measureDistance(p, target, maxDy, inIndoorZone);
      if (dist > item.radius) continue;
      let inFocus = false;
      if (item.facingTarget && Number.isFinite(player?.lookYaw)) {
        const dx = item.facingTarget.x - p.x;
        const dz = item.facingTarget.z - p.z;
        const forward = Math.sin(player.lookYaw) * dx + Math.cos(player.lookYaw) * dz;
        const length = Math.hypot(dx, dz);
        if (forward < 0.45 * length) continue;
        // 玄关的相框和书桌可同时够到，先取视线中心约 20° 内的物件，同档再按距离。
        inFocus = length > 0 && forward >= 0.94 * length;
      }
      if (bestInFocus && !inFocus) continue;
      if (bestInFocus === inFocus && dist >= bestDist) continue;
      bestInFocus = inFocus;
      bestDist = dist;
      best = item;
    }

    if (!best) return null;
    return {
      id: best.id,
      label: best.label,
      key: best.key || 'F',
      onTrigger: best.onTrigger,
      distance: bestDist,
      inFocus: bestInFocus,
    };
  }

  function triggerNearby(playerPos) {
    const prompt = getNearbyPrompt(playerPos);
    if (!prompt || typeof prompt.onTrigger !== 'function') return false;
    prompt.onTrigger(prompt);
    return true;
  }

  function isIndoors() {
    return currentZoneId !== null;
  }

  function getCurrentZone() {
    return currentZoneId ? (zones.get(currentZoneId) || null) : null;
  }

  function onZoneChange(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }

  function updateZoneBounds(id, nextBounds) {
    const zone = zones.get(String(id));
    if (!zone || !nextBounds || typeof nextBounds !== 'object') return false;
    zone.bounds = nextBounds;
    if (Number.isFinite(nextBounds.minY)) zone.floorY = nextBounds.minY;
    if (currentZoneId === zone.id) {
      player?.setIndoorLock?.(true, {
        fov: zone.fov,
        maxWalkSpeed: zone.maxWalkSpeed,
        bounds: zone.bounds,
        floorY: zone.floorY,
        forceFirstPerson: zone.forceFirstPerson,
        defaultView: zone.defaultView,
        zoneId: zone.id,
        zoneName: zone.name,
      });
    }
    return true;
  }

  function isFirstPersonLocked() {
    if (!currentZoneId) return false;
    const z = zones.get(currentZoneId);
    return Boolean(z && z.forceFirstPerson !== false);
  }

  function listZones() {
    const out = [];
    for (const z of zones.values()) {
      out.push({
        id: z.id,
        name: z.name,
        floorY: z.floorY,
        bounds: z.bounds,
        exitSpawnPos: z.exitSpawnPos,
        exitSpawnYaw: z.exitSpawnYaw,
        forceFirstPerson: z.forceFirstPerson,
        obstacleCount: Array.isArray(z.bounds?.obstacles) ? z.bounds.obstacles.length : 0,
      });
    }
    return out;
  }

  function getOutdoorPortals() {
    return outdoorPortalList.map((p) => ({
      id: p.id,
      label: p.label,
      pos: p.pos,
      radius: p.radius,
    }));
  }

  return {
    registerZone,
    updateZoneBounds,
    enterZone,
    exitZone,
    registerOutdoorPortal,
    getNearbyPrompt,
    triggerNearby,
    isIndoors,
    isInside: isIndoors,
    isFirstPersonLocked,
    getCurrentZone,
    listZones,
    getOutdoorPortals,
    onZoneChange,
  };
}

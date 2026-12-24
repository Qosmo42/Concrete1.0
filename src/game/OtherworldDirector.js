import * as THREE from 'three';

/**
 * 网上柳州（LIUZHOU ONLINE）· 午夜里世界总导演（OtherworldDirector）
 *
 * - 统一调度极光苍穹、120m 星海发光灵体巨鲸、高空星轨幽灵列车、600 盏孔明灯与萤火星尘、风情港双反重力水柱
 * - 支持每小时整点 :00..:08 自动降临 + 任意时刻 KeyO / API 手动一键切换，3.0s 平滑缓动过渡
 * - 零 GC 氛围融合 blendAtmosphere(atmo)，白膜模式自动隐藏（visualMix = 0）
 * - 严格 0 动态光源、0 系统 Emoji
 */

const TRANSITION_DURATION_SEC = 3.0;
const AUTO_WINDOW_MINUTES = 8;
const MIX_ACTIVE_EPS = 0.001;

const TARGET_HEX = Object.freeze({
  background: 0x08102b,
  fogColor: 0x111a3e,
  sunColor: 0x7ec4ff,
  hemiSky: 0x4a64b2,
  hemiGround: 0x2a2444,
  rimColor: 0x64e2ff,
  shadowTint: 0x10183c,
});

function lerpNum(a, b, t) {
  const va = Number.isFinite(Number(a)) ? Number(a) : b;
  return va + (b - va) * t;
}

export function createOtherworldDirector({
  engine = null,
  skyLayer = null,
  otherworldRoot = null,
  whale = null,
  starRail = null,
  lanterns = null,
  antiGravity = null,
  sound = null,
  hud = null,
  onChange = null,
  autoSchedule = true,
} = {}) {
  let enabled = false;
  let rawMix = 0;
  let mix = 0;
  let lastVisualMix = -1;
  let lastAppliedActive = null;
  let cachedRootChildCount = -1;
  let cachedSubtreeNodes = [];
  let disposed = false;

  // 每小时 :00..:08 自动窗口状态（开机保持清爽表世界；进入整点窗口或手动开关时平滑切换）
  let autoScheduleEnabled = Boolean(autoSchedule);
  let serverMode = 'auto'; // 'auto' | 'force_on' | 'force_off'
  let manualOverride = null; // null | boolean
  let manualOverrideHour = -1;
  let lastAutoHour = -1;
  let lastScheduleCheckAt = 0;

  const listeners = new Set();
  if (typeof onChange === 'function') listeners.add(onChange);

  // 零 GC 氛围融合复写缓冲
  const _colA = new THREE.Color();
  const _colB = new THREE.Color();
  const _blendedAtmo = {};

  function lerpHex(fromHex, toHex, t) {
    _colA.setHex(Number.isFinite(Number(fromHex)) ? Number(fromHex) : toHex);
    _colB.setHex(toHex);
    _colA.lerp(_colB, t);
    return _colA.getHex();
  }

  function emitChange(reason = 'update') {
    const snap = getState();
    for (const cb of listeners) {
      try {
        cb(snap, reason);
      } catch (err) {
        console.warn('[OtherworldDirector] onChange listener error:', err);
      }
    }
  }

  function syncRootVisibility(active) {
    if (!otherworldRoot) return;
    const want = Boolean(active);
    const curChildCount = Array.isArray(otherworldRoot.children) ? otherworldRoot.children.length : 0;
    if (curChildCount !== cachedRootChildCount) {
      cachedRootChildCount = curChildCount;
      cachedSubtreeNodes = [];
      otherworldRoot.traverse((node) => {
        if (node && node !== otherworldRoot) {
          cachedSubtreeNodes.push(node);
        }
      });
    }
    if (otherworldRoot.visible !== want) {
      otherworldRoot.visible = want;
    }
    if (lastAppliedActive !== want) {
      lastAppliedActive = want;
      for (let i = 0; i < cachedSubtreeNodes.length; i++) {
        cachedSubtreeNodes[i].visible = want;
      }
    }
  }

  function applyVisualMix(visualMix) {
    const vm = THREE.MathUtils.clamp(Number(visualMix) || 0, 0, 1);
    const active = vm > MIX_ACTIVE_EPS;
    engine?.setOtherworldMix?.(vm);
    skyLayer?.userData?.setOtherworldMix?.(vm);
    whale?.setMix?.(vm);
    starRail?.setMix?.(vm);
    lanterns?.setMix?.(vm);
    antiGravity?.setMix?.(vm);
    syncRootVisibility(active);
    lastVisualMix = vm;
  }

  function setEnabled(nextBool, { instant = false, reason = 'manual', silent = false } = {}) {
    if (disposed) return false;
    const next = Boolean(nextBool);
    const changed = next !== enabled;
    enabled = next;

    if (reason === 'manual' || reason === 'server_author' || reason === 'server_admin') {
      const now = new Date();
      manualOverride = next;
      manualOverrideHour = now.getHours();
    } else if (reason === 'hourly_schedule' || reason === 'hourly_schedule_end') {
      manualOverride = null;
      manualOverrideHour = -1;
    }

    if (instant) {
      rawMix = enabled ? 1 : 0;
      mix = rawMix;
      const isClay = engine?.materials?.mode === 'clay';
      applyVisualMix(isClay ? 0 : mix);
    }

    if (changed) {
      if (!silent) {
        if (enabled) {
          sound?.playQuestStepDone?.();
          hud?.toast?.('午夜里世界降临 · 星海巨鲸与极光浮现百里柳江', 3400);
        } else {
          hud?.toast?.('已返回表世界 · 百里柳江晴朗如常', 2400);
        }
      }
      emitChange(reason);
    } else if (instant) {
      emitChange(reason);
    }
    return enabled;
  }

  function toggle(opts = {}) {
    return setEnabled(!enabled, { reason: 'manual', ...opts });
  }

  function setAutoSchedule(nextEnabled) {
    if (disposed) return autoScheduleEnabled;
    autoScheduleEnabled = Boolean(nextEnabled);
    if (autoScheduleEnabled && serverMode !== 'auto') {
      serverMode = 'auto';
    }
    emitChange('auto_schedule');
    return autoScheduleEnabled;
  }

  function applyServerMode(mode = 'auto', { instant = false, silent = false } = {}) {
    if (disposed) return serverMode;
    const norm = mode === 'force_on' || mode === 'force_off' ? mode : 'auto';
    serverMode = norm;

    if (norm === 'force_on') {
      autoScheduleEnabled = false;
      setEnabled(true, { instant, reason: 'server_admin', silent });
      return serverMode;
    }

    if (norm === 'force_off') {
      autoScheduleEnabled = false;
      setEnabled(false, { instant, reason: 'server_admin', silent });
      return serverMode;
    }

    // 恢复整点自动排程
    autoScheduleEnabled = true;
    manualOverride = null;
    manualOverrideHour = -1;
    const now = new Date();
    const inWindow = now.getMinutes() < AUTO_WINDOW_MINUTES;
    if (inWindow) {
      lastAutoHour = now.getHours();
      if (!enabled) {
        setEnabled(true, { instant, reason: 'hourly_schedule', silent });
      } else {
        emitChange('server_auto');
      }
    } else if (enabled) {
      setEnabled(false, { instant, reason: 'hourly_schedule_end', silent });
    } else {
      emitChange('server_auto');
    }
    return serverMode;
  }

  function checkHourlySchedule(gameplayActive) {
    if (!autoScheduleEnabled || serverMode !== 'auto' || !gameplayActive) return;
    const nowMs = Date.now();
    if (nowMs - lastScheduleCheckAt < 1000) return;
    lastScheduleCheckAt = nowMs;

    const now = new Date(nowMs);
    const hour = now.getHours();
    const minute = now.getMinutes();

    // 跨入新整点时释放上一小时的手动覆盖，恢复整点自动触发
    if (manualOverride !== null && manualOverrideHour !== hour) {
      manualOverride = null;
      manualOverrideHour = -1;
    }

    const inWindow = minute < AUTO_WINDOW_MINUTES;
    if (inWindow) {
      if (lastAutoHour !== hour) {
        lastAutoHour = hour;
        if (manualOverride === null && !enabled) {
          setEnabled(true, { reason: 'hourly_schedule' });
        }
      }
    } else if (lastAutoHour === hour && manualOverride === null && enabled) {
      setEnabled(false, { reason: 'hourly_schedule_end' });
    }
  }

  function blendAtmosphere(atmo) {
    if (!atmo || mix <= 0.001) return atmo;
    const t = mix;
    Object.assign(_blendedAtmo, atmo);

    _blendedAtmo.palettePosition = lerpNum(atmo.palettePosition, 2.0, t);
    _blendedAtmo.nightGlow = Math.max(Number(atmo.nightGlow) || 0, t);
    _blendedAtmo.cloudCover = (Number(atmo.cloudCover) || 0) * (1 - t * 0.78);

    _blendedAtmo.background = lerpHex(atmo.background, TARGET_HEX.background, t);
    _blendedAtmo.fogColor = lerpHex(atmo.fogColor, TARGET_HEX.fogColor, t);
    _blendedAtmo.fogNear = lerpNum(atmo.fogNear, 300, t);
    _blendedAtmo.fogFar = lerpNum(atmo.fogFar, 3400, t);

    _blendedAtmo.sunColor = lerpHex(atmo.sunColor, TARGET_HEX.sunColor, t);
    _blendedAtmo.sunIntensity = lerpNum(atmo.sunIntensity, 0.42, t);
    _blendedAtmo.hemiSky = lerpHex(atmo.hemiSky, TARGET_HEX.hemiSky, t);
    _blendedAtmo.hemiGround = lerpHex(atmo.hemiGround, TARGET_HEX.hemiGround, t);
    _blendedAtmo.hemiIntensity = lerpNum(atmo.hemiIntensity, 0.46, t);
    _blendedAtmo.rimColor = lerpHex(atmo.rimColor, TARGET_HEX.rimColor, t);
    _blendedAtmo.rimIntensity = lerpNum(atmo.rimIntensity, 0.36, t);
    _blendedAtmo.shadowTint = lerpHex(atmo.shadowTint, TARGET_HEX.shadowTint, t);

    _blendedAtmo.exposure = lerpNum(atmo.exposure, 1.0, t);
    _blendedAtmo.envIntensity = lerpNum(atmo.envIntensity, 0.18, t);

    _blendedAtmo.bloomThreshold = lerpNum(atmo.bloomThreshold ?? 0.92, 0.7, t);
    _blendedAtmo.bloomStrength = lerpNum(atmo.bloomStrength ?? 0.2, 0.44, t);
    _blendedAtmo.bloomRadius = lerpNum(atmo.bloomRadius ?? 0.4, 0.62, t);

    _blendedAtmo.discreteTod = t > 0.45 ? 'night' : atmo.discreteTod;
    return _blendedAtmo;
  }

  function update(dt, elapsed = 0, { playerPos = null, cameraPos = null, isClayMode = false, gameplayActive = true } = {}) {
    if (disposed) return;
    const safeDt = Math.min(0.1, Math.max(0, Number(dt) || 0));
    const safeElapsed = Number.isFinite(Number(elapsed)) ? Number(elapsed) : 0;

    checkHourlySchedule(gameplayActive);

    const targetRaw = enabled ? 1 : 0;
    if (rawMix !== targetRaw) {
      const step = safeDt / TRANSITION_DURATION_SEC;
      if (rawMix < targetRaw) rawMix = Math.min(targetRaw, rawMix + step);
      else rawMix = Math.max(targetRaw, rawMix - step);
    }
    mix = rawMix * rawMix * (3 - 2 * rawMix);

    const visualMix = isClayMode ? 0 : mix;
    const wantActive = visualMix > MIX_ACTIVE_EPS;
    if (Math.abs(visualMix - lastVisualMix) > 1e-4) {
      applyVisualMix(visualMix);
    } else if (otherworldRoot && (otherworldRoot.visible !== wantActive || lastAppliedActive !== wantActive)) {
      syncRootVisibility(wantActive);
    }

    if (wantActive) {
      whale?.update?.(safeDt, safeElapsed);
      starRail?.update?.(safeDt, safeElapsed);
      lanterns?.update?.(safeDt, safeElapsed, playerPos || cameraPos || null);
      antiGravity?.update?.(safeDt, safeElapsed);
    }
  }

  function sampleUpdraftAt(x, y, z) {
    if (disposed || mix < 0.25) return null;
    if (!antiGravity || typeof antiGravity.sampleUpdraftAt !== 'function') return null;
    return antiGravity.sampleUpdraftAt(x, y, z);
  }

  function setWhalePhase(u) {
    whale?.setPhase?.(u);
  }

  function setTrainPhase(u) {
    starRail?.setTrainPhase?.(u);
  }

  function getWhalePosition(target = null) {
    if (!whale || typeof whale.getWorldPosition !== 'function') return null;
    return whale.getWorldPosition(target || new THREE.Vector3());
  }

  function getAntiGravityCenter() {
    if (antiGravity && typeof antiGravity.getPlazaCenter === 'function') {
      return antiGravity.getPlazaCenter();
    }
    return null;
  }

  function onChangeSubscribe(cb) {
    if (typeof cb !== 'function') return () => {};
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  function getState() {
    return {
      enabled,
      mix: Number(mix.toFixed(4)),
      rawMix: Number(rawMix.toFixed(4)),
      visualMix: Number(Math.max(0, lastVisualMix).toFixed(4)),
      autoSchedule: Boolean(autoScheduleEnabled),
      serverMode,
      manualOverride,
      active: mix > MIX_ACTIVE_EPS,
    };
  }

  function getStats() {
    return {
      enabled,
      mix: Number(mix.toFixed(4)),
      visualMix: Number(Math.max(0, lastVisualMix).toFixed(4)),
      whale: whale?.getStats?.() || null,
      starRail: starRail?.getStats?.() || null,
      lanterns: lanterns?.getStats?.() || null,
      antiGravity: antiGravity?.getStats?.() || null,
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    enabled = false;
    rawMix = 0;
    mix = 0;
    applyVisualMix(0);
    whale?.dispose?.();
    starRail?.dispose?.();
    lanterns?.dispose?.();
    antiGravity?.dispose?.();
    if (otherworldRoot?.parent) otherworldRoot.parent.remove(otherworldRoot);
    listeners.clear();
  }

  // 标记重型里世界特效（118m 巨鲸、600 孔明灯+900 星尘、高空星轨列车）跳过平面水面倒影 Pass，
  // 杜绝马鞍山俯瞰柳江时对全套透明高面数特效双倍渲染（保留天空极光与江面烟花彩波）
  if (whale?.group?.userData) whale.group.userData.skipPlanarReflection = true;
  if (lanterns?.group?.userData) lanterns.group.userData.skipPlanarReflection = true;
  if (starRail?.group?.userData) starRail.group.userData.skipPlanarReflection = true;

  // 初始化为静默表世界态
  applyVisualMix(0);

  return {
    toggle,
    setEnabled,
    setAutoSchedule,
    applyServerMode,
    isEnabled: () => enabled,
    getMix: () => mix,
    getState,
    blendAtmosphere,
    update,
    sampleUpdraftAt,
    setWhalePhase,
    setTrainPhase,
    getWhalePosition,
    getAntiGravityCenter,
    onChange: onChangeSubscribe,
    getStats,
    dispose,
  };
}

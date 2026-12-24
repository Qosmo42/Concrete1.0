import { getCityMapRenderStats } from '../ui/CityMapRenderer.js';

/**
 * 网上柳州 · 轻量级分系统性能剖析器与显存泄漏追踪器（DevProfiler）
 *
 * 设计原则：
 * - 主循环通过 `const p = activeProfiler; if (p) ...` 挂接；未启用时为 null，0 分配、0 performance.now() 开销。
 * - 启用后采用固定长度 Float32Array 滑动窗口统计帧耗时、1% Low FPS、slowFramesOver25ms / worstFrameMs（自动跳过前 3s 着色器预热）及各子系统耗时。
 * - 内置 Stale-Tab Guard（document.hidden 或帧间隔 > 500ms 标记 stale，绝不把后台挂起冻结为假低帧率）。
 * - 支持显存资源基线对比（Geometries / Textures / Programs），快速发现进出室内或小游戏时的泄漏。
 */

const FRAME_HISTORY = 120;
const SYS_WINDOW = 60;
const STALE_TAB_GAP_MS = 500;
const SLOW_FRAME_THRESHOLD_MS = 25;
const DEFAULT_WARMUP_MS = 3000;

function nowPerfMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export function createDevProfiler({ engine, warmupMs = DEFAULT_WARMUP_MS } = {}) {
  let enabled = false;
  const createdAtNow = nowPerfMs();
  const effectiveWarmupMs = Number.isFinite(warmupMs) && warmupMs >= 0 ? warmupMs : DEFAULT_WARMUP_MS;

  // Frame-level history
  const frameMsBuf = new Float32Array(FRAME_HISTORY);
  let frameIdx = 0;
  let frameCount = 0;
  let lastFrameNow = 0;
  let lastValidFrameAt = 0;
  let tabStale = false;
  let slowFramesOver25ms = 0;
  let worstFrameMs = 0;
  let lastEngineMinimapSeq = 0;
  let lastCityMapDrawSeq = 0;

  // Per-subsystem stats: name -> { samples: Float32Array, idx, count, lastMs, peakMs, emaMs }
  const systems = new Map();
  const activeStarts = new Map();

  // Memory baseline for leak diffing
  let memBaseline = null;

  const onVisibilityChange = () => {
    tabStale = true;
    lastFrameNow = 0;
  };
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', onVisibilityChange, false);
  }

  function getWarmupOriginMs() {
    if (engine && engine._startedAtMs !== null && Number.isFinite(engine._startedAtMs)) {
      return engine._startedAtMs;
    }
    return createdAtNow;
  }

  function ensureSystem(name) {
    let rec = systems.get(name);
    if (!rec) {
      rec = {
        name,
        samples: new Float32Array(SYS_WINDOW),
        idx: 0,
        count: 0,
        lastMs: 0,
        peakMs: 0,
        emaMs: 0,
      };
      systems.set(name, rec);
    }
    return rec;
  }

  function record(name, ms) {
    if (!enabled || !Number.isFinite(ms)) return;
    const rec = ensureSystem(name);
    rec.lastMs = ms;
    rec.samples[rec.idx] = ms;
    rec.idx = (rec.idx + 1) % SYS_WINDOW;
    if (rec.count < SYS_WINDOW) rec.count += 1;
    if (ms > rec.peakMs) rec.peakMs = ms;
    rec.emaMs = rec.count === 1 ? ms : rec.emaMs * 0.88 + ms * 0.12;
  }

  function recordMinimap(ms) {
    if (!Number.isFinite(ms) || ms < 0) return;
    if (engine && typeof engine.reportMinimapMs === 'function') {
      engine.reportMinimapMs(ms);
    }
    record('ui.minimap', ms);
  }

  function begin(name) {
    if (!enabled) return 0;
    const t = nowPerfMs();
    activeStarts.set(name, t);
    return t;
  }

  function end(name, tStart) {
    if (!enabled) return;
    const start = typeof tStart === 'number' && tStart > 0 ? tStart : activeStarts.get(name);
    if (typeof start === 'number' && start > 0) {
      record(name, nowPerfMs() - start);
    }
  }

  function onFrame() {
    if (!enabled) return;
    const docHidden = typeof document !== 'undefined' && Boolean(document.hidden);
    if (docHidden) {
      tabStale = true;
      lastFrameNow = 0;
      return;
    }

    const now = nowPerfMs();
    const ft = engine && typeof engine.getLastFrameTimings === 'function' ? engine.getLastFrameTimings() : null;
    const dtMs = lastFrameNow > 0 ? now - lastFrameNow : 0;
    lastFrameNow = now;

    if (dtMs > STALE_TAB_GAP_MS || ft?.stale) {
      tabStale = true;
      return;
    }

    if (dtMs > 0 && dtMs <= STALE_TAB_GAP_MS) {
      tabStale = false;
      lastValidFrameAt = now;
      frameMsBuf[frameIdx] = dtMs;
      frameIdx = (frameIdx + 1) % FRAME_HISTORY;
      if (frameCount < FRAME_HISTORY) frameCount += 1;

      const inWarmup = now - getWarmupOriginMs() < effectiveWarmupMs;
      if (!inWarmup) {
        if (dtMs > SLOW_FRAME_THRESHOLD_MS) slowFramesOver25ms += 1;
        if (dtMs > worstFrameMs) worstFrameMs = dtMs;
      }
    }

    if (ft) {
      if (Number.isFinite(ft.simMs)) record('frame.sim', ft.simMs);
      record('webgl.render', ft.renderMs || 0);
      if (ft.shadowMs > 0) record('webgl.shadow', ft.shadowMs);
      if (Number.isFinite(ft.tailMs)) record('frame.tail', ft.tailMs);
      if (
        Number.isFinite(ft.minimapMs) &&
        ft.minimapMs >= 0 &&
        Number.isFinite(ft.minimapSampleSeq) &&
        ft.minimapSampleSeq > lastEngineMinimapSeq
      ) {
        lastEngineMinimapSeq = ft.minimapSampleSeq;
        record('ui.minimap', ft.minimapMs);
      }
    }

    const mapStats = getCityMapRenderStats();
    if (mapStats && mapStats.lastDrawSeq > lastCityMapDrawSeq) {
      lastCityMapDrawSeq = mapStats.lastDrawSeq;
      record('ui.minimap', mapStats.lastRedrawMs || 0);
    }
  }

  function setEnabled(on) {
    const next = Boolean(on);
    if (next === enabled) return enabled;
    enabled = next;
    lastFrameNow = 0;
    tabStale = false;
    if (engine && typeof engine.setDebugTimingEnabled === 'function') {
      engine.setDebugTimingEnabled(enabled);
    }
    return enabled;
  }

  function reset() {
    frameIdx = 0;
    frameCount = 0;
    lastFrameNow = 0;
    lastValidFrameAt = 0;
    tabStale = false;
    slowFramesOver25ms = 0;
    worstFrameMs = 0;
    frameMsBuf.fill(0);
    systems.clear();
    activeStarts.clear();
  }

  function getFrameSummary() {
    const now = nowPerfMs();
    const docHidden = typeof document !== 'undefined' && Boolean(document.hidden);
    const ft = engine && typeof engine.getLastFrameTimings === 'function' ? engine.getLastFrameTimings() : null;
    const engineStale = Boolean(engine?.isFrameStale?.() || ft?.stale);
    const ageStale = lastValidFrameAt > 0 && now - lastValidFrameAt > STALE_TAB_GAP_MS;
    const stale = Boolean(docHidden || tabStale || engineStale || ageStale);
    const warmupRemainingMs = Math.max(0, Math.round(effectiveWarmupMs - (now - getWarmupOriginMs())));
    const minimapStats = getCityMapRenderStats();

    if (frameCount === 0) {
      return {
        fps: 0,
        low1PctFps: 0,
        avgMs: 0,
        p95Ms: 0,
        maxMs: 0,
        worstFrameMs: Number(worstFrameMs.toFixed(2)),
        slowFramesOver25ms,
        stale,
        warmupRemainingMs,
        skipRender: Boolean(engine?.isSkipRender?.()),
        lastTimings: ft,
        minimapStats,
        samples: [],
      };
    }
    const ordered = new Array(frameCount);
    const start = frameCount < FRAME_HISTORY ? 0 : frameIdx;
    for (let i = 0; i < frameCount; i++) {
      ordered[i] = frameMsBuf[(start + i) % FRAME_HISTORY];
    }
    const sorted = ordered.slice().sort((a, b) => a - b);
    let sum = 0;
    for (let i = 0; i < sorted.length; i++) sum += sorted[i];
    const avgMs = sum / sorted.length;
    const p95Ms = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
    const p99Ms = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))];
    const maxMs = sorted[sorted.length - 1];
    return {
      fps: avgMs > 0 ? Math.round(1000 / avgMs) : 0,
      low1PctFps: p99Ms > 0 ? Math.round(1000 / p99Ms) : 0,
      avgMs: Number(avgMs.toFixed(2)),
      p95Ms: Number(p95Ms.toFixed(2)),
      maxMs: Number(maxMs.toFixed(2)),
      worstFrameMs: Number(worstFrameMs.toFixed(2)),
      slowFramesOver25ms,
      stale,
      warmupRemainingMs,
      skipRender: Boolean(engine?.isSkipRender?.()),
      lastTimings: ft,
      minimapStats,
      samples: ordered,
    };
  }

  function getSystemReport(limit = 20) {
    const rows = [];
    for (const rec of systems.values()) {
      if (rec.count === 0) continue;
      let sum = 0;
      for (let i = 0; i < rec.count; i++) sum += rec.samples[i];
      const avgMs = sum / rec.count;
      rows.push({
        name: rec.name,
        avgMs: Number(avgMs.toFixed(3)),
        emaMs: Number(rec.emaMs.toFixed(3)),
        lastMs: Number(rec.lastMs.toFixed(3)),
        peakMs: Number(rec.peakMs.toFixed(3)),
      });
    }
    rows.sort((a, b) => b.avgMs - a.avgMs);
    return rows.slice(0, limit);
  }

  function readCurrentMemory() {
    const info = engine?.renderer?.info;
    const ren = engine?.getRenderStats?.();
    const jsHeapMB =
      typeof performance !== 'undefined' && performance.memory && Number.isFinite(performance.memory.usedJSHeapSize)
        ? Number((performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(1))
        : null;
    return {
      ts: Date.now(),
      geometries: info?.memory?.geometries ?? 0,
      textures: info?.memory?.textures ?? 0,
      programs: Array.isArray(info?.programs) ? info.programs.length : 0,
      calls: ren?.calls ?? info?.render?.calls ?? 0,
      triangles: ren?.triangles ?? info?.render?.triangles ?? 0,
      jsHeapMB,
    };
  }

  function captureMemoryBaseline() {
    memBaseline = readCurrentMemory();
    return { ...memBaseline };
  }

  function getMemoryDiff() {
    const now = readCurrentMemory();
    if (!memBaseline) {
      return {
        hasBaseline: false,
        current: now,
        baseline: null,
        deltaGeometries: 0,
        deltaTextures: 0,
        deltaPrograms: 0,
        deltaJsHeapMB: null,
      };
    }
    return {
      hasBaseline: true,
      current: now,
      baseline: { ...memBaseline },
      deltaGeometries: now.geometries - memBaseline.geometries,
      deltaTextures: now.textures - memBaseline.textures,
      deltaPrograms: now.programs - memBaseline.programs,
      deltaJsHeapMB:
        now.jsHeapMB !== null && memBaseline.jsHeapMB !== null
          ? Number((now.jsHeapMB - memBaseline.jsHeapMB).toFixed(1))
          : null,
    };
  }

  function dispose() {
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', onVisibilityChange, false);
    }
    setEnabled(false);
    reset();
    memBaseline = null;
  }

  return {
    get enabled() {
      return enabled;
    },
    setEnabled,
    begin,
    end,
    record,
    recordMinimap,
    onFrame,
    reset,
    getFrameSummary,
    getSystemReport,
    captureMemoryBaseline,
    getMemoryDiff,
    dispose,
  };
}

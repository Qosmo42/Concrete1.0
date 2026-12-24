import { detectPreBootQualityTier } from './BootSettings.js';

/**
 * 视口尺寸同步守卫（防缩放手势已由 index.html 首屏内联脚本安装）：
 * 监听 visualViewport 变化并在尺寸或 DPR 偏离时同步派发 resize，确保 3D 渲染器与 HUD 严格贴合可见视口。
 */
export function installViewportSyncGuard() {
  if (typeof window === 'undefined') return;
  if (!window.__LZ_VIEWPORT_SYNC_INSTALLED__) {
    window.__LZ_VIEWPORT_SYNC_INSTALLED__ = true;
    let lastW = Math.max(1, Math.round(window.innerWidth || 1280));
    let lastH = Math.max(1, Math.round(window.innerHeight || 720));
    let lastDpr = window.devicePixelRatio || 1;
    let syncRaf = 0;

    const recordWindowMetrics = () => {
      lastW = Math.max(1, Math.round(window.innerWidth || 1280));
      lastH = Math.max(1, Math.round(window.innerHeight || 720));
      lastDpr = window.devicePixelRatio || 1;
    };
    window.addEventListener('resize', recordWindowMetrics, { passive: true });

    const vv = window.visualViewport;
    if (vv && typeof vv.addEventListener === 'function') {
      const scheduleViewportSync = () => {
        if (syncRaf) return;
        syncRaf = requestAnimationFrame(() => {
          syncRaf = 0;
          if (window.scrollX !== 0 || window.scrollY !== 0) {
            window.scrollTo(0, 0);
          }
          const w = Math.max(1, Math.round(window.innerWidth || document.documentElement.clientWidth || 1280));
          const h = Math.max(1, Math.round(window.innerHeight || document.documentElement.clientHeight || 720));
          const dpr = window.devicePixelRatio || 1;
          if (w !== lastW || h !== lastH || Math.abs(dpr - lastDpr) > 0.01) {
            lastW = w;
            lastH = h;
            lastDpr = dpr;
            window.dispatchEvent(new Event('resize'));
          }
        });
      };
      vv.addEventListener('resize', scheduleViewportSync, { passive: true });
      vv.addEventListener(
        'scroll',
        () => {
          if (window.scrollX !== 0 || window.scrollY !== 0) {
            window.scrollTo(0, 0);
          }
        },
        { passive: true }
      );
    }
  }
}

let _loadingMaxPct = 0;
let _loadingProgressHook = null;
export function setLoadingProgress(pct, statusText, { allowReset = false } = {}) {
  const raw = Math.max(0, Math.min(100, Math.round(pct)));
  const clamped = allowReset ? raw : Math.max(_loadingMaxPct, raw);
  _loadingMaxPct = clamped;
  const fill = document.getElementById('loading-fill');
  const statusEl = document.getElementById('loading-status');
  const pctEl = document.getElementById('loading-pct');
  if (fill) fill.style.width = `${clamped}%`;
  if (statusEl && statusText) statusEl.textContent = statusText;
  if (pctEl) pctEl.textContent = `${clamped}%`;
  if (_loadingProgressHook) _loadingProgressHook(clamped, statusText || '');
}

/**
 * 后台标签页与无头浏览器安全的让出主线程/重绘辅助：
 * 前台标签页通过 rAF + setTimeout(0) 确保进度条实际绘制并响应浏览器事件队列，
 * 后台标签页或 rAF 暂停时由 32ms 兜底定时器立即恢复，绝不挂起。
 */
export function yieldToPaint() {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const fallbackTimer = setTimeout(finish, 32);
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        clearTimeout(fallbackTimer);
        setTimeout(finish, 0);
      });
    }
  });
}

export function showBootErrorRecovery(err) {
  const loadingEl = document.getElementById('loading');
  if (loadingEl) loadingEl.classList.remove('loaded');
  const statusEl = document.getElementById('loading-status');
  if (!statusEl) return;
  const isWebglFail = Boolean(err?.webglFallbackFailed) || /webgl|context/i.test(String(err?.message || ''));
  const msg = isWebglFail
    ? `加载失败：3D 渲染器初始化受限（${err?.message || 'WebGL 不可用'}），建议切换流畅模式或刷新重试`
    : `加载失败：${err?.message || '未知错误'}`;
  statusEl.textContent = msg;
  statusEl.style.color = '#d93829';

  const parent = statusEl.parentElement?.parentElement || statusEl.parentElement;
  if (!parent) return;
  let actionsEl = document.getElementById('loading-recovery-actions');
  if (!actionsEl) {
    actionsEl = document.createElement('div');
    actionsEl.id = 'loading-recovery-actions';
    actionsEl.style.cssText =
      'display:flex;flex-wrap:wrap;gap:10px;margin-top:14px;align-items:center;';
    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.textContent = '刷新重试';
    retryBtn.style.cssText =
      'cursor:pointer;padding:9px 18px;border-radius:10px;border:2px solid #14181f;background:#ffffff;color:#14181f;font:800 13px/1.2 var(--font-ui,-apple-system,"PingFang SC",sans-serif);box-shadow:3px 3px 0 #14181f;';
    retryBtn.addEventListener('click', () => window.location.reload());

    const mobileBtn = document.createElement('button');
    mobileBtn.type = 'button';
    mobileBtn.textContent = '流畅模式进入';
    mobileBtn.style.cssText =
      'cursor:pointer;padding:9px 18px;border-radius:10px;border:2px solid #14181f;background:#ccf73a;color:#14181f;font:900 13px/1.2 var(--font-ui,-apple-system,"PingFang SC",sans-serif);box-shadow:3px 3px 0 #14181f;';
    mobileBtn.addEventListener('click', () => {
      try {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set('quality', 'mobile');
        window.location.href = nextUrl.toString();
      } catch {
        window.location.search = '?quality=mobile';
      }
    });

    actionsEl.appendChild(retryBtn);
    actionsEl.appendChild(mobileBtn);
    parent.appendChild(actionsEl);
  }
}


export function createBootProgress({ devDiagEnabled, urlParams }) {
  let bootStartPerf = performance.now();
  const bootPhases = [];
  let activeBootPhase = null;
  let activeBootPhaseStart = bootStartPerf;
  function resetBootClock() {
    bootStartPerf = performance.now();
    bootPhases.length = 0;
    activeBootPhase = null;
    activeBootPhaseStart = bootStartPerf;
    _loadingMaxPct = 0;
    devDiagSentMilestones.clear();
  }
  function beginBootPhase(pct, label) {
    const now = performance.now();
    if (activeBootPhase) {
      activeBootPhase.ms = Math.round((now - activeBootPhaseStart) * 10) / 10;
    }
    activeBootPhase = { startMs: Math.round(now * 10) / 10, pct: Math.round(pct), label: String(label || ''), ms: 0 };
    bootPhases.push(activeBootPhase);
    activeBootPhaseStart = now;
  }
  function finishBootTimings() {
    const now = performance.now();
    if (activeBootPhase) {
      activeBootPhase.ms = Math.round((now - activeBootPhaseStart) * 10) / 10;
      activeBootPhase = null;
    }
    return {
      totalMs: Math.round((now - bootStartPerf) * 10) / 10,
      phases: bootPhases.map((p) => ({ ...p })),
    };
  }
  let sliceStart = performance.now();
  async function progressStep(pct, statusText) {
    beginBootPhase(pct, statusText);
    setLoadingProgress(pct, statusText);
    await yieldToPaint();
    sliceStart = performance.now();
  }
  async function yieldIfNeeded(budgetMs = 110) {
    if (performance.now() - sliceStart >= budgetMs) {
      await yieldToPaint();
      sliceStart = performance.now();
    }
  }

  const devDiagSid = `${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 6)}`;
  const devDiagUaShort =
    typeof navigator !== 'undefined' ? String(navigator.userAgent || '').slice(0, 120) : '';
  let devDiagEngineRef = null;
  let devDiagTierRef = '';
  let devDiagBakeFlag = 0;
  let devDiagErrorCount = 0;
  const devDiagSentMilestones = new Set();
  const DEV_DIAG_PCT_THRESHOLDS = [25, 40, 58, 75, 86, 91, 97, 98, 99, 100];

  function reportBootDiag(step, extra = null) {
    if (!devDiagEnabled) return;
    try {
      const infoMem = devDiagEngineRef?.renderer?.info?.memory || null;
      const progsArr = devDiagEngineRef?.renderer?.info?.programs;
      const relBytes = Number(devDiagEngineRef?._cpuReleaseStats?.releasedBytes);
      const perfMem = typeof performance !== 'undefined' && performance.memory ? performance.memory : null;
      const pctVal = extra && extra.pct !== undefined ? extra.pct : step;
      const baseLabel = (extra && extra.label) || String(step || '');
      const includeRenderMeta =
        pctVal === 99 ||
        pctVal === 100 ||
        pctVal === 'first-frame' ||
        pctVal === 'post-1s' ||
        pctVal === 'post-3s' ||
        step === '99%' ||
        step === '100%' ||
        step === 'first-frame' ||
        step === 'post-1s' ||
        step === 'post-3s';
      let dpr;
      let aa;
      let shadows;
      let postFx;
      let calls;
      let tris;
      let labelOut = baseLabel;
      const isPostFrame =
        pctVal === 'post-1s' || pctVal === 'post-3s' || step === 'post-1s' || step === 'post-3s';
      if (includeRenderMeta && devDiagEngineRef) {
        const rs = typeof devDiagEngineRef.getRenderStats === 'function' ? devDiagEngineRef.getRenderStats() : null;
        const rawDpr = Number.isFinite(Number(rs?.dpr))
          ? Number(rs.dpr)
          : typeof devDiagEngineRef.renderer?.getPixelRatio === 'function'
            ? Number(devDiagEngineRef.renderer.getPixelRatio())
            : NaN;
        if (Number.isFinite(rawDpr)) dpr = Math.round(rawDpr * 100) / 100;
        aa =
          typeof rs?.antialias === 'boolean'
            ? rs.antialias
            : Boolean(devDiagEngineRef.renderer?.getContextAttributes?.()?.antialias);
        shadows =
          typeof devDiagEngineRef.getShadowsEnabled === 'function'
            ? Boolean(devDiagEngineRef.getShadowsEnabled())
            : Boolean(rs?.shadowsEnabled ?? devDiagEngineRef.renderer?.shadowMap?.enabled);
        postFx =
          typeof devDiagEngineRef.getPostFxEnabled === 'function'
            ? Boolean(devDiagEngineRef.getPostFxEnabled())
            : Boolean(rs?.postFxEnabled ?? (rs?.animeOutlineEnabled || rs?.bloomEnabled));
        const rawCalls = Number(rs?.calls ?? devDiagEngineRef.renderer?.info?.render?.calls);
        const rawTris = Number(rs?.triangles ?? devDiagEngineRef.renderer?.info?.render?.triangles);
        if (Number.isFinite(rawCalls)) calls = Math.round(rawCalls);
        if (Number.isFinite(rawTris)) tris = Math.round(rawTris);
        const shortBase = baseLabel.replace(/…+$/, '').slice(0, 14);
        if (isPostFrame) {
          const trisTag = Number.isFinite(tris)
            ? tris >= 1000
              ? `${Math.round(tris / 1000)}k`
              : `${tris}`
            : '-';
          labelOut = `${shortBase} calls=${calls ?? '-'} tris=${trisTag} dpr=${dpr ?? '-'} sh=${shadows ? 1 : 0} fx=${postFx ? 1 : 0}`.trim();
        } else if (pctVal === 100 || step === '100%') {
          const tag = `dpr=${dpr ?? '-'} aa=${aa ? 1 : 0} sh=${shadows ? 1 : 0} fx=${postFx ? 1 : 0} bake=${devDiagBakeFlag}`;
          labelOut = `${shortBase} ${tag}`.trim();
        } else {
          const tag = `dpr=${dpr ?? '-'} aa=${aa ? 1 : 0} sh=${shadows ? 1 : 0} fx=${postFx ? 1 : 0}`;
          labelOut = `${shortBase} ${tag}`.trim();
        }
      }
      const payload = {
        sid: devDiagSid,
        pct: pctVal,
        label: labelOut,
        ms: Math.round(performance.now() - bootStartPerf),
        tier: devDiagTierRef || detectPreBootQualityTier(urlParams) || '',
        geoms: infoMem ? Number(infoMem.geometries) || 0 : undefined,
        texs: infoMem ? Number(infoMem.textures) || 0 : undefined,
        progs: Array.isArray(progsArr) ? progsArr.length : undefined,
        releasedMB: Number.isFinite(relBytes) ? Math.round((relBytes / 1048576) * 10) / 10 : undefined,
        heapMB:
          perfMem && Number.isFinite(perfMem.usedJSHeapSize)
            ? Math.round((perfMem.usedJSHeapSize / 1048576) * 10) / 10
            : undefined,
        ...(includeRenderMeta ? { dpr, aa, shadows, postFx } : {}),
        ...(pctVal === 100 || step === '100%' ? { bake: devDiagBakeFlag } : {}),
        ...(isPostFrame ? { calls, tris } : {}),
        ua: devDiagUaShort,
        ...(extra && extra.err ? { err: String(extra.err).slice(0, 120) } : {}),
      };
      const body = JSON.stringify(payload);
      let sent = false;
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        try {
          sent = Boolean(navigator.sendBeacon('/api/dev-diag', new Blob([body], { type: 'application/json' })));
        } catch {
          sent = false;
        }
      }
      if (!sent && typeof fetch === 'function') {
        fetch('/api/dev-diag', {
          method: 'POST',
          keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          body,
        }).catch(() => {});
      }
    } catch {
      // telemetry must never throw or block
    }
  }

  _loadingProgressHook = (clampedPct, statusText) => {
    if (!devDiagEnabled) return;
    let toFire = null;
    for (let i = 0; i < DEV_DIAG_PCT_THRESHOLDS.length; i++) {
      const th = DEV_DIAG_PCT_THRESHOLDS[i];
      if (clampedPct >= th && !devDiagSentMilestones.has(th)) {
        devDiagSentMilestones.add(th);
        toFire = th;
      }
    }
    if (toFire !== null) {
      reportBootDiag(`${toFire}%`, { pct: clampedPct, label: statusText || `${toFire}%` });
    }
  };

  if (devDiagEnabled && typeof window !== 'undefined') {
    window.__LZ_DEV_DIAG__ = (step, extra = null) => reportBootDiag(step, extra);
    window.addEventListener('error', (ev) => {
      if (devDiagErrorCount >= 5) return;
      devDiagErrorCount += 1;
      reportBootDiag('error', {
        pct: 'err',
        label: 'window.error',
        err: ev?.message || String(ev?.error || 'unknown error'),
      });
    });
    window.addEventListener('unhandledrejection', (ev) => {
      if (devDiagErrorCount >= 5) return;
      devDiagErrorCount += 1;
      const reason = ev?.reason;
      reportBootDiag('unhandledrejection', {
        pct: 'err',
        label: 'unhandledrejection',
        err: reason?.message || String(reason || 'unhandled rejection'),
      });
    });
  }

  return {
    resetBootClock, beginBootPhase, finishBootTimings, progressStep, yieldIfNeeded, reportBootDiag,
    setEngine(engine) { devDiagEngineRef = engine; },
    setTier(tier) { devDiagTierRef = tier; },
    markBaked() { devDiagBakeFlag = 1; },
  };
}

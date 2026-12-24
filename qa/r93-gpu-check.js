/* R93：GPU 硬件加速三档、状态探测、设置页面板、模型迁移与渲染路径标记 */
(async () => {
  const ff = window.__ff;
  const M = await import('app://local/core/model.js');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  try {
    // 先把存档切成自动档，保证重复跑时 UI 断言稳定（不改主进程本次启动的档位）
    const before = ff.store.get();
    ff.store.replace({ ...before, settings: { ...before.settings, app: { ...before.settings.app, gpuMode: 'auto' } } });
    await sleep(300);

    // ---------- 主进程探测 ----------
    const info = await window.ff.info();
    const gpu = await window.ff.gpuInfo();
    check('gpu-snapshot-present', !!gpu && typeof gpu === 'object', gpu && gpu.applied);
    check('gpu-mode-valid', ['auto', 'on', 'off'].includes(gpu.mode), gpu.mode);
    check('gpu-applied-valid', ['accelerated', 'software', 'fallback'].includes(gpu.applied), gpu.applied);
    check('gpu-compositing-known', typeof gpu.compositing === 'string' && gpu.compositing !== '', gpu.compositing);
    check('gpu-switches', Array.isArray(gpu.flags) && gpu.flags.length > 0, gpu.flags);
    const expectSoft = gpu.applied !== 'accelerated';
    const softFlag = (gpu.flags || []).includes('disable-gpu-compositing');
    check('gpu-flags-consistent', expectSoft ? softFlag : (gpu.flags || []).includes('enable-gpu-rasterization'), gpu.flags);
    // 回退原因口径：软路径且非「省内存」必须给原因；硬件路径不应残留旧原因
    const reasonOk = expectSoft
      ? (gpu.mode === 'off' ? gpu.fallbackReason === '' : !!gpu.fallbackReason)
      : gpu.fallbackReason === '';
    check('gpu-fallback-reason', reasonOk, gpu.mode + '/' + gpu.applied + '/' + (gpu.fallbackReason || '(empty)'));
    check('gpu-crashcount-number', Number.isFinite(gpu.crashCount) && gpu.crashCount >= 0 && gpu.crashCount <= 999, gpu.crashCount);
    // info 给的是首帧临时快照（不等 GPU 进程就绪），只校验结构；真实值以 gpuInfo 为准
    check('gpu-info-has-snapshot', !!info.gpu && ['auto', 'on', 'off'].includes(info.gpu.mode), info.gpu && info.gpu.mode);

    // 渲染路径标记与 CSS
    const render = document.documentElement.dataset.render;
    // 首帧可能还是临时标记，等探测推送纠正（最多 3s）
    const want = gpu.applied === 'accelerated' ? 'accelerated' : 'software';
    for (let i = 0; i < 30 && document.documentElement.dataset.render !== want; i++) await sleep(100);
    check('gpu-render-attr', document.documentElement.dataset.render === want, document.documentElement.dataset.render + '/' + want);
    const sheets = Array.from(document.styleSheets).map((s) => s.href || '');
    check('gpu-accel-css-loaded', sheets.some((h) => /accel\.css/.test(h)), sheets.filter((h) => /css/.test(h)).slice(-3));
    check('gpu-accel-rule-available', (() => {
      try {
        for (const sheet of document.styleSheets) {
          if (!/accel\.css/.test(sheet.href || '')) continue;
          for (const rule of sheet.cssRules) {
            if (rule.selectorText && rule.selectorText.includes('data-render')) return true;
          }
        }
      } catch (e) { /* 忽略 */ }
      return false;
    })(), render);

    // ---------- 模型迁移 ----------
    const legacyOn = M.normalizeData({ settings: { app: { gpuAcceleration: true } } }).data;
    const legacyOff = M.normalizeData({ settings: { app: { gpuAcceleration: false } } }).data;
    const fresh = M.defaultData();
    check('gpu-default-auto', fresh.settings.app.gpuMode === 'auto', fresh.settings.app.gpuMode);
    check('gpu-legacy-true-to-on', legacyOn && legacyOn.settings.app.gpuMode === 'on', legacyOn && legacyOn.settings.app.gpuMode);
    check('gpu-legacy-false-to-auto', legacyOff && legacyOff.settings.app.gpuMode === 'auto', legacyOff && legacyOff.settings.app.gpuMode);
    check('gpu-model-no-legacy-field', !('gpuAcceleration' in fresh.settings.app), Object.keys(fresh.settings.app).filter((k) => /gpu/i.test(k)));

    // ---------- 设置页 UI ----------
    ff.registry.activate('settings');
    await sleep(700);
    const seg = document.querySelector('.seg-gpu');
    check('gpu-ui-seg', !!seg, !!seg);
    check('gpu-ui-three-modes', !!seg && seg.querySelectorAll('button').length === 3, seg && seg.querySelectorAll('button').length);
    check('gpu-ui-active-auto', !!seg && seg.querySelector('button.is-active') && seg.querySelector('button.is-active').dataset.gpuMode === 'auto', seg && seg.querySelector('button.is-active') && seg.querySelector('button.is-active').dataset.gpuMode);
    const panel = document.querySelector('[data-gpu-panel]');
    check('gpu-ui-panel', !!panel, !!panel);
    await sleep(600);
    const panelText = panel ? panel.textContent : '';
    check('gpu-ui-panel-state', /硬件合成|软件渲染|软件合成/.test(panelText), panelText.slice(0, 40));
    check('gpu-ui-panel-facts', !!panel && !!panel.querySelector('.gpu-facts') && /GPU 合成/.test(panelText), panelText.slice(0, 80));

    // 切到性能优先：落盘 + 显示待重启 + 重启按钮
    const onBtn = seg && seg.querySelector('button[data-gpu-mode="on"]');
    if (onBtn) onBtn.click();
    await sleep(700);
    const saved = ff.store.get().settings.app;
    check('gpu-ui-save-on', saved.gpuMode === 'on' && !('gpuAcceleration' in saved), saved.gpuMode + '/' + ('gpuAcceleration' in saved));
    const segAfter = document.querySelector('.seg-gpu');
    check('gpu-ui-active-on', !!segAfter && segAfter.querySelector('button.is-active').dataset.gpuMode === 'on', segAfter && segAfter.querySelector('button.is-active') && segAfter.querySelector('button.is-active').dataset.gpuMode);
    const panel2 = document.querySelector('[data-gpu-panel]');
    check('gpu-ui-pending-restart', !!panel2 && /改档待重启/.test(panel2.textContent), panel2 && panel2.textContent.slice(0, 60));
    check('gpu-ui-restart-btn', !!panel2 && !!panel2.querySelector('.gpu-restart'), !!panel2 && !!panel2.querySelector('.gpu-restart'));

    // 切回自动
    const autoBtn = segAfter && segAfter.querySelector('button[data-gpu-mode="auto"]');
    if (autoBtn) autoBtn.click();
    await sleep(500);
    check('gpu-ui-back-auto', ff.store.get().settings.app.gpuMode === 'auto', ff.store.get().settings.app.gpuMode);

    // ---------- 面板随数据事件同步 ----------
    ff.store.replace({ ...ff.store.get(), settings: { ...ff.store.get().settings, app: { ...ff.store.get().settings.app, gpuMode: 'off' } } });
    await sleep(400);
    const segFinal = document.querySelector('.seg-gpu');
    check('gpu-ui-sync-event', !!segFinal && segFinal.querySelector('button.is-active').dataset.gpuMode === 'off', segFinal && segFinal.querySelector('button.is-active') && segFinal.querySelector('button.is-active').dataset.gpuMode);

    out.gpu = gpu;
    // 还原为自动档，别把 off 留给下一次运行
    ff.store.replace({ ...ff.store.get(), settings: { ...ff.store.get().settings, app: { ...ff.store.get().settings.app, gpuMode: 'auto' } } });
    await sleep(200);
    out.ok = out.errors.length === 0;
  } catch (err) {
    out.errors.push({ name: 'exception', detail: String((err && err.stack) || err) });
  }
  return out;
})();

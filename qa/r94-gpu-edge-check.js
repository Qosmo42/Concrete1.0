/* R94：GPU 生命周期边界——自动重试、性能优先连崩保护、回退原因与渲染标记 */
(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  try {
    const gpu = await window.ff.gpuInfo();
    out.gpu = gpu;
    check('edge-snapshot', !!gpu && typeof gpu === 'object', gpu && gpu.applied);
    check('edge-mode-valid', ['auto', 'on', 'off'].includes(gpu.mode), gpu.mode);
    check('edge-flags-consistent', (gpu.applied === 'accelerated')
      ? (gpu.flags || []).includes('enable-gpu-rasterization') && !(gpu.flags || []).includes('disable-gpu-compositing')
      : (gpu.flags || []).includes('disable-gpu-compositing'), gpu.flags);
    check('edge-reason-consistent', (gpu.applied === 'accelerated')
      ? gpu.fallbackReason === ''
      : !!gpu.fallbackReason, gpu.applied + '/' + (gpu.fallbackReason || '(empty)'));

    if (gpu.mode === 'on' && gpu.applied === 'software') {
      // 性能优先 + 10 分钟内连崩 3 次：本次临时软件渲染，档位保持 on，原因可读
      check('edge-crashloop-soft', gpu.applied === 'software', gpu.applied);
      check('edge-crashloop-reason', /^gpu-crash-loop/.test(gpu.fallbackReason || ''), gpu.fallbackReason);
      check('edge-crashloop-no-gpu-off', !(gpu.flags || []).includes('disable-gpu'), gpu.flags);
      check('edge-crashloop-count', Number(gpu.crashCount) >= 3, gpu.crashCount);
      const render = document.documentElement.dataset.render;
      check('edge-crashloop-render', render === 'software', render);
      ff.registry.activate('settings');
      for (let i = 0; i < 20; i++) {
        await sleep(150);
        if (document.querySelector('[data-gpu-panel]') && /GPU 合成/.test(document.querySelector('[data-gpu-panel]').textContent)) break;
      }
      const panelText = (document.querySelector('[data-gpu-panel]') || {}).textContent || '';
      check('edge-crashloop-panel', /连续崩溃|临时走软件/.test(panelText), panelText.slice(0, 60));
      check('edge-crashloop-no-pending', !/改档待重启/.test(panelText), panelText.slice(0, 40));
    } else {
      // 自动档第 4 次启动：清掉标记、重新走硬件
      check('edge-retry-accelerated', gpu.applied === 'accelerated', gpu.applied);
      check('edge-retry-no-reason', gpu.fallbackReason === '', gpu.fallbackReason);
      check('edge-retry-flags', (gpu.flags || []).includes('enable-gpu-rasterization'), gpu.flags);
      const render = document.documentElement.dataset.render;
      check('edge-retry-render', render === 'accelerated', render);
    }
    out.ok = out.errors.length === 0;
  } catch (err) {
    out.errors.push({ name: 'exception', detail: String((err && err.stack) || err) });
  }
  return out;
})();

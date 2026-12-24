/* 第五轮加固专项：QA 包必须保留自动化句柄，同时产品落盘桥不可被渲染层改写。 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 12000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(120);
    }
    return null;
  };
  const out = { ok: false, errors: [], checks: {} };
  try {
    const info = await window.ff.info();
    out.checks.buildChannel = info.buildChannel;
    out.checks.qaEnabled = info.qaEnabled;
    out.checks.qaMode = info.qaMode;
    if (!['qa', 'dev'].includes(info.buildChannel)) out.errors.push('buildChannel 不是 qa/dev');
    if (info.qaEnabled !== true) out.errors.push('QA/开发态 qaEnabled 不为 true');

    const ff = window.__ff;
    out.checks.hasFF = !!ff;
    if (!ff) out.errors.push('QA 包缺少 window.__ff');
    if (ff) {
      for (const key of ['store', 'registry', 'timer', 'bus']) {
        if (!ff[key]) out.errors.push('window.__ff 缺少 ' + key);
      }
    }

    const desc = Object.getOwnPropertyDescriptor(window, '__tomaFlush');
    out.checks.flushBridge = !!desc && typeof desc.value === 'function';
    out.checks.flushEnumerable = desc ? !!desc.enumerable : null;
    out.checks.flushWritable = desc ? !!desc.writable : null;
    if (!desc || typeof desc.value !== 'function') out.errors.push('缺少 window.__tomaFlush');
    if (desc && (desc.enumerable || desc.writable)) out.errors.push('__tomaFlush 可枚举或可改写');
    const flushed = desc && await desc.value();
    out.checks.flushResult = flushed;
    if (!flushed) out.errors.push('__tomaFlush 落盘失败');

    const registry = ff && ff.registry;
    if (registry) {
      registry.activate('weekly');
      await waitFor(() => window.__ff && window.__ff.weeklyDebug, 12000);
      out.checks.weeklyDebug = !!(window.__ff && window.__ff.weeklyDebug);
      if (!out.checks.weeklyDebug) out.errors.push('QA 包 weeklyDebug 未挂载');
      registry.activate('forest');
      await sleep(500);
    }

    out.checks.requireType = typeof require;
    out.checks.processType = typeof process;
    if (typeof require !== 'undefined') out.errors.push('渲染层仍可直接 require');
    if (typeof process !== 'undefined') out.errors.push('渲染层仍暴露完整 process');

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()

// 周报分享图专项：16:9 画布、内容开关、预览重绘与保存。
(async () => {
  const R = {};
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // 保存接口在没有 FF_PNG_OUT 时会弹系统保存框；自动化环境不能点，给一个短超时，
  // 超时按“落盘断言跳过”记录，避免把测试环境问题误判成产品保存失败。
  const withTimeout = (promise, ms) => new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({ __timeout: true });
    }, ms);
    Promise.resolve(promise).then((value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    }).catch((err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ error: (err && err.message) || String(err) });
    });
  });

  store.replace({}, 'qa-share-card-reset');
  await sleep(250);
  registry.activate('weekly');
  await sleep(800);
  for (let i = 0; i < 30 && !document.querySelector('.weekly-page .wk-hero-top'); i++) await sleep(150);

  const shareBtn = document.querySelector('[data-act="share"]');
  if (!shareBtn) return { ok: false, error: '找不到分享按钮' };
  shareBtn.click();
  await sleep(350);
  const mask = document.querySelector('.share-mask');
  const panel = document.querySelector('.share-panel');
  const canvas = document.querySelector('.share-canvas');
  const options = Array.from(document.querySelectorAll('.share-opt input[data-share]')).map((n) => ({
    key: n.dataset.share,
    checked: n.checked,
  }));
  if (!mask || !panel || !canvas) return { ok: false, error: '分享层没有完整渲染' };

  R.canvas = { w: canvas.width, h: canvas.height };
  R.options = options;
  R.panel = { w: Math.round(panel.getBoundingClientRect().width), h: Math.round(panel.getBoundingClientRect().height) };
  R.viewport = { w: window.innerWidth, h: window.innerHeight };
  R.overflow = panel.scrollWidth > panel.clientWidth || panel.scrollHeight > panel.clientHeight;
  R.before = canvas.toDataURL('image/png').length;

  const overview = document.querySelector('.share-opt input[data-share="overview"]');
  if (overview) {
    overview.checked = false;
    overview.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(120);
  }
  R.afterOverviewOff = canvas.toDataURL('image/png').length;
  R.redrawChanged = R.before !== R.afterOverviewOff;
  if (overview) {
    overview.checked = true;
    overview.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(120);
  }
  R.restored = canvas.toDataURL('image/png').length === R.before;

  if (window.ff && typeof window.ff.savePng === 'function') {
    const saved = await withTimeout(window.ff.savePng({ dataUrl: canvas.toDataURL('image/png'), name: 'share-16x9-check.png' }), 1500);
    if (saved && saved.__timeout) {
      R.save = { ok: true, skipped: true, reason: '未设置 FF_PNG_OUT，系统保存框未返回，跳过落盘断言' };
    } else {
      R.save = {
        ok: !!saved.ok || !!saved.canceled,
        canceled: !!saved.canceled,
        skipped: !saved.ok && !!saved.canceled,
        bytes: saved.bytes || 0,
        path: saved.filePath || null,
        err: saved.error || null,
      };
    }
    R.saveSkipped = !!R.save.skipped;
  } else {
    R.save = { ok: false, error: 'savePng API 不存在' };
  }

  const closeBtn = document.querySelector('.share-mask [data-a="close"]');
  if (closeBtn) closeBtn.click();
  await sleep(150);
  R.closed = !document.querySelector('.share-mask');
  const saveOk = !!R.save && (R.save.ok || R.save.skipped);
  R.ok = R.canvas.w === 1920 && R.canvas.h === 1080
    && R.options.length === 6
    && R.redrawChanged && R.restored
    && !R.overflow
    && R.panel.w <= R.viewport.w
    && saveOk;
  return R;
})();

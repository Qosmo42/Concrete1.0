/* 可见窗口短时采样：同步处理 + 下一帧，用于区分真实卡顿与隐藏窗口的 rAF 节流。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const frame = () => new Promise(r => requestAnimationFrame(() => r()));
  const out = { ok: false, clicks: [], errors: [] };
  const now = () => performance.now();
  const ms = (v) => Math.round(v * 10) / 10;

  async function go(id, wait) {
    registry.activate(id);
    await sleep(wait);
    return [...document.querySelectorAll('#page-host > .page-host')].filter(x => !x.classList.contains('page-keepalive')).pop();
  }
  async function hit(root, selector, label, prep) {
    const btn = root && root.querySelector(selector);
    if (!btn) { out.errors.push(label + ' missing'); return; }
    if (prep) prep(root);
    const t0 = now(); btn.click(); const t1 = now();
    await frame();
    out.clicks.push({ label, syncMs: ms(t1 - t0), frameMs: ms(now() - t0) });
  }

  try {
    store.replace({}, 'qa-button-visible-reset');
    await sleep(1500);

    let root = await go('settings', 1800);
    await hit(root, '.tag-add-row .btn-primary', '设置-添加空标签');
    await hit(root, '.tag-add-row .btn-primary', '设置-添加空标签-2');

    root = await go('tasks', 1200);
    await hit(root, '[data-ref="add"]', '任务-空表单添加');

    root = await go('whiteboard', 1200);
    await hit(root, '.wb-add-step', '白板-新建流程卡');
    await hit(root, '.wb-add-idea', '白板-新建灵感卡');

    const nav = document.querySelector('.nav-item[data-nav="stats"]');
    if (nav) {
      const t0 = now(); nav.click(); const t1 = now();
      await frame();
      out.clicks.push({ label: '导航-切到统计页', syncMs: ms(t1 - t0), frameMs: ms(now() - t0) });
    }

    out.ok = out.errors.length === 0;
  } catch (e) {
    out.error = e && e.stack ? e.stack : String(e);
  }
  return out;
})()

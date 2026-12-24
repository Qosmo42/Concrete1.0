/* 可见窗口全量按钮审计：13 页切换 + 常见新建/增加/编辑/弹窗入口。
   同步耗时看主线程工作量，下一帧看实际绘制延迟。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const frame = () => new Promise(r => requestAnimationFrame(() => r()));
  const out = { ok: false, pages: [], clicks: [], errors: [] };
  const now = () => performance.now();
  const ms = (v) => Math.round(v * 10) / 10;

  async function page(id, wait) {
    registry.activate(id);
    await sleep(wait || 700);
    return [...document.querySelectorAll('#page-host > .page-host')].filter(x => !x.classList.contains('page-keepalive')).pop();
  }
  async function hit(root, selector, label, prep) {
    const btn = root && root.querySelector(selector);
    if (!btn) { out.errors.push(label + ' missing ' + selector); return; }
    if (prep) prep(root);
    const t0 = now(); btn.click(); const t1 = now();
    await frame();
    out.clicks.push({ label, syncMs: ms(t1 - t0), frameMs: ms(now() - t0) });
    await sleep(120);
  }

  try {
    store.replace({}, 'qa-button-all-reset');
    await sleep(1400);

    // 页面切换（含首次装配）
    for (const id of registry.list().map(d => d.id)) {
      const t0 = now();
      registry.activate(id);
      const t1 = now();
      out.pages.push({ id, syncMs: ms(t1 - t0) });
      await sleep(id === 'weather' ? 2500 : id === 'noise' ? 1200 : 700);
    }

    // 常用入口
    let root = await page('tasks', 900);
    await hit(root, '[data-act="edit"]', '任务-编辑设置');
    document.querySelector('#dialog-host [data-ref="cancel"], #dialog-host .btn-ghost')?.click();
    await sleep(150);

    root = await page('notes', 800);
    await hit(root, '[data-act="edit"]', '便签-编辑');
    document.querySelector('#dialog-host .btn-ghost')?.click();
    await sleep(150);

    root = await page('ddl', 800);
    await hit(root, '[data-act="edit"]', '倒数日-修改');
    document.querySelector('#dialog-host .btn-ghost')?.click();
    await sleep(150);

    root = await page('pomodoro', 900);
    await hit(root, '[data-ref="manualAdd"]', '专注-补记');

    root = await page('weekly', 800);
    await hit(root, '[data-act="share"]', '周报-生成分享卡');
    document.querySelector('.share-mask, .share-close')?.click();
    await sleep(200);

    root = await page('catalog', 800);
    await hit(root, '.cat-card', '图鉴-打开详情');
    document.querySelector('.detail-close')?.click();

    root = await page('toolkit', 800);
    await hit(root, '.tarot-open-btn', '小工具-塔罗选择页');
    document.querySelector('.tarot-close')?.click();

    root = await page('whiteboard', 900);
    await hit(root, '.wb-add-step', '白板-新建流程卡');
    await hit(root, '.wb-add-idea', '白板-新建灵感卡');
    await hit(root, '.wb-tab-add', '白板-新建白板');

    out.ok = out.errors.length === 0;
  } catch (e) {
    out.error = e && e.stack ? e.stack : String(e);
  }
  return out;
})()

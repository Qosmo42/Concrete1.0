/* 聚焦审计：设置页“添加”按钮、任务/便签/倒数日新建、页面二次切换。
   分开记录同步处理与下一帧，避免把页面后台水合算进按钮本身。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const frame = () => new Promise(r => requestAnimationFrame(() => r()));
  const out = { ok: false, clicks: [], pages: [], errors: [] };
  const now = () => performance.now();

  async function settlePage(id, ms) {
    registry.activate(id);
    await sleep(ms);
    return [...document.querySelectorAll('#page-host > .page-host')].filter(x => !x.classList.contains('page-keepalive')).pop();
  }

  async function clickRef(root, selector, label, prep) {
    const btn = root && root.querySelector(selector);
    if (!btn) { out.errors.push(label + ' missing ' + selector); return; }
    if (prep) prep(root);
    const t0 = now();
    btn.click();
    const t1 = now();
    await frame();
    const t2 = now();
    out.clicks.push({ label, syncMs: Math.round((t1 - t0) * 10) / 10, frameMs: Math.round((t2 - t0) * 10) / 10 });
  }

  try {
    store.replace({}, 'qa-button-focus-reset');
    await sleep(1600);

    // 页面二次切换：先预热一遍，再逐页记录第二遍的同步耗时。
    for (const id of registry.list().map(d => d.id)) registry.activate(id);
    await sleep(1200);
    for (const id of registry.list().map(d => d.id)) {
      const t0 = now();
      registry.activate(id);
      const t1 = now();
      out.pages.push({ id, syncMs: Math.round((t1 - t0) * 10) / 10 });
      await sleep(200);
    }

    // 设置页充分稳定后再点“添加空标签”
    let root = await settlePage('settings', 2600);
    for (let i = 0; i < 3; i++) await clickRef(root, '.tag-add-row .btn-primary', '设置-添加空标签-' + (i + 1));
    root = await settlePage('settings', 1200);
    await clickRef(root, '.tag-add-row .btn-primary', '设置-添加空标签-稳定后');

    // 实际新增一条标签，再删除它
    root = await settlePage('settings', 1200);
    const tagInput = root.querySelector('.tag-input');
    if (tagInput) {
      tagInput.value = '审计标签';
      const t0 = now();
      root.querySelector('.tag-add-row .btn-primary').click();
      const t1 = now();
      await frame();
      const t2 = now();
      out.clicks.push({ label: '设置-实际添加标签', syncMs: Math.round((t1 - t0) * 10) / 10, frameMs: Math.round((t2 - t0) * 10) / 10 });
    }
    const chips = root.querySelectorAll('.tag-chip');
    if (chips.length) {
      const del = chips[chips.length - 1].querySelector('button');
      if (del) {
        const t0 = now(); del.click(); const t1 = now();
        await frame();
        out.clicks.push({ label: '设置-删除标签', syncMs: Math.round((t1 - t0) * 10) / 10, frameMs: Math.round((t1 - t0) * 10) / 10 });
      }
    }

    // 任务真实新增一条，再删掉
    root = await settlePage('tasks', 1200);
    const taskTitle = root.querySelector('[data-ref="title"]');
    if (taskTitle) {
      taskTitle.value = '性能审计任务';
      const t0 = now(); root.querySelector('[data-ref="add"]').click(); const t1 = now();
      await frame();
      out.clicks.push({ label: '任务-实际添加', syncMs: Math.round((t1 - t0) * 10) / 10, frameMs: Math.round((performance.now() - t0) * 10) / 10 });
    }

    // 便签真实新增一条
    root = await settlePage('notes', 1200);
    const noteInput = root.querySelector('[data-ref="input"]');
    if (noteInput) {
      noteInput.value = '性能审计便签';
      const t0 = now(); root.querySelector('[data-ref="add"]').click(); const t1 = now();
      await frame();
      out.clicks.push({ label: '便签-实际存下', syncMs: Math.round((t1 - t0) * 10) / 10, frameMs: Math.round((performance.now() - t0) * 10) / 10 });
    }

    // 倒数日真实新增一条
    root = await settlePage('ddl', 1200);
    const ddlTitle = root.querySelector('[data-ref="title"]');
    if (ddlTitle) {
      ddlTitle.value = '性能审计日期';
      const t0 = now(); root.querySelector('[data-ref="add"]').click(); const t1 = now();
      await frame();
      out.clicks.push({ label: '倒数日-实际添加', syncMs: Math.round((t1 - t0) * 10) / 10, frameMs: Math.round((performance.now() - t0) * 10) / 10 });
    }

    // 白板新增两张卡与一张板
    root = await settlePage('whiteboard', 1400);
    if (root) {
      const t0 = now(); root.querySelector('.wb-add-step').click(); const t1 = now();
      await frame();
      out.clicks.push({ label: '白板-新建流程卡', syncMs: Math.round((t1 - t0) * 10) / 10, frameMs: Math.round((performance.now() - t0) * 10) / 10 });
      const t2 = now(); root.querySelector('.wb-add-idea').click(); const t3 = now();
      await frame();
      out.clicks.push({ label: '白板-新建灵感卡', syncMs: Math.round((t3 - t2) * 10) / 10, frameMs: Math.round((performance.now() - t2) * 10) / 10 });
      const t4 = now(); root.querySelector('.wb-tab-add').click(); const t5 = now();
      await frame();
      out.clicks.push({ label: '白板-新建白板', syncMs: Math.round((t5 - t4) * 10) / 10, frameMs: Math.round((performance.now() - t4) * 10) / 10 });
    }

    out.ok = out.errors.length === 0;
  } catch (e) {
    out.error = e && e.stack ? e.stack : String(e);
  }
  return out;
})()

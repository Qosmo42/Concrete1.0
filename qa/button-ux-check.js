/* 按钮交互优化专项：白板工具栏顺序、图鉴卡片不重建、设置标签连续添加、导航语义。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const frame = () => new Promise(r => requestAnimationFrame(() => r()));
  const results = [];
  const errors = [];
  function check(name, ok, detail) { results.push({ name, ok: !!ok, detail }); if (!ok) errors.push({ name, detail }); }
  const pageOf = () => [...document.querySelectorAll('#page-host > .page-host')].find(x => !x.classList.contains('page-keepalive'));
  async function go(id, wait = 700) {
    registry.activate(id);
    await sleep(wait);
    return pageOf();
  }

  try {
    store.replace({}, 'qa-button-ux');
    store.commit('qa:seed', (d) => {
      d.tasks = [{ id: 'qa_btn_task', title: '按钮审计任务', tag: '默认', done: false, createdAt: Date.now(), doneAt: 0, estPomodoros: 1, focusMin: 0, roundsPerLong: 0, note: '', planDate: '' }];
      d.notes = [{ id: 'qa_btn_note', text: '按钮审计便签', pinned: false, createdAt: Date.now(), updatedAt: Date.now() }];
      d.garden = { collection: [], current: null, decor: [] };
    });
    await sleep(1400);

    // 1) 白板工具栏：流程卡在前、灵感卡在后；两个按钮都能建卡
    const wb = await go('whiteboard', 900);
    const toolbar = wb.querySelectorAll('.wb-toolbar-main .btn');
    const addStep = toolbar[0];
    const addIdea = toolbar[1];
    check('whiteboard-toolbar-step-first', !!addStep && addStep.classList.contains('wb-add-step'), addStep && addStep.textContent);
    check('whiteboard-toolbar-idea-second', !!addIdea && addIdea.classList.contains('wb-add-idea'), addIdea && addIdea.textContent);
    if (addStep && addIdea) {
      const t0 = performance.now(); addStep.click(); await frame();
      const stepMs = performance.now() - t0;
      await sleep(250);
      addIdea.click(); await sleep(250);
      const nodes = wb.querySelectorAll('.wb-node');
      check('whiteboard-both-add-work', nodes.length === 2 && nodes[0].classList.contains('is-step') && nodes[1].classList.contains('is-idea'),
        [nodes.length, nodes[0] && nodes[0].className, nodes[1] && nodes[1].className]);
      check('whiteboard-add-step-fast', stepMs < 40, Math.round(stepMs * 10) / 10);
    }

    // 2) 图鉴：点卡片只更新选中态与详情，不重建整张网格
    const cat = await go('catalog', 900);
    const grid = cat.querySelector('.cat-grid');
    const cardsBefore = Array.from(grid.querySelectorAll('.cat-card'));
    check('catalog-grid-ready', cardsBefore.length >= 4, cardsBefore.length);
    const first = cardsBefore[0];
    first.click(); await sleep(180);
    check('catalog-first-selected', first.classList.contains('is-selected') && !!cat.querySelector('.detail-name'), cat.querySelector('.detail-name')?.textContent);
    const second = cardsBefore[1];
    const t0 = performance.now();
    second.click();
    const syncMs = performance.now() - t0;
    await frame();
    const frameMs = performance.now() - t0;
    check('catalog-grid-node-survives', grid.isConnected && second.isConnected && Array.from(grid.querySelectorAll('.cat-card')).length === cardsBefore.length,
      [grid.isConnected, second.isConnected, grid.querySelectorAll('.cat-card').length]);
    check('catalog-selected-switch', second.classList.contains('is-selected') && !first.classList.contains('is-selected'),
      [first.className, second.className]);
    check('catalog-detail-updated', !!cat.querySelector('.detail-name'), cat.querySelector('.detail-name')?.textContent);
    check('catalog-click-fast', syncMs < 10 && frameMs < 20, { syncMs: Math.round(syncMs * 10) / 10, frameMs: Math.round(frameMs * 10) / 10 });

    // 3) 设置标签：一次保存只走数据事件；添加后焦点回到新输入框
    const set = await go('settings', 900);
    const input = set.querySelector('.tag-input');
    check('settings-tag-input', !!input, !!input);
    if (input) {
      input.value = 'QA标签';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      set.querySelector('.tag-add-row .btn-primary').click();
      await sleep(40);
      const tags = store.get().settings.tags;
      check('settings-tag-saved', tags.includes('QA标签'), tags);
      check('settings-tag-focus-back', document.activeElement === set.querySelector('.tag-input'), document.activeElement && document.activeElement.className);
    }

    // 4) 当前导航按钮有 aria-current，所有按钮都是 type=button
    const nav = document.querySelector('.nav-item.is-active');
    check('nav-aria-current', !!nav && nav.getAttribute('aria-current') === 'page', nav && nav.getAttribute('aria-current'));
    const missingType = Array.from(document.querySelectorAll('button')).filter(b => b.getAttribute('type') !== 'button');
    check('all-buttons-type-button', missingType.length === 0, missingType.slice(0, 5).map(b => b.outerHTML.slice(0, 80)));

    return { ok: errors.length === 0, count: results.length, passed: results.filter(r => r.ok).length, results, errors };
  } catch (e) {
    return { ok: false, results, errors, error: e && e.stack ? e.stack : String(e) };
  }
})()

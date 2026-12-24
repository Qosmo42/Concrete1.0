/* -51 专项：今日分类占比、日历当日任务图、休息两段语义、花园截图 */
(async () => {
  const { store, timer, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 12000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(150);
    }
    return null;
  };
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail = '') => out.checks.push({ name, pass: !!pass, detail });

  try {
    store.replace({}, 'qa-r51-reset');
    await sleep(400);

    // ---------- 1. 今日分类占比 ----------
    const now = new Date();
    const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const mk = (id, startHour, min, taskId, title, tag) => ({
      id, start: day0 + startHour * 3600000, end: day0 + startHour * 3600000 + min * 60000,
      min, mode: 'pomodoro', kind: 'focus', taskId, taskTitle: title, tag, completed: true,
    });
    store.commit('qa-r51-tasks', (d) => {
      d.tasks.push({ id: 'qaA', title: '改论文第三节', tag: '论文', done: false, createdAt: Date.now(), doneAt: null, estPomodoros: 2, note: '' });
      d.tasks.push({ id: 'qaB', title: '做催化剂实验', tag: '实验', done: false, createdAt: Date.now(), doneAt: null, estPomodoros: 2, note: '' });
      d.sessions.push(mk('qaS1', 9, 25, 'qaA', '改论文第三节', '论文'));
      d.sessions.push(mk('qaS2', 10, 50, 'qaB', '做催化剂实验', '实验'));
      d.sessions.push(mk('qaS3', 14, 25, 'qaA', '改论文第三节', '论文'));
    });
    const navOk = registry.activate('stats');
    await sleep(1600);
    const rngWrap = document.querySelector('[data-ref="donutRange"]');
    const rangeTexts = rngWrap ? [...rngWrap.querySelectorAll('button')].map(b => b.textContent.trim()) : [];
    check('donut-four-ranges', navOk && rangeTexts.join('|') === '今日|本月|本季|今年', rangeTexts);
    const todayBtn = rngWrap ? [...rngWrap.querySelectorAll('button')].find(b => b.dataset.rg === 'today') : null;
    if (todayBtn) todayBtn.click();
    await sleep(500);
    const centerText = document.querySelector('[data-ref="donutRing"] .donut-center')
      ? document.querySelector('[data-ref="donutRing"] .donut-center').textContent : '';
    check('donut-today-label', centerText.includes('今日专注'), centerText);
    check('donut-today-total', centerText.includes('1h40m'), centerText);
    const legendText = document.querySelector('[data-ref="donutLegend"]') ? document.querySelector('[data-ref="donutLegend"]').textContent : '';
    check('donut-today-data', legendText.includes('论文') && legendText.includes('实验'), legendText.slice(0, 160));

    // ---------- 2. 日历当日任务统计图（日历已独立成页） ----------
    registry.activate('calendar');
    await sleep(1200);
    const todayCell = document.querySelector('.cal-cell.is-today');
    // 今天默认就是选中态，再点一次是「取消选中」——只在没选中时才点
    if (todayCell && !todayCell.classList.contains('is-selected')) todayCell.click();
    await sleep(600);
    const tlStage = document.querySelector('.tl-stage');
    const tlBlocks = tlStage ? [...tlStage.querySelectorAll('.tl-block.tl-focus')] : [];
    const tlText = (document.querySelector('.tl-sum') || {}).textContent || '';
    const blockText = tlBlocks.map(b => b.textContent).join(' | ');
    check('cal-timeline-visible', !!tlStage && tlBlocks.length === 3, tlBlocks.length);
    check('cal-timeline-sum', tlText.includes('3 段专注') && /1 ?(小时|h) ?40/.test(tlText), tlText.slice(0, 120));
    check('cal-timeline-names', blockText.includes('改论文第三节') && blockText.includes('做催化剂实验'), blockText.slice(0, 200));

    // ---------- 3. 休息两段语义 ----------
    store.commit('qa-r51-clean-sessions', (d) => { d.sessions = []; });
    await sleep(200);
    timer.startBreak();
    await sleep(250);
    const beforeSkip = timer.snapshot();
    timer.skipBreak();
    await sleep(250);
    const afterSkip = timer.snapshot();
    check('skip-starts-focus', beforeSkip.kind === 'break' && afterSkip.kind === 'focus'
      && afterSkip.status === 'running' && afterSkip.remainMs > 0, { beforeSkip, afterSkip });

    timer.startBreak();
    await sleep(250);
    const beforeTerm = timer.snapshot();
    const sessionCountBefore = store.get().sessions.length;
    timer.terminate();
    await sleep(250);
    const afterTerm = timer.snapshot();
    check('terminate-idle-focus', beforeTerm.kind === 'break' && afterTerm.kind === 'focus' && afterTerm.status === 'idle', { beforeTerm, afterTerm });
    check('terminate-no-record', store.get().sessions.length === sessionCountBefore, store.get().sessions.length);

    // ---------- 4. 花园分享截图 ----------
    store.commit('qa-r51-garden', (d) => {
      const ids = ['summer_仙人掌球', 'summer_蒲公英丛', 'summer_蓝果荆棘', 'summer_西瓜禾', 'summer_蝴蝶兰', 'summer_辣椒丛'];
      d.garden.collection = ids.map((id, i) => ({ speciesId: id, count: 1, firstAt: 1 + i, lastAt: 1 + i, totalMin: 120 }));
      d.garden.decor = ids.map((id, i) => id + '#0');
      d.garden.slots = { flower: {}, tree: {} };
      ids.forEach((id, i) => { d.garden.slots.flower[id + '#0'] = i * 3 + 2; });
      d.settings.ui.gardenTab = 'flower';
    });
    registry.activate('forest');
    await sleep(2400);
    const shareBtn = document.querySelector('[data-ref="gardenShare"]');
    check('garden-share-button', !!shareBtn, shareBtn ? shareBtn.textContent.trim() : '');
    if (shareBtn) shareBtn.click();
    const panel = await waitFor(() => document.querySelector('.garden-share-mask .garden-share-preview img'), 5000);
    const preview = document.querySelector('.garden-share-preview img');
    if (preview) await waitFor(() => preview.complete && preview.naturalWidth > 0, 4000);
    const previewSrc = preview ? preview.src : '';
    check('garden-preview', !!panel, previewSrc.slice(0, 40));
    check('garden-preview-size', preview && preview.naturalWidth > 300 && preview.naturalHeight > 150,
      preview ? [preview.naturalWidth, preview.naturalHeight] : null);
    const stampVisible = !!document.querySelector('.garden-share-stamp');
    check('garden-clean-capture', !stampVisible, stampVisible);
    const saveBtn = [...document.querySelectorAll('.garden-share-panel-actions button')]
      .find(b => b.textContent.trim() === '保存图片');
    check('garden-save-button', !!saveBtn, saveBtn ? saveBtn.textContent : '');
    if (saveBtn) saveBtn.click();
    // 自动化环境里 savePng 常返回 canceled（没有系统对话框），此时面板按设计保持打开；
    // 再点「稍后再说」必须能关掉，这才是这条要验证的可关闭性。
    let closed = await waitFor(() => !document.querySelector('.garden-share-mask'), 4000);
    if (!closed) {
      const later = [...document.querySelectorAll('.garden-share-panel-actions button')]
        .find(b => b.textContent.trim() === '稍后再说');
      if (later) later.click();
      closed = await waitFor(() => !document.querySelector('.garden-share-mask'), 3000);
    }
    check('garden-save-closes', !!closed, !!closed);
    out.ok = out.checks.every(c => c.pass);
  } catch (e) {
    out.errors.push(e && e.stack ? e.stack : String(e));
  }
  return out;
})();

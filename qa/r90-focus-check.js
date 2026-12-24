/* R90 专注模式回归：入口、沉浸层、计时联动、阶段放大淡出过渡、空状态、Esc；R96 浅色柔光背景 + 左上任务名 */
(async () => {
  const ff = window.__ff;
  const P = await import('app://local/data/plants.js');
  const T = await import('app://local/core/time.js');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // 窗口被别的程序挡住时 Electron 会限帧，颜色过渡 / 计时刷新会慢几拍，检查改成轮询
  const waitFor = async (fn, ms = 5000, step = 120) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (fn()) return true;
      await sleep(step);
    }
    return false;
  };
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  const root = () => document.querySelector('.focus-mode');

  try {
    // ---------- 入口 ----------
    const full = document.querySelector('#sidebar .sidebar-foot #sidebarFull');
    const focus = document.querySelector('#sidebar .sidebar-foot #sidebarFocus');
    check('sidebar-full-present', !!full, !!full);
    check('sidebar-full-icon-only', !!full && (full.textContent || '').trim() === '' && !!full.querySelector('svg'),
      full && (full.textContent || '').trim());
    check('sidebar-full-label-kept-in-title', !!full && /全屏/.test(full.title || '') && /全屏/.test(full.getAttribute('aria-label') || ''),
      full && full.title);
    check('sidebar-focus-present', !!focus, !!focus);
    check('sidebar-focus-next-to-full', !!focus && focus.parentElement === full.parentElement
      && full.parentElement.classList.contains('sidebar-foot-acts'), focus && focus.parentElement.className);
    check('sidebar-focus-icon', !!focus && !!focus.querySelector('svg'), !!focus && focus.innerHTML.length);

    // ---------- 打开 ----------
    const plant = P.plantById('spring_玫瑰');
    const cakeNames = ['五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];
    check('cake-tree-en-month-index', cakeNames.every((n, i) => {
      const p = P.plantById('special_' + n + '蛋糕树');
      return !!p && p.en === 'Month ' + (i + 5) + ' Cake Tree';
    }), cakeNames.map((n) => P.plantById('special_' + n + '蛋糕树')?.en).join(' / '));
    const base = ff.store.get();
    const now = Date.now();
    const qaTask = { id: 'r95-focus-task', title: '专注任务名验收', done: false, createdAt: now, updatedAt: now };
    ff.store.replace({
      ...base,
      tasks: [qaTask, ...(Array.isArray(base.tasks) ? base.tasks : [])],
      garden: {
        ...base.garden,
        current: {
          speciesId: plant.id,
          minutes: 96,
          growMin: plant.growMin,
          plantedAt: now - 3 * 86400000,
          deadlineAt: now + 86400000,
          mode: 'normal',
          lastAt: now,
        },
      },
    });
    ff.timer.setTask(qaTask.id);
    // 手动选过的背景会留在 localStorage 里，回归先清掉，按季节默认（草地晨光）来验
    try { localStorage.removeItem('yantu.focus.scene'); } catch (e) { /* 忽略 */ }
    focus.click();
    await sleep(350);

    const el = root();
    check('overlay-exists', !!el, !!el);
    check('overlay-open', !!el && el.dataset.open === '1' && el.getAttribute('aria-hidden') === 'false',
      el && el.dataset.open + '/' + el.getAttribute('aria-hidden'));
    check('overlay-inert-shell', document.getElementById('shell').hasAttribute('inert'), document.getElementById('shell').outerHTML.slice(0, 60));
    check('focus-btn-on', focus.classList.contains('is-on') && focus.getAttribute('aria-pressed') === 'true', focus.className);

    const stage = P.stageIndexOf(96, plant.growMin, P.stageCountOf(plant));
    check('plant-id', el.dataset.plant === plant.id, el.dataset.plant);
    check('plant-stage', el.dataset.stage === String(stage), el.dataset.stage + '/' + stage);
    check('plant-art', el.dataset.src === P.stageArtOf(plant, stage), el.dataset.src);
    check('stage-tag', /玫瑰/.test(el.querySelector('.fm-tag').textContent) && /96 \/ 180 分钟/.test(el.querySelector('.fm-tag').textContent), el.querySelector('.fm-tag').textContent);
    // ---------- 场景背景：四张横版插画 + 双层交叉淡入 + 光影 ----------
    const sceneImgs = Array.from(el.querySelectorAll('.fm-scenes > .fm-scene'));
    check('scene-two-layers', sceneImgs.length === 2, String(sceneImgs.length));
    check('scene-default-meadow', el.dataset.scene === 'meadow', el.dataset.scene);
    const onImg = sceneImgs.filter((i) => i.classList.contains('is-on'));
    check('scene-one-visible', onImg.length === 1, onImg.map((i) => i.getAttribute('src')).join(','));
    check('scene-src-webp', /assets\/focus\/scene_meadow\.webp$/.test(onImg[0] && onImg[0].getAttribute('src') || ''),
      onImg[0] && onImg[0].getAttribute('src'));
    check('scene-image-loaded', (onImg[0] && onImg[0].naturalWidth || 0) >= 1920, onImg[0] && onImg[0].naturalWidth);
    check('scene-no-legacy-gradient', !el.querySelector('.fm-sky') && !el.querySelector('.fm-aurora') && !el.querySelector('.fm-blob'),
      'legacy nodes');
    check('scene-light-layer', !!el.querySelector('.fm-light .fm-light-patch') && el.querySelectorAll('.fm-mote').length > 0,
      el.querySelectorAll('.fm-mote').length + ' motes');
    check('scene-no-fake-rays', !el.querySelector('.fm-rays') && !el.querySelector('.fm-ray'),
      el.querySelectorAll('.fm-ray').length + ' rays');

    // 右上角背景按钮 + 2×2 面板
    const bgBtn = el.querySelector('.fm-top-acts .fm-bg');
    const picker = el.querySelector('.fm-scene-picker');
    check('scene-button-present', !!bgBtn && !!bgBtn.querySelector('svg'), !!bgBtn);
    check('scene-picker-closed', !!picker && picker.hidden === true, picker && picker.hidden);
    bgBtn.click();
    await sleep(260);
    check('scene-picker-opens', picker.hidden === false && bgBtn.getAttribute('aria-expanded') === 'true',
      picker.hidden + '/' + bgBtn.getAttribute('aria-expanded'));
    check('scene-picker-four', picker.querySelectorAll('.fm-scene-opt').length === 4, String(picker.querySelectorAll('.fm-scene-opt').length));
    const marked = picker.querySelector('.fm-scene-opt.is-on');
    check('scene-picker-marks-current', picker.querySelectorAll('.fm-scene-opt.is-on').length === 1
      && marked && marked.dataset.scene === 'meadow', marked && marked.dataset.scene);

    // 切到海底静水：交叉淡入、配色换浅字、写进 localStorage、面板自收
    picker.querySelector('.fm-scene-opt[data-scene="underwater"]').click();
    const sceneApplied = await waitFor(() => el.dataset.scene === 'underwater', 5000);
    check('scene-switch-applied', !!sceneApplied, el.dataset.scene);
    // 交叉淡入期间前后两层会同时带 is-on（旧图还在淡出），要等过渡收尾再断言
    const oneOn = await waitFor(() => el.querySelectorAll('.fm-scene.is-on').length === 1, 2500);
    check('scene-switch-one-on', !!oneOn, String(el.querySelectorAll('.fm-scene.is-on').length));
    const inkOk = await waitFor(() => /238, 248, 255/.test(getComputedStyle(el.querySelector('.fm-clock')).color));
    check('scene-switch-ink', inkOk, getComputedStyle(el.querySelector('.fm-clock')).color);
    check('scene-switch-persist', localStorage.getItem('yantu.focus.scene') === 'underwater', localStorage.getItem('yantu.focus.scene'));
    check('scene-picker-autoclose', picker.hidden === true, picker.hidden);

    // 点空白收面板；Esc 只收面板不退出专注
    bgBtn.click();
    await sleep(240);
    el.querySelector('.fm-clock').click();
    await sleep(240);
    check('scene-picker-blank-close', picker.hidden === true, picker.hidden);
    bgBtn.click();
    await sleep(240);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(240);
    check('scene-picker-esc-close', picker.hidden === true && el.dataset.open === '1', picker.hidden + '/' + el.dataset.open);

    // 换回草地晨光，后面的检查和截图保持默认场景
    bgBtn.click();
    await sleep(220);
    picker.querySelector('.fm-scene-opt[data-scene="meadow"]').click();
    await sleep(1300);

    const taskNode = el.querySelector('.fm-task');
    check('task-name-top-left', !!taskNode && taskNode.hidden === false
      && /专注任务名验收/.test(taskNode.textContent)
      && taskNode.parentElement.classList.contains('fm-top-left')
      && /当前任务/.test(taskNode.querySelector('.fm-task-label').textContent),
      taskNode && taskNode.parentElement.className + '/' + taskNode.textContent.trim());
    const taskStyle = getComputedStyle(taskNode);
    check('task-no-frame', parseFloat(taskStyle.borderTopWidth) === 0
      && taskStyle.backgroundColor === 'rgba(0, 0, 0, 0)'
      && taskStyle.boxShadow === 'none'
      && !String(taskStyle.backdropFilter || taskStyle.webkitBackdropFilter || 'none').includes('blur'),
      [taskStyle.borderTopWidth, taskStyle.backgroundColor, taskStyle.boxShadow, taskStyle.backdropFilter].join(' / '));
    const tagNode = el.querySelector('.fm-tag');
    check('task-align-tag', Math.abs(taskNode.getBoundingClientRect().left - tagNode.getBoundingClientRect().left) <= 1,
      Math.round(taskNode.getBoundingClientRect().left) + '/' + Math.round(tagNode.getBoundingClientRect().left));
    const artBox = el.querySelector('.fm-art-stack').getBoundingClientRect();
    check('plant-shrunk', artBox.width > 0 && artBox.width <= 300,
      Math.round(artBox.width) + 'px');
    const stackNode = el.querySelector('.fm-art-stack');
    const ground = stackNode.querySelector('.fm-ground');
    const land = stackNode.querySelector('.fm-land');
    const sway = stackNode.querySelector('.fm-art-sway');
    // 2.5.10 起脚下多了一层「土地」贴片：顺序是 土地 → 光池 → 立绘
    check('ground-present', !!ground && !!land && stackNode.firstElementChild === land
      && ground === land.nextElementSibling && !!sway && ground.nextElementSibling === sway
      && !!ground.querySelector('.fm-ground-bed') && !!ground.querySelector('.fm-ground-grass'),
      [stackNode.firstElementChild && stackNode.firstElementChild.className, ground && ground.className,
        ground && ground.nextElementSibling && ground.nextElementSibling.className].join(' / '));
    check('ground-under-plant', !!ground && ground.getBoundingClientRect().width > 0
      && ground.getBoundingClientRect().top <= stackNode.querySelector('.fm-art').getBoundingClientRect().bottom,
      ground && Math.round(ground.getBoundingClientRect().width) + 'px');

    // ---------- 计时联动 ----------
    const zone = el.querySelector('.fm-clock-zone');
    const primary = zone.querySelector('.fm-btn.is-primary');
    const stopBtn = zone.querySelectorAll('.fm-btn')[1];
    check('primary-idle-text', /开始专注/.test(primary.textContent), primary.textContent);
    check('stop-hidden-idle', stopBtn.hidden === true, 'hidden=' + stopBtn.hidden);

    const clockEl = el.querySelector('.fm-clock');
    const s0 = ff.timer.snapshot();
    check('clock-matches-timer', clockEl.textContent === T.fmtClock(Math.max(0, s0.remainMs)), clockEl.textContent + '/' + T.fmtClock(Math.max(0, s0.remainMs)));

    primary.click();
    await sleep(500);
    check('timer-started', ff.timer.snapshot().status === 'running', ff.timer.snapshot().status);
    check('primary-pause-text', /暂停/.test(primary.textContent), primary.textContent);
    const c1 = clockEl.textContent;
    const tickOk = await waitFor(() => clockEl.textContent !== c1);
    check('clock-ticking', tickOk, c1 + ' -> ' + clockEl.textContent);

    zone.querySelector('.fm-btn.is-primary').click();
    await sleep(200);
    const pausedClock = clockEl.textContent;
    await sleep(900);
    check('timer-paused', ff.timer.snapshot().status === 'paused', ff.timer.snapshot().status);
    check('clock-frozen-when-paused', clockEl.textContent === pausedClock, pausedClock + '/' + clockEl.textContent);
    check('sub-paused', /已暂停/.test(el.querySelector('.fm-sub').textContent), el.querySelector('.fm-sub').textContent);

    // ---------- 结束确认框要盖在沉浸层上面 ----------
    stopBtn.click();
    await sleep(320);
    const dlgHost = document.getElementById('dialog-host');
    check('stop-confirm-visible', dlgHost.hidden === false && !!dlgHost.querySelector('.dialog'), 'hidden=' + dlgHost.hidden);
    const zOverlay = Number(getComputedStyle(el).zIndex);
    const zDialog = Number(getComputedStyle(dlgHost).zIndex);
    check('confirm-above-overlay', zDialog > zOverlay, zOverlay + '/' + zDialog);
    const cancelBtn = dlgHost.querySelector('.dialog-actions .btn-ghost');
    check('confirm-cancel-present', !!cancelBtn, !!cancelBtn);
    if (cancelBtn) cancelBtn.click();
    await sleep(250);
    check('confirm-cancel-keeps-timer', dlgHost.hidden === true && ff.timer.snapshot().status === 'paused', ff.timer.snapshot().status);

    // ---------- 阶段过渡：放大淡出 -> 新图浮现 ----------
    const nextStage = 3;
    check('stage-before-next', stage !== nextStage, stage);
    const cur = ff.store.get().garden.current;
    ff.store.replace({
      ...ff.store.get(),
      garden: { ...ff.store.get().garden, current: { ...cur, minutes: 150 } },
    });
    await sleep(90);
    const leaving = el.querySelectorAll('.fm-art.is-leaving').length;
    const entering = el.querySelectorAll('.fm-art.is-entering').length;
    const during = { leaving, entering, animating: el.dataset.animating, src: el.dataset.src };
    check('transition-leaving', leaving === 1, JSON.stringify(during));
    check('transition-entering', entering === 1, JSON.stringify(during));
    check('transition-flag', el.dataset.animating === '1', JSON.stringify(during));
    check('transition-stage-attr', el.dataset.stage === String(nextStage), el.dataset.stage);

    await sleep(950);
    const alive = Array.from(el.querySelectorAll('.fm-art')).filter((img) => img.getAttribute('src'));
    check('transition-one-image', alive.length === 1, String(alive.length));
    check('transition-final-art', !!alive[0] && alive[0].getAttribute('src') === P.stageArtOf(plant, nextStage), alive[0] && alive[0].getAttribute('src'));
    check('transition-done', el.dataset.animating === '0' && el.querySelectorAll('.is-leaving,.is-entering').length === 0,
      el.dataset.animating + '/' + el.querySelectorAll('.is-leaving,.is-entering').length);
    check('transition-src-attr', el.dataset.src === P.stageArtOf(plant, nextStage), el.dataset.src);

    // ---------- 空状态 ----------
    const keep = ff.store.get().garden.current;
    ff.store.replace({ ...ff.store.get(), garden: { ...ff.store.get().garden, current: null } });
    await sleep(200);
    const empty = el.querySelector('.fm-empty');
    check('empty-visible', empty.hidden === false, 'hidden=' + empty.hidden);
    check('empty-art-hidden', el.querySelector('.fm-art-stack').style.visibility === 'hidden', el.querySelector('.fm-art-stack').style.visibility);
    check('empty-no-plant', el.dataset.plant === '', el.dataset.plant);
    const emptyLine = empty.querySelectorAll('.fm-empty-line');
    check('empty-one-line', emptyLine.length === 1 && /今天的地还空着/.test(emptyLine[0].textContent), emptyLine.length + ':' + (emptyLine[0] ? emptyLine[0].textContent : ''));
    check('empty-no-button', !empty.querySelector('button'), 'btn=' + !!empty.querySelector('button'));
    const eRect = empty.getBoundingClientRect();
    const sRect = el.querySelector('.fm-stage').getBoundingClientRect();
    check('empty-centered', Math.abs((eRect.top + eRect.height / 2) - (sRect.top + sRect.height / 2)) < 3,
      Math.round(eRect.top + eRect.height / 2) + ' vs ' + Math.round(sRect.top + sRect.height / 2));
    ff.store.replace({ ...ff.store.get(), garden: { ...ff.store.get().garden, current: keep } });
    await sleep(150);
    check('empty-recovered', el.querySelector('.fm-empty').hidden === true && el.dataset.plant === plant.id, el.dataset.plant);

    // ---------- Esc 退出 ----------
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(300);
    check('esc-closes', el.dataset.open === '0' && el.getAttribute('aria-hidden') === 'true', el.dataset.open);
    check('esc-unlock-shell', !document.getElementById('shell').hasAttribute('inert'), 'inert');
    check('esc-focus-btn-off', !focus.classList.contains('is-on'), focus.className);
    check('timer-still-paused', ff.timer.snapshot().status === 'paused', ff.timer.snapshot().status);

    // 收尾：本轮计时清掉，别把暂停态留给后续截图
    ff.timer.terminate();
    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()

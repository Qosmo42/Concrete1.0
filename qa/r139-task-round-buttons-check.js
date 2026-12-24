/* 2.5.42 专项：任务行「专注 / 正计时」两个圆形按钮
   覆盖：两个按钮都在、都是 30px 圆形、番茄按钮进入 pomodoro 模式、
   正计时按钮进入 countup 模式并指向该任务、番茄进行中再点正计时被拒绝、
   正计时进行中换任务只拆段不重置模式、已完成任务不显示。 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  const waitFor = async (fn, timeout = 7000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(80);
    }
    return null;
  };
  const pad2 = (n) => String(n).padStart(2, '0');
  const keyOf = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());

  try {
    const { store, registry, timer } = window.__ff;
    const now = Date.now();
    const today = keyOf(new Date());
    const task = (id, title, extra) => Object.assign({
      id, title, tag: '学习', estPomodoros: 1, focusMin: 0, roundsPerLong: 0,
      done: false, createdAt: now, doneAt: null, note: '',
      planDate: today, templateId: null, templateDate: null,
    }, extra || {});

    const seed = JSON.parse(JSON.stringify(store.get()));
    seed.tasks = [
      task('qa-focus-a', '番茄任务'),
      task('qa-focus-b', '正计时任务'),
      task('qa-focus-done', '已完成任务', { done: true, doneAt: now - 3600000 }),
    ];
    seed.sessions = [];
    seed.settings.ui.taskFilter = 'doing';
    seed.settings.ui.taskTag = '全部';
    store.replace(seed, 'qa-r139-task-round');
    // 先把计时器清空，避免上一轮残留状态干扰
    if (timer.snapshot().status !== 'idle') timer.abandon();

    registry.activate('tasks');
    const page = await waitFor(() => document.querySelector('.tasks-page'));
    if (!page) throw new Error('任务页未挂载');
    await sleep(400);

    const rowA = document.querySelector('.task-row[data-id="qa-focus-a"]');
    const rowB = document.querySelector('.task-row[data-id="qa-focus-b"]');
    const rowDone = document.querySelector('.task-row[data-id="qa-focus-done"]');
    const btnPomo = rowA && rowA.querySelector('[data-act="focus"]');
    const btnCount = rowA && rowA.querySelector('[data-act="focusCountup"]');
    check('pomo-btn-exists', !!btnPomo);
    check('countup-btn-exists', !!btnCount);
    check('done-row-no-focus', !(rowDone && rowDone.querySelector('[data-act="focus"], [data-act="focusCountup"]')));
    check('pomo-btn-icon-only', btnPomo && !btnPomo.textContent.trim(), btnPomo && btnPomo.textContent);
    check('countup-btn-icon-only', btnCount && !btnCount.textContent.trim(), btnCount && btnCount.textContent);
    check('countup-has-timer-icon', btnCount && !!btnCount.querySelector('svg'), btnCount && btnCount.innerHTML);

    const box = (b) => b && b.getBoundingClientRect();
    const bp = box(btnPomo);
    const bc = box(btnCount);
    check('pomo-btn-round', bp && Math.abs(bp.width - 30) <= 1 && Math.abs(bp.height - 30) <= 1,
      bp && { w: bp.width, h: bp.height });
    check('countup-btn-round', bc && Math.abs(bc.width - 30) <= 1 && Math.abs(bc.height - 30) <= 1,
      bc && { w: bc.width, h: bc.height });
    const radius = (b) => b && getComputedStyle(b).borderRadius;
    check('pomo-border-radius', radius(btnPomo) === '50%', radius(btnPomo));
    check('countup-border-radius', radius(btnCount) === '50%', radius(btnCount));
    check('countup-btn-right-of-pomo', bp && bc && bc.left >= bp.right - 1, bp && bc && { pomoRight: bp.right, countLeft: bc.left });
    check('two-buttons-side-by-side', bp && bc && Math.abs(bp.top - bc.top) <= 1, bp && bc && { t1: bp.top, t2: bc.top });

    // 番茄按钮：进入 pomodoro 模式并绑定该任务
    btnPomo.click();
    await sleep(450);
    let s = timer.snapshot();
    check('pomo-starts-running', s.kind === 'focus' && s.status === 'running', { kind: s.kind, status: s.status });
    check('pomo-mode', s.mode === 'pomodoro', s.mode);
    check('pomo-task-bound', s.taskId === 'qa-focus-a', s.taskId);
    check('pomo-target-50min', Math.round(s.targetMs / 60000) === 50, Math.round(s.targetMs / 60000));
    check('pomo-switched-page', document.querySelector('.pomodoro-page, .pomo-stage') !== null,
      !!document.querySelector('.pomo-stage'));

    // 番茄进行中：回到任务页点正计时应被拒绝，模式与任务都不变
    registry.activate('tasks');
    await waitFor(() => document.querySelector('.tasks-page'));
    await sleep(300);
    const countBtn2 = document.querySelector('.task-row[data-id="qa-focus-b"] [data-act="focusCountup"]');
    check('countup-btn-again', !!countBtn2);
    if (countBtn2) countBtn2.click();
    await sleep(400);
    s = timer.snapshot();
    check('countup-rejected-while-pomodoro', s.mode === 'pomodoro' && s.taskId === 'qa-focus-a',
      { mode: s.mode, taskId: s.taskId });

    // 结束番茄轮，再点正计时
    timer.abandon();
    await sleep(250);
    registry.activate('tasks');
    await waitFor(() => document.querySelector('.tasks-page'));
    await sleep(350);
    const countBtn3 = document.querySelector('.task-row[data-id="qa-focus-b"] [data-act="focusCountup"]');
    if (!countBtn3) throw new Error('正计时按钮丢失');
    countBtn3.click();
    await sleep(450);
    s = timer.snapshot();
    check('countup-starts-running', s.kind === 'focus' && s.status === 'running', { kind: s.kind, status: s.status });
    check('countup-mode', s.mode === 'countup', s.mode);
    check('countup-zero-target', !s.targetMs, s.targetMs);
    check('countup-task-bound', s.taskId === 'qa-focus-b', s.taskId);

    // 正计时进行中：番茄按钮换到另一条任务，只拆段，不重置模式
    registry.activate('tasks');
    await waitFor(() => document.querySelector('.tasks-page'));
    await sleep(300);
    const pomoBtn2 = document.querySelector('.task-row[data-id="qa-focus-a"] [data-act="focus"]');
    if (pomoBtn2) pomoBtn2.click();
    await sleep(450);
    s = timer.snapshot();
    check('pomo-keeps-countup-mode', s.mode === 'countup', s.mode);
    check('pomo-switches-task', s.taskId === 'qa-focus-a', s.taskId);
    check('pomo-does-not-reset-status', s.status === 'running', s.status);

    // 收尾：别把测试状态留在存档里
    timer.abandon();
    await sleep(200);

    // 窄屏不溢出
    registry.activate('tasks');
    await waitFor(() => document.querySelector('.tasks-page'));
    await sleep(300);
    const p = document.querySelector('.tasks-page');
    check('no-horizontal-overflow', p && p.scrollWidth <= p.clientWidth + 1,
      p && { scrollWidth: p.scrollWidth, clientWidth: p.clientWidth });
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  out.ok = out.checks.every((c) => c.pass);
  return out;
})()

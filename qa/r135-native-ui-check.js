/* 2.5.38 专项：专注页任务下拉改成应用内菜单、专注中退出改成应用内确认框
   覆盖：原生 select 已隐藏、自定义菜单选项与当前值同步、点击切换任务、
   键盘上下/开合、点外部收起、空格不误触计时、确认框按钮层级与焦点。 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  const waitFor = async (fn, timeout = 6000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(60);
    }
    return null;
  };

  try {
    const ff = window.__ff;
    const { store, registry, timer } = ff;
    const seed = JSON.parse(JSON.stringify(store.get()));
    const now = Date.now();
    seed.tasks = [
      { id: 'qa_ui_a', title: '复习数学', tag: '学习', estPomodoros: 2, done: false, createdAt: now, doneAt: null, note: '' },
      { id: 'qa_ui_b', title: '背单词', tag: '英语', estPomodoros: 1, done: false, createdAt: now, doneAt: null, note: '', templateId: 'qa_tpl', templateDate: '2026-12-12' },
      { id: 'qa_ui_c', title: '看文献', tag: '学习', estPomodoros: 1, done: false, createdAt: now, doneAt: null, note: '' },
    ];
    seed.sessions = [];
    store.replace(seed, 'qa-r135-native-ui');
    registry.activate('pomodoro');
    await sleep(500);
    timer.setTask(null);
    await sleep(200);

    const btn = await waitFor(() => document.querySelector('[data-ref="taskPickerBtn"]'), 8000);
    const menu = document.querySelector('[data-ref="taskPickerMenu"]');
    const native = document.querySelector('[data-ref="taskSelect"]');
    const label = document.querySelector('[data-ref="taskPickerLabel"]');
    if (!btn || !menu || !native || !label) throw new Error('task picker missing');

    check('native-select-hidden', getComputedStyle(native).display === 'none', getComputedStyle(native).display);
    check('custom-button-visible', btn.getBoundingClientRect().height > 30, btn.getBoundingClientRect().height);
    check('label-default', /不指定任务/.test(label.textContent || ''), label.textContent);
    check('menu-start-closed', menu.hidden === true, menu.hidden);

    // 1) 点击打开，选项数量与原生数据一致
    btn.click();
    await sleep(200);
    check('menu-open-on-click', menu.hidden === false, menu.hidden);
    const items = Array.from(menu.querySelectorAll('.task-picker-item'));
    check('menu-option-count', items.length === native.options.length, { menu: items.length, native: native.options.length });
    check('menu-repeat-tag', items.some(x => /背单词/.test(x.textContent) && x.querySelector('.task-picker-tag')), items.map(x => x.textContent));

    // 焦点还在按钮上时按 Esc 也要能收起
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(150);
    check('escape-closes-from-button', menu.hidden === true, menu.hidden);
    btn.click();
    await sleep(180);

    // 2) 选择任务 → 写入 timer、标签同步、菜单收起
    const math = items.find(x => /复习数学/.test(x.textContent));
    math.click();
    await sleep(350);
    check('select-task-applied', timer.snapshot().taskId === 'qa_ui_a', timer.snapshot().taskId);
    check('label-synced', /复习数学/.test(label.textContent || ''), label.textContent);
    check('menu-closed-after-select', menu.hidden === true, menu.hidden);
    check('button-focus-after-select', document.activeElement === btn, document.activeElement && document.activeElement.className);

    // 3) 键盘 ArrowDown 打开并聚焦当前项，Esc 收起
    btn.focus();
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await sleep(250);
    check('keyboard-opens', menu.hidden === false, menu.hidden);
    const active = menu.querySelector('.task-picker-item.is-active');
    check('keyboard-focus-active', !!active && document.activeElement === active, document.activeElement && document.activeElement.textContent);
    if (active) {
      active.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await sleep(200);
    }
    check('escape-closes', menu.hidden === true, menu.hidden);
    check('escape-returns-focus', document.activeElement === btn, document.activeElement && document.activeElement.className);

    // 4) 点外部收起
    btn.click();
    await sleep(180);
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await sleep(180);
    check('outside-click-closes', menu.hidden === true, menu.hidden);

    // 5) 空格落在下拉按钮上不能启动计时
    const statusBefore = timer.snapshot().status;
    btn.focus();
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));
    await sleep(120);
    check('space-on-button-ignored', timer.snapshot().status === statusBefore, { before: statusBefore, after: timer.snapshot().status });

    // 6) 退出确认走主进程 → 渲染层桥接，组件本身再验证样式与焦点
    check('quit-bridge-confirm', typeof window.ff.onQuitFocusConfirm === 'function', typeof window.ff.onQuitFocusConfirm);
    check('quit-bridge-choice', typeof window.ff.quitFocusChoice === 'function', typeof window.ff.quitFocusChoice);
    check('quit-bridge-close', typeof window.ff.onQuitFocusClose === 'function', typeof window.ff.onQuitFocusClose);

    // 7) 退出确认框走应用内组件：安全按钮主色并默认聚焦，危险按钮红色
    const host = document.getElementById('dialog-host');
    const done = ff.debug.confirm({
      title: '专注还没结束',
      body: '现在退出会中断这次专注吗？\n\n退出后这次专注不会记入统计。想留下记录，可以先回到主界面结束这一轮。',
      okText: '仍要退出',
      cancelText: '继续专注',
      cancelPrimary: true,
      danger: true,
    });
    await sleep(300);
    const dlg = host.querySelector('.dialog');
    const ok = Array.from(host.querySelectorAll('button')).find(b => /仍要退出/.test(b.textContent));
    const cancel = Array.from(host.querySelectorAll('button')).find(b => /继续专注/.test(b.textContent));
    check('quit-dialog-in-app', !!dlg && host.hidden === false, !!dlg);
    check('quit-dialog-title', /专注还没结束/.test(dlg ? dlg.querySelector('h3').textContent : ''), dlg && dlg.querySelector('h3').textContent);
    check('quit-dialog-body', /不会记入统计/.test(dlg ? dlg.querySelector('p').textContent : ''), dlg && dlg.querySelector('p').textContent);
    check('quit-safe-primary', !!cancel && cancel.classList.contains('btn-primary'), cancel && cancel.className);
    check('quit-danger-outline', !!ok && ok.classList.contains('btn-danger'), ok && ok.className);
    check('quit-safe-default-focus', document.activeElement === cancel, document.activeElement && document.activeElement.textContent);
    cancel.click();
    const result = await done;
    check('quit-cancel-returns-false', result === false, result);
    check('quit-dialog-closed', host.hidden === true, host.hidden);

    // 7) 专注沉浸层打开时，确认框仍在最上层，且能接住点击
    ff.focusMode.open();
    await sleep(450);
    const focused = ff.debug.confirm({
      title: '专注还没结束',
      body: '现在退出会中断这次专注吗？',
      okText: '仍要退出',
      cancelText: '继续专注',
      cancelPrimary: true,
      danger: true,
    });
    await sleep(450);
    const focusDlg = host.querySelector('.dialog');
    const box = focusDlg ? focusDlg.getBoundingClientRect() : null;
    const topEl = box ? document.elementFromPoint(box.left + box.width / 2, box.top + 18) : null;
    check('quit-dialog-above-focus', !!focusDlg && !!topEl && focusDlg.contains(topEl), topEl && topEl.tagName);
    const focusCancel = Array.from(host.querySelectorAll('button')).find(b => /继续专注/.test(b.textContent));
    if (focusCancel) focusCancel.click();
    await focused;
    ff.focusMode.close();
  } catch (err) {
    out.errors.push({ name: 'runtime', detail: String(err && err.stack || err) });
  }
  out.ok = out.errors.length === 0;
  console.log('EVAL_RESULT ' + JSON.stringify(out));
})();

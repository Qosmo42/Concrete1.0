/* 2.5.35 大审计修复专项：
   1) 过期任务只改标题时不再被“安排日期不能早于今天”拦住；
   2) 改成另一个过去日期仍会被拦住；
   3) 空闲 / 终止计时都会清掉 stopAfterBreak 且立即写回存档；
   4) 同名但不同 id 的任务不再在统计里被错误合并。 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  const waitFor = async (fn, timeout = 8000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(60);
    }
    return null;
  };
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

  try {
    const ff = window.__ff;
    const { store, registry, timer } = ff;
    const past = dayKey(new Date(Date.now() - 5 * 86400000));
    const older = dayKey(new Date(Date.now() - 6 * 86400000));
    const now = Date.now();

    store.commit('qa:r98-task-seed', (d) => {
      d.tasks = [{
        id: 'qa-expired', title: '过期任务原稿', tag: '论文', estPomodoros: 2,
        focusMin: 0, roundsPerLong: 0, done: false, createdAt: now - 6 * 86400000,
        doneAt: null, note: '', templateId: null, templateDate: null, planDate: past,
      }];
      d.taskTemplates = [];
    });
    registry.activate('tasks');
    const row = await waitFor(() => document.querySelector('.task-row[data-id="qa-expired"]'), 10000);
    if (!row) throw new Error('过期任务行没有出现');
    await sleep(150);

    // 1) 保留原来的过期日期，只改标题：必须能保存
    let edit = row.querySelector('[data-act="edit"]');
    if (!edit) throw new Error('过期任务没有编辑按钮');
    edit.click();
    let dialog = await waitFor(() => document.querySelector('.task-edit-dialog'), 3000);
    if (!dialog) throw new Error('任务编辑弹窗没有打开');
    const titleInput = dialog.querySelector('input[type="text"]');
    const planInput = dialog.querySelector('input[type="date"]');
    titleInput.value = '过期任务已改标题';
    dialog.querySelector('.btn-primary').click();
    await sleep(180);
    const saved = store.get().tasks.find(t => t.id === 'qa-expired');
    const keptDate = !!(saved && saved.planDate === past && saved.title === '过期任务已改标题');
    const closed = !document.querySelector('.task-edit-dialog');
    check('expired-task-keeps-date', keptDate, saved && { title: saved.title, planDate: saved.planDate });
    check('expired-task-dialog-closed', closed);

    // 2) 改成另一个过去日期：仍应被拦住
    const row2 = await waitFor(() => document.querySelector('.task-row[data-id="qa-expired"]'), 6000);
    if (row2) row2.querySelector('[data-act="edit"]').click();
    dialog = await waitFor(() => document.querySelector('.task-edit-dialog'), 3000);
    if (dialog) {
      const plan2 = dialog.querySelector('input[type="date"]');
      plan2.value = older;
      dialog.querySelector('.btn-primary').click();
      await sleep(160);
      const err = dialog.querySelector('.task-edit-error');
      const stillOpen = !!document.querySelector('.task-edit-dialog');
      const blocked = stillOpen && err && !err.hidden && /不能早于今天/.test(err.textContent || '');
      check('other-past-date-blocked', blocked, err && { text: err.textContent, hidden: err.hidden });
      const cancel = document.querySelector('.task-edit-dialog .btn-ghost');
      if (cancel) cancel.click();
      await sleep(80);
    } else {
      check('other-past-date-blocked', false, 'edit dialog did not reopen');
    }

    // 3) 空闲恢复 + 运行中终止，stopAfterBreak 都必须清掉并立刻落盘
    const snapshotState = (extra) => Object.assign({
      status: 'idle', mode: 'pomodoro', kind: 'focus', targetMs: 25 * 60000, baseMs: 0,
      savedElapsedMs: -1, startedAt: 0, sessionStartAt: 0, splitMs: 0, taskId: null,
      taskTitle: '', round: 1, stopAfterBreak: true, pauses: [],
    }, extra);

    store.commit('qa:r98-timer-idle', (d) => { d.timerState = snapshotState(); });
    timer.restore();
    await sleep(80);
    const idleSnap = timer.snapshot();
    const idleState = store.get().timerState;
    check('idle-clears-stopflag', idleSnap.status === 'idle' && idleSnap.stopAfterBreak === false,
      { status: idleSnap.status, stopAfterBreak: idleSnap.stopAfterBreak });
    check('idle-persists-cleared-stopflag', !!idleState && idleState.stopAfterBreak === false,
      idleState && { status: idleState.status, stopAfterBreak: idleState.stopAfterBreak });

    store.commit('qa:r98-timer-break', (d) => {
      d.timerState = snapshotState({
        status: 'running', kind: 'break', targetMs: 10 * 60000, baseMs: 60000,
        savedElapsedMs: 60000, startedAt: Date.now(), sessionStartAt: Date.now() - 60000, round: 2,
      });
    });
    timer.restore();
    await sleep(120);
    const runningSnap = timer.snapshot();
    timer.terminate();
    await sleep(100);
    const endedSnap = timer.snapshot();
    const endedState = store.get().timerState;
    check('break-running-before-terminate', runningSnap.status === 'running' && runningSnap.kind === 'break',
      { status: runningSnap.status, kind: runningSnap.kind });
    check('terminate-clears-stopflag', endedSnap.status === 'idle' && endedSnap.stopAfterBreak === false,
      { status: endedSnap.status, stopAfterBreak: endedSnap.stopAfterBreak });
    check('terminate-persists-cleared-stopflag', !!endedState && endedState.stopAfterBreak === false,
      endedState && { status: endedState.status, stopAfterBreak: endedState.stopAfterBreak });

    // 4) 纯函数：同名不同 id 的任务不能被合并
    const selectors = await import('app://local/core/selectors.js');
    const taskA = { id: 'qa-dup-a', title: '同名任务', tag: '论文', done: false };
    const taskB = { id: 'qa-dup-b', title: '同名任务', tag: '论文', done: false };
    const mk = (id, min, completed) => ({
      id: 'qa-r98-' + id, start: Date.now(), end: Date.now(), min, mode: 'pomodoro', kind: 'focus',
      taskId: id, taskTitle: '同名任务', tag: '论文', completed,
    });
    const data = {
      tasks: [taskA, taskB], sessions: [mk('qa-dup-a', 20, true), mk('qa-dup-b', 30, true)],
      garden: { harvests: [], collection: [] }, diary: {},
    };
    const stats = selectors.taskStats(data, 0);
    const twoRows = stats.tasks.length === 2 && stats.tasks.every(t => t.task === '同名任务') &&
      stats.total === 50;
    check('task-stats-keeps-same-title-tasks', twoRows, stats);
    const week = selectors.weekReport({ settings: {}, tasks: [taskA, taskB], sessions: data.sessions, garden: {}, notes: [] });
    check('week-report-keeps-same-title-tasks', week.tasks.length === 2,
      { count: week.tasks.length, tasks: week.tasks });

    out.ok = out.checks.every(c => c.pass);
  } catch (e) {
    out.error = e && e.message ? e.message : String(e);
    out.ok = false;
    out.errors.push({ name: 'exception', detail: out.error });
  }
  console.log('EVAL_RESULT ' + JSON.stringify(out));
  return out;
})();

/* -70 跨模块联动专项：计时中再点任务不能重置当前段；任务中途被删仍保留标题；
   日历/教程不再出现过期文案；日历专注块点击能打开只读心得编辑器。 */
(async () => {
  const { store, timer, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  const pad = (n) => String(n).padStart(2, '0');
  const dk = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const today = new Date();
  today.setHours(9, 0, 0, 0);
  const todayKey = dk(today);

  try {
    timer.terminate('qa-cross-reset');
    const base = store.get();
    store.replace({
      ...base,
      tasks: [
        { id: 'qa-task-a', title: '任务 A', tag: '学习', done: false, createdAt: Date.now(), updatedAt: Date.now() },
        { id: 'qa-task-b', title: '任务 B', tag: '工作', done: false, createdAt: Date.now(), updatedAt: Date.now() },
      ],
      sessions: [],
      diary: {},
      timelineNotes: {},
      timerState: null,
    }, 'qa-cross-seed');
    await sleep(500);

    // 1) 正在专注时，从任务页再点另一个任务：不能重置 elapsed。
    timer.startFocus({ taskId: 'qa-task-a', minutes: 50 });
    await sleep(1300);
    const before = timer.snapshot();
    check('timer-started-a', before.status === 'running' && before.taskId === 'qa-task-a', before);
    check('timer-title-snapshot-a', before.taskTitle === '任务 A', before.taskTitle);

    const switched = timer.startFocus({ taskId: 'qa-task-b' });
    const after = timer.snapshot();
    check('second-start-reuses-timer', switched && switched.reused === true, switched && switched.reused);
    check('second-start-does-not-reset-elapsed', after.elapsedMs >= before.elapsedMs, {
      before: before.elapsedMs, after: after.elapsedMs,
    });
    check('second-start-switches-task', after.taskId === 'qa-task-b' && after.taskTitle === '任务 B', {
      taskId: after.taskId, taskTitle: after.taskTitle,
    });

    // 2) 任务在计时中被删除：本轮标题快照仍然保留，不会变成「未指定任务」。
    timer.terminate('qa-cross-before-delete');
    timer.startFocus({ taskId: 'qa-task-a', minutes: 50 });
    await sleep(900);
    store.commit('task:del', (d) => { d.tasks = (d.tasks || []).filter(t => t.id !== 'qa-task-a'); });
    await sleep(200);
    const deleted = timer.snapshot();
    check('deleted-task-title-kept', deleted.taskTitle === '任务 A', deleted.taskTitle);
    timer.terminate('qa-cross-after-delete');

    // 3) 日历不再写「专注记录不可删除」，并且能打开专注心得编辑器。
    const focusStart = today.getTime();
    store.replace({
      ...store.get(),
      sessions: [{
        id: 'qa-cross-focus', kind: 'focus', start: focusStart,
        end: focusStart + 30 * 60000, min: 30, taskId: 'qa-task-b', taskTitle: '任务 B',
        tag: '工作', completed: true, pauses: [],
      }],
      diary: {},
      timelineNotes: {},
      timerState: null,
    }, 'qa-cross-calendar-seed');
    await sleep(300);
    registry.activate('calendar');
    await sleep(900);
    const legend = (document.querySelector('.calendar-page .tl-legend-tip') || {}).textContent || '';
    check('calendar-legend-points-to-pomodoro', legend.includes('专注页修正或删除') && !legend.includes('不可删除'), legend);

    const todayCell = document.querySelector('.cal-grid .cal-cell[data-day="' + todayKey + '"]');
    if (todayCell && !todayCell.classList.contains('is-selected')) todayCell.click();
    await sleep(500);
    const focusBlock = document.querySelector('.calendar-page .tl-stage .tl-block.tl-focus');
    check('focus-block-exists', !!focusBlock, focusBlock ? 'ok' : 'missing');
    if (focusBlock) focusBlock.click();
    await sleep(400);
    const hint = (document.querySelector('.calendar-page .tl-editor-hint') || {}).textContent || '';
    check('focus-hint-points-to-pomodoro', hint.includes('专注页的今日记录'), hint);

    // 4) 首次引导不再把月历说成统计页的一部分。
    const guideSrc = await (await fetch('./core/guide.js')).text();
    check('guide-mentions-calendar-page', guideSrc.includes('日历页能翻年翻月') && !guideSrc.includes('统计页有热力图、分类占比、时段分布和带倒数日的月历'));

    // 5) 挑战中心挂在全局 dialog-host；切页时森林 unmount 必须把弹窗一起收掉。
    const host = document.getElementById('dialog-host');
    if (host && !host.hidden) { host.hidden = true; host.innerHTML = ''; }
    registry.activate('forest');
    await sleep(900);
    const challengeBtn = document.querySelector('.forest-page [data-ref="challengeBtn"]');
    check('forest-challenge-button', !!challengeBtn, challengeBtn ? 'ok' : 'missing');
    if (challengeBtn && host) {
      challengeBtn.click();
      await sleep(700);
      check('challenge-dialog-open', !host.hidden && !!host.querySelector('.challenge-center-dialog'), host.innerHTML.length);
      registry.activate('calendar');
      await sleep(900);
      check('challenge-dialog-closed-on-leave', host.hidden === true && host.innerHTML.trim() === '', {
        hidden: host.hidden, length: host.innerHTML.length,
      });
    }

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
    timer.terminate('qa-cross-error');
  }
  return out;
})()

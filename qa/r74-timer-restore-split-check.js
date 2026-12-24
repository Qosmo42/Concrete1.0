/* 第四轮边界：切换任务后关闭应用，重启恢复时当前段起点不能把已拆走的上一段算进来。 */
(async () => {
  const { store, timer } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const realNow = Date.now;
  let fake = realNow();
  Date.now = () => fake;

  const task = { id: 't_r74_split', title: '拆段任务', tag: 'QA', done: false };
  try {
    timer.terminate();
    await sleep(100);

    // A. 关闭期间已经跑完：总目标 30 分钟，切任务时先落账 10 分钟，最后一段应是 20 分钟。
    store.replace({
      tasks: [task],
      sessions: [],
      timerState: {
        status: 'running', mode: 'pomodoro', kind: 'focus',
        targetMs: 30 * 60000, baseMs: 30 * 60000, savedElapsedMs: 30 * 60000,
        startedAt: fake - 30 * 60000, sessionStartAt: fake - 30 * 60000,
        splitMs: 10 * 60000, pauses: [], taskId: task.id, taskTitle: task.title, round: 1,
      },
    }, 'qa-r74-split-complete');
    await sleep(150);
    timer.restore();
    await sleep(250);
    const done = store.get().sessions.find(s => s.completed);
    const doneSpanMin = done ? (Number(done.end) - Number(done.start)) / 60000 : -1;
    check('restore-split-complete-min', !!done && done.min === 20, done && { min: done.min, span: doneSpanMin });
    check('restore-split-complete-start', !!done && Math.abs(doneSpanMin - 20) < 0.1,
      done && { start: done.start, end: done.end, spanMin: doneSpanMin });

    // B. 恢复后仍在跑：当前段只跑了 4 分钟，立即放弃，记录起点应是 4 分钟前，而不是 12 分钟前。
    timer.terminate();
    store.replace({
      tasks: [task],
      sessions: [],
      timerState: {
        status: 'running', mode: 'pomodoro', kind: 'focus',
        targetMs: 30 * 60000, baseMs: 12 * 60000, savedElapsedMs: 12 * 60000,
        startedAt: fake - 12 * 60000, sessionStartAt: fake - 12 * 60000,
        splitMs: 8 * 60000, pauses: [], taskId: task.id, taskTitle: task.title, round: 1,
      },
    }, 'qa-r74-split-running');
    await sleep(150);
    timer.restore();
    await sleep(150);
    timer.abandon('qa-r74');
    await sleep(200);
    const partial = store.get().sessions.find(s => !s.completed);
    const partialSpanMin = partial ? (Number(partial.end) - Number(partial.start)) / 60000 : -1;
    check('restore-split-running-min', !!partial && partial.min === 4, partial && { min: partial.min, span: partialSpanMin });
    check('restore-split-running-start', !!partial && Math.abs(partialSpanMin - 4) < 0.1,
      partial && { start: partial.start, end: partial.end, spanMin: partialSpanMin });

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  } finally {
    Date.now = realNow;
    timer.terminate();
  }
  return out;
})()

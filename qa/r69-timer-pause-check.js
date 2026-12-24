/* -69 专项：真实计时器 pause → resume → finish/abandon 是否把暂停段写进 session。 */
(async () => {
  const { store, timer } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  const realNow = Date.now;
  let fake = realNow() + 1000;
  Date.now = () => fake;

  try {
    timer.terminate();
    store.commit('qa-reset-sessions', (d) => { d.sessions = []; });
    await sleep(200);

    // 完整走完一轮：10 秒专注 → 暂停 30 分钟 → 再专注 50 秒完成
    timer.startFocus({ minutes: 1 });
    fake += 10 * 1000;
    await sleep(120);
    timer.pause();
    const pausedState = store.get().timerState;
    check('timer-pause-open', Array.isArray(pausedState.pauses) && pausedState.pauses.length === 1 && !pausedState.pauses[0].end,
      pausedState.pauses);
    fake += 30 * 60000;
    timer.resume();
    const resumedState = store.get().timerState;
    check('timer-resume-closed', (resumedState.pauses || []).length === 1 && resumedState.pauses[0].end > 0, resumedState.pauses);
    fake += 50 * 1000;
    await sleep(500);
    let done = store.get().sessions.find(s => s.completed);
    if (!done) {
      // 部分环境 setInterval 被节流，主动触发完成路径
      timer.tick && timer.tick();
      await sleep(200);
      done = store.get().sessions.find(s => s.completed);
    }
    check('timer-finish-session', !!done, store.get().sessions.map(s => ({ id: s.id, completed: s.completed, min: s.min })));
    check('timer-finish-pauses', !!done && Array.isArray(done.pauses) && done.pauses.length === 1, done && done.pauses);
    check('timer-finish-pause-length', !!done && done.pauses && Math.abs(((done.pauses[0].end - done.pauses[0].start) / 60000) - 30) < 0.1,
      done && done.pauses);

    // 中途放弃：同样要留下暂停段
    timer.terminate();
    store.commit('qa-reset-sessions-2', (d) => { d.sessions = []; });
    await sleep(150);
    fake += 60 * 1000;
    timer.startFocus({ minutes: 1 });
    fake += 8 * 1000;
    await sleep(100);
    timer.pause();
    fake += 10 * 60000;
    timer.resume();
    fake += 55 * 1000;
    await sleep(120);
    timer.abandon('qa');
    const partial = store.get().sessions.find(s => !s.completed);
    check('timer-abandon-session', !!partial, store.get().sessions.map(s => ({ id: s.id, completed: s.completed, min: s.min })));
    check('timer-abandon-pauses', !!partial && Array.isArray(partial.pauses) && partial.pauses.length === 1, partial && partial.pauses);
    check('timer-abandon-pause-length', !!partial && partial.pauses && Math.abs(((partial.pauses[0].end - partial.pauses[0].start) / 60000) - 10) < 0.1,
      partial && partial.pauses);

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  } finally {
    Date.now = realNow;
    timer.terminate();
  }
  return out;
})()

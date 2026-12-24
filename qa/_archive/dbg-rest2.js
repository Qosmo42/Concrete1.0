// 验证休息开始会真的走到 notifier（直接包住实际使用的 notifier 对象）
(async () => {
  const { timer, store } = window.__ff;
  const notifier = window.__ff.debug.notifier;
  const calls = [];
  const orig = notifier.notify;
  notifier.notify = async (p) => { calls.push({ title: p.title, body: p.body }); return true; };
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  store.commit('qa:rest2', (d) => {
    d.timerState = { status: 'idle', mode: 'pomodoro', kind: 'break', targetMs: 1 * 60000, baseMs: 0, startedAt: 0, sessionStartAt: 0, taskId: null, round: 1 };
  });
  timer.restore();
  await sleep(200);
  timer.startBreak();
  await sleep(600);
  notifier.notify = orig;
  return { calls, status: timer.snapshot().status, kind: timer.snapshot().kind };
})();

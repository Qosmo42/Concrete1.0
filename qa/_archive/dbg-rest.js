// 验证「休息开始就提醒起身」：事件广播、系统通知调用、重复压制
(async () => {
  const { registry, bus, timer, store } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  registry.activate('pomodoro');
  await sleep(400);

  const seen = [];
  bus.on('rest:start', (p) => seen.push(p));

  // 记录系统通知调用（包装 preload 暴露的 notify；失败则跳过该断言）
  const notes = [];
  let wrapped = false;
  try {
    const orig = window.ff.notify;
    window.ff.notify = async (p) => { notes.push(p); return { ok: true }; };
    wrapped = typeof window.ff.notify === 'function';
  } catch (e) { wrapped = false; }

  // 进休息态：先造一个「准备休息」的空闲态
  store.commit('qa:rest', (d) => {
    d.timerState = { status: 'idle', mode: 'pomodoro', kind: 'break', targetMs: 10 * 60000, baseMs: 0, startedAt: 0, sessionStartAt: 0, taskId: null, round: 1 };
  });
  timer.restore();
  await sleep(300);

  timer.startBreak();
  await sleep(300);
  const first = timer.snapshot();
  const afterFirst = seen.length;

  // 立刻再点一次「开始休息」，应被 3 分钟窗口吞掉
  timer.startBreak();
  await sleep(200);

  let unwrapped = false;
  try { delete window.ff.notify; unwrapped = true; } catch (e) { unwrapped = false; }

  return {
    wrapped,
    notes,
    seen,
    afterFirst,
    afterSecond: seen.length,
    kind: first.kind,
    status: first.status,
    restMin: Math.round(first.targetMs / 60000),
    pageSub: document.querySelector('.pomo-sub, [data-ref="sub"]') ? document.querySelector('[data-ref="sub"]').textContent : null,
    unwrapped,
  };
})();

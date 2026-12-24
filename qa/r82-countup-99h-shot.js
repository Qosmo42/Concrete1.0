(async () => {
  document.documentElement.dataset.theme = 'dark';
  const ff = window.__ff;
  ff.timer.terminate();
  ff.store.replace({
    tasks: [],
    sessions: [],
    settings: { timer: { focusMin: 50 } },
    timerState: {
      status: 'paused', mode: 'countup', kind: 'focus', targetMs: 0,
      baseMs: 99 * 3600000 + 59 * 60000 + 59 * 1000,
      savedElapsedMs: 99 * 3600000 + 59 * 60000 + 59 * 1000,
      startedAt: 0, sessionStartAt: Date.now() - (99 * 3600000 + 59 * 60000 + 59 * 1000),
      splitMs: 0, pauses: [], taskId: null, taskTitle: '', round: 1,
    },
  }, 'qa-r82-countup-shot');
  ff.registry.activate('pomodoro');
  ff.timer.restore();
  await new Promise((r) => setTimeout(r, 350));
})()

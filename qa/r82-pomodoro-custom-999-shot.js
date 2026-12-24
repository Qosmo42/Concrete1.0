(async () => {
  document.documentElement.dataset.theme = 'dark';
  const ff = window.__ff;
  ff.timer.terminate();
  ff.store.replace({
    tasks: [],
    sessions: [],
    settings: { timer: { focusMin: 50 } },
    timerState: {
      status: 'idle', mode: 'pomodoro', kind: 'focus', targetMs: 50 * 60000,
      baseMs: 0, startedAt: 0, sessionStartAt: 0, splitMs: 0, pauses: [],
      taskId: null, taskTitle: '', round: 1,
    },
  }, 'qa-r82-custom-shot');
  ff.registry.activate('pomodoro');
  await new Promise((r) => setTimeout(r, 350));
  const input = document.querySelector('[data-ref="customMin"]');
  const apply = document.querySelector('[data-ref="applyMin"]');
  input.value = '999';
  apply.click();
  await new Promise((r) => setTimeout(r, 350));
})()

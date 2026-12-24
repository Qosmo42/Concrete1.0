(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 8000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(80);
    }
    return null;
  };
  const ff = await waitFor(() => (window.__ff && window.__ff.focusMode ? window.__ff : null));
  if (!ff) return 'no ff';
  const base = ff.store.get();
  const now = Date.now();
  const task = { id: 'qa-r134-shot-task', title: '复习数学', done: false, createdAt: now, updatedAt: now, target: 120 };
  ff.store.replace({
    ...base,
    tasks: [task, ...(Array.isArray(base.tasks) ? base.tasks : [])],
  });
  ff.timer.setTask(task.id);
  localStorage.setItem('yantu.focus.scene', 'meadow');
  ff.focusMode.open();
  await sleep(1800);
  return 'ok';
})()

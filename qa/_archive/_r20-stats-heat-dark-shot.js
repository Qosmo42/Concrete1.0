(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const base = JSON.parse(JSON.stringify(ff.store.get()));
  const today = new Date();
  const mins = [0, 15, 65, 130, 195, 250, 380, 45, 95, 170, 300, 210, 360, 120, 185, 70, 245, 390, 30, 150];
  const sessions = [];
  for (let d = 0; d < 42; d++) {
    const min = mins[d % mins.length];
    if (!min) continue;
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - d, 9, 0, 0).getTime();
    sessions.push({ id: 'qa-r20d-' + d, start, end: start + min * 60000, min, kind: 'focus', completed: true, taskTitle: '', taskTag: '' });
  }
  ff.store.replace({ ...base, sessions }, 'qa-r20-heat-shot-dark');
  document.documentElement.dataset.theme = 'dark';
  ff.registry.activate('stats');
  await sleep(800);
  document.querySelector('.heat-card')?.scrollIntoView({ block: 'center' });
  await sleep(900);
  return { ok: true, theme: document.documentElement.dataset.theme };
})()

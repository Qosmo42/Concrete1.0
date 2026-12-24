/* 打开草塘专注页并停留，供外部截屏 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { store, registry, focusMode } = window.__ff;
  const s0 = store.get();
  try { localStorage.setItem('yantu.focus.scene', 'pond'); } catch (e) {}
  store.replace({
    ...s0,
    settings: { ...(s0.settings || {}), theme: 'light' },
    garden: {
      ...(s0.garden || {}),
      current: { speciesId: 'spring_樱花', minutes: 40, growMin: 120, sessions: 3, lastAt: Date.now(), taskTitle: '写论文', taskTag: '学习' },
      daily: { date: new Date().toISOString().slice(0, 10), speciesId: 'spring_樱花', harvested: false },
    },
  }, 'hold110');
  registry.activate('pomodoro');
  await sleep(1200);
  focusMode.open();
  await sleep(22000);
  focusMode.close();
  await sleep(500);
  store.replace({ settings: s0.settings, garden: s0.garden }, 'hold110-clear');
  return { ok: true, checks: [{ name: 'hold', pass: true }] };
})()

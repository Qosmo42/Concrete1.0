(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ff = window.__ff;
  const s0 = ff.store.get();
  const now = Date.now();
  try { localStorage.setItem('yantu.focus.scene', 'pond'); } catch (e) {}
  ff.store.replace({
    ...s0,
    settings: { ...(s0.settings || {}), theme: 'light' },
    garden: {
      ...(s0.garden || {}),
      current: { speciesId: 'spring_樱花', minutes: 40, growMin: 120, sessions: 3, lastAt: now, taskTitle: '写论文', taskTag: '学习' },
      daily: { date: new Date().toISOString().slice(0, 10), speciesId: 'spring_樱花', harvested: false },
    },
  }, 'measure-pond5');
  document.documentElement.dataset.theme = 'light';
  ff.registry.activate('pomodoro');
  await sleep(900);
  ff.focusMode.open();
  await sleep(2200);

  const items = [];
  for (const n of Array.from(document.querySelectorAll('*'))) {
    const r = n.getBoundingClientRect();
    if (r.width < 20 || r.height < 20) continue;
    if (r.width > 900 || r.height > 900) continue;
    const cx = r.left + r.width / 2;
    if (cx < 650 || cx > 960) continue;
    if (r.bottom < 380 || r.bottom > 720) continue;
    items.push({ cls: String(n.className || '(none)').slice(0, 55), tag: n.tagName.toLowerCase(),
      x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height),
      bottom: Math.round(r.bottom), cx: Math.round(cx),
      src: n.tagName === 'IMG' ? String(n.getAttribute('src')).slice(-34) : '' });
  }
  ff.focusMode.close();
  await sleep(300);
  ff.store.replace({ settings: s0.settings, garden: s0.garden }, 'measure-pond5-clear');
  return { items };
})()

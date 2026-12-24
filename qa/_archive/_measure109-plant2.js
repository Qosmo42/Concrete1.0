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
  }, 'measure-pond2');
  document.documentElement.dataset.theme = 'light';
  ff.registry.activate('pomodoro');
  await sleep(900);
  ff.focusMode.open();
  await sleep(2200);

  const pick = /seed|sprout|crop|plant|bud|stem|seedling/i;
  const all = Array.from(document.querySelectorAll('*'));
  const items = [];
  for (const n of all) {
    const cls = String(n.className || '');
    if (!pick.test(cls)) continue;
    const r = n.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    items.push({ cls: cls.slice(0, 70), tag: n.tagName.toLowerCase(),
      x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height),
      bottom: Math.round(r.bottom), cx: Math.round(r.left + r.width / 2),
      img: n.tagName === 'IMG' ? String(n.getAttribute('src')).slice(-40) : '' });
  }
  const scene = document.querySelector('.fm-scene.is-on');
  const sr = scene ? scene.getBoundingClientRect() : null;
  const vw = window.innerWidth, vh = window.innerHeight;
  ff.focusMode.close();
  await sleep(300);
  ff.store.replace({ settings: s0.settings, garden: s0.garden }, 'measure-pond2-clear');
  return { vw, vh, scene: sr ? { x: Math.round(sr.left), y: Math.round(sr.top), w: Math.round(sr.width), h: Math.round(sr.height) } : null, items };
})()

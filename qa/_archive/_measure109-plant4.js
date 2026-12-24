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
  }, 'measure-pond4');
  document.documentElement.dataset.theme = 'light';
  ff.registry.activate('pomodoro');
  await sleep(900);
  ff.focusMode.open();
  await sleep(2200);

  const root = document.querySelector('.fm-scene.is-on');
  const items = [];
  if (root) {
    const walk = (n, depth) => {
      const r = n.getBoundingClientRect();
      if (r.width > 8 && r.height > 8) {
        const cs = getComputedStyle(n);
        items.push({ d: depth, cls: String(n.className || '').slice(0, 50), tag: n.tagName.toLowerCase(),
          x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height),
          bottom: Math.round(r.bottom), cx: Math.round(r.left + r.width / 2),
          pos: cs.position, z: cs.zIndex, tr: cs.transform === 'none' ? '' : cs.transform.slice(0, 40),
          src: n.tagName === 'IMG' ? String(n.getAttribute('src')).slice(-32) : '' });
      }
      for (const c of n.children) walk(c, depth + 1);
    };
    walk(root, 0);
  }
  const vw = window.innerWidth, vh = window.innerHeight;
  ff.focusMode.close();
  await sleep(300);
  ff.store.replace({ settings: s0.settings, garden: s0.garden }, 'measure-pond4-clear');
  return { vw, vh, items };
})()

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
  }, 'measure-pond');
  document.documentElement.dataset.theme = 'light';
  ff.registry.activate('pomodoro');
  await sleep(900);
  ff.focusMode.open();
  await sleep(2200);

  const vw = window.innerWidth, vh = window.innerHeight;
  const nodes = Array.from(document.querySelectorAll('[class*="plant"], [class*="fm-"], [class*="scene"]'));
  const items = nodes.map((n) => {
    const r = n.getBoundingClientRect();
    const cs = getComputedStyle(n);
    return {
      cls: n.className && String(n.className).slice(0, 60),
      x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height),
      bottom: Math.round(r.bottom), cx: Math.round(r.left + r.width / 2),
      bg: cs.backgroundImage === 'none' ? '' : cs.backgroundImage.slice(0, 90),
      bgSize: cs.backgroundSize, bgPos: cs.backgroundPosition,
    };
  }).filter((i) => i.w > 0 && i.h > 0);

  const sceneEl = document.querySelector('[class*="fm-bg"]') || document.querySelector('[class*="scene"]');
  const sceneRect = sceneEl ? sceneEl.getBoundingClientRect() : null;
  const sceneStyle = sceneEl ? {
    size: getComputedStyle(sceneEl).backgroundSize,
    pos: getComputedStyle(sceneEl).backgroundPosition,
    rect: { x: Math.round(sceneRect.left), y: Math.round(sceneRect.top), w: Math.round(sceneRect.width), h: Math.round(sceneRect.height) },
  } : null;

  ff.focusMode.close();
  await sleep(300);
  ff.store.replace({ settings: s0.settings, garden: s0.garden }, 'measure-pond-clear');
  return { vw, vh, scene: sceneStyle, items: items.slice(0, 40) };
})()

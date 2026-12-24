/* R105：专注模式「草塘暖阳」新背景（同色小圆空地）实装截图 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const withTimeout = (p, ms, tag) => Promise.race([
    p,
    new Promise((_, rej) => setTimeout(() => rej(new Error('timeout:' + tag)), ms)),
  ]);
  const { store, registry, focusMode } = window.__ff;
  const io = window.ff;
  const s0 = store.get();
  const now = Date.now();
  try { localStorage.setItem('yantu.focus.scene', 'pond'); } catch (e) {}
  store.replace({
    ...s0,
    settings: { ...(s0.settings || {}), theme: 'light' },
    garden: {
      ...(s0.garden || {}),
      current: { speciesId: 'spring_樱花', minutes: 40, growMin: 120, sessions: 3, lastAt: now, taskTitle: '写论文', taskTag: '学习' },
      daily: { date: new Date().toISOString().slice(0, 10), speciesId: 'spring_樱花', harvested: false },
    },
  }, 'shot105pond');
  document.documentElement.dataset.theme = 'light';
  registry.activate('pomodoro');
  await sleep(900);
  focusMode.open();
  await sleep(2200);
  const shot = await withTimeout(io.capturePage(), 8000, 'capturePage');
  const saved = await withTimeout(io.savePng({ dataUrl: shot.dataUrl, name: 'bg105-pond.png' }), 10000, 'savePng');
  const scene = document.querySelector('.fm-scene, .fm-bg, [class*="fm-"]');
  const bg = scene ? getComputedStyle(document.querySelector('.fm-bg') || scene).backgroundImage.slice(0, 120) : '';
  const rect = (document.querySelector('.fm-plant') || {}).getBoundingClientRect
    ? document.querySelector('.fm-plant').getBoundingClientRect() : null;
  focusMode.close();
  await sleep(500);
  store.replace({ settings: s0.settings, garden: s0.garden }, 'shot105pond-clear');
  return {
    ok: true,
    bg,
    plant: rect ? { cx: Math.round((rect.left + rect.width / 2) / window.innerWidth * 1000) / 10, cy: Math.round((rect.top + rect.height) / window.innerHeight * 1000) / 10 } : null,
    saved: saved && (saved.ok ? saved.bytes : JSON.stringify(saved)),
  };
})()

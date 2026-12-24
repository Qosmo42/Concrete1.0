/* R100 交付图（专注页）：草塘土坑 + 植物摇摆实装，整窗截图 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store, focusMode } = window.__ff;
  const io = window.ff;
  const now = Date.now();
  const s0 = store.get();
  const col = [
    { speciesId: 'spring_玫瑰', firstAt: now - 86400000, lastAt: now, totalMin: 420, count: 3 },
  ];
  store.replace({
    ...s0,
    settings: { ...(s0.settings || {}), theme: 'light' },
    garden: {
      ...(s0.garden || {}),
      collection: col,
      placed: { flower: ['spring_玫瑰#0'], tree: [], grove: [] },
      current: {
        speciesId: 'spring_玫瑰', mode: 'daily', plantedAt: now - 2 * 86400000,
        deadlineAt: now + 86400000, growMin: 50, minutes: 26, sessions: 2, lastAt: now,
      },
    },
    focus: { ...(s0.focus || {}), sessions: [] },
  }, 'shot100focus');
  try { localStorage.setItem('yantu.focus.scene', 'pond'); } catch (e) { /* 忽略 */ }
  document.documentElement.classList.remove('theme-dark');
  for (let i = 0; i < 30; i++) {
    if (document.querySelector('.garden-scene') || document.querySelector('.fm-stage')) break;
    registry.activate('forest');
    await sleep(400);
  }
  await sleep(1000);
  const exit = document.querySelector('.fm-exit');
  if (exit) { exit.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); await sleep(900); }
  if (focusMode && !focusMode.isOpen()) focusMode.open();
  await sleep(2600);
  const stage = document.querySelector('.fm-stage');
  const scene = document.querySelector('.fm-scene.is-on');
  const shot = await io.capturePage();
  let saved = null;
  if (shot && shot.ok) saved = await io.savePng({ dataUrl: shot.dataUrl, name: 'focus100-pond.png' });
  const sway = document.querySelector('.fm-art-sway');
  return {
    ok: true, checks: [],
    sceneSrc: scene && scene.getAttribute('src'),
    swayAnim: sway ? getComputedStyle(sway).animationName : '',
    stage: stage && [Math.round(stage.getBoundingClientRect().width), Math.round(stage.getBoundingClientRect().height)],
    shot: shot && [shot.width, shot.height],
    saved: saved && (saved.ok ? saved.bytes : JSON.stringify(saved)),
  };
})()

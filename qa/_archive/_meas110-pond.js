/* 量：背景图、立绘盒、落地阴影在屏幕上的位置 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { store, registry, focusMode } = window.__ff;
  const s0 = store.get();
  const sp = 'spring_樱花';
  const mins = 40;
  try { localStorage.setItem('yantu.focus.scene', 'pond'); } catch (e) {}
  const plant = { speciesId: sp, minutes: mins, growMin: 210, sessions: 3, lastAt: Date.now(), taskTitle: '写论文', taskTag: '学习' };
  store.replace({
    ...s0,
    settings: { ...(s0.settings || {}), theme: 'light' },
    garden: { ...(s0.garden || {}), current: plant, daily: { date: new Date().toISOString().slice(0, 10), speciesId: sp, harvested: false } },
  }, 'meas');
  registry.activate('pomodoro');
  await sleep(900);
  focusMode.open();
  await sleep(2200);
  const R = (sel) => {
    const n = document.querySelector(sel);
    if (!n) return null;
    const r = n.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom), cx: Math.round(r.x + r.width / 2) };
  };
  const stack = document.querySelector('.fm-art-stack');
  const cs = stack ? getComputedStyle(stack) : null;
  const art = document.querySelector('.fm-art:not([src=""])') || document.querySelector('.fm-art');
  const out = {
    win: [window.innerWidth, window.innerHeight],
    scene: R('.fm-scene.is-on') || R('.fm-scene'),
    stage: R('.fm-stage'),
    stack: R('.fm-art-stack'),
    art: R('.fm-art'),
    ground: R('.fm-ground'),
    bed: R('.fm-ground-bed'),
    glow: R('.fm-glow'),
    artSrc: art ? art.getAttribute('src') : null,
    artNatural: art ? [art.naturalWidth, art.naturalHeight] : null,
    stackStyle: cs ? { w: cs.width, h: cs.height, mb: cs.marginBottom } : null,
  };
  focusMode.close();
  await sleep(400);
  store.replace({ settings: s0.settings, garden: s0.garden }, 'meas-clear');
  return { ok: true, checks: [{ name: 'meas', pass: true }], data: out };
})()

/* 本轮专项：粒子数量、窗口底色联动 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  const s = store.get();
  const now = Date.now();
  store.replace({
    ...s,
    garden: { ...(s.garden || {}), current: { speciesId: 'spring_玫瑰', plantedAt: now - 3600000, growMin: 450, minutes: 260, minutesToday: 260 }, collection: [], decor: [], slots: {}, layout: {} },
  }, 'round97');
  registry.activate('focus');
  await sleep(300);
  window.__ff.focusMode.open();
  await sleep(1500);

  const motes = [...document.querySelectorAll('.fm-mote')];
  const near = motes.filter((m) => m.classList.contains('is-near'));
  const sizes = motes.map((m) => parseFloat(m.style.width)).sort((a, b) => b - a);

  const dark = await window.ff.setTheme('dark');
  const light = await window.ff.setTheme('light');
  const cur = document.documentElement.dataset.theme;
  const back = await window.ff.setTheme(cur === 'dark' ? 'dark' : 'light');

  const out = {
    ok: true,
    checks: [
      { name: 'mote-count>=50', ok: motes.length >= 50, v: motes.length },
      { name: 'mote-near-layer', ok: near.length >= 8, v: near.length },
      { name: 'mote-size-spread', ok: sizes[0] >= 7, v: sizes[0] },
      { name: 'theme-dark-bg', ok: dark && dark.bg === '#101612', v: dark },
      { name: 'theme-light-bg', ok: light && light.bg === '#f3f8f1', v: light },
      { name: 'theme-restore', ok: !!back && back.ok, v: back },
    ],
  };
  return out;
})()

(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { store, registry } = window.__ff;
  const plants = await import('app://local/data/plants.js');

  store.replace({}, 'qa-animation-fps-reset');
  await sleep(300);
  const all = plants.PLANTS;
  const entries = all.map((p, i) => ({
    speciesId: p.id,
    firstAt: Date.now() - 86400000,
    lastAt: Date.now() - i * 1000,
    totalMin: 120,
    count: 4 + (i % 5),
  }));
  const keys = [];
  for (const p of all) {
    const count = 4 + (all.indexOf(p) % 5);
    if (p.type === 'flower') for (let i = 0; i < count; i++) keys.push(p.id + '#' + i);
  }
  store.commit('qa-animation-fps-seed', (d) => {
    d.settings.ui.gardenTab = 'flower';
    d.garden.collection = entries;
    d.garden.decor = keys.slice(0, 160);
  });
  await sleep(500);
  registry.activate('forest');
  await sleep(2000);

  let frames = 0;
  let maxGap = 0;
  let last = performance.now();
  const start = last;
  await new Promise((resolve) => {
    function tick(now) {
      frames += 1;
      maxGap = Math.max(maxGap, now - last);
      last = now;
      if (now - start < 6000) requestAnimationFrame(tick);
      else resolve();
    }
    requestAnimationFrame(tick);
  });
  return {
    ok: true,
    seconds: 6,
    frames,
    fps: Math.round((frames / (performance.now() - start)) * 1000 * 10) / 10,
    maxGapMs: Math.round(maxGap * 10) / 10,
    plants: document.querySelectorAll('.garden-scene .garden-plant').length,
  };
})();

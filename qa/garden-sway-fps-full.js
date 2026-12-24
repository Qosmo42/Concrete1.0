// 花草园满格 160 株摇摆帧率：验证最坏情况下也不会出现肉眼可见的长帧。
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { store, registry } = window.__ff;
  const plants = await import('app://local/data/plants.js');
  const flower = plants.PLANTS.find((p) => p.type === 'flower');
  store.replace({}, 'qa-sway-fps-full-reset');
  await sleep(300);
  const keys = Array.from({ length: 160 }, (_, i) => flower.id + '#' + i);
  store.commit('qa-sway-fps-full-seed', (d) => {
    d.settings.ui.gardenTab = 'flower';
    d.garden.collection = [{ speciesId: flower.id, firstAt: Date.now(), lastAt: Date.now(), totalMin: 120, count: 160 }];
    d.garden.decor = keys.slice();
    d.garden.placed = { flower: keys.slice(), tree: [], grove: [] };
    d.garden.slots = { flower: {}, tree: {}, grove: {} };
  });
  await sleep(300);
  registry.activate('forest');
  await sleep(1800);
  await Promise.all([...document.querySelectorAll('.garden-plant img')].map((img) => (
    img.complete ? Promise.resolve() : new Promise((r) => { img.onload = r; img.onerror = r; })
  )));
  await sleep(500);
  const nodes = document.querySelectorAll('.garden-scene .garden-plant');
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
    ok: nodes.length === 160,
    plants: nodes.length,
    fps: Math.round((frames / (performance.now() - start)) * 1000 * 10) / 10,
    maxGapMs: Math.round(maxGap * 10) / 10,
  };
})();

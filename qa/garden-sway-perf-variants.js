// 花园摇摆性能对照：96 株满负荷下，逐项关掉 will-change / drop-shadow / 背景装饰，看长帧是否下降。
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { store, registry } = window.__ff;
  const plants = await import('app://local/data/plants.js');
  const flower = plants.PLANTS.find((p) => p.type === 'flower');
  const keys = Array.from({ length: 96 }, (_, i) => flower.id + '#' + i);

  store.replace({}, 'qa-sway-perf-reset');
  await sleep(300);
  store.commit('qa-sway-perf-seed', (d) => {
    d.settings.ui.gardenTab = 'flower';
    d.garden.collection = [{ speciesId: flower.id, firstAt: Date.now(), lastAt: Date.now(), totalMin: 120, count: 96 }];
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

  async function probe(ms = 4000) {
    let frames = 0;
    let maxGap = 0;
    let last = performance.now();
    const start = last;
    await new Promise((resolve) => {
      function tick(now) {
        frames += 1;
        maxGap = Math.max(maxGap, now - last);
        last = now;
        if (now - start < ms) requestAnimationFrame(tick);
        else resolve();
      }
      requestAnimationFrame(tick);
    });
    return {
      fps: Math.round((frames / (performance.now() - start)) * 1000 * 10) / 10,
      maxGapMs: Math.round(maxGap * 10) / 10,
    };
  }

  const style = document.createElement('style');
  document.head.append(style);
  const setCss = (text) => { style.textContent = text; };

  setCss('');
  const base = await probe();

  setCss('.garden-plant{will-change:auto!important}');
  const noWillChange = await probe();

  setCss('.garden-plant img{filter:none!important}');
  const noShadow = await probe();

  setCss('.garden-plant{will-change:auto!important}.garden-plant img{filter:none!important}');
  const noBoth = await probe();

  style.remove();
  return {
    ok: true,
    plants: document.querySelectorAll('.garden-scene .garden-plant').length,
    base,
    noWillChange,
    noShadow,
    noBoth,
  };
})();

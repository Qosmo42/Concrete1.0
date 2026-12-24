(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const plants = await import('app://local/data/plants.js');
  ff.store.replace({}, 'qa-r18-garden-shot-reset');
  await sleep(300);
  const flowers = plants.PLANTS.filter(p => p.type === 'flower');
  const collection = flowers.map((p, i) => ({
    speciesId: p.id,
    firstAt: Date.now() - 86400000,
    lastAt: Date.now() - i * 1000,
    totalMin: 180,
    count: 12,
  }));
  const keys = [];
  for (const p of flowers) for (let i = 0; i < 3; i += 1) keys.push(p.id + '#' + i);
  ff.store.commit('qa-r18-garden-shot-seed', (d) => {
    d.settings.ui.gardenTab = 'flower';
    d.garden.collection = collection;
    d.garden.placed = { flower: keys.slice(0, 160), tree: [], grove: [] };
    d.garden.slots = { flower: {}, tree: {}, grove: {} };
  });
  await sleep(500);
  ff.registry.activate('forest');
  await sleep(1400);
  document.querySelectorAll('.dialog-backdrop, dialog[open]').forEach((x) => x.remove());
  await sleep(300);
  const count = document.querySelectorAll('.garden-scene .garden-plant').length;
  let saved = null;
  try {
    const shot = await ff.capturePage();
    if (shot && shot.ok) saved = await ff.savePng({ dataUrl: shot.dataUrl, name: 'r18-full-garden.png' });
    else saved = { ok: false, error: shot && shot.error };
  } catch (e) { saved = { ok: false, error: String(e) }; }
  await sleep(115000);
  return { count, saved };
})()

(async () => {
  // 截图专用：铺满花草 160 / 树木 60，并滚到花园卡，便于检查真实密度和层次。
  const { store } = window.__ff;
  const plants = await import('app://local/data/plants.js');
  store.replace({}, 'qa-hex-shot-reset');
  await new Promise((r) => setTimeout(r, 220));
  const entries = plants.PLANTS.map((p, i) => ({
    speciesId: p.id,
    firstAt: Date.now() - 8e7,
    lastAt: Date.now() - i * 1000,
    totalMin: 120,
    count: 4 + (i % 5),
  }));
  const keys = { flower: [], tree: [] };
  for (const p of plants.PLANTS) {
    const count = 4 + (plants.PLANTS.indexOf(p) % 5);
    for (let i = 0; i < count; i++) keys[p.type].push(p.id + '#' + i);
  }
  const tab = window.__qaGardenTab || 'flower';
  store.commit('qa-hex-shot-seed', (d) => {
    d.settings.ui.gardenTab = tab;
    d.garden.collection = entries;
    d.garden.decor = [...keys.flower.slice(0, 160), ...keys.tree.slice(0, 60)];
    d.garden.slots = { flower: {}, tree: {} };
    d.garden.layout = {};
  });
  await new Promise((r) => setTimeout(r, 700));
  const scene = document.querySelector('.garden-scene');
  if (scene) scene.scrollIntoView({ block: 'center', inline: 'nearest' });
  await new Promise((r) => setTimeout(r, 500));
  return { tab, flower: keys.flower.length, tree: keys.tree.length };
})();

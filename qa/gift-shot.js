// 礼物弹窗截图用：按 __FF_THEME 设主题，造一个当季花草到手场景并打开弹窗。
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const plants = await import('app://local/data/plants.js');
  const season = plants.seasonOf();
  const flower = plants.PLANTS.find(p => p.season === season && p.type === 'flower');
  if (!flower) return 'no-flower';
  const tree = plants.PLANTS.find(p => p.season === season && p.type === 'tree');
  const { store, registry } = window.__ff;
  const theme = window.__FF_THEME === 'dark' ? 'dark' : 'light';

  store.replace({}, 'qa-gift-shot-reset');
  await sleep(260);
  store.commit('qa-gift-shot-seed', (d) => {
    d.settings.app.guideSeen = true;
    d.settings.app.theme = theme;
    d.settings.ui.lastPage = 'forest';
    d.settings.ui.gardenTab = 'flower';
    d.garden.collection = [
      { speciesId: flower.id, count: 4, firstAt: Date.now() - 86400000, lastAt: Date.now(), totalMin: 150 },
      { speciesId: tree ? tree.id : flower.id, count: 2, firstAt: Date.now() - 86400000, lastAt: Date.now(), totalMin: 150 },
    ];
    d.garden.decor = [];
    d.garden.slots = { flower: {}, tree: {} };
    d.garden.gift = { lastDate: '', lastKind: 'none', lastSpeciesId: '', lastAt: 0 };
  });
  window.__ff.theme.apply(theme);
  registry.activate('forest');
  await sleep(420);
  let i = 0;
  const vals = [0.65, 0.2];
  window.__ff.dailyGift.show({
    store,
    registry,
    qa: false,
    force: true,
    rand: () => vals[Math.min(i++, vals.length - 1)],
  });
  await sleep(700);
  return window.__ff.dailyGift.debug(store.get().garden.collection, season);
})();

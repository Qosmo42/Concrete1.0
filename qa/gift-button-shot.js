// 每日礼物按钮截图：按 __FF_THEME 设主题，重置为只有一株花草的状态，让按钮处于可领取。
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const plants = await import('app://local/data/plants.js');
  const season = plants.seasonOf();
  const flower = plants.PLANTS.find(p => p.season === season && p.type === 'flower');
  if (!flower) return 'no-flower';
  const { store, registry } = window.__ff;
  const theme = window.__FF_THEME === 'dark' ? 'dark' : 'light';

  const host = document.getElementById('dialog-host');
  if (host) { host.hidden = true; host.innerHTML = ''; }

  store.replace({}, 'qa-gift-button-shot-reset');
  await sleep(260);
  store.commit('qa-gift-button-shot-seed', (d) => {
    d.settings.app.guideSeen = true;
    d.settings.app.theme = theme;
    d.settings.ui.lastPage = 'forest';
    d.settings.ui.gardenTab = 'flower';
    d.garden.collection = [
      { speciesId: flower.id, count: 2, firstAt: Date.now() - 86400000, lastAt: Date.now(), totalMin: 120 },
    ];
    d.garden.decor = [];
    d.garden.slots = { flower: {}, tree: {} };
    d.garden.gift = { lastDate: '', lastKind: 'none', lastSpeciesId: '', lastAt: 0 };
  });
  window.__ff.theme.apply(theme);
  registry.activate('forest');
  await sleep(450);
  const page = document.getElementById('page-host');
  if (page) page.scrollTop = 0;
  await sleep(250);
  return { theme, season, flower: flower.id, btn: (document.querySelector('[data-ref="giftBtn"]') || {}).textContent || '' };
})();

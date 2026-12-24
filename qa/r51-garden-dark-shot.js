/* 深色花园分享预览视觉验收 */
(async () => {
  const { store, registry, theme } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  store.replace({}, 'qa-r51-dark-reset');
  await sleep(300);
  store.commit('qa-r51-dark-garden', (d) => {
    const ids = ['summer_仙人掌球', 'summer_蒲公英丛', 'summer_蓝果荆棘', 'summer_西瓜禾', 'summer_蝴蝶兰', 'summer_辣椒丛'];
    d.garden.collection = ids.map((id, i) => ({ speciesId: id, count: 1, firstAt: 1 + i, lastAt: 1 + i, totalMin: 120 }));
    d.garden.decor = ids.map(id => id + '#0');
    d.garden.slots = { flower: {}, tree: {} };
    ids.forEach((id, i) => { d.garden.slots.flower[id + '#0'] = i * 3 + 2; });
    d.settings.ui.gardenTab = 'flower';
  });
  theme.apply('dark');
  registry.activate('forest');
  await sleep(2200);
  document.querySelector('[data-ref="gardenShare"]').click();
  for (let i = 0; i < 30 && !document.querySelector('.garden-share-mask .garden-share-preview img'); i++) await sleep(150);
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 300))));
  const cap = await window.ff.capturePage();
  if (!cap.ok) return { ok: false, error: cap.error };
  const saved = await window.ff.savePng({ dataUrl: cap.dataUrl, name: 'r51-garden-dark.png' });
  return { ok: !!saved.ok, saved, theme: document.documentElement.dataset.theme };
})();

(async () => {
  document.documentElement.dataset.theme = 'dark';
  const ff = window.__ff;
  const plants = await import('app://local/data/plants.js');
  const base = ff.store.get();
  const garden = base.garden || {};
  const ice = plants.PLANTS.find((p) => p.name === '冰晶花');
  const collection = (garden.collection || []).filter((c) => c.speciesId !== ice.id);
  collection.push({
    speciesId: ice.id,
    firstAt: Date.now() - 86400000 * 11,
    lastAt: Date.now(),
    totalMin: ice.growMin,
    count: 1,
    lastTaskTitle: '背单词',
    lastTaskTag: 'IELTS',
  });
  ff.store.replace({ ...base, garden: { ...garden, collection } }, 'qa-catalog-ice');
  await new Promise((r) => setTimeout(r, 650));
  document.querySelector('.cat-tab[data-season="special"]')?.click();
  await new Promise((r) => setTimeout(r, 650));
  const card = [...document.querySelectorAll('.cat-card')].find((c) => c.dataset.plant === ice.id);
  card?.click();
  await new Promise((r) => setTimeout(r, 800));
})()

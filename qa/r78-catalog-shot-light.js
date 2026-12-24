(async () => {
  const ff = window.__ff;
  const plants = await import('app://local/data/plants.js');
  const base = ff.store.get();
  const garden = base.garden || {};
  const picked = plants.PLANTS
    .filter((p) => p.season === 'spring')
    .slice(0, 22)
    .concat(plants.PLANTS.filter((p) => p.season === 'summer').slice(0, 5));
  const now = Date.now();
  ff.store.replace({
    ...base,
    garden: {
      ...garden,
      collection: picked.map((p, i) => ({
        speciesId: p.id,
        firstAt: now - (i + 1) * 86400000,
        lastAt: now - i * 3600000,
        totalMin: p.growMin,
        count: 1,
      })),
    },
  }, 'qa-catalog-shot');
  await new Promise((r) => setTimeout(r, 600));
  document.querySelector('.cat-tab[data-season="all"]')?.click();
  await new Promise((r) => setTimeout(r, 700));
})()

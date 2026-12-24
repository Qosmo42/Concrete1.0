(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const plants = await import('app://local/data/plants.js');
  const time = await import('app://local/core/time.js');
  const base = ff.store.get();
  const season = plants.seasonOf(new Date());
  const poolPlant = plants.PLANTS.find(p => p.season === season && p.type === 'flower'
    && !p.challengeOnly && !p.special);
  ff.store.replace({
    ...base,
    sessions: [],
    garden: {
      ...(base.garden || {}),
      daily: { date: time.dateKey(), speciesId: poolPlant.id, harvested: false },
      current: null,
      collection: [], challenges: {
        completed: {}, records: {},
        pending: [{ id: 'qa-debug-plant', kind: 'plant', speciesId: 'special_抹茶蛋糕花', challengeId: 'rank', tierId: 'II', periodKey: '2026-C', recordKey: '', giftCount: 0, createdAt: Date.now() }],
      }, restUntil: 0, restSpeciesId: '',
    },
  }, 'qa-pending-debug');
  ff.registry.activate('forest');
  await sleep(700);
  document.querySelector('[data-ref="challengeBtn"]')?.click();
  await sleep(900);
  const img = document.querySelector('.challenge-pending-art img');
  await new Promise(r => setTimeout(r, 600));
  const before = { complete: img?.complete, naturalWidth: img?.naturalWidth, naturalHeight: img?.naturalHeight, src: img?.getAttribute('src'), rect: img ? img.getBoundingClientRect().toJSON() : null };
  window.resizeTo(1052, 660);
  await new Promise(r => setTimeout(r, 500));
  return { before, innerWidth: window.innerWidth, innerHeight: window.innerHeight, outerWidth: window.outerWidth };
})()

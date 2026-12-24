(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const plants = await import('app://local/data/plants.js');
  const time = await import('app://local/core/time.js');
  const today = time.dateKey();
  const cake = plants.plantById('special_五月蛋糕树');
  const daily = plants.PLANTS.find(p => p.season === plants.seasonOf(new Date()) && p.type === 'flower' && !p.challengeOnly && !p.special);
  const baseGarden = { ...ff.store.get().garden, daily: { date: today, speciesId: daily.id, harvested: false }, current: null, collection: [], challenges: { completed: {} }, restUntil: 0, restSpeciesId: '' };
  ff.store.replace({ sessions: [{ kind: 'focus', start: Date.now() - 10000, end: Date.now(), min: 25, completed: true }], garden: { ...baseGarden, current: { speciesId: cake.id, plantedAt: Date.now(), minutes: 0, growMin: cake.growMin, deadlineAt: Date.now() + plants.DAY_MS, taskTitle: '', taskTag: '', sessions: 0, lastAt: Date.now(), mode: 'challenge' } } }, 'qa-debug');
  ff.registry.activate('forest');
  await sleep(500);
  ff.store.commit('qa-debug-near', (d) => {
    d.garden.current.minutes = d.garden.current.growMin - 1;
    d.garden.current.deadlineAt = Date.now() + plants.DAY_MS;
  });
  await sleep(200);
  ff.bus.emit('focus:recorded', { session: { kind: 'focus', min: 1, taskTitle: '', tag: '' } });
  await sleep(800);
  const bloom = document.querySelector('.seed-hero.is-bloom');
  const close = document.querySelector('[data-ref="celebrateClose"]');
  const before = { bloom: bloom?.className || '', text: bloom?.textContent || '', close: !!close, heroKey: document.querySelector('.seed-hero')?.dataset.heroKey || '' };
  close?.click();
  await sleep(500);
  const after = {
    heroes: Array.from(document.querySelectorAll('.seed-hero')).map(x => ({ cls: x.className, key: x.dataset.heroKey, text: x.textContent.slice(0, 60) })),
    plantBtn: !!document.querySelector('[data-ref="plantBtn"]'),
    current: ff.store.get().garden.current,
    daily: ff.store.get().garden.daily,
  };
  return { before, after };
})();

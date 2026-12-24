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
      current: {
        speciesId: poolPlant.id, plantedAt: Date.now(), minutes: 10,
        growMin: poolPlant.growMin, deadlineAt: Date.now() + plants.DAY_MS * 2,
        taskTitle: '', taskTag: '', sessions: 0, lastAt: Date.now(), mode: 'daily',
      },
      collection: [],
      challenges: {
        completed: {}, records: {}, bestStreak: 0, bestStreakAt: 0,
        pending: [{ id: 'qa-busy-plant', kind: 'plant', speciesId: 'special_抹茶蛋糕花', challengeId: 'rank', tierId: 'II', periodKey: '2026-C', recordKey: '', giftCount: 0, createdAt: Date.now() }],
      },
      restUntil: 0, restSpeciesId: '',
    },
  }, 'qa-pending-busy');
  ff.registry.activate('forest');
  await sleep(600);
  document.querySelector('[data-ref="challengeBtn"]')?.click();
  await sleep(700);
  const btn = document.querySelector('[data-reward-plant]');
  const before = { text: btn?.textContent, disabled: btn?.disabled, title: btn?.title, currentId: ff.store.get().garden.current?.speciesId, pending: ff.store.get().garden.challenges.pending.length };
  btn?.click();
  await sleep(300);
  const after = { text: btn?.textContent, disabled: btn?.disabled, pending: ff.store.get().garden.challenges.pending.length, currentId: ff.store.get().garden.current?.speciesId, toast: document.querySelector('.toast')?.textContent || '' };
  return { ok: before.text === '等地空出来' && before.disabled === true && before.pending === 1 && after.pending === 1, before, after };
})()

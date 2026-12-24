(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const plants = await import('app://local/data/plants.js');
  const time = await import('app://local/core/time.js');
  const base = ff.store.get();
  const season = plants.seasonOf(new Date());
  const poolPlant = plants.PLANTS.find(p => p.season === season && p.type === 'flower'
    && !p.challengeOnly && !p.special);
  const start = new Date();
  start.setHours(10, 0, 0, 0);
  const first = new Date(start.getFullYear(), 8, 1, 10, 0, 0, 0).getTime();
  const sessions = [];
  for (let ts = first; ts <= start.getTime(); ts += plants.DAY_MS) {
    sessions.push({ kind: 'focus', start: ts, min: 40, completed: true, taskTitle: '', tag: '' });
  }
  ff.store.replace({
    ...base,
    sessions,
    garden: {
      ...(base.garden || {}),
      daily: { date: time.dateKey(), speciesId: poolPlant.id, harvested: false },
      current: null,
      collection: [{ speciesId: poolPlant.id, firstAt: Date.now(), lastAt: Date.now(), totalMin: 0, count: 1 }],
      challenges: {
        completed: {},
        records: { 'rank:2026-C:I': { status: 'claimed', claimedAt: Date.now() } },
        pending: [
          { id: 'visual-plant', kind: 'plant', speciesId: 'special_抹茶蛋糕花', challengeId: 'rank', periodKey: '2026-C', tierId: 'II', giftCount: 0, createdAt: Date.now() },
          { id: 'visual-gift', kind: 'gift', challengeId: 'rank', periodKey: '2026-C', tierId: 'IV', giftCount: 7, createdAt: Date.now() },
        ],
        bestStreak: 0,
        bestStreakAt: 0,
      },
      restUntil: 0,
      restSpeciesId: '',
    },
  }, 'qa-center-visual');
  ff.registry.activate('forest');
  await sleep(650);
  document.querySelector('[data-ref="challengeBtn"]')?.click();
  await sleep(800);
  await sleep(30000);
  return { ok: !!document.querySelector('.challenge-center-dialog'), width: window.innerWidth, height: window.innerHeight };
})()

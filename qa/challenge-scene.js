(async () => {
  const ff = window.__ff;
  const mode = window.__QA_MODE || 'wide';
  const narrow = mode.startsWith('narrow');
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const plants = await import('app://local/data/plants.js');
  const time = await import('app://local/core/time.js');
  const base = ff.store.get();
  const season = plants.seasonOf(new Date());
  const poolPlant = plants.PLANTS.find(p => p.season === season && p.type === 'flower'
    && !p.challengeOnly && !p.special);
  const w = narrow ? 1052 : 1392;
  const h = narrow ? 660 : 937;
  window.resizeTo(w, h);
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
        records: { 'rank:2026-C:I': { status: 'claimed', claimedAt: Date.now() } },
        pending: [
          { id: 'visual-plant', kind: 'plant', speciesId: 'special_抹茶蛋糕花', challengeId: 'rank', periodKey: '2026-C', tierId: 'II', recordKey: '', giftCount: 0, createdAt: Date.now() },
          { id: 'visual-gift', kind: 'gift', speciesId: '', challengeId: 'rank', periodKey: '2026-C', tierId: 'IV', recordKey: '', giftCount: 7, createdAt: Date.now() },
        ],
        bestStreak: 0,
        bestStreakAt: 0,
      },
      restUntil: 0,
      restSpeciesId: '',
    },
  }, 'qa-center-scene');
  ff.registry.activate('forest');
  document.documentElement.dataset.theme = mode.startsWith('dark') ? 'dark' : 'light';
  await sleep(550);
  document.querySelector('[data-ref="challengeBtn"]')?.click();
  await sleep(160);
  const img = document.querySelector('.challenge-pending-art img');
  if (img) await img.decode().catch(() => {});
  await sleep(440);
  if (mode === 'detail') {
    const card = document.querySelector('[data-challenge-open="seven-petals"]');
    card?.click();
    await sleep(500);
  }
  if (mode === 'cards' || mode === 'narrow-cards' || mode === 'dark-cards') {
    const body = document.querySelector('.challenge-center-body');
    const card = document.querySelector('.challenge-center-card');
    if (body && card) {
      const bodyTop = body.getBoundingClientRect().top;
      body.scrollTop += card.getBoundingClientRect().top - bodyTop - 70;
    }
    await sleep(260);
  }
  if (mode === 'new-challenges' || mode === 'dark-new-challenges') {
    const body = document.querySelector('.challenge-center-body');
    const card = document.querySelector('[data-challenge-open="mid-autumn"]')?.closest('.challenge-center-card');
    if (body && card) {
      const bodyTop = body.getBoundingClientRect().top;
      body.scrollTop += card.getBoundingClientRect().top - bodyTop - 70;
    }
    await sleep(260);
  }
  if (mode === 'cards-mid' || mode === 'cards-bottom') {
    const body = document.querySelector('.challenge-center-body');
    if (body) {
      body.scrollTop = mode === 'cards-bottom' ? body.scrollHeight : body.scrollHeight * 0.58;
    }
    await sleep(300);
  }
  if (mode === 'upcoming' || mode === 'dark-upcoming') {
    document.querySelector('.challenge-filter-btn[data-filter="upcoming"]')?.click();
    await sleep(160);
    const body = document.querySelector('.challenge-center-body');
    const card = document.querySelector('.challenge-center-card.is-not-started');
    if (body && card) {
      const bodyTop = body.getBoundingClientRect().top;
      body.scrollTop += card.getBoundingClientRect().top - bodyTop - 90;
    }
    await sleep(300);
  }
  if (mode === 'grouped') {
    const body = document.querySelector('.challenge-center-body');
    const section = document.querySelector('.challenge-groups-section');
    if (body && section) {
      const bodyTop = body.getBoundingClientRect().top;
      body.scrollTop += section.getBoundingClientRect().top - bodyTop - 16;
    }
    await sleep(300);
  }
  if (mode === 'rank') {
    const body = document.querySelector('.challenge-center-body');
    const rank = document.querySelector('.challenge-rank-card');
    if (body && rank) {
      const bodyTop = body.getBoundingClientRect().top;
      body.scrollTop += rank.getBoundingClientRect().top - bodyTop - 18;
    }
    await sleep(260);
  }
  if (mode === 'detail-off') {
    const card = document.querySelector('[data-challenge-open="earth-day"]');
    card?.click();
    await sleep(500);
  }
  if (mode === 'detail-monthly') {
    const card = document.querySelector('[data-challenge-open="monthly-lucky"]');
    card?.click();
    await sleep(500);
  }
  if (mode === 'detail-christmas') {
    const card = document.querySelector('[data-challenge-open="christmas"]');
    card?.click();
    await sleep(500);
  }
  if (mode === 'detail-tiers') {
    const card = document.querySelector('[data-challenge-open="catalog"]');
    card?.click();
    await sleep(500);
    const body = document.querySelector('.challenge-detail-body');
    if (body) body.scrollTop = 150;
    await sleep(220);
  }
  return {
    mode,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    center: !!document.querySelector('.challenge-center-dialog'),
    detail: !!document.querySelector('.challenge-detail-dialog'),
    theme: document.documentElement.dataset.theme || 'light',
  };
})()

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
      collection: [], challenges: { completed: {}, records: {}, pending: [] }, restUntil: 0, restSpeciesId: '',
    },
  }, 'qa-detail-debug');
  ff.registry.activate('forest');
  await sleep(900);
  document.querySelector('[data-ref="challengeBtn"]')?.click();
  await sleep(600);
  const cardBtn = document.querySelector('[data-challenge-open="seven-petals"]');
  const centerBefore = { card: !!cardBtn, hostHidden: document.getElementById('dialog-host')?.hidden, hostChildren: document.getElementById('dialog-host')?.childElementCount };
  cardBtn?.click();
  await sleep(900);
  const host = document.getElementById('dialog-host');
  const detail = document.querySelector('.challenge-detail-dialog');
  const rect = detail?.getBoundingClientRect();
  return {
    centerBefore,
    hostHidden: host?.hidden,
    hostChildren: host?.childElementCount,
    hostText: (host?.textContent || '').slice(0, 300),
    detail: !!detail,
    detailRect: rect ? { x: rect.x, y: rect.y, w: rect.width, h: rect.height } : null,
    detailDisplay: detail ? getComputedStyle(detail).display : '',
    detailBg: detail ? getComputedStyle(detail).backgroundColor : '',
    detailZ: detail ? getComputedStyle(detail).zIndex : '',
    pageText: (document.querySelector('#page-host')?.textContent || '').slice(0, 120),
  };
})()

/* R98 播种核对：先写图鉴再写装饰，确认 90 株都能进 decor（排除播种顺序造成的丢株） */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  const now = Date.now();
  const s = store.get();
  const flowerIds = ['spring_玫瑰', 'winter_草莓马卡龙', 'spring_郁金香'];
  const treeIds = ['spring_樱花', 'spring_竹子', 'spring_紫藤'];
  const col = [
    ...flowerIds.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 450, count: 5 })),
    ...treeIds.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 620, count: 25 })),
  ];
  const decor = [];
  for (const id of flowerIds) for (let i = 0; i < 5; i++) decor.push(id + '#' + i);
  for (const id of treeIds) for (let i = 0; i < 25; i++) decor.push(id + '#' + i);
  store.replace({
    ...s,
    settings: { ...(s.settings || {}), theme: 'light', ui: { ...((s.settings || {}).ui || {}), gardenTab: 'flower' } },
    garden: { ...(s.garden || {}), current: null, decor: [], layout: {}, slots: {}, collection: col },
  }, 'seed98');
  await sleep(600);
  store.commit('seed98-decor', (d) => { d.garden.decor = decor.slice(); });
  await sleep(600);
  const g1 = store.get().garden;
  store.commit('seed98-decor2', (d) => { d.garden.decor = decor.slice(); });
  await sleep(600);
  const g2 = store.get().garden;
  registry.activate('forest');
  await sleep(2200);
  const sc = document.querySelector('.garden-scene');
  const out = {
    ok: true, checks: [],
    afterFirst: g1.decor.length,
    afterSecond: g2.decor.length,
    sub: ((document.querySelector('[data-ref="gardenSub"]') || {}).textContent || '').trim(),
    plants: sc.querySelectorAll('.garden-plant').length,
    missing: decor.filter((k) => !g2.decor.includes(k)),
  };
  return out;
})()

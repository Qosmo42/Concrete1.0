/* R98 联动核对：切到树林花园后连续采样植物数，看是否先少后补齐 */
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
    garden: { ...(s.garden || {}), current: null, decor, layout: {}, slots: {}, collection: col },
  }, 'flow98');
  registry.activate('forest');
  await sleep(2600);

  const sc = () => document.querySelector('.garden-scene');
  const cnt = () => (sc() ? sc().querySelectorAll('.garden-plant').length : -1);
  const cls = () => (sc() ? sc().className : '');
  const sub = () => ((document.querySelector('[data-ref="gardenSub"]') || {}).textContent || '').trim();
  const next = () => document.querySelector('[data-ref="gardenNext"]').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));

  const samples = [];
  samples.push(['start', cls(), cnt(), sub()]);
  for (let step = 1; step <= 2; step++) {
    next();
    for (let t = 0; t < 12; t++) {
      await sleep(250);
      samples.push(['click' + step + '+' + ((t + 1) * 250) + 'ms', cls(), cnt(), sub()]);
    }
    await sleep(1500);
    samples.push(['click' + step + '+settled', cls(), cnt(), sub()]);
  }
  return { ok: true, checks: [], samples };
})()

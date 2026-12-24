/* R98 归属算法核对：用 store 里的数据在页面里重算一遍，和 DOM 上看到的数量对齐 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store, plants } = window.__ff;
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
  }, 'audit98b');
  registry.activate('forest');
  await sleep(2600);

  const d = store.get();
  const list = d.garden.decor || [];
  const uniq = Array.from(new Set(list));
  const ff = window.__ff || {};
  const domCount = {};
  for (const cls of ['flower', 'tree', 'grove']) {
    const sc = document.querySelector('.garden-scene.' + 'is-' + cls);
    if (!sc) { domCount[cls] = 'no-scene'; continue; }
    const m = {};
    sc.querySelectorAll('.garden-plant').forEach((n) => {
      const key = n.getAttribute('data-plant') || n.getAttribute('data-key') || n.dataset.plant || n.dataset.key || '?';
      const id = key.split('#')[0];
      m[id] = (m[id] || 0) + 1;
    });
    domCount[cls] = m;
  }
  const out = {
    ok: true, checks: [],
    ffKeys: Object.keys(ff),
    decor: list.length, uniq: uniq.length, byId: uniq.reduce((m, k) => { const id = k.split('#')[0]; m[id] = (m[id] || 0) + 1; return m; }, {}),
    domCount,
    scenes: Array.from(document.querySelectorAll('.garden-scene')).map((n) => n.className),
    tab: ((document.querySelector('.garden-switch-name') || {}).textContent || '').trim(),
    sub: ((document.querySelector('[data-ref="gardenSub"]') || {}).textContent || '').trim(),
  };
  return out;
})()

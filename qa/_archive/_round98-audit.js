/* R98 数据核对：decor 键数、按类型分组、各园归属数量 */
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
  }, 'audit98');
  registry.activate('forest');
  await sleep(2500);
  const d = store.get();
  const out = { ok: true, checks: [], decorIn: decor.length, decorStored: (d.garden.decor || []).length, slots: Object.keys(d.garden.slots || {}) };
  out.collection = (d.garden.collection || []).map((x) => x.speciesId + ':' + x.count);
  const sc = document.querySelector('.garden-scene');
  const groups = {};
  sc.querySelectorAll('.garden-plant').forEach((n) => {
    const k = (n.getAttribute('data-plant') || n.dataset.plant || '');
    groups[k] = (groups[k] || 0) + 1;
  });
  out.flowerGroups = groups;
  out.buckets = {};
  for (const id of Object.keys(d.garden.slots || {})) {
    const b = d.garden.slots[id] || {};
    out.buckets[id] = Object.entries(b).slice(0, 6).map(([k, v]) => k + '=' + v).concat(['#' + Object.keys(b).length]);
  }
  return out;
})()

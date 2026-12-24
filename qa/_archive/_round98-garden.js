/* R98 三座花园：花草 + 树木 + 树林，两座树园共享仓库；量格子数、行距、背景与仓库文案 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  const io = window.ff;
  const now = Date.now();
  const s = store.get();
  const flowerIds = ['spring_玫瑰', 'winter_草莓马卡龙', 'spring_郁金香'];
  const treeIds = ['spring_樱花', 'spring_竹子', 'spring_紫藤'];
  const col = [
    ...flowerIds.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 450, count: 5 })),
    ...treeIds.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 620, count: 25 })),
  ];
  store.replace({
    ...s,
    settings: { ...(s.settings || {}), ui: { ...((s.settings || {}).ui || {}), gardenTab: 'flower' } },
    garden: { ...(s.garden || {}), current: null, decor: [], layout: {}, slots: {}, collection: col },
  }, 'probe98');
  registry.activate('forest');
  await sleep(2400);

  // 全部摆进花园：花草 15 株、树木 75 株（树木园满了之后自动落到树林园）
  const allKeys = [];
  for (const id of flowerIds) for (let i = 0; i < 5; i++) allKeys.push(id + '#' + i);
  for (const id of treeIds) for (let i = 0; i < 25; i++) allKeys.push(id + '#' + i);
  store.commit('probe98-decor', (d) => { d.garden.decor = allKeys; });
  await sleep(1200);

  const snap = () => {
    const sc = document.querySelector('.garden-scene');
    const cs = getComputedStyle(sc);
    const r = sc.getBoundingClientRect();
    const q = (sel) => (document.querySelector(sel) || {}).textContent || '';
    const plants = Array.from(sc.querySelectorAll('.garden-plant'));
    const bottoms = Array.from(new Set(plants.map((n) => Number((n.style.bottom || '0').replace('%', '')))))
      .sort((a, b) => b - a);
    const rows = bottoms.length;
    const stepPct = rows > 1 ? bottoms[0] - bottoms[1] : 0;
    const rowPx = Math.round(stepPct * r.height / 100);
    const cellPx = plants.length
      ? Math.round(plants[0].getBoundingClientRect().height / 1.18)
      : 0;
    return {
      cls: sc.className,
      name: q('.garden-switch-name').trim(),
      sub: q('[data-ref="gardenSub"]').trim(),
      whCount: q('.garden-warehouse-count').trim(),
      note: q('[data-ref="gardenNote"]').slice(0, 36),
      bg: (cs.backgroundImage || '').match(/gardens\/[a-z\-]+\.png/g),
      cells: sc.querySelectorAll('.garden-grid > *').length,
      hasGrid: !!sc.querySelector('.garden-grid'),
      plots: sc.querySelectorAll('.garden-grid .garden-plot').length,
      plants: plants.length,
      rows,
      rowPx,
      cellPx,
      rect: [Math.round(r.width), Math.round(r.height)],
      empty: !!sc.querySelector('.garden-empty'),
    };
  };

  const out = { ok: true, checks: [], tabs: {} };
  const nameNow = () => ((document.querySelector('.garden-switch-name') || {}).textContent || '').trim();
  const setTab = (id) => store.commit('probe98-tab', (d) => {
    if (!d.settings) d.settings = {};
    if (!d.settings.ui) d.settings.ui = {};
    d.settings.ui.gardenTab = id;
  });
  for (const key of ['flower', 'tree', 'grove']) {
    setTab(key);
    await sleep(1500);
    document.querySelector('.garden-scene').scrollIntoView({ block: 'center' });
    await sleep(500);
    out.tabs[key] = snap();
  }
  // 单点一次 › 的顺序：花草 → 树木 → 树林 → 花草
  const order = [];
  setTab('flower');
  await sleep(1200);
  order.push(nameNow());
  for (let i = 0; i < 3; i++) {
    document.querySelector('[data-ref="gardenNext"]').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await sleep(1400);
    order.push(nameNow());
  }
  out.clickOrder = order;
  return out;
})()

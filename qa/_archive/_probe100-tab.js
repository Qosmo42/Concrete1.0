(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  const now = Date.now();
  const s = store.get();
  const col = [
    { speciesId: 'spring_玫瑰', firstAt: now - 86400000, lastAt: now, totalMin: 300, count: 4 },
    { speciesId: 'spring_樱花', firstAt: now - 86400000, lastAt: now, totalMin: 600, count: 6 },
  ];
  store.replace({
    ...s,
    settings: { ...(s.settings || {}), theme: 'light', ui: { ...((s.settings || {}).ui || {}), gardenTab: 'tree' } },
    garden: {
      ...(s.garden || {}), current: null, decor: [], layout: {}, slots: {},
      placed: { flower: ['spring_玫瑰#0'], tree: ['spring_樱花#0', 'spring_樱花#1', 'spring_樱花#2'], grove: [] },
      collection: col,
    },
  }, 'probe100');
  await sleep(400);
  registry.activate('forest');
  await sleep(2500);
  const exitBtn = document.querySelector('.fm-exit');
  if (exitBtn) { exitBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); await sleep(1200); }
  await sleep(1500);
  const g = store.get().garden;
  const scene = document.querySelector('.garden-scene');
  return {
    ok: true, checks: [],
    placed: g.placed,
    coll: (g.collection || []).map((c) => c.speciesId + ':' + c.count),
    tab: (store.get().settings.ui || {}).gardenTab,
    sceneCls: scene && scene.className,
    plants: document.querySelectorAll('.garden-plant').length,
    plantsTree: document.querySelectorAll('.garden-plant.is-tree').length,
    classes: Array.from(document.querySelectorAll('.garden-plant')).slice(0, 4).map((n) => n.className),
  };
})()

(async () => {
  const ff = window.__ff;
  const now = Date.now();
  const s = ff.store.get();
  const deck = ['spring_玫瑰#0', 'winter_草莓马卡龙#0', 'spring_郁金香#0'];
  const ids = ['spring_玫瑰', 'winter_草莓马卡龙', 'spring_郁金香'];
  ff.store.replace({
    ...s,
    settings: { ...(s.settings || {}), ui: { ...((s.settings || {}).ui || {}), gardenTab: 'flower' } },
    garden: {
      ...(s.garden || {}),
      decor: deck,
      layout: {},
      slots: {},
      collection: ids.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 450, count: 1 })),
    },
  }, 'qa-shot-garden');
  ff.registry.activate('forest');
  await new Promise((r) => setTimeout(r, 1600));
  return true;
})()

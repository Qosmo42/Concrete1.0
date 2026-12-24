(async () => {
  const ff = window.__ff;
  const now = Date.now();
  const s = ff.store.get();
  const tab = new URLSearchParams(location.search).get('tab') || 'creek';
  const ids = ['spring_玫瑰', 'winter_草莓马卡龙', 'spring_郁金香', 'spring_薰衣草', 'summer_向日葵', 'autumn_菊花'];
  const collection = ids.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 450, count: 1 }));
  ff.store.replace({
    ...s,
    settings: { ...(s.settings || {}), ui: { ...((s.settings || {}).ui || {}), gardenTab: tab } },
    garden: {
      ...(s.garden || {}),
      placed: { flower: [], creek: ids.map((id) => id + '#0'), tree: [], grove: [] },
      decor: ids.map((id) => id + '#0'),
      layout: {},
      slots: {},
      collection,
    },
  }, 'qa-shot-creek');
  ff.registry.activate('forest');
  await new Promise((r) => setTimeout(r, 1500));
  const scene = document.querySelector('.garden-scene');
  if (scene) scene.scrollIntoView({ block: 'center' });
  await new Promise((r) => setTimeout(r, 900));
  return true;
})()

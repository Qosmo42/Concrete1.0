// 去掉 will-change 后，确认摇摆仍在真实推进（不只看 startTime）。
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { store, registry } = window.__ff;
  const plants = await import('app://local/data/plants.js');
  const flower = plants.PLANTS.find((p) => p.type === 'flower');
  const keys = [0, 1].map((i) => flower.id + '#' + i);
  store.replace({}, 'qa-sway-motion-reset');
  await sleep(300);
  store.commit('qa-sway-motion-seed', (d) => {
    d.settings.ui.gardenTab = 'flower';
    d.garden.collection = [{ speciesId: flower.id, firstAt: Date.now(), lastAt: Date.now(), totalMin: 120, count: 2 }];
    d.garden.decor = keys.slice();
    d.garden.placed = { flower: keys.slice(), tree: [], grove: [] };
    d.garden.slots = { flower: {}, tree: {}, grove: {} };
  });
  await sleep(300);
  registry.activate('forest');
  await sleep(800);
  const nodes = keys.map((key) => document.querySelector('.garden-plant[data-plant-key="' + key + '"]'));
  const read = () => nodes.map((node) => {
    const anim = node && node.getAnimations().find((a) => (a.animationName || '') === 'gardenSway');
    return {
      transform: node ? getComputedStyle(node).transform : '',
      currentTime: anim ? anim.currentTime : null,
      startTime: anim ? anim.startTime : null,
      state: anim ? anim.playState : '',
    };
  });
  const a = read();
  await sleep(900);
  const b = read();
  return {
    ok: b.every((x, i) => x.transform !== a[i].transform),
    before: a,
    after: b,
  };
})();

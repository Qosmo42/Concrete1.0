// 花园拖动专项：移动一株只更新它自己的位置，其他植株的 DOM 与动画不能被重建。
(async () => {
  const R = {};
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const plants = await import('app://local/data/plants.js');

  store.replace({}, 'qa-garden-animation-reset');
  await sleep(300);
  const flower = plants.PLANTS.find(p => p.type === 'flower');
  const keys = [flower.id + '#0', flower.id + '#1', flower.id + '#2'];
  store.commit('qa-garden-animation-seed', (d) => {
    d.settings.ui.gardenTab = 'flower';
    d.garden.collection = [{ speciesId: flower.id, firstAt: Date.now(), lastAt: Date.now(), totalMin: 30, count: 3 }];
    d.garden.decor = keys.slice();
    d.garden.slots = { flower: { [keys[0]]: 0, [keys[1]]: 1, [keys[2]]: 2 }, tree: {} };
    d.garden.layout = {};
  });
  await sleep(300);
  registry.activate('forest');
  await sleep(900);
  for (let i = 0; i < 20 && !document.querySelector('.garden-scene .garden-plant'); i++) await sleep(150);

  const nodeOf = (key) => document.querySelector('.garden-plant[data-plant-key="' + key + '"]');
  // 每株用负延迟从循环中间开始，正常情况下插入即进入运行态；这里仍等 startTime 落定再取快照。
  const beforeNodes = keys.map(nodeOf);
  for (let i = 0; i < 70; i++) {
    const ready = beforeNodes.every((node) => node && node.getAnimations().some((a) => (a.animationName || '') === 'gardenSway' && a.startTime !== null));
    if (ready) break;
    await sleep(100);
  }
  const before = keys.map(key => {
    const node = nodeOf(key);
    return {
      key,
      node,
      anims: node ? node.getAnimations().map(a => ({ name: a.animationName || '', start: a.startTime })) : [],
    };
  });
  const target = nodeOf(keys[1]);
  if (!target) return { ok: false, error: '没有渲染出花园植物' };
  const rect = target.getBoundingClientRect();
  const sx = rect.left + rect.width / 2;
  const sy = rect.top + rect.height / 2;

  target.dispatchEvent(new PointerEvent('pointerdown', {
    bubbles: true, cancelable: true, pointerId: 9, button: 0, clientX: sx, clientY: sy,
  }));
  await sleep(60);
  window.dispatchEvent(new PointerEvent('pointermove', {
    bubbles: true, cancelable: true, pointerId: 9, button: 0, clientX: sx + 70, clientY: sy - 10,
  }));
  await sleep(60);
  window.dispatchEvent(new PointerEvent('pointerup', {
    bubbles: true, cancelable: true, pointerId: 9, button: 0, clientX: sx + 70, clientY: sy - 10,
  }));
  await sleep(350);

  const after = keys.map(key => {
    const node = nodeOf(key);
    return {
      key,
      node,
      anims: node ? node.getAnimations().map(a => ({ name: a.animationName || '', start: a.startTime })) : [],
    };
  });
  const untouched = [0, 2].map(i => ({
    sameNode: before[i].node === after[i].node,
    beforeAnims: before[i].anims,
    afterAnims: after[i].anims,
  }));
  const moved = store.get().garden.slots.flower[keys[1]];
  R.beforeKeys = before.map(x => x.key);
  R.afterKeys = after.map(x => x.key);
  R.untouched = untouched;
  R.selected = target.classList.contains('is-selected');
  R.moved = moved;
  R.nodeCount = document.querySelectorAll('.garden-scene .garden-plant').length;
  R.ok = R.nodeCount === 3
    && untouched.every(x => x.sameNode)
    && untouched.every(x => JSON.stringify(x.beforeAnims) === JSON.stringify(x.afterAnims))
    && R.selected === true
    && Number.isInteger(moved) && moved !== 1;
  return R;
})();

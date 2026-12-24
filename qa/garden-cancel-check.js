// 拖拽取消专项：pointercancel / 窗口失焦不能把植物保存到左下角。
(async () => {
  const R = {};
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const plants = await import('app://local/data/plants.js');

  store.replace({}, 'qa-garden-cancel-reset');
  await sleep(300);
  const flower = plants.PLANTS.find((p) => p.type === 'flower');
  store.commit('qa-garden-cancel-seed', (d) => {
    d.settings.ui.gardenTab = 'flower';
    d.garden.collection = [{ speciesId: flower.id, firstAt: Date.now(), lastAt: Date.now(), totalMin: 10, count: 1 }];
    d.garden.placed = { flower: [flower.id + '#0'], tree: [], grove: [] };
    d.garden.decor = [flower.id + '#0'];
    d.garden.slots = { flower: { [flower.id + '#0']: 0 }, tree: {} };
  });
  await sleep(300);
  registry.activate('forest');
  for (let i = 0; i < 40 && !document.querySelector('.garden-plant'); i++) await sleep(250);
  await sleep(600);

  const node = document.querySelector('.garden-plant');
  const key = node?.dataset.plantKey || '';
  const slotsBefore = JSON.stringify(store.get().garden.slots);
  const before = node ? {
    left: node.style.left,
    bottom: node.style.bottom,
    z: node.style.zIndex,
  } : null;

  if (node) {
    const r = node.getBoundingClientRect();
    const sx = r.left + r.width / 2;
    const sy = r.top + r.height / 2;
    node.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, pointerId: 7, button: 0, clientX: sx, clientY: sy,
    }));
    window.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, pointerId: 7, clientX: 0, clientY: 0,
    }));
    window.dispatchEvent(new PointerEvent('pointercancel', {
      bubbles: true, pointerId: 7, clientX: 0, clientY: 0,
    }));
    await sleep(300);
  }

  const afterNode = document.querySelector('.garden-plant');
  R.before = before;
  R.after = afterNode ? {
    left: afterNode.style.left,
    bottom: afterNode.style.bottom,
    z: afterNode.style.zIndex,
    transform: afterNode.style.transform,
    dragging: afterNode.classList.contains('is-dragging'),
  } : null;
  R.slotSaved = !!key && JSON.stringify(store.get().garden.slots) !== slotsBefore;
  R.keptPosition = !!afterNode && afterNode.style.left === before.left && afterNode.style.bottom === before.bottom;
  R.keptZ = !!afterNode && afterNode.style.zIndex === before.z;
  R.ok = !!key && !R.slotSaved && R.keptPosition && R.keptZ;
  return R;
})();

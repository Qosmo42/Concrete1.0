// 重叠植物“先点选、紧接着拖动”专项：拖动应始终跟着按住的那一株，不能因为连续点击会话切到下一层。
(async () => {
  const R = {};
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const plants = await import('app://local/data/plants.js');

  store.replace({}, 'qa-garden-pick-drag-reset');
  await sleep(300);
  const tree = plants.PLANTS.find((p) => p.type === 'tree');
  const keys = [tree.id + '#0', tree.id + '#1', tree.id + '#2'];
  store.commit('qa-garden-pick-drag-seed', (d) => {
    d.settings.ui.gardenTab = 'tree';
    d.garden.collection = [{ speciesId: tree.id, firstAt: Date.now(), lastAt: Date.now(), totalMin: 10, count: 3 }];
    d.garden.placed = { flower: [], tree: keys.slice(), grove: [] };
    // 同一列连续三排：树冠重叠，slot 0 / 10 / 20。
    d.garden.slots = { flower: {}, tree: { [keys[0]]: 0, [keys[1]]: 10, [keys[2]]: 20 }, grove: {} };
    d.garden.layout = {};
  });
  await sleep(300);
  registry.activate('forest');
  await sleep(900);

  const pick = (key) => document.querySelector('.garden-plant[data-plant-key="' + key + '"]');
  const scene = document.querySelector('.garden-scene');
  if (scene) scene.scrollIntoView({ block: 'center', inline: 'nearest' });
  await sleep(300);
  const nodes = keys.map(pick).filter(Boolean);
  if (!scene || nodes.length !== 3) {
    R.ok = false;
    R.error = '没有渲染出重叠植物';
    return R;
  }
  const boxes = nodes.map((node) => node.getBoundingClientRect());
  const left = Math.max(...boxes.map((b) => b.left));
  const right = Math.min(...boxes.map((b) => b.right));
  const top = Math.max(...boxes.map((b) => b.top));
  const bottom = Math.min(...boxes.map((b) => b.bottom));
  const sx = (left + right) / 2;
  const sy = (top + bottom) / 2;

  const click = async (pointerId) => {
    const node = document.querySelector('.garden-scene .garden-plant');
    if (!node) return;
    node.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, cancelable: true, pointerId, button: 0, clientX: sx, clientY: sy,
    }));
    window.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, cancelable: true, pointerId, button: 0, clientX: sx, clientY: sy,
    }));
    await sleep(320);
  };

  await click(51);
  R.selectedAfterClick = (document.querySelector('.garden-plant.is-selected') || {}).dataset?.plantKey || '';

  // 在同一个重叠落点按下后立刻拖动。期望拖动的是刚才选中的最上层 #2，而不是连续点击会话里的下一层 #1。
  const dragNode = document.querySelector('.garden-scene .garden-plant');
  if (!dragNode) {
    R.ok = false;
    R.error = '拖动前没有植株节点';
    return R;
  }
  dragNode.dispatchEvent(new PointerEvent('pointerdown', {
    bubbles: true, cancelable: true, pointerId: 52, button: 0, clientX: sx, clientY: sy,
  }));
  window.dispatchEvent(new PointerEvent('pointermove', {
    bubbles: true, cancelable: true, pointerId: 52, button: 0, clientX: sx + 70, clientY: sy - 10,
  }));
  window.dispatchEvent(new PointerEvent('pointerup', {
    bubbles: true, cancelable: true, pointerId: 52, button: 0, clientX: sx + 70, clientY: sy - 10,
  }));
  await sleep(450);

  const slots = store.get().garden.slots.tree;
  R.drag = {
    movedKey: keys.find((key) => slots[key] !== undefined && slots[key] !== 0 && slots[key] !== 10 && slots[key] !== 20) || '',
    selected: (document.querySelector('.garden-plant.is-selected') || {}).dataset?.plantKey || '',
    slots: Object.fromEntries(keys.map((key) => [key, slots[key]])),
  };
  R.ok = R.selectedAfterClick === keys[2]
    && R.drag.movedKey === keys[2]
    && R.drag.selected === keys[2]
    && R.drag.slots[keys[2]] !== 20;
  return R;
})();

// 重叠植物选择专项：固定六边形格后，用连续三排树木制造重叠，同位置连续点击应在重叠植株之间切换。
(async () => {
  const R = {};
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const plants = await import('app://local/data/plants.js');

  store.replace({}, 'qa-garden-pick-reset');
  await sleep(300);
  const tree = plants.PLANTS.find((p) => p.type === 'tree');
  const keys = [tree.id + '#0', tree.id + '#1', tree.id + '#2'];
  store.commit('qa-garden-pick-seed', (d) => {
    d.settings.ui.gardenTab = 'tree';
    d.garden.collection = [{ speciesId: tree.id, firstAt: Date.now(), lastAt: Date.now(), totalMin: 10, count: 3 }];
    d.garden.placed = { flower: [], tree: keys.slice(), grove: [] };
    d.garden.decor = keys.slice();
    // 树木 10 列：slot 0 / 10 / 20 是同一列连续三排，树冠互相重叠。
    d.garden.slots = { flower: {}, tree: { [keys[0]]: 0, [keys[1]]: 10, [keys[2]]: 20 } };
  });
  await sleep(300);
  registry.activate('forest');
  const waitFor = async (fn, ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (fn()) return true; await sleep(200); }
    return false;
  };
  await waitFor(() => keys.every((k) => document.querySelector('.garden-plant[data-plant-key="' + k + '"]')), 12000);
  await sleep(700);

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
  const hitsAt = (x, y) => Array.from(document.elementsFromPoint(x, y))
    .map((item) => item.closest && item.closest('.garden-plant'))
    .filter((node, index, list) => node && list.indexOf(node) === index)
    .map((node) => node.dataset.plantKey);
  R.hitsInitial = hitsAt(sx, sy).length;
  R.overlapBox = { left: Math.round(left), right: Math.round(right), top: Math.round(top), bottom: Math.round(bottom) };

  const click = async (pointerId, altKey) => {
    const node = document.querySelector('.garden-scene .garden-plant');
    if (!node) return;
    node.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, cancelable: true, pointerId, button: 0, clientX: sx, clientY: sy, altKey: !!altKey,
    }));
    window.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, cancelable: true, pointerId, button: 0, clientX: sx, clientY: sy, altKey: !!altKey,
    }));
    await sleep(320);
  };
  const selectedKey = () => (document.querySelector('.garden-plant.is-selected') || {}).dataset?.plantKey;
  const zMap = () => Object.fromEntries(keys.map((key) => [key, Number(pick(key)?.style.zIndex) || 0]));

  const slotsBefore = JSON.parse(JSON.stringify(store.get().garden.slots));
  await click(41, false);
  const slotsAfterFirst = store.get().garden.slots;
  R.note = (document.querySelector('.garden-note') || {}).textContent || '';
  R.hasOpsNote = R.note.includes('操作：') && R.note.includes('Alt');
  R.first = {
    slotsSame: JSON.stringify(slotsBefore) === JSON.stringify(slotsAfterFirst),
    z: zMap(),
    dragging: !!document.querySelector('.garden-plant.is-dragging'),
    hits: hitsAt(sx, sy).length,
    selected: selectedKey(),
    ring: (() => {
      const node = document.querySelector('.garden-plant.is-selected');
      return node ? getComputedStyle(node, '::after').borderTopWidth : '0px';
    })(),
    badge: (() => {
      const node = document.querySelector('.garden-plant.is-selected');
      return node ? getComputedStyle(node, '::before').content : '';
    })(),
  };

  await click(42, false);
  R.second = {
    z: zMap(),
    selected: selectedKey(),
    dragging: !!document.querySelector('.garden-plant.is-dragging'),
  };

  await click(43, false);
  R.third = {
    z: zMap(),
    selected: selectedKey(),
    dragging: !!document.querySelector('.garden-plant.is-dragging'),
  };

  // 切到空花草园再切回树木会重置连续点击会话；Alt 点击应直接跳过最上层。
  store.commit('qa-garden-pick-tab', (d) => { d.settings.ui.gardenTab = 'flower'; });
  await sleep(350);
  R.tabClear = { treeSelected: !!document.querySelector('.garden-plant.is-selected') };
  store.commit('qa-garden-pick-tab-back', (d) => { d.settings.ui.gardenTab = 'tree'; });
  await sleep(650);
  R.tabClear.backSelected = !!document.querySelector('.garden-plant.is-selected');

  const altNode = document.querySelector('.garden-scene .garden-plant');
  const altBoxes = keys.map((key) => pick(key)?.getBoundingClientRect()).filter(Boolean);
  const altLeft = Math.max(...altBoxes.map((b) => b.left));
  const altRight = Math.min(...altBoxes.map((b) => b.right));
  const altTop = Math.max(...altBoxes.map((b) => b.top));
  const altBottom = Math.min(...altBoxes.map((b) => b.bottom));
  const ax = (altLeft + altRight) / 2;
  const ay = (altTop + altBottom) / 2;
  altNode.dispatchEvent(new PointerEvent('pointerdown', {
    bubbles: true, cancelable: true, pointerId: 44, button: 0, clientX: ax, clientY: ay, altKey: true,
  }));
  window.dispatchEvent(new PointerEvent('pointerup', {
    bubbles: true, cancelable: true, pointerId: 44, button: 0, clientX: ax, clientY: ay, altKey: true,
  }));
  await sleep(380);
  R.alt = {
    hits: hitsAt(ax, ay).length,
    z: zMap(),
    selected: selectedKey(),
  };
  R.altDebug = Object.fromEntries(keys.map((key) => {
    const node = pick(key);
    return [key, node ? {
      z: node.style.zIndex,
      rowZ: node.dataset.rowZ,
      cls: node.className,
    } : null];
  }));

  // 点花园左上角空白处应取消选中，避免旧高亮一直留着。
  const blankRect = scene.getBoundingClientRect();
  scene.dispatchEvent(new PointerEvent('pointerdown', {
    bubbles: true, cancelable: true, pointerId: 45, button: 0,
    clientX: blankRect.left + 6, clientY: blankRect.top + 6,
  }));
  window.dispatchEvent(new PointerEvent('pointerup', {
    bubbles: true, cancelable: true, pointerId: 45, button: 0,
    clientX: blankRect.left + 6, clientY: blankRect.top + 6,
  }));
  await sleep(220);
  R.blank = { selected: selectedKey(), z: zMap() };

  R.ok = R.hasOpsNote
    && R.hitsInitial === 3
    && R.first.selected === keys[2]
    && parseFloat(R.first.ring) > 0.5
    && String(R.first.badge).includes('选中')
    && R.second.selected === keys[1]
    && R.third.selected === keys[0]
    && R.alt.selected === keys[1]
    && R.blank.selected === undefined
    && R.first.slotsSame && !R.first.dragging
    && !R.tabClear.treeSelected && !R.tabClear.backSelected
    && !R.second.dragging && !R.third.dragging
    && !(R.blank.z[keys[0]] >= 10000) && !(R.blank.z[keys[1]] >= 10000) && !(R.blank.z[keys[2]] >= 10000);
  return R;
})();

// 大量植物 / 仓库上限专项：隔离 qa/test-data，构造全植物库的大库存，验证花草最多摆 160 株、树木最多摆 60 株、
// 贴图固定 86 / 130px、不因数量缩小，花园土地高度固定；植物多时允许重叠，但拖动仍能落盘。
(async () => {
  const R = {};
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const plants = await import('app://local/data/plants.js');

  store.replace({}, 'qa-garden-many-reset');
  await sleep(300);
  const all = plants.PLANTS;
  const entries = all.map((p, i) => ({
    speciesId: p.id,
    firstAt: Date.now() - 86400000,
    lastAt: Date.now() - i * 1000,
    totalMin: 120,
    count: 4 + (i % 5),
  }));
  const keysByType = { flower: [], tree: [] };
  for (const p of all) {
    const count = 4 + (all.indexOf(p) % 5);
    for (let i = 0; i < count; i++) keysByType[p.type].push(p.id + '#' + i);
  }
  store.commit('qa-garden-many-seed', (d) => {
    d.settings.ui.gardenTab = 'flower';
    d.garden.collection = entries;
    d.garden.placed = { flower: keysByType.flower.slice(0, 159), tree: [], grove: [] };
    d.garden.slots = { flower: {}, tree: {}, grove: {} };
  });
  await sleep(300);

  registry.activate('pomodoro');
  await sleep(400);
  registry.activate('forest');
  await sleep(1000);

  const overlapCount = (nodes) => {
    let n = 0;
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i].getBoundingClientRect();
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j].getBoundingClientRect();
        if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) n++;
      }
    }
    return n;
  };
  const snapshot = () => {
    const nodes = [...document.querySelectorAll('.garden-scene .garden-plant')];
    const widths = nodes.map(n => Math.round(n.getBoundingClientRect().width));
    const scene = document.querySelector('.garden-scene');
    const box = scene ? scene.getBoundingClientRect() : null;
    const inside = box ? nodes.every((n) => {
      const r = n.getBoundingClientRect();
      return r.top >= box.top - 1 && r.bottom <= box.bottom + 1
        && r.left >= box.left - 1 && r.right <= box.right + 1;
    }) : false;
    return {
      count: nodes.length,
      overlaps: overlapCount(nodes),
      minWidth: widths.length ? Math.min(...widths) : 0,
      maxWidth: widths.length ? Math.max(...widths) : 0,
      dense: scene?.classList.contains('is-dense'),
      tall: scene?.classList.contains('is-tall'),
      sceneH: scene?.clientHeight || 0,
      insideScene: inside,
    };
  };

  R.collectionTotal = entries.reduce((n, x) => n + x.count, 0);
  R.decorMaxFlower = 160;
  R.decorMaxTree = 60;
  R.flower = snapshot();
  R.flowerLoaded = [...document.querySelectorAll('.garden-scene .garden-plant img')]
    .filter(img => img.complete && img.naturalWidth > 0).length;
  R.flowerWarehouse = {
    count: document.querySelector('[data-ref="gardenWarehouseCount"]')?.textContent || '',
    cards: document.querySelectorAll('.garden-stock').length,
    stockDraggable: document.querySelector('.garden-stock')?.getAttribute('draggable'),
    draggableCards: document.querySelectorAll('.garden-stock[draggable="true"]').length,
  };

  // 60 株树木：仍按 104px 排开；花园土地固定高度，装不下时允许重叠，不再把场景拉高。
  store.commit('qa-garden-many-tree-decor', (d) => {
    d.garden.placed = { flower: keysByType.flower.slice(0, 160), tree: keysByType.tree.slice(0, 60), grove: [] };
  });
  await sleep(500);
  // 第四座园（溪畔花圃）加进来之后，箭头顺序变成 溪畔→树木→树林→花草→溪畔，
  // 「点一次 next 就到树木园」的假设失效了：改成按园名循环点，点到为止。
  const readName = () => ((document.querySelector('.garden-switch-name') || {}).textContent || '').trim();
  const waitName = async (want, ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (readName() === want) return true; await sleep(150); }
    return readName() === want;
  };
  const goTo = async (want) => {
    for (let i = 0; i < 6; i++) {
      if (readName() === want) return true;
      const btn = document.querySelector('.garden-switch-btn[aria-label="下一个花园"]');
      if (!btn) return false;
      btn.click();
      if (await waitName(want, 2500)) return true;
    }
    return readName() === want;
  };

  let t0 = performance.now();
  const toTree = await goTo('树木花园');
  R.toTreeOk = toTree;
  R.renderMsTree = Math.round(performance.now() - t0);
  await sleep(700);
  R.tree = snapshot();
  R.treeWarehouse = {
    count: document.querySelector('[data-ref="gardenWarehouseCount"]')?.textContent || '',
    stockDraggable: document.querySelector('.garden-stock')?.getAttribute('draggable'),
  };

  // 满园 60/60 时把一株拖到另一株所在的格子：必须被拒绝，不能交换，也不能覆盖。
  // 大量重叠时实际命中的是最上层，不能拿 DOM 里第一株当作被拖的那株。
  const node = document.querySelector('.garden-scene .garden-plant');
  const r = node ? node.getBoundingClientRect() : null;
  const sx = r ? r.left + r.width / 2 : 0;
  const sy = r ? r.top + r.height / 2 : 0;
  const target = (node && document.elementFromPoint(sx, sy)?.closest?.('.garden-plant')) || node;
  let key = target?.dataset.plantKey || '';
  let otherKey = '';
  let oldSlot = null;
  let targetSlot = null;
  let otherSlot = null;
  if (target) {
    const tr = target.getBoundingClientRect();
    const tx = tr.left + tr.width / 2;
    const ty = tr.top + tr.height / 2;
    target.querySelector('img')?.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, pointerId: 3, button: 0, clientX: tx, clientY: ty,
    }));
    // 大量重叠时 pointerdown 实际选中的是放下点最上层的植株，不一定是 target。
    key = document.querySelector('.garden-plant.is-dragging')?.dataset.plantKey || key;
    const draggedNode = key ? document.querySelector('.garden-plant[data-plant-key="' + key + '"]') : null;
    oldSlot = Number(draggedNode?.dataset.slot);
    // 找一株别的植物，松手到它所在的格子；满园没有空格，只能交换。
    const other = [...document.querySelectorAll('.garden-scene .garden-plant')]
      .find(n => n.dataset.plantKey !== key && Number(n.dataset.slot) !== oldSlot);
    if (other) {
      otherKey = other.dataset.plantKey || '';
      otherSlot = Number(other.dataset.slot);
      const or = other.getBoundingClientRect();
      const ox = or.left + or.width / 2;
      const oy = or.top + or.height / 2;
      window.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, pointerId: 3, clientX: ox, clientY: oy,
      }));
      window.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, pointerId: 3, clientX: ox, clientY: oy,
      }));
      await sleep(500);
    } else {
      window.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 3 }));
    }
  }
  const slotBucket = store.get().garden.slots || {};
  const slotOf = (k) => {
    if (!k) return null;
    for (const bucket of Object.values(slotBucket)) {
      if (bucket && Number.isInteger(bucket[k])) return Number(bucket[k]);
    }
    return null;
  };
  const savedSlot = slotOf(key);
  const domSlotOf = (k) => {
    if (!k) return null;
    const n = document.querySelector('.garden-plant[data-plant-key="' + k + '"]');
    return n ? Number(n.dataset.slot) : null;
  };
  const nowSlot = domSlotOf(key);
  const nowOtherSlot = domSlotOf(otherKey);
  // 满园没有空格，松手到别的植物身上应回落到原格；两株都不动。
  const otherStillSlot = slotOf(otherKey);
  const draggedNode = key ? document.querySelector('.garden-plant[data-plant-key="' + key + '"]') : null;
  R.drag = key ? {
    key,
    oldSlot,
    targetKey: otherKey,
    targetSlot: otherSlot,
    slot: savedSlot,
    domSlot: nowSlot,
    saved: Number.isInteger(savedSlot),
    otherSlot: otherStillSlot,
    otherDomSlot: nowOtherSlot,
    otherSaved: Number.isInteger(otherStillSlot),
    blocked: !!otherKey && nowSlot === oldSlot && nowOtherSlot === otherSlot,
    swapped: !!otherKey && nowSlot === otherSlot && nowOtherSlot === oldSlot,
    z: Number(draggedNode?.style.zIndex) || 0,
    reRendered: !!draggedNode,
  } : null;

  t0 = performance.now();
  R.toFlowerBackOk = await goTo('花草花园');
  R.renderMsFlower = Math.round(performance.now() - t0);
  await sleep(700);
  R.flowerBack = snapshot();
  R.flowerBackTab = store.get().settings.ui.gardenTab;

  // 再从仓库补上第 160 株，验证满额时仓库停止可拖、贴图仍为固定 46px。
  const extraFlower = keysByType.flower[159];
  store.commit('qa-garden-many-fill-flower', (d) => {
    if (!d.garden.placed.flower.includes(extraFlower)) d.garden.placed.flower.push(extraFlower);
  });
  await sleep(500);
  R.flowerFull = snapshot();
  R.flowerFullWarehouse = {
    count: document.querySelector('[data-ref="gardenWarehouseCount"]')?.textContent || '',
    stockDraggable: document.querySelector('.garden-stock')?.getAttribute('draggable'),
  };

  R.ok = R.flower.count === 159
    && Math.abs(R.flower.minWidth - 86) <= 1.5 && Math.abs(R.flower.maxWidth - 86) <= 1.5
    && R.flower.sceneH >= 300 && R.flower.sceneH <= 500 && !R.flower.tall
    && R.flower.insideScene
    && R.flowerWarehouse.draggableCards > 0
    && R.flowerFull.count === 160
    && R.flowerFullWarehouse.stockDraggable === 'false'
    && R.tree.count === 60
    && Math.abs(R.tree.minWidth - 130) <= 1.5 && Math.abs(R.tree.maxWidth - 130) <= 1.5
    && R.tree.sceneH >= 300 && R.tree.sceneH <= 500 && !R.tree.tall
    && R.tree.insideScene
    && R.treeWarehouse.stockDraggable === 'false'
    && R.toTreeOk && R.toFlowerBackOk
    && R.flowerBack.count === 160 && R.flowerBackTab === 'flower'
    && R.drag?.reRendered && R.drag?.z < 10000
    && R.drag?.blocked === true && R.drag?.swapped === false;
  R.checks = [
    ['flower-count-159', R.flower.count === 159],
    ['flower-art-86px', Math.abs(R.flower.minWidth - 86) <= 1.5 && Math.abs(R.flower.maxWidth - 86) <= 1.5],
    ['flower-scene-height', R.flower.sceneH >= 300 && R.flower.sceneH <= 500 && !R.flower.tall],
    ['flower-inside-scene', R.flower.insideScene],
    ['flower-stock-draggable', R.flowerWarehouse.draggableCards > 0],
    ['flower-full-160', R.flowerFull.count === 160],
    ['flower-full-stock-locked', R.flowerFullWarehouse.stockDraggable === 'false'],
    ['tree-count-60', R.tree.count === 60],
    ['tree-art-130px', Math.abs(R.tree.minWidth - 130) <= 1.5 && Math.abs(R.tree.maxWidth - 130) <= 1.5],
    ['tree-scene-height', R.tree.sceneH >= 300 && R.tree.sceneH <= 500 && !R.tree.tall],
    ['tree-inside-scene', R.tree.insideScene],
    ['tree-stock-locked', R.treeWarehouse.stockDraggable === 'false'],
    ['garden-switch-both-ways', R.toTreeOk && R.toFlowerBackOk],
    ['back-to-flower', R.flowerBack.count === 160 && R.flowerBackTab === 'flower'],
    ['drag-blocked-not-swapped', R.drag?.reRendered && R.drag?.z < 10000 && R.drag?.blocked === true && R.drag?.swapped === false],
  ].map(([name, pass]) => ({ name, pass: !!pass, detail: '' }));

  return R;
})();


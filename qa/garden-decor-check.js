// 花园交互专项：点击只选中不改格子、拖动只跟手 12px、松手吸附并保存 slot、树木固定格不裁切。
(async () => {
  const R = {};
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (fn()) return true; await sleep(200); }
    return false;
  };
  const plants = await import('app://local/data/plants.js');

  store.replace({}, 'qa-garden-decor-reset');
  await sleep(300);
  const flower = plants.PLANTS.find((p) => p.type === 'flower');
  const tree = plants.PLANTS.find((p) => p.type === 'tree');
  const fKeys = [flower.id + '#0', flower.id + '#1', flower.id + '#2'];
  const tKeys = [tree.id + '#0', tree.id + '#1'];
  store.commit('qa-garden-decor-seed', (d) => {
    d.settings.ui.gardenTab = 'flower';
    d.garden.collection = [
      { speciesId: flower.id, firstAt: Date.now(), lastAt: Date.now(), totalMin: 10, count: 3 },
      { speciesId: tree.id, firstAt: Date.now(), lastAt: Date.now(), totalMin: 10, count: 2 },
    ];
    // 现在 placed[tab] 才是各园的摆放真相，decor 只是三园并集（由 model 派生）
    d.garden.placed = {
      flower: [...fKeys],
      tree: [...tKeys],
      grove: [],
    };
    d.garden.decor = [...fKeys, ...tKeys];
    d.garden.slots = {
      flower: { [fKeys[0]]: 0, [fKeys[1]]: 1, [fKeys[2]]: 20 },
      tree: { [tKeys[0]]: 0, [tKeys[1]]: 10 },
    };
  });
  await sleep(300);
  registry.activate('forest');
  await waitFor(() => document.querySelector('.garden-plant'), 10000);
  await sleep(800);

  const scene = document.querySelector('.garden-scene');
  const pick = (key) => document.querySelector('.garden-plant[data-plant-key="' + key + '"]');
  const slotsBefore = JSON.parse(JSON.stringify(store.get().garden.slots));
  // 花草放大到 69px 后贴图会盖住后排，点击取“当前看得见的最上层”那一株。
  const clickKey = fKeys[2];
  const clickNode = pick(clickKey);
  const clickStyleBefore = clickNode ? { left: clickNode.style.left, bottom: clickNode.style.bottom } : null;
  if (clickNode) {
    const r = clickNode.getBoundingClientRect();
    const sx = r.left + r.width / 2;
    const sy = r.top + r.height / 2;
    clickNode.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 21, button: 0, clientX: sx, clientY: sy }));
    // 2px 手抖仍然算点击：不能写格子，也不应该在视觉上挪动。
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 21, clientX: sx + 2, clientY: sy + 1 }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 21, clientX: sx + 2, clientY: sy + 1 }));
    await sleep(250);
  }
  const slotsAfterClick = store.get().garden.slots;
  const clickNodeAfter = pick(clickKey);
  R.clickKeptSlots = JSON.stringify(slotsBefore) === JSON.stringify(slotsAfterClick);
  R.clickKeptStyle = !!clickNodeAfter && !!clickStyleBefore
    && clickNodeAfter.style.left === clickStyleBefore.left
    && clickNodeAfter.style.bottom === clickStyleBefore.bottom
    && Number(clickNodeAfter.style.zIndex) === 10000;
  R.clickSlotKeys = Object.keys(slotsAfterClick.flower || {}).length;

  // 抓在植株偏左位置拖 12px：节点应只跟手移动约 12px，不能把中心瞬移到指针。
  await sleep(2200); // 避开 2 秒内同点点击的层级切换
  let jumpInfo = null;
  const jumpNode = pick(clickKey);
  if (jumpNode && scene) {
    const r = jumpNode.getBoundingClientRect();
    const sr = scene.getBoundingClientRect();
    const beforeTransform = jumpNode.style.transform || '';
    const sx = r.left + 6;
    const sy = r.top + r.height / 2;
    const hits = document.elementsFromPoint(sx, sy).map((n) => n.className || n.tagName).slice(0, 6);
    jumpNode.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 24, button: 0, clientX: sx, clientY: sy }));
    const downKey = document.querySelector('.garden-plant.is-dragging')?.dataset.plantKey || '';
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 24, clientX: sx + 12, clientY: sy }));
    await sleep(120);
    const nextNode = pick(clickKey);
    const transform = nextNode?.style.transform || '';
    const hit = transform.match(/translate\((-?[\d.]+)px,/);
    const movedPx = hit ? Number(hit[1]) : 0;
    jumpInfo = {
      beforeTransform,
      transform,
      movedPx: Number(movedPx.toFixed(2)),
      expectedPx: 12,
      ok: Number.isFinite(movedPx) && Math.abs(movedPx - 12) <= 2,
      debug: { hits, downKey, ownTransform: pick(clickKey)?.style.transform || '' },
    };
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 24, clientX: sx + 12, clientY: sy }));
    await sleep(350);
  }
  R.jump = jumpInfo;

  const dragKey = fKeys[2];
  const f2 = pick(dragKey);
  let dragSlot = null;
  if (f2) {
    const r = f2.getBoundingClientRect();
    const sx = r.left + r.width / 2;
    const sy = r.top + r.height / 2;
    f2.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 22, button: 0, clientX: sx, clientY: sy }));
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 22, clientX: sx + 60, clientY: sy - 40 }));
    await sleep(80);
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 22, clientX: sx + 60, clientY: sy - 40 }));
    await sleep(500);
    const saved = store.get().garden.slots.flower[dragKey];
    dragSlot = Number.isInteger(saved) ? saved : null;
  }
  const flowerZ = Object.fromEntries(fKeys.map((key) => [key, Number(pick(key)?.style.zIndex) || 0]));
  R.dragSlot = dragSlot;
  R.flowerZ = flowerZ;
  R.slotSaved = Number.isInteger(dragSlot);
  R.zByRow = Object.values(flowerZ).every((z) => z === 10000 || (z >= 10 && z <= 90));

  store.commit('qa-garden-decor-tree', (d) => {
    d.settings.ui.gardenTab = 'tree';
  });
  await sleep(800);
  const treeKey = tKeys[0];
  const t = pick(treeKey);
  let topInfo = null;
  if (t && scene) {
    const r = t.getBoundingClientRect();
    const sr = scene.getBoundingClientRect();
    const sx = r.left + r.width / 2;
    const sy = r.top + r.height / 2;
    t.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 23, button: 0, clientX: sx, clientY: sy }));
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 23, clientX: sr.left + 4, clientY: sr.top + 2 }));
    await sleep(80);
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 23, clientX: sr.left + 4, clientY: sr.top + 2 }));
    await sleep(500);
    const node = pick(treeKey);
    const nr = node ? node.getBoundingClientRect() : null;
    // 尺寸要在拖拽结束后重新取一次：切园/落位会让卡片重新排版，
    // 沿用按下前的 sr 会把「页面动了一下」算成「植株跑到画布外面」。
    const sr2 = scene.getBoundingClientRect();
    const saved = store.get().garden.slots.tree[treeKey];
    topInfo = {
      nodeTop: nr ? Math.round(nr.top - sr2.top) : null,
      nodeLeft: nr ? Math.round(nr.left - sr2.left) : null,
      nodeStyleBottom: node ? node.style.bottom : null,
      sceneH: Math.round(sr2.height),
      nodeH: nr ? Math.round(nr.height) : null,
      slot: Number.isInteger(saved) ? saved : null,
      saved: Number.isInteger(saved),
    };
    R.insideHoriz = !!nr && nr.left >= sr2.left - 1 && nr.right <= sr2.right + 1;
    R.insideVert = !!nr && nr.top >= sr2.top - 1 && nr.bottom <= sr2.bottom + 1;
  }
  R.treeTop = topInfo;
  R.checks = [
    ['click-kept-slots', R.clickKeptSlots],
    ['click-kept-style', R.clickKeptStyle],
    ['drag-follows', R.jump?.ok],
    ['drag-slot-saved', R.slotSaved],
    ['z-by-row', R.zByRow],
    ['tree-slot-saved', R.treeTop?.saved],
    ['tree-inside-horiz', R.insideHoriz],
    ['tree-inside-vert', R.insideVert],
  ].map(([name, pass]) => ({ name, pass: !!pass, detail: '' }));
  R.ok = R.checks.every((check) => check.pass);
  return R;
})();

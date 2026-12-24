// 实验工具 / 花园 / 更新日志专项自测：只跑隔离的 qa/test-data，不碰真实存档。
(async () => {
  const R = {};
  const { store, registry, bus } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const plants = await import('app://local/data/plants.js');
  const model = await import('app://local/core/model.js');
  const focusEvents = [];
  const offFocus = bus.on('focus:recorded', (p) => focusEvents.push(p));

  store.replace({}, 'qa-tools-reset');
  await sleep(250);

  const flower = plants.PLANTS.filter(p => p.type === 'flower').slice(0, 3);
  const tree = plants.PLANTS.filter(p => p.type === 'tree').slice(0, 2);
  store.commit('qa-tools-seed', (d) => {
    d.tools.wait = { name: '离心机', durationMin: 1, targetMs: 60000, status: 'idle', baseMs: 0, startedAt: 0, doneAt: 0 };
    d.tools.counter = { value: 0, updatedAt: 0 };
    d.settings.ui.gardenTab = 'flower';
    d.garden.collection = [
      { speciesId: flower[0].id, firstAt: Date.now() - 86400000, lastAt: Date.now(), totalMin: 120, count: 3 },
      { speciesId: flower[1].id, firstAt: Date.now() - 86400000, lastAt: Date.now() - 3600000, totalMin: 80, count: 1 },
      { speciesId: tree[0].id, firstAt: Date.now() - 86400000, lastAt: Date.now(), totalMin: 200, count: 2 },
      { speciesId: tree[1].id, firstAt: Date.now() - 86400000, lastAt: Date.now() - 3600000, totalMin: 100, count: 1 },
    ];
    // 摆放列表按园独立：garden.placed[tab] 才是这座园里种了什么（garden.decor 只是旧存档兜底）
    const flowerKeys = [flower[0].id + '#0', flower[0].id + '#1', flower[0].id + '#2', flower[1].id + '#0'];
    const treeKeys = [tree[0].id + '#0', tree[0].id + '#1', tree[1].id + '#0'];
    d.garden.placed = { flower: flowerKeys, tree: treeKeys, grove: [] };
    d.garden.slots = { flower: {}, tree: {}, grove: {} };
  });
  await sleep(250);

  registry.activate('pomodoro');
  await sleep(900);
  if (!document.querySelector('.pomo-tools')) {
    R.toolsCard = false;
    R.error = 'pomo-tools missing';
    return R;
  }
  R.toolsCard = !!document.querySelector('.pomo-tools');
  R.waitName = document.querySelector('.tools-name')?.value;
  R.waitClock = document.querySelector('.tools-clock')?.textContent;
  R.counter0 = document.querySelector('.counter-num')?.textContent;

  const addBtn = document.querySelector('.counter-add');
  R.hasCounterAdd = !!addBtn;
  if (addBtn) {
    addBtn.click(); addBtn.click(); addBtn.click();
    await sleep(250);
    R.counterAfter = { dom: document.querySelector('.counter-num')?.textContent, saved: store.get().tools.counter.value };
    document.querySelector('.counter-minus')?.click();
    await sleep(250);
    R.counterMinus = store.get().tools.counter.value;
  }

  // 等待闹钟：1 分钟；启动后状态为 running，sessions 不应增加
  const minInput = document.querySelector('.tools-min');
  const startButtons = [...document.querySelectorAll('.tools-start')];
  R.hasStart = startButtons.length > 0;
  if (!minInput || !startButtons.length) {
    R.error = 'wait controls missing: min=' + !!minInput + ', start=' + startButtons.length;
    offFocus();
    return R;
  }
  minInput.value = '1';
  minInput.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(100);
  startButtons[0].click();
  await sleep(300);
  R.waitStarted = { status: store.get().tools.wait.status, sessions: store.get().sessions.length, inputDisabled: minInput.disabled };
  R.waitNoFocusEvent = focusEvents.length === 0;

  // 暂停 / 继续
  startButtons[0].click();
  await sleep(150);
  R.waitPaused = store.get().tools.wait.status;
  startButtons[0].click();
  await sleep(150);
  R.waitResumed = store.get().tools.wait.status;

  // 用墙钟把剩余时间推到 0，检查结束状态和零专注记录
  const sessionsBefore = store.get().sessions.length;
  store.commit('qa-wait-finish', (d) => {
    d.tools.wait.status = 'running';
    d.tools.wait.baseMs = 0;
    d.tools.wait.startedAt = Date.now() - 61000;
  });
  await sleep(1200);
  R.waitDone = {
    status: store.get().tools.wait.status,
    elapsed: store.get().tools.wait.baseMs,
    sessions: store.get().sessions.length,
    sessionsUnchanged: store.get().sessions.length === sessionsBefore,
    focusEvents: focusEvents.length,
    clock: document.querySelector('.tools-clock')?.textContent,
    phase: document.querySelector('.tools-phase')?.textContent,
  };

  // 花园：花草视图。3+1=4 株，逐株单独渲染
  registry.activate('forest');
  await sleep(600);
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
  const flowerNodes = [...document.querySelectorAll('.garden-scene .garden-plant')];
  R.gardenFlower = {
    card: !!document.querySelector('.garden-card'),
    sceneClass: document.querySelector('.garden-scene')?.className,
    plants: flowerNodes.length,
    overlaps: overlapCount(flowerNodes),
    title: document.querySelector('.garden-switch-name')?.textContent,
    sub: document.querySelector('[data-ref="gardenSub"]')?.textContent,
  };
  R.flowerWidth = flowerNodes.length ? Math.round(flowerNodes[0].getBoundingClientRect().width) : 0;
  R.gardenWarehouse = {
    cards: document.querySelectorAll('.garden-stock').length,
    count: document.querySelector('[data-ref="gardenWarehouseCount"]')?.textContent || '',
    hasButtons: !!document.querySelector('.garden-stock-btn'),
    draggableCards: document.querySelectorAll('.garden-stock[draggable="true"]').length,
    hint: document.querySelector('.garden-warehouse-hint')?.textContent || '',
  };

  // 拖动第一株：落点写入 garden.slots（当前模型按园存 key → 格号），DOM 不重建
  const dragNode = flowerNodes[2] || flowerNodes[0];
  const dragKey = dragNode?.dataset.plantKey || '';
  if (dragNode) {
    const r = dragNode.getBoundingClientRect();
    const sx = r.left + r.width / 2;
    const sy = r.top + r.height / 2;
    dragNode.querySelector('img')?.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, pointerId: 9, button: 0, clientX: sx, clientY: sy,
    }));
    window.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, pointerId: 9, clientX: sx + 70, clientY: sy - 26,
    }));
    window.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, pointerId: 9, clientX: sx + 70, clientY: sy - 26,
    }));
    await sleep(450);
  }
  const slotBefore = dragKey ? Number(store.get().garden.slots.flower[dragKey]) : NaN;
  // 挑一个离当前格最远的空格，确保拖动一定换格（落在同一格会看不出效果）
  let targetPlot = null;
  let bestDist = -1;
  if (dragNode) {
    const dr = dragNode.getBoundingClientRect();
    for (const plot of document.querySelectorAll('.garden-plot:not(.is-planted)')) {
      const box = plot.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const dist = Math.abs(box.left + box.width / 2 - (dr.left + dr.width / 2))
        + Math.abs(box.top + box.height / 2 - (dr.top + dr.height / 2));
      if (dist > bestDist) { bestDist = dist; targetPlot = plot; }
    }
  }
  if (dragNode && targetPlot) {
    const r = dragNode.getBoundingClientRect();
    const tb = targetPlot.getBoundingClientRect();
    const sx = r.left + r.width / 2;
    const sy = r.top + r.height / 2;
    const tx = tb.left + tb.width / 2;
    const ty = tb.top + tb.height / 2;
    dragNode.querySelector('img')?.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, pointerId: 9, button: 0, clientX: sx, clientY: sy,
    }));
    window.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, pointerId: 9, clientX: (sx + tx) / 2, clientY: (sy + ty) / 2,
    }));
    window.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, pointerId: 9, clientX: tx, clientY: ty,
    }));
    window.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, pointerId: 9, clientX: tx, clientY: ty,
    }));
    await sleep(450);
  }
  const slotAfter = dragKey ? store.get().garden.slots.flower[dragKey] : undefined;
  R.gardenDrag = {
    key: dragKey,
    targetSlot: targetPlot ? Number(targetPlot.dataset.slot) : null,
    before: slotBefore,
    after: slotAfter,
    saved: Number.isInteger(Number(slotAfter)),
    changed: Number.isInteger(slotBefore) && Number(slotAfter) !== slotBefore,
    stillFour: document.querySelectorAll('.garden-scene .garden-plant').length === 4,
  };

  // 仓库：把花园里的一株拖回仓库，再把仓库里的同一株拖到指定落点种下。
  const warehouseEl = document.querySelector('.garden-warehouse');
  const removeNode = document.querySelector('.garden-scene .garden-plant');
  const removeKey = removeNode?.dataset.plantKey || '';
  if (removeNode && warehouseEl) {
    const nr = removeNode.getBoundingClientRect();
    const wr = warehouseEl.getBoundingClientRect();
    removeNode.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, pointerId: 10, button: 0,
      clientX: nr.left + nr.width / 2, clientY: nr.top + nr.height / 2,
    }));
    window.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, pointerId: 10,
      clientX: wr.left + wr.width / 2, clientY: wr.top + wr.height / 2,
    }));
    window.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, pointerId: 10,
      clientX: wr.left + wr.width / 2, clientY: wr.top + wr.height / 2,
    }));
    await sleep(450);
  }
  R.warehouseRemove = {
    key: removeKey,
    plants: document.querySelectorAll('.garden-scene .garden-plant').length,
    placed: store.get().garden.placed.flower.length,
    stillInPlaced: store.get().garden.placed.flower.includes(removeKey),
    draggableCards: document.querySelectorAll('.garden-stock[draggable="true"]').length,
  };

  // 取消一次仓库拖拽：dragend 必须清掉“正在从仓库取植物”的背景高亮。
  const cancelStock = document.querySelector('.garden-stock[draggable="true"]');
  if (cancelStock) {
    const dt = new DataTransfer();
    cancelStock.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    cancelStock.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
    await sleep(120);
    const wh = document.querySelector('.garden-warehouse');
    R.warehouseCancel = {
      picking: wh?.classList.contains('is-picking'),
      dropping: wh?.classList.contains('is-dropping'),
      ghost: !!document.querySelector('.garden-drop-ghost'),
      placed: store.get().garden.placed.flower.length,
    };
  }

  // 仓库卡片拖到花园：落点就是 left / bottom，一次保存装饰列表和坐标。
  const stock = document.querySelector('.garden-stock[draggable="true"]');
  const scene = document.querySelector('.garden-scene');
  let dropInfo = null;
  if (stock && scene) {
    const sr = scene.getBoundingClientRect();
    const dt = new DataTransfer();
    stock.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    const dropKey = dt.getData('text/plain') || '';
    const clientX = sr.left + sr.width * 0.65;
    const clientY = sr.top + sr.height * 0.55;
    scene.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt, clientX, clientY }));
    scene.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX, clientY }));
    const ghostBefore = !!document.querySelector('.garden-drop-ghost');
    scene.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX, clientY }));
    await sleep(500);
    const slot = store.get().garden.slots.flower[dropKey];
    dropInfo = {
      key: dropKey,
      ghostBefore,
      ghostAfter: !!document.querySelector('.garden-drop-ghost'),
      placed: store.get().garden.placed.flower.includes(dropKey),
      slot: Number.isInteger(slot) ? slot : null,
      plants: document.querySelectorAll('.garden-scene .garden-plant').length,
      placedCount: store.get().garden.placed.flower.length,
    };
  }
  R.warehouseDrop = dropInfo;

  // 切到树木：四座园的顺序是 花草 → 溪畔 → 树木 → 树林，所以连点两次
  [...'12'].forEach(() => document.querySelector('[data-ref="gardenNext"]').click());
  await sleep(450);
  const treeNodes = [...document.querySelectorAll('.garden-scene .garden-plant')];
  R.gardenTree = {
    tab: store.get().settings.ui.gardenTab,
    sceneClass: document.querySelector('.garden-scene')?.className,
    plants: treeNodes.length,
    overlaps: overlapCount(treeNodes),
    title: document.querySelector('.garden-switch-name')?.textContent,
    sub: document.querySelector('[data-ref="gardenSub"]')?.textContent,
  };
  R.treeWidth = treeNodes.length ? Math.round(treeNodes[0].getBoundingClientRect().width) : 0;
  R.treeBigger = R.treeWidth >= R.flowerWidth * 1.4;

  R.warehouseOk = !R.gardenWarehouse.hasButtons
    && R.gardenDrag.changed && R.gardenDrag.after === R.gardenDrag.targetSlot
    && R.warehouseRemove.plants === 3
    && !R.warehouseRemove.stillInPlaced
    && R.warehouseCancel && !R.warehouseCancel.picking && !R.warehouseCancel.dropping
    && !R.warehouseCancel.ghost && R.warehouseCancel.placed === 3
    && !!R.warehouseDrop && R.warehouseDrop.ghostBefore && !R.warehouseDrop.ghostAfter
    && R.warehouseDrop.placed && R.warehouseDrop.plants === 4
    && Number.isInteger(R.warehouseDrop.slot) && R.warehouseDrop.slot >= 0 && R.warehouseDrop.slot < 160;

  // 再切回花草（连点两次），并确认记住视图与拖动位置
  [...'12'].forEach(() => document.querySelector('[data-ref="gardenPrev"]').click());
  await sleep(450);
  R.gardenRemember = store.get().settings.ui.gardenTab;
  R.dragAfterSwitch = dragKey
    ? document.querySelector('.garden-plant[data-plant-key="' + dragKey + '"]')?.style.left || ''
    : '';

  // 设置页更新日志：独立滚动框
  registry.activate('settings');
  await sleep(500);
  const scroll = document.querySelector('.log-scroll');
  R.logs = {
    exists: !!scroll,
    overflow: scroll ? getComputedStyle(scroll).overflowY : null,
    clientHeight: scroll ? scroll.clientHeight : 0,
    scrollHeight: scroll ? scroll.scrollHeight : 0,
    hasScroll: !!(scroll && scroll.scrollHeight > scroll.clientHeight + 2),
    entries: document.querySelectorAll('.log-entry').length,
    latest: document.querySelector('.log-entry .log-items')?.textContent?.slice(0, 80),
  };

  // 更新日志：独立滚动框存在、条目齐全；是否真的溢出取决于窗口高度，只记录不强断言
  R.logsOk = R.logs.exists && R.logs.overflow === 'auto' && R.logs.entries >= 3
    && /小时/.test(R.logs.latest || '');
  offFocus();
  R.ok = R.toolsCard && R.waitDone.status === 'done' && R.waitDone.sessionsUnchanged
    && R.warehouseOk && R.treeBigger && R.logsOk;
  return R;
})();

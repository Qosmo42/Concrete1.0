// 花园六边形种植格专项：验证 160 / 60 格、前后排交错、下排更高层、空格加号、贴图尺寸与拖拽吸附。
(async () => {
  const R = {};
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const plants = await import('app://local/data/plants.js');

  store.replace({}, 'qa-garden-hex-reset');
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
  store.commit('qa-garden-hex-seed', (d) => {
    d.settings.ui.gardenTab = 'flower';
    d.garden.collection = entries;
    d.garden.placed = { flower: keysByType.flower.slice(0, 159), creek: [], tree: keysByType.tree.slice(0, 60), grove: [] };
    d.garden.slots = { flower: {}, creek: {}, tree: {}, grove: {} };
    d.garden.layout = {};
  });
  await sleep(300);
  registry.activate('forest');
  await sleep(1000);

  // 窗口偏矮时花园在折叠线以下：先滚进来再量、再拖，否则 elementsFromPoint 在视口外取不到任何节点，
  // 表现成「拖了没保存」，会被误判成拖拽功能坏了。
  document.querySelector('.garden-scene')?.scrollIntoView({ block: 'center' });
  await sleep(350);

  const scene = document.querySelector('.garden-scene');
  const plots = () => [...document.querySelectorAll('.garden-plot')];
  const boxOf = (node) => node?.getBoundingClientRect();
  const cellBox = (slot) => boxOf(document.querySelector('.garden-plot[data-slot="' + slot + '"] .garden-hex'));
  const sceneBox = () => boxOf(scene);

  const snapshot = (type, cols) => {
    const nodes = [...document.querySelectorAll('.garden-scene .garden-plant')];
    const cell0 = cellBox(0);
    const cell1 = cellBox(1);
    const cellNextRow = cellBox(cols);
    const zs = nodes.map((n) => Number(n.style.zIndex) || 0);
    const targetKey = nodes[0]?.dataset.plantKey || '';
    const targetSlot = targetKey ? store.get().garden.slots?.[type]?.[targetKey] : null;
    return {
      count: nodes.length,
      plots: plots().length,
      planted: document.querySelectorAll('.garden-plot.is-planted').length,
      plus: document.querySelectorAll('.garden-hex-plus').length,
      plusVisible: (() => {
        const plantedPlus = document.querySelector('.garden-plot.is-planted .garden-hex-plus');
        return plantedPlus ? getComputedStyle(plantedPlus).opacity : 'missing';
      })(),
      cellW: cell0 ? Math.round(cell0.width * 10) / 10 : 0,
      cellH: cell0 ? Math.round(cell0.height * 10) / 10 : 0,
      stagger: cell1 && cellNextRow ? Math.round(Math.abs((cell1.left - cell0.left) - (cellNextRow.left - cell0.left)) * 10) / 10 : 0,
      zMin: zs.length ? Math.min(...zs) : 0,
      zMax: zs.length ? Math.max(...zs) : 0,
      targetSlot,
      sceneH: scene?.clientHeight || 0,
      inside: nodes.every((n) => {
        const r = n.getBoundingClientRect();
        const s = sceneBox();
        return s && r.top >= s.top - 1 && r.bottom <= s.bottom + 1 && r.left >= s.left - 1 && r.right <= s.right + 1;
      }),
      // 同一排的六边形不能互相压住；旧版把奇数排最后一列夹回右边，会在这里露出负间距。
      minRowGap: (() => {
        const rows = new Map();
        for (const plot of document.querySelectorAll('.garden-plot')) {
          const slot = Number(plot.dataset.slot);
          const row = Number(plot.dataset.row);
          if (!rows.has(row)) rows.set(row, []);
          rows.get(row).push(plot.querySelector('.garden-hex').getBoundingClientRect());
        }
        let min = Infinity;
        for (const boxes of rows.values()) {
          boxes.sort((a, b) => a.left - b.left);
          for (let i = 1; i < boxes.length; i++) min = Math.min(min, boxes[i].left - boxes[i - 1].right);
        }
        return Number.isFinite(min) ? Math.round(min * 10) / 10 : 0;
      })(),
    };
  };

  R.flower = snapshot('flower', 20);
  R.flowerWidth = boxOf(document.querySelector('.garden-plant'))?.width || 0;

  // 拖一株：只改格子，不重建其他植株的 DOM。
  // 花草放大后贴图重叠更多，拖拽要从当前最上层那株起手，和用户实际点到的株一致。
  const dragNode = [...document.querySelectorAll('.garden-scene .garden-plant')]
    .sort((a, b) => (Number(b.style.zIndex) || 0) - (Number(a.style.zIndex) || 0))[0];
  const dragKey = dragNode?.dataset.plantKey || '';
  // 落点必须是一个「真的空着」的格子：按 is-planted 判空即可。
  // （不能用 elementsFromPoint 判空：满园时空格常被旁边的贴图盖住，那样会找不到落点。）
  // 起手那株也不强求——花草互相遮挡，产品取的是视觉最上层，所以落位后按数据断言。
  const freePlot = document.querySelector('.garden-plot:not(.is-planted)');
  const freeHex = freePlot ? freePlot.querySelector('.garden-hex') : null;
  const dropSlot = freePlot ? Number(freePlot.dataset.slot) : null;
  const dropBox = freeHex ? freeHex.getBoundingClientRect() : null;
  let dragDebug = null;
  if (dragNode && scene) {
    const r = dragNode.getBoundingClientRect();
    const s = sceneBox();
    const sx = r.left + r.width / 2;
    const sy = r.top + r.height / 2;
    dragDebug = {
      sx: Math.round(sx), sy: Math.round(sy),
      hits: document.elementsFromPoint(sx, sy).map((n) => n.className || n.tagName).slice(0, 8),
      nodeRect: { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) },
    };
    dragNode.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, pointerId: 31, button: 0, clientX: sx, clientY: sy,
    }));
    const tx = dropBox ? dropBox.left + dropBox.width / 2 : s.left + s.width * 0.55;
    const ty = dropBox ? dropBox.top + dropBox.height / 2 : s.top + s.height * 0.72;
    window.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, pointerId: 31, clientX: tx, clientY: ty,
    }));
    await sleep(80);
    window.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, pointerId: 31, clientX: tx, clientY: ty,
    }));
    await sleep(450);
  }
  // 断言落在数据上：那个空格被移进来的某一株占了，且界面里有植株处于选中态。
  const flowerSlots = store.get().garden.slots?.flower || {};
  const movedKey = dropSlot == null
    ? null
    : Object.keys(flowerSlots).find((k) => Number(flowerSlots[k]) === dropSlot) || null;
  const selectedAny = !!document.querySelector('.garden-plant.is-selected');
  R.drag = {
    key: movedKey || dragKey,
    startKey: dragKey,
    dropSlot,
    saved: !!movedKey,
    slot: dropSlot,
    selected: selectedAny,
    debug: dragDebug,
  };

  // 切到树木：四座园的顺序是 花草 → 溪畔 → 树木 → 树林，所以要点两次。
  // 树木恢复 10×6 主网格，共 60 格，同样空格有加号；不应再有左右侧位。
  document.querySelector('[data-ref="gardenNext"]').click();
  await sleep(600);
  document.querySelector('[data-ref="gardenNext"]').click();
  await sleep(800);
  R.tree = snapshot('tree', 10);
  R.treeWidth = boxOf(document.querySelector('.garden-plant'))?.width || 0;
  R.treeSides = {
    count: document.querySelectorAll('.garden-plot[data-side]').length,
  };

  // 按 QA 约定输出 checks，报告里才能看到逐条结果（不带就是 0/1）。
  R.checks = [
    ['flower-grid', R.flower.count === 159 && R.flower.plots === 160 && R.flower.planted === 159],
    ['flower-plus', R.flower.plus === 160 && R.flower.plusVisible === '0'],
    ['flower-cell', R.flower.cellW > 30 && R.flower.cellH > 22 && R.flower.cellW < 60],
    ['flower-stagger', R.flower.stagger > 8],
    ['flower-z', R.flower.zMin === 10 && R.flower.zMax === 80],
    ['flower-inside', R.flower.inside && R.flower.sceneH === 420],
    ['flower-row-gap', R.flower.minRowGap >= -1],
    ['art-width', Math.abs(R.flowerWidth - 86) <= 1.5 && Math.abs(R.treeWidth - 130) <= 1.5],
    ['tree-grid', R.tree.count === 60 && R.tree.plots === 60 && R.tree.planted === 60],
    ['tree-plus', R.tree.plus === 60 && R.tree.plusVisible === '0'],
    ['tree-cell', R.tree.cellW > 55 && R.tree.cellW > R.flower.cellW * 1.65
      && R.tree.cellH / R.tree.cellW >= 0.40 && R.tree.cellH / R.tree.cellW <= 0.70],
    ['tree-z', R.tree.zMin === 10 && R.tree.zMax === 60],
    ['tree-no-sides', R.treeSides.count === 0],
    ['tree-inside', R.tree.inside && R.tree.sceneH === 420],
    ['tree-row-gap', R.tree.minRowGap >= -1],
    ['drag-snap', R.drag?.saved && R.drag?.selected],
  ].map(([name, pass]) => ({ name, pass: !!pass, detail: '' }));

  R.ok = R.checks.every((check) => check.pass);
  return R;
})();

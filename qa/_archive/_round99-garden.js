/* R99：按园计额度 / 仓库不限量 / 行距与树木园一致 / 格子描边 / 拖回仓库 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  const checks = [];
  const push = (name, pass, detail) => checks.push({ name, pass: !!pass, detail: String(detail == null ? '' : detail) });
  const now = Date.now();
  const s = store.get();

  const flowerIds = ['spring_玫瑰', 'winter_草莓马卡龙', 'spring_郁金香'];
  const treeIds = ['spring_樱花', 'spring_竹子', 'spring_紫藤'];
  // 花草 15 株（每种 5）、树木 75 株（每种 25）：树木花园 60 满 + 树林花园 15
  const col = [
    ...flowerIds.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 450, count: 5 })),
    ...treeIds.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 620, count: 25 })),
  ];
  const flowerKeys = [];
  for (const id of flowerIds) for (let i = 0; i < 5; i++) flowerKeys.push(id + '#' + i);
  const treeAll = [];
  for (const id of treeIds) for (let i = 0; i < 25; i++) treeAll.push(id + '#' + i);
  const treeKeys = treeAll.slice(0, 60);
  const groveKeys = treeAll.slice(60, 75);
  // 同一株 spring_樱花#0 同时在树木花园与树林花园各摆一次
  groveKeys.push(treeKeys[0]);

  store.replace({
    ...s,
    settings: { ...(s.settings || {}), theme: 'light', ui: { ...((s.settings || {}).ui || {}), gardenTab: 'flower' } },
    garden: {
      ...(s.garden || {}), current: null, layout: {}, slots: {}, collection: col,
      decor: [],
      placed: { flower: flowerKeys, tree: treeKeys, grove: groveKeys },
    },
  }, 'r99');
  await sleep(700);
  document.documentElement.classList.remove('theme-dark');
  registry.activate('forest');
  await sleep(1500);
  const exitBtn = document.querySelector('.fm-exit');
  if (exitBtn) { exitBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); await sleep(1200); }
  await sleep(1200);

  const scene = () => document.querySelector('.garden-scene');
  const cls = () => (scene() || {}).className || '';
  const next = () => document.querySelector('[data-ref="gardenNext"]').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  async function goTo(id) {
    for (let i = 0; i < 6; i++) {
      if (cls().includes('is-' + id)) { await sleep(500); return true; }
      const before = cls();
      next();
      for (let t = 0; t < 20; t++) { await sleep(180); if (cls() !== before) break; }
      await sleep(600);
    }
    return cls().includes('is-' + id);
  }
  const txt = (ref) => ((document.querySelector('[data-ref="' + ref + '"]') || {}).textContent || '').trim();
  const rowsOf = () => {
    const sc = scene();
    const boxes = [...sc.querySelectorAll('.garden-plant')].map((n) => n.getBoundingClientRect().bottom);
    const uniq = [...new Set(boxes.map((b) => Math.round(b)))].sort((a, b) => a - b);
    const gaps = [];
    for (let i = 1; i < uniq.length; i++) gaps.push(uniq[i] - uniq[i - 1]);
    return { rows: uniq.length, step: gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : 0 };
  };

  const out = { flower: null, tree: null, grove: null };

  // 花草园
  await goTo('flower');
  scene().scrollIntoView({ block: 'center' });
  await sleep(600);
  out.flower = { plants: scene().querySelectorAll('.garden-plant').length, sub: txt('gardenSub'), wh: txt('gardenWarehouseCount'), h: Math.round(scene().getBoundingClientRect().height) };
  push('花草园按 placed 渲染 15 株', out.flower.plants === 15, out.flower.plants);

  // 树木花园
  await goTo('tree');
  await sleep(500);
  const hexStroke = getComputedStyle(document.querySelector('.garden-plot .garden-hex')).stroke;
  out.tree = { plants: scene().querySelectorAll('.garden-plant').length, sub: txt('gardenSub'), wh: txt('gardenWarehouseCount'), h: Math.round(scene().getBoundingClientRect().height), ...rowsOf() };
  push('树木花园 60 株', out.tree.plants === 60, out.tree.plants);
  push('树木花园高 420', out.tree.h === 420, out.tree.h);

  // 树林花园
  await goTo('grove');
  await sleep(500);
  out.grove = { plants: scene().querySelectorAll('.garden-plant').length, sub: txt('gardenSub'), wh: txt('gardenWarehouseCount'), h: Math.round(scene().getBoundingClientRect().height), ...rowsOf() };
  push('树林花园 16 株（含重复 1 株）', out.grove.plants === 16, out.grove.plants);
  push('树林花园高 420（与树木园一致）', out.grove.h === 420, out.grove.h);
  push('两园行距一致（±2px）', Math.abs(out.grove.step - out.tree.step) <= 2, out.tree.step + ' vs ' + out.grove.step);
  push('格子描边已加深（非白色低透明）', /rgba?\((3\d|4[0-9]),\s*(6\d|7[0-9])/.test(hexStroke) || /rgb\(3\d, 6\d/.test(hexStroke), hexStroke);

  // 同一株同时在两园：store 里两份列表都含 spring_樱花#0
  const g0 = store.get().garden;
  const dupInBoth = (g0.placed.tree || []).includes(treeKeys[0]) && (g0.placed.grove || []).includes(treeKeys[0]);
  push('同一株可在两园各摆一次', dupInBoth, JSON.stringify({ tree: (g0.placed.tree || []).length, grove: (g0.placed.grove || []).length }));

  // 拖回仓库：从树林花园把一株拖到花园下边界以下松手
  const node = scene().querySelector('.garden-plant');
  const key = node.dataset.plantKey;
  const r = node.getBoundingClientRect();
  const before = (store.get().garden.placed.grove || []).length;
  const sc = scene().getBoundingClientRect();
  const opt = (x, y) => ({ bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'mouse', button: 0, buttons: 1 });
  node.dispatchEvent(new PointerEvent('pointerdown', opt(r.left + r.width / 2, r.top + r.height / 2)));
  window.dispatchEvent(new PointerEvent('pointermove', opt(r.left + r.width / 2, r.top + r.height / 2 + 30)));
  window.dispatchEvent(new PointerEvent('pointermove', opt(sc.left + sc.width / 2, sc.bottom + 60)));
  window.dispatchEvent(new PointerEvent('pointerup', opt(sc.left + sc.width / 2, sc.bottom + 60)));
  let after = before;
  for (let i = 0; i < 20; i++) {
    await sleep(150);
    after = (store.get().garden.placed.grove || []).length;
    if (after !== before) break;
  }
  await sleep(600);
  push('拖到花园下方松手能收回仓库', after === before - 1, before + ' -> ' + after);
  push('收回后该株不再渲染', ![...scene().querySelectorAll('.garden-plant')].some((n) => n.dataset.plantKey === key), key);
  push('收回后格子记录被清掉', !(store.get().garden.slots.grove || {})[key], key);

  return { ok: checks.every((c) => c.pass), checks, out, hexStroke };
})()

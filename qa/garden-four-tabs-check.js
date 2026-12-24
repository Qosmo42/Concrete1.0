// 第四座园（溪畔花圃）专项：
// 1) 数据层：四个园类型、同株可跨园各摆一次、溪畔花圃的槽位/类型校验、旧 decor 只回落花草花园；
// 2) 界面：切到溪畔花圃能渲染背景与植物、仓库文案按园的数量说话、左右箭头四个园循环、
//    深色模式下背景仍然是同一张图加暗色遮罩（不是白天亮草地）。
(async () => {
  const R = {};
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const model = await import('app://local/core/model.js');
  const plants = await import('app://local/data/plants.js');

  const flower = plants.PLANTS.find((p) => p.type === 'flower');
  const tree = plants.PLANTS.find((p) => p.type === 'tree');
  const kindIds = Object.keys(plants.GARDEN_KINDS);

  R.kinds = kindIds;
  R.creek = plants.GARDEN_KINDS.creek || null;
  R.kindsOk = kindIds.length === 4
    && kindIds.includes('creek')
    && plants.GARDEN_KINDS.creek.type === 'flower'
    && plants.GARDEN_KINDS.creek.cells === plants.GARDEN_KINDS.flower.cells;

  const collection = [
    { speciesId: flower.id, count: 2 },
    { speciesId: tree.id, count: 1 },
  ];

  // 同类型园共用一间仓库：一株只能摆在其中一座园。这里塞进两座园重复的 key，
  // 归一化后应按园顺序保留前一座（flower），后面的只留下还没被占用的那一株。
  const both = model.normalizeData({
    garden: {
      collection,
      placed: {
        flower: [flower.id + '#0'],
        creek: [flower.id + '#0', flower.id + '#1'],
        tree: [],
        grove: [],
      },
      decor: [flower.id + '#0', flower.id + '#1'],
    },
  }).data.garden;
  R.placedBoth = both.placed;
  R.placedBothOk = both.placed.flower.length === 1
    && both.placed.flower[0] === flower.id + '#0'
    && both.placed.creek.length === 1
    && both.placed.creek[0] === flower.id + '#1'
    && both.decor.length === 2;

  // 溪畔花圃只收花草：树木 key、越界槽位都要被丢掉
  const guard = model.normalizeData({
    garden: {
      collection,
      placed: { flower: [], creek: [tree.id + '#0', flower.id + '#0'], tree: [], grove: [] },
      slots: {
        creek: {
          [flower.id + '#0']: 159,
          [flower.id + '#1']: 160,
          [tree.id + '#0']: 3,
        },
      },
    },
  }).data.garden;
  R.guardPlaced = guard.placed.creek;
  R.guardSlots = guard.slots.creek;
  R.guardOk = guard.placed.creek.length === 1
    && guard.placed.creek[0] === flower.id + '#0'
    && Object.keys(guard.slots.creek).length === 1
    && guard.slots.creek[flower.id + '#0'] === 159;

  // 旧存档只有 decor：花草仍只回落到花草花园，溪畔花圃留空等用户自己搬
  const legacy = model.normalizeData({
    garden: { collection, decor: [flower.id + '#0'] },
  }).data.garden;
  R.legacyPlaced = legacy.placed;
  R.legacyOk = legacy.placed.flower.length === 1 && legacy.placed.creek.length === 0;

  // ---- 界面 ----
  const now = Date.now();
  store.replace({}, 'qa-creek-reset');
  await sleep(300);
  const keys = [flower.id + '#0', flower.id + '#1'];
  store.commit('qa-creek-seed', (d) => {
    d.settings.ui.gardenTab = 'creek';
    d.garden.collection = [{ speciesId: flower.id, firstAt: now - 86400000, lastAt: now, totalMin: 120, count: 2 }];
    d.garden.placed = { flower: [], creek: keys.slice(), tree: [], grove: [] };
    d.garden.decor = keys.slice();
    d.garden.slots = { flower: {}, creek: { [keys[0]]: 0, [keys[1]]: 161 }, tree: {}, grove: {} };
  });
  await sleep(300);
  registry.activate('forest');

  const waitFor = async (fn, ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (fn()) return true; await sleep(200); }
    return false;
  };
  await waitFor(() => document.querySelector('.garden-scene.is-creek'), 12000);
  await sleep(900);

  const scene = document.querySelector('.garden-scene');
  const nameEl = document.querySelector('.garden-switch-name');
  const hintEl = document.querySelector('.garden-warehouse-hint');
  R.sceneClass = scene ? scene.className : '';
  R.gardenName = nameEl ? nameEl.textContent.trim() : '';
  R.hint = hintEl ? hintEl.textContent.trim() : '';
  R.plantCount = scene ? scene.querySelectorAll('.garden-plant').length : 0;
  const bg = scene ? getComputedStyle(scene).backgroundImage : '';
  R.lightBgHasCreek = /creek-garden\.(png|webp)/.test(bg);

  const html = document.documentElement;
  const prevTheme = html.dataset.theme;
  html.dataset.theme = 'dark';
  await sleep(260);
  const darkBg = scene ? getComputedStyle(scene).backgroundImage : '';
  R.darkBgHasCreek = /creek-garden\.(png|webp)/.test(darkBg);
  // 深色那条规则是「暗色渐变 + 同一张图」，浅色那条是「白色淡渐变」
  R.darkHasOverlay = /rgba\(8|rgba\(10|rgba\(11/.test(darkBg);
  html.dataset.theme = prevTheme || 'light';
  await sleep(200);

  // 几何必须和花草花园一模一样：切过去量第一个格子相对场景的位置，误差要 < 1px
  const cellBox = () => {
    const cells = document.querySelectorAll('.garden-scene .garden-plot');
    const c = cells[0];
    if (!c) return null;
    const a = c.getBoundingClientRect();
    const b = scene.getBoundingClientRect();
    return {
      count: cells.length,
      x: a.left - b.left,
      y: a.top - b.top,
      w: a.width,
      h: a.height,
      areaW: b.width,
      areaH: b.height,
    };
  };
  const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;
  const sameBox = (a, b) => !!a && !!b
    && a.count === b.count
    && near(a.x, b.x) && near(a.y, b.y)
    && near(a.w, b.w) && near(a.h, b.h);

  R.creekBox = cellBox();
  const navBtn = (label) => document.querySelector('.garden-switch-btn[aria-label="' + label + '"]');
  const readName = () => ((document.querySelector('.garden-switch-name') || {}).textContent || '').trim();
  // 切园靠点击箭头 + 等名称变化；重负载下 600ms 不一定够，改成「点一次、等名称对上，没对上再点」。
  const goTo = async (label, expect) => {
    for (let i = 0; i < 5; i++) {
      if (readName() === expect) return true;
      const btn = navBtn(label);
      if (!btn) return false;
      btn.click();
      if (await waitFor(() => readName() === expect, 2500)) return true;
    }
    return readName() === expect;
  };

  R.geometryOk = false;
  R.toFlowerOk = await goTo('上一个花园', '花草花园');
  R.flowerBox = cellBox();
  R.backToCreekOk = await goTo('下一个花园', '溪畔花圃');
  R.backToCreekClass = (document.querySelector('.garden-scene') || {}).className || '';
  R.geometryOk = sameBox(R.creekBox, R.flowerBox)
    && R.backToCreekClass.includes('is-creek')
    && R.toFlowerOk && R.backToCreekOk
    && R.creekBox && R.creekBox.count === 160;

  // 共用仓库：溪畔花圃已经摆满 2 株（该物种一共 2 株），花草花园里同一物种必须显示
  // 「已摆 2 / 已全部摆出」，且不可再拖——不能每座园都各摆一份。
  R.toFlowerShared = await goTo('上一个花园', '花草花园');
  const stock = document.querySelector('.garden-stock');
  R.flowerStockText = stock ? ((stock.querySelector('.garden-stock-num') || {}).textContent || '') : '';
  R.flowerStockHint = stock ? ((stock.querySelector('.garden-stock-hint') || {}).textContent || '') : '';
  R.flowerStockDraggable = stock ? stock.getAttribute('draggable') : '';
  R.flowerPlants = document.querySelectorAll('.garden-scene .garden-plant').length;
  R.sharedQuotaOk = R.toFlowerShared
    && /已摆 2/.test(R.flowerStockText)
    && /已全部摆出/.test(R.flowerStockHint)
    && R.flowerStockDraggable === 'false'
    && R.flowerPlants === 0;
  R.backToCreekShared = await goTo('下一个花园', '溪畔花圃');

  // 左右箭头：四个园的名称循环一圈要能回到原点（溪畔 → 树木 → 树林 → 花草 → 溪畔）
  const names = [readName()];
  const stepOk = [];
  for (const expect of ['树木花园', '树林花园', '花草花园', '溪畔花圃']) {
    stepOk.push(await goTo('下一个花园', expect));
    names.push(readName());
  }
  R.cycleNext = names;
  R.cycleSteps = stepOk;
  const cycleOk = names.length === 5
    && new Set(names.slice(0, 4)).size === 4
    && names[4] === names[0]
    && stepOk.every(Boolean)
    && names.includes('溪畔花圃');

  // 反向：从花草花园往前一次应回到溪畔花圃（最后一个园）
  R.prevOk = await goTo('上一个花园', '溪畔花圃');
  R.cyclePrevBack = readName();

  R.uiOk = R.sceneClass.includes('is-creek')
    && R.gardenName === '溪畔花圃'
    && R.plantCount === 2
    && R.hint.includes('2座花草花园')
    && R.lightBgHasCreek
    && R.darkBgHasCreek
    && R.darkHasOverlay
    && R.geometryOk
    && R.sharedQuotaOk
    && cycleOk
    && R.prevOk;

  // 按 QA 约定输出 checks：不带 checks 时报告里会显示「0/1」，看不出到底断了几条。
  R.checks = [
    ['data-kinds', R.kindsOk],
    ['data-placed-both', R.placedBothOk],
    ['data-guard', R.guardOk],
    ['data-legacy', R.legacyOk],
    ['ui-scene', String(R.sceneClass || '').includes('is-creek') && R.gardenName === '溪畔花圃'],
    ['ui-plants', R.plantCount === 2],
    ['ui-hint', String(R.hint || '').includes('2座花草花园')],
    ['ui-light-bg', R.lightBgHasCreek],
    ['ui-dark-bg', R.darkBgHasCreek],
    ['ui-dark-overlay', R.darkHasOverlay],
    ['ui-geometry', R.geometryOk],
    ['ui-shared-quota', R.sharedQuotaOk],
    ['ui-cycle', cycleOk],
    ['ui-cycle-prev', R.prevOk],
  ].map(([name, pass]) => ({ name, pass: !!pass, detail: '' }));

  R.ok = R.checks.every((check) => check.pass);
  return R;
})();

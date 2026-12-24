// 每日礼物领取按钮 + 单类型限制专项：
// 无任何非特殊植物不可领；只有花草时 30% 花草、0% 树木；只有树木时 30% 树木、0% 花草；
// 特殊类永不入池；按钮在无池 / 单类型 / 已领取时文案正确；自动弹窗与按钮共用同一日期状态。
(async () => {
  const R = {};
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ff = window.__ff;
  const { store, registry } = ff;
  const gift = await import('app://local/core/daily-gift.js');
  const plants = await import('app://local/data/plants.js');
  const time = await import('app://local/core/time.js');

  const season = plants.seasonOf();
  const seasonFlowers = plants.PLANTS.filter(p => p.season === season && p.type === 'flower');
  const seasonTrees = plants.PLANTS.filter(p => p.season === season && p.type === 'tree');
  const offSeason = plants.PLANTS.find(p => p.season !== season && p.season !== 'special');
  const special = plants.PLANTS.find(p => p.season === 'special');
  const flower = seasonFlowers[0];
  const tree = seasonTrees[0];
  R.fixtures = { season, flower: flower && flower.id, tree: tree && tree.id, offSeason: offSeason && offSeason.id, special: special && special.id };
  if (!flower || !tree || !offSeason || !special) return { ok: false, error: '缺少测试所需的植物候选' };

  const today = time.dateKey();
  const coll = (ids) => ids.map((speciesId, i) => ({ speciesId, count: 1, firstAt: i + 1, lastAt: i + 1, totalMin: 1 }));
  const stateOf = (ids, lastDate = '') => gift.giftClaimState({ collection: coll(ids), season, lastDate, today });

  // 1. 领取状态：无植物 / 只有非当季 / 只有花草 / 只有树木 / 两类都有 / 今天已领
  R.states = {
    empty: stateOf([]),
    offSeason: stateOf([offSeason.id]),
    flowerOnly: stateOf([flower.id]),
    treeOnly: stateOf([tree.id]),
    both: stateOf([flower.id, tree.id]),
    claimed: stateOf([flower.id, tree.id], today),
    specialOnly: stateOf([special.id]),
    zeroCount: gift.giftClaimState({
      collection: [{ speciesId: flower.id, count: 0 }], season, today,
    }),
  };
  R.statesOk = R.states.empty.canClaim === false
    && R.states.empty.reason === 'no-unlocked'
    && R.states.offSeason.canClaim === false && R.states.offSeason.reason === 'no-season'
    && R.states.flowerOnly.canClaim === true && R.states.flowerOnly.only === 'flower'
    && R.states.treeOnly.canClaim === true && R.states.treeOnly.only === 'tree'
    && R.states.both.canClaim === true && R.states.both.only === 'both'
    && R.states.claimed.canClaim === false && R.states.claimed.reason === 'claimed'
    && R.states.specialOnly.canClaim === false && R.states.specialOnly.reason === 'no-unlocked'
    && R.states.zeroCount.canClaim === false;

  // 2. 单类型抽取：未解锁类型绝不出现
  const seq = (vals) => { let i = 0; return () => vals[Math.min(i++, vals.length - 1)]; };
  const oneFlower = coll([flower.id]);
  const oneTree = coll([tree.id]);
  R.single = {
    flower70: gift.drawDailyGift({ collection: oneFlower, season, rand: seq([0.70, 0.1]) }).kind,
    flower75: gift.drawDailyGift({ collection: oneFlower, season, rand: seq([0.75, 0.1]) }).kind,
    flower95: gift.drawDailyGift({ collection: oneFlower, season, rand: seq([0.95, 0.1]) }).kind,
    flower699: gift.drawDailyGift({ collection: oneFlower, season, rand: seq([0.699999, 0.1]) }).kind,
    tree70: gift.drawDailyGift({ collection: oneTree, season, rand: seq([0.70, 0.1]) }).kind,
    tree75: gift.drawDailyGift({ collection: oneTree, season, rand: seq([0.75, 0.1]) }).kind,
    tree95: gift.drawDailyGift({ collection: oneTree, season, rand: seq([0.95, 0.1]) }).kind,
    noPool: gift.drawDailyGift({ collection: [], season, rand: seq([0.75, 0.1]) }).kind,
    specialOnly: gift.drawDailyGift({ collection: coll([special.id]), season, rand: seq([0.95, 0.1]) }).kind,
  };
  R.singleOk = R.single.flower699 === 'none'
    && R.single.flower70 === 'flower' && R.single.flower75 === 'flower' && R.single.flower95 === 'flower'
    && R.single.tree70 === 'tree' && R.single.tree75 === 'tree' && R.single.tree95 === 'tree'
    && R.single.noPool === 'empty' && R.single.specialOnly === 'empty';

  // 3. 频率：只有花草 70/30/0，只有树木 70/0/30，两类都有 70/20/10
  let s = 987654321;
  const rand = () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const run = (collection, n = 12000) => {
    const d = { none: 0, flower: 0, tree: 0, empty: 0, special: 0 };
    for (let i = 0; i < n; i++) {
      const row = gift.drawDailyGift({ collection, season, rand });
      d[row.kind] = (d[row.kind] || 0) + 1;
      if (row.plant && row.plant.season === 'special') d.special++;
    }
    return d;
  };
  const flowerDist = run(oneFlower);
  const treeDist = run(oneTree);
  const bothDist = run(coll(plants.PLANTS.filter(p => p.season === season && p.season !== 'special').map(p => p.id)));
  R.dist = { flowerOnly: flowerDist, treeOnly: treeDist, both: bothDist };
  R.distOk = Math.abs(flowerDist.none / 12000 - 0.70) < 0.015
    && Math.abs(flowerDist.flower / 12000 - 0.30) < 0.015 && flowerDist.tree === 0
    && Math.abs(treeDist.none / 12000 - 0.70) < 0.015 && treeDist.flower === 0
    && Math.abs(treeDist.tree / 12000 - 0.30) < 0.015
    && Math.abs(bothDist.none / 12000 - 0.70) < 0.015
    && Math.abs(bothDist.flower / 12000 - 0.20) < 0.015
    && Math.abs(bothDist.tree / 12000 - 0.10) < 0.015
    && flowerDist.special + treeDist.special + bothDist.special === 0;

  // 4. 页面按钮状态
  const btn = () => document.querySelector('.forest-page [data-ref="giftBtn"]');
  const hint = () => (document.querySelector('.forest-page [data-ref="giftHint"]') || {}).textContent || '';
  const setGarden = async (ids, lastDate = '') => {
    store.commit('qa-gift-claim', (d) => {
      if (!d.settings.app) d.settings.app = {};
      d.settings.app.guideSeen = true;
      if (!d.garden) d.garden = {};
      d.garden.collection = coll(ids);
      d.garden.decor = [];
      d.garden.slots = { flower: {}, tree: {} };
      d.garden.gift = { lastDate, lastKind: 'none', lastSpeciesId: '', lastAt: 0 };
    });
    await wait(320);
  };
  const host = document.getElementById('dialog-host');
  const closeDlg = async () => {
    const b = host && host.querySelector('.daily-gift-dialog .btn-primary');
    if (b) b.click();
    await wait(80);
  };
  if (host) { host.hidden = true; host.innerHTML = ''; }
  registry.activate('forest');
  await wait(420);

  await setGarden([]);
  R.uiEmpty = { hasBtn: !!btn(), disabled: !!btn() && btn().disabled, text: btn() ? btn().textContent.trim() : '', hint: hint() };

  await setGarden([flower.id]);
  R.uiFlower = { disabled: !!btn() && btn().disabled, text: btn() ? btn().textContent.trim() : '', hint: hint() };

  await setGarden([tree.id]);
  R.uiTree = { disabled: !!btn() && btn().disabled, text: btn() ? btn().textContent.trim() : '', hint: hint() };

  await setGarden([flower.id, tree.id]);
  R.uiBoth = { disabled: !!btn() && btn().disabled, text: btn() ? btn().textContent.trim() : '', hint: hint() };

  await setGarden([flower.id, tree.id], today);
  R.uiClaimed = { disabled: !!btn() && btn().disabled, text: btn() ? btn().textContent.trim() : '', hint: hint() };

  // 5. 点击按钮领取：只放了一株花草时，即使随机数落在树木段也只会出花草
  await setGarden([flower.id]);
  const before = store.get().garden.collection.find(x => x.speciesId === flower.id).count;
  const oldRandom = Math.random;
  Math.random = () => 0.95;
  if (btn() && !btn().disabled) btn().click();
  await wait(160);
  Math.random = oldRandom;
  const dlg = host && host.querySelector('.daily-gift-dialog');
  const after = store.get().garden.collection.find(x => x.speciesId === flower.id).count;
  R.uiClaim = {
    dialog: !!dlg,
    title: dlg ? dlg.querySelector('h3').textContent : '',
    kind: store.get().garden.gift.lastKind,
    lastSpecies: store.get().garden.gift.lastSpeciesId,
    lastDate: store.get().garden.gift.lastDate,
    countDelta: after - before,
    btnText: btn() ? btn().textContent.trim() : '',
    btnDisabled: !!btn() && btn().disabled,
    treeCount: (store.get().garden.collection.find(x => x.speciesId === tree.id) || {}).count || 0,
  };
  R.uiClaimOk = R.uiClaim.dialog && R.uiClaim.title.includes(flower.name)
    && R.uiClaim.kind === 'flower' && R.uiClaim.lastSpecies === flower.id
    && R.uiClaim.lastDate === today && R.uiClaim.countDelta === 1
    && R.uiClaim.btnText === '今天已领取' && R.uiClaim.btnDisabled === true
    && R.uiClaim.treeCount === 0;
  await closeDlg();

  // 6. 无植物时自动弹窗不弹、不写日期
  await setGarden([], '');
  if (host) { host.hidden = true; host.innerHTML = ''; }
  const autoEmpty = ff.dailyGift.show({ store, registry, qa: false, rand: seq([0.95, 0.1]) });
  await wait(80);
  R.autoEmpty = {
    shown: autoEmpty.shown,
    reason: autoEmpty.reason,
    lastDate: store.get().garden.gift.lastDate,
    noDialog: !(host && host.querySelector('.daily-gift-dialog')),
  };
  R.autoEmptyOk = autoEmpty.shown === false && autoEmpty.reason === 'no-unlocked'
    && R.autoEmpty.lastDate === '' && R.autoEmpty.noDialog;

  // 7. 只有花草时自动弹窗：0.95 也必须落花草，且只 +1 花草
  await setGarden([flower.id], '2026-11-14');
  if (host) { host.hidden = true; host.innerHTML = ''; }
  const beforeAutoF = store.get().garden.collection.find(x => x.speciesId === flower.id).count;
  const autoFlower = ff.dailyGift.show({ store, registry, qa: false, rand: seq([0.95, 0.1]) });
  await wait(100);
  R.autoFlower = {
    shown: autoFlower.shown,
    kind: autoFlower.kind,
    plantId: autoFlower.plantId,
    lastDate: store.get().garden.gift.lastDate,
    countDelta: store.get().garden.collection.find(x => x.speciesId === flower.id).count - beforeAutoF,
    treeCount: (store.get().garden.collection.find(x => x.speciesId === tree.id) || {}).count || 0,
    btnText: btn() ? btn().textContent.trim() : '',
  };
  R.autoFlowerOk = autoFlower.shown && autoFlower.kind === 'flower' && autoFlower.plantId === flower.id
    && R.autoFlower.lastDate === today && R.autoFlower.countDelta === 1
    && R.autoFlower.treeCount === 0 && R.autoFlower.btnText === '今天已领取';
  await closeDlg();

  // 8. 回归：已领当天第二次不弹
  const twice = ff.dailyGift.show({ store, registry, qa: false });
  R.twice = { shown: twice.shown, reason: twice.reason };
  R.twiceOk = twice.shown === false && twice.reason === 'already';

  R.buttonLayout = {
    width: btn() ? Math.round(btn().getBoundingClientRect().width) : 0,
    height: btn() ? Math.round(btn().getBoundingClientRect().height) : 0,
    hintWidth: (document.querySelector('.forest-page [data-ref="giftHint"]') || { getBoundingClientRect: () => ({ width: 0 }) }).getBoundingClientRect().width,
    pageOverflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
  };
  R.uiOk = R.uiEmpty.hasBtn && R.uiEmpty.disabled && R.uiEmpty.text === '暂无可领'
    && R.uiEmpty.hint.includes('还没有解锁')
    && R.uiFlower.disabled === false && R.uiFlower.hint.includes('只会出花草')
    && R.uiTree.disabled === false && R.uiTree.hint.includes('只会出树木')
    && R.uiBoth.disabled === false && R.uiBoth.hint.includes('花草、树木')
    && R.uiClaimed.disabled && R.uiClaimed.text === '今天已领取'
    && R.buttonLayout.width > 80 && R.buttonLayout.height >= 28
    && R.buttonLayout.pageOverflowX === false;

  R.ok = !!(R.statesOk && R.singleOk && R.distOk && R.autoEmptyOk && R.autoFlowerOk && R.twiceOk && R.uiOk && R.uiClaimOk);
  return R;
})();

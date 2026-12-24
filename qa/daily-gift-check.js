// 每日小礼物专项：概率边界、当季已解锁池、特殊植物永不入池、每日一次、仓库 +1、不自动上花园、弹窗文案与入口。
(async () => {
  const R = {};
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { store, registry } = window.__ff;
  const gift = await import('app://local/core/daily-gift.js');
  const plants = await import('app://local/data/plants.js');
  const model = await import('app://local/core/model.js');
  const time = await import('app://local/core/time.js');

  const season = plants.seasonOf();
  R.season = season;
  const autumnFlowers = plants.PLANTS.filter(p => p.season === season && p.type === 'flower');
  const autumnTrees = plants.PLANTS.filter(p => p.season === season && p.type === 'tree');
  const specials = plants.PLANTS.filter(p => p.season === 'special');
  R.poolsExist = autumnFlowers.length > 0 && autumnTrees.length > 0 && specials.length > 0;
  const flower = autumnFlowers[0];
  const tree = autumnTrees[0];
  R.fixtures = { flower: flower && flower.id, tree: tree && tree.id, special: specials[0] && specials[0].id };
  if (!flower || !tree) return { ok: false, error: '当前季节缺少花草或树木候选', season };

  const seq = (vals) => { let i = 0; return () => vals[Math.min(i++, vals.length - 1)]; };
  const coll = [
    { speciesId: flower.id, count: 2, firstAt: 1, lastAt: 1, totalMin: 10 },
    { speciesId: tree.id, count: 1, firstAt: 1, lastAt: 1, totalMin: 10 },
    { speciesId: 'spring_竹子', count: 3, firstAt: 1, lastAt: 1, totalMin: 10 },
  ];

  R.boundaries = {
    none: gift.drawDailyGift({ collection: coll, season, rand: seq([0.699999, 0.1] ) }).kind,
    flowerAt70: gift.drawDailyGift({ collection: coll, season, rand: seq([0.70, 0.1]) }).kind,
    flowerAt899: gift.drawDailyGift({ collection: coll, season, rand: seq([0.899999, 0.1]) }).kind,
    treeAt90: gift.drawDailyGift({ collection: coll, season, rand: seq([0.90, 0.1]) }).kind,
  };
  R.boundsOk = R.boundaries.none === 'none'
    && R.boundaries.flowerAt70 === 'flower'
    && R.boundaries.flowerAt899 === 'flower'
    && R.boundaries.treeAt90 === 'tree';

  R.pools = gift.giftPools(coll, season);
  R.poolNames = { flower: R.pools.flower.map(p => p.id), tree: R.pools.tree.map(p => p.id) };
  R.poolOnlySeason = R.pools.flower.every(p => p.season === season)
    && R.pools.tree.every(p => p.season === season)
    && !R.pools.flower.concat(R.pools.tree).some(p => p.season === 'special');
  R.springExcluded = !R.poolNames.flower.includes('spring_竹子') && !R.poolNames.tree.includes('spring_竹子');

  let s = 123456789;
  const lcg = () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const dist = { none: 0, flower: 0, tree: 0, empty: 0, special: 0 };
  const allUnlocked = plants.PLANTS.map(p => ({ speciesId: p.id, count: 1 }));
  for (let i = 0; i < 12000; i++) {
    const d = gift.drawDailyGift({ collection: allUnlocked, season, rand: lcg });
    dist[d.kind] = (dist[d.kind] || 0) + 1;
    if (d.plant && d.plant.season === 'special') dist.special++;
  }
  R.dist = dist;
  R.distOk = Math.abs(dist.none / 12000 - 0.70) < 0.015
    && Math.abs(dist.flower / 12000 - 0.20) < 0.015
    && Math.abs(dist.tree / 12000 - 0.10) < 0.012
    && dist.special === 0;

  const specialColl = specials.map(p => ({ speciesId: p.id, count: 2 }));
  R.specialPool = gift.giftPools(specialColl, 'special');
  R.specialNever = gift.drawDailyGift({ collection: specialColl, season: 'special', rand: seq([0.95, 0.1]) }).kind === 'empty';
  R.emptyOnMissingPool = gift.drawDailyGift({ collection: [{ speciesId: 'spring_竹子', count: 2 }], season, rand: seq([0.70, 0.1]) }).kind === 'empty';

  const bad = model.normalizeData({
    garden: { gift: { lastDate: '2026-13-99', lastKind: 'special', lastSpeciesId: 'not-a-plant', lastAt: -5 } },
  });
  R.schema = {
    version: bad.data.version,
    date: bad.data.garden.gift.lastDate,
    kind: bad.data.garden.gift.lastKind,
    species: bad.data.garden.gift.lastSpeciesId,
    at: bad.data.garden.gift.lastAt,
  };
  R.schemaOk = bad.data.version === 8 && R.schema.date === '' && R.schema.kind === 'none'
    && R.schema.species === '' && R.schema.at === 0;

  store.replace({}, 'qa-gift-reset');
  await sleep(300);
  store.commit('qa-gift-seed', (d) => {
    d.settings.app.guideSeen = true;
    d.garden.collection = [
      { speciesId: flower.id, count: 2, firstAt: 1, lastAt: 1, totalMin: 10 },
      { speciesId: tree.id, count: 1, firstAt: 1, lastAt: 1, totalMin: 10 },
    ];
    d.garden.decor = [];
    d.garden.slots = { flower: {}, tree: {} };
    d.garden.gift = { lastDate: '', lastKind: 'none', lastSpeciesId: '', lastAt: 0 };
  });
  await sleep(200);
  const host = document.getElementById('dialog-host');
  host.hidden = true;
  host.innerHTML = '';
  const today = time.dateKey();
  const countOf = (id) => {
    const hit = store.get().garden.collection.find(x => x.speciesId === id);
    return hit ? hit.count : 0;
  };
  const closeDlg = async () => {
    const b = host.querySelector('.daily-gift-dialog .btn-primary');
    if (b) b.click();
    await sleep(70);
  };

  // 70% 空：也应有小弹窗，但不加株数、不写植物 id
  const beforeF = countOf(flower.id);
  R.noneRes = gift.drawDailyGift({ collection: coll, season, rand: seq([0.05]) });
  const nres = window.__ff.dailyGift.show({ store, registry, qa: false, force: true, rand: seq([0.05]) });
  await sleep(80);
  R.nonePop = {
    kind: nres.kind,
    shown: nres.shown,
    dialog: !!host.querySelector('.daily-gift-dialog.is-none'),
    title: host.querySelector('.daily-gift-dialog h3')?.textContent || '',
    art: !!host.querySelector('.gift-art img'),
    hasLine: (host.querySelector('.gift-line')?.textContent || '').length > 0,
    primary: host.querySelector('.daily-gift-dialog .btn-primary')?.textContent || '',
    countUnchanged: countOf(flower.id) === beforeF,
    lastKind: store.get().garden.gift.lastKind,
    lastSpecies: store.get().garden.gift.lastSpeciesId,
    lastDate: store.get().garden.gift.lastDate,
  };
  R.noneOk = nres.shown && R.nonePop.dialog && R.nonePop.countUnchanged
    && R.nonePop.lastKind === 'none' && R.nonePop.lastSpecies === ''
    && R.nonePop.lastDate === today && R.nonePop.art === false;
  await closeDlg();

  // 20% 当季花草：仓库 +1、进入仓库、不自动装饰
  const beforeFlower = countOf(flower.id);
  const decoBefore = store.get().garden.decor.slice();
  const fres = window.__ff.dailyGift.show({ store, registry, qa: false, force: true, rand: seq([0.75, 0.1]) });
  await sleep(120);
  const fd = host.querySelector('.daily-gift-dialog');
  R.flowerPop = {
    shown: fres.shown,
    kind: fres.kind,
    plantId: fres.plantId,
    countAfter: fres.countAfter,
    countDelta: countOf(flower.id) - beforeFlower,
    storedCount: countOf(flower.id),
    lastKind: store.get().garden.gift.lastKind,
    lastSpecies: store.get().garden.gift.lastSpeciesId,
    lastDate: store.get().garden.gift.lastDate,
    lastAt: store.get().garden.gift.lastAt,
    title: fd?.querySelector('h3')?.textContent || '',
    img: fd?.querySelector('.gift-art img')?.getAttribute('src') || '',
    imgMatch: (fd?.querySelector('.gift-art img')?.getAttribute('src') || '') === flower.art,
    chips: [...(fd?.querySelectorAll('.gift-chips .tag') || [])].map(x => x.textContent),
    note: fd?.querySelector('.gift-note')?.textContent || '',
    goText: fd?.querySelector('.btn-ghost')?.textContent || '',
    decorUnchanged: JSON.stringify(store.get().garden.decor) === JSON.stringify(decoBefore),
    stillNoDecor: store.get().garden.decor.length === 0,
    primaryFocused: document.activeElement === fd?.querySelector('.btn-primary'),
  };
  R.flowerOk = R.flowerPop.shown && R.flowerPop.kind === 'flower'
    && R.flowerPop.plantId === flower.id && R.flowerPop.countDelta === 1
    && R.flowerPop.countAfter === R.flowerPop.storedCount
    && R.flowerPop.lastKind === 'flower' && R.flowerPop.lastSpecies === flower.id
    && R.flowerPop.lastDate === today && R.flowerPop.lastAt > 0
    && R.flowerPop.title.includes(flower.name) && R.flowerPop.imgMatch
    && R.flowerPop.note.includes('植物仓库') && R.flowerPop.goText.includes('花草园')
    && R.flowerPop.decorUnchanged && R.flowerPop.stillNoDecor;
  if (fd && fd.querySelector('.btn-ghost')) {
    fd.querySelector('.btn-ghost').click();
    await sleep(350);
  }
  R.goFlower = { active: registry.activeId, tab: store.get().settings.ui.gardenTab };

  // 10% 当季树木
  const beforeTree = countOf(tree.id);
  const tres = window.__ff.dailyGift.show({ store, registry, qa: false, force: true, rand: seq([0.95, 0.1]) });
  await sleep(120);
  const td = host.querySelector('.daily-gift-dialog');
  R.treePop = {
    shown: tres.shown,
    kind: tres.kind,
    plantId: tres.plantId,
    countDelta: countOf(tree.id) - beforeTree,
    lastKind: store.get().garden.gift.lastKind,
    lastSpecies: store.get().garden.gift.lastSpeciesId,
    title: td?.querySelector('h3')?.textContent || '',
    goText: td?.querySelector('.btn-ghost')?.textContent || '',
    note: td?.querySelector('.gift-note')?.textContent || '',
  };
  R.treeOk = R.treePop.shown && R.treePop.kind === 'tree'
    && R.treePop.plantId === tree.id && R.treePop.countDelta === 1
    && R.treePop.lastKind === 'tree' && R.treePop.lastSpecies === tree.id
    && R.treePop.title.includes(tree.name) && R.treePop.goText.includes('树木园');
  await closeDlg();

  // 每日一次：当天第二次不再弹、不再加株
  const countBeforeTwice = countOf(flower.id);
  const twice = window.__ff.dailyGift.show({ store, registry, qa: false, rand: seq([0.75, 0.1]) });
  await sleep(60);
  R.already = { shown: twice.shown, reason: twice.reason, countSame: countOf(flower.id) === countBeforeTwice, noDialog: !host.querySelector('.daily-gift-dialog') };
  R.alreadyOk = twice.shown === false && twice.reason === 'already' && R.already.countSame && R.already.noDialog;

  // 弹窗占用时不写当天记录
  host.hidden = false;
  host.innerHTML = '<div class="dialog other-dialog">测试占用</div>';
  store.commit('qa-gift-yesterday', (d) => { d.garden.gift.lastDate = '2026-11-14'; });
  const busy = window.__ff.dailyGift.show({ store, registry, qa: false, rand: seq([0.05]) });
  R.busy = { shown: busy.shown, reason: busy.reason, lastDate: store.get().garden.gift.lastDate };
  R.busyOk = busy.reason === 'dialog-busy' && R.busy.lastDate === '2026-11-14';
  host.hidden = true;
  host.innerHTML = '';

  // 跨天恢复：昨天记录 + 正常调用 → 弹一次；再次调用 → already
  const one = window.__ff.dailyGift.show({ store, registry, qa: false, rand: seq([0.05]) });
  await sleep(80);
  R.nextDay = { shown: one.shown, kind: one.kind, lastDate: store.get().garden.gift.lastDate, noGain: countOf(flower.id) === countBeforeTwice };
  R.nextDayOk = one.shown === true && one.kind === 'none' && R.nextDay.lastDate === today && R.nextDay.noGain;
  await closeDlg();
  const two = window.__ff.dailyGift.show({ store, registry, qa: false, rand: seq([0.05]) });
  R.nextDaySecond = { shown: two.shown, reason: two.reason };
  R.nextDayOk = R.nextDayOk && two.shown === false && two.reason === 'already';

  // 空池：抽到花草但无候选，降级 empty，不跨类型、不写株数
  store.commit('qa-gift-empty-pool', (d) => {
    d.garden.collection = [{ speciesId: 'spring_竹子', count: 5, firstAt: 1, lastAt: 1, totalMin: 10 }];
    d.garden.gift.lastDate = '';
  });
  const empty = window.__ff.dailyGift.show({ store, registry, qa: false, force: true, rand: seq([0.75, 0.1]) });
  await sleep(80);
  const ed = host.querySelector('.daily-gift-dialog');
  R.empty = {
    shown: empty.shown,
    kind: empty.kind,
    wanted: empty.wanted,
    dialog: !!host.querySelector('.daily-gift-dialog.is-empty'),
    title: ed?.querySelector('h3')?.textContent || '',
    art: !!ed?.querySelector('.gift-art img'),
    note: ed?.querySelector('.gift-note')?.textContent || '',
    lastKind: store.get().garden.gift.lastKind,
    lastSpecies: store.get().garden.gift.lastSpeciesId,
    bambooCount: countOf('spring_竹子'),
  };
  R.emptyOk = empty.shown && empty.kind === 'empty' && empty.wanted === 'none'
    && R.empty.dialog && R.empty.art === false && R.empty.lastKind === 'empty'
    && R.empty.lastSpecies === '' && R.empty.bambooCount === 5;
  // 截图尺寸只取当前真实弹窗的计算宽度
  R.style = { width: ed ? getComputedStyle(ed).width : '' };
  await closeDlg();

  R.ok = !!(R.poolsExist && R.boundsOk && R.poolOnlySeason && R.springExcluded && R.distOk
    && R.specialNever && R.emptyOnMissingPool && R.schemaOk
    && R.noneOk && R.flowerOk && R.treeOk && R.alreadyOk && R.busyOk && R.nextDayOk && R.emptyOk);
  return R;
})();

/* -52 专项：周报本期植物、收获流水迁移、图鉴首屏渲染优化 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail = '') => out.checks.push({ name, pass: !!pass, detail });

  try {
    const time = await import('app://local/core/time.js');
    const plants = await import('app://local/data/plants.js');
    const sel = await import('app://local/core/selectors.js');
    const model = await import('app://local/core/model.js');
    const weekly = await import('app://local/modules/weekly/index.js');

    store.replace({}, 'qa-r52-reset');
    await sleep(400);

    check('schema-v8', store.get().version === 8, String(store.get().version));
    check('harvests-empty', Array.isArray(store.get().garden.harvests) && store.get().garden.harvests.length === 0,
      String(store.get().garden.harvests && store.get().garden.harvests.length));

    const weekStart = sel.weekStartKey(0);
    const startAt = time.keyToTime(weekStart) + 9 * 3600000;
    const now = Date.now();
    const normal = plants.PLANTS.filter(p => !p.challengeOnly && !p.challengeMonth);
    const pA = normal[0];
    const pB = normal[1];
    const pC = normal[2];
    const collection = [
      { speciesId: pA.id, firstAt: startAt, lastAt: startAt + 3600000, totalMin: pA.growMin, count: 2, lastTaskTitle: '周报植物', lastTaskTag: '实验' },
      { speciesId: pB.id, firstAt: startAt - 3 * 86400000, lastAt: startAt + 7200000, totalMin: pB.growMin, count: 1, lastTaskTitle: '周报植物', lastTaskTag: '论文' },
      { speciesId: pC.id, firstAt: startAt - 20 * 86400000, lastAt: startAt - 9 * 86400000, totalMin: pC.growMin, count: 1, lastTaskTitle: '旧收获', lastTaskTag: '阅读' },
    ];
    const harvests = [
      { speciesId: pA.id, at: startAt + 1800000, minutes: pA.growMin, count: 1, taskTitle: '周报植物', taskTag: '实验', challenge: false, legacy: false },
      { speciesId: pA.id, at: startAt + 3600000, minutes: pA.growMin, count: 1, taskTitle: '周报植物', taskTag: '实验', challenge: false, legacy: false },
      { speciesId: pB.id, at: startAt + 7200000, minutes: pB.growMin, count: 1, taskTitle: '周报植物', taskTag: '论文', challenge: false, legacy: false },
      { speciesId: pC.id, at: startAt - 9 * 86400000, minutes: pC.growMin, count: 1, taskTitle: '旧收获', taskTag: '阅读', challenge: false, legacy: false },
    ];
    store.commit('qa-r52-seed', (d) => {
      d.tasks.push({ id: 'qaR52', title: '周报植物', tag: '实验', done: false, createdAt: now, doneAt: null, estPomodoros: 2, note: '' });
      d.sessions.push({
        id: 'qaR52S', start: startAt, end: startAt + 25 * 60000, min: 25, mode: 'pomodoro',
        kind: 'focus', taskId: 'qaR52', taskTitle: '周报植物', tag: '实验', completed: true,
      });
      d.garden.collection = collection;
      d.garden.harvests = harvests;
    });
    await sleep(300);

    const rep = sel.weekReport(store.get(), 0);
    check('week-plants-kinds', rep.plantKinds === 2, JSON.stringify(rep.plants.map(p => [p.name, p.count])));
    check('week-plants-count', rep.plantCount === 3, String(rep.plantCount));
    check('week-plants-exact', rep.plantExact === true, String(rep.plantExact));
    check('week-plants-new', rep.plants.some(p => p.speciesId === pA.id && p.isNew), JSON.stringify(rep.plants.map(p => [p.speciesId, p.isNew])));
    check('week-plants-outside', !rep.plants.some(p => p.speciesId === pC.id), pC.id);

    const text = weekly.reportText(rep, []);
    check('report-text-plants', text.includes('种下的植物') && text.includes(pA.name), text.split('\n').slice(-2).join(' / '));

    const range = sel.rangeReport(store.get(), weekStart, time.dateKey(), { kind: 'custom', label: '自定义范围' });
    check('range-report-plants', !!range && range.plantCount === 3 && range.plantKinds === 2,
      range ? range.plantCount + '/' + range.plantKinds : 'null');

    registry.activate('weekly');
    await sleep(900);
    const cards = document.querySelectorAll('.weekly-page [data-ref="plants"] .wk-plant-item');
    const totalText = (document.querySelector('.weekly-page [data-ref="plantTotal"]') || {}).textContent || '';
    const plantImg = cards[0] ? cards[0].querySelector('img') : null;
    check('weekly-plants-dom', cards.length === 2, String(cards.length));
    check('weekly-plants-head', totalText.includes('共 3 株') && totalText.includes('2 种'), totalText);
    check('weekly-plants-img', !!plantImg && /\.webp(\?|$)/.test(plantImg.getAttribute('src') || '') && plantImg.getAttribute('loading') === 'lazy',
      plantImg ? plantImg.getAttribute('src') : 'none');

    const firstPlant = rep.plants[0] || null;
    const artUrl = firstPlant ? firstPlant.art : '';
    const artImg = await new Promise((resolve) => {
      if (!artUrl) { resolve(null); return; }
      const img = new Image();
      const done = (v) => resolve(v);
      img.onload = () => done(img);
      img.onerror = () => done(null);
      img.src = artUrl;
      setTimeout(() => done(null), 1500);
    });
    const artMap = new Map();
    if (artImg) artMap.set(artUrl, artImg);
    const canvas = weekly.drawShareCard(rep, {
      summary: '测试', diary: [], sections: { summary: false, diary: false }, plantImages: artMap,
    });
    check('weekly-share-plant-art', !!artImg && artImg.naturalWidth > 0, artImg ? artImg.naturalWidth + 'x' + artImg.naturalHeight : 'none');
    check('weekly-share-draw', canvas.width === 1920 && canvas.height === 1080, canvas.width + 'x' + canvas.height);

    // 旧存档迁移：没有 harvests 时按 collection.lastAt 回填，并标 legacy，不冒充精确次数
    const legacyGarden = {
      collection: collection.slice(0, 2),
      current: null,
      daily: null,
      layout: {},
      decor: [],
      slots: { flower: {}, tree: {} },
      restUntil: 0,
      restSpeciesId: '',
      challenges: { completed: {} },
      gift: { lastDate: '', lastKind: 'none', lastSpeciesId: '', lastAt: 0 },
    };
    const mig = model.normalizeData({ ...store.get(), garden: legacyGarden });
    check('migration-version', mig.data.version === 8, String(mig.data.version));
    check('migration-harvests', mig.data.garden.harvests.length === 2 && mig.data.garden.harvests.every(h => h.legacy === true),
      JSON.stringify(mig.data.garden.harvests.map(h => [h.speciesId, h.legacy])));

    registry.activate('catalog');
    await sleep(900);
    const catCards = document.querySelectorAll('.catalog-page .cat-card, .cat-grid .cat-card');
    const firstCat = catCards[0] || null;
    const cv = firstCat ? getComputedStyle(firstCat).contentVisibility : '';
    const catImg = firstCat ? firstCat.querySelector('img') : null;
    check('catalog-card-count', catCards.length === plants.PLANTS.length, catCards.length + '/' + plants.PLANTS.length);
    check('catalog-cv-auto', cv === 'auto', cv);
    check('catalog-img-async', !!catImg && catImg.getAttribute('decoding') === 'async',
      catImg ? catImg.getAttribute('decoding') : 'none');

    const ids = registry.list().map(d => d.id);
    check('registry-core', ids.includes('weekly') && ids.includes('catalog') && ids.includes('pomodoro'), ids.join(','));

    out.ok = out.checks.every(c => c.pass) && out.errors.length === 0;
  } catch (e) {
    out.errors.push(e && e.stack ? e.stack : String(e));
    out.ok = false;
  }
  return out;
})();

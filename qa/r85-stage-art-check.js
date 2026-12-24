/* R85 阶段立绘回归：逐段取图、段数自适应进度条、枯萎失败态、图鉴 186 株与仙子分组、全量贴图可加载 */
(async () => {
  const ff = window.__ff;
  const P = await import('app://local/data/plants.js');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 12000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(100);
    }
    return null;
  };
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  const setGarden = async (patch, tag) => {
    const base = ff.store.get();
    ff.store.replace({ ...base, garden: { ...(base.garden || {}), ...patch } }, 'qa-' + tag);
    await sleep(600);
  };

  try {
    const rose = P.PLANTS.find((p) => p.name === '玫瑰');
    const bamboo = P.PLANTS.find((p) => p.stages && p.stages.length === 7);
    check('sample-rose-4', !!rose && rose.stages.length === 4 && !!rose.withered, rose && rose.stages.length);

    // 1) 逐段取图
    const seq = [];
    for (let i = 0; i < rose.stages.length; i++) {
      const minutes = Math.min(rose.growMin - 1, Math.floor((rose.growMin * (i + 0.5)) / rose.stages.length));
      await setGarden({
        restUntil: 0,
        restSpeciesId: '',
        current: {
          speciesId: rose.id, plantedAt: Date.now() - 3600 * 1000, minutes,
          growMin: rose.growMin, deadlineAt: Date.now() + 86400000 * 2,
          taskTitle: '', taskTag: '', sessions: 0, lastAt: Date.now(),
        },
      }, 'stage-' + i);
      ff.registry.activate('forest');
      const img = await waitFor(() => document.querySelector('.seed-hero.is-growing .hero-img'), 8000);
      const track = document.querySelector('.stage-track');
      const dots = track ? [...track.children] : [];
      const want = P.stageArtOf(rose, i);
      seq.push({
        i,
        src: img ? img.getAttribute('src') : null,
        want,
        dots: dots.length,
        activeIdx: dots.findIndex((d) => d.classList.contains('is-current')),
        label: (document.querySelector('.stage-head-name') || {}).textContent || '',
      });
      check('stage-src-' + i, img && img.getAttribute('src') === want, img && img.getAttribute('src'));
      check('stage-dots-' + i, dots.length === rose.stages.length, dots.length + '/' + rose.stages.length);
      check('stage-active-' + i, dots.findIndex((d) => d.classList.contains('is-current')) === i, 'active=' + dots.findIndex((d) => d.classList.contains('is-current')));
    }

    // 2) 7 段植物进度条节点数自适应
    if (bamboo) {
      await setGarden({
        restUntil: 0, restSpeciesId: '',
        current: {
          speciesId: bamboo.id, plantedAt: Date.now() - 3600 * 1000, minutes: 5,
          growMin: bamboo.growMin, deadlineAt: Date.now() + 86400000 * 3,
          taskTitle: '', taskTag: '', sessions: 0, lastAt: Date.now(),
        },
      }, 'stage-7');
      ff.registry.activate('forest');
      await sleep(700);
      const dots6 = document.querySelectorAll('.stage-track > *').length;
      const dotsOk = dots6 === bamboo.stages.length && bamboo.stages.length === 7;
      check('stage-dots-7', dotsOk, dots6 + '/' + bamboo.stages.length + ' ' + bamboo.name);
    } else {
      check('stage-dots-7', false, '没有 7 段样例');
    }

    // 3) 枯萎失败态
    await setGarden({
      current: null,
      restSpeciesId: rose.id,
      restUntil: Date.now() + 86400000,
      daily: { date: new Date().toISOString().slice(0, 10), speciesId: rose.id, harvested: false },
    }, 'rest');
    ff.registry.activate('forest');
    const restImg = await waitFor(() => document.querySelector('.seed-hero.is-rest .hero-img'), 8000);
    check('rest-withered-src', restImg && restImg.getAttribute('src') === rose.withered, restImg && restImg.getAttribute('src'));
    check('rest-withered-class', restImg && restImg.classList.contains('is-withered'), restImg && restImg.className);

    // 4) 图鉴全量
    await setGarden({ current: null, restUntil: 0, restSpeciesId: '' }, 'catalog');
    ff.registry.activate('catalog');
    await waitFor(() => document.querySelector('.catalog-page .cat-card'), 12000);
    await sleep(900);
    const allTab = document.querySelector('.cat-tab[data-season="all"]');
    if (allTab) { allTab.click(); await sleep(700); }
    const cards = document.querySelectorAll('.cat-card');
    check('catalog-cards-186', cards.length === P.PLANTS.length, cards.length + '/' + P.PLANTS.length);
    const tabs = [...document.querySelectorAll('.cat-tab')].map((t) => t.dataset.season);
    // 仙子 9 株已并入「特殊」，页签应为 全部 + 五个季节，不再有独立 fairy 页签
    check('catalog-tabs-6', tabs.length === P.SEASONS.length + 1 && tabs.includes('all') && tabs.includes('special') && !tabs.includes('fairy'), tabs.join(','));
    const specialTab = document.querySelector('.cat-tab[data-season="special"]');
    if (specialTab) {
      specialTab.click();
      await sleep(700);
      const spCards = document.querySelectorAll('.cat-card');
      const spCount = P.PLANTS.filter((p) => P.SPECIAL_SEASONS.indexOf(p.season) >= 0).length;
      check('catalog-special-cards', spCards.length === spCount, spCards.length + '/' + spCount);
    } else {
      check('catalog-special-cards', false, 'no special tab');
    }

    // 5) 全量贴图可加载（并发 16）
    const urls = [];
    for (const p of P.PLANTS) {
      for (const s of p.stages) urls.push(s);
      if (p.withered) urls.push(p.withered);
    }
    const bad = [];
    let idx = 0;
    const worker = async () => {
      while (idx < urls.length) {
        const u = urls[idx++];
        const okImg = await new Promise((res) => {
          const im = new Image();
          im.onload = () => res(im.naturalWidth > 0);
          im.onerror = () => res(false);
          im.src = u;
        });
        if (!okImg) bad.push(u);
      }
    };
    await Promise.all(Array.from({ length: 16 }, worker));
    check('assets-all-load', bad.length === 0, bad.length + ' 失败 / ' + urls.length + ' 张' + (bad.length ? ' 例:' + bad.slice(0, 3).join(',') : ''));

    out.counts = {
      plants: P.PLANTS.length,
      imgs: urls.length,
      stages: [...new Set(P.PLANTS.map((p) => p.stages.length))].sort(),
    };
    out.seq = seq;
    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()


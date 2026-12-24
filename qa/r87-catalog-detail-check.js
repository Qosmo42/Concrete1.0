/* R87 图鉴标签 / 英文名 / 生长阶段 & 花园立绘放大回归 */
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

  try {
    const base = ff.store.get();
    const now = Date.now();
    const got = ['spring_玫瑰', 'special_五月蛋糕树', 'fairy_蓝花楹精灵'].map((id) => ({
      speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 300, count: 1,
    }));
    ff.store.replace({ ...base, garden: { ...(base.garden || {}), collection: got } }, 'qa-r87');
    await sleep(500);

    ff.registry.activate('catalog');
    await waitFor(() => document.querySelector('.cat-card'), 12000);
    await sleep(900);
    const allTab = document.querySelector('.cat-tab[data-season="all"]');
    if (allTab) { allTab.click(); await sleep(700); }

    const openPlant = async (id) => {
      const card = document.querySelector('.cat-card[data-plant="' + id + '"]');
      if (!card) return false;
      card.click();
      await sleep(500);
      return !!document.querySelector('.cat-detail');
    };
    const closeDetail = async () => {
      const btn = document.querySelector('.cat-detail .detail-close');
      if (btn) btn.click();
      await sleep(350);
    };

    // 1) 已解锁 4 阶段：英文名 + 四张阶段图
    if (await openPlant('spring_玫瑰')) {
      const en = document.querySelector('.cat-detail .detail-en');
      check('detail-en-4', !!en && en.textContent === 'Rose', en ? en.textContent : 'none');
      const cells = document.querySelectorAll('.cat-detail .stage-cell');
      check('detail-stages-4', cells.length === 4, String(cells.length));
      const labels = [...document.querySelectorAll('.cat-detail .stage-cell-label')].map((n) => n.textContent);
      check('detail-stage-labels', labels.join('|') === '1 · 种子|2 · 发芽|3 · 展叶|4 · 开花', labels.join('|'));
      const tagSeason = document.querySelector('.cat-detail .tag-season');
      check('detail-season-tag-spring', tagSeason && tagSeason.textContent === '春日', tagSeason ? tagSeason.textContent : 'none');
      await closeDetail();
    } else {
      check('detail-en-4', false, 'card not found');
    }

    // 2) 7 阶段特殊植物
    if (await openPlant('special_五月蛋糕树')) {
      const cells = document.querySelectorAll('.cat-detail .stage-cell');
      check('detail-stages-7', cells.length === 7, String(cells.length));
      const en = document.querySelector('.cat-detail .detail-en');
      check('detail-en-bamboo', !!en && en.textContent === 'Month 5 Cake Tree', en ? en.textContent : 'none');
      const tagSeason = document.querySelector('.cat-detail .tag-season');
      check('detail-season-tag-special', tagSeason && tagSeason.textContent === '特殊', tagSeason ? tagSeason.textContent : 'none');
      await closeDetail();
    } else {
      check('detail-stages-7', false, 'card not found');
    }

    // 3) 仙子已并入特殊：标签统一显示「特殊」
    if (await openPlant('fairy_蓝花楹精灵')) {
      const tagSeason = document.querySelector('.cat-detail .tag-season');
      check('detail-season-tag-fairy', tagSeason && tagSeason.textContent === '特殊', tagSeason ? tagSeason.textContent : 'none');
      const cells = document.querySelectorAll('.cat-detail .stage-cell');
      check('detail-stages-fairy', cells.length > 0, String(cells.length));
      await closeDetail();
    } else {
      check('detail-season-tag-fairy', false, 'card not found');
    }

    // 4) 未解锁：不露阶段、英文名照常显示
    if (await openPlant('spring_康乃馨')) {
      const locked = document.querySelector('.cat-detail .detail-stages.is-locked');
      const cells = document.querySelectorAll('.cat-detail .stage-cell');
      const en = document.querySelector('.cat-detail .detail-en');
      check('detail-stages-locked', !!locked && cells.length === 0, 'locked=' + !!locked + ' cells=' + cells.length);
      check('detail-en-locked-visible', !!en && en.textContent === 'Carnation', en ? en.textContent : 'none');
      await closeDetail();
    } else {
      check('detail-stages-locked', false, 'card not found');
    }

    // 5) 原先「无档位发放」的 4 株特殊植物现在都补了真实档位，卡片必须是挑战态
    const chipOf = (id) => {
      const card = document.querySelector('.cat-card[data-plant="' + id + '"]');
      if (!card) return null;
      return {
        badge: card.querySelector('.cat-badge.is-challenge') ? '挑战' : '',
        fairyBadge: card.querySelector('.cat-badge.is-fairy') ? '仙子' : '',
        sub: card.querySelector('.cat-sub') ? card.querySelector('.cat-sub').textContent : '',
      };
    };
    const purple = chipOf('special_紫橡树');
    check('card-purple-oak', !!purple && purple.badge === '挑战' && purple.sub.indexOf('720 分钟') > 0,
      purple ? purple.badge + '|' + purple.sub : 'card not found');
    const frost = chipOf('special_霜愿树');
    check('card-frost-wish', !!frost && frost.badge === '挑战' && frost.sub.indexOf('720 分钟') > 0,
      frost ? frost.badge + '|' + frost.sub : 'card not found');
    if (frost && await openPlant('special_霜愿树')) {
      const meta = document.querySelector('.cat-detail .detail-meta');
      const text = meta ? meta.textContent : '';
      check('detail-frost-source', text.indexOf('圣诞节') >= 0 && text.indexOf('挑战奖励') === 0, text);
      const typeTag = document.querySelector('.cat-detail .tag-type');
      check('detail-frost-type', typeTag && typeTag.textContent === '挑战奖励', typeTag ? typeTag.textContent : 'none');
      await closeDetail();
    } else {
      check('detail-frost-source', false, 'detail not opened');
    }
    const ginger = chipOf('special_姜饼乐园');
    check('card-gingerbread', !!ginger && ginger.badge === '挑战',
      ginger ? ginger.badge + '|' + ginger.sub : 'card not found');
    const toy = chipOf('special_木制玩具国');
    check('card-toy-land', !!toy && toy.badge === '挑战',
      toy ? toy.badge + '|' + toy.sub : 'card not found');
    const tianzhu = chipOf('fairy_天竺葵精灵');
    check('card-fairy-badge', !!tianzhu && tianzhu.badge === '挑战' && !tianzhu.fairyBadge,
      tianzhu ? tianzhu.badge + '|' + tianzhu.sub : 'card not found');
    const tnt = chipOf('fairy_TinyTAN-RM·铁线莲');
    check('card-fairy-seed-badge', !!tnt && tnt.fairyBadge === '仙子' && !tnt.badge,
      tnt ? tnt.fairyBadge + '|' + tnt.sub : 'card not found');
    if (purple) {
      const card = document.querySelector('.cat-card[data-plant="special_紫橡树"]');
      check('card-special-sub', card.querySelector('.cat-sub').textContent.indexOf('限时') === -1, card.querySelector('.cat-sub').textContent);
    } else {
      check('card-special-sub', false, 'card not found');
    }

    // 6) 特殊 tab：仙子并入后共 65 格，且不再有独立的仙子 tab
    const specialTab = document.querySelector('.cat-tab[data-season="special"]');
    if (specialTab) {
      specialTab.click();
      await sleep(700);
      const cards = document.querySelectorAll('.cat-card');
      check('fairy-tab-9', cards.length === P.PLANTS.filter((p) => p.season === 'special').length
        && !document.querySelector('.cat-tab[data-season="fairy"]'), String(cards.length));
    } else {
      check('fairy-tab-9', false, 'no tab');
    }

    // 7) 花园立绘放大：花草 86px / 树木 130px
    const base2 = ff.store.get();
    const setGardenCase = async (tab, key, speciesId) => {
      const s = ff.store.get();
      ff.store.replace({
        ...s,
        settings: { ...(s.settings || {}), ui: { ...((s.settings || {}).ui || {}), gardenTab: tab } },
        garden: {
          ...(s.garden || {}),
          decor: [key],
          layout: { [key]: { x: 1, y: 2, type: tab } },
          slots: {},
          collection: [{ speciesId, firstAt: now, lastAt: now, totalMin: 300, count: 1 }],
        },
      }, 'qa-r87-' + tab);
      await sleep(700);
    };
    ff.registry.activate('forest');
    await sleep(600);
    await setGardenCase('flower', 'spring_玫瑰#0', 'spring_玫瑰');
    let w1 = '';
    const fNode = document.querySelector('.garden-plant.is-flower');
    if (fNode) w1 = fNode.style.getPropertyValue('--w').trim();
    check('garden-flower-w', w1 === '86.0px', w1 || 'none');
    await setGardenCase('tree', 'summer_橡树#0', 'summer_橡树');
    let w2 = '';
    const tNode = document.querySelector('.garden-plant.is-tree');
    if (tNode) w2 = tNode.style.getPropertyValue('--w').trim();
    check('garden-tree-w', w2 === '130.0px', w2 || 'none');
    out.widths = { flower: w1, tree: w2 };
    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()

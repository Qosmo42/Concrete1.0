/* R89 表格改版回归：种植时间/仙子归类、挑战档位、图鉴时间与标签、四色橡树、1% 特殊池 */
(async () => {
  const ff = window.__ff;
  const P = await import('app://local/data/plants.js');
  const C = await import('app://local/data/challenges.js');
  const K = await import('app://local/core/challenge-core.js');
  const G = await import('app://local/core/daily-gift.js');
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
    // ---------- A. 数据层 ----------
    const times = {
      'winter_灌木丛': [1, 120], 'winter_猫尾柳': [2, 210], 'winter_雪松': [3, 360],
      'winter_花树': [2, 300], 'winter_树屋': [3, 410], 'winter_柠檬树': [2, 300], 'winter_三胞胎': [3, 360],
      'special_中华竹': [4, 660], 'special_仙树': [5, 1080], 'special_紫橡树': [4, 720],
      'special_巧克力雪境': [4, 720], 'special_木制玩具国': [4, 720], 'special_姜饼乐园': [4, 720],
      'special_冬日香料': [4, 720], 'special_霜愿树': [4, 720],
    };
    const badTimes = [];
    for (const [id, [days, min]] of Object.entries(times)) {
      const p = P.plantById(id);
      if (!p) { badTimes.push(id + ' 缺失'); continue; }
      if (p.days !== days || p.growMin !== min) badTimes.push(id + '=' + p.days + 'd/' + p.growMin + 'min');
    }
    check('plant-times-15', badTimes.length === 0, badTimes.join(',') || 'ok');

    const fairies = P.PLANTS.filter((p) => p.id.indexOf('fairy_') === 0);
    check('fairy-9-special-tree-990', fairies.length === 9
      && fairies.every((p) => p.season === 'special' && p.type === 'tree' && p.growMin === 990 && p.days === 5),
      fairies.map((p) => p.name + '=' + p.season + '/' + p.type + '/' + p.growMin).join(','));

    check('seasons-no-fairy', !P.SEASONS.some((s) => s.id === 'fairy'), P.SEASONS.map((s) => s.id).join(','));
    check('special-total-65', P.PLANTS.filter((p) => p.season === 'special').length === 65,
      String(P.PLANTS.filter((p) => p.season === 'special').length));

    const fourOaks = C.CHALLENGE_BY_ID.get('four-oaks');
    check('four-oaks-def', !!fourOaks && fourOaks.period === 'once'
      && fourOaks.metric.kind === 'catalog-subset' && fourOaks.metric.speciesIds.length === 4
      && fourOaks.tiers[0].threshold === 4 && fourOaks.tiers[0].reward.speciesId === 'special_紫橡树',
      fourOaks ? fourOaks.period + '/' + fourOaks.metric.speciesIds.join('|') : 'missing');

    const catalogDef = C.CHALLENGE_BY_ID.get('catalog');
    check('catalog-3-tiers-50-100-150', catalogDef.tiers.length === 3
      && catalogDef.tiers.map((t) => t.threshold).join(',') === '50,100,150'
      && !catalogDef.tiers.some((t) => t.reward.speciesId === 'special_紫橡树'),
      catalogDef.tiers.map((t) => t.threshold + ':' + t.reward.speciesId).join(' | '));

    const xmas = C.CHALLENGE_BY_ID.get('christmas');
    check('christmas-12-20-30', xmas.tiers.map((t) => t.threshold / 60).join(',') === '12,20,30'
      && xmas.tiers.map((t) => t.reward.speciesId).join(',') === 'special_冬日香料,special_巧克力雪境,special_霜愿树',
      xmas.tiers.map((t) => t.threshold / 60 + 'h:' + t.reward.speciesId).join(' | '));

    const mid = C.CHALLENGE_BY_ID.get('mid-autumn');
    check('mid-autumn-15-30', mid.tiers.map((t) => t.threshold / 60).join(',') === '15,30'
      && mid.tiers[1].reward.speciesId === 'special_云月树',
      mid.tiers.map((t) => t.threshold / 60 + 'h:' + t.reward.speciesId).join(' | '));

    const money = C.CHALLENGE_BY_ID.get('money');
    check('money-2nd-bamboo', money.tiers[1].reward.speciesId === 'special_中华竹', money.tiers[1].reward.speciesId);
    const owl = C.CHALLENGE_BY_ID.get('night-owl');
    check('nightowl-1st-water-spirit', owl.tiers[0].reward.speciesId === 'special_水精灵', owl.tiers[0].reward.speciesId);
    const lucky = C.CHALLENGE_BY_ID.get('monthly-lucky');
    check('monthly-2nd-gingerbread', lucky.tiers[1].reward.speciesId === 'special_姜饼乐园', lucky.tiers[1].reward.speciesId);

    const rankA = C.CHALLENGE_BY_ID.get('rank').seasons.find((s) => s.id === 'A');
    const aVI = rankA.tiers.find((t) => t.id === 'VI');
    check('rank-A-VI-jacaranda', aVI && aVI.reward.type === 'plant'
      && aVI.reward.speciesId === 'fairy_蓝花楹精灵', JSON.stringify(aVI && aVI.reward));
    const rankB = C.CHALLENGE_BY_ID.get('rank').seasons.find((s) => s.id === 'B');
    const bV = rankB.tiers.find((t) => t.id === 'V');
    check('rank-B-V-geranium', bV && bV.reward.speciesId === 'fairy_天竺葵精灵', JSON.stringify(bV && bV.reward));
    const rankD = C.CHALLENGE_BY_ID.get('rank').seasons.find((s) => s.id === 'D');
    const dVI = rankD.tiers.find((t) => t.id === 'VI');
    check('rank-D-VI-toyland', dVI && dVI.reward.speciesId === 'special_木制玩具国', JSON.stringify(dVI && dVI.reward));

    // 每日 1% 特殊池：只出 7 株 TinyTAN，挑战奖励绝不出现
    const seen = new Set();
    for (let i = 0; i < 400; i += 1) {
      const seq = [0.995, (i % 97) / 97];
      let k = 0;
      const p = P.drawSeed('spring', () => seq[Math.min(k++, seq.length - 1)]);
      if (p) seen.add(p.id);
    }
    const seenNames = [...seen].map((id) => (P.plantById(id) || {}).name);
    check('seed-special-pool-7-only', seen.size === 7 && [...seen].every((id) => id.indexOf('fairy_TinyTAN-') === 0),
      seen.size + ':' + seenNames.join(','));

    const allSpecialIds = P.PLANTS.filter((p) => p.season === 'special').map((p) => p.id);
    const giftPools = G.giftPools(allSpecialIds.map((id) => ({ speciesId: id, count: 1 })), 'winter');
    check('daily-gift-no-special', giftPools.flower.length + giftPools.tree.length === 0,
      giftPools.flower.length + '/' + giftPools.tree.length);

    // 四色橡树进度：3/4 不可领，4/4 可领
    const mk = (ids) => ({ garden: { collection: ids.map((id) => ({ speciesId: id, count: 1, totalMin: 1, firstAt: 1, lastAt: 1 })) } });
    const three = K.evaluateChallenge('four-oaks', mk(['spring_粉橡树', 'summer_橡树', 'autumn_黄橡树']));
    check('four-oaks-3of4', three && three.value === 3 && !three.tiers[0].claimable,
      three ? three.value + '/claimable=' + three.tiers[0].claimable : 'null');
    const four = K.evaluateChallenge('four-oaks', mk(['spring_粉橡树', 'summer_橡树', 'autumn_黄橡树', 'winter_蓝橡树']));
    check('four-oaks-4of4-claimable', four && four.value === 4 && four.tiers[0].claimable,
      four ? four.value + '/claimable=' + four.tiers[0].claimable : 'null');

    // ---------- B. 图鉴 UI ----------
    const base = ff.store.get();
    const now = Date.now();
    const got = [
      'spring_玫瑰', 'special_紫橡树', 'fairy_蓝花楹精灵', 'fairy_天竺葵精灵',
      'fairy_TinyTAN-RM·铁线莲', 'special_星珊瑚', 'special_霜愿树',
    ].map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 300, count: 1 }));
    ff.store.replace({ ...base, garden: { ...(base.garden || {}), collection: got } }, 'qa-r89');
    await sleep(500);

    ff.registry.activate('catalog');
    await waitFor(() => document.querySelector('.cat-card'), 12000);
    await sleep(900);
    const tabs = [...document.querySelectorAll('.cat-tab')].map((n) => n.dataset.season + ':' + n.textContent.trim());
    check('catalog-tabs-6', tabs.length === 6 && !tabs.some((t) => t.indexOf('fairy') === 0), tabs.join(','));

    const cardInfo = (id) => {
      const card = document.querySelector('.cat-card[data-plant="' + id + '"]');
      if (!card) return null;
      return {
        challenge: card.querySelector('.cat-badge.is-challenge') ? '挑战' : '',
        fairy: card.querySelector('.cat-badge.is-fairy') ? '仙子' : '',
        catalog: card.querySelector('.cat-badge.is-catalog') ? '图鉴' : '',
        sub: card.querySelector('.cat-sub') ? card.querySelector('.cat-sub').textContent : '',
      };
    };
    const purple = cardInfo('special_紫橡树');
    check('card-purple-oak-challenge-time', !!purple && purple.challenge === '挑战'
      && purple.sub.indexOf('720 分钟') > 0 && purple.sub.indexOf('4 天') >= 0,
      purple ? purple.challenge + '|' + purple.sub : 'card not found');

    const jac = cardInfo('fairy_蓝花楹精灵');
    check('card-jacaranda-challenge-time', !!jac && jac.challenge === '挑战' && !jac.fairy
      && jac.sub.indexOf('990 分钟') > 0, jac ? jac.challenge + '|' + jac.fairy + '|' + jac.sub : 'card not found');

    const tnt = cardInfo('fairy_TinyTAN-RM·铁线莲');
    check('card-tinytan-fairy-time', !!tnt && tnt.fairy === '仙子' && tnt.challenge === ''
      && tnt.sub.indexOf('990 分钟') > 0,
      tnt ? tnt.fairy + '|' + tnt.sub : 'card not found');

    const star = cardInfo('special_星珊瑚');
    check('card-rank-reward-time', !!star && star.challenge === '挑战'
      && star.sub.indexOf('375 分钟') > 0,
      star ? star.challenge + '|' + star.sub : 'card not found');

    // 所有特殊植物都必须有标签：挑战 或 仙子，不允许空白卡
    const allSpecial = P.PLANTS.filter((p) => p.season === 'special');
    const noTag = allSpecial.filter((p) => !p.challenge && !(p.id.indexOf('fairy_') === 0)).map((p) => p.name);
    check('special-all-tagged', noTag.length === 0, noTag.join(',') || allSpecial.length + ' 株全部有标签');

    const openPlant = async (id) => {
      const card = document.querySelector('.cat-card[data-plant="' + id + '"]');
      if (!card) return false;
      card.click();
      await sleep(450);
      return !!document.querySelector('.cat-detail');
    };
    const closeDetail = async () => {
      const btn = document.querySelector('.cat-detail .detail-close');
      if (btn) btn.click();
      await sleep(300);
    };

    if (await openPlant('special_紫橡树')) {
      const meta = document.querySelector('.cat-detail .detail-meta');
      const grow = document.querySelector('.cat-detail .detail-grow');
      const type = document.querySelector('.cat-detail .tag-type');
      check('detail-purple-oak', !!meta && meta.textContent.indexOf('收集四色橡树') >= 0
        && !!grow && grow.textContent.indexOf('720 分钟') > 0 && grow.textContent.indexOf('4 天') > 0
        && type && type.textContent === '挑战奖励',
        (meta ? meta.textContent : '-') + ' || ' + (grow ? grow.textContent : '-'));
      await closeDetail();
    } else {
      check('detail-purple-oak', false, 'card not found');
    }

    if (await openPlant('fairy_天竺葵精灵')) {
      const type = document.querySelector('.cat-detail .tag-type');
      const tag = document.querySelector('.cat-detail .tag-season');
      const grow = document.querySelector('.cat-detail .detail-grow');
      check('detail-geranium', type && type.textContent === '挑战奖励' && tag && tag.textContent === '特殊'
        && grow && grow.textContent.indexOf('990 分钟') > 0,
        (type ? type.textContent : '-') + '|' + (tag ? tag.textContent : '-') + '|' + (grow ? grow.textContent : '-'));
      await closeDetail();
    } else {
      check('detail-geranium', false, 'card not found');
    }

    // ---------- C. 挑战中心 ----------
    ff.registry.activate('forest');
    await sleep(700);
    const qaHost = document.getElementById('dialog-host');
    if (qaHost && !qaHost.hidden) { qaHost.hidden = true; qaHost.innerHTML = ''; }
    const btn = document.querySelector('[data-ref="challengeBtn"]');
    if (btn) { btn.click(); await sleep(900); }
    const dlg = document.querySelector('.challenge-center-dialog');
    if (dlg) {
      const cards = [...dlg.querySelectorAll('.challenge-center-card')];
      const oak = cards.find((c) => (c.textContent || '').indexOf('收集四色橡树') >= 0);
      check('center-four-oaks-card', !!oak, oak ? 'found' : 'missing');
      if (oak) {
        const ct = oak.textContent || '';
        check('center-four-oaks-period', ct.indexOf('不限时') >= 0, ct.slice(0, 140));
        check('center-four-oaks-progress', ct.indexOf('/ 4 种') >= 0, ct.slice(0, 200));
        check('center-four-oaks-reward', ct.indexOf('紫橡树') >= 0, ct.slice(0, 220));
      } else {
        check('center-four-oaks-period', false, 'card not found');
      }
      const closeBtn = dlg.querySelector('.dialog-close, [data-ref="close"], .icon-btn');
      if (closeBtn) { closeBtn.click(); await sleep(300); }
    } else {
      check('center-four-oaks-card', false, 'center not opened');
    }

    // ---------- D. 花园立绘尺寸未回退 ----------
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
      }, 'qa-r89-' + tab);
      await sleep(700);
    };
    ff.registry.activate('forest');
    await sleep(500);
    await setGardenCase('flower', 'spring_玫瑰#0', 'spring_玫瑰');
    const fNode = document.querySelector('.garden-plant.is-flower');
    const w1 = fNode ? fNode.style.getPropertyValue('--w').trim() : '';
    check('garden-flower-w', w1 === '86.0px', w1 || 'none');
    await setGardenCase('tree', 'summer_橡树#0', 'summer_橡树');
    const tNode = document.querySelector('.garden-plant.is-tree');
    const w2 = tNode ? tNode.style.getPropertyValue('--w').trim() : '';
    check('garden-tree-w', w2 === '130.0px', w2 || 'none');

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()

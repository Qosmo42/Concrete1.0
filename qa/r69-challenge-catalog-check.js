/* -69 专项：挑战中心说明文案、图鉴挑战奖励标签全覆盖。 */
(async () => {
  const { registry } = window.__ff;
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
    // 期望值从数据层算，不再写死：挑战卡片数 = 挑战定义数，
    // 图鉴挑战奖励数 = 所有档位里发过的不同植物数（含段位赛季四档）
    let expectedCards = 12;
    let expectedRewards = 53;
    try {
      const C = await import(new URL('data/challenges.js', location.href).href);
      const ids = new Set();
      const walk = (node) => {
        for (const t of (node.tiers || [])) {
          if (t.reward && t.reward.type === 'plant' && t.reward.speciesId) ids.add(t.reward.speciesId);
        }
        for (const s of (node.seasons || [])) walk(s);
      };
      C.CHALLENGE_DEFINITIONS.forEach(walk);
      expectedCards = C.CHALLENGE_DEFINITIONS.filter((d) => d.period !== 'season').length;
      expectedRewards = ids.size;
    } catch (e) {
      out.errors.push({ name: 'data-import', detail: String(e && e.message || e) });
    }
    check('expected-from-data', expectedCards > 0 && expectedRewards > 0, { expectedCards, expectedRewards });

    // 挑战中心：卡面说明 + 详情「挑战内容」
    registry.activate('forest');
    await waitFor(() => document.querySelector('[data-ref="challengeBtn"]'), 12000);
    await sleep(700);
    document.querySelector('[data-ref="challengeBtn"]').click();
    await sleep(800);
    const cards = [...document.querySelectorAll('.challenge-center-card')];
    check('challenge-card-count', cards.length === expectedCards, { got: cards.length, want: expectedCards });
    const rankDesc = document.querySelector('.challenge-rank-desc');
    check('challenge-rank-desc', !!rankDesc && (rankDesc.textContent || '').includes('赛季累计专注'), rankDesc && rankDesc.textContent);
    const descs = cards.map(c => c.querySelector('.challenge-center-desc')?.textContent || '');
    check('challenge-card-desc-all', descs.length === expectedCards && descs.every(t => t.trim().length >= 8), descs);
    const body = document.querySelector('.challenge-center-body');
    const rankCard = document.querySelector('.challenge-center-card');
    if (body && rankCard) body.scrollTop = Math.max(0, rankCard.offsetTop - 70);
    await sleep(280);
    const open = document.querySelector('[data-challenge-open]');
    check('challenge-open-detail', !!open, '');
    if (open) open.click();
    await sleep(700);
    const guide = document.querySelector('.challenge-content-card');
    check('challenge-content-card', !!guide, '');
    check('challenge-content-title', !!guide && guide.textContent.includes('挑战内容'), guide && guide.textContent);
    check('challenge-content-text', !!guide && (guide.querySelector('.challenge-content-text')?.textContent || '').length >= 30,
      guide && guide.querySelector('.challenge-content-text')?.textContent);

    // 图鉴：特殊筛选下所有挑战奖励植物均有徽章；详情区分挑战限定 / 挑战奖励
    registry.activate('catalog');
    await waitFor(() => document.querySelector('.cat-page, .catalog-page'), 12000);
    await sleep(800);
    const sub = document.querySelector('.catalog-page [data-ref="sub"]');
    check('catalog-header-count', !!sub && sub.textContent.includes(expectedRewards + ' 种挑战奖励'), sub && sub.textContent);
    const special = [...document.querySelectorAll('button')].find(b => (b.textContent || '').trim().startsWith('特殊'));
    check('catalog-special-tab', !!special, '');
    if (special) special.click();
    await sleep(700);
    const catCards = [...document.querySelectorAll('.cat-card')];
    // 特殊栏 = 纯特殊植物 + 挑战奖励植物，所以卡片数一定不少于奖励数
    check('catalog-special-count', catCards.length >= expectedRewards, { got: catCards.length, atLeast: expectedRewards });
    const challengeCards = catCards.filter(c => c.classList.contains('is-challenge'));
    check('catalog-challenge-count', challengeCards.length === expectedRewards, { got: challengeCards.length, want: expectedRewards });
    const badged = challengeCards.filter(c => c.querySelector('.cat-badge.is-challenge')?.textContent === '挑战');
    check('catalog-challenge-badge', badged.length === expectedRewards, { got: badged.length, want: expectedRewards });
    const rewardOnly = challengeCards.filter(c => (c.querySelector('.cat-sub')?.textContent || '').startsWith('挑战奖励 ·'));
    const exclusive = challengeCards.filter(c => (c.querySelector('.cat-sub')?.textContent || '').startsWith('挑战 · '));

    const clickCard = async (card) => {
      card.click();
      await sleep(400);
      const d = document.querySelector('.cat-detail');
      return {
        name: d?.querySelector('.detail-name')?.textContent || '',
        tags: d ? [...d.querySelectorAll('.tag-type')].map(t => t.textContent) : [],
        meta: d?.querySelector('.detail-meta')?.textContent || '',
      };
    };

    const cake = challengeCards.find(c => (c.title || '').includes('蛋糕'));
    const cakeDetail = cake ? await clickCard(cake) : null;
    check('catalog-cake-name', !!cakeDetail && cakeDetail.name.includes('蛋糕'), cakeDetail && cakeDetail.name);
    check('catalog-cake-tag', !!cakeDetail && cakeDetail.tags.includes('挑战奖励'), cakeDetail && cakeDetail.tags);
    check('catalog-cake-meta', !!cakeDetail && cakeDetail.meta.includes('段位赛'), cakeDetail && cakeDetail.meta);

    const exclusiveCard = exclusive[0];
    const exclusiveDetail = exclusiveCard ? await clickCard(exclusiveCard) : null;
    // 「挑战限定」这一类目前可能为空（挑战奖励已统一归到特殊植物），空则不判，有就验口径
    check('catalog-exclusive-tag', exclusive.length === 0 || (!!exclusiveDetail && exclusiveDetail.tags.includes('挑战限定')),
      { count: exclusive.length, tags: exclusiveDetail && exclusiveDetail.tags });
    check('catalog-exclusive-meta', exclusive.length === 0 || (!!exclusiveDetail && exclusiveDetail.meta.includes('累计有专注记录')),
      { count: exclusive.length, meta: exclusiveDetail && exclusiveDetail.meta });

    const plain = challengeCards[0];
    const plainDetail = plain ? await clickCard(plain) : null;
    check('catalog-reward-name', !!plainDetail && !!plainDetail.name, plainDetail && plainDetail.name);
    check('catalog-reward-tag', !!plainDetail && plainDetail.tags.includes('挑战奖励'), plainDetail && plainDetail.tags);
    check('catalog-reward-source', !!plainDetail && (plainDetail.meta.includes('来自「') || plainDetail.meta.includes('在「')), plainDetail && plainDetail.meta);
    check('catalog-challenge-all-flagged', challengeCards.length >= 1 && badged.length === challengeCards.length,
      { challenge: challengeCards.length, badged: badged.length });

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()

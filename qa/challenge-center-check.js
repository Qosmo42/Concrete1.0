(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const plants = await import('app://local/data/plants.js');
  const challengeData = await import('app://local/data/challenges.js');
  const time = await import('app://local/core/time.js');
  const challengeDefs = challengeData.CHALLENGE_DEFINITIONS || [];
  const expectedCardCount = Math.max(0, challengeDefs.length - 1); // rank 单独放段位区，不占普通挑战卡
  const today = time.dateKey();
  const base = ff.store.get();
  const baseGarden = base.garden || {};
  const season = plants.seasonOf(new Date());
  const poolPlant = plants.PLANTS.find(p => p.season === season && p.type === 'flower'
    && !p.challengeOnly && !p.special);
  const dailyPlant = plants.PLANTS.find(p => p.season === season && p.type === 'flower'
    && !p.challengeOnly && !p.special);

  // 当前赛季内的专注记录：不依赖具体月份，赛季第一天到此刻都算。
  // 为了不依赖赛季长度，直接生成足够多的当天/近几天记录，总额超过段位 II 的 3000 分钟。
  const seasonSessions = () => {
    const out = [];
    const now = Date.now();
    for (let i = 0; i < 165; i++) {
      out.push({
        kind: 'focus',
        start: now - i * 60 * 1000,
        min: 40,
        completed: true,
        taskTitle: '',
        tag: '',
      });
    }
    return out;
  };

  const setData = (sessions, gardenPatch = {}) => {
    ff.store.replace({
      ...base,
      sessions,
      garden: {
        ...baseGarden,
        daily: { date: today, speciesId: dailyPlant.id, harvested: false },
        current: null,
        collection: [],
        challenges: { records: {}, pending: [], bestStreak: 0, bestStreakAt: 0 },
        restUntil: 0,
        restSpeciesId: '',
        ...gardenPatch,
      },
    }, 'qa-challenge-center');
  };

  const openCenter = async () => {
    const host = document.getElementById('dialog-host');
    if (host && !host.hidden) { host.hidden = true; host.innerHTML = ''; }
    const btn = document.querySelector('[data-ref="challengeBtn"]');
    if (!btn) return null;
    btn.click();
    await sleep(600);
    return document.querySelector('.challenge-center-dialog');
  };
  const closeAll = async () => {
    const dlg = document.querySelector('.challenge-center-dialog, .challenge-detail-dialog, .challenge-dialog');
    dlg?.querySelector('.challenge-close')?.click();
    await sleep(220);
  };
  const cardById = (id) => document.querySelector('.challenge-center-card [data-challenge-open="' + id + '"]')?.closest('.challenge-center-card');

  ff.registry.activate('forest');
  setData([], {});
  await sleep(550);

  const dlg = await openCenter();
  const cards = document.querySelectorAll('.challenge-center-card');
  const rankRows = document.querySelectorAll('.rank-row');
  const rankClaims = document.querySelectorAll('[data-rank-claim]');
  const rankSteps = document.querySelectorAll('.rank-step');
  const hasPending = !!document.querySelector('.challenge-pending-card');
  const cakeEntryGone = !document.querySelector('[data-cake-entry], .challenge-cake-entry');
  const notStartedCards = Array.from(document.querySelectorAll('.challenge-center-card.is-not-started'));
  const notStartedOk = notStartedCards.length >= 1 && notStartedCards.every((card) => {
    const meta = card.querySelector('.challenge-center-progress-meta')?.textContent || '';
    const foot = card.querySelector('.challenge-center-card-foot')?.textContent || '';
    const strong = card.querySelector('.challenge-state-strong');
    const fontSize = strong ? parseFloat(getComputedStyle(strong).fontSize) : 0;
    const filter = getComputedStyle(card).filter || '';
    return meta.includes('未开放') && meta.includes('等待开放') && foot.includes('开放后开始累计')
      && fontSize >= 17 && filter.includes('saturate');
  });
  const endedCards = Array.from(document.querySelectorAll('.challenge-center-card.is-ended'));
  const endedOk = endedCards.length >= 1 && endedCards.every((card) => {
    const meta = card.querySelector('.challenge-center-progress-meta')?.textContent || '';
    return meta.includes('本期已结束') && meta.includes('明年再开放');
  });
  const groups = Array.from(document.querySelectorAll('.challenge-group'));
  const groupKeys = groups.map((group) => group.getAttribute('data-group'));
  const groupOrderOk = groupKeys.join(',') === 'active,upcoming,ended';
  const groupCardsOk = groups.reduce((n, group) => n + group.querySelectorAll('.challenge-center-card').length, 0) === cards.length;
  const overview = document.querySelector('.challenge-overview-strip');
  const overviewItems = overview?.querySelectorAll('.challenge-overview-item') || [];
  const overviewText = overview?.textContent || '';
  const overviewOk = overviewItems.length === 5 && ['进行中', '未开放', '已结束', '可领档位', '待处理'].every((x) => overviewText.includes(x));
  const filterBtns = Array.from(document.querySelectorAll('.challenge-filter-btn'));
  const filterCountOk = filterBtns.length === 5 && filterBtns.every((btn) => !!btn.querySelector('.challenge-filter-count'));
  const clickFilter = async (key) => {
    document.querySelector('.challenge-filter-btn[data-filter="' + key + '"]')?.click();
    await sleep(120);
  };
  const visibleCards = () => Array.from(document.querySelectorAll('.challenge-center-card')).filter((card) => !card.hidden);
  await clickFilter('upcoming');
  const upcomingOnly = visibleCards().every((card) => card.getAttribute('data-phase') === 'upcoming');
  const upcomingCount = visibleCards().length;
  await clickFilter('ended');
  const endedOnly = visibleCards().every((card) => card.getAttribute('data-phase') === 'ended');
  await clickFilter('claimable');
  const claimableCountNow = visibleCards().length;
  const emptyVisible = !document.querySelector('.challenge-empty-note')?.hidden;
  await clickFilter('all');
  const allBack = visibleCards().length === cards.length;
  const filterOk = filterCountOk && upcomingOnly && endedOnly && claimableCountNow === 0 && emptyVisible && allBack;
  const groupedOk = groupOrderOk && groupCardsOk && groups.length === 3;
  const challengeBtn = document.querySelector('[data-ref="challengeBtn"]');
  const titleOk = !!challengeBtn && !challengeBtn.title.includes('蛋糕树');
  const legacyFieldsGone = !('completed' in (ff.store.get().garden.challenges || {}));
  const headText = dlg?.querySelector('.challenge-summary')?.textContent || '';
  const box = dlg?.getBoundingClientRect();
  const noOverflow = !!box && box.left >= 0 && box.right <= window.innerWidth + 1
    && box.top >= 0 && box.bottom <= window.innerHeight + 1;
  const cardStyle = cards[0] ? getComputedStyle(cards[0]) : null;
  const newCardsOk = ['mid-autumn', 'christmas', 'monthly-lucky'].every((id) => !!cardById(id));
  const basicOk = !!dlg && cards.length === expectedCardCount && rankRows.length === 9 && rankClaims.length === 9
    && rankSteps.length === 9 && cakeEntryGone && !hasPending
    && notStartedOk && endedOk && newCardsOk && groupedOk && overviewOk && filterOk
    && titleOk && legacyFieldsGone
    && headText.includes(challengeDefs.length + ' 类挑战') && noOverflow
    && cardStyle && cardStyle.borderRadius !== '0px';

  const rank0 = dlg?.querySelector('.rank-step.is-current')?.textContent || '';
  const rank0Ok = !!dlg && rank0.trim() === '0';

  // 九档按钮：段位 0 是起点，禁用；其余未达成也禁用。
  const rankButtonTexts = Array.from(rankClaims).map(b => b.textContent);
  const rankButtonsOk = rankButtonTexts[0] === '起点'
    && Array.from(rankClaims).every(b => b.disabled === true)
    && rankButtonTexts.slice(1).every(t => t === '未达成');

  // 旧月份蛋糕树入口已彻底移除，不再进入旧面板。

  // 七色花瓣详情：开始第一周，写入 state key，并显示周 chip。
  setData([], {});
  await sleep(500);
  const center2 = await openCenter();
  cardById('seven-petals')?.querySelector('[data-challenge-open="seven-petals"]')?.click();
  await sleep(380);
  const detail = document.querySelector('.challenge-detail-dialog');
  const startBtn = detail?.querySelector('[data-seven-start="1"]');
  const weeklyBefore = !!detail?.querySelector('.challenge-weekly-card')
    && (detail?.textContent || '').includes('还没开始');
  startBtn?.click();
  await sleep(420);
  const detail2 = document.querySelector('.challenge-detail-dialog');
  const state = ff.store.get().garden.challenges.records['seven-petals:once:state'];
  const chips = document.querySelectorAll('.week-chip');
  const weeklyAfterText = detail2?.querySelector('.challenge-weekly-card')?.textContent || '';
  const weeklyOk = weeklyBefore && !!state && Number(state.startedAt) > 0
    && chips.length === 7 && weeklyAfterText.includes('进行中') && weeklyAfterText.includes('开始于');
  detail2?.querySelector('.challenge-close')?.click();
  await sleep(220);

  // 月专注，月幸运：两档 90 / 180 次，奖励灯花与天使树；空存档全禁用。
  const centerMonthly = await openCenter();
  cardById('monthly-lucky')?.querySelector('[data-challenge-open="monthly-lucky"]')?.click();
  await sleep(360);
  const monthlyDetail = document.querySelector('.challenge-detail-dialog');
  const monthlyTiers = monthlyDetail?.querySelectorAll('.challenge-detail-tier') || [];
  const monthlyText = monthlyDetail?.textContent || '';
  const monthlyOk = !!monthlyDetail && monthlyTiers.length === 2
    && monthlyText.includes('90 次') && monthlyText.includes('180 次')
    && monthlyText.includes('灯笼花') && monthlyText.includes('姜饼乐园')
    && Array.from(monthlyTiers).every(row => row.querySelector('button')?.disabled === true);
  monthlyDetail?.querySelector('.challenge-close')?.click();
  await sleep(220);

  // 未开放详情：整体降饱和，摘要「未开放」放大，档位按钮标未开放。
  const centerUpcoming = await openCenter();
  cardById('christmas')?.querySelector('[data-challenge-open="christmas"]')?.click();
  await sleep(360);
  const upcomingDetail = document.querySelector('.challenge-detail-dialog');
  const upcomingStrong = upcomingDetail?.querySelector('.challenge-state-strong');
  const upcomingTierBtns = Array.from(upcomingDetail?.querySelectorAll('.challenge-detail-tier button') || []);
  const upcomingDetailOk = !!upcomingDetail && upcomingDetail.classList.contains('is-not-started')
    && !!upcomingStrong && parseFloat(getComputedStyle(upcomingStrong).fontSize) >= 17
    && (upcomingDetail.querySelector('.challenge-summary')?.textContent || '').includes('未开放')
    && upcomingTierBtns.length >= 1 && upcomingTierBtns.every((b) => b.textContent === '未开放' && b.disabled);
  upcomingDetail?.querySelector('.challenge-close')?.click();
  await sleep(220);

  // 图鉴详情：空存档 0/150，三个档位按钮全禁用，不误报可领。
  const center3 = await openCenter();
  cardById('catalog')?.querySelector('[data-challenge-open="catalog"]')?.click();
  await sleep(360);
  const catDetail = document.querySelector('.challenge-detail-dialog');
  const catTiers = catDetail?.querySelectorAll('.challenge-detail-tier') || [];
  const catOk = !!catDetail && catTiers.length === 3
    && Array.from(catTiers).every(row => row.querySelector('button')?.disabled === true)
    && (catDetail?.textContent || '').includes('0 / ');
  catDetail?.querySelector('.challenge-close')?.click();
  await sleep(220);

  // 段位可领：3320 分钟 → 段位 II 可领（植物），点按钮进待领取，再种到土地。
  setData(seasonSessions(), {});
  await sleep(520);
  const center4 = await openCenter();
  const claimBtn = center4?.querySelector('[data-rank-claim="II"]');
  const rankIClaimable = !!claimBtn && claimBtn.disabled === false && claimBtn.textContent === '领取';
  claimBtn?.click();
  await sleep(520);
  const center5 = document.querySelector('.challenge-center-dialog');
  const pendingPlant = center5?.querySelector('[data-reward-plant]');
  const pendingRowText = center5?.querySelector('.challenge-pending-card')?.textContent || '';
  const claimedPending = ff.store.get().garden.challenges.pending[0];
  const badgeNode = document.querySelector('[data-ref="challengeBadge"]');
  const badgeAfterClaim = badgeNode?.textContent || '';
  const badgeTitle = document.querySelector('[data-ref="challengeBtn"]')?.title || '';
  const badgeOk = !!badgeNode && badgeNode.hidden === false && Number(badgeAfterClaim) >= 2
    && badgeTitle.includes('个档位可领') && badgeTitle.includes('项待处理') && !badgeTitle.includes('蛋糕树');
  const rankClaimOk = rankIClaimable && !!pendingPlant && !!claimedPending
    && claimedPending.kind === 'plant' && pendingRowText.includes('待领奖励') && badgeOk;
  pendingPlant?.click();
  await sleep(520);
  const afterPlant = ff.store.get().garden;
  const rewardHero = document.querySelector('.seed-hero.is-growing');
  const rewardHeroText = rewardHero?.textContent || '';
  const rewardPlantOk = !!afterPlant.current && afterPlant.current.mode === 'reward'
    && !!afterPlant.current.rewardId && rewardHero?.classList.contains('is-reward')
    && rewardHeroText.includes('挑战奖励');
  await closeAll();

  // 逐份礼物：pending 里 2 份，逐份弹窗，两关之后清空并回中心。
  setData([], {
    collection: [{ speciesId: poolPlant.id, firstAt: Date.now(), lastAt: Date.now(), totalMin: 0, count: 1 }],
    challenges: {
      records: {},
      pending: [{ id: 'qa-gift-2', kind: 'gift', challengeId: 'rank', periodKey: '2026-C', tierId: 'II', giftCount: 2, at: Date.now() }],
      bestStreak: 0, bestStreakAt: 0,
    },
  });
  await sleep(520);
  const center6 = await openCenter();
  const giftBtn = center6?.querySelector('[data-reward-gift="qa-gift-2"]');
  const giftBtnText = giftBtn?.textContent || '';
  giftBtn?.click();
  await sleep(600);
  const gift1 = document.querySelector('.daily-gift-dialog');
  const kicker1 = gift1?.querySelector('.gift-kicker')?.textContent || '';
  const pending1 = ff.store.get().garden.challenges.pending[0];
  const giftOneOk = !!gift1 && kicker1.includes('第 1 / 2 份') && pending1?.giftCount === 1;
  gift1?.querySelector('.gift-close')?.click();
  await sleep(1500);
  const gift2 = document.querySelector('.daily-gift-dialog');
  const kicker2 = gift2?.querySelector('.gift-kicker')?.textContent || '';
  const pending2 = ff.store.get().garden.challenges.pending;
  const giftTwoShown = !!gift2 && kicker2.includes('第 2 / 2 份') && pending2.length === 0;
  gift2?.querySelector('.gift-close')?.click();
  await sleep(1500);
  const centerBack = document.querySelector('.challenge-center-dialog');
  const giftQueueOk = giftOneOk && giftTwoShown && !!centerBack
    && !centerBack.querySelector('.challenge-pending-card');
  centerBack?.querySelector('.challenge-close')?.click();
  await sleep(220);

  return {
    ok: basicOk && rank0Ok && rankButtonsOk && weeklyOk && monthlyOk && catOk
      && rankClaimOk && rewardPlantOk && giftQueueOk && upcomingDetailOk,
    basicOk, rank0Ok, rankButtonsOk, weeklyOk, monthlyOk, catOk,
    rankClaimOk, rewardPlantOk, giftQueueOk, upcomingDetailOk,
    cakeEntryGone, newCardsOk, notStartedCards: notStartedCards.length,
    endedCards: endedCards.length,
    cards: cards.length,
    groups: groupKeys,
    groupedOk, overviewOk, filterOk, titleOk, legacyFieldsGone,
    badgeAfterClaim, badgeTitle,
    rankRows: rankRows.length,
    rankSteps: rankSteps.length,
    headText,
    rankButtonTexts,
    weeklyBefore,
    weeklyAfterText,
    chips: chips.length,
    catTiers: catTiers.length,
    rankIClaimable,
    pendingRowText,
    claimedPending,
    rewardHeroText,
    giftBtnText,
    kicker1,
    kicker2,
    pendingAfterFirst: pending1,
    pendingAfterSecond: pending2,
    box: box ? { left: box.left, right: box.right, top: box.top, bottom: box.bottom } : null,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
  };
})()

/* R104 审计：挑战中心除段位赛之外的 12 类挑战 —— 评估口径 / 卡片状态 / 领取与奖励队列 */
(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const store = ff.store;
  const { registry } = ff;
  const core = await import('app://local/core/challenge-core.js');
  const defsMod = await import('app://local/data/challenges.js');
  const plantsMod = await import('app://local/data/plants.js');

  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail: detail === undefined ? '' : detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const DAY = 86400000;
  const now = Date.now();
  const at = (y, m, d, h = 10, mi = 0) => new Date(y, m - 1, d, h, mi, 0, 0).getTime();
  const ts = (y, m, d, h = 12) => at(y, m, d, h);
  const endOfMonth = (y, m) => new Date(y, m, 0, 23, 59, 59, 999).getTime();
  const clone = () => JSON.parse(JSON.stringify(store.get()));
  const blank = () => {
    const d = clone();
    d.sessions = [];
    d.garden = d.garden && typeof d.garden === 'object' ? d.garden : {};
    d.garden.collection = [];
    d.garden.current = null;
    d.garden.daily = null;
    d.garden.challenges = { records: {}, pending: [], bestStreak: 0, bestStreakAt: 0 };
    return d;
  };
  const sess = (start, min, extra) => ({
    id: 's' + Math.random().toString(36).slice(2, 8),
    kind: 'focus',
    start,
    end: start + min * 60000,
    min,
    completed: true,
    taskId: null,
    taskTitle: 'QA',
    tag: 'QA',
    ...(extra || {}),
  });
  const ev = (data, id) => core.evaluateChallenge(id, data, now);
  const evAt = (data, id, ts) => core.evaluateChallenge(id, data, ts);
  const weekStart = (ts) => {
    const d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    const day = d.getDay();
    d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
    return d.getTime();
  };
  const todayKey = () => {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };

  try {
    // ---------- 定义完整性 ----------
    const defs = defsMod.CHALLENGE_DEFINITIONS;
    const ids = defs.map((d) => d.id);
    const expectIds = ['rank', 'seven-petals', 'catalog', 'four-oaks', 'night-owl', 'money', 'cumulative',
      'early-bird', 'halloween', 'earth-day', 'mid-autumn', 'christmas', 'monthly-lucky', 'streak'];
    check('defs-count-14', defs.length === 14, defs.length);
    check('defs-ids-exact', expectIds.every((id) => ids.includes(id)) && ids.length === expectIds.length, ids.join(','));
    const badTier = defs.filter((d) => d.id !== 'rank').filter((d) => !Array.isArray(d.tiers) || !d.tiers.length
      || d.tiers.some((t) => !t.reward || !(t.threshold > 0)) || d.tiers.some((t, i) => i > 0 && t.threshold <= d.tiers[i - 1].threshold));
    check('defs-tiers-ascending-with-reward', badTier.length === 0, badTier.map((d) => d.id).join(','));
    check('defs-rank-9-tiers', defsMod.RANK_SEASONS.every((s) => s.tiers.length === 9), defsMod.RANK_SEASONS.map((s) => s.tiers.length).join(','));
    check('defs-rank-only-I-protection', defsMod.RANK_SEASONS.every((s) => s.tiers.filter((t) => t.protection).map((t) => t.id).join('') === 'I'), '');

    const overview = core.challengeCenterOverview(blank(), now);
    check('overview-14-unique', overview.length === 14 && new Set(overview.map((o) => o.id)).size === 14, overview.length);

    // ---------- rank：当前赛季 D，起点档无奖励 ----------
    const dRank = blank();
    const rk = ev(dRank, 'rank');
    check('rank-season-D', rk.period === 'season' && rk.season && rk.season.id === 'D', rk.periodKey);
    check('rank-tier0-no-reward', rk.tiers[0].id === '0' && rk.tiers[0].reward === null && rk.tiers[0].claimable === false, rk.tiers[0].threshold);
    check('rank-tier-I-threshold-45h', rk.tiers[1].threshold === 45 * 60, rk.tiers[1].threshold);

    // ---------- catalog：50 / 100 / 150 物种 ----------
    const uniquePlants = [];
    const seenPlant = new Set();
    for (const p of plantsMod.PLANTS) {
      if (!p || !p.id || seenPlant.has(p.id)) continue;
      seenPlant.add(p.id);
      uniquePlants.push(p.id);
    }
    check('plants-enough', uniquePlants.length >= 105, uniquePlants.length);
    const dCat = blank();
    dCat.garden.collection = uniquePlants.slice(0, 100).map((id) => ({ speciesId: id, count: 1, firstAt: now, lastAt: now }));
    dCat.garden.collection.push({ speciesId: uniquePlants[0], count: 3, firstAt: now, lastAt: now });
    dCat.garden.collection.push({ speciesId: uniquePlants[100], count: 0, firstAt: now, lastAt: now });
    const cat = ev(dCat, 'catalog');
    check('catalog-value-100', cat.value === 100, cat.value);
    check('catalog-I-II-claimable', cat.tiers[0].claimable && cat.tiers[1].claimable && !cat.tiers[2].claimable,
      cat.tiers.map((t) => t.claimable ? 1 : 0).join(''));
    check('catalog-next-III', cat.nextTier && cat.nextTier.id === 'III', cat.nextTier && cat.nextTier.id);
    check('catalog-progress-III', Math.abs(cat.tiers[2].progress - 100 / 150) < 1e-6, cat.tiers[2].progress);

    // ---------- four-oaks：只数指定 4 个物种 ----------
    const oakIds = defs.find((d) => d.id === 'four-oaks').metric.speciesIds;
    const dOak = blank();
    dOak.garden.collection = oakIds.slice(0, 3).map((id) => ({ speciesId: id, count: 1 }));
    dOak.garden.collection.push({ speciesId: uniquePlants[0], count: 2 });
    const oak3 = ev(dOak, 'four-oaks');
    check('oaks-3-not-achieved', oak3.value === 3 && oak3.tiers[0].achieved === false, oak3.value);
    dOak.garden.collection.push({ speciesId: oakIds[3], count: 1 });
    const oak4 = ev(dOak, 'four-oaks');
    check('oaks-4-claimable', oak4.value === 4 && oak4.tiers[0].claimable === true, oak4.value);

    // ---------- cumulative：自然日去重，8 档 ----------
    const dCum = blank();
    const cumStart = at(2026, 1, 5, 10);
    for (let i = 0; i < 160; i += 1) dCum.sessions.push(sess(cumStart + i * DAY, 5));
    const cum = ev(dCum, 'cumulative');
    check('cumulative-160-days', cum.value === 160, cum.value);
    check('cumulative-tier-I-only', cum.tiers[0].achieved && !cum.tiers[1].achieved, cum.tiers.map((t) => t.achieved ? 1 : 0).join(''));
    dCum.sessions.push(sess(cumStart + 60 * 60000, 20), sess(cumStart + 120 * 60000, 20));
    check('cumulative-same-day-dedupe', ev(dCum, 'cumulative').value === 160, ev(dCum, 'cumulative').value);
    check('cumulative-8-tiers', cum.tiers.length === 8 && cum.tiers[7].threshold === 372, cum.tiers.length + '/' + cum.tiers[7].threshold);

    // ---------- streak：最高连续天数 + 礼物份 30 天期限 ----------
    const dStreak = blank();
    const streakStart = at(2026, 11, 1, 9);
    for (let i = 0; i < 32; i += 1) dStreak.sessions.push(sess(streakStart + i * DAY, 25));
    const st = ev(dStreak, 'streak');
    check('streak-best-32', st.value === 32, st.value);
    check('streak-I-gift-claimable', st.tiers[0].claimable && st.tiers[0].reward.type === 'gift' && st.tiers[0].reward.count === 3, st.tiers[0].reward.type);

    const dStreak62 = blank();
    for (let i = 0; i < 62; i += 1) dStreak62.sessions.push(sess(at(2026, 9, 20, 9) + i * DAY, 25));
    {      dStreak62.garden.challenges.bestStreak = 62;
      dStreak62.garden.challenges.bestStreakAt = now - 31 * DAY;
      const s62 = ev(dStreak62, 'streak');
      check('streak-gift-expired-after-30d', s62.tiers[0].expired === true && s62.tiers[0].claimable === false
        && s62.tiers[0].claimDeadline > 0, s62.tiers[0].claimDeadline);
      check('streak-plant-not-expired', s62.tiers[1].achieved === true && s62.tiers[1].expired === false, s62.tiers[1].expired);
      const expiredClaim = core.claimTier(dStreak62, 'streak', 'I', now);
      check('streak-claim-gift-expired', expiredClaim.ok === false && expiredClaim.reason === 'expired', expiredClaim.reason);
    }
    const dMark = blank();
    for (let i = 0; i < 40; i += 1) dMark.sessions.push(sess(at(2026, 10, 1, 9) + i * DAY, 10));
    const marked = core.markBestStreak(dMark, now);
    check('markBestStreak-40', marked === 40 && dMark.garden.challenges.bestStreakAt === now, marked);
    check('markBestStreak-keep-higher', (() => {
      dMark.garden.challenges.bestStreak = 99;
      dMark.garden.challenges.bestStreakAt = 123;
      return core.markBestStreak(dMark, now) === 99 && dMark.garden.challenges.bestStreakAt === 123;
    })(), dMark.garden.challenges.bestStreak);

    // ---------- night-owl：7–8 月、19:00–05:00 时钟窗口 ----------
    const dNight = blank();
    dNight.sessions = [
      sess(at(2026, 7, 10, 20), 60),
      sess(at(2026, 7, 11, 3), 60),
      sess(at(2026, 7, 12, 15), 60),
      sess(at(2026, 9, 1, 20), 60),
      sess(at(2026, 7, 13, 18, 30), 60),
    ];
    const night = ev(dNight, 'night-owl');
    check('night-window-months', night.window.start === new Date(2026, 6, 1, 0, 0, 0, 0).getTime()
      && night.window.end === endOfMonth(2026, 8), night.window.start + '~' + night.window.end);
    check('night-value-180-whole-session', night.value === 180, night.value);
    check('night-threshold-60h', night.tiers[0].threshold === 60 * 60, night.tiers[0].threshold);

    // ---------- money：1–2 月 ----------
    const dMoney = blank();
    dMoney.sessions = [sess(at(2026, 1, 15, 9), 600), sess(at(2026, 2, 28, 22), 60), sess(at(2026, 3, 1, 0, 30), 60)];
    const money = ev(dMoney, 'money');
    check('money-window-jan-feb', money.window.start === new Date(2026, 0, 1, 0, 0, 0, 0).getTime()
      && money.window.end === endOfMonth(2026, 2), money.window.key);
    check('money-value-660', money.value === 660, money.value);
    check('money-not-achieved', money.tiers[0].achieved === false && money.nextTier.id === 'I', money.value);

    // ---------- early-bird：4–5 月、05:00–12:00 ----------
    const dBird = blank();
    dBird.sessions = [sess(at(2026, 4, 20, 6), 60), sess(at(2026, 4, 20, 13), 60), sess(at(2026, 6, 1, 6), 60), sess(at(2026, 5, 31, 11, 30), 30)];
    const bird = ev(dBird, 'early-bird');
    check('bird-window-apr-may', bird.window.start === new Date(2026, 3, 1, 0, 0, 0, 0).getTime()
      && bird.window.end === endOfMonth(2026, 5), bird.window.key);
    check('bird-value-90', bird.value === 90, bird.value);

    // ---------- halloween / earth-day / mid-autumn / christmas：固定日期段（活动各两周） ----------
    const dHall = blank();
    dHall.sessions = [
      sess(at(2026, 10, 20, 23), 60),        // 结束于 10/21 00:00，窗口重叠 0
      sess(at(2026, 10, 21, 0), 30),         // 起点整点开始
      sess(at(2026, 10, 31, 10), 21 * 60),   // 主体 21 小时
      sess(at(2026, 11, 3, 23, 30), 30),     // 结束前最后半小时
      sess(at(2026, 11, 4, 0), 30),          // 窗口之后，不计
    ];
    const hall = ev(dHall, 'halloween');
    check('halloween-window', hall.window.start === new Date(2026, 9, 21, 0, 0, 0, 0).getTime()
      && hall.window.end === new Date(2026, 10, 3, 23, 59, 59, 999).getTime(), hall.window.key);
    check('halloween-value-boundary-1320', hall.value === 1320 && hall.tiers[0].claimable === true, hall.value);

    const dEarth = blank();
    dEarth.sessions = [sess(at(2026, 4, 20, 8), 1050), sess(at(2026, 4, 17, 20), 60), sess(at(2026, 4, 10, 23), 60)];
    const earth = ev(dEarth, 'earth-day');
    check('earth-window', earth.window.start === new Date(2026, 3, 11, 0, 0, 0, 0).getTime()
      && earth.window.end === new Date(2026, 3, 24, 23, 59, 59, 999).getTime(), earth.window.key);
    check('earth-value-18.5h', earth.value === 1110 && earth.tiers[0].achieved && !earth.tiers[1].achieved, earth.value);

    const dMid = blank();
    dMid.sessions = [sess(at(2026, 9, 14, 0), 900), sess(at(2026, 9, 13, 23), 60), sess(at(2026, 9, 27, 23), 30)];
    const mid = ev(dMid, 'mid-autumn');
    check('mid-autumn-window', mid.window.start === new Date(2026, 8, 14, 0, 0, 0, 0).getTime()
      && mid.window.end === new Date(2026, 8, 27, 23, 59, 59, 999).getTime(), mid.window.key);
    check('mid-autumn-15.5h', mid.value === 930 && mid.tiers[0].claimable === true, mid.value);

    // ---------- christmas：12/15–12/28，领取 → 待种植物 ----------
    const dXmas = blank();
    dXmas.sessions = [sess(at(2026, 12, 23, 9), 720), sess(at(2026, 12, 21, 9), 600), sess(at(2026, 12, 14, 23), 60)];
    const xmas = ev(dXmas, 'christmas');
    check('xmas-window', xmas.window.start === new Date(2026, 11, 15, 0, 0, 0, 0).getTime()
      && xmas.window.end === new Date(2026, 11, 28, 23, 59, 59, 999).getTime(), xmas.window.key);
    check('xmas-value-22h', xmas.value === 1320 && xmas.tiers[0].claimable && xmas.tiers[1].achieved && !xmas.tiers[2].achieved, xmas.value);

    // ---------- 节日窗口的 phase / 期号 / 跨年后进度不结转 ----------
    const phaseOf = (id, ts) => {
      const it = evAt(blank(), id, ts);
      if (ts < it.window.start) return 'upcoming';
      if (ts > it.window.end) return 'ended';
      return 'active';
    };
    check('phase-christmas', phaseOf('christmas', ts(2026, 12, 5)) === 'upcoming'
      && phaseOf('christmas', ts(2026, 12, 16)) === 'active'
      && phaseOf('christmas', ts(2026, 12, 29)) === 'ended', '');
    check('phase-halloween', phaseOf('halloween', ts(2026, 10, 20)) === 'upcoming'
      && phaseOf('halloween', ts(2026, 10, 21)) === 'active'
      && phaseOf('halloween', ts(2026, 11, 4)) === 'ended', '');
    check('period-key-year', evAt(blank(), 'christmas', ts(2026, 12, 20)).periodKey === '2026', '');
    check('no-carry-after-year', evAt(dXmas, 'christmas', ts(2027, 1, 3)).value === 0, '');
    // 窗口结束后仍可补领（进度不清零，但换年后清零）
    const dLate = blank();
    dLate.sessions = [sess(at(2026, 12, 20, 9), 12 * 60)];
    const lateClaim = core.claimTier(dLate, 'christmas', 'I', ts(2026, 12, 30));
    check('claim-after-window-allowed', lateClaim.ok === true, lateClaim.reason);

    // ---------- 四个节日挑战的文案口径：奖励名 / 日期 / 门槛都要和定义一致 ----------
    const CONTENT = defsMod.CHALLENGE_CONTENT;
    const contentCheck = (id, needles) => {
      const c = CONTENT[id] || {};
      const text = (c.summary || '') + '｜' + (c.content || '');
      const missing = needles.filter((n) => !text.includes(n));
      check('content-' + id, missing.length === 0, missing.join(','));
    };
    contentCheck('halloween', ['10 月 21 日', '11 月 3 日', '21 小时', '幽灵菇']);
    contentCheck('earth-day', ['4 月 11 日–24 日', '17.5 小时', '31.5 小时', '地球日树', '星球守护者']);
    contentCheck('mid-autumn', ['9 月 14 日–27 日', '15 小时', '30 小时', '月饼树', '云月树']);
    contentCheck('christmas', ['12 月 15 日–28 日', '12 / 20 / 30 小时', '冬日香料', '巧克力雪境', '霜愿树']);
    // 奖励物种必须真实存在，且 plants.js 里的 challenge 字段对得上
    const challengeOf = { halloween: '万圣节', 'earth-day': '地球日', 'mid-autumn': '中秋节', christmas: '圣诞节' };
    const badReward = [];
    for (const id of Object.keys(challengeOf)) {
      const def = defsMod.CHALLENGE_BY_ID.get(id);
      for (const t of def.tiers) {
        const pid = t.reward && t.reward.speciesId;
        const p = pid && plantsMod.plantById(pid);
        if (!p) badReward.push(id + ':' + pid + '(missing)');
        else if (p.challenge !== challengeOf[id]) badReward.push(id + ':' + pid + '(' + p.challenge + ')');
      }
    }
    check('festival-rewards-exist', badReward.length === 0, badReward.join(','));

    const xmasClaim = core.claimTier(dXmas, 'christmas', 'I', now);
    const xmasPending = dXmas.garden.challenges.pending[0];
    check('xmas-claim-ok', xmasClaim.ok === true && xmasClaim.recordKey === 'christmas:2026:I', xmasClaim.reason);
    check('xmas-pending-plant', xmasPending && xmasPending.kind === 'plant' && xmasPending.speciesId === 'special_冬日香料' && xmasPending.giftCount === 0,
      xmasPending && (xmasPending.kind + ':' + xmasPending.speciesId));
    check('xmas-record-claimed', dXmas.garden.challenges.records['christmas:2026:I'].status === 'claimed', '');
    const xmasAgain = core.claimTier(dXmas, 'christmas', 'I', now);
    check('xmas-claim-again-already', xmasAgain.ok === false && xmasAgain.reason === 'already', xmasAgain.reason);
    const xmasEval = ev(dXmas, 'christmas');
    check('xmas-tier-claimed-not-claimable', xmasEval.tiers[0].claimed === true && xmasEval.tiers[0].claimable === false, '');

    // ---------- monthly-lucky：10–11 月，完成次数 ----------
    const dLuck = blank();
    for (let i = 0; i < 95; i += 1) dLuck.sessions.push(sess(at(2026, 10, 1, 8) + i * 3600000, 30));
    for (let i = 0; i < 5; i += 1) dLuck.sessions.push(sess(at(2026, 11, 1, 8) + i * 3600000, 30, { completed: false }));
    dLuck.sessions.push(sess(at(2026, 12, 1, 9), 30));
    const luck = ev(dLuck, 'monthly-lucky');
    check('luck-window-oct-nov', luck.window.start === new Date(2026, 9, 1, 0, 0, 0, 0).getTime()
      && luck.window.end === endOfMonth(2026, 11), luck.window.key);
    check('luck-value-95-completed-only', luck.value === 95, luck.value);
    check('luck-tier-I-only', luck.tiers[0].claimable && !luck.tiers[1].claimable, luck.value);

    // ---------- seven-petals：自然周序列 ----------
    const dSeven = blank();
    const before = ev(dSeven, 'seven-petals');
    check('seven-not-started', before.value === 0 && before.metric.weekly.started === false && before.tiers[0].claimable === false, before.value);
    const base = weekStart(now) - 7 * 7 * DAY;
    core.startWeeklySequence(dSeven, 'seven-petals', base);
    const targets = defsMod.CHALLENGE_DEFINITIONS.find((d) => d.id === 'seven-petals').weeks.map((w) => Math.round(w.hours * 60));
    for (let i = 0; i < 7; i += 1) {
      const chunk = Math.ceil(targets[i] / 7);
      for (let d = 0; d < 7; d += 1) {
        const start = base + i * 7 * DAY + d * DAY + 9 * 3600000;
        if (start + chunk * 60000 > now) continue;
        dSeven.sessions.push(sess(start, chunk));
      }
    }
    const seven = ev(dSeven, 'seven-petals');
    check('seven-weeks-7', seven.metric.weekly.weeks.length === 7 && seven.metric.weekly.nextWeek === 7, seven.metric.weekly.nextWeek);
    check('seven-completed-7', seven.value === 7 && seven.tiers[0].claimable === true, seven.value);
    check('seven-week-targets', seven.metric.weekly.weeks.every((w, i) => w.target === targets[i] && w.done), seven.metric.weekly.weeks.map((w) => w.target).join(','));
    const sevenClaim = core.claimTier(dSeven, 'seven-petals', 'I', now);
    check('seven-claim-plant', sevenClaim.ok === true && dSeven.garden.challenges.pending[0].speciesId === 'special_彩虹花', sevenClaim.reason);

    // ---------- 领取的失败分支 ----------
    const dFail = blank();
    dFail.garden.collection = uniquePlants.slice(0, 60).map((id) => ({ speciesId: id, count: 1 }));
    check('claim-not-achieved', core.claimTier(dFail, 'catalog', 'III', now).reason === 'not-achieved', '');
    check('claim-unknown-tier', core.claimTier(dFail, 'catalog', 'IX', now).reason === 'unknown-tier', '');
    check('claim-unknown-challenge', core.claimTier(dFail, 'nope', 'I', now).reason === 'unknown-challenge', '');
    check('claim-no-reward', core.claimTier(dFail, 'rank', '0', now).reason === 'no-reward', '');

    // ---------- 队列满：先校验能入队再写 claimed ----------
    const dFull = blank();
    dFull.garden.collection = uniquePlants.slice(0, 60).map((id) => ({ speciesId: id, count: 1 }));
    for (let i = 0; i < 30; i += 1) {
      core.enqueueReward(dFull, { challengeId: 'catalog', tierId: 'I', periodKey: 'once', reward: { type: 'gift', count: 1 }, recordKey: 'filler:' + i, now });
    }
    const fullRes = core.claimTier(dFull, 'catalog', 'I', now);
    check('claim-queue-full', fullRes.ok === false && fullRes.reason === 'queue-full' && !dFull.garden.challenges.records['catalog:once:I'],
      fullRes.reason);

    // ---------- 奖励队列取用与种地 ----------
    const dQueue = blank();
    dQueue.garden.collection = uniquePlants.slice(0, 60).map((id) => ({ speciesId: id, count: 1 }));
    core.claimTier(dQueue, 'catalog', 'I', now);
    for (let i = 0; i < 32; i += 1) dQueue.sessions.push(sess(at(2026, 11, 1, 9) + i * DAY, 25));
    core.claimTier(dQueue, 'streak', 'I', now);
    const q = dQueue.garden.challenges.pending;
    check('queue-two-kinds', q.length === 2 && q[0].kind === 'plant' && q[1].kind === 'gift' && q[1].giftCount === 3, q.map((x) => x.kind).join(','));
    const giftFirst = core.takePendingReward(dQueue, 'gift');
    check('take-gift-only', giftFirst && giftFirst.kind === 'gift' && dQueue.garden.challenges.pending.length === 1, giftFirst && giftFirst.kind);
    check('take-empty-kind', core.takePendingReward(dQueue, 'gift') === null, '');
    const plantItem = dQueue.garden.challenges.pending[0];
    dQueue.garden.current = { speciesId: uniquePlants[0], minutes: 0, plantedAt: now };
    const busy = core.beginRewardPlant(dQueue, plantItem, now);
    check('plant-busy-not-lost', busy.ok === false && busy.reason === 'busy' && dQueue.garden.challenges.pending.length === 1, busy.reason);
    dQueue.garden.current = null;
    dQueue.garden.daily = { date: todayKey(), harvested: true, speciesId: uniquePlants[1] };
    check('plant-rest-day', core.beginRewardPlant(dQueue, plantItem, now).reason === 'rest-day', '');
    dQueue.garden.daily = null;
    const planted = core.beginRewardPlant(dQueue, plantItem, now);
    check('plant-ok', planted.ok === true && dQueue.garden.current && dQueue.garden.current.speciesId === 'special_达达雕像'
      && dQueue.garden.current.mode === 'reward' && dQueue.garden.challenges.pending.length === 0, planted.reason);
    check('plant-again-not-found', core.beginRewardPlant(dQueue, plantItem.id, now).reason === 'not-found', '');

    // ---------- UI：挑战中心 13 类 / 分组 / 筛选 ----------
    const seed = blank();
    seed.garden.decor = [];
    seed.garden.collection = uniquePlants.slice(0, 100).map((id) => ({ speciesId: id, count: 1, firstAt: now, lastAt: now }));
    const uiStreakStart = at(2026, 11, 1, 9);
    for (let i = 0; i < 32; i += 1) seed.sessions.push(sess(uiStreakStart + i * DAY, 25));
    store.replace(seed, 'qa104-challenges');
    await sleep(200);
    const live = store.get();
    check('seed-catalog-100', (live.garden.collection || []).length === 100, (live.garden.collection || []).length);
    check('seed-sessions-32', live.sessions.length === 32, live.sessions.length);

    let host = null;
    for (let i = 0; i < 40; i += 1) {
      registry.activate('forest');
      await sleep(250);
      host = document.querySelector('#page-host > .page-host:not(.page-keepalive)');
      if (host && host.querySelector('.forest-challenge-btn')) break;
    }
    await sleep(500);
    const badge = host && host.querySelector('[data-ref="challengeBadge"]');
    check('forest-badge-3', badge && badge.hidden === false && badge.textContent === '3', badge && badge.textContent);

    host.querySelector('[data-ref="challengeBtn"]').click();
    await sleep(600);
    const dialogHost = document.getElementById('dialog-host');
    let center = dialogHost && dialogHost.querySelector('.challenge-center-dialog');
    check('center-open', !!center && dialogHost.hidden === false, !!center);
    const sumTxt = center && center.querySelector('.challenge-summary') ? center.querySelector('.challenge-summary').textContent : '';
    check('center-summary-14', /^14 类挑战/.test(sumTxt), sumTxt.slice(0, 10));
    const cards = center ? Array.from(center.querySelectorAll('.challenge-center-card')) : [];
    check('center-13-cards', cards.length === 13, cards.length);
    check('center-rank-card', center && center.querySelectorAll('.challenge-rank-card').length === 1, '');
    check('center-groups', center
      && center.querySelectorAll('[data-group="active"] .challenge-center-card').length === 5
      && center.querySelectorAll('[data-group="upcoming"] .challenge-center-card').length === 1
      && center.querySelectorAll('[data-group="ended"] .challenge-center-card').length === 7,
      center && ['active', 'upcoming', 'ended'].map((k) => center.querySelectorAll('[data-group="' + k + '"] .challenge-center-card').length).join(','));
    const fCount = (key) => {
      const btn = center && center.querySelector('[data-filter="' + key + '"] .challenge-filter-count');
      return btn ? btn.textContent : '?';
    };
    check('center-filter-counts', fCount('all') === '13' && fCount('active') === '5' && fCount('upcoming') === '1'
      && fCount('ended') === '7' && fCount('claimable') === '2',
      ['all', 'active', 'upcoming', 'ended', 'claimable'].map(fCount).join(','));
    check('center-claimable-cards-2', center.querySelectorAll('.challenge-center-card[data-claimable="1"]').length === 2, '');
    const catBadge = center.querySelector('[data-challenge-open="catalog"]') && center.querySelector('[data-challenge-open="catalog"]').closest('.challenge-center-card');
    check('center-catalog-2-badge', catBadge && /2 份可领/.test(catBadge.textContent), catBadge && (catBadge.textContent.match(/\d+ 份可领/) || [''])[0]);

    const filter = async (key) => { center.querySelector('[data-filter="' + key + '"]').click(); await sleep(150); };
    await filter('claimable');
    check('filter-claimable-2', cards.filter((c) => !c.hidden).length === 2, cards.filter((c) => !c.hidden).length);
    await filter('ended');
    check('filter-ended-7', cards.filter((c) => !c.hidden).length === 7, cards.filter((c) => !c.hidden).length);
    await filter('all');
    check('filter-all-13', cards.filter((c) => !c.hidden).length === 13, cards.filter((c) => !c.hidden).length);

    // ---------- UI：图鉴挑战详情 + 领取两份植物 ----------
    center.querySelector('[data-challenge-open="catalog"]').click();
    await sleep(500);
    let detail = dialogHost.querySelector('.challenge-detail-dialog');
    check('detail-open-catalog', !!detail && /图鉴收集家/.test(detail.textContent), !!detail);
    const tierBtn = (id) => detail && detail.querySelector('[data-detail-claim="' + id + '"]');
    check('detail-tier-states', tierBtn('I') && tierBtn('I').textContent === '领取' && !tierBtn('I').disabled
      && tierBtn('II') && tierBtn('II').textContent === '领取' && !tierBtn('II').disabled
      && tierBtn('III') && tierBtn('III').textContent === '未达成' && tierBtn('III').disabled, '');
    tierBtn('I').click();
    await sleep(800);
    let pend = store.get().garden.challenges.pending || [];
    check('ui-claim-catalog-I-pending', pend.length === 1 && pend[0].speciesId === 'special_达达雕像', pend.length + ':' + (pend[0] && pend[0].speciesId));
    check('ui-claim-catalog-I-record', store.get().garden.challenges.records['catalog:once:I'] && store.get().garden.challenges.records['catalog:once:I'].status === 'claimed', '');
    center = dialogHost.querySelector('.challenge-center-dialog');
    check('ui-center-reopened', !!center, !!center);
    check('ui-pending-section', center && center.querySelectorAll('.challenge-pending-row').length === 1, center && center.querySelectorAll('.challenge-pending-row').length);
    center.querySelector('[data-challenge-open="catalog"]').click();
    await sleep(500);
    detail = dialogHost.querySelector('.challenge-detail-dialog');
    check('ui-tier-I-claimed', tierBtn('I') && tierBtn('I').textContent === '已领取' && tierBtn('I').disabled, tierBtn('I') && tierBtn('I').textContent);
    tierBtn('II').click();
    await sleep(800);
    pend = store.get().garden.challenges.pending || [];
    check('ui-claim-catalog-II-pending', pend.length === 2 && pend[1].speciesId === 'special_森林精灵', pend.length);
    center = dialogHost.querySelector('.challenge-center-dialog');
    check('ui-pending-2-rows', center && center.querySelectorAll('.challenge-pending-row').length === 2, center && center.querySelectorAll('.challenge-pending-row').length);

    // ---------- UI：朝朝暮暮礼物领取 ----------
    center.querySelector('[data-challenge-open="streak"]').click();
    await sleep(500);
    detail = dialogHost.querySelector('.challenge-detail-dialog');
    check('detail-open-streak', !!detail && /朝朝暮暮/.test(detail.textContent), !!detail);
    const giftBtn = detail.querySelector('[data-detail-claim="I"]');
    check('streak-gift-btn-ready', giftBtn && giftBtn.textContent === '领取' && !giftBtn.disabled && /礼物/.test(detail.textContent), giftBtn && giftBtn.textContent);
    giftBtn.click();
    await sleep(800);
    pend = store.get().garden.challenges.pending || [];
    const giftItem = pend.find((x) => x.kind === 'gift');
    check('ui-claim-streak-gift', pend.length === 3 && giftItem && giftItem.giftCount === 3 && giftItem.challengeId === 'streak', pend.length + ':' + (giftItem && giftItem.giftCount));
    center = dialogHost.querySelector('.challenge-center-dialog');
    check('ui-pending-3-rows', center && center.querySelectorAll('.challenge-pending-row').length === 3, center && center.querySelectorAll('.challenge-pending-row').length);

    // ---------- UI：未开放活动禁止领取 ----------
    center.querySelector('[data-challenge-open="christmas"]').click();
    await sleep(500);
    detail = dialogHost.querySelector('.challenge-detail-dialog');
    const xBtns = detail ? Array.from(detail.querySelectorAll('[data-detail-claim]')) : [];
    check('ui-xmas-not-started', !!detail && /未开放/.test(detail.textContent) && xBtns.length === 3
      && xBtns.every((b) => b.disabled && b.textContent === '未开放'), xBtns.map((b) => b.textContent).join(','));
    detail.querySelector('.challenge-close').click();
    await sleep(300);
    check('ui-dialog-host-hidden', dialogHost.hidden === true || !dialogHost.querySelector('.dialog'), dialogHost.hidden);

    // 领取后：可领档位清零，角标转为 3 项待处理奖励
    await sleep(500);
    const badge2 = host.querySelector('[data-ref="challengeBadge"]');
    const badgeTitle = host.querySelector('[data-ref="challengeBtn"]').title;
    check('forest-badge-3-pending-after-claims', badge2 && badge2.hidden === false && badge2.textContent === '3'
      && /3 项待处理/.test(badgeTitle), (badge2 && badge2.textContent) + ' / ' + badgeTitle);

    // 清掉本轮种下的 100 株图鉴与 32 天 sessions，避免拖慢后续套件启动
    store.replace({ settings: store.get().settings }, 'qa104-cleanup');
    await sleep(600);

    out.ok = out.errors.length === 0;
  } catch (e) {
    out.errors.push({ name: 'exception', pass: false, detail: String((e && e.stack) || e) });
    out.ok = false;
  }
  return out;
})()


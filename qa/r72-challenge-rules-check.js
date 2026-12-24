/* 挑战规则调整：朝朝暮暮六档、C 赛季 VI 圣代树、赛季掉 5 段最低 0、VIII 每 9 小时加赠、夜猫子 18:00 起。 */
(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 10000) => {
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
    const C = await import(new URL('app://local/data/challenges.js', location.href).href);
    const core = await import(new URL('app://local/core/challenge-core.js', location.href).href);
    const model = await import(new URL('app://local/core/model.js', location.href).href);

    // 1. 朝朝暮暮六档
    const streak = C.CHALLENGE_BY_ID.get('streak');
    const streakRows = (streak?.tiers || []).map((t) => ({
      id: t.id,
      threshold: t.threshold,
      type: t.reward?.type,
      speciesId: t.reward?.speciesId || '',
      count: t.reward?.count || 0,
    }));
    check('streak-six-tiers', streakRows.length === 6, streakRows);
    check('streak-thresholds', JSON.stringify(streakRows.map((t) => t.threshold)) === JSON.stringify([31, 62, 93, 124, 155, 186]), streakRows);
    check('streak-reward-sequence', JSON.stringify(streakRows.map((t) => t.type + ':' + (t.speciesId || t.count)))
      === JSON.stringify([
        'gift:5',
        'plant:special_糖果树',
        'gift:8',
        'plant:special_布谷鸟钟',
        'gift:12',
        'plant:special_Lumine',
      ]), streakRows);
    check('streak-copy-six-months', (C.CHALLENGE_CONTENT.streak.summary || '').includes('六档')
      && (C.CHALLENGE_CONTENT.streak.summary || '').includes('186 天'), C.CHALLENGE_CONTENT.streak.summary);

    // 2. 圣代树改为赛季 C 的 VI 奖励：圣代树种子 + 5 份礼物
    const cvi = C.RANK_SEASONS.find((s) => s.id === 'C')?.tiers.find((t) => t.id === 'VI');
    check('season-c-vi-sundae', cvi?.reward?.type === 'plant'
      && cvi?.reward?.speciesId === 'special_圣代树' && Number(cvi?.reward?.bonusGift) === 5, cvi?.reward);
    const bvi = C.RANK_SEASONS.find((s) => s.id === 'B')?.tiers.find((t) => t.id === 'VI');
    check('season-b-vi-unchanged', bvi?.reward?.type === 'gift' && Number(bvi?.reward?.count) === 12
      && Number(bvi?.reward?.bonusGift) === 5, bvi?.reward);

    // 3. 夜猫子 18:00–次日 05:00
    const night = C.CHALLENGE_BY_ID.get('night-owl');
    check('night-owl-start-18', Number(night?.window?.startHour) === 18 && Number(night?.window?.endHour) === 5, night?.window);
    const sessionAt = (hour, minute = 0) => ({
      kind: 'focus',
      start: new Date(2026, 6, 15, hour, minute, 0, 0).getTime(),
      min: 60,
      completed: true,
    });
    check('night-owl-18-counts', core.sessionCountsInClockWindow(sessionAt(18, 30), 18, 5) === true, '18:30');
    check('night-owl-17-not-counts', core.sessionCountsInClockWindow(sessionAt(16, 30), 18, 5) === false, '16:30');

    // 4. 段位保护已取消
    const protection = C.RANK_SEASONS.flatMap((s) => s.tiers.map((t) => ({ season: s.id, id: t.id, protection: t.protection })))
      .filter((t) => t.protection);
    check('rank-no-protection', protection.length === 0, protection);
    check('rank-copy-no-protection', !String(C.CHALLENGE_CONTENT.rank.content || '').includes('保底')
      && String(C.CHALLENGE_CONTENT.rank.summary || '').includes('下调 5 个段位等级'), C.CHALLENGE_CONTENT.rank.summary);

    const norm = model.normalizeData({
      garden: { challenges: { rankBonus: { '2026-D': 3, bad: 9, '2026-C': -2, '2025-B': 2.8, '2026-A': 10000 } } },
    }).data;
    check('rank-bonus-normalize', JSON.stringify(norm.garden.challenges.rankBonus)
      === JSON.stringify({ '2026-D': 3, '2025-B': 3, '2026-A': 10000 }), norm.garden.challenges.rankBonus);
    check('rank-bonus-default', model.defaultData().garden.challenges.rankBonus
      && typeof model.defaultData().garden.challenges.rankBonus === 'object', model.defaultData().garden.challenges.rankBonus);

    // 5. 赛季继承：上季最终段位掉 5 段，最低 0
    const seasonNow = new Date('2026-12-07T12:00:00+08:00').getTime();
    const rankData = (minutes, seasonKey = '2026-C') => ({
      sessions: minutes > 0 ? [{
        kind: 'focus',
        start: new Date(seasonKey === '2026-D' ? '2026-12-02T08:00:00+08:00' : '2026-10-01T08:00:00+08:00').getTime(),
        min: minutes,
        completed: true,
      }] : [],
      garden: { challenges: { records: {}, pending: [], rankBonus: {}, bestStreak: 0, bestStreakAt: 0 } },
    });
    const rankOf = (minutes, seasonKey) => core.evaluateChallenge('rank', rankData(minutes, seasonKey), seasonNow);

    const drop8 = rankOf(410 * 60);
    check('rank-viii-to-iii', drop8.rankInheritance?.previousTier?.id === 'VIII'
      && drop8.rankInheritance?.entryTier?.id === 'III' && drop8.currentTier?.id === 'III'
      && drop8.rankInheritance?.dropped === 5, {
      prev: drop8.rankInheritance?.previousTier?.id,
      entry: drop8.rankInheritance?.entryTier?.id,
      current: drop8.currentTier?.id,
      dropped: drop8.rankInheritance?.dropped,
    });
    check('rank-inherited-claimable', drop8.tiers.find((t) => t.id === 'II')?.inherited === true
      && drop8.tiers.find((t) => t.id === 'II')?.claimable === true, drop8.tiers.find((t) => t.id === 'II'));

    const drop5 = rankOf(250 * 60);
    check('rank-v-to-zero', drop5.rankInheritance?.previousTier?.id === 'V'
      && drop5.rankInheritance?.entryTier?.id === '0' && drop5.currentTier?.id === '0', {
      prev: drop5.rankInheritance?.previousTier?.id,
      entry: drop5.rankInheritance?.entryTier?.id,
      current: drop5.currentTier?.id,
    });

    const drop2 = rankOf(100 * 60);
    check('rank-floor-zero', drop2.rankInheritance?.previousTier?.id === 'II'
      && drop2.rankInheritance?.entryTier?.id === '0' && drop2.currentTier?.id === '0', {
      prev: drop2.rankInheritance?.previousTier?.id,
      entry: drop2.rankInheritance?.entryTier?.id,
      current: drop2.currentTier?.id,
    });

    const fresh = rankOf(0);
    check('rank-new-player-zero', fresh.rankInheritance?.previousTier?.id === '0'
      && fresh.rankInheritance?.entryTier?.id === '0' && fresh.currentTier?.id === '0', {
      prev: fresh.rankInheritance?.previousTier?.id,
      entry: fresh.rankInheritance?.entryTier?.id,
      current: fresh.currentTier?.id,
    });

    // 6. VIII 加赠：超过 405 小时后每 9 小时 1 份，无上限，继承不算
    const atVIII = rankOf(405 * 60, '2026-D');
    check('rank-bonus-zero-at-viii', atVIII.rankBonus?.earned === 0 && atVIII.rankBonus?.remaining === 0, atVIII.rankBonus);
    const bonus1 = rankOf(414 * 60, '2026-D');
    check('rank-bonus-one-after-9h', bonus1.rankBonus?.earned === 1 && bonus1.rankBonus?.remaining === 1
      && bonus1.rankBonus?.minutesPerGift === 540, bonus1.rankBonus);
    const bonusMany = rankOf(405 * 60 + 90 * 60, '2026-D');
    check('rank-bonus-no-cap', bonusMany.rankBonus?.earned === 10 && bonusMany.rankBonus?.remaining === 10, bonusMany.rankBonus);

    const bonusData = rankData(414 * 60, '2026-D');
    const claimed = core.claimRankBonus(bonusData, '2026-D', seasonNow);
    check('rank-bonus-claim-ledger', claimed.ok === true && claimed.claimed === 1 && claimed.remaining === 0
      && bonusData.garden.challenges.rankBonus['2026-D'] === 1, {
      claimed,
      ledger: bonusData.garden.challenges.rankBonus,
    });
    const again = core.claimRankBonus(bonusData, '2026-D', seasonNow);
    check('rank-bonus-no-double-claim', again.ok === false && again.reason === 'nothing-left', again);

    const inheritedOnly = rankOf(405 * 60 + 9 * 60 - 1);
    check('rank-bonus-not-from-inheritance', inheritedOnly.rankInheritance?.entryTier?.id === 'III'
      && inheritedOnly.rankBonus?.earned === 0, {
      entry: inheritedOnly.rankInheritance?.entryTier?.id,
      bonus: inheritedOnly.rankBonus,
    });

    // 7. UI：上季 VIII 410h → 本赛季起始 III，低档标继承且可领
    ff.registry.activate('forest');
    await sleep(650);
    const base = ff.store.get();
    const seasonSessions = (hours, month = 9) => {
      const start = new Date(2026, month, 1, 8, 0, 0, 0).getTime();
      const count = Math.ceil(hours * 60 / 600);
      return Array.from({ length: count }, (_, i) => ({
        kind: 'focus',
        start: start + i * 60000,
        min: 600,
        completed: true,
      }));
    };
    const setData = (sessions) => ff.store.replace({
      ...base,
      sessions,
      garden: {
        ...(base.garden || {}),
        challenges: { records: {}, pending: [], rankBonus: {}, bestStreak: 0, bestStreakAt: 0 },
      },
    }, 'qa-r72-rules');
    const closeCenter = async () => {
      document.querySelector('.challenge-center-dialog .challenge-close')?.click();
      await sleep(220);
    };
    const openCenter = async () => {
      document.querySelector('[data-ref="challengeBtn"]')?.click();
      return waitFor(() => document.querySelector('.challenge-center-dialog'), 6000);
    };

    setData(seasonSessions(410));
    await sleep(500);
    const dlg = await openCenter();
    await sleep(300);
    const currentStep = dlg?.querySelector('.rank-step.is-current')?.textContent?.trim() || '';
    const inheritedSteps = dlg?.querySelectorAll('.rank-step.is-inherited').length || 0;
    const heroText = dlg?.querySelector('.challenge-rank-value')?.textContent || '';
    const row2 = dlg?.querySelector('[data-rank-claim="II"]')?.closest('.rank-row');
    const row2Text = row2?.textContent || '';
    const row2Btn = row2?.querySelector('button');
    check('ui-rank-entry-iii', currentStep === 'III', { currentStep, inheritedSteps });
    check('ui-rank-inherit-note', heroText.includes('起始 III') && heroText.includes('上季 VIII') && heroText.includes('掉 5 段'), heroText);
    check('ui-rank-inherited-row', inheritedSteps === 3 && row2Text.includes('继承段位')
      && row2Btn?.disabled === false && row2Btn?.textContent === '领取', {
      inheritedSteps,
      row2Text,
      row2Disabled: row2Btn?.disabled,
      row2TextBtn: row2Btn?.textContent,
    });
    check('ui-rank-no-protection', !dlg?.textContent.includes('保底保护'), dlg?.querySelector('.rank-list')?.textContent || '');
    await closeCenter();

    // 8. UI：本赛季 414h → 加赠 1 份、按钮可点
    setData(seasonSessions(414, 11));
    await sleep(500);
    const dlg3 = await openCenter();
    await sleep(300);
    const bonusBox = dlg3?.querySelector('.rank-bonus');
    const bonusBtn3 = bonusBox?.querySelector('[data-rank-bonus]');
    check('ui-rank-bonus-visible', Boolean(bonusBox)
      && (bonusBox.textContent || '').includes('已获 1 份')
      && (bonusBox.textContent || '').includes('待领 1 份'), bonusBox?.textContent || '');
    check('ui-rank-bonus-action', bonusBtn3?.disabled === false && bonusBtn3?.textContent === '领取一份', {
      text: bonusBtn3?.textContent,
      disabled: bonusBtn3?.disabled,
    });
    await closeCenter();

    setData([]);
    await sleep(450);
    const dlg2 = await openCenter();
    await sleep(250);
    const freshStep = dlg2?.querySelector('.rank-step.is-current')?.textContent?.trim() || '';
    const freshInherited = dlg2?.querySelectorAll('.rank-step.is-inherited').length || 0;
    const freshHero = dlg2?.querySelector('.challenge-rank-value')?.textContent || '';
    check('ui-new-player-zero', freshStep === '0' && freshInherited === 0 && freshHero.includes('起始 0'), {
      freshStep,
      freshInherited,
      freshHero,
    });
    await closeCenter();

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()

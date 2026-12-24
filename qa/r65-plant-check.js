(async () => {
  const plants = await import('app://local/data/plants.js');
  const data = await import('app://local/data/challenges.js');
  const core = await import('app://local/core/challenge-core.js');
  const gifts = await import('app://local/core/daily-gift.js');

  const checks = [];
  const check = (name, cond, detail) => checks.push({ name, ok: !!cond, detail: detail === undefined ? '' : detail });

  // 1) 所有挑战奖励物种必须存在，且必须是 special 赛季（节日/挑战专属，不进日常池）。
  const rewardIds = [];
  for (const def of data.CHALLENGE_DEFINITIONS) {
    for (const t of def.tiers || []) {
      const r = t.reward;
      if (r && r.type === 'plant' && r.speciesId) rewardIds.push(r.speciesId);
    }
  }
  const uniqRewards = [...new Set(rewardIds)];
  const missing = uniqRewards.filter((id) => !plants.plantById(id));
  check('reward-species-exist', missing.length === 0, missing);
  const notSpecial = uniqRewards.filter((id) => {
    const p = plants.plantById(id);
    return p && p.season !== 'special';
  });
  check('reward-species-special', notSpecial.length === 0, notSpecial);

  // 2) 挑战奖励不能出现在每日礼包池（否则绕开挑战即可白拿）。
  const collection = plants.PLANTS.map((p) => ({ speciesId: p.id, count: 1 }));
  const giftHit = [];
  for (const season of ['spring', 'summer', 'autumn', 'winter', 'special']) {
    const pools = gifts.giftPools(collection, season);
    for (const p of [...pools.flower, ...pools.tree]) {
      if (uniqRewards.includes(p.id)) giftHit.push(season + ':' + p.id);
    }
  }
  check('reward-excluded-from-gift', giftHit.length === 0, giftHit);

  // 3) 图鉴规模快照（新增/删除植物时同步；独角兽树 2.5.11 从花草改到树木）。
  const totals = {
    total: plants.PLANTS.length,
    special: plants.PLANTS.filter((p) => p.season === 'special').length,
    flower: plants.PLANTS.filter((p) => p.type === 'flower').length,
    tree: plants.PLANTS.filter((p) => p.type === 'tree').length,
    autumn: plants.PLANTS.filter((p) => p.season === 'autumn').length,
    winter: plants.PLANTS.filter((p) => p.season === 'winter').length,
  };
  check('plant-totals',
    totals.total === 186 && totals.special === 65 && totals.flower === 89
      && totals.tree === 97 && totals.autumn === 24 && totals.winter === 36, totals);

  // 4) 中秋/圣诞窗口口径（两周）与分钟累计。
  const ts = (y, m, d, h = 10) => new Date(y, m - 1, d, h, 0, 0, 0).getTime();
  const session = (start, min = 60) => ({ kind: 'focus', start, min, completed: true, taskTitle: '', tag: '' });

  const midSessions = [];
  for (let i = 0; i < 21; i += 1) midSessions.push(session(ts(2026, 9, 21, 10) + i * 3600000, 60));
  const mid = core.evaluateChallenge('mid-autumn', { sessions: midSessions, garden: {} }, ts(2026, 9, 24));
  check('mid-window-and-value', !!mid
    && mid.window.start === ts(2026, 9, 14, 0)
    && mid.window.end === new Date(2026, 8, 27, 23, 59, 59, 999).getTime()
    && mid.value === 1260 && mid.tiers[0].reward.speciesId === 'special_月饼树', mid && mid.value);

  const xmasSessions = [];
  for (let i = 0; i < 21; i += 1) xmasSessions.push(session(ts(2026, 12, 22, 10) + i * 3600000, 60));
  const xmasEval = core.evaluateChallenge('christmas', { sessions: xmasSessions, garden: {} }, ts(2026, 12, 24));
  check('xmas-window-and-value', !!xmasEval
    && xmasEval.window.start === ts(2026, 12, 15, 0)
    && xmasEval.value === 1260 && xmasEval.tiers[0].reward.speciesId === 'special_冬日香料',
  xmasEval && xmasEval.value);

  return {
    ok: checks.every((c) => c.ok),
    checks,
    rewardCount: uniqRewards.length,
    totals,
  };
})()

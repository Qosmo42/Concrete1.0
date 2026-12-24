(async () => {
  const plants = await import('app://local/data/plants.js');
  const data = await import('app://local/data/challenges.js');
  const core = await import('app://local/core/challenge-core.js');

  const checks = [];
  const check = (name, cond, detail) => checks.push({ name, ok: !!cond, detail: detail === undefined ? '' : detail });
  const ts = (y, m, d, h = 10, mi = 0) => new Date(y, m - 1, d, h, mi, 0, 0).getTime();
  const session = (start, min = 60) => ({ kind: 'focus', start, min, completed: true, taskTitle: '', tag: '' });
  const fresh = () => ({ sessions: [], garden: {}, challenge: {} });
  const hours = (base, n) => {
    const out = [];
    for (let i = 0; i < n; i += 1) out.push(session(base + i * 3600000, 60));
    return out;
  };

  // 1) 万圣节：窗口内达标 → 领取入队 → 记录写入
  const d1 = fresh();
  d1.sessions = hours(ts(2026, 10, 22, 9), 22);
  const r1 = core.claimTier(d1, 'halloween', 'I', ts(2026, 10, 23, 12));
  const st1 = (d1.garden && d1.garden.challenges) || {};
  check('claim-ok', r1.ok === true && r1.queued && r1.queued.speciesId === 'special_幽灵菇', r1.reason || '');
  check('claim-pending-pushed', (st1.pending || []).length === 1 && st1.pending[0].kind === 'plant', (st1.pending || []).length);
  check('claim-record-written', !!(st1.records && st1.records[r1.recordKey] && st1.records[r1.recordKey].status === 'claimed'), r1.recordKey);

  // 2) 重复领取必须拒绝且不重复入队
  const r2 = core.claimTier(d1, 'halloween', 'I', ts(2026, 10, 23, 12));
  check('claim-already', r2.ok === false && r2.reason === 'already' && (st1.pending || []).length === 1, r2.reason);

  // 3) 未达标拒绝
  const d2 = fresh();
  d2.sessions = hours(ts(2026, 10, 22, 9), 10);
  const r3 = core.claimTier(d2, 'halloween', 'I', ts(2026, 10, 23, 12));
  check('claim-not-achieved', r3.ok === false && r3.reason === 'not-achieved', r3.reason);

  // 4) 窗口结束后同年仍可补领
  const d3 = fresh();
  d3.sessions = hours(ts(2026, 10, 22, 9), 22);
  const r4 = core.claimTier(d3, 'halloween', 'I', ts(2026, 11, 20, 12));
  check('claim-after-window-same-year', r4.ok === true, r4.reason || 'ok');

  // 5) 跨年后进度清零，不可补领
  const d4 = fresh();
  d4.sessions = hours(ts(2026, 10, 22, 9), 22);
  const ev4 = core.evaluateChallenge('halloween', d4, ts(2027, 1, 5, 12));
  const r5 = core.claimTier(d4, 'halloween', 'I', ts(2027, 1, 5, 12));
  check('year-rollover-reset', ev4.value === 0 && ev4.periodKey === '2027' && r5.ok === false, [ev4.value, ev4.periodKey, r5.reason]);

  // 6) 队列满：领取应失败，且不能出现「已领取但奖励丢失」
  const d5 = fresh();
  d5.sessions = hours(ts(2026, 10, 22, 9), 22);
  d5.garden.challenges = { records: {}, pending: [] };
  for (let i = 0; i < 30; i += 1) {
    d5.garden.challenges.pending.push({ id: 'p' + i, kind: 'gift', giftCount: 1, challengeId: 'x', tierId: 'I', periodKey: '2026', recordKey: 'x:I', createdAt: 0 });
  }
  const r6 = core.claimTier(d5, 'halloween', 'I', ts(2026, 10, 23, 12));
  const ev6 = core.evaluateChallenge('halloween', d5, ts(2026, 10, 23, 12));
  const t6 = ev6.tiers.find((t) => t.id === 'I');
  check('queue-full-rejected', r6.ok === false && r6.reason === 'queue-full', r6.reason);
  check('queue-full-no-claimed-record', t6 && t6.claimed === false && d5.garden.challenges.pending.length === 30, t6 && t6.claimed);

  // 7) 入队的奖励能落到花园
  const d6 = fresh();
  d6.sessions = hours(ts(2026, 12, 20, 9), 13);
  const r7 = core.claimTier(d6, 'christmas', 'I', ts(2026, 12, 20, 22));
  const plant7 = core.beginRewardPlant(d6, r7.queued, ts(2026, 12, 20, 23));
  check('reward-planted', r7.ok === true && plant7.ok === true
    && d6.garden.current && d6.garden.current.speciesId === 'special_冬日香料'
    && d6.garden.current.mode === 'reward'
    && (d6.garden.challenges.pending || []).length === 0, plant7.reason || d6.garden.current.speciesId);

  // 8) 地里有作物时不再种（不丢队列项）
  const d7 = fresh();
  d7.sessions = hours(ts(2026, 12, 20, 9), 13);
  d7.garden.current = { speciesId: 'spring_粉橡树', plantedAt: ts(2026, 12, 19), minutes: 0, growMin: 100, deadlineAt: 0 };
  const r8 = core.claimTier(d7, 'christmas', 'I', ts(2026, 12, 20, 22));
  const p8 = core.beginRewardPlant(d7, r8.queued, ts(2026, 12, 20, 23));
  check('reward-plant-busy-keeps-queue', p8.ok === false && p8.reason === 'busy' && (d7.garden.challenges.pending || []).length === 1, p8.reason);

  // 9) 四个节日窗口都是 14 天（含首尾），且奖励 tier 数正确
  const fest = ['earth-day', 'mid-autumn', 'halloween', 'christmas'];
  const winRows = fest.map((id) => {
    const def = data.CHALLENGE_BY_ID.get(id);
    const w = core.challengeWindow(def, ts(2026, 12, 5, 12));
    return { id, days: Math.round((w.end - w.start + 1) / 86400000), tiers: def.tiers.length };
  });
  check('all-festivals-two-weeks', winRows.every((r) => r.days === 14), winRows);
  check('festival-tier-counts',
    winRows.find((r) => r.id === 'earth-day').tiers === 2
      && winRows.find((r) => r.id === 'mid-autumn').tiers === 2
      && winRows.find((r) => r.id === 'halloween').tiers === 1
      && winRows.find((r) => r.id === 'christmas').tiers === 3, winRows);

  // 10) 全部挑战奖励物种的美术资源存在（stage 全量）
  const rewardIds = [...new Set(data.CHALLENGE_DEFINITIONS.flatMap((dc) => (dc.tiers || [])
    .map((t) => (t.reward && t.reward.type === 'plant' ? t.reward.speciesId : null)).filter(Boolean)))];
  const artResults = [];
  for (const id of rewardIds) {
    const p = plants.plantById(id);
    if (!p) { artResults.push(id + ':missing-plant'); continue; }
    const files = [...(p.stages || []), p.art, p.withered].filter(Boolean);
    for (const f of files) {
      let ok = false;
      try {
        const res = await fetch('app://local/' + f.replace(/^\/+/, ''));
        ok = res.ok;
      } catch (e) { ok = false; }
      if (!ok) artResults.push(id + ':' + f);
    }
  }
  check('reward-art-exists', artResults.length === 0, artResults.slice(0, 8));

  // 11) 旧名别名仍可用（玩家存档兼容）
  check('legacy-alias-ghost-wood', !!plants.plantById('special_幽灵木')
    && plants.plantById('special_幽灵木').id === 'special_幽灵菇', '');

  return { ok: checks.every((c) => c.ok), total: checks.length, failed: checks.filter((c) => !c.ok), winRows, rewardCount: rewardIds.length };
})()

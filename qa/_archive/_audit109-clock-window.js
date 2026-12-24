/* R109 审计：夜猫子 / 早起之鸟三档阈值 + 「开始或结束落在时段内即整段有效」口径 */
(async () => {
  const ff = window.__ff;
  const store = ff.store;
  const core = await import('app://local/core/challenge-core.js');
  const defsMod = await import('app://local/data/challenges.js');

  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail: detail === undefined ? '' : detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const now = Date.now();
  const at = (y, m, d, h = 10, mi = 0) => new Date(y, m - 1, d, h, mi, 0, 0).getTime();
  const blank = () => {
    const d = JSON.parse(JSON.stringify(store.get()));
    d.sessions = [];
    d.garden = d.garden && typeof d.garden === 'object' ? d.garden : {};
    d.garden.collection = [];
    d.garden.current = null;
    d.garden.daily = null;
    d.garden.challenges = { records: {}, pending: [], bestStreak: 0, bestStreakAt: 0 };
    return d;
  };
  const sess = (start, min) => ({
    id: 's' + Math.random().toString(36).slice(2, 8),
    kind: 'focus', start, end: start + min * 60000, min, completed: true,
    taskId: null, taskTitle: 'QA', tag: 'QA',
  });
  const ev = (sessions, id, ref = now) => {
    const d = blank();
    d.sessions = sessions;
    return core.evaluateChallenge(id, d, ref);
  };

  try {
    // ---------- 阈值 ----------
    const night = defsMod.CHALLENGE_BY_ID.get('night-owl');
    const bird = defsMod.CHALLENGE_BY_ID.get('early-bird');
    check('night-tiers-60-120-180', night.tiers.map((t) => t.threshold).join(',') === [3600, 7200, 10800].join(','),
      night.tiers.map((t) => t.threshold / 60).join(','));
    check('bird-tiers-60-90-150', bird.tiers.map((t) => t.threshold).join(',') === [3600, 5400, 9000].join(','),
      bird.tiers.map((t) => t.threshold / 60).join(','));
    const weeks = defsMod.CHALLENGE_DEFINITIONS.find((d) => d.id === 'seven-petals').weeks.map((w) => w.hours);
    check('seven-petal-hours', weeks.join(',') === '7,10.5,14,17.5,21,24.5,28', weeks.join(','));
    check('seven-petal-one-tier-covering-weeks', defsMod.CHALLENGE_DEFINITIONS.find((d) => d.id === 'seven-petals').tiers.length === 1,
      defsMod.CHALLENGE_DEFINITIONS.find((d) => d.id === 'seven-petals').tiers.length);

    // ---------- 夜猫子：19:00–次日 05:00 ----------
    let r = ev([sess(at(2026, 7, 10, 20), 60)], 'night-owl');
    check('night-start-inside', r.value === 60, r.value);
    r = ev([sess(at(2026, 7, 10, 18, 30), 60)], 'night-owl');
    check('night-end-inside-cross-19', r.value === 60, r.value);
    r = ev([sess(at(2026, 7, 10, 15), 60)], 'night-owl');
    check('night-afternoon-out', r.value === 0, r.value);
    r = ev([sess(at(2026, 7, 10, 5), 60)], 'night-owl');
    check('night-start-at-5-excluded', r.value === 0, r.value);
    r = ev([sess(at(2026, 7, 10, 4), 60)], 'night-owl');
    check('night-end-at-5-included', r.value === 60, r.value);
    r = ev([sess(at(2026, 7, 10, 18), 120)], 'night-owl');
    check('night-whole-120-when-end-inside', r.value === 120, r.value);
    r = ev([sess(at(2026, 7, 10, 4, 30), 90)], 'night-owl');
    check('night-whole-90-when-start-inside', r.value === 90, r.value);
    r = ev([sess(at(2026, 8, 31, 23), 180)], 'night-owl');
    check('night-month-clip-60', r.value === 60, r.value);
    r = ev([sess(at(2026, 9, 1, 2), 60)], 'night-owl');
    check('night-sep-out', r.value === 0, r.value);
    r = ev([sess(at(2026, 7, 10, 20), 60), sess(at(2026, 7, 10, 18, 30), 60), sess(at(2026, 7, 12, 15), 60)],
      'night-owl');
    check('night-mixed-120', r.value === 120, r.value);

    // ---------- 早起之鸟：05:00–12:00 ----------
    r = ev([sess(at(2026, 4, 20, 11, 30), 30)], 'early-bird');
    check('bird-end-at-12-included', r.value === 30, r.value);
    r = ev([sess(at(2026, 4, 20, 12), 60)], 'early-bird');
    check('bird-start-at-12-excluded', r.value === 0, r.value);
    r = ev([sess(at(2026, 4, 20, 4, 30), 60)], 'early-bird');
    check('bird-whole-60-when-end-inside', r.value === 60, r.value);
    r = ev([sess(at(2026, 4, 20, 13), 60)], 'early-bird');
    check('bird-afternoon-out', r.value === 0, r.value);
    r = ev([sess(at(2026, 4, 20, 4), 180)], 'early-bird');
    check('bird-whole-180-when-end-inside', r.value === 180, r.value);
    r = ev([sess(at(2026, 4, 20, 5), 60)], 'early-bird');
    check('bird-start-at-5-included', r.value === 60, r.value);
    r = ev([sess(at(2026, 6, 1, 6), 60)], 'early-bird');
    check('bird-june-out', r.value === 0, r.value);

    // ---------- 文案 ----------
    const nc = defsMod.CHALLENGE_CONTENT['night-owl'].content;
    const bc = defsMod.CHALLENGE_CONTENT['early-bird'].content;
    check('night-copy-new-rule', nc.includes('开始') && nc.includes('结束') && nc.includes('整段') && nc.includes('60 / 120 / 180'), nc.slice(0, 60));
    check('bird-copy-new-rule', bc.includes('开始') && bc.includes('结束') && bc.includes('整段') && bc.includes('60 / 90 / 150'), bc.slice(0, 60));
    check('bird-copy-reward-names', bc.includes('许愿花') && bc.includes('星空树') && bc.includes('金翅膀'), '');
    const sc = defsMod.CHALLENGE_CONTENT['seven-petals'].content;
    check('seven-copy-hours', sc.includes('10.5') && sc.includes('17.5') && sc.includes('24.5') && sc.includes('28'), '');

    out.ok = out.errors.length === 0;
    out.total = out.checks.length;
    out.pass = out.checks.filter((c) => c.pass).length;
  } catch (e) {
    out.ok = false;
    out.errors.push({ name: 'exception', pass: false, detail: String(e && e.stack || e) });
  }
  return out;
})()

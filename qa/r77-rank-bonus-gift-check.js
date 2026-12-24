/* 段位 VIII 加赠：点击领取一份，实际开每日礼物并记账；不占 pending，不发第二次。 */
(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 6000) => {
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
    ff.registry.activate('forest');
    await sleep(500);
    const base = ff.store.get();
    const start = new Date('2026-12-02T08:00:00+08:00').getTime();
    // 42 × 10h = 420h，跨过 VIII 门槛 405h，应该正好 1 份加赠
    const sessions = Array.from({ length: 42 }, (_, i) => ({
      kind: 'focus', start: start + i * 600000, min: 600, completed: true,
    }));
    ff.store.replace({
      ...base,
      sessions,
      garden: {
        ...(base.garden || {}),
        challenges: { records: {}, pending: [], rankBonus: {}, bestStreak: 0, bestStreakAt: 0 },
        collection: [{ speciesId: 'winter_雪滴花', firstAt: start, lastAt: start, totalMin: 180, count: 1 }],
      },
    }, 'qa-r77-rank-bonus');
    await sleep(450);
    document.querySelector('[data-ref="challengeBtn"]')?.click();
    const center = await waitFor(() => document.querySelector('.challenge-center-dialog'));
    check('center-open', Boolean(center));
    await sleep(250);
    const btn = center?.querySelector('[data-rank-bonus]');
    check('bonus-button', Boolean(btn), btn?.textContent);
    const before = ff.store.get();
    const beforeCounts = (before.garden.collection || []).reduce((n, x) => n + (Number(x.count) || 0), 0);
    const beforePending = (before.garden.challenges.pending || []).length;
    // 固定抽到植物，避免随机空盒让这份 QA 抖动；空盒路径由 r77b 单独覆盖。
    const realRandom = Math.random;
    Math.random = () => 0.85;
    btn?.click();
    const gift = await waitFor(() => document.querySelector('.daily-gift-dialog'));
    Math.random = realRandom;
    await sleep(250);
    const after = ff.store.get();
    const afterCounts = (after.garden.collection || []).reduce((n, x) => n + (Number(x.count) || 0), 0);
    const bonusLedger = after.garden.challenges.rankBonus || {};
    check('gift-dialog-open', Boolean(gift), gift?.querySelector('.gift-kicker')?.textContent || '');
    check('ledger-one', bonusLedger['2026-D'] === 1, bonusLedger);
    check('collection-plus-one', afterCounts === beforeCounts + 1, { beforeCounts, afterCounts });
    check('pending-untouched', (after.garden.challenges.pending || []).length === beforePending, {
      beforePending, afterPending: (after.garden.challenges.pending || []).length,
    });
    gift?.querySelector('.gift-close')?.click();
    await sleep(500);
    const center2 = await waitFor(() => document.querySelector('.challenge-center-dialog'));
    check('center-reopen', Boolean(center2));
    await sleep(250);
    const bonusBox = center2?.querySelector('.rank-bonus');
    check('remaining-zero', Boolean(bonusBox) && (bonusBox.textContent || '').includes('待领 0 份')
      && !bonusBox.querySelector('[data-rank-bonus]'), bonusBox?.textContent || '');
    center2?.querySelector('.challenge-close')?.click();
    await sleep(150);
    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()

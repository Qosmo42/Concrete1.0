/* 段位 VIII 加赠：抽到空礼物盒也要消耗份数并记账，不能白开一次。 */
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
    }, 'qa-r77b-rank-bonus-empty');
    await sleep(450);
    document.querySelector('[data-ref="challengeBtn"]')?.click();
    const center = await waitFor(() => document.querySelector('.challenge-center-dialog'));
    check('center-open', Boolean(center));
    await sleep(250);
    const btn = center?.querySelector('[data-rank-bonus]');
    check('bonus-button', Boolean(btn), btn?.textContent);
    const before = ff.store.get();
    const beforeCounts = (before.garden.collection || []).reduce((n, x) => n + (Number(x.count) || 0), 0);
    const realRandom = Math.random;
    Math.random = () => 0.1;
    btn?.click();
    const gift = await waitFor(() => document.querySelector('.daily-gift-dialog'));
    Math.random = realRandom;
    await sleep(250);
    const after = ff.store.get();
    const afterCounts = (after.garden.collection || []).reduce((n, x) => n + (Number(x.count) || 0), 0);
    check('empty-dialog-open', Boolean(gift), gift?.querySelector('.gift-kicker')?.textContent || '');
    check('empty-kind', Boolean(gift?.querySelector('.gift-empty, .gift-none')) || /空的|空着/.test(gift?.textContent || ''), gift?.textContent?.slice(0, 80));
    check('ledger-one', after.garden.challenges.rankBonus?.['2026-D'] === 1, after.garden.challenges.rankBonus);
    check('collection-untouched', afterCounts === beforeCounts, { beforeCounts, afterCounts });
    gift?.querySelector('.gift-close')?.click();
    await sleep(500);
    const center2 = await waitFor(() => document.querySelector('.challenge-center-dialog'));
    check('center-reopen', Boolean(center2));
    await sleep(250);
    const box = center2?.querySelector('.rank-bonus');
    check('remaining-zero', Boolean(box) && (box.textContent || '').includes('待领 0 份') && !box.querySelector('[data-rank-bonus]'), box?.textContent || '');
    center2?.querySelector('.challenge-close')?.click();
    await sleep(150);
    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()

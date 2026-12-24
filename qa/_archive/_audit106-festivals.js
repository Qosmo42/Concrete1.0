/* 106 审计：四个节日挑战的卡片/详情/领取在改动后的窗口下是否自洽 */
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
  const core = await import('app://local/core/challenge-core.js');
  const defsMod = await import('app://local/data/challenges.js');

  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail: detail === undefined ? '' : detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };

  try {
    ff.registry.activate('forest');
    await sleep(600);
    const btn = document.querySelector('[data-ref="challengeBtn"]');
    check('challenge-button', !!btn, '');
    btn.click();
    const dlg = await waitFor(() => document.querySelector('.challenge-center-dialog'), 8000);
    await sleep(300);
    check('dialog-open', !!dlg, '');

    const cardOf = (id) => dlg.querySelector('[data-challenge-open="' + id + '"]')?.closest('.challenge-center-card') || null;
    const kickerOf = (id) => cardOf(id)?.querySelector('.challenge-center-kicker')?.textContent.trim() || '';
    const phaseOf = (id) => cardOf(id)?.getAttribute('data-phase') || '';

    // 卡片上的日期区间与定义一致
    check('card-range-halloween', kickerOf('halloween').includes('10月21日') && kickerOf('halloween').includes('11月3日'), kickerOf('halloween'));
    check('card-range-earth', kickerOf('earth-day').includes('4月11日') && kickerOf('earth-day').includes('4月24日'), kickerOf('earth-day'));
    check('card-range-mid', kickerOf('mid-autumn').includes('9月14日') && kickerOf('mid-autumn').includes('9月27日'), kickerOf('mid-autumn'));
    check('card-range-xmas', kickerOf('christmas').includes('12月15日') && kickerOf('christmas').includes('12月28日'), kickerOf('christmas'));

    // 今天是 2026-12-05：前三个已结束、圣诞未开放
    check('phase-ended-cards', phaseOf('halloween') === 'ended' && phaseOf('earth-day') === 'ended' && phaseOf('mid-autumn') === 'ended',
      [phaseOf('halloween'), phaseOf('earth-day'), phaseOf('mid-autumn')].join(','));
    check('phase-upcoming-xmas', phaseOf('christmas') === 'upcoming', phaseOf('christmas'));

    const xmasCard = cardOf('christmas');
    check('xmas-card-not-open-text', /未开放|等待开放/.test(xmasCard.textContent), '');
    const endedCard = cardOf('halloween');
    check('halloween-card-ended-text', /本期已结束/.test(endedCard.textContent), '');

    // 卡片摘要里不能出现旧日期
    const allText = dlg.textContent;
    const stale = ['10 月 28 日', '4 月 18 日', '9 月 21 日', '12 月 22 日'].filter((s) => allText.includes(s));
    check('no-stale-dates-in-cards', stale.length === 0, stale.join(','));

    // 详情页：说明文案是新窗口，且进度/状态正常
    cardOf('mid-autumn').querySelector('[data-challenge-open="mid-autumn"]').click();
    const detail = await waitFor(() => document.querySelector('.challenge-detail-dialog,.challenge-detail'), 6000);
    await sleep(250);
    check('detail-open', !!detail, '');
    if (detail) {
      const t = detail.textContent;
      check('detail-mid-new-window', t.includes('9 月 14 日') && t.includes('共两周'), '');
      check('detail-mid-rewards', t.includes('月饼树') && t.includes('云月树'), '');
      check('detail-no-stale', !t.includes('9 月 21 日'), '');
      const closeBtn = detail.querySelector('[data-close],.dialog-close,.modal-close');
      if (closeBtn) closeBtn.click();
      await sleep(200);
    }

    // 核心口径：未开放窗口下不能领取；窗口内可领取
    const base = JSON.parse(JSON.stringify(ff.store.get()));
    const mk = (data) => { data.sessions = []; data.garden = data.garden || {}; data.garden.challenges = { records: {}, pending: [], bestStreak: 0 }; return data; };
    const nowTs = Date.now();
    const dUp = mk(JSON.parse(JSON.stringify(base)));
    const upClaim = core.claimTier(dUp, 'christmas', 'I', nowTs);
    check('xmas-upcoming-cannot-claim', upClaim.ok === false && upClaim.reason === 'not-achieved', upClaim.reason);

    const dIn = mk(JSON.parse(JSON.stringify(base)));
    const t0 = new Date(2026, 11, 16, 9, 0).getTime();
    dIn.sessions = [{ id: 'qa1', kind: 'focus', start: t0, end: t0 + 12 * 3600000, min: 12 * 60, completed: true }];
    const inClaim = core.claimTier(dIn, 'christmas', 'I', new Date(2026, 11, 16, 23, 0).getTime());
    check('xmas-in-window-can-claim', inClaim.ok === true, inClaim.reason);

    // 定义自检：四个节日都各两周、结束日未变
    const expect = { halloween: [[10, 21], [11, 3]], 'earth-day': [[4, 11], [4, 24]], 'mid-autumn': [[9, 14], [9, 27]], christmas: [[12, 15], [12, 28]] };
    const bad = [];
    for (const [id, [s, e]] of Object.entries(expect)) {
      const def = defsMod.CHALLENGE_BY_ID.get(id);
      if (JSON.stringify(def.window.start) !== JSON.stringify(s) || JSON.stringify(def.window.end) !== JSON.stringify(e)) {
        bad.push(id + ':' + def.window.start + '~' + def.window.end);
      }
    }
    check('defs-two-weeks', bad.length === 0, bad.join(','));

    out.ok = out.errors.length === 0;
    out.passed = out.checks.filter((c) => c.pass).length;
    out.total = out.checks.length;
  } catch (err) {
    out.errors.push({ name: 'exception', detail: String(err && err.stack || err) });
    out.ok = false;
  }
  console.log('EVAL_RESULT ' + JSON.stringify(out));
})();

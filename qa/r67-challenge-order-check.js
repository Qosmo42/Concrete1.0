/* -67 挑战中心：组内按年度时间排序；筛选「可领」改为「有可领」；旧 completed 字段物理清理。 */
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
    ff.registry.activate('forest');
    await sleep(700);
    const btn = document.querySelector('[data-ref="challengeBtn"]');
    check('challenge-button', !!btn, '');
    btn.click();
    const dlg = await waitFor(() => document.querySelector('.challenge-center-dialog'), 8000);
    await sleep(250);

    const groupIds = (key) => {
      const section = dlg && dlg.querySelector('.challenge-group[data-group="' + key + '"]');
      if (!section) return [];
      return [...section.querySelectorAll('[data-challenge-open]')].map(b => b.getAttribute('data-challenge-open'));
    };
    const active = groupIds('active');
    const ended = groupIds('ended');
    const upcoming = groupIds('upcoming');
    // 期望值按「今天=2026-12-05」快照；跨月/跨年后需同步（monthly-lucky 11 月结束、four-oaks 常驻进行中）。
    check('active-annual-order', JSON.stringify(active) === JSON.stringify([
      'seven-petals', 'catalog', 'four-oaks', 'cumulative', 'streak',
    ]), active);
    check('ended-annual-order', JSON.stringify(ended) === JSON.stringify([
      'money', 'early-bird', 'earth-day', 'night-owl', 'mid-autumn', 'monthly-lucky', 'halloween',
    ]), ended);
    check('upcoming-annual-order', JSON.stringify(upcoming) === JSON.stringify(['christmas']), upcoming);

    const filterLabel = dlg && dlg.querySelector('.challenge-filter-btn[data-filter="claimable"]');
    check('claim-filter-label', (filterLabel && filterLabel.textContent.trim() || '').startsWith('有可领'), filterLabel && filterLabel.textContent.trim());
    check('claim-filter-hint', !!(filterLabel && filterLabel.title.includes('按有可领档位') && filterLabel.title.includes('可领档位')), filterLabel && filterLabel.title);

    const raw0 = await window.ff.loadStore();
    const raw = JSON.parse(raw0.data);
    if (!raw.garden) raw.garden = {};
    if (!raw.garden.challenges) raw.garden.challenges = {};
    raw.garden.challenges.completed = { qa_legacy: Date.now() };
    await window.ff.saveStore(JSON.stringify(raw, null, 2));
    await ff.store.load();
    await sleep(900);
    const raw1 = await window.ff.loadStore();
    const parsed1 = JSON.parse(raw1.data);
    const hasCompleted = !!(parsed1.garden && parsed1.garden.challenges
      && Object.prototype.hasOwnProperty.call(parsed1.garden.challenges, 'completed'));
    check('legacy-completed-physical-clean', !hasCompleted, { hasCompleted });

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()

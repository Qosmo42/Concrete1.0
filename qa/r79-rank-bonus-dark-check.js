/* 段位 VIII 加赠在深色主题下的可读性与窄窗布局。 */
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
  const prevTheme = document.documentElement.dataset.theme;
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
      },
    }, 'qa-r79-rank-bonus-dark');
    await sleep(450);
    document.documentElement.dataset.theme = 'dark';
    document.querySelector('[data-ref="challengeBtn"]')?.click();
    const dlg = await waitFor(() => document.querySelector('.challenge-center-dialog'));
    await sleep(350);
    const box = dlg?.querySelector('.rank-bonus');
    const strong = box?.querySelector('.rank-bonus-copy strong');
    const btn = box?.querySelector('[data-rank-bonus]');
    const bs = box ? getComputedStyle(box) : null;
    const ss = strong ? getComputedStyle(strong) : null;
    const br = box?.getBoundingClientRect();
    const dr = dlg?.getBoundingClientRect();
    check('dark-bonus-visible', Boolean(box), box?.textContent || '');
    check('dark-bonus-bg', Boolean(bs) && /rgba\(72,\s*55,\s*29/.test(bs.backgroundImage), bs?.backgroundImage);
    check('dark-bonus-strong-color', ss?.color === 'rgb(241, 215, 158)', ss?.color);
    check('dark-bonus-inside-dialog', Boolean(br && dr) && br.left >= dr.left - 1 && br.right <= dr.right + 1, {
      box: br && { left: br.left, right: br.right }, dialog: dr && { left: dr.left, right: dr.right },
    });
    check('dark-bonus-button-visible', Boolean(btn) && (btn.getBoundingClientRect().width || 0) > 0, btn?.textContent);
    dlg?.querySelector('.challenge-close')?.click();
    await sleep(220);
    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  } finally {
    if (prevTheme) document.documentElement.dataset.theme = prevTheme;
  }
  return out;
})()

/* 统计页合并阶段回顾：单一报表、无视图切换；回顾只保留植物/每日一句/小结/记录。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 12000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(120);
    }
    return null;
  };
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  let base = null;
  try {
    await waitFor(() => registry.activeId, 15000);
    await sleep(1200);
    base = JSON.parse(JSON.stringify(store.get()));
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0).getTime();
    const key = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    store.replace({
      ...base,
      sessions: [{ start, end: start + 50 * 60000, min: 50, kind: 'focus', taskId: null, taskTitle: '整理方案', taskTag: '工作', completed: true }],
      diary: { [key]: { mood: '🌿', note: '今天把方案骨架搭完。' } },
      settings: {
        ...base.settings,
        ui: { ...base.settings.ui, statsView: 'data', statsScope: 'week', statsAnchor: key, statsTagFilter: '', statsTaskFilter: '' },
      },
    }, 'qa-stats-merge-seed');
    registry.activate('pomodoro');
    await sleep(500);
    registry.activate('stats');
    await waitFor(() => document.querySelector('.stats-page'), 8000);
    await sleep(900);

    check('two stats views removed', !document.querySelector('.stats-view-tabs'), document.querySelector('.stats-view-tabs'));
    check('review pane removed', !document.querySelector('[data-ref="reviewPane"]'), document.querySelector('[data-ref="reviewPane"]'));
    check('nav has no weekly', !document.querySelector('.nav-item[data-id="weekly"], [data-nav="weekly"]'));
    check('data pane visible', !document.querySelector('[data-ref="dataPane"]').hidden);
    const weekly = document.querySelector('.weekly-page.is-review-only');
    check('review mounted in same report', !!weekly);
    check('review has no own range select', !!weekly && !weekly.querySelector('[data-ref="range"]'));
    check('share button present', !!weekly?.querySelector('[data-act="share"]'));
    check('plants card visible', !!weekly?.querySelector('.wk-plants') && getComputedStyle(weekly.querySelector('.wk-plants')).display !== 'none');
    check('diary card visible', !!weekly?.querySelector('.wk-diary') && getComputedStyle(weekly.querySelector('.wk-diary')).display !== 'none');
    check('duplicate chart hidden', getComputedStyle(weekly.querySelector('.wk-chart')).display === 'none');
    check('duplicate tasks hidden', getComputedStyle(weekly.querySelector('.wk-tasks')).display === 'none');
    check('duplicate tags hidden', getComputedStyle(weekly.querySelector('.wk-tags-card')).display === 'none');
    check('no weekly h1', !weekly.querySelector('h1'));

    weekly.querySelector('[data-act="share"]').click();
    await sleep(500);
    check('review share opens', !!document.querySelector('.share-mask'));
    document.querySelector('.share-mask [data-a="close"]')?.click();

    out.ok = out.errors.length === 0;
  } catch (e) {
    out.errors.push(String(e && e.stack || e));
    out.ok = false;
  } finally {
    if (base) {
      try { store.replace(base, 'qa-stats-merge-restore'); } catch (e) { }
    }
  }
  return out;
})()

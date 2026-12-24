/* r128 边界：上期有专注记录但全部中止时，完成率对比不能写成“上期无记录”。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 12000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(100);
    }
    return null;
  };
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => out.checks.push({ name, pass: Boolean(pass), detail: detail == null ? '' : String(detail) });
  let base = null;
  try {
    base = JSON.parse(JSON.stringify(store.get()));
    store.replace({}, 'qa-r128-edge-reset');
    await sleep(200);
    const now = new Date();
    const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const at = (offsetDay, h) => day0 + offsetDay * 86400000 + h * 3600000;
    const mk = (id, ts, completed) => ({
      id, start: ts, end: ts + 25 * 60000, min: 25, mode: 'pomodoro', kind: 'focus',
      taskId: null, taskTitle: '边界任务', tag: '测试', completed,
    });
    store.commit('qa-r128-edge-seed', (d) => {
      d.sessions.push(mk('edge-cur', at(0, 9), true));
      d.sessions.push(mk('edge-prev1', at(-36, 8), false));
      d.sessions.push(mk('edge-prev2', at(-35, 8), false));
      d.settings.ui.statsScope = 'month';
      d.settings.ui.statsAnchor = '';
      d.settings.ui.statsView = 'data';
      d.settings.ui.statsTagFilter = '';
      d.settings.ui.statsTaskFilter = '';
    });
    registry.setEnabled('stats', true);
    registry.activate('stats');
    const page = await waitFor(() => document.querySelector('.stats-page'), 8000);
    if (!page) throw new Error('统计页没有挂载');
    await sleep(800);
    const rateSub = page.querySelector('[data-ref="kpiRateSub"]').textContent;
    const daysSub = page.querySelector('[data-ref="kpiDaysSub"]').textContent;
    const insight = page.querySelector('[data-ref="insightText"]').textContent;
    out.debug = {
      period: page.querySelector('[data-ref="periodLabel"]').textContent,
      sessions: (store.get().sessions || []).map(s => ({ id: s.id, start: new Date(s.start).toString(), completed: s.completed })),
      kpis: [...page.querySelectorAll('.kpi-value')].map(x => x.textContent),
    };
    check('完成率对比识别上期有记录', /\+100 个百分点/.test(rateSub) && !/上期无记录/.test(rateSub), rateSub);
    check('有记录天数对比为减少 1 天', /-1 天/.test(daysSub) && !/上期无记录/.test(daysSub), daysSub);
    check('结论按上期同期比较', /较上期同期少 25 分钟/.test(insight), insight);
    out.ok = out.checks.every(c => c.pass);
  } catch (e) {
    out.errors.push(String(e && e.stack || e));
  } finally {
    if (base) {
      try { store.replace(base, 'qa-r128-edge-restore'); } catch (e) { }
    }
  }
  return out;
})()

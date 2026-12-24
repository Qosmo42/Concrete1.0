/* r128 统计页空数据：不报错、各模块给出空态，年视图仍可打开。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => out.checks.push({ name, pass: Boolean(pass), detail: detail == null ? '' : String(detail) });
  let base = null;
  try {
    base = JSON.parse(JSON.stringify(store.get()));
    store.replace({}, 'qa-r128-empty-reset');
    await sleep(250);
    store.commit('qa-r128-empty-ui', (d) => {
      d.settings.ui.statsScope = 'week';
      d.settings.ui.statsAnchor = '';
      d.settings.ui.statsTagFilter = '';
      d.settings.ui.statsTaskFilter = '';
      d.settings.ui.statsView = 'data';
    });
    registry.setEnabled('stats', true);
    registry.activate('stats');
    await sleep(900);
    const page = document.querySelector('.stats-page');
    check('空数据仍挂载统计页', !!page, '');
    check('KPI 全为 0 / 完成率显示 —', page.querySelector('[data-ref="kpiMin"]').textContent === '0'
      && page.querySelector('[data-ref="kpiCount"]').textContent === '0'
      && page.querySelector('[data-ref="kpiRate"]').textContent === '—', '');
    check('热力图年度汇总为空态', /还没有记录/.test(page.querySelector('[data-ref="heatSum"]').textContent), page.querySelector('[data-ref="heatSum"]').textContent);
    check('趋势图为空态提示', !!page.querySelector('.bars-hint'), page.querySelector('.bars-hint') ? page.querySelector('.bars-hint').textContent : 'missing');
    check('占比图为空态', !!page.querySelector('.donut-empty'), page.querySelector('.donut-empty') ? page.querySelector('.donut-empty').textContent : 'missing');
    check('任务分布为空态', !!page.querySelector('.dist-card .empty'), page.querySelector('.dist-card .empty') ? page.querySelector('.dist-card .empty').textContent : 'missing');
    check('时段分布仍为四段', page.querySelectorAll('.slot-row').length === 4, page.querySelectorAll('.slot-row').length);
    page.querySelector('.stats-scope-seg button[data-sc="year"]').click();
    await sleep(400);
    check('空数据年视图可打开', page.querySelector('[data-ref="yearCompare"]').hidden === false
      && page.querySelectorAll('.year-compare-row').length === 5, page.querySelectorAll('.year-compare-row').length);
    out.ok = out.checks.every(c => c.pass);
  } catch (e) {
    out.errors.push(String(e && e.stack || e));
  } finally {
    if (base) {
      try { store.replace(base, 'qa-r128-empty-restore'); } catch (e) { }
    }
  }
  return out;
})()

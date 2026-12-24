/* r128 统计页信息架构：热力图置顶 + 单一时间范围 + 全页联动 + 年视图对比。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 15000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(100);
    }
    return null;
  };
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: Boolean(pass), detail: detail == null ? '' : String(detail) });
  };
  let base = null;
  try {
    base = JSON.parse(JSON.stringify(store.get()));
    store.replace({}, 'qa-r128-stats-reset');
    await sleep(250);
    const now = new Date();
    const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const at = (offsetDay, h, min) => day0 + offsetDay * 86400000 + h * 3600000 + min * 60000;
    const mk = (id, ts, min, task, tag, completed = true) => ({
      id, start: ts, end: ts + min * 60000, min, mode: 'pomodoro', kind: 'focus',
      taskId: null, taskTitle: task, tag, completed,
    });
    store.commit('qa-r128-stats-seed', (d) => {
      d.tasks.push({ id: 'qaPaper', title: '改论文第三节', tag: '论文', done: false, createdAt: Date.now(), doneAt: null, estPomodoros: 4, note: '' });
      d.tasks.push({ id: 'qaExp', title: '做催化剂实验', tag: '实验', done: false, createdAt: Date.now(), doneAt: null, estPomodoros: 4, note: '' });
      d.sessions.push(mk('qa1', at(0, 9, 15), 50, '改论文第三节', '论文'));
      d.sessions.push(mk('qa2', at(0, 10, 30), 25, '做催化剂实验', '实验'));
      d.sessions.push(mk('qa3', at(-1, 14, 0), 50, '改论文第三节', '论文'));
      d.sessions.push(mk('qa4', at(-4, 20, 0), 25, '做催化剂实验', '实验', false));
      d.sessions.push(mk('qa5', at(-11, 15, 0), 50, '改论文第三节', '论文'));
      d.sessions.push(mk('qa6', at(-40, 19, 0), 50, '做催化剂实验', '实验'));
      d.sessions.push(mk('qa7', at(-200, 10, 0), 100, '改论文第三节', '论文'));
      d.settings.ui.statsScope = 'week';
      d.settings.ui.statsAnchor = '';
      d.settings.ui.statsTagFilter = '';
      d.settings.ui.statsTaskFilter = '';
      d.settings.ui.statsView = 'data';
      d.settings.ui.statsDonutGroup = 'tag';
    });
    const y = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    store.commit('qa-r128-anchor', (d) => { d.settings.ui.statsAnchor = y + '-' + mm + '-' + dd; });
    registry.setEnabled('stats', true);
    registry.activate('stats');
    const page = await waitFor(() => document.querySelector('.stats-page'), 8000);
    if (!page) throw new Error('统计页没有挂载');
    await sleep(900);

    const heat = page.querySelector('.stats-heat-card');
    const scope = page.querySelector('.stats-scope');
    const kpis = page.querySelector('.stats-kpis');
    const heatTop = heat && scope && kpis
      ? heat.getBoundingClientRect().top < scope.getBoundingClientRect().top
        && scope.getBoundingClientRect().top < kpis.getBoundingClientRect().top
      : false;
    check('热力图排在时间范围与 KPI 之前', heatTop, heat ? heat.getBoundingClientRect().top : 'missing');

    const activeScope = page.querySelector('.stats-scope-seg .is-active');
    check('默认时间粒度为周', activeScope && activeScope.dataset.sc === 'week', activeScope ? activeScope.textContent : '');
    check('默认趋势为 7 根柱', page.querySelectorAll('.stats-bars .bar-col').length === 7, page.querySelectorAll('.stats-bars .bar-col').length);
    check('旧的多套范围按钮已移除', !page.querySelector('[data-ref="donutRange"]') && !page.querySelector('[data-ref="slotRange"]') && !page.querySelector('[data-ref="distRange"]'), 'donutRange/slotRange/distRange');
    check('热力图年份选择为当前年', page.querySelector('[data-ref="heatYear"]').value === String(y), page.querySelector('[data-ref="heatYear"]').value);
    const currentHalf = now.getMonth() < 6 ? 'h1' : 'h2';
    const halfFirst = currentHalf === 'h1' ? new Date(y, 0, 1) : new Date(y, 6, 1);
    const halfLast = currentHalf === 'h1' ? new Date(y, 5, 30) : new Date(y, 11, 31);
    const halfDays = Math.round((halfLast - halfFirst) / 86400000) + 1;
    check('热力图提供上半年 / 下半年', page.querySelectorAll('[data-ref="heatHalf"] button').length === 2
      && page.querySelector('[data-ref="heatHalf"] .is-active')?.dataset.half === currentHalf, currentHalf);
    check('当前半年有 ' + halfDays + ' 个可点日期格', page.querySelectorAll('.heat-cell[data-key]').length === halfDays, page.querySelectorAll('.heat-cell[data-key]').length);
    const halfMonths = [...page.querySelectorAll('.heat-month')].map(x => x.textContent).filter(Boolean);
    check('半年热力图只列本半年月份', currentHalf === 'h1'
      ? halfMonths.includes('1月') && halfMonths.includes('6月') && !halfMonths.includes('12月')
      : halfMonths.includes('7月') && halfMonths.includes('12月') && !halfMonths.includes('1月'), halfMonths.join(','));

    const yearSelect = page.querySelector('[data-ref="heatYear"]');
    yearSelect.value = String(y - 1);
    yearSelect.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(450);
    check('年份下拉可回看往年热力图', page.querySelector('[data-ref="heatYear"]').value === String(y - 1)
      && page.querySelector('[data-ref="heatSum"]').textContent.startsWith((y - 1) + ' 年 · '), page.querySelector('[data-ref="heatSum"]').textContent);
    check('回看往年不改全页时间范围', page.querySelector('.stats-scope-seg .is-active').dataset.sc === 'week', page.querySelector('.stats-scope-seg .is-active').dataset.sc);
    yearSelect.value = String(y);
    yearSelect.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(450);

    page.querySelector('[data-ref="heatHalf"] button[data-half="h1"]').click();
    await sleep(400);
    const h1Days = Math.round((new Date(y, 5, 30) - new Date(y, 0, 1)) / 86400000) + 1;
    check('切到上半年后区间正确', /上半年/.test(page.querySelector('[data-ref="heatSum"]').textContent)
      && page.querySelectorAll('.heat-cell[data-key]').length === h1Days, page.querySelector('[data-ref="heatSum"]').textContent);
    page.querySelector('[data-ref="heatHalf"] button[data-half="h2"]').click();
    await sleep(400);
    check('半年选择写入存档', store.get().settings.ui.statsHeatHalf === 'h2'
      && store.get().settings.ui.statsHeatYear === y, JSON.stringify(store.get().settings.ui.statsHeatHalf) + '/' + store.get().settings.ui.statsHeatYear);

    const heatSum = page.querySelector('[data-ref="heatSum"]').textContent;
    check('热力图头部有年度汇总', /年.*天有记录.*共/.test(heatSum), heatSum);

    const kpiMin = () => page.querySelector('[data-ref="kpiMin"]').textContent;
    const beforeFilter = kpiMin();
    const tagSelect = page.querySelector('[data-ref="filterTag"]');
    tagSelect.value = '论文';
    tagSelect.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(500);
    const afterFilter = kpiMin();
    check('标签筛选联动 KPI', Number(afterFilter) > 0 && Number(afterFilter) < Number(beforeFilter), beforeFilter + ' -> ' + afterFilter);
    page.querySelector('[data-ref="filterClear"]').click();
    await sleep(400);

    const monthBtn = page.querySelector('.stats-scope-seg button[data-sc="month"]');
    monthBtn.click();
    await sleep(400);
    check('月粒度趋势按当月天数分桶', page.querySelectorAll('.stats-bars .bar-col').length === new Date(y, now.getMonth() + 1, 0).getDate(), page.querySelectorAll('.stats-bars .bar-col').length);
    const barBottoms = [...page.querySelectorAll('.stats-bars .bar-fill')].map(x => Math.round(x.getBoundingClientRect().bottom));
    check('趋势图所有柱子底部齐平', barBottoms.length > 0 && Math.max(...barBottoms) - Math.min(...barBottoms) <= 1, Math.min(...barBottoms) + '-' + Math.max(...barBottoms));
    check('月粒度下占比中心跟随范围', /本月专注|当月专注/.test(page.querySelector('.donut-center').textContent), page.querySelector('.donut-center').textContent);

    page.querySelector('.stats-scope-seg button[data-sc="year"]').click();
    await sleep(500);
    check('年粒度趋势 12 个月', page.querySelectorAll('.stats-bars .bar-col').length === 12, page.querySelectorAll('.stats-bars .bar-col').length);
    check('年视图出现历年对比', page.querySelector('[data-ref="yearCompare"]').hidden === false, page.querySelector('[data-ref="yearCompare"]').hidden);
    check('历年对比为 5 行', page.querySelectorAll('.year-compare-row').length === 5, page.querySelectorAll('.year-compare-row').length);

    const yesterday = new Date(day0 - 86400000);
    const yKey = y + '-' + String(yesterday.getMonth() + 1).padStart(2, '0') + '-' + String(yesterday.getDate()).padStart(2, '0');
    const cell = page.querySelector('.heat-cell[data-key="' + yKey + '"]');
    if (cell) cell.click();
    await sleep(450);
    check('点热力图可下钻到当天', page.querySelector('.stats-scope-seg .is-active').dataset.sc === 'day'
      && /日 · 周/.test(page.querySelector('[data-ref="periodLabel"]').textContent)
      && page.querySelector('[data-ref="periodLabel"]').textContent.includes(String(yesterday.getDate())), page.querySelector('[data-ref="periodLabel"]').textContent);
    check('下钻后 KPI 标题跟随当日', /当日|今日/.test(page.querySelector('[data-ref="kpiLabel"]').textContent), page.querySelector('[data-ref="kpiLabel"]').textContent);

    const prevLabel = page.querySelector('[data-ref="periodLabel"]').textContent;
    page.querySelector('[data-ref="periodPrev"]').click();
    await sleep(350);
    check('上一段按钮能翻页', page.querySelector('[data-ref="periodLabel"]').textContent !== prevLabel, page.querySelector('[data-ref="periodLabel"]').textContent);

    page.querySelector('[data-ref="todayBtn"]').click();
    await sleep(350);
    check('回到今天恢复当天', /今日专注/.test(page.querySelector('[data-ref="kpiLabel"]').textContent), page.querySelector('[data-ref="kpiLabel"]').textContent);

    const lightBg = getComputedStyle(page.querySelector('.stats-heat-card')).backgroundColor;
    check('热力图卡片有可见底色', lightBg !== 'rgba(0, 0, 0, 0)', lightBg);
    out.ok = out.checks.every(c => c.pass);
  } catch (e) {
    out.errors.push(String(e && e.stack || e));
  } finally {
    if (base) {
      try { store.replace(base, 'qa-r128-stats-restore'); } catch (e) { }
    }
  }
  return out;
})()

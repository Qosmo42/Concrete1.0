/* r129 统计页合并阶段回顾：单一报表 + 全局范围联动 + 每日一句范围过滤 + 分享图无每日一句。 */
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
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: Boolean(pass), detail: detail == null ? '' : String(detail) });
  };
  let base = null;
  try {
    base = JSON.parse(JSON.stringify(store.get()));
    store.replace({}, 'qa-r129-review-reset');
    await sleep(220);
    const now = new Date();
    const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const keyOf = (ts) => {
      const d = new Date(ts);
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    };
    store.commit('qa-r129-review-seed', (d) => {
      d.settings.ui.statsScope = 'month';
      d.settings.ui.statsAnchor = keyOf(day0);
      d.settings.ui.statsTagFilter = '';
      d.settings.ui.statsTaskFilter = '';
      d.settings.ui.statsView = 'data';
      d.tasks.push({ id: 'qa-r129-a', title: '改论文第三节', tag: '论文', done: false, createdAt: Date.now(), doneAt: null, estPomodoros: 8, note: '' });
      d.tasks.push({ id: 'qa-r129-b', title: '做催化剂实验', tag: '实验', done: false, createdAt: Date.now(), doneAt: null, estPomodoros: 8, note: '' });
      let n = 0;
      for (let off = 0; off < 80; off++) {
        const start = day0 - off * 86400000 + 10 * 3600000;
        d.sessions.push({
          id: 'qa-r129-s' + (n++), start, end: start + 50 * 60000, min: 50,
          mode: 'pomodoro', kind: 'focus', taskId: off % 2 ? 'qa-r129-a' : 'qa-r129-b',
          taskTitle: off % 2 ? '改论文第三节' : '做催化剂实验', tag: off % 2 ? '论文' : '实验', completed: off % 7 !== 0,
        });
      }
      const moods = ['🌿', '☕', '🌱', '🍃', '☀️', '🌙', '🫧'];
      for (let off = 0; off < 80; off++) {
        d.diary[keyOf(day0 - off * 86400000)] = {
          mood: moods[off % moods.length],
          note: '第 ' + off + ' 天的每日一句，只在当前统计范围里出现。',
        };
      }
    });
    registry.setEnabled('stats', false);
    registry.setEnabled('stats', true);
    registry.activate('stats');
    const page = await waitFor(() => document.querySelector('.stats-page'));
    if (!page) throw new Error('统计页没有挂载');
    await sleep(900);

    check('旧的双 tab 已移除', !page.querySelector('.stats-view-tabs') && !page.querySelector('.stats-review-pane'), page.querySelector('.stats-view-tabs'));
    check('页头保留阶段回顾锚点', !!page.querySelector('[data-ref="reviewJump"]'), page.querySelector('[data-ref="reviewJump"]')?.textContent);
    const host = page.querySelector('[data-ref="reviewHost"]');
    check('阶段回顾作为连续报表挂在统计页底部', !!host && !!host.querySelector('.weekly-page.is-review-only'), host ? host.children.length : 'missing');
    check('阶段回顾不再有独立范围选择器', !host.querySelector('[data-ref="range"]') && !host.querySelector('.wk-embed-bar'), host.querySelector('[data-ref="range"]'));

    const heatCard = page.querySelector('.stats-heat-card');
    const reviewPage = host.querySelector('.weekly-page');
    if (heatCard && reviewPage) {
      const a = heatCard.getBoundingClientRect();
      const b = reviewPage.getBoundingClientRect();
      check('阶段回顾与上方统计卡片同宽', Math.abs(a.left - b.left) < 1 && Math.abs(a.width - b.width) < 1, Math.round(a.left) + '/' + Math.round(a.width) + ' vs ' + Math.round(b.left) + '/' + Math.round(b.width));
    } else {
      check('阶段回顾与上方统计卡片同宽', false, 'missing card');
    }
    const noteRect = host.querySelector('.wk-note')?.getBoundingClientRect();
    const lastRect = host.querySelector('.wk-last')?.getBoundingClientRect();
    check('一句话小结与记录明细并排', !!noteRect && !!lastRect && noteRect.left < lastRect.left && Math.abs(noteRect.top - lastRect.top) < 2, noteRect && lastRect ? Math.round(noteRect.left) + ',' + Math.round(noteRect.top) + ' / ' + Math.round(lastRect.left) + ',' + Math.round(lastRect.top) : 'missing');

    const headRange = host.querySelector('.wk-review-range');
    check('阶段回顾标题跟随统计页范围', /2026年12月/.test(headRange?.textContent || ''), headRange?.textContent);
    const monthRows = host.querySelectorAll('.wk-diary-row').length;
    check('每日一句按本月范围过滤（7 天）', monthRows === 7, monthRows);
    const diaryText = host.querySelector('.wk-diary-list')?.textContent || '';
    check('范围外每日一句不出现', !/11月30日|第 30 天/.test(diaryText), diaryText.slice(0, 80));
    const monthLast = host.querySelectorAll('.wk-last-row').length;
    check('记录明细按本月范围过滤', monthLast > 0 && monthLast <= 31, monthLast);

    // 切到季：范围、每日一句、记录明细应该一起变
    page.querySelector('.stats-scope-seg button[data-sc="quarter"]').click();
    await sleep(600);
    const quarterRows = host.querySelectorAll('.wk-diary-row').length;
    const quarterLast = host.querySelectorAll('.wk-last-row').length;
    check('切到季后每日一句条目增加', quarterRows > monthRows, monthRows + ' -> ' + quarterRows);
    check('切到季后记录明细增加', quarterLast > monthLast, monthLast + ' -> ' + quarterLast);
    const diaryList = host.querySelector('.wk-diary-list');
    check('每日一句卡片内可滚动', diaryList.scrollHeight > diaryList.clientHeight + 2, diaryList.scrollHeight + '/' + diaryList.clientHeight);
    check('记录明细卡片内可滚动', host.querySelector('.wk-last-list').scrollHeight > host.querySelector('.wk-last-list').clientHeight + 2, host.querySelector('.wk-last-list').scrollHeight + '/' + host.querySelector('.wk-last-list').clientHeight);

    // 切到日：只保留当天一条每日一句
    page.querySelector('.stats-scope-seg button[data-sc="day"]').click();
    await sleep(600);
    check('切到日后每日一句只剩当天', host.querySelectorAll('.wk-diary-row').length === 1, host.querySelectorAll('.wk-diary-row').length);
    check('单日范围只写一次日期', !/–/.test(headRange.textContent || ''), headRange.textContent);
    const report = window.__ff.weeklyDebug && window.__ff.weeklyDebug.report();
    const dayKey = keyOf(day0);
    check('阶段回顾内部报表与当前日范围一致', report && report.startKey === dayKey && report.endKey === dayKey, report ? report.startKey + '~' + report.endKey : 'missing');

    // 分享：只从当前「这一阶段」打开，且默认没有每日一句
    host.querySelector('[data-act="share"]').click();
    await sleep(700);
    const mask = document.querySelector('.share-mask');
    check('分享图弹层可以从这一阶段打开', !!mask, !!mask);
    if (mask) {
      const labels = [...mask.querySelectorAll('.share-opt')].map(x => x.textContent.trim());
      check('分享图选项不再包含每日一句', !labels.some(x => x.includes('每日一句')), labels.join('|'));
      check('分享图仍保留概览/趋势/任务/分类/小结', ['概览指标', '每日柱状', '任务投入', '分类投入', '文字小结'].every(x => labels.some(l => l.includes(x))), labels.join('|'));
      mask.querySelector('[data-a="close"]').click();
      await sleep(200);
    }

    out.ok = out.checks.every(c => c.pass);
  } catch (e) {
    out.errors.push(String(e && e.stack || e));
  } finally {
    if (base) {
      try { store.replace(base, 'qa-r129-review-restore'); } catch (e) { }
    }
  }
  return out;
})()

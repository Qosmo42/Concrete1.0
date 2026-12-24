/* 第五轮：月历未来月份解禁 + 2024–2032 节气/农历准确性对照（香港天文台、紫金山天文台）。
   运行方式：FF_EVAL=qa/r36-calendar-check.js FF_LOG=qa/r37-calendar-check.log electron . */
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const waitFor = async (fn, timeout = 15000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(120);
    }
    return null;
  };
  const termKey = (y, m, d) => y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');

  // 香港天文台 2024–2032 公历与农历对照表 / 节气日期；2026 同时对照紫金山天文台历算服务。
  const expected = {
    2024: {
      '01-06': '小寒', '01-20': '大寒', '02-04': '立春', '02-19': '雨水',
      '03-05': '惊蛰', '03-20': '春分', '04-04': '清明', '04-19': '谷雨',
      '05-05': '立夏', '05-20': '小满', '06-05': '芒种', '06-21': '夏至',
      '07-06': '小暑', '07-22': '大暑', '08-07': '立秋', '08-22': '处暑',
      '09-07': '白露', '09-22': '秋分', '10-08': '寒露', '10-23': '霜降',
      '11-07': '立冬', '11-22': '小雪', '12-06': '大雪', '12-21': '冬至',
    },
    2025: {
      '01-05': '小寒', '01-20': '大寒', '02-03': '立春', '02-18': '雨水',
      '03-05': '惊蛰', '03-20': '春分', '04-04': '清明', '04-20': '谷雨',
      '05-05': '立夏', '05-21': '小满', '06-05': '芒种', '06-21': '夏至',
      '07-07': '小暑', '07-22': '大暑', '08-07': '立秋', '08-23': '处暑',
      '09-07': '白露', '09-23': '秋分', '10-08': '寒露', '10-23': '霜降',
      '11-07': '立冬', '11-22': '小雪', '12-07': '大雪', '12-21': '冬至',
    },
    2026: {
      '01-05': '小寒', '01-20': '大寒', '02-04': '立春', '02-18': '雨水',
      '03-05': '惊蛰', '03-20': '春分', '04-05': '清明', '04-20': '谷雨',
      '05-05': '立夏', '05-21': '小满', '06-05': '芒种', '06-21': '夏至',
      '07-07': '小暑', '07-23': '大暑', '08-07': '立秋', '08-23': '处暑',
      '09-07': '白露', '09-23': '秋分', '10-08': '寒露', '10-23': '霜降',
      '11-07': '立冬', '11-22': '小雪', '12-07': '大雪', '12-22': '冬至',
    },
    2027: {
      '01-05': '小寒', '01-20': '大寒', '02-04': '立春', '02-19': '雨水',
      '03-06': '惊蛰', '03-21': '春分', '04-05': '清明', '04-20': '谷雨',
      '05-06': '立夏', '05-21': '小满', '06-06': '芒种', '06-21': '夏至',
      '07-07': '小暑', '07-23': '大暑', '08-08': '立秋', '08-23': '处暑',
      '09-08': '白露', '09-23': '秋分', '10-08': '寒露', '10-23': '霜降',
      '11-07': '立冬', '11-22': '小雪', '12-07': '大雪', '12-22': '冬至',
    },
    2028: {
      '01-06': '小寒', '01-20': '大寒', '02-04': '立春', '02-19': '雨水',
      '03-05': '惊蛰', '03-20': '春分', '04-04': '清明', '04-19': '谷雨',
      '05-05': '立夏', '05-20': '小满', '06-05': '芒种', '06-21': '夏至',
      '07-06': '小暑', '07-22': '大暑', '08-07': '立秋', '08-22': '处暑',
      '09-07': '白露', '09-22': '秋分', '10-08': '寒露', '10-23': '霜降',
      '11-07': '立冬', '11-22': '小雪', '12-06': '大雪', '12-21': '冬至',
    },
    2029: {
      '01-05': '小寒', '01-20': '大寒', '02-03': '立春', '02-18': '雨水',
      '03-05': '惊蛰', '03-20': '春分', '04-04': '清明', '04-20': '谷雨',
      '05-05': '立夏', '05-21': '小满', '06-05': '芒种', '06-21': '夏至',
      '07-07': '小暑', '07-22': '大暑', '08-07': '立秋', '08-23': '处暑',
      '09-07': '白露', '09-23': '秋分', '10-08': '寒露', '10-23': '霜降',
      '11-07': '立冬', '11-22': '小雪', '12-07': '大雪', '12-21': '冬至',
    },
    2030: {
      '01-05': '小寒', '01-20': '大寒', '02-04': '立春', '02-18': '雨水',
      '03-05': '惊蛰', '03-20': '春分', '04-05': '清明', '04-20': '谷雨',
      '05-05': '立夏', '05-21': '小满', '06-05': '芒种', '06-21': '夏至',
      '07-07': '小暑', '07-23': '大暑', '08-07': '立秋', '08-23': '处暑',
      '09-07': '白露', '09-23': '秋分', '10-08': '寒露', '10-23': '霜降',
      '11-07': '立冬', '11-22': '小雪', '12-07': '大雪', '12-22': '冬至',
    },
    2031: {
      '01-05': '小寒', '01-20': '大寒', '02-04': '立春', '02-19': '雨水',
      '03-06': '惊蛰', '03-21': '春分', '04-05': '清明', '04-20': '谷雨',
      '05-06': '立夏', '05-21': '小满', '06-06': '芒种', '06-21': '夏至',
      '07-07': '小暑', '07-23': '大暑', '08-08': '立秋', '08-23': '处暑',
      '09-08': '白露', '09-23': '秋分', '10-08': '寒露', '10-23': '霜降',
      '11-07': '立冬', '11-22': '小雪', '12-07': '大雪', '12-22': '冬至',
    },
    2032: {
      '01-06': '小寒', '01-20': '大寒', '02-04': '立春', '02-19': '雨水',
      '03-05': '惊蛰', '03-20': '春分', '04-04': '清明', '04-19': '谷雨',
      '05-05': '立夏', '05-20': '小满', '06-05': '芒种', '06-21': '夏至',
      '07-06': '小暑', '07-22': '大暑', '08-07': '立秋', '08-22': '处暑',
      '09-07': '白露', '09-22': '秋分', '10-08': '寒露', '10-23': '霜降',
      '11-07': '立冬', '11-22': '小雪', '12-06': '大雪', '12-21': '冬至',
    },
  };

  // 香港天文台 2028–2032 的农历月首日期；用于核对整段农历月份边界。
  const expectedLunarStarts = {
    2028: ['01-26:正月', '02-25:二月', '03-26:三月', '04-25:四月', '05-24:五月', '06-23:闰五月', '07-22:六月', '08-20:七月', '09-19:八月', '10-18:九月', '11-16:十月', '12-16:十一月'],
    2029: ['01-15:腊月', '02-13:正月', '03-15:二月', '04-14:三月', '05-13:四月', '06-12:五月', '07-11:六月', '08-10:七月', '09-08:八月', '10-08:九月', '11-06:十月', '12-05:十一月'],
    2030: ['01-04:腊月', '02-03:正月', '03-04:二月', '04-03:三月', '05-02:四月', '06-01:五月', '07-01:六月', '07-30:七月', '08-29:八月', '09-27:九月', '10-27:十月', '11-25:十一月', '12-25:腊月'],
    2031: ['01-23:正月', '02-21:二月', '03-23:三月', '04-22:闰三月', '05-21:四月', '06-20:五月', '07-19:六月', '08-18:七月', '09-17:八月', '10-16:九月', '11-15:十月', '12-14:十一月'],
    2032: ['01-13:腊月', '02-11:正月', '03-12:二月', '04-10:三月', '05-09:四月', '06-08:五月', '07-07:六月', '08-06:七月', '09-05:八月', '10-04:九月', '11-03:十月', '12-03:十一月'],
  };

  try {
    const lunar = await import('./core/lunar.js');

    // 1) 2024–2032 共 216 个节气日期逐日反查，必须与香港天文台对照表一致。
    for (const year of [2024, 2025, 2026, 2027, 2028, 2029, 2030, 2031, 2032]) {
      const actual = {};
      for (let m = 1; m <= 12; m++) {
        for (let d = 1; d <= 31; d++) {
          const key = termKey(year, m, d);
          const info = lunar.festivalInfo(key);
          if (info.solarTerm) actual[key.slice(5)] = info.solarTerm;
        }
      }
      const diffs = [];
      for (const [md, name] of Object.entries(expected[year])) {
        if (actual[md] !== name) diffs.push(md + ' 期望 ' + name + ' 实得 ' + (actual[md] || '空'));
      }
      for (const md of Object.keys(actual)) {
        if (!expected[year][md]) diffs.push(md + ' 多出 ' + actual[md]);
      }
      check('terms-hko-' + year, diffs.length === 0, diffs.length ? diffs.join('; ') : '24/24');
    }

    // 1b) 2028–2032 农历月首逐月核对；2030-02-03 是 Intl UTC 切月偏差的回归样本。
    for (const year of [2028, 2029, 2030, 2031, 2032]) {
      const actualStarts = [];
      for (let m = 1; m <= 12; m++) {
        const days = new Date(year, m, 0).getDate();
        for (let d = 1; d <= days; d++) {
          const key = termKey(year, m, d);
          const info = lunar.festivalInfo(key);
          if (info.lunarDay === '初一') actualStarts.push(key.slice(5) + ':' + info.lunarMonth);
        }
      }
      const want = expectedLunarStarts[year];
      const diffs = [];
      if (actualStarts.length !== want.length) diffs.push('数量 ' + actualStarts.length + ' != ' + want.length);
      for (let i = 0; i < Math.max(actualStarts.length, want.length); i++) {
        if (actualStarts[i] !== want[i]) diffs.push('#' + i + ' 期望 ' + (want[i] || '空') + ' 实得 ' + (actualStarts[i] || '空'));
      }
      check('lunar-starts-hko-' + year, diffs.length === 0, diffs.length ? diffs.join('; ') : want.length + '/' + want.length);
    }

    // 2) 农历/节日关键样本：春节、闰月、端午、中秋、节气前一天与节气当天。
    const lunarSamples = [
      ['2024-02-10', '正月初一', '春节', false],
      ['2025-01-29', '正月初一', '春节', false],
      ['2025-07-25', '闰六月初一', '', true],
      ['2026-02-17', '正月初一', '春节', false],
      ['2026-06-19', '五月初五', '端午节', false],
      ['2026-09-25', '八月十五', '中秋节', false],
      ['2026-11-07', '九月廿九', '', false],
      ['2026-11-22', '十月十四', '', false],
      ['2026-12-22', '十一月十四', '', false],
      ['2028-01-26', '正月初一', '春节', false],
      ['2028-06-23', '闰五月初一', '', true],
      ['2029-02-13', '正月初一', '春节', false],
      ['2030-02-02', '腊月三十', '除夕', false],
      ['2030-02-03', '正月初一', '春节', false],
      ['2030-03-03', '正月廿九', '', false],
      ['2030-03-04', '二月初一', '', false],
      ['2031-01-23', '正月初一', '春节', false],
      ['2031-04-22', '闰三月初一', '', true],
      ['2032-02-11', '正月初一', '春节', false],
    ];
    for (const [key, label, festival, leap] of lunarSamples) {
      const info = lunar.festivalInfo(key);
      check('lunar-' + key, info.lunar === label && info.festival === festival && info.leap === leap,
        info.lunar + ' / ' + info.festival + ' / leap=' + info.leap);
    }
    check('term-2026-lidong-lunar', lunar.festivalInfo('2026-11-07').solarTerm === '立冬'
      && lunar.festivalInfo('2026-11-07').lunar === '九月廿九', '立冬 / 九月廿九');
    check('term-2026-xiaoxue-lunar', lunar.festivalInfo('2026-11-22').solarTerm === '小雪'
      && lunar.festivalInfo('2026-11-22').lunar === '十月十四', '小雪 / 十月十四');

    // 3) UI：当前月不能禁用“下个月”；连续向后翻页，未来月份应有完整天数与节气。
    await waitFor(() => window.__ff && window.__ff.registry, 15000);
    const { registry } = window.__ff;
    await registry.activate('calendar');
    const grid = await waitFor(() => document.querySelector('#page-host .page-host:not(.page-keepalive) .cal-grid'), 15000);
    const title = document.querySelector('#page-host .page-host:not(.page-keepalive) .cal-title');
    const next = document.querySelector('#page-host .page-host:not(.page-keepalive) [data-ref="calNext"]');
    const prev = document.querySelector('#page-host .page-host:not(.page-keepalive) [data-ref="calPrev"]');
    const today = document.querySelector('#page-host .page-host:not(.page-keepalive) [data-ref="calToday"]');
    const edit = document.querySelector('#page-host .page-host:not(.page-keepalive) .cal-edit');
    check('calendar-mounted', !!grid && !!title && !!next && !!prev && !!today,
      { grid: !!grid, title: !!title, next: !!next, prev: !!prev, today: !!today });
    check('calendar-next-enabled-current', !!next && !next.disabled, !!next && next.disabled);

    const now = new Date();
    const monthLabel = (d) => d.getFullYear() + ' 年 ' + (d.getMonth() + 1) + ' 月';
    const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    next.click();
    await sleep(450);
    check('calendar-next-shows-next-month', !!title && title.textContent.replace(/\s+/g, '').includes(monthLabel(nextMonth).replace(/\s+/g, '')),
      title && title.textContent);
    const nextCells = grid ? grid.querySelectorAll('button[data-day]') : [];
    const nextDays = new Date(nextMonth.getFullYear(), nextMonth.getMonth() + 1, 0).getDate();
    check('calendar-next-month-all-days', nextCells.length === nextDays, nextCells.length + '/' + nextDays);
    check('calendar-next-still-enabled', !!next && !next.disabled, !!next && next.disabled);

    // 如果下个月正好是 2026-12，直接核对“大雪/冬至”在月历里的显示。
    if (nextMonth.getFullYear() === 2026 && nextMonth.getMonth() === 11) {
      const daxue = grid.querySelector('.cal-cell[data-day="2026-12-07"] .cal-lunar');
      const dongzhi = grid.querySelector('.cal-cell[data-day="2026-12-22"] .cal-lunar');
      check('calendar-dec-2026-daxue', !!daxue && daxue.textContent === '大雪', daxue && daxue.textContent);
      check('calendar-dec-2026-dongzhi', !!dongzhi && dongzhi.textContent === '冬至', dongzhi && dongzhi.textContent);
    }

    // 再翻一个月，验证 2027-01 的未来月份与节气。
    const secondMonth = new Date(now.getFullYear(), now.getMonth() + 2, 1);
    next.click();
    await sleep(450);
    check('calendar-second-next-shows-month', !!title && title.textContent.replace(/\s+/g, '').includes(monthLabel(secondMonth).replace(/\s+/g, '')),
      title && title.textContent);
    const secondCells = grid ? grid.querySelectorAll('button[data-day]') : [];
    const secondDays = new Date(secondMonth.getFullYear(), secondMonth.getMonth() + 1, 0).getDate();
    check('calendar-second-next-all-days', secondCells.length === secondDays, secondCells.length + '/' + secondDays);
    check('calendar-second-next-enabled', !!next && !next.disabled, !!next && next.disabled);
    check('calendar-prev-enabled-future', !!prev && !prev.disabled, !!prev && prev.disabled);
    if (secondMonth.getFullYear() === 2027 && secondMonth.getMonth() === 0) {
      const xiaohan = grid.querySelector('.cal-cell[data-day="2027-01-05"] .cal-lunar');
      const dahan = grid.querySelector('.cal-cell[data-day="2027-01-20"] .cal-lunar');
      check('calendar-jan-2027-xiaohan', !!xiaohan && xiaohan.textContent === '小寒', xiaohan && xiaohan.textContent);
      check('calendar-jan-2027-dahan', !!dahan && dahan.textContent === '大寒', dahan && dahan.textContent);
    }

    // 未来日期可选中并打开编辑区（只看/可提前写，不再被未来月份锁死）。
    const fk = secondMonth.getFullYear() + '-' + String(secondMonth.getMonth() + 1).padStart(2, '0') + '-05';
    const futureCell = grid.querySelector('button[data-day="' + fk + '"]');
    check('calendar-future-cell-present', !!futureCell, fk);
    if (futureCell) futureCell.click();
    await sleep(350);
    const futureHead = edit && edit.querySelector('.cal-edit-head strong');
    const headText = futureHead ? futureHead.textContent || '' : '';
    check('calendar-future-day-editable', !!edit && edit.hidden === false, edit && edit.hidden);
    check('calendar-future-day-head', headText.includes((secondMonth.getMonth() + 1) + '月5日'), headText);

    // 回到今天，确保 QA 不把统计页留在未来月份。
    today.click();
    await sleep(350);
    const todayTitle = monthLabel(now).replace(/\s+/g, '');
    check('calendar-today-returns-current', !!title && title.textContent.replace(/\s+/g, '').includes(todayTitle), title && title.textContent);

    out.ok = out.errors.length === 0;
  } catch (e) {
    out.errors.push({ name: 'exception', pass: false, detail: e && e.message ? e.message : String(e) });
    out.ok = false;
  }
  console.log(JSON.stringify(out));
  return out;
})();
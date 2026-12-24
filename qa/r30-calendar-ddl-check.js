/* R30 日历 + 范围日专项：一个脚本覆盖表情数量/滚动、每日一句点、农历节日、范围日数据与 UI。 */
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

  try {
    await waitFor(() => window.__ff && window.__ff.registry, 15000);
    const { store, registry } = window.__ff;
    const time = await import('./core/time.js');
    const model = await import('./core/model.js');
    const lunar = await import('./core/lunar.js');

    const today = time.dateKey();
    const plus = (n) => time.dateKey(time.addDays(time.keyToTime(today), n));
    const rangeEnd = plus(6);

    // 1) 范围日数据模型：正常、倒序、非法结束日、年度叠加
    const range = model.makeDeadline({ title: 'QA考试周', date: today, endDate: rangeEnd });
    check('deadline-range-create', range && range.date === today && range.endDate === rangeEnd, range && [range.date, range.endDate]);
    const reversed = model.makeDeadline({ title: 'QA倒序', date: rangeEnd, endDate: today });
    check('deadline-range-reversed', reversed && reversed.date === today && reversed.endDate === rangeEnd, reversed && [reversed.date, reversed.endDate]);
    const badEnd = model.makeDeadline({ title: 'QA坏结束', date: today, endDate: '2026-02-31' });
    check('deadline-range-bad-end-falls-back', badEnd && badEnd.date === today && badEnd.endDate === '', badEnd && badEnd.endDate);
    const annualRange = model.makeDeadline({ title: 'QA年度范围', date: today, endDate: rangeEnd, annual: true });
    check('deadline-range-no-annual', annualRange && annualRange.annual === false && annualRange.endDate === rangeEnd, annualRange && [annualRange.annual, annualRange.endDate]);

    // 2) 农历与节日：今天、国庆、除夕、春节、闰月
    const todayLunar = lunar.festivalInfo(today);
    check('lunar-today', !!todayLunar.lunar, todayLunar.lunar);
    check('festival-national-day', lunar.festivalInfo('2026-10-01').festivals.includes('国庆节'), lunar.festivalInfo('2026-10-01').festivals);
    check('festival-lunar-new-year', lunar.festivalInfo('2026-02-17').festivals.includes('春节'), lunar.festivalInfo('2026-02-17').festivals);
    check('festival-lunar-eve', lunar.festivalInfo('2026-02-16').festivals.includes('除夕'), lunar.festivalInfo('2026-02-16').festivals);
    check('lunar-leap-month', lunar.festivalInfo('2025-07-25').lunar === '闰六月初一', lunar.festivalInfo('2025-07-25').lunar);

    // 3) 播种一条范围日和一句日记，确认日历同时出现两个点，且每日一句点在倒数日点左侧
    // 月历网格固定含当月 1 号前后的格子；跨月区间按“当前展示月”动态生成，避免写死 2026-11 之后随月份漂移失效。
    const todayDate = new Date(today + 'T00:00:00');
    const monthStart = new Date(todayDate.getFullYear(), todayDate.getMonth(), 1);
    const crossStart = time.dateKey(new Date(todayDate.getFullYear(), todayDate.getMonth(), 0));
    const crossEnd = time.dateKey(new Date(todayDate.getFullYear(), todayDate.getMonth(), 4));
    const base = store.get();
    store.replace({
      ...base,
      deadlines: [{
        id: 'qa-r30-range', title: 'QA考试周', date: today, endDate: rangeEnd, note: '', annual: false, createdAt: Date.now(),
      }, {
        id: 'qa-r30-cross', title: 'QA跨月', date: crossStart, endDate: crossEnd, note: '', annual: false, createdAt: Date.now(),
      }],
      diary: {
        ...(base.diary || {}),
        [today]: { mood: '🙂', note: 'QA 每日一句' },
      },
    }, 'qa-r30-seed');
    await sleep(250);

    await registry.activate('calendar');
    const statsRoot = await waitFor(() => document.querySelector('#page-host .page-host:not(.page-keepalive) .cal-grid'), 15000);
    check('calendar-page-mounted', !!statsRoot, !!statsRoot);

    const todayCell = document.querySelector('.cal-cell[data-day="' + today + '"]');
    check('calendar-today-cell', !!todayCell, !!todayCell);
    if (todayCell && !todayCell.classList.contains('is-selected')) todayCell.click();
    await sleep(180);
    const selectedCell = document.querySelector('.cal-cell[data-day="' + today + '"]');

    const moodButtons = document.querySelectorAll('.cal-mood-btn');
    const moodBox = document.querySelector('.cal-moods');
    check('calendar-moods-count', moodButtons.length >= 120, moodButtons.length);
    check('calendar-moods-scroll', !!moodBox && moodBox.scrollHeight > moodBox.clientHeight, moodBox && [moodBox.clientHeight, moodBox.scrollHeight]);

    const noteDot = selectedCell && selectedCell.querySelector('.cal-note-dot');
    const ddlDot = selectedCell && selectedCell.querySelector('.cal-ddl');
    const noteRect = noteDot ? noteDot.getBoundingClientRect() : null;
    const ddlRect = ddlDot ? ddlDot.getBoundingClientRect() : null;
    const noteStyle = noteDot ? getComputedStyle(noteDot) : null;
    const ddlStyle = ddlDot ? getComputedStyle(ddlDot) : null;
    check('calendar-note-dot', !!noteDot, !!noteDot);
    check('calendar-note-dot-left-of-ddl', !!(noteRect && ddlRect && noteRect.right <= ddlRect.left && noteRect.top === ddlRect.top), noteRect && ddlRect && [noteRect.right, ddlRect.left, noteRect.top, ddlRect.top]);
    check('calendar-dots-distinct-color', !!(noteStyle && ddlStyle && noteStyle.backgroundColor !== ddlStyle.backgroundColor), noteStyle && ddlStyle && [noteStyle.backgroundColor, ddlStyle.backgroundColor, ddlStyle.right, ddlStyle.visibility, ddlStyle.opacity]);

    // 4) 范围日覆盖 7 个格子，且格子农历与节日文本存在
    let rangeCells = 0;
    let rangeDots = 0;
    for (let i = 0; i < 7; i++) {
      const key = plus(i);
      const cell = document.querySelector('.cal-cell[data-day="' + key + '"]');
      if (cell) rangeCells++;
      if (cell && cell.querySelector('.cal-ddl.is-range')) rangeDots++;
    }
    check('calendar-range-covers-7-days', rangeCells === 7, rangeCells);
    check('calendar-range-dots', rangeDots === 7, rangeDots);
    const crossKeys = [-1, 0, 1, 2, 3].map((d) => time.dateKey(new Date(monthStart.getFullYear(), monthStart.getMonth(), 1 + d)));
    const crossCells = crossKeys.map((k) => document.querySelector('.cal-cell[data-day="' + k + '"]')).filter(Boolean);
    const crossDots = crossCells.filter((c) => c.querySelector('.cal-ddl.is-range')).length;
    check('calendar-cross-month-range', crossCells.length >= 4 && crossDots === crossCells.length, [crossCells.length, crossDots]);
    const lunarCellText = selectedCell ? ((selectedCell.querySelector('.cal-lunar') || {}).textContent || '') : '';
    const lunarCellExpected = todayLunar.solarTerm || todayLunar.lunar;
    check('calendar-lunar-label', lunarCellText === lunarCellExpected, [lunarCellText, lunarCellExpected]);

    // 5) 翻到 10 月，确认国庆节文字出现
    const octBtn = document.querySelector('.cal-month[data-m="9"]');
    if (octBtn) octBtn.click();
    const octCell = await waitFor(() => {
      const cell = document.querySelector('.cal-cell[data-day="2026-10-01"]');
      const fest = cell && cell.querySelector('.cal-festival');
      return fest && fest.textContent.includes('国庆节') ? cell : null;
    }, 2000);
    const octFest = octCell ? ((octCell.querySelector('.cal-festival') || {}).textContent || '') : '';
    check('calendar-festival-render', octFest.includes('国庆节'), octFest);
    const todayBtn = document.querySelector('[data-ref="calToday"]');
    if (todayBtn) todayBtn.click();
    await sleep(180);

    // 6) 倒数日页：已有范围日显示“第1天 / 共7天”，且没有“每年”按钮
    await registry.activate('ddl');
    await waitFor(() => document.querySelector('[data-ref="range"]'), 15000);
    await sleep(250);
    const row = document.querySelector('.ddl-row[data-id="qa-r30-range"]');
    check('ddl-range-row-active', !!row && row.classList.contains('is-range-active'), row && row.className);
    const countStrong = row ? ((row.querySelector('.ddl-count strong') || {}).textContent || '') : '';
    const countUnit = row ? ((row.querySelector('.ddl-count span') || {}).textContent || '') : '';
    check('ddl-range-count', countStrong === '第1天' && countUnit.includes('共 7 天'), [countStrong, countUnit]);
    check('ddl-range-tag', !!row && !!row.querySelector('.ddl-range-tag'), !!row && !!row.querySelector('.ddl-range-tag'));
    check('ddl-range-no-annual-action', !!row && !row.querySelector('[data-act="annual"]'), !!row && !!row.querySelector('[data-act="annual"]'));

    // 7) 添加表单：勾连续多天 → 结束日期出现、每年禁用；提交后写入 endDate
    const titleInput = document.querySelector('[data-ref="title"]');
    const dateInput = document.querySelector('[data-ref="date"]');
    const rangeToggle = document.querySelector('[data-ref="range"]');
    const endInput = document.querySelector('[data-ref="endDate"]');
    const rangeRow = document.querySelector('[data-ref="rangeRow"]');
    const annualToggle = document.querySelector('[data-ref="annual"]');
    const addBtn = document.querySelector('[data-ref="add"]');
    if (titleInput && dateInput && rangeToggle && endInput && addBtn) {
      titleInput.value = 'QA旅行';
      dateInput.value = plus(10);
      dateInput.dispatchEvent(new Event('change', { bubbles: true }));
      rangeToggle.checked = true;
      rangeToggle.dispatchEvent(new Event('change', { bubbles: true }));
      endInput.value = plus(14);
      const visible = !!(rangeRow && !rangeRow.hidden);
      const annualDisabled = !!(annualToggle && annualToggle.disabled);
      check('ddl-range-form-visible', visible, visible);
      check('ddl-range-form-annual-disabled', annualDisabled, annualDisabled);
      addBtn.click();
      await sleep(350);
      const added = store.get().deadlines.find(x => x.title === 'QA旅行');
      check('ddl-range-form-save', !!added && added.date === plus(10) && added.endDate === plus(14) && added.annual === false, added && [added.date, added.endDate, added.annual]);
    } else {
      check('ddl-range-form-present', false, [!!titleInput, !!dateInput, !!rangeToggle, !!endInput, !!addBtn]);
    }

    out.ok = out.errors.length === 0;
  } catch (e) {
    out.error = e && e.stack ? e.stack : String(e);
  }
  return out;
})()

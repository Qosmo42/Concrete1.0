// 周报范围专项：4 个近周 + 这两周 / 本月 / 自定义，验证统计口径、图表和持久化。
(async () => {
  const R = {};
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const time = await import('app://local/core/time.js');
  const sel = await import('app://local/core/selectors.js');
  const model = await import('app://local/core/model.js');
  const oldRaw = model.defaultData();
  oldRaw.settings.ui.weeklyOffset = 7;
  R.oldOffset7 = model.normalizeData(oldRaw).data.settings.ui.weeklyOffset;
  const oldRaw4 = model.defaultData();
  oldRaw4.settings.ui.weeklyOffset = 4;
  R.oldOffset4 = model.normalizeData(oldRaw4).data.settings.ui.weeklyOffset;

  store.replace({}, 'qa-weekly-range-reset');
  await sleep(250);
  const now = Date.now();
  const today = time.dateKey(now);
  const monthStart = time.dateKey(new Date(new Date(now).getFullYear(), new Date(now).getMonth(), 1));
  const lastWeekKey = time.dateKey(time.addDays(now, -7));
  const oldWeekKey = time.dateKey(time.addDays(now, -28));
  store.commit('qa-weekly-range-seed', (d) => {
    d.tasks = [{ id: 'qa_t1', title: '论文', tag: '实验', done: false, estPomodoros: 2 }];
    d.sessions = [
      { id: 'qa_s_today', kind: 'focus', start: now - 50 * 60000, end: now, min: 50, completed: true, taskId: 'qa_t1', taskTitle: '论文', tag: '实验' },
      { id: 'qa_s_last', kind: 'focus', start: time.keyToTime(lastWeekKey) + 10 * 60 * 60000, end: time.keyToTime(lastWeekKey) + 11 * 60 * 60000, min: 60, completed: true, taskId: 'qa_t1', taskTitle: '论文', tag: '实验' },
      { id: 'qa_s_old', kind: 'focus', start: time.keyToTime(oldWeekKey) + 10 * 60 * 60000, end: time.keyToTime(oldWeekKey) + 11 * 60 * 60000, min: 40, completed: true, taskId: 'qa_t1', taskTitle: '论文', tag: '实验' },
    ];
  });
  await sleep(250);
  registry.activate('weekly');
  await sleep(600);
  for (let i = 0; i < 40 && !document.querySelector('.weekly-page .wk-hero-top'); i++) await sleep(200);
  for (let i = 0; i < 100 && !(window.__ff.weeklyDebug && window.__ff.weeklyDebug.report); i++) await sleep(200);
  if (!window.__ff.weeklyDebug || !window.__ff.weeklyDebug.report) {
    return { ok: false, error: 'weeklyDebug 未就绪', active: window.__ff.registry && window.__ff.registry.activeId };
  }

  const range = document.querySelector('.weekly-page [data-ref="range"]');
  if (!range) return { ok: false, error: 'no weekly range selector' };
  const select = async (value) => {
    range.value = value;
    range.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(260);
  };
  const read = () => {
    const rep = window.__ff.weeklyDebug.report();
    return {
      value: range.value,
      label: (document.querySelector('[data-ref="rangeLabel"]') || {}).textContent || '',
      hero: (document.querySelector('.weekly-page .wk-big-label') || {}).textContent || '',
      summary: (document.querySelector('[data-ref="summary"]') || {}).textContent || '',
      bars: document.querySelectorAll('.weekly-page .wk-bar-col').length,
      start: rep && rep.startKey,
      end: rep && rep.endKey,
      rangeLabel: rep && rep.rangeLabel,
      chartDays: rep && rep.chartDays ? rep.chartDays.length : null,
      minutes: rep && rep.minutes,
    };
  };

  R.optionCount = range.options.length;
  R.optionValues = Array.from(range.options).map(o => o.value);
  R.default = read();
  await select('range:two');
  R.two = read();
  R.twoStored = store.get().settings.ui.weeklyRange;
  await select('range:month');
  R.month = read();
  R.monthStored = store.get().settings.ui.weeklyRange;
  await select('range:custom');
  R.customPanelOpen = !document.querySelector('.weekly-page [data-ref="custom"]').hidden;
  const startInput = document.querySelector('.weekly-page [data-ref="customStart"]');
  const endInput = document.querySelector('.weekly-page [data-ref="customEnd"]');
  startInput.value = time.dateKey(time.addDays(now, -6));
  endInput.value = today;
  document.querySelector('.weekly-page [data-act="applyCustom"]').click();
  await sleep(320);
  R.custom = read();
  R.customStored = {
    range: store.get().settings.ui.weeklyRange,
    start: store.get().settings.ui.weeklyCustomStart,
    end: store.get().settings.ui.weeklyCustomEnd,
  };
  const toastText = () => {
    const node = document.querySelector('#toast-host .toast:last-child');
    return node ? node.textContent : '';
  };
  startInput.value = today;
  endInput.value = time.dateKey(time.addDays(now, -1));
  document.querySelector('.weekly-page [data-act="applyCustom"]').click();
  await sleep(120);
  R.invalidOrder = { toast: toastText(), label: read().label };
  startInput.value = time.dateKey(time.addDays(now, -367));
  endInput.value = today;
  document.querySelector('.weekly-page [data-act="applyCustom"]').click();
  await sleep(120);
  R.tooLong = { toast: toastText(), label: read().label };
  await select('2');
  R.single = read();
  R.singleStored = { offset: store.get().settings.ui.weeklyOffset, range: store.get().settings.ui.weeklyRange };

  const repTwo = sel.rangeReport(store.get(), sel.weekStartKey(1), today, { kind: 'two', label: '这两周' });
  try {
    const canvas = window.__ff.weeklyDebug.draw(repTwo, { badge: '这两周', summary: '专项检查' });
    R.share = { width: canvas.width, height: canvas.height, chartBars: repTwo.chartDays.length };
  } catch (err) {
    R.shareError = String(err && err.message ? err.message : err);
  }

  const specs = sel.weekKeys(0);
  R.weekKeys = specs;
  R.ok = R.optionCount === 7
    && R.oldOffset7 === 0 && R.oldOffset4 === 0
    && R.optionValues.includes('range:two') && R.optionValues.includes('range:month') && R.optionValues.includes('range:custom')
    && R.default.label !== '' && R.default.bars >= 1
    && R.two.rangeLabel === '这两周' && R.two.chartDays <= 14 && R.two.bars >= 7
    && R.month.rangeLabel === '本月' && R.month.start === monthStart && R.month.end === today
    && R.customPanelOpen === true && R.custom.rangeLabel === '自定义范围' && R.custom.start === time.dateKey(time.addDays(now, -6)) && R.custom.end === today
    && R.customStored.range === 'custom'
    && R.invalidOrder.toast.includes('不能早于') && R.invalidOrder.label === R.custom.label
    && R.tooLong.toast.includes('366') && R.tooLong.label === R.custom.label
    && R.single.value === '2' && R.singleStored.offset === 2 && R.singleStored.range === ''
    && R.share && R.share.width === 1920 && R.share.height === 1080 && R.share.chartBars >= 7;
  return R;
})();

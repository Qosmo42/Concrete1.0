/* -70 日历视觉：年份箭头、选中日时间轴、深色、同日取消选中后的空白态。 */
(async () => {
  const { store, registry, theme } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const pad = (n) => String(n).padStart(2, '0');
  const today = new Date();
  const key = today.getFullYear() + '-' + pad(today.getMonth() + 1) + '-' + pad(today.getDate());
  today.setHours(9, 0, 0, 0);
  const start = today.getTime();
  const base = store.get();
  store.replace({
    ...base,
    sessions: [
      { id: 'qa-r70-cal-1', kind: 'focus', start, end: start + 30 * 60000, min: 30, taskId: '', taskTitle: '论文复现', tag: '实验', completed: true, pauses: [] },
      { id: 'qa-r70-cal-2', kind: 'focus', start: start + 2 * 3600000, end: start + 2.5 * 3600000, min: 30, taskId: '', taskTitle: '背单词', tag: '学习', completed: false, pauses: [] },
    ],
    diary: { [key]: { mood: '🙂', note: '今天把日历的年份和月份都看一遍' } },
    timelineNotes: { [key]: [{ id: 'qa-r70-note', start: today.getTime() + 4 * 3600000, end: today.getTime() + 4.5 * 3600000, text: '下午检查时间轴便签' }] },
    timerState: null,
  }, 'qa-r70-cal-shot');
  await sleep(400);
  registry.activate('calendar');
  await sleep(1000);
  const capture = async (name) => {
    const cap = await window.ff.capturePage();
    if (!cap.ok) return { ok: false, error: cap.error };
    return window.ff.savePng({ dataUrl: cap.dataUrl, name });
  };
  const light = await capture('r70-calendar-light.png');
  theme.apply('dark');
  await sleep(700);
  const dark = await capture('r70-calendar-dark.png');
  theme.apply('light');
  await sleep(500);
  const selected = document.querySelector('.cal-cell.is-selected');
  if (selected) selected.click();
  await sleep(600);
  const cleared = await capture('r70-calendar-cleared.png');
  const yearTitle = document.querySelector('.cal-title')?.textContent || '';
  document.querySelector('[data-ref="calNextYear"]')?.click();
  await sleep(500);
  const nextYearTitle = document.querySelector('.cal-title')?.textContent || '';
  return {
    ok: light.ok && dark.ok && cleared.ok,
    light, dark, cleared,
    initialTitle: yearTitle,
    nextYearTitle,
    clearedTimelineHidden: !!document.querySelector('.tl-scroll')?.hidden,
    addDisabled: !!document.querySelector('[data-ref="tlAdd"]')?.disabled,
  };
})()

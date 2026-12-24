(async () => {
  const { store, registry, theme } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  theme.apply('dark');
  const day = new Date();
  day.setHours(16, 32, 0, 0);
  const start = day.getTime();
  const base = store.get();
  store.replace({
    ...base,
    sessions: [
      {
        id: 'qa-r69-shot-paused-dark', kind: 'focus', start, end: start + 277 * 60000, min: 10,
        taskId: '', taskTitle: '数学作业', tag: '学习', completed: false,
        memo: '先推公式，再检查第 3 步的边界条件；下次把草稿留在这条记录里。',
        pauses: [{ start: start + 10 * 60000, end: start + 277 * 60000 }],
      },
    ],
    timelineNotes: {},
  }, 'qa-r69-shot-dark');
  await sleep(500);
  registry.activate('calendar');
  await sleep(1200);
  return 'dark seeded';
})()

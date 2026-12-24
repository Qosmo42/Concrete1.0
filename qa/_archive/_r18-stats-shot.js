(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const base = JSON.parse(JSON.stringify(ff.store.get()));
  const now = new Date();
  const day = (offset, hour = 10) => new Date(now.getFullYear(), now.getMonth(), Math.max(1, now.getDate() - offset), hour, 0, 0).getTime();
  const rows = [
    ['论文复现', 866], ['复习', 650], ['找一篇复现文献', 346],
    ['复习 背书', 253], ['阅读文献一篇', 240], ['复习数学，复习政治', 240],
  ];
  const sessions = [];
  rows.forEach(([title, min], i) => {
    sessions.push({ kind: 'focus', start: day(i, 9 + i), end: day(i, 9 + i) + min * 60000, min, completed: true, taskTitle: title, tag: '' });
  });
  ff.store.replace({ ...base, sessions }, 'qa-r18-stats-shot');
  ff.registry.activate('stats');
  await sleep(900);
  document.querySelector('.dist-card')?.scrollIntoView({ block: 'center' });
  await sleep(600);
  await sleep(50000);
  return { ok: true };
})()

(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pad = (n) => String(n).padStart(2, '0');
  const key = (offset) => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + offset);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  };
  const base = JSON.parse(JSON.stringify(ff.store.get()));
  ff.store.replace({
    ...base,
    tasks: [
      { id: 'qa-badge-t1', title: '整理统计页截图', done: false, planDate: key(0), tag: '实验' },
      { id: 'qa-badge-t2', title: '已经完成的任务', done: true, planDate: key(0), tag: '实验' },
    ],
    deadlines: [
      { id: 'qa-badge-d1', title: '组会汇报', date: key(2), annual: false },
    ],
  }, 'qa-r21-badge-shot');
  ff.registry.activate('stats');
  await sleep(700);
  document.getElementById('page-host')?.scrollTo(0, 0);
  await sleep(500);
  return { ok: true };
})()

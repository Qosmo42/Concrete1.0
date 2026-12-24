(async () => {
  const { store, registry } = window.__ff;
  const time = await import('./core/time.js');
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const today = time.dateKey();
  const plus = (n) => time.dateKey(time.addDays(time.keyToTime(today), n));
  const d = new Date(today + 'T00:00:00');
  const crossStart = time.dateKey(new Date(d.getFullYear(), d.getMonth(), -1));
  const crossEnd = time.dateKey(new Date(d.getFullYear(), d.getMonth(), 3));
  const base = store.get();
  store.replace({
    ...base,
    deadlines: [
      { id: 'x1', title: 'today-range', date: today, endDate: plus(6), note: '', annual: false, createdAt: Date.now() },
      { id: 'x2', title: 'cross', date: crossStart, endDate: crossEnd, note: '', annual: false, createdAt: Date.now() },
    ],
  }, 'dbg-r30-cross');
  await sleep(200);
  registry.activate('calendar');
  await sleep(800);
  const keys = [-1, 0, 1, 2, 3].map((x) => time.dateKey(new Date(d.getFullYear(), d.getMonth(), 1 + x)));
  const cells = keys.map((k) => {
    const c = document.querySelector('.cal-cell[data-day="' + k + '"]');
    return { key: k, ok: !!c, cls: c ? c.className : '', ddl: c ? Array.from(c.querySelectorAll('.cal-ddl')).map(x => x.className) : [] };
  });
  const label = (document.querySelector('.cal-title, .cal-month-title, [data-ref="calTitle"]') || {}).textContent || '';
  const days = Array.from(document.querySelectorAll('.cal-cell[data-day]')).map(x => x.dataset.day);
  return { ok: true, today, crossStart, crossEnd, keys, cells, label, first: days.slice(0, 10), total: days.length };
})()

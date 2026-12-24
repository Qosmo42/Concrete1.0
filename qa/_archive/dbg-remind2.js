(async () => {
  const { store } = window.__ff;
  const day = 86400000;
  const d = new Date(Date.now() + 2 * day);
  const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  store.commit('qa:ddl2', (data) => {
    data.deadlines.push({ id: 'qa-d2', title: '两天后的小组会', date: key, note: '', createdAt: Date.now() });
  });
  const events = [];
  const stub = { notify: (p) => { events.push(p); return Promise.resolve({ ok: true }); } };
  const mod = await import('../core/reminders.js');
  const stop = mod.startDdlReminder(store, stub);
  await new Promise(r => setTimeout(r, 300));
  stop();
  return { key, events: events.map(e => e.body) };
})();

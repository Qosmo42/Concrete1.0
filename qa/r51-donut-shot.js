/* 统计日历视觉验收：造 3 段专注，切今日占比，点今天，截图整窗 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  store.replace({}, 'qa-r51-shot-reset');
  await sleep(300);
  const now = new Date();
  const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const mk = (id, h, min, taskId, title, tag) => ({
    id, start: day0 + h * 3600000, end: day0 + h * 3600000 + min * 60000,
    min, mode: 'pomodoro', kind: 'focus', taskId, taskTitle: title, tag, completed: true,
  });
  store.commit('qa-r51-shot-data', (d) => {
    d.tasks.push({ id: 'qaA', title: '改论文第三节', tag: '论文', done: false, createdAt: Date.now(), doneAt: null, estPomodoros: 2, note: '' });
    d.tasks.push({ id: 'qaB', title: '做催化剂实验', tag: '实验', done: false, createdAt: Date.now(), doneAt: null, estPomodoros: 2, note: '' });
    d.sessions.push(mk('qaS1', 9, 25, 'qaA', '改论文第三节', '论文'));
    d.sessions.push(mk('qaS2', 10, 50, 'qaB', '做催化剂实验', '实验'));
    d.sessions.push(mk('qaS3', 14, 25, 'qaA', '改论文第三节', '论文'));
  });
  registry.activate('stats');
  await sleep(1600);
  const todayBtn = document.querySelector('[data-ref="donutRange"] button[data-rg="today"]');
  if (todayBtn) todayBtn.click();
  await sleep(300);
  const cell = document.querySelector('.cal-cell.is-today');
  if (cell) cell.click();
  await sleep(500);
  const edit = document.querySelector('.cal-edit');
  const host = document.getElementById('page-host');
  if (host) host.scrollTop = 260;
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 300))));
  await sleep(2600);
  const cap = await window.ff.capturePage();
  if (!cap.ok) return { ok: false, error: cap.error };
  const saved = await window.ff.savePng({ dataUrl: cap.dataUrl, name: 'r51-donut.png' });
  return {
    ok: !!saved.ok,
    saved,
    workText: document.querySelector('.cal-work') ? document.querySelector('.cal-work').textContent.slice(0, 180) : '',
    box: document.querySelector('.cal-work') ? (() => { const b = document.querySelector('.cal-work').getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height) }; })() : null,
  };
})();


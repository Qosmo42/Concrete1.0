(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const now = new Date();
  const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  store.replace({}, 'qa-r129-shot-reset');
  await sleep(220);
  store.commit('qa-r129-shot-seed', (d) => {
    d.settings.ui.statsScope = 'week';
    d.settings.ui.statsAnchor = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    d.settings.ui.statsTagFilter = '';
    d.settings.ui.statsTaskFilter = '';
    d.settings.ui.statsView = 'data';
    const tasks = [
      ['论文复现', '论文', '改论文第三节'],
      ['催化剂实验', '实验', '做催化剂实验'],
      ['文献阅读', '阅读', '读光催化综述'],
      ['课程复习', '课程', '复习材料表征'],
    ];
    tasks.forEach((t, i) => d.tasks.push({
      id: 'qa-r129-t' + i, title: t[0], tag: t[1], done: false,
      createdAt: Date.now(), doneAt: null, estPomodoros: 8, note: '',
    }));
    let n = 0;
    for (let off = 0; off < 12; off++) {
      const base = day0 - off * 86400000;
      for (let k = 0; k < 3; k++) {
        const start = base + (9 + k * 3) * 3600000;
        const ti = (off + k) % tasks.length;
        d.sessions.push({
          id: 'qa-r129-s' + (n++), start, end: start + 50 * 60000, min: 50,
          mode: 'pomodoro', kind: 'focus', taskId: 'qa-r129-t' + ti,
          taskTitle: tasks[ti][2], tag: tasks[ti][1], completed: k !== 2,
        });
      }
    }
    const moods = ['🌿', '☕', '🌱', '🍃', '☀️', '🌙', '🫧'];
    for (let off = 0; off < 22; off++) {
      const key = new Date(day0 - off * 86400000);
      const k = key.getFullYear() + '-' + String(key.getMonth() + 1).padStart(2, '0') + '-' + String(key.getDate()).padStart(2, '0');
      d.diary[k] = { mood: moods[off % moods.length], note: '今天把最难的一小节啃完了，虽然慢，但坐下就算赢。' };
    }
  });
  registry.setEnabled('stats', false);
  registry.setEnabled('stats', true);
  registry.activate('stats');
  await sleep(900);
  document.querySelector('.stats-review-host').scrollIntoView({ block: 'start' });
  await sleep(500);
})()

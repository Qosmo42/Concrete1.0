// 生成一张有数据的 16:9 分享图，用于人工检查版面密度与可读性。
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const time = await import('app://local/core/time.js');
  const plants = await import('app://local/data/plants.js');
  const sel = await import('app://local/core/selectors.js');
  const weekStart = sel.weekStartKey(0);
  const baseAt = time.keyToTime(weekStart) + 9 * 3600000;
  const at = (day, hour, minute) => baseAt + (day - 9) * 86400000 + (hour - 9) * 3600000 + minute * 60000;
  const dayKey = (n) => time.dateKey(baseAt + n * 86400000);
  const normal = plants.PLANTS.filter(p => !p.challengeOnly && !p.challengeMonth);
  const pA = normal[0];
  const pB = normal[1];

  store.replace({}, 'qa-share-visual-reset');
  await sleep(200);
  store.commit('qa-share-visual-seed', (d) => {
    d.settings.timer.dailyGoal = 4;
    d.settings.ui.weeklyOffset = 0;
    d.tasks = [
      { id: 'q1', title: '论文修改', tag: '论文', done: false },
      { id: 'q2', title: '细胞实验', tag: '实验', done: false },
      { id: 'q3', title: '课程预习', tag: '课程', done: false },
      { id: 'q4', title: '文献阅读', tag: '论文', done: true },
      { id: 'q5', title: '整理数据', tag: '杂务', done: true },
    ];
    const rows = [
      ['q1', 9, 9, 50, true], ['q2', 9, 15, 60, true], ['q3', 9, 19, 40, false],
      ['q1', 10, 9, 50, true], ['q3', 10, 14, 45, true], ['q4', 10, 20, 35, true],
      ['q2', 11, 10, 50, true], ['q1', 11, 15, 50, true], ['q5', 11, 21, 25, false],
      ['q1', 12, 9, 50, true], ['q2', 12, 14, 50, true], ['q4', 12, 20, 40, true],
      ['q3', 13, 9, 40, false], ['q1', 13, 15, 50, true], ['q2', 13, 19, 40, true],
      ['q1', 14, 10, 50, true], ['q4', 14, 15, 35, true],
      ['q1', 15, 9, 50, true], ['q2', 15, 10, 50, true], ['q3', 15, 15, 40, true], ['q5', 15, 20, 30, true],
    ];
    d.sessions = rows.map(([taskId, day, hour, min, completed], i) => {
      const task = d.tasks.find(t => t.id === taskId);
      return {
        id: 'qs' + i,
        start: at(day, hour, 0),
        end: at(day, hour, min),
        min,
        kind: 'focus',
        mode: 'pomodoro',
        completed,
        taskId,
        taskTitle: task.title,
        tag: task.tag,
      };
    });
    d.diary = {
      [dayKey(0)]: { mood: '🙂', note: '今天把论文的引言重新顺了一遍。' },
      [dayKey(2)]: { mood: '😮‍💨', note: '实验等结果有点久，晚上还是坐回来了。' },
      [dayKey(5)]: { mood: '🌱', note: '文献读进去以后，思路清楚了很多。' },
    };
    d.garden.collection = [
      { speciesId: pA.id, firstAt: baseAt, lastAt: baseAt + 3600000, totalMin: pA.growMin, count: 2, lastTaskTitle: '论文修改', lastTaskTag: '论文' },
      { speciesId: pB.id, firstAt: baseAt - 3 * 86400000, lastAt: baseAt + 7200000, totalMin: pB.growMin, count: 1, lastTaskTitle: '细胞实验', lastTaskTag: '实验' },
    ];
    d.garden.harvests = [
      { speciesId: pA.id, at: baseAt + 1800000, minutes: pA.growMin, count: 1, taskTitle: '论文修改', taskTag: '论文', challenge: false, legacy: false },
      { speciesId: pA.id, at: baseAt + 3600000, minutes: pA.growMin, count: 1, taskTitle: '论文修改', taskTag: '论文', challenge: false, legacy: false },
      { speciesId: pB.id, at: baseAt + 7200000, minutes: pB.growMin, count: 1, taskTitle: '细胞实验', taskTag: '实验', challenge: false, legacy: false },
    ];
  });
  await sleep(300);
  registry.activate('weekly');
  await sleep(900);
  for (let i = 0; i < 30 && !document.querySelector('.weekly-page .wk-hero-top'); i++) await sleep(150);

  const btn = document.querySelector('[data-act="share"]');
  if (!btn) return { ok: false, error: '没有分享按钮' };
  btn.click();
  await sleep(1500);
  const canvas = document.querySelector('.share-canvas');
  if (!canvas) return { ok: false, error: '没有分享画布' };
  const saved = await window.ff.savePng({ dataUrl: canvas.toDataURL('image/png'), name: 'share-16x9-full.png' });
  const closeBtn = document.querySelector('.share-mask [data-a="close"]');
  if (closeBtn) closeBtn.click();
  await sleep(120);
  return { ok: !!saved.ok, canvas: { w: canvas.width, h: canvas.height }, path: saved.filePath, bytes: saved.bytes, options: document.querySelectorAll('.share-opt input').length };
})();

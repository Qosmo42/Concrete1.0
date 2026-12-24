// 演示数据：只写进 qa/demo-data，用于截图验收与给用户看“有数据长什么样”。
(async () => {
  const { store, timer } = window.__ff;
  const now = Date.now();
  const day = 86400000;
  const at = (daysAgo, hour, minute) => {
    const d = new Date(now - daysAgo * day);
    d.setHours(hour, minute || 0, 0, 0);
    return d.getTime();
  };

  const tasks = [
    { id: 'd1', title: '改论文第三节的图表', tag: '论文', estPomodoros: 4, done: false, createdAt: now - 3 * day, doneAt: null, note: '先把坐标轴和图例统一' },
    { id: 'd2', title: '跑对比实验三组基线', tag: '实验', estPomodoros: 6, done: false, createdAt: now - 2 * day, doneAt: null, note: '' },
    { id: 'd3', title: '读组会要讲的两篇文献', tag: '论文', estPomodoros: 2, done: false, createdAt: now - day, doneAt: null, note: '' },
    { id: 'd4', title: '整理开题报告参考文献格式', tag: '杂务', estPomodoros: 1, done: true, createdAt: now - 5 * day, doneAt: now - day, note: '' },
  ];

  const plan = [
    { daysAgo: 0, items: [[9, 25, 50, 'd1'], [14, 5, 45, 'd1']] },
    { daysAgo: 1, items: [[9, 40, 50, 'd2'], [15, 0, 45, 'd2'], [19, 30, 25, 'd3']] },
    { daysAgo: 2, items: [[10, 0, 30, 'd2'], [20, 0, 50, 'd1']] },
    { daysAgo: 4, items: [[9, 15, 50, 'd1'], [14, 0, 25, 'd4'], [16, 20, 45, 'd2']] },
    { daysAgo: 5, items: [[10, 30, 50, 'd2']] },
    { daysAgo: 6, items: [[9, 50, 45, 'd3'], [13, 10, 30, 'd1']] },
    { daysAgo: 8, items: [[9, 0, 50, 'd1'], [11, 0, 50, 'd1'], [15, 30, 20, 'd2']] },
    { daysAgo: 9, items: [[10, 0, 45, 'd4']] },
    { daysAgo: 11, items: [[9, 30, 60, 'd2'], [14, 40, 35, 'd1']] },
    { daysAgo: 12, items: [[10, 10, 50, 'd1']] },
  ];

  const sessions = [];
  let sid = 0;
  for (const p of plan) {
    for (const [h, m, min, taskId] of p.items) {
      const start = at(p.daysAgo, h, m);
      sid++;
      sessions.push({
        id: 'demo-s' + sid,
        start,
        end: start + min * 60000,
        min,
        mode: 'pomodoro',
        kind: 'focus',
        taskId,
        taskTitle: (tasks.find(t => t.id === taskId) || {}).title || '',
        completed: true,
      });
    }
  }

  const keyOf = (daysAgo) => {
    const d = new Date(now - daysAgo * day);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };

  const diary = {};
  diary[keyOf(0)] = { mood: '🙂', note: '第三节的图表改完了，明天补实验' };
  diary[keyOf(2)] = { mood: '😄', note: '三组基线都跑通了' };
  diary[keyOf(4)] = { mood: '😪', note: '文献读得慢，晚上补了一段' };

  const deadlines = [
    { id: 'dd1', title: '中期检查材料', date: '2026-11-12', note: '交给学院教务', createdAt: now },
    { id: 'dd2', title: '组会汇报（讲文献）', date: '2026-11-15', note: '', createdAt: now },
    { id: 'dd3', title: '论文投稿截稿', date: '2026-12-20', note: '目标期刊 AAAI', createdAt: now },
  ];

  // 小森林：一棵在种（桂花树 300/540，第 2 天）+ 10 种已收集 + 今日种子（秋菊）
  const collection = [
    ['spring_三叶草丛', 180, 16], ['spring_铃兰', 240, 14], ['spring_薰衣草', 240, 12],
    ['spring_康乃馨', 360, 10], ['summer_仙人掌球', 180, 8], ['summer_蒲公英丛', 240, 7],
    ['summer_荷花', 360, 6], ['autumn_水稻', 180, 4], ['autumn_非洲菊', 240, 3],
    ['autumn_芦苇', 240, 2],
  ].map(([speciesId, totalMin, daysAgo]) => ({
    speciesId,
    firstAt: now - daysAgo * day,
    totalMin,
  }));

  const garden = {
    daily: { date: keyOf(0), speciesId: 'autumn_秋菊' },
    current: { speciesId: 'autumn_桂花树', plantedAt: now - 1 * day, minutes: 300 },
    collection,
  };

  const notes = [
    {
      id: 'demo-n1', pinned: true,
      text: '组会要讲的两篇文献：一篇是 2024 年那篇对比学习，另一篇是师姐推荐的综述。先各写 200 字摘要。',
      createdAt: now - 2 * day, updatedAt: now - 2 * day,
    },
    {
      id: 'demo-n2', pinned: false,
      text: '实验记录：学习率 3e-4 比 1e-4 稳，batch 32 显存刚好。下次跑 5 组种子取平均。',
      createdAt: now - day, updatedAt: now - 3 * 3600000,
    },
    {
      id: 'demo-n3', pinned: false,
      text: '论文第三节的图例要统一，坐标轴单位换成小时，别再用分钟。',
      createdAt: now - 5 * 3600000, updatedAt: now - 5 * 3600000,
    },
  ];

  store.replace({
    version: 3,
    createdAt: now - 20 * day,
    tasks,
    sessions,
    deadlines,
    garden,
    diary,
    notes,
    timerState: {
      status: 'running',
      mode: 'pomodoro',
      kind: 'focus',
      targetMs: 50 * 60000,
      baseMs: 0,
      startedAt: now - 18 * 60000,
      sessionStartAt: now - 18 * 60000,
      taskId: 'd1',
      round: 2,
    },
  }, 'demo-seed');

  timer.restore();

  return {
    tasks: store.get().tasks.length,
    sessions: store.get().sessions.length,
    collected: store.get().garden.collection.length,
    growing: store.get().garden.current ? store.get().garden.current.minutes : null,
    deadlines: store.get().deadlines.length,
    diary: Object.keys(store.get().diary || {}).length,
    notes: store.get().notes.length,
    status: timer.snapshot().status,
    ratio: Number(timer.snapshot().ratio.toFixed(2)),
  };
})();

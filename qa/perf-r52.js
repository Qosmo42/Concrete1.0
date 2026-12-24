(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const frame = () => Promise.race([
    new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))),
    sleep(600),
  ]);
  const time = await import('app://local/core/time.js');
  const plants = await import('app://local/data/plants.js');

  const day = 86400000;
  const now = Date.now();
  const base = new Date(); base.setHours(9, 0, 0, 0);
  const start = base.getTime();
  const sessions = Array.from({ length: 2200 }, (_, i) => {
    const at = start - Math.floor(i / 3) * day + (i % 3) * 2 * 3600000;
    return { kind: 'focus', start: at, min: i % 11 === 0 ? 10 : 25, completed: i % 11 !== 0, taskTitle: '任务 ' + (i % 18), tag: ['论文', '实验', '阅读'][i % 3] };
  });
  const tasks = Array.from({ length: 24 }, (_, i) => ({
    id: 'p52t' + i, title: '压测任务 ' + i, tag: ['论文', '实验', '阅读'][i % 3],
    done: i % 5 === 0, createdAt: start - i * day, estPomodoros: 2 + (i % 6),
    focusMinutes: 0, pomodoros: 0,
  }));
  const collection = plants.PLANTS.filter(p => !p.challengeOnly).slice(0, 60).map((p, i) => ({
    speciesId: p.id,
    firstAt: now - (i + 1) * day,
    lastAt: now - (i % 14) * day,
    totalMin: p.growMin,
    count: 1 + (i % 3),
    lastTaskTitle: '压测任务 ' + (i % 12),
    lastTaskTag: ['论文', '实验', '阅读'][i % 3],
  }));
  const g0 = ff.store.get().garden;
  ff.store.replace({
    sessions, tasks,
    garden: { ...g0, collection, current: null, daily: null, challenges: { completed: {} }, decor: [] },
    diary: {},
  }, 'perf-r52-seed');
  await sleep(500);

  const longTasks = [];
  let observer = null;
  try {
    observer = new PerformanceObserver(list => {
      for (const e of list.getEntries()) longTasks.push(Math.round(e.duration));
    });
    observer.observe({ type: 'longtask', buffered: true });
  } catch (e) {}

  const ids = ff.registry.list().map(d => d.id).filter(id => id !== 'noise');
  const timings = {};
  const syncTimings = {};
  let total = 0;
  for (let round = 0; round < 2; round++) {
    for (const id of ids) {
      if (id === ff.registry.activeId) continue;
      const t0 = performance.now();
      ff.registry.activate(id);
      const syncMs = performance.now() - t0;
      await frame();
      const ms = performance.now() - t0;
      timings[id] = Math.max(timings[id] || 0, ms);
      syncTimings[id] = Math.max(syncTimings[id] || 0, syncMs);
      total += ms;
    }
  }
  await sleep(300);

  // todayStats 热路径成本：1000 次调用
  const sel = await import('app://local/core/selectors.js');
  const tStats = performance.now();
  let sink = 0;
  for (let i = 0; i < 1000; i++) sink += sel.todayStats(ff.store.get()).minutes;
  const stats1000Ms = performance.now() - tStats;

  const nav = performance.getEntriesByType('navigation')[0] || {};
  const resources = performance.getEntriesByType('resource');
  const mem = performance.memory || {};
  const slowest = Object.entries(timings).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, ms]) => [id, Math.round(ms * 10) / 10]);
  const slowestSync = Object.entries(syncTimings).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, ms]) => [id, Math.round(ms * 10) / 10]);

  if (observer) observer.disconnect();
  return {
    bootMs: ff.bootMs,
    domReadyMs: Math.round((nav.domContentLoadedEventEnd || 0) * 10) / 10,
    loadMs: Math.round((nav.loadEventEnd || 0) * 10) / 10,
    pages: ids.length,
    switchTotal2Rounds: Math.round(total),
    slowest,
    slowestSync,
    stats1000Ms: Math.round(stats1000Ms * 10) / 10,
    sink,
    longTasks: { count: longTasks.length, max: longTasks.length ? Math.max(...longTasks) : 0, sum: longTasks.reduce((a, b) => a + b, 0) },
    domNodes: document.querySelectorAll('*').length,
    resources: resources.length,
    jsBytes: resources.filter(r => /\.js(\?|$)/.test(r.name)).reduce((a, r) => a + (r.transferSize || 0), 0),
    cssBytes: resources.filter(r => /\.css(\?|$)/.test(r.name)).reduce((a, r) => a + (r.transferSize || 0), 0),
    heapMB: mem.usedJSHeapSize ? Math.round(mem.usedJSHeapSize / 104857.6) / 10 : null,
    sessions: sessions.length,
    collection: collection.length,
  };
})()

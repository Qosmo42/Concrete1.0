/* 第二轮回归：手工补记/修改专注记录后，挑战存档的历史最高连续天数必须同步。 */
(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, steps: [] };
  const startOfDay = (offset) => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + offset);
    return d.getTime();
  };
  const seed = [];
  for (let i = -4; i <= -1; i += 1) {
    const start = startOfDay(i);
    seed.push({
      id: 'seed_streak_' + i,
      start,
      end: start + 30 * 60000,
      min: 30,
      mode: 'pomodoro',
      kind: 'focus',
      taskId: 'qa_p1_manual_task',
      taskTitle: '补记任务',
      tag: '论文',
      completed: true,
    });
  }
  try {
    ff.store.replace({ tasks: [{ id: 'qa_p1_manual_task', title: '补记任务', tag: '论文', done: false, createdAt: Date.now() }], sessions: seed }, 'qa-best-streak');
    await sleep(300);
    ff.registry.activate('pomodoro');
    await sleep(300);
    const before = ff.store.get().garden.challenges || {};
    out.steps.push({ beforeBest: before.bestStreak || 0, beforeAt: before.bestStreakAt || 0 });

    const add = document.querySelector('[data-ref="manualAdd"]');
    if (!add) throw new Error('manual add missing');
    add.click();
    await sleep(150);
    const min = document.querySelector('[data-ref="logMin"]');
    const save = document.querySelector('[data-ref="logSave"]');
    if (min) min.value = '5';
    if (save) save.click();
    await sleep(500);

    const c = (ff.store.get().garden && ff.store.get().garden.challenges) || {};
    const afterBest = Number(c.bestStreak) || 0;
    const afterAt = Number(c.bestStreakAt) || 0;
    out.steps.push({ afterBest, afterAt });
    out.ok = afterBest >= 5 && afterAt > 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()

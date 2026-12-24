// 打包版 P0 端到端：建任务（带预估番茄）→ 真跑 1 分钟→ 周报 → 分享图落盘 → 备份 → 读回恢复
(async () => {
  const { store, timer, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const R = {};

  store.replace({ settings: { timer: { focusMin: 1, breakMin: 1, autoStartBreak: false, autoStartFocus: false, sound: false, notify: true } } }, 'p0-reset');
  await sleep(300);
  store.commit('p0:task', (d) => {
    d.tasks.push({ id: 'p0t', title: 'P0 流程验证', tag: '论文', estPomodoros: 3, done: false, createdAt: Date.now(), doneAt: null, note: '' });
  });
  R.taskAdded = store.get().tasks.length === 1 && store.get().tasks[0].estPomodoros === 3;

  registry.activate('pomodoro');
  await sleep(500);
  timer.startFocus({ minutes: 1, taskId: 'p0t' });
  R.started = timer.snapshot().status;
  // 等真实计时跑完（最多 75 秒），不靠固定 sleep
  const t0 = Date.now();
  while (store.get().sessions.length === 0 && Date.now() - t0 < 75000) await sleep(1000);
  await sleep(1500);
  console.log('[p0] focus finished at ' + Math.round((Date.now() - t0) / 1000) + 's');

  const d = store.get();
  const last = d.sessions[d.sessions.length - 1];
  R.focus = {
    sessions: d.sessions.length,
    min: last ? last.min : null,
    completed: last ? last.completed : null,
    taskId: last ? last.taskId : null,
    taskPomo: d.tasks[0] ? d.sessions.filter(s => s.taskId === 'p0t').length : null,
    doneCount: last ? last.taskId === 'p0t' : false,
  };

  registry.activate('weekly');
  await sleep(700);
  R.weekly = {
    title: (document.querySelector('.weekly-page .wk-big strong') || {}).textContent || null,
    pomo: (document.querySelector('.weekly-page .wk-pomo strong') || {}).textContent || null,
    tasks: [...document.querySelectorAll('.weekly-page .wk-task-name')].map(e => e.textContent),
  };
  console.log('[p0] weekly done');
  const shareBtn = document.querySelector('[data-act="share"]');
  if (shareBtn) shareBtn.click();
  await sleep(500);
  const canvas = document.querySelector('.share-canvas');
  if (canvas && window.ff && window.ff.savePng) {
    const dataUrl = canvas.toDataURL('image/png');
    const saved = await window.ff.savePng({ dataUrl, name: '研途番茄-P0.png' });
    R.share = { ok: !!saved.ok, bytes: saved.bytes || 0, path: saved.filePath || null };
  } else R.share = { ok: false, reason: 'no canvas/api' };
  console.log('[p0] share done');

  const b = await window.ff.backupNow();
  R.backup = { ok: !!b.ok, path: b.filePath || null, bytes: b.bytes || 0 };
  const st = await window.ff.backupStatus();
  R.backupStatus = { ok: !!st.ok, count: st.count || 0, lastAt: st.lastAt || 0, lastFile: st.lastFile || null };
  console.log('[p0] backup done');

  const imp = b.ok && b.filePath ? await window.ff.importRead({ path: b.filePath }) : await window.ff.importRead();
  let restored = false;
  if (imp && imp.ok && imp.text) {
    try {
      store.replace(JSON.parse(imp.text), 'p0-restore');
      await sleep(400);
      restored = store.get().tasks.length === 1 && store.get().sessions.length >= 1;
    } catch (e) { R.restoreErr = e.message; }
  }
  R.restore = { ok: !!restored, path: imp && imp.filePath ? imp.filePath : null, bytes: imp && imp.text ? imp.text.length : 0 };
  console.log('[p0] restore done');

  // 特殊植物 5%：用固定种子的随机数抽 20000 次
  const mod = await import('app://local/data/plants.js');
  let seed = 20261110;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  let sp = 0;
  for (let i = 0; i < 20000; i++) if (mod.drawSeed('autumn', rand).season === 'special') sp++;
  R.specialRate = sp / 20000;

  return R;
})();

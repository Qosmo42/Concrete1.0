(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const base = JSON.parse(JSON.stringify(ff.store.get()));
  const today = new Date();
  const key = (d) => {
    const x = new Date(today.getFullYear(), today.getMonth(), today.getDate() - d);
    return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
  };
  const at = (d, hour) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - d, hour, 0, 0).getTime();
  const tasks = ['整理方案', '写周总结', '读资料', '项目复盘'];
  const sessions = [];
  for (let d = 0; d < 7; d++) {
    for (let i = 0; i < 3; i++) {
      const start = at(d, 9 + i * 3);
      sessions.push({
        start, end: start + (48 + d * 5 + i * 7) * 60000,
        min: 48 + d * 5 + i * 7, kind: 'focus', completed: true,
        taskTitle: tasks[(d + i) % tasks.length], taskTag: ['工作', '学习', '生活'][(d + i) % 3],
        tag: ['工作', '学习', '生活'][(d + i) % 3],
      });
    }
  }
  const diary = {};
  diary[key(0)] = { mood: '🌤', note: '把方案的主线捋顺了，明天继续补细节。' };
  diary[key(1)] = { mood: '🌱', note: '下午状态一般，但把最难的一段先做完了。' };
  ff.store.replace({ ...base, sessions, diary }, 'qa-r19-review-shot');
  ff.store.commit('qa-r19-review-view', (d) => {
    d.settings.ui.statsView = 'review';
    d.settings.ui.statsBarDays = 7;
  });
  ff.registry.activate('pomodoro');
  await sleep(500);
  ff.registry.activate('stats');
  await sleep(1800);
  document.querySelector('#page-host')?.scrollTo(0, 0);
  await sleep(90000);
  return { ok: true };
})()

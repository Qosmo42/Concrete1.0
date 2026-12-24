(async () => {
  const ff = window.__ff;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const pad = (n) => String(n).padStart(2, '0');
  const d = new Date();
  const today = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const now = Date.now();
  const startToday = new Date(today + 'T00:00:00').getTime();
  // 昨天 22:00 长成，现在还没到 24 小时。旧算法会显示“今天”，应按自然日显示“昨天”。
  const lastAt = startToday - 2 * 3600000;
  ff.store.replace({
    garden: {
      daily: { date: today, speciesId: 'spring_铃兰' },
      current: null,
      collection: [{
        speciesId: 'spring_铃兰',
        firstAt: lastAt - 3600000,
        lastAt,
        totalMin: 180,
        count: 2,
        lastTaskTitle: '',
        lastTaskTag: '',
      }],
      restUntil: 0,
      restSpeciesId: '',
    },
  }, 'qa-recent-date');
  ff.registry.activate('forest');
  await wait(350);
  const when = document.querySelector('.recent-when')?.textContent || '';
  return {
    ok: when.indexOf('昨天') >= 0,
    when,
    lastAt,
    startToday,
    now,
  };
})()

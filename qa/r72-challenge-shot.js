/* 截图：赛季继承规则 UI（上季 VIII → 本赛季起始 V，低档标继承段位）。 */
(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const base = ff.store.get();
  const start = new Date('2026-10-01T08:00:00+08:00').getTime();
  const sessions = Array.from({ length: 41 }, (_, i) => ({
    kind: 'focus',
    start: start + i * 60000,
    min: 600,
    completed: true,
    taskTitle: '',
    tag: '',
  }));
  ff.store.replace({
    ...base,
    sessions,
    garden: {
      ...(base.garden || {}),
      challenges: { records: {}, pending: [], bestStreak: 0, bestStreakAt: 0 },
    },
  }, 'qa-r72-shot');
  ff.registry.activate('forest');
  await sleep(800);
  const host = document.getElementById('dialog-host');
  if (host && !host.hidden) { host.hidden = true; host.innerHTML = ''; }
  document.querySelector('[data-ref="challengeBtn"]')?.click();
  await sleep(1200);
  const dlg = document.querySelector('.challenge-center-dialog');
  const body = dlg?.querySelector('.challenge-center-body');
  const rankCard = dlg?.querySelector('.challenge-rank-card');
  // 只截段位卡：临时收起上方挑战分组，避免滚动后卡头被标题遮住。
  dlg?.querySelectorAll('.challenge-group, .challenge-fairy-card').forEach((node) => { node.style.display = 'none'; });
  if (body && rankCard) {
    body.scrollTop = 0;
    await sleep(700);
  }
  const shot = await window.ff.capturePage();
  const saved = shot && shot.ok
    ? await window.ff.savePng({ dataUrl: shot.dataUrl, name: 'r72-challenge-rank-inherit.png' })
    : null;
  return { ok: !!saved && saved.ok, dlg: !!dlg, saved };
})()

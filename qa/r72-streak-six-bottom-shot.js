/* 截图：朝朝暮暮六档详情底部（V / VI 与 Lumine）。 */
(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const base = ff.store.get();
  ff.store.replace({
    ...base,
    sessions: [],
    garden: {
      ...(base.garden || {}),
      challenges: { records: {}, pending: [], bestStreak: 0, bestStreakAt: 0 },
    },
  }, 'qa-r72-streak-bottom-shot');
  ff.registry.activate('forest');
  await sleep(800);
  const host = document.getElementById('dialog-host');
  if (host && !host.hidden) { host.hidden = true; host.innerHTML = ''; }
  document.querySelector('[data-ref="challengeBtn"]')?.click();
  await sleep(1200);
  document.querySelector('[data-challenge-open="streak"]')?.click();
  await sleep(1200);
  const dlg = document.querySelector('.challenge-detail-dialog');
  const body = dlg?.querySelector('.challenge-detail-body');
  if (body) body.scrollTop = body.scrollHeight;
  await sleep(500);
  const shot = await window.ff.capturePage();
  const saved = shot && shot.ok
    ? await window.ff.savePng({ dataUrl: shot.dataUrl, name: 'r72-streak-six-bottom.png' })
    : null;
  return { ok: !!saved && saved.ok, dlg: !!dlg, tiers: dlg?.querySelectorAll('.challenge-detail-tier').length || 0, saved };
})()

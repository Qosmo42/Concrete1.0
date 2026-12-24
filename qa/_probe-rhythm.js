(async () => {
  const ff = window.__ff; const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  ff.registry.activate('pomodoro'); await sleep(400);
  const q = () => (document.querySelector('[data-ref="rhythmSummary"]') || {}).textContent;
  const before = q();
  const ok = ff.store.commit('qa-probe', d => { d.settings.timer.roundsPerLong = 1; });
  await sleep(500);
  return { ok: true, before, after: q(), stored: ff.store.get().settings.timer.roundsPerLong, commitOk: ok };
})()

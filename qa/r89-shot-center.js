(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ff = window.__ff;
  const s = ff.store.get();
  const now = Date.now();
  const ids = ['spring_粉橡树', 'summer_橡树', 'autumn_黄橡树'];
  ff.store.replace({
    ...s,
    garden: { ...(s.garden || {}), collection: ids.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 600, count: 1 })) },
  }, 'qa-r89-shot-center');
  ff.registry.activate('forest');
  await sleep(900);
  const btn = document.querySelector('[data-ref="challengeBtn"]');
  if (btn) btn.click();
  await sleep(1100);
  const cards = [...document.querySelectorAll('.challenge-center-card')];
  const oak = cards.find((c) => (c.textContent || '').indexOf('收集四色橡树') >= 0);
  if (oak) oak.scrollIntoView({ block: 'center' });
  await sleep(500);
  return true;
})()

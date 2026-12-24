(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  try { ff.focusMode && ff.focusMode.close && ff.focusMode.close(); } catch (e) {}
  await sleep(600);
  const now = Date.now();
  const s = ff.store.get();
  ff.store.replace({
    ...s,
    garden: {
      ...(s.garden || {}),
      collection: [
        { speciesId: 'spring_樱花', firstAt: now - 86400000, lastAt: now, totalMin: 620, count: 2 },
        { speciesId: 'summer_大王花', firstAt: now - 86400000, lastAt: now, totalMin: 400, count: 1 },
      ],
    },
  }, 'qa-shot109b');
  ff.registry.activate('catalog');
  await sleep(1200);
  const spring = document.querySelector('.cat-tab[data-season="spring"]');
  if (spring) spring.click();
  await sleep(800);
  const card = document.querySelector('.cat-card[data-plant="spring_樱花"]');
  card?.click();
  await sleep(1000);
  const ok = !!(document.querySelector('.cat-detail, .cat-detail-panel, [data-plant-detail]'));
  return { ok, card: !!card, html: (document.querySelector('.cat-detail') || {}).className || '' };
})()

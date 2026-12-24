(async () => {
  const ff = window.__ff;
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
  }, 'qa-shot109');
  ff.registry.activate('catalog');
  await new Promise((r) => setTimeout(r, 1000));
  const spring = document.querySelector('.cat-tab[data-season="spring"]');
  if (spring) spring.click();
  await new Promise((r) => setTimeout(r, 700));
  const card = document.querySelector('.cat-card[data-plant="spring_樱花"]');
  card?.click();
  await new Promise((r) => setTimeout(r, 900));
  const shot = await window.ff.capturePage();
  const saved = shot && shot.ok ? await window.ff.savePng({ dataUrl: shot.dataUrl, name: 'bg109-catalog.png' }) : null;
  return { ok: !!saved && saved.ok, saved };
})()

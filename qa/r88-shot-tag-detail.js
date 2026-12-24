(async () => {
  const ff = window.__ff;
  const now = Date.now();
  const s = ff.store.get();
  ff.store.replace({
    ...s,
    garden: {
      ...(s.garden || {}),
      collection: [
        { speciesId: 'special_冬日香料', firstAt: now - 86400000, lastAt: now, totalMin: 1300, count: 1 },
      ],
    },
  }, 'qa-r88-shot');
  ff.registry.activate('catalog');
  await new Promise((r) => setTimeout(r, 900));
  const tab = document.querySelector('.cat-tab[data-season="special"]');
  if (tab) tab.click();
  await new Promise((r) => setTimeout(r, 900));
  const card = document.querySelector('.cat-card[data-plant="special_霜愿树"]');
  if (card) {
    card.scrollIntoView({ block: 'center' });
    await new Promise((r) => setTimeout(r, 500));
    card.click();
  }
  await new Promise((r) => setTimeout(r, 800));
  return true;
})()

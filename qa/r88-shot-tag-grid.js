(async () => {
  const ff = window.__ff;
  const s = ff.store.get();
  ff.store.replace({ ...s, garden: { ...(s.garden || {}), collection: [] } }, 'qa-r88-grid');
  ff.registry.activate('catalog');
  await new Promise((r) => setTimeout(r, 900));
  const tab = document.querySelector('.cat-tab[data-season="special"]');
  if (tab) tab.click();
  await new Promise((r) => setTimeout(r, 900));
  const card = document.querySelector('.cat-card[data-plant="special_霜愿树"]');
  if (card) card.scrollIntoView({ block: 'center' });
  await new Promise((r) => setTimeout(r, 600));
  return true;
})()

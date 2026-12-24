(async () => {
  const ff = window.__ff;
  const s = ff.store.get();
  const now = Date.now();
  const ids = ['special_紫橡树', 'special_星珊瑚', 'fairy_蓝花楹精灵', 'fairy_天竺葵精灵', 'fairy_TinyTAN-RM·铁线莲', 'special_霜愿树'];
  ff.store.replace({
    ...s,
    garden: { ...(s.garden || {}), collection: ids.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 600, count: 1 })) },
  }, 'qa-r89-shot');
  const tab = document.querySelector('.cat-tab[data-season="special"]');
  if (tab) tab.click();
  await new Promise((r) => setTimeout(r, 800));
  const card = document.querySelector('.cat-card[data-plant="fairy_TinyTAN-RM·铁线莲"]');
  if (card) card.scrollIntoView({ block: 'center' });
  await new Promise((r) => setTimeout(r, 400));
  return true;
})()

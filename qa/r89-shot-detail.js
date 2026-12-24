(async () => {
  const ff = window.__ff;
  const now = Date.now();
  const ids = ['special_紫橡树', 'special_星珊瑚', 'fairy_蓝花楹精灵', 'fairy_天竺葵精灵', 'fairy_TinyTAN-RM·铁线莲', 'special_霜愿树'];
  const s = ff.store.get();
  ff.store.replace({
    ...s,
    garden: { ...(s.garden || {}), collection: ids.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 600, count: 1 })) },
  }, 'qa-r89-shot-detail');
  const tab = document.querySelector('.cat-tab[data-season="special"]');
  if (tab) tab.click();
  await new Promise((r) => setTimeout(r, 700));
  const card = document.querySelector('.cat-card[data-plant="special_紫橡树"]');
  if (card) card.click();
  await new Promise((r) => setTimeout(r, 700));
  return true;
})()

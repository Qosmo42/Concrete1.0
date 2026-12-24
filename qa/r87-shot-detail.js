(async () => {
  const ff = window.__ff;
  const now = Date.now();
  const s = ff.store.get();
  ff.store.replace({
    ...s,
    garden: {
      ...(s.garden || {}),
      collection: [
        { speciesId: 'spring_玫瑰', firstAt: now - 86400000, lastAt: now, totalMin: 620, count: 2 },
        { speciesId: 'special_五月蛋糕树', firstAt: now - 86400000, lastAt: now, totalMin: 900, count: 1 },
      ],
    },
  }, 'qa-shot');
  ff.registry.activate('catalog');
  await new Promise((r) => setTimeout(r, 1000));
  const spring = document.querySelector('.cat-tab[data-season="spring"]');
  if (spring) spring.click();
  await new Promise((r) => setTimeout(r, 700));
  const card = document.querySelector('.cat-card[data-plant="spring_玫瑰"]');
  if (card) card.click();
  await new Promise((r) => setTimeout(r, 900));
  return true;
})()

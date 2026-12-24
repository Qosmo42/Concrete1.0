/* R90 阶段过渡截图：打开专注层后把玫瑰推到下一阶段，截过渡中段 */
(async () => {
  const ff = window.__ff;
  const P = await import('app://local/data/plants.js');
  const plant = P.plantById('spring_玫瑰');
  const base = ff.store.get();
  const now = Date.now();
  ff.store.replace({
    ...base,
    garden: {
      ...base.garden,
      current: {
        speciesId: plant.id,
        minutes: 96,
        growMin: plant.growMin,
        plantedAt: now - 3 * 86400000,
        deadlineAt: now + 86400000,
        mode: 'normal',
        lastAt: now,
      },
    },
  });
  ff.focusMode.open();
  await new Promise(r => setTimeout(r, 900));
  const cur = ff.store.get().garden.current;
  ff.store.replace({
    ...ff.store.get(),
    garden: { ...ff.store.get().garden, current: { ...cur, minutes: 150 } },
  });
  return 'swap';
})()

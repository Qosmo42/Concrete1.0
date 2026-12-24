/* R90 专注模式截图：放一株玫瑰在种，打开专注层 */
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
  await new Promise(r => setTimeout(r, 1200));
  return {
    open: ff.focusMode.isOpen(),
    plant: document.querySelector('.focus-mode').dataset.plant,
    stage: document.querySelector('.focus-mode').dataset.stage,
    src: document.querySelector('.focus-mode').dataset.src,
    clock: document.querySelector('.focus-mode').dataset.clock,
    bg: getComputedStyle(document.querySelector('.focus-mode')).getPropertyValue('--fm-image'),
  };
})()

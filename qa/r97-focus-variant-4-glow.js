/* R97 专注背景方案 4：柔光加强（保留浅色，但三团光影更清楚） */
(async () => {
  const ff = window.__ff;
  const P = await import('app://local/data/plants.js');
  const plant = P.plantById('spring_玫瑰');
  const base = ff.store.get();
  const now = Date.now();
  const qaTask = {
    id: 'r97-focus-variant-task',
    title: '论文复现：整理实验数据并写结果分析',
    tag: '实验',
    done: false,
    createdAt: now,
    updatedAt: now,
  };
  ff.store.replace({
    ...base,
    tasks: [qaTask, ...(Array.isArray(base.tasks) ? base.tasks : [])],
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
  ff.timer.setTask(qaTask.id);
  ff.focusMode.open();
  await new Promise((r) => setTimeout(r, 500));
  const el = document.querySelector('.focus-mode');
  const sky = el.querySelector('.fm-sky');
  const aurora = el.querySelector('.fm-aurora');
  const warm = el.querySelector('.fm-blob.is-warm');
  const lilac = el.querySelector('.fm-blob.is-lilac');
  const leaf = el.querySelector('.fm-blob.is-leaf');
  sky.style.background = [
    'radial-gradient(880px 700px at 2% -18%, rgba(249, 199, 111, 0.56), rgba(249, 199, 111, 0) 70%)',
    'radial-gradient(760px 640px at 102% -12%, rgba(195, 166, 222, 0.48), rgba(195, 166, 222, 0) 72%)',
    'radial-gradient(1040px 760px at 46% 118%, rgba(134, 177, 132, 0.44), rgba(134, 177, 132, 0) 74%)',
    'linear-gradient(160deg, #fffdf6 0%, #f6f7e9 54%, #eee4d6 100%)',
  ].join(',');
  aurora.style.filter = 'blur(18px)';
  aurora.style.opacity = '1';
  warm.style.width = '70vw';
  warm.style.height = '70vw';
  warm.style.background = 'radial-gradient(circle, rgba(255, 222, 151, 0.64) 0%, rgba(255, 222, 151, 0.20) 42%, rgba(255, 222, 151, 0) 70%)';
  lilac.style.width = '62vw';
  lilac.style.height = '62vw';
  lilac.style.background = 'radial-gradient(circle, rgba(199, 169, 226, 0.52) 0%, rgba(199, 169, 226, 0.16) 44%, rgba(199, 169, 226, 0) 72%)';
  leaf.style.width = '86vw';
  leaf.style.height = '64vw';
  leaf.style.background = 'radial-gradient(circle, rgba(122, 170, 127, 0.48) 0%, rgba(122, 170, 127, 0.13) 46%, rgba(122, 170, 127, 0) 72%)';
  await new Promise((r) => setTimeout(r, 700));
  return { variant: 'glow', open: ff.focusMode.isOpen(), task: el.querySelector('.fm-task')?.textContent.trim() };
})()

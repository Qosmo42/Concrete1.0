/* R97 专注背景方案 2：暖金纸面（奶油更暖、金橘光更明显） */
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
    'radial-gradient(950px 760px at 2% -18%, rgba(247, 188, 86, 0.68), rgba(247, 188, 86, 0) 70%)',
    'radial-gradient(620px 520px at 102% -8%, rgba(211, 178, 196, 0.24), rgba(211, 178, 196, 0) 72%)',
    'radial-gradient(900px 620px at 50% 118%, rgba(136, 158, 101, 0.28), rgba(136, 158, 101, 0) 72%)',
    'linear-gradient(165deg, #fff5de 0%, #f9ebd2 52%, #efdfc4 100%)',
  ].join(',');
  aurora.style.filter = 'blur(20px)';
  aurora.style.opacity = '0.98';
  warm.style.width = '68vw';
  warm.style.height = '68vw';
  warm.style.background = 'radial-gradient(circle, rgba(255, 215, 128, 0.74) 0%, rgba(255, 215, 128, 0.26) 42%, rgba(255, 215, 128, 0) 70%)';
  lilac.style.background = 'radial-gradient(circle, rgba(207, 179, 221, 0.28) 0%, rgba(207, 179, 221, 0.08) 44%, rgba(207, 179, 221, 0) 72%)';
  leaf.style.background = 'radial-gradient(circle, rgba(129, 165, 116, 0.26) 0%, rgba(129, 165, 116, 0.07) 46%, rgba(129, 165, 116, 0) 72%)';
  await new Promise((r) => setTimeout(r, 700));
  return { variant: 'warm', open: ff.focusMode.isOpen(), task: el.querySelector('.fm-task')?.textContent.trim() };
})()

/* R97 专注背景方案 3：清透薄荷（底色更白，浅绿和淡紫更清透） */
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
    'radial-gradient(760px 600px at 6% -16%, rgba(242, 216, 159, 0.28), rgba(242, 216, 159, 0) 70%)',
    'radial-gradient(680px 560px at 98% -8%, rgba(183, 184, 224, 0.42), rgba(183, 184, 224, 0) 72%)',
    'radial-gradient(940px 660px at 48% 116%, rgba(128, 177, 146, 0.44), rgba(128, 177, 146, 0) 72%)',
    'linear-gradient(165deg, #fbfdf8 0%, #eff8f1 56%, #deede0 100%)',
  ].join(',');
  aurora.style.filter = 'blur(26px)';
  aurora.style.opacity = '1';
  warm.style.background = 'radial-gradient(circle, rgba(250, 228, 177, 0.34) 0%, rgba(250, 228, 177, 0.1) 42%, rgba(250, 228, 177, 0) 70%)';
  lilac.style.background = 'radial-gradient(circle, rgba(187, 181, 229, 0.46) 0%, rgba(187, 181, 229, 0.14) 44%, rgba(187, 181, 229, 0) 72%)';
  leaf.style.background = 'radial-gradient(circle, rgba(118, 171, 136, 0.46) 0%, rgba(118, 171, 136, 0.13) 46%, rgba(118, 171, 136, 0) 72%)';
  await new Promise((r) => setTimeout(r, 700));
  return { variant: 'fresh', open: ff.focusMode.isOpen(), task: el.querySelector('.fm-task')?.textContent.trim() };
})()

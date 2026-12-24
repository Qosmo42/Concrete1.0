/* R98 专注截图：树木立绘 + 脚下小土地 + 无边框左上任务 */
(async () => {
  const ff = window.__ff;
  const P = await import('app://local/data/plants.js');
  const plant = P.plantById('spring_樱花');
  const base = ff.store.get();
  const now = Date.now();
  const qaTask = {
    id: 'r98-focus-ground-tree-task',
    title: '设计评审：梳理交互流程与边界场景',
    tag: '设计',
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
        minutes: 320,
        growMin: plant.growMin,
        plantedAt: now - 2 * 86400000,
        deadlineAt: now + 86400000,
        mode: 'normal',
        lastAt: now,
      },
    },
  });
  ff.timer.setTask(qaTask.id);
  ff.focusMode.open();
  await new Promise((r) => setTimeout(r, 1200));
  return {
    open: ff.focusMode.isOpen(),
    plant: plant.id,
    task: document.querySelector('.fm-task')?.textContent.trim(),
    ground: document.querySelector('.fm-ground')?.getBoundingClientRect().width,
  };
})()

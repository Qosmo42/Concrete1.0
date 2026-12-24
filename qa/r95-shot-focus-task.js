/* R95 专注模式截图：带当前任务名、缩小后的植物与丁达尔光 */
(async () => {
  const ff = window.__ff;
  const P = await import('app://local/data/plants.js');
  const plant = P.plantById('spring_玫瑰');
  const base = ff.store.get();
  const now = Date.now();
  const task = {
    id: 'qa-r95-task',
    title: '第四轮审计：花园与挑战逻辑',
    done: false,
    createdAt: now,
    updatedAt: now,
  };
  ff.store.replace({
    ...base,
    tasks: [task, ...(Array.isArray(base.tasks) ? base.tasks : [])],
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
  ff.timer.setTask(task.id);
  ff.focusMode.open();
  await new Promise(r => setTimeout(r, 1100));
  const root = document.querySelector('.focus-mode');
  const taskNode = root.querySelector('.fm-task');
  return {
    open: ff.focusMode.isOpen(),
    task: taskNode && !taskNode.hidden ? taskNode.textContent.trim() : '',
    artW: Math.round(root.querySelector('.fm-art-stack').getBoundingClientRect().width),
    scene: getComputedStyle(root).getPropertyValue('--fm-image'),
  };
})()

/* R98 专注截图：空状态，确认土地跟随立绘一起隐藏 */
(async () => {
  const ff = window.__ff;
  const base = ff.store.get();
  const now = Date.now();
  const qaTask = {
    id: 'r98-focus-empty-task',
    title: '论文复现：整理实验数据并写结果分析',
    tag: '实验',
    done: false,
    createdAt: now,
    updatedAt: now,
  };
  ff.store.replace({
    ...base,
    tasks: [qaTask, ...(Array.isArray(base.tasks) ? base.tasks : [])],
    garden: { ...base.garden, current: null },
  });
  ff.timer.setTask(qaTask.id);
  ff.focusMode.open();
  await new Promise((r) => setTimeout(r, 900));
  return { open: ff.focusMode.isOpen(), stack: document.querySelector('.fm-art-stack')?.style.visibility };
})()

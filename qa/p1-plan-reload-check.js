(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  ff.registry.activate('tasks');
  await sleep(350);
  const weekBtn = document.querySelector('[data-ref="planRange"] button[data-r="week"]');
  const allBtn = document.querySelector('[data-ref="planRange"] button[data-r="all"]');
  const text = document.querySelector('.task-row .task-plan-val')?.textContent || '';
  return {
    stored: ff.store.get().settings.ui.taskPlanRange,
    weekActive: weekBtn ? weekBtn.classList.contains('is-active') : false,
    allInactive: allBtn ? !allBtn.classList.contains('is-active') : false,
    text,
    ok: ff.store.get().settings.ui.taskPlanRange === 'week'
      && weekBtn && weekBtn.classList.contains('is-active')
      && allBtn && !allBtn.classList.contains('is-active')
      && text.includes('本周实际 25 分钟'),
  };
})()

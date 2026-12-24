(async () => {
  const { store } = window.__ff;
  const model = await import('app://local/core/model.js');
  const tplMod = await import('app://local/core/task-templates.js');
  store.replace({}, 'qa-repeat-seed-reset');
  await new Promise(r => setTimeout(r, 200));
  const tpl = model.makeTemplate({ title: '每日读文献', tag: '论文', estPomodoros: 2, repeat: 'daily' });
  store.commit('qa-repeat-seed', (d) => { d.taskTemplates = [tpl]; d.tasks = []; });
  const spawned = tplMod.spawnDueTemplates(store);
  await new Promise(r => setTimeout(r, 300));
  return { template: tpl.id, spawned, tasks: store.get().tasks.length, today: store.get().tasks.map(t => ({ id: t.id, templateId: t.templateId, templateDate: t.templateDate, done: t.done })) };
})();

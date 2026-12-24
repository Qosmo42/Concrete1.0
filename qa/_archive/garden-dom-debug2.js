// 临时排查：复现 extra-tools 的种子与专注页查询
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  store.replace({}, 'qa-debug-reset');
  await sleep(250);
  store.commit('qa-debug-seed', (d) => {
    d.tools.wait = { name: '离心机', durationMin: 1, targetMs: 60000, status: 'idle', baseMs: 0, startedAt: 0, doneAt: 0 };
    d.tools.counter = { value: 0, updatedAt: 0 };
    d.settings.ui.gardenTab = 'flower';
  });
  await sleep(300);
  registry.activate('pomodoro');
  await sleep(700);
  return {
    lastPage: store.get().settings.ui.lastPage,
    tools: store.get().tools,
    pomoTools: !!document.querySelector('.pomo-tools'),
    toolsMin: !!document.querySelector('.tools-min'),
    counterAdd: !!document.querySelector('.counter-add'),
    bodyStart: document.body.innerText.slice(0, 200),
  };
})();

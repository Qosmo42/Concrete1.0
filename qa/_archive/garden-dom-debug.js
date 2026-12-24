// 临时排查：确认专注页工具卡在隔离存档中是否挂载
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  store.replace({}, 'qa-debug-reset');
  await sleep(250);
  registry.activate('pomodoro');
  await sleep(600);
  return {
    lastPage: store.get().settings.ui.lastPage,
    pomoTools: !!document.querySelector('.pomo-tools'),
    toolsMin: !!document.querySelector('.tools-min'),
    toolsName: !!document.querySelector('.tools-name'),
    page: document.querySelector('.page')?.className,
    pageText: document.body.innerText.slice(0, 300),
  };
})();

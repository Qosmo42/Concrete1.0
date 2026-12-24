(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  store.replace({}, 'qa-activate-debug');
  await sleep(300);
  const before = registry.activeId;
  const ret = registry.activate('weekly');
  await sleep(900);
  return {
    before,
    ret,
    active: registry.activeId,
    enabled: registry.isEnabled('weekly'),
    modules: store.get().settings.modules,
    navHas: !!document.querySelector('#nav .nav-item[data-nav="weekly"]'),
    navWeekly: document.querySelector('#nav .nav-item[data-nav="weekly"]') ? true : false,
    pageTitles: [...document.querySelectorAll('#page-host > .page-host:not(.page-keepalive)')].map(x => ((x.querySelector('h1') || {}).textContent || '')),
  };
})()

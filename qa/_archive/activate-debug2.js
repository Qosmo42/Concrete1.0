(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = [];
  store.replace({}, 'qa-activate-debug');
  await sleep(300);
  for (const id of ['pomodoro', 'stats', 'weekly', 'ddl', 'weather', 'noise', 'tasks']) {
    const ret = registry.activate(id);
    for (let i = 0; i < 30 && registry.activeId !== id; i++) await sleep(100);
    await sleep(400);
    const roots = [...document.querySelectorAll('#page-host > .page-host')].filter(x => !x.classList.contains('page-keepalive'));
    out.push({
      id,
      ret,
      active: registry.activeId,
      enabled: registry.isEnabled(id),
      roots: roots.length,
      titles: roots.map(x => ((x.querySelector('h1') || {}).textContent || '')),
    });
  }
  return out;
})()

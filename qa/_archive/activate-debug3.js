(async () => {
  const { registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(500);
  const out = [];
  for (const id of ['pomodoro', 'tasks', 'weekly', 'ddl', 'toolkit', 'weather', 'notes', 'settings']) {
    const ret = registry.activate(id);
    await sleep(1200);
    const activeValue = registry.activeId;
    const nav = document.querySelector('#nav .nav-item.is-active');
    const roots = [...document.querySelectorAll('#page-host > .page-host')].filter(x => !x.classList.contains('page-keepalive'));
    out.push({
      id,
      ret,
      activeValue,
      nav: nav ? nav.getAttribute('data-nav') : null,
      roots: roots.length,
      titles: roots.map(x => ((x.querySelector('h1') || {}).textContent || '')),
      classes: roots.map(x => x.className),
    });
  }
  return out;
})()

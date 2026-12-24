(async () => {
  const { registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(500);
  const ids = registry.list().map(d => d.id);
  const out = [];
  for (const id of ids) {
    const ret = registry.activate(id);
    await sleep(1200);
    out.push({
      id,
      ret,
      activeValue: registry.activeId,
      nav: (() => { const n = document.querySelector('#nav .nav-item.is-active'); return n ? n.getAttribute('data-nav') : null; })(),
      title: (() => { const roots = [...document.querySelectorAll('#page-host > .page-host')].filter(x => !x.classList.contains('page-keepalive')); const last = roots[roots.length - 1]; return last ? ((last.querySelector('h1') || {}).textContent || '') : ''; })(),
      roots: [...document.querySelectorAll('#page-host > .page-host')].filter(x => !x.classList.contains('page-keepalive')).length,
    });
  }
  return out;
})()

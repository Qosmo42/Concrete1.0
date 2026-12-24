(async () => {
  const { registry } = window.__ff;
  registry.activate('tasks');
  await new Promise(r => setTimeout(r, 300));
  const row = document.querySelector('.task-add-row');
  const box = (e) => e ? { w: Math.round(e.getBoundingClientRect().width), x: Math.round(e.getBoundingClientRect().left), flex: getComputedStyle(e).flex, width: getComputedStyle(e).width } : null;
  return {
    row: box(row),
    display: row ? getComputedStyle(row).display : null,
    wrap: row ? getComputedStyle(row).flexWrap : null,
    title: box(document.querySelector('.add-title')),
    tag: box(document.querySelector('.add-tag')),
    est: box(document.querySelector('.add-est')),
    btn: box(row ? row.querySelector('.btn') : null),
    css: Array.from(document.styleSheets).map(s => s.href).filter(Boolean).map(h => h.split('/').slice(-2).join('/')),
  };
})();

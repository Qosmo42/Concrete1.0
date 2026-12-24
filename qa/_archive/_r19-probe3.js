(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  ff.registry.activate('stats');
  await sleep(1400);
  return {
    active: ff.registry.activeId,
    h1: Array.from(document.querySelectorAll('h1')).map(x => x.textContent.trim()),
    tabs: Array.from(document.querySelectorAll('.stats-view-tabs button')).map(x => x.textContent.trim()),
    panes: Array.from(document.querySelectorAll('.stats-pane')).map(x => ({ hidden: x.hidden, cls: x.className })),
    body: document.body.innerText.slice(0, 200),
  };
})()

(async () => {
  const { registry } = window.__ff;
  if (registry.activeId !== 'noise') registry.activate('noise');
  await new Promise((r) => setTimeout(r, 900));
  const frame = document.querySelector('.noise-frame');
  return {
    ok: !!(registry && frame && frame.getAttribute('partition') === 'persist:noise'),
    active: registry.activeId,
    nav: document.querySelectorAll('#nav button').length,
    noisePartition: frame ? frame.getAttribute('partition') : null,
    webviewTag: frame ? frame.tagName.toLowerCase() : null,
  };
})()

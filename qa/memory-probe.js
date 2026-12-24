(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try { window.__ff.registry.activate('pomodoro'); } catch (e) { /* 忽略 */ }
  await sleep(30000);
  return {
    ok: true,
    page: document.querySelector('.pomo-stage') ? 'pomodoro' : 'other',
    viewport: { w: window.innerWidth, h: window.innerHeight },
    nodes: document.querySelectorAll('*').length,
  };
})();

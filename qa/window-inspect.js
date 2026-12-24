(async () => {
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  await wait(120);
  const ff = window.__ff;
  return {
    ready: !!(ff && ff.registry),
    page: ff && ff.registry ? ff.registry.activeId : null,
    startMinimized: ff ? ff.store.get().settings.app.startMinimized : null,
    storeBounds: null,
  };
})()

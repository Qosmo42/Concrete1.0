(async () => {
  const ff = window.__ff;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  ff.store.commit('qa:start-minimized', (d) => { d.settings.app.startMinimized = true; });
  await wait(150);
  return {
    startMinimized: ff.store.get().settings.app.startMinimized,
    boundsFile: true,
  };
})()

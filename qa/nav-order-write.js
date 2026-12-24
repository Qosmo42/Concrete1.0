(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  store.replace({}, 'qa-nav-order-write');
  await sleep(300);
  const desired = ['tasks', 'weather', 'stats', 'forest', 'toolkit', 'ddl', 'catalog', 'notes', 'noise', 'weekly'];
  const saved = registry.setNavOrder(desired);
  store.flush();
  await sleep(900);
  return { saved, navIds: registry.navIds(), persisted: store.get().settings.ui.navOrder };
})()

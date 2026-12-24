(async () => {
  const { store, registry } = window.__ff;
  return {
    stored: store.get().settings.ui.navOrder,
    navIds: registry.navIds(),
    navDom: [...document.querySelectorAll('#nav .nav-item')].map(x => x.dataset.nav),
  };
})()

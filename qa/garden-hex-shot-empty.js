(async () => {
  const { store, registry } = window.__ff;
  store.replace({}, 'qa-hex-empty-seed');
  await new Promise((r) => setTimeout(r, 260));
  store.commit('qa-hex-empty-seed', (d) => {
    d.settings.ui.gardenTab = 'flower';
    d.garden.collection = [];
    d.garden.decor = [];
    d.garden.slots = { flower: {}, tree: {} };
    d.garden.layout = {};
  });
  await new Promise((r) => setTimeout(r, 420));
  registry.activate('forest');
  await new Promise((r) => setTimeout(r, 420));
  const scene = document.querySelector('.garden-scene');
  if (scene) scene.scrollIntoView({ block: 'center', inline: 'nearest' });
})();

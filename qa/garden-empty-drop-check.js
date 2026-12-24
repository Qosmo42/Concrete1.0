// 空花园接收仓库拖放专项：没有已摆放植物时也必须能直接种下第一株。
(async () => {
  const R = {};
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const plants = await import('app://local/data/plants.js');

  store.replace({}, 'qa-empty-garden-reset');
  await sleep(220);
  const flower = plants.PLANTS.find(p => p.type === 'flower');
  store.commit('qa-empty-garden-seed', (d) => {
    d.settings.ui.gardenTab = 'flower';
    d.garden.collection = [{
      speciesId: flower.id, firstAt: Date.now() - 86400000, lastAt: Date.now(),
      totalMin: 120, count: 2,
    }];
    d.garden.decor = [];
    d.garden.slots = { flower: {}, tree: {} };
    d.garden.layout = {};
  });
  await sleep(250);
  registry.activate('forest');
  await sleep(900);

  const scene = document.querySelector('.garden-scene');
  const stock = document.querySelector('.garden-stock[draggable="true"]');
  R.before = {
    empty: !!document.querySelector('.garden-empty'),
    plants: document.querySelectorAll('.garden-scene .garden-plant').length,
    draggable: !!stock,
  };

  if (scene && stock) {
    const sr = scene.getBoundingClientRect();
    const dt = new DataTransfer();
    const x = 0.5, y = 0.5;
    stock.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    const key = dt.getData('text/plain');
    scene.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: sr.left + sr.width * x, clientY: sr.top + sr.height * y }));
    scene.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: sr.left + sr.width * x, clientY: sr.top + sr.height * y }));
    const ghost = !!document.querySelector('.garden-drop-ghost');
    scene.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: sr.left + sr.width * x, clientY: sr.top + sr.height * y }));
    await sleep(500);
    const slot = store.get().garden.slots.flower[key];
    R.after = {
      key,
      ghost,
      empty: !!document.querySelector('.garden-empty'),
      plants: document.querySelectorAll('.garden-scene .garden-plant').length,
      decor: store.get().garden.decor.length,
      slot,
    };
  }

  R.ok = R.before.empty && R.before.plants === 0 && R.before.draggable
    && R.after && R.after.ghost && !R.after.empty
    && R.after.plants === 1 && R.after.decor === 1
    && Number.isInteger(R.after.slot) && R.after.slot >= 0 && R.after.slot < 160;
  return R;
})();

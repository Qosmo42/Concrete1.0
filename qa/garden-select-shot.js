(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const plants = await import('app://local/data/plants.js');
  const flower = plants.PLANTS.find((p) => p.type === 'flower');
  const keys = [0, 1, 2].map((i) => flower.id + '#' + i);
  store.replace({}, 'qa-garden-select-shot-reset');
  store.commit('qa-garden-select-shot-seed', (d) => {
    d.settings.ui.gardenTab = 'flower';
    d.garden.collection = [{ speciesId: flower.id, firstAt: Date.now(), lastAt: Date.now(), totalMin: 10, count: 3 }];
    d.garden.decor = keys.slice();
    d.garden.layout = {
      [keys[0]]: { x: 50, y: 40, z: 1 },
      [keys[1]]: { x: 50, y: 40, z: 2 },
      [keys[2]]: { x: 50, y: 40, z: 3 },
    };
  });
  await sleep(600);
  registry.activate('forest');
  await sleep(900);
  const scene = document.querySelector('.garden-scene');
  if (scene) scene.scrollIntoView({ block: 'center', inline: 'nearest' });
  await sleep(300);
  const top = document.querySelector('.garden-plant[data-plant-key="' + keys[2] + '"]')
    || document.querySelector('.garden-plant');
  if (!top) return { ok: false, error: 'no plant' };
  const rect = top.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const click = async (pointerId) => {
    const node = document.querySelector('.garden-scene .garden-plant');
    node.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, cancelable: true, pointerId, button: 0, clientX: x, clientY: y,
    }));
    window.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, cancelable: true, pointerId, button: 0, clientX: x, clientY: y,
    }));
    await sleep(260);
  };
  await click(61);
  await click(62);
  await sleep(500);
  const selected = document.querySelector('.garden-plant.is-selected');
  return {
    ok: !!selected,
    selected: selected ? selected.dataset.plantKey : null,
    note: (document.querySelector('.garden-note') || {}).textContent || '',
  };
})()

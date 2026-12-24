/* 花园占用格限制：满园 160/160 时把一株拖到另一株所在格，两株都不能换位或重叠。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 12000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(120);
    }
    return null;
  };
  const plants = await import('app://local/data/plants.js');
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  try {
    store.replace({}, 'qa-garden-block-reset');
    await sleep(250);
    const keys = [];
    for (const p of plants.PLANTS) {
      if (p.type !== 'flower') continue;
      for (let i = 0; i < 40; i++) keys.push(p.id + '#' + i);
      if (keys.length >= 160) break;
    }
    const collection = plants.PLANTS.filter(p => p.type === 'flower').map((p, i) => ({
      speciesId: p.id, firstAt: Date.now() - 86400000, lastAt: Date.now() - i * 1000, totalMin: 120, count: 40,
    }));
    store.commit('qa-garden-block-seed', (d) => {
      d.settings.ui.gardenTab = 'flower';
      d.garden.collection = collection;
      d.garden.placed = { flower: keys.slice(0, 160), tree: [], grove: [] };
      d.garden.slots = { flower: {}, tree: {}, grove: {} };
    });
    await sleep(300);
    registry.activate('forest');
    await waitFor(() => document.querySelector('.garden-scene .garden-plant'), 10000);
    await sleep(900);

    const nodes = [...document.querySelectorAll('.garden-scene .garden-plant')];
    out.count = nodes.length;
    check('full 160', nodes.length === 160, nodes.length);
    const before = Object.fromEntries(nodes.map(n => [n.dataset.plantKey, Number(n.dataset.slot)]));
    const distinct = new Set(Object.values(before));
    check('all slots unique', distinct.size === nodes.length, distinct.size + '/' + nodes.length);

    const first = nodes[0];
    const other = nodes.find(n => n.dataset.plantKey !== first.dataset.plantKey);
    let key = '';
    if (first && other) {
      const fr = first.getBoundingClientRect();
      const or = other.getBoundingClientRect();
      const fx = fr.left + fr.width / 2;
      const fy = fr.top + fr.height / 2;
      const ox = or.left + or.width / 2;
      const oy = or.top + or.height / 2;
      const hit = document.elementFromPoint(fx, fy)?.closest?.('.garden-plant') || first;
      hit.querySelector('img')?.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, pointerId: 7, button: 0, clientX: fx, clientY: fy,
      }));
      key = document.querySelector('.garden-plant.is-dragging')?.dataset.plantKey || hit.dataset.plantKey;
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 7, clientX: ox, clientY: oy }));
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7, clientX: ox, clientY: oy }));
      await sleep(500);
    }
    const slots = store.get().garden.slots.flower || {};
    const otherKey = other?.dataset.plantKey || '';
    const afterNode = document.querySelector('.garden-plant[data-plant-key="' + key + '"]');
    const otherNode = document.querySelector('.garden-plant[data-plant-key="' + otherKey + '"]');
    out.drag = {
      key, before: before[key], other: otherKey, otherBefore: before[otherKey],
      after: Number(afterNode?.dataset.slot), otherAfter: Number(otherNode?.dataset.slot),
      stored: Object.keys(slots).length,
    };
    check('dragged stays', Number(afterNode?.dataset.slot) === before[key], out.drag);
    check('target stays', Number(otherNode?.dataset.slot) === before[otherKey], out.drag);
    check('no duplicate slots', new Set([...document.querySelectorAll('.garden-scene .garden-plant')].map(n => n.dataset.slot)).size === 160);
    check('no overwrite saved', Object.keys(slots).every(k => before[k] == null || Number(slots[k]) === before[k]), out.drag);

    out.ok = out.errors.length === 0;
  } catch (e) {
    out.errors.push(String(e && e.stack || e));
    out.ok = false;
  }
  return out;
})()

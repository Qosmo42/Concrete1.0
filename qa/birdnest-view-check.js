/* 鸟窝木存档修复验收：用真实存档副本渲染树木花园，确认礼物树已出现。 */
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const waitFor = async (fn, timeout = 12000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(120);
    }
    return null;
  };
  try {
    await waitFor(() => window.__ff && window.__ff.registry, 15000);
    const { store, registry } = window.__ff;
    const data = () => store.get();
    check('store-loaded', !!data(), !!data());
    const g = data().garden || {};
    const coll = Array.isArray(g.collection) ? g.collection : [];
    const nest = coll.find(x => x && x.speciesId === 'winter_鸟窝木');
    check('birdnest-in-collection', !!nest, nest && { count: nest.count, totalMin: nest.totalMin });
    check('birdnest-in-decor', Array.isArray(g.decor) && g.decor.includes('winter_鸟窝木#0'), g.decor);
    check('birdnest-tree-slot', !!(g.slots && g.slots.tree && g.slots.tree['winter_鸟窝木#0'] === 0), g.slots && g.slots.tree);

    registry.activate('forest');
    await sleep(900);
    const next = document.querySelector('[data-ref="gardenNext"]');
    check('garden-switch-exists', !!next, !!next);
    if (next) {
      // 四座园：花草 → 溪畔 → 树木 → 树林，按顺序点到树木花园即可（不写死点几次）
      for (let i = 0; i < 3; i++) {
        const cur = data().settings && data().settings.ui && data().settings.ui.gardenTab;
        if (cur === 'tree') break;
        next.click();
        await sleep(700);
      }
    }
    const tab = data().settings && data().settings.ui && data().settings.ui.gardenTab;
    check('garden-tab-tree', tab === 'tree', tab);
    const nodes = Array.from(document.querySelectorAll('#page-host .garden-plant'));
    const keys = nodes.map(n => n.dataset && n.dataset.plantKey).filter(Boolean);
    check('birdnest-node-visible', keys.includes('winter_鸟窝木#0'), keys);
    const nestNode = nodes.find(n => n.dataset && n.dataset.plantKey === 'winter_鸟窝木#0');
    check('birdnest-has-image', !!nestNode && !!nestNode.querySelector('img'), nestNode && nestNode.querySelector('img') && nestNode.querySelector('img').src);
    check('birdnest-label', !!nestNode && String(nestNode.getAttribute('title') || '').includes('鸟窝木'), nestNode && nestNode.getAttribute('title'));
    out.ok = out.errors.length === 0;
  } catch (err) {
    out.ok = false;
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()

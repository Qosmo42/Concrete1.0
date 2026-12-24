/* 探查：树木花园里网格占了场景画面的哪一块，好按这个比例重画背景 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  const s = store.get();
  const now = Date.now();
  const treeIds = ['spring_樱花', 'spring_竹子', 'spring_紫藤', 'spring_杏花', 'winter_雪松', 'autumn_枫树'];
  const col = treeIds.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 620, count: 1 }));
  store.replace({
    ...s,
    settings: { ...(s.settings || {}), ui: { ...((s.settings || {}).ui || {}), gardenTab: 'tree' } },
    garden: {
      ...(s.garden || {}),
      current: null,
      decor: treeIds.map((id) => id + '#0'),
      layout: {},
      slots: {},
      collection: col,
    },
  }, 'geo');
  registry.activate('forest');
  await sleep(2400);

  const rel = (r, base) => ({
    l: +((r.left - base.left) / base.width).toFixed(3),
    t: +((r.top - base.top) / base.height).toFixed(3),
    r: +((r.right - base.left) / base.width).toFixed(3),
    b: +((r.bottom - base.top) / base.height).toFixed(3),
    w: Math.round(r.width),
    h: Math.round(r.height),
  });

  const sc = document.querySelector('.garden-scene');
  const grid = sc.querySelector('.garden-grid');
  const cells = [...grid.children];
  const sr = sc.getBoundingClientRect();
  const gr = grid.getBoundingClientRect();
  const plants = [...sc.querySelectorAll('.garden-plant')].map((p) => rel(p.getBoundingClientRect(), sr));
  const first = cells[0] ? rel(cells[0].getBoundingClientRect(), sr) : null;
  const last = cells.length ? rel(cells[cells.length - 1].getBoundingClientRect(), sr) : null;
  const cs = getComputedStyle(sc);

  // 场景里真正画出来的那部分图（cover + position 后的可见窗口）
  const out = {
    ok: true,
    checks: [],
    scene: { w: Math.round(sr.width), h: Math.round(sr.height), ratio: +(sr.width / sr.height).toFixed(3) },
    bg: { size: cs.backgroundSize, pos: cs.backgroundPosition, image: (cs.backgroundImage || '').match(/gardens\/[a-z\-]+\.png/)?.[0] },
    grid: rel(gr, sr),
    firstCell: first,
    lastCell: last,
    cellCount: cells.length,
    plants,
    rowGap: cells.length > 1 ? +(cells[10].getBoundingClientRect().top - cells[0].getBoundingClientRect().top).toFixed(1) : 0,
  };

  // 截图：整屏一张，用于核对植物压在背景树的哪里
  const shot = await window.ff.capturePage();
  if (shot && shot.ok) {
    const saved = await window.ff.savePng({ dataUrl: shot.dataUrl, name: 'garden-geo.png' });
    out.saved = saved && saved.ok ? saved.bytes : JSON.stringify(saved);
  }
  return out;
})()

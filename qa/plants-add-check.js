/* 新植物验收：11 条图鉴数据、贴图尺寸与图鉴页渲染。 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const waitFor = async (fn, timeout = 15000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(120);
    }
    return null;
  };
  const expected = [
    { id: 'spring_山梅花', name: '山梅花', season: 'spring', type: 'flower', growMin: 240, days: 2 },
    { id: 'spring_春之橡树', name: '春之橡树', season: 'spring', type: 'tree', growMin: 450, days: 3 },
    { id: 'summer_大花葱', name: '大花葱', season: 'summer', type: 'flower', growMin: 180, days: 2 },
    { id: 'summer_红蘑菇', name: '红蘑菇', season: 'summer', type: 'flower', growMin: 210, days: 2 },
    { id: 'summer_夜星花', name: '夜星花', season: 'summer', type: 'flower', growMin: 240, days: 2 },
    { id: 'summer_夏之橡树', name: '夏之橡树', season: 'summer', type: 'tree', growMin: 450, days: 3 },
    { id: 'autumn_秋之橡树', name: '秋之橡树', season: 'autumn', type: 'tree', growMin: 450, days: 3 },
    { id: 'autumn_水杉', name: '水杉', season: 'autumn', type: 'tree', growMin: 570, days: 4 },
    { id: 'winter_鹿角蕨', name: '鹿角蕨', season: 'winter', type: 'tree', growMin: 420, days: 3 },
    { id: 'winter_冬之橡树', name: '冬之橡树', season: 'winter', type: 'tree', growMin: 450, days: 3 },
    { id: 'winter_木棉', name: '木棉', season: 'winter', type: 'tree', growMin: 570, days: 4 },
  ];

  try {
    await waitFor(() => window.__ff && window.__ff.registry);
    const plants = await import('app://local/data/plants.js');
    const { PLANTS, PLANT_BY_ID } = plants;
    check('plants-total-133', PLANTS.length === 133, PLANTS.length);
    check('plants-unique-ids', new Set(PLANTS.map((p) => p.id)).size === PLANTS.length, PLANTS.length);
    check('plants-new-count', expected.every((e) => !!PLANT_BY_ID.get(e.id)), expected.length);

    for (const e of expected) {
      const p = PLANT_BY_ID.get(e.id);
      const artName = e.id.slice(e.season.length + 1) + '.webp';
      check('plant-' + e.id + '-fields', !!p
        && p.name === e.name
        && p.season === e.season
        && p.type === e.type
        && p.growMin === e.growMin
        && p.days === e.days
        && p.art === 'assets/plants/' + e.season + '/' + artName
        && String(p.desc || '').length >= 10, p);
    }

    const imageResults = await Promise.all(expected.map((e) => new Promise((resolve) => {
      const p = PLANT_BY_ID.get(e.id);
      const img = new Image();
      img.onload = () => resolve({ id: e.id, ok: img.naturalWidth === 256 && img.naturalHeight === 256, w: img.naturalWidth, h: img.naturalHeight });
      img.onerror = () => resolve({ id: e.id, ok: false, w: 0, h: 0 });
      img.src = p ? p.art : '';
    })));
    check('plant-images-256', imageResults.every((r) => r.ok), imageResults);

    // 全图鉴 133 张贴图统一验收：季节目录、同名 WebP、实际加载 256×256
    const expectedArt = (p) => 'assets/plants/' + p.season + '/' + p.name + '.webp';
    check('plant-all-art-paths', PLANTS.every((p) => p.art === expectedArt(p)),
      PLANTS.filter((p) => p.art !== expectedArt(p)).map((p) => [p.id, p.art]));
    const allImages = await Promise.all(PLANTS.map((p) => new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ id: p.id, ok: img.naturalWidth === 256 && img.naturalHeight === 256, w: img.naturalWidth, h: img.naturalHeight });
      img.onerror = () => resolve({ id: p.id, ok: false, w: 0, h: 0 });
      img.src = p.art;
    })));
    check('plant-all-images-256', allImages.every((r) => r.ok), allImages.filter((r) => !r.ok));

    const { registry } = window.__ff;
    registry.activate('catalog');
    await sleep(900);
    const allTab = document.querySelector('#page-host [data-season="all"]');
    check('catalog-all-tab', !!allTab, !!allTab);
    if (allTab) {
      allTab.click();
      await sleep(500);
    }
    const cards = Array.from(document.querySelectorAll('#page-host .cat-card'));
    check('catalog-card-count', cards.length === 133, cards.length);
    const ids = new Set(cards.map((c) => c.dataset.plant));
    check('catalog-new-cards', expected.every((e) => ids.has(e.id)), expected.filter((e) => !ids.has(e.id)).map((e) => e.id));
    for (const e of expected) {
      const card = cards.find((c) => c.dataset.plant === e.id);
      check('plant-' + e.id + '-card', !!card && card.title === e.name && String(card.textContent).includes('限时 ' + e.days + ' 天'), card && card.textContent);
    }
    out.ok = out.errors.length === 0;
  } catch (err) {
    out.ok = false;
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()

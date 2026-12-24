/* 探查：两个花园的标签、容量、背景、格子数，并各截一张图 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  const io = window.ff;
  const now = Date.now();
  const s = store.get();
  const flowerIds = ['spring_玫瑰', 'winter_草莓马卡龙', 'spring_郁金香'];
  const treeIds = ['spring_樱花', 'spring_竹子', 'spring_紫藤'];
  const col = (ids, min) => ids.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: min, count: 1 }));
  store.replace({
    ...s,
    settings: { ...(s.settings || {}), ui: { ...((s.settings || {}).ui || {}), gardenTab: 'flower' } },
    garden: {
      ...(s.garden || {}),
      current: null,
      decor: [...flowerIds, ...treeIds].map((id) => id + '#0'),
      layout: {},
      slots: {},
      collection: [...col(flowerIds, 450), ...col(treeIds, 620)],
    },
  }, 'probe3');
  registry.activate('forest');
  await sleep(2400);

  const snap = () => {
    const sc = document.querySelector('.garden-scene');
    if (!sc) return null;
    const cs = getComputedStyle(sc);
    const r = sc.getBoundingClientRect();
    const q = (sel) => (document.querySelector(sel) || {}).textContent || '';
    return {
      cls: sc.className,
      name: q('.garden-switch-name').trim(),
      sub: q('[data-ref="gardenSub"]').trim(),
      note: q('[data-ref="gardenNote"]').slice(0, 30),
      whCount: q('.garden-warehouse-count').trim(),
      bg: (cs.backgroundImage || '').match(/gardens\/[a-z\-]+\.png/g),
      cells: sc.querySelectorAll('.garden-grid > *').length,
      plants: sc.querySelectorAll('.garden-plant').length,
      rect: [Math.round(r.width), Math.round(r.height)],
    };
  };
  const out = { ok: true, checks: [] };
  out.flower = snap();
  document.querySelector('.garden-scene').scrollIntoView({ block: 'center' });
  await sleep(500);
  const shotF = await io.capturePage();
  document.querySelector('[data-ref="gardenNext"]').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  await sleep(1500);
  out.tree = snap();
  document.querySelector('.garden-scene').scrollIntoView({ block: 'center' });
  await sleep(500);
  const shotT = await io.capturePage();
  out.shots = [shotF && shotF.ok, shotT && shotT.ok];

  if (shotF && shotF.ok && shotT && shotT.ok) {
    const k = 0.52;
    const w = Math.round(shotF.width * k);
    const h = Math.round(shotF.height * k);
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h * 2;
    const cx = cv.getContext('2d');
    const load = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.src = src; });
    const [a, b] = await Promise.all([load(shotF.dataUrl), load(shotT.dataUrl)]);
    cx.drawImage(a, 0, 0, w, h);
    cx.drawImage(b, 0, h, w, h);
    const saved = await io.savePng({ dataUrl: cv.toDataURL('image/png'), name: 'probe-gardens.png' });
    out.saved = saved && saved.ok ? saved.bytes : JSON.stringify(saved);
  }
  return out;
})()

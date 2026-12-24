/* 探查：怀疑 .cat-detail-slot 的 backdrop-filter 造成子图不重绘 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  const io = window.ff;
  const now = Date.now();
  const s = store.get();
  const col = [{ speciesId: 'winter_水仙', firstAt: now - 86400000, lastAt: now, totalMin: 400, count: 1 }];
  store.replace({
    ...s,
    settings: { ...(s.settings || {}), theme: 'dark' },
    garden: { ...(s.garden || {}), current: null, collection: col },
  }, 'stageprobe-bf');
  document.documentElement.dataset.theme = 'dark';
  registry.activate('catalog');
  await sleep(2200);
  const card = document.querySelector('.cat-card[data-plant="winter_水仙"]')
    || Array.from(document.querySelectorAll('.cat-card')).find((n) => (n.textContent || '').includes('水仙'));
  if (!card) return { ok: false, why: 'no card' };
  card.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  await sleep(1800);

  const slot = document.querySelector('.cat-detail-slot');
  if (!slot) return { ok: false, why: 'no slot', cards: document.querySelectorAll('.cat-card').length };
  const before = getComputedStyle(slot).backdropFilter;
  const shotA = await io.capturePage();

  // 关掉 backdrop-filter，看图片是否全部出现
  slot.style.backdropFilter = 'none';
  slot.style.webkitBackdropFilter = 'none';
  await sleep(1200);
  const shotB = await io.capturePage();

  let saved = null;
  if (shotA && shotA.ok && shotB && shotB.ok) {
    const k = 0.5;
    const w = Math.round(shotA.width * k);
    const h = Math.round(shotA.height * k);
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h * 2;
    const cx = cv.getContext('2d');
    const load = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.src = src; });
    const a = await load(shotA.dataUrl);
    const b = await load(shotB.dataUrl);
    cx.drawImage(a, 0, 0, w, h);
    cx.drawImage(b, 0, h, w, h);
    saved = await io.savePng({ dataUrl: cv.toDataURL('image/png'), name: '_bf-compare.png' });
  }
  return { ok: true, before, saved: saved && saved.ok };
})()

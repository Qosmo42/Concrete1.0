/* 探查：深色主题下逐阶回看图是否白框（水仙） */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  const io = window.ff;
  const now = Date.now();
  const s = store.get();
  const ids = ['winter_水仙', 'winter_雪松', 'spring_玫瑰'];
  const col = ids.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 400, count: 1 }));
  store.replace({
    ...s,
    settings: { ...(s.settings || {}), theme: 'dark' },
    garden: { ...(s.garden || {}), current: null, collection: col },
  }, 'stageprobe-dark');
  document.documentElement.dataset.theme = 'dark';
  registry.activate('catalog');
  await sleep(1500);

  const card = Array.from(document.querySelectorAll('.cat-card')).find(
    (n) => (n.textContent || '').includes('水仙'));
  if (!card) return { ok: false, why: 'card not found' };
  card.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  await sleep(2400);

  const imgs = Array.from(document.querySelectorAll('.stage-strip img'));
  const info = imgs.map((img, i) => ({
    i: i + 1,
    complete: img.complete,
    nw: img.naturalWidth,
    op: getComputedStyle(img).opacity,
    vis: getComputedStyle(img).visibility,
    filt: getComputedStyle(img).filter,
  }));
  const shot = await io.capturePage();
  let saved = null;
  if (shot && shot.ok) saved = await io.savePng({ dataUrl: shot.dataUrl, name: '_stage-shot-dark.png' });
  return { ok: true, theme: document.documentElement.dataset.theme, imgs: info, saved: saved && saved.ok };
})()

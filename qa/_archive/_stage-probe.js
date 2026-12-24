/* 探查：图鉴详情里生长阶段图是否真的加载（水仙 7 阶） */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  const io = window.ff;
  const now = Date.now();
  const s = store.get();
  const ids = ['winter_水仙', 'winter_雪松', 'spring_玫瑰'];
  const col = ids.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 400, count: 1 }));
  store.replace({ ...s, garden: { ...(s.garden || {}), current: null, collection: col } }, 'stageprobe');
  registry.activate('catalog');
  await sleep(1800);

  const card = Array.from(document.querySelectorAll('.cat-card')).find(
    (n) => (n.textContent || '').includes('水仙'));
  if (!card) return { ok: false, why: 'card not found' };
  card.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  await sleep(2200);

  const imgs = Array.from(document.querySelectorAll('.stage-strip img'));
  const strip = document.querySelector('.stage-strip');
  const info = imgs.map((img, i) => ({
    i: i + 1,
    src: (img.getAttribute('src') || '').replace('assets/plants/winter/水仙/', ''),
    complete: img.complete,
    nw: img.naturalWidth,
    nh: img.naturalHeight,
    lazy: img.getAttribute('loading'),
    rect: (() => { const r = img.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })(),
  }));

  // 再新建独立 img 手动加载同一批文件，对比是不是文件本身的问题
  const fresh = [];
  for (let k = 4; k <= 6; k += 1) {
    const src = 'assets/plants/winter/水仙/stage0' + k + '.webp';
    const res = await new Promise((resolve) => {
      const im = new Image();
      im.onload = () => resolve({ k, ok: true, w: im.naturalWidth });
      im.onerror = () => resolve({ k, ok: false });
      im.src = src;
      setTimeout(() => resolve({ k, ok: 'timeout', w: im.naturalWidth, complete: im.complete }), 3000);
    });
    fresh.push(res);
  }

  const shot = await io.capturePage();
  let saved = null;
  if (shot && shot.ok) {
    saved = await io.savePng({ dataUrl: shot.dataUrl, name: '_stage-shot.png' });
  }
  const stripRect = strip ? strip.getBoundingClientRect() : null;
  return {
    ok: true,
    detailOpen: !!document.querySelector('.cat-detail'),
    stripW: stripRect ? [Math.round(stripRect.width), Math.round(stripRect.height)] : null,
    imgs: info,
    fresh,
    shot: shot && shot.ok,
  };
})()

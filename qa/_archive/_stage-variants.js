/* 探查：同几张贴图用四种渲染方式并排，看哪种会白框 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  const io = window.ff;
  const now = Date.now();
  const s = store.get();
  const ids = ['winter_水仙'];
  const col = ids.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 400, count: 1 }));
  store.replace({
    ...s,
    settings: { ...(s.settings || {}), theme: 'dark' },
    garden: { ...(s.garden || {}), current: null, collection: col },
  }, 'stageprobe-variants');
  document.documentElement.dataset.theme = 'dark';
  registry.activate('catalog');
  await sleep(1500);

  const card = Array.from(document.querySelectorAll('.cat-card')).find(
    (n) => (n.textContent || '').includes('水仙'));
  card.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  await sleep(1500);

  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:20px;top:20px;z-index:99999;background:#0d1a12;padding:12px;'
    + 'display:grid;row-gap:6px;border-radius:10px';
  document.body.appendChild(host);
  const srcs = ['stage04.webp', 'stage05.webp', 'stage06.webp'].map((n) => 'assets/plants/winter/水仙/' + n);

  const row = (label, make) => {
    const line = document.createElement('div');
    line.style.cssText = 'display:flex;gap:8px;align-items:center';
    const tag = document.createElement('span');
    tag.textContent = label;
    tag.style.cssText = 'color:#cfe8d6;font:11px/1 monospace;width:60px';
    line.appendChild(tag);
    srcs.forEach((src) => line.appendChild(make(src)));
    host.appendChild(line);
  };

  row('img', (src) => {
    const im = new Image();
    im.src = src;
    im.style.cssText = 'width:50px;height:50px;object-fit:contain;border-radius:9px;background:#f2f7ee';
    return im;
  });
  row('attr', (src) => {
    const im = document.createElement('img');
    im.width = 50; im.height = 50;
    im.src = src;
    im.style.cssText = 'border-radius:9px;background:#f2f7ee';
    return im;
  });
  row('bg', (src) => {
    const d = document.createElement('div');
    d.style.cssText = 'width:50px;height:50px;border-radius:9px;background:#f2f7ee center/contain no-repeat url(' + src + ')';
    return d;
  });
  // canvas 版：等图片解码后手动画进去
  const cvs = srcs.map((src) => {
    const c = document.createElement('canvas');
    c.width = 100; c.height = 100;
    c.style.cssText = 'width:50px;height:50px;border-radius:9px;background:#f2f7ee';
    const im = new Image();
    im.onload = () => { const g = c.getContext('2d'); g.drawImage(im, 0, 0, 100, 100); };
    im.src = src;
    return c;
  });
  const lineC = document.createElement('div');
  lineC.style.cssText = 'display:flex;gap:8px;align-items:center';
  const tagC = document.createElement('span');
  tagC.textContent = 'canvas';
  tagC.style.cssText = 'color:#cfe8d6;font:11px/1 monospace;width:60px';
  lineC.appendChild(tagC);
  cvs.forEach((c) => lineC.appendChild(c));
  host.appendChild(lineC);

  await sleep(1800);
  const shot = await io.capturePage();
  let saved = null;
  if (shot && shot.ok) saved = await io.savePng({ dataUrl: shot.dataUrl, name: '_stage-variants.png' });
  return { ok: true, saved: saved && saved.ok };
})()

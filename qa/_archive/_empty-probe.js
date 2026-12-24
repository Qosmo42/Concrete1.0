/* 空态提示位置：顶部居中 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { store, registry } = window.__ff;
  const io = window.ff;
  const s = store.get();
  store.replace({
    ...s,
    garden: { ...(s.garden || {}), current: null, decor: [], collection: [], layout: {}, slots: {} },
  }, 'empty-probe');
  registry.activate('focus');
  await sleep(300);
  window.__ff.focusMode.open();
  await sleep(1500);

  const out = { ok: true, checks: [] };
  const measure = () => {
    const line = document.querySelector('.fm-empty-line');
    const box = document.querySelector('.fm-empty');
    if (!line || !box) return null;
    const r = line.getBoundingClientRect();
    const rb = box.getBoundingClientRect();
    return {
      text: (line.textContent || '').trim().slice(0, 20),
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      cx: Math.round((r.left + r.right) / 2),
      vw: window.innerWidth,
      vh: window.innerHeight,
      boxHidden: box.hidden,
      boxTop: Math.round(rb.top),
      boxH: Math.round(rb.height),
    };
  };
  const shots = [];
  for (const key of ['meadow', 'underwater']) {
    const opt = document.querySelector('.fm-scene-opt[data-scene="' + key + '"]');
    if (opt) opt.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await sleep(1200);
    out[key] = measure();
    const cap = await io.capturePage();
    if (cap && cap.ok) shots.push(cap);
  }
  out.shots = shots.length;
  if (shots.length === 2) {
    const k = 0.42;
    const w = Math.round(shots[0].width * k);
    const h = Math.round(shots[0].height * k);
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h * 2;
    const cx = cv.getContext('2d');
    const load = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.src = src; });
    const ims = await Promise.all(shots.map((c) => load(c.dataUrl)));
    ims.forEach((im, i) => cx.drawImage(im, 0, i * h, w, h));
    const saved = await io.savePng({ dataUrl: cv.toDataURL('image/png'), name: 'focus-empty.png' });
    out.saved = saved && saved.ok ? saved.bytes : JSON.stringify(saved);
  }
  return out;
})()

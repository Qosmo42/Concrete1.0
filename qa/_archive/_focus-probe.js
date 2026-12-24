/* 专注页四套背景实装截图 + 几何测量 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { store, registry } = window.__ff;
  const io = window.ff;
  const now = Date.now();
  const s = store.get();
  store.replace({
    ...s,
    garden: {
      ...(s.garden || {}),
      current: {
        speciesId: 'spring_玫瑰',
        plantedAt: now - 3600 * 1000,
        growMin: 450,
        minutes: 260,
        minutesToday: 260,
      },
      collection: [],
      decor: [],
      slots: {},
      layout: {},
    },
  }, 'focus-probe');
  registry.activate('focus');
  await sleep(300);
  const fm = window.__ff.focusMode;
  fm.open();
  await sleep(1600);

  const metric = () => {
    const q = (sel) => document.querySelector(sel);
    const box = (n) => { if (!n) return null; const r = n.getBoundingClientRect(); return { t: Math.round(r.top), b: Math.round(r.bottom), l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) }; };
    const stage = q('.fm-stage');
    const stack = q('.fm-art-stack');
    const art = q('.fm-art-stack .fm-art:not([src=""])') || q('.fm-art-stack .fm-art');
    const clock = q('.fm-clock');
    const tag = q('.fm-tag') || q('.fm-tagbar');
    const head = q('.fm-top');
    return {
      vh: window.innerHeight,
      vw: window.innerWidth,
      stage: box(stage),
      stack: box(stack),
      art: box(art),
      clock: box(clock),
      tag: box(tag),
      head: box(head),
      empty: box(q('.fm-empty')),
      emptyHidden: (q('.fm-empty') || {}).hidden,
      scene: (q('.focus-mode') || {}).dataset.scene,
      patch: (() => { const p = q('.fm-light-patch'); if (!p) return null; const r = p.getBoundingClientRect(); return { t: Math.round(r.top), cy: Math.round(r.top + r.height / 2), w: Math.round(r.width), h: Math.round(r.height) }; })(),
    };
  };

  const out = { ok: true, checks: [], scenes: {} };
  const shots = [];
  for (const key of ['meadow', 'pond', 'underwater', 'snow']) {
    const opt = document.querySelector('.fm-scene-opt[data-scene="' + key + '"]');
    if (opt) opt.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await sleep(1200);
    out.scenes[key] = metric();
    const cap = await io.capturePage();
    if (cap && cap.ok) shots.push(cap);
  }
  out.shots = shots.map((c) => [c.width, c.height]);

  if (shots.length === 4) {
    const k = 0.5;
    const w = Math.round(shots[0].width * k);
    const h = Math.round(shots[0].height * k);
    const cv = document.createElement('canvas');
    cv.width = w * 2; cv.height = h * 2;
    const cx = cv.getContext('2d');
    const load = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.src = src; });
    const ims = await Promise.all(shots.map((c) => load(c.dataUrl)));
    ims.forEach((im, i) => cx.drawImage(im, (i % 2) * w, Math.floor(i / 2) * h, w, h));
    const saved = await io.savePng({ dataUrl: cv.toDataURL('image/png'), name: 'focus-probe.png' });
    out.saved = saved && saved.ok ? saved.bytes : JSON.stringify(saved);
  }
  return out;
})()



(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const ff = window.__ff;
  ff.registry.activate('forest');
  await sleep(800);
  const pick = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return { sel, x: r.x, y: r.y, w: r.width, h: r.height, bottom: r.bottom,
      height: cs.height, maxHeight: cs.maxHeight, maxWidth: cs.maxWidth, marginBottom: cs.marginBottom,
      transform: cs.transform, overflow: cs.overflow, objectFit: cs.objectFit };
  };
  return {
    viewport: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio },
    page: pick('#page-host'),
    hero: pick('.seed-hero'),
    art: pick('.hero-art'),
    wrap: pick('.hero-img-wrap'),
    img: pick('.hero-img'),
    imgNatural: (() => { const i=document.querySelector('.hero-img'); return i ? { nw:i.naturalWidth, nh:i.naturalHeight, src:i.getAttribute('src') } : null; })(),
    scrollHeight: document.getElementById('page-host')?.scrollHeight,
    clientHeight: document.getElementById('page-host')?.clientHeight,
  };
})()

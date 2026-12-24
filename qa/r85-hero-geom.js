/* 量一下首页种子卡里立绘与容器的几何关系，确认新立绘没有被裁掉或溢出 */
(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  ff.registry.activate('forest');
  await sleep(900);
  const pick = (sel) => document.querySelector(sel);
  const rect = (n) => (n ? { x: Math.round(n.x), y: Math.round(n.y), w: Math.round(n.width), h: Math.round(n.height), bottom: Math.round(n.bottom) } : null);
  const art = pick('.seed-hero .hero-art');
  const img = pick('.seed-hero .hero-img');
  const card = pick('.seed-hero');
  const cs = art ? getComputedStyle(art) : null;
  const out = {
    state: card ? card.className : null,
    src: img ? img.getAttribute('src') : null,
    natural: img ? [img.naturalWidth, img.naturalHeight] : null,
    displayed: img ? [img.clientWidth, img.clientHeight] : null,
    card: rect(card && card.getBoundingClientRect()),
    art: rect(art && art.getBoundingClientRect()),
    img: rect(img && img.getBoundingClientRect()),
    artOverflow: cs && cs.overflow,
    imgMaxH: img ? getComputedStyle(img).maxHeight : null,
    fitsInside: !!(art && img) && img.getBoundingClientRect().bottom <= art.getBoundingClientRect().bottom + 0.5,
  };
  return out;
})()

/* 查树木花园到底加载了哪张图（含 ::before/::after 与内联样式） */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  const s = store.get();
  store.replace({
    ...s,
    settings: { ...(s.settings || {}), ui: { ...((s.settings || {}).ui || {}), gardenTab: 'tree' } },
    garden: { ...(s.garden || {}), current: null, decor: [], slots: {}, layout: {}, collection: [] },
  }, 'bgq');
  registry.activate('forest');
  await sleep(2200);
  const sc = document.querySelector('.garden-scene');
  const cs = getComputedStyle(sc);
  const before = getComputedStyle(sc, '::before');
  const after = getComputedStyle(sc, '::after');
  const imgs = [...document.querySelectorAll('.garden-scene img, .garden-scene [style*="background"]')].map((n) => ({
    tag: n.tagName,
    cls: n.className,
    src: n.getAttribute('src') || '',
    bg: (n.getAttribute('style') || '').slice(0, 120),
  }));
  return {
    ok: true,
    checks: [],
    cls: sc.className,
    bgImage: cs.backgroundImage,
    bgSize: cs.backgroundSize,
    bgPos: cs.backgroundPosition,
    beforeImage: before.content !== 'none' ? before.backgroundImage : '(none)',
    afterImage: after.content !== 'none' ? after.backgroundImage : '(none)',
    imgs,
    inline: sc.getAttribute('style'),
  };
})()

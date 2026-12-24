/* 花园分享图：四张数据卡是否画进图里 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { store, registry } = window.__ff;
  const io = window.ff;
  const now = Date.now();
  const s = store.get();
  const flowerIds = ['spring_玫瑰', 'winter_草莓马卡龙', 'spring_郁金香', 'spring_雏菊'];
  const col = (ids) => ids.map((id, i) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now - i * 1000, totalMin: 450, count: 1 }));
  const ids = flowerIds.filter((x) => true);
  store.replace({
    ...s,
    settings: { ...(s.settings || {}), ui: { ...((s.settings || {}).ui || {}), gardenTab: 'flower' } },
    garden: {
      ...(s.garden || {}),
      current: { speciesId: 'spring_玫瑰', plantedAt: now - 3600000, growMin: 450, minutes: 260 },
      decor: ids.map((id) => id + '#0'),
      layout: {}, slots: {},
      collection: col(ids),
    },
  }, 'share-check');
  registry.activate('forest');
  await sleep(2400);

  // 用参考截图里的口径覆盖四张卡的显示值（只影响这次截图，不写存档）
  const setNum = (ref, text, unit) => {
    const n = document.querySelector('[data-ref="' + ref + '"]');
    if (n) n.textContent = text;
    const u = document.querySelector('[data-ref="' + ref + 'Unit"]');
    if (u && unit !== undefined) u.textContent = unit;
  };
  setNum('totalMin', '2941');
  setNum('collected', '2/186');
  setNum('growing', '0', '分钟');
  setNum('streak', '0');

  const scene = document.querySelector('.garden-scene');
  scene.scrollIntoView({ block: 'center' });
  await sleep(400);
  const btn = document.querySelector('[data-ref="gardenShare"]');
  btn.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));

  let img = null;
  for (let i = 0; i < 60; i++) {
    await sleep(250);
    const cand = document.querySelector('.garden-share-mask .garden-share-preview img');
    if (cand && cand.src && cand.src.length > 20000 && cand.complete) { img = cand; break; }
  }
  const out = { ok: false, checks: [] };
  if (!img) return { ok: false, error: '分享图没有生成' };
  const probe = new Image();
  const loaded = await new Promise((res) => { probe.onload = () => res(true); probe.onerror = () => res(false); probe.src = img.src; });
  out.composed = [probe.naturalWidth, probe.naturalHeight];
  out.srcBytes = img.src.length;
  out.gardenRect = (() => { const r = scene.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })();
  out.statsText = Array.from(document.querySelectorAll('.forest-page .sum-card, .sum-card')).map((c) => c.innerText.replace(/\s+/g, ' ').trim()).slice(0, 4);
  const saved = await io.savePng({ dataUrl: img.src, name: 'garden-share-card.png' });
  out.saved = saved && saved.ok ? saved.bytes : JSON.stringify(saved);
  out.loaded = loaded;
  out.ok = loaded && out.composed[0] > 400 && out.composed[1] > 300;
  out.checks = [{ name: 'compose', pass: out.ok, detail: out.composed.join('x') }];
  return out;
})()

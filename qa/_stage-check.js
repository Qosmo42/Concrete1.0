/* 断言：图鉴详情 7 阶贴图全部真的画出来（统计每格内彩色像素占比） */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  const io = window.ff;
  const now = Date.now();
  const s = store.get();
  const col = [{ speciesId: 'winter_水仙', firstAt: now - 86400000, lastAt: now, totalMin: 400, count: 1 }];
  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, ok: !!ok, detail });

  for (const theme of ['dark', 'light', 'dark']) {
    store.replace({
      ...s,
      settings: { ...(s.settings || {}), theme },
      garden: { ...(s.garden || {}), current: null, collection: col },
    }, 'stagecheck-' + theme);
    document.documentElement.dataset.theme = theme;
    registry.activate('catalog');
    await sleep(1400);
    const card = document.querySelector('.cat-card[data-plant="winter_水仙"]');
    if (!card) { add('card-' + theme, false, 'no card'); continue; }
    card.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await sleep(1800);

    const imgs = Array.from(document.querySelectorAll('.stage-strip img'));
    add('count-' + theme, imgs.length === 7, imgs.length);
    // 用离屏 canvas 把每张图重绘一遍，验证解码内容本身是有的
    const drawn = [];
    for (const img of imgs) {
      const cv = document.createElement('canvas');
      cv.width = 24; cv.height = 24;
      const g = cv.getContext('2d');
      g.drawImage(img, 0, 0, 24, 24);
      const d = g.getImageData(0, 0, 24, 24).data;
      let ink = 0;
      for (let i = 0; i < d.length; i += 4) {
        const a = d[i + 3];
        if (a > 40) {
          const r = d[i]; const gg = d[i + 1]; const b = d[i + 2];
          if (Math.max(r, gg, b) - Math.min(r, gg, b) > 24) ink += 1;
        }
      }
      drawn.push(ink);
    }
    add('pixels-' + theme, drawn.every((n) => n > 10), drawn.join(','));
    if (theme === 'dark') {
      const shot = await io.capturePage();
      if (shot && shot.ok) {
        const saved = await io.savePng({ dataUrl: shot.dataUrl, name: '_stage-verify.png' });
        add('shot', saved && saved.ok, saved && saved.bytes);
      }
    }
  }
  return { ok: checks.every((c) => c.ok), checks };
})()

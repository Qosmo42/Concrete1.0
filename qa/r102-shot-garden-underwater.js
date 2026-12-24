/* R102：花园页立绘落地效果 + 海底场景空状态（检查白字在亮水面上的可读性） */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ff = window.__ff;
  const P = await import('app://local/data/plants.js');
  const now = Date.now();
  const s = ff.store.get();
  const ids = ['spring_玫瑰', 'winter_草莓马卡龙', 'spring_郁金香'];
  ff.store.replace({
    ...s,
    settings: { ...(s.settings || {}), ui: { ...((s.settings || {}).ui || {}), gardenTab: 'flower' } },
    garden: {
      ...(s.garden || {}),
      current: null,
      decor: ids.map((id) => id + '#0'),
      layout: {},
      slots: {},
      collection: ids.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 450, count: 1 })),
    },
  }, 'r102');
  ff.registry.activate('forest');
  await sleep(1800);
  const g = await window.ff.capturePage();

  try { localStorage.setItem('yantu.focus.scene', 'underwater'); } catch (e) { /* 忽略 */ }
  ff.focusMode.open();
  await sleep(1700);
  const u = await window.ff.capturePage();

  const SCALE = 0.62;
  const w = Math.round(g.width * SCALE);
  const h = Math.round(g.height * SCALE);
  const pad = 16;
  const cv = document.createElement('canvas');
  cv.width = w + pad * 2;
  cv.height = (h + 30) * 2 + pad;
  const cx = cv.getContext('2d');
  cx.fillStyle = '#f4f4f0';
  cx.fillRect(0, 0, cv.width, cv.height);
  const load = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.src = src; });
  const [gi, ui] = await Promise.all([load(g.dataUrl), load(u.dataUrl)]);
  cx.fillStyle = '#22331f';
  cx.font = '20px "Microsoft YaHei", sans-serif';
  cx.fillText('花园页（新立绘）', pad, 20);
  cx.drawImage(gi, pad, 26, w, h);
  cx.fillText('专注页 · 海底 · 空状态', pad, 26 + h + 26);
  cx.drawImage(ui, pad, 26 + h + 30, w, h);
  const saved = await window.ff.savePng({ dataUrl: cv.toDataURL('image/png'), name: 'r102.png' });
  return { sheet: [cv.width, cv.height], saved: saved && saved.ok ? saved.bytes : saved };
})()

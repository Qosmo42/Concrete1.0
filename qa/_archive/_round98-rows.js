/* R98 行距对比：同一套植物分别在树木花园与树林花园，左右并排 + 标注行距 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  const io = window.ff;
  const now = Date.now();
  const s = store.get();
  const flowerIds = ['spring_玫瑰', 'winter_草莓马卡龙', 'spring_郁金香'];
  const treeIds = ['spring_樱花', 'spring_竹子', 'spring_紫藤'];
  const col = [
    ...flowerIds.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 450, count: 5 })),
    ...treeIds.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 620, count: 25 })),
  ];
  const decor = [];
  for (const id of flowerIds) for (let i = 0; i < 5; i++) decor.push(id + '#' + i);
  for (const id of treeIds) for (let i = 0; i < 25; i++) decor.push(id + '#' + i);
  store.replace({
    ...s,
    settings: { ...(s.settings || {}), theme: 'light', ui: { ...((s.settings || {}).ui || {}), gardenTab: 'flower' } },
    garden: { ...(s.garden || {}), current: null, decor: [], layout: {}, slots: {}, collection: col },
  }, 'rows98');
  await sleep(600);
  store.commit('rows98-decor', (d) => { d.garden.decor = decor.slice(); });
  await sleep(600);
  document.documentElement.classList.remove('theme-dark');
  registry.activate('forest');
  await sleep(1600);
  const exitBtn = document.querySelector('.fm-exit');
  if (exitBtn) { exitBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); await sleep(1200); }
  await sleep(2400);
  document.documentElement.classList.remove('theme-dark');

  const scene = () => document.querySelector('.garden-scene');
  const cls = () => (scene() || {}).className || '';
  const next = () => document.querySelector('[data-ref="gardenNext"]').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  async function goTo(id) {
    for (let i = 0; i < 6; i++) {
      if (cls().includes('is-' + id)) { await sleep(700); return true; }
      const before = cls(); next();
      for (let t = 0; t < 20; t++) { await sleep(200); if (cls() !== before) break; }
      await sleep(800);
    }
    return cls().includes('is-' + id);
  }

  const grab = async (id) => {
    await goTo(id);
    scene().scrollIntoView({ block: 'center' });
    await sleep(900);
    const sc = scene();
    const r = sc.getBoundingClientRect();
    const plants = Array.from(sc.querySelectorAll('.garden-plant'));
    const bottoms = Array.from(new Set(plants.map((n) => Number((n.style.bottom || '0').replace('%', '')))))
      .sort((a, b) => b - a);
    const rowPx = bottoms.length > 1 ? Math.round((bottoms[0] - bottoms[1]) * r.height / 100) : 0;
    const shot = await io.capturePage();
    const k = shot.width / window.innerWidth;
    const cv = document.createElement('canvas');
    cv.width = Math.round(r.width * k); cv.height = Math.round(r.height * k);
    const im = new Image();
    await new Promise((res) => { im.onload = res; im.src = shot.dataUrl; });
    cv.getContext('2d').drawImage(im, Math.round(r.left * k), Math.round(r.top * k), cv.width, cv.height, 0, 0, cv.width, cv.height);
    return { id, rowPx, rows: bottoms.length, w: cv.width, h: cv.height, dataUrl: cv.toDataURL('image/png') };
  };

  const a = await grab('tree');
  const b = await grab('grove');
  const pad = 24;
  const band = 92;
  const W = a.w + b.w + pad * 3;
  const H = Math.max(a.h, b.h) + band + pad * 2;
  const st = document.createElement('canvas');
  st.width = W; st.height = H;
  const sx = st.getContext('2d');
  sx.fillStyle = '#f6f3ea'; sx.fillRect(0, 0, W, H);
  const draw = async (c, x, title, meta) => {
    sx.fillStyle = '#1d2a1f'; sx.font = 'bold 30px "Microsoft YaHei"';
    sx.fillText(title, x + 6, pad + 32);
    sx.fillStyle = '#4f5f52'; sx.font = '23px "Microsoft YaHei"';
    sx.fillText(meta, x + 6, pad + 68);
    const im = new Image();
    await new Promise((res) => { im.onload = res; im.src = c.dataUrl; });
    sx.drawImage(im, x, pad + band);
  };
  await draw(a, pad, '树木花园 · 10 × 6 = 60 格', '行距 ' + a.rowPx + 'px，' + a.rows + ' 排');
  await draw(b, pad * 2 + a.w, '树林花园 · 10 × 6 = 60 格（共享同一仓库）', '行距 ' + b.rowPx + 'px ≈ ' + (b.rowPx / (a.rowPx || 1)).toFixed(2) + ' 倍，' + b.rows + ' 排');
  const saved = await io.savePng({ dataUrl: st.toDataURL('image/png'), name: 'probe98-rows.png' });
  return { ok: true, checks: [], rows: [[a.id, a.rows, a.rowPx, a.h], [b.id, b.rows, b.rowPx, b.h]], saved: saved && saved.ok ? saved.bytes : JSON.stringify(saved) };
})()

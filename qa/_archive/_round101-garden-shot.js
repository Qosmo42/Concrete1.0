/* R101 交付图（花园）：三园 + 树林花园深色模式，四块竖排 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  const io = window.ff;
  const now = Date.now();
  const s0 = store.get();
  const flowerIds = ['spring_玫瑰', 'winter_草莓马卡龙', 'spring_郁金香'];
  const treeIds = ['spring_樱花', 'spring_竹子', 'spring_紫藤'];
  const col = [
    ...flowerIds.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 450, count: 3 })),
    ...treeIds.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 620, count: 3 })),
  ];
  const placed = { flower: [], tree: [], grove: [] };
  for (const id of flowerIds) for (let i = 0; i < 3; i++) placed.flower.push(id + '#' + i);
  for (const id of treeIds) {
    for (let i = 0; i < 2; i++) { placed.tree.push(id + '#' + i); placed.grove.push(id + '#' + i); }
  }
  store.replace({
    ...s0,
    settings: { ...(s0.settings || {}), theme: 'light', ui: { ...((s0.settings || {}).ui || {}), gardenTab: 'flower', gardenMotion: true } },
    garden: { ...(s0.garden || {}), current: null, decor: [], layout: {}, slots: {}, collection: col, placed },
  }, 'shot101garden');
  document.documentElement.dataset.theme = 'light';
  for (let i = 0; i < 30; i++) {
    if (document.querySelector('.garden-scene')) break;
    registry.activate('forest');
    await sleep(400);
  }
  await sleep(900);
  const exit = document.querySelector('.fm-exit');
  if (exit) { exit.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); await sleep(900); }
  await sleep(1200);

  const scene = () => document.querySelector('.garden-scene');
  const cls = () => (scene() || {}).className || '';
  const next = () => document.querySelector('[data-ref="gardenNext"]').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  async function goTo(id) {
    for (let i = 0; i < 8; i++) {
      if (cls().includes('is-' + id)) { await sleep(800); return true; }
      const before = cls();
      next();
      for (let t = 0; t < 24; t++) { await sleep(200); if (cls() !== before) break; }
      await sleep(800);
    }
    return cls().includes('is-' + id);
  }
  async function grab(tag, title, note) {
    scene().scrollIntoView({ block: 'center' });
    await sleep(1000);
    const sc = scene();
    const r = sc.getBoundingClientRect();
    const shot = await io.capturePage();
    const k = shot.width / window.innerWidth;
    const cv = document.createElement('canvas');
    cv.width = Math.round(r.width * k); cv.height = Math.round(r.height * k);
    const im = new Image();
    await new Promise((res) => { im.onload = res; im.src = shot.dataUrl; });
    cv.getContext('2d').drawImage(im, Math.round(r.left * k), Math.round(r.top * k), cv.width, cv.height, 0, 0, cv.width, cv.height);
    return {
      tag, title, note,
      bg: getComputedStyle(sc).backgroundImage,
      plants: sc.querySelectorAll('.garden-plant').length,
      w: cv.width, h: cv.height, dataUrl: cv.toDataURL('image/png'),
    };
  }

  const shots = [];
  for (const id of ['flower', 'tree', 'grove']) {
    await goTo(id);
    shots.push(await grab(id, ((document.querySelector('.garden-switch-name') || {}).textContent || '').trim(), id === 'flower' ? '格子：白色描边、格内透明' : id === 'tree' ? '树木根部落进六边形，手动拖动后也贴格' : '土地换干净草地：没有三叶草、四叶草和野花'));
  }
  // 第三园深色
  document.documentElement.dataset.theme = 'dark';
  await sleep(1400);
  shots.push(await grab('grove-dark', '树林花园 · 深色模式', '与两座树园同一档压暗，入夜不再是一块亮草地'));

  const pad = 24;
  const band = 74;
  const tw = Math.max(...shots.map((c) => c.w));
  const th = shots.reduce((a, c) => a + c.h + band, 0) + pad * 2 + pad * (shots.length - 1);
  const st = document.createElement('canvas');
  st.width = tw + pad * 2; st.height = th;
  const sx = st.getContext('2d');
  sx.fillStyle = '#f6f3ea'; sx.fillRect(0, 0, st.width, st.height);
  let yy = pad;
  for (const c of shots) {
    sx.fillStyle = '#1d2a1f';
    sx.font = 'bold 30px "Microsoft YaHei"';
    sx.fillText(c.title + '　·　' + c.plants + ' 株', pad + 4, yy + 32);
    sx.fillStyle = '#4f5f52';
    sx.font = '21px "Microsoft YaHei"';
    sx.fillText(c.note, pad + 4, yy + 62);
    yy += band;
    const im = new Image();
    await new Promise((res) => { im.onload = res; im.src = c.dataUrl; });
    sx.drawImage(im, pad, yy);
    yy += c.h + pad;
  }
  const saved = await io.savePng({ dataUrl: st.toDataURL('image/png'), name: 'garden101-four.png' });
  document.documentElement.dataset.theme = 'light';
  return {
    ok: true, checks: [],
    log: shots.map((c) => [c.tag, c.title, c.plants, c.w, c.h, c.bg.slice(0, 90)]),
    size: [st.width, st.height],
    saved: saved && (saved.ok ? saved.bytes : JSON.stringify(saved)),
  };
})()

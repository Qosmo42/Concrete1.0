/* R102：树木花园新背景（地面无投影）截图，浅色 + 深色 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  const io = window.ff;
  const now = Date.now();
  const s0 = store.get();
  const treeIds = ['spring_樱花', 'spring_竹子', 'spring_紫藤'];
  const col = treeIds.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 620, count: 3 }));
  const placed = { flower: [], tree: [], grove: [] };
  treeIds.forEach((id) => { for (let i = 0; i < 2; i++) placed.tree.push(id + '#' + i); });
  store.replace({
    ...s0,
    settings: { ...(s0.settings || {}), theme: 'light', ui: { ...((s0.settings || {}).ui || {}), gardenTab: 'tree', gardenMotion: true } },
    garden: { ...(s0.garden || {}), current: null, decor: [], layout: {}, slots: {}, collection: col, placed },
  }, 'shot102tree');
  document.documentElement.dataset.theme = 'light';
  for (let i = 0; i < 30; i++) {
    if (document.querySelector('.garden-scene')) break;
    registry.activate('forest');
    await sleep(400);
  }
  await sleep(1000);
  const exit = document.querySelector('.fm-exit');
  if (exit) { exit.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); await sleep(800); }
  for (let i = 0; i < 8 && !(document.querySelector('.garden-scene') || {}).className?.includes('is-tree'); i++) {
    document.querySelector('[data-ref="gardenNext"]').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await sleep(1200);
  }
  await sleep(1200);
  const grab = async () => {
    const sc = document.querySelector('.garden-scene');
    sc.scrollIntoView({ block: 'center' });
    await sleep(600);
    const r = sc.getBoundingClientRect();
    const shot = await io.capturePage();
    const k = shot.width / window.innerWidth;
    const cv = document.createElement('canvas');
    cv.width = Math.round(r.width * k); cv.height = Math.round(r.height * k);
    const im = new Image();
    await new Promise((res) => { im.onload = res; im.src = shot.dataUrl; });
    cv.getContext('2d').drawImage(im, Math.round(r.left * k), Math.round(r.top * k), cv.width, cv.height, 0, 0, cv.width, cv.height);
    return { dataUrl: cv.toDataURL('image/png'), w: cv.width, h: cv.height, bg: getComputedStyle(sc).backgroundImage.slice(0, 80) };
  };
  const light = await grab();
  document.documentElement.dataset.theme = 'dark';
  await sleep(1200);
  const dark = await grab();
  document.documentElement.dataset.theme = 'light';

  const pad = 24, band = 60;
  const st = document.createElement('canvas');
  st.width = light.w + pad * 2; st.height = (light.h + band) * 2 + pad * 3;
  const sx = st.getContext('2d');
  sx.fillStyle = '#f6f3ea'; sx.fillRect(0, 0, st.width, st.height);
  let y = pad;
  for (const it of [{ c: light, t: '树木花园 · 浅色（地面没有投影）' }, { c: dark, t: '树木花园 · 深色' }]) {
    sx.fillStyle = '#1d2a1f'; sx.font = 'bold 26px "Microsoft YaHei"';
    sx.fillText(it.t, pad + 4, y + 34);
    y += band;
    const im = new Image();
    await new Promise((res) => { im.onload = res; im.src = it.c.dataUrl; });
    sx.drawImage(im, pad, y);
    y += it.c.h + pad;
  }
  const saved = await io.savePng({ dataUrl: st.toDataURL('image/png'), name: 'tree102.png' });
  return { ok: true, checks: [], lightBg: light.bg, darkBg: dark.bg, size: [st.width, st.height], saved: saved && (saved.ok ? saved.bytes : JSON.stringify(saved)) };
})()

/* R105：树林花园新背景（远景树 / 2.5D 斜俯视 / 无树荫）实装截图，浅色 + 深色 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const withTimeout = (p, ms, tag) => Promise.race([
    p,
    new Promise((_, rej) => setTimeout(() => rej(new Error('timeout:' + tag)), ms)),
  ]);
  const { registry, store } = window.__ff;
  const io = window.ff;
  const now = Date.now();
  const s0 = store.get();
  const ids = ['spring_樱花', 'spring_竹子', 'spring_紫藤'];
  const col = ids.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 620, count: 3 }));
  const placed = { flower: [], tree: [], grove: [] };
  ids.forEach((id) => { for (let i = 0; i < 2; i++) placed.grove.push(id + '#' + i); });
  store.replace({
    ...s0,
    settings: { ...(s0.settings || {}), theme: 'light', ui: { ...((s0.settings || {}).ui || {}), gardenTab: 'grove', gardenMotion: false } },
    garden: { ...(s0.garden || {}), current: null, decor: [], layout: {}, slots: {}, collection: col, placed },
  }, 'shot105grove');
  document.documentElement.dataset.theme = 'light';
  for (let i = 0; i < 30; i++) {
    if (document.querySelector('.garden-scene')) break;
    registry.activate('forest');
    await sleep(400);
  }
  await sleep(1000);
  const exit = document.querySelector('.fm-exit');
  if (exit) { exit.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); await sleep(800); }
  for (let i = 0; i < 10; i++) {
    const sc = document.querySelector('.garden-scene');
    if (sc && sc.className.includes('is-grove')) break;
    const next = document.querySelector('[data-ref="gardenNext"]');
    if (!next) break;
    next.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await sleep(1200);
  }
  await sleep(1200);
  const grab = async () => {
    const sc = document.querySelector('.garden-scene');
    sc.scrollIntoView({ block: 'center' });
    await sleep(600);
    const r = sc.getBoundingClientRect();
    const shot = await withTimeout(io.capturePage(), 6000, 'capturePage');
    const k = shot.width / window.innerWidth;
    const cv = document.createElement('canvas');
    cv.width = Math.round(r.width * k); cv.height = Math.round(r.height * k);
    const im = new Image();
    await withTimeout(new Promise((res) => { im.onload = res; im.src = shot.dataUrl; }), 4000, 'img');
    cv.getContext('2d').drawImage(im, Math.round(r.left * k), Math.round(r.top * k), cv.width, cv.height, 0, 0, cv.width, cv.height);
    return { dataUrl: cv.toDataURL('image/png'), w: cv.width, h: cv.height, bg: getComputedStyle(sc).backgroundImage.slice(0, 90) };
  };
  const light = await grab();
  document.documentElement.dataset.theme = 'dark';
  await sleep(1400);
  const dark = await grab();
  document.documentElement.dataset.theme = 'light';

  const pad = 24, band = 60;
  const st = document.createElement('canvas');
  st.width = light.w + pad * 2; st.height = (light.h + band) * 2 + pad * 3;
  const sx = st.getContext('2d');
  sx.fillStyle = '#f6f3ea'; sx.fillRect(0, 0, st.width, st.height);
  let y = pad;
  for (const it of [{ c: light, t: '树林花园 · 浅色（远景树 · 2.5D 斜俯视 · 无树荫）' }, { c: dark, t: '树林花园 · 深色' }]) {
    sx.fillStyle = '#1d2a1f'; sx.font = 'bold 26px "Microsoft YaHei"';
    sx.fillText(it.t, pad + 4, y + 34);
    y += band;
    const im = new Image();
    await withTimeout(new Promise((res) => { im.onload = res; im.src = it.c.dataUrl; }), 4000, 'img2');
    sx.drawImage(im, pad, y);
    y += it.c.h + pad;
  }
  const saved = await withTimeout(io.savePng({ dataUrl: st.toDataURL('image/png'), name: 'bg105-grove.png' }), 8000, 'savePng');
  store.replace({ settings: s0.settings }, 'shot105-clear');
  return { ok: true, lightBg: light.bg, darkBg: dark.bg, size: [st.width, st.height], saved: saved && (saved.ok ? saved.bytes : JSON.stringify(saved)) };
})()

/* R98 三花园截图：装饰在 activate 之前就写好（避免事后 commit 触发二次渲染），逐园等 class 到位再截图 */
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
  }, 'shot98');
  await sleep(600);
  // 装饰必须在图鉴写进去之后再写，否则会按旧数量校验、被剥掉边界那株
  store.commit('shot98-decor', (d) => { d.garden.decor = decor.slice(); });
  await sleep(600);
  document.documentElement.classList.remove('theme-dark');
  registry.activate('forest');
  await sleep(1500);
  // 上次运行可能停在专注模式，先退出，否则截到的是专注页
  const exitBtn = document.querySelector('.fm-exit');
  if (exitBtn) { exitBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); await sleep(1400); }
  await sleep(2200);
  document.documentElement.classList.remove('theme-dark');
  document.documentElement.classList.remove('theme-dark');

  const scene = () => document.querySelector('.garden-scene');
  const cls = () => (scene() || {}).className || '';
  const nameOf = () => ((document.querySelector('.garden-switch-name') || {}).textContent || '').trim();
  const next = () => document.querySelector('[data-ref="gardenNext"]').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));

  async function goTo(id) {
    for (let i = 0; i < 6; i++) {
      if (cls().includes('is-' + id)) { await sleep(700); return true; }
      const before = cls();
      next();
      for (let t = 0; t < 20; t++) {
        await sleep(200);
        if (cls() !== before) break;
      }
      await sleep(800);
    }
    return cls().includes('is-' + id);
  }

  const shots = [];
  const log = [];
  for (const id of ['flower', 'tree', 'grove']) {
    const ok = await goTo(id);
    scene().scrollIntoView({ block: 'center' });
    await sleep(900);
    const sc = scene();
    const r = sc.getBoundingClientRect();
    const label = nameOf();
    const sub = ((document.querySelector('[data-ref="gardenSub"]') || {}).textContent || '').trim();
    const wh = ((document.querySelector('[data-ref="gardenWarehouseCount"]') || {}).textContent || '').trim();
    log.push([id, ok, sc.className, label, sub, wh, sc.querySelectorAll('.garden-plant').length, Math.round(r.height)]);
    const shot = await io.capturePage();
    const k = shot.width / window.innerWidth;
    const cv = document.createElement('canvas');
    cv.width = Math.round(r.width * k); cv.height = Math.round(r.height * k);
    const im = new Image();
    await new Promise((res) => { im.onload = res; im.src = shot.dataUrl; });
    cv.getContext('2d').drawImage(im, Math.round(r.left * k), Math.round(r.top * k), cv.width, cv.height, 0, 0, cv.width, cv.height);
    shots.push({ label, sub, wh, w: cv.width, h: cv.height, dataUrl: cv.toDataURL('image/png') });
  }

  const pad = 20;
  const band = 76;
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
    sx.fillText(c.label, pad + 4, yy + 30);
    sx.fillStyle = '#4f5f52';
    sx.font = '22px "Microsoft YaHei"';
    sx.fillText(c.sub + '　｜　' + c.wh, pad + 4, yy + 62);
    yy += band;
    const im = new Image();
    await new Promise((res) => { im.onload = res; im.src = c.dataUrl; });
    sx.drawImage(im, pad, yy);
    yy += c.h + pad;
  }
  const saved = await io.savePng({ dataUrl: st.toDataURL('image/png'), name: 'probe98-gardens-3.png' });
  return { ok: true, checks: [], log, saved: saved && saved.ok ? saved.bytes : JSON.stringify(saved) };
})()

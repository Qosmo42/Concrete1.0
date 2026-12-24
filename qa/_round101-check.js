/* R101 专项：①草塘恢复无坑 ②树林花园无杂草背景 ③第三园深色 ④拖放后树木仍贴格 ⑤到期语义（不在计时立刻枯 / 计时中等到结束） */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store, bus, focusMode } = window.__ff;
  const now = Date.now();
  const checks = [];
  const add = (name, pass, detail) => checks.push({ name, pass: !!pass, detail: detail === undefined ? '' : String(detail) });

  async function ensureForest() {
    for (let i = 0; i < 30; i++) {
      if (document.querySelector('.garden-scene')) return true;
      const exit = document.querySelector('.fm-exit');
      if (exit) exit.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      registry.activate('forest');
      await sleep(400);
    }
    return !!document.querySelector('.garden-scene');
  }

  const loadSize = (src) => new Promise((res) => {
    const i = new Image();
    i.onload = () => res([i.naturalWidth, i.naturalHeight]);
    i.onerror = () => res(null);
    i.src = src + '?' + Date.now();
  });

  const s0 = store.get();
  const snap = JSON.parse(JSON.stringify(s0));
  const col = [
    { speciesId: 'spring_玫瑰', firstAt: now - 86400000, lastAt: now, totalMin: 300, count: 4 },
    { speciesId: 'spring_樱花', firstAt: now - 86400000, lastAt: now, totalMin: 600, count: 6 },
  ];
  store.replace({
    ...s0,
    settings: {
      ...(s0.settings || {}),
      theme: 'light',
      ui: { ...((s0.settings || {}).ui || {}), gardenTab: 'tree', gardenMotion: true },
    },
    garden: {
      ...(s0.garden || {}),
      current: null, decor: [], layout: {}, slots: {},
      placed: { flower: [], tree: ['spring_樱花#0', 'spring_樱花#1', 'spring_樱花#2'], grove: ['spring_樱花#3', 'spring_樱花#4'] },
      collection: col,
    },
  }, 'r101seed');
  document.documentElement.classList.remove('theme-dark');
  document.documentElement.setAttribute('data-theme', 'light');
  const forestOk = await ensureForest();
  await sleep(1200);
  add('小森林页可用', forestOk, '');

  // ① 草塘回到「没有坑」：资源尺寸回到 1920×1080，中心是草色（不是翻起的土）
  const pond = await loadSize('assets/focus/scene_pond.webp');
  add('草塘尺寸', !!pond && pond[0] === 1920 && pond[1] === 1080, pond && pond.join('x'));
  const pondCenter = await new Promise((res) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 8; c.height = 8;
      const g = c.getContext('2d');
      g.drawImage(img, img.naturalWidth * 0.5 - 40, img.naturalHeight * 0.62 - 40, 80, 80, 0, 0, 8, 8);
      const d = g.getImageData(0, 0, 8, 8).data;
      let r = 0; let gg = 0; let b = 0; let n = 0;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n += 1; }
      res([r / n, gg / n, b / n]);
    };
    img.onerror = () => res(null);
    img.src = 'assets/focus/scene_pond.webp?' + Date.now();
  });
  const grassLike = pondCenter && (pondCenter[0] - pondCenter[1]) < 26 && (pondCenter[0] + pondCenter[1]) / 2 > 170;
  add('草塘中心是草地不是坑', grassLike, pondCenter && pondCenter.map((v) => Math.round(v)).join(',') + ' r-g=' + (pondCenter && Math.round(pondCenter[0] - pondCenter[1])));

  // ② 树林花园背景：尺寸与旧图区分（新图草地干净），并确认文件确实换了
  const grove = await loadSize('assets/gardens/grove-garden.png');
  add('树林背景尺寸', !!grove && grove[0] === 2080 && grove[1] === 800, grove && grove.join('x'));

  // ③ 第三座花园深色模式
  store.commit('r101grove', (d) => { d.settings.ui.gardenTab = 'grove'; });
  for (let i = 0; i < 15 && !document.querySelector('.garden-scene.is-grove'); i++) await sleep(300);
  const scene = document.querySelector('.garden-scene');
  const lightBg = scene ? getComputedStyle(scene).backgroundImage : '';
  add('切到树林花园', !!scene && scene.classList.contains('is-grove'), scene && scene.className);
  add('浅色用新树林背景', /grove-garden\.png/.test(lightBg), lightBg.slice(-60));
  document.documentElement.setAttribute('data-theme', 'dark');
  await sleep(300);
  const darkBg = scene ? getComputedStyle(scene).backgroundImage : '';
  add('深色也换了树林背景', /grove-garden\.png/.test(darkBg), darkBg.slice(-60));
  add('深色有压暗层', /rgba\(8,\s*16,\s*11/.test(darkBg), darkBg.slice(0, 70));
  add('深浅背景不同', darkBg !== lightBg, darkBg === lightBg ? 'same' : 'diff');
  document.documentElement.setAttribute('data-theme', 'light');
  await sleep(200);

  // ④ 拖放后仍贴格：把一株树拖到空六边形，落点必须带 sink
  store.commit('r101tab', (d) => { d.settings.ui.gardenTab = 'tree'; });
  for (let i = 0; i < 15 && !document.querySelector('.garden-plant.is-tree'); i++) await sleep(300);
  const node = document.querySelector('.garden-plant.is-tree');
  const free = Array.from(document.querySelectorAll('.garden-plot')).find((p) => !p.classList.contains('is-planted'));
  let dragDetail = 'node=' + !!node + ', free=' + !!free;
  let sinkAfter = null;
  if (node && free) {
    const from = node.getBoundingClientRect();
    const to = free.getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true, view: window, pointerId: 7, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1 };
    const fire = (type, x, y, buttons) => node.dispatchEvent(new PointerEvent(type, { ...opts, clientX: x, clientY: y, buttons }));
    fire('pointerdown', from.left + from.width / 2, from.top + from.height / 2, 1);
    await sleep(60);
    window.dispatchEvent(new PointerEvent('pointermove', { ...opts, clientX: to.left + to.width / 2, clientY: to.top + to.height / 2 }));
    await sleep(120);
    window.dispatchEvent(new PointerEvent('pointerup', { ...opts, clientX: to.left + to.width / 2, clientY: to.top + to.height / 2, buttons: 0 }));
    await sleep(700);
    const moved = document.querySelector('.garden-plant.is-tree[data-slot="' + free.dataset.slot + '"]');
    if (moved) {
      const mr = moved.getBoundingClientRect();
      const hr = document.querySelector('.garden-plot[data-slot="' + free.dataset.slot + '"] .garden-hex').getBoundingClientRect();
      sinkAfter = (mr.bottom - (hr.top + hr.height / 2)) / hr.height;
      dragDetail += ', slot=' + free.dataset.slot + ', sink=' + sinkAfter.toFixed(2) + ', hexH=' + hr.height.toFixed(1);
    }
  }
  add('拖放后仍压进格子', sinkAfter !== null && sinkAfter > 0.25 && sinkAfter < 0.9, dragDetail);

  // ⑤ 到期语义
  const setIdle = async () => {
    store.commit('r101idle', (d) => { d.timerState = { status: 'idle', kind: 'focus', mode: 'pomodoro', targetMs: 3000000, baseMs: 0 }; });
    bus.emit('timer:state', { status: 'idle', kind: 'focus' });
    await sleep(200);
  };
  const seedOverdue = (min, offsetMs = -3600000) => {
    store.commit('r101cur', (d) => {
      d.garden.current = {
        speciesId: 'spring_玫瑰', mode: 'daily', plantedAt: now - 6 * 86400000,
        deadlineAt: now + offsetMs, growMin: 50, minutes: min, sessions: 1, lastAt: now - 7200000,
      };
    });
  };

  // A. 没在计时 + 已过期 → 立刻枯萎（切走小森林让 settle 走 data 通道）
  registry.activate('pomodoro');
  await sleep(400);
  await setIdle();
  seedOverdue(10);
  await sleep(300);
  store.commit('r101a', (d) => { d.settings.ui.gardenMotion = true; });
  await sleep(800);
  let g = store.get().garden;
  add('不在计时到期→立刻枯萎', !g.current && g.restSpeciesId === 'spring_玫瑰', 'current=' + !!g.current + ', rest=' + g.restSpeciesId);

  // B. 正在计时 + 到期 → 先不枯，等这次计时结束
  // 先种一株还没到期的（否则一落库就按 A 的规则枯了），再把期限改成已过：模拟「计时中跨过期限」
  seedOverdue(10, 3600000);
  await sleep(200);
  store.commit('r101running', (d) => { d.timerState = { status: 'running', kind: 'focus', mode: 'pomodoro', targetMs: 3000000, baseMs: 0 }; });
  bus.emit('timer:state', { status: 'running', kind: 'focus' });
  await sleep(300);
  store.commit('r101b', (d) => { d.settings.ui.gardenMotion = false; d.garden.current.deadlineAt = now - 60000; });
  await sleep(800);
  g = store.get().garden;
  add('计时中到期→先不枯萎', !!g.current && g.current.minutes === 10, 'current=' + !!g.current + ', minutes=' + (g.current && g.current.minutes));

  // C. 这次计时结束仍不够 → 枯萎
  bus.emit('focus:recorded', { session: { kind: 'focus', min: 5, taskTitle: 'R101-C' } });
  await sleep(900);
  g = store.get().garden;
  add('计时结束仍不够→枯萎', !g.current && g.restSpeciesId === 'spring_玫瑰', 'current=' + !!g.current + ', rest=' + g.restSpeciesId);

  // D. 计时中跨过期限，这次结束时刚好攒够 → 成功（宽容）
  await setIdle();
  seedOverdue(44, 3600000);
  await sleep(200);
  store.commit('r101drun', (d) => { d.timerState = { status: 'running', kind: 'focus', mode: 'pomodoro', targetMs: 3000000, baseMs: 0 }; });
  bus.emit('timer:state', { status: 'running', kind: 'focus' });
  store.commit('r101dlate', (d) => { d.garden.current.deadlineAt = now - 60000; });
  await sleep(300);
  bus.emit('focus:recorded', { session: { kind: 'focus', min: 10, taskTitle: 'R101-D' } });
  await sleep(900);
  g = store.get().garden;
  const rose = (g.collection || []).find((x) => x.speciesId === 'spring_玫瑰') || {};
  add('计时结束刚好够→成功', !g.current && Number(rose.count) === 5, 'current=' + !!g.current + ', count=' + rose.count);

  await setIdle();
  const out = { ok: checks.every((c) => c.pass), checks };
  store.replace(snap, 'r101restore');
  return out;
})()

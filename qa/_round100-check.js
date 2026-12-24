/* R100 专项：①收获宽容判定 ②专注页摇摆连续 ③格子白框透明 ④树木下移贴格 ⑤土坑资源 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store, bus, focusMode } = window.__ff;
  const io = window.ff;
  const now = Date.now();
  const checks = [];
  const add = (name, pass, detail) => checks.push({ name, pass: !!pass, detail: detail === undefined ? '' : String(detail) });

  // 等应用装配完成，再切到小森林（启动时可能停在别的页面）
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

  const s0 = store.get();
  const snap = JSON.parse(JSON.stringify(s0));
  const col = [
    { speciesId: 'spring_玫瑰', firstAt: now - 86400000, lastAt: now, totalMin: 300, count: 4 },
    { speciesId: 'spring_樱花', firstAt: now - 86400000, lastAt: now, totalMin: 600, count: 6 },
  ];
  store.replace({
    ...s0,
    settings: { ...(s0.settings || {}), theme: 'light', ui: { ...((s0.settings || {}).ui || {}), gardenTab: 'flower', gardenMotion: true } },
    garden: {
      ...(s0.garden || {}),
      current: null, decor: [], layout: {}, slots: {},
      placed: { flower: ['spring_玫瑰#0', 'spring_玫瑰#1'], tree: ['spring_樱花#0', 'spring_樱花#1', 'spring_樱花#2'], grove: [] },
      collection: col,
    },
    focus: { ...(s0.focus || {}), sessions: [] },
  }, 'r100seed');
  document.documentElement.classList.remove('theme-dark');
  const forestOk = await ensureForest();
  await sleep(1500);
  add('小森林页可用', forestOk, '');

  // ③ 格子：白色描边 + 透明底
  const hex = document.querySelector('.garden-plot .garden-hex');
  const plus = document.querySelector('.garden-plot .garden-hex-plus');
  const hs = hex ? getComputedStyle(hex) : null;
  const ps = plus ? getComputedStyle(plus) : null;
  add('格子填充透明', hs && /rgba\(0,\s*0,\s*0,\s*0\)|transparent/.test(hs.fill), hs && hs.fill);
  add('格子描边为白色', hs && /rgba?\(255,\s*255,\s*255/.test(hs.stroke), hs && hs.stroke);
  add('加号仍为白色', ps && /rgba?\(255,\s*255,\s*255/.test(ps.stroke), ps && ps.stroke);

  // ④ 树木下移：植物底边要压到六边形中心以下
  store.commit('r100tab', (d) => { d.settings.ui.gardenTab = 'tree'; });
  for (let i = 0; i < 15 && !document.querySelector('.garden-plant.is-tree'); i++) await sleep(300);
  const plants = Array.from(document.querySelectorAll('.garden-plant.is-tree'));
  let sinkRatio = null;
  let sinkDetail = 'plants=' + plants.length;
  if (plants.length) {
    const pr = plants[0].getBoundingClientRect();
    const hr = document.querySelector('.garden-plot[data-slot="' + plants[0].dataset.slot + '"] .garden-hex').getBoundingClientRect();
    const sink = pr.bottom - (hr.top + hr.height / 2);
    sinkRatio = sink / hr.height;
    sinkDetail = 'plants=' + plants.length + ', sink=' + sink.toFixed(1) + 'px, hexH=' + hr.height.toFixed(1) + ', ratio=' + sinkRatio.toFixed(2);
  }
  add('树木底边压进格子', sinkRatio !== null && sinkRatio > 0.25 && sinkRatio < 0.9, sinkDetail);

  // ② 专注页摇摆
  store.commit('r100cur', (d) => {
    d.garden.current = {
      speciesId: 'spring_玫瑰', mode: 'daily', plantedAt: now - 2 * 86400000,
      deadlineAt: now + 86400000, growMin: 50, minutes: 20, sessions: 2, lastAt: now,
    };
  });
  await sleep(600);
  if (focusMode && !focusMode.isOpen()) focusMode.open();
  await sleep(2200);
  const sway = document.querySelector('.fm-art-sway');
  const art = document.querySelector('.fm-art-sway .fm-art[src]:not([src=""])');
  const cs = sway ? getComputedStyle(sway) : null;
  add('摇摆层存在', !!sway && !!art, sway ? ('src=' + (art && art.getAttribute('src'))) : 'no sway');
  add('动画名与时长', cs && cs.animationName === 'fmPlantSway' && cs.animationDuration === '7.8s', cs && (cs.animationName + ' / ' + cs.animationDuration));
  add('动画在跑', cs && cs.animationPlayState === 'running', cs && cs.animationPlayState);

  const t1 = sway ? getComputedStyle(sway).transform : '';
  await sleep(900);
  const t2 = sway ? getComputedStyle(sway).transform : '';
  add('姿态在变化', !!t1 && !!t2 && t1 !== t2, t1 + ' -> ' + t2);

  const animBefore = sway && sway.getAnimations ? sway.getAnimations()[0] : null;
  const stBefore = animBefore ? animBefore.startTime : null;
  const ctBefore = animBefore ? animBefore.currentTime : null;
  store.commit('r100refresh', (d) => { d.settings.ui.gardenMotion = true; });
  await sleep(700);
  const animAfter = sway && sway.getAnimations ? sway.getAnimations()[0] : null;
  const stAfter = animAfter ? animAfter.startTime : null;
  const ctAfter = animAfter ? animAfter.currentTime : null;
  add('刷新后动画连续', stBefore !== null && stAfter !== null && Math.abs(stAfter - stBefore) < 1
    && ctAfter > ctBefore, 'startTime ' + stBefore + '->' + stAfter + ', currentTime ' + Math.round(ctBefore) + '->' + Math.round(ctAfter));

  const stackRect = (document.querySelector('.fm-art-stack') || {}).getBoundingClientRect;
  const sr = stackRect ? document.querySelector('.fm-art-stack').getBoundingClientRect() : null;
  if (focusMode && focusMode.isOpen()) focusMode.close();
  await sleep(900);

  // ① 宽容判定：A 超期但这次计时够时长 → 成功
  store.commit('r100a', (d) => {
    d.garden.current = {
      speciesId: 'spring_玫瑰', mode: 'daily', plantedAt: now - 5 * 86400000,
      deadlineAt: now - 3600000, growMin: 50, minutes: 42, sessions: 1, lastAt: now - 7200000,
    };
  });
  await sleep(500);
  bus.emit('focus:recorded', { session: { kind: 'focus', min: 10, taskTitle: 'R100-A' } });
  await sleep(900);
  let g = store.get().garden;
  const roseA = (g.collection || []).find((x) => x.speciesId === 'spring_玫瑰') || {};
  add('超期但够时长→收获成功', !g.current && Number(roseA.count) === 5, 'current=' + !!g.current + ', count=' + roseA.count);

  // B 超期且这次计时仍不够 → 枯萎失败
  store.commit('r100b', (d) => {
    d.garden.current = {
      speciesId: 'spring_玫瑰', mode: 'daily', plantedAt: now - 5 * 86400000,
      deadlineAt: now - 3600000, growMin: 50, minutes: 8, sessions: 1, lastAt: now - 7200000,
    };
  });
  await sleep(500);
  bus.emit('focus:recorded', { session: { kind: 'focus', min: 5, taskTitle: 'R100-B' } });
  await sleep(900);
  g = store.get().garden;
  const roseB = (g.collection || []).find((x) => x.speciesId === 'spring_玫瑰') || {};
  add('超期且不够时长→枯萎失败', !g.current && Number(roseB.count) === 5 && g.restSpeciesId === 'spring_玫瑰',
    'current=' + !!g.current + ', count=' + roseB.count + ', rest=' + g.restSpeciesId);

  // C 数据变化本身不抢判（成败只在计时结算时定）
  store.commit('r100c1', (d) => {
    d.garden.current = {
      speciesId: 'spring_玫瑰', mode: 'daily', plantedAt: now - 5 * 86400000,
      deadlineAt: now - 3600000, growMin: 50, minutes: 10, sessions: 0, lastAt: now - 7200000,
    };
  });
  await sleep(700);
  store.commit('r100c2', (d) => { d.timerState = { status: 'idle', kind: 'focus', mode: 'countdown', targetMs: 1500000, baseMs: 0 }; });
  await sleep(900);
  g = store.get().garden;
  add('数据刷新不擅自判枯', !!g.current && g.current.minutes === 10, 'current=' + !!g.current);

  // ⑤ 土坑资源可用
  const img = await new Promise((res) => {
    const i = new Image();
    i.onload = () => res([i.naturalWidth, i.naturalHeight]);
    i.onerror = () => res(null);
    i.src = 'assets/focus/scene_pond.webp?' + Date.now();
  });
  add('草塘背景可加载', !!img && img[0] === 2048 && img[1] === 1152, img && img.join('x'));

  const out = {
    ok: checks.every((c) => c.pass),
    checks,
    stack: sr && [Math.round(sr.left), Math.round(sr.top), Math.round(sr.width), Math.round(sr.height)],
  };
  store.replace(snap, 'r100restore');
  return out;
})()

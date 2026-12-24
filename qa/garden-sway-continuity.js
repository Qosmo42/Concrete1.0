// 花园摇摆连贯性专项：
// 1) 每株插入后立刻从循环中间开始，不再先静止等 0–5.2s；
// 2) 循环首尾姿态完全一致，关键帧均匀且用 linear，连接处不跳；
// 3) 无关数据刷新只更新文案，不重建植物 DOM，动画 startTime 不变；
// 4) 换花园重建后，新节点仍以负延迟直接运行，不会回到第一帧。
(async () => {
  const R = { checks: [], ok: false };
  const check = (name, pass, detail) => {
    R.checks.push({ name, pass: Boolean(pass), detail });
    return Boolean(pass);
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { store, registry } = window.__ff;
  const plants = await import('app://local/data/plants.js');

  store.replace({}, 'qa-garden-sway-continuity-reset');
  await sleep(300);
  const flower = plants.PLANTS.find((p) => p.type === 'flower');
  const keys = [0, 1, 2, 3].map((i) => flower.id + '#' + i);
  const slots = {};
  keys.forEach((key, i) => { slots[key] = i; });
  store.commit('qa-garden-sway-continuity-seed', (d) => {
    d.settings.ui.gardenTab = 'flower';
    d.garden.collection = [{ speciesId: flower.id, firstAt: Date.now(), lastAt: Date.now(), totalMin: 120, count: 4 }];
    d.garden.decor = keys.slice();
    d.garden.placed = { flower: keys.slice(), tree: [], grove: [] };
    d.garden.slots = { flower: slots, tree: {}, grove: {} };
    d.garden.layout = {};
  });
  await sleep(300);
  registry.activate('forest');
  // 负延迟应当让动画直接进入运行态；留出一帧以上的时间让 Chromium 建立动画时间线。
  await sleep(900);

  const nodes = keys.map((key) => document.querySelector('.garden-plant[data-plant-key="' + key + '"]'));
  check('4 株全部渲染', nodes.every(Boolean), { found: nodes.filter(Boolean).length });

  const info = nodes.map((node) => {
    const anim = node && node.getAnimations().find((a) => (a.animationName || '') === 'gardenSway');
    const cs = node ? getComputedStyle(node) : null;
    return {
      node,
      anim,
      start: anim ? anim.startTime : null,
      delay: cs ? cs.animationDelay : '',
      timing: cs ? cs.animationTimingFunction : '',
    };
  });
  const delayMs = info.map((x) => Math.round(parseFloat(x.delay) * 1000));
  check('摇摆动画立即运行', info.every((x) => x.anim && x.anim.playState === 'running' && x.start !== null),
    info.map((x) => ({ start: x.start, state: x.anim && x.anim.playState })));
  check('延迟全部为负相位', delayMs.every((n) => n <= 0), delayMs);
  check('四株相位不同', new Set(delayMs).size > 1, delayMs);
  check('时间函数为 linear', info.every((x) => x.timing === 'linear'), info.map((x) => x.timing));

  // 关键帧首尾必须同一姿态，且 0–100% 均匀切分：linear 下循环连接不会回弹。
  const kfs = info[0] && info[0].anim ? info[0].anim.effect.getKeyframes() : [];
  const transformOf = (k) => String(k && k.transform || '').replace(/\s+/g, '');
  const offsets = kfs.map((k) => Number(k.offset));
  const gaps = offsets.slice(1).map((v, i) => Math.round((v - offsets[i]) * 100) / 100);
  check('关键帧首尾同姿态', kfs.length > 8 && offsets[0] === 0 && offsets[offsets.length - 1] === 1
    && transformOf(kfs[0]) === transformOf(kfs[kfs.length - 1]),
  { count: kfs.length, first: transformOf(kfs[0]), last: transformOf(kfs[kfs.length - 1]) });
  check('关键帧均匀切分', gaps.every((g) => Math.abs(g - 0.05) < 0.001), gaps);

  // 无关的数据提交会触发整页 render；花园签名不变时不能换 DOM，否则 startTime 会被重置。
  const beforeNodes = nodes.slice();
  const beforeStart = info.map((x) => x.start);
  store.commit('qa-garden-sway-continuity-noise', (d) => { d.settings.ui.lastPage = 'forest'; });
  await sleep(400);
  const afterNodes = keys.map((key) => document.querySelector('.garden-plant[data-plant-key="' + key + '"]'));
  const afterStart = afterNodes.map((node) => {
    const a = node && node.getAnimations().find((x) => (x.animationName || '') === 'gardenSway');
    return a ? a.startTime : null;
  });
  check('无关刷新不重建植株', afterNodes.every((node, i) => node && node === beforeNodes[i]),
    { same: afterNodes.map((node, i) => node === beforeNodes[i]) });
  check('无关刷新不重置动画', JSON.stringify(beforeStart) === JSON.stringify(afterStart),
    { beforeStart, afterStart });

  // 强制换花园再换回来，验证重建后的新节点也从当前相位开始，而不是 0。
  store.commit('qa-garden-sway-continuity-tab', (d) => { d.settings.ui.gardenTab = 'tree'; });
  await sleep(350);
  store.commit('qa-garden-sway-continuity-tab-back', (d) => { d.settings.ui.gardenTab = 'flower'; });
  await sleep(900);
  const rebuilt = keys.map((key) => document.querySelector('.garden-plant[data-plant-key="' + key + '"]'));
  const rebuiltInfo = rebuilt.map((node) => {
    const a = node && node.getAnimations().find((x) => (x.animationName || '') === 'gardenSway');
    const cs = node ? getComputedStyle(node) : null;
    return {
      has: Boolean(a),
      start: a ? a.startTime : null,
      delay: cs ? Math.round(parseFloat(cs.animationDelay) * 1000) : null,
    };
  });
  check('重建后立即运行', rebuiltInfo.every((x) => x.has && x.start !== null), rebuiltInfo);
  check('重建后仍从循环中间开始', rebuiltInfo.every((x) => x.delay <= 0 && x.delay !== null),
    rebuiltInfo.map((x) => x.delay));
  check('重建后各株仍有不同相位', new Set(rebuiltInfo.map((x) => x.delay)).size > 1,
    rebuiltInfo.map((x) => x.delay));

  R.ok = R.checks.every((x) => x.pass);
  R.failed = R.checks.filter((x) => !x.pass).map((x) => x.name);
  return R;
})();

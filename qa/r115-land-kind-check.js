/* 土地层与立绘分档自检：四套场景换背景时土地跟着换，树/花草立绘尺寸比值 1.5 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { store, registry, focusMode } = window.__ff;
  const s0 = store.get();
  const apply = (speciesId) => {
    store.replace({
      ...s0,
      settings: { ...(s0.settings || {}), theme: 'light' },
      garden: {
        ...(s0.garden || {}),
        current: { speciesId, minutes: 100, growMin: 120, sessions: 3, lastAt: Date.now(), taskTitle: '写论文', taskTag: '学习' },
        daily: { date: new Date().toISOString().slice(0, 10), speciesId, harvested: false },
      },
    }, 'checkLand');
  };

  const root = () => document.querySelector('.focus-mode');
  const land = () => document.querySelector('.fm-land');
  const stack = () => document.querySelector('.fm-art-stack');

  apply('spring_樱花');
  registry.activate('pomodoro');
  await sleep(1200);
  focusMode.open();
  await sleep(1500);

  const checks = [];
  const want = [
    ['meadow', 'land_meadow.webp'],
    ['pond', 'land_pond.webp'],
    ['underwater', 'land_underwater.webp'],
    ['snow', 'land_snow.webp'],
  ];
  for (const [key, file] of want) {
    document.querySelector('.fm-bg')?.click();
    await sleep(300);
    document.querySelector('.fm-scene-opt[data-scene="' + key + '"]')?.click();
    await sleep(900);
    document.querySelector('.fm-bg')?.click();
    await sleep(300);
    const l = land();
    const src = l ? (l.getAttribute('src') || '') : '';
    const r = l ? l.getBoundingClientRect() : { width: 0, height: 0 };
    checks.push({
      name: 'land-' + key,
      pass: src.includes(file) && r.width > 40,
      detail: { scene: root()?.dataset.scene, src, w: Math.round(r.width), h: Math.round(r.height) },
    });
  }

  // 树 vs 花草尺寸比
  const treeW = stack().getBoundingClientRect().width;
  const treeKind = root()?.dataset.artKind || '';
  apply('spring_郁金香');
  await sleep(1200);
  const flowerW = stack().getBoundingClientRect().width;
  const flowerKind = root()?.dataset.artKind || '';
  const ratio = flowerW ? treeW / flowerW : 0;
  checks.push({
    name: 'kind-and-ratio',
    pass: treeKind === 'tree' && flowerKind === 'flower' && Math.abs(ratio - 1.5) < 0.08,
    detail: { treeW: Math.round(treeW), flowerW: Math.round(flowerW), ratio: +ratio.toFixed(3), treeKind, flowerKind },
  });

  focusMode.close();
  await sleep(300);
  store.replace({ settings: s0.settings, garden: s0.garden }, 'checkLand-clear');
  return { ok: checks.every((c) => c.pass), checks };
})()

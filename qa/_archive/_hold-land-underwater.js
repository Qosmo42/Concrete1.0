/* 打开专注页并强制切到指定背景，停留供外部截屏 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const sceneWanted = 'underwater';
  const species = 'spring_樱花';
  const minutes = 40;
  const { store, registry, focusMode } = window.__ff;
  const s0 = store.get();
  store.replace({
    ...s0,
    settings: { ...(s0.settings || {}), theme: 'light' },
    garden: {
      ...(s0.garden || {}),
      current: { speciesId: species, minutes, growMin: 120, sessions: 3, lastAt: Date.now(), taskTitle: '写论文', taskTag: '学习' },
      daily: { date: new Date().toISOString().slice(0, 10), speciesId: species, harvested: false },
    },
  }, 'holdLand');
  registry.activate('pomodoro');
  await sleep(1200);
  focusMode.open();
  await sleep(900);
  const root = document.querySelector('.focus-mode');
  const bgBtn = document.querySelector('.fm-bg');
  bgBtn && bgBtn.click();
  await sleep(400);
  const opt = document.querySelector('.fm-scene-opt[data-scene="' + sceneWanted + '"]');
  opt && opt.click();
  await sleep(500);
  const stage = document.querySelector('.fm-stage');
  stage && stage.click();
  await sleep(800);
  const sceneNow = root ? root.dataset.scene : 'none';
  const land = document.querySelector('.fm-land');
  const info = {
    scene: sceneNow,
    landSrc: land ? (land.getAttribute('src') || '') : 'no-layer',
    landW: land ? Math.round(land.getBoundingClientRect().width) : 0,
    landH: land ? Math.round(land.getBoundingClientRect().height) : 0,
  };
  await sleep(45000);
  focusMode.close();
  await sleep(400);
  store.replace({ settings: s0.settings, garden: s0.garden }, 'holdLand-clear');
  return { ok: info.scene === sceneWanted, info, checks: [{ name: 'scene', pass: info.scene === sceneWanted }] };
})()


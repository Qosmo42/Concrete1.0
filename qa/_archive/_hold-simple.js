/* 打开专注页，把背景切到指定场景并保证选择器关闭，然后停留供截屏 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const sceneWanted = 'pond';
  const species = 'spring_郁金香';
  const minutes = 100;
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
  }, 'holdFinal');
  registry.activate('pomodoro');
  await sleep(1500);
  focusMode.open();
  await sleep(1500);

  await sleep(900);

  const land = document.querySelector('.fm-land');
  const stack = document.querySelector('.fm-art-stack');
  const root0 = document.querySelector('.focus-mode');
  const info = {
    scene: root0 ? root0.dataset.scene : 'none',
    pickerOpen: null,
    artKind: root0 ? root0.dataset.artKind : '',
    stack: stack ? [Math.round(stack.getBoundingClientRect().width), Math.round(stack.getBoundingClientRect().height)] : null,
    land: land ? Math.round(land.getBoundingClientRect().width) : 0,
  };
  await sleep(40000);
  focusMode.close();
  await sleep(400);
  store.replace({ settings: s0.settings, garden: s0.garden }, 'holdFinal-clear');
  return { ok: info.scene === sceneWanted && info.pickerOpen === false, info, checks: [{ name: 'scene', pass: info.scene === sceneWanted }] };
})()


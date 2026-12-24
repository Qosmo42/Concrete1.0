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

  const root = document.querySelector('.focus-mode');
  const picker = document.querySelector('.fm-scene-picker');
  const closePicker = async () => {
    // 先按 Esc，再点一次背景按钮兜底
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(250);
    if (picker && !picker.hidden) {
      document.querySelector('.fm-bg')?.click();
      await sleep(250);
    }
  };

  for (let i = 0; i < 6; i++) {
    const now = root ? root.dataset.scene : '';
    if (now === sceneWanted) break;
    document.querySelector('.fm-bg')?.click();
    await sleep(400);
    document.querySelector('.fm-scene-opt[data-scene="' + sceneWanted + '"]')?.click();
    await sleep(700);
  }
  await closePicker();
  await sleep(900);

  const land = document.querySelector('.fm-land');
  const stack = document.querySelector('.fm-art-stack');
  const info = {
    scene: root ? root.dataset.scene : 'none',
    pickerOpen: picker ? !picker.hidden : null,
    artKind: root ? root.dataset.artKind : '',
    stack: stack ? [Math.round(stack.getBoundingClientRect().width), Math.round(stack.getBoundingClientRect().height)] : null,
    land: land ? Math.round(land.getBoundingClientRect().width) : 0,
  };
  await sleep(40000);
  focusMode.close();
  await sleep(400);
  store.replace({ settings: s0.settings, garden: s0.garden }, 'holdFinal-clear');
  return { ok: info.scene === sceneWanted && info.pickerOpen === false, info, checks: [{ name: 'scene', pass: info.scene === sceneWanted }] };
})()

/* 打开草塘专注页并停留，供外部截屏（樱花 40 分钟 = 幼苗 stage02） */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { store, registry, focusMode } = window.__ff;
  const s0 = store.get();
  try { localStorage.setItem('yantu.focus.scene', 'pond'); } catch (e) {}
  const sp = 'winter_猫尾柳';
  store.replace({
    ...s0,
    settings: { ...(s0.settings || {}), theme: 'light' },
    garden: {
      ...(s0.garden || {}),
      current: { speciesId: sp, minutes: 10, growMin: 120, sessions: 3, lastAt: Date.now(), taskTitle: '写论文', taskTag: '学习' },
      daily: { date: new Date().toISOString().slice(0, 10), speciesId: sp, harvested: false },
    },
  }, 'holdB');
  registry.activate('pomodoro');
  await sleep(1200);
  focusMode.open();
  await sleep(600);
  // 强制切到「草塘暖阳」，避免 localStorage 场景没吃上
  try {
    document.querySelector('.fm-bg')?.click();
    await sleep(250);
    document.querySelector('.fm-scene-opt[data-scene="pond"]')?.click();
    await sleep(300);
    document.querySelector('.fm-stage')?.click();
  } catch (e) {}
  await sleep(600);
  await sleep(45000);
  focusMode.close();
  await sleep(400);
  store.replace({ settings: s0.settings, garden: s0.garden }, 'holdB-clear');
  return { ok: true, checks: [{ name: 'hold', pass: true }] };
})()




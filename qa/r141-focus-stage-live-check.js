/* 专注模式：本轮在途分钟跨过生长节点时，立绘要不要跟着换？
   只读测试：不写真实存档，只改 qa 存档 + 给 timer 打桩。 */
(async () => {
  const ff = window.__ff;
  const P = await import('app://local/data/plants.js');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  const root = () => document.querySelector('.focus-mode');

  try {
    const plant = P.plantById('spring_玫瑰');
    const base = ff.store.get();
    const now = Date.now();
    ff.store.replace({
      ...base,
      garden: {
        ...base.garden,
        current: {
          speciesId: plant.id,
          minutes: 10,
          growMin: plant.growMin,
          plantedAt: now - 3600000,
          deadlineAt: now + 86400000,
          mode: 'normal',
          lastAt: now,
        },
      },
    });
    try { localStorage.removeItem('yantu.focus.scene'); } catch (e) {}
    document.querySelector('#sidebar .sidebar-foot #sidebarFocus').click();
    await sleep(400);

    const el = root();
    const stage0 = Number(el.dataset.stage);
    check('open', el.dataset.open === '1', el.dataset.open);
    check('stage-before', stage0 === P.stageIndexOf(10, plant.growMin, P.stageCountOf(plant)), stage0);

    // 打桩：本轮在途 200 分钟 → 总分钟跨过所有节点
    const orig = ff.timer.liveFocusMinutesSince;
    ff.timer.liveFocusMinutesSince = () => 200;
    ff.timer.liveFocusMinutes = () => 200;
    await sleep(600);

    const stage1 = Number(el.dataset.stage);
    const want = P.stageIndexOf(210, plant.growMin, P.stageCountOf(plant));
    const imgs = Array.from(el.querySelectorAll('.fm-art'));
    const live = imgs.filter((i) => i.getAttribute('src'));
    check('stage-after', stage1 === want, stage1 + '/' + want);
    check('img-src-updated', live.some((i) => i.getAttribute('src') === P.stageArtOf(plant, want)),
      live.map((i) => (i.getAttribute('src') || '').split('/').slice(-2).join('/')).join(' | '));

    ff.timer.liveFocusMinutesSince = orig;
    out.ok = out.errors.length === 0;
  } catch (e) {
    out.errors.push({ name: 'exception', detail: String(e && e.stack || e) });
  }
  window.__ffEval = out;
  console.log('EVAL_RESULT ' + JSON.stringify(out));
})();

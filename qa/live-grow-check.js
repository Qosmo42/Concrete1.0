/* 2.5.11 实时生长：本轮在途分钟叠加到展示层，跨生长节点当场换立绘；存档不写、不双计 */
(async () => {
  const ff = window.__ff;
  const P = await import('app://local/data/plants.js');
  const G = await import('app://local/core/grow-progress.js');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, ms = 5000, step = 100) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (fn()) return true;
      await sleep(step);
    }
    return false;
  };
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };

  const now = Date.now();
  const plant = P.plantById('spring_玫瑰');
  const growMin = plant.growMin;          // 180
  const stageN = P.stageCountOf(plant);   // 4
  const base = ff.store.get();
  const qaTask = { id: 'qa-live-grow', title: '实时生长验收', done: false, createdAt: now, updatedAt: now };
  const curBase = {
    speciesId: plant.id,
    minutes: 96,
    growMin,
    plantedAt: now - 3 * 86400000,
    deadlineAt: now + 86400000,
    mode: 'normal',
    lastAt: now,
  };

  // 临时接管计时器的“在途分钟”，模拟正在跑的这一轮
  const realLive = ff.timer.liveFocusMinutes;
  const realStart = ff.timer.focusSegmentStartAt;
  const realSince = ff.timer.liveFocusMinutesSince;
  let fakeLive = 0;
  let fakeSinceMin = 0;
  ff.timer.liveFocusMinutes = () => fakeLive;
  ff.timer.focusSegmentStartAt = () => now - 3600000;
  ff.timer.liveFocusMinutesSince = (at) => (at >= now + 5000 ? 0 : fakeSinceMin);

  try {
    // ---------- 纯函数 ----------
    fakeLive = 60;
    fakeSinceMin = 60;
    const live0 = G.growLive(curBase, 0);
    check('live-no-bonus', live0.minutes === 96 && live0.stage === P.stageIndexOf(96, growMin, stageN),
      live0.minutes + '/' + live0.stage);
    const livePlus = G.growLive(curBase, 60);
    check('live-adds-bonus', livePlus.minutes === 156 && livePlus.stage === 3, livePlus.minutes + '/' + livePlus.stage);
    check('live-cap-and-bloom', G.growLive(curBase, 999).minutes === growMin && G.growLive(curBase, 999).bloomed === true,
      JSON.stringify({ m: G.growLive(curBase, 999).minutes, b: G.growLive(curBase, 999).bloomed }));
    check('live-settled-untouched', Number(curBase.minutes) === 96, curBase.minutes);
    // 本轮开始之后才种下的植物，不吃前面的分钟
    const late = { ...curBase, plantedAt: now + 10000 };
    check('bonus-skips-late-plant', G.inFlightBonus(late, ff.timer) === 0, G.inFlightBonus(late, ff.timer));
    check('bonus-takes-running-plant', G.inFlightBonus(curBase, ff.timer) === 60, G.inFlightBonus(curBase, ff.timer));
    // 中途种下：只拿种下之后的部分分钟（旧实现会一刀切成 0）
    fakeSinceMin = 35;
    check('bonus-partial-after-plant', G.inFlightBonus({ ...curBase, plantedAt: now - 120000 }, ff.timer) === 35,
      G.inFlightBonus({ ...curBase, plantedAt: now - 120000 }, ff.timer));
    fakeSinceMin = 60;

    // ---------- 准备存档 ----------
    ff.store.replace({
      ...base,
      tasks: [qaTask, ...(Array.isArray(base.tasks) ? base.tasks : [])],
      garden: { ...base.garden, current: { ...curBase } },
    }, 'qa-live-grow-setup');

    // ---------- 小森林：汇总卡与主卡都走实时口径 ----------
    ff.registry.activate('forest');
    await sleep(500);
    const summaryMin = document.querySelector('[data-ref="growing"]');
    const growingText = summaryMin ? summaryMin.textContent : '';
    const heroImg = document.querySelector('.hero-img.is-sway');
    check('forest-summary-live', growingText.trim() === '156', 'growing=' + growingText);
    check('forest-hero-live-stage', !!heroImg && heroImg.className.includes('is-stage-3'),
      heroImg && heroImg.className);
    check('forest-hero-live-src', !!heroImg && heroImg.getAttribute('src') === P.stageArtOf(plant, 3),
      heroImg && heroImg.getAttribute('src'));
    check('forest-store-untouched', Number(ff.store.get().garden.current.minutes) === 96,
      ff.store.get().garden.current.minutes);
    // 回到真实口径（0 在途）后，展示层跟着回落
    fakeLive = 0;
    fakeSinceMin = 0;
    ff.store.commit('qa-live-grow-touch', (d) => { d.settings.ui.lastPage = 'forest'; });
    const backOk = await waitFor(() => {
      const img = document.querySelector('.hero-img.is-sway');
      return !!img && img.className.includes('is-stage-2');
    }, 3000);
    check('forest-back-to-settled', backOk && (document.querySelector('[data-ref="growing"]') || {}).textContent.trim() === '96',
      'stage2=' + backOk + '/min=' + (document.querySelector('[data-ref="growing"]') || {}).textContent);

    // ---------- 专注页：到节点当场换立绘 ----------
    fakeLive = 0;
    fakeSinceMin = 0;
    ff.store.replace({
      ...ff.store.get(),
      garden: { ...ff.store.get().garden, current: { ...curBase } },
    }, 'qa-live-grow-focus');
    ff.timer.setTask(qaTask.id);
    ff.focusMode.open();
    await sleep(500);
    const el = () => document.querySelector('.focus-mode');
    const stage0 = el().dataset.stage;
    check('focus-before-stage', stage0 === String(P.stageIndexOf(96, growMin, stageN)), stage0);
    check('focus-before-tag', /96 \/ 180 分钟/.test(el().querySelector('.fm-tag').textContent), el().querySelector('.fm-tag').textContent);

    // 同一段内加 10 分钟：只改标签，不换图
    fakeLive = 10;
    fakeSinceMin = 10;
    const sameArt = el().querySelector('.fm-art');
    const tagOk = await waitFor(() => /106 \/ 180 分钟/.test(el().querySelector('.fm-tag').textContent), 3000);
    check('focus-tag-live', tagOk, el().querySelector('.fm-tag').textContent);
    check('focus-no-swap-in-stage', el().querySelector('.fm-art') === sameArt && el().dataset.stage === stage0,
      el().dataset.stage);

    // 跨到第 4 段（156 分钟）：交叉淡入换立绘
    fakeLive = 60;
    fakeSinceMin = 60;
    const swapOk = await waitFor(() => el().dataset.stage === '3', 4000);
    check('focus-stage-live', swapOk, el().dataset.stage);
    const animating = el().dataset.animating;
    await sleep(1000);
    const alive = Array.from(el().querySelectorAll('.fm-art')).filter((n) => n.getAttribute('src'));
    check('focus-art-swapped', !!alive[0] && alive[0].getAttribute('src') === P.stageArtOf(plant, 3),
      alive[0] && alive[0].getAttribute('src'));
    check('focus-swap-animated', animating === '1' && el().dataset.animating === '0',
      animating + '/' + el().dataset.animating);
    check('focus-tag-after-swap', /156 \/ 180 分钟/.test(el().querySelector('.fm-tag').textContent),
      el().querySelector('.fm-tag').textContent);
    check('focus-store-untouched', Number(ff.store.get().garden.current.minutes) === 96,
      ff.store.get().garden.current.minutes);

    // 满进度：显示 100%，立绘停在开花段，存档仍是 96（收获等会话结束）
    fakeLive = 200;
    fakeSinceMin = 200;
    const fullOk = await waitFor(() => /180 \/ 180 分钟/.test(el().querySelector('.fm-tag').textContent), 4000);
    check('focus-bloom-stage', fullOk && el().dataset.stage === String(stageN - 1),
      el().dataset.stage + '/' + el().querySelector('.fm-tag').textContent);
    check('focus-bloom-no-harvest', !!ff.store.get().garden.current && Number(ff.store.get().garden.current.minutes) === 96,
      JSON.stringify(!!ff.store.get().garden.current));

    ff.focusMode.close();
    await sleep(200);
    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  } finally {
    ff.timer.liveFocusMinutes = realLive;
    ff.timer.focusSegmentStartAt = realStart;
    if (realSince) ff.timer.liveFocusMinutesSince = realSince;
    try { ff.focusMode.close(); } catch (e) { /* 忽略 */ }
    try { ff.timer.terminate(); } catch (e) { /* 忽略 */ }
  }
  return out;
})()

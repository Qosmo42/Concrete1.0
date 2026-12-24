/* R102 审计 v3：先种未到期，再按状态把 deadline 改成过去，验证到期判定 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { store, timer } = window.__ff;
  const checks = [];
  const add = (n, p, d) => checks.push({ name: n, pass: !!p, detail: d === undefined ? '' : String(d) });
  const now = Date.now();

  const seedFuture = (deadlineAt) => {
    store.commit('audit102seed', (d) => {
      d.garden.collection = [{ speciesId: 'spring_玫瑰', firstAt: now - 86400000, lastAt: now, totalMin: 300, count: 2 }];
      d.garden.placed = { flower: [], tree: [], grove: [] };
      d.garden.decor = [];
      d.garden.slots = {};
      d.garden.restUntil = 0;
      d.garden.restSpeciesId = '';
      d.garden.current = {
        speciesId: 'spring_玫瑰', mode: 'daily', plantedAt: now - 3 * 86400000,
        deadlineAt, growMin: 50, minutes: 8, sessions: 1, lastAt: now - 3600000,
      };
    });
  };
  const expireNow = async () => {
    store.commit('audit102expire', (d) => { if (d.garden.current) d.garden.current.deadlineAt = Date.now() - 60000; });
    await sleep(500);
  };
  const reset = () => { timer.terminate('audit'); };

  reset(); await sleep(200);

  // ① 空闲 → 立刻枯萎
  seedFuture(now + 3600000); await sleep(200); await expireNow();
  let g = store.get().garden;
  add('空闲到期→枯萎', g.current === null && !!g.restUntil, 'current=' + !!g.current + ' rest=' + (g.restUntil > 0));

  // ② 专注计时中 → 先不枯
  seedFuture(now + 3600000); await sleep(200);
  timer.startFocus({ minutes: 25 }); await sleep(300);
  await expireNow();
  g = store.get().garden;
  add('专注中到期→先不枯', !!g.current && (g.current.minutes || 0) === 8, 'current=' + !!g.current + ' min=' + (g.current && g.current.minutes));
  reset(); await sleep(200);

  // ③ 休息计时中 → 先不枯
  seedFuture(now + 3600000); await sleep(200);
  timer.startBreak(); await sleep(300);
  await expireNow();
  g = store.get().garden;
  add('休息中到期→先不枯', !!g.current, 'current=' + !!g.current + ' rest=' + (g.restUntil > 0));
  reset(); await sleep(200);

  // ④ 暂停的专注 → 先不枯
  seedFuture(now + 3600000); await sleep(200);
  timer.startFocus({ minutes: 25 }); await sleep(300); timer.pause(); await sleep(200);
  await expireNow();
  g = store.get().garden;
  add('暂停中到期→先不枯', !!g.current, 'current=' + !!g.current);
  reset(); await sleep(200);

  reset();
  return { ok: checks.every((c) => c.pass), checks };
})()

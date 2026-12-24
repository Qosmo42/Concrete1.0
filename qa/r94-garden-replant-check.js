/* 2.5.31 专项：小森林收获后不再锁地
   覆盖：收获当天立刻换新种子、土地马上可再种、老存档 harvested=true 也会换种子、
   挑战种子包不再受「今天已收获」限制（改由 r92 覆盖 core 层）。 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  const waitFor = async (fn, timeout = 8000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(60);
    }
    return null;
  };

  try {
    const ff = window.__ff;
    const plants = await import('app://local/data/plants.js');
    const time = await import('app://local/core/time.js');
    const today = time.dateKey();
    const now = Date.now();
    const season = plants.seasonOf(new Date(now));
    const plant = plants.PLANTS.find(p => p.season === season && p.type === 'flower' && p.growMin <= 120);
    const seed2 = plants.PLANTS.find(p => p.id !== plant.id && p.season === season && p.type === 'flower');

    // 1) 已经种够分钟数：一进来就结算，收获当天立刻抽下一颗种子
    ff.store.replace({
      garden: {
        daily: { date: today, speciesId: plant.id, harvested: false },
        current: {
          speciesId: plant.id,
          plantedAt: now - 3 * 3600000,
          minutes: plant.growMin,
          growMin: plant.growMin,
          deadlineAt: now + 8 * 3600000,
          taskTitle: '收获后继续种',
          taskTag: '测试',
          sessions: 2,
          lastAt: now - 3600000,
        },
        collection: [],
        restUntil: 0,
        restSpeciesId: '',
      },
    }, 'qa-r94-garden-seed');
    await sleep(500);
    ff.registry.activate('forest');
    await waitFor(() => document.querySelector('.seed-hero'), 10000);
    await sleep(900);

    const g1 = ff.store.get().garden;
    check('harvest-clears-current', !g1.current, !!g1.current);
    check('harvest-daily-not-locked', !!(g1.daily && g1.daily.date === today && g1.daily.harvested === false),
      g1.daily);
    check('harvest-collection', (g1.collection || []).some(x => x.speciesId === plant.id), (g1.collection || []).length);
    check('harvest-no-rest-until', !(g1.restUntil > Date.now()), g1.restUntil);

    // 收下这株后，主卡必须回到「今日种子 + 种下它」，不再出现「明天刷新」
    const closeBtn = await waitFor(() => document.querySelector('[data-ref="celebrateClose"]'), 6000);
    if (closeBtn) closeBtn.click();
    await sleep(700);
    const plantBtn = await waitFor(() => document.querySelector('[data-ref="plantBtn"]'), 6000);
    const heroText = (document.querySelector('.seed-hero')?.textContent || '');
    check('harvest-hero-plantable', !!plantBtn, heroText.slice(0, 60));
    check('harvest-hero-no-tomorrow-lock', !/今天不再种|明天刷新|明天再来/.test(docText(document)), heroText.slice(0, 90));

    // 2) 真点一次「种下它」：当天能种第二株
    plantBtn.click();
    await sleep(1400);
    const g2 = ff.store.get().garden;
    check('replant-same-day', !!g2.current, g2.current && g2.current.speciesId);
    check('replant-starts-zero', !!g2.current && Number(g2.current.minutes) === 0, g2.current && g2.current.minutes);
    check('replant-daily-still-open', !!g2.daily && g2.daily.date === today && g2.daily.harvested === false, g2.daily);

    // 3) 老存档：daily.harvested=true（2.5.30 及之前留下来）也要当场换成新种子
    ff.store.replace({
      garden: {
        daily: { date: today, speciesId: plant.id, harvested: true },
        current: null,
        collection: [],
        restUntil: 0,
        restSpeciesId: '',
      },
    }, 'qa-r94-garden-legacy');
    await sleep(600);
    const g3 = ff.store.get().garden;
    const stillLocked = !!(g3.daily && g3.daily.harvested);
    check('legacy-harvested-rerolled', !stillLocked && plantByIdOk(g3.daily && g3.daily.speciesId, plants),
      g3.daily && { date: g3.daily.date, harvested: g3.daily.harvested, id: g3.daily.speciesId });
    await sleep(200);
    const legacyBtn = document.querySelector('[data-ref="plantBtn"]');
    check('legacy-plantable', !!legacyBtn, '');

    // 4) 第二天照常换种子：把 daily.date 改成昨天，应重抽成今天
    ff.store.commit('qa-r94-garden-yesterday', (d) => {
      d.garden.daily = { date: '2000-01-01', speciesId: seed2.id, harvested: false };
    });
    await sleep(600);
    const g4 = ff.store.get().garden;
    check('next-day-refresh', !!g4.daily && g4.daily.date === today && g4.daily.harvested === false, g4.daily);

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;

  function plantByIdOk(id, plants) {
    return !!id && !!plants.plantById(id);
  }
  function docText() {
    return document.body ? document.body.textContent || '' : '';
  }
})()

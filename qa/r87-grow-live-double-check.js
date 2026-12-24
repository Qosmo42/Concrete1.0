/* 生长卡「在途分钟」双计检查：
   小森林卡片显示 = 存档已落账(cur.minutes) + 本轮在途(bonus)。
   落账瞬间计时器还没复位，bonus 会把刚落账的那一段再算一遍，卡片短暂翻倍（149 → 298），
   下一次 60 秒刷新才复原。这里用真实 1 分钟番茄复现，并校验修复后的锚点口径。 */
(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 10000, step = 100) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(step);
    }
    return null;
  };
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };

  try {
    const gp = await import(new URL('app://local/core/grow-progress.js', location.href).href);

    // ---- 1. 纯函数口径：锚点必须是「种下时间 / 上次落账时间」里更晚的那个 ----
    // 复刻 timer.js：focusSegmentMsAt(at) = at - sessionStartAt - 该区间内的暂停
    const segMs = (sessionStart, at, pauses = []) => {
      const to = Math.min(at, Date.now());
      if (to <= sessionStart) return 0;
      let paused = 0;
      for (const p of pauses) {
        const ps = Math.max(sessionStart, p.start);
        const pe = Math.min(to, p.end || to);
        if (pe > ps) paused += pe - ps;
      }
      return Math.max(0, to - sessionStart - paused);
    };
    const mkTimer = (sessionStart, pauses = [], nowAt = () => Date.now()) => ({
      liveFocusMinutesSince(at) {
        const now = nowAt();
        const total = Math.floor(segMs(sessionStart, now, pauses) / 60000);
        const base = Math.floor(segMs(sessionStart, Number(at) || 0, pauses) / 60000);
        return Math.max(0, total - base);
      },
      liveFocusMinutes() { return Math.floor(segMs(sessionStart, nowAt()) / 60000); },
      focusSegmentStartAt() { return sessionStart; },
    });
    const MIN = 60000;
    const T0 = Date.now() - 149 * MIN;

    // 1a. 刚落账：149 分钟全部已写进 cur.minutes，本轮也刚结束 → 在途应为 0
    {
      const N = T0 + 149 * MIN;
      const cur = { speciesId: 'winter_猫咪树', plantedAt: T0, lastAt: N, minutes: 149, growMin: 480 };
      const timer = mkTimer(T0, [], () => N);
      const bonus = gp.inFlightBonus(cur, timer);
      const live = gp.growLive(cur, bonus);
      check('unit-settled-no-double', bonus === 0 && live.minutes === 149, { bonus, minutes: live.minutes });
    }

    // 1b. 同一段还在跑、只落过一部分（切任务拆段）→ 只补拆段之后的分钟
    {
      const splitAt = T0 + 142 * MIN;
      const N = splitAt + 7 * MIN;
      const cur = { speciesId: 'winter_猫咪树', plantedAt: T0, lastAt: splitAt, minutes: 142, growMin: 480 };
      const timer = mkTimer(splitAt, [], () => N); // 拆段后 sessionStartAt 已落到 splitAt
      const bonus = gp.inFlightBonus(cur, timer);
      check('unit-after-split-remainder', bonus === 7, { bonus });
    }

    // 1c. 从没落过账（lastAt = plantedAt）、本轮从种下开始 → 在途等于本轮分钟
    {
      const N = T0 + 12 * MIN;
      const cur = { speciesId: 'winter_猫咪树', plantedAt: T0, lastAt: T0, minutes: 0, growMin: 480 };
      const timer = mkTimer(T0, [], () => N);
      const bonus = gp.inFlightBonus(cur, timer);
      const live = gp.growLive(cur, bonus);
      check('unit-live-first-run', bonus === 12 && live.minutes === 12, { bonus, minutes: live.minutes });
    }

    // 1d. 中途种下：只算种下之后的分钟，不白拿前面
    {
      const N = T0 + 30 * MIN;
      const cur = { speciesId: 'winter_猫咪树', plantedAt: T0 + 10 * MIN, lastAt: T0 + 10 * MIN, minutes: 0, growMin: 480 };
      const timer = mkTimer(T0, [], () => N);
      const bonus = gp.inFlightBonus(cur, timer);
      check('unit-planted-mid-run', bonus === 20, { bonus });
    }

    // 1e. 暂停时段不计入
    {
      const N = T0 + 20 * MIN;
      const pauses = [{ start: T0 + 5 * MIN, end: T0 + 10 * MIN }];
      const cur = { speciesId: 'winter_猫咪树', plantedAt: T0, lastAt: T0, minutes: 0, growMin: 480 };
      const timer = mkTimer(T0, pauses, () => N);
      const bonus = gp.inFlightBonus(cur, timer);
      check('unit-pause-excluded', bonus === 15, { bonus });
    }

    // 1f. 老存档没有 lastAt（归一到 0）→ 退回按 plantedAt 算，不能丢实时进度
    {
      const N = T0 + 12 * MIN;
      const cur = { speciesId: 'winter_猫咪树', plantedAt: T0, lastAt: 0, minutes: 0, growMin: 480 };
      const timer = mkTimer(T0, [], () => N);
      const bonus = gp.inFlightBonus(cur, timer);
      check('unit-legacy-no-lastAt', bonus === 12, { bonus });
    }

    // ---- 2. 真实渲染：1 分钟番茄结束后，卡片不能出现翻倍 ----
    ff.registry.activate('forest');
    await sleep(700);
    const base = ff.store.get();
    const now = Date.now();
    const plantId = 'winter_猫咪树';
    ff.store.replace({
      ...base,
      sessions: [],
      garden: {
        ...(base.garden || {}),
        current: {
          speciesId: plantId,
          plantedAt: now,
          minutes: 0,
          growMin: 480,
          deadlineAt: now + 3 * 24 * 60 * MIN,
          taskTitle: '',
          taskTag: '',
          sessions: 0,
          lastAt: now,
          mode: 'daily',
          rewardId: '',
          challengeId: '',
          periodKey: '',
          tierId: '',
        },
        daily: null,
      },
    }, 'qa-r87');
    await sleep(400);

    try { ff.timer.terminate('qa-r87'); } catch (e) { /* 已空闲 */ }
    ff.timer.setMode('pomodoro');
    ff.timer.setFocusMinutes(1);
    await sleep(200);
    check('ui-idle-before-start', ff.timer.snapshot().status === 'idle', ff.timer.snapshot());

    const beforeSessions = (ff.store.get().sessions || []).length;
    ff.timer.startFocus({ minutes: 1 });
    await sleep(300);
    const heroBefore = await waitFor(() => document.querySelector('.forest-page .hero-facts'), 6000);
    check('ui-hero-visible', Boolean(heroBefore), heroBefore ? 'ok' : '小森林卡片没出现');

    // 1 分钟番茄：留 25 秒余量等 tick 结算
    const done = await waitFor(() => (ff.store.get().sessions || []).length > beforeSessions, 90000, 200);
    check('ui-session-recorded', Boolean(done), { sessions: (ff.store.get().sessions || []).length });

    // 刚落账就读卡片：修复前这里会是 2（翻倍），修复后应为 1
    await sleep(200);
    const firstText = document.querySelector('.forest-page .hero-facts span')?.textContent || '';
    const firstNum = Number((firstText.match(/已累计\s*(\d+)/) || [])[1]);
    const storedMinutes = Number(ff.store.get().garden?.current?.minutes);
    check('ui-hero-not-doubled-immediately', firstNum === 1, { firstText, storedMinutes });

    // 再等 8 秒：不靠 60 秒刷新也应该稳定在 1
    await sleep(8000);
    const laterText = document.querySelector('.forest-page .hero-facts span')?.textContent || '';
    const laterNum = Number((laterText.match(/已累计\s*(\d+)/) || [])[1]);
    check('ui-hero-stable-after-8s', laterNum === 1 &&
      Number(ff.store.get().garden?.current?.minutes) === 1, { laterText, storedMinutes: ff.store.get().garden?.current?.minutes });

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()

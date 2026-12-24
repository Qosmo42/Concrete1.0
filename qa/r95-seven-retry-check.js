/* 七色花瓣：失败周只重试当前颜色，完成后接下一色，不把整段序列锁死在旧周窗口 */
(async () => {
  const F = await import('app://local/core/challenge-core.js');
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  const day = (y, m, d, h = 9) => new Date(y, m - 1, d, h, 0, 0, 0).getTime();
  const WEEK = 7 * 86400000;
  const makeData = (startedAt, sessions = []) => ({
    sessions,
    garden: {
      collection: [],
      challenges: {
        records: {
          'seven-petals:once:state': { status: 'progress', startedAt, startWeek: startedAt },
        },
        pending: [],
        bestStreak: 0,
        bestStreakAt: 0,
      },
    },
  });
  const focus = (start, min) => ({ kind: 'focus', start, min, completed: true, taskTitle: '', tag: '' });
  const ev = (data, now) => F.evaluateChallenge('seven-petals', data, now);

  const start = day(2026, 1, 5);
  // 第 1 个自然周空着，到第二周周一应把红色窗口滚到本周，而不是停在已过的 1/5。
  let data = makeData(start);
  let res = ev(data, day(2026, 1, 12));
  check('missed-red-retries-current-week',
    res.value === 0 && res.metric.weekly.nextWeek === 0 && res.metric.weekly.weeks[0].active
      && new Date(res.metric.weekly.weeks[0].from).toDateString() === new Date(day(2026, 1, 12)).toDateString(),
    JSON.stringify({ value: res.value, next: res.metric.weekly.nextWeek, from: res.metric.weekly.weeks[0].from, active: res.metric.weekly.weeks[0].active }));

  // 第二周完成红色，橙色应从第三周开始，前面没完成红色也不重置。
  data = makeData(start, [focus(day(2026, 1, 12), 840)]);
  res = ev(data, day(2026, 1, 19));
  check('red-retry-then-orange',
    res.value === 1 && res.metric.weekly.nextWeek === 1 && res.metric.weekly.weeks[0].done
      && res.metric.weekly.weeks[0].attempts === 2 && res.metric.weekly.weeks[1].active,
    JSON.stringify({ value: res.value, next: res.metric.weekly.nextWeek, done0: res.metric.weekly.weeks[0].done, attempts0: res.metric.weekly.weeks[0].attempts, active1: res.metric.weekly.weeks[1].active }));

  // 第三周完成橙色，绿色应从第四周开始。
  data = makeData(start, [focus(day(2026, 1, 12), 840), focus(day(2026, 1, 19), 1050)]);
  res = ev(data, day(2026, 1, 26));
  check('orange-after-retry-green-next',
    res.value === 2 && res.metric.weekly.nextWeek === 2 && res.metric.weekly.weeks[2].active,
    JSON.stringify({ value: res.value, next: res.metric.weekly.nextWeek, active2: res.metric.weekly.weeks[2].active }));

  // 连续失败两周：第三周仍是红色，后续颜色都还没开始。
  data = makeData(start);
  res = ev(data, day(2026, 1, 26));
  check('two-misses-still-red',
    res.value === 0 && res.metric.weekly.nextWeek === 0 && res.metric.weekly.weeks[0].active
      && res.metric.weekly.weeks[0].attempts === 4 && !res.metric.weekly.weeks[1].active,
    JSON.stringify({ value: res.value, next: res.metric.weekly.nextWeek, attempts0: res.metric.weekly.weeks[0].attempts, active1: res.metric.weekly.weeks[1].active }));

  // 未达标但本周还没过完：当前颜色 active，不提前判失败。
  data = makeData(start, [focus(day(2026, 1, 5), 300)]);
  res = ev(data, day(2026, 1, 9, 18));
  check('partial-week-stays-current',
    res.value === 0 && res.metric.weekly.nextWeek === 0 && res.metric.weekly.weeks[0].active
      && res.metric.weekly.weeks[0].attempts === 1,
    JSON.stringify({ value: res.value, next: res.metric.weekly.nextWeek, active: res.metric.weekly.weeks[0].active, attempts: res.metric.weekly.weeks[0].attempts }));

  out.ok = out.errors.length === 0;
  console.log('EVAL_RESULT ' + JSON.stringify(out));
  if (window.ff && window.ff.qaDone) window.ff.qaDone(out);
})();



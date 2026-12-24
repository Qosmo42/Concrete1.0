// 语料库专项：确认分档能出句、同一 seed 稳定、目标达成会追加温度句。
(async () => {
  const R = {};
  const corpus = await import('app://local/data/corpus.js');
  const base = { startKey: '2026-11-09', endKey: '2026-11-15', minutes: 0, activeDays: 0, goalDays: 0, goalRate: 0 };
  R.empty = corpus.weeklyClosing(base);
  R.low = corpus.weeklyClosing({ ...base, minutes: 40, activeDays: 1, goalDays: 7, goalRate: 14 });
  R.steady = corpus.weeklyClosing({ ...base, minutes: 240, activeDays: 4, goalDays: 7, goalRate: 42 });
  R.high = corpus.weeklyClosing({ ...base, minutes: 600, activeDays: 7, goalDays: 7, goalRate: 100 });
  R.sameSeed = corpus.corpusPick('weekly.steady', 'same') === corpus.corpusPick('weekly.steady', 'same');
  R.diffSeed = corpus.corpusPick('focus.break', 'a') !== corpus.corpusPick('focus.break', 'b')
    || corpus.corpusPick('focus.break', 'a') !== corpus.corpusPick('focus.break', 'c');
  R.groups = ['weekly.empty', 'weekly.low', 'weekly.steady', 'weekly.high', 'weekly.goal', 'weekly.closing',
    'focus.ready', 'focus.break', 'focus.goal', 'focus.empty', 'forest.empty', 'forest.harvest']
    .map(g => ({ g, text: corpus.corpusPick(g, 'qa') }));
  R.emptyHasGoal = !!R.high && R.high.includes('目标');
  R.ok = !!(R.empty && R.low && R.steady && R.high)
    && R.empty !== R.low && R.low !== R.steady
    && R.sameSeed && R.diffSeed
    && R.groups.every(x => x.text && x.text.length > 0)
    && R.emptyHasGoal;
  return R;
})();

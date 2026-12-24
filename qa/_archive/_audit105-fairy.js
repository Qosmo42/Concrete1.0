/* R105 审计：仙子挑战（fairy-event）—— 活动窗口 / 抽奖资格 / 概率桶 / 图鉴入账 / 状态口径 */
(async () => {
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail: detail === undefined ? '' : detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const fairy = await import('app://local/core/fairy-event.js');
  const plantsMod = await import('app://local/data/plants.js');
  const giftMod = await import('app://local/core/daily-gift.js');

  const at = (y, m, d, h = 10, mi = 0) => new Date(y, m - 1, d, h, mi, 0, 0).getTime();
  const DAY = 86400000;
  const clone = (v) => JSON.parse(JSON.stringify(v));

  // ---------- 定义 ----------
  check('FAIRY_DAYS 7 天', fairy.FAIRY_DAYS.length === 7, fairy.FAIRY_DAYS.length);
  const wds = fairy.FAIRY_DAYS.map((d) => d.weekday).sort();
  check('星期覆盖 0-6 且不重复', wds.join(',') === '0,1,2,3,4,5,6', wds.join(','));
  check('七天仙子都在图鉴数据里', fairy.FAIRY_DAYS.every((d) => {
    const p = plantsMod.plantById(d.speciesId);
    return p && p.type === 'tree' && p.art;
  }), fairy.FAIRY_DAYS.map((d) => d.speciesId).join(' | '));
  const rateSum = Object.values(fairy.FAIRY_RATES).reduce((a, b) => a + b, 0);
  check('概率合计为 1', Math.abs(rateSum - 1) < 1e-9, rateSum);
  check('门槛 120 分钟', fairy.FAIRY_THRESHOLD === 120, fairy.FAIRY_THRESHOLD);

  // ---------- 基础存档 ----------
  const summerFlowers = plantsMod.PLANTS.filter((p) => p.season === 'summer' && p.type === 'flower' && !p.challengeOnly);
  const summerTrees = plantsMod.PLANTS.filter((p) => p.season === 'summer' && p.type === 'tree' && !p.challengeOnly);
  const fId = summerFlowers[0].id;
  const tId = summerTrees[0].id;
  const fId2 = summerFlowers[1].id;
  const baseData = (opts = {}) => ({
    sessions: [],
    garden: {
      collection: (opts.collection || []).map((speciesId) => ({ speciesId, count: 1, firstAt: at(2026, 6, 1), lastAt: at(2026, 6, 10), totalMin: 0 })),
      fairyEvent: { draws: opts.draws || {} },
    },
  });
  const sess = (start, min) => ({ id: 's' + Math.random().toString(36).slice(2, 8), kind: 'focus', start, end: start + min * 60000, min, completed: true, taskId: null, taskTitle: 'QA' });

  // ---------- 活动窗口 ----------
  const phaseAt = (ts) => fairy.fairyEventState(baseData(), ts).phase;
  check('4/30 23:59 未开始', phaseAt(at(2026, 4, 30, 23, 59)) === 'upcoming', phaseAt(at(2026, 4, 30, 23, 59)));
  check('5/1 00:00 已开始', phaseAt(at(2026, 5, 1, 0, 0)) === 'active', phaseAt(at(2026, 5, 1, 0, 0)));
  check('9/30 23:59 仍在活动', phaseAt(at(2026, 9, 30, 23, 59)) === 'active', phaseAt(at(2026, 9, 30, 23, 59)));
  check('10/1 00:00 已结束', phaseAt(at(2026, 10, 1, 0, 0)) === 'ended', phaseAt(at(2026, 10, 1, 0, 0)));

  // ---------- 门槛与当天统计 ----------
  const d119 = baseData();
  d119.sessions = [sess(at(2026, 6, 3, 9, 0), 119)];
  const st119 = fairy.fairyEventState(d119, at(2026, 6, 3, 20, 0));
  check('119 分钟不够资格', st119.minutes === 119 && !st119.qualified && !st119.canDraw, st119.minutes + '/' + st119.qualified);

  const d120 = baseData();
  d120.sessions = [sess(at(2026, 6, 3, 9, 0), 75), sess(at(2026, 6, 3, 14, 0), 45)];
  const st120 = fairy.fairyEventState(d120, at(2026, 6, 3, 20, 0));
  check('75+45 达到 120 可抽', st120.minutes === 120 && st120.qualified && st120.canDraw, st120.minutes);
  check('need 归零', st120.need === 0, st120.need);

  const dYest = baseData();
  dYest.sessions = [sess(at(2026, 6, 2, 20, 0), 200)];
  const stYest = fairy.fairyEventState(dYest, at(2026, 6, 3, 20, 0));
  check('昨天的专注不算今天', stYest.minutes === 0 && !stYest.qualified, stYest.minutes);

  const dSpan = baseData();
  dSpan.sessions = [sess(at(2026, 6, 2, 23, 30), 60)];
  const stSpan = fairy.fairyEventState(dSpan, at(2026, 6, 3, 12, 0));
  check('跨午夜只算今天 30 分钟', stSpan.minutes === 30, stSpan.minutes);

  // ---------- 抽奖前置 ----------
  const inactive = fairy.drawFairyEvent(baseData(), { now: at(2026, 10, 2, 10, 0) });
  check('活动外不能抽', !inactive.ok && inactive.reason === 'inactive', inactive.reason);
  const notQ = fairy.drawFairyEvent(baseData(), { now: at(2026, 6, 3, 10, 0) });
  check('未达门槛不能抽', !notQ.ok && notQ.reason === 'not-qualified', notQ.reason);

  // ---------- 概率桶边界 ----------
  const rollDraw = (roll, pool = [fId, fId2], trees = [tId]) => {
    const data = baseData({ collection: [...pool, ...trees] });
    data.sessions = [sess(at(2026, 6, 3, 8, 0), 120)];
    const seq = [roll, 0.5];
    let i = 0;
    return fairy.drawFairyEvent(data, { now: at(2026, 6, 3, 18, 0), rand: () => seq[i++] ?? 0.5 });
  };
  check('roll 0 → 空签', rollDraw(0).kind === 'none', rollDraw(0).kind);
  check('roll 0.6999 → 空签', rollDraw(0.6999).kind === 'none', rollDraw(0.6999).kind);
  check('roll 0.70 → 花草', rollDraw(0.70).kind === 'flower', rollDraw(0.70).kind);
  check('roll 0.8799 → 花草', rollDraw(0.8799).kind === 'flower', rollDraw(0.8799).kind);
  check('roll 0.88 → 树木', rollDraw(0.88).kind === 'tree', rollDraw(0.88).kind);
  check('roll 0.9699 → 树木', rollDraw(0.9699).kind === 'tree', rollDraw(0.9699).kind);
  const fairyHit = rollDraw(0.97);
  check('roll 0.97 → 当日仙子', fairyHit.kind === 'fairy' && fairyHit.plant.id === fairy.FAIRY_DAYS.find((d) => d.weekday === 3).speciesId, fairyHit.kind + '/' + (fairyHit.plant && fairyHit.plant.name));

  // ---------- 空池降级 ----------
  const emptyPool = fairy.drawFairyEvent(Object.assign(baseData({ collection: [] }), { sessions: [sess(at(2026, 6, 3, 8, 0), 120)] }), { now: at(2026, 6, 3, 18, 0), rand: () => 0.75 });
  check('花草池为空 → 记为空签但不报错', emptyPool.ok && emptyPool.kind === 'none' && emptyPool.wanted === 'flower', emptyPool.kind + '/' + emptyPool.wanted);
  check('空签也会写记录（当天不能重抽）', emptyPool.record && emptyPool.record.kind === 'none', emptyPool.record && emptyPool.record.kind);

  // ---------- 入账 ----------
  const data = baseData({ collection: [fId] });
  data.sessions = [sess(at(2026, 6, 3, 8, 0), 120)];
  const before = data.garden.collection.length;
  const hit = fairy.drawFairyEvent(data, { now: at(2026, 6, 3, 18, 0), rand: (() => { const s = [0.71, 0]; let i = 0; return () => s[i++] ?? 0; })() });
  check('抽中花草', hit.ok && hit.kind === 'flower', hit.kind);
  check('图鉴不重复新增物种', data.garden.collection.length === before, data.garden.collection.length + '/' + before);
  const rec = data.garden.collection.find((x) => x.speciesId === hit.plant.id);
  check('count 由 1 变 2', rec && rec.count === 2, rec && rec.count);
  check('lastAt 刷新为抽奖时刻', rec && rec.lastAt === at(2026, 6, 3, 18, 0), rec && rec.lastAt);
  const stAfter = fairy.fairyEventState(data, at(2026, 6, 3, 18, 5));
  check('抽完当天 drawn 为真、不能重抽', stAfter.drawn && !stAfter.canDraw, stAfter.drawn);
  const again = fairy.drawFairyEvent(data, { now: at(2026, 6, 3, 18, 6), rand: () => 0.99 });
  check('同一天第二次拒绝', !again.ok && again.reason === 'drawn', again.reason);
  check('记录键为当天日期', data.garden.fairyEvent.draws[stAfter.today] && data.garden.fairyEvent.draws[stAfter.today].weekday === 3, Object.keys(data.garden.fairyEvent.draws).join(','));

  // ---------- 跨年与计数 ----------
  const cross = baseData({ draws: { '2025-06-03': { at: at(2025, 6, 3, 18, 0), weekday: 2, kind: 'none' }, '2026-06-01': { at: at(2026, 6, 1, 18, 0), weekday: 1, kind: 'none' } } });
  const stCross = fairy.fairyEventState(cross, at(2026, 6, 3, 20, 0));
  check('去年抽奖不计入今年总数', stCross.totalDraws === 1, stCross.totalDraws);
  check('周一计数为 1', stCross.week.find((r) => r.weekday === 1).count === 1, JSON.stringify(stCross.week.map((r) => [r.weekday, r.count])));

  // ---------- 与礼物池口径一致 ----------
  const pools = giftMod.giftPools(baseData({ collection: [fId, tId] }).garden.collection, 'summer');
  check('礼物池按季节与已解锁筛选', pools.flower.length === 1 && pools.tree.length === 1, pools.flower.length + '/' + pools.tree.length);

  out.ok = out.errors.length === 0;
  return out;
})()

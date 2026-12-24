// 通用挑战内核：只做“算进度、算可领、记领取、排奖励”四件事。
// 全部挑战（含累计专注的 8 棵蛋糕树）都走这里，不再保留旧月份蛋糕树内核。
import { CHALLENGE_BY_ID, CHALLENGE_DEFINITIONS, RANK_SEASONS } from '../data/challenges.js';
import { plantById, growDeadlineAt } from '../data/plants.js';
import { bestFocusStreak, focusDayCount, focusSessions } from './selectors.js';

const DAY_MS = 86400000;
const MAX_PENDING = 30;
// 段位 VIII 之后每再专注 9 小时，额外获得 1 份每日礼物；只按本赛季实际专注计算，无上限。
export const RANK_BONUS_MINUTES = 9 * 60;
const RANK_BONUS_TIER_ID = 'VIII';

function startOfWeek(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
  return d.getTime();
}

function monthStart(year, month) {
  return new Date(year, month - 1, 1, 0, 0, 0, 0).getTime();
}

function monthEnd(year, month) {
  return new Date(year, month, 0, 23, 59, 59, 999).getTime();
}

function seasonWindow(season, now = Date.now()) {
  const d = new Date(now);
  const currentYear = d.getFullYear();
  const currentMonth = d.getMonth() + 1;
  const startYear = season.crossYear && currentMonth < season.start[0] ? currentYear - 1 : currentYear;
  const endYear = season.crossYear && season.end[0] < season.start[0] ? startYear + 1 : startYear;
  return {
    season,
    startYear,
    key: startYear + '-' + season.id,
    start: monthStart(startYear, season.start[0]) + (season.start[1] - 1) * DAY_MS,
    end: monthStart(endYear, season.end[0]) + season.end[1] * DAY_MS - 1,
  };
}

/** 当前段位赛季；3.2–5.31 / 6.1–8.31 / 9.1–11.30 / 12.1–3.1 */
export function currentRankSeason(now = Date.now()) {
  for (const season of RANK_SEASONS) {
    const win = seasonWindow(season, now);
    if (now >= win.start && now <= win.end) {
      return {
        ...season,
        ...win,
        // 同时保留原始赛季定义，调用方要取 tiers / label 时不用再查一次
        season,
      };
    }
  }
  return null;
}

function rankTierAt(tiers, value) {
  let found = tiers[0] || null;
  for (const t of tiers) {
    if (Number(value) >= Number(t.threshold)) found = t;
  }
  return found;
}

/**
 * 赛季继承：按上赛季最终段位统一下调 5 个段位等级，最低段位 0；段位 0 / 新玩家不参与继承。
 * 返回当前赛季的起始档位与上赛季信息，供 UI 与档位判定共用。
 */
export function rankSeasonInheritance(data, season, now = Date.now()) {
  if (!season || !Array.isArray(season.tiers) || !season.tiers.length) return null;
  const prev = currentRankSeason(Number(season.start) - 1);
  if (!prev || !Array.isArray(prev.tiers) || !prev.tiers.length) return null;
  const previousValue = focusMinutesBetween(data, prev.start, prev.end);
  const previousTier = rankTierAt(prev.tiers, previousValue);
  const previousIndex = prev.tiers.findIndex((t) => t.id === previousTier?.id);
  const entryIndex = Math.max(0, previousIndex - 5);
  const entryTier = season.tiers[entryIndex] || season.tiers[0];
  return {
    entryTier,
    previousSeason: prev,
    previousTier,
    previousValue,
    dropped: Math.max(0, previousIndex - entryIndex),
    now,
  };
}

/** 按周期生成挑战实例的 key：段位按赛季，带日期活动按年，无日期挑战只一次 */
export function challengePeriodKey(def, now = Date.now()) {
  if (!def) return '';
  if (def.period === 'season') {
    const season = currentRankSeason(now);
    return season ? season.key : '';
  }
  if (def.period === 'year') return String(new Date(now).getFullYear());
  return 'once';
}

/** 当前挑战的计算窗口；once 返回全时间，year 按当前年份或固定日期窗口 */
export function challengeWindow(def, now = Date.now()) {
  if (!def) return { start: 0, end: Infinity };
  if (def.period === 'season') {
    const season = currentRankSeason(now);
    return season || { start: 0, end: Infinity, key: '' };
  }
  if (def.period !== 'year') return { start: 0, end: Infinity, key: 'once' };
  const y = new Date(now).getFullYear();
  if (Array.isArray(def.window?.months) && def.window.months.length) {
    const months = def.window.months;
    return {
      key: String(y),
      start: monthStart(y, months[0]),
      end: monthEnd(y, months[months.length - 1]),
      months: months.slice(),
    };
  }
  if (Array.isArray(def.window?.start) && Array.isArray(def.window?.end)) {
    const [sm, sd] = def.window.start;
    const [em, ed] = def.window.end;
    // 结束月早于开始月＝跨年窗口，结束日落在次年
    const endYear = em < sm ? y + 1 : y;
    return {
      key: String(y),
      start: new Date(y, sm - 1, sd, 0, 0, 0, 0).getTime(),
      end: new Date(endYear, em - 1, ed, 23, 59, 59, 999).getTime(),
    };
  }
  return { key: String(y), start: new Date(y, 0, 1).getTime(), end: new Date(y, 11, 31, 23, 59, 59, 999).getTime() };
}

function sessionEnd(session) {
  const start = Number(session.start) || 0;
  const end = Number(session.end);
  if (Number.isFinite(end) && end > start) return end;
  return start + Math.max(0, Number(session.min) || 0) * 60000;
}

function overlapMs(aStart, aEnd, bStart, bEnd) {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
}

/** 一段 session 与任意时间区间的交集分钟；跨边界时只算落在区间内的部分 */
function sessionMinutesInRange(session, from, to) {
  const s = Number(session.start) || 0;
  const e = sessionEnd(session);
  if (!s || e <= s) return 0;
  const overlap = Math.max(0, Math.min(e, to) - Math.max(s, from));
  return Math.min(Math.max(0, Number(session.min) || 0), Math.round(overlap / 60000));
}

/** 按 session 与区间交集统计分钟；用于段位和整日活动的总专注 */
export function focusMinutesBetween(data, from, to) {
  let total = 0;
  for (const s of focusSessions(data)) total += sessionMinutesInRange(s, from, to);
  return total;
}

/** 活动窗口内完成的专注次数；中途放弃的 session 不计入。 */
export function completedSessionsInWindow(data, win) {
  let count = 0;
  for (const s of focusSessions(data)) {
    if (s.completed === false) continue;
    const at = Number(s.start) || 0;
    if (!at || at < win.start || at > win.end) continue;
    count += 1;
  }
  return count;
}

/** 某段 session 与“每天 18:00–次日 05:00”这类时钟窗口的交集分钟；可再套一层活动日期范围 */
export function sessionMinutesInClockWindow(session, startHour, endHour, from = 0, to = Infinity) {
  const s = Number(session.start) || 0;
  const e = sessionEnd(session);
  if (!s || e <= s) return 0;
  const clipStart = Math.max(s, from);
  const clipEnd = Math.min(e, to);
  if (clipEnd <= clipStart) return 0;
  const start = new Date(s);
  start.setHours(0, 0, 0, 0);
  const firstDay = start.getTime() - DAY_MS;
  let total = 0;
  for (let day = firstDay; day <= clipEnd; day += DAY_MS) {
    const ws = new Date(day);
    ws.setHours(startHour, 0, 0, 0);
    const we = new Date(day);
    if (endHour <= startHour) we.setDate(we.getDate() + 1);
    we.setHours(endHour, 0, 0, 0);
    total += overlapMs(clipStart, clipEnd, ws.getTime(), we.getTime());
  }
  return Math.min(Math.max(0, Number(session.min) || 0), Math.round(total / 60000));
}

/** 取某时刻前后两天的时钟窗口边界（跨零点窗口如 18:00–次日 05:00 也能对上） */
function clockWindowsAround(t, startHour, endHour) {
  const day = new Date(t);
  day.setHours(0, 0, 0, 0);
  const out = [];
  for (const offset of [-1, 0]) {
    const ws = new Date(day.getTime() + offset * DAY_MS);
    ws.setHours(startHour, 0, 0, 0);
    const we = new Date(ws.getTime());
    if (endHour <= startHour) we.setDate(we.getDate() + 1);
    we.setHours(endHour, 0, 0, 0);
    out.push([ws.getTime(), we.getTime()]);
  }
  return out;
}

/** 起点落在窗口内：[开始, 结束)，起点压在窗口结束那一刻（如 05:00）不算 */
function clockStartInWindow(t, startHour, endHour) {
  return clockWindowsAround(t, startHour, endHour).some(([ws, we]) => t >= ws && t < we);
}

/** 终点落在窗口内：(开始, 结束]，终点压在窗口结束那一刻（05:00 整结束）也算 */
function clockEndInWindow(t, startHour, endHour) {
  return clockWindowsAround(t, startHour, endHour).some(([ws, we]) => t > ws && t <= we);
}

/** 时间点是否落在某天的时钟窗口内（18:00–次日 05:00 这种跨零点也要对） */
function timeInClockWindow(t, startHour, endHour) {
  return clockStartInWindow(t, startHour, endHour) || clockEndInWindow(t, startHour, endHour);
}

/**
 * 规定时间段的挑战（夜猫子 18:00–05:00、早起之鸟 05:00–12:00）的口径：
 * 只要「在窗口内开始」或「在窗口内结束」，这段专注就算整段有效，
 * 不按落在窗口里的那几分钟切。
 */
export function sessionCountsInClockWindow(session, startHour, endHour) {
  const s = Number(session.start) || 0;
  const e = sessionEnd(session);
  if (!s || e <= s) return false;
  return clockStartInWindow(s, startHour, endHour) || clockEndInWindow(e, startHour, endHour);
}

/** 活动窗口内的总专注分钟；带 startHour/endHour 时按「开始或结束落在时钟窗口内」整段计入 */
export function focusMinutesInWindow(data, win, startHour = null, endHour = null) {
  let total = 0;
  for (const s of focusSessions(data)) {
    if (startHour == null || endHour == null) total += sessionMinutesInRange(s, win.start, win.end);
    else if (sessionCountsInClockWindow(s, startHour, endHour)) total += sessionMinutesInRange(s, win.start, win.end);
  }
  return total;
}

function collectionCount(data) {
  const seen = new Set();
  for (const item of (data && data.garden && data.garden.collection) || []) {
    if (item && Number(item.count) > 0 && typeof item.speciesId === 'string') seen.add(item.speciesId);
  }
  return seen.size;
}

function weeklySequenceProgress(data, def, records, now) {
  const stateKey = def.id + ':once:state';
  const state = records[stateKey];
  const startedAt = Number(state && state.startedAt) || 0;
  if (!startedAt) {
    return { value: 0, started: false, weeks: [], nextWeek: 0 };
  }
  const WEEK_MS = 7 * DAY_MS;
  const base = startOfWeek(startedAt);
  const currentWeek = startOfWeek(now);
  const weeks = [];
  let completed = 0;
  // 失败只拖后当前颜色的下一次尝试，不重置前面已完成的颜色。
  let retries = 0;
  for (let i = 0; i < def.weeks.length; i += 1) {
    const target = Math.round(def.weeks[i].hours * 60);
    const firstWeek = base + (i + retries) * WEEK_MS;
    if (firstWeek > currentWeek) {
      weeks.push({
        index: i,
        color: def.weeks[i].color,
        target,
        minutes: 0,
        done: false,
        from: firstWeek,
        to: firstWeek + WEEK_MS - 1,
        attempts: 0,
        active: false,
      });
      continue;
    }
    let attempt = 0;
    let week = firstWeek;
    let done = false;
    let minutes = 0;
    let from = firstWeek;
    let to = firstWeek + WEEK_MS - 1;
    let active = false;
    while (week <= currentWeek) {
      attempt += 1;
      const weekEnd = week + WEEK_MS - 1;
      const endAt = Math.min(weekEnd, now);
      const m = focusMinutesBetween(data, week, endAt);
      if (m >= target) {
        done = true;
        minutes = m;
        from = week;
        to = weekEnd;
        break;
      }
      if (week === currentWeek) {
        minutes = m;
        from = week;
        to = now;
        active = true;
        break;
      }
      // 这一周已经过完还没达标：下一周重试同一个颜色。
      retries += 1;
      week += WEEK_MS;
      minutes = m;
      from = week;
      to = week + WEEK_MS - 1;
    }
    if (done && completed === i) completed += 1;
    weeks.push({
      index: i,
      color: def.weeks[i].color,
      target,
      minutes,
      done,
      from,
      to,
      attempts: attempt,
      active,
    });
  }
  return {
    value: completed,
    started: true,
    weeks,
    nextWeek: completed >= def.weeks.length ? def.weeks.length : completed,
  };
}

function metricFor(def, data, now, records) {
  if (def.metric.kind === 'rank-minutes') {
    const season = currentRankSeason(now);
    const win = season ? challengeWindow(def, now) : { start: 0, end: 0 };
    return { value: focusMinutesBetween(data, win.start, win.end), season };
  }
  if (def.metric.kind === 'catalog') return { value: collectionCount(data) };
  if (def.metric.kind === 'catalog-subset') {
    // 只数指定物种：四色橡树这类「集齐某几种」的挑战
    const ids = Array.isArray(def.metric.speciesIds) ? def.metric.speciesIds : [];
    const collected = new Set();
    for (const item of (data && data.garden && data.garden.collection) || []) {
      if (!item || Number(item.count) <= 0 || typeof item.speciesId !== 'string') continue;
      const plant = plantById(item.speciesId);
      collected.add(plant ? plant.id : item.speciesId);
    }
    return { value: ids.filter((id) => collected.has(id)).length };
  }
  if (def.metric.kind === 'focus-days') return { value: focusDayCount(data) };
  if (def.metric.kind === 'best-streak') return { value: bestFocusStreak(data) };
  if (def.metric.kind === 'weekly-sequence') {
    const weekly = weeklySequenceProgress(data, def, records, now);
    return { value: weekly.value, weekly };
  }
  if (def.metric.kind === 'window-minutes') {
    const win = challengeWindow(def, now);
    const value = focusMinutesInWindow(data, win, def.window?.startHour ?? null, def.window?.endHour ?? null);
    return { value };
  }
  if (def.metric.kind === 'window-sessions') {
    const win = challengeWindow(def, now);
    return { value: completedSessionsInWindow(data, win) };
  }
  return { value: 0 };
}

export function recordKey(def, periodKey, tierId) {
  return [def.id, periodKey || 'once', tierId].join(':');
}

/** 纯计算：不写存档，返回某个挑战当前实例的进度、每个档位的可领状态 */
export function evaluateChallenge(defOrId, data, now = Date.now()) {
  const def = typeof defOrId === 'string' ? CHALLENGE_BY_ID.get(defOrId) : defOrId;
  if (!def) return null;
  const periodKey = challengePeriodKey(def, now);
  const win = challengeWindow(def, now);
  const challengeState = (data && data.garden && data.garden.challenges) || {};
  const records = challengeState.records || {};
  const metric = metricFor(def, data, now, records);
  const season = def.period === 'season' ? currentRankSeason(now) : null;
  const tiers = def.period === 'season' ? (season ? season.tiers : []) : def.tiers;
  const expired = def.period === 'season' ? Boolean(season && now > win.end) : false;
  // 段位赛：新赛季从上季最终段位统一下调 5 段继承。继承段位视为已达成，但本赛季实际专注仍单独展示。
  const rankInheritance = def.metric.kind === 'rank-minutes' ? rankSeasonInheritance(data, season, now) : null;
  const inheritedValue = rankInheritance && rankInheritance.entryTier
    ? Number(rankInheritance.entryTier.threshold) || 0
    : 0;
  const rankValue = def.metric.kind === 'rank-minutes' ? Math.max(metric.value, inheritedValue) : metric.value;
  // 朝朝暮暮的礼物份：达成最高连续天数后 30 天内领取，逾期作废；植物奖励不设这个期限
  const streakGiftDeadline = def.id === 'streak' && Number(challengeState.bestStreakAt)
    ? Number(challengeState.bestStreakAt) + 30 * DAY_MS
    : 0;
  const rows = (tiers || []).map((t) => {
    const key = recordKey(def, periodKey, t.id);
    // 七色花瓣从「一个总档」拆成七周档后，旧存档里已领过的总档视作最后一周已领，
    // 避免老用户再领到第二株彩虹花；前六周的礼物仍可按周补领。
    const legacySevenPetal = def.id === 'seven-petals' && t.id === 'W7'
      ? records[recordKey(def, periodKey, 'I')] || null
      : null;
    const record = records[key] || legacySevenPetal;
    const achieved = rankValue >= t.threshold;
    const inherited = Boolean(
      rankInheritance
      && rankInheritance.entryTier
      && rankInheritance.entryTier.id !== '0'
      && t.threshold <= inheritedValue
      && metric.value < t.threshold,
    );
    const claimed = Boolean(record && record.status === 'claimed');
    const giftExpired = Boolean(streakGiftDeadline && t.reward && t.reward.type === 'gift'
      && now > streakGiftDeadline);
    const rowExpired = expired || giftExpired;
    const claimable = achieved && Boolean(t.reward) && !claimed && !rowExpired;
    return {
      ...t,
      key,
      record,
      achieved,
      inherited,
      claimed,
      expired: rowExpired,
      claimDeadline: giftExpired || (streakGiftDeadline && t.reward && t.reward.type === 'gift')
        ? streakGiftDeadline
        : 0,
      claimable,
      progress: t.threshold > 0 ? Math.min(1, rankValue / t.threshold) : 1,
    };
  });
  const nextTier = rows.find((t) => t.threshold > rankValue) || null;
  const currentTier = rows.slice().reverse().find((t) => t.achieved) || rows[0] || null;
  // VIII 加赠：只看本赛季实际专注，不把继承段位算成礼物；每超过 VIII 门槛 9 小时 1 份。
  // 领取数量单独记在 challenges.rankBonus[赛季 key]，不占 pending 队列，因此没有 30 份上限。
  const bonusTier = rows.find((t) => t.id === RANK_BONUS_TIER_ID) || null;
  const bonusThreshold = bonusTier ? Number(bonusTier.threshold) || 0 : 0;
  const bonusEarned = bonusTier && metric.value >= bonusThreshold
    ? Math.floor((metric.value - bonusThreshold) / RANK_BONUS_MINUTES)
    : 0;
  const rankBonusClaimed = Math.max(0, Math.floor(Number(
    challengeState.rankBonus && challengeState.rankBonus[periodKey],
  ) || 0));
  const rankBonus = bonusTier ? {
    tierId: RANK_BONUS_TIER_ID,
    threshold: bonusThreshold,
    minutesPerGift: RANK_BONUS_MINUTES,
    earned: bonusEarned,
    claimed: Math.min(rankBonusClaimed, bonusEarned),
    remaining: Math.max(0, bonusEarned - rankBonusClaimed),
    // 下一份还需要多少分钟；已到 VIII 时从最后一个 9 小时段继续算
    nextAt: bonusThreshold + (bonusEarned + 1) * RANK_BONUS_MINUTES,
  } : null;
  return {
    id: def.id,
    name: def.name,
    short: def.short,
    period: def.period,
    periodKey,
    window: win,
    season,
    value: metric.value,
    rankValue,
    rankInheritance,
    rankBonus,
    currentTier,
    metric: { ...def.metric, ...metric },
    tiers: rows,
    nextTier,
    expired,
  };
}

/** 把历史最高连续天数同步到挑战存档；只在创新高时更新，避免断档后把领取截止日刷新掉。 */
export function markBestStreak(data, now = Date.now()) {
  if (!data) return 0;
  const best = bestFocusStreak(data);
  if (!data.garden) data.garden = {};
  const c = ensureChallengeState(data);
  if (best > (Number(c.bestStreak) || 0)) {
    c.bestStreak = best;
    c.bestStreakAt = now;
  }
  return c.bestStreak || 0;
}

/** 14 类挑战总览；rank 会自动落到当前赛季 */
export function challengeCenterOverview(data, now = Date.now()) {
  return CHALLENGE_DEFINITIONS.map((def) => evaluateChallenge(def, data, now)).filter(Boolean);
}

function ensureChallengeState(data) {
  if (!data.garden) data.garden = {};
  if (!data.garden.challenges || typeof data.garden.challenges !== 'object') data.garden.challenges = {};
  const c = data.garden.challenges;
  if (!c.records || typeof c.records !== 'object') c.records = {};
  if (!Array.isArray(c.pending)) c.pending = [];
  return c;
}

function pendingId(now) {
  return 'reward_' + now.toString(36) + '_' + Math.random().toString(36).slice(2, 7);
}

/** 把奖励排进待种植/待领取队列。植物进土地，礼物进逐份弹窗队列，二者都只用这一个队列。 */
export function enqueueReward(data, { challengeId, tierId, periodKey, reward, recordKey: key, now = Date.now() } = {}) {
  if (!reward || reward.type === 'gift' && Number(reward.count) <= 0) return null;
  if (reward.type === 'plant' && !plantById(reward.speciesId)) return null;
  const c = ensureChallengeState(data);
  // 队列满了就不再收，避免把更早的奖励挤掉；调用方应先把“队列已满”告诉用户
  if (c.pending.length >= MAX_PENDING) return null;
  const item = {
    id: pendingId(now),
    kind: reward.type === 'plant' ? 'plant' : 'gift',
    speciesId: reward.type === 'plant' ? reward.speciesId : '',
    giftCount: reward.type === 'gift' ? Math.min(99, Math.max(1, Math.round(Number(reward.count) || 0))) : 0,
    challengeId: String(challengeId || ''),
    tierId: String(tierId || ''),
    periodKey: String(periodKey || ''),
    recordKey: String(key || ''),
    createdAt: now,
  };
  c.pending.push(item);
  return item;
}

/** 领取一个档位：写 claimed 记录，并把奖励排进队列。重复点击会返回 already。 */
export function claimTier(data, challengeId, tierId, now = Date.now()) {
  const def = CHALLENGE_BY_ID.get(challengeId);
  if (!def) return { ok: false, reason: 'unknown-challenge' };
  const overview = evaluateChallenge(def, data, now);
  const tier = overview && overview.tiers.find((t) => t.id === tierId);
  if (!tier) return { ok: false, reason: 'unknown-tier' };
  if (tier.claimed) return { ok: false, reason: 'already', tier };
  if (!tier.achieved) return { ok: false, reason: 'not-achieved', tier };
  if (tier.expired) return { ok: false, reason: 'expired', tier };
  if (!tier.reward) return { ok: false, reason: 'no-reward', tier };

  const c = ensureChallengeState(data);
  const bonus = Math.max(0, Math.round(Number(tier.reward.bonusGift) || 0));
  const needsBonusQueue = tier.reward.type === 'plant' && bonus > 0;
  // 先确认奖励队列能收下（植物可能带一份额外礼物，占两个位置），再写 claimed
  if (c.pending.length + 1 + (needsBonusQueue ? 1 : 0) > MAX_PENDING) {
    return { ok: false, reason: 'queue-full', tier };
  }
  const mainReward = tier.reward.type === 'gift' && bonus > 0
    ? { ...tier.reward, count: Number(tier.reward.count || 0) + bonus, bonusGift: 0 }
    : tier.reward;
  const queued = enqueueReward(data, {
    challengeId: def.id,
    tierId: tier.id,
    periodKey: overview.periodKey,
    reward: mainReward,
    recordKey: tier.key,
    now,
  });
  if (!queued) return { ok: false, reason: 'queue-full', tier };
  if (needsBonusQueue) {
    enqueueReward(data, {
      challengeId: def.id,
      tierId: tier.id + ':bonus',
      periodKey: overview.periodKey,
      reward: { type: 'gift', count: bonus },
      recordKey: tier.key,
      now,
    });
  }
  const record = {
    status: 'claimed',
    challengeId: def.id,
    tierId: tier.id,
    periodKey: overview.periodKey,
    claimedAt: now,
    completedAt: now,
    speciesId: tier.reward.type === 'plant' ? tier.reward.speciesId : '',
    giftCount: (tier.reward.type === 'gift' ? tier.reward.count : 0) + bonus,
  };
  c.records[tier.key] = record;
  return { ok: true, tier, recordKey: tier.key, queued };
}

/** 领取 VIII 加赠的一份礼物：只记账，不写 pending；调用方确认礼物已经真正打开后再调用。 */
export function claimRankBonus(data, periodKey, now = Date.now()) {
  const overview = evaluateChallenge('rank', data, now);
  if (!overview || !overview.rankBonus) return { ok: false, reason: 'no-rank' };
  if (overview.periodKey !== periodKey) return { ok: false, reason: 'season-changed' };
  const bonus = overview.rankBonus;
  if (bonus.remaining <= 0) return { ok: false, reason: 'nothing-left', rankBonus: bonus };
  const c = ensureChallengeState(data);
  if (!c.rankBonus || typeof c.rankBonus !== 'object') c.rankBonus = {};
  const nextClaimed = bonus.claimed + 1;
  c.rankBonus[periodKey] = nextClaimed;
  return {
    ok: true,
    claimed: nextClaimed,
    remaining: Math.max(0, bonus.earned - nextClaimed),
    rankBonus: { ...bonus, claimed: nextClaimed, remaining: Math.max(0, bonus.earned - nextClaimed) },
  };
}

/** 取出队首奖励；传 kind='plant' 时只取植物，不会把礼物挪走 */
export function takePendingReward(data, kind = '') {
  const c = ensureChallengeState(data);
  const idx = c.pending.findIndex((item) => !kind || item.kind === kind);
  if (idx < 0) return null;
  return c.pending.splice(idx, 1)[0] || null;
}

/**
 * 把待种植队列里的奖励植物种到土地。
 * 土地被占用时不会覆盖当前植物，也不移除队列项，UI 可提示“等地空出来再种”。
 * reward 可传 pending 项本身，也可传 pending id / recordKey。
 */
export function beginRewardPlant(data, reward, now = Date.now()) {
  const c = ensureChallengeState(data);
  const item = typeof reward === 'string'
    ? c.pending.find((x) => x.id === reward || x.recordKey === reward)
    : reward;
  if (!item || item.kind !== 'plant') return { ok: false, reason: 'not-found' };
  const plant = plantById(item.speciesId);
  if (!plant) return { ok: false, reason: 'unknown-plant' };
  if (!data.garden) data.garden = {};
  if (data.garden.current) return { ok: false, reason: 'busy', pending: item };
  // 收获不再锁地：土地空着就能种种子包，不用等到第二天。
  const plantedAt = now;
  data.garden.current = {
    speciesId: plant.id,
    plantedAt,
    minutes: 0,
    growMin: plant.growMin,
    deadlineAt: growDeadlineAt(plant, plantedAt),
    taskTitle: '',
    taskTag: '',
    sessions: 0,
    lastAt: plantedAt,
    mode: 'reward',
    rewardId: item.recordKey || '',
    challengeId: item.challengeId || '',
    periodKey: item.periodKey || '',
    tierId: item.tierId || '',
  };
  data.garden.restUntil = 0;
  data.garden.restSpeciesId = '';
  const idx = c.pending.findIndex((x) => x.id === item.id);
  if (idx >= 0) c.pending.splice(idx, 1);
  return { ok: true, plant, plantedAt, pendingId: item.id };
}

/** 七色花瓣开始计时：保存开始周，后续每周按自然周结算，失败只卡在本周 */
export function startWeeklySequence(data, challengeId = 'seven-petals', now = Date.now()) {
  const def = CHALLENGE_BY_ID.get(challengeId);
  if (!def || def.metric.kind !== 'weekly-sequence') return null;
  const c = ensureChallengeState(data);
  const key = def.id + ':once:state';
  const current = c.records[key] || {};
  if (current.startedAt) return current;
  const record = {
    status: 'progress',
    challengeId: def.id,
    startedAt: now,
    startWeek: startOfWeek(now),
  };
  c.records[key] = record;
  return record;
}

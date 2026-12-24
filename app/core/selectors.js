// 派生统计：全部从 sessions 现算，不落地存储，避免"统计值和记录对不上"的经典 bug。
import { dateKey, dayDiff, lastNDays, startOfDay, addDays, keyToTime, deadlineOccurrence } from './time.js';
import { PLANT_BY_ID } from '../data/plants.js';

/**
 * 任务统计的归集键：同一个 taskId 下仍按当时的标题快照分开（改名后历史不被并进新名字），
 * 同时避免两个同名但不同 id 的任务被错误合并成一条。
 */
function taskAggKey(session, task) {
  const title = session.taskTitle || (task && task.title) || '未指定任务';
  return (session.taskId ? 'id:' + session.taskId : 'title:') + '\u0000' + title;
}

/** 一段时间内收获的植物：周报用，按株数聚合，保留 legacy 标记避免把旧数据说成精确次数 */
function harvestReport(data, inRange) {
  const garden = data && data.garden ? data.garden : {};
  const rows = Array.isArray(garden.harvests) ? garden.harvests : [];
  const collection = new Map((Array.isArray(garden.collection) ? garden.collection : []).map(c => [c.speciesId, c]));
  const map = new Map();
  for (const h of rows) {
    if (!h || !h.speciesId) continue;
    const at = Number(h.at) || 0;
    if (!at || !inRange(dateKey(at))) continue;
    const plant = PLANT_BY_ID.get(h.speciesId);
    if (!plant) continue;
    const item = map.get(plant.id) || {
      speciesId: plant.id,
      name: plant.name,
      art: plant.art,
      season: plant.season,
      challenge: !!plant.challengeOnly,
      count: 0,
      minutes: 0,
      legacy: false,
      isNew: false,
    };
    item.count += Math.max(1, Math.round(Number(h.count) || 1));
    item.minutes += Math.max(0, Math.round(Number(h.minutes) || 0));
    item.legacy = item.legacy || !!h.legacy;
    map.set(plant.id, item);
  }
  const collected = collection;
  const plants = Array.from(map.values());
  for (const item of plants) {
    const c = collected.get(item.speciesId);
    item.isNew = !!c && inRange(dateKey(c.firstAt));
  }
  plants.sort((a, b) => (b.count - a.count) || (b.minutes - a.minutes) || a.name.localeCompare(b.name));
  return {
    plants,
    plantCount: plants.reduce((sum, p) => sum + p.count, 0),
    plantKinds: plants.length,
    plantExact: plants.every(p => !p.legacy),
  };
}

export function focusSessions(data) {
  const out = [];
  for (const s of data.sessions) {
    if (s.kind === 'focus') out.push(s);
  }
  return out;
}

export function minutesByDay(data, endKey = dateKey(), days = 7) {
  const keys = lastNDays(days, endKey);
  const map = new Map(keys.map(k => [k, 0]));
  for (const s of focusSessions(data)) {
    const k = dateKey(s.start);
    if (map.has(k)) map.set(k, map.get(k) + s.min);
  }
  return { keys, map };
}

export function todayStats(data) {
  const today = dateKey();
  let minutes = 0;
  let count = 0;
  for (const s of focusSessions(data)) {
    if (dateKey(s.start) !== today) continue;
    minutes += s.min;
    if (s.completed) count++;
  }
  return { minutes, count };
}

export function weekStats(data) {
  const keys = lastNDays(7);
  const set = new Set(keys);
  let minutes = 0;
  let count = 0;
  for (const s of focusSessions(data)) {
    if (!set.has(dateKey(s.start))) continue;
    minutes += s.min;
    if (s.completed) count++;
  }
  return { minutes, count };
}

export function totalStats(data) {
  let minutes = 0;
  let count = 0;
  for (const s of focusSessions(data)) {
    minutes += s.min;
    if (s.completed) count++;
  }
  return { minutes, count };
}

/** 连续专注天数：从今天（或昨天）往回数，有记录的天连续累加 */
export function streakDays(data) {  const days = new Set();
  for (const s of focusSessions(data)) days.add(dateKey(s.start));
  if (!days.size) return 0;

  const today = dateKey();
  let cursor = days.has(today) ? today : dateKey(addDays(startOfDay(), -1));
  if (!days.has(cursor)) return 0;

  let streak = 0;
  for (let i = 0; i < 4000; i++) {
    if (!days.has(cursor)) break;
    streak++;
    const t = keyToTime(cursor);
    cursor = dateKey(addDays(t, -1));
  }
  return streak;
}

/** 历史最高连续专注天数：朝朝暮暮用，断档后仍能按最高值领取 */
export function bestFocusStreak(data) {
  const days = new Set();
  for (const s of focusSessions(data)) days.add(dateKey(s.start));
  if (!days.size) return 0;
  const keys = Array.from(days).sort((a, b) => keyToTime(a) - keyToTime(b));
  let best = 1;
  let run = 1;
  for (let i = 1; i < keys.length; i++) {
    if (dayDiff(keys[i - 1], keys[i]) === 1) run += 1;
    else run = 1;
    if (run > best) best = run;
  }
  return best;
}

/** 累计有专注记录的自然日数量。同一天多段专注只算 1 天，月度挑战按此计算。 */
export function focusDayCount(data) {
  const days = new Set();
  for (const s of focusSessions(data)) days.add(dateKey(s.start));
  return days.size;
}

/** 每个任务的累计专注分钟。按 taskId 归集，兼容任务被删除后只剩 taskTitle 的记录 */
export function minutesByTask(data) {
  const byId = new Map();
  const byTitle = new Map();
  for (const s of focusSessions(data)) {
    if (s.taskId) byId.set(s.taskId, (byId.get(s.taskId) || 0) + s.min);
    else if (s.taskTitle) byTitle.set(s.taskTitle, (byTitle.get(s.taskTitle) || 0) + s.min);
  }
  return { byId, byTitle };
}

export function taskMinutes(data, taskId, title, fromTs = 0, toTs = Infinity) {
  let n = 0;
  for (const s of focusSessions(data)) {
    if (s.start < fromTs || s.start > toTs) continue;
    if (taskId && s.taskId === taskId) n += s.min;
    else if (!s.taskId && title && s.taskTitle === title) n += s.min;
  }
  return n;
}

/** 某周的周一日期键（offsetWeeks=0 本周，1 上周） */
export function weekStartKey(offsetWeeks = 0, now = Date.now()) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  const back = (d.getDay() + 6) % 7; // 周日->6，周一->0
  const monday = addDays(d.getTime(), -back - offsetWeeks * 7);
  return dateKey(monday);
}

/** 一周 7 天的日期键，周一到周日 */
export function weekKeys(offsetWeeks = 0) {
  const start = keyToTime(weekStartKey(offsetWeeks));
  return Array.from({ length: 7 }, (_, i) => dateKey(addDays(start, i)));
}

const DOW_CN = ['一', '二', '三', '四', '五', '六', '日'];

/**
 * 周报数据：一周内按天、按任务、按标签聚合，全部从 sessions 现算。
 * 返回的是纯数据，界面与分享图都从这里取，避免两处各算一遍。
 */
export function weekReport(data, offsetWeeks = 0) {
  const keys = weekKeys(offsetWeeks);
  const set = new Set(keys);
  const taskById = new Map((data.tasks || []).map(t => [t.id, t]));

  const days = keys.map((key, i) => ({ key, dow: DOW_CN[i], label: '周' + DOW_CN[i], min: 0, pomodoros: 0 }));
  const dayOf = new Map(days.map(d => [d.key, d]));
  const dailyGoal = Math.max(1, Math.min(12, Number(data.settings && data.settings.timer && data.settings.timer.dailyGoal) || 4));

  let minutes = 0;
  let pomodoros = 0;
  let aborted = 0;
  let countup = 0;
  const taskMap = new Map();
  const tagMap = new Map();

  for (const s of data.sessions) {
    if (s.kind !== 'focus') continue;
    const k = dateKey(s.start);
    if (!set.has(k)) continue;
    const day = dayOf.get(k);
    minutes += s.min;
    day.min += s.min;
    if (s.completed) { pomodoros++; day.pomodoros++; }
    else if (s.mode === 'countup') countup++;
    else aborted++;

    const task = s.taskId ? taskById.get(s.taskId) : null;
    const title = s.taskTitle || (task && task.title) || '未指定任务';
    const tag = s.tag || (task && task.tag) || '未指定';

    const taskKey = taskAggKey(s, task);
    const t = taskMap.get(taskKey) || { title, min: 0, pomodoros: 0 };
    t.min += s.min;
    if (s.completed) t.pomodoros++;
    taskMap.set(taskKey, t);

    const g = tagMap.get(tag) || { tag, min: 0, pomodoros: 0 };
    g.min += s.min;
    if (s.completed) g.pomodoros++;
    tagMap.set(tag, g);
  }

  const activeDays = days.filter(d => d.min > 0).length;
  const avgMin = activeDays ? Math.round(minutes / activeDays) : 0;
  const best = days.reduce((a, b) => (b.min > a.min ? b : a), days[0]);

  const tasks = Array.from(taskMap.values()).sort((a, b) => b.min - a.min);
  const tags = Array.from(tagMap.values()).sort((a, b) => b.min - a.min);

  // 每日目标：只统计“已经过完/正在进行”的日子，避免本周后半段被未来几天拉低
  const todayKey = dateKey();
  for (const d of days) {
    d.goalMet = d.pomodoros >= dailyGoal;
    d.future = d.key > todayKey;
  }
  const goalDays = days.filter(d => !d.future);
  const goalMetDays = goalDays.filter(d => d.goalMet).length;
  let goalStreak = 0;
  let run = 0;
  for (const d of goalDays) {
    if (d.goalMet) run++;
    else run = 0;
    if (run > goalStreak) goalStreak = run;
  }
  const goalRate = goalDays.length ? Math.round((goalMetDays / goalDays.length) * 100) : 0;

  return {
    offsetWeeks,
    startKey: keys[0],
    endKey: keys[6],
    keys,
    days,
    minutes,
    pomodoros,
    aborted,
    countup,
    activeDays,
    avgMin,
    bestDay: { key: best.key, min: best.min, label: best.label },
    tasks,
    tags,
    dailyGoal,
    goalDays: goalDays.length,
    goalMetDays,
    goalRate,
    goalStreak,
    ...harvestReport(data, k => set.has(k)),
  };
}

/**
 * 多日范围报表：给「这两周 / 本月 / 自定义」用。
 * 与 weekReport 共用同一套口径：按自然日聚合、任务/标签按时长排序、
 * 每日目标只统计已经到来的日子；超过 14 天的范围会把柱子合成分段，避免图太挤。
 */
export function rangeReport(data, startKey, endKey, meta = {}) {
  const span = dayDiff(startKey, endKey);
  if (!Number.isFinite(keyToTime(startKey)) || !Number.isFinite(keyToTime(endKey)) || span < 0 || span > 366) return null;
  const keys = [];
  const startTime = keyToTime(startKey);
  for (let i = 0; i <= span; i++) keys.push(dateKey(addDays(startTime, i)));
  const set = new Set(keys);
  const taskById = new Map((data.tasks || []).map(t => [t.id, t]));

  const DAY_CN = ['日', '一', '二', '三', '四', '五', '六'];
  const days = keys.map((key) => {
    const d = new Date(keyToTime(key));
    const dow = DAY_CN[d.getDay()];
    return { key, dow, label: '周' + dow, min: 0, pomodoros: 0 };
  });
  const dayOf = new Map(days.map(d => [d.key, d]));
  const dailyGoal = Math.max(1, Math.min(12, Number(data.settings && data.settings.timer && data.settings.timer.dailyGoal) || 4));

  let minutes = 0;
  let pomodoros = 0;
  let aborted = 0;
  let countup = 0;
  const taskMap = new Map();
  const tagMap = new Map();

  for (const s of data.sessions) {
    if (s.kind !== 'focus') continue;
    const k = dateKey(s.start);
    if (!set.has(k)) continue;
    const day = dayOf.get(k);
    minutes += s.min;
    day.min += s.min;
    if (s.completed) { pomodoros++; day.pomodoros++; }
    else if (s.mode === 'countup') countup++;
    else aborted++;

    const task = s.taskId ? taskById.get(s.taskId) : null;
    const title = s.taskTitle || (task && task.title) || '未指定任务';
    const tag = s.tag || (task && task.tag) || '未指定';

    const taskKey = taskAggKey(s, task);
    const t = taskMap.get(taskKey) || { title, min: 0, pomodoros: 0 };
    t.min += s.min;
    if (s.completed) t.pomodoros++;
    taskMap.set(taskKey, t);

    const g = tagMap.get(tag) || { tag, min: 0, pomodoros: 0 };
    g.min += s.min;
    if (s.completed) g.pomodoros++;
    tagMap.set(tag, g);
  }

  const activeDays = days.filter(d => d.min > 0).length;
  const avgMin = activeDays ? Math.round(minutes / activeDays) : 0;
  const best = days.reduce((a, b) => (b.min > a.min ? b : a), days[0]);
  const tasks = Array.from(taskMap.values()).sort((a, b) => b.min - a.min);
  const tags = Array.from(tagMap.values()).sort((a, b) => b.min - a.min);

  const todayKey = dateKey();
  for (const d of days) {
    d.goalMet = d.pomodoros >= dailyGoal;
    d.future = d.key > todayKey;
  }
  const goalDays = days.filter(d => !d.future);
  const goalMetDays = goalDays.filter(d => d.goalMet).length;
  let goalStreak = 0;
  let run = 0;
  for (const d of goalDays) {
    if (d.goalMet) run++;
    else run = 0;
    if (run > goalStreak) goalStreak = run;
  }
  const goalRate = goalDays.length ? Math.round((goalMetDays / goalDays.length) * 100) : 0;

  return {
    offsetWeeks: null,
    kind: meta.kind || 'range',
    rangeLabel: meta.label || '自定义范围',
    startKey: keys[0],
    endKey: keys[keys.length - 1],
    keys,
    days,
    chartDays: buildChartDays(days),
    minutes,
    pomodoros,
    aborted,
    countup,
    activeDays,
    avgMin,
    bestDay: { key: best.key, min: best.min, label: best.label },
    tasks,
    tags,
    dailyGoal,
    goalDays: goalDays.length,
    goalMetDays,
    goalRate,
    goalStreak,
    ...harvestReport(data, k => set.has(k)),
  };
}

/** 超过 14 天就把日柱合成 7–14 段，图上仍能看出节奏，又不会挤成一条线 */
function buildChartDays(days) {
  if (days.length <= 14) return days;
  const size = Math.ceil(days.length / 14);
  const out = [];
  for (let i = 0; i < days.length; i += size) {
    const chunk = days.slice(i, i + size);
    const first = chunk[0];
    const last = chunk[chunk.length - 1];
    const d = new Date(keyToTime(first.key));
    out.push({
      key: first.key,
      dow: '',
      label: (d.getMonth() + 1) + '/' + d.getDate(),
      tip: first.key + ' – ' + last.key + (chunk.length > 1 ? ' · ' + chunk.length + ' 天' : ''),
      min: chunk.reduce((a, b) => a + b.min, 0),
      pomodoros: chunk.reduce((a, b) => a + b.pomodoros, 0),
      isBucket: true,
    });
  }
  return out;
}

/** 上一周同口径总分钟，用于「比上周 +23%」 */
export function weekDelta(data) {
  const thisWeek = weekReport(data, 0).minutes;
  const prevWeek = weekReport(data, 1).minutes;
  if (!prevWeek) return { prevMinutes: 0, deltaPct: null };
  return { prevMinutes: prevWeek, deltaPct: Math.round(((thisWeek - prevWeek) / prevWeek) * 100) };
}

/**
 * 近 n 天里每个日期的最小强度分档（热力图 / 日历共用）。
 * 五档以 2 / 3 / 4 / 6 小时为起点：不足 2 小时也归入最浅的有记录档，
 * 之后每到下一档起点就加深一级，6 小时及以上为最深色。
 */
/**
 * 热力档位：与统计页色阶同一口径 —— 0 分钟为空，8 小时满格，中间按分钟线性分五档。
 * 一档 96 分钟（1.6 小时），日历格子上的 lv1–lv5 就是这条线性轴。
 */
export function heatLevel(minutes) {
  if (!minutes) return 0;
  const p = Math.min(0.99, minutes / 480);
  return Math.min(5, 1 + Math.floor(p * 5));
}

/**
 * 按标签聚合一段时间内的专注分钟。
 * 标签取自任务；任务被删或本来就没选任务，统一记为「未指定」。
 */
export function tagStats(data, fromTs, toTs = Date.now()) {
  const taskById = new Map((data.tasks || []).map(t => [t.id, t]));
  const map = new Map();
  let total = 0;
  for (const s of focusSessions(data)) {
    if (s.start < fromTs || s.start > toTs) continue;
    const task = s.taskId ? taskById.get(s.taskId) : null;
    const tag = s.tag || (task && task.tag) || '未指定';
    map.set(tag, (map.get(tag) || 0) + s.min);
    total += s.min;
  }
  const tags = Array.from(map.entries())
    .map(([tag, min]) => ({ tag, min }))
    .sort((a, b) => b.min - a.min);
  return { total, tags };
}

/** 某个任务已完成的番茄个数（中途停止的不算），用于「已 3/5 个番茄」 */
export function taskPomoCount(data, taskId, title, fromTs = 0, toTs = Infinity) {
  let n = 0;
  for (const s of focusSessions(data)) {
    if (s.start < fromTs || s.start > toTs) continue;
    if (!s.completed) continue;
    if (taskId && s.taskId === taskId) { n++; continue; }
    if (!s.taskId && title && s.taskTitle === title) n++;
  }
  return n;
}

/**
 * 按任务聚合一段时间内的专注分钟，口径与 tagStats 平行。
 * 任务被删后只剩 taskTitle 的记录，用标题兜底；两者都没有记「未指定任务」。
 */
export function taskStats(data, fromTs, toTs = Date.now()) {
  const taskById = new Map((data.tasks || []).map(t => [t.id, t]));
  const map = new Map();
  let total = 0;
  for (const s of focusSessions(data)) {
    if (s.start < fromTs || s.start > toTs) continue;
    const task = s.taskId ? taskById.get(s.taskId) : null;
    const key = taskAggKey(s, task);
    map.set(key, (map.get(key) || 0) + s.min);
    total += s.min;
  }
  const tasks = Array.from(map.entries())
    .map(([key, min]) => ({ task: key.slice(key.indexOf('\u0000') + 1), min }))
    .sort((a, b) => b.min - a.min);
  return { total, tasks };
}

/** 一天里的四个时段。按开始时间归档，跨时段的记录不拆开，口径保持简单可解释 */
export const SLOTS = [
  { key: 'morning', label: '上午', hint: '6–12 点', from: 6, to: 12 },
  { key: 'afternoon', label: '下午', hint: '12–18 点', from: 12, to: 18 },
  { key: 'evening', label: '晚上', hint: '18–24 点', from: 18, to: 24 },
  { key: 'night', label: '深夜', hint: '0–6 点', from: 0, to: 6 },
];

export function slotStats(data, fromTs, toTs = Date.now()) {
  const slots = SLOTS.map(s => ({ ...s, min: 0 }));
  let total = 0;
  for (const s of focusSessions(data)) {
    if (s.start < fromTs || s.start > toTs) continue;
    const h = new Date(s.start).getHours();
    const slot = slots.find(x => h >= x.from && h < x.to) || slots[0];
    slot.min += s.min;
    total += s.min;
  }
  const peak = slots.reduce((a, b) => (b.min > a.min ? b : a), slots[0]);
  return { slots, total, peak: peak.min ? peak : null };
}

/** 今日已完成的专注里最后一条的任务名，用于"继续上次" */
export function lastFocusTask(data) {
  let last = null;
  for (const s of focusSessions(data)) {
    if (dateKey(s.start) !== dateKey()) continue;
    if (!last || s.start > last.start) last = s;
  }
  return last;
}

export function dayOptions(data, days = 7) {
  return lastNDays(days).map(k => ({ key: k, min: 0 }));
}

export function daysAgoText(ts) {
  return dayDiff(dateKey(ts), dateKey());
}

/** 左侧导航的小圆点：任务=今天还有没完成的待办；倒数日=3 天内有安排。 */
export function navBadgeState(data, today = dateKey()) {
  const tasks = data && Array.isArray(data.tasks) ? data.tasks : [];
  const hasUnfinishedTask = tasks.some((t) => {
    if (!t || t.done) return false;
    const plan = /^\d{4}-\d{2}-\d{2}$/.test(String(t.planDate || '')) ? t.planDate : '';
    const created = Number.isFinite(Number(t.createdAt)) ? Number(t.createdAt) : 0;
    return (plan || (created > 0 ? dateKey(created) : today)) === today;
  });

  const deadlines = data && Array.isArray(data.deadlines) ? data.deadlines : [];
  const hasNearDeadline = deadlines.some((d) => {
    if (!d || !d.date) return false;
    const start = deadlineOccurrence(d.date, !!d.annual, today);
    if (!start) return false;
    const end = d.endDate && !d.annual ? d.endDate : '';
    if (end && end >= start) {
      if (today >= start && today <= end) return true;
      const diff = dayDiff(today, start);
      return diff >= 0 && diff <= 3;
    }
    const diff = dayDiff(today, start);
    return diff >= 0 && diff <= 3;
  });

  const calendarTodos = data && data.timelineTodos && Array.isArray(data.timelineTodos[today])
    ? data.timelineTodos[today]
    : [];
  const hasOpenTodo = calendarTodos.some((t) => t && t.done !== true && String(t.text || '').trim());

  return { tasks: hasUnfinishedTask, ddl: hasNearDeadline, calendar: hasOpenTodo };
}


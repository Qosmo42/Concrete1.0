// 时间与日期工具。所有日期键统一为本地时区的 YYYY-MM-DD，避免跨时区/夏令时算错天。

export const pad2 = (n) => String(n).padStart(2, '0');

/** 正计时单圈上限：100 小时；到点归零后重新从 00:00 起算 */
export const COUNTUP_CYCLE_MS = 100 * 60 * 60 * 1000;

/** 毫秒 → 计时显示。>=1 小时显示 h:mm:ss */
export function fmtClock(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? h + ':' + pad2(m) + ':' + pad2(s) : pad2(m) + ':' + pad2(s);
}

/**
 * 毫秒 → 倒计时显示。
 * 向上取整：剩余 19:59.5 仍显示 20:00，真正走满一秒后才变 19:59。
 * 不能用 fmtClock 的四舍五入，否则每个整秒会提前半秒跳字，看起来像“时间走快了”。
 */
export function fmtCountdownClock(ms) {
  const n = Number(ms);
  const total = Number.isFinite(n) ? Math.max(0, Math.ceil(n / 1000)) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? h + ':' + pad2(m) + ':' + pad2(s) : pad2(m) + ':' + pad2(s);
}

/** 正计时显示：只显示 00:00–99:59:59，满 100 小时回到 00:00（向下取秒，避免最后一秒被四舍五入成 100） */
export function fmtCountupClock(ms) {
  const elapsed = Number.isFinite(Number(ms)) ? Math.max(0, Number(ms)) : 0;
  const wrapped = elapsed % COUNTUP_CYCLE_MS;
  return fmtClock(Math.floor(wrapped / 1000) * 1000);
}

/** 本地日期键 */
export function dateKey(input = Date.now()) {
  const d = input instanceof Date ? input : new Date(input);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

/** 日期键 → 当天 0 点时间戳 */
export function keyToTime(key) {
  const parts = String(key).split('-').map(Number);
  if (parts.length !== 3 || parts.some(n => !Number.isFinite(n))) return NaN;
  return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0).getTime();
}

export function startOfDay(ts = Date.now()) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function addDays(ts, days) {
  const d = new Date(ts);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

/** 纯日期差（按日历天算，不受时分秒影响） */
export function dayDiff(fromKey, toKey) {
  const a = keyToTime(fromKey);
  const b = keyToTime(toKey);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  const ua = Date.UTC(new Date(a).getFullYear(), new Date(a).getMonth(), new Date(a).getDate());
  const ub = Date.UTC(new Date(b).getFullYear(), new Date(b).getMonth(), new Date(b).getDate());
  return Math.round((ub - ua) / 86400000);
}

export const WEEK_CN = ['日', '一', '二', '三', '四', '五', '六'];

export function weekdayCN(ts = Date.now()) {
  // 英文下返回 Mon…Sun：调用处普遍写成 '周' + weekdayCN()，
  // 由 i18n 的规则把「周Mon」收成「Mon」，这样调用处一行都不用改。
  if (uiLang() === 'en') return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(ts).getDay()];
  return WEEK_CN[new Date(ts).getDay()];
}

/** 最近 n 天的日期键，升序（含今天） */
export function lastNDays(n, endKey = dateKey()) {
  const end = keyToTime(endKey);
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(dateKey(addDays(end, -i)));
  return out;
}

/** 当前界面语言：这些纯函数既被界面调用也被数据层调用，直接读根节点标记，避免绕一圈依赖 i18n */
function uiLang() {
  try {
    return document.documentElement.dataset.lang === 'en' ? 'en' : 'zh';
  } catch (e) {
    return 'zh';
  }
}
const MONTH_EN_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 分钟 → 人话 */
export function humanDuration(minutes) {
  const m = Math.max(0, Math.round(minutes || 0));
  if (uiLang() === 'en') {
    if (m < 60) return m + ' min';
    const h = Math.floor(m / 60);
    const rest = m % 60;
    return rest ? h + ' h ' + rest + ' min' : h + ' h';
  }
  if (m < 60) return m + ' 分钟';
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? h + ' 小时 ' + rest + ' 分' : h + ' 小时';
}

export function humanDurationShort(minutes) {
  const m = Math.max(0, Math.round(minutes || 0));
  if (m < 60) return m + 'm';
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? h + 'h' + rest + 'm' : h + 'h';
}

/** 时间戳 → 时刻文字 */
export function fmtTime(ts) {
  const d = new Date(ts);
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

export function fmtDay(ts) {
  const d = new Date(ts);
  if (uiLang() === 'en') return MONTH_EN_SHORT[d.getMonth()] + ' ' + d.getDate();
  return (d.getMonth() + 1) + '月' + d.getDate() + '日';
}

/** 把某个“每年重复”的日期落到指定年份；2 月 29 日在平年按 2 月 28 日算 */
export function annualKeyInYear(dateStr, year) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (!m) return String(dateStr || '');
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (!Number.isFinite(month) || !Number.isFinite(day)) return String(dateStr || '');
  const y = Number(year);
  const dim = new Date(y, month, 0).getDate();
  return y + '-' + pad2(month) + '-' + pad2(Math.min(day, dim));
}

/**
 * 每年重复的倒数日下一次落在哪一天：
 * 今年的已经过了就顺延到明年；原始年份在未来时从原始年份开始算。
 */
export function deadlineOccurrence(dateStr, annual = false, todayKey = dateKey()) {
  if (!annual) return dateStr;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (!m) return dateStr;
  const todayYear = Number(String(todayKey).slice(0, 4));
  let year = Math.max(Number(m[1]), todayYear);
  let key = annualKeyInYear(dateStr, year);
  if (keyToTime(key) < keyToTime(todayKey)) {
    year += 1;
    key = annualKeyInYear(dateStr, year);
  }
  return key;
}

/** 剩余天数 → 展示用 */
export function ddlState(dateStr) {
  const today = dateKey();
  const diff = dayDiff(today, dateStr); // 正数 = 未来
  const en = uiLang() === 'en';
  if (diff === 0) return { diff, label: en ? 'Today' : '就是今天', tone: 'red' };
  if (diff === 1) return { diff, label: en ? 'Tomorrow' : '明天', tone: 'red' };
  if (diff > 0) {
    const tone = diff <= 3 ? 'red' : diff <= 7 ? 'amber' : 'green';
    return { diff, label: en ? 'in ' + diff + ' days' : '还有 ' + diff + ' 天', tone };
  }
  return { diff, label: en ? Math.abs(diff) + ' days ago' : '已过 ' + Math.abs(diff) + ' 天', tone: 'muted' };
}

/** 日期键格式化成 2026年11月8日 星期五 */
export function fmtDateLong(dateStr) {
  const t = keyToTime(dateStr);
  if (!Number.isFinite(t)) return dateStr;
  const d = new Date(t);
  if (uiLang() === 'en') {
    const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
    return MONTH_EN_SHORT[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear() + ' · ' + dow;
  }
  return d.getFullYear() + ' 年 ' + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 星期' + weekdayCN(t);
}

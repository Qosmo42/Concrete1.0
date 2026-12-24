// 农历与节日：使用 Chromium / Node 自带的中国农历日历，不引入第三方数据包。
// 只服务日历页的月历展示，不改变任何持久化数据。
import { keyToTime, addDays, dateKey } from './time.js';

const DAY_NAMES = [
  '', '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十',
];

const MONTH_NUMBER = {
  正月: 1, 一月: 1,
  二月: 2, 三月: 3, 四月: 4, 五月: 5, 六月: 6, 七月: 7,
  八月: 8, 九月: 9, 十月: 10, 十一月: 11, 冬月: 11, 十二月: 12, 腊月: 12,
};

// 公历固定节日
const SOLAR_FESTIVALS = {
  '01-01': '元旦',
  '02-14': '情人节',
  '03-08': '妇女节',
  '03-12': '植树节',
  '04-01': '愚人节',
  '05-01': '劳动节',
  '05-04': '青年节',
  '06-01': '儿童节',
  '07-01': '建党节',
  '08-01': '建军节',
  '09-10': '教师节',
  '10-01': '国庆节',
  '12-24': '平安夜',
  '12-25': '圣诞节',
};

// 农历固定节日（月-日）
const LUNAR_FESTIVALS = {
  '1-1': '春节',
  '1-15': '元宵节',
  '2-2': '龙抬头',
  '5-5': '端午节',
  '7-7': '七夕',
  '7-15': '中元节',
  '8-15': '中秋节',
  '9-9': '重阳节',
  '12-8': '腊八节',
  '12-23': '小年',
};

// 二十四节气：按太阳视黄经反解北京时间交节日期，和 app/data/plants.js 的四季判断同源。
// 月份 / 日期只作为迭代初值，真实日期由算法反解，避免每年固定日期造成偏差。
const SOLAR_TERMS = Object.freeze([
  { name: '小寒', target: 285, month: 1, day: 5 },
  { name: '大寒', target: 300, month: 1, day: 20 },
  { name: '立春', target: 315, month: 2, day: 4 },
  { name: '雨水', target: 330, month: 2, day: 19 },
  { name: '惊蛰', target: 345, month: 3, day: 5 },
  { name: '春分', target: 0, month: 3, day: 20 },
  { name: '清明', target: 15, month: 4, day: 4 },
  { name: '谷雨', target: 30, month: 4, day: 20 },
  { name: '立夏', target: 45, month: 5, day: 5 },
  { name: '小满', target: 60, month: 5, day: 21 },
  { name: '芒种', target: 75, month: 6, day: 5 },
  { name: '夏至', target: 90, month: 6, day: 21 },
  { name: '小暑', target: 105, month: 7, day: 7 },
  { name: '大暑', target: 120, month: 7, day: 22 },
  { name: '立秋', target: 135, month: 8, day: 7 },
  { name: '处暑', target: 150, month: 8, day: 23 },
  { name: '白露', target: 165, month: 9, day: 7 },
  { name: '秋分', target: 180, month: 9, day: 23 },
  { name: '寒露', target: 195, month: 10, day: 8 },
  { name: '霜降', target: 210, month: 10, day: 23 },
  { name: '立冬', target: 225, month: 11, day: 7 },
  { name: '小雪', target: 240, month: 11, day: 22 },
  { name: '大雪', target: 255, month: 12, day: 7 },
  { name: '冬至', target: 270, month: 12, day: 21 },
]);
const SOLAR_TERM_CACHE = new Map();
const SOLAR_TERM_BASE_JD = 2440587.5;
const SOLAR_TERM_DAY_MS = 86400000;
const SOLAR_TERM_RAD = Math.PI / 180;

function normalize360(value) {
  const v = value % 360;
  return v < 0 ? v + 360 : v;
}

function solarLongitude(jd) {
  const t = (jd - 2451545) / 36525;
  const l0 = normalize360(280.46646 + t * (36000.76983 + t * 0.0003032));
  const m = normalize360(357.52911 + t * (35999.05029 - 0.0001537 * t));
  const c = (1.914602 - t * (0.004817 + 0.000014 * t)) * Math.sin(m * SOLAR_TERM_RAD)
    + (0.019993 - 0.000101 * t) * Math.sin(2 * m * SOLAR_TERM_RAD)
    + 0.000289 * Math.sin(3 * m * SOLAR_TERM_RAD);
  const omega = 125.04 - 1934.136 * t;
  return normalize360(l0 + c - 0.00569 - 0.00478 * Math.sin(omega * SOLAR_TERM_RAD));
}

function solarTermDate(year, spec) {
  let jd = Date.UTC(year, spec.month - 1, spec.day) / SOLAR_TERM_DAY_MS + SOLAR_TERM_BASE_JD;
  for (let i = 0; i < 8; i++) {
    let diff = spec.target - solarLongitude(jd);
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;
    jd += diff / 0.98564736;
  }
  const beijing = new Date((jd - SOLAR_TERM_BASE_JD) * SOLAR_TERM_DAY_MS + 8 * 3600000);
  return {
    year: beijing.getUTCFullYear(),
    month: beijing.getUTCMonth() + 1,
    day: beijing.getUTCDate(),
  };
}

function solarTermMap(year) {
  const cached = SOLAR_TERM_CACHE.get(year);
  if (cached) return cached;
  const map = Object.create(null);
  for (const spec of SOLAR_TERMS) {
    const d = solarTermDate(year, spec);
    map[String(d.month).padStart(2, '0') + '-' + String(d.day).padStart(2, '0')] = spec.name;
  }
  if (SOLAR_TERM_CACHE.size > 40) SOLAR_TERM_CACHE.clear();
  SOLAR_TERM_CACHE.set(year, map);
  return map;
}

/** 某天对应的节气名；不是节气返回空字符串。key 为 YYYY-MM-DD。 */
function solarTermOf(key) {
  const text = String(key || '');
  const year = Number(text.slice(0, 4));
  if (!Number.isFinite(year) || year < 1900 || year > 2100 || text.length < 10) return '';
  return solarTermMap(year)[text.slice(5, 10)] || '';
}

let lunarFormat = null;
try {
  lunarFormat = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', { month: 'long', day: 'numeric' });
} catch (e) {
  lunarFormat = null;
}

const cache = new Map();

// Chromium / Node 的 Intl 中国农历在月首跨 UTC 零点附近会按 UTC 日切月：
// 2030 年春节在 HKO 表是 02-03 正月初一，但 Intl 把月首算到 02-02，
// 导致 02-02–03-03 的农历日整体早一天；2027 年春节在 HKO 表是 02-06，
// Intl 却算到 02-07，导致 02-06–03-07 整体晚一天。这里按香港天文台表校正。
const LUNAR_BOUNDARY_FIXES = Object.freeze([
  {
    start: '2027-02-06',
    end: '2027-03-07',
    delta: 1,
    startInfo: { month: 1, day: 1, monthLabel: '正月' },
  },
  {
    start: '2030-02-02',
    end: '2030-03-03',
    delta: -1,
    startInfo: { month: 12, day: 30, monthLabel: '腊月' },
  },
]);

function lunarInfo(month, day, monthLabel, leap = false) {
  const dayLabel = DAY_NAMES[day] || String(day);
  return {
    month,
    day,
    monthLabel: leap ? '闰' + monthLabel : monthLabel,
    dayLabel,
    label: (leap ? '闰' : '') + monthLabel + dayLabel,
    leap,
  };
}

function correctLunarBoundary(key, info) {
  for (const fix of LUNAR_BOUNDARY_FIXES) {
    if (key < fix.start || key > fix.end) continue;
    if (key === fix.start) {
      return lunarInfo(fix.startInfo.month, fix.startInfo.day, fix.startInfo.monthLabel, false);
    }
    const day = info.day + fix.delta;
    if (day < 1 || day > 30) continue;
    return lunarInfo(info.month, day, info.monthLabel.replace(/^闰/, ''), info.leap);
  }
  return info;
}

function readLunar(key) {
  if (cache.has(key)) return cache.get(key);
  const fallback = { month: 0, day: 0, monthLabel: '', dayLabel: '', label: '', leap: false };
  const ts = keyToTime(key);
  if (!Number.isFinite(ts) || !lunarFormat) {
    cache.set(key, fallback);
    return fallback;
  }
  try {
    const parts = lunarFormat.formatToParts(new Date(ts));
    const monthRaw = (parts.find(p => p.type === 'month') || {}).value || '';
    const day = Number((parts.find(p => p.type === 'day') || {}).value || 0);
    const leap = monthRaw.startsWith('闰');
    const monthLabel = monthRaw.replace(/^闰/, '');
    const month = MONTH_NUMBER[monthLabel] || 0;
    const dayLabel = DAY_NAMES[day] || String(day || '');
    const info = correctLunarBoundary(key, {
      month,
      day,
      monthLabel: leap ? '闰' + monthLabel : monthLabel,
      dayLabel,
      label: (leap ? '闰' : '') + monthLabel + dayLabel,
      leap,
    });
    if (cache.size > 900) cache.clear();
    cache.set(key, info);
    return info;
  } catch (e) {
    cache.set(key, fallback);
    return fallback;
  }
}

/**
 * 某一天的农历与节日信息。
 * festivals 同时包含公历节日和农历节日；除夕通过“下一天是否正月初一”判断。
 */
export function festivalInfo(key) {
  const text = String(key || '');
  const solarFestival = SOLAR_FESTIVALS[text.slice(5)] || '';
  const solarTerm = solarTermOf(text);
  const lunar = readLunar(text);
  let lunarFestival = LUNAR_FESTIVALS[lunar.month + '-' + lunar.day] || '';
  if (!lunarFestival && lunar.month && lunar.day) {
    const next = readLunar(dateKey(addDays(keyToTime(text), 1)));
    if (next.month === 1 && next.day === 1) lunarFestival = '除夕';
  }
  const festivals = [];
  if (solarFestival) festivals.push(solarFestival);
  if (lunarFestival) festivals.push(lunarFestival);
  return {
    lunar: lunar.label,
    lunarMonth: lunar.monthLabel,
    lunarDay: lunar.dayLabel,
    solarTerm,
    leap: lunar.leap,
    solarFestival,
    lunarFestival,
    festivals,
    festival: festivals.join(' · '),
  };
}

// 日常见闻只解锁插画、故事和称号。存档不接收自由文本、数值奖励、其他玩家的信息或坐标。
// 这里是客户端、云存档和回归测试共用的有限集合，保持纯 JS，不载入地图或 DOM。
export const DISTRICT_PAGES = Object.freeze({
  port: ['breeze', 'hello'],
  star: ['taste', 'concert'],
  park: ['lotus', 'taichi'],
  old: ['tower', 'shadow'],
  bay: ['ride', 'chess'],
  food: ['snack', 'song'],
  lane: ['arcade', 'local'],
  hill: ['scope', 'postcard'],
  east: ['expo', 'octave'],
});

// 地图、手记、好友相约和桥上小展共用地名，存档只使用稳定的街区标识。
export const DISTRICT_NAMES = Object.freeze({
  port: '风情港',
  star: '五星街',
  park: '柳侯公园',
  old: '窑埠古镇',
  bay: '湾景公寓',
  food: '谷埠街',
  lane: '光明路',
  hill: '马鞍山',
  east: '柳东新区',
});

export const DISTRICTS = Object.keys(DISTRICT_PAGES);
export const boatId = (place) => place + '-boat';
export const pageKeys = (place) => [...DISTRICT_PAGES[place], boatId(place)];
const PAGES = DISTRICTS.map(pageKeys);
export const PAGE_COUNT = PAGES.length;
export const MOMENTS = Object.freeze(PAGES.flat());
const BOATS = DISTRICTS.map(boatId);
// 单人可集齐所有街区。和其他玩家一起参与的纪念独立存放。
export const ENCORES = Object.freeze(['duet', 'together']);
const ALLOWED = new Set([...MOMENTS, ...ENCORES]);

function include(out, keys) {
  if (!Array.isArray(keys)) return;
  for (const id of keys) if (ALLOWED.has(id)) out.add(id);
}

export function readCityNotes(keys, scenic) {
  const out = new Set();
  include(out, keys);
  // 老居民的望远镜 / 明信片记录已经有归属，无需为手记再做一次。
  if (scenic?.sights?.length) out.add('scope');
  if (scenic?.shots?.length) out.add('postcard');
  return Array.from(out);
}

export function mergeCityNotes(before, patch) {
  const out = new Set(readCityNotes(before));
  include(out, patch);
  return Array.from(out);
}

export function recordCityNote(keys, id) {
  if (!ALLOWED.has(id) || keys.includes(id)) return false;
  keys.push(id);
  return true;
}

export function hasLetterKeepsake(keys) {
  return Array.isArray(keys) && BOATS.every((key) => keys.includes(key));
}

export const JOURNEY_TITLES = [
  { title: '柳江拾信人', label: '找到 3 只纸船', count: 3, field: 'letters' },
  { title: '龙城漫游家', label: '每个街区都留下一段回忆', count: PAGE_COUNT, field: 'visited' },
  { title: '沿江寄梦人', label: '读完 9 封信', count: PAGE_COUNT, field: 'letters' },
  { title: '柳州百事通', label: '写满 9 页手记', count: PAGE_COUNT, field: 'filled' },
  { title: '柳江二重奏', label: '和另一位玩家合奏', count: 1, field: 'duet' },
  { title: '柳州好搭子', label: '和朋友赴约', count: 1, field: 'together' },
];

export function journeyTitle(title) {
  return JOURNEY_TITLES.some((t) => t.title === title) ? title : '';
}

export function cityNotesSummary(keys) {
  const set = new Set(keys);
  const counts = PAGES.map((page) => page.filter((k) => set.has(k)).length);
  const stats = {
    visited: counts.filter((n) => n > 0).length,
    filled: counts.filter((n, i) => n === PAGES[i].length).length,
    letters: BOATS.filter((k) => set.has(k)).length,
    moments: counts.reduce((a, b) => a + b, 0),
    duet: Number(set.has('duet')),
    together: Number(set.has('together')),
  };
  stats.titles = JOURNEY_TITLES.filter((t) => stats[t.field] >= t.count).map((t) => t.title);
  return stats;
}

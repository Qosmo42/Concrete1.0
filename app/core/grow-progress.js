// 生长进度的「实时口径」：把当前这一轮正在进行、还没落账的专注分钟叠到展示层上。
// 设计约束：
//  1) 只读派生，不写 store —— 落账仍只在 recordFocus 里发生，不会双计；
//  2) 到生长节点（minutes / growMin 跨过 1/n）就换立绘，不做阶段内连续缩放；
//  3) 这一轮开始之后才种下的植物不算这一轮的分钟（避免刚种下就白拿进度）。
import { plantById, stageCountOf, stageIndexOf, stageArtOf, stageNamesFor } from '../data/plants.js';

/** 这一轮还能算给这株植物的分钟：休息 / 空闲返回 0；中途种下的只算种下之后的分钟 */
export function inFlightBonus(cur, timer) {
  if (!cur || !timer) return 0;
  const plantedAt = Number(cur.plantedAt) || 0;
  // 落账锚点：grow() 每写一次分钟都会把 lastAt 推到那一刻。实时部分只能从
  // 「种下时间 / 上次落账时间」里更晚的那个算起，否则刚落账的这一段会被再算一遍。
  // 典型场景：番茄结束 → 先落账 cur.minutes，计时器随后才复位；这中间的重绘
  // 会把整段再加一次，卡片短暂翻倍（149 分钟显示成 298），等下一次刷新才复原。
  const settledTo = Math.max(plantedAt, Number(cur.lastAt) || 0);
  if (typeof timer.liveFocusMinutesSince === 'function') {
    return Math.max(0, Number(timer.liveFocusMinutesSince(settledTo)) || 0);
  }
  if (typeof timer.liveFocusMinutes !== 'function') return 0;
  const live = Number(timer.liveFocusMinutes()) || 0;
  if (live <= 0) return 0;
  const start = typeof timer.focusSegmentStartAt === 'function' ? Number(timer.focusSegmentStartAt()) || 0 : 0;
  // 老接口兜底：本轮开始 1.5 秒之后才种下 → 是本轮中途新种的，不能把前面的分钟算进去
  if (start && plantedAt && plantedAt > start + 1500) return 0;
  return live;
}

/** 展示用生长快照：settled 是存档里的分钟，bonus 是本轮在途分钟，minutes 是两者之和（封顶 growMin） */
export function growLive(cur, inFlightMin = 0) {
  if (!cur) return null;
  const plant = plantById(cur.speciesId);
  if (!plant) return null;
  const need = Math.max(1, Number(cur.growMin) || plant.growMin);
  const stageN = stageCountOf(plant);
  const settled = Math.max(0, Math.round(Number(cur.minutes) || 0));
  const bonus = Math.max(0, Math.round(Number(inFlightMin) || 0));
  const raw = settled + bonus;
  const minutes = Math.min(need, raw);
  const stage = stageIndexOf(minutes, need, stageN);
  return {
    cur,
    plant,
    need,
    stageN,
    stageNames: stageNamesFor(plant),
    stage,
    settled,
    bonus,
    minutes,
    ratio: Math.min(1, minutes / need),
    src: stageArtOf(plant, stage),
    bloomed: raw >= need,
  };
}

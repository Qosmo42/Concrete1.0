import { CATALOG_BY_ID } from '../game/fishing/FishCatalog.js';
import { ZONES, DAY_SALES, DAY_COINS, jin, remainingLabel, dailyOrder, SPOT_NAMES, standingHint } from '../game/fishing/Fishery.js';

const rarity = { common: '常见', rare: '珍稀', boss: '鱼王' };

export function fisheryBoard(report, esc) {
  if (!report) return '<div class="lz-waterboard" data-waterboard role="status">正在同步全服鱼情…</div>';
  const { day, stock, top, mine, quota, occupied } = report;
  const order = dailyOrder(day);
  const hint = standingHint(report);
  const sum = stock.reduce((n,r) => n + r.units, 0);
  const rows = stock.map(r => {
    const fish = CATALOG_BY_ID.get(r.id);
    if (!fish) return '';
    return `<div class="lz-water-species" data-grade="${fish.rarity}">
      <span>${rarity[fish.rarity]}</span><b>${esc(fish.name)}${order.fishId === r.id ? ' ×1.5' : ''}</b>
      <strong>${jin(r.units / 100)}</strong><small>${remainingLabel(r)}</small>
    </div>`;
  }).join('');
  const leaders = (top.length ? top : mine ? [mine] : []).map(row => `
    <div class="lz-water-winner" data-mine="${!!row.mine}">
      <strong>${row.place || '—'}</strong><span>${esc(row.nick)}</span>
      <b title="${esc(SPOT_NAMES[row.spot])} · 控竿 ${row.skill} 分">${esc(CATALOG_BY_ID.get(row.fish)?.name || '柳江鱼')}</b>
      <em>${jin(row.units / 100)}</em>
    </div>`).join('');
  return `<section class="lz-waterboard" data-waterboard aria-label="今日放鱼与单尾榜">
    <header>
      <h3>今日放鱼 <b>${jin(sum / 100)}</b></h3>
      <span>${day.slice(5).replace('-', ' / ')} · 北京时间零点换鱼${report.practice ? ' · 本地练习' : ''}</span>
    </header>
    <div class="lz-water-zones">${ZONES.map((z, i) => {
      const open = 8 - occupied.filter(id => +id > i * 8 && +id <= (i + 1) * 8).length;
      return `<div><b>${z.name}</b> ${['01–08','09–16','17–24'][i]} <em>${open} 空位</em><small>${z.hint}</small></div>`;
    }).join('')}</div>
    <div class="lz-water-split">
      <section><div class="lz-water-species is-label"><b>龙城大钓场</b><strong>投放</strong><small>尚余</small></div>${rows}</section>
      <section><h4>今日单尾榜 <small>${mine ? '我 ' + jin(mine.units / 100) + (mine.place ? ' · 第 ' + mine.place + ' 名' : '') : '全江 · 每人取最重一尾'}</small></h4>
        ${hint ? `<div class="lz-water-rival">${esc(hint)}</div>` : ''}
        <div class="lz-water-ranking">${leaders || `<div class="lz-water-empty"><b>${report.practice ? '本地个人纪录' : '今日还没有人上榜'}</b>钓到第一尾鱼后在这里查看成绩</div>`}</div>
      </section>
    </div>
    <footer><span>${report.pending ? '有渔获待处理 · 入座即可找回' : '今日悬赏 · ' + esc(order.fishName) + ' 估价 ×1.5'}</span>
      <b>全江共用 · 已回收 ${quota.sales}/${DAY_SALES} 尾 · ${quota.coins}/${DAY_COINS} 柳币</b></footer>
  </section>`;
}

export const fisheryStyles = `
.lz-waterboard { background:#fff; border-radius:16px; border:2px solid var(--water-ink); flex:none; margin-bottom:12px; font-size:12px; line-height:1.4; overflow:hidden }
.lz-waterboard header,.lz-waterboard footer,.lz-waterboard h4 { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:5px; font-weight:750; margin:0 }
.lz-waterboard header { color:#fff; padding:9px 13px; background:var(--water-ink) }
.lz-waterboard h3 { font-size:17px; margin:0 }
.lz-waterboard h3 b { font-size:19px; color:var(--water-lime); margin-left:5px }
.lz-waterboard footer { padding:9px 13px; background: #ecf8f1; color: var(--water-teal); font-size:12px }
.lz-water-zones { display:grid; grid-template-columns:repeat(3,1fr); gap:7px; padding:10px 12px 0; font-weight:700 }
.lz-water-zones>div { padding:7px 10px; background:#d6f5ec; border-radius:9px }
.lz-water-zones>div:nth-child(2) { background:#e0effd }
.lz-water-zones>div:nth-child(3) { background:#ffecbf }
.lz-water-zones b { font-size:14px; margin-right:4px }
.lz-water-zones em { float:right; font-style:normal; margin-top:2px; font-size:11px }
.lz-water-zones small { display:block; color:#315460; font-size:11px }
.lz-water-split { padding:7px 13px 11px; display:grid; grid-template-columns:1.05fr 1fr; gap:15px }
.lz-water-split section { min-width:0 }
.lz-water-split h4,.lz-water-species.is-label { font-size:13px; height:28px; font-weight:850 }
.lz-water-split h4 small { color:var(--water-teal); font-size:11px }
.lz-water-species,.lz-water-winner { display:grid; gap:6px; align-items:center; grid-template-columns:auto minmax(0,1fr) 60px 70px; height:26px; border-bottom:1px solid #e0e6ed; font-weight:670 }
.lz-water-species strong,.lz-water-species small { text-align:right; font-size:12px }
.lz-water-species small { color:var(--water-teal) }
.lz-water-species.is-label b { grid-column:1/3 }
.lz-water-species span { border-radius:5px; padding:1px 4px; font-size:10px; background:#edf1f4; color:#475768 }
.lz-water-species[data-grade=rare] span { background:#c7eee3; color:#084b46 }
.lz-water-species[data-grade=boss] span { background:#ffdf83; color:#533700 }
.lz-water-winner { grid-template-columns:22px minmax(44px,1fr) 96px 66px }
.lz-water-winner span,.lz-water-winner b { white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
.lz-water-winner strong { text-align:center }
.lz-water-winner:first-child strong { background:#ffdf83; border-radius:4px }
.lz-water-winner em { font-style:normal; text-align:right; color:var(--water-teal); font-weight:850 }
.lz-water-winner[data-mine=true] { background:#f1ffc4 }
.lz-water-rival { color:#085553; background:#d6f5ec; border-radius:6px; font-size:11px; font-weight:760; padding:4px 7px; margin-bottom:3px }
.lz-water-rival+.lz-water-ranking { max-height:130px }
.lz-water-ranking { max-height:156px; overflow-y:auto }
.lz-water-empty { display:grid; place-content:center; gap:6px; min-height:130px; text-align:center; color:#637084; font-weight:650 }
.lz-water-empty b { color:var(--water-ink); font-size:15px }
.lz-weigh { display:grid; place-items:center }
.lz-fish-ticket-body>* { flex-shrink:0 }
.lz-fish-ticket-body .lz-waterboard { margin-bottom:0 }
@media(max-width:800px) {
  .lz-water-split { grid-template-columns:1fr; gap:7px }
  .lz-water-empty { min-height:55px }
  .lz-water-zones>div { padding:5px; font-size:11px }
  .lz-water-zones b { display:block }
  .lz-water-zones em { float:none; display:block }
  .lz-water-zones small { font-size:10px }
  .lz-waterboard header { padding:7px 10px }
}
@media(max-width:480px) {
  .lz-water-split { padding:6px 8px }
  .lz-water-zones { padding:7px 7px 0; gap:4px }
  .lz-water-species { font-size:11px; gap:3px; grid-template-columns:auto minmax(0,1fr) 51px 62px }
  .lz-water-species strong,.lz-water-species small { font-size:11px }
}
`;


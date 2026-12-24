import { ownsFishingRod } from '../game/fishing/FishingShop.js';
import { itemStage, mountItemStudio } from './ItemStudio.js';

export const tackleStyles = `
.lz-tackle {
  display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.22fr); gap:18px; font:800 13px/1.35 var(--font-ui);
  color:var(--lz-ink); font-variant-numeric:tabular-nums
}
.lz-tackle-focus { display:flex; flex-direction:column; gap:12px; min-width:0 }
.lz-tackle-focus .lz-item-stage { flex:1; min-height:clamp(168px,30vh,335px); box-shadow:3px 3px var(--lz-ink) }
.lz-tackle-selection { display:grid; gap:10px; margin:2px 0 0 }
.lz-tackle-title, .lz-tackle-actions, .lz-tackle-rates { display:flex; align-items:center; gap:8px }
.lz-tackle-title { justify-content:space-between }
.lz-tackle-title strong { font:950 19px/1.25 var(--font-ui) }
.lz-tackle-title span { color:#325773; font-size:12px }
.lz-tackle-rates { display:grid; grid-template-columns:1fr 1fr 1.16fr; gap:5px }
.lz-tackle-rates span { padding:8px 10px; border-radius:10px; color:#456070; font-size:12px; background:#e8f0f7 }
.lz-tackle-rates b { display:block; font-size:17px; line-height:1.28; color:var(--lz-ink) }
.lz-tackle-rates span:nth-child(2) { background:#fff0c3; color:#704012 }
.lz-tackle-selection p { color:#425663; margin:0; font-size:12px }
.lz-tackle-actions .lz-btn { flex:auto; justify-content:center; min-height:41px; white-space:nowrap }
.lz-tackle-actions .lz-btn:disabled { color:#405463; background:#e4ecf3; border-color:#95a9b5; opacity:1 }
.lz-tackle-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); grid-auto-rows:1fr; gap:10px }
.lz-tackle-grid button {
  border:2px solid var(--lz-ink); background:#fff; padding:7px; border-radius:14px; display:flex; align-items:center;
  flex-direction:column; gap:4px; cursor:pointer; color:inherit; font:inherit; transition:transform .14s var(--lz-ease);
  -webkit-tap-highlight-color:transparent; box-shadow:2px 2px var(--lz-ink); position:relative; min-width:0
}
.lz-tackle-grid button[aria-pressed=true] { background:var(--lz-lime,#ccf73a); box-shadow:3px 3px var(--lz-ink) }
.lz-tackle-grid button:active { transform:translate(2px,2px); box-shadow:none }
.lz-tackle-grid button img { display:block; background:#fff; border-radius:8px; height:clamp(62px,10.3vh,105px); width:100%; object-fit:contain; margin:auto }
.lz-tackle-grid b { display:block; font:900 13px/1.2 var(--font-ui); white-space:nowrap }
.lz-tackle-grid small { display:block; font:800 11px/1.2 var(--font-ui); color:#395366 }
.lz-tackle-grid em { position:absolute; top:6px; left:6px; padding:3px 6px; border-radius:8px; background:var(--lz-ink); color:white; font:800 10px/1 var(--font-ui) }
@media(max-width:900px) {
  .lz-tackle { gap:12px; grid-template-columns:minmax(0,1fr) minmax(0,1.06fr) }
  .lz-tackle-grid { gap:7px }
  .lz-tackle-grid button { padding:6px 4px }
  .lz-tackle-grid b { font-size:12px }
}
@media(max-width:660px) and (orientation:portrait), (max-width:539px) {
  .lz-tackle { grid-template-columns:1fr }
  .lz-tackle-focus { gap:8px }
  .lz-tackle-focus .lz-item-stage { min-height:clamp(135px,21vh,205px) }
  .lz-tackle-selection { gap:6px }
  .lz-tackle-title strong { font-size:16px }
  .lz-tackle-rates span { padding:5px 7px; font-size:11px }
  .lz-tackle-rates b { font-size:15px }
  .lz-tackle-grid button img { height:clamp(43px,6vh,60px) }
  .lz-tackle-grid b { white-space:normal; font-size:11px }
  .lz-tackle-grid em { left:3px; top:3px; padding:2px 4px }
}
@media(max-height:575px) and (min-width:540px) and (orientation:landscape) {
  .lz-tackle { gap:12px; grid-template-columns:minmax(0,1fr) minmax(0,1.14fr) }
  .lz-tackle-focus { gap:5px }
  .lz-tackle-focus .lz-item-stage { min-height:clamp(88px,calc(100dvh - 254px),250px) }
  .lz-tackle-selection { gap:4px }
  .lz-tackle-title span, .lz-tackle-selection p { font-size:10px }
  .lz-tackle-title strong { font-size:14px }
  .lz-tackle-rates span { padding:3px 5px; font-size:10px; border-radius:6px }
  .lz-tackle-rates b { font-size:12px }
  .lz-tackle-actions .lz-btn { min-height:33px; padding:5px 7px; font-size:12px }
  .lz-tackle-grid { gap:6px }
  .lz-tackle-grid button { padding:4px 3px; gap:2px; border-radius:10px }
  .lz-tackle-grid button img { height:clamp(31px,calc(33dvh - 80px),96px) }
  .lz-tackle-grid b, .lz-tackle-grid small { font-size:10px }
  .lz-tackle-grid em { left:2px; top:2px; padding:2px 4px }
}
@media(max-height:365px) and (min-width:540px) {
  [data-panel=rods] .lz-fish-codex-nav { padding-block:2px }
  [data-panel=rods] .lz-fish-codex-body { padding:4px 9px 7px }
  .lz-tackle { gap:8px; grid-template-columns:minmax(0,1fr) minmax(0,1.03fr) }
  .lz-tackle-grid { gap:4px }
  .lz-tackle-grid button img { height:clamp(26px,calc(33dvh - 76px),45px) }
  .lz-tackle-grid em { padding:1px; font-size:9px }
  .lz-tackle-focus .lz-item-stage { min-height:calc(100dvh - 229px) }
  .lz-tackle-selection { gap:3px }
  .lz-tackle-focus { gap:3px }
  .lz-tackle-rates span { padding:3px 4px }
  .lz-tackle-selection p { line-height:1.15 }
}
`;

const plainName = item => item.name.replace(/\s*\(×\d+\)$/,'');
const price = item => '¥' + item.price.toLocaleString('zh-CN');
const stat = (name,value) => `<span>${name}<b>${value}</b></span>`;

export function mountTackleShop({engine, root, snapshot, rods, initial, model, onSelect, onAction, escape}) {
  const {gear = {}, sonarDef:sonar, baitsCatalog = [], activeRod} = snapshot;
  const items = [...rods, sonar, ...baitsCatalog].filter(Boolean);
  const base = Math.max(1,Number(snapshot.fishing?.rodLevel) || 1);
  const current = activeRod?.level || base;
  const owned = item => !!snapshot.unlockAll || ownsFishingRod(item.id, gear, snapshot.fishing);
  const count = item => Math.max(0, Number(gear.baits?.[item.id]) || 0);
  const active = item => item.level ? current === item.level :
    item === sonar ? gear.hasSonar : gear.activeBaitId === item.id && count(item) > 0;

  function label(item) {
    if (item.castsPerPack) return (active(item) ? '使用中 · ' : '余 ') + count(item) + ' 份';
    if (active(item)) return '已装备';
    if (item.level && owned(item)) return '已拥有';
    return price(item);
  }
  function describe(item) {
    const affordable = snapshot.infiniteCoins || snapshot.coins >= item.price;
    const buy = (attr,text) => `<button class="lz-btn lz-btn-primary" type="button" ${attr} ${affordable?'':'disabled'}>${affordable?text:'柳币不足'} · ${price(item)}</button>`;
    const disabled = text => `<button class="lz-btn" type="button" disabled>${text}</button>`;
    const rare = item.rareMult ?? 1 + item.rareBonusPct/100;
    const boss = item.bossMult ?? 1 + item.bossBonusPct/100;
    let actions, special, tip, tag;
    if (item.level) {
      tag = `Lv.${item.level} · ${item.gearId ? '专业竿' : '基础竿'}`;
      special = stat('基础等鱼时间', `${item.biteMinSec}–${item.biteMaxSec} 秒`);
      tip = item.level > 1 ? `提竿时间比竹竿多 ${(item.level-1)*25} 毫秒。冲刺时需松线反压。` :
        '漂沉时提竿。鱼冲刺时松开收线，向反方向压竿。';
      const attr = `data-upgrade-level="${item.level}"`;
      actions = active(item) ? disabled('当前装备') :
        owned(item) ? `<button class="lz-btn lz-btn-primary" type="button" ${attr}>换用这根竿</button>` :
        !item.gearId && base+1 < item.level ? disabled(`先升级至 Lv.${item.level-1}`) : buy(attr,'购买并装备');
    } else if (item === sonar) {
      tag = '辅助装备';
      special = stat('等鱼时间','−' + item.biteSpeedBonusPct + '%');
      tip = '在鱼情页标记当前鱼潮热点，购买后自动启用。';
      actions = active(item) ? disabled('已启用') : buy('data-buy-sonar','购买并启用');
    } else {
      tag = active(item) ? '使用中' : '消耗品';
      special = stat('剩余窝料', count(item)+' 份');
      tip = '买后自动装上。上岸消耗 1 份，脱钩或断线不扣。';
      actions = count(item) ? `<button class="lz-btn" type="button" data-equip-bait="${active(item)?'':item.id}">${active(item)?'卸下':'装上'}</button>` : '';
      actions += buy(`data-buy-bait="${item.id}"`, `买 ${item.castsPerPack} 份`);
    }
    return `<div class="lz-tackle-title"><strong>${escape(plainName(item))}</strong><span>${tag}</span></div>
      <div class="lz-tackle-rates">${stat('珍稀吸引力','×'+rare.toFixed(2))}${stat('鱼王吸引力','×'+boss.toFixed(2))}${special}</div>
      <p>${tip}</p><div class="lz-tackle-actions">${actions}</div>`;
  }

  root.innerHTML = `<div class="lz-tackle-focus">${itemStage}<section class="lz-tackle-selection" aria-live="polite"></section></div>
    <div class="lz-tackle-grid">${items.map(item=>`
      <button type="button" data-item-id="${item.id}"><img alt="" data-item-shot="${item.id}">
        ${item.level ? `<em>Lv.${item.level}</em>`:''}<b>${escape(plainName(item))}</b><small>${label(item)}</small>
      </button>`).join('')}</div>`;
  const detail = root.querySelector('.lz-tackle-selection');
  detail.onclick = event => {
    const action = event.target.closest('button:enabled');
    if (action) onAction(action);
  };
  const studio = mountItemStudio({
    engine, root, items, model, darkColor:0x33576b, key:'liujiang_equipment_v1', initial:initial || activeRod?.id,
    onSelect(item) {
      detail.innerHTML = describe(item);
      if (root.scrollHeight > root.parentElement.clientHeight && root.parentElement.scrollTop > 80)
        root.parentElement.scrollTop = 0;
      onSelect(item);
    },
  });
  return { dispose() { studio.dispose(); detail.onclick = null; } };
}


import { PLANS } from '../../game/PersonalPlans.js';
import { EARNING_SITES, earningRoute } from '../../game/EarningRoutes.js';
import { getVehicleDef } from '../../player/VehicleRegistry.js';
import { getPropertyDef, getHomeFurnitureDef, getPetDef, getWatercraftDef } from '../../game/EconomyCatalog.js';
import { glyph } from './JournalMarks.js';

const catalogs = {
  vehicle: getVehicleDef,
  house: getPropertyDef,
  furniture: getHomeFurnitureDef,
  pet: getPetDef,
  boat: getWatercraftDef,
};
const kind = { vehicle: '车库', house: '房产', furniture: '家具', pet: '萌宠', boat: '船坞' };
const money = (n) => '¥' + Math.round(n).toLocaleString('zh-CN');

export function savings(store, target) {
  const id = store.getSavingsPlan() || 'nightvan';
  const key = target || id;
  const type = PLANS[key];
  const { price, name } = catalogs[type](key);
  const held =
    type === 'vehicle'
      ? store.getOwnedVehicleIds()
      : type === 'house'
        ? store.getPropertiesState().owned
        : type === 'furniture'
          ? store.getPropertiesState().ownedFurniture
          : type === 'pet'
            ? store.getPetsState().owned
            : store.getWatercraftState().owned;
  const owned = held.includes(key);
  const balance = store.isInfiniteCoins() ? price : store.getCoins();
  const current = owned ? price : Math.min(price, balance);
  return { key, type, name, price, owned, current, missing: price - current, selected: store.getSavingsPlan() === key };
}

function wish(s) {
  const options = Object.entries(kind)
    .map(([type, label]) => {
      const items = Object.keys(PLANS).filter((id) => PLANS[id] === type);
      return `<optgroup label="${label}">${items
        .map((id) => {
          const target = catalogs[type](id);
          return `<option value="${id}"${id === s.key ? ' selected' : ''}>${target.name} · ${money(target.price)}</option>`;
        })
        .join('')}</optgroup>`;
    })
    .join('');
  return `<div class="jn-plan">
    <div class="jn-line"><h2>${s.selected ? '我的心愿' : '选个小目标'}</h2>
      <span>${s.owned ? '已拥有' : s.missing ? '还差 <b>' + money(s.missing) + '</b>' : '已经攒够了'}</span></div>
    <select data-select aria-label="挑选心愿">${options}</select>
    <progress value="${s.current}" max="${s.price}" aria-label="余额与目标差距"></progress>
    <div class="jn-plansum"><b>${money(s.current)}</b><span>/ ${money(s.price)}</span></div>
    <p>只按当前余额计算，随时可以更换。</p>
    <div class="jn-row"><button class="jn-btn jn-go" type="button" data-save>${s.selected ? '取消心愿' : '记下心愿'}</button>
      <button class="jn-btn" type="button" data-inspect>去${kind[s.type]}看看${glyph('step')}</button></div>
  </div>`;
}

function bountyRow(b, ctx) {
  const info = earningRoute(b.category, ctx, b.navTarget);
  const ready = info && !info.locked;
  return `<article class="jn-reward">
    <div class="jn-index">${b.claimed ? glyph('tick') : b.progress + '/' + b.target}</div>
    <div><h3>${b.title}<b>+${money(b.rewardCoins)}</b></h3>
     <p>${b.desc}</p>
     ${b.claimed ? '' : `<div class="jn-target">${ready ? info.name : '本项暂不可用'}</div>`}</div>
    <button type="button" class="jn-btn" data-bounty="${b.id}" ${b.claimed || !ready ? 'disabled' : ''}>
      ${b.claimed ? '已到账' : !ready ? '维护中' : info.vehicle ? '车库' : '导航'}</button>
  </article>`;
}

export function mountGoals(root, ctx, hub, { fromDesk = false } = {}) {
  const { progressStore: store, day1Director, hud, sound } = ctx;
  const daily = store.getDailyBounties();
  let plan = savings(store);
  root.innerHTML = `<section class="jn-goals">
    <div>
      <div data-wish>${wish(plan)}</div>
      <div class="jn-work">
        <h3>不花柳币也能起步</h3>
        <p>先去免费钓位，或骑车挑战沿江测速门。达到一星才有测速奖励。</p>
        <div class="jn-row">${['fishing', 'speed_trap'].map((key) => `<button type="button" class="jn-btn" data-work="${key}">${glyph('compass')}${EARNING_SITES[key].name}</button>`).join('')}</div>
        <h3>想试试做生意？</h3>
        <p>到车库看夜宵车或花铺。开到允许摆摊的街边，停稳下车后在车旁开摊，按提示上餐、补货。</p>
        <button type="button" class="jn-link" data-work="stall">去车库看摆摊车 ${glyph('step')}</button>
      </div>
    </div>
    <div class="jn-jobs">
      <div class="jn-line"><h2>今天的悬赏</h2>${fromDesk
        ? '<button type="button" class="jn-btn" data-ranking>全城排行</button>'
        : `<span>完成 <b>${daily.completedCount}</b> / ${daily.totalCount}</span>`}</div>
      <p>${fromDesk ? `已完成 ${daily.completedCount} / ${daily.totalCount}。` : ''}达成后自动到账。每天北京时间零点刷新。</p>
      ${daily.items.map((b) => bountyRow(b, ctx)).join('')}
      <button type="button" class="jn-link" data-first>查看我的新手进度 ${glyph('step')}</button>
    </div>
  </section>`;
  if (fromDesk) root.querySelector('.jn-jobs').classList.add('jn-from-desk');
  const target = root.querySelector('[data-wish]');
  function change(e) {
    if (!e.target.matches('[data-select]')) return;
    plan = savings(store, e.target.value);
    target.innerHTML = wish(plan);
    root.querySelector('[data-select]').focus({ preventScroll: true });
  }
  function inspect() {
    const id = plan.key;
    switch (plan.type) {
      case 'vehicle':
        hub.close();
        ctx.garage(id);
        break;
      case 'house':
        hub.setTab('estate', { propertyId: id });
        break;
      case 'furniture':
        hub.setTab('estate', { initialSubTab: 'decor', furnitureId: id });
        break;
      case 'pet':
        hub.setTab('pets', { petId: id });
        break;
      case 'boat':
        hub.setTab('boats', { craftId: id });
        break;
    }
  }
  function click(e) {
    const btn = e.target.closest('button');
    if (!btn || btn.disabled) return;
    const d = btn.dataset;
    sound?.playUiClick?.();
    if ('ranking' in d) return ctx.openRanking();
    if ('save' in d) {
      const key = plan.selected ? '' : plan.key;
      if (store.setSavingsPlan(key)) {
        plan = savings(store, plan.key);
        target.innerHTML = wish(plan);
        hud.toast(key ? '已记下心愿 · ' + plan.name : '心愿已取消');
      }
    } else if ('inspect' in d) inspect();
    else if ('first' in d) {
      hub.close();
      day1Director.reopenCard();
    } else {
      const b = d.bounty && daily.items.find((a) => a.id === d.bounty);
      const action = earningRoute(d.work || b?.category, ctx, b?.navTarget);
      if (!action || action.locked) return hud.toast('这项活动暂时无法参加');
      hub.close();
      if (action.vehicle) ctx.garage(action.vehicle);
      else {
        day1Director.clearNavigationBeacon();
        hud.setWaypoint(action.target);
        hud.toast('已标记 · ' + action.name, 3400);
      }
    }
  }
  root.addEventListener('change', change);
  root.addEventListener('click', click);
  return () => {
    root.removeEventListener('change', change);
    root.removeEventListener('click', click);
  };
}

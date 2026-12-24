// 每日小礼物：每天第一次打开时抽一次，结果只从「当前季节 + 已解锁」的池子里选。
// 概率固定为 70% 空 / 30% 植物；植物部分只分给真正有候选的类型，所以：
// 花草、树木都有 → 20% 花草 / 10% 树木；只有花草 → 30% 花草；只有树木 → 30% 树木。
// 一个可领的非特殊植物都没有时直接不可领取；特殊类与挑战限定蛋糕树永远不进入礼物池。
// 抽到植物只增加图鉴株数并进入仓库，不自动写 decor，摆不摆由用户自己决定。
import { el, trapTab } from './dom.js';
import { icon } from './icons.js';
import { dateKey } from './time.js';
import { PLANTS, plantById, seasonOf, SEASONS, isSpecialSeason, GARDEN_KINDS } from '../data/plants.js';
import { corpusPick } from '../data/corpus.js';

export const GIFT_RATES = Object.freeze({ none: 0.70, flower: 0.20, tree: 0.10, special: 0 });
const TYPE_NAME = { flower: '花草', tree: '树木' };

let waitingVisible = false;
let busyRetryTimer = null;
let busyRetryTries = 0;

function clearBusyRetry() {
  if (busyRetryTimer) {
    clearTimeout(busyRetryTimer);
    busyRetryTimer = null;
  }
  busyRetryTries = 0;
}

function seasonName(id) {
  const row = SEASONS.find(s => s.id === id);
  return row ? row.name : '';
}

function unlockedSet(collection) {
  const out = new Set();
  for (const item of Array.isArray(collection) ? collection : []) {
    if (!item || typeof item !== 'object') continue;
    if (Number(item.count) > 0 && typeof item.speciesId === 'string') out.add(item.speciesId);
  }
  return out;
}

/** 当前季节里已经解锁的候选，按类型分开；特殊季节永远不进礼物池 */
export function giftPools(collection, season = seasonOf()) {
  const unlocked = unlockedSet(collection);
  const base = PLANTS.filter(p => p.season === season && !isSpecialSeason(p.season) && !p.challengeOnly && unlocked.has(p.id));
  return {
    flower: base.filter(p => p.type === 'flower'),
    tree: base.filter(p => p.type === 'tree'),
  };
}

/**
 * 礼物领取状态：按钮、自动弹窗和 QA 共用同一套判断。
 * no-unlocked = 一个非特殊植物都没有；no-season = 有植物，但当季没有已解锁候选。
 */
export function giftClaimState({ collection = [], season = seasonOf(), lastDate = '', today = dateKey() } = {}) {
  const pools = giftPools(collection, season);
  const eligible = pools.flower.length + pools.tree.length;
  const unlockedNonSpecial = (Array.isArray(collection) ? collection : []).filter((item) => {
    if (!item || Number(item.count) <= 0 || typeof item.speciesId !== 'string') return false;
    const plant = plantById(item.speciesId);
    return !!(plant && !isSpecialSeason(plant.season));
  }).length;
  const claimed = String(lastDate || '') === today;
  let reason = 'ready';
  if (claimed) reason = 'claimed';
  else if (eligible <= 0) reason = unlockedNonSpecial <= 0 ? 'no-unlocked' : 'no-season';
  return {
    today,
    season,
    claimed,
    eligible,
    unlockedNonSpecial,
    pools,
    only: pools.flower.length && !pools.tree.length ? 'flower'
      : pools.tree.length && !pools.flower.length ? 'tree'
        : pools.flower.length && pools.tree.length ? 'both' : '',
    canClaim: !claimed && eligible > 0,
    reason,
  };
}

/**
 * 纯抽取函数，方便自测注入固定随机数。
 * 返回值 kind: none / flower / tree / empty（empty 表示没有任何可领取候选）。
 * 只有一种类型有池时，另一种类型的份额并给它，绝不让礼物跨到未解锁类型。
 */
export function drawDailyGift({ collection = [], season = seasonOf(), rand = Math.random } = {}) {
  const roll = Math.min(0.999999, Math.max(0, Number(rand()) || 0));
  const pools = giftPools(collection, season);
  const flowerCount = pools.flower.length;
  const treeCount = pools.tree.length;
  if (!flowerCount && !treeCount) {
    return { kind: 'empty', wanted: 'none', roll, plant: null, poolSize: 0, reason: 'no-plants' };
  }
  let wanted;
  if (flowerCount && treeCount) {
    wanted = roll < GIFT_RATES.none ? 'none'
      : roll < GIFT_RATES.none + GIFT_RATES.flower ? 'flower'
        : 'tree';
  } else if (flowerCount) {
    // 只解锁了花草：70% 空，剩下 30% 全部给花草；不会再先抽到树木再判空。
    wanted = roll < GIFT_RATES.none ? 'none' : 'flower';
  } else {
    // 只解锁了树木：同理，剩下 30% 全部给树木。
    wanted = roll < GIFT_RATES.none ? 'none' : 'tree';
  }
  if (wanted === 'none') return { kind: 'none', wanted, roll, plant: null, poolSize: 0 };
  const pool = pools[wanted] || [];
  const pick = Math.min(pool.length - 1, Math.floor(Math.min(0.999999, Math.max(0, Number(rand()) || 0)) * pool.length));
  return { kind: wanted, wanted, roll, plant: pool[pick], poolSize: pool.length, pick };
}

function closeDialog(host, onKey) {
  host.hidden = true;
  host.innerHTML = '';
  document.removeEventListener('keydown', onKey);
}

function showGiftDialog(result, {
  season, countAfter, today, registry, store, kicker = '每日小礼物', onClose = null,
}) {
  const host = document.getElementById('dialog-host');
  if (!host) return false;
  host.innerHTML = '';

  const plant = result.plant;
  const kind = result.kind;
  const seed = today + ':' + kind + ':' + (plant ? plant.id : '');
  const line = corpusPick('gift.' + kind, seed) || '';
  const title = kind === 'none' ? '今天的礼物盒是空的'
    : kind === 'empty' ? '礼物盒先空着'
      : '收到一株「' + plant.name + '」';

  const closeBtn = el('button', { class: 'gift-close', title: '关闭', 'aria-label': '关闭', html: icon('close') });
  const primary = el('button', { class: 'btn btn-primary btn-sm', text: kind === 'none' || kind === 'empty' ? '知道啦' : '收下' });
  const goBtn = plant ? el('button', {
    class: 'btn btn-ghost btn-sm',
    text: '去' + (TYPE_NAME[kind] || '') + '园看看',
  }) : null;

  let closed = false;
  let onKey = () => {};
  const close = () => {
    if (closed) return;
    closed = true;
    closeDialog(host, onKey);
    if (typeof onClose === 'function') setTimeout(() => { try { onClose(); } catch (e) { /* 忽略 */ } }, 0);
  };
  onKey = (e) => {
    if (trapTab(e, host)) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
  };
  closeBtn.addEventListener('click', close);
  primary.addEventListener('click', close);
  if (goBtn) {
    goBtn.addEventListener('click', () => {
      close();
      try {
        store.commit('ui:gift-garden', (d) => {
          if (!d.settings.ui) d.settings.ui = {};
          const wanted = kind === 'tree' ? 'tree' : 'flower';
          const cur = d.settings.ui.gardenTab;
          // 四座园之后，同类型有好几座：用户正看着同类型的园就别把他切走，
          // 只有当前园类型对不上时，才跳到该类型的第一座园。
          const sameKind = cur && GARDEN_KINDS[cur] && GARDEN_KINDS[cur].type === wanted;
          if (!sameKind) d.settings.ui.gardenTab = wanted;
        });
        registry.activate('forest');
      } catch (e) { /* 页面跳转失败不影响礼物已经到账 */ }
    });
  }

  const art = plant ? el('div', { class: 'gift-art' }, [
    el('img', { src: plant.art, alt: plant.name, draggable: 'false' }),
  ]) : el('div', { class: 'gift-box-ico', html: icon(kind === 'none' || kind === 'empty' ? 'gift' : 'leaf') });

  const chips = [];
  if (plant) {
    chips.push(el('span', { class: 'tag', text: '当季 · ' + seasonName(season) + ' · ' + (TYPE_NAME[kind] || '') }));
    chips.push(el('span', { class: 'tag tag-muted', text: '图鉴 +1 株' }));
  } else if (kind === 'empty') {
    chips.push(el('span', { class: 'tag tag-muted', text: '当季 · ' + seasonName(season) + ' · 暂无已解锁候选' }));
  }

  const note = plant
    ? '已经放进植物仓库。想摆进花园时，去' + (TYPE_NAME[kind] || '') + '园把它拖到六边形格子里就好。'
    : kind === 'none'
      ? '明天打开时会再抽一次，不用特意做点什么。'
      : '先去种一棵当季植物，解锁之后礼物池才会长出来。';

  const dlg = el('div', { class: 'dialog daily-gift-dialog is-' + kind }, [
    closeBtn,
    el('div', { class: 'gift-head' }, [
      el('span', { class: 'gift-head-ico', html: icon('gift') }),
      el('div', { class: 'gift-head-text' }, [
        el('span', { class: 'gift-kicker', text: kicker }),
        el('h3', { text: title }),
      ]),
    ]),
    art,
    el('p', { class: 'gift-line', text: line }),
    plant ? el('p', { class: 'gift-desc', text: plant.desc }) : null,
    chips.length ? el('div', { class: 'gift-chips' }, chips) : null,
    el('p', { class: 'gift-note', text: note }),
    el('div', { class: 'dialog-actions gift-actions' }, [goBtn, primary].filter(Boolean)),
  ]);

  host.append(dlg);
  host.hidden = false;
  document.addEventListener('keydown', onKey);
  setTimeout(() => primary.focus(), 30);
  return true;
}

/**
 * 每天第一次打开时调用。qa / force 用于自动化；force 时不看日期，但仍然会写入当天记录。
 * 窗口隐藏（开机最小化）时先挂起，等窗口可见再弹，避免用户根本没看到却算今天已领。
 */
export function maybeShowDailyGift({ store, registry, qa = false, force = false, rand = Math.random } = {}) {
  if (!store) return { shown: false, reason: 'no-store' };
  if (!force && qa) return { shown: false, reason: 'qa' };
  if (!force && document.visibilityState === 'hidden') {
    clearBusyRetry();
    if (!waitingVisible) {
      waitingVisible = true;
      const onVisible = () => {
        if (document.visibilityState === 'hidden') return;
        document.removeEventListener('visibilitychange', onVisible);
        waitingVisible = false;
        maybeShowDailyGift({ store, registry, qa, force: false, rand });
      };
      document.addEventListener('visibilitychange', onVisible);
    }
    return { shown: false, reason: 'hidden' };
  }

  const today = dateKey();
  const data = store.get();
  const garden = data.garden || {};
  const gift = garden.gift || {};
  if (!force && gift.lastDate === today) return { shown: false, reason: 'already', today };

  const season = seasonOf();
  const state = giftClaimState({ collection: garden.collection || [], season, lastDate: gift.lastDate, today });
  // 一个可领的非特殊植物都没有时，连弹窗都不弹，也不消耗今天的机会。
  if (!force && !state.canClaim) {
    return { shown: false, reason: state.reason, today, state };
  }

  const host = document.getElementById('dialog-host');
  if (!host) return { shown: false, reason: 'no-host' };
  if (!force && !host.hidden && host.childElementCount) {
    // 首次引导、挑战弹窗等会占用同一个 dialog-host。这里不能直接跳过今天，
    // 否则“窗口隐藏时先挂起”的路径一恢复就会把当天礼物永久吞掉；最多重试 20 次。
    if (!busyRetryTimer && busyRetryTries < 20) {
      busyRetryTries += 1;
      busyRetryTimer = setTimeout(() => {
        busyRetryTimer = null;
        // 若这 1 秒内窗口又被隐藏，交给下一个调用的 visibilitychange 挂起逻辑处理。
        maybeShowDailyGift({ store, registry, qa: false, rand });
      }, 1000);
    }
    return { shown: false, reason: 'dialog-busy' };
  }
  clearBusyRetry();

  const result = drawDailyGift({ collection: garden.collection || [], season, rand });
  const at = Date.now();
  let countAfter = 0;
  let ok = false;
  try {
    ok = store.commit('garden:daily-gift', (d) => {
      if (!d.garden) d.garden = {};
      if (!d.garden.gift) d.garden.gift = {};
      d.garden.gift.lastDate = today;
      d.garden.gift.lastKind = result.kind;
      d.garden.gift.lastSpeciesId = result.plant ? result.plant.id : '';
      d.garden.gift.lastAt = at;
      if (!result.plant) return;
      const hit = (d.garden.collection || []).find(x => x && x.speciesId === result.plant.id);
      if (!hit) return;
      hit.count = Math.min(9999, Math.max(1, Math.round(Number(hit.count) || 0)) + 1);
      hit.lastAt = at;
      countAfter = hit.count;
    });
  } catch (e) {
    return { shown: false, reason: 'commit-error' };
  }
  if (!ok) return { shown: false, reason: 'commit-failed' };

  const shown = showGiftDialog(result, { season, countAfter, today, registry, store });
  if (!shown) return { shown: false, reason: 'render-failed' };
  return {
    shown: true,
    today,
    kind: result.kind,
    wanted: result.wanted,
    season,
    plantId: result.plant ? result.plant.id : '',
    plantName: result.plant ? result.plant.name : '',
    countAfter,
    state,
  };
}

/**
 * 挑战奖励的额外礼物份：不占每日礼物次数，也不写 lastDate。
 * 每调用一次就是“打开一份”；礼物池没有当季已解锁植物时返回 no-pool，调用方不要消耗这份奖励。
 */
export function showChallengeGift({
  store, registry, rand = Math.random, seed = '', kicker = '挑战礼物', onClose = null, onCommit = null,
} = {}) {
  if (!store) return { shown: false, reason: 'no-store' };
  const host = document.getElementById('dialog-host');
  if (!host) return { shown: false, reason: 'no-host' };
  if (!host.hidden && host.childElementCount) return { shown: false, reason: 'dialog-busy' };

  const data = store.get();
  const collection = (data.garden && data.garden.collection) || [];
  const season = seasonOf();
  const pools = giftPools(collection, season);
  if (!pools.flower.length && !pools.tree.length) return { shown: false, reason: 'no-pool', season };

  const result = drawDailyGift({ collection, season, rand });
  const at = Date.now();
  let countAfter = 0;
  let ok = false;
  try {
    ok = store.commit('garden:challenge-gift', (d) => {
      if (!d.garden) d.garden = {};
      // 段位 VIII 加赠要在同一笔提交里记账，避免礼物已弹出但份数没扣掉。
      // 空礼物盒也要记账：打开即消耗一份，不能因为没抽到植物就白送一次。
      if (typeof onCommit === 'function') onCommit(d);
      if (!result.plant) return;
      let hit = (d.garden.collection || []).find(x => x && x.speciesId === result.plant.id);
      if (!hit) {
        hit = { speciesId: result.plant.id, firstAt: at, lastAt: at, totalMin: 0, count: 0 };
        d.garden.collection.push(hit);
      }
      hit.count = Math.min(9999, Math.max(1, Math.round(Number(hit.count) || 0)) + 1);
      hit.lastAt = at;
      countAfter = hit.count;
    });
  } catch (e) {
    return { shown: false, reason: 'commit-error' };
  }
  if (!ok) return { shown: false, reason: 'commit-failed' };

  const shown = showGiftDialog(result, {
    season,
    countAfter,
    today: (seed || dateKey()) + ':challenge',
    registry,
    store,
    kicker,
    onClose,
  });
  if (!shown) return { shown: false, reason: 'render-failed' };
  return {
    shown: true,
    kind: result.kind,
    plant: result.plant || null,
    plantId: result.plant ? result.plant.id : '',
    countAfter,
    season,
  };
}

/** 自测用：不经过日期与弹窗，只检查当前池子 */
export function giftDebug(collection, season = seasonOf()) {  const pools = giftPools(collection, season);
  return {
    season,
    flower: pools.flower.map(p => p.id),
    tree: pools.tree.map(p => p.id),
    total: pools.flower.length + pools.tree.length,
    plantNames: pools.flower.concat(pools.tree).map(p => plantById(p.id) ? plantById(p.id).name : p.id),
  };
}

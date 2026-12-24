// 挑战中心：统一展示 14 类挑战、段位进度、待领取奖励。
// 这里只做 UI 和交互，进度判断 / 领取 / 种植全部走 core/challenge-core.js。
import { el, trapTab } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { humanDuration, fmtDay } from '../../core/time.js';
import { PLANTS, plantById } from '../../data/plants.js';
import { CHALLENGE_BY_ID, CHALLENGE_CONTENT } from '../../data/challenges.js';
import { challengeCenterOverview, claimTier, claimRankBonus, beginRewardPlant, startWeeklySequence, RANK_BONUS_MINUTES } from '../../core/challenge-core.js';
import { giftPools, showChallengeGift } from '../../core/daily-gift.js';
import { FAIRY_RATES, FAIRY_THRESHOLD, drawFairyEvent, fairyEventState, showFairyResult } from '../../core/fairy-event.js';

function closeHost(host, onKey) {
  host.hidden = true;
  host.innerHTML = '';
  document.removeEventListener('keydown', onKey);
}

// 弹窗挂在全局 dialog-host，页面切走时森林 root 会被移除，这里需要能主动收掉。
let activeDialogClose = null;

export function closeChallengeDialogs() {
  const close = activeDialogClose;
  activeDialogClose = null;
  if (close) close();
}

/** 段位门槛按小时说：整点写 45 小时，半小时门槛写 337.5 小时，其余仍走人话格式 */
function hoursText(minutes) {
  const m = Math.max(0, Math.round(minutes || 0));
  if (m === 0) return '0 小时';
  if (m % 60 === 0) return (m / 60) + ' 小时';
  if (m % 30 === 0) return (m / 60).toFixed(1) + ' 小时';
  return humanDuration(m);
}

function fmtThreshold(t) {
  if (!t) return '';
  if (t.unit === 'minutes') return t.display === 'hours' ? hoursText(t.threshold) : humanDuration(t.threshold);
  if (t.unit === 'weeks') return t.threshold + ' 周';
  if (t.unit === 'species') return t.threshold + ' 种';
  if (t.unit === 'days') return t.threshold + ' 天';
  if (t.unit === 'sessions') return t.threshold + ' 次';
  return String(t.threshold);
}

function rewardText(t) {
  if (!t || !t.reward) return '无奖励';
  const bonus = Math.max(0, Math.round(Number(t.reward.bonusGift) || 0));
  const bonusText = bonus ? ' + 每日礼物 ×' + bonus : '';
  if (t.reward.type === 'gift') return '每日礼物 ×' + (Number(t.reward.count || 0) + bonus);
  const plant = plantById(t.reward.speciesId);
  return (plant ? plant.name + ' 种子包' : '奖励种子包') + bonusText;
}

function rewardArt(t) {
  if (!t || !t.reward || t.reward.type !== 'plant') return '';
  const plant = plantById(t.reward.speciesId);
  return plant ? plant.art : '';
}

// 每张挑战卡一条自己的色带；不依赖外部插画，直接用植物贴图 + 渐变光晕做主视觉。
const CARD_TONES = {
  rank: ['#f3d08a', '#b3823d', '#fff4d9'],
  'seven-petals': ['#f7a9bd', '#b77ad6', '#ffeef4'],
  catalog: ['#9ed8ad', '#4f8f6d', '#ecf8ef'],
  'four-oaks': ['#c3a2d8', '#6b4d86', '#f5eff9'],
  'night-owl': ['#8fb9eb', '#3d5d92', '#eaf2fb'],
  money: ['#f2cc6c', '#b9852f', '#fff5d8'],
  cumulative: ['#e7b88f', '#a47453', '#f9eee5'],
  'early-bird': ['#ffd09b', '#dc8d5b', '#fff1df'],
  halloween: ['#d7a4e9', '#6f4b8f', '#f4eaf8'],
  'earth-day': ['#89d8b8', '#3c8c78', '#e8f8f1'],
  'mid-autumn': ['#eccb88', '#8a6238', '#fff6e5'],
  christmas: ['#e6a8a5', '#356b55', '#fbecea'],
  'monthly-lucky': ['#efc66f', '#a97634', '#fff4db'],
  streak: ['#f4ab91', '#b45d55', '#fdece7'],
};
const CARD_ICONS = {
  rank: 'trophy', 'seven-petals': 'flower', catalog: 'book', 'four-oaks': 'leaf', 'night-owl': 'moon',
  money: 'coin', cumulative: 'target', 'early-bird': 'sun', halloween: 'pumpkin',
  'earth-day': 'globe', 'mid-autumn': 'moon', christmas: 'gift',
  'monthly-lucky': 'spark', streak: 'flame',
};

function toneVars(id) {
  const tone = CARD_TONES[id] || ['#cbb9a1', '#8a7a67', '#f6f1ea'];
  return '--tone:' + tone[0] + ';--tone-deep:' + tone[1] + ';--tone-soft:' + tone[2];
}

function cardIcon(id) {
  return icon(CARD_ICONS[id] || 'target');
}

// 年度顺序：常驻挑战排在最前，带日期的活动按 1–12 月、再按日排。
// rank 不在卡片排序里，只有非段位挑战会用到。
const CHALLENGE_YEAR_SLOT = new Map(Array.from(CHALLENGE_BY_ID.entries()).map(([id, def], index) => {
  const w = def.window;
  let slot = -1;
  if (w && Array.isArray(w.start)) slot = w.start[0] * 100 + w.start[1];
  else if (w && Array.isArray(w.months)) slot = w.months[0] * 100 + 1;
  return [id, { slot, index }];
}));

function sortByAnnualOrder(items) {
  return items.slice().sort((a, b) => {
    const aa = CHALLENGE_YEAR_SLOT.get(a.id) || { slot: -1, index: 999 };
    const bb = CHALLENGE_YEAR_SLOT.get(b.id) || { slot: -1, index: 999 };
    if (aa.slot !== bb.slot) return aa.slot - bb.slot;
    if (aa.index !== bb.index) return aa.index - bb.index;
    return String(a.name || '').localeCompare(String(b.name || ''), 'zh-Hans-CN');
  });
}

function plantTiers(item) {
  return (item.tiers || []).filter((t) => t.reward && t.reward.type === 'plant' && t.reward.speciesId);
}

function featuredTier(item) {
  const list = plantTiers(item);
  if (!list.length) return null;
  return list.find((t) => !t.claimed && !t.expired) || list[list.length - 1];
}

function featuredLabel(item, t) {
  if (!t) return '';
  const plant = plantById(t.reward.speciesId);
  const name = plant ? plant.name : '奖励植物';
  if (t.claimed) return '已收 · ' + name;
  if (t.expired) return '已过期 · ' + name;
  return '目标 · ' + name;
}

function valueText(item) {
  const value = Math.max(0, Math.round(Number(item.value) || 0));
  if (item.id === 'catalog') return value + ' / ' + PLANTS.length + ' 种';
  if (item.metric && item.metric.kind === 'catalog-subset') {
    const total = (item.metric.speciesIds || []).length || 4;
    return value + ' / ' + total + ' 种';
  }
  if (item.id === 'seven-petals') return value + ' / 7 周';
  if (item.metric && item.metric.kind === 'focus-days') return value + ' 天';
  if (item.metric && item.metric.kind === 'best-streak') return value + ' 天';
  if (item.metric && item.metric.kind === 'weekly-sequence') return value + ' / 7 周';
  if (item.metric && (item.metric.kind === 'window-minutes' || item.metric.kind === 'rank-minutes')) {
    return humanDuration(value);
  }
  if (item.metric && item.metric.kind === 'window-sessions') return value + ' 次';
  return value + (item.metric && item.metric.unit ? ' ' + item.metric.unit : '');
}

function nextTarget(item) {
  if (!item.nextTier) return null;
  return fmtThreshold(item.nextTier);
}

function periodText(item) {
  if (item.id === 'seven-petals') return '自然周 · 7 周';
  if (item.id === 'streak') return '连续自然日';
  if (item.id === 'four-oaks') return '不限时';
  if (item.period === 'year') {
    const win = item.window || {};
    if (Array.isArray(win.months) && win.months.length) return win.months.join('–') + ' 月';
    if (Number.isFinite(win.start) && Number.isFinite(win.end)) {
      return fmtDay(win.start) + ' – ' + fmtDay(win.end);
    }
    return '本年度';
  }
  return '一次性';
}

/** 带日期活动的窗口状态：upcoming 未开始 / ended 本期已结束 / '' 进行中 */
function windowPhase(item, now = Date.now()) {
  if (!item || item.period !== 'year' || !item.window) return '';
  if (now < Number(item.window.start)) return 'upcoming';
  if (now > Number(item.window.end)) return 'ended';
  return '';
}




function tierStateText(t) {
  if (!t) return '';
  if (t.claimed) return '已领取';
  if (t.expired) return '已过期';
  if (!t.reward) return '起点';
  if (!t.achieved) return '未达成';
  return '可领取';
}

function deadlineText(t) {
  if (!t || !t.claimDeadline) return '';
  const left = Number(t.claimDeadline) - Date.now();
  if (left <= 0) return '已过期';
  return '还剩 ' + Math.max(1, Math.ceil(left / 86400000)) + ' 天';
}

function listPending(ctx) {
  const c = (ctx.data.garden && ctx.data.garden.challenges) || {};
  const pending = Array.isArray(c.pending) ? c.pending : [];
  return pending.map((item) => {
    if (item.kind === 'plant') return { ...item, plant: plantById(item.speciesId) };
    return item;
  }).filter((item) => item.kind === 'gift' || item.plant);
}

function saveClaim(ctx, challengeId, tierId) {
  let res = null;
  ctx.save('challenge:claim', (d) => {
    res = claimTier(d, challengeId, tierId, Date.now());
  });
  return res;
}

function saveBeginPlant(ctx, itemId) {
  let res = null;
  ctx.save('challenge:begin-plant', (d) => {
    res = beginRewardPlant(d, itemId, Date.now());
  });
  return res;
}

function saveSevenStart(ctx, challengeId) {
  let res = null;
  ctx.save('challenge:seven-start', (d) => {
    res = startWeeklySequence(d, challengeId, Date.now());
  });
  return res;
}

function saveFairyDraw(ctx) {
  let res = null;
  ctx.save('garden:fairy-draw', (d) => {
    res = drawFairyEvent(d, { now: Date.now() });
  });
  return res;
}

function fairySection(ctx, close, opts) {
  const state = fairyEventState(ctx.data, Date.now());
  const pct = Math.min(1, Math.max(0, state.minutes / FAIRY_THRESHOLD));
  const phaseText = state.phase === 'upcoming' ? '未开放'
    : state.phase === 'ended' ? '本期已结束' : '进行中';
  const todayHead = state.phase === 'upcoming'
    ? '5 月 1 日开放，先看看这一周的花'
    : state.phase === 'ended'
      ? '本期已结束，明年 5 月 1 日再来'
      : '今天 ' + state.day.label + ' · ' + state.day.flower;
  const btnText = state.drawn ? '今日已抽'
    : state.phase !== 'active' ? phaseText
      : state.qualified ? '金色抽奖'
        : '还差 ' + state.need + ' 分钟';
  const btn = el('button', {
    class: 'fairy-draw-btn',
    type: 'button',
    'data-fairy-draw': '1',
    disabled: !state.canDraw,
    text: btnText,
    title: state.canDraw
      ? '抽一次：空 70% / 当季花草 18% / 当季树木 9% / 当日仙子 3%'
      : state.drawn ? '今天已经抽过了；同一天只能抽一次，下周这个花还会再开放'
        : state.phase !== 'active' ? '活动不在开放时间内'
          : '今天还差 ' + state.need + ' 分钟专注',
  });

  const tiles = state.week.map((row) => {
    let status = row.count ? '已抽 ' + row.count + ' 次' : '还没抽到';
    if (row.today) {
      if (state.phase !== 'active') status = phaseText;
      else if (row.drawnToday) status = '今日已抽';
      else if (state.qualified) status = '今日可抽';
      else status = '还差 ' + state.need + ' 分钟';
    }
    return el('div', {
      class: 'fairy-day' + (row.today ? ' is-today' : '') + (row.owned ? ' is-owned' : '')
        + (row.today && row.drawnToday ? ' is-drawn' : '') + (row.today && state.qualified && !row.drawnToday ? ' is-ready' : ''),
      'data-weekday': String(row.weekday),
      title: row.plantName + (row.owned ? ' · 已解锁' : ''),
    }, [
      row.art ? el('img', { src: row.art, alt: row.plantName, loading: 'lazy', draggable: 'false' }) : el('span', { class: 'fairy-day-ico', html: icon('flower') }),
      el('span', { class: 'fairy-day-label', text: row.label }),
      el('strong', { class: 'fairy-day-flower', text: row.flower }),
      el('span', { class: 'fairy-day-state', text: status }),
    ]);
  });

  return el('section', {
    class: 'challenge-fairy-card is-' + state.phase,
    'data-fairy-state': state.phase,
    'data-fairy-can': state.canDraw ? '1' : '0',
    'data-fairy-minutes': String(state.minutes),
    'data-fairy-drawn': state.drawn ? '1' : '0',
  }, [
    el('div', { class: 'challenge-fairy-hero' }, [
      el('div', { class: 'challenge-fairy-copy' }, [
        el('div', { class: 'challenge-fairy-kicker-row' }, [
          el('span', { class: 'challenge-section-kicker', text: 'FAIRY WEEK' }),
          el('span', { class: 'fairy-phase-pill', text: phaseText }),
        ]),
        el('h3', {}, [
          el('span', { text: '仙子挑战' }),
          el('span', { class: 'fairy-dates', text: '5月1日 – 9月30日' }),
        ]),
        el('p', { class: 'challenge-fairy-desc', text: '每个星期对应一种花仙子。活动期内的每个对应星期都能来抽：当天专注满 2 小时可抽 1 次，同一天只能抽一次；下周这个花会再次开放。' }),
        el('div', { class: 'challenge-fairy-today' }, [
          el('span', { text: todayHead }),
          el('strong', { text: state.active ? state.minutes + ' / ' + FAIRY_THRESHOLD + ' 分钟' : '活动不累计' }),
        ]),
        el('div', { class: 'challenge-progress fairy-progress' }, [
          el('i', { style: 'width: ' + (pct * 100).toFixed(1) + '%' }),
        ]),
        el('p', { class: 'challenge-fairy-odds', text: '空 ' + Math.round(FAIRY_RATES.none * 100)
          + '% · 当季已拥有花草 ' + Math.round(FAIRY_RATES.flower * 100)
          + '% · 当季已拥有树木 ' + Math.round(FAIRY_RATES.tree * 100)
          + '% · 当日仙子 ' + Math.round(FAIRY_RATES.fairy * 100) + '%' }),
      ]),
      el('div', { class: 'challenge-fairy-act' }, [
        btn,
        el('span', { class: 'fairy-act-note', text: state.drawn
          ? '今天 ' + state.day.label + ' 的 ' + state.day.flower + ' 已经抽过，下周同一天再来'
          : state.phase !== 'active' ? phaseText
            : state.qualified ? '今天 ' + state.day.label + ' 的 ' + state.day.flower + ' 在等你'
              : '专注满 2 小时，按钮就会亮起' }),
      ]),
    ]),
    el('div', { class: 'fairy-week' }, tiles),
    el('div', { class: 'challenge-fairy-foot' }, [
      el('span', { text: '本期累计已抽 ' + state.totalDraws + ' 次 · 已解锁仙子 ' + state.ownedCount + ' / 7' }),
      el('span', { text: '每周对应花都会重新开放；同一天只能抽一次' }),
    ]),
  ]);
}

function claimFeedback(ctx, challengeId, tierId, close, opts) {
  const res = saveClaim(ctx, challengeId, tierId);
  if (!res) {
    ctx.toast('领取失败，稍后再试一次', 2400);
    return;
  }
  if (!res.ok) {
    const messages = {
      already: '这个档位已经领过了',
      expired: '这个档位已经过期了',
      'not-achieved': '还没达到这个档位',
      'no-reward': '这个档位没有奖励',
      'queue-full': '待领取奖励已满，先处理一下旧奖励',
      'unknown-tier': '档位不存在',
      'unknown-challenge': '挑战不存在',
    };
    ctx.toast(messages[res.reason] || '暂时不能领取', 2600);
    return;
  }
  const isSeedPack = !!(res.tier && res.tier.reward && res.tier.reward.type === 'plant');
  const hasBonusGift = !!(res.tier && res.tier.reward && Number(res.tier.reward.bonusGift) > 0);
  ctx.toast(isSeedPack
    ? '已领取「' + rewardText(res.tier) + '」，种子包已存好' + (hasBonusGift ? '，额外礼物已放进队列' : '；土地空了再种')
    : '已领取「' + rewardText(res.tier) + '」，礼物已放进待领取队列', 3400);
  close();
  if (opts && typeof opts.onRefresh === 'function') opts.onRefresh();
  setTimeout(() => openChallengeCenterDialog(ctx, opts || {}), 80);
}

function pendingSection(ctx, close, opts) {
  const items = listPending(ctx);
  if (!items.length) return null;
  const pools = giftPools((ctx.data.garden && ctx.data.garden.collection) || []);
  const giftReady = pools.flower.length + pools.tree.length > 0;
  const current = ctx.data.garden && ctx.data.garden.current;
  const plantBlocked = !!current;
  const plantWaitText = '等地空出来';
  const rows = items.map((item) => {
    if (item.kind === 'plant') {
      return el('div', { class: 'challenge-pending-row' }, [
        el('div', { class: 'challenge-pending-art' }, [
          el('span', { class: 'challenge-pending-halo' }),
          el('img', {
            src: (item.plant.stages && item.plant.stages[0]) || item.plant.art,
            alt: item.plant.name + ' 种子包',
            loading: 'lazy',
            decoding: 'async',
            draggable: 'false',
          }),
        ]),
        el('div', { class: 'challenge-pending-meta' }, [
          el('span', { class: 'challenge-pending-kicker', text: '种子包 · 种植机会' }),
          el('strong', { text: item.plant.name + ' 种子包' }),
          el('span', { text: '不是直接发一株植物；土地空出来后再种下，种下才开始生长。' }),
        ]),
        el('button', {
          class: 'btn btn-primary btn-sm challenge-pending-action',
          type: 'button',
          'data-reward-plant': item.id,
          disabled: plantBlocked,
          text: plantBlocked ? plantWaitText : '种下种子',
          title: plantBlocked
            ? '土地占用时不能覆盖当前植物；种子包会一直留着'
            : '把种子包种到土地，种下后开始生长',
        }),
      ]);
    }
    return el('div', { class: 'challenge-pending-row' }, [
      el('div', { class: 'challenge-pending-gift' }, [
        el('span', { class: 'challenge-pending-halo' }),
        el('span', { class: 'challenge-pending-gift-ico', html: icon('gift') }),
      ]),
      el('div', { class: 'challenge-pending-meta' }, [
        el('span', { class: 'challenge-pending-kicker', text: '礼物奖励 · 已入账' }),
        el('strong', { text: '挑战礼物 × ' + item.giftCount }),
        el('span', { text: giftReady ? '每打开一份抽一次当季礼物；一份一弹，关闭后自动下一份。' : '礼物池还没有当季已解锁植物。' }),
      ]),
      el('button', {
        class: 'btn btn-primary btn-sm challenge-pending-action',
        type: 'button',
        'data-reward-gift': item.id,
        disabled: !giftReady,
        text: giftReady ? '打开第 1/' + item.giftCount + ' 份' : '等待礼物池',
        title: giftReady ? '逐份打开，关闭后自动下一份' : '先去种一棵当季植物，礼物池才会长出来',
      }),
    ]);
  });

  return el('section', { class: 'challenge-pending-card' }, [
    el('div', { class: 'challenge-section-head' }, [
      el('div', {}, [
        el('span', { class: 'challenge-section-kicker', text: 'REWARDS WAITING' }),
        el('h3', { text: '种子包与待领奖励' }),
      ]),
      el('span', { class: 'challenge-section-note', text: '种子包先存着 · 土地空了再种 · 礼物逐份打开' }),
    ]),
    el('div', { class: 'challenge-pending-list' }, rows),
  ]);
}

function rankSection(ctx, item, close, opts) {
  const rankValue = Number(item.rankValue) || Number(item.value) || 0;
  const currentId = item.currentTier?.id || item.tiers.slice().reverse().find((t) => t.achieved)?.id || '0';
  const next = item.nextTier;
  const progress = next ? Math.min(1, rankValue / next.threshold) : 1;
  const season = item.season;
  const inheritance = item.rankInheritance;
  const inheritanceText = inheritance && inheritance.entryTier
    ? (inheritance.previousTier && inheritance.previousTier.id === '0'
      ? ' · 起始 0（上季未入段）'
      : ' · 起始 ' + inheritance.entryTier.id + '（上季 ' + (inheritance.previousTier?.id || '0')
        + ' 掉 5 段，最低 0）')
    : '';
  const bonus = item.rankBonus;
  const bonusReady = Boolean(bonus && bonus.remaining > 0);
  const bonusText = !bonus
    ? ''
    : bonus.earned > 0
      ? '已获 ' + bonus.earned + ' 份 · 已领 ' + bonus.claimed + ' 份 · 待领 ' + bonus.remaining + ' 份'
      : item.value >= bonus.threshold
        ? '已到段位 VIII，再专注 ' + hoursText(Math.max(0, bonus.nextAt - item.value)) + ' 获得第 1 份'
        : '本赛季实际专注 ' + humanDuration(item.value) + '，达到 ' + hoursText(bonus.threshold) + ' 后开启';
  const bonusNextText = bonus && bonus.earned > 0
    ? (bonus.remaining > 0
      ? '每再专注 ' + hoursText(bonus.minutesPerGift) + '获得 1 份，无上限'
      : '下一份还差 ' + hoursText(Math.max(0, bonus.nextAt - item.value)))
    : (bonus && bonus.earned === 0 && item.value < bonus.threshold && inheritance && inheritance.entryTier?.id !== '0'
      ? '继承段位不产生加赠；达到后每再专注 ' + hoursText(RANK_BONUS_MINUTES) + '获得 1 份，无上限'
      : '达到段位 VIII 后，每再专注 ' + hoursText(RANK_BONUS_MINUTES) + '获得 1 份，无上限');
  const steps = item.tiers.map((t) => el('div', {
    class: 'rank-step' + (t.achieved ? ' is-on' : '') + (t.id === currentId ? ' is-current' : '')
      + (t.inherited ? ' is-inherited' : ''),
    title: fmtThreshold(t) + ' · ' + rewardText(t) + (t.inherited ? ' · 继承段位' : ''),
  }, [
    el('span', { class: 'rank-step-dot' }),
    el('span', { class: 'rank-step-label', text: t.id }),
  ]));

  const plantList = plantTiers(item);
  const feature = plantList.find((t) => !t.claimed && !t.expired) || plantList[plantList.length - 1];
  const featureArt = rewardArt(feature);
  const featureCaption = feature
    ? (feature.claimed ? '本季已收 · ' + rewardText(feature)
      : feature.claimable ? '待领 · ' + rewardText(feature)
        : '下一株 · ' + rewardText(feature))
    : '赛季奖励';

  const rows = item.tiers.map((t) => {
    const state = tierStateText(t);
    const btnText = t.id === '0' ? '起点' : !t.reward ? '无奖励'
      : t.claimed ? '已领取' : t.expired ? '已过期' : t.achieved ? '领取' : '未达成';
    const btn = el('button', {
      class: 'btn ' + (t.claimable ? 'btn-primary' : 'btn-ghost') + ' btn-sm rank-claim',
      type: 'button',
      'data-rank-claim': t.id,
      disabled: !t.claimable,
      text: btnText,
      title: t.claimable ? '领取 ' + rewardText(t) : state + (deadlineText(t) ? ' · ' + deadlineText(t) : ''),
    });
    const art = rewardArt(t);
    const rewardNode = art
      ? el('img', { class: 'rank-row-img', src: art, alt: rewardText(t), loading: 'lazy', draggable: 'false' })
      : el('span', {
        class: 'rank-row-ico' + (t.reward && t.reward.type === 'gift' ? ' is-gift' : ''),
        html: icon(t.reward && t.reward.type === 'gift' ? 'gift' : t.id === '0' ? 'spark' : 'target'),
      });
    return el('div', {
      class: 'rank-row' + (t.id === currentId ? ' is-current' : '')
        + (t.claimable ? ' is-claimable' : '') + (t.claimed ? ' is-claimed' : '')
        + (t.inherited ? ' is-inherited' : ''),
    }, [
      el('div', { class: 'rank-badge', text: t.id }),
      el('div', { class: 'rank-row-art' }, [rewardNode]),
      el('div', { class: 'rank-meta' }, [
        el('strong', { text: t.name + (t.inherited ? ' · 继承段位' : '') }),
        el('span', { text: fmtThreshold(t) + ' · ' + rewardText(t)
          + (deadlineText(t) ? ' · ' + deadlineText(t) : '') }),
      ]),
      el('div', { class: 'rank-state' }, [btn]),
    ]);
  });

  return el('section', { class: 'challenge-rank-card', style: toneVars('rank') }, [
    el('div', { class: 'challenge-rank-hero' }, [
      el('div', { class: 'challenge-rank-copy' }, [
        el('span', { class: 'challenge-section-kicker', text: 'RANK SEASON' }),
        el('h3', { text: '段位赛' }),
        el('p', { class: 'challenge-rank-sub', text: season
          ? season.label + ' · ' + fmtDay(season.start) + ' – ' + fmtDay(season.end)
          : '当前没有进行中的赛季' }),
        el('p', { class: 'challenge-rank-desc', text: (CHALLENGE_CONTENT.rank && CHALLENGE_CONTENT.rank.summary) || '按本赛季累计专注分钟晋级。' }),
        el('div', { class: 'challenge-rank-value' }, [
          el('strong', { text: humanDuration(item.value) }),
          el('span', { text: '本赛季专注 · 当前段位 ' + currentId + inheritanceText }),
        ]),
        el('div', { class: 'rank-progress-wrap' }, [
          el('div', { class: 'challenge-progress rank-progress' }, [
            el('i', { style: 'width: ' + (progress * 100).toFixed(1) + '%' }),
          ]),
          el('p', { class: 'challenge-rank-foot', text: next
            ? '距离「段位 ' + next.id + ' · ' + next.name + '」还差 ' + hoursText(Math.max(0, next.threshold - rankValue))
            : '已经达到本赛季最高段位' }),
        ]),
      ]),
      el('div', { class: 'rank-feature' }, [
        el('span', { class: 'rank-feature-halo' }),
        featureArt
          ? el('img', { class: 'rank-feature-art', src: featureArt, alt: rewardText(feature), loading: 'eager', draggable: 'false' })
          : el('span', { class: 'rank-feature-ico', html: icon('trophy') }),
        el('span', { class: 'rank-feature-caption', text: featureCaption }),
      ]),
    ]),
    bonus ? el('div', { class: 'rank-bonus' + (bonusReady ? ' is-ready' : '') }, [
      el('div', { class: 'rank-bonus-copy' }, [
        el('span', { class: 'rank-bonus-kicker', text: 'VIII 加赠 · 每 9 小时 1 份每日礼物 · 无上限' }),
        el('strong', { text: bonusText }),
        el('span', { text: bonusNextText }),
      ]),
      bonusReady ? el('button', {
        class: 'btn btn-primary btn-sm rank-bonus-btn',
        type: 'button',
        'data-rank-bonus': item.periodKey,
        text: '领取一份',
        title: '打开 1 份段位 VIII 加赠的每日礼物；不占每日礼物次数',
      }) : null,
    ]) : null,
    el('div', { class: 'rank-steps' }, steps),
    el('div', { class: 'rank-list' }, rows),
  ]);
}

function challengeCard(ctx, item, close, opts) {
  const phase = windowPhase(item);
  const notStarted = phase === 'upcoming';
  const ended = phase === 'ended';
  const claimable = item.tiers.filter((t) => t.claimable).length;
  const done = item.tiers.every((t) => !t.reward || t.claimed);
  const expired = item.tiers.some((t) => t.expired);
  const feature = featuredTier(item);
  const art = rewardArt(feature);
  const claimedCount = item.tiers.filter((t) => t.claimed).length;
  const rewardCount = item.tiers.filter((t) => t.reward).length;
  const finalTier = plantTiers(item)[plantTiers(item).length - 1] || null;
  const finalName = finalTier && plantById(finalTier.reward.speciesId)
    ? plantById(finalTier.reward.speciesId).name : '';
  const pct = notStarted ? 0 : item.nextTier ? Math.min(1, item.value / item.nextTier.threshold) : 1;
  const stateClass = ended
    ? ' is-ended' + (claimable ? ' is-ready' : ' is-expired')
    : notStarted ? ' is-not-started' : claimable ? ' is-ready' : done ? ' is-done' : expired ? ' is-expired' : '';
  return el('article', {
    class: 'challenge-center-card' + stateClass,
    style: toneVars(item.id),
    'data-phase': notStarted ? 'upcoming' : ended ? 'ended' : 'active',
    'data-claimable': claimable ? '1' : '0',
  }, [
    el('div', { class: 'challenge-center-art' + (art ? '' : ' is-icon') }, [
      el('span', { class: 'challenge-center-art-halo' }),
      art
        ? el('img', { src: art, alt: item.name, loading: 'lazy', draggable: 'false' })
        : el('span', { class: 'challenge-center-art-ico', html: cardIcon(item.id) }),
      el('span', { class: 'challenge-center-art-label', text: featuredLabel(item, feature) || '奖励以档位为准' }),
    ]),
    el('div', { class: 'challenge-center-main' }, [
      el('div', { class: 'challenge-center-card-top' }, [
        el('div', { class: 'challenge-center-title' }, [
          el('span', { class: 'challenge-center-kicker' }, [
            el('span', { class: 'challenge-center-card-icon', html: cardIcon(item.id) }),
            el('span', { text: periodText(item) }),
          ]),
          el('strong', { text: item.name }),
        ]),
        claimable ? el('span', { class: 'challenge-claim-badge', text: claimable + ' 份可领' }) : null,
      ]),
      el('p', {
        class: 'challenge-center-desc',
        text: (CHALLENGE_CONTENT[item.id] && CHALLENGE_CONTENT[item.id].summary) || periodText(item),
      }),
      el('div', { class: 'challenge-center-progress' }, [
        el('div', { class: 'challenge-progress' }, [el('i', { style: 'width: ' + (pct * 100).toFixed(1) + '%' })]),
        el('div', { class: 'challenge-center-progress-meta' + (notStarted ? ' is-not-started' : '') }, notStarted
          ? [el('span', { class: 'challenge-state-strong', text: '未开放' }), el('span', { text: '等待开放' })]
          : ended
            ? [el('span', { text: '本期已结束 · 最终 ' + valueText(item) }), el('span', { text: claimable ? claimable + ' 个档位可领' : '明年再开放' })]
            : [
              el('span', { text: '当前 ' + valueText(item) }),
              el('span', { text: item.nextTier ? '下一档 ' + nextTarget(item) : '已到最高档' }),
            ]),
      ]),
      el('div', { class: 'challenge-center-reward-row' }, [
        el('span', { text: '已收 ' + claimedCount + ' / ' + rewardCount + ' 档' }),
        finalName ? el('span', { class: 'is-final', text: '终赏 · ' + finalName }) : null,
      ]),
      el('div', { class: 'challenge-center-card-foot' }, [
        el('span', { text: notStarted ? '开放后开始累计' : ended
          ? (claimable ? '本期已结束 · 有 ' + claimable + ' 个档位可以领取' : '本期已结束 · 明年再开放')
          : claimable ? '有 ' + claimable + ' 个档位可以领取' : done ? '全部档位已领取' : expired ? '本期奖励已过期' : '继续积累进度' }),
        el('button', {
          class: 'btn ' + (claimable ? 'btn-primary' : 'btn-ghost') + ' btn-sm',
          type: 'button',
          'data-challenge-open': item.id,
          text: claimable ? '查看并领取' : '查看档位',
        }),
      ]),
    ]),
  ]);
}

/**
 * 逐份打开挑战礼物：一次只弹一个，关闭后自动下一份；最后一份关闭后回到挑战中心。
 * 只有礼物池可用时才消耗 pending 里的份数，池空不会把奖励吃掉。
 */
export function openGiftQueue(ctx, itemId, opts = {}) {
  const pendingItem = () => {
    const c = (ctx.data.garden && ctx.data.garden.challenges) || {};
    return (Array.isArray(c.pending) ? c.pending : []).find((x) => x.id === itemId && x.kind === 'gift');
  };
  const first = pendingItem();
  if (!first || first.giftCount <= 0) {
    ctx.toast('这份礼物已经打开了', 2400);
    return;
  }
  const total = first.giftCount;
  const done = typeof opts.onDone === 'function'
    ? opts.onDone
    : () => openChallengeCenterDialog(ctx, opts);
  const step = (remain) => {
    const item = pendingItem();
    if (!item || item.giftCount <= 0) {
      if (typeof opts.onRefresh === 'function') opts.onRefresh();
      setTimeout(done, 40);
      return;
    }
    const res = showChallengeGift({
      store: ctx.store,
      registry: ctx.registry,
      seed: 'challenge:' + itemId + ':' + Date.now(),
      kicker: '挑战礼物 · 第 ' + Math.max(1, total - remain + 1) + ' / ' + total + ' 份',
      onClose: () => {
        if (remain > 1) setTimeout(() => step(remain - 1), 220);
        else setTimeout(() => {
          if (typeof opts.onRefresh === 'function') opts.onRefresh();
          done();
        }, 220);
      },
    });
    if (!res.shown) {
      if (res.reason === 'no-pool') {
        ctx.toast('礼物池还没有当季已解锁植物，先去种一棵再来', 3000);
        setTimeout(() => {
          if (typeof opts.onRefresh === 'function') opts.onRefresh();
          done();
        }, 40);
      } else if (res.reason === 'dialog-busy') {
        ctx.toast('先把当前弹窗关掉，再打开礼物', 2400);
        setTimeout(done, 40);
      } else {
        ctx.toast('礼物暂时打不开，稍后再试', 2400);
        setTimeout(done, 40);
      }
      return;
    }
    let consumed = false;
    ctx.save('challenge:gift-consume', (d) => {
      const c = d.garden.challenges || {};
      const list = Array.isArray(c.pending) ? c.pending : [];
      const itemNow = list.find((x) => x.id === itemId);
      if (!itemNow || itemNow.giftCount <= 0) return;
      itemNow.giftCount -= 1;
      consumed = true;
      if (itemNow.giftCount <= 0) {
        const at = list.indexOf(itemNow);
        if (at >= 0) list.splice(at, 1);
      }
    });
    if (!consumed) {
      ctx.toast('礼物已经不在队列里了，刷新一下挑战中心', 2600);
    }
  };
  step(total);
}

/**
 * 段位 VIII 加赠：直接打开 1 份每日礼物，不进入 pending 队列，因此没有 30 份上限。
 * 礼物真正提交成功时，在同一笔存档里把该赛季的已领份数 +1；礼物池为空或弹窗忙时不消耗。
 */
function openRankBonusGift(ctx, periodKey, opts = {}) {
  if (!ctx || !ctx.registry || ctx.registry.activeId !== 'forest') return;
  const item = challengeCenterOverview(ctx.data, Date.now()).find((x) => x.id === 'rank');
  const bonus = item && item.rankBonus;
  if (!bonus || bonus.remaining <= 0) {
    ctx.toast('这一份加赠已经领过了，继续专注 9 小时会再有 1 份', 2800);
    setTimeout(() => openChallengeCenterDialog(ctx, opts), 40);
    return;
  }
  let committed = null;
  const res = showChallengeGift({
    store: ctx.store,
    registry: ctx.registry,
    seed: 'rank-bonus:' + periodKey + ':' + Date.now(),
    kicker: '段位 VIII 加赠 · 第 ' + (bonus.claimed + 1) + ' 份',
    onCommit: (d) => {
      const claim = claimRankBonus(d, periodKey, Date.now());
      if (!claim.ok) throw new Error(claim.reason || 'rank-bonus-claim-failed');
      committed = claim;
    },
    onClose: () => {
      if (typeof opts.onRefresh === 'function') opts.onRefresh();
      setTimeout(() => openChallengeCenterDialog(ctx, opts), 120);
    },
  });
  if (res.shown) return;
  const messages = {
    'no-pool': '礼物池还没有当季已解锁植物，先去种一棵再来',
    'dialog-busy': '先把当前弹窗关掉，再打开礼物',
    'commit-failed': '加赠份数没有记上，稍后再试',
    'commit-error': '加赠份数没有记上，稍后再试',
  };
  ctx.toast(messages[res.reason] || '礼物暂时打不开，稍后再试', 2800);
  if (committed) {
    // 极端情况下礼物已记账但弹窗渲染失败：植物已到账，这里只负责刷新页面。
    if (typeof opts.onRefresh === 'function') opts.onRefresh();
  }
  setTimeout(() => openChallengeCenterDialog(ctx, opts), 40);
}

/**
 * 打开挑战中心。`onRefresh` 用于领取奖励后刷新森林页；旧入口卡已移除。
 */
export function openChallengeCenterDialog(ctx, opts = {}) {
  // 领取后会用 setTimeout 重开中心；如果这 80ms 内已经切页，不能再把弹窗追到新页面。
  if (!ctx || !ctx.registry || ctx.registry.activeId !== 'forest') return;
  const host = document.getElementById('dialog-host');
  if (!host) return;
  if (!host.hidden) {
    ctx.toast('先把当前的弹窗关掉，再打开挑战中心', 2400);
    return;
  }
  const now = Date.now();
  const overview = challengeCenterOverview(ctx.data, now);
  const rank = overview.find((x) => x.id === 'rank');
  const others = overview.filter((x) => x.id !== 'rank');
  let closed = false;
  const onKey = (e) => {
    if (trapTab(e, host)) return;
    if (e.key === 'Escape') close();
  };
  const close = () => {
    if (closed) return;
    closed = true;
    if (activeDialogClose === close) activeDialogClose = null;
    closeHost(host, onKey);
    host.removeEventListener('mousedown', onHostMouse);
  };
  activeDialogClose = close;
  const onHostMouse = (e) => { if (e.target === host) close(); };

  const claimableCount = overview.reduce((n, item) => n + item.tiers.filter((t) => t.claimable).length, 0);
  const pending = listPending(ctx);
  const groupOf = (item) => {
    const phase = windowPhase(item, now);
    return phase === 'upcoming' ? 'upcoming' : phase === 'ended' ? 'ended' : 'active';
  };
  const groupDefs = [
    { key: 'active', kicker: 'ONGOING', title: '常驻与进行中', note: '常驻挑战与正在进行的活动' },
    { key: 'upcoming', kicker: 'UPCOMING', title: '未开放', note: '开放后开始累计' },
    { key: 'ended', kicker: 'ENDED', title: '已结束', note: '本期已结束，等待下一次开放' },
  ];
  const groupCounts = groupDefs.reduce((acc, def) => {
    acc[def.key] = others.filter((item) => groupOf(item) === def.key).length;
    return acc;
  }, {});
  const claimableCards = others.filter((item) => item.tiers.some((t) => t.claimable)).length;
  const groupSections = groupDefs
    .filter((def) => groupCounts[def.key] > 0)
    .map((def) => {
      const items = sortByAnnualOrder(others.filter((item) => groupOf(item) === def.key));
      return el('section', { class: 'challenge-group', 'data-group': def.key }, [
        el('div', { class: 'challenge-section-head' }, [
          el('div', {}, [
            el('span', { class: 'challenge-section-kicker', text: def.kicker }),
            el('h3', {}, [
              el('span', { text: def.title }),
              el('span', { class: 'challenge-group-count', text: String(items.length) }),
            ]),
          ]),
          el('span', { class: 'challenge-section-note', text: def.note }),
        ]),
        el('div', { class: 'challenge-center-grid' }, items.map((item) => challengeCard(ctx, item, close, opts))),
      ]);
    });
  const metric = (value, label, warm) => el('div', { class: 'challenge-overview-item' + (warm ? ' is-warm' : '') }, [
    el('strong', { text: String(value) }),
    el('span', { text: label }),
  ]);
  const filterDefs = [
    { key: 'all', label: '全部', count: others.length },
    { key: 'active', label: '进行中', count: groupCounts.active },
    { key: 'upcoming', label: '未开放', count: groupCounts.upcoming },
    { key: 'ended', label: '已结束', count: groupCounts.ended },
    { key: 'claimable', label: '有可领', count: claimableCards, hint: '按有可领档位的挑战卡计数；总览「可领档位」按档位计数' },
  ];
  const filterButtons = filterDefs.map((def) => el('button', {
    class: 'challenge-filter-btn' + (def.key === 'all' ? ' is-active' : ''),
    type: 'button',
    'data-filter': def.key,
    title: def.hint || '',
  }, [
    el('span', { text: def.label }),
    el('span', { class: 'challenge-filter-count', text: String(def.count) }),
  ]));
  const emptyNote = el('p', { class: 'challenge-empty-note', hidden: true, text: '这个分类暂时没有挑战' });
  const dlg = el('div', { class: 'dialog challenge-center-dialog' }, [
    el('div', { class: 'challenge-center-head' }, [
      el('div', { class: 'challenge-center-title-wrap' }, [
        el('span', { class: 'challenge-kicker', text: 'CHALLENGE CENTER' }),
        el('h3', { text: '挑战中心' }),
        el('p', { class: 'challenge-summary', text: overview.length + ' 类挑战按状态分组，仙子挑战按星期单独开放；植物奖励发种子包，土地空了再种，段位与档位仍在卡内领取，礼物逐份打开。' }),
      ]),
      el('div', { class: 'challenge-center-head-side' }, [
        claimableCount ? el('span', { class: 'challenge-head-pill', text: claimableCount + ' 份可领' }) : null,
        pending.length ? el('span', { class: 'challenge-head-pill is-warm', text: pending.length + ' 项待处理' }) : null,
        el('button', { class: 'btn btn-icon challenge-close', type: 'button', 'aria-label': '关闭挑战中心', html: icon('close') }),
      ].filter(Boolean)),
    ]),
    el('div', { class: 'challenge-center-body' }, [
      pendingSection(ctx, close, opts),
      fairySection(ctx, close, opts),
      rank ? rankSection(ctx, rank, close, opts) : null,
      el('div', { class: 'challenge-center-section challenge-groups-section' }, [
        el('div', { class: 'challenge-section-head' }, [
          el('div', {}, [
            el('span', { class: 'challenge-section-kicker', text: 'ALL CHALLENGES' }),
            el('h3', { text: '全部挑战' }),
          ]),
          el('span', { class: 'challenge-section-note', text: '点击卡片查看档位与领取' }),
        ]),
        el('div', { class: 'challenge-overview-strip' }, [
          metric(groupCounts.active, '进行中'),
          metric(groupCounts.upcoming, '未开放'),
          metric(groupCounts.ended, '已结束'),
          metric(claimableCount, '可领档位', claimableCount > 0),
          metric(pending.length, '待处理', pending.length > 0),
        ]),
        el('div', { class: 'challenge-filter-bar' }, filterButtons),
        el('div', { class: 'challenge-center-groups' }, groupSections),
        emptyNote,
      ]),
    ]),
    el('p', { class: 'challenge-foot', text: '无日期挑战一次性；带日期活动按年刷新。植物奖励发的是种子包，不占土地，等地空了再种。' }),
  ]);

  const applyFilter = (key) => {
    let visible = 0;
    dlg.querySelectorAll('.challenge-center-card').forEach((card) => {
      const show = key === 'all'
        || (key === 'claimable' ? card.getAttribute('data-claimable') === '1' : card.getAttribute('data-phase') === key);
      card.hidden = !show;
      if (show) visible += 1;
    });
    groupSections.forEach((section) => {
      section.hidden = !Array.from(section.querySelectorAll('.challenge-center-card')).some((card) => !card.hidden);
    });
    emptyNote.hidden = visible > 0;
    filterButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-filter') === key);
    });
  };
  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => applyFilter(btn.getAttribute('data-filter')));
  });


  dlg.querySelector('.challenge-close').addEventListener('click', close);
  dlg.addEventListener('click', (e) => {
    const node = e.target instanceof Element ? e.target : null;
    if (!node) return;
    const fairyBtn = node.closest('[data-fairy-draw]');
    if (fairyBtn) {
      const res = saveFairyDraw(ctx);
      if (!res || !res.ok) {
        const messages = {
          inactive: '仙子挑战不在开放时间内',
          'not-qualified': '今天还没专注满 2 小时',
          drawn: '今天已经抽过了，明天再来',
        };
        ctx.toast((res && messages[res.reason]) || '抽奖失败，稍后再试', 2600);
        return;
      }
      close();
      if (typeof opts.onRefresh === 'function') opts.onRefresh();
      setTimeout(() => {
        showFairyResult({
          result: res,
          onClose: () => openChallengeCenterDialog(ctx, opts),
        });
      }, 60);
      return;
    }
    const claimBtn = node.closest('[data-rank-claim]');
    if (claimBtn) {
      claimFeedback(ctx, 'rank', claimBtn.getAttribute('data-rank-claim'), close, opts);
      return;
    }
    const bonusBtn = node.closest('[data-rank-bonus]');
    if (bonusBtn) {
      close();
      setTimeout(() => openRankBonusGift(ctx, bonusBtn.getAttribute('data-rank-bonus'), opts), 40);
      return;
    }
    const plantBtn = node.closest('[data-reward-plant]');
    if (plantBtn) {
      const res = saveBeginPlant(ctx, plantBtn.getAttribute('data-reward-plant'));
      if (!res || !res.ok) {
        const msg = res && res.reason === 'busy' ? '土地还占着，种子包先留着，等地空出来再种'
          : '种子包暂时种不下，稍后再试';
        ctx.toast(msg, 2800);
        return;
      }
      close();
      if (typeof opts.onRefresh === 'function') opts.onRefresh();
      ctx.toast('「' + res.plant.name + '」种子包已经种下，开始浇水吧', 3000);
      return;
    }
    const giftBtn = node.closest('[data-reward-gift]');
    if (giftBtn) {
      close();
      setTimeout(() => openGiftQueue(ctx, giftBtn.getAttribute('data-reward-gift'), opts), 40);
      return;
    }
    const openBtn = node.closest('[data-challenge-open]');
    if (openBtn) {
      const id = openBtn.getAttribute('data-challenge-open');
      close();
      setTimeout(() => openChallengeDetail(ctx, id, opts), 40);
      return;
    }
    // 整张卡都可以点开；按钮保留 data 属性给 QA 与键盘点击。
    const card = node.closest('.challenge-center-card');
    const cardOpen = card && card.querySelector('[data-challenge-open]');
    if (cardOpen && !node.closest('button')) {
      close();
      setTimeout(() => openChallengeDetail(ctx, cardOpen.getAttribute('data-challenge-open'), opts), 40);
    }
  });

  host.innerHTML = '';
  host.append(dlg);
  host.hidden = false;
  document.addEventListener('keydown', onKey);
  host.addEventListener('mousedown', onHostMouse);
  setTimeout(() => dlg.querySelector('.challenge-close').focus(), 30);
}

/** 挑战详情：非段位挑战的档位、七色花瓣周进度，以及每个档位自己的领取按钮。 */
export function openChallengeDetail(ctx, id, opts = {}) {
  // 中心卡片 / 领奖后都会用 setTimeout 打开详情，切页后必须直接放弃。
  if (!ctx || !ctx.registry || ctx.registry.activeId !== 'forest') return;
  const host = document.getElementById('dialog-host');
  if (!host) return;
  // 详情会直接替换 dialog-host 的内容；先把挑战中心收掉，
  // 否则中心的 keydown / 遮罩监听会留在后台，返回中心后越叠越多。
  closeChallengeDialogs();
  const item = challengeCenterOverview(ctx.data, Date.now()).find((x) => x.id === id);
  if (!item) {
    ctx.toast('这个挑战暂时没有数据', 2400);
    return;
  }
  let closed = false;
  const phase = windowPhase(item);
  const notStarted = phase === 'upcoming';
  const ended = phase === 'ended';
  const endedClaimable = item.tiers.filter((t) => t.claimable).length;
  const onKey = (e) => {
    if (trapTab(e, host)) return;
    if (e.key === 'Escape') close();
  };
  const close = () => {
    if (closed) return;
    closed = true;
    if (activeDialogClose === close) activeDialogClose = null;
    closeHost(host, onKey);
    host.removeEventListener('mousedown', onHostMouse);
  };
  activeDialogClose = close;
  const onHostMouse = (e) => { if (e.target === host) close(); };

  const weekly = item.metric && item.metric.weekly;
  const weeklyStart = weekly && weekly.started
    ? (ctx.data.garden.challenges.records || {})[id + ':once:state']?.startedAt
    : 0;
  const weekChips = weekly && weekly.started ? weekly.weeks.map((w, i) => el('div', {
    class: 'week-chip' + (w.done ? ' is-done' : '') + (i === weekly.nextWeek ? ' is-current' : ''),
  }, [
    el('span', { class: 'week-dot', style: 'background:' + ({
      红色: '#d85a56', 橙色: '#e39a45', 黄色: '#d8b740', 绿色: '#6b9f68',
      青色: '#5b9c9f', 蓝色: '#5d7fb9', 紫色: '#8d68b0',
    }[w.color] || '#9aa') }),
    el('strong', { text: '第 ' + (i + 1) + ' 色 · ' + w.color }),
    el('span', { text: humanDuration(Math.min(w.minutes, w.target)) + ' / ' + humanDuration(w.target) }),
  ])) : null;

  const tierRows = item.tiers.map((t) => {
    const btnText = t.claimed ? '已领取' : notStarted ? '未开放' : t.expired ? '已过期' : !t.reward ? '无奖励'
      : t.achieved ? '领取' : '未达成';
    const art = rewardArt(t);
    const rewardNode = art
      ? el('img', { class: 'challenge-detail-tier-img', src: art, alt: rewardText(t), loading: 'lazy', draggable: 'false' })
      : el('span', { class: 'challenge-detail-tier-ico', html: icon(t.reward && t.reward.type === 'gift' ? 'gift' : 'spark') });
    return el('div', { class: 'challenge-detail-tier' + (t.claimable ? ' is-claimable' : '') }, [
      el('div', { class: 'challenge-detail-tier-art' }, [rewardNode]),
      el('div', { class: 'challenge-detail-tier-copy' }, [
        el('strong', { text: t.label }),
        el('span', { text: fmtThreshold(t) + ' · ' + rewardText(t) + (deadlineText(t) ? ' · ' + deadlineText(t) : '') }),
      ]),
      el('button', {
        class: 'btn ' + (t.claimable ? 'btn-primary' : 'btn-ghost') + ' btn-sm',
        type: 'button',
        'data-detail-claim': t.id,
        disabled: !t.claimable,
        text: btnText,
        title: t.claimable ? '领取 ' + rewardText(t) : tierStateText(t),
      }),
    ]);
  });

  const head = el('div', { class: 'challenge-detail-head' }, [
    el('div', {}, [
      el('span', { class: 'challenge-kicker', text: 'CHALLENGE' }),
      el('h3', { text: item.name }),
      el('p', { class: 'challenge-summary' + (notStarted ? ' is-not-started' : '') }, notStarted
        ? [
          el('strong', { class: 'challenge-state-strong', text: '未开放' }),
          el('span', { text: ' · ' + periodText(item) + ' · 开放后开始累计' }),
        ]
        : [el('span', { text: ended
          ? periodText(item) + ' · 本期已结束 · 最终 ' + valueText(item)
            + (endedClaimable ? ' · ' + endedClaimable + ' 个档位可领' : ' · 明年再开放')
          : periodText(item) + ' · 当前 ' + valueText(item)
          + (item.nextTier ? ' · 下一档 ' + nextTarget(item) : ' · 已达最高档') })]),
    ]),
    el('div', { class: 'challenge-detail-head-acts' }, [
      el('button', { class: 'btn btn-ghost btn-sm', type: 'button', 'data-back-center': '1', text: '返回挑战中心' }),
      el('button', { class: 'btn btn-icon challenge-close', type: 'button', 'aria-label': '关闭挑战详情', html: icon('close') }),
    ]),
  ]);

  const dlg = el('div', { class: 'dialog challenge-detail-dialog' + (notStarted ? ' is-not-started' : '') }, [
    head,
    el('div', { class: 'challenge-detail-body' }, [
      weeklyLook(item, weekly, weekChips, weeklyStart, ctx, close, opts),
      el('section', { class: 'challenge-content-card' }, [
        el('div', { class: 'challenge-section-head' }, [
          el('div', {}, [
            el('span', { class: 'challenge-section-kicker', text: 'CHALLENGE GUIDE' }),
            el('h3', { text: '挑战内容' }),
          ]),
          el('span', { class: 'challenge-section-note', text: '统计口径与玩法' }),
        ]),
        el('p', {
          class: 'challenge-content-text',
          text: (CHALLENGE_CONTENT[item.id] && CHALLENGE_CONTENT[item.id].content)
            || (CHALLENGE_CONTENT[item.id] && CHALLENGE_CONTENT[item.id].summary)
            || periodText(item),
        }),
      ]),
      el('div', { class: 'challenge-detail-tier-list' }, tierRows),
      el('p', { class: 'challenge-foot', text: '每个档位领取一次；植物奖励进种子包，土地空了才能种，段位/活动再开才能再领。' }),
    ]),
  ]);

  dlg.querySelector('[data-back-center]').addEventListener('click', () => {
    close();
    setTimeout(() => openChallengeCenterDialog(ctx, opts), 40);
  });
  dlg.querySelector('.challenge-close').addEventListener('click', close);
  dlg.addEventListener('click', (e) => {
    const node = e.target instanceof Element ? e.target : null;
    const claimBtn = node && node.closest('[data-detail-claim]');
    if (claimBtn) {
      claimFeedback(ctx, item.id, claimBtn.getAttribute('data-detail-claim'), close, opts);
      return;
    }
    const startBtn = node && node.closest('[data-seven-start]');
    if (startBtn) {
      const res = saveSevenStart(ctx, item.id);
      if (!res) { ctx.toast('开始失败，稍后再试', 2400); return; }
      close();
      ctx.toast('七色花瓣从现在这周开始计算；每周一刷新，失败重试本周', 3200);
      setTimeout(() => openChallengeDetail(ctx, item.id, opts), 60);
    }
  });

  host.innerHTML = '';
  host.append(dlg);
  host.hidden = false;
  document.addEventListener('keydown', onKey);
  host.addEventListener('mousedown', onHostMouse);
  setTimeout(() => dlg.querySelector('.challenge-close').focus(), 30);
}

function weeklyLook(item, weekly, chips, startedAt, ctx, close, opts) {
  if (!weekly) return null;
  if (!weekly.started) {
    return el('section', { class: 'challenge-weekly-card' }, [
      el('div', { class: 'challenge-section-head' }, [
        el('div', {}, [
          el('span', { class: 'challenge-section-kicker', text: 'SEVEN PETALS' }),
          el('h3', { text: '七色花瓣 · 从哪一周开始' }),
        ]),
        el('span', { class: 'challenge-section-note', text: '自然周周一–周日' }),
      ]),
      el('p', { text: '还没开始。点下面开始后，按自然周依次完成 7 色；某色没完成就顺延到下一周重试，不回到第 1 色。' }),
      el('button', { class: 'btn btn-primary btn-sm', type: 'button', 'data-seven-start': '1', text: '开始第一色' }),
    ]);
  }
  return el('section', { class: 'challenge-weekly-card' }, [
    el('div', { class: 'challenge-section-head' }, [
      el('div', {}, [
        el('span', { class: 'challenge-section-kicker', text: 'SEVEN PETALS' }),
        el('h3', { text: '七色花瓣 · 进行中' }),
      ]),
      el('span', { class: 'challenge-section-note', text: startedAt ? '开始于 ' + fmtDay(startedAt) : '已开始' }),
    ]),
    el('div', { class: 'week-chip-list' }, chips || []),
    el('p', { class: 'challenge-rank-foot', text: '已完成 ' + item.value + ' / 7 色；某色没达标就顺延到下一周重试，前面完成的颜色保留。' }),
  ]);
}

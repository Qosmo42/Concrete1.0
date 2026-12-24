// 仙子挑战：5 月 1 日 – 9 月 30 日，每个星期对应一种花仙子。
// 当天（对应星期）专注满 2 小时，就能为那天的仙子抽一次奖；一天一次。
// 概率固定：70% 空 / 18% 当季已解锁花草 / 9% 当季已解锁树木 / 3% 当天仙子。
import { plantById, seasonOf } from '../data/plants.js';
import { giftPools } from './daily-gift.js';
import { focusMinutesBetween } from './challenge-core.js';
import { dateKey } from './time.js';
import { el, trapTab } from './dom.js';
import { icon } from './icons.js';

const DAY_MS = 86400000;

export const FAIRY_RATES = Object.freeze({ none: 0.70, flower: 0.18, tree: 0.09, fairy: 0.03 });
export const FAIRY_THRESHOLD = 120;
export const FAIRY_WINDOW = Object.freeze({ start: [5, 1], end: [9, 30] });

// weekday 用 JS 的 getDay：0 周日、1 周一 …… 6 周六
export const FAIRY_DAYS = Object.freeze([
  Object.freeze({ weekday: 1, label: '周一', flower: '铁线莲', speciesId: 'fairy_TinyTAN-RM·铁线莲' }),
  Object.freeze({ weekday: 2, label: '周二', flower: '酸模', speciesId: 'fairy_TinyTAN-Jin·酸模' }),
  Object.freeze({ weekday: 3, label: '周三', flower: '落叶松', speciesId: 'fairy_TinyTAN-SUGA·落叶松' }),
  Object.freeze({ weekday: 4, label: '周四', flower: '毛茛', en: 'Buttercup', speciesId: 'fairy_TinyTAN-j-hope·毛茛' }),
  Object.freeze({ weekday: 5, label: '周五', flower: '绣线菊', en: 'Spirea', speciesId: 'fairy_TinyTAN-Jimin·绣线菊' }),
  Object.freeze({ weekday: 6, label: '周六', flower: '腊梅', speciesId: 'fairy_TinyTAN-V·腊梅' }),
  Object.freeze({ weekday: 0, label: '周日', flower: '虎皮花', speciesId: 'fairy_TinyTAN-Jung Kook·虎皮花' }),
]);

const DAY_BY_WEEKDAY = new Map(FAIRY_DAYS.map((d) => [d.weekday, d]));

function eventWindow(now = Date.now()) {
  const d = new Date(now);
  const y = d.getFullYear();
  const start = new Date(y, FAIRY_WINDOW.start[0] - 1, FAIRY_WINDOW.start[1], 0, 0, 0, 0).getTime();
  const end = new Date(y, FAIRY_WINDOW.end[0] - 1, FAIRY_WINDOW.end[1], 23, 59, 59, 999).getTime();
  return { key: String(y), start, end };
}

function dayBounds(now = Date.now()) {
  const d = new Date(now);
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
  return { start, end: start + DAY_MS - 1 };
}

function normalizeDraws(data) {
  if (!data.garden) data.garden = {};
  if (!data.garden.fairyEvent || typeof data.garden.fairyEvent !== 'object') data.garden.fairyEvent = {};
  const box = data.garden.fairyEvent;
  if (!box.draws || typeof box.draws !== 'object' || Array.isArray(box.draws)) box.draws = {};
  return box.draws;
}

function lockedSet(collection) {
  const out = new Set();
  for (const item of Array.isArray(collection) ? collection : []) {
    if (item && Number(item.count) > 0 && typeof item.speciesId === 'string') out.add(item.speciesId);
  }
  return out;
}

function pickFrom(pool, rand) {
  if (!pool.length) return null;
  const roll = Math.min(0.999999, Math.max(0, Number(rand()) || 0));
  return pool[Math.floor(roll * pool.length)] || pool[0];
}

/** 当前活动状态；只读，不改存档。 */
export function fairyEventState(data, now = Date.now()) {
  const win = eventWindow(now);
  const phase = now < win.start ? 'upcoming' : now > win.end ? 'ended' : 'active';
  const todayKey = dateKey(now);
  const weekday = new Date(now).getDay();
  const day = DAY_BY_WEEKDAY.get(weekday) || FAIRY_DAYS[0];
  const dayWin = dayBounds(now);
  const minutes = Math.max(0, Math.round(focusMinutesBetween(data, dayWin.start, dayWin.end)));
  const draws = (data.garden && data.garden.fairyEvent && data.garden.fairyEvent.draws) || {};
  const todayDraw = draws[todayKey] || null;
  const collection = (data.garden && data.garden.collection) || [];
  const owned = lockedSet(collection);
  const startKey = dateKey(win.start);
  const endKey = dateKey(win.end);
  const eventDraws = Object.keys(draws)
    .filter((key) => key >= startKey && key <= endKey)
    .map((key) => draws[key])
    .filter(Boolean);
  const counts = new Map();
  for (const record of eventDraws) {
    const wd = Number(record.weekday);
    counts.set(wd, (counts.get(wd) || 0) + 1);
  }
  const week = FAIRY_DAYS.map((row) => {
    const plant = plantById(row.speciesId);
    return {
      ...row,
      plant,
      art: plant ? plant.art : '',
      count: counts.get(row.weekday) || 0,
      today: row.weekday === weekday,
      drawnToday: row.weekday === weekday && Boolean(todayDraw),
      owned: owned.has(row.speciesId),
      plantName: plant ? plant.name : row.flower,
    };
  });
  return {
    name: '仙子挑战',
    phase,
    active: phase === 'active',
    window: win,
    today: todayKey,
    weekday,
    day,
    minutes,
    need: Math.max(0, FAIRY_THRESHOLD - minutes),
    qualified: minutes >= FAIRY_THRESHOLD,
    drawn: Boolean(todayDraw),
    todayDraw,
    canDraw: phase === 'active' && minutes >= FAIRY_THRESHOLD && !todayDraw,
    totalDraws: eventDraws.length,
    ownedCount: week.filter((row) => row.owned).length,
    week,
  };
}

/**
 * 抽一次；必须在 store.commit 内调用才会落盘。
 * 返回 { ok, kind, plant, record } 或 { ok:false, reason }。
 */
export function drawFairyEvent(data, { now = Date.now(), rand = Math.random } = {}) {
  const state = fairyEventState(data, now);
  if (!state.active) return { ok: false, reason: 'inactive', state };
  if (!state.qualified) return { ok: false, reason: 'not-qualified', state };
  if (state.drawn) return { ok: false, reason: 'drawn', state };

  const draws = normalizeDraws(data);
  const collection = (data.garden && data.garden.collection) || [];
  const season = seasonOf(new Date(now));
  const pools = giftPools(collection, season);
  const roll = Math.min(0.999999, Math.max(0, Number(rand()) || 0));

  let kind = 'none';
  let wanted = 'none';
  let plant = null;
  let poolSize = 0;
  if (roll < FAIRY_RATES.none) {
    wanted = 'none';
  } else if (roll < FAIRY_RATES.none + FAIRY_RATES.flower) {
    wanted = 'flower';
    poolSize = pools.flower.length;
    plant = pickFrom(pools.flower, rand);
    kind = plant ? 'flower' : 'none';
  } else if (roll < FAIRY_RATES.none + FAIRY_RATES.flower + FAIRY_RATES.tree) {
    wanted = 'tree';
    poolSize = pools.tree.length;
    plant = pickFrom(pools.tree, rand);
    kind = plant ? 'tree' : 'none';
  } else {
    wanted = 'fairy';
    plant = plantById(state.day.speciesId);
    kind = plant ? 'fairy' : 'none';
  }

  const at = now;
  const record = {
    at,
    date: state.today,
    weekday: state.weekday,
    flower: state.day.flower,
    roll,
    wanted,
    kind,
    speciesId: plant ? plant.id : '',
    season,
  };
  draws[state.today] = record;

  if (plant) {
    if (!data.garden.collection) data.garden.collection = [];
    let hit = data.garden.collection.find((x) => x && x.speciesId === plant.id);
    if (!hit) {
      hit = { speciesId: plant.id, firstAt: at, lastAt: at, totalMin: 0, count: 0 };
      data.garden.collection.push(hit);
    }
    hit.count = Math.min(9999, Math.max(1, Math.round(Number(hit.count) || 0) + 1));
    hit.lastAt = at;
  }

  return { ok: true, kind, wanted, plant, record, poolSize, season, state };
}


const SEASON_LABEL = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };
const TYPE_LABEL = { flower: '花草', tree: '树木', fairy: '仙子' };

/** 抽奖结果弹窗：金色主题，复用每日礼物的尺寸与结构。 */
export function showFairyResult({ result, onClose = null } = {}) {
  const host = document.getElementById('dialog-host');
  if (!host || !result || !result.ok) return false;
  host.innerHTML = '';
  const plant = result.plant;
  const kind = result.kind;
  const isNone = kind === 'none';
  const closeBtn = el('button', { class: 'gift-close', type: 'button', title: '关闭', 'aria-label': '关闭', html: icon('close') });
  const primary = el('button', { class: 'btn btn-primary btn-sm', type: 'button', text: '收下' });
  let closed = false;
  let onKey = () => {};
  const close = () => {
    if (closed) return;
    closed = true;
    host.hidden = true;
    host.innerHTML = '';
    document.removeEventListener('keydown', onKey);
    if (typeof onClose === 'function') setTimeout(() => { try { onClose(); } catch (e) { /* 忽略 */ } }, 0);
  };
  onKey = (e) => {
    if (trapTab(e, host)) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
  };
  closeBtn.addEventListener('click', close);
  primary.addEventListener('click', close);

  const title = isNone
    ? '这次是一张空签'
    : kind === 'fairy'
      ? '仙子回应了你 · ' + plant.name
      : '抽到一株「' + plant.name + '」';

  const art = plant
    ? el('div', { class: 'gift-art fairy-result-art' }, [el('img', { src: plant.art, alt: plant.name, draggable: 'false' })])
    : el('div', { class: 'gift-box-ico fairy-result-box', html: icon('spark') });

  const chips = [];
  if (plant) {
    if (kind === 'fairy') chips.push(el('span', { class: 'tag fairy-tag', text: '当日仙子 · ' + result.state.day.label + ' · ' + result.state.day.flower }));
    else chips.push(el('span', { class: 'tag', text: '当季 · ' + (SEASON_LABEL[result.season] || '') + ' · ' + (TYPE_LABEL[kind] || '') }));
    chips.push(el('span', { class: 'tag tag-muted', text: '图鉴 +1 株' }));
  } else {
    chips.push(el('span', { class: 'tag tag-muted', text: '70% 空签' }));
  }

  const line = isNone
    ? '空签也是仙子挑战的一部分。今天已经抽过，明天专注满 2 小时再来。'
    : kind === 'fairy'
      ? '今天的花仙子把' + result.state.day.flower + '别在了你的图鉴上。'
      : '从你已经拥有的当季' + (TYPE_LABEL[kind] || '植物') + '里，仙子替你挑了一株。';
  const note = plant
    ? '已经放进植物仓库。想摆进花园时，去' + (kind === 'flower' ? '花草' : '树木') + '园把它拖到六边形格子里就好。'
    : '明天是新的机会；只要在对应星期专注满 2 小时，金色抽奖按钮就会重新亮起。';

  const dlg = el('div', { class: 'dialog daily-gift-dialog fairy-result-dialog is-' + kind }, [
    closeBtn,
    el('div', { class: 'gift-head fairy-result-head' }, [
      el('span', { class: 'gift-head-ico fairy-head-ico', html: icon('spark') }),
      el('div', { class: 'gift-head-text' }, [
        el('span', { class: 'gift-kicker fairy-kicker', text: '仙子挑战 · 金色抽奖' }),
        el('h3', { text: title }),
      ]),
    ]),
    art,
    el('p', { class: 'gift-line', text: line }),
    plant ? el('p', { class: 'gift-desc fairy-desc', text: plant.desc }) : null,
    chips.length ? el('div', { class: 'gift-chips' }, chips) : null,
    el('p', { class: 'gift-note', text: note }),
    el('div', { class: 'dialog-actions gift-actions' }, [primary]),
  ]);
  host.append(dlg);
  host.hidden = false;
  document.addEventListener('keydown', onKey);
  setTimeout(() => primary.focus(), 30);
  return true;
}

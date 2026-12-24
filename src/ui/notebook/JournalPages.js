import { assetUrl } from '../../engine/AssetUrl.js';
import { DISTRICTS, MOMENTS, JOURNEY_TITLES, pageKeys, boatId } from '../../game/CityNotes.js';
import { readWalkGuide } from './WalkGuide.js';
import { LETTERS } from './Letters.js';
import { glyph } from './JournalMarks.js';

const number = (i) => String(i + 1).padStart(2, '0');
const cover = (area) => assetUrl('/public/textures/notebook/' + area + '.webp');
const SECTIONS = [
  ['walk', 'trail', '逛街区'],
  ['letters', 'letter', '纸船来信'],
  ['awards', 'badge', '称号'],
  ['goals', 'goal', '生活目标'],
];

export function journalTop({ section, stats }) {
  return `<header class="jn-bar">
    <nav aria-label="手记栏目">${SECTIONS.map(
      ([key, ic, name]) => `<button type="button" data-section="${key}" aria-pressed="${section === key}">
      ${glyph(ic)}${name}${key === 'letters' ? `<small>${stats.letters}</small>` : ''}
    </button>`
    ).join('')}</nav>
    <span class="jn-time">${glyph('clock')}<span data-time></span></span>
  </header>`;
}

export function areaIndex({ area, owned, stats, section }) {
  const reading = section === 'letters';
  const info = reading ? '已读来信' : '街区回忆';
  const done = reading ? stats.letters : stats.moments;
  return `<div class="jn-shelf">
    <div class="jn-line">
      <h2>${reading ? '一只船，一封信' : '<span class="jn-today">今天去哪儿？</span><span class="jn-now" data-time></span>'}</h2>
      <span>${info} <b>${done}</b> / ${reading ? DISTRICTS.length : MOMENTS.length}</span>
    </div>
    <div class="jn-grid">${DISTRICTS.map((place, i) => {
      const cards = pageKeys(place);
      const count = cards.filter((key) => owned.has(key)).length;
      const found = owned.has(boatId(place));
      return `<button type="button" class="jn-area" aria-pressed="${area === place}" data-place="${place}"
        aria-label="${LETTERS[place].name}，${reading ? (found ? '已找到' : '待寻找') : '完成 ' + count + ' 项，共三项'}">
        <div class="jn-shot">
          <img src="${cover(place)}" alt="" draggable="false">
          <small>${number(i)}</small>
          ${reading ? `<span class="jn-lettermark" data-found="${found}">${glyph(found ? 'letter' : 'boat')}</span>` : ''}
        </div>
        <div class="jn-placename"><strong>${LETTERS[place].name}</strong>
          ${reading ? '' : `<span aria-hidden="true" class="jn-dots">${cards.map((v, j) => `<i class="${j < count ? 'complete' : ''}"></i>`).join('')}</span>`}
        </div>
      </button>`;
    }).join('')}</div>
  </div>`;
}

function banner(area, button) {
  return `<div class="jn-banner">
    <img src="${cover(area)}" alt="${LETTERS[area].name}街景" draggable="false">
    <div><span>${area === 'east' ? '风情港免费接驳 · 柳东缩景' : '柳州手记　/　' + number(DISTRICTS.indexOf(area))}</span><h2>${LETTERS[area].name}</h2></div>
    ${button || ''}
  </div>`;
}

export function routePage({ area, hour, wet, owned }) {
  const guide = readWalkGuide(area, hour, wet, owned);
  return `<article class="jn-page">
    ${banner(area, `<button type="button" data-invite>${glyph('people')}约朋友</button>`)}
    <div class="jn-lists">${guide
      .map(({ id, title, hint, letter, done, ready, warning, dry, when }, i) => {
        const read = letter && done;
        return `<div class="jn-stop" data-key="${id}" data-done="${done}">
        <span class="jn-index">${done ? glyph('tick') : letter ? glyph('boat') : number(i)}</span>
        <div>
          <h3>${title} ${done ? '<small>已记下</small>' : !ready ? `<small class="jn-warning">${warning}</small>` : ''}</h3>
          <p>${read ? '一封来自' + LETTERS[area].by + '的信。' : hint}</p>
          ${when === '全天' ? '' : `<span class="jn-slot">${glyph('clock')}${when}${dry ? ' · 无雨时' : ''}</span>`}
        </div>
        <button type="button" ${read ? 'data-read' : `data-nav="${id}"`} class="jn-btn"
          aria-label="${read ? '重读' : '导航到'}${title}">${glyph(read ? 'letter' : 'compass')}${read ? '读信' : '导航'}</button>
      </div>`;
      })
      .join('')}</div>
  </article>`;
}

export function letterPage({ area, owned, first }) {
  const found = owned.has(boatId(area));
  const { clue, title, by, text } = LETTERS[area];
  const i = DISTRICTS.indexOf(area);
  const next = DISTRICTS.slice(i + 1)
    .concat(DISTRICTS.slice(0, i))
    .find((k) => !owned.has(boatId(k)));
  if (!found)
    return `<article class="jn-page jn-empty">
    ${banner(area)}
    <div class="jn-sheet">
      <h2>${glyph('boat')} 顺着线索找纸船</h2>
      <p>${clue}</p><p>走近金色纸船，点「互动」或按 F 展开。读过的信会留在这里。</p>
      <button class="jn-btn jn-go" type="button" data-nav="${boatId(area)}">${glyph('compass')} 带我去找</button>
    </div>
  </article>`;
  return `<article class="jn-page jn-reading">
    <div class="jn-studio">
      <img src="${cover(area)}" alt="" draggable="false">
      <div data-stage></div>
      <span>${LETTERS[area].name}　/　${number(i)}　${first ? '新来信' : ''}</span>
      <button type="button" data-light aria-label="切换明暗" title="切换明暗" aria-pressed="false" hidden>${glyph('sun')}</button>
    </div>
    <div class="jn-sheet">
      <h2>${title}</h2>
      ${text.map((t) => `<p>${t}</p>`).join('')}
      <div class="jn-sign">—— ${by}</div>
      ${
        next
          ? `<button type="button" class="jn-next" data-place="${next}"><b>下一封　${LETTERS[next].name}</b><span>${LETTERS[next].clue}</span>${glyph('step')}</button>`
          : `<button type="button" data-section="awards" class="jn-next"><b>纸船已摆进了家</b><span>试戴称号「沿江寄梦人」</span>${glyph('step')}</button>`
      }
    </div>
  </article>`;
}

export function titlePage({ stats, active }) {
  return `<section class="jn-awards">
    <div class="jn-line"><h2>我的柳州称号</h2><span>已获得 <b>${stats.titles.length}</b> / ${JOURNEY_TITLES.length}</span></div>
    <div class="jn-titles">${JOURNEY_TITLES.map(({ title, label, count, field }, i) => {
      const value = Math.min(count, stats[field]);
      const has = value >= count,
        selected = title === active;
      return `<article class="jn-title" data-earned="${has}" data-selected="${selected}">
        <div>${glyph(has ? 'badge' : i < 4 ? 'trail' : 'people')}<h3>${title}</h3><span>${value} / ${count}</span></div>
        <p>${label}</p><progress aria-label="${label}" value="${value}" max="${count}"></progress>
        <button type="button" class="jn-btn" ${has ? 'data-wear="' + i + '"' : i === 4 ? 'data-nav="octave"' : i === 5 ? 'data-invite' : 'data-section="' + (field === 'letters' ? 'letters' : 'walk') + '"'}
          ${selected ? 'disabled' : ''}>${selected ? '佩戴中' : has ? '佩戴称号' : i < 4 ? '去看看' : i === 4 ? '去声光广场' : '约朋友'}</button>
      </article>`;
    }).join('')}</div>
    <p class="jn-help">九页手记可以独自集齐。和其他玩家合奏或赴约，还有两枚专属称号。<button type="button" data-original>使用「柳州新市民」</button></p>
  </section>`;
}

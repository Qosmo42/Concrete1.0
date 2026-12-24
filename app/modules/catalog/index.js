// 图鉴：只负责展示与翻阅，不做任何改动——解锁完全由小森林「长成」驱动。
import { el, clear } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { fmtDay } from '../../core/time.js';
import { PLANTS, SEASONS, plantsOfSeason, plantById, growDays, challengeDaysForMonth, stageCountOf, stageNamesFor, isSpecialSeason } from '../../data/plants.js';
import { CHALLENGE_DEFINITIONS } from '../../data/challenges.js';

const SEASON_NAME = {};
for (const s of SEASONS) SEASON_NAME[s.id] = s.name;
const TYPE_NAME = { flower: '花草', tree: '树木' };
const SEASON_ORDER = new Map(SEASONS.map((s, i) => [s.id, i]));
const PLANT_ORDER = new Map(PLANTS.map((p, i) => [p.id, i]));

/** 季节优先（春→夏→秋→冬→特殊），同季按结花所需专注分钟从短到长；完全同值保留数据原序。 */
function orderedPlants(pool) {
  return pool.slice().sort((a, b) => {
    const sa = SEASON_ORDER.has(a.season) ? SEASON_ORDER.get(a.season) : 99;
    const sb = SEASON_ORDER.has(b.season) ? SEASON_ORDER.get(b.season) : 99;
    if (sa !== sb) return sa - sb;
    const ma = Number(a.growMin) || 0;
    const mb = Number(b.growMin) || 0;
    if (ma !== mb) return ma - mb;
    return (PLANT_ORDER.get(a.id) || 0) - (PLANT_ORDER.get(b.id) || 0);
  });
}

// 图鉴里的「挑战」不能只标蛋糕树：把所有挑战档位奖励过的植物都收进来源表，
// 蛋糕树额外属于 challengeOnly（只能靠挑战拿到），其余标注为普通挑战奖励。
const CHALLENGE_REWARD_SOURCES = new Map();
for (const def of CHALLENGE_DEFINITIONS) {
  const tiers = [];
  if (Array.isArray(def.seasons)) {
    for (const season of def.seasons) if (Array.isArray(season.tiers)) tiers.push(...season.tiers);
  }
  if (Array.isArray(def.tiers)) tiers.push(...def.tiers);
  for (const tier of tiers) {
    if (!tier.reward || tier.reward.type !== 'plant' || !tier.reward.speciesId) continue;
    const list = CHALLENGE_REWARD_SOURCES.get(tier.reward.speciesId) || [];
    if (!list.includes(def.name)) list.push(def.name);
    CHALLENGE_REWARD_SOURCES.set(tier.reward.speciesId, list);
  }
}

function challengeSources(plant) {
  return CHALLENGE_REWARD_SOURCES.get(plant.id) || [];
}
function isChallengePlant(plant) {
  return !!plant.challengeOnly || challengeSources(plant).length > 0;
}

/** 仙子 9 株已并入特殊树木：只有「没有挑战来源」的那 7 株仍靠每日 1% 特殊池，单独留个身份标记 */
function isFairySeed(plant) {
  return !!plant && String(plant.id).indexOf('fairy_') === 0 && !challengeSources(plant).length;
}

/** 分类标签文案：特殊/仙子不跟「日」，免得出现「特殊日」「仙子日」这种别扭说法 */
function seasonTagText(plant) {
  if (plant.season === 'special') return '特殊';
  if (plant.season === 'fairy') return '仙子';
  return (SEASON_NAME[plant.season] || '植物') + '日';
}

export default {
  id: 'catalog',
  title: '图鉴',
  icon: 'book',
  order: 6,
  canDisable: true,
  styles: ['./modules/catalog/view.css'],

  mount(root, ctx) {
    let season = ctx.ui.get('catalogSeason', 'all');
    if (!['all', 'spring', 'summer', 'autumn', 'winter', 'special'].includes(season)) season = 'all';
    let selectedId = null;
    let artObserver = null;
    let lastSignature = '';

    root.append(el('div', { class: 'page catalog-page' }, [
      el('header', { class: 'page-head' }, [
        el('h1', { text: '图鉴' }),
        el('p', { 'data-ref': 'sub', text: '' }),
      ]),
      el('div', { class: 'card cat-progress', 'data-ref': 'progress' }),
      el('div', { class: 'cat-tabs', 'data-ref': 'tabs' }),
      el('div', { class: 'cat-detail-slot', 'data-ref': 'detail' }),
      el('div', { class: 'cat-grid', 'data-ref': 'grid' }),
    ]));

    const refs = {
      sub: root.querySelector('[data-ref="sub"]'),
      progress: root.querySelector('[data-ref="progress"]'),
      tabs: root.querySelector('[data-ref="tabs"]'),
      detail: root.querySelector('[data-ref="detail"]'),
      grid: root.querySelector('[data-ref="grid"]'),
    };

    // 网格图片不交给浏览器原生 lazy：Chromium 的预加载距离很大，163 张卡会一次解码几十张，
    // 首屏明显卡一下。这里按可视区外 100px 才挂真实 src，滚到哪儿解码哪儿。
    const TRANSPARENT = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    function loadArt(img) {
      const src = img.getAttribute('data-src');
      if (!src) return;
      img.removeAttribute('data-src');
      img.src = src;
    }
    function watchArt(img) {
      if (!('IntersectionObserver' in window)) { loadArt(img); return; }
      if (!artObserver) {
        artObserver = new IntersectionObserver((entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            artObserver.unobserve(entry.target);
            loadArt(entry.target);
          }
        }, { rootMargin: '100px 0px' });
      }
      artObserver.observe(img);
    }

    function collectionMap() {
      const map = new Map();
      const list = (ctx.data.garden && ctx.data.garden.collection) || [];
      for (const c of list) map.set(c.speciesId, c);
      return map;
    }

    function renderProgress(map) {
      const total = PLANTS.length;
      const got = map.size;
      const strains = Array.from(map.values()).reduce((n, c) => n + (Number(c.count) || 1), 0);
      const pct = total ? (got / total) * 100 : 0;
      const challengeCount = PLANTS.filter((p) => isChallengePlant(p)).length;

      refs.sub.textContent = '共 ' + total + ' 种植物' + (challengeCount ? '（含 ' + challengeCount + ' 种挑战奖励）' : '')
        + '，已收集 ' + got + ' 种 · 累计 ' + strains + ' 株。小森林里长成一棵，这里就多一格；仙子 9 株已并入特殊树木，不再单独成栏。';

      clear(refs.progress);
      refs.progress.append(el('div', { class: 'cat-bar-row' }, [
        el('div', { class: 'cat-bar' }, [el('i', { style: 'width: ' + pct.toFixed(1) + '%' })]),
        el('span', { class: 'cat-bar-pct', text: got + ' / ' + total }),
      ]));
      refs.progress.append(el('div', { class: 'cat-chips' }, SEASONS.map((s) => {
        const pool = plantsOfSeason(s.id);
        const unlocked = pool.filter((p) => map.has(p.id)).length;
        const seasonStrains = pool.reduce((n, p) => {
          const c = map.get(p.id);
          return n + (c ? (Number(c.count) || 1) : 0);
        }, 0);
        return el('span', { class: 'cat-chip is-' + s.id }, [
          el('b', { text: SEASON_NAME[s.id] }),
          el('span', { text: unlocked + '/' + pool.length }),
          seasonStrains ? el('em', { class: 'cat-chip-strain', text: seasonStrains + ' 株' }) : null,
        ]);
      })));
    }

    function renderTabs() {
      const items = [{ id: 'all', name: '全部' }].concat(SEASONS.map((s) => ({ id: s.id, name: SEASON_NAME[s.id] })));
      clear(refs.tabs);
      for (const it of items) {
        const pool = plantsOfSeason(it.id);
        refs.tabs.append(el('button', {
          class: 'cat-tab' + (season === it.id ? ' is-active' : ''),
          'data-season': it.id,
        }, [
          el('span', { text: it.name }),
          el('span', { class: 'cat-tab-count', text: String(pool.length) }),
        ]));
      }
      refs.tabs.querySelectorAll('[data-season]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const next = btn.getAttribute('data-season');
          const same = next === season;
          season = next;
          selectedId = null;
          ctx.ui.set({ catalogSeason: season });
          if (same) render();
        });
      });
    }

    function renderDetail(map) {
      clear(refs.detail);
      if (!selectedId) return;
      const plant = plantById(selectedId);
      if (!plant) { selectedId = null; return; }
      const got = map.get(plant.id);
      const count = got ? (Number(got.count) || 1) : 0;
      const taskTitle = got ? String(got.lastTaskTitle || '').trim() : '';
      const taskTag = got ? String(got.lastTaskTag || '').trim() : '';
      const deadlineDays = growDays(plant);
      const challengeRequired = plant.challengeMonth ? challengeDaysForMonth(plant.challengeMonth) : 0;
      const sources = challengeSources(plant);
      const challenge = isChallengePlant(plant);
      const sourceText = sources.length ? sources.slice(0, 2).join(' / ') + (sources.length > 2 ? ' 等' : '') : '挑战中心';
      const motionOn = ctx.ui.get('gardenMotion', true) !== false;
      const special = isSpecialSeason(plant.season);
      const stageCount = stageCountOf(plant);
      const stageNames = stageNamesFor(plant);
      const typeLabel = plant.challengeOnly ? '挑战限定'
        : challenge ? '挑战奖励'
          : special ? (isFairySeed(plant) ? '仙子植物' : '特殊植物')
            : (TYPE_NAME[plant.type] || '植物');
      const lockedHint = plant.challengeOnly
        ? '挑战限定 · 累计有专注记录 ' + challengeRequired + ' 天解锁（每 31 天算 1 个月），在挑战中心「累计专注」领取后种下'
        : challenge
          ? '挑战奖励 · 在「' + sourceText + '」完成对应档位后领取，再回到小森林种下'
          : special
            ? (isFairySeed(plant)
              ? '仙子植物 · 每日种子里有 1% 概率进入特殊池抽到'
              : '特殊植物 · 目前没有挑战档位发放，先留在图鉴里收集')
            : '尚未收集 · 需要累计 ' + plant.growMin + ' 分钟专注（种下后 ' + deadlineDays + ' 天内完成）';
      // 生长阶段属于解锁后内容：没收集到就只留一句提示，不剧透张数和名字
      const stageBlock = got
        ? el('div', { class: 'detail-stages' }, [
          el('div', { class: 'detail-stages-head' }, [
            el('span', { class: 'detail-stages-title', text: '生长阶段' }),
            el('span', { class: 'detail-stages-count', text: '共 ' + stageCount + ' 阶' }),
          ]),
          el('ol', { class: 'stage-strip' }, plant.stages.map((src, i) => el('li', { class: 'stage-cell' }, [
            el('img', { src, alt: plant.name + ' 第 ' + (i + 1) + ' 阶' }),
            el('span', { class: 'stage-cell-label', text: (i + 1) + ' · ' + (stageNames[i] || '') }),
          ]))),
        ])
        : el('div', { class: 'detail-stages is-locked' }, [
          el('div', { class: 'detail-stages-head' }, [
            el('span', { class: 'detail-stages-title', text: '生长阶段' }),
            el('span', { class: 'detail-stages-count', text: '未解锁' }),
          ]),
          el('p', { class: 'detail-stages-hint', text: '长成这株之后，可以在这里逐阶回看它的生长过程。' }),
        ]);

      refs.detail.append(el('div', {
        class: 'card cat-detail' + (challenge ? ' is-challenge' : ''),
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': plant.name + ' 图鉴详情',
      }, [
        el('div', { class: 'detail-art' + (got ? '' : ' is-locked') + (got && motionOn ? ' is-idle' : '') }, [
          el('img', { src: plant.art, alt: plant.name }),
        ]),
        el('div', { class: 'detail-body' }, [
          el('div', { class: 'hero-tags' }, [
            el('span', { class: 'tag-season is-' + plant.season, text: seasonTagText(plant) }),
            el('span', { class: 'tag-type', text: typeLabel }),
            got ? el('span', { class: 'tag-type', text: count + ' 株' }) : null,
          ]),
          el('h2', { class: 'detail-name', text: plant.name }),
          plant.en ? el('p', { class: 'detail-en', text: plant.en }) : null,
          el('p', { class: 'detail-desc', text: plant.desc || '这株还没写花语。' }),
          el('p', { class: 'detail-meta', text: got
            ? (plant.challengeOnly
              ? '挑战奖励已收 · 已种 ' + count + ' 株 · 首次长成 ' + fmtDay(got.firstAt) + ' · 累计专注 ' + got.totalMin + ' 分钟 · 领取门槛 ' + challengeRequired + ' 天'
              : challenge
                ? '挑战奖励已收 · 已种 ' + count + ' 株 · 首次长成 ' + fmtDay(got.firstAt) + ' · 来自「' + sourceText + '」'
                : '已收集 · 已种 ' + count + ' 株 · 首次长成 ' + fmtDay(got.firstAt) + ' · 累计专注 ' + got.totalMin + ' 分钟')
            : lockedHint }),
          special ? el('p', { class: 'detail-grow', text: '种植时间 · 需累计 ' + plant.growMin + ' 分钟专注，' + growDays(plant) + ' 天内长成' }) : null,
          stageBlock,
          taskTitle ? el('p', { class: 'detail-task', text: '最近陪你完成：' + taskTitle + (taskTag ? ' · ' + taskTag : '') }) : null,
        ]),
        el('button', { class: 'icon-btn detail-close', title: '关闭', 'aria-label': '关闭植物详情' }, [el('span', { html: icon('close') })]),
      ]));

      refs.detail.querySelector('.detail-close').addEventListener('click', () => closeDetail(map));

      // 生长阶段是最多七张几十 KB 的小图：原先挂 loading="lazy" + decoding="async"，
      // 详情卡片刚插进 DOM 时 Chromium 会把这几张判成“还没进可视区”，
      // img.complete 已经是 true、naturalWidth 也正常，却一帧都没栅格化，界面上就是白框
      // （水仙第 4–6 阶那种，每次白掉的位置还随机）。改成即时加载后，再主动 decode 一次兜底。
      refs.detail.querySelectorAll('.stage-strip img').forEach((img) => {
        const kick = () => {
          if (img.complete && img.naturalWidth > 0) {
            try { img.decode().catch(() => {}); } catch (e) { /* 老内核没有 decode */ }
          }
        };
        img.addEventListener('load', kick);
        img.addEventListener('error', () => {
          // 真读失败时重设一次 src，绕过 app:// 偶发的空响应。
          if (img.dataset.retried) return;
          img.dataset.retried = '1';
          const src = img.getAttribute('src');
          img.removeAttribute('src');
          img.setAttribute('src', src);
        });
        kick();
        requestAnimationFrame(kick);
      });
    }

    function closeDetail(map) {
      if (!selectedId) return;
      selectedId = null;
      syncSelection();
      renderDetail(map || collectionMap());
    }

    /** 只切换卡片的选中态，不重建整张网格：点卡片时 20+ 个带图节点全部重画会明显卡一下 */
    function syncSelection() {
      if (!refs.grid) return;
      refs.grid.querySelectorAll('.cat-card').forEach((card) => {
        card.classList.toggle('is-selected', card.dataset.plant === selectedId);
      });
    }

    function renderGrid(map) {
      const pool = orderedPlants(plantsOfSeason(season));
      const growing = ctx.data.garden && ctx.data.garden.current ? ctx.data.garden.current.speciesId : null;
      if (artObserver) artObserver.disconnect();
      clear(refs.grid);
      const frag = document.createDocumentFragment();
      for (const plant of pool) {
        const got = map.get(plant.id);
        const challengeRequired = plant.challengeMonth ? challengeDaysForMonth(plant.challengeMonth) : 0;
        const challenge = isChallengePlant(plant);
        const art = el('img', {
          src: TRANSPARENT,
          'data-src': plant.art,
          alt: plant.name,
          loading: 'lazy',
          decoding: 'async',
        });
        watchArt(art);
        const card = el('button', {
          class: 'cat-card' + (got ? '' : ' is-locked') + (challenge ? ' is-challenge' : '')
            + (selectedId === plant.id ? ' is-selected' : ''),
          title: plant.name,
          dataset: { plant: plant.id },
        }, [
          el('div', { class: 'cat-art' }, [
            art,
            plant.id === growing ? el('span', { class: 'cat-badge', text: '在种' }) : null,
            challenge ? el('span', { class: 'cat-badge is-challenge', text: '挑战' }) : null,
            !challenge && isFairySeed(plant) ? el('span', { class: 'cat-badge is-fairy', text: '仙子' }) : null,
            !challenge && !isFairySeed(plant) && isSpecialSeason(plant.season)
              ? el('span', { class: 'cat-badge is-catalog', text: '图鉴' }) : null,
          ]),
          el('div', { class: 'cat-meta' }, [
            el('span', { class: 'cat-name', text: got ? plant.name : '未发现' }),
            el('span', { class: 'cat-sub', text: (() => {
              const strains = got ? (Number(got.count) || 1) + ' 株' : '';
              if (plant.challengeOnly) return '挑战 · ' + challengeRequired + ' 天' + (strains ? ' · ' + strains : '');
              if (challenge || isSpecialSeason(plant.season)) return growDays(plant) + ' 天 / ' + plant.growMin + ' 分钟' + (strains ? ' · ' + strains : '');
              return got ? '已收集 · ' + strains : '限时 ' + growDays(plant) + ' 天';
            })() }),
          ]),
        ]);
        card.addEventListener('click', () => {
          if (selectedId === plant.id) return;
          selectedId = plant.id;
          syncSelection();
          renderDetail(map);
        });
        frag.append(card);
      }
      refs.grid.append(frag);
    }

    function dataSignature(map) {
      const parts = [season];
      const cur = ctx.data.garden && ctx.data.garden.current;
      parts.push(cur ? cur.speciesId : '');
      for (const plant of PLANTS) {
        const got = map.get(plant.id);
        parts.push(got ? Number(got.count) || 1 : 0);
      }
      return parts.join('|');
    }

    // 二级详情用遮罩卡片展示：点空白处或按 Esc 返回图鉴。
    refs.detail.addEventListener('click', (e) => {
      if (e.target === refs.detail && selectedId) closeDetail(collectionMap());
    });
    ctx.listen(document, 'keydown', (e) => {
      if (e.key !== 'Escape' || !selectedId) return;
      e.preventDefault();
      closeDetail(collectionMap());
    });

    function render() {
      const map = collectionMap();
      const signature = dataSignature(map);
      if (signature !== lastSignature) {
        lastSignature = signature;
        renderProgress(map);
        renderTabs();
        renderGrid(map);
      }
      renderDetail(map);
    }

    ctx.on('data', () => render());
    render();

    return () => {
      if (artObserver) { artObserver.disconnect(); artObserver = null; }
    };
  },
};

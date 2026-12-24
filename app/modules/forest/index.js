// 小森林（极简养成）：一次只种一棵，每天换一棵当季种子，长成后自动收进图鉴。
// 规则：当季花草 60%、树木 30%；其他季节花草 6%、树木 3%；特殊 1%。
// 每株的完成时限由原始生长小时数换算：≤2h=1 天、(2,5]=2 天、(5,9]=3 天、(9,14]=4 天、(14,20]=5 天、>20h=6 天；
// 到期未长成会失败并清空地块；没点“种植”则第二天自动换种子；收获后土地立刻空出来，可以直接种下一株，当天不种次日也会换新种子。
import { el, clear, svg } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { humanDuration, dateKey, fmtDay, fmtTime } from '../../core/time.js';
import { totalStats, streakDays } from '../../core/selectors.js';
import { challengeCenterOverview, enqueueReward, beginRewardPlant } from '../../core/challenge-core.js';
import { giftClaimState, maybeShowDailyGift } from '../../core/daily-gift.js';
import { growLive, inFlightBonus } from '../../core/grow-progress.js';
import { openChallengeCenterDialog, closeChallengeDialogs } from './challenge-center.js';
import {
  PLANTS, plantById, drawSeed, seasonOf, SEASONS,
  DAY_MS, growDays, growDeadlineAt, stageIndexOf, STAGE_NAMES,
  stageCountOf, stageNamesFor, stageArtOf, isSpecialSeason,
  GARDEN_KINDS,
} from '../../data/plants.js';

const SEASON_NAME = {};
for (const s of SEASONS) SEASON_NAME[s.id] = s.name;
/** 四季叫「春日」，特殊/仙子不加「日」 */
const seasonDay = (id) => (isSpecialSeason(id) ? SEASON_NAME[id] || '' : (SEASON_NAME[id] || '') + '日');
const TYPE_NAME = { flower: '花草', tree: '树木' };

/**
 * 四座花园：花草园与溪畔花圃各 20×8=160 格；两座树木园各 10×6=60 格。
 * 同类型的几座园共用一个仓库（花草一间、树木一间），切园靠左右箭头循环。
 * 花草园与溪畔花圃几何一致（420px 场景、20×8），只差背景；两座树园同理。
 */
const GARDEN_TABS = [
  {
    id: 'flower',
    type: 'flower',
    name: GARDEN_KINDS.flower.name,
    limit: GARDEN_KINDS.flower.cells,
    cols: 20,
    rows: 8,
    art: 86,
    ratio: 0.78,
    area: { left: 0.055, right: 0.945, top: 0.30, bottom: 0.95 },
  },
  {
    id: 'creek',
    type: 'flower',
    name: GARDEN_KINDS.creek.name,
    limit: GARDEN_KINDS.creek.cells,
    cols: 20,
    rows: 8,
    art: 86,
    ratio: 0.78,
    // 与花草花园完全同一套格子（含 area 四边），只换背景：
    // 新背景的溪水压在画面上缘，留出整片空地当种植区，所以格子上沿仍从 30% 起。
    area: { left: 0.055, right: 0.945, top: 0.30, bottom: 0.95 },
  },
  {
    id: 'tree',
    type: 'tree',
    name: GARDEN_KINDS.tree.name,
    limit: GARDEN_KINDS.tree.cells,
    cols: 10,
    rows: 6,
    art: 130,
    ratio: 0.66,
    area: { left: 0.07, right: 0.93, top: 0.45, bottom: 0.965 },
  },
  {
    id: 'grove',
    type: 'tree',
    name: GARDEN_KINDS.grove.name,
    limit: GARDEN_KINDS.grove.cells,
    cols: 10,
    rows: 6,
    art: 130,
    ratio: 0.66,
    // 与树木花园完全同一套几何（420px 场景、35px 行距），只换背景，行距不再翻倍。
    area: { left: 0.07, right: 0.93, top: 0.45, bottom: 0.965 },
  },
];
const GARDEN_TAB_IDS = GARDEN_TABS.map((item) => item.id);
const gardenTabOf = (id) => GARDEN_TABS.find((item) => item.id === id) || GARDEN_TABS[0];

/** 六边形种植格：花草 20×8=160；两座树木园各 10×6=60。奇数排水平错半格形成前后交错。 */
const GARDEN_GRID = {};
const GARDEN_ART_W = {};
const GARDEN_AREA = {};
for (const spec of GARDEN_TABS) {
  GARDEN_GRID[spec.id] = { cols: spec.cols, rows: spec.rows };
  GARDEN_ART_W[spec.id] = spec.art;
  GARDEN_AREA[spec.id] = spec.area;
}
/** 与 view.css 的 gardenSway 时长保持一致；负延迟用它把每株放进循环中间。 */
const GARDEN_SWAY_MS = 7800;

/**
 * 到期判定的宽容口径：
 * - 到期时正有一段专注在跑（运行或暂停），先不判死，等这次计时结束再结算；
 * - 到期时没在计时，就按期限正常枯萎；
 * - 计时刚结束落账的那一瞬间由 grow() 结算，expire 不能抢先判死。
 */
let focusActive = false;
const SESSION_SETTLE_MS = 15000;



/** 稳定的小哈希：只用来做花园摆位抖动，不参与业务排序。 */
function stableHash(text) {
  let h = 2166136261;
  for (let i = 0; i < String(text).length; i++) {
    h ^= String(text).charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** 按场景像素计算六边形格子中心；每格一个 slot，序号从左上到右下递增。 */
function gardenGridGeometry(tab, sceneW, sceneH) {
  const spec = GARDEN_GRID[tab] || GARDEN_GRID.flower;
  const area = GARDEN_AREA[tab] || GARDEN_AREA.flower;
  const left = area.left * sceneW;
  const right = area.right * sceneW;
  const top = area.top * sceneH;
  const bottom = area.bottom * sceneH;
  const areaW = Math.max(20, right - left);
  const areaH = Math.max(20, bottom - top);
  // 奇数排要向右错半格，最后一列不能夹回前一列（夹回会让右端两格叠在一起）。
  const cellW = areaW / (spec.cols + 0.5);
  // 六边形略扁：固定 420px 土地里既要放下 160 格，又要保留可辨认的边框。
  // 树林花园的场景更高，同样的 cellW 下 cellH 由 cellW×ratio 决定，行距自然被拉开。
  const ratio = (GARDEN_TABS.find((item) => item.id === tab) || GARDEN_TABS[0]).ratio;
  const maxH = spec.rows > 1 ? areaH / (spec.rows - 0.5) : areaH;
  const cellH = Math.max(8, Math.min(cellW * ratio, maxH));
  const rowStep = spec.rows > 1 ? (areaH - cellH) / (spec.rows - 1) : 0;
  const halfW = cellW / 2;
  const minCx = left + halfW;
  const maxCx = Math.max(minCx, right - halfW);
  const mainLeft = left;
  const cells = [];
  const bySlot = new Map();

  for (let row = 0; row < spec.rows; row++) {
    for (let col = 0; col < spec.cols; col++) {
      const slot = row * spec.cols + col;
      // 奇数排错开半格；右端留半格，避免错排格子顶到边界。
      const rawCx = mainLeft + halfW + col * cellW + (row % 2 ? halfW : 0);
      const cx = Math.min(maxCx, Math.max(minCx, rawCx));
      const cy = top + cellH / 2 + row * rowStep;
      const cell = { slot, row, col, cx, cy, w: cellW, h: cellH };
      cells.push(cell);
      bySlot.set(slot, cell);
    }
  }

  // 左右侧位已移除：树木恢复为主网格 10×6=60 格。

  return {
    tab,
    spec,
    cells,
    bySlot,
    cellW,
    cellH,
    total: cells.length,
  };
}

function gardenHexPoints(cell) {
  const { cx, cy, w, h } = cell;
  const x1 = cx - w / 2;
  const x2 = cx + w / 2;
  const y1 = cy - h / 2;
  const y2 = cy + h / 2;
  const ym1 = cy - h / 4;
  const ym2 = cy + h / 4;
  return [
    [cx, y1],
    [x2, ym1],
    [x2, ym2],
    [cx, y2],
    [x1, ym2],
    [x1, ym1],
  ].map(([x, y]) => x.toFixed(2) + ',' + y.toFixed(2)).join(' ');
}

/** 浅透明白色六边形网格 + 空格中心加号；已种植格不显示加号。 */
function gardenGridMarkup(geometry, occupiedSlots) {
  let markup = '';
  for (const cell of geometry.cells) {
    const planted = !!(occupiedSlots && occupiedSlots.has(cell.slot));
    const plusW = Math.max(3, Math.min(cell.w * 0.17, cell.h * 0.26, 11));
    const plusH = plusW;
    const cls = 'garden-plot' + (planted ? ' is-planted' : '');
    markup += '<g class="' + cls + '" data-slot="' + cell.slot + '" data-row="' + cell.row + '"'
      + ' data-col="' + cell.col + '">'
      + '<polygon class="garden-hex" points="' + gardenHexPoints(cell) + '"></polygon>'
      + '<path class="garden-hex-plus" d="M' + (cell.cx - plusW).toFixed(2) + ' ' + cell.cy.toFixed(2)
      + ' H' + (cell.cx + plusW).toFixed(2) + ' M' + cell.cx.toFixed(2) + ' '
      + (cell.cy - plusH).toFixed(2) + ' V' + (cell.cy + plusH).toFixed(2) + '"></path>'
      + '</g>';
  }
  return markup;
}

let mounted = false;
let pendingMature = null;
let stashCard = null;
let refresh = null;
let detachGardenDrag = null;
let closeGardenShare = null;

export default {
  id: 'forest',
  title: '小森林',
  icon: 'tree',
  order: 5,
  canDisable: true,
  styles: ['./modules/forest/view.css', './modules/forest/seed-packs.css'],

  /** 常驻逻辑：不在小森林页也会浇灌，所以放在 init 里 */
  init(ctx) {
    ensureSeed(ctx);
    // 首次结算放到 mount 里：先挂上 garden:matured 监听，启动时也能看到收获卡

    // 计时器有没有在跑（专注 / 休息 / 长休息 / 暂停都算）：决定「到期了立刻枯」还是
    // 「等这一轮计时结束再算」。休息也算在计时里——番茄钟的休息属于同一轮，
    // 休息期间把没攒够的植物判死、下一段专注却白做，用户会莫名其妙丢一株。
    const savedTimer = ctx.data && ctx.data.timerState;
    focusActive = !!(savedTimer && savedTimer.status && savedTimer.status !== 'idle');
    ctx.on('timer:state', (snap) => {
      focusActive = !!(snap && snap.status && snap.status !== 'idle');
    });
    ctx.on('timer:started', () => { focusActive = true; });
    ctx.on('timer:abandoned', () => { focusActive = false; });
    ctx.on('timer:terminated', () => { focusActive = false; });

    // 页面还没挂载时先暂存长成事件，等小森林页打开再补一张收获卡
    ctx.on('garden:matured', (payload) => {
      if (!mounted) pendingMature = payload;
    });

    ctx.on('focus:recorded', ({ session }) => {
      if (!session || session.kind !== 'focus') return;
      if (!ctx.registry.isEnabled('forest')) return;
      const minutes = Math.round(Number(session.min) || 0);
      if (minutes <= 0) return;
      grow(ctx, minutes, session);
    });

    // 数据一变就补种子；没挂载时顺手结算，长成事件先暂存，等打开小森林再补卡。
    // 挂载期间 mounted 已为 true，这里不会抢在 mount 注册监听前结算。
    ctx.on('data', () => { ensureSeed(ctx); if (!mounted) settle(ctx); });

    // 每分钟刷新一次：跨天换种子，同时让「还剩 X 小时」和到期失败及时反映
    ctx.interval(() => { ensureSeed(ctx); settle(ctx); if (mounted && refresh) refresh(); }, 60000);
  },

  mount(root, ctx) {
    mounted = true;
    root.append(el('div', { class: 'page forest-page' }, [
      el('header', { class: 'page-head page-head-row' }, [
        el('div', {}, [
          el('h1', { text: '小森林' }),
          el('p', { text: '一次只种一棵。专注就是浇水，长成之后它会进图鉴。' }),
        ]),
        el('div', { class: 'head-acts forest-gift-claim' }, [
          el('button', {
            class: 'btn btn-ghost btn-sm forest-challenge-btn',
            type: 'button',
            'data-ref': 'challengeBtn',
            title: '挑战中心',
          }, [
            el('span', { html: icon('target') }),
            el('span', { text: '挑战' }),
            el('span', { class: 'forest-challenge-badge', 'data-ref': 'challengeBadge', hidden: true, text: '' }),
          ]),
          el('span', { class: 'forest-gift-hint', 'data-ref': 'giftHint', text: '' }),
          el('button', {
            class: 'btn btn-primary btn-sm',
            type: 'button',
            'data-ref': 'giftBtn',
            title: '每日小礼物',
          }, [
            el('span', { html: icon('gift') }),
            el('span', { 'data-ref': 'giftBtnText', text: '领取礼物' }),
          ]),
        ]),
      ]),

      el('div', { class: 'forest-summary' }, [
        sumCard('totalMin', '累计专注', '分钟'),
        sumCard('collected', '图鉴收集', '种'),
        sumCard('growing', '这棵已累计', '分钟'),
        sumCard('streak', '连续天数', '天'),
      ]),

      el('div', { class: 'hero-slot', 'data-ref': 'hero' }),

      el('section', { class: 'seed-pack-shelf', 'data-ref': 'seedPackShelf', hidden: true }),

      el('div', { class: 'card card-pad recent-card', 'data-ref': 'recentWrap' }, [
        el('div', { class: 'card-head' }, [
          el('h3', { class: 'card-title' }, [el('span', { html: icon('spark') }), el('span', { text: '最近长成' })]),
          el('span', { class: 'card-sub', 'data-ref': 'recentHint', text: '' }),
        ]),
        el('div', { class: 'recent-list', 'data-ref': 'recent' }),
      ]),

      el('section', { class: 'card garden-card', 'data-ref': 'gardenCard' }, [
        el('div', { class: 'garden-head' }, [
          el('div', { class: 'garden-title-wrap' }, [
            el('h3', { class: 'card-title' }, [
              el('span', { html: icon('leaf') }),
              el('span', { text: '我的花园' }),
            ]),
            el('span', { class: 'card-sub', 'data-ref': 'gardenSub', text: '' }),
          ]),
          el('div', { class: 'garden-head-acts' }, [
            el('button', {
              class: 'btn btn-ghost btn-sm garden-motion-btn',
              type: 'button',
              'data-ref': 'gardenMotion',
              'aria-pressed': 'true',
              title: '暂停花园里的植物摇摆，植物多时能减少卡顿',
            }, [
              el('span', { 'data-ref': 'gardenMotionIcon', html: icon('pause') }),
              el('span', { 'data-ref': 'gardenMotionText', text: '暂停动画' }),
            ]),
            el('button', {
              class: 'btn btn-ghost btn-sm garden-share-btn',
              type: 'button',
              'data-ref': 'gardenShare',
              title: '把当前花园存成一张分享图',
            }, [el('span', { html: icon('share') }), el('span', { text: '分享花园' })]),
            el('div', { class: 'garden-switch' }, [
              el('button', { class: 'garden-switch-btn', type: 'button', 'data-ref': 'gardenPrev', 'aria-label': '上一个花园', text: '‹' }),
              el('span', { class: 'garden-switch-name', 'data-ref': 'gardenName', text: '花草花园' }),
              el('button', { class: 'garden-switch-btn', type: 'button', 'data-ref': 'gardenNext', 'aria-label': '下一个花园', text: '›' }),
            ]),
          ]),
        ]),
        el('div', {
          class: 'garden-scene is-flower',
          'data-ref': 'gardenScene',
          role: 'group',
          'aria-label': '花草花园',
        }),
        el('p', { class: 'garden-note', 'data-ref': 'gardenNote', text: '' }),
        el('div', { class: 'garden-warehouse', 'data-ref': 'gardenWarehouse' }, [
          el('div', { class: 'garden-warehouse-head' }, [
            el('div', { class: 'garden-warehouse-title' }, [
              el('span', { class: 'garden-warehouse-label', 'data-ref': 'gardenWarehouseLabel', text: '植物仓库' }),
              el('span', { class: 'garden-warehouse-count', 'data-ref': 'gardenWarehouseCount', text: '' }),
            ]),
            el('span', { class: 'garden-warehouse-hint', 'data-ref': 'gardenWarehouseHint', text: '拖到花园里种植；把花园里的植物拖回这里即可收回' }),
          ]),
          el('div', { class: 'garden-warehouse-list', 'data-ref': 'gardenWarehouseList' }),
        ]),
      ]),

      el('div', { class: 'forest-foot' }, [
        el('p', { class: 'forest-note', 'data-ref': 'footNote', text: '' }),
        el('button', { class: 'btn btn-ghost', 'data-ref': 'toCatalog', hidden: true }, [
          el('span', { html: icon('book') }),
          el('span', { text: '看图鉴' }),
        ]),
      ]),
    ]));

    const refs = {
      challengeBtn: root.querySelector('[data-ref="challengeBtn"]'),
      challengeBadge: root.querySelector('[data-ref="challengeBadge"]'),
      giftBtn: root.querySelector('[data-ref="giftBtn"]'),
      giftBtnText: root.querySelector('[data-ref="giftBtnText"]'),
      giftHint: root.querySelector('[data-ref="giftHint"]'),
      totalMin: root.querySelector('[data-ref="totalMin"]'),
      collected: root.querySelector('[data-ref="collected"]'),
      growing: root.querySelector('[data-ref="growing"]'),
      growingUnit: root.querySelector('[data-ref="growingUnit"]'),
      streak: root.querySelector('[data-ref="streak"]'),
      hero: root.querySelector('[data-ref="hero"]'),
      seedPackShelf: root.querySelector('[data-ref="seedPackShelf"]'),
      footNote: root.querySelector('[data-ref="footNote"]'),
      toCatalog: root.querySelector('[data-ref="toCatalog"]'),
      recentWrap: root.querySelector('[data-ref="recentWrap"]'),
      recent: root.querySelector('[data-ref="recent"]'),
      recentHint: root.querySelector('[data-ref="recentHint"]'),
      gardenCard: root.querySelector('[data-ref="gardenCard"]'),
      gardenScene: root.querySelector('[data-ref="gardenScene"]'),
      gardenSub: root.querySelector('[data-ref="gardenSub"]'),
      gardenName: root.querySelector('[data-ref="gardenName"]'),
      gardenNote: root.querySelector('[data-ref="gardenNote"]'),
      gardenPrev: root.querySelector('[data-ref="gardenPrev"]'),
      gardenNext: root.querySelector('[data-ref="gardenNext"]'),
      gardenShare: root.querySelector('[data-ref="gardenShare"]'),
      gardenMotion: root.querySelector('[data-ref="gardenMotion"]'),
      gardenMotionIcon: root.querySelector('[data-ref="gardenMotionIcon"]'),
      gardenMotionText: root.querySelector('[data-ref="gardenMotionText"]'),
      gardenWarehouse: root.querySelector('[data-ref="gardenWarehouse"]'),
      gardenWarehouseLabel: root.querySelector('[data-ref="gardenWarehouseLabel"]'),
      gardenWarehouseHint: root.querySelector('[data-ref="gardenWarehouseHint"]'),
      gardenWarehouseCount: root.querySelector('[data-ref="gardenWarehouseCount"]'),
      gardenWarehouseList: root.querySelector('[data-ref="gardenWarehouseList"]'),
    };

    let gardenDrag = null;
    let gardenView = null;
    let gardenStockDrag = null;
    let gardenGhost = null;

    /**
     * 花园动画开关：默认开启，写 settings.ui.gardenMotion。
     * 关闭时只暂停 .garden-plant 的摇摆，选中光效、拖拽和分享截图逻辑不受影响。
     */
    function gardenMotionEnabled() {
      const ui = (ctx.data.settings && ctx.data.settings.ui) || {};
      return ui.gardenMotion !== false;
    }

    function syncGardenMotion() {
      if (!refs.gardenMotion || !refs.gardenScene) return;
      const enabled = gardenMotionEnabled();
      refs.gardenScene.classList.toggle('is-motion-off', !enabled);
      refs.gardenMotion.classList.toggle('is-off', !enabled);
      refs.gardenMotion.disabled = false;
      refs.gardenMotion.setAttribute('aria-pressed', enabled ? 'false' : 'true');
      refs.gardenMotionIcon.innerHTML = icon(enabled ? 'pause' : 'play');
      refs.gardenMotionText.textContent = enabled ? '暂停动画' : '开启动画';
      refs.gardenMotion.title = enabled ? '暂停花园里的植物摇摆，植物多时能减少卡顿' : '重新开启植物摇摆';
    }

    refs.gardenMotion.addEventListener('click', () => {
      if (refs.gardenMotion.disabled) return;
      const next = !gardenMotionEnabled();
      ctx.save('ui:garden-motion', (d) => {
        if (!d.settings.ui) d.settings.ui = {};
        d.settings.ui.gardenMotion = next;
      });
      syncGardenMotion();
      ctx.toast(next ? '已开启动画，植物会继续摇摆' : '已暂停动画，花园里的植物会停在当前姿态', 2200);
    });
    // 重叠植物的连续点击会话：同一位置再点一次就切到下一层，避免只选得到最上面那株。
    let gardenPickCycle = null;
    // 刚选中的植株保持高亮：告诉用户这次点到的到底是哪一株。
    let gardenSelected = '';
    // 拖动落位只改 layout，不需要重建整个花园；否则每株都会重新挂载，摇摆动画从第一帧重播。
    let skipGardenRender = false;

    function gardenLayoutMap(d) {
      if (!d.garden || typeof d.garden !== 'object') d.garden = {};
      if (!d.garden.layout || typeof d.garden.layout !== 'object') d.garden.layout = {};
      return d.garden.layout;
    }

    // 写入一株的位置，并保证拖过的株在最上层；z 撞顶时先重排成 1..N。
    function putGardenLayout(d, key, x, y) {
      const map = gardenLayoutMap(d);
      let maxZ = 0;
      for (const val of Object.values(map)) maxZ = Math.max(maxZ, Number(val && val.z) || 0);
      if (maxZ >= 9989) {
        const ranked = Object.entries(map)
          .map(([k, val]) => [k, Number(val && val.z) || 0])
          .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
        ranked.forEach(([k], index) => {
          if (map[k]) map[k].z = Math.min(9999, index + 1);
        });
        maxZ = Math.min(9999, ranked.length);
      }
      map[key] = {
        x: Number(Number(x).toFixed(2)),
        y: Number(Number(y).toFixed(2)),
        z: Math.min(9999, maxZ + 10),
      };
    }

    function gardenSlotMap(d) {
      if (!d.garden || typeof d.garden !== 'object') d.garden = {};
      if (!d.garden.slots || typeof d.garden.slots !== 'object') d.garden.slots = {};
      // 每个园都要有独立桶：溪畔花圃 creek 是新加的，旧存档 / 默认值只有 flower、tree、grove，
      // 拖拽保存时少一个桶就会在 Object.entries(undefined) 上直接抛错。
      for (const kind of Object.keys(GARDEN_KINDS)) {
        if (!d.garden.slots[kind] || typeof d.garden.slots[kind] !== 'object') d.garden.slots[kind] = {};
      }
      return d.garden.slots;
    }

    /** 一格只能放一株；把另一株从同一格挤掉，避免旧存档里的重复格冲突。 */
    function putGardenSlot(d, tab, key, slot) {
      const bucket = gardenSlotMap(d)[tab];
      for (const [otherKey, otherSlot] of Object.entries(bucket)) {
        if (otherKey !== key && Number(otherSlot) === Number(slot)) delete bucket[otherKey];
      }
      bucket[key] = Number(slot);
    }


    refs.toCatalog.addEventListener('click', () => {
      if (ctx.registry.isEnabled('catalog')) ctx.registry.activate('catalog');
    });

    refs.giftBtn.addEventListener('click', () => {
      const state = giftClaimState({
        collection: (ctx.data.garden && ctx.data.garden.collection) || [],
        season: seasonOf(),
        lastDate: ctx.data.garden && ctx.data.garden.gift && ctx.data.garden.gift.lastDate,
      });
      if (!state.canClaim) {
        const reasonText = state.reason === 'claimed' ? '今天的礼物已经领过了，明天再来'
          : state.reason === 'no-season' ? '当季还没有已解锁的植物，先去种一棵吧'
            : '还没有解锁任何非特殊植物，先去种一棵吧';
        ctx.toast(reasonText, 2800);
        return;
      }
      const store = ctx.store;
      if (!store) {
        ctx.toast('数据还没准备好，稍后再试一次', 2400);
        return;
      }
      const res = maybeShowDailyGift({ store, registry: ctx.registry });
      if (res.shown) return;
      if (res.reason === 'dialog-busy') ctx.toast('先把当前的弹窗关掉，再领礼物', 2400);
      else if (res.reason === 'already') ctx.toast('今天的礼物已经领过了，明天再来', 2400);
      else if (res.reason === 'no-season') ctx.toast('当季还没有已解锁的植物', 2400);
      else if (res.reason === 'no-unlocked') ctx.toast('还没有解锁任何非特殊植物', 2400);
      else ctx.toast('礼物盒暂时没打开，稍后再试一次', 2400);
    });

    refs.challengeBtn.addEventListener('click', () => {
      openChallengeCenterDialog(ctx, { onRefresh: render });
    });

    // 刚长成的那一棵：收获卡一直保留到用户点“收下它”
    let celebrate = null;
    // 离开小森林时如果卡还没收，先暂存；下次打开继续展示，不把收获吞掉
    stashCard = () => { if (celebrate) pendingMature = celebrate; };

    ctx.on('garden:matured', ({ speciesId, harvest }) => {
      celebrate = { speciesId, harvest: harvest || null };
      render();
    });

    if (pendingMature) {
      celebrate = pendingMature;
      pendingMature = null;
    }

    function dismissCelebrate() {
      if (!celebrate) return;
      celebrate = null;
      render();
    }

    /**
     * 同一张主卡复用同一个 DOM：每分钟刷新、数据小变动时只更新文字和进度，
     * 不重建 .hero-img，避免 CSS 动画播完后被下一轮刷新拉回第一帧。
     * 只有物种、阶段、收获/休息状态真正变化时，key 才会变。
     */
    function paintHero(key, build) {
      if (refs.hero.dataset.heroKey === key) return false;
      clear(refs.hero);
      build();
      refs.hero.dataset.heroKey = key;
      return true;
    }

    /**
     * 每日礼物按钮：状态只由「今天是否已领 / 有没有可领的非特殊植物」决定。
     * 单类型时顺便把规则说清楚，避免用户以为是随机没抽到。
     */
    function renderGiftButton(garden) {
      const state = giftClaimState({
        collection: garden.collection || [],
        season: seasonOf(),
        lastDate: garden.gift && garden.gift.lastDate,
      });
      let text = '领取礼物';
      let hint = '';
      if (state.reason === 'claimed') {
        text = '今天已领取';
        hint = '明天还会有一个新的礼物盒';
      } else if (state.reason === 'no-unlocked') {
        text = '暂无可领';
        hint = '还没有解锁任何非特殊植物';
      } else if (state.reason === 'no-season') {
        text = '当季暂无可领';
        hint = '当季还没有已解锁的植物';
      } else if (state.only === 'flower') {
        hint = '只解锁了花草，今天只会出花草';
      } else if (state.only === 'tree') {
        hint = '只解锁了树木，今天只会出树木';
      } else {
        hint = '花草、树木都可能出现';
      }
      refs.giftBtn.disabled = !state.canClaim;
      refs.giftBtnText.textContent = text;
      refs.giftBtn.title = hint;
      refs.giftHint.textContent = hint;
    }

    /** 挑战按钮：角标只统计新挑战中心的可领档位与待处理奖励。 */
    function renderChallengeButton() {
      const overview = challengeCenterOverview(ctx.data, Date.now());
      const claimable = overview.reduce((n, item) => n + item.tiers.filter((t) => t.claimable).length, 0);
      const pending = ((ctx.data.garden && ctx.data.garden.challenges
        && ctx.data.garden.challenges.pending) || []).flat().filter(Boolean).length;
      const badge = claimable + pending;
      refs.challengeBadge.hidden = badge === 0;
      refs.challengeBadge.textContent = badge > 9 ? '9+' : String(badge);
      refs.challengeBtn.classList.toggle('is-ready', badge > 0);
      const parts = [];
      if (claimable) parts.push(claimable + ' 个档位可领');
      if (pending) parts.push(pending + ' 项待处理');
      refs.challengeBtn.title = parts.length ? '挑战中心 · ' + parts.join(' · ') : '打开挑战中心';
    }

    function render() {
      settle(ctx);
      ensureSeed(ctx);

      const data = ctx.data;
      const garden = data.garden || { daily: null, current: null, collection: [], restUntil: 0, restSpeciesId: '' };
      syncGardenMotion();
      const all = totalStats(data);
      const current = garden.current ? plantById(garden.current.speciesId) : null;
      const totalStrains = (garden.collection || []).reduce((n, x) => n + (Number(x.count) || 1), 0);

      refs.totalMin.textContent = String(all.minutes);
      refs.collected.textContent = String(garden.collection.length) + '/' + PLANTS.length;
      const liveCurrent = current ? growLive(garden.current, inFlightBonus(garden.current, ctx.timer)) : null;
      refs.growing.textContent = liveCurrent ? String(liveCurrent.minutes) : '—';
      refs.growingUnit.textContent = current ? '分钟' : '';
      refs.streak.textContent = String(streakDays(data));
      renderGiftButton(garden);
      renderChallengeButton();
      renderSeedPacks(garden);

      refs.footNote.textContent = '全图鉴共 ' + PLANTS.length + ' 种，已种 ' + totalStrains + ' 株。'
        + '种下后按卡上的限时天数完成，超时会回到土里；收下这株后土地立刻空出来，可以接着种下一株。';
      refs.toCatalog.hidden = !ctx.registry.isEnabled('catalog');

      if (celebrate) {
        const plant = plantById(celebrate.speciesId);
        if (plant) { renderCelebrate(plant, celebrate.harvest); renderRecent(garden); if (!skipGardenRender) renderGarden(garden); return; }
      }
      if (current) renderGrowing(garden.current, plantById(garden.current.speciesId));
      else renderSeed(ctx);
      renderRecent(garden);
      if (!skipGardenRender) renderGarden(garden);
    }

    /** 最近长成的四棵：让页面下半部分有事可看，也能直接跳图鉴 */
    function renderRecent(garden) {
      const collection = garden.collection || [];
      clear(refs.recent);
      if (!collection.length) {
        refs.recentWrap.hidden = true;
        return;
      }
      refs.recentWrap.hidden = false;
      const recent = collection.slice().sort((a, b) => (b.lastAt || b.firstAt || 0) - (a.lastAt || a.firstAt || 0)).slice(0, 4);
      const totalStrains = collection.reduce((n, x) => n + (Number(x.count) || 1), 0);
      refs.recentHint.textContent = '共 ' + collection.length + ' 种 · ' + totalStrains + ' 株 · 长成会收进图鉴';

      for (const item of recent) {
        const plant = plantById(item.speciesId);
        if (!plant) continue;
        const daysAgo = localDayDiff(item.lastAt || item.firstAt || Date.now());
        const when = daysAgo <= 0 ? '今天' : daysAgo === 1 ? '昨天' : daysAgo + ' 天前';
        const count = Number(item.count) || 1;
        const node = el('div', { class: 'recent-item', title: plant.name + ' · ' + when }, [
          el('div', { class: 'recent-art' }, [
            el('img', { src: plant.art, alt: plant.name, loading: 'lazy' }),
          ]),
          el('div', { class: 'recent-meta' }, [
            el('span', { class: 'recent-name', text: plant.name }),
            el('span', { class: 'recent-when', text: when + ' · 第 ' + count + ' 株 · ' + humanDuration(item.totalMin || 0) }),
          ]),
        ]);
        if (ctx.registry.isEnabled('catalog')) {
          node.addEventListener('click', () => ctx.registry.activate('catalog'));
        }
        refs.recent.append(node);
      }
    }

    function renderGarden(garden) {
      const ui = (ctx.data.settings && ctx.data.settings.ui) || {};
      const tab = GARDEN_TAB_IDS.includes(ui.gardenTab) ? ui.gardenTab : 'flower';
      const tabSpec = gardenTabOf(tab);
      const tabType = tabSpec.type;
      const typeLabel = TYPE_NAME[tabType] || '植物';
      if (gardenPickCycle && gardenPickCycle.tab !== tab) gardenPickCycle = null;
      const limit = tabSpec.limit;
      const label = tabSpec.name;
      // 场景高度写在 class 上（树林花园 600px），必须在量尺寸之前挂好，否则第一次进来会用旧高度算格子。
      // 注意：className 赋值会清掉暂停态；签名未变时本函数会提前返回，必须在赋值时一并保留。
      refs.gardenScene.className = 'garden-scene is-' + tab + (gardenMotionEnabled() ? '' : ' is-motion-off');
      const collection = garden.collection || [];
      const layout = garden.layout && typeof garden.layout === 'object' ? garden.layout : {};
      const countById = new Map();
      for (const item of collection) countById.set(item.speciesId, Math.max(1, Number(item.count) || 1));

      const items = collection
        .map((item) => ({ item, plant: plantById(item.speciesId) }))
        .filter(({ plant }) => plant && plant.type === tabType)
        .map(({ item, plant }) => ({
          plant,
          count: Math.max(1, Number(item.count) || 1),
          lastAt: Number(item.lastAt || item.firstAt) || 0,
        }))
        .sort((a, b) => b.count - a.count || b.lastAt - a.lastAt || a.plant.name.localeCompare(b.plant.name, 'zh-Hans-CN'));

      const totalInGarden = items.reduce((n, x) => n + x.count, 0);
      const allByKey = new Map();
      for (const entry of items) {
        for (let i = 0; i < entry.count; i++) {
          const key = entry.plant.id + '#' + i;
          allByKey.set(key, { plant: entry.plant, key });
        }
      }

      // 摆放列表按园独立：garden.placed[tab] 才是这座园里种了什么。
      // 但同类型的几座园共用一间仓库，所以「第 N 株」只能落在其中一座园：
      // 三株玫瑰可以两株在花草花园、一株在溪畔花圃，绝不能两边各三株。
      const keyIsKnown = (key) => {
        if (typeof key !== 'string') return false;
        const parts = key.split('#');
        if (parts.length !== 2 || !/^\d{1,4}$/.test(parts[1])) return false;
        const count = countById.get(parts[0]);
        const plant = plantById(parts[0]);
        return Boolean(count) && Boolean(plant) && Number(parts[1]) < count;
      };
      const placedSource = garden.placed && typeof garden.placed === 'object' ? garden.placed : null;
      const rawPlaced = placedSource && Array.isArray(placedSource[tab]) ? placedSource[tab] : null;
      // 兜底：万一存档早于 placed（理论上 model 已迁移），退回旧 decor 里属于本园类型的部分。
      const decorFallback = Array.isArray(garden.decor) ? garden.decor : [];
      const candidateKeys = rawPlaced || decorFallback;
      const selectedKeys = [];
      const selectedSet = new Set();
      for (const key of candidateKeys) {
        if (selectedKeys.length >= limit) break;
        if (!keyIsKnown(key) || selectedSet.has(key)) continue;
        const plant = plantById(key.split('#')[0]);
        if (!plant || plant.type !== tabType) continue;
        selectedSet.add(key);
        selectedKeys.push(key);
      }

      const sameTypeTabs = GARDEN_TABS.filter((spec) => spec.type === tabType);
      // 同类型其它园里已经摆着的株：这些 key 在本园不能再摆一次（共用一间仓库）。
      const siblingKeys = new Set();
      if (placedSource) {
        for (const spec of sameTypeTabs) {
          if (spec.id === tab) continue;
          const list = placedSource[spec.id];
          if (!Array.isArray(list)) continue;
          for (const key of list) siblingKeys.add(key);
        }
      }
      const ownedBySibling = (key) => siblingKeys.has(key);
      const tabEntries = selectedKeys
        .map((key) => allByKey.get(key))
        .filter(Boolean);
      // 切到另一个花园时，上一个花园的选中株不应留下高亮；数据层直接切标签也按这里兜底。
      if (gardenSelected && !tabEntries.some((entry) => entry.key === gardenSelected)) {
        gardenSelected = '';
      }
      const placedHere = tabEntries.length;
      // 仓库文案跟着园类型走：同类型的几座园共用一个仓库，文案里点明数量。
      if (refs.gardenWarehouseLabel) refs.gardenWarehouseLabel.textContent = typeLabel + '仓库';
      if (refs.gardenWarehouseHint) {
        const sameCount = sameTypeTabs.length;
        refs.gardenWarehouseHint.textContent = sameCount > 1
          ? '共' + sameCount + '座' + typeLabel + '花园，共用这一间仓库；拖到花园里种植，拖回这里收回'
          : '拖到花园里种植；把花园里的植物拖回这里即可收回';
      }

      // 贴图固定尺寸，土地也固定大小；植物多时允许重叠，绝不把花园卡拉高。
      const baseW = GARDEN_ART_W[tab] || GARDEN_ART_W.flower;
      const sceneW = Math.max(1, refs.gardenScene.clientWidth || 1000);
      const sceneH = Math.max(1, refs.gardenScene.clientHeight || 420);
      // 数据没变就别重建 DOM：每分钟刷新只更新时间文案时，植物的摇摆节点必须原地保留。
      // 槽位和窗口尺寸也要进签名，拖拽、缩放窗口或换花园后仍会正常重排。
      const savedSlots = garden.slots && garden.slots[tab] && typeof garden.slots[tab] === 'object'
        ? garden.slots[tab] : {};
      const gardenSceneSignature = [
        tab,
        sceneW,
        sceneH,
        items.map((it) => it.plant.id + ':' + it.count).join(','),
        selectedKeys.map((key) => {
          const legacy = layout[key] || {};
          return key + '@' + String(savedSlots[key] == null ? '' : savedSlots[key])
            + '@' + String(legacy.x == null ? '' : legacy.x) + ',' + String(legacy.y == null ? '' : legacy.y);
        }).join('|'),
      ].join('~');
      if (refs.gardenScene.dataset.gardenSignature === gardenSceneSignature) return;
      refs.gardenScene.dataset.gardenSignature = gardenSceneSignature;

      const geometry = gardenGridGeometry(tab, sceneW, sceneH);
      const spec = GARDEN_GRID[tab] || GARDEN_GRID.flower;
      const gridLabel = spec.cols + ' 列 × ' + spec.rows + ' 排 = ' + geometry.total + ' 格';

      // 先读已保存的六边形格，再处理旧存档的 x/y：旧株按最近格迁移，新株用稳定哈希落到空格。
      const savedSlotSource = garden.slots && garden.slots[tab] && typeof garden.slots[tab] === 'object'
        ? garden.slots[tab]
        : {};
      const keyToSlot = new Map();
      const slotToKey = new Map();
      const assignSlot = (key, slot) => {
        const n = Number(slot);
        if (!Number.isInteger(n) || n < 0 || n >= geometry.total || slotToKey.has(n)) return false;
        keyToSlot.set(key, n);
        slotToKey.set(n, key);
        return true;
      };
      for (const entry of tabEntries) {
        const saved = Number(savedSlotSource[entry.key]);
        if (Number.isInteger(saved)) assignSlot(entry.key, saved);
      }
      const nearestFreeByPercent = (xPct, bottomPct) => {
        let best = null;
        let bestD = Infinity;
        for (const cell of geometry.cells) {
          if (slotToKey.has(cell.slot)) continue;
          const x = cell.cx / sceneW * 100;
          const bottom = 100 - cell.cy / sceneH * 100;
          const d = (x - xPct) * (x - xPct) + (bottom - bottomPct) * (bottom - bottomPct);
          if (d < bestD) { bestD = d; best = cell.slot; }
        }
        return best;
      };
      for (const entry of tabEntries) {
        if (keyToSlot.has(entry.key)) continue;
        const saved = layout[entry.key];
        const x = saved ? Number(saved.x) : NaN;
        const bottom = saved ? Number(saved.y) : NaN;
        let slot = null;
        if (Number.isFinite(x) && Number.isFinite(bottom)) {
          slot = nearestFreeByPercent(x, bottom);
        }
        if (slot == null) {
          const start = stableHash(entry.key) % geometry.total;
          for (let i = 0; i < geometry.total; i++) {
            const candidate = (start + i) % geometry.total;
            if (!slotToKey.has(candidate)) { slot = candidate; break; }
          }
        }
        if (slot != null) assignSlot(entry.key, slot);
      }

      refs.gardenName.textContent = label;
      refs.gardenSub.textContent = items.length
        ? items.length + ' 种 · 本花园 ' + placedHere + ' / ' + limit + ' 株'
        : '等待第一株';
      syncGardenMotion();
      refs.gardenScene.setAttribute('aria-label', label + '，六边形种植格 ' + gridLabel
        + (placedHere ? '，已摆 ' + placedHere + ' 株，可拖动植物到空格' : '，当前没有摆放植物'));
      clear(refs.gardenScene);

      // 网格先铺在植物下面：空格显示浅透明白色六边形和中心加号，已种植格只留淡淡的格子。
      const occupiedSlots = new Set(slotToKey.keys());
      const gridNode = svg(gardenGridMarkup(geometry, occupiedSlots), {
        class: 'garden-grid',
        viewBox: '0 0 ' + sceneW + ' ' + sceneH,
        preserveAspectRatio: 'none',
        'aria-hidden': 'true',
      });
      refs.gardenScene.append(gridNode);

      function plotNode(slot) {
        const n = Number(slot);
        return Number.isInteger(n) ? gridNode.querySelector('[data-slot="' + n + '"]') : null;
      }
      function highlightSlot(slot) {
        gridNode.querySelectorAll('.garden-plot.is-target').forEach((node) => node.classList.remove('is-target'));
        const plot = plotNode(slot);
        if (plot) plot.classList.add('is-target');
      }
      function setSlotPlanted(slot, planted) {
        const plot = plotNode(slot);
        if (plot) plot.classList.toggle('is-planted', !!planted);
      }
      function slotPoint(slot) {
        const cell = geometry.bySlot.get(Number(slot));
        if (!cell) return null;
        // 和 renderGarden 用同一套落点：树/树林的立绘要往下压半格，否则拖放完又弹回「悬在格子上方」。
        const sink = tabType === 'flower' ? 0 : cell.h * 0.52;
        return {
          slot: cell.slot,
          cell,
          x: cell.cx / sceneW * 100,
          y: 100 - (cell.cy + sink) / sceneH * 100,
        };
      }
      // 指针最近的空格；exceptKey 是正在拖动的那株，它原来的格子仍然可以放回。
      // 已种植的格子永远不能放第二株：花园里两株植物不交换位置，仓库补种也不会覆盖原有植物。
      function rawCellAt(clientX, clientY) {
        const rect = refs.gardenScene.getBoundingClientRect();
        if (!rect.width || !rect.height) return null;
        const px = clientX - rect.left;
        const py = clientY - rect.top;
        let best = null;
        let bestD = Infinity;
        for (const cell of geometry.cells) {
          const dx = cell.cx - px;
          const dy = cell.cy - py;
          const d = dx * dx + dy * dy;
          if (d < bestD) { bestD = d; best = cell; }
        }
        if (!best) return null;
        const nx = (px - best.cx) / Math.max(1, best.w * 0.55);
        const ny = (py - best.cy) / Math.max(1, best.h * 0.55);
        return nx * nx + ny * ny <= 1 ? best : null;
      }
      function occupiedAt(clientX, clientY, exceptKey) {
        const cell = rawCellAt(clientX, clientY);
        const occupant = cell ? slotToKey.get(cell.slot) : null;
        return !!(occupant && occupant !== exceptKey);
      }
      function nearestSlot(clientX, clientY, exceptKey) {
        if (occupiedAt(clientX, clientY, exceptKey)) return null;
        const rect = refs.gardenScene.getBoundingClientRect();
        if (!rect.width || !rect.height) return null;
        const px = clientX - rect.left;
        const py = clientY - rect.top;
        let best = null;
        let bestD = Infinity;
        for (const cell of geometry.cells) {
          const occupant = slotToKey.get(cell.slot);
          if (occupant && occupant !== exceptKey) continue;
          const dx = cell.cx - px;
          const dy = cell.cy - py;
          const d = dx * dx + dy * dy;
          if (d < bestD) { bestD = d; best = cell.slot; }
        }
        return best == null ? null : slotPoint(best);
      }

      // 仓库拖进花园时一次保存“本园摆放列表 + 格子”，避免两次渲染之间位置丢失。
      // 列表只受本园格子数约束（花草 160 / 树木 60 / 树林 60），仓库本身不设上限。
      function capDecor(nextKeys, keepKey) {
        const out = [];
        const seen = new Set();
        for (const key of nextKeys) {
          if (out.length >= limit) break;
          if (!keyIsKnown(key) || seen.has(key)) continue;
          const plant = plantById(key.split('#')[0]);
          if (!plant || plant.type !== tabType) continue;
          seen.add(key);
          out.push(key);
        }
        // 刚拖进来那一株一定要留下：满园时它可能排在列表尾部被截掉。
        if (keepKey && !out.includes(keepKey) && keyIsKnown(keepKey)) {
          const plant = plantById(keepKey.split('#')[0]);
          if (plant && plant.type === tabType) {
            if (out.length >= limit) out.pop();
            out.push(keepKey);
          }
        }
        return out;
      }

      // decor 退化为四园列表的并集，留给旧存档字段和分享图读。
      // 写盘前再查一次：同类型的别的园如果已经摆了这一株，就不许在本园重复落位。
      function saveDecor(nextKeys, placeAt, removeKey) {
        const placeKey = placeAt && placeAt.key;
        ctx.save('garden:decor', (d) => {
          if (!d.garden || typeof d.garden !== 'object') d.garden = {};
          if (!d.garden.placed || typeof d.garden.placed !== 'object') d.garden.placed = {};
          let blocked = false;
          if (placeKey) {
            for (const spec of sameTypeTabs) {
              if (spec.id === tab) continue;
              const list = d.garden.placed[spec.id];
              if (Array.isArray(list) && list.includes(placeKey)) { blocked = true; break; }
            }
          }
          const source = blocked ? nextKeys.filter((key) => key !== placeKey) : nextKeys;
          const next = capDecor(source, blocked ? null : placeKey);
          d.garden.placed[tab] = next.slice();
          d.garden.decor = Object.keys(GARDEN_KINDS)
            .flatMap((kind) => d.garden.placed[kind] || []);
          if (!d.garden.slots || typeof d.garden.slots !== 'object') d.garden.slots = {};
          if (!d.garden.slots[tab] || typeof d.garden.slots[tab] !== 'object') d.garden.slots[tab] = {};
          if (removeKey && d.garden.slots[tab][removeKey] != null) delete d.garden.slots[tab][removeKey];
          if (!blocked && placeAt && placeKey && next.includes(placeKey)) {
            const slot = Number(placeAt.slot);
            if (Number.isInteger(slot) && slot >= 0 && slot < geometry.total) {
              putGardenSlot(d, tab, placeKey, slot);
            }
          }
        });
      }

      function renderWarehouse() {
        refs.gardenWarehouseCount.textContent = '已摆 ' + placedHere + ' / ' + limit + ' 株'
          + (items.length ? ' · ' + typeLabel + '仓库共 ' + totalInGarden + ' 株' : '');
        clear(refs.gardenWarehouseList);
        if (!items.length) {
          refs.gardenWarehouseList.append(el('span', { class: 'garden-stock-empty', text: '还没有收进图鉴的' + typeLabel + '。' }));
          return;
        }
        for (const entry of items) {
          const keys = [];
          for (let i = 0; i < entry.count; i++) keys.push(entry.plant.id + '#' + i);
          // 已摆 = 本园 + 同类型其它园里已经落位的株数：共用一间仓库，额度不按园各算一份。
          const placed = keys.filter((key) => selectedSet.has(key) || siblingKeys.has(key)).length;
          const full = placedHere >= limit;
          const canPlant = placed < entry.count && !full;
          const hintText = full ? '花园已摆满' : (canPlant ? '拖动种植' : '已全部摆出');

          const stock = el('article', {
            class: 'garden-stock' + (canPlant ? ' is-draggable' : ' is-complete'),
            draggable: canPlant ? 'true' : 'false',
            title: canPlant ? '拖到六边形种植格里决定种植位置' : hintText,
            'aria-label': entry.plant.name + '，共 ' + entry.count + ' 株，已摆 ' + placed + ' 株，' + hintText,
          }, [
            el('img', { class: 'garden-stock-art', src: entry.plant.art, alt: '', loading: 'lazy', draggable: 'false' }),
            el('div', { class: 'garden-stock-meta' }, [
              el('strong', { class: 'garden-stock-name', text: entry.plant.name }),
              el('span', { class: 'garden-stock-num', text: '共 ' + entry.count + ' 株 · 已摆 ' + placed }),
              el('span', { class: 'garden-stock-hint', text: hintText }),
            ]),
          ]);

          stock.addEventListener('dragstart', (event) => {
            if (!canPlant) {
              event.preventDefault();
              return;
            }
            const key = keys.find((candidate) => !selectedSet.has(candidate) && !siblingKeys.has(candidate));
            if (!key) {
              event.preventDefault();
              return;
            }
            gardenStockDrag = { key, plant: entry.plant };
            stock.classList.add('is-picked');
            refs.gardenWarehouse.classList.add('is-picking');
            if (event.dataTransfer) {
              event.dataTransfer.effectAllowed = 'copy';
              try { event.dataTransfer.setData('text/plain', key); } catch (_) {}
            }
          });
          stock.addEventListener('dragend', () => {
            gardenStockDrag = null;
            stock.classList.remove('is-picked');
            hideGardenGhost();
            refs.gardenWarehouse.classList.remove('is-picking', 'is-dropping');
          });

          refs.gardenWarehouseList.append(stock);
        }
      }

      // 仓库拖拽需要知道当前花园的格子、边界和保存入口；空花园也必须可接收拖放。
      gardenView = {
        tab,
        typeLabel,
        selectedKeys,
        ownedBySibling,
        saveDecor,
        placedHere,
        limit,
        baseW,
        geometry,
        grid: gridNode,
        keyToSlot,
        slotToKey,
        slotPoint,
        nearestSlot,
        occupiedAt,
        highlightSlot,
        setSlotPlanted,
        sceneW,
        sceneH,
      };
      refs.gardenWarehouse.classList.remove('is-drop-target', 'is-dropping');

      renderWarehouse();

      if (!items.length) {
        refs.gardenScene.append(el('div', { class: 'garden-empty' }, [
          el('span', { class: 'garden-empty-art', html: icon(tabType === 'flower' ? 'leaf' : 'tree') }),
          el('strong', { text: label + '还空着' }),
          el('span', { text: '专注长成第一株' + typeLabel + '后，它会先进植物仓库。' }),
        ]));
        refs.gardenNote.textContent = '种植格：' + gridLabel + '，六边形中间有 + 的是可种植位置；背景里的花丛和树林不铺格子。\n'
          + '操作：专注长成后植物先进仓库，再把仓库卡片拖到带 + 的格子里。';
        return;
      }

      if (!tabEntries.length) {
        refs.gardenScene.append(el('div', { class: 'garden-empty' }, [
          el('span', { class: 'garden-empty-art', html: icon(tabType === 'flower' ? 'leaf' : 'tree') }),
          el('strong', { text: '这个花园还没摆植物' }),
          el('span', { text: '仓库里有 ' + totalInGarden + ' 株' + typeLabel + '，把仓库里的植物拖到这里就能种下。' }),
        ]));
        refs.gardenNote.textContent = '这个花园还没摆植物：仓库里有 ' + totalInGarden + ' 株' + typeLabel + '。\n'
          + '操作：从仓库拖动一株到带 + 的六边形格子里，松手就种下；空园也能直接接收拖放。';
        return;
      }

      const layer = el('div', { class: 'garden-layer' });
      tabEntries.forEach((entry) => {
        const slot = keyToSlot.get(entry.key);
        const cell = geometry.bySlot.get(slot);
        if (!cell) return;
        const x = cell.cx / sceneW * 100;
        // 树/树林的立绘底部自带一段留白，站在格子中心会像悬在格子上方；
        // 往下压半格，让树干根部落进六边形里（花草立绘本来就贴底，不动）
        const sink = tabType === 'flower' ? 0 : cell.h * 0.52;
        const bottom = 100 - (cell.cy + sink) / sceneH * 100;
        // 按排分层：越靠下的排 z 越大，因此站在前面的植物会压住上一排的叶片。
        const z = 10 + cell.row * 10;
        // 负延迟 = 从循环中间开始：每株相位不同，节点重建时也不会先停 0–5 秒再从头摆。
        const swayPhase = (performance.now() + (stableHash(entry.key) % GARDEN_SWAY_MS)) % GARDEN_SWAY_MS;
        const swayDelay = (-(swayPhase / 1000)).toFixed(2);
        const node = el('div', {
          class: 'garden-plant is-' + tab,
          dataset: { plantKey: entry.key, slot: String(slot), rowZ: String(z) },
          style: 'left:' + x.toFixed(2) + '%;bottom:' + bottom.toFixed(2) + '%;z-index:' + z
            + ';--w:' + baseW.toFixed(1) + 'px;--delay:' + swayDelay + 's',
          title: entry.plant.name + ' · 第 ' + (Number(entry.key.split('#')[1]) + 1) + ' 株 · 拖动会吸附到最近的空格',
          'aria-label': entry.plant.name + '，第 ' + (Number(entry.key.split('#')[1]) + 1) + ' 株，可拖动到空格',
        }, [
          el('img', {
            src: entry.plant.art,
            alt: '',
            decoding: 'async',
            draggable: 'false',
          }),
        ]);
        if (gardenSelected === entry.key) {
          node.classList.add('is-selected');
          node.style.zIndex = '10000';
        }
        layer.append(node);
      });

      refs.gardenScene.append(layer);
      refs.gardenScene.append(el('div', { class: 'garden-vignette', 'aria-hidden': 'true' }));
      refs.gardenNote.textContent = '摆放：花园按六边形种植格划分，' + gridLabel + '；一格一株，前后排交错，越靠下的排越靠前，植物贴图重叠也不会盖住下层格位；背景里有花丛和树林的区域不铺格子。\n'
        + '操作：从仓库把植物拖到带 + 的格子；在花园里拖动只会吸附到最近的空格，已经种了植物的格子不能再放第二株，也不会和别的植物交换位置；拖回仓库即可收回。植物重叠时，在同一位置 2 秒内连续点击，或按住 Alt 点击，可切到下一层；选中的那株会高亮，点空白格可取消选中。';
    }

    function gardenNodeByKey(key) {
      const nodes = refs.gardenScene.querySelectorAll('.garden-plant');
      for (const node of nodes) {
        if (node.dataset.plantKey === key) return node;
      }
      return null;
    }

    function clearGardenSelection() {
      gardenSelected = '';
      // 清掉所有植株的临时置顶，而不只是带 is-selected 的那一株：
      // 切花园、空园早退等路径可能已经移除高亮类，但 z 还停在 10000。
      refs.gardenScene.querySelectorAll('.garden-plant').forEach((node) => {
        node.classList.remove('is-selected');
        if (node.dataset.rowZ) node.style.zIndex = node.dataset.rowZ;
      });
    }

    /** 高亮刚选中的植株，直到点选另一株或切到另一个花园；同一株重复选中时重播一次脉动。 */
    function markGardenSelected(key) {
      const node = key ? gardenNodeByKey(key) : null;
      if (!node) return;
      gardenSelected = key;
      refs.gardenScene.querySelectorAll('.garden-plant').forEach((item) => {
        item.classList.remove('is-selected');
        if (item.dataset.rowZ) item.style.zIndex = item.dataset.rowZ;
      });
      // 先移除再强制读一次布局，保证同一株连续点击时高亮动画能重新播放。
      void node.offsetWidth;
      node.classList.add('is-selected');
      // 选中是临时置顶：松手后仍可按排恢复，不破坏“下排在最前面”的默认层级。
      node.style.zIndex = '10000';
    }

    /**
     * 取出指针下所有相交的植株，按绘制顺序从上层到下层排列。
     * 普通 closest() 只能拿到最上面一株，植物一多、贴图透明区域互相覆盖时，
     * 想选的下层植物就永远点不到。
     */
    function gardenHitsAt(e) {
      const out = [];
      const seen = new Set();
      const add = (node) => {
        if (node && refs.gardenScene.contains(node) && !seen.has(node) && node.dataset.plantKey) {
          seen.add(node);
          out.push(node);
        }
      };
      if (typeof document.elementsFromPoint === 'function') {
        for (const item of document.elementsFromPoint(e.clientX, e.clientY)) {
          add(item && item.closest ? item.closest('.garden-plant') : null);
        }
      }
      if (!out.length && e.target && e.target.closest) add(e.target.closest('.garden-plant'));
      // elementsFromPoint 的返回顺序不能完全替代 z-index：按真实层级重排，
      // 高层在前、同层时后渲染的在前，保证第一次点击选到的就是眼睛看到的最上层。
      const all = Array.from(refs.gardenScene.querySelectorAll('.garden-plant'));
      const order = new Map(all.map((node, index) => [node, index]));
      out.sort((a, b) => {
        const za = Number(a.style.zIndex) || 0;
        const zb = Number(b.style.zIndex) || 0;
        return (zb - za) || ((order.get(b) || 0) - (order.get(a) || 0));
      });
      return out;
    }

    /**
     * 指针按下时只确定“当前视觉最上层”，不在这里换层。
     * 换层留到 pointerup 且确认没有移动时执行：否则用户点选后立刻拖动，
     * 会把连续点击会话当成第二次点击，拖到下一层而不是按住的那一株。
     */
    function gardenPickTop(e) {
      const hits = gardenHitsAt(e);
      if (!hits.length) return null;
      const hitKeys = hits.map((node) => node.dataset.plantKey).filter(Boolean);
      if (!hitKeys.length) return null;
      const now = performance.now();
      const tab = gardenView ? gardenView.tab : 'flower';
      const sameSpot = !!gardenPickCycle
        && gardenPickCycle.tab === tab
        && now - gardenPickCycle.at <= 2000
        && Math.abs(e.clientX - gardenPickCycle.x) <= 8
        && Math.abs(e.clientY - gardenPickCycle.y) <= 8;
      const previousKeys = sameSpot
        ? gardenPickCycle.keys.filter((key) => !!gardenNodeByKey(key))
        : [];
      const keys = previousKeys.length ? previousKeys : hitKeys;
      const index = sameSpot ? gardenPickCycle.index : 0;
      return {
        node: hits[0],
        key: hitKeys[0],
        tab,
        x: e.clientX,
        y: e.clientY,
        at: now,
        cycle: {
          sameSpot,
          alt: !!e.altKey && keys.length > 1,
          keys,
          index,
        },
      };
    }

    function gardenPointerDown(e) {
      if (e.button !== undefined && e.button !== 0) return;
      const picked = gardenPickTop(e);
      if (!picked) {
        // 点空白格子 = 放弃当前选中；否则旧高亮会一直留着，用户会以为还选着上一株。
        gardenPickCycle = null;
        clearGardenSelection();
        return;
      }
      const { node, key, tab, cycle } = picked;
      e.preventDefault();
      gardenDrag = {
        node,
        key,
        tab,
        cycle,
        pointerId: e.pointerId,
        startLeft: node.style.left,
        startBottom: node.style.bottom,
        startZ: node.style.zIndex,
        rowZ: node.dataset.rowZ || node.style.zIndex,
        startClientX: e.clientX,
        startClientY: e.clientY,
        moved: false,
        targetSlot: null,
      };
      node.classList.add('is-dragging');
      node.style.zIndex = '10000';
      try { node.setPointerCapture(e.pointerId); } catch (_) {}
    }

    function gardenPointerMove(e) {
      if (!gardenDrag || e.pointerId !== gardenDrag.pointerId) return;
      if (e.cancelable) e.preventDefault();
      if (Math.abs(e.clientX - gardenDrag.startClientX) + Math.abs(e.clientY - gardenDrag.startClientY) > 4) {
        gardenDrag.moved = true;
        // 一旦确认是拖动，就结束连续点击会话：拖动只跟随按住的那一株，不参与换层。
        gardenPickCycle = null;
      }
      // 没超过阈值就还是一次点击：不要在视觉上把植株挪动，等下一次真正拖动再跟手。
      if (!gardenDrag.moved) return;
      // 只做视觉跟手，最终落点必须是六边形格；松手后由 nearestSlot 吸附。
      gardenDrag.node.style.transform = 'translateX(-50%) translate('
        + (e.clientX - gardenDrag.startClientX).toFixed(1) + 'px,'
        + (e.clientY - gardenDrag.startClientY).toFixed(1) + 'px)';
      const inWarehouse = pointInWarehouse(e);
      refs.gardenWarehouse.classList.toggle('is-drop-target', inWarehouse);
      const target = inWarehouse || !gardenView
        ? null
        : gardenView.nearestSlot(e.clientX, e.clientY, gardenDrag.key);
      gardenDrag.targetSlot = target ? target.slot : null;
      if (gardenView) gardenView.highlightSlot(gardenDrag.targetSlot);
    }

    function gardenPointerUp(e) {
      if (!gardenDrag || e.pointerId !== gardenDrag.pointerId) return;
      const { node, key, tab, startLeft, startBottom, startZ, rowZ, moved, cycle } = gardenDrag;
      gardenDrag = null;
      node.classList.remove('is-dragging');
      node.style.transform = '';
      refs.gardenWarehouse.classList.remove('is-drop-target');
      if (gardenView) gardenView.highlightSlot(null);
      // 只是点一下、没有真正移动：不写格子，只切换选中 / 重叠层级。
      if (!moved) {
        const baseKeys = cycle && cycle.keys && cycle.keys.length ? cycle.keys : [key];
        const keys = baseKeys.filter((item) => !!gardenNodeByKey(item));
        if (!keys.length) keys.push(key);
        const advance = !!(cycle && (cycle.sameSpot || cycle.alt));
        const index = advance
          ? ((cycle.alt ? 1 : cycle.index + 1) % keys.length)
          : 0;
        const pickedKey = keys[index] || key;
        gardenPickCycle = {
          tab,
          x: e.clientX,
          y: e.clientY,
          at: performance.now(),
          keys,
          index,
        };
        markGardenSelected(pickedKey);
        const name = (plantById(pickedKey.split('#')[0]) || {}).name || '植物';
        if (keys.length > 1 && advance) {
          ctx.toast('已选中「' + name + '」（' + (index + 1) + '/' + keys.length + '），同位置再点可继续切换', 2200);
        }
        return;
      }
      gardenPickCycle = null;
      // 拖到下方仓库上松手 = 收回仓库，不保留花园格子。
      if (pointInWarehouse(e) && gardenView) {
        if (gardenSelected === key) clearGardenSelection();
        gardenView.saveDecor(gardenView.selectedKeys.filter((item) => item !== key), null, key);
        const name = (plantById(key.split('#')[0]) || {}).name || '植物';
        ctx.toast('已把「' + name + '」收回仓库', 2200);
        return;
      }
      const target = gardenView ? gardenView.nearestSlot(e.clientX, e.clientY, key) : null;
      if (!target) {
        node.style.left = startLeft;
        node.style.bottom = startBottom;
        node.style.zIndex = startZ;
        node.dataset.rowZ = rowZ;
        ctx.toast(gardenView && gardenView.occupiedAt(e.clientX, e.clientY, key)
          ? '这一格已经有植物了，换一个空格'
          : '把植物拖到六边形种植格里再松手', 2200);
        return;
      }
      const oldSlot = Number(node.dataset.slot);
      const newSlot = target.slot;
      const newRowZ = 10 + target.cell.row * 10;
      node.style.left = target.x.toFixed(2) + '%';
      node.style.bottom = target.y.toFixed(2) + '%';
      node.dataset.slot = String(newSlot);
      node.dataset.rowZ = String(newRowZ);
      node.style.zIndex = '10000';
      if (gardenView) {
        const oldKey = gardenView.slotToKey.get(oldSlot);
        if (oldKey === key) gardenView.slotToKey.delete(oldSlot);
        gardenView.slotToKey.set(newSlot, key);
        gardenView.keyToSlot.set(key, newSlot);
        if (oldSlot !== newSlot) {
          gardenView.setSlotPlanted(oldSlot, false);
          gardenView.setSlotPlanted(newSlot, true);
        }
      }
      markGardenSelected(key);
      if (oldSlot !== newSlot) {
        // 只改格子数据，不重建花园；否则其他植株的 DOM 会全部换新，摇摆动画从头播放。
        skipGardenRender = true;
        try {
          ctx.save('garden:slot', (d) => {
            putGardenSlot(d, tab, key, newSlot);
          });
        } finally {
          skipGardenRender = false;
        }
        const name = (plantById(key.split('#')[0]) || {}).name || '植物';
        const where = '第 ' + (target.cell.row + 1) + ' 排第 ' + (target.cell.col + 1) + ' 格';
        ctx.toast('已把「' + name + '」放到' + where, 1800);
      }
    }

    /** pointercancel 不是一次有效放位：恢复原位，不写入格子，避免窗口失焦把植物甩到角落。 */
    function gardenPointerCancel(e) {
      if (!gardenDrag || e.pointerId !== gardenDrag.pointerId) return;
      const { node, startLeft, startBottom, startZ, rowZ } = gardenDrag;
      gardenDrag = null;
      gardenPickCycle = null;
      node.classList.remove('is-dragging');
      node.style.transform = '';
      node.style.left = startLeft;
      node.style.bottom = startBottom;
      node.style.zIndex = startZ;
      node.dataset.rowZ = rowZ;
      refs.gardenWarehouse.classList.remove('is-drop-target');
      if (gardenView) gardenView.highlightSlot(null);
    }

    // 收回区要宽容：仓库卡片本身，以及花园下边界以下的整条区域都算。
    // 花园 420/600px 高 + 窗口不高时，仓库经常被挤到可视区外，用户根本拖不到卡片上，
    // 之前“收不回仓库”就是因为落点判定只认卡片矩形。
    function pointInWarehouse(e) {
      const rect = refs.gardenWarehouse.getBoundingClientRect();
      const inBox = e.clientX >= rect.left && e.clientX <= rect.right
        && e.clientY >= rect.top && e.clientY <= rect.bottom;
      if (inBox) return true;
      const scene = refs.gardenScene.getBoundingClientRect();
      if (e.clientY <= scene.bottom + 4) return false;
      return e.clientX >= scene.left && e.clientX <= scene.right;
    }

    function gardenDropPoint(e) {
      if (!gardenView) return null;
      return gardenView.nearestSlot(e.clientX, e.clientY, null);
    }

    function hideGardenGhost() {
      if (gardenGhost) {
        gardenGhost.remove();
        gardenGhost = null;
      }
      if (gardenView) gardenView.highlightSlot(null);
    }

    // 从仓库拖出来时，在最近的空格里显示同尺寸半透明预览；落点就是这株的格子。
    function showGardenGhost(plant, point) {
      if (!gardenView) return;
      if (!gardenGhost || !refs.gardenScene.contains(gardenGhost)) {
        gardenGhost = el('div', { class: 'garden-plant garden-drop-ghost is-static', 'aria-hidden': 'true' }, [
          el('img', { alt: '', draggable: 'false' }),
        ]);
        refs.gardenScene.append(gardenGhost);
      }
      const img = gardenGhost.querySelector('img');
      if (img && img.getAttribute('src') !== plant.art) img.setAttribute('src', plant.art);
      gardenGhost.className = 'garden-plant garden-drop-ghost is-static is-' + plant.type;
      gardenGhost.style.setProperty('--w', gardenView.baseW + 'px');
      gardenGhost.style.left = point.x.toFixed(2) + '%';
      gardenGhost.style.bottom = point.y.toFixed(2) + '%';
      gardenGhost.style.zIndex = '10002';
      gardenView.highlightSlot(point.slot);
    }

    function gardenStockDragOver(e) {
      if (!gardenStockDrag || !gardenView) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      const point = gardenDropPoint(e);
      if (point) showGardenGhost(gardenStockDrag.plant, point);
      else {
        hideGardenGhost();
        gardenView.highlightSlot(null);
      }
    }

    function gardenStockDragLeave(e) {
      if (!gardenStockDrag) return;
      const next = e.relatedTarget;
      if (next && refs.gardenScene.contains(next)) return;
      hideGardenGhost();
    }

    function gardenStockDrop(e) {
      if (!gardenStockDrag || !gardenView) return;
      e.preventDefault();
      const drag = gardenStockDrag;
      const view = gardenView;
      const point = gardenDropPoint(e);
      gardenStockDrag = null;
      gardenPickCycle = null;
      hideGardenGhost();
      refs.gardenWarehouse.classList.remove('is-picking', 'is-dropping');
      refs.gardenWarehouse.classList.remove('is-drop-target');
      if (!point) return;
      if (view.ownedBySibling(drag.key)) {
        ctx.toast('这株「' + drag.plant.name + '」已经摆在另一座' + (view.typeLabel || '') + '花园里了，先把它收回来再摆到这里', 2600);
        return;
      }
      // 满园保护：不拒绝的话 capDecor 会悄悄挤掉列表末尾那株，用户会以为自己的植物丢了。
      if (view.placedHere >= view.limit) {
        ctx.toast('这座' + (view.typeLabel || '') + '花园已经摆满 ' + view.limit + ' 格了，先把一株收回来再种', 2600);
        return;
      }
      view.saveDecor([...view.selectedKeys, drag.key], { key: drag.key, slot: point.slot });
      ctx.toast('已种下「' + drag.plant.name + '」在第 ' + (point.cell.row + 1) + ' 排第 ' + (point.cell.col + 1) + ' 格', 2200);
    }

    refs.gardenScene.addEventListener('pointerdown', gardenPointerDown);
    refs.gardenScene.addEventListener('dragenter', gardenStockDragOver);
    refs.gardenScene.addEventListener('dragover', gardenStockDragOver);
    refs.gardenScene.addEventListener('dragleave', gardenStockDragLeave);
    refs.gardenScene.addEventListener('drop', gardenStockDrop);
    window.addEventListener('pointermove', gardenPointerMove, { passive: false });
    window.addEventListener('pointerup', gardenPointerUp);
    window.addEventListener('pointercancel', gardenPointerCancel);
    // 窗口宽度变化会改变贴图占场景的百分比；重算一次摆位，避免树木在窄窗口被左右裁掉。
    let gardenResizeTimer = 0;
    const onGardenResize = () => {
      if (!mounted) return;
      clearTimeout(gardenResizeTimer);
      gardenResizeTimer = setTimeout(() => {
        if (mounted && refresh) refresh();
      }, 120);
    };
    window.addEventListener('resize', onGardenResize);
    detachGardenDrag = () => {
      gardenDrag = null;
      gardenStockDrag = null;
      gardenPickCycle = null;
      hideGardenGhost();
      refs.gardenWarehouse.classList.remove('is-drop-target', 'is-picking', 'is-dropping');
      refs.gardenScene.removeEventListener('pointerdown', gardenPointerDown);
      refs.gardenScene.removeEventListener('dragenter', gardenStockDragOver);
      refs.gardenScene.removeEventListener('dragover', gardenStockDragOver);
      refs.gardenScene.removeEventListener('dragleave', gardenStockDragLeave);
      refs.gardenScene.removeEventListener('drop', gardenStockDrop);
      window.removeEventListener('pointermove', gardenPointerMove);
      window.removeEventListener('pointerup', gardenPointerUp);
      window.removeEventListener('pointercancel', gardenPointerCancel);
      window.removeEventListener('resize', onGardenResize);
      clearTimeout(gardenResizeTimer);
    };

    function switchGarden(dir) {
      const order = GARDEN_TAB_IDS;
      const ui = (ctx.data.settings && ctx.data.settings.ui) || {};
      const current = order.includes(ui.gardenTab) ? ui.gardenTab : 'flower';
      const next = order[(order.indexOf(current) + dir + order.length) % order.length];
      clearGardenSelection();
      gardenPickCycle = null;
      ctx.save('garden:switch', (d) => {
        if (!d.settings) d.settings = {};
        if (!d.settings.ui) d.settings.ui = {};
        d.settings.ui.gardenTab = next;
      });
    }

    let gardenShareBusy = false;

    function nextPaint() {
      return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }

    function roundRectPath(c, x, y, w, h, r) {
      const rr = Math.max(0, Math.min(r, w / 2, h / 2));
      c.beginPath();
      c.moveTo(x + rr, y);
      c.lineTo(x + w - rr, y);
      c.arcTo(x + w, y, x + w, y + rr, rr);
      c.lineTo(x + w, y + h - rr);
      c.arcTo(x + w, y + h, x + w - rr, y + h, rr);
      c.lineTo(x + rr, y + h);
      c.arcTo(x, y + h, x, y + h - rr, rr);
      c.lineTo(x, y + rr);
      c.arcTo(x, y, x + rr, y, rr);
      c.closePath();
    }

    function loadImageEl(src) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('分享图解码失败'));
        img.src = src;
      });
    }

    /** 花园页顶部那四张数据卡：累计专注 / 图鉴收集 / 这棵已累计 / 连续天数 */
    function readGardenShareStats() {
      const list = [];
      for (const card of root.querySelectorAll('.sum-card')) {
        const numEl = card.querySelector('.sum-num .num') || card.querySelector('.num');
        const unitEl = card.querySelector('.sum-num span');
        const labelEl = card.querySelector('.sum-label');
        const num = numEl ? String(numEl.textContent || '').trim() : '';
        const label = labelEl ? String(labelEl.textContent || '').trim() : '';
        if (!num || !label) continue;
        list.push({ num, unit: unitEl ? String(unitEl.textContent || '').trim() : '', label });
      }
      return list.slice(0, 4);
    }

    /** 分享图：上面一排数据卡，下面整块花园截图，圆角、同色底 */
    async function composeGardenShare(dataUrl) {
      const stats = readGardenShareStats();
      if (!stats.length) return dataUrl;
      const img = await loadImageEl(dataUrl);
      const pad = Math.max(26, Math.round(img.width * 0.022));
      const gap = Math.round(pad * 0.5);
      const tileH = Math.round(pad * 2.6);
      const tileGap = Math.round(pad * 0.42);
      const tileW = (img.width - tileGap * (stats.length - 1)) / stats.length;
      const radius = Math.round(pad * 0.78);
      const canvas = document.createElement('canvas');
      canvas.width = img.width + pad * 2;
      canvas.height = pad + tileH + gap + img.height + pad;
      const c = canvas.getContext('2d');
      const font = '"Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", system-ui, sans-serif';

      const bg = c.createLinearGradient(0, 0, 0, canvas.height);
      bg.addColorStop(0, '#f9fcf4');
      bg.addColorStop(1, '#edf4e7');
      c.fillStyle = bg;
      c.fillRect(0, 0, canvas.width, canvas.height);

      stats.forEach((item, i) => {
        const x = pad + i * (tileW + tileGap);
        const y = pad;
        const left = x + tileW * 0.13;
        c.save();
        roundRectPath(c, x, y, tileW, tileH, radius);
        c.fillStyle = 'rgba(255, 255, 255, 0.94)';
        c.shadowColor = 'rgba(52, 78, 56, 0.12)';
        c.shadowBlur = pad * 0.36;
        c.shadowOffsetY = pad * 0.1;
        c.fill();
        c.restore();
        roundRectPath(c, x, y, tileW, tileH, radius);
        c.strokeStyle = 'rgba(47, 78, 54, 0.13)';
        c.lineWidth = Math.max(1, Math.round(pad * 0.045));
        c.stroke();

        const numSize = Math.round(tileH * 0.33);
        const unitSize = Math.round(tileH * 0.155);
        const base = y + tileH * 0.53;
        c.textBaseline = 'alphabetic';
        c.textAlign = 'left';
        c.fillStyle = '#2f4b37';
        c.font = '700 ' + numSize + 'px ' + font;
        c.fillText(item.num, left, base);
        if (item.unit) {
          const numW = c.measureText(item.num).width;
          c.fillStyle = '#7f9078';
          c.font = '500 ' + unitSize + 'px ' + font;
          c.fillText(item.unit, left + numW + unitSize * 0.3, base);
        }
        c.fillStyle = '#7b8b78';
        c.font = '500 ' + Math.round(tileH * 0.16) + 'px ' + font;
        c.fillText(item.label, left, y + tileH * 0.81);
      });

      const iy = pad + tileH + gap;
      const ir = Math.round(radius * 0.9);
      c.save();
      roundRectPath(c, pad, iy, img.width, img.height, ir);
      c.clip();
      c.drawImage(img, pad, iy, img.width, img.height);
      c.restore();
      roundRectPath(c, pad, iy, img.width, img.height, ir);
      c.strokeStyle = 'rgba(47, 78, 54, 0.10)';
      c.lineWidth = Math.max(1, Math.round(pad * 0.04));
      c.stroke();

      return canvas.toDataURL('image/png');
    }

    /** 把整页截图按花园场景的视口坐标裁出来；比例用图片真实像素 / 窗口逻辑像素，兼容缩放 */
    function cropGardenShot(dataUrl, rect) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          try {
            const scaleX = img.naturalWidth / Math.max(1, window.innerWidth);
            const scaleY = img.naturalHeight / Math.max(1, window.innerHeight);
            const sx = Math.max(0, Math.round(rect.left * scaleX));
            const sy = Math.max(0, Math.round(rect.top * scaleY));
            const sw = Math.min(img.naturalWidth - sx, Math.max(1, Math.round(rect.width * scaleX)));
            const sh = Math.min(img.naturalHeight - sy, Math.max(1, Math.round(rect.height * scaleY)));
            if (sw <= 0 || sh <= 0) { reject(new Error('花园区域不可见')); return; }
            const canvas = document.createElement('canvas');
            canvas.width = sw;
            canvas.height = sh;
            canvas.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
            resolve(canvas.toDataURL('image/png'));
          } catch (err) {
            reject(err);
          }
        };
        img.onerror = () => reject(new Error('截图解码失败'));
        img.src = dataUrl;
      });
    }

    /** 花园分享：抓当前场景的真实画面，再加一枚标题角标，之后预览 / 保存 */
    async function shareGarden() {
      if (!mounted || gardenShareBusy) return;
      const ff = window.ff;
      if (!ff || typeof ff.capturePage !== 'function' || typeof ff.savePng !== 'function') {
        ctx.toast('当前环境不支持花园截图');
        return;
      }
      const scene = refs.gardenScene;
      const btn = refs.gardenShare;
      let stamp = null;
      gardenShareBusy = true;
      if (btn) btn.disabled = true;
      try {
        scene.scrollIntoView({ block: 'center' });
        await nextPaint();
        if (!mounted || !scene.isConnected) return;
        clearGardenSelection();
        const gardenName = (refs.gardenName.textContent || '我的花园').trim();
        const count = scene.querySelectorAll('.garden-plant').length;
        stamp = el('div', { class: 'garden-share-stamp', 'aria-hidden': 'true' }, [
          el('span', { class: 'garden-share-stamp-brand', text: 'TomaPlan' }),
          el('strong', { text: gardenName }),
          el('span', { text: fmtDay(Date.now()) + ' · ' + count + ' 株' }),
        ]);
        scene.classList.add('is-sharing');
        scene.append(stamp);
        await nextPaint();
        if (!mounted || !scene.isConnected) return;
        // capturePage 拿的是合成器上一帧，改样式后要等它真正画完，否则会截到带格子的旧画面
        await new Promise(r => setTimeout(r, 360));
        if (!mounted || !scene.isConnected) return;
        const rect = scene.getBoundingClientRect();
        if (rect.width < 40 || rect.height < 40) throw new Error('花园区域还没显示出来');
        const cap = await ff.capturePage();
        if (!cap || !cap.ok) throw new Error((cap && cap.error) || '截图失败');
        const dataUrl = await cropGardenShot(cap.dataUrl, rect);
        // 截图与裁剪期间用户可能已经切页；预览挂在 body 上，不能再追到新页面。
        if (!mounted || !scene.isConnected) return;
        const cardUrl = await composeGardenShare(dataUrl);
        if (!mounted || !scene.isConnected) return;
        openGardenSharePreview(cardUrl, gardenName);
      } catch (err) {
        if (mounted && scene.isConnected) {
          ctx.toast('花园截图失败：' + (err && err.message ? err.message : '请稍后再试'));
        }
      } finally {
        scene.classList.remove('is-sharing');
        if (stamp) stamp.remove();
        gardenShareBusy = false;
        if (btn) btn.disabled = false;
      }
    }

    function openGardenSharePreview(dataUrl, gardenName) {
      const safeName = String(gardenName || '我的花园').replace(/[\\/:*?"<>|]/g, '_');
      const fileName = 'TomaPlan花园-' + safeName + '-' + dateKey() + '.png';
      const mask = el('div', {
        class: 'garden-share-mask',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': '花园分享图预览',
      });
      const close = () => {
        document.removeEventListener('keydown', onKey);
        mask.remove();
        if (closeGardenShare === close) closeGardenShare = null;
      };
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); close(); }
      };
      const saveBtn = el('button', { class: 'btn btn-primary', text: '保存图片' });
      const laterBtn = el('button', { class: 'btn btn-ghost', text: '稍后再说' });
      laterBtn.addEventListener('click', close);
      saveBtn.addEventListener('click', async () => {
        saveBtn.disabled = true;
        saveBtn.textContent = '保存中…';
        try {
          const r = await window.ff.savePng({ dataUrl, name: fileName });
          if (r && r.ok) {
            ctx.toast('花园截图已保存');
            close();
          } else if (r && !r.canceled) {
            ctx.toast('保存失败：' + (r.error || '未知错误'));
          }
        } catch (err) {
          ctx.toast('保存失败：' + (err && err.message ? err.message : '未知错误'));
        } finally {
          saveBtn.disabled = false;
          saveBtn.textContent = '保存图片';
        }
      });
      mask.append(el('div', { class: 'garden-share-panel' }, [
        el('div', { class: 'garden-share-panel-head' }, [
          el('div', {}, [
            el('h3', { text: '花园分享图' }),
            el('p', { text: '保存下来，发到朋友圈或聊天里都清楚好看。' }),
          ]),
          el('button', { class: 'garden-share-x', type: 'button', 'aria-label': '关闭预览', text: '×', onclick: close }),
        ]),
        el('div', { class: 'garden-share-preview' }, [
          el('img', { src: dataUrl, alt: gardenName + ' 的分享图' }),
        ]),
        el('div', { class: 'garden-share-panel-actions' }, [laterBtn, saveBtn]),
      ]));
      mask.addEventListener('click', (e) => { if (e.target === mask) close(); });
      document.addEventListener('keydown', onKey);
      closeGardenShare = close;
      document.body.append(mask);
      setTimeout(() => saveBtn.focus(), 0);
    }

    refs.gardenPrev.addEventListener('click', () => switchGarden(-1));
    refs.gardenNext.addEventListener('click', () => switchGarden(1));
    refs.gardenShare.addEventListener('click', () => { shareGarden(); });

    function renderCelebrate(plant, harvest) {
      const h = harvest || {};
      const count = Math.max(1, Number(h.count) || 1);
      const taskTitle = String(h.taskTitle || '').trim();
      const taskTag = String(h.taskTag || '').trim();
      const minutes = Math.max(0, Number(h.minutes) || plant.growMin);
      const sessions = Math.max(0, Number(h.sessions) || 0);
      const days = growDays(plant);
      const isReward = Boolean(h.reward);
      const key = ['celebrate', plant.id, count, minutes, sessions, taskTitle, taskTag,
        h.isNew ? 1 : 0, isReward ? 1 : 0, Number(h.maturedAt) || 0].join('|');

      paintHero(key, () => {
        refs.hero.append(el('div', { class: 'card seed-hero is-bloom' + (isReward ? ' is-reward' : '') }, [
        el('div', { class: 'hero-art' }, [
          el('span', { class: 'bloom-halo' }),
          el('div', { class: 'hero-img-wrap' }, [
            el('img', { class: 'hero-img is-blooming', src: plant.art, alt: plant.name }),
          ]),
        ]),
        el('div', { class: 'hero-body' }, [
          el('div', { class: 'hero-tags' }, [
            el('span', { class: 'tag-season is-' + plant.season, text: isReward ? '挑战奖励' : '长成了' }),
            el('span', { class: 'tag-type', text: isReward ? '挑战奖励植物' : (TYPE_NAME[plant.type] || '植物') }),
            el('span', { class: 'tag-type', text: h.isNew ? '新图鉴 +1' : '图鉴第 ' + count + ' 株' }),
          ]),
          el('h2', { class: 'hero-name', text: plant.name }),
          el('p', { class: 'hero-desc', text: plant.desc || '这株还没写花语。' }),
          el('div', { class: 'harvest-task' }, [
            el('span', { class: 'harvest-task-label', text: '陪你完成' }),
            el('strong', { class: 'harvest-task-title', text: taskTitle || '一段安静的专注' }),
            el('span', { class: 'harvest-task-tag', text: taskTag || '未指定标签' }),
          ]),
          el('p', { class: 'hero-facts harvest-facts' }, [
            el('span', { html: '长成用时 <b>' + minutes + '</b> 分钟' }),
            el('span', { html: '共 <b>' + sessions + '</b> 段专注' }),
            el('span', { html: '种下后 <b>' + days + '</b> 天内完成' }),
          ]),
          el('div', { class: 'harvest-actions' }, [
            el('button', { class: 'btn btn-primary hero-btn', 'data-ref': 'celebrateClose' }, [
              el('span', { html: icon('check') }),
              el('span', { text: '收下这株' }),
            ]),
          ]),
          el('p', { class: 'hero-note', text: isReward
            ? '挑战奖励已经长成，图鉴株数 +1。今天的日常种子不受影响。'
            : '已经收进图鉴，共 ' + count + ' 株。土地空出来了，可以接着种下一株。' }),
        ]),
      ]));
        const btn = refs.hero.querySelector('[data-ref="celebrateClose"]');
        if (btn) btn.addEventListener('click', dismissCelebrate);
      });
    }

    /** 挑战奖励的植物只发“种子包 / 种植机会”：先存着，土地空了再种。 */
    function rewardSeedPacks(garden) {
      const list = garden && garden.challenges && Array.isArray(garden.challenges.pending)
        ? garden.challenges.pending : [];
      return list
        .filter((item) => item && item.kind === 'plant')
        .map((item) => ({ item, plant: plantById(item.speciesId) }))
        .filter((x) => x.plant);
    }

    function renderSeedPacks(garden) {
      const wrap = refs.seedPackShelf;
      if (!wrap) return;
      const packs = rewardSeedPacks(garden);
      if (!packs.length) {
        if (!wrap.hidden) {
          wrap.hidden = true;
          wrap.dataset.sig = '';
          clear(wrap);
        }
        return;
      }
      const busy = !!garden.current;
      const blocked = busy;
      const sig = packs.map((x) => x.item.id + ':' + x.item.speciesId).join('|') + '|' + (blocked ? '1' : '0');
      if (wrap.dataset.sig === sig && !wrap.hidden) return;
      wrap.hidden = false;
      wrap.dataset.sig = sig;
      clear(wrap);

      const head = el('div', { class: 'seed-pack-head' }, [
        el('div', { class: 'seed-pack-title' }, [
          el('span', { html: icon('seed') }),
          el('span', { text: '挑战种子包' }),
          el('span', { class: 'seed-pack-count', text: '×' + packs.length }),
        ]),
        el('span', {
          class: 'seed-pack-note',
          text: busy ? '土地占用中，等地空出来再种' : '土地空闲，和今日种子二选一',
        }),
      ]);
      const list = el('div', { class: 'seed-pack-list' });
      for (const { item, plant } of packs.slice(0, 8)) {
        const waitText = '等地空出来';
        const btn = el('button', {
          class: 'seed-pack' + (blocked ? ' is-busy' : ''),
          type: 'button',
          disabled: blocked,
          title: blocked ? plant.name + ' 种子包 · ' + waitText : '种下 ' + plant.name + ' 种子包',
        }, [
          el('span', { class: 'seed-pack-bag' }, [
            el('span', { class: 'seed-pack-tag', text: '种子包' }),
            el('img', { src: stageArtOf(plant, 0), alt: plant.name + ' 种子包', loading: 'lazy', decoding: 'async' }),
          ]),
          el('span', { class: 'seed-pack-meta' }, [
            el('strong', { text: plant.name }),
            el('span', { text: blocked ? waitText : '点一下种下' }),
          ]),
          el('span', { class: 'seed-pack-act', text: blocked ? '等待' : '种下' }),
        ]);
        btn.addEventListener('click', () => {
          if (ctx.data.garden && ctx.data.garden.current) {
            ctx.toast('土地还被占着，等这株收下后再种种子包', 2600);
            return;
          }
          let res = null;
          ctx.save('seed-pack:plant', (d) => {
            res = beginRewardPlant(d, item.id, Date.now());
          });
          if (res && res.ok) ctx.toast('已种下「' + plant.name + '」种子包，开始浇水吧', 2600);
          else if (res && res.reason === 'busy') ctx.toast('土地还被占着，等地空出来再种', 2600);
          else if (res && res.reason === 'unknown-plant') ctx.toast('这包种子在图鉴里找不到，先换一包吧', 2600);
          else ctx.toast('种子包没打开，稍后再试一次', 2400);
          render();
        });
        list.append(btn);
      }
      if (packs.length > 8) {
        list.append(el('span', { class: 'seed-pack-more', text: '还有 ' + (packs.length - 8) + ' 包，去挑战中心查看' }));
      }
      wrap.append(head, list);
    }

    function renderSeed(ctx) {
      ensureSeed(ctx);
      const now = Date.now();
      const restUntil = Number(ctx.data.garden.restUntil) || 0;
      if (restUntil > now) {
        const daily = ctx.data.garden.daily;
        // 失败卡的图必须用“失败的那一株”：跨天后 daily 已经换成新种子，
        // 不能拿今天的新种子来冒充昨天没长成的那棵。
        const restId = ctx.data.garden.restSpeciesId || (daily && daily.speciesId) || '';
        const restPlant = restId ? plantById(restId) : null;
        paintHero(['rest', restId, restUntil].join('|'), () => {
          refs.hero.append(el('div', { class: 'card seed-hero is-rest' }, [
          el('div', { class: 'hero-art' }, [
            el('div', { class: 'hero-img-wrap' }, [
              restPlant ? el('img', { class: 'hero-img is-idle is-withered', src: restPlant.withered || restPlant.art, alt: restPlant.name }) : null,
            ]),
          ]),
          el('div', { class: 'hero-body' }, [
            el('div', { class: 'hero-tags' }, [
              el('span', { class: 'tag-type', text: '今天的地休息了' }),
              restPlant ? el('span', { class: 'tag-type', text: '本次未长成 · ' + restPlant.name }) : null,
            ]),
            el('h2', { class: 'hero-name', text: restPlant ? '「' + restPlant.name + '」没能长成' : '种子回到了土里' }),
            el('p', { class: 'hero-desc', text: '这株没能在时限内长成。今天先让它休息，明天会重新发一颗种子。' }),
            el('p', { class: 'hero-facts' }, [
              el('span', { html: '明天 <b>' + fmtTime(startOfTomorrow(now)) + '</b> 后刷新' }),
              el('span', { html: '失败不会扣图鉴株数' }),
            ]),
            el('p', { class: 'hero-note', text: '下次种下后，记得在到期前来小森林看看进度。' }),
          ]),
        ]));
        });
        return;
      }

      const daily = ctx.data.garden.daily;
      const plant = daily ? plantById(daily.speciesId) : null;
      if (!plant) {
        paintHero('empty|' + dateKey(), () => {
          refs.hero.append(el('div', { class: 'card seed-hero is-empty' }, [
            el('p', { class: 'hero-note', text: '今天的种子还没准备好，稍后刷新试试。' }),
          ]));
        });
        return;
      }
      if (daily.harvested) {
        paintHero(['harvest', daily.date, plant.id].join('|'), () => {
          refs.hero.append(el('div', { class: 'card seed-hero is-harvested' }, [
          el('div', { class: 'hero-art' }, [
            el('div', { class: 'hero-img-wrap' }, [
              el('img', { class: 'hero-img is-idle', src: plant.art, alt: plant.name, loading: 'lazy' }),
            ]),
          ]),
          el('div', { class: 'hero-body' }, [
            el('div', { class: 'hero-tags' }, [
              el('span', { class: 'tag-type', text: '今天已经收获' }),
              el('span', { class: 'tag-type', text: '正在换新种子' }),
            ]),
            el('h2', { class: 'hero-name', text: plant.name }),
            el('p', { class: 'hero-desc', text: '这一株已经收进图鉴，土地空出来了，下一颗种子马上就到。' }),
            el('p', { class: 'hero-facts' }, [
              el('span', { html: '土地已经空出来' }),
              el('span', { html: '不用等到明天' }),
            ]),
            el('p', { class: 'hero-note', text: '刷新一下就能接着种下一株。' }),
          ]),
        ]));
        });
        return;
      }
      const pomos = Math.max(1, Math.ceil(plant.growMin / focusMin(ctx)));
      const deadlineDays = growDays(plant);

      paintHero(['seed', daily.date, plant.id, daily.harvested ? 1 : 0].join('|'), () => {
        refs.hero.append(el('div', { class: 'card seed-hero' }, [
        el('div', { class: 'hero-art' }, [
          el('div', { class: 'hero-img-wrap' }, [
            el('img', { class: 'hero-img is-idle', src: plant.art, alt: plant.name, loading: 'lazy' }),
          ]),
        ]),
        el('div', { class: 'hero-body' }, [
          el('div', { class: 'hero-tags' }, [
            el('span', { class: 'tag-season is-' + plant.season, text: seasonDay(plant.season) + ' · 今日种子' }),
            el('span', { class: 'tag-type', text: TYPE_NAME[plant.type] || '植物' }),
            el('span', { class: 'tag-type', text: '限时 ' + deadlineDays + ' 天' }),
          ]),
          el('h2', { class: 'hero-name', text: plant.name }),
          el('p', { class: 'hero-desc', text: plant.desc || '这株还没写花语。' }),
          el('div', { class: 'hero-facts' }, [
            el('span', { html: '需要累计 <b>' + plant.growMin + '</b> 分钟专注' }),
            el('span', { html: '约 <b>' + pomos + '</b> 个番茄' }),
            el('span', { html: '种下后 <b>' + deadlineDays + '</b> 天内完成' }),
          ]),
          el('button', { class: 'btn btn-primary btn-lg hero-btn', 'data-ref': 'plantBtn' }, [
            el('span', { html: icon('seed') }),
            el('span', { text: '种下它' }),
          ]),
          el('p', { class: 'hero-note', text: '种下后开始计时。到期还没长成，这株会失败并回到土里；这块地空着不种，明天会自动换一颗种子。' }),
        ]),
      ]));

        const btn = refs.hero.querySelector('[data-ref="plantBtn"]');
        if (btn) btn.addEventListener('click', () => {
          const g = ctx.data.garden;
          if (g.current) return;
          const plantedAt = Date.now();
          ctx.save('garden:plant', (d) => {
            d.garden.current = {
              speciesId: plant.id,
              plantedAt,
              minutes: 0,
              growMin: plant.growMin,
              deadlineAt: growDeadlineAt(plant, plantedAt),
              taskTitle: '',
              taskTag: '',
              sessions: 0,
              lastAt: plantedAt,
            };
            d.garden.restUntil = 0;
            d.garden.restSpeciesId = '';
          });
          ctx.toast('「' + plant.name + '」种下了，' + growDays(plant) + ' 天内要长成', 2600);
          render();
        });
      });
    }

    function renderGrowing(cur, plant) {
      const isReward = cur.mode === 'reward' || cur.mode === 'challenge';
      const growMin = Math.max(1, Number(cur.growMin) || plant.growMin);
      // 实时口径：这一轮正在进行、还没落账的分钟也先算进来，到节点就换立绘
      const live = growLive(cur, inFlightBonus(cur, ctx.timer)) || { minutes: cur.minutes, stage: 0 };
      const shownMinutes = live.minutes;
      const ratio = Math.min(1, shownMinutes / growMin);
      const remain = Math.max(0, growMin - shownMinutes);
      const pomos = Math.max(1, Math.ceil(remain / focusMin(ctx)));
      const stageN = stageCountOf(plant);
      const stageNames = stageNamesFor(plant);
      const stage = live.stage;
      const deadlineAt = Number(cur.deadlineAt) || growDeadlineAt(plant, cur.plantedAt || Date.now());
      const totalMs = Math.max(1, deadlineAt - (cur.plantedAt || deadlineAt));
      const leftMs = deadlineAt - Date.now();
      const deadlinePct = Math.min(1, Math.max(0, 1 - leftMs / totalMs));
      const deadlineClass = deadlinePct >= 0.75 ? ' is-urgent' : deadlinePct >= 0.5 ? ' is-warn' : '';
      const inGround = Math.max(1, Math.floor((Date.now() - (cur.plantedAt || Date.now())) / DAY_MS) + 1);
      // 旧 current 可能保留改规则前的 deadlineAt；标签按真实期限显示，不拿新规则冒充。
      const deadlineDays = Math.max(1, Math.round((deadlineAt - (cur.plantedAt || deadlineAt)) / DAY_MS)) || growDays(plant);
      // 每段都是独立立绘，不再靠缩放假装长大
      const visual = 1;
      const key = ['growing', dateKey(), plant.id, cur.plantedAt, growMin, stage, deadlineAt, isReward ? 1 : 0].join('|');

      paintHero(key, () => {
        refs.hero.append(el('div', { class: 'card seed-hero is-growing' + (isReward ? ' is-reward' : '') }, [
        el('div', { class: 'hero-art' }, [
          el('div', { class: 'hero-img-wrap', style: 'transform: scale(' + visual.toFixed(3) + ')' }, [
            el('img', { class: 'hero-img is-sway is-stage-' + stage, src: stageArtOf(plant, stage), alt: plant.name }),
          ]),
        ]),
        el('div', { class: 'hero-body' }, [
          el('div', { class: 'hero-tags' }, [
            el('span', { class: 'tag-season is-' + plant.season, text: isReward ? '挑战奖励 · 在种' : '在种 · ' + seasonDay(plant.season) }),
            el('span', { class: 'tag-type', text: isReward ? '挑战奖励植物' : (TYPE_NAME[plant.type] || '植物') }),
            el('span', { class: 'tag-stage', text: stageNames[stage] }),
            el('span', { class: 'tag-deadline' + deadlineClass, text: deadlineText(leftMs) }),
          ]),
          el('h2', { class: 'hero-name', text: plant.name }),

          el('div', { class: 'stage-head' }, [
            el('span', { class: 'stage-head-label', text: '生长阶段' }),
            el('strong', { class: 'stage-head-name', text: '第 ' + (stage + 1) + '/' + stageN + ' 阶 · ' + stageNames[stage] }),
          ]),
          el('div', { class: 'stage-track' }, stageNames.map((name, i) => el('span', {
            class: 'stage-step' + (i < stage ? ' is-done' : '') + (i === stage ? ' is-current' : ''),
          }, [
            el('i', { class: 'stage-dot' }),
            el('span', { class: 'stage-label', text: name }),
          ]))),

          el('div', { class: 'grow-line' }, [
            el('div', { class: 'grow-bar' }, [
              el('i', { style: 'width: ' + (ratio * 100).toFixed(1) + '%' }),
            ]),
            el('span', { class: 'grow-pct', text: Math.round(ratio * 100) + '%' }),
          ]),
          el('p', { class: 'stage-hint', text: stage >= stageN - 1 ? '已经开花了' : '再完成 ' + pomos + ' 个番茄，进入「' + stageNames[Math.min(stageN - 1, stage + 1)] + '」' }),
          el('p', { class: 'hero-facts' }, [
            el('span', { html: '已累计 <b>' + shownMinutes + '</b> / ' + growMin + ' 分钟' }),
            el('span', { html: '还差 <b>' + remain + '</b> 分钟 · 约 ' + pomos + ' 个番茄' }),
            el('span', { html: '第 <b>' + inGround + '</b> 天 / 共 ' + deadlineDays + ' 天' }),
          ]),
          el('p', { class: 'deadline-line' + deadlineClass }, [
            el('span', { class: 'deadline-dot' }),
            el('span', { text: '最晚 ' + fmtDay(deadlineAt) + ' ' + fmtTime(deadlineAt) + ' 前长成' }),
          ]),
          el('p', { class: 'hero-note', text: isReward
            ? (deadlinePct >= 0.75
              ? '奖励植物时间不多了：到期还没长成会回到待种植队列，奖励不会丢。'
              : '挑战奖励植物：完成或中途结束的专注都会浇灌它；失败后会回到待种植队列。')
            : (deadlinePct >= 0.75
              ? '时间不多了：这株还没长成，到期会失败并回到土里。'
              : deadlinePct >= 0.5
                ? '时限已经过半，记得留一点专注时间给它。'
                : '完成或中途结束的专注都会浇灌这一棵；休息时间不计入。') }),
        ]),
      ]));
      });

      updateGrowingLive(cur, plant);
    }

    /**
     * 主卡不重建时，原地刷新与时间有关的文字和进度；图片动画保持连续。
     */
    function updateGrowingLive(cur, plant) {
      const isReward = cur.mode === 'reward' || cur.mode === 'challenge';
      const growMin = Math.max(1, Number(cur.growMin) || plant.growMin);
      const live = growLive(cur, inFlightBonus(cur, ctx.timer)) || { minutes: Number(cur.minutes) || 0, stage: 0 };
      const shownMinutes = live.minutes;
      const ratio = Math.min(1, Math.max(0, shownMinutes / growMin));
      const remain = Math.max(0, growMin - shownMinutes);
      const pomos = Math.max(1, Math.ceil(remain / focusMin(ctx)));
      const deadlineAt = Number(cur.deadlineAt) || growDeadlineAt(plant, cur.plantedAt || Date.now());
      const totalMs = Math.max(1, deadlineAt - (cur.plantedAt || deadlineAt));
      const leftMs = deadlineAt - Date.now();
      const deadlinePct = Math.min(1, Math.max(0, 1 - leftMs / totalMs));
      const deadlineClass = deadlinePct >= 0.75 ? ' is-urgent' : deadlinePct >= 0.5 ? ' is-warn' : '';
      const stageN = stageCountOf(plant);
      const stageNames = stageNamesFor(plant);
      const stage = live.stage;
      const visual = 1;

      const chip = refs.hero.querySelector('.tag-deadline');
      if (chip) {
        chip.textContent = deadlineText(leftMs);
        chip.className = 'tag-deadline' + deadlineClass;
      }
      const line = refs.hero.querySelector('.deadline-line');
      if (line) {
        line.className = 'deadline-line' + deadlineClass;
        const text = line.lastElementChild;
        if (text) text.textContent = '最晚 ' + fmtDay(deadlineAt) + ' ' + fmtTime(deadlineAt) + ' 前长成';
      }
      const note = refs.hero.querySelector('.hero-note');
      if (note) {
        note.textContent = isReward
          ? (deadlinePct >= 0.75
            ? '奖励植物时间不多了：到期还没长成会回到待种植队列，奖励不会丢。'
            : '挑战奖励植物：完成或中途结束的专注都会浇灌它；失败后会回到待种植队列。')
          : deadlinePct >= 0.75
            ? '时间不多了：这株还没长成，到期会失败并回到土里。'
            : deadlinePct >= 0.5
              ? '时限已经过半，记得留一点专注时间给它。'
              : '完成或中途结束的专注都会浇灌这一棵；休息时间不计入。';
      }
      const wrap = refs.hero.querySelector('.hero-img-wrap');
      if (wrap) wrap.style.transform = 'scale(' + visual.toFixed(3) + ')';
      const heroImg = refs.hero.querySelector('.hero-img');
      if (heroImg) {
        const nextSrc = stageArtOf(plant, stage);
        if (heroImg.getAttribute('src') !== nextSrc) heroImg.setAttribute('src', nextSrc);
        const nextClass = 'hero-img is-sway is-stage-' + stage;
        if (heroImg.className !== nextClass) heroImg.className = nextClass;
      }
      const bar = refs.hero.querySelector('.grow-bar i');
      if (bar) bar.style.width = (ratio * 100).toFixed(1) + '%';
      const pct = refs.hero.querySelector('.grow-pct');
      if (pct) pct.textContent = Math.round(ratio * 100) + '%';
      const hint = refs.hero.querySelector('.stage-hint');
      if (hint) {
        hint.textContent = stage >= stageN - 1
          ? '已经开花了'
          : '再完成 ' + pomos + ' 个番茄，进入「' + stageNames[Math.min(stageN - 1, stage + 1)] + '」';
      }
      const facts = refs.hero.querySelectorAll('.hero-facts span');
      if (facts.length >= 3) {
        facts[0].innerHTML = '已累计 <b>' + shownMinutes + '</b> / ' + growMin + ' 分钟';
        facts[1].innerHTML = '还差 <b>' + remain + '</b> 分钟 · 约 ' + pomos + ' 个番茄';
        facts[2].innerHTML = '第 <b>' + Math.max(1, Math.floor((Date.now() - (cur.plantedAt || Date.now())) / DAY_MS) + 1)
          + '</b> 天 / 共 ' + Math.max(1, Math.round((deadlineAt - (cur.plantedAt || deadlineAt)) / DAY_MS)) + ' 天';
      }
    }

    refresh = render;
    ctx.on('data', render);
    render();
  },

  unmount() {
    closeChallengeDialogs();
    if (closeGardenShare) { closeGardenShare(); closeGardenShare = null; }
    if (detachGardenDrag) { detachGardenDrag(); detachGardenDrag = null; }
    if (stashCard) { stashCard(); stashCard = null; }
    mounted = false;
    refresh = null;
  },
};

function focusMin(ctx) {
  const s = ctx.data.settings && ctx.data.settings.timer;
  return Math.max(1, Number(s && s.focusMin) || 50);
}

/** 保证「今日种子」是当天的：跨天、缺失、或老存档里还挂着「今天已收获」就重抽一棵 */
function ensureSeed(ctx) {
  if (!ctx.registry.isEnabled('forest')) return;
  const today = dateKey();
  const daily = ctx.data.garden && ctx.data.garden.daily;
  // 收获当天不再锁地：老存档的 harvested=true 也要当场换新种子，而不是等到明天。
  const staleHarvest = !!(daily && daily.harvested);
  if (daily && daily.date === today && !staleHarvest && plantById(daily.speciesId)) return;
  const seed = drawSeed(seasonOf());
  ctx.save('garden:seed', (d) => {
    d.garden.daily = { date: today, speciesId: seed.id, harvested: false };
  });
}

/** 先结算已完成，再判到期：老存档里已经浇够的植物不会被新时限误杀 */
function settle(ctx) {
  if (!ctx.registry.isEnabled('forest')) return;
  const cur = ctx.data.garden && ctx.data.garden.current;
  if (!cur) return;
  const plant = plantById(cur.speciesId);
  if (!plant) return;
  const need = Math.max(1, Number(cur.growMin) || plant.growMin);
  if (cur.minutes >= need) {
    finalize(ctx, plant);
    return;
  }
  // 到期但没在计时：正常枯萎。计时中则留到这次计时结束由 grow() 结算；
  // 刚落账的那一次也归 grow()，这里不能抢（timer 先 commit 再 emit focus:recorded）。
  expire(ctx, cur, plant, need);
}

/** 最近 15 秒内是否刚有一笔专注落账：刚落账的这次交给 grow 结算，别在这里判死 */
function sessionJustRecorded(ctx) {
  const list = Array.isArray(ctx.data.sessions) ? ctx.data.sessions : [];
  const now = Date.now();
  for (let i = list.length - 1; i >= Math.max(0, list.length - 8); i -= 1) {
    const end = Number(list[i] && list[i].end);
    if (Number.isFinite(end) && now - end < SESSION_SETTLE_MS && now >= end - 1000) return true;
  }
  return false;
}

/** 到期限且没攒够、又没在计时 → 枯萎 */
function expire(ctx, cur, plant, need) {
  if (!cur || !cur.deadlineAt || Date.now() < Number(cur.deadlineAt)) return false;
  if (cur.minutes >= need) return false;
  if (focusActive) return false;
  if (sessionJustRecorded(ctx)) return false;
  fail(ctx, cur, plant, 'expired');
  return true;
}

function grow(ctx, minutes, session) {
  const cur = ctx.data.garden && ctx.data.garden.current;
  if (!cur) return;
  const plant = plantById(cur.speciesId);
  if (!plant) return;

  const need = Math.max(1, Number(cur.growMin) || plant.growMin);

  const stageN = stageCountOf(plant);
  const oldStage = stageIndexOf(cur.minutes, need, stageN);
  let matured = false;
  let newStage = oldStage;
  const now = Date.now();

  // 宽容口径：不在加时长前判到期。这次计时照算，算完再看——
  // 累计够开花时长就收获成功；没够才算失败枯萎。
  ctx.save('garden:grow', (d) => {
    const c = d.garden.current;
    if (!c || c.speciesId !== plant.id) return;
    c.minutes = Math.min(6000, Math.round(c.minutes + minutes));
    c.lastAt = now;
    if (session) {
      c.sessions = Math.min(9999, (Number(c.sessions) || 0) + 1);
      const title = String(session.taskTitle || '').trim();
      const tag = String(session.tag || '').trim();
      if (title) c.taskTitle = title.slice(0, 120);
      if (tag) c.taskTag = tag.slice(0, 12);
    }
    newStage = stageIndexOf(c.minutes, need, stageN);
    if (c.minutes >= need) matured = true;
  });

  if (matured) { finalize(ctx, plant); return; }
  // 这次计时结束还没达到开花所需时长，且已经超期 → 收获失败，植株枯萎
  if (cur.deadlineAt && Date.now() >= cur.deadlineAt) { fail(ctx, cur, plant); return; }
  if (newStage > oldStage) {
    ctx.toast('「' + plant.name + '」' + stageNamesFor(plant)[newStage] + '了', 2400);
  }
}

/** 长成：写图鉴、清空地块、发收获卡 */
function finalize(ctx, plant) {
  let harvest = null;
  ctx.save('garden:mature', (d) => {
    const c = d.garden.current;
    if (!c || c.speciesId !== plant.id) return;
    const need = Math.max(1, Number(c.growMin) || plant.growMin);
    const now = Date.now();
    const isLegacyChallenge = c.mode === 'challenge';
    const isReward = c.mode === 'reward' || isLegacyChallenge;
    const title = String(c.taskTitle || '').trim();
    const tag = String(c.taskTag || '').trim();
    const hit = d.garden.collection.find((x) => x.speciesId === plant.id);
    if (hit) {
      hit.count = Math.min(9999, (Number(hit.count) || 1) + 1);
      hit.totalMin = Math.min(600000, (Number(hit.totalMin) || 0) + need);
      hit.lastAt = now;
      hit.lastTaskTitle = title;
      hit.lastTaskTag = tag;
    } else {
      d.garden.collection.push({
        speciesId: plant.id,
        firstAt: now,
        lastAt: now,
        totalMin: need,
        count: 1,
        lastTaskTitle: title,
        lastTaskTag: tag,
      });
    }
    harvest = {
      speciesId: plant.id,
      count: hit ? Math.min(9999, (Number(hit.count) || 1)) : 1,
      isNew: !hit,
      minutes: need,
      sessions: Math.max(0, Number(c.sessions) || 0),
      taskTitle: title,
      taskTag: tag,
      plantedAt: c.plantedAt,
      maturedAt: now,
      challenge: false,
      reward: isReward,
    };
    // 周报按这段时间统计收获：留一份有界流水，不靠 collection 的 lastAt 猜次数
    if (!Array.isArray(d.garden.harvests)) d.garden.harvests = [];
    d.garden.harvests.push({
      speciesId: plant.id,
      at: now,
      minutes: need,
      count: 1,
      taskTitle: title,
      taskTag: tag,
      challenge: false,
      reward: isReward,
      legacy: false,
    });
    if (d.garden.harvests.length > 2000) d.garden.harvests.splice(0, d.garden.harvests.length - 2000);
    d.garden.current = null;
    if (isReward) {
      // 奖励植物只更新挑战记录，不写 daily；今天的日常种子仍然保留
      if (!d.garden.challenges || typeof d.garden.challenges !== 'object') d.garden.challenges = {};
      if (!d.garden.challenges.records || typeof d.garden.challenges.records !== 'object') {
        d.garden.challenges.records = {};
      }
      const record = c.rewardId ? d.garden.challenges.records[c.rewardId] : null;
      if (record) {
        if (record.status !== 'claimed') record.status = 'completed';
        record.maturedAt = now;
        record.speciesId = plant.id;
        record.completedAt = record.completedAt || now;
      }
    } else {
      // 收下之后土地立刻空出来：直接抽下一颗「今日种子」，不再锁到明天。
      // 当天不种也没关系，跨天后 ensureSeed 会照常换一颗新种子。
      const nextSeed = drawSeed(seasonOf());
      d.garden.daily = { date: dateKey(now), speciesId: nextSeed.id, harvested: false };
    }
  });
  if (!harvest) return;
  ctx.toast(harvest.reward
    ? '「' + plant.name + '」挑战奖励长成，已经收进图鉴'
    : '「' + plant.name + '」长成了，已经收进图鉴', 3200);
  ctx.bus.emit('garden:matured', { speciesId: plant.id, harvest });
}

/** 到期未完成：清空地块、今天不再发种，次日刷新 */
function fail(ctx, cur, plant, reason = 'session') {
  let dropped = false;
  const now = Date.now();
  const isReward = cur.mode === 'reward' || cur.mode === 'challenge';
  ctx.save('garden:fail', (d) => {
    const c = d.garden.current;
    if (!c || c.speciesId !== plant.id) return;
    const rewardId = c.rewardId || '';
    const challengeId = c.challengeId || '';
    const periodKey = c.periodKey || '';
    const tierId = c.tierId || '';
    d.garden.current = null;
    if (isReward) {
      // 奖励植物失败不回到土里，也不占今天的日常种子；放回待种植队列
      enqueueReward(d, {
        challengeId,
        tierId,
        periodKey,
        reward: { type: 'plant', speciesId: plant.id },
        recordKey: rewardId,
        now,
      });
    } else {
      // 日常种子到期限未长成，土里休息到明天
      d.garden.restUntil = startOfTomorrow(now);
      d.garden.restSpeciesId = plant.id;
    }
    dropped = true;
  });
  if (!dropped) return;
  const why = reason === 'expired' ? '到期限了还没攒够开花时长' : '这次计时结束还没攒够开花时长';
  ctx.toast(isReward
    ? '「' + plant.name + '」' + why + '，奖励植物已放回待种植队列；奖励不会丢'
    : '「' + plant.name + '」' + why + '，没能长成，植株枯萎了；明天会有新的种子', 4200);
  ctx.bus.emit('garden:failed', { speciesId: plant.id, reason, challenge: false, reward: isReward });
}

function deadlineText(leftMs) {
  if (leftMs <= 0) return '已到期';
  if (leftMs >= DAY_MS) return '还剩 ' + Math.ceil(leftMs / DAY_MS) + ' 天';
  if (leftMs >= 3600000) return '还剩 ' + Math.ceil(leftMs / 3600000) + ' 小时';
  return '还剩 ' + Math.max(1, Math.ceil(leftMs / 60000)) + ' 分钟';
}

function startOfTomorrow(now) {
  const d = new Date(now);
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

/** 按本地自然日算「几天前」：23:59 长成、00:01 打开也应显示「昨天」 */
function localDayDiff(thenTs) {
  const nowKey = dateKey();
  const thenKey = dateKey(Number(thenTs) || Date.now());
  const nowAt = new Date(nowKey + 'T00:00:00').getTime();
  const thenAt = new Date(thenKey + 'T00:00:00').getTime();
  return Math.round((nowAt - thenAt) / DAY_MS);
}

function sumCard(refName, label, unit) {
  return el('div', { class: 'card sum-card' }, [
    el('div', { class: 'sum-num' }, [
      el('strong', { class: 'num', dataset: { ref: refName }, text: '0' }),
      el('span', { dataset: { ref: refName + 'Unit' }, text: unit }),
    ]),
    el('span', { class: 'sum-label', text: label }),
  ]);
}

// 统计复盘模块：全部数字从 sessions 现算，没有第二份统计存储。
import { el, clear, svg } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import {
  dateKey, keyToTime, addDays, dayDiff, WEEK_CN,
  humanDuration, humanDurationShort,
} from '../../core/time.js';
import { tagStats, taskStats, slotStats, rangeReport } from '../../core/selectors.js';
import weeklyView from '../weekly/index.js';

const SCOPES = ['day', 'week', 'month', 'quarter', 'year'];
const SCOPE_META = {
  day: { label: '日', unit: '天', step: 1 },
  week: { label: '周', unit: '周', step: 7 },
  month: { label: '月', unit: '月', step: 1 },
  quarter: { label: '季', unit: '季', step: 3 },
  year: { label: '年', unit: '年', step: 1 },
};

// 连续色阶锚点沿用已经验收过的五档绿色；0 分钟保持中性底。
const HEAT_STOPS_LIGHT = ['#d8eed8', '#a8d8a9', '#6cb77c', '#357a4e', '#1f5534'];
const HEAT_STOPS_DARK = ['#2d4a35', '#3f704b', '#559764', '#74bd84', '#9edbae'];
const HEAT_ZERO = { light: '#eef3ec', dark: '#233128' };
// 满格口径：8 小时 = 99%，0 小时 = 0%，中间按分钟线性插值（一档 1.6 小时）
const HEAT_FULL_MIN = 480;

function heatProgress(minutes) {
  if (!minutes) return 0;
  return Math.min(0.99, minutes / HEAT_FULL_MIN);
}

/** 0–4 的连续位置：4 段色阶正好铺满 0h→8h */
function heatIntensity(minutes) {
  return heatProgress(minutes) * 4;
}

function mixHex(a, b, ratio) {
  const n = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [ar, ag, ab] = n(a);
  const [br, bg, bb] = n(b);
  const k = Math.max(0, Math.min(1, ratio));
  const c = (x, y) => Math.round(x + (y - x) * k).toString(16).padStart(2, '0');
  return '#' + c(ar, br) + c(ag, bg) + c(ab, bb);
}

function heatColor(minutes, dark) {
  if (!minutes) return dark ? HEAT_ZERO.dark : HEAT_ZERO.light;
  const stops = dark ? HEAT_STOPS_DARK : HEAT_STOPS_LIGHT;
  const t = heatIntensity(minutes);
  const i = Math.min(stops.length - 2, Math.max(0, Math.floor(t)));
  return mixHex(stops[i], stops[i + 1], t - i);
}

const DONUT_COLORS = ['#357a4e', '#7cc78f', '#b9d98a', '#e4cd8b', '#d99b8f', '#9aa9c9', '#c9d6c4'];

function validKey(key) {
  return typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) && Number.isFinite(keyToTime(key));
}

function startOfWeekTs(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  const dow = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - dow);
  return d.getTime();
}

function startOfPeriodTs(scope, ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  if (scope === 'day') return d.getTime();
  if (scope === 'week') return startOfWeekTs(d.getTime());
  if (scope === 'month') return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  if (scope === 'quarter') return new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1).getTime();
  return new Date(d.getFullYear(), 0, 1).getTime();
}

function nextPeriodStart(scope, start) {
  const d = new Date(start);
  if (scope === 'day') return addDays(start, 1);
  if (scope === 'week') return addDays(start, 7);
  if (scope === 'month') return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
  if (scope === 'quarter') return new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3 + 3, 1).getTime();
  return new Date(d.getFullYear() + 1, 0, 1).getTime();
}

function periodOf(scope, anchorKey) {
  const start = startOfPeriodTs(scope, keyToTime(anchorKey));
  const end = nextPeriodStart(scope, start) - 1;
  const now = Date.now();
  const current = now >= start && now <= end;
  const word = {
    day: current ? '今日' : '当日',
    week: current ? '本周' : '当周',
    month: current ? '本月' : '当月',
    quarter: current ? '本季' : '当季',
    year: current ? '今年' : '当年',
  }[scope];
  return { start, end, current, word, label: periodLabel(scope, start, end) };
}

function fmtDayShort(ts) {
  const d = new Date(ts);
  return d.getMonth() + 1 + '月' + d.getDate() + '日';
}

function periodLabel(scope, start, end) {
  const s = new Date(start);
  const e = new Date(end);
  if (scope === 'day') {
    return s.getFullYear() + '年' + (s.getMonth() + 1) + '月' + s.getDate() + '日 · 周' + WEEK_CN[s.getDay()];
  }
  if (scope === 'week') {
    const head = s.getFullYear() + '年';
    if (s.getFullYear() === e.getFullYear() && s.getMonth() === e.getMonth()) {
      return head + (s.getMonth() + 1) + '月' + s.getDate() + '日 – ' + e.getDate() + '日';
    }
    if (s.getFullYear() === e.getFullYear()) {
      return head + (s.getMonth() + 1) + '月' + s.getDate() + '日 – ' + (e.getMonth() + 1) + '月' + e.getDate() + '日';
    }
    return s.getFullYear() + '年' + (s.getMonth() + 1) + '月' + s.getDate() + '日 – '
      + e.getFullYear() + '年' + (e.getMonth() + 1) + '月' + e.getDate() + '日';
  }
  if (scope === 'month') return s.getFullYear() + '年' + (s.getMonth() + 1) + '月';
  if (scope === 'quarter') {
    return s.getFullYear() + '年 第' + (Math.floor(s.getMonth() / 3) + 1) + '季度 · '
      + (s.getMonth() + 1) + '–' + (e.getMonth() + 1) + '月';
  }
  return s.getFullYear() + '年';
}

function previousRange(scope, range, now) {
  const prevEndAnchor = dateKey(addDays(range.start, -1));
  const prev = periodOf(scope, prevEndAnchor);
  const elapsed = Math.max(0, Math.min(range.end, now) - range.start);
  return {
    start: prev.start,
    end: range.current ? Math.min(prev.end, prev.start + elapsed) : prev.end,
    label: prev.label,
  };
}

function summarize(data, start, end) {
  let minutes = 0;
  let completed = 0;
  let aborted = 0;
  let countup = 0;
  const days = new Set();
  for (const s of data.sessions || []) {
    if (s.kind !== 'focus') continue;
    if (s.start < start || s.start > end) continue;
    minutes += s.min || 0;
    // 正计时是用户自己按停的完整一段：不计入番茄，也不拉低完成率
    if (s.completed) completed++;
    else if (s.mode === 'countup') countup++;
    else aborted++;
    days.add(dateKey(s.start));
  }
  const totalSessions = completed + aborted;
  return {
    minutes,
    completed,
    aborted,
    countup,
    totalSessions,
    activeDays: days.size,
    rate: totalSessions ? Math.round((completed / totalSessions) * 100) : 0,
  };
}

function deltaOf(cur, prev, type, current, hasCur, hasPrev) {
  if (!hasCur && !hasPrev) return { text: '—', tone: '' };
  if (!hasPrev) return { text: '上期无记录', tone: 'up' };
  const diff = cur - prev;
  const sign = diff > 0 ? '+' : diff < 0 ? '-' : '';
  const abs = Math.abs(diff);
  let text = '';
  if (type === 'min') text = sign + humanDurationShort(abs);
  else if (type === 'count') text = sign + abs + ' 个';
  else if (type === 'rate') text = sign + Math.round(abs) + ' 个百分点';
  else text = sign + abs + ' 天';
  if (!diff) text = '持平';
  return {
    text: (current ? '较上期同期 ' : '较上期 ') + text,
    tone: diff > 0 ? 'up' : diff < 0 ? 'down' : '',
  };
}

function buildYears(data, selected) {
  const years = new Set();
  const nowYear = new Date().getFullYear();
  for (let y = nowYear; y >= nowYear - 4; y--) years.add(y);
  for (const s of data.sessions || []) {
    if (s.kind !== 'focus' || !Number.isFinite(s.start)) continue;
    years.add(new Date(s.start).getFullYear());
  }
  if (selected) years.add(selected);
  return Array.from(years).filter(y => y > 1970).sort((a, b) => b - a);
}

export default {
  id: 'stats',
  title: '统计',
  icon: 'chart',
  order: 3,
  canDisable: true,
  styles: ['./modules/stats/view.css', './modules/weekly/view.css'],

  mount(root, ctx) {
    const todayKey = dateKey();
    const todayTs = keyToTime(todayKey);
    let scope = SCOPES.includes(ctx.ui.get('statsScope', 'week')) ? ctx.ui.get('statsScope', 'week') : 'week';
    let anchor = validKey(ctx.ui.get('statsAnchor', '')) ? ctx.ui.get('statsAnchor', '') : todayKey;
    if (!validKey(anchor) || keyToTime(anchor) > todayTs) anchor = todayKey;

    let donutGroup = ['tag', 'task'].includes(ctx.ui.get('statsDonutGroup', 'tag'))
      ? ctx.ui.get('statsDonutGroup', 'tag') : 'tag';
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentHalf = now.getMonth() < 6 ? 'h1' : 'h2';
    let heatYear = Number(ctx.ui.get('statsHeatYear', 0)) || new Date(keyToTime(anchor)).getFullYear();
    if (!Number.isFinite(heatYear) || heatYear < 1971) heatYear = currentYear;
    if (heatYear > currentYear) heatYear = currentYear;
    let heatHalf = ['h1', 'h2'].includes(ctx.ui.get('statsHeatHalf', ''))
      ? ctx.ui.get('statsHeatHalf', '') : currentHalf;
    let tagFilter = String(ctx.ui.get('statsTagFilter', '') || '').slice(0, 12);
    let taskFilter = String(ctx.ui.get('statsTaskFilter', '') || '').slice(0, 120);
    let filterOpen = !!(tagFilter || taskFilter);
    const NONE = '__none__';

    const page = el('div', { class: 'page stats-page' });
    const dataPane = el('div', { class: 'stats-pane stats-data-pane', 'data-ref': 'dataPane' });
    root.append(page);

    const filterCard = el('div', { class: 'stats-filter card', 'data-ref': 'filterCard', hidden: !filterOpen }, [
      el('span', { class: 'stats-filter-label', text: '筛选' }),
      el('select', { class: 'select stats-filter-select', 'data-ref': 'filterTag', title: '按标签筛选统计' }),
      el('select', { class: 'select stats-filter-select stats-filter-task', 'data-ref': 'filterTask', title: '按任务筛选统计' }),
      el('button', {
        class: 'btn btn-ghost btn-sm stats-filter-clear',
        'data-ref': 'filterClear',
        text: '清除',
        title: '恢复全部记录',
      }),
      el('span', { class: 'stats-filter-hint', 'data-ref': 'filterHint' }),
    ]);

    page.append(
      el('header', { class: 'page-head page-head-row stats-head' }, [
        el('div', {}, [
          el('h1', { text: '统计' }),
          el('p', { text: '先看全年节奏，再按日 / 周 / 月 / 季 / 年向下看。' }),
        ]),
        el('div', { class: 'stats-head-tools' }, [
          el('button', {
            class: 'btn btn-ghost btn-sm stats-filter-toggle',
            'data-ref': 'filterToggle',
            title: '按标签或任务筛选',
          }, [
            el('span', { text: '筛选' }),
            el('span', { class: 'stats-filter-count', 'data-ref': 'filterCount' }),
          ]),
          el('button', {
            class: 'btn btn-ghost btn-sm stats-review-jump',
            'data-ref': 'reviewJump',
            text: '阶段回顾 ↓',
            title: '跳到这一阶段的回顾',
          }),
        ]),
      ]),
      dataPane,
    );

    dataPane.append(
      filterCard,

      el('div', { class: 'card card-pad heat-card stats-heat-card' }, [
        el('div', { class: 'card-head heat-head' }, [
          el('h3', { class: 'card-title' }, [el('span', { html: icon('calendar') }), el('span', { text: '专注热力图' })]),
          el('select', { class: 'select stats-year-select', 'data-ref': 'heatYear', title: '查看某一年上半年 / 下半年的热力图' }),
          el('div', { class: 'seg seg-sm stats-heat-half', 'data-ref': 'heatHalf' }, [
            el('button', { dataset: { half: 'h1' }, text: '上半年' }),
            el('button', { dataset: { half: 'h2' }, text: '下半年' }),
          ]),
          el('span', { class: 'card-sub', 'data-ref': 'heatSum', text: '' }),
        ]),
        el('div', { class: 'heat-body' }, [
          el('div', { class: 'heat-days', 'data-ref': 'heatDays' }),
          el('div', { class: 'heat-main' }, [
            el('div', { class: 'heat-months', 'data-ref': 'heatMonths' }),
            el('div', { class: 'heat-grid', 'data-ref': 'heat' }),
          ]),
        ]),
        el('div', { class: 'heat-legend' }, [
          el('span', { class: 'heat-legend-note', text: '少' }),
          el('i', { class: 'heat-legend-bar', title: '颜色越深，专注时间越长：0 小时最浅，8 小时最深，中间线性过渡' }),
          el('span', { class: 'heat-legend-note', text: '多' }),
          el('span', { class: 'heat-legend-hint', text: '点格子可下钻到当天' }),
        ]),
      ]),

      el('div', { class: 'stats-scope card' }, [
        el('div', { class: 'seg stats-scope-seg', 'data-ref': 'scopeSeg' }, [
          el('button', { dataset: { sc: 'day' }, text: '日' }),
          el('button', { dataset: { sc: 'week' }, text: '周' }),
          el('button', { dataset: { sc: 'month' }, text: '月' }),
          el('button', { dataset: { sc: 'quarter' }, text: '季' }),
          el('button', { dataset: { sc: 'year' }, text: '年' }),
        ]),
        el('div', { class: 'stats-period-nav' }, [
          el('button', { class: 'stats-period-btn', 'data-ref': 'periodPrev', title: '上一段', text: '‹' }),
          el('strong', { class: 'stats-period-label', 'data-ref': 'periodLabel', text: '' }),
          el('button', { class: 'stats-period-btn', 'data-ref': 'periodNext', title: '下一段', text: '›' }),
          el('button', { class: 'btn btn-ghost btn-sm stats-today-btn', 'data-ref': 'todayBtn', text: '回到今天' }),
        ]),
        el('span', { class: 'stats-scope-note', text: '下方数据都跟随这个范围' }),
      ]),

      el('div', { class: 'stat-cards stats-kpis' }, [
        kpiCard('kpiMin', '专注时长', '分钟', icon('clock')),
        kpiCard('kpiCount', '完成番茄', '个', icon('target')),
        kpiCard('kpiRate', '完成率', '%', icon('check')),
        kpiCard('kpiDays', '有记录天数', '天', icon('calendar')),
      ]),

      el('div', { class: 'stats-insight', 'data-ref': 'insight' }, [
        el('span', { class: 'stats-insight-ico', html: icon('spark') }),
        el('span', { class: 'stats-insight-text', 'data-ref': 'insightText', text: '' }),
      ]),

      el('div', { class: 'card card-pad chart-card trend-card' }, [
        el('div', { class: 'card-head' }, [
          el('h3', { class: 'card-title' }, [el('span', { html: icon('chart') }), el('span', { text: '专注趋势' })]),
          el('span', { class: 'card-sub stats-trend-unit', 'data-ref': 'trendUnit', text: '' }),
          el('span', { class: 'card-sub stats-trend-meta', 'data-ref': 'trendMeta', text: '' }),
        ]),
        el('div', { class: 'bars stats-bars', 'data-ref': 'bars' }),
      ]),

      el('div', { class: 'stats-duo' }, [
        el('div', { class: 'card card-pad donut-card' }, [
          el('div', { class: 'card-head donut-head' }, [
            el('h3', { class: 'card-title', 'data-ref': 'donutTitle' }, [el('span', { html: icon('chart') }), el('span', { text: '分类占比' })]),
            el('div', { class: 'seg seg-sm', 'data-ref': 'donutGroup' }, [
              el('button', { dataset: { gp: 'tag' }, text: '按标签' }),
              el('button', { dataset: { gp: 'task' }, text: '按任务' }),
            ]),
          ]),
          el('div', { class: 'donut-wrap' }, [
            el('div', { class: 'donut-ring', 'data-ref': 'donutRing' }),
            el('div', { class: 'donut-legend', 'data-ref': 'donutLegend' }),
          ]),
        ]),

        el('div', { class: 'card card-pad slot-card' }, [
          el('div', { class: 'card-head' }, [
            el('h3', { class: 'card-title' }, [el('span', { html: icon('clock') }), el('span', { text: '时段分布' })]),
            el('span', { class: 'card-sub', 'data-ref': 'slotSub', text: '' }),
          ]),
          el('div', { class: 'slot-list', 'data-ref': 'slots' }),
          el('p', { class: 'slot-insight', 'data-ref': 'slotInsight', text: '' }),
        ]),
      ]),

      el('div', { class: 'card card-pad dist-card' }, [
        el('div', { class: 'card-head' }, [
          el('h3', { class: 'card-title' }, [el('span', { html: icon('target') }), el('span', { text: '任务时间分布' })]),
          el('span', { class: 'card-sub', 'data-ref': 'distTotal', text: '' }),
        ]),
        el('div', { class: 'dist-list', 'data-ref': 'dist' }),
      ]),

      el('div', { class: 'card card-pad year-compare-card', 'data-ref': 'yearCompare', hidden: true }, [
        el('div', { class: 'card-head' }, [
          el('h3', { class: 'card-title' }, [el('span', { html: icon('calendar') }), el('span', { text: '历年对比' })]),
          el('span', { class: 'card-sub', text: '近 5 年 · 点年份切换' }),
        ]),
        el('div', { class: 'year-compare-list', 'data-ref': 'yearList' }),
      ]),

      el('div', { class: 'stats-review-host', 'data-ref': 'reviewHost' }),
    );

    const refs = {
      dataPane,
      filterCard,
      filterToggle: root.querySelector('[data-ref="filterToggle"]'),
      reviewJump: root.querySelector('[data-ref="reviewJump"]'),
      reviewHost: root.querySelector('[data-ref="reviewHost"]'),
      filterCount: root.querySelector('[data-ref="filterCount"]'),
      filterTag: root.querySelector('[data-ref="filterTag"]'),
      filterTask: root.querySelector('[data-ref="filterTask"]'),
      filterClear: root.querySelector('[data-ref="filterClear"]'),
      filterHint: root.querySelector('[data-ref="filterHint"]'),
      heatYear: root.querySelector('[data-ref="heatYear"]'),
      heatHalf: root.querySelector('[data-ref="heatHalf"]'),
      heatDays: root.querySelector('[data-ref="heatDays"]'),
      heatMonths: root.querySelector('[data-ref="heatMonths"]'),
      heat: root.querySelector('[data-ref="heat"]'),
      heatSum: root.querySelector('[data-ref="heatSum"]'),
      scopeSeg: root.querySelector('[data-ref="scopeSeg"]'),
      periodPrev: root.querySelector('[data-ref="periodPrev"]'),
      periodNext: root.querySelector('[data-ref="periodNext"]'),
      periodLabel: root.querySelector('[data-ref="periodLabel"]'),
      todayBtn: root.querySelector('[data-ref="todayBtn"]'),
      kpiMin: root.querySelector('[data-ref="kpiMin"]'),
      kpiMinSub: root.querySelector('[data-ref="kpiMinSub"]'),
      kpiCount: root.querySelector('[data-ref="kpiCount"]'),
      kpiCountSub: root.querySelector('[data-ref="kpiCountSub"]'),
      kpiRate: root.querySelector('[data-ref="kpiRate"]'),
      kpiRateSub: root.querySelector('[data-ref="kpiRateSub"]'),
      kpiDays: root.querySelector('[data-ref="kpiDays"]'),
      kpiDaysSub: root.querySelector('[data-ref="kpiDaysSub"]'),
      kpiLabels: Array.from(root.querySelectorAll('[data-ref="kpiLabel"]')),
      insightText: root.querySelector('[data-ref="insightText"]'),
      bars: root.querySelector('[data-ref="bars"]'),
      trendUnit: root.querySelector('[data-ref="trendUnit"]'),
      trendMeta: root.querySelector('[data-ref="trendMeta"]'),
      donutGroup: root.querySelector('[data-ref="donutGroup"]'),
      donutTitle: root.querySelector('[data-ref="donutTitle"]'),
      donutRing: root.querySelector('[data-ref="donutRing"]'),
      donutLegend: root.querySelector('[data-ref="donutLegend"]'),
      slotSub: root.querySelector('[data-ref="slotSub"]'),
      slots: root.querySelector('[data-ref="slots"]'),
      slotInsight: root.querySelector('[data-ref="slotInsight"]'),
      distTotal: root.querySelector('[data-ref="distTotal"]'),
      dist: root.querySelector('[data-ref="dist"]'),
      yearCompare: root.querySelector('[data-ref="yearCompare"]'),
      yearList: root.querySelector('[data-ref="yearList"]'),
    };

    const scrollHost = root.closest('#page-host');
    function keepScroll(fn) {
      if (!scrollHost) { fn(); return; }
      const top = scrollHost.scrollTop;
      fn();
      scrollHost.scrollTop = top;
      requestAnimationFrame(() => {
        if (scrollHost.isConnected) scrollHost.scrollTop = top;
      });
    }

    let reviewCtl = null;
    let reviewReport = null;
    let reviewDelta = null;

    refs.reviewJump.addEventListener('click', () => {
      if (refs.reviewHost) refs.reviewHost.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    for (const seg of root.querySelectorAll('.seg')) {
      seg.addEventListener('mousedown', (e) => {
        if (e.target instanceof Element && e.target.closest('button')) e.preventDefault();
      });
    }

    function commitScope(nextScope, nextAnchor) {
      const s = SCOPES.includes(nextScope) ? nextScope : 'week';
      let a = validKey(nextAnchor) ? nextAnchor : todayKey;
      if (keyToTime(a) > todayTs) a = todayKey;
      if (s === scope && a === anchor) return;
      scope = s;
      anchor = a;
      const patch = { statsScope: scope, statsAnchor: anchor };
      if (s === 'year') {
        const y = new Date(keyToTime(a)).getFullYear();
        if (y !== heatYear) {
          heatYear = y;
          patch.statsHeatYear = heatYear;
        }
      }
      keepScroll(() => ctx.ui.set(patch));
    }

    refs.scopeSeg.addEventListener('click', (e) => {
      const btn = e.target instanceof Element ? e.target.closest('button[data-sc]') : null;
      if (!btn) return;
      commitScope(btn.dataset.sc, anchor);
    });

    refs.periodPrev.addEventListener('click', () => {
      const range = periodOf(scope, anchor);
      commitScope(scope, dateKey(addDays(range.start, -1)));
    });

    refs.periodNext.addEventListener('click', () => {
      const range = periodOf(scope, anchor);
      const nextStart = nextPeriodStart(scope, range.start);
      if (nextStart > Date.now()) return;
      commitScope(scope, dateKey(nextStart));
    });

    refs.todayBtn.addEventListener('click', () => {
      const y = new Date().getFullYear();
      const half = new Date().getMonth() < 6 ? 'h1' : 'h2';
      if (heatYear !== y || heatHalf !== half) {
        heatYear = y;
        heatHalf = half;
        ctx.ui.set({ statsHeatYear: heatYear, statsHeatHalf: heatHalf });
      }
      commitScope(scope, todayKey);
    });

    refs.heatYear.addEventListener('change', () => {
      const y = Number(refs.heatYear.value);
      if (!Number.isFinite(y) || y === heatYear) return;
      heatYear = y;
      keepScroll(() => {
        ctx.ui.set({ statsHeatYear: heatYear });
        render();
      });
    });

    refs.heatHalf.addEventListener('click', (e) => {
      const btn = e.target instanceof Element ? e.target.closest('button[data-half]') : null;
      if (!btn || btn.dataset.half === heatHalf) return;
      heatHalf = btn.dataset.half;
      keepScroll(() => {
        ctx.ui.set({ statsHeatHalf: heatHalf });
        render();
      });
    });

    refs.heat.addEventListener('click', (e) => {
      const cell = e.target instanceof Element ? e.target.closest('.heat-cell[data-key]') : null;
      if (!cell || cell.classList.contains('is-future')) return;
      commitScope('day', cell.dataset.key);
    });

    refs.donutGroup.addEventListener('click', (e) => {
      const btn = e.target instanceof Element ? e.target.closest('button[data-gp]') : null;
      if (!btn || btn.dataset.gp === donutGroup) return;
      donutGroup = btn.dataset.gp;
      keepScroll(() => ctx.ui.set({ statsDonutGroup: donutGroup }));
    });

    refs.yearList.addEventListener('click', (e) => {
      const row = e.target instanceof Element ? e.target.closest('[data-year]') : null;
      if (!row) return;
      commitScope('year', row.dataset.year + '-01-01');
    });

    function applyFilterVisibility() {
      refs.filterCard.hidden = !filterOpen;
      const n = (tagFilter ? 1 : 0) + (taskFilter ? 1 : 0);
      refs.filterCount.textContent = n ? String(n) : '';
      refs.filterToggle.classList.toggle('is-on', filterOpen || n > 0);
      refs.filterToggle.setAttribute('aria-expanded', filterOpen ? 'true' : 'false');
    }

    refs.filterToggle.addEventListener('click', () => {
      filterOpen = !filterOpen;
      applyFilterVisibility();
    });

    refs.filterTag.addEventListener('change', () => {
      tagFilter = refs.filterTag.value || '';
      filterOpen = true;
      keepScroll(() => {
        ctx.ui.set({ statsTagFilter: tagFilter });
        applyFilterVisibility();
        render();
      });
    });

    refs.filterTask.addEventListener('change', () => {
      taskFilter = refs.filterTask.value || '';
      filterOpen = true;
      keepScroll(() => {
        ctx.ui.set({ statsTaskFilter: taskFilter });
        applyFilterVisibility();
        render();
      });
    });

    refs.filterClear.addEventListener('click', () => {
      if (!tagFilter && !taskFilter) return;
      tagFilter = '';
      taskFilter = '';
      keepScroll(() => {
        ctx.ui.set({ statsTagFilter: '', statsTaskFilter: '' });
        applyFilterVisibility();
        render();
      });
    });

    /** 与 selectors 的 tagStats / taskStats 保持同一口径：删掉任务的历史记录归「未指定」 */
    function taskNameOf(s, taskById) {
      const task = s.taskId ? taskById.get(s.taskId) : null;
      return s.taskTitle || (task && task.title) || '未指定任务';
    }

    function tagNameOf(s, taskById) {
      const task = s.taskId ? taskById.get(s.taskId) : null;
      return s.tag || (task && task.tag) || '未指定';
    }

    function filteredData(data) {
      if (!tagFilter && !taskFilter) return data;
      const taskById = new Map((data.tasks || []).map(t => [t.id, t]));
      const sessions = data.sessions.filter(s => {
        if (s.kind !== 'focus') return true;
        if (tagFilter) {
          const tag = tagNameOf(s, taskById);
          if (tagFilter === NONE ? tag !== '未指定' : tag !== tagFilter) return false;
        }
        if (taskFilter) {
          const name = taskNameOf(s, taskById);
          if (taskFilter === NONE ? name !== '未指定任务' : name !== taskFilter) return false;
        }
        return true;
      });
      return { ...data, sessions };
    }

    function option(value, label) {
      return el('option', { value, text: label });
    }

    function fillFilterOptions(data) {
      const tagRows = tagStats(data, 0).tags;
      const taskRows = taskStats(data, 0).tasks;
      const tags = tagRows.map(x => x.tag).filter(x => x !== '未指定');
      const tasks = taskRows.map(x => x.task).filter(x => x !== '未指定任务');

      clear(refs.filterTag);
      refs.filterTag.append(option('', '全部标签'));
      for (const tag of tags) refs.filterTag.append(option(tag, tag));
      refs.filterTag.append(option(NONE, '未指定标签'));
      if (tagFilter && tagFilter !== NONE && !tags.includes(tagFilter)) {
        refs.filterTag.append(option(tagFilter, tagFilter + '（无记录）'));
      }
      refs.filterTag.value = tagFilter || '';

      clear(refs.filterTask);
      refs.filterTask.append(option('', '全部任务'));
      for (const task of tasks) refs.filterTask.append(option(task, task));
      refs.filterTask.append(option(NONE, '未指定任务'));
      if (taskFilter && taskFilter !== NONE && !tasks.includes(taskFilter)) {
        refs.filterTask.append(option(taskFilter, taskFilter + '（无记录）'));
      }
      refs.filterTask.value = taskFilter || '';

      const bits = [];
      if (tagFilter) bits.push('标签：' + (tagFilter === NONE ? '未指定' : tagFilter));
      if (taskFilter) bits.push('任务：' + (taskFilter === NONE ? '未指定' : taskFilter));
      refs.filterHint.textContent = bits.length
        ? '只统计 ' + bits.join(' · ') + ' 的专注记录'
        : '只影响统计页，不改动记录';
      refs.filterClear.disabled = !bits.length;
      refs.filterTask.classList.toggle('is-active', !!taskFilter);
      refs.filterTag.classList.toggle('is-active', !!tagFilter);
    }

    function fillYearOptions(data) {
      const selected = heatYear;
      const years = buildYears(data, selected);
      clear(refs.heatYear);
      for (const y of years) refs.heatYear.append(option(String(y), y + ' 年'));
      if (!years.includes(selected)) refs.heatYear.append(option(String(selected), selected + ' 年'));
      refs.heatYear.value = String(selected);
    }

    function mountReview() {
      if (reviewCtl) return;
      reviewCtl = weeklyView.mount(refs.reviewHost, ctx, {
        embedded: true,
        reviewOnly: true,
        getReport: () => reviewReport,
        getDelta: () => reviewDelta,
        getData: () => filteredData(ctx.data),
      });
    }

    function render() {
      fillFilterOptions(ctx.data);
      applyFilterVisibility();
      const data = filteredData(ctx.data);
      const range = periodOf(scope, anchor);
      const prev = previousRange(scope, range, Date.now());
      const cur = summarize(data, range.start, range.end);
      const before = summarize(data, prev.start, prev.end);

      fillYearOptions(ctx.data);
      renderHeat(data, range);
      renderPeriod(range);
      renderKpis(cur, before, range);
      renderInsight(data, cur, before, range);
      renderTrend(data, range);
      renderDonut(data, range);
      renderSlots(data, range);
      renderDist(data, range);
      renderYearCompare(data, range);

      reviewReport = rangeReport(data, dateKey(range.start), dateKey(range.end), {
        kind: scope,
        label: range.label,
      });
      reviewDelta = {
        deltaPct: before.minutes ? Math.round(((cur.minutes - before.minutes) / before.minutes) * 100) : null,
        prevMinutes: before.minutes,
      };
      if (!reviewCtl) mountReview();
      else reviewCtl.refresh();
    }

    function renderHeat(data, range) {
      const year = heatYear;
      const halfLabel = heatHalf === 'h1' ? '上半年' : '下半年';
      const first = keyToTime(year + (heatHalf === 'h1' ? '-01-01' : '-07-01'));
      const last = keyToTime(year + (heatHalf === 'h1' ? '-06-30' : '-12-31'));
      const gridStart = startOfWeekTs(first);
      const gridEnd = addDays(startOfWeekTs(last), 6);
      const cols = Math.floor(dayDiff(dateKey(gridStart), dateKey(gridEnd)) / 7) + 1;

      for (const b of refs.heatHalf.children) {
        const active = b.dataset.half === heatHalf;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      }

      const map = new Map();
      for (const s of data.sessions || []) {
        if (s.kind !== 'focus' || !Number.isFinite(s.start)) continue;
        const k = dateKey(s.start);
        map.set(k, (map.get(k) || 0) + (s.min || 0));
      }

      clear(refs.heat);
      clear(refs.heatDays);
      clear(refs.heatMonths);

      const DOW_LABEL = ['周一', '', '周三', '', '周五', '', '周日'];
      DOW_LABEL.forEach((t, i) => {
        refs.heatDays.append(el('span', { class: 'heat-day' + (i === 0 || i === 6 ? ' is-edge' : ''), text: t }));
      });

      const columns = [];
      let lastMonth = '';
      let lastLabelCol = -9;
      for (let c = 0; c < cols; c++) {
        const keys = [];
        let label = '';
        for (let r = 0; r < 7; r++) {
          const ts = addDays(gridStart, c * 7 + r);
          const k = dateKey(ts);
          keys.push(ts >= first && ts <= last ? k : '');
        }
        const firstKey = keys.find(Boolean);
        if (firstKey) {
          const m = String(Number(firstKey.slice(5, 7)));
          if (m !== lastMonth) {
            lastMonth = m;
            if (c - lastLabelCol >= 3) { label = m + '月'; lastLabelCol = c; }
          }
        }
        columns.push({ keys, label });
      }

      columns.forEach(col => {
        refs.heatMonths.append(el('span', { class: 'heat-month', text: col.label }));
      });

      const scopeStart = dateKey(range.start);
      const scopeEnd = dateKey(range.end);
      const highlightScope = scope !== 'year';

      columns.forEach(col => {
        col.keys.forEach(k => {
          if (!k) {
            refs.heat.append(el('i', { class: 'heat-cell is-blank' }));
            return;
          }
          const min = map.get(k) || 0;
          const pct = Math.round(heatProgress(min) * 100);
          const lvText = min ? ' · 约 ' + pct + '% 满格' : ' · 没有记录';
          const inScope = highlightScope && k >= scopeStart && k <= scopeEnd;
          const cell = el('i', {
            class: 'heat-cell'
              + (k === todayKey ? ' is-today' : '')
              + (k > todayKey ? ' is-future' : '')
              + (inScope ? ' is-scope' : '')
              + (scope === 'day' && k === anchor ? ' is-selected' : ''),
            dataset: { key: k },
            title: k + '：' + humanDuration(min) + lvText,
          });
          cell.style.setProperty('--heat-light', heatColor(min, false));
          cell.style.setProperty('--heat-dark', heatColor(min, true));
          refs.heat.append(cell);
        });
      });

      let activeDays = 0;
      let sumMin = 0;
      const firstKey = dateKey(first);
      const lastKey = dateKey(last);
      for (const [k, min] of map) {
        if (k < firstKey || k > lastKey || !min) continue;
        activeDays++;
        sumMin += min;
      }
      refs.heatSum.textContent = activeDays
        ? year + ' 年 · ' + halfLabel + ' · ' + activeDays + ' 天有记录 · 共 ' + humanDuration(sumMin)
        : year + ' 年 · ' + halfLabel + ' · 还没有记录';
    }

    function renderPeriod(range) {
      for (const b of refs.scopeSeg.children) b.classList.toggle('is-active', b.dataset.sc === scope);
      refs.periodLabel.textContent = range.label;
      const nextStart = nextPeriodStart(scope, range.start);
      refs.periodNext.disabled = nextStart > Date.now();
      refs.todayBtn.hidden = range.current;
    }

    function renderKpis(cur, before, range) {
      const labels = [range.word + '专注', '完成番茄', '完成率', '有记录天数'];
      refs.kpiLabels.forEach((node, i) => { node.textContent = labels[i]; });
      refs.kpiMin.textContent = String(cur.minutes);
      refs.kpiCount.textContent = String(cur.completed);
      refs.kpiRate.textContent = cur.totalSessions ? String(cur.rate) : '—';
      refs.kpiDays.textContent = String(cur.activeDays);

      setKpiSub(refs.kpiMinSub, deltaOf(cur.minutes, before.minutes, 'min', range.current, cur.totalSessions > 0, before.totalSessions > 0));
      setKpiSub(refs.kpiCountSub, deltaOf(cur.completed, before.completed, 'count', range.current, cur.totalSessions > 0, before.totalSessions > 0));
      setKpiSub(refs.kpiRateSub, deltaOf(cur.rate, before.rate, 'rate', range.current, cur.totalSessions > 0, before.totalSessions > 0));
      setKpiSub(refs.kpiDaysSub, deltaOf(cur.activeDays, before.activeDays, 'days', range.current, cur.totalSessions > 0, before.totalSessions > 0));
    }

    function setKpiSub(node, delta) {
      node.textContent = delta.text;
      node.classList.toggle('is-up', delta.tone === 'up');
      node.classList.toggle('is-down', delta.tone === 'down');
    }

    function renderInsight(data, cur, before, range) {
      if (!cur.totalSessions) {
        refs.insightText.textContent = range.word + '还没有专注记录，完成第一个番茄后这里会给出阶段结论。';
        return;
      }
      const top = taskStats(data, range.start, range.end).tasks
        .find(x => x.task && x.task !== '未指定任务');
      const parts = [range.word + '专注 ' + humanDuration(cur.minutes) + '，完成 ' + cur.completed + ' 个番茄'];
      if (top) parts.push('最多时间给了「' + top.task + '」');
      const d = cur.minutes - before.minutes;
      if (before.totalSessions && d) {
        parts.push((range.current ? '较上期同期' : '较上期') + (d > 0 ? '多 ' : '少 ') + humanDuration(Math.abs(d)));
      } else if (before.totalSessions) {
        parts.push((range.current ? '较上期同期' : '较上期') + '持平');
      } else {
        parts.push('上期没有记录');
      }
      refs.insightText.textContent = parts.join('；') + '。';
    }

    function bucketList(scope, range) {
      const out = [];
      if (scope === 'day') {
        for (let h = 0; h < 24; h++) {
          out.push({
            from: range.start + h * 3600000,
            to: range.start + (h + 1) * 3600000 - 1,
            label: h % 3 === 0 ? String(h) : '',
            name: h + ':00–' + (h + 1) + ':00',
          });
        }
        return out;
      }
      if (scope === 'week') {
        for (let i = 0; i < 7; i++) {
          const from = addDays(range.start, i);
          out.push({ from, to: addDays(from, 1) - 1, label: '周' + WEEK_CN[(i + 1) % 7], name: dateKey(from) });
        }
        return out;
      }
      if (scope === 'month') {
        let from = range.start;
        let d = 1;
        const lastDate = new Date(range.end).getDate();
        while (from <= range.end) {
          const to = Math.min(range.end, addDays(from, 1) - 1);
          out.push({ from, to, label: d === 1 || d % 5 === 0 || d === lastDate ? String(d) : '', name: d + ' 日' });
          from = addDays(from, 1);
          d++;
        }
        return out;
      }
      if (scope === 'quarter') {
        let from = range.start;
        let i = 0;
        while (from <= range.end) {
          const to = Math.min(range.end, addDays(from, 7) - 1);
          const fd = new Date(from);
          out.push({
            from,
            to,
            label: i % 2 === 0 ? (fd.getMonth() + 1) + '/' + fd.getDate() : '',
            name: fmtDayShort(from) + '–' + fmtDayShort(to),
          });
          from = addDays(from, 7);
          i++;
        }
        return out;
      }
      const y = new Date(range.start).getFullYear();
      for (let m = 0; m < 12; m++) {
        const from = new Date(y, m, 1).getTime();
        const to = new Date(y, m + 1, 1).getTime() - 1;
        out.push({ from, to, label: (m + 1) + '月', name: (m + 1) + '月' });
      }
      return out;
    }

    function renderTrend(data, range) {
      const buckets = bucketList(scope, range);
      const values = buckets.map(b => {
        let min = 0;
        let count = 0;
        for (const s of data.sessions || []) {
          if (s.kind !== 'focus' || !Number.isFinite(s.start)) continue;
          if (s.start < b.from || s.start > b.to) continue;
          min += s.min || 0;
          if (s.completed) count++;
        }
        return { ...b, min, count };
      });

      const max = Math.max(60, ...values.map(x => x.min));
      const total = values.reduce((a, x) => a + x.min, 0);
      const activeBuckets = values.filter(x => x.min > 0);
      const peak = activeBuckets.length
        ? activeBuckets.reduce((a, b) => (b.min > a.min ? b : a))
        : null;
      const showValues = values.length <= 14;

      const unitText = {
        day: '按小时',
        week: '按天',
        month: '按天',
        quarter: '按周',
        year: '按月',
      }[scope];
      refs.trendUnit.textContent = unitText;

      if (!total) {
        refs.trendMeta.textContent = range.word + '还没有记录';
      } else if (scope === 'day') {
        refs.trendMeta.textContent = '共 ' + humanDuration(total) + (peak ? ' · 峰值 ' + peak.name : '');
      } else {
        const avg = Math.round(total / Math.max(1, activeBuckets.length));
        refs.trendMeta.textContent = '共 ' + humanDuration(total) + ' · 活跃段日均 ' + humanDurationShort(avg);
      }

      clear(refs.bars);
      const now = Date.now();
      values.forEach((b, i) => {
        const h = Math.max(b.min ? 4 : 2, Math.round((b.min / max) * 100));
        const isNow = now >= b.from && now <= b.to;
        refs.bars.append(el('div', { class: 'bar-col trend-col' + (isNow ? ' is-today' : ''), title: b.name + '：' + humanDuration(b.min) + (b.count ? ' · ' + b.count + ' 个番茄' : '') }, [
          el('span', { class: 'bar-value trend-value', text: showValues && b.min ? humanDurationShort(b.min) : '' }),
          el('div', { class: 'bar-track trend-track' }, [
            el('div', { class: 'bar-fill trend-fill' + (b.min ? '' : ' is-empty'), style: 'height:' + h + '%' }),
          ]),
          el('span', { class: 'bar-label trend-label', text: b.label }),
        ]));
      });

      if (!total) {
        refs.bars.append(el('span', { class: 'bars-hint', text: range.word + '还没有专注记录' }));
      }
    }

    function renderDonut(data, range) {
      for (const b of refs.donutGroup.children) b.classList.toggle('is-active', b.dataset.gp === donutGroup);
      if (refs.donutTitle && refs.donutTitle.lastElementChild) {
        refs.donutTitle.lastElementChild.textContent = donutGroup === 'task' ? '任务占比' : '分类占比';
      }
      clear(refs.donutRing);
      clear(refs.donutLegend);

      const byTag = tagStats(data, range.start, range.end);
      const byTask = donutGroup === 'task' ? taskStats(data, range.start, range.end) : null;
      const total = byTask ? byTask.total : byTag.total;
      const rows = byTask
        ? byTask.tasks.map(t => ({ name: t.task, min: t.min }))
        : byTag.tags.map(t => ({ name: t.tag, min: t.min }));

      if (!total) {
        refs.donutRing.append(el('div', { class: 'donut-empty' }, [
          el('span', { html: icon('chart') }),
          el('strong', { text: range.word + '还没有记录' }),
          el('span', { text: donutGroup === 'task' ? '做一次专注并选上任务，这里会按任务分块' : '做一次专注，这里会按任务标签分块' }),
        ]));
        return;
      }

      const parts = rows.slice(0, 6);
      const restMin = rows.slice(6).reduce((a, t) => a + t.min, 0);
      if (restMin) parts.push({ name: '其他', min: restMin });

      const C = 2 * Math.PI * 42;
      let offset = 0;
      let markup = '';
      parts.forEach((p, i) => {
        const len = (p.min / total) * C;
        const color = DONUT_COLORS[i % DONUT_COLORS.length];
        markup += '<circle class="donut-seg" cx="50" cy="50" r="42" fill="none" stroke="' + color
          + '" stroke-width="15" stroke-dasharray="' + len.toFixed(2) + ' ' + (C - len).toFixed(2)
          + '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 50 50)"/>';
        offset += len;
      });
      refs.donutRing.append(svg(markup, { viewBox: '0 0 100 100', class: 'donut-svg' }));
      refs.donutRing.append(el('div', { class: 'donut-center' }, [
        el('strong', { class: 'num', text: humanDurationShort(total) }),
        el('span', { text: range.word + '专注' }),
      ]));

      parts.forEach((p, i) => {
        const pct = Math.max(1, Math.round((p.min / total) * 100));
        refs.donutLegend.append(el('div', { class: 'donut-row' }, [
          el('i', { class: 'donut-dot', style: 'background:' + DONUT_COLORS[i % DONUT_COLORS.length] }),
          el('span', { class: 'donut-name', text: p.name, title: p.name }),
          el('span', { class: 'donut-pct num', text: pct + '%' }),
          el('span', { class: 'donut-min num', text: humanDurationShort(p.min) }),
        ]));
      });
    }

    function renderSlots(data, range) {
      refs.slotSub.textContent = range.word;
      const { slots, total, peak } = slotStats(data, range.start, range.end);
      clear(refs.slots);
      const max = Math.max(1, ...slots.map(s => s.min));
      slots.forEach(s => {
        const pct = total ? Math.round((s.min / total) * 100) : 0;
        refs.slots.append(el('div', { class: 'slot-row' }, [
          el('div', { class: 'slot-label' }, [
            el('strong', { text: s.label }),
            el('span', { text: s.hint }),
          ]),
          el('div', { class: 'slot-track' }, [
            el('div', { class: 'slot-fill' + (s.min ? '' : ' is-empty'), style: 'width:' + (s.min ? Math.max(6, Math.round((s.min / max) * 100)) : 0) + '%' }),
          ]),
          el('span', { class: 'slot-val num', text: s.min ? humanDurationShort(s.min) : '—', title: pct + '%' }),
        ]));
      });

      if (!total) {
        refs.slotInsight.textContent = range.word + '还没有专注记录，开一个番茄就能看到时段分布';
      } else {
        refs.slotInsight.textContent = range.word + '最常在「' + peak.label
          + '」专注：' + humanDuration(peak.min) + '，占 ' + Math.round((peak.min / total) * 100) + '%';
      }
    }

    function renderDist(data, range) {
      const result = taskStats(data, range.start, range.end);
      const list = result.tasks.slice(0, 6);
      const total = result.total;
      refs.distTotal.textContent = total ? range.word + '累计 ' + humanDuration(total) : '';

      clear(refs.dist);
      if (!list.length) {
        refs.dist.append(el('div', { class: 'empty' }, [
          el('span', { html: icon('target') }),
          el('strong', { text: range.word + '还没有专注记录' }),
          el('span', { text: '完成第一个番茄后，这里会显示时间花在了哪些任务上' }),
        ]));
        return;
      }

      const max = Math.max(1, ...list.map(x => x.min));
      for (const item of list) {
        const pct = total ? Math.round((item.min / total) * 100) : 0;
        refs.dist.append(el('div', { class: 'dist-row' }, [
          el('span', { class: 'dist-name', text: item.task, title: item.task }),
          el('div', { class: 'dist-track' }, [
            el('div', { class: 'dist-fill', style: 'width:' + Math.max(4, Math.round((item.min / max) * 100)) + '%' }),
          ]),
          el('span', { class: 'dist-pct num', text: pct + '%' }),
          el('span', { class: 'dist-val num', text: humanDurationShort(item.min) }),
        ]));
      }
    }

    function renderYearCompare(data, range) {
      const isYear = scope === 'year';
      refs.yearCompare.hidden = !isYear;
      if (!isYear) return;

      const selected = new Date(range.start).getFullYear();
      const years = [];
      for (let y = selected; y >= selected - 4; y--) years.push(y);
      const rows = years.map(y => {
        const s = summarize(data, new Date(y, 0, 1).getTime(), new Date(y, 11, 31, 23, 59, 59, 999).getTime());
        return { year: y, ...s };
      });
      const max = Math.max(60, ...rows.map(r => r.minutes));

      clear(refs.yearList);
      for (const r of rows) {
        const row = el('div', {
          class: 'year-compare-row' + (r.year === selected ? ' is-active' : ''),
          dataset: { year: String(r.year) },
          title: '查看 ' + r.year + ' 年',
        }, [
          el('span', { class: 'year-compare-year', text: r.year + ' 年' }),
          el('div', { class: 'year-compare-track' }, [
            el('div', { class: 'year-compare-fill' + (r.minutes ? '' : ' is-empty'), style: 'width:' + Math.max(r.minutes ? 5 : 1, Math.round((r.minutes / max) * 100)) + '%' }),
          ]),
          el('span', { class: 'year-compare-val num', text: r.minutes ? humanDurationShort(r.minutes) : '—' }),
          el('span', { class: 'year-compare-count', text: r.completed ? r.completed + ' 个' : '' }),
        ]);
        refs.yearList.append(row);
      }
    }

    ctx.on('data', render);
    render();
    return () => {
      if (!reviewCtl) return;
      try { weeklyView.unmount(); } catch (e) { /* 忽略分享层收尾失败 */ }
      reviewCtl = null;
    };
  },
};

function kpiCard(valueRef, label, unit, ico) {
  return el('div', { class: 'card stat-card' }, [
    el('div', { class: 'stat-ico', html: ico }),
    el('div', { class: 'stat-body' }, [
      el('div', { class: 'stat-num' }, [
        el('strong', { class: 'num', dataset: { ref: valueRef }, text: '0' }),
        el('span', { class: 'stat-unit', text: unit }),
      ]),
      el('span', { class: 'stat-label', dataset: { ref: 'kpiLabel' }, text: label }),
      el('span', { class: 'stat-sub', dataset: { ref: valueRef + 'Sub' }, text: '' }),
    ]),
  ]);
}

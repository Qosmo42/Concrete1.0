// 日历页：上半区是月历与「每日一句」，下半区是 24 小时时间轴。
// 时间轴上的专注块直接读 sessions，便签存在 data.timelineNotes，按本地日期归档。
import { el, clear, svg } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import {
  dateKey, humanDuration, humanDurationShort, keyToTime, addDays, fmtDay, fmtTime, weekdayCN, annualKeyInYear, dayDiff,
} from '../../core/time.js';
import { festivalInfo } from '../../core/lunar.js';
import { heatLevel } from '../../core/selectors.js';
import { uid } from '../../core/model.js';

// 月历可查看范围与统计页旧月历保持一致。
const CAL_MIN_YEAR = 1900;
const CAL_MAX_YEAR = 2100;

// 200 个心情 / 状态表情，选择器内上下滚动，不把整页铺满。
const MOODS = [
  '🙂', '😄', '😁', '😆', '😊', '😉', '😍', '🤩', '😎', '🥳', '😐', '😑', '🙃', '🤔', '😕', '😟', '😮', '😢', '😭', '🥲',
  '😤', '😠', '😡', '😬', '😅', '😂', '🤣', '😴', '😪', '🥱', '🤯', '😨', '😰', '😱', '😵', '😋', '🤤', '😷', '🤒', '🤕',
  '😇', '🥰', '😘', '😗', '😙', '😚', '🤗', '🤭', '🤫', '🤥', '😶', '😶‍🌫️', '😳', '🥵', '🥶', '😖', '😣', '😞', '😓', '😥',
  '🙄', '😯', '😦', '😧', '😮‍💨', '🤐', '🥴', '🤢', '🤮', '🤧', '😵‍💫', '🤠', '🥸', '😈', '👿', '👹', '👺', '🤡', '💩', '👻',
  '👍', '👎', '👌', '✌️', '🤞', '🤟', '🤘', '🤙', '👈', '👉', '👆', '👇', '☝️', '👏', '🙌', '🤝', '🙏', '💪', '🫶', '👀',
  '🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮', '🐷', '🐸', '🐵', '🐔', '🐧', '🐦', '🦄', '🐝',
  '🌱', '🌿', '🍀', '🌸', '🌼', '🌻', '🌹', '🌷', '🍄', '🌞', '🌙', '⭐', '🌈', '❄️', '🔥', '💧', '🍎', '🍊', '🍋', '🍉',
  '🍇', '🍓', '🍒', '🍑', '🥝', '🍍', '🥥', '🍞', '🍰', '🍫', '🍬', '🍭', '☕', '🍵', '🥤', '🍜', '🍚', '🍕', '⚽', '🏀',
  '🏃', '🚴', '🏊', '🧘', '🎯', '🎮', '🎧', '🎨', '📚', '✏️', '📝', '💻', '📱', '⏰', '🎁', '🎉', '🏆', '🥇', '💡', '🚀',
  '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '💯', '✅', '❌', '⚠️', '♻️', '🌏', '🌊', '🏔️', '🌅', '🌃', '🛏️', '🕯️',
];

const NOTE_COLORS = [
  { key: 'sage', label: '鼠尾草' },
  { key: 'amber', label: '琥珀' },
  { key: 'blue', label: '雾蓝' },
  { key: 'rose', label: '玫瑰' },
  { key: 'violet', label: '紫罗兰' },
  { key: 'sand', label: '沙色' },
];

const TL_HOUR_DEFAULT = 58; // 时间轴默认每小时高度，1 分钟 ≈ 0.9667px
const TL_HOUR_MIN = 26;
const TL_HOUR_MAX = 203; // 58 × 350%：给密集记录留出足够展开空间
let TL_HOUR_H = TL_HOUR_DEFAULT; // Ctrl + 滚轮会改这个值；跨页面保留本次缩放

export default {
  id: 'calendar',
  title: '日历',
  icon: 'calendar',
  order: 3.1,
  canDisable: true,
  styles: ['./modules/calendar/view.css'],

  mount(root, ctx) {
    let todayKey = dateKey();
    const now = new Date();
    let calYear = now.getFullYear();
    let calMonth = now.getMonth(); // 0–11
    let selectedDay = todayKey;
    let draftMood = (ctx.data.diary[selectedDay] && ctx.data.diary[selectedDay].mood) || '';
    let draftNote = (ctx.data.diary[selectedDay] && ctx.data.diary[selectedDay].note) || '';
    let tlDraft = null; // 时间轴便签编辑器：null 关闭；{ id?, start, end, text, memo, color }
    let autoScrollRaf = 0; // 挂载初期补滚动的下一帧句柄，缩放时要取消，避免把锚点滚回去
    let focusMemoOnRender = false; // 双击便签时，编辑器重绘后把焦点放进备注 / 心得输入框
    let tlEditorAnchor = null; // 编辑器浮层的落点（屏幕坐标）；null 时默认贴卡片右侧
    let moodRow = null; // 200 个心情按钮只建一次，避免每次点日期 / 点心情都重造 200 个节点
    let moodButtons = [];
    let activeMoodBtn = null;
    const lunarCache = new Map(); // 同一个月反复翻回来时不重复算农历 / 节气

    root.append(el('div', { class: 'page calendar-page' }, [
      el('header', { class: 'page-head' }, [
        el('h1', { text: '日历' }),
        el('p', { text: '把每个月摊开看，也把每一天按小时记下来。' }),
      ]),

      el('div', { class: 'card card-pad cal-card calendar-card' }, [
        el('div', { class: 'card-head' }, [
          el('h3', { class: 'card-title' }, [el('span', { html: icon('calendar') }), el('span', { text: '专注月历' })]),
          el('div', { class: 'cal-nav' }, [
            el('button', { class: 'btn btn-ghost btn-xs cal-today', 'data-ref': 'calToday', text: '回到今天', title: '回到本月并选中今天' }),
            el('button', { class: 'btn btn-icon cal-arrow cal-year-step', 'data-ref': 'calPrevYear', text: '«', title: '上一年' }),
            el('button', { class: 'btn btn-icon cal-arrow', 'data-ref': 'calPrev', text: '‹', title: '上个月' }),
            el('span', { class: 'cal-title', 'data-ref': 'calTitle', text: '' }),
            el('button', { class: 'btn btn-icon cal-arrow', 'data-ref': 'calNext', text: '›', title: '下个月' }),
            el('button', { class: 'btn btn-icon cal-arrow cal-year-step', 'data-ref': 'calNextYear', text: '»', title: '下一年' }),
          ]),
          el('span', { class: 'card-sub', 'data-ref': 'calSum', text: '' }),
        ]),
        el('div', { class: 'cal-months', 'data-ref': 'calMonths' }),
        // 星期用「周一…周日」整词：英文模式下能直接对到 Mon…Sun，
        // 单字「日」会同时被当成统计页的「日」周期，容易翻错。
        el('div', { class: 'cal-week' }, ['周一', '周二', '周三', '周四', '周五', '周六', '周日'].map(t => el('span', { text: t }))),
        el('div', { class: 'cal-grid', 'data-ref': 'calGrid' }),
        el('div', { class: 'cal-edit', 'data-ref': 'calEdit', hidden: true }),
      ]),

      el('div', { class: 'card card-pad tl-card calendar-timeline-card' }, [
        el('div', { class: 'card-head tl-head' }, [
          el('div', { class: 'tl-head-main' }, [
            el('h3', { class: 'card-title' }, [el('span', { html: icon('clock') }), el('span', { text: '一天时间轴' })]),
            el('span', { class: 'tl-day', 'data-ref': 'tlDay', text: '' }),
            el('span', { class: 'tl-sum', 'data-ref': 'tlSum', text: '' }),
          ]),
          el('div', { class: 'tl-actions' }, [
            el('span', {
              class: 'tl-zoom-hint',
              'data-ref': 'tlZoom',
              text: 'Ctrl + 滚轮缩放',
              title: '按住 Ctrl 在时间轴上滚动：向上放大，向下缩小',
            }),
            el('button', { class: 'btn btn-primary btn-sm', 'data-ref': 'tlAdd', text: '+ 添加便签', title: '在当天留一个时间段便签' }),
            el('button', { class: 'btn btn-ghost btn-sm', 'data-ref': 'tlAddTodo', text: '+ 新建待办', title: '在当天右侧待办列新建一条待办' }),
          ]),
        ]),
        el('div', { class: 'tl-editor', 'data-ref': 'tlEditor', hidden: true }),
        el('div', { class: 'tl-empty-hint', 'data-ref': 'tlEmptyHint', text: '点「添加便签」记下这段时间做了什么；点「新建待办」，或直接在右侧一列双击空白；番茄专注会自动出现在时间轴里。' }),
        el('div', { class: 'tl-scroll', 'data-ref': 'tlScroll', tabindex: '0', 'aria-label': '当天 24 小时时间轴，按住 Ctrl 滚动滚轮可缩放' }, [
          el('div', { class: 'tl-axis', 'data-ref': 'tlAxis' }),
          el('div', { class: 'tl-stage', 'data-ref': 'tlStage' }, [
            el('div', { class: 'tl-grid', 'data-ref': 'tlGrid' }),
            el('div', { class: 'tl-main', 'data-ref': 'tlMain' }),
            el('div', {
              class: 'tl-todo',
              'data-ref': 'tlTodo',
              title: '双击这一列的空白处新建待办；拖动待办上下的把手可以改时间范围',
            }),
          ]),
        ]),
        el('div', { class: 'tl-legend' }, [
          el('span', { class: 'tl-legend-item' }, [el('i', { class: 'tl-legend-dot is-focus' }), el('span', { text: '番茄专注' })]),
          el('span', { class: 'tl-legend-item' }, [el('i', { class: 'tl-legend-dot is-pause' }), el('span', { text: '暂停 / 离开' })]),
          el('span', { class: 'tl-legend-item' }, [el('i', { class: 'tl-legend-dot is-note' }), el('span', { text: '我的便签' })]),
          el('span', { class: 'tl-legend-item' }, [el('i', { class: 'tl-legend-dot is-todo' }), el('span', { text: '待办（右侧列）' })]),
          el('span', { class: 'tl-legend-tip', text: '双击便签写备注；双击专注块写心得；双击待办改内容 / 时间 / 颜色；点待办左侧圆圈标记完成；右侧待办列双击空白即可新建' }),
        ]),
      ]),
    ]));

    const refs = {
      calPrevYear: root.querySelector('[data-ref="calPrevYear"]'),
      calNextYear: root.querySelector('[data-ref="calNextYear"]'),
      calPrev: root.querySelector('[data-ref="calPrev"]'),
      calNext: root.querySelector('[data-ref="calNext"]'),
      calToday: root.querySelector('[data-ref="calToday"]'),
      calMonths: root.querySelector('[data-ref="calMonths"]'),
      calTitle: root.querySelector('[data-ref="calTitle"]'),
      calSum: root.querySelector('[data-ref="calSum"]'),
      calGrid: root.querySelector('[data-ref="calGrid"]'),
      calEdit: root.querySelector('[data-ref="calEdit"]'),
      tlAdd: root.querySelector('[data-ref="tlAdd"]'),
      tlAddTodo: root.querySelector('[data-ref="tlAddTodo"]'),
      tlZoom: root.querySelector('[data-ref="tlZoom"]'),
      tlDay: root.querySelector('[data-ref="tlDay"]'),
      tlSum: root.querySelector('[data-ref="tlSum"]'),
      tlEditor: root.querySelector('[data-ref="tlEditor"]'),
      tlEmptyHint: root.querySelector('[data-ref="tlEmptyHint"]'),
      tlScroll: root.querySelector('[data-ref="tlScroll"]'),
      tlAxis: root.querySelector('[data-ref="tlAxis"]'),
      tlStage: root.querySelector('[data-ref="tlStage"]'),
      tlGrid: root.querySelector('[data-ref="tlGrid"]'),
      tlMain: root.querySelector('[data-ref="tlMain"]'),
      tlTodo: root.querySelector('[data-ref="tlTodo"]'),
    };

    // ---------- 日期 / 倒数日 ----------
    function monthKeyOf(year, month, day) {
      return year + '-' + String(month + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
    }

    function deadlineStartOf(d, year) {
      return d.annual ? annualKeyInYear(d.date, year) : String(d.date || '');
    }

    function deadlineAt(d, key, year) {
      const start = deadlineStartOf(d, year);
      if (!start) return null;
      const end = d.endDate && !d.annual ? String(d.endDate) : start;
      if (end < start || key < start || key > end) return null;
      const days = dayDiff(start, end) + 1;
      const dayIndex = dayDiff(start, key) + 1;
      const range = end !== start;
      const text = (d.title || '倒数日')
        + (d.annual ? '（每年）' : (range ? '（第 ' + dayIndex + ' 天 / 共 ' + days + ' 天）' : ''));
      return { text, range };
    }

    function cachedFestival(key) {
      if (lunarCache.has(key)) return lunarCache.get(key);
      const info = festivalInfo(key);
      if (lunarCache.size > 4096) lunarCache.clear();
      lunarCache.set(key, info);
      return info;
    }

    function syncDraftFromDay() {
      const entry = selectedDay ? (ctx.data.diary[selectedDay] || {}) : {};
      draftMood = entry.mood || '';
      draftNote = entry.note || '';
      setActiveMood(draftMood);
    }

    function setActiveMood(mood) {
      if (activeMoodBtn) activeMoodBtn.classList.remove('is-active');
      activeMoodBtn = moodButtons.find(b => b.dataset.mood === mood) || null;
      if (activeMoodBtn) activeMoodBtn.classList.add('is-active');
    }

    function goMonth(delta) {
      const d = new Date(calYear, calMonth + delta, 1);
      const y = d.getFullYear();
      if (y < CAL_MIN_YEAR || y > CAL_MAX_YEAR) return;
      calYear = y;
      calMonth = d.getMonth();
      // 只改「正在看的月份」，不偷换选中日：翻月本身不触发日期跳转。
      renderCalendar({ skipDayEditor: true });
    }

    function goYear(delta) {
      const y = Math.max(CAL_MIN_YEAR, Math.min(CAL_MAX_YEAR, calYear + delta));
      if (y === calYear) return;
      calYear = y;
      renderCalendar({ skipDayEditor: true });
    }

    function goToday() {
      const d = new Date();
      calYear = d.getFullYear();
      calMonth = d.getMonth();
      selectedDay = dateKey(d);
      todayKey = selectedDay;
      tlDraft = null;
      syncDraftFromDay();
      renderCalendar();
      renderTimeline(true);
    }

    function clearSelectedDay() {
      selectedDay = null;
      draftMood = '';
      draftNote = '';
      tlDraft = null;
      renderCalendar();
      renderTimeline(false);
    }

    function selectDay(key) {
      if (selectedDay === key) { clearSelectedDay(); return; }
      selectedDay = key;
      tlDraft = null;
      syncDraftFromDay();
      renderCalendar();
      renderTimeline(true);
    }

    // ---------- 月历 ----------
    function renderCalendar(opts = {}) {
      todayKey = dateKey();
      const pageHost = document.getElementById('page-host');
      const keepScrollTop = pageHost ? pageHost.scrollTop : 0;
      const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
      const lead = (new Date(calYear, calMonth, 1).getDay() + 6) % 7; // 周一起始
      const prefix = calYear + '-' + String(calMonth + 1).padStart(2, '0');
      const monthStart = prefix + '-01';
      const monthEnd = prefix + '-' + String(daysInMonth).padStart(2, '0');
      const minMap = new Map();
      const monthDays = Array.from({ length: 12 }, () => new Set());
      const recordDays = new Set();
      for (const s of ctx.data.sessions) {
        if (s.kind !== 'focus') continue;
        const k = dateKey(s.start);
        if (!k.startsWith(String(calYear) + '-')) continue;
        const mi = Number(k.slice(5, 7)) - 1;
        if (mi >= 0 && mi < 12) monthDays[mi].add(k);
        if (!k.startsWith(prefix)) continue;
        minMap.set(k, (minMap.get(k) || 0) + s.min);
        if (s.min > 0) recordDays.add(k);
      }
      for (const k of Object.keys(ctx.data.diary || {})) {
        if (!k.startsWith(String(calYear) + '-')) continue;
        const mi = Number(k.slice(5, 7)) - 1;
        if (mi >= 0 && mi < 12) monthDays[mi].add(k);
        if (k.startsWith(prefix)) recordDays.add(k);
      }
      // 时间轴便签也是这一天的记录：只写便签、没专注的日子，月份圆点和「本月 N 天」也要算上。
      for (const k of Object.keys(ctx.data.timelineNotes || {})) {
        if (!k.startsWith(String(calYear) + '-')) continue;
        const mi = Number(k.slice(5, 7)) - 1;
        if (mi >= 0 && mi < 12) monthDays[mi].add(k);
        if (k.startsWith(prefix) && Array.isArray(ctx.data.timelineNotes[k]) && ctx.data.timelineNotes[k].length) {
          recordDays.add(k);
        }
      }
      // 只写了待办、没专注也没便签的日子，同样算「有记录」，月份圆点要亮。
      for (const k of Object.keys(ctx.data.timelineTodos || {})) {
        if (!k.startsWith(String(calYear) + '-')) continue;
        const mi = Number(k.slice(5, 7)) - 1;
        if (mi >= 0 && mi < 12) monthDays[mi].add(k);
        if (k.startsWith(prefix) && Array.isArray(ctx.data.timelineTodos[k]) && ctx.data.timelineTodos[k].length) {
          recordDays.add(k);
        }
      }

      // 有待办没做完的日子：格子右上角单独一个暖色点，和倒数日 / 每日一句并排。
      const todoOpen = new Map();
      for (const k of Object.keys(ctx.data.timelineTodos || {})) {
        if (!k.startsWith(prefix)) continue;
        const list = Array.isArray(ctx.data.timelineTodos[k]) ? ctx.data.timelineTodos[k] : [];
        const open = list.filter(t => t && t.done !== true && String(t.text || '').trim()).length;
        if (open > 0) todoOpen.set(k, open);
      }

      const ddlMap = new Map();
      for (const d of ctx.data.deadlines || []) {
        const start = deadlineStartOf(d, calYear);
        if (!start) continue;
        const end = d.endDate && !d.annual ? String(d.endDate) : start;
        if (!end || end < start) continue;
        const from = start > monthStart ? start : monthStart;
        const to = end < monthEnd ? end : monthEnd;
        if (from > to) continue;
        let cursor = from;
        let guard = 0;
        while (cursor <= to && guard++ < 40) {
          const info = deadlineAt(d, cursor, calYear);
          if (info) {
            if (!ddlMap.has(cursor)) ddlMap.set(cursor, []);
            ddlMap.get(cursor).push(info);
          }
          cursor = dateKey(addDays(keyToTime(cursor), 1));
        }
      }

      clear(refs.calGrid);
      for (let i = 0; i < lead; i++) refs.calGrid.append(el('i', { class: 'cal-cell is-blank' }));
      for (let d = 1; d <= daysInMonth; d++) {
        const key = monthKeyOf(calYear, calMonth, d);
        const min = minMap.get(key) || 0;
        const entry = ctx.data.diary[key];
        const noteText = entry && entry.note ? String(entry.note) : '';
        const ddls = ddlMap.get(key) || [];
        const openTodo = todoOpen.get(key) || 0;
        const lunar = cachedFestival(key);
        // 农历 / 节气 / 传统节日只在中文界面显示：英文界面里塞一行汉字农历反而更难看懂
        const showLunar = document.documentElement.dataset.lang !== 'en';
        const lunarLine = showLunar ? (lunar.solarTerm || lunar.lunar) : '';
        const lunarFestival = showLunar ? lunar.festival : '';
        const lv = heatLevel(min);
        const isSelected = selectedDay === key;
        const tip = [key + '：' + humanDuration(min)]
          .concat(lunar.solarTerm && showLunar ? ['节气：' + lunar.solarTerm] : (lunar.lunar && showLunar ? ['农历 ' + lunar.lunar] : []))
          .concat(lunarFestival ? ['节日：' + lunarFestival] : [])
          .concat(noteText ? [noteText] : [])
          .concat(ddls.length ? ['倒数日：' + ddls.map(x => x.text).join(' / ')] : [])
          .concat(openTodo ? ['待办：' + openTodo + ' 条未完成'] : [])
          .concat(isSelected ? ['再点一次取消选中'] : [])
          .join(' · ');
        const flags = [];
        if (noteText) flags.push(el('i', { class: 'cal-note-dot', title: '每日一句：' + noteText }));
        if (ddls.length) flags.push(el('i', {
          class: 'cal-ddl' + (ddls.some(x => x.range) ? ' is-range' : ''),
          title: '倒数日：' + ddls.map(x => x.text).join(' / '),
        }));
        if (openTodo) flags.push(el('i', {
          class: 'cal-todo-dot' + (openTodo > 1 ? ' is-count' : ''),
          title: '待办：' + openTodo + ' 条未完成',
          text: openTodo > 1 ? String(openTodo) : '',
        }));
        refs.calGrid.append(el('button', {
          class: 'cal-cell lv' + lv + (key === todayKey ? ' is-today' : '') + (entry ? ' has-mark' : '')
            + (noteText ? ' has-note' : '') + (ddls.length ? ' has-ddl' : '') + (openTodo ? ' has-todo' : '')
            + (isSelected ? ' is-selected' : ''),
          dataset: { day: key },
          title: tip,
        }, [
          el('span', { class: 'cal-num', text: String(d) }),
          lunarLine ? el('span', {
            class: 'cal-lunar' + (lunar.solarTerm ? ' has-term' : (lunarFestival ? ' has-festival' : '')),
            text: lunarLine,
          }) : null,
          lunarFestival ? el('span', { class: 'cal-festival', text: lunarFestival }) : null,
          flags.length ? el('span', { class: 'cal-flags' }, flags) : null,
          entry && entry.mood ? el('span', { class: 'cal-mood', text: entry.mood }) : null,
          min ? el('span', { class: 'cal-min num', text: humanDurationShort(min) }) : null,
        ]));
      }

      refs.calTitle.textContent = calYear + ' 年 ' + (calMonth + 1) + ' 月';

      clear(refs.calMonths);
      const nowMonth = new Date().getFullYear() === calYear ? new Date().getMonth() : -1;
      for (let i = 0; i < 12; i++) {
        const count = monthDays[i].size;
        refs.calMonths.append(el('button', {
          class: 'cal-month' + (i === calMonth ? ' is-active' : '') + (count ? ' has-data' : '') + (i === nowMonth ? ' is-now' : ''),
          dataset: { m: String(i) },
          title: (i + 1) + ' 月 · ' + (count ? count + ' 天有记录' : '还没有记录'),
          text: String(i + 1),
        }));
      }

      const active = recordDays.size;
      const sum = Array.from(minMap.values()).reduce((a, b) => a + b, 0);
      const ddlDays = ddlMap.size;
      const parts = [];
      if (active) parts.push('本月 ' + active + ' 天');
      if (sum) parts.push(humanDuration(sum));
      if (ddlDays) parts.push('倒数日 ' + ddlDays + ' 天');
      const sumText = parts.length ? parts.join(' · ') : '这个月还没有记录';
      // 翻月/翻年时选中日保持不变；不在当前查看的月份时明确标出来，避免以为选中日也跟着跳了。
      refs.calSum.textContent = selectedDay && !selectedDay.startsWith(prefix)
        ? sumText + ' · 选中 ' + selectedDay
        : sumText;

      refs.calPrev.disabled = calYear <= CAL_MIN_YEAR && calMonth <= 0;
      refs.calNext.disabled = calYear >= CAL_MAX_YEAR && calMonth >= 11;
      refs.calPrevYear.disabled = calYear <= CAL_MIN_YEAR;
      refs.calNextYear.disabled = calYear >= CAL_MAX_YEAR;

      if (!opts.skipDayEditor) renderDayEditor();

      if (pageHost && pageHost.isConnected) {
        pageHost.scrollTop = keepScrollTop;
        requestAnimationFrame(() => {
          if (pageHost && pageHost.isConnected) pageHost.scrollTop = keepScrollTop;
        });
      }
    }

    // ---------- 选中日编辑：心情 + 每日一句 ----------
    function dayMinutes(data, key) {
      let sum = 0;
      for (const s of data.sessions || []) {
        if (s.kind === 'focus' && dateKey(s.start) === key) sum += Math.max(0, Number(s.min) || 0);
      }
      return sum;
    }

    function renderDayEditor() {
      clear(refs.calEdit);
      if (!selectedDay) {
        refs.calEdit.hidden = true;
        return;
      }
      refs.calEdit.hidden = false;
      const t = keyToTime(selectedDay);
      const info = cachedFestival(selectedDay);
      const min = dayMinutes(ctx.data, selectedDay);
      const selectedYear = Number(selectedDay.slice(0, 4)) || calYear;
      const dayDdl = [];
      for (const x of ctx.data.deadlines || []) {
        const hit = deadlineAt(x, selectedDay, selectedYear);
        if (hit) dayDdl.push(hit.text);
      }

      if (!moodRow) {
        moodRow = el('div', { class: 'cal-moods', 'data-ref': 'calMoods' });
        MOODS.forEach((m) => {
          const btn = el('button', {
            class: 'cal-mood-btn',
            dataset: { mood: m },
            text: m,
            title: '标记这一天的心情',
          });
          moodButtons.push(btn);
          moodRow.append(btn);
        });
        moodRow.addEventListener('click', (e) => {
          const btn = e.target instanceof Element ? e.target.closest('button[data-mood]') : null;
          if (!btn) return;
          draftMood = draftMood === btn.dataset.mood ? '' : btn.dataset.mood;
          // 只切按钮高亮，不重造 200 个心情按钮，点起来不卡。
          setActiveMood(draftMood);
        });
      }
      setActiveMood(draftMood);

      const input = el('input', {
        class: 'input cal-note',
        maxlength: '40',
        value: draftNote,
        placeholder: '今天推进了什么？一句话就够',
      });
      input.addEventListener('input', () => { draftNote = input.value; });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveDiary(); });

      // 英文界面不显示农历与节气：二十四节气、农历日期没有对应的英文短名，
      // 机翻出来（如「Eleventh month, 13th day」）反而比不显示更糟。
      const showLunarEdit = document.documentElement.dataset.lang !== 'en';
      refs.calEdit.append(el('div', { class: 'cal-edit-head' }, [
        el('strong', {
          text: fmtDay(t) + ' 周' + weekdayCN(t)
            + (showLunarEdit ? (info.solarTerm ? ' · ' + info.solarTerm : (info.lunar ? ' · ' + info.lunar : '')) : ''),
        }),
        el('span', {
          class: 'cal-edit-min',
          text: [showLunarEdit && info.festival ? '节日：' + info.festival : '', min ? '专注 ' + humanDuration(min) : '这天没有专注记录']
            .concat(dayDdl.length ? ['倒数日：' + dayDdl.join(' / ')] : []).filter(Boolean).join(' · '),
        }),
      ]));
      refs.calEdit.append(el('div', { class: 'cal-mood-head' }, [
        el('span', { text: '心情 / 状态' }),
        el('span', { class: 'cal-mood-count', text: MOODS.length + ' 个 · 上下滚动选择' }),
      ]));
      refs.calEdit.append(moodRow);
      refs.calEdit.append(el('div', { class: 'cal-edit-row' }, [
        input,
        el('button', { class: 'btn btn-primary btn-sm', text: '保存', onclick: () => saveDiary() }),
        el('button', { class: 'btn btn-ghost btn-sm', text: '清除', onclick: () => clearDiary() }),
      ]));
    }

    function saveDiary() {
      if (!selectedDay) return;
      const key = selectedDay;
      draftNote = String(draftNote || '').slice(0, 40).trim();
      const ok = ctx.save('calendar:diary', (d) => {
        if (!d.diary || typeof d.diary !== 'object') d.diary = {};
        if (!draftMood && !draftNote) delete d.diary[key];
        else d.diary[key] = { mood: draftMood, note: draftNote };
      });
      if (!ok) { ctx.toast('这一天的标记没保存成功，请再点一次保存', 2400); return; }
      ctx.toast(draftMood || draftNote ? '已记下这一天' : '已清除这一天的标记', 1800);
      renderCalendar();
    }

    function clearDiary() {
      if (!selectedDay) return;
      const key = selectedDay;
      const ok = ctx.save('calendar:diary', (d) => { if (d.diary) delete d.diary[key]; });
      if (!ok) { ctx.toast('这一天的标记没清除成功，请再试一次', 2400); return; }
      draftMood = '';
      draftNote = '';
      ctx.toast('已清除这一天的标记', 1600);
      renderCalendar();
    }

    // ---------- 时间轴 ----------
    function minClock(m) {
      const v = Math.max(0, Math.min(1440, Math.round(m)));
      return String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0');
    }

    function clockToMin(text, fallback) {
      const m = /^(\d{1,2}):(\d{2})$/.exec(String(text || ''));
      if (!m) return fallback;
      const v = Number(m[1]) * 60 + Number(m[2]);
      return Number.isFinite(v) ? Math.max(0, Math.min(1440, v)) : fallback;
    }

    function taskNameOf(s, taskById) {
      const task = s.taskId ? taskById.get(s.taskId) : null;
      return s.taskTitle || (task && task.title) || '未指定任务';
    }

    function selectedTimelineBlocks() {
      const taskById = new Map((ctx.data.tasks || []).map(t => [t.id, t]));
      const focus = (ctx.data.sessions || [])
        .filter(s => s.kind === 'focus' && dateKey(s.start) === selectedDay)
        .map((s) => {
          const start = new Date(Number(s.start) || Date.now());
          const startMin = start.getHours() * 60 + start.getMinutes() + start.getSeconds() / 60;
          const minutes = Math.max(1, Number(s.min) || 1);
          const startMs = Number(s.start) || 0;
          const endMs = Number(s.end) || startMs + minutes * 60000;
          const spanMin = Math.max(1, (endMs - startMs) / 60000);
          const pauseBands = [];
          for (const p of Array.isArray(s.pauses) ? s.pauses : []) {
            const ps = Math.max(startMs, Number(p.start) || 0);
            const pe = Math.min(endMs, Number(p.end) || endMs);
            if (pe <= ps) continue;
            pauseBands.push({ start: (ps - startMs) / 60000, end: (pe - startMs) / 60000 });
          }
          // 老会话只存了起止和有效分钟数，没有逐段暂停记录：
          // 起止跨度明显大于有效专注时，把多出来的那段标成「暂停 / 离开」，不冒充专注。
          if (!pauseBands.length && spanMin - minutes >= 2) {
            pauseBands.push({ start: minutes, end: spanMin, inferred: true });
          }
          pauseBands.sort((a, b) => a.start - b.start);
          const merged = [];
          for (const band of pauseBands) {
            const last = merged[merged.length - 1];
            if (last && band.start <= last.end + 0.01) {
              last.end = Math.max(last.end, band.end);
              last.inferred = last.inferred && band.inferred;
            } else {
              merged.push({ ...band });
            }
          }
          const pauseMin = merged.reduce((n, band) => n + Math.max(0, band.end - band.start), 0);
          return {
            type: 'focus',
            start: Math.max(0, Math.min(1439, startMin)),
            end: Math.max(1, Math.min(1440, startMin + Math.max(minutes, spanMin))),
            minutes,
            name: taskNameOf(s, taskById),
            // 正计时是用户自己按停的完整一段，不该被说成「未完成」
            countup: s.mode === 'countup',
            partial: s.completed === false && s.mode !== 'countup',
            memo: String(s.memo || '').trim(),
            pauseBands: merged,
            pauseMin,
            session: s,
          };
        });

      const notes = ((ctx.data.timelineNotes || {})[selectedDay] || []).map(n => ({
        type: 'note',
        start: n.start,
        end: n.end,
        text: n.text,
        memo: n.memo || '',
        color: n.color || 'sage',
        note: n,
      }));
      return { focus, notes };
    }

    // 右侧待办列：结构跟便签一样按分钟定位，但独立存在 timelineTodos，且带完成状态。
    function selectedTimelineTodos() {
      const list = ((ctx.data.timelineTodos || {})[selectedDay] || []);
      return list
        .map(t => ({
          id: t && t.id,
          start: Number(t && t.start),
          end: Number(t && t.end),
          text: String((t && t.text) || '').trim(),
          memo: String((t && t.memo) || '').trim(),
          done: !!(t && t.done),
          color: (t && t.color) || 'sage',
        }))
        .filter(t => t.id && Number.isFinite(t.start) && Number.isFinite(t.end) && t.end > t.start && t.text)
        .sort((a, b) => a.start - b.start || a.end - b.end);
    }

    function layoutBlocks(blocks) {
      const sorted = blocks.slice().sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
      const out = [];
      let cluster = [];
      let clusterEnd = -1;
      let laneEnds = [];

      function flushCluster() {
        if (!cluster.length) return;
        const lanes = Math.max(1, ...cluster.map(b => b.lane + 1));
        for (const b of cluster) {
          b.lanes = Math.min(lanes, 4);
          b.lane = Math.min(b.lane, b.lanes - 1);
        }
        out.push(...cluster);
        cluster = [];
        laneEnds = [];
        clusterEnd = -1;
      }

      for (const b of sorted) {
        // 短块至少有 28px 高；缩放后按像素反推占用分钟，否则缩小后会误判成不重叠。
        const pxPerMin = TL_HOUR_H / 60;
        const visualEnd = b.start + Math.max(b.end - b.start, 28 / pxPerMin);
        if (cluster.length && b.start >= clusterEnd) flushCluster();
        let lane = laneEnds.findIndex(end => end <= b.start);
        if (lane < 0) {
          lane = laneEnds.length;
          laneEnds.push(visualEnd);
        } else {
          laneEnds[lane] = visualEnd;
        }
        b.lane = lane;
        cluster.push(b);
        clusterEnd = Math.max(clusterEnd, visualEnd);
      }
      flushCluster();
      return out;
    }

    function makeBlock(b) {
      const pxPerMin = TL_HOUR_H / 60;
      const top = b.start * pxPerMin;
      const height = Math.max(28, (b.end - b.start) * pxPerMin);
      const short = height < 44;
      const lanes = Math.max(1, b.lanes || 1);
      const width = lanes > 1 ? 'calc(' + (100 / lanes).toFixed(2) + '% - 4px)' : '100%';
      const left = lanes > 1 ? 'calc(' + ((100 / lanes) * b.lane).toFixed(2) + '% + ' + (b.lane ? 4 : 0) + 'px)' : '0';
      const style = 'top:' + top.toFixed(2) + 'px;height:' + height.toFixed(2) + 'px;left:' + left + ';width:' + width + ';';
      const inner = [];
      if (b.type === 'focus') {
        const memo = String(b.memo || '').trim();
        const pauseMin = Number(b.pauseMin) || 0;
        const pauseNodes = (b.pauseBands || []).map((band) => {
          // pauseBands 的 start/end 已经是相对块起点的分钟数，不能再减 b.start（
          // b.start 是当天 0 点起的绝对分钟，减错会把暂停叠层推到块外几千像素）。
          const pauseTop = band.start * pxPerMin;
          const pauseHeight = Math.max(1, (band.end - band.start) * pxPerMin);
          return el('span', {
            class: 'tl-pause' + (band.inferred ? ' is-inferred' : ''),
            style: 'top:' + pauseTop.toFixed(2) + 'px;height:' + pauseHeight.toFixed(2) + 'px;',
            'aria-hidden': 'true',
          }, pauseHeight >= 24 ? [
            el('span', {
              class: 'tl-pause-label',
              text: (band.inferred ? '暂停 / 离开（推断）' : '暂停') + ' · ' + humanDuration(band.end - band.start),
            }),
          ] : []);
        });
        const hasPauses = pauseNodes.length > 0;
        const stateTag = b.partial ? '未完成' : (b.countup ? '正计时' : '');
        inner.push(el('strong', {
          class: 'tl-block-title',
          text: short && stateTag ? b.name + '（' + stateTag + '）' : b.name,
          title: b.name,
        }));
        inner.push(el('span', {
          class: 'tl-block-meta num',
          text: minClock(b.start) + '–' + minClock(b.end) + ' · ' + humanDurationShort(b.minutes)
            + (pauseMin >= 1 ? ' · 暂停 ' + humanDuration(pauseMin) : ''),
        }));
        if (stateTag) inner.push(el('span', { class: 'tl-block-badge' + (b.countup ? ' is-countup' : ''), text: stateTag }));
        if (memo) inner.push(el('span', { class: 'tl-block-memo', text: memo, title: memo }));
        const memoForShort = memo ? b.name + ' · ' + humanDurationShort(b.minutes) : '';
        const blockTitle = [
          b.name + ' · ' + minClock(b.start) + '–' + minClock(b.end) + ' · ' + humanDurationShort(b.minutes),
          stateTag ? (b.countup ? '正计时（不限时长，按实际时长记录）' : '这一轮没有跑完') : '',
          pauseMin >= 1 ? '暂停 ' + humanDuration(pauseMin) : '',
          memo ? '心得：' + memo : '',
        ].filter(Boolean).join(' · ');
        // 短块放不下三行时，把时间塞进标题行，第二行留给心得本身
        if (short && memo) inner[0] = el('strong', { class: 'tl-block-title', text: memoForShort, title: b.name });
        return el('button', {
          class: 'tl-block tl-focus' + (b.partial ? ' is-partial' : '') + (b.countup ? ' is-countup' : '') + (short ? ' is-short' : '')
            + (memo ? ' has-memo' : '') + (hasPauses ? ' has-pauses' : '') + (height >= 96 ? ' is-tall' : ''),
          style,
          type: 'button',
          title: blockTitle,
          dataset: { type: 'focus', id: String(b.session.id || '') },
        }, pauseNodes.concat(inner));
      }
      const memo = String(b.memo || '').trim();
      inner.push(el('strong', { class: 'tl-block-title', text: b.text, title: b.text }));
      inner.push(el('span', { class: 'tl-block-meta num', text: minClock(b.start) + '–' + minClock(b.end) }));
      if (memo) inner.push(el('span', { class: 'tl-block-memo', text: memo, title: memo }));
      return el('button', {
        class: 'tl-block tl-note tone-' + b.color + (short ? ' is-short' : '')
          + (memo ? ' has-memo' : '') + (height >= 96 ? ' is-tall' : ''),
        style,
        type: 'button',
        title: b.text + ' · ' + minClock(b.start) + '–' + minClock(b.end) + (memo ? '\n心得：' + memo : '')
          + '\n双击编辑；拖动上下的把手可以改时间范围',
        dataset: { type: 'note', id: b.note.id },
      }, [
        el('span', { class: 'tl-note-grip is-top', 'aria-hidden': 'true', title: '拖动改开始时间' }),
      ].concat(inner).concat([
        el('span', { class: 'tl-note-grip is-bottom', 'aria-hidden': 'true', title: '拖动改结束时间' }),
      ]));
    }

    // ---------- 右侧待办列 ----------
    function makeTodoBlock(t) {
      const pxPerMin = TL_HOUR_H / 60;
      const top = t.start * pxPerMin;
      const height = Math.max(30, (t.end - t.start) * pxPerMin);
      const short = height < 44;
      const memo = String(t.memo || '').trim();
      const color = NOTE_COLORS.some(c => c.key === t.color) ? t.color : 'sage';
      const timeText = minClock(t.start) + '–' + minClock(t.end);
      return el('div', {
        class: 'tl-block tl-todo-block tone-' + color + (t.done ? ' is-done' : '') + (short ? ' is-short' : '')
          + (height >= 72 ? ' is-tall' : ''),
        style: 'top:' + top.toFixed(2) + 'px;height:' + height.toFixed(2) + 'px;left:0;right:0;',
        dataset: { type: 'todo', id: String(t.id), start: String(t.start), end: String(t.end) },
        tabindex: '0',
        role: 'button',
        'aria-label': '待办：' + t.text + '，' + timeText,
        title: t.text + ' · ' + timeText + (memo ? '\n备注：' + memo : '') + '\n双击卡片编辑；拖动上下的把手可以改时间范围',
      }, [
        el('span', { class: 'tl-todo-grip is-top', 'aria-hidden': 'true', title: '拖动改开始时间' }),
        el('i', {
          class: 'tl-todo-check' + (t.done ? ' is-on' : ''),
          role: 'checkbox',
          tabindex: '0',
          'aria-checked': t.done ? 'true' : 'false',
          title: t.done ? '已完成，点一下取消' : '点一下标记完成',
          html: t.done ? icon('check') : '',
        }),
        el('strong', { class: 'tl-block-title', text: t.text, title: t.text }),
        el('span', { class: 'tl-block-meta num', text: timeText }),
        memo && !short ? el('span', { class: 'tl-block-memo', text: memo, title: memo }) : null,
        el('span', { class: 'tl-todo-grip is-bottom', 'aria-hidden': 'true', title: '拖动改结束时间' }),
      ]);
    }

    function todoAt(id) {
      const list = (ctx.data.timelineTodos || {})[selectedDay] || [];
      return list.find(t => t.id === id) || null;
    }

    function noteAt(id) {
      const list = (ctx.data.timelineNotes || {})[selectedDay] || [];
      return list.find(n => n.id === id) || null;
    }

    // 拖动卡片的上 / 下边缘改时间范围（待办和便签共用）：按 5 分钟吸附，最短 15 分钟。
    // 拖动期间只改 DOM 样式，松手才落盘，避免每移一像素写一次存档。
    function beginRangeResize(ev, blockEl, edge, opts) {
      const { start: origStart, end: origEnd, onSave } = opts;
      if (!Number.isFinite(origStart) || !Number.isFinite(origEnd)) return;
      ev.preventDefault();
      ev.stopPropagation();
      const pxPerMin = TL_HOUR_H / 60;
      const startY = ev.clientY;
      const MIN_DUR = 15;
      const snap5 = (v) => Math.round(v / 5) * 5;
      let moved = false;
      let nextStart = origStart;
      let nextEnd = origEnd;

      blockEl.classList.add('is-resizing');
      const meta = blockEl.querySelector('.tl-block-meta');

      const onMove = (moveEv) => {
        if (Math.abs(moveEv.clientY - startY) >= 2) moved = true;
        const delta = (moveEv.clientY - startY) / pxPerMin;
        if (edge === 'top') {
          nextStart = Math.max(0, Math.min(origEnd - MIN_DUR, snap5(origStart + delta)));
        } else {
          nextEnd = Math.max(origStart + MIN_DUR, Math.min(1440, snap5(origEnd + delta)));
        }
        const top = nextStart * pxPerMin;
        const height = Math.max(28, (nextEnd - nextStart) * pxPerMin);
        blockEl.style.top = top.toFixed(2) + 'px';
        blockEl.style.height = height.toFixed(2) + 'px';
        if (meta) meta.textContent = minClock(nextStart) + '–' + minClock(nextEnd);
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        blockEl.classList.remove('is-resizing');
        if (!moved || (nextStart === origStart && nextEnd === origEnd)) return;
        blockEl.dataset.suppressClick = '1';
        setTimeout(() => { delete blockEl.dataset.suppressClick; }, 60);
        onSave(nextStart, nextEnd);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    }

    function beginTodoResize(ev, blockEl, edge) {
      const todo = todoAt(blockEl.dataset.id);
      if (!todo) return;
      beginRangeResize(ev, blockEl, edge, {
        start: Number(todo.start),
        end: Number(todo.end),
        onSave: (start, end) => saveTodoTimes(todo.id, start, end),
      });
    }

    function beginNoteResize(ev, blockEl, edge) {
      const note = noteAt(blockEl.dataset.id);
      if (!note) return;
      beginRangeResize(ev, blockEl, edge, {
        start: Number(note.start),
        end: Number(note.end),
        onSave: (start, end) => saveNoteTimes(note.id, start, end),
      });
    }

    // ---------- 时间轴 ----------
    function clampHourHeight(v) {
      return Math.round(Math.min(TL_HOUR_MAX, Math.max(TL_HOUR_MIN, v)) * 10) / 10;
    }

    // 缩小时减少刻度密度，放大时补出半点刻度；始终保证相邻标签有足够间距。
    function timelineTickStep() {
      if (TL_HOUR_H >= 110) return 30;
      if (TL_HOUR_H >= 42) return 60;
      if (TL_HOUR_H >= 32) return 120;
      return 180;
    }

    function updateZoomHint() {
      if (!refs.tlZoom) return;
      const percent = Math.round((TL_HOUR_H / TL_HOUR_DEFAULT) * 100);
      refs.tlZoom.textContent = 'Ctrl + 滚轮 · ' + percent + '%';
      refs.tlZoom.title = '按住 Ctrl 在时间轴上滚动：向上放大，向下缩小；当前 ' + percent + '%';
    }

    function renderTimeline(autoScroll) {
      // 切换日期 / 取消选中会把 tlDraft 置空，编辑器必须同步关闭；
      // 否则旧草稿 DOM 会留在新日期上，保存时按新的 selectedDay 写错日期。
      if (!tlDraft) renderTimelineEditor();
      updateZoomHint();
      if (autoScrollRaf) {
        cancelAnimationFrame(autoScrollRaf);
        autoScrollRaf = 0;
      }
      if (!selectedDay) {
        refs.tlDay.textContent = '未选择日期';
        refs.tlSum.textContent = '点上方月历中的某一天';
        refs.tlEmptyHint.hidden = false;
        refs.tlEmptyHint.textContent = '点上方月历中的某一天，查看当天 24 小时时间轴；再点一次已选中的日期可以取消选中。';
        refs.tlAdd.disabled = true;
        refs.tlAddTodo.disabled = true;
        refs.tlScroll.hidden = true;
        clear(refs.tlGrid);
        clear(refs.tlMain);
        clear(refs.tlTodo);
        return;
      }
      refs.tlScroll.hidden = false;
      refs.tlAdd.disabled = false;
      refs.tlAddTodo.disabled = false;
      refs.tlEmptyHint.textContent = '点「添加便签」记下这段时间做了什么；点「新建待办」，或直接在右侧一列双击空白；番茄专注会自动出现在时间轴里。';
      const { focus, notes } = selectedTimelineBlocks();
      const todos = selectedTimelineTodos();
      const totalMin = focus.reduce((n, b) => n + Math.max(0, Number(b.minutes) || 0), 0);
      const dayDate = keyToTime(selectedDay);
      const prefix = selectedDay === todayKey ? '今天 · ' : '';
      refs.tlDay.textContent = prefix + fmtDay(dayDate) + ' 周' + weekdayCN(dayDate);
      const sumParts = [];
      if (focus.length) sumParts.push(focus.length + ' 段专注 · ' + humanDuration(totalMin));
      if (notes.length) sumParts.push(notes.length + ' 条便签');
      if (todos.length) sumParts.push(todos.length + ' 条待办');
      refs.tlSum.textContent = sumParts.length ? sumParts.join(' · ') : '还没有记录';
      refs.tlEmptyHint.hidden = !!(focus.length || notes.length || todos.length);
      refs.tlStage.style.height = (24 * TL_HOUR_H).toFixed(2) + 'px';

      clear(refs.tlAxis);
      const tickStep = timelineTickStep();
      for (let m = 0; m <= 1440; m += tickStep) {
        const isEnd = m >= 1440;
        const isFullHour = m % 60 === 0;
        refs.tlAxis.append(el('span', {
          class: 'tl-hour' + (isEnd ? ' is-end' : '') + (!isEnd && !isFullHour ? ' is-half' : ''),
          style: 'top:' + (m / 60 * TL_HOUR_H).toFixed(2) + 'px',
          text: isEnd ? '24' : minClock(m),
        }));
      }

      clear(refs.tlGrid);
      const gridStep = TL_HOUR_H >= 110 ? 30 : 60;
      for (let m = 0; m < 1440; m += gridStep) {
        refs.tlGrid.append(el('i', {
          class: 'tl-line'
            + (m % 360 === 0 ? ' is-major' : '')
            + (m % 60 !== 0 ? ' is-half' : ''),
          style: 'top:' + (m / 60 * TL_HOUR_H).toFixed(2) + 'px',
        }));
      }

      clear(refs.tlMain);
      const blocks = layoutBlocks(focus.concat(notes));
      blocks.forEach((b) => refs.tlMain.append(makeBlock(b)));

      clear(refs.tlTodo);
      if (!todos.length) {
        refs.tlTodo.append(el('div', { class: 'tl-todo-empty' }, [
          el('strong', { text: '待办' }),
          el('span', { text: '双击这一列的空白处，写一件要做的事' }),
          el('span', { class: 'tl-todo-empty-hint', text: '新建后可以拖上下边缘改时间，也能写备注 / 心得' }),
        ]));
      } else {
        todos.forEach((t) => refs.tlTodo.append(makeTodoBlock(t)));
      }

      // 「现在时刻」线每次渲染都要重画；先清掉上一根，否则每刷新一次就叠一条横线。
      refs.tlStage.querySelectorAll('.tl-now').forEach((node) => node.remove());
      if (selectedDay === todayKey) {
        const nowDate = new Date();
        const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();
        refs.tlStage.append(el('div', {
          class: 'tl-now',
          style: 'top:' + (nowMin * TL_HOUR_H / 60).toFixed(2) + 'px',
          title: '现在 ' + fmtTime(nowDate),
        }, [el('span', { text: fmtTime(nowDate) })]));
      }

      if (autoScroll !== false) {
        const earliest = Math.min(
          ...focus.map(b => b.start),
          ...notes.map(b => b.start),
          ...todos.map(b => b.start),
          selectedDay === todayKey ? (new Date().getHours() * 60 + new Date().getMinutes()) : 9 * 60,
        );
        const target = Math.max(0, earliest * (TL_HOUR_H / 60) - 70);
        refs.tlScroll.scrollTop = target;
        // 挂载初期容器可能还没有完成布局，直接设 scrollTop 会被夹回 0；
        // 等下一帧尺寸稳定后再补一次，时间轴一进来就落在当天最早的记录附近。
        autoScrollRaf = requestAnimationFrame(() => {
          autoScrollRaf = 0;
          if (refs.tlScroll && refs.tlScroll.isConnected) refs.tlScroll.scrollTop = target;
        });
      }
    }

    function renderFocusMemoEditor(draft) {
      const memoInput = el('textarea', {
        class: 'input tl-memo tl-focus-memo',
        maxlength: '600',
        rows: '3',
        placeholder: '这段专注的心得：学到了什么、卡在哪、下次怎么改…',
        'aria-label': '专注备注与心得',
      });
      memoInput.value = draft.memo || '';
      const summary = [
        draft.name,
        minClock(draft.start) + '–' + minClock(draft.end),
        humanDurationShort(draft.minutes),
        Number(draft.pauseMin) >= 1 ? '暂停 ' + humanDuration(draft.pauseMin) : '',
      ].filter(Boolean).join(' · ');

      refs.tlEditor.append(el('div', { class: 'tl-editor-head' }, [
        el('strong', { text: '给这段专注留一条心得' }),
        el('button', {
          class: 'btn btn-icon btn-xs tl-editor-close',
          type: 'button',
          text: '×',
          title: '关闭',
          onclick: () => closeTimelineEditor(),
        }),
      ]));
      refs.tlEditor.append(el('p', { class: 'tl-focus-summary num', text: summary }));
      refs.tlEditor.append(el('div', { class: 'tl-editor-row tl-memo-row' }, [
        el('label', { class: 'tl-field tl-field-memo' }, [
          el('span', { text: '备注 / 心得（可选）' }),
          memoInput,
        ]),
      ]));
      refs.tlEditor.append(el('div', { class: 'tl-editor-row tl-editor-bottom' }, [
        el('div', { class: 'tl-editor-actions' }, [
          el('button', {
            class: 'btn btn-primary btn-sm',
            type: 'button',
            text: '保存心得',
            onclick: () => saveTimelineFocusMemo(memoInput.value),
          }),
          el('button', {
            class: 'btn btn-ghost btn-sm',
            type: 'button',
            text: '取消',
            onclick: () => closeTimelineEditor(),
          }),
        ]),
      ]));
      refs.tlEditor.append(el('p', {
        class: 'tl-editor-hint',
        text: '专注记录由番茄钟自动生成；要修正或删除，请到专注页的今日记录里操作。心得会直接显示在时间轴上。',
      }));
      memoInput.focus();
      const len = memoInput.value.length;
      try { memoInput.setSelectionRange(len, len); } catch (_) { /* 忽略 */ }
    }

    // 编辑器改成浮在时间轴卡片上的浮层：不占文档流、不把时间轴往下推。
    // 有落点（双击的位置）就贴着落点开，超出卡片范围时自动回收到边界内。
    function positionTimelineEditor() {
      const panel = refs.tlEditor;
      const card = panel && panel.parentElement;
      if (!card || panel.hidden) return;
      const cardRect = card.getBoundingClientRect();
      const width = Math.max(240, Math.min(400, cardRect.width - 40));
      panel.style.width = width + 'px';
      const ph = panel.offsetHeight || 260;
      let left;
      if (tlEditorAnchor && Number.isFinite(tlEditorAnchor.x)) {
        left = tlEditorAnchor.x - cardRect.left + 16;
      } else {
        left = cardRect.width - width - 18;
      }
      left = Math.max(12, Math.min(cardRect.width - width - 12, left));
      let top;
      if (tlEditorAnchor && Number.isFinite(tlEditorAnchor.y)) {
        top = tlEditorAnchor.y - cardRect.top + 10;
      } else {
        top = 64;
      }
      // 落点在屏幕下半部分时向上翻，避免浮层被窗口底边切掉。
      const visTop = Math.max(cardRect.top, 8);
      const visBottom = Math.min(cardRect.bottom, window.innerHeight - 8) - cardRect.top;
      if (top + ph > visBottom && tlEditorAnchor && Number.isFinite(tlEditorAnchor.y)) {
        top = tlEditorAnchor.y - cardRect.top - ph - 10;
      }
      top = Math.max(visTop - cardRect.top + 6, Math.min(visBottom - ph, top));
      if (top < 10) top = 10;
      panel.style.left = left.toFixed(0) + 'px';
      panel.style.top = top.toFixed(0) + 'px';
    }

    function renderTimelineEditor() {
      clear(refs.tlEditor);
      if (!tlDraft) {
        refs.tlEditor.hidden = true;
        refs.tlAdd.classList.remove('is-active');
        return;
      }
      refs.tlEditor.hidden = false;
      if (tlDraft.kind === 'focus') {
        refs.tlAdd.classList.remove('is-active');
        renderFocusMemoEditor(tlDraft);
        positionTimelineEditor();
        return;
      }
      if (tlDraft.kind === 'todo') {
        refs.tlAdd.classList.remove('is-active');
        renderTodoEditor(tlDraft);
        positionTimelineEditor();
        return;
      }
      refs.tlAdd.classList.add('is-active');
      const draft = tlDraft;
      const editing = !!draft.id;

      const startInput = el('input', { class: 'input tl-time', type: 'time', step: '300', value: minClock(draft.start), 'aria-label': '便签开始时间' });
      const endInput = el('input', { class: 'input tl-time', type: 'time', step: '300', value: minClock(draft.end), 'aria-label': '便签结束时间' });
      const textInput = el('input', {
        class: 'input tl-text',
        maxlength: '80',
        value: draft.text || '',
        placeholder: '这段时间做了什么？一句小想法也行',
      });
      const memoInput = el('textarea', {
        class: 'input tl-memo',
        maxlength: '600',
        rows: '2',
        placeholder: '备注 / 心得：为什么做、卡在哪、有什么新想法…',
        'aria-label': '便签备注与心得',
      });
      memoInput.value = draft.memo || '';
      const colorRow = el('div', { class: 'tl-tones' }, NOTE_COLORS.map(c => el('button', {
        class: 'tl-tone tone-' + c.key + (draft.color === c.key ? ' is-active' : ''),
        type: 'button',
        dataset: { color: c.key },
        title: c.label,
        text: '●',
      })));

      function readInputs() {
        draft.start = clockToMin(startInput.value, draft.start);
        draft.end = clockToMin(endInput.value, draft.end);
        draft.text = String(textInput.value || '').slice(0, 80).trim();
        draft.memo = String(memoInput.value || '').slice(0, 600).trim();
      }
      startInput.addEventListener('input', readInputs);
      endInput.addEventListener('input', readInputs);
      textInput.addEventListener('input', readInputs);
      memoInput.addEventListener('input', readInputs);
      textInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveTimelineNote(); });

      colorRow.addEventListener('click', (e) => {
        const b = e.target instanceof Element ? e.target.closest('button[data-color]') : null;
        if (!b) return;
        draft.color = b.dataset.color;
        Array.from(colorRow.children).forEach((node) => node.classList.toggle('is-active', node === b));
      });

      refs.tlEditor.append(el('div', { class: 'tl-editor-head' }, [
        el('strong', { text: editing ? '修改这条便签' : '给 ' + minClock(draft.start) + '–' + minClock(draft.end) + ' 留一条便签' }),
        el('button', {
          class: 'btn btn-icon btn-xs tl-editor-close',
          type: 'button',
          text: '×',
          title: '关闭',
          onclick: () => closeTimelineEditor(),
        }),
      ]));
      refs.tlEditor.append(el('div', { class: 'tl-editor-row' }, [
        el('label', { class: 'tl-field' }, [el('span', { text: '开始' }), startInput]),
        el('label', { class: 'tl-field' }, [el('span', { text: '结束' }), endInput]),
        el('label', { class: 'tl-field tl-field-text' }, [el('span', { text: '内容' }), textInput]),
      ]));
      refs.tlEditor.append(el('div', { class: 'tl-editor-row tl-memo-row' }, [
        el('label', { class: 'tl-field tl-field-memo' }, [
          el('span', { text: '备注 / 心得（可选）' }),
          memoInput,
        ]),
      ]));
      refs.tlEditor.append(el('div', { class: 'tl-editor-row tl-editor-bottom' }, [
        el('div', { class: 'tl-field tl-field-tone' }, [el('span', { text: '颜色' }), colorRow]),
        el('div', { class: 'tl-editor-actions' }, [
          editing ? el('button', {
            class: 'btn btn-danger btn-sm',
            type: 'button',
            text: '删除',
            onclick: () => deleteTimelineNote(editing ? draft.id : ''),
          }) : null,
          el('button', {
            class: 'btn btn-primary btn-sm',
            type: 'button',
            text: editing ? '保存修改' : '保存便签',
            onclick: () => saveTimelineNote(),
          }),
          el('button', {
            class: 'btn btn-ghost btn-sm',
            type: 'button',
            text: '取消',
            onclick: () => closeTimelineEditor(),
          }),
        ]),
      ]));
      refs.tlEditor.append(el('p', { class: 'tl-editor-hint', text: '双击时间轴上的便签，会直接跳到备注 / 心得输入框；只记在本地日历，不影响专注统计。' }));
      const focusTarget = focusMemoOnRender ? memoInput : textInput;
      focusMemoOnRender = false;
      focusTarget.focus();
      const len = focusTarget.value.length;
      try { focusTarget.setSelectionRange(len, len); } catch (_) { /* 忽略 */ }
      if (focusTarget === memoInput) memoInput.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      positionTimelineEditor();
    }

    function openTimelineEditor(note, opts = {}) {
      if (!selectedDay) { ctx.toast('先在上方月历里选一天', 1800); return; }
      const now = new Date();
      const today = selectedDay === todayKey;
      if (note) {
        tlDraft = {
          kind: 'note',
          id: note.id,
          start: note.start,
          end: note.end,
          text: note.text,
          memo: note.memo || '',
          color: note.color || 'sage',
        };
      } else {
        let start;
        if (Number.isFinite(opts.atMin)) {
          start = Math.max(0, Math.min(1439, Math.round(Number(opts.atMin) / 15) * 15));
          if (start > 23 * 60) start = 22 * 60;
        } else {
          start = today ? now.getHours() * 60 + now.getMinutes() : 9 * 60;
          start = Math.floor(start / 30) * 30;
        }
        if (start >= 23 * 60 + 30) start = 22 * 60;
        tlDraft = { kind: 'note', start, end: Math.min(1440, start + 60), text: '', memo: '', color: 'sage' };
      }
      tlEditorAnchor = opts.anchor || null;
      focusMemoOnRender = !!opts.focusMemo;
      renderTimelineEditor();
    }

    function openFocusMemoEditor(sessionId) {
      if (!selectedDay) { ctx.toast('先在上方月历里选一天', 1800); return; }
      const block = selectedTimelineBlocks().focus.find((b) => String(b.session.id) === String(sessionId));
      if (!block) { ctx.toast('这条专注记录暂时找不到了', 2200); return; }
      tlDraft = {
        kind: 'focus',
        id: block.session.id,
        memo: block.memo || '',
        name: block.name,
        start: block.start,
        end: block.end,
        minutes: block.minutes,
        pauseMin: block.pauseMin,
      };
      focusMemoOnRender = true;
      renderTimelineEditor();
    }

    function renderTodoEditor(draft) {
      const editing = !!draft.id;
      // type=time 不接受 24:00，午夜结束的待办输入框显示 23:59，读回时仍按 1440 处理。
      const timeValue = (m) => minClock(Math.min(1439, Math.max(0, Number(m) || 0)));
      const startInput = el('input', { class: 'input tl-time', type: 'time', step: '300', value: timeValue(draft.start), 'aria-label': '待办开始时间' });
      const endInput = el('input', { class: 'input tl-time', type: 'time', step: '300', value: timeValue(draft.end), 'aria-label': '待办结束时间' });
      const textInput = el('input', {
        class: 'input tl-text',
        maxlength: '80',
        value: draft.text || '',
        placeholder: '要做什么？例如「改完方法部分第一稿」',
      });
      const memoInput = el('textarea', {
        class: 'input tl-memo',
        maxlength: '600',
        rows: '2',
        placeholder: '备注 / 心得：为什么要做、卡在哪、做完补一句结果…',
        'aria-label': '待办备注与心得',
      });
      memoInput.value = draft.memo || '';
      const colorRow = el('div', { class: 'tl-tones' }, NOTE_COLORS.map(c => el('button', {
        class: 'tl-tone tone-' + c.key + (draft.color === c.key ? ' is-active' : ''),
        type: 'button',
        dataset: { color: c.key },
        title: c.label,
        text: '●',
      })));
      colorRow.addEventListener('click', (e) => {
        const b = e.target instanceof Element ? e.target.closest('button[data-color]') : null;
        if (!b) return;
        draft.color = b.dataset.color;
        Array.from(colorRow.children).forEach((node) => node.classList.toggle('is-active', node === b));
      });
      const doneBox = el('input', { class: 'tl-done-box', type: 'checkbox' });
      doneBox.checked = !!draft.done;

      function readInputs() {
        draft.start = clockToMin(startInput.value, draft.start);
        draft.end = clockToMin(endInput.value, draft.end);
        draft.text = String(textInput.value || '').slice(0, 80).trim();
        draft.memo = String(memoInput.value || '').slice(0, 600).trim();
        draft.done = !!doneBox.checked;
      }
      startInput.addEventListener('input', readInputs);
      endInput.addEventListener('input', readInputs);
      textInput.addEventListener('input', readInputs);
      memoInput.addEventListener('input', readInputs);
      doneBox.addEventListener('change', readInputs);
      textInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveTimelineTodo(); });

      refs.tlEditor.append(el('div', { class: 'tl-editor-head' }, [
        el('strong', { text: editing ? '修改这条待办' : '新建待办 · ' + minClock(draft.start) + '–' + minClock(draft.end) }),
        el('button', {
          class: 'btn btn-icon btn-xs tl-editor-close',
          type: 'button',
          text: '×',
          title: '关闭',
          onclick: () => closeTimelineEditor(),
        }),
      ]));
      refs.tlEditor.append(el('div', { class: 'tl-editor-row' }, [
        el('label', { class: 'tl-field' }, [el('span', { text: '开始' }), startInput]),
        el('label', { class: 'tl-field' }, [el('span', { text: '结束' }), endInput]),
        el('label', { class: 'tl-field tl-field-text' }, [el('span', { text: '待办标题' }), textInput]),
      ]));
      refs.tlEditor.append(el('div', { class: 'tl-editor-row tl-memo-row' }, [
        el('label', { class: 'tl-field tl-field-memo' }, [
          el('span', { text: '备注 / 心得（可选）' }),
          memoInput,
        ]),
      ]));
      refs.tlEditor.append(el('div', { class: 'tl-editor-row tl-editor-bottom' }, [
        el('div', { class: 'tl-todo-bottom-left' }, [
          el('label', { class: 'tl-field tl-field-tone tl-done-field' }, [
            el('span', { text: '状态' }),
            el('span', { class: 'tl-done-wrap' }, [doneBox, el('span', { text: '已完成' })]),
          ]),
          el('div', { class: 'tl-field tl-field-tone' }, [el('span', { text: '颜色' }), colorRow]),
        ]),
        el('div', { class: 'tl-editor-actions' }, [
          editing ? el('button', {
            class: 'btn btn-danger btn-sm',
            type: 'button',
            text: '删除',
            onclick: () => deleteTimelineTodo(editing ? draft.id : ''),
          }) : null,
          el('button', {
            class: 'btn btn-primary btn-sm',
            type: 'button',
            text: editing ? '保存修改' : '保存待办',
            onclick: () => saveTimelineTodo(),
          }),
          el('button', {
            class: 'btn btn-ghost btn-sm',
            type: 'button',
            text: '取消',
            onclick: () => closeTimelineEditor(),
          }),
        ]),
      ]));
      refs.tlEditor.append(el('p', {
        class: 'tl-editor-hint',
        text: '待办只记在时间轴右侧这一列，不占专注统计；也可以直接拖卡片上下边缘改时间范围。',
      }));
      textInput.focus();
      const len = textInput.value.length;
      try { textInput.setSelectionRange(len, len); } catch (_) { /* 忽略 */ }
    }

    function openTodoEditor(todo, atMin) {
      if (!selectedDay) { ctx.toast('先在上方月历里选一天', 1800); return; }
      if (todo) {
        tlDraft = {
          kind: 'todo',
          id: todo.id,
          start: todo.start,
          end: todo.end,
          text: todo.text,
          memo: todo.memo || '',
          done: !!todo.done,
          color: NOTE_COLORS.some(c => c.key === todo.color) ? todo.color : 'sage',
        };
      } else {
        const now = new Date();
        let start = Number.isFinite(atMin)
          ? atMin
          : (selectedDay === todayKey ? now.getHours() * 60 + now.getMinutes() : 9 * 60);
        start = Math.max(0, Math.min(1440 - 15, Math.round(start / 15) * 15));
        const end = Math.min(1440, start + 60);
        tlDraft = { kind: 'todo', start, end, text: '', memo: '', done: false, color: 'sage' };
      }
      renderTimelineEditor();
    }

    function saveTimelineTodo() {
      if (!tlDraft || tlDraft.kind !== 'todo') return;
      const todo = {
        id: tlDraft.id || uid('td'),
        start: Math.min(1439, Math.max(0, Math.round(Number(tlDraft.start) || 0))),
        end: Math.min(1440, Math.max(1, Math.round(Number(tlDraft.end) || 0))),
        text: String(tlDraft.text || '').slice(0, 80).trim(),
        memo: String(tlDraft.memo || '').slice(0, 600).trim(),
        done: !!tlDraft.done,
        color: NOTE_COLORS.some(c => c.key === tlDraft.color) ? tlDraft.color : 'sage',
      };
      if (!todo.text) { ctx.toast('先写一句待办内容再保存', 1800); return; }
      if (todo.end <= todo.start) { ctx.toast('结束时间要晚于开始时间', 1800); return; }
      const day = selectedDay;
      const editing = !!tlDraft.id;
      const ok = ctx.save('calendar:todo', (d) => {
        if (!d.timelineTodos || typeof d.timelineTodos !== 'object') d.timelineTodos = {};
        const list = Array.isArray(d.timelineTodos[day]) ? d.timelineTodos[day].slice() : [];
        const idx = list.findIndex(t => t.id === todo.id);
        const now = Date.now();
        if (idx >= 0) {
          list[idx] = { ...list[idx], ...todo, updatedAt: now };
        } else {
          list.push({ ...todo, createdAt: now, updatedAt: now });
        }
        // 每天最多 24 条，淘汰「最久没动过」的一条（和便签同一口径）。
        while (list.length > 24) {
          let victim = 0;
          for (let i = 1; i < list.length; i++) {
            const age = Number(list[i].updatedAt || list[i].createdAt || 0);
            const oldest = Number(list[victim].updatedAt || list[victim].createdAt || 0);
            if (age < oldest) victim = i;
          }
          list.splice(victim, 1);
        }
        list.sort((a, b) => a.start - b.start || a.end - b.end);
        d.timelineTodos[day] = list;
      });
      if (!ok) {
        ctx.toast('待办没保存成功，内容还在，请再点一次保存', 2600);
        return;
      }
      const savedList = (ctx.data.timelineTodos || {})[day] || [];
      if (!savedList.some(t => t.id === todo.id)) {
        ctx.toast('待办没写进去，请再点一次保存', 2600);
        return;
      }
      tlDraft = null;
      renderTimelineEditor();
      renderTimeline(false);
      revealNoteBlock(todo.id);
      ctx.toast(editing ? '待办已更新' : '待办已加到 ' + minClock(todo.start) + '–' + minClock(todo.end), 1800);
    }

    /** 拖动松手后只改起止时间，不重建编辑器 */
    function saveTodoTimes(id, start, end) {
      if (!id) return;
      const day = selectedDay;
      let hit = false;
      ctx.save('calendar:todo-times', (d) => {
        const list = Array.isArray(d.timelineTodos && d.timelineTodos[day]) ? d.timelineTodos[day] : [];
        const item = list.find(t => t.id === id);
        if (!item) return;
        item.start = Math.max(0, Math.min(1439, Math.round(start)));
        item.end = Math.max(item.start + 15, Math.min(1440, Math.round(end)));
        item.updatedAt = Date.now();
        list.sort((a, b) => a.start - b.start || a.end - b.end);
        hit = true;
      });
      if (!hit) {
        ctx.toast('待办时间没保存成功，请再拖一次', 2200);
        renderTimeline(false);
        return;
      }
      renderTimeline(false);
    }

    /** 便签拖边松手后只改起止时间 */
    function saveNoteTimes(id, start, end) {
      if (!id) return;
      const day = selectedDay;
      let hit = false;
      ctx.save('calendar:note-times', (d) => {
        const list = Array.isArray(d.timelineNotes && d.timelineNotes[day]) ? d.timelineNotes[day] : [];
        const item = list.find(n => n.id === id);
        if (!item) return;
        item.start = Math.max(0, Math.min(1439, Math.round(start)));
        item.end = Math.max(item.start + 15, Math.min(1440, Math.round(end)));
        item.updatedAt = Date.now();
        hit = true;
      });
      if (!hit) {
        ctx.toast('便签时间没保存成功，请再拖一次', 2200);
        renderTimeline(false);
        return;
      }
      renderTimeline(false);
    }

    function toggleTodoDone(id) {
      if (!id) return;
      const day = selectedDay;
      let next = null;
      const ok = ctx.save('calendar:todo-done', (d) => {
        const list = Array.isArray(d.timelineTodos && d.timelineTodos[day]) ? d.timelineTodos[day] : [];
        const item = list.find(t => t.id === id);
        if (!item) return;
        item.done = !item.done;
        item.updatedAt = Date.now();
        next = item.done;
      });
      if (!ok) { ctx.toast('待办状态没保存成功，请再试一次', 2200); return; }
      if (next === null) return;
      renderTimeline(false);
      ctx.toast(next ? '待办已完成' : '已取消完成', 1400);
    }

    function deleteTimelineTodo(id) {
      if (!id) { closeTimelineEditor(); return; }
      const day = selectedDay;
      const ok = ctx.save('calendar:todo', (d) => {
        if (!d.timelineTodos || !Array.isArray(d.timelineTodos[day])) return;
        d.timelineTodos[day] = d.timelineTodos[day].filter(t => t.id !== id);
        if (!d.timelineTodos[day].length) delete d.timelineTodos[day];
      });
      if (!ok) { ctx.toast('待办没删除成功，请再试一次', 2400); return; }
      tlDraft = null;
      renderTimelineEditor();
      renderTimeline(false);
      ctx.toast('待办已删除', 1600);
    }

    function closeTimelineEditor() {
      tlDraft = null;
      renderTimelineEditor();
    }

    function saveTimelineFocusMemo(rawMemo) {
      if (!tlDraft || tlDraft.kind !== 'focus') return;
      const id = tlDraft.id;
      const memo = String(rawMemo || '').slice(0, 600).trim();
      const ok = ctx.save('calendar:focus-memo', (d) => {
        const session = (d.sessions || []).find(s => s.id === id && s.kind === 'focus');
        if (!session) return;
        session.memo = memo;
      });
      if (!ok) { ctx.toast('心得没保存成功，请再点一次保存', 2400); return; }
      tlDraft = null;
      renderTimelineEditor();
      renderTimeline(false);
      ctx.toast(memo ? '专注心得已保存' : '已清空这条专注的心得', 1800);
    }

    function saveTimelineNote() {
      if (!tlDraft) return;
      if (tlDraft.kind === 'focus') return;
      const note = {
        id: tlDraft.id || uid('tl'),
        start: Math.min(1439, Math.max(0, tlDraft.start)),
        end: Math.min(1440, Math.max(1, tlDraft.end)),
        text: String(tlDraft.text || '').slice(0, 80).trim(),
        memo: String(tlDraft.memo || '').slice(0, 600).trim(),
        color: NOTE_COLORS.some(c => c.key === tlDraft.color) ? tlDraft.color : 'sage',
      };
      if (!note.text) { ctx.toast('先写一句内容再保存', 1800); return; }
      if (note.end <= note.start) { ctx.toast('结束时间要晚于开始时间', 1800); return; }
      const day = selectedDay;
      const editing = !!tlDraft.id;
      const ok = ctx.save('calendar:note', (d) => {
        if (!d.timelineNotes || typeof d.timelineNotes !== 'object') d.timelineNotes = {};
        const list = Array.isArray(d.timelineNotes[day]) ? d.timelineNotes[day].slice() : [];
        const idx = list.findIndex(n => n.id === note.id);
        const now = Date.now();
        if (idx >= 0) {
          list[idx] = { ...list[idx], ...note, updatedAt: now };
        } else {
          list.push({ ...note, createdAt: now, updatedAt: now });
        }
        // 每天最多 24 条：超出时淘汰「最久没动过」的那条。
        // 不能按开始时间砍（以前是 slice(-24)），否则刚存的早间便签会被立刻挤掉，
        // 表现就是「点了保存、窗口关了、时间轴却没多出一条」。
        while (list.length > 24) {
          let victim = 0;
          for (let i = 1; i < list.length; i++) {
            const age = Number(list[i].updatedAt || list[i].createdAt || 0);
            const oldest = Number(list[victim].updatedAt || list[victim].createdAt || 0);
            if (age < oldest) victim = i;
          }
          list.splice(victim, 1);
        }
        list.sort((a, b) => a.start - b.start || a.end - b.end);
        d.timelineNotes[day] = list;
      });
      // 只读保护 / 写盘异常时 commit 会返回 false：此时绝不能装作保存成功，
      // 否则用户看到窗口关了就以为记上了，实际一个字都没落库。
      if (!ok) {
        ctx.toast('便签没保存成功，内容还在，请再点一次保存', 2600);
        return;
      }
      const savedList = (ctx.data.timelineNotes || {})[day] || [];
      if (!savedList.some(n => n.id === note.id)) {
        ctx.toast('便签没写进去，请再点一次保存', 2600);
        return;
      }
      tlDraft = null;
      renderTimelineEditor();
      renderTimeline(false);
      revealNoteBlock(note.id);
      ctx.toast(editing ? '便签已更新' : '便签已记到 ' + minClock(note.start) + '–' + minClock(note.end), 1800);
    }

    // 存完之后把新便签滚进可视区：时间轴是 24 小时长图，用户当时看的位置
    // 往往离刚写的时段很远，不滚过去就会以为「保存失败、没出现」。
    function revealNoteBlock(id) {
      if (!id || !refs.tlScroll || refs.tlScroll.hidden) return;
      const block = refs.tlStage.querySelector('.tl-block[data-id="' + String(id).replace(/["\\]/g, '') + '"]');
      if (!block) return;
      const box = block.getBoundingClientRect();
      const view = refs.tlScroll.getBoundingClientRect();
      const pad = 56;
      if (box.top < view.top + pad) {
        refs.tlScroll.scrollTop -= (view.top + pad - box.top);
      } else if (box.bottom > view.bottom - pad) {
        refs.tlScroll.scrollTop += (box.bottom - (view.bottom - pad));
      }
      block.classList.add('is-fresh');
      setTimeout(() => block.classList.remove('is-fresh'), 1500);
    }

    function deleteTimelineNote(id) {
      if (!id || !tlDraft || tlDraft.kind !== 'note') { closeTimelineEditor(); return; }
      const day = selectedDay;
      const ok = ctx.save('calendar:note', (d) => {
        if (!d.timelineNotes || !Array.isArray(d.timelineNotes[day])) return;
        d.timelineNotes[day] = d.timelineNotes[day].filter(n => n.id !== id).slice(-24);
        if (!d.timelineNotes[day].length) delete d.timelineNotes[day];
      });
      if (!ok) { ctx.toast('便签没删除成功，请再试一次', 2400); return; }
      tlDraft = null;
      renderTimelineEditor();
      renderTimeline(false);
      ctx.toast('便签已删除', 1600);
    }

    // Ctrl + 滚轮：缩放时间轴，并让鼠标指针下的时间点在缩放前后保持不动。
    // passive:false 是必须的，否则 Chromium 会把这个手势当成页面缩放。
    function onTimelineWheel(e) {
      if (!e.ctrlKey || !selectedDay || refs.tlScroll.hidden) return;
      let delta = Number(e.deltaY) || 0;
      if (!delta) return;
      if (e.deltaMode === 1) delta *= 16;
      else if (e.deltaMode === 2) delta *= refs.tlScroll.clientHeight;
      e.preventDefault();

      const previous = TL_HOUR_H;
      const next = clampHourHeight(previous * Math.exp(-delta * 0.0018));
      if (Math.abs(next - previous) < 0.1) return;

      const rect = refs.tlScroll.getBoundingClientRect();
      const anchorY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      const minuteAtAnchor = (refs.tlScroll.scrollTop + anchorY) / (previous / 60);

      TL_HOUR_H = next;
      renderTimeline(false);

      const maxScroll = Math.max(0, refs.tlScroll.scrollHeight - refs.tlScroll.clientHeight);
      const target = Math.max(0, Math.min(maxScroll, minuteAtAnchor * (TL_HOUR_H / 60) - anchorY));
      refs.tlScroll.scrollTop = target;
      requestAnimationFrame(() => {
        if (refs.tlScroll && refs.tlScroll.isConnected) refs.tlScroll.scrollTop = target;
      });
    }

    // ---------- 事件 ----------
    refs.tlScroll.addEventListener('wheel', onTimelineWheel, { passive: false });

    refs.calPrevYear.addEventListener('click', () => goYear(-1));
    refs.calNextYear.addEventListener('click', () => goYear(1));
    refs.calPrev.addEventListener('click', () => goMonth(-1));
    refs.calNext.addEventListener('click', () => goMonth(1));
    refs.calToday.addEventListener('click', () => goToday());
    refs.calMonths.addEventListener('click', (e) => {
      const btn = e.target instanceof Element ? e.target.closest('button[data-m]') : null;
      if (!btn) return;
      calMonth = Number(btn.dataset.m);
      // 月份条只负责切换「看哪个月」，选中日和时间轴保持不动。
      renderCalendar({ skipDayEditor: true });
    });

    refs.calGrid.addEventListener('click', (e) => {
      const cell = e.target instanceof Element ? e.target.closest('button[data-day]') : null;
      if (!cell) return;
      selectDay(cell.dataset.day);
    });

    refs.tlAddTodo.addEventListener('click', () => {
      if (!selectedDay) { ctx.toast('先在上方月历里选一天', 1800); return; }
      if (tlDraft) closeTimelineEditor();
      const r = refs.tlAddTodo.getBoundingClientRect();
      tlEditorAnchor = { x: r.left, y: r.bottom };
      openTodoEditor(null);
    });

    refs.tlAdd.addEventListener('click', () => {
      if (!selectedDay) { ctx.toast('先在上方月历里选一天', 1800); return; }
      if (tlDraft) { closeTimelineEditor(); return; }
      const r = refs.tlAdd.getBoundingClientRect();
      openTimelineEditor(null, { anchor: { x: r.left, y: r.bottom } });
    });

    refs.tlStage.addEventListener('click', (e) => {
      if (!(e.target instanceof Element)) return;
      const check = e.target.closest('.tl-todo-check');
      if (check) {
        const block = check.closest('.tl-block');
        if (block) toggleTodoDone(block.dataset.id);
        return;
      }
      // 卡片只响应双击编辑（见下面的 dblclick）；单击不再打开编辑窗，
      // 免得在长轴上想点一下就被弹窗打断。勾选与拖边缘在各自的 handler 里处理。
      if (e.target.closest('.tl-todo-grip') || e.target.closest('.tl-note-grip')) return;
    });

    // 拖卡片上下边缘改时间范围；pointerdown 必须拦住，否则会先触发一次「打开编辑」。
    // 待办在右侧列，便签在左侧列，两边共用同一套吸附 / 最短时长逻辑。
    refs.tlStage.addEventListener('pointerdown', (e) => {
      if (!(e.target instanceof Element)) return;
      const grip = e.target.closest('.tl-todo-grip') || e.target.closest('.tl-note-grip');
      if (!grip) return;
      const block = grip.closest('.tl-block');
      if (!block) return;
      const edge = grip.classList.contains('is-top') ? 'top' : 'bottom';
      if (block.dataset.type === 'todo') beginTodoResize(e, block, edge);
      else if (block.dataset.type === 'note') beginNoteResize(e, block, edge);
    });

    // 打开某张卡片的编辑器：便签写备注、专注写心得、待办改内容 / 时间 / 颜色。
    // 双击和键盘 Enter / 空格共用这一套，避免两边逻辑走偏。
    function openBlockEditor(block) {
      if (!block) return;
      const r = block.getBoundingClientRect();
      tlEditorAnchor = { x: r.left + Math.min(120, r.width / 2), y: r.bottom };
      if (block.dataset.type === 'focus') {
        openFocusMemoEditor(block.dataset.id);
        return;
      }
      if (block.dataset.type === 'todo') {
        const todo = selectedTimelineTodos().find(t => t.id === block.dataset.id);
        if (todo) openTodoEditor(todo);
        return;
      }
      const note = ((ctx.data.timelineNotes || {})[selectedDay] || []).find(n => n.id === block.dataset.id);
      if (note) openTimelineEditor(note, { focusMemo: true, anchor: tlEditorAnchor });
    }

    // 双击便签：不用先找时间 / 颜色，直接把光标放进备注 / 心得框。
    // 双击专注块同样直接进入心得框，但专注块没有删除入口。
    // 双击左侧便签列 / 右侧待办列的空白处：按落点所在时间新建一条便签 / 待办。
    refs.tlStage.addEventListener('dblclick', (e) => {
      if (!(e.target instanceof Element)) return;
      // 双击勾选圈 / 拖拽把手不应该顺带打开编辑窗（勾选圈会连点两次反而把完成态翻回去）。
      if (e.target.closest('.tl-todo-check') || e.target.closest('.tl-todo-grip') || e.target.closest('.tl-note-grip')) return;
      const block = e.target.closest('.tl-block');
      if (block) {
        openBlockEditor(block);
        return;
      }
      if (!selectedDay) return;
      const anchor = { x: e.clientX, y: e.clientY };
      if (e.target.closest('.tl-todo')) {
        const laneRect = refs.tlTodo.getBoundingClientRect();
        const atMin = (e.clientY - laneRect.top) / (TL_HOUR_H / 60);
        tlEditorAnchor = anchor;
        openTodoEditor(null, atMin);
        return;
      }
      if (e.target.closest('.tl-main')) {
        const stageRect = refs.tlStage.getBoundingClientRect();
        const atMin = Math.max(0, Math.min(1439, (e.clientY - stageRect.top) / (TL_HOUR_H / 60)));
        openTimelineEditor(null, { atMin, anchor });
      }
    });

    // 键盘可达性：时间轴卡片在改成「双击才编辑」后，Enter / 空格也要能打开编辑；
    // 待办的勾选圈单独可通过空格 / Enter 切换完成态。
    refs.tlStage.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (!(e.target instanceof Element)) return;
      // 正在编辑器里输入时不要抢键：否则标题里的空格会被拦掉、回车会重新打开浮层。
      if (e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
      const check = e.target.closest('.tl-todo-check');
      if (check) {
        e.preventDefault();
        const block = check.closest('.tl-block');
        if (block) toggleTodoDone(block.dataset.id);
        return;
      }
      const block = e.target.closest('.tl-block');
      if (!block) return;
      e.preventDefault();
      openBlockEditor(block);
    });

    // 浮层编辑器：Esc 直接收起，不用先点 × 再关。
    const onEditorKeydown = (e) => {
      if (e.key !== 'Escape' || !tlDraft) return;
      closeTimelineEditor();
    };
    window.addEventListener('keydown', onEditorKeydown);

    // 其他模块（完成番茄、改打卡）写入数据后，日历自动刷新；本页自己的保存已经就地渲染，
    // 这里跳过 calendar:*，避免一次操作闪两下。
    ctx.on('data', (reason) => {
      if (String(reason || '').startsWith('calendar:')) return;
      renderCalendar();
      renderTimeline(false);
    });

    syncDraftFromDay();
    renderCalendar();
    renderTimeline(true);
    return () => {
      if (autoScrollRaf) cancelAnimationFrame(autoScrollRaf);
      refs.tlScroll.removeEventListener('wheel', onTimelineWheel);
      window.removeEventListener('keydown', onEditorKeydown);
    };
  },
};

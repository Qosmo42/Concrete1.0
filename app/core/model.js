// 数据模型：唯一的结构定义 + 载入时的防御性清洗。
// 原则：任何来自磁盘的字段都当作不可信输入，坏记录直接丢弃，绝不让脏数据流进业务层。
import {
  PLANT_BY_ID,
  PLANT_ID_ALIASES as PLANT_DATA_ALIASES,
  growDeadlineAt,
  GARDEN_KINDS,
  GARDEN_STORE_MAX,
  GARDEN_LEGACY_SEED_MAX,
} from '../data/plants.js';
import { COUNTUP_CYCLE_MS } from './time.js';

export const SCHEMA_VERSION = 8;

// 旧存档只认历史 id：植物改名/迁类后，读档时把旧 id 和旧花园 key 一并改到新 id，
// 否则图鉴收藏、花园摆位和礼物池都会把这一株当成未知植物丢掉。
// 别名表以 data/plants.js 的 PLANT_ID_ALIASES 为准，这里只补历史遗留项。
const PLANT_ID_ALIASES = Object.freeze({
  special_辣椒丛: 'summer_辣椒',
  ...PLANT_DATA_ALIASES,
});

export function canonicalPlantId(id) {
  let cur = String(id == null ? '' : id);
  // 别名可能多级（special_辣椒丛 → summer_辣椒丛 → summer_辣椒），逐级追到稳定值
  for (let i = 0; i < 6; i++) {
    const next = PLANT_ID_ALIASES[cur];
    if (!next || next === cur) break;
    cur = next;
  }
  return cur;
}

/** 花园 key = 物种 id + '#' + 株序号；返回规范化后的 key，格式不对返回空串 */
export function canonicalGardenKey(key) {
  if (typeof key !== 'string' || key.length > 64) return '';
  const parts = key.split('#');
  if (parts.length !== 2 || !/^\d{1,4}$/.test(parts[1])) return '';
  if (!/^[A-Za-z0-9_\u4e00-\u9fa5-]+$/.test(parts[0])) return '';
  const id = canonicalPlantId(parts[0]);
  return id ? id + '#' + parts[1] : '';
}

export function uid(prefix = 'id') {
  return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function defaultData() {
  return {
    version: SCHEMA_VERSION,
    createdAt: Date.now(),
    settings: {
      timer: {
        focusMin: 50,
        breakMin: 10,
        longBreakMin: 20,
        roundsPerLong: 4,
        autoStartBreak: true,
        autoStartFocus: false,
        sound: true,
        notify: true,
        // 每日番茄目标：1–12，只用于专注页提示，不参与统计口径
        dailyGoal: 4,
      },
      modules: {
        pomodoro: true,
        tasks: true,
        stats: true,
        weekly: true,
        ddl: true,
        calendar: true,
        forest: true,
        catalog: true,
        toolkit: true,
        weather: true,
        noise: true,
        notes: true,
        whiteboard: true,
        settings: true,
      },
      app: {
        alwaysOnTop: false,
        openAtLogin: false,
        guideSeen: false,
        hotkeys: true,
        // 便签小窗是否随应用启动自动打开：默认关闭，旧字段 notesMini 不再读取
        notesAutoOpen: false,
        // 专注时保持屏幕常亮：默认关闭，开启后只在专注运行中阻止息屏
        keepDisplay: false,
        // 启动时只驻留托盘，不弹出主窗口；下次启动生效
        startMinimized: false,
        // GPU 硬件加速档位：auto 按显卡能力自动选（默认）/ on 性能优先 / off 省内存
        // 旧存档里的 gpuAcceleration 布尔值会在 normalize 时迁移成 on / auto
        gpuMode: 'auto',
        // 主题：light / dark / auto（auto = 跟随 Windows 系统）
        theme: 'light',
        // 界面语言：zh / en；只影响界面文案，不改用户数据
        lang: 'zh',
      },
      // 界面选择：只记录“上次停在哪儿”，避免重启或切页后回到默认筛选
      ui: {
        lastPage: 'pomodoro',
        // 实验白板当前停留的画布 ID；插件关闭时也保留，重开回到上次那张
        whiteboardBoard: '',
        // 实验白板拖动 / 缩放时是否吸附到 8px 网格；默认开启
        whiteboardGrid: true,
        // 实验白板当前筛选：all / step / idea / undone；和白板一起记住
        whiteboardFilter: 'all',
        // 每张白板各自的画布位置与缩放：boardId -> { x, y, scale }
        whiteboardViews: {},
        // 侧边栏页面顺序：空数组 = 按模块默认顺序；番茄钟由界面强制固定在第一位
        navOrder: [],
        // 侧边栏分组：id -> garden / life / study；空对象 = 默认分组
        navGroups: {},
        // 侧边栏分组自定义名称：garden / life / study -> 名称；空对象 = 默认名称
        navGroupTitles: {},
        taskFilter: 'doing',
        taskTag: '全部',
        weeklyOffset: 0,
        weeklyRange: '',
        weeklyCustomStart: '',
        weeklyCustomEnd: '',
        statsView: 'data',
        // 全局统计范围：日 / 周 / 月 / 季 / 年，以及当前范围的锚点日期
        statsScope: 'week',
        statsAnchor: '',
        // 热力图独立回看：年份 + 上半年/下半年；0 / 空 = 跟随当前年份与当前半年
        statsHeatYear: 0,
        statsHeatHalf: '',
        statsBarDays: 7,
        statsHeatWeeks: 26,
        statsDonutRange: 'month',
        statsDonutGroup: 'tag',
        statsSlotRange: 'week',
        statsTagFilter: '',
        statsTaskFilter: '',
        taskPlanRange: 'all',
        taskDoneRange: 'all',
        // 已完成按月折叠：{ '2026-12': true/false }，缺省只展开当前月
        taskDoneMonthOpen: {},
        catalogSeason: 'all',
        notesOnlyPinned: false,
        // 小森林花园装饰：记住上次看的是花草花园还是树木花园
        gardenTab: 'flower',
        // 花园植物摇摆开关：植物多时手动暂停，设置只在 UI 层，不影响生长数据
        gardenMotion: true,
      },
      tags: ['工作', '学习', '生活', '创作', '其他'],
    },
    tasks: [],
    // 重复任务模板：按天/按周自动生成当天任务，只生成一次
    taskTemplates: [],
    sessions: [],
    deadlines: [],
    // 小森林：一棵在种 + 今日种子 + 图鉴收藏；slots 记录每株落在哪个六边形种植格
    // layout 保留为旧存档的自由坐标，只用于升级时按最近格迁移。
    garden: {
      daily: null,
      current: null,
      collection: [],
      // 收获流水：每次长成一株就追加一条，周报按时间范围统计“这段时间种了什么”
      harvests: [],
      layout: {},
      decor: [],
      slots: { flower: {}, tree: {} },
      restUntil: 0,
      restSpeciesId: '',
      // 挑战中心：records 存挑战领取/进度；pending 是奖励队列
      challenges: {
        records: {},
        pending: [],
        // 段位 VIII 加赠的已领份数：{ '2026-D': 3 }；不占 pending，因此不设 30 份上限
        rankBonus: {},
        bestStreak: 0,
        bestStreakAt: 0,
      },
      // 每日小礼物：lastDate 用本地日期，保证每天第一次打开只抽一次
      gift: { lastDate: '', lastKind: 'none', lastSpeciesId: '', lastAt: 0 },
    },
    // 专注日记：按日期记一句进展 / 一个表情，只用于日历页，不参与统计口径
    diary: {},
    // 日历时间轴便签：{ 'YYYY-MM-DD': [{ id, start, end, text, color, ... }] }
    // start / end 是当天 0 点起的分钟数（0–1440），不参与专注统计。
    timelineNotes: {},
    // 日历时间轴右侧「待办」：{ 'YYYY-MM-DD': [{ id, start, end, text, memo, done }] }
    // 和便签同一套时间口径，但带完成状态；只用于日历页，不参与统计。
    timelineTodos: {},
    // 便签：随手记，可置顶，不参与统计
    notes: [],
    timerState: null,
    // 实验工具：可同时运行的多个等待闹钟与计数器。独立于专注计时，绝不写入 sessions。
    tools: {
      waits: [{
        id: 'w_default',
        name: '等待闹钟',
        durationMin: 20,
        targetMs: 20 * 60000,
        status: 'idle',
        baseMs: 0,
        startedAt: 0,
        doneAt: 0,
        createdAt: 0,
      }],
      counter: {
        value: 0,
        updatedAt: 0,
      },
      // 实验白板插件：多张画布、卡片与连线。插件关闭时只保留数据，不参与任何计算。
      whiteboard: {
        boards: [],
      },
    },
  };
}

const num = (v, fallback, min, max) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};
const bool = (v, fallback) => (typeof v === 'boolean' ? v : fallback);
const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');

/**
 * YYYY-MM-DD 的日历校验：正则只能挡住格式，2026-02-31 / 2026-13-99 仍会通过。
 * 只有解析回同一个年月日才算合法，返回空串表示不合法。
 */
function calendarDay(v) {
  const s = str(v, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const y = Number(s.slice(0, 4));
  const m = Number(s.slice(5, 7));
  const d = Number(s.slice(8, 10));
  if (y < 1000 || y > 9999) return '';
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return '';
  return s;
}

function normalizeSettings(raw) {
  const base = defaultData().settings;
  const s = raw && typeof raw === 'object' ? raw : {};
  const t = s.timer && typeof s.timer === 'object' ? s.timer : {};
  const m = s.modules && typeof s.modules === 'object' ? s.modules : {};
  const a = s.app && typeof s.app === 'object' ? s.app : {};
  const u = s.ui && typeof s.ui === 'object' ? s.ui : {};

  const modules = {};
  for (const [k, v] of Object.entries(base.modules)) modules[k] = bool(m[k], v);

  return {
    timer: {
      focusMin: num(t.focusMin, base.timer.focusMin, 1, 999),
      breakMin: num(t.breakMin, base.timer.breakMin, 1, 120),
      longBreakMin: num(t.longBreakMin, base.timer.longBreakMin, 1, 180),
      roundsPerLong: num(t.roundsPerLong, base.timer.roundsPerLong, 1, 10),
      autoStartBreak: bool(t.autoStartBreak, base.timer.autoStartBreak),
      autoStartFocus: bool(t.autoStartFocus, base.timer.autoStartFocus),
      sound: bool(t.sound, base.timer.sound),
      notify: bool(t.notify, base.timer.notify),
      dailyGoal: Math.round(num(t.dailyGoal, base.timer.dailyGoal, 1, 12)),
    },
    modules,
    app: {
      alwaysOnTop: bool(a.alwaysOnTop, base.app.alwaysOnTop),
      openAtLogin: bool(a.openAtLogin, base.app.openAtLogin),
      guideSeen: bool(a.guideSeen, base.app.guideSeen),
      hotkeys: bool(a.hotkeys, base.app.hotkeys),
      notesAutoOpen: bool(a.notesAutoOpen, base.app.notesAutoOpen),
      keepDisplay: bool(a.keepDisplay, base.app.keepDisplay),
      startMinimized: bool(a.startMinimized, base.app.startMinimized),
      gpuMode: ['auto', 'on', 'off'].includes(a.gpuMode)
        ? a.gpuMode
        : (a.gpuAcceleration === true ? 'on' : base.app.gpuMode),
      theme: ['light', 'dark', 'auto'].includes(a.theme) ? a.theme : base.app.theme,
      lang: a.lang === 'en' || a.lang === 'zh' ? a.lang : base.app.lang,
    },
    ui: {
      // 旧版「周报」已并入统计页：把上次停在周报的用户送到统计的「阶段回顾」视图。
      lastPage: (() => {
        const raw = str(u.lastPage, 40) || base.ui.lastPage;
        return raw === 'weekly' ? 'stats' : raw;
      })(),
      whiteboardBoard: (() => {
        const id = str(u.whiteboardBoard, 48);
        return /^[A-Za-z0-9_-]+$/.test(id) ? id : '';
      })(),
      whiteboardGrid: bool(u.whiteboardGrid, base.ui.whiteboardGrid),
      whiteboardFilter: ['all', 'step', 'idea', 'undone'].includes(u.whiteboardFilter)
        ? u.whiteboardFilter : base.ui.whiteboardFilter,
      whiteboardViews: (() => {
        const raw = u.whiteboardViews && typeof u.whiteboardViews === 'object' && !Array.isArray(u.whiteboardViews)
          ? u.whiteboardViews : {};
        const out = {};
        for (const [key, value] of Object.entries(raw)) {
          const id = str(key, 48);
          if (!id || !/^[A-Za-z0-9_-]+$/.test(id) || !value || typeof value !== 'object') continue;
          out[id] = {
            x: Math.round(num(value.x, 120, -20000, 20000)),
            y: Math.round(num(value.y, 80, -20000, 20000)),
            scale: Math.round(num(value.scale, 1, 0.35, 2.5) * 1000) / 1000,
          };
          if (Object.keys(out).length >= 8) break;
        }
        return out;
      })(),
      navOrder: (() => {
        const raw = Array.isArray(u.navOrder) ? u.navOrder : [];
        const out = [];
        for (const item of raw) {
          const id = str(item, 40);
          if (!id || id === 'pomodoro' || out.includes(id)) continue;
          out.push(id);
          if (out.length >= 20) break;
        }
        return out;
      })(),
      navGroups: (() => {
        const raw = u.navGroups && typeof u.navGroups === 'object' ? u.navGroups : {};
        const out = {};
        for (const [key, value] of Object.entries(raw)) {
          const id = str(key, 40);
          const group = str(value, 20);
          if (!id || id === 'pomodoro' || !['garden', 'life', 'study'].includes(group)) continue;
          out[id] = group;
        }
        return out;
      })(),
      navGroupTitles: (() => {
        const raw = u.navGroupTitles && typeof u.navGroupTitles === 'object' ? u.navGroupTitles : {};
        const out = {};
        for (const [key, value] of Object.entries(raw)) {
          if (!['garden', 'life', 'study'].includes(key)) continue;
          const title = str(value, 40).replace(/\s+/g, ' ').trim();
          if (!title) continue;
          out[key] = Array.from(title).slice(0, 12).join('');
        }
        return out;
      })(),
      taskFilter: ['doing', 'pending', 'done', 'all'].includes(u.taskFilter) ? u.taskFilter : base.ui.taskFilter,
      taskTag: str(u.taskTag, 12) || base.ui.taskTag,
      weeklyOffset: (() => {
        const n = Math.round(Number(u.weeklyOffset));
        return Number.isInteger(n) && n >= 0 && n < 4 ? n : base.ui.weeklyOffset;
      })(),
      weeklyRange: ['', 'two', 'month', 'custom'].includes(u.weeklyRange) ? u.weeklyRange : base.ui.weeklyRange,
      weeklyCustomStart: calendarDay(u.weeklyCustomStart),
      weeklyCustomEnd: calendarDay(u.weeklyCustomEnd),
      statsView: str(u.lastPage, 40) === 'weekly'
        ? 'review'
        : (['data', 'review'].includes(u.statsView) ? u.statsView : base.ui.statsView),
      statsScope: ['day', 'week', 'month', 'quarter', 'year'].includes(u.statsScope)
        ? u.statsScope : base.ui.statsScope,
      statsAnchor: calendarDay(u.statsAnchor),
      statsHeatYear: (() => {
        const n = Math.round(Number(u.statsHeatYear));
        const max = new Date().getFullYear();
        return Number.isInteger(n) && n >= 1971 && n <= max ? n : base.ui.statsHeatYear;
      })(),
      statsHeatHalf: ['h1', 'h2'].includes(u.statsHeatHalf) ? u.statsHeatHalf : base.ui.statsHeatHalf,
      statsBarDays: u.statsBarDays === 14 ? 14 : base.ui.statsBarDays,
      statsHeatWeeks: u.statsHeatWeeks === 52 ? 52 : base.ui.statsHeatWeeks,
      statsDonutRange: ['month', 'quarter', 'year'].includes(u.statsDonutRange) ? u.statsDonutRange : base.ui.statsDonutRange,
      statsDonutGroup: ['tag', 'task'].includes(u.statsDonutGroup) ? u.statsDonutGroup : base.ui.statsDonutGroup,
      statsSlotRange: ['today', 'week'].includes(u.statsSlotRange) ? u.statsSlotRange : base.ui.statsSlotRange,
      statsTagFilter: str(u.statsTagFilter, 12),
      statsTaskFilter: str(u.statsTaskFilter, 120),
      taskPlanRange: ['all', 'week'].includes(u.taskPlanRange) ? u.taskPlanRange : base.ui.taskPlanRange,
      taskDoneRange: ['all', 'today', '7', 'month', '30'].includes(u.taskDoneRange) ? u.taskDoneRange : base.ui.taskDoneRange,
      taskDoneMonthOpen: (() => {
        const raw = u.taskDoneMonthOpen && typeof u.taskDoneMonthOpen === 'object' && !Array.isArray(u.taskDoneMonthOpen)
          ? u.taskDoneMonthOpen : {};
        const out = {};
        for (const [key, value] of Object.entries(raw)) {
          const month = str(key, 8);
          if (month !== 'unknown' && !/^\d{4}-\d{2}$/.test(month)) continue;
          out[month] = !!value;
          if (Object.keys(out).length >= 120) break;
        }
        return out;
      })(),
      catalogSeason: ['all', 'spring', 'summer', 'autumn', 'winter', 'special'].includes(u.catalogSeason) ? u.catalogSeason : base.ui.catalogSeason,
      notesOnlyPinned: bool(u.notesOnlyPinned, base.ui.notesOnlyPinned),
      gardenTab: Object.prototype.hasOwnProperty.call(GARDEN_KINDS, u.gardenTab) ? u.gardenTab : base.ui.gardenTab,
      gardenMotion: bool(u.gardenMotion, base.ui.gardenMotion),
    },
    tags: normalizeTags(s.tags, base.tags),
  };
}

/** 任务标签：最多 12 个，每个 1–8 字，去重；空了就回到默认那一套 */
export function normalizeTags(raw, fallback = ['工作', '学习', '生活', '创作', '其他']) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const t = item.replace(/\s+/g, '').slice(0, 8);
    if (!t || out.includes(t)) continue;
    out.push(t);
    if (out.length >= 12) break;
  }
  return out.length ? out : fallback.slice();
}

function normalizeTask(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const title = str(raw.title, 120).trim();
  if (!title) return null;
  return {
    id: str(raw.id, 40) || uid('t'),
    title,
    tag: str(raw.tag, 12) || '其他',
    estPomodoros: num(raw.estPomodoros, 0, 0, 99),
    // 任务级番茄设置：0 = 跟随全局 settings.timer；新字段在旧存档里缺省也安全
    focusMin: num(raw.focusMin, 0, 0, 999),
    roundsPerLong: num(raw.roundsPerLong, 0, 0, 10),
    done: !!raw.done,
    createdAt: num(raw.createdAt, Date.now(), 0, 4e12),
    doneAt: raw.doneAt ? num(raw.doneAt, 0, 0, 4e12) : null,
    // 安排日期：YYYY-MM-DD。null = 未特别安排，按创建当天归档；旧存档没有这个字段也按 createdAt 回退。
    planDate: calendarDay(raw.planDate) || null,
    note: str(raw.note, 300),
    // 由重复模板生成的当天任务：templateId 指回模板，templateDate 防同一天重复生成
    templateId: raw.templateId ? str(raw.templateId, 40) : null,
    templateDate: calendarDay(raw.templateDate) || null,
  };
}

/** 重复任务模板：repeat=daily 每天；repeat=weekly 每周 weekday（0=周日）生成一次 */
function normalizeTemplate(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const title = str(raw.title, 120).trim();
  if (!title) return null;
  return {
    id: str(raw.id, 40) || uid('r'),
    title,
    tag: str(raw.tag, 12) || '其他',
    estPomodoros: num(raw.estPomodoros, 0, 0, 99),
    repeat: raw.repeat === 'weekly' ? 'weekly' : 'daily',
    weekday: Math.round(num(raw.weekday, 1, 0, 6)),
    enabled: bool(raw.enabled, true),
    createdAt: num(raw.createdAt, Date.now(), 0, 4e12),
    lastSpawnKey: str(raw.lastSpawnKey, 24),
    // 跳过当前周期：daily 存日期，weekly 存 ISO 周键；到下一周期自动失效
    skipKey: str(raw.skipKey, 24),
  };
}

/** 暂停区间：绝对毫秒时间戳。计时器状态里允许 end=0 表示正在暂停。 */
function normalizePauses(raw, { minStart = 0, maxEnd = 4e12, closeOpen = false } = {}) {
  const out = [];
  for (const p of Array.isArray(raw) ? raw : []) {
    if (!p || typeof p !== 'object') continue;
    const start = num(p.start, 0, 0, 4e12);
    const endRaw = num(p.end, 0, 0, 4e12);
    if (!start || start < minStart || start > maxEnd) continue;
    const end = endRaw ? Math.min(endRaw, maxEnd) : (closeOpen ? maxEnd : 0);
    if (end && end <= start) continue;
    out.push({ start, end });
    if (out.length >= 40) break;
  }
  return out;
}

function normalizeSession(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const start = num(raw.start, 0, 0, 4e12);
  const min = num(raw.min, 0, 0, 600);
  if (!start || !min) return null;
  const end = num(raw.end, start + min * 60000, 0, 4e12);
  return {
    id: str(raw.id, 40) || uid('s'),
    start,
    end,
    min: Math.round(min),
    mode: raw.mode === 'countup' ? 'countup' : 'pomodoro',
    kind: raw.kind === 'break' ? 'break' : 'focus',
    taskId: raw.taskId ? str(raw.taskId, 40) : null,
    taskTitle: str(raw.taskTitle, 120),
    // 任务标题/标签快照：任务之后改名或改标签，历史统计仍按当时的归属
    tag: str(raw.tag, 12),
    completed: !!raw.completed,
    manual: !!raw.manual,
    // 专注心得：只挂在这条历史上，不参与统计和植物结算
    memo: str(raw.memo, 600).replace(/\r\n/g, '\n').trim(),
    // 暂停区间用来在时间轴上把“暂停 / 离开”画成另一种颜色；老数据没有就留空
    pauses: normalizePauses(raw.pauses, { minStart: start, maxEnd: end, closeOpen: true }),
  };
}

function normalizeDeadline(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const title = str(raw.title, 120).trim();
  let date = calendarDay(raw.date);
  let endDate = calendarDay(raw.endDate);
  if (!title || !date) return null;
  // 范围日：结束日期缺失 / 非法按单日处理；开始与结束写反时自动纠正。
  if (endDate && endDate < date) {
    const tmp = date;
    date = endDate;
    endDate = tmp;
  }
  if (endDate === date) endDate = '';
  return {
    id: str(raw.id, 40) || uid('d'),
    title,
    date,
    endDate,
    note: str(raw.note, 300),
    // 每年重复：生日、纪念日这类日子按年循环，2 月 29 日在平年落到 2 月 28 日。
    // 范围日本身就是一次连续区间，禁止再叠加年度重复，避免出现跨年歧义。
    annual: !!raw.annual && !endDate,
    createdAt: num(raw.createdAt, Date.now(), 0, 4e12),
  };
}

/** 图鉴 id 必须是当前图鉴里存在的物种，否则这条记录作废 */
function plantIdOf(raw) {
  const id = canonicalPlantId(str(raw, 40));
  return PLANT_BY_ID.has(id) ? id : null;
}

/**
 * 花园拖拽位置：key = 物种 id + '#' + 第几株，如 spring_梅花#2。
 * x / y 是相对花园场景的百分比，z 是用户最后一次拖动后的层级；只存拖过的株，
 * 没拖过的继续按默认网格排布，不改动历史存档体积。
 */
function normalizeGardenLayout(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  let kept = 0;
  for (const [rawKey, val] of Object.entries(src)) {
    if (kept >= 2000) break;
    const key = canonicalGardenKey(rawKey);
    if (!key) continue;
    if (!val || typeof val !== 'object') continue;
    out[key] = {
      x: Math.round(num(val.x, 50, 2, 98) * 100) / 100,
      y: Math.round(num(val.y, 20, 2, 98) * 100) / 100,
      z: Math.round(num(val.z, 1, 1, 9999)),
    };
    kept += 1;
  }
  return out;
}

/**
 * 六边形种植格：key = 物种 id + '#' + 第几株；value 是格子序号。
 * 花草园 20×8=160 格（flower / creek 两座，共用花草仓库）、两座树木园各 10×6=60 格（tree / grove，共用树木仓库）；
 * 旧存档没有 slots 时按 layout 的 x/y 在渲染层按最近格迁移，不在这里补造坐标。
 */
function normalizeGardenSlots(raw, collection) {
  const counts = new Map();
  for (const item of collection) counts.set(item.speciesId, item.count);
  const kinds = Object.keys(GARDEN_KINDS);
  const out = {};
  const used = {};
  for (const kind of kinds) {
    out[kind] = {};
    used[kind] = new Set();
  }
  const src = raw && typeof raw === 'object' ? raw : {};

  for (const kind of kinds) {
    const spec = GARDEN_KINDS[kind];
    const bucket = src[kind] && typeof src[kind] === 'object' ? src[kind] : {};
    let kept = 0;
    for (const [rawKey, val] of Object.entries(bucket)) {
      if (kept >= spec.cells) break;
      const key = canonicalGardenKey(rawKey);
      if (!key) continue;
      // 旧 id 别名可能归一到同一株；同一 key 只能占一个格子，避免把两个 slot 都标记为占用。
      if (Object.prototype.hasOwnProperty.call(out[kind], key)) continue;
      const parts = key.split('#');
      const index = Number(parts[1]);
      const count = counts.get(parts[0]);
      const plant = PLANT_BY_ID.get(parts[0]);
      if (!count || index < 0 || index >= count || !plant || plant.type !== spec.type) continue;
      const slot = Number(val);
      if (!Number.isInteger(slot) || slot < 0 || slot >= spec.cells) continue;
      if (used[kind].has(slot)) continue;
      out[kind][key] = slot;
      used[kind].add(slot);
      kept += 1;
    }
  }
  return out;
}

/**
 * 花园摆放：同类型的几座园共用一间仓库，所以「一株」只能摆在其中的一座园里。
 * 三株玫瑰最多占三个格子，可以两株摆花草花园、一株摆溪畔花圃，但绝不会两边各三株。
 * 每座园各存一份列表（garden.placed[tab]），每座园的上限是它的格子数；
 * 仓库（图鉴 count）不设上限，收集多少存多少。
 * 旧存档的 garden.decor 是「全类型平铺的一串 key」，这里一次性分到各园：
 * 花草进花草花园（溪畔花圃留空，等用户自己搬过去），树木先填树木花园、满了再填树林花园。
 * 旧存档若在几座同类型园里重复摆了同一株，按 GARDEN_KINDS 的顺序保留前一座，后面的丢掉。
 */
function normalizeGardenPlaced(rawPlaced, rawDecor, collection) {
  const counts = new Map();
  for (const item of collection) counts.set(item.speciesId, item.count);

  const valid = (rawKey) => {
    const key = canonicalGardenKey(rawKey);
    if (!key) return null;
    const parts = key.split('#');
    const index = Number(parts[1]);
    const count = counts.get(parts[0]);
    if (!count || index < 0 || index >= count) return null;
    const plant = PLANT_BY_ID.get(parts[0]);
    if (!plant || !GARDEN_KINDS[plant.type === 'tree' ? 'tree' : 'flower']) return null;
    return { key, type: plant.type };
  };

  // 每个园一个列表桶：从 GARDEN_KINDS 推导，以后再加园不用回来改这里。
  const out = Object.fromEntries(Object.keys(GARDEN_KINDS).map((tab) => [tab, []]));
  // key → 它被摆在哪座园：同一株只能属于一座园（同类型园共用仓库）。
  const owner = new Map();
  const add = (tab, rawKey) => {
    const spec = GARDEN_KINDS[tab];
    if (!spec || out[tab].length >= spec.cells) return false;
    const entry = valid(rawKey);
    if (!entry || entry.type !== spec.type) return false;
    if (owner.has(entry.key)) return false;
    owner.set(entry.key, tab);
    out[tab].push(entry.key);
    return true;
  };

  if (rawPlaced && typeof rawPlaced === 'object') {
    for (const tab of Object.keys(GARDEN_KINDS)) {
      const list = Array.isArray(rawPlaced[tab]) ? rawPlaced[tab] : [];
      for (const key of list) add(tab, key);
    }
    // 任何一座园里有摆放记录，就说明这份存档已经在用 placed 口径，不能再回落去播种
    if (Object.keys(out).some((tab) => out[tab].length)) return out;
  }

  // decor 是数组就说明这份存档已经有明确的摆放记录（哪怕是空数组 = 用户自己清空了），
  // 绝不能拿它当“没记录”去重新播种，否则清空花园后重开又会长出 80 株。
  if (Array.isArray(rawDecor)) {
    for (const key of rawDecor) {
      const entry = valid(key);
      if (!entry) continue;
      if (entry.type === 'flower') add('flower', entry.key);
      else if (!add('tree', entry.key)) add('grove', entry.key);
    }
    return out;
  }

  // 完全没有摆放记录的旧档：沿用旧的“铺前 80 株”行为，升级后不会突然空掉。
  let total = 0;
  for (const item of collection) {
    const plant = PLANT_BY_ID.get(item.speciesId);
    if (!plant) continue;
    for (let i = 0; i < item.count; i++) {
      if (total >= GARDEN_LEGACY_SEED_MAX) return out;
      const ok = plant.type === 'tree'
        ? (add('tree', item.speciesId + '#' + i) || add('grove', item.speciesId + '#' + i))
        : add('flower', item.speciesId + '#' + i);
      if (!ok) break;
      total += 1;
    }
  }
  return out;
}

function normalizeGarden(raw) {
  const g = raw && typeof raw === 'object' ? raw : {};
  let daily = null;
  if (g.daily && typeof g.daily === 'object' && calendarDay(g.daily.date) && plantIdOf(g.daily.speciesId)) {
    daily = {
      date: str(g.daily.date, 10),
      speciesId: plantIdOf(g.daily.speciesId),
      harvested: bool(g.daily.harvested, false),
    };
  }

  let current = null;
  if (g.current && typeof g.current === 'object' && plantIdOf(g.current.speciesId)) {
    const speciesId = plantIdOf(g.current.speciesId);
    const plant = PLANT_BY_ID.get(speciesId);
    const minutes = Math.round(num(g.current.minutes, 0, 0, 6000));
    const plantedAt = num(g.current.plantedAt, Date.now(), 0, 4e12);
    const growMin = Math.round(num(g.current.growMin, plant.growMin, 30, 6000));
    const deadlineAt = num(g.current.deadlineAt, growDeadlineAt(plant, plantedAt), 0, 4e12);
    current = {
      speciesId,
      plantedAt,
      minutes,
      growMin,
      deadlineAt,
      taskTitle: str(g.current.taskTitle, 120),
      taskTag: str(g.current.taskTag, 12),
      sessions: Math.round(num(g.current.sessions, 0, 0, 9999)),
      lastAt: num(g.current.lastAt, plantedAt, 0, 4e12),
      // 旧 challenge 模式在当前存档统一迁移为 challenge 奖励植物，旧字段不再保留
      mode: g.current.mode === 'reward' || g.current.mode === 'challenge' ? 'reward' : 'daily',
      rewardId: str(g.current.rewardId, 100),
      challengeId: str(g.current.challengeId, 40),
      periodKey: str(g.current.periodKey, 40),
      tierId: str(g.current.tierId, 8),
    };
  }

  const collection = [];
  const seen = new Set();
  for (const c of Array.isArray(g.collection) ? g.collection : []) {
    if (!c || typeof c !== 'object') continue;
    const speciesId = plantIdOf(c.speciesId);
    if (!speciesId || seen.has(speciesId)) continue;
    seen.add(speciesId);
    const firstAt = num(c.firstAt, Date.now(), 0, 4e12);
    collection.push({
      speciesId,
      firstAt,
      lastAt: num(c.lastAt, firstAt, 0, 4e12),
      totalMin: Math.round(num(c.totalMin, 0, 0, 600000)),
      // 仓库（图鉴收集数）不设业务上限：只要格子放得下，收多少存多少。
      count: Math.round(num(c.count, 1, 1, GARDEN_STORE_MAX)),
      lastTaskTitle: str(c.lastTaskTitle, 120),
      lastTaskTag: str(c.lastTaskTag, 12),
    });
  }

  // 收获流水：v7 起精确记录每次成熟；旧存档没有流水，用 collection 的最后一次收获
  // 做一次有界回填，保证升级后周报能立刻显示，同时明确标成 legacy，不冒充精确次数。
  const harvests = [];
  const rawHarvests = g.harvests;
  if (Array.isArray(rawHarvests)) {
    for (const h of rawHarvests.slice(-2000)) {
      if (!h || typeof h !== 'object') continue;
      const speciesId = plantIdOf(h.speciesId);
      if (!speciesId) continue;
      harvests.push({
        speciesId,
        at: num(h.at, 0, 0, 4e12),
        minutes: Math.round(num(h.minutes, 0, 0, 6000)),
        count: Math.round(num(h.count, 1, 1, 20)),
        taskTitle: str(h.taskTitle, 120),
        taskTag: str(h.taskTag, 12),
        // 旧蛋糕树收获统一归到挑战奖励，不再保留旧 challenge 标记
        challenge: false,
        reward: bool(h.reward, false) || bool(h.challenge, false),
        legacy: bool(h.legacy, false),
      });
    }
  } else {
    for (const item of collection) {
      harvests.push({
        speciesId: item.speciesId,
        at: item.lastAt,
        minutes: Math.min(6000, Number(item.totalMin) || 0),
        count: 1,
        taskTitle: item.lastTaskTitle || '',
        taskTag: item.lastTaskTag || '',
        challenge: false,
        reward: false,
        legacy: true,
      });
    }
  }
  harvests.sort((a, b) => a.at - b.at);

  const challengeSrc = g.challenges && typeof g.challenges === 'object' ? g.challenges : {};

  // 通用挑战记录：key 形如 rank:2026-C:I 或 seven-petals:once:state
  const records = {};
  const rawRecords = challengeSrc.records && typeof challengeSrc.records === 'object'
    ? challengeSrc.records : {};
  for (const [key, raw] of Object.entries(rawRecords).slice(-200)) {
    if (typeof key !== 'string' || key.length > 100 || !/^[A-Za-z0-9_:.-]+$/.test(key)) continue;
    if (!raw || typeof raw !== 'object') continue;
    const status = ['claimed', 'progress', 'completed'].includes(raw.status) ? raw.status : 'completed';
    const speciesId = plantIdOf(raw.speciesId) || '';
    records[key] = {
      status,
      challengeId: str(raw.challengeId, 40),
      tierId: str(raw.tierId, 8),
      periodKey: str(raw.periodKey, 40),
      startedAt: num(raw.startedAt, 0, 0, 4e12),
      startWeek: num(raw.startWeek, 0, 0, 4e12),
      completedAt: num(raw.completedAt, 0, 0, 4e12),
      claimedAt: num(raw.claimedAt, 0, 0, 4e12),
      maturedAt: num(raw.maturedAt, 0, 0, 4e12),
      speciesId,
      giftCount: Math.round(num(raw.giftCount, 0, 0, 99)),
    };
  }

  // 奖励队列：植物奖励排在土地空出来后种，礼物奖励排在逐份弹窗队列
  const pending = [];
  for (const raw of (Array.isArray(challengeSrc.pending) ? challengeSrc.pending : []).slice(-30)) {
    if (!raw || typeof raw !== 'object') continue;
    const kind = raw.kind === 'gift' ? 'gift' : raw.kind === 'plant' ? 'plant' : '';
    if (!kind) continue;
    const speciesId = kind === 'plant' ? plantIdOf(raw.speciesId) : '';
    const giftCount = kind === 'gift' ? Math.round(num(raw.giftCount, 0, 0, 99)) : 0;
    if (kind === 'plant' && !speciesId) continue;
    if (kind === 'gift' && giftCount <= 0) continue;
    pending.push({
      id: str(raw.id, 40) || ('reward_' + pending.length),
      kind,
      speciesId,
      giftCount,
      challengeId: str(raw.challengeId, 40),
      tierId: str(raw.tierId, 8),
      periodKey: str(raw.periodKey, 40),
      recordKey: str(raw.recordKey, 100),
      createdAt: num(raw.createdAt, Date.now(), 0, 4e12),
    });
  }

  // 段位 VIII 加赠账本：按赛季 key 记录已领份数；旧存档没有这个字段时保持空对象。
  const rankBonus = {};
  const rawRankBonus = challengeSrc.rankBonus && typeof challengeSrc.rankBonus === 'object'
    ? challengeSrc.rankBonus : {};
  for (const [key, value] of Object.entries(rawRankBonus).slice(-20)) {
    if (typeof key !== 'string' || !/^\d{4}-[A-D]$/.test(key)) continue;
    // 加赠份数没有上限，只受 JS 安全整数约束；不能沿用礼包队列的 99/9999 上限。
    const count = Math.round(num(value, 0, 0, Number.MAX_SAFE_INTEGER));
    if (count > 0) rankBonus[key] = count;
  }

  const giftSrc = g.gift && typeof g.gift === 'object' ? g.gift : {};
  const lastKind = ['none', 'flower', 'tree', 'empty'].includes(giftSrc.lastKind) ? giftSrc.lastKind : 'none';
  const gift = {
    lastDate: calendarDay(giftSrc.lastDate) ? str(giftSrc.lastDate, 10) : '',
    lastKind,
    lastSpeciesId: plantIdOf(giftSrc.lastSpeciesId) || '',
    lastAt: num(giftSrc.lastAt, 0, 0, 4e12),
  };

  const placed = normalizeGardenPlaced(g.placed, g.decor, collection);

  return {
    daily,
    current,
    collection,
    harvests,
    layout: normalizeGardenLayout(g.layout),
    // placed 是真正的数据源（按园独立）；decor 只是全部园 key 的并集，留给旧代码和旧存档读。
    // 这里按 GARDEN_KINDS 遍历，以后再加园不用改这行。
    placed,
    decor: Object.keys(GARDEN_KINDS).flatMap((kind) => placed[kind] || []),
    slots: normalizeGardenSlots(g.slots, collection),
    restUntil: num(g.restUntil, 0, 0, 4e12),
    // 最近一次失败的物种：跨天后 daily 会换成新种子，失败卡仍要显示原来那一株
    restSpeciesId: plantIdOf(g.restSpeciesId) || '',
    challenges: {
      records,
      pending,
      rankBonus,
      bestStreak: Math.round(num(challengeSrc.bestStreak, 0, 0, 4000)),
      bestStreakAt: num(challengeSrc.bestStreakAt, 0, 0, 4e12),
    },
    gift,
  };
}

/**
 * 专注日记：{ 'YYYY-MM-DD': { mood: '🙂', note: '跑通基线' } }
 * 日期不合法、内容为空的条目直接丢掉；最多留 1000 天，避免文件无限变大。
 */
function normalizeDiary(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  const entries = [];
  for (const [key, val] of Object.entries(src)) {
    const day = calendarDay(key);
    if (!day || !val || typeof val !== 'object') continue;
    const mood = str(val.mood, 4).trim();
    const note = str(val.note, 60).replace(/\s+/g, ' ').trim();
    if (!mood && !note) continue;
    entries.push([day, { mood, note }]);
  }
  entries.sort((a, b) => (a[0] < b[0] ? 1 : -1));
  for (const [key, val] of entries.slice(0, 1000)) out[key] = val;
  return out;
}

/**
 * 日历时间轴便签：{ 'YYYY-MM-DD': [{ id, start, end, text, color, createdAt, updatedAt }] }
 * start / end 是当天 0 点起的分钟数；坏日期、坏区间、空文本直接丢掉。
 * 每天最多 24 条、总共最多 2000 条，避免长期使用把 store.json 撑大。
 */
function normalizeTimelineNotes(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  let total = 0;
  const entries = [];
  for (const [key, list] of Object.entries(src)) {
    const day = calendarDay(key);
    if (!day || !Array.isArray(list)) continue;
    const notes = [];
    for (const n of list) {
      if (!n || typeof n !== 'object') continue;
      const start = Math.round(num(n.start, -1, 0, 1439));
      const end = Math.round(num(n.end, -1, 1, 1440));
      const text = str(n.text, 80).replace(/\s+/g, ' ').trim();
      const memo = str(n.memo, 600).replace(/\r\n/g, '\n').trim();
      if (start < 0 || end <= start || !text) continue;
      const color = ['sage', 'amber', 'blue', 'rose', 'violet', 'sand'].includes(n.color) ? n.color : 'sage';
      const createdAt = num(n.createdAt, Date.now(), 0, 4e12);
      notes.push({
        id: str(n.id, 40) || uid('tl'),
        start,
        end,
        text,
        memo,
        color,
        createdAt,
        updatedAt: num(n.updatedAt, createdAt, 0, 4e12),
      });
    }
    // 每天最多 24 条：按「最近改过」保留。以前是 list.slice(-24) 直接按时间位置砍，
    // 一条早间新便签读档后可能被悄悄丢掉，与保存时的淘汰口径保持一致。
    while (notes.length > 24) {
      let victim = 0;
      for (let i = 1; i < notes.length; i++) {
        const age = notes[i].updatedAt || notes[i].createdAt || 0;
        const oldest = notes[victim].updatedAt || notes[victim].createdAt || 0;
        if (age < oldest) victim = i;
      }
      notes.splice(victim, 1);
    }
    notes.sort((a, b) => a.start - b.start || a.end - b.end);
    if (notes.length) {
      out[day] = notes;
      total += notes.length;
    }
    entries.push(day);
    if (total >= 2000 || entries.length >= 500) break;
  }
  return out;
}
/**
 * 时间轴右侧待办：{ id, start, end, text, memo, done, color, createdAt, updatedAt }
 * start / end 是当天 0 点起的分钟数；同一天最多 24 条，按「最近改过」淘汰。
 * color 只用卡片调色板里的六个键，其它值一律回到 sage。
 */
const TODO_COLORS = new Set(['sage', 'amber', 'blue', 'rose', 'violet', 'sand']);
function normalizeTimelineTodos(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  let total = 0;
  const entries = [];
  for (const [key, list] of Object.entries(src)) {
    const day = calendarDay(key);
    if (!day || !Array.isArray(list)) continue;
    const todos = [];
    for (const t of list) {
      if (!t || typeof t !== 'object') continue;
      const start = Math.round(num(t.start, -1, 0, 1439));
      const end = Math.round(num(t.end, -1, 1, 1440));
      const text = str(t.text, 80).replace(/\s+/g, ' ').trim();
      const memo = str(t.memo, 600).replace(/\r\n/g, '\n').trim();
      if (start < 0 || end <= start || !text) continue;
      const createdAt = num(t.createdAt, Date.now(), 0, 4e12);
      todos.push({
        id: str(t.id, 40) || uid('td'),
        start,
        end,
        text,
        memo,
        done: t.done === true,
        color: TODO_COLORS.has(String(t.color || '')) ? String(t.color) : 'sage',
        createdAt,
        updatedAt: num(t.updatedAt, createdAt, 0, 4e12),
      });
    }
    while (todos.length > 24) {
      let victim = 0;
      for (let i = 1; i < todos.length; i++) {
        const age = todos[i].updatedAt || todos[i].createdAt || 0;
        const oldest = todos[victim].updatedAt || todos[victim].createdAt || 0;
        if (age < oldest) victim = i;
      }
      todos.splice(victim, 1);
    }
    todos.sort((a, b) => a.start - b.start || a.end - b.end);
    if (todos.length) {
      out[day] = todos;
      total += todos.length;
    }
    entries.push(day);
    if (total >= 2000 || entries.length >= 500) break;
  }
  return out;
}
/**
 * 便签：{ id, text, pinned, createdAt, updatedAt }
 * 空文本丢弃；最多 300 条，按更新时间倒序保留，避免文件被垃圾便签撑大。
 */
function normalizeNotes(raw) {
  const out = [];
  for (const n of Array.isArray(raw) ? raw : []) {
    if (!n || typeof n !== 'object') continue;
    const text = str(n.text, 2000).replace(/\r\n/g, '\n').trim();
    if (!text) continue;
    out.push({
      id: str(n.id, 40) || uid('n'),
      text,
      pinned: !!n.pinned,
      createdAt: num(n.createdAt, Date.now(), 0, 4e12),
      updatedAt: num(n.updatedAt, 0, 0, 4e12) || num(n.createdAt, Date.now(), 0, 4e12),
    });
  }
  out.sort((a, b) => (b.pinned - a.pinned) || (b.updatedAt - a.updatedAt));
  return out.slice(0, 300);
}

function normalizeTimerState(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const mode = raw.mode === 'countup' ? 'countup' : 'pomodoro';
  const status = ['running', 'paused', 'idle'].includes(raw.status) ? raw.status : 'idle';
  return {
    status,
    mode,
    kind: ['focus', 'break', 'long'].includes(raw.kind) ? raw.kind : 'focus',
    targetMs: num(raw.targetMs, 0, 0, COUNTUP_CYCLE_MS),
    baseMs: num(raw.baseMs, 0, 0, COUNTUP_CYCLE_MS),
    savedElapsedMs: num(raw.savedElapsedMs, -1, -1, COUNTUP_CYCLE_MS),
    startedAt: num(raw.startedAt, 0, 0, 4e12),
    sessionStartAt: num(raw.sessionStartAt, 0, 0, 4e12),
    // 切换任务时已经先记到旧任务上的时长，避免完成时按整段重复记一遍
    splitMs: num(raw.splitMs, 0, 0, COUNTUP_CYCLE_MS),
    taskId: raw.taskId ? str(raw.taskId, 40) : null,
    taskTitle: str(raw.taskTitle, 120),
    round: num(raw.round, 1, 1, 99),
    // 单轮模式「休息完就停」的标记：休息中途重启也要能恢复，否则会误开下一轮
    stopAfterBreak: raw.stopAfterBreak === true,
    // 暂停区间随计时状态落盘；应用关掉再打开也还能把暂停段画出来
    pauses: normalizePauses(raw.pauses),
  };
}

/**
 * 等待闹钟：可以有多个实例，每个实例独立计时。
 * 旧存档的 tools.wait 单对象会在 normalizeTools 里迁移成 tools.waits[0]。
 */
function normalizeWait(raw, index, now, ids) {
  const w = raw && typeof raw === 'object' ? raw : {};
  const durationMin = Math.round(num(w.durationMin, 20, 1, 1440));
  const targetMs = durationMin * 60000;
  const status = ['running', 'paused', 'done'].includes(w.status) ? w.status : 'idle';
  const baseMs = Math.min(targetMs, Math.round(num(w.baseMs, 0, 0, targetMs)));
  const startedAt = status === 'running' ? num(w.startedAt, now, 0, 4e12) : 0;
  const doneAt = status === 'done' ? num(w.doneAt, now, 0, 4e12) : 0;
  const base = typeof w.id === 'string' && /^[A-Za-z0-9_-]{1,48}$/.test(w.id)
    ? w.id
    : 'w_' + now.toString(36) + '_' + index;
  let id = base;
  let n = 1;
  while (ids.has(id)) id = base + '_' + n++;
  ids.add(id);
  return {
    id,
    name: str(w.name, 60).replace(/\s+/g, ' ').trim().slice(0, 30) || '等待闹钟',
    durationMin,
    targetMs,
    status,
    baseMs,
    startedAt,
    doneAt,
    createdAt: num(w.createdAt, now, 0, 4e12),
  };
}

function normalizeWaits(t) {
  const now = Date.now();
  const source = Array.isArray(t.waits)
    ? t.waits
    : (t.wait && typeof t.wait === 'object' ? [t.wait] : []);
  const waits = [];
  const ids = new Set();
  for (let i = 0; i < source.length; i++) {
    if (waits.length >= 12) break;
    const w = source[i];
    if (!w || typeof w !== 'object') continue;
    waits.push(normalizeWait(w, i, now, ids));
  }
  // 首次运行或旧存档完全没有等待闹钟时，给一个 20 分钟的空闹钟作为入口；
  // 但用户主动删空（waits: []）时保持空，不再凭空补回来。
  if (!waits.length && !Array.isArray(t.waits) && !t.wait) {
    waits.push(normalizeWait({ id: 'w_default', name: '等待闹钟', durationMin: 20 }, 0, now, ids));
  }
  return waits;
}

/**
 * 实验白板：只做结构清洗与数量上限，不参与专注、任务、植物等任何业务。
 * 插件被关闭时这段数据仍然保留；重新打开后还能回到原来的白板。
 */
function normalizeWhiteboard(raw) {
  const w = raw && typeof raw === 'object' ? raw : {};
  const now = Date.now();
  const idOk = (id, max = 48) => typeof id === 'string' && id.length <= max && /^[A-Za-z0-9_-]+$/.test(id);
  const boards = [];
  const boardIds = new Set();

  for (let bi = 0; bi < (Array.isArray(w.boards) ? w.boards.length : 0); bi++) {
    if (boards.length >= 8) break;
    const b = w.boards[bi];
    if (!b || typeof b !== 'object') continue;

    let boardId = idOk(b.id) ? b.id : 'b_' + now + '_' + bi;
    while (boardIds.has(boardId)) boardId += '_' + bi;
    boardIds.add(boardId);

    const title = str(b.title, 28).replace(/\s+/g, ' ').trim() || '未命名白板';
    const nodes = [];
    const nodeIds = new Set();

    for (let ni = 0; ni < (Array.isArray(b.nodes) ? b.nodes.length : 0); ni++) {
      if (nodes.length >= 120) break;
      const n = b.nodes[ni];
      if (!n || typeof n !== 'object') continue;
      let nodeId = idOk(n.id) ? n.id : 'n_' + now + '_' + bi + '_' + ni;
      while (nodeIds.has(nodeId)) nodeId += '_' + ni;
      nodeIds.add(nodeId);
      const kind = n.kind === 'step' ? 'step' : (n.kind === 'group' ? 'group' : 'idea');
      const isGroup = kind === 'group';
      nodes.push({
        id: nodeId,
        kind,
        x: Math.round(num(n.x, 0, -20000, 20000)),
        y: Math.round(num(n.y, 0, -20000, 20000)),
        w: Math.round(num(n.w, isGroup ? 420 : (kind === 'step' ? 240 : 220), isGroup ? 260 : 150, isGroup ? 2400 : 520)),
        h: Math.round(num(n.h, isGroup ? 260 : (kind === 'step' ? 136 : 150), isGroup ? 160 : 88, isGroup ? 1800 : 360)),
        text: str(n.text, 1200).replace(/\r\n/g, '\n').replace(/\r/g, '\n'),
        done: isGroup ? false : !!n.done,
        // 完成时间只用于白板进度展示；旧存档里已勾选但没有时间的卡片按 0 处理，不补造时间。
        doneAt: !isGroup && n.done ? num(n.doneAt, 0, 0, 4e12) : 0,
      });
    }

    const edges = [];
    const edgeIds = new Set();
    const seenPairs = new Set();
    const groupIds = new Set(nodes.filter(n => n.kind === 'group').map(n => n.id));
    for (let ei = 0; ei < (Array.isArray(b.edges) ? b.edges.length : 0); ei++) {
      if (edges.length >= 200) break;
      const e = b.edges[ei];
      if (!e || typeof e !== 'object') continue;
      const from = idOk(e.from) ? e.from : '';
      const to = idOk(e.to) ? e.to : '';
      if (!from || !to || from === to || !nodeIds.has(from) || !nodeIds.has(to)) continue;
      if (groupIds.has(from) || groupIds.has(to)) continue;
      const sideOf = (v) => (['top', 'right', 'bottom', 'left'].includes(v) ? v : '');
      const fromSide = sideOf(e.fromSide);
      const toSide = sideOf(e.toSide);
      const pair = from + '>' + fromSide + '>' + to + '>' + toSide;
      if (seenPairs.has(pair)) continue;
      seenPairs.add(pair);
      let edgeId = idOk(e.id) ? e.id : 'e_' + now + '_' + bi + '_' + ei;
      while (edgeIds.has(edgeId)) edgeId += '_' + ei;
      edgeIds.add(edgeId);
      const color = /^(?:[1-6]|#[0-9a-f]{6})$/i.test(String(e.color || '')) ? String(e.color).toLowerCase() : '';
      edges.push({
        id: edgeId,
        from,
        to,
        fromSide,
        toSide,
        color,
        label: str(e.label, 30).replace(/\s+/g, ' ').trim(),
        labelDx: num(e.labelDx, 0, -4000, 4000),
        labelDy: num(e.labelDy, 0, -4000, 4000),
      });
    }

    boards.push({
      id: boardId,
      title,
      nodes,
      edges,
      createdAt: num(b.createdAt, now, 0, 4e12),
      updatedAt: num(b.updatedAt, now, 0, 4e12),
    });
  }

  return { boards };
}

function normalizeTools(raw) {
  const t = raw && typeof raw === 'object' ? raw : {};
  return {
    waits: normalizeWaits(t),
    counter: {
      value: Math.round(num(t.counter && t.counter.value, 0, 0, 999999999)),
      updatedAt: num(t.counter && t.counter.updatedAt, 0, 0, 4e12),
    },
    whiteboard: normalizeWhiteboard(t.whiteboard),
  };
}

/**
 * 把任意输入整理成合法数据。返回 { data, repaired, dropped }
 */
export function normalizeData(input) {
  const base = defaultData();
  if (!input || typeof input !== 'object') {
    return { data: base, repaired: false, dropped: 0 };
  }

  let dropped = 0;
  const settings = normalizeSettings(input.settings);

  const tasks = [];
  for (const t of Array.isArray(input.tasks) ? input.tasks : []) {
    const n = normalizeTask(t);
    if (n) tasks.push(n); else dropped++;
  }

  const taskTemplates = [];
  for (const r of Array.isArray(input.taskTemplates) ? input.taskTemplates : []) {
    const n = normalizeTemplate(r);
    if (n) taskTemplates.push(n); else dropped++;
  }

  const sessions = [];
  for (const s of Array.isArray(input.sessions) ? input.sessions : []) {
    const n = normalizeSession(s);
    if (n) sessions.push(n); else dropped++;
  }
  // 旧存档没有 tag 快照：按升级时任务的当前标签补一次，之后不再跟着任务改
  const taskById = new Map(tasks.map(t => [t.id, t]));
  for (const s of sessions) {
    const task = s.taskId ? taskById.get(s.taskId) : null;
    if (!s.taskTitle) s.taskTitle = task ? task.title : '';
    if (!s.tag) s.tag = task ? (task.tag || '其他') : '未指定';
  }
  // 只保留最近 24 个月、最多 4 万条，防止文件无限膨胀拖慢启动
  const cutoff = Date.now() - 24 * 30 * 86400000;
  const keptSessions = sessions.filter(s => s.start >= cutoff).sort((a, b) => a.start - b.start).slice(-40000);
  dropped += sessions.length - keptSessions.length;

  const deadlines = [];
  for (const d of Array.isArray(input.deadlines) ? input.deadlines : []) {
    const n = normalizeDeadline(d);
    if (n) deadlines.push(n); else dropped++;
  }

  const data = {
    version: SCHEMA_VERSION,
    createdAt: num(input.createdAt, Date.now(), 0, 4e12),
    settings,
    tasks,
    taskTemplates,
    sessions: keptSessions,
    deadlines,
    garden: normalizeGarden(input.garden),
    diary: normalizeDiary(input.diary),
    timelineNotes: normalizeTimelineNotes(input.timelineNotes),
    timelineTodos: normalizeTimelineTodos(input.timelineTodos),
    notes: normalizeNotes(input.notes),
    timerState: normalizeTimerState(input.timerState),
    tools: normalizeTools(input.tools),
  };

  return { data, repaired: dropped > 0, dropped };
}

// ---------- 工厂 ----------
export function makeTask({ title, tag = '其他', estPomodoros = 0, focusMin = 0, roundsPerLong = 0, templateId = null, templateDate = null, planDate = null }) {
  return normalizeTask({
    id: uid('t'), title, tag, estPomodoros: num(estPomodoros, 0, 0, 99),
    focusMin: num(focusMin, 0, 0, 999), roundsPerLong: num(roundsPerLong, 0, 0, 10),
    createdAt: Date.now(), templateId, templateDate, planDate,
  });
}

export function makeTemplate({ title, tag = '其他', estPomodoros = 0, repeat = 'daily', weekday = 1, enabled = true }) {
  return normalizeTemplate({
    id: uid('r'), title, tag, estPomodoros: num(estPomodoros, 0, 0, 99),
    repeat, weekday, enabled, createdAt: Date.now(), lastSpawnKey: '', skipKey: '',
  });
}

export function makeSession({ start, end, min, mode = 'pomodoro', kind = 'focus', taskId = null, taskTitle = '', tag = '', completed = true, manual = false, memo = '', pauses = [] }) {
  return normalizeSession({ id: uid('s'), start, end, min, mode, kind, taskId, taskTitle, tag, completed, manual, memo, pauses });
}

export function makeDeadline({ title, date, endDate = '', note = '', annual = false }) {
  return normalizeDeadline({ id: uid('d'), title, date, endDate, note, annual, createdAt: Date.now() });
}

// 任务清单模块：工作 / 学习 / 生活任务，勾选完成，可一键开专注。
import { el, clear, toast, onClick, trapTab } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { humanDuration, dateKey, fmtTime, WEEK_CN, lastNDays, addDays, dayDiff } from '../../core/time.js';
import { taskMinutes, taskPomoCount, todayStats } from '../../core/selectors.js';
import { makeTask, makeTemplate } from '../../core/model.js';
import { spawnDueTemplates, pruneDoneTemplateTasks, templateRuleText, isoWeekKey } from '../../core/task-templates.js';

const DEFAULT_TAGS = ['工作', '学习', '生活', '创作', '其他'];
let activeTag = '全部';
let closeTaskDialog = null;

/** 存档替换 / 恢复的瞬间 tasks 可能还不是数组，所有读取都走这里兜底 */
const tasksOf = (data) => (data && Array.isArray(data.tasks) ? data.tasks : []);

/** 写入前同样兜底：恢复备份的瞬间 tasks 可能是脏值，不能直接 unshift/find */
function writableTasks(d) {
  if (!Array.isArray(d.tasks)) d.tasks = [];
  return d.tasks;
}

/** 标签来自设置（可自定义），旧任务里已经用过的标签也要能筛到 */
function tagsOf(data) {
  const s = data && data.settings && data.settings.tags;
  return Array.isArray(s) && s.length ? s : DEFAULT_TAGS;
}

/** 任务安排日期：优先用安排的日期；旧任务没有 planDate 时按创建当天归档，避免跨日后仍跟着“今天”走 */
function planDateOf(task) {
  const key = task && /^\d{4}-\d{2}-\d{2}$/.test(String(task.planDate || '')) ? task.planDate : '';
  if (key) return key;
  const created = task && Number.isFinite(Number(task.createdAt)) ? Number(task.createdAt) : NaN;
  return created > 0 ? dateKey(created) : dateKey();
}

function dateWithWeekday(key) {
  const d = new Date(key + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return key;
  return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 · 周' + WEEK_CN[d.getDay()];
}

/** 任务行 / 添加提示用：今天、明天直接说人话，更远的日期带星期 */
function planDateText(key) {
  const diff = dayDiff(dateKey(), key);
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  if (diff === -1) return '昨天';
  return dateWithWeekday(key);
}

/** 未完成任务按安排日期分组：过期 / 今天 / 明天 / 以后的某一天 */
function planGroupKey(task) {
  const key = planDateOf(task);
  const diff = dayDiff(dateKey(), key);
  if (diff < 0) return 'overdue:' + key;
  if (diff === 1) return 'tomorrow';
  if (diff > 1) return 'date:' + key;
  return 'today';
}

function planGroupLabel(key) {
  if (key === 'today') return '今天';
  if (key === 'tomorrow') return '明天 · ' + dateWithWeekday(dateKey(addDays(Date.now(), 1)));
  if (key.startsWith('overdue:')) return '已过期 · ' + dateWithWeekday(key.slice(8));
  if (key.startsWith('date:')) return dateWithWeekday(key.slice(5));
  return '今天';
}

function planGroupRank(key, archived = false) {
  if (key === 'today') return 0;
  if (key === 'tomorrow') return 1;
  // 进行中只排未来；未完成归档把最近过期的放前面，越久越靠下。
  if (key.startsWith('overdue:')) {
    const diff = dayDiff(dateKey(), key.slice(8));
    return archived ? -diff : diff;
  }
  if (key.startsWith('date:')) return dayDiff(dateKey(), key.slice(5));
  return 0;
}

/** 过了安排日期的未完成任务：日期粒度，零点后自动进入「未完成」。 */
function isOverdueTask(task) {
  return !!task && !task.done && planDateOf(task) < dateKey();
}

/** 进行中：未完成，而且安排在今天或未来。 */
function isDoingTask(task) {
  return !!task && !task.done && !isOverdueTask(task);
}

function pruneCandidateCount(data) {
  const cutoff = Date.now() - 7 * 86400000;
  return (data && Array.isArray(data.tasks) ? data.tasks : []).filter(t => t.templateId && t.done
    && (Number(t.doneAt) || Number(t.createdAt) || 0) < cutoff).length;
}

/** 重复模板在今天这一周期已经生成的那条任务 */
function todayOccurrence(data, templateId) {
  const today = dateKey();
  return (data && Array.isArray(data.tasks) ? data.tasks : [])
    .find(t => t.templateId === templateId && t.templateDate === today) || null;
}

/** 模板今天是否到期（每天型恒为真，每周型看星期几） */
function isTemplateDueToday(t) {
  if (!t || !t.enabled) return false;
  return t.repeat !== 'weekly' || Number(t.weekday) === new Date().getDay();
}

/** 当前周期键：每天型用日期，每周型用 ISO 周键 */
function templatePeriodKey(t) {
  return t && t.repeat === 'weekly' ? isoWeekKey() : dateKey();
}

function isTemplateSkipped(t) {
  return !!t && t.skipKey === templatePeriodKey(t);
}

/** 下次生成提示：只用于模板行文案，不参与生成判断 */
function nextTemplateText(t, occ) {
  if (!t) return '';
  if (!t.enabled) return '已暂停';
  if (isTemplateSkipped(t)) {
    return t.repeat === 'weekly' ? '下周' + WEEK_CN[Number(t.weekday) || 0] : '明天';
  }
  if (occ && !occ.done) return '今天';
  if (occ && occ.done) {
    return t.repeat === 'weekly' ? '下周' + WEEK_CN[Number(t.weekday) || 0] : '明天';
  }
  if (t.repeat !== 'weekly') return '今天';
  if (isTemplateDueToday(t)) return '今天';
  const today = new Date().getDay();
  const target = Number(t.weekday) || 0;
  const days = (target - today + 7) % 7;
  return days === 1 ? '明天' : '周' + WEEK_CN[target];
}

/** 模板最近 7 天的打卡：有任务且已完成 → 绿点；有任务未完成 → 空心；没有任务 → 灰点 */
function recentTemplateDays(data, templateId, days = 7) {
  return lastNDays(days).map((key) => {
    const hits = tasksOf(data).filter(t => t.templateId === templateId && t.templateDate === key);
    const label = WEEK_CN[new Date(key + 'T00:00:00').getDay()];
    return { key, label, has: hits.length > 0, done: hits.some(t => t.done) };
  });
}

export default {
  id: 'tasks',
  title: '任务',
  icon: 'tasks',
  order: 2,
  canDisable: true,
  styles: ['./modules/tasks/view.css'],

  mount(root, ctx) {
    let filter = ctx.ui.get('taskFilter', 'doing');
    if (!['doing', 'pending', 'done', 'all'].includes(filter)) filter = 'doing';
    let query = '';
    let planRange = ctx.ui.get('taskPlanRange', 'all');
    if (!['all', 'week'].includes(planRange)) planRange = 'all';
    let doneRange = ctx.ui.get('taskDoneRange', 'all');
    if (!['all', 'today', '7', 'month', '30'].includes(doneRange)) doneRange = 'all';
    let doneMonthOpen = ctx.ui.get('taskDoneMonthOpen', {});
    if (!doneMonthOpen || typeof doneMonthOpen !== 'object' || Array.isArray(doneMonthOpen)) doneMonthOpen = {};
    let editingTemplateId = null;
    activeTag = ctx.ui.get('taskTag', '全部');

    root.append(el('div', { class: 'page tasks-page' }, [
      el('header', { class: 'page-head page-head-row' }, [
        el('div', {}, [
          el('h1', { text: '任务' }),
          el('p', { text: '把要做的事写下来，专注时只挑一件。' }),
        ]),
        el('div', { class: 'head-acts' }, [
          el('div', { class: 'seg task-plan-range', 'data-ref': 'planRange', title: '任务投入对比范围' }, [
            el('button', { dataset: { r: 'week' }, text: '本周' }),
            el('button', { dataset: { r: 'all' }, text: '全部' }),
          ]),
        ]),
      ]),
      el('div', { class: 'tasks-grid' }, [
        el('div', { class: 'tasks-main' }, [
          el('div', { class: 'card card-pad task-add' }, [
            el('div', { class: 'task-add-row' }, [
              el('input', { class: 'input add-title', placeholder: '要做什么？例如：整理方案里的图表', maxlength: '80', 'data-ref': 'title' }),
              el('select', { class: 'select add-tag', 'data-ref': 'tag' }),
              el('input', {
                class: 'input add-est',
                type: 'number',
                min: '0',
                max: '99',
                step: '1',
                placeholder: '番茄数',
                title: '预计要几个番茄（可留空）',
                'data-ref': 'est',
              }),
              el('button', { class: 'btn btn-primary add-btn', 'data-ref': 'add' }, [
                el('span', { html: icon('plus') }), el('span', { text: '添加' }),
              ]),
            ]),
            el('div', { class: 'task-plan-bar' }, [
              el('span', { class: 'task-plan-label' }, [
                el('span', { html: icon('calendar') }),
                el('span', { text: '安排到' }),
              ]),
              el('input', {
                class: 'input add-plan-date',
                type: 'date',
                min: dateKey(),
                'data-ref': 'planDate',
                title: '留空 = 今天；也可以选后面的某一天',
              }),
              el('button', { class: 'btn btn-ghost btn-xs plan-today', 'data-ref': 'planToday', text: '今天' }),
              el('button', { class: 'btn btn-ghost btn-xs plan-tomorrow', 'data-ref': 'planTomorrow' }, [
                el('span', { html: icon('calendar') }),
                el('span', { text: '为明天安排' }),
              ]),
              el('span', { class: 'task-plan-hint', 'data-ref': 'planHint' }),
            ]),
            el('div', { class: 'add-row-2' }, [
              el('div', { class: 'seg', 'data-ref': 'filter' }, [
                el('button', { dataset: { f: 'doing' }, text: '进行中' }),
                el('button', { dataset: { f: 'pending' }, text: '未完成' }),
                el('button', { dataset: { f: 'done' }, text: '已完成' }),
                el('button', { dataset: { f: 'all' }, text: '全部' }),
              ]),
              el('div', { class: 'tag-filter', 'data-ref': 'tagFilter' }),
            ]),
          ]),
          el('div', { class: 'card card-pad template-card' }, [
            el('div', { class: 'card-head template-head' }, [
              el('h3', { class: 'card-title' }, [el('span', { html: icon('reset') }), el('span', { text: '重复任务' })]),
              el('span', { class: 'card-sub', text: '按天 / 周自动出现' }),
            ]),
            el('div', { class: 'template-list', 'data-ref': 'templates' }),
            el('div', { class: 'template-form', 'data-ref': 'templateForm', hidden: true }, [
              el('input', { class: 'input template-title', placeholder: '例如：读 30 页资料', maxlength: '80', 'data-ref': 'tplTitle' }),
              el('select', { class: 'select template-tag', 'data-ref': 'tplTag' }),
              el('input', { class: 'input template-est', type: 'number', min: '0', max: '99', step: '1', placeholder: '番茄数', 'data-ref': 'tplEst' }),
              el('select', { class: 'select template-repeat', 'data-ref': 'tplRepeat' }, [
                el('option', { value: 'daily', text: '每天' }),
                el('option', { value: 'weekly', text: '每周' }),
              ]),
              el('select', { class: 'select template-weekday', 'data-ref': 'tplWeekday' },
                WEEK_CN.map((w, i) => el('option', { value: String(i), text: '周' + w }))
              ),
              el('button', { class: 'btn btn-primary btn-sm', 'data-ref': 'tplSave', text: '保存' }),
              el('button', { class: 'btn btn-ghost btn-sm', 'data-ref': 'tplCancel', text: '取消' }),
            ]),
            el('div', { class: 'template-foot' }, [
              el('button', { class: 'btn btn-ghost btn-sm template-add', 'data-ref': 'tplAdd' }, [
                el('span', { html: icon('plus') }), el('span', { text: '新建重复任务' }),
              ]),
              el('button', { class: 'btn btn-ghost btn-xs template-clean', 'data-ref': 'tplClean', hidden: true, text: '清理 7 天前已完成' }),
            ]),
          ]),
          el('div', { class: 'card task-list-card' }, [
            el('div', { class: 'card-head list-head' }, [
              el('h3', { class: 'card-title' }, [el('span', { html: icon('tasks') }), el('span', { text: '任务列表' })]),
              el('input', { class: 'input task-search', type: 'text', placeholder: '搜索任务…', maxlength: '80', 'data-ref': 'search' }),
              el('span', { class: 'card-sub', 'data-ref': 'summary', text: '' }),
            ]),
            el('div', { class: 'archive-bar', 'data-ref': 'archiveBar', hidden: true }, [
              el('span', { class: 'archive-label', text: '完成时间' }),
              el('select', { class: 'select archive-range', 'data-ref': 'doneRange' }, [
                el('option', { value: 'all', text: '全部时间' }),
                el('option', { value: 'today', text: '今天' }),
                el('option', { value: '7', text: '近 7 天' }),
                el('option', { value: 'month', text: '本月' }),
                el('option', { value: '30', text: '近 30 天' }),
              ]),
              el('button', { class: 'btn btn-ghost btn-xs archive-undo', 'data-ref': 'doneUndo', text: '批量撤销完成' }),
            ]),
            el('div', { class: 'task-list', 'data-ref': 'list' }),
          ]),
        ]),

        el('aside', { class: 'tasks-side' }, [
          el('div', { class: 'card card-pad' }, [
            el('div', { class: 'card-head' }, [
              el('h3', { class: 'card-title' }, [el('span', { html: icon('clock') }), el('span', { text: '今天' })]),
            ]),
            el('div', { class: 'task-today' }, [
              el('div', { class: 'task-kpi' }, [
                el('strong', { class: 'num', 'data-ref': 'todayMin', text: '0' }),
                el('span', { text: '专注分钟' }),
              ]),
              el('div', { class: 'task-kpi' }, [
                el('strong', { class: 'num', 'data-ref': 'todayPomo', text: '0' }),
                el('span', { text: '完成番茄' }),
              ]),
              el('div', { class: 'task-kpi' }, [
                el('strong', { class: 'num', 'data-ref': 'todayDone', text: '0' }),
                el('span', { text: '完成任务' }),
              ]),
            ]),
          ]),
          el('div', { class: 'card card-pad' }, [
            el('div', { class: 'card-head' }, [
              el('h3', { class: 'card-title' }, [el('span', { html: icon('chart') }), el('span', { text: '标签分布' })]),
              el('span', { class: 'card-sub', text: '按累计专注' }),
            ]),
            el('div', { class: 'task-tag-bars', 'data-ref': 'tagBars' }),
          ]),
          el('div', { class: 'card card-pad task-tip' }, [
            el('div', { class: 'card-head' }, [
              el('h3', { class: 'card-title' }, [el('span', { html: icon('leaf') }), el('span', { text: '拆小一点更好开工' })]),
            ]),
            el('ul', { class: 'tip-list' }, [
              el('li', { html: '一个任务<b>控制在 1–2 个番茄</b>，写报告这类大活拆成「找资料」「出初稿」「改图表」几步。' }),
              el('li', { html: '留一个<b>长期任务</b>（主线项目）常驻列表，每次开工都能挑到。' }),
              el('li', { text: '完成就打勾，阶段回顾会自动把这一段时间的完成项写进去。' }),
            ]),
          ]),
        ]),
      ]),
    ]));

    const refs = {
      title: root.querySelector('[data-ref="title"]'),
      est: root.querySelector('[data-ref="est"]'),
      tag: root.querySelector('[data-ref="tag"]'),
      add: root.querySelector('[data-ref="add"]'),
      planDate: root.querySelector('[data-ref="planDate"]'),
      planToday: root.querySelector('[data-ref="planToday"]'),
      planTomorrow: root.querySelector('[data-ref="planTomorrow"]'),
      planHint: root.querySelector('[data-ref="planHint"]'),
      filter: root.querySelector('[data-ref="filter"]'),
      tagFilter: root.querySelector('[data-ref="tagFilter"]'),
      planRange: root.querySelector('[data-ref="planRange"]'),
      list: root.querySelector('[data-ref="list"]'),
      search: root.querySelector('[data-ref="search"]'),
      summary: root.querySelector('[data-ref="summary"]'),
      archiveBar: root.querySelector('[data-ref="archiveBar"]'),
      doneRange: root.querySelector('[data-ref="doneRange"]'),
      doneUndo: root.querySelector('[data-ref="doneUndo"]'),
      todayMin: root.querySelector('[data-ref="todayMin"]'),
      todayPomo: root.querySelector('[data-ref="todayPomo"]'),
      todayDone: root.querySelector('[data-ref="todayDone"]'),
      tagBars: root.querySelector('[data-ref="tagBars"]'),
      templates: root.querySelector('[data-ref="templates"]'),
      templateForm: root.querySelector('[data-ref="templateForm"]'),
      tplTitle: root.querySelector('[data-ref="tplTitle"]'),
      tplTag: root.querySelector('[data-ref="tplTag"]'),
      tplEst: root.querySelector('[data-ref="tplEst"]'),
      tplRepeat: root.querySelector('[data-ref="tplRepeat"]'),
      tplWeekday: root.querySelector('[data-ref="tplWeekday"]'),
      tplSave: root.querySelector('[data-ref="tplSave"]'),
      tplCancel: root.querySelector('[data-ref="tplCancel"]'),
      tplAdd: root.querySelector('[data-ref="tplAdd"]'),
      tplClean: root.querySelector('[data-ref="tplClean"]'),
    };

    // ---------- 添加 ----------
    function planTargetDate() {
      const value = refs.planDate.value;
      return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : dateKey();
    }

    function syncPlanBar() {
      const today = dateKey();
      const tomorrow = dateKey(addDays(Date.now(), 1));
      if (!refs.planDate.value) refs.planDate.value = today;
      const target = planTargetDate();
      refs.planDate.min = today;
      refs.planToday.classList.toggle('is-active', target === today);
      refs.planTomorrow.classList.toggle('is-active', target === tomorrow);
      if (target < today) {
        refs.planHint.textContent = '这个日期已经过去，请重新选';
      } else if (target === today) {
        refs.planHint.textContent = '默认今天；也可以选后面的某一天';
      } else if (target === tomorrow) {
        refs.planHint.textContent = '添加后进入「明天」分组';
      } else {
        refs.planHint.textContent = '添加后进入「' + planDateText(target) + '」分组';
      }
    }

    refs.planToday.addEventListener('click', () => {
      refs.planDate.value = dateKey();
      syncPlanBar();
      refs.title.focus();
    });
    refs.planTomorrow.addEventListener('click', () => {
      refs.planDate.value = dateKey(addDays(Date.now(), 1));
      syncPlanBar();
      refs.title.focus();
    });
    ctx.listen(refs.planDate, 'input', syncPlanBar);
    ctx.listen(refs.planDate, 'change', syncPlanBar);
    syncPlanBar();

    function submitAdd() {
      const title = refs.title.value.trim();
      if (!title) { refs.title.focus(); toast('先写一句要做的事'); return; }
      const today = dateKey();
      const target = planTargetDate();
      if (target < today) {
        toast('安排日期不能早于今天');
        refs.planDate.focus();
        return;
      }
      const task = makeTask({
        title,
        tag: refs.tag.value,
        estPomodoros: Number(refs.est.value) || 0,
        planDate: target === today ? null : target,
      });
      ctx.save('task:add', (d) => { writableTasks(d).unshift(task); });
      refs.title.value = '';
      refs.est.value = '';
      refs.title.focus();
      syncPlanBar();
      toast(target === today ? '已添加到今天' : '已安排到' + planDateText(target));
    }

    refs.add.addEventListener('click', submitAdd);
    ctx.listen(refs.title, 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submitAdd(); } });

    // ---------- 编辑任务：标题 + 标签 + 番茄数量 / 规格 / 循环次数 ----------
    /** 返回 null 表示取消；返回对象表示保存 */
    function taskEditDialog(task) {
      const host = document.getElementById('dialog-host');
      if (!host) return Promise.resolve(null);
      const globals = (ctx.data.settings && ctx.data.settings.timer) || {};
      const tags = tagsOf(ctx.data).slice();
      if (task.tag && !tags.includes(task.tag)) tags.push(task.tag);

      return new Promise((resolve) => {
        let closed = false;
        let offKey = null;
        let offBackdrop = null;
        const close = (value) => {
          if (closed) return;
          closed = true;
          if (closeTaskDialog === close) closeTaskDialog = null;
          host.hidden = true;
          host.innerHTML = '';
          if (offKey) { offKey(); offKey = null; }
          if (offBackdrop) { offBackdrop(); offBackdrop = null; }
          resolve(value);
        };
        closeTaskDialog = close;
        const onKey = (e) => {
          if (trapTab(e, host)) return;
          if (e.key === 'Escape') { e.preventDefault(); close(null); }
          if (e.key === 'Enter' && !e.isComposing) {
            const tag = e.target && e.target.tagName;
            if (tag === 'TEXTAREA' || tag === 'BUTTON') return;
            e.preventDefault();
            save();
          }
        };
        const onBackdrop = (e) => { if (e.target === host) close(null); };

        const title = el('input', { class: 'input', type: 'text', maxlength: '120', placeholder: '任务标题' });
        title.value = task.title || '';
        const tag = el('select', { class: 'select' });
        for (const t of tags) tag.append(el('option', { value: t, text: t }));
        tag.value = tags.includes(task.tag) ? task.tag : (tags[0] || '其他');
        const est = el('input', { class: 'input', type: 'number', min: '0', max: '99', step: '1', placeholder: '例如 3' });
        est.value = task.estPomodoros ? String(task.estPomodoros) : '';
        const focus = el('input', {
          class: 'input', type: 'number', min: '1', max: '999', step: '1',
          placeholder: '跟随全局 ' + (globals.focusMin || 50),
        });
        focus.value = task.focusMin ? String(task.focusMin) : '';
        const rounds = el('input', {
          class: 'input', type: 'number', min: '1', max: '10', step: '1',
          placeholder: '跟随全局 ' + (globals.roundsPerLong || 4) + '（1 = 只跑一轮）',
        });
        rounds.value = task.roundsPerLong ? String(task.roundsPerLong) : '';
        const plan = el('input', { class: 'input', type: 'date', min: dateKey(), title: '留空 = 今天' });
        plan.value = task.planDate || '';
        const err = el('p', { class: 'task-edit-error', hidden: true, text: '' });

        const field = (label, control, extraClass = '') => el('label', { class: 'task-edit-field ' + extraClass }, [
          el('span', { class: 'task-edit-label', text: label }), control,
        ]);
        const form = el('div', { class: 'task-edit-form' }, [
          field('任务标题', title, 'span-2'),
          field('标签', tag),
          field('预计番茄数（0 = 不设）', est),
          field('番茄钟规格（分钟/个，留空跟随全局）', focus),
          field('循环次数（留空跟随全局）', rounds),
          field('安排日期（留空 = 今天）', plan, 'span-2'),
        ]);

        let hint = '只影响这一条任务；留空或 0 的项跟随设置里的全局节奏。循环次数填 1 = 只跑一轮，休息完就停。';
        if (task.templateId) hint += ' 这是重复任务今天的实例，修改只影响今天，后续仍按模板生成。';
        if (task.done) hint += ' 已完成任务也可以改，完成时间不变。';
        const note = el('p', { class: 'task-edit-note', text: hint });

        const saveBtn = el('button', { class: 'btn btn-primary', text: '保存' });
        const cancelBtn = el('button', { class: 'btn btn-ghost', text: '取消' });
        const save = () => {
          const name = title.value.trim();
          if (!name) {
            err.textContent = '任务标题不能为空';
            err.hidden = false;
            title.focus();
            return;
          }
          const estNum = est.value === '' ? 0 : Math.round(Number(est.value));
          const focusNum = focus.value === '' ? 0 : Math.round(Number(focus.value));
          const roundsNum = rounds.value === '' ? 0 : Math.round(Number(rounds.value));
          if (!Number.isFinite(estNum) || estNum < 0 || estNum > 99) {
            err.textContent = '预计番茄数填 0–99 的整数';
            err.hidden = false;
            est.focus();
            return;
          }
          if (!Number.isFinite(focusNum) || (focusNum !== 0 && (focusNum < 1 || focusNum > 999))) {
            err.textContent = '番茄钟规格填 1–999 分钟，或留空跟随全局';
            err.hidden = false;
            focus.focus();
            return;
          }
          if (!Number.isFinite(roundsNum) || (roundsNum !== 0 && (roundsNum < 1 || roundsNum > 10))) {
            err.textContent = '循环次数填 1–10（1 = 只跑一轮），或留空跟随全局';
            err.hidden = false;
            rounds.focus();
            return;
          }
          const planDate = plan.value;
          // 任务本来就在过去：允许原样保留旧日期（用户只想改标题/节奏），
          // 但不允许把它改到另一个更早的日期，避免误操作。
          const originalPlan = /^\d{4}-\d{2}-\d{2}$/.test(String(task.planDate || '')) ? task.planDate : '';
          if (planDate && planDate < dateKey() && planDate !== originalPlan) {
            err.textContent = '安排日期不能早于今天';
            err.hidden = false;
            plan.focus();
            return;
          }
          close({
            title: name.slice(0, 120),
            tag: tag.value || '其他',
            estPomodoros: estNum,
            focusMin: focusNum,
            roundsPerLong: roundsNum,
            planDate: planDate || null,
          });
        };
        saveBtn.addEventListener('click', save);
        cancelBtn.addEventListener('click', () => close(null));
        offBackdrop = ctx.listen(host, 'mousedown', onBackdrop);

        host.innerHTML = '';
        host.append(el('div', { class: 'dialog dialog-wide task-edit-dialog' }, [
          el('h3', { text: '编辑任务' }),
          el('p', { class: 'task-edit-sub', text: '改标题、番茄数量和节奏；只改这一条任务。' }),
          form,
          note,
          err,
          el('div', { class: 'dialog-actions' }, [cancelBtn, saveBtn]),
        ]));
        host.hidden = false;
        offKey = ctx.listen(document, 'keydown', onKey);
        setTimeout(() => { title.focus(); title.select(); }, 30);
      });
    }

    async function openTaskEdit(task) {
      const result = await taskEditDialog(task);
      if (!result) return;
      ctx.save('task:edit', (d) => {
        const t = writableTasks(d).find(x => x.id === task.id);
        if (!t) return;
        t.title = result.title;
        t.tag = result.tag;
        t.estPomodoros = result.estPomodoros;
        t.focusMin = result.focusMin;
        t.roundsPerLong = result.roundsPerLong;
        t.planDate = result.planDate;
      });
      // 如果当前正空闲地选中了这条任务，计时器立刻采用新规格；运行中的当前轮不打断
      try { ctx.timer.refreshTargets(); } catch (e) { /* 忽略 */ }
      render();
      toast('已保存任务设置');
    }

    // ---------- 筛选 ----------
    refs.filter.addEventListener('click', (e) => {
      const btn = e.target instanceof Element ? e.target.closest('button[data-f]') : null;
      if (!btn) return;
      filter = btn.dataset.f;
      ctx.ui.set({ taskFilter: filter });
    });

    refs.doneRange.addEventListener('change', () => {
      doneRange = ['all', 'today', '7', 'month', '30'].includes(refs.doneRange.value) ? refs.doneRange.value : 'all';
      ctx.ui.set({ taskDoneRange: doneRange });
    });
    refs.doneUndo.addEventListener('click', () => { batchUndoDone(); });

    refs.planRange.addEventListener('click', (e) => {
      const btn = e.target instanceof Element ? e.target.closest('button[data-r]') : null;
      if (!btn) return;
      planRange = btn.dataset.r === 'week' ? 'week' : 'all';
      ctx.ui.set({ taskPlanRange: planRange });
    });

    ctx.listen(refs.search, 'input', () => {
      query = refs.search.value.trim();
      render();
    });

    function renderTagSelect(data) {
      const tags = tagsOf(data);
      const keep = refs.tag.value;
      clear(refs.tag);
      for (const t of tags) refs.tag.append(el('option', { value: t, text: t }));
      refs.tag.value = tags.includes(keep) ? keep : tags[0];

      const keepTpl = refs.tplTag.value;
      clear(refs.tplTag);
      for (const t of tags) refs.tplTag.append(el('option', { value: t, text: t }));
      refs.tplTag.value = tags.includes(keepTpl) ? keepTpl : tags[0];
    }

    // ---------- 重复任务模板 ----------
    function renderTemplates(data) {
      const list = Array.isArray(data.taskTemplates) ? data.taskTemplates.slice() : [];
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      clear(refs.templates);

      // 只有真的存在 7 天前已完成的重复任务时才露出清理入口
      const oldDone = pruneCandidateCount(data) > 0;
      if (refs.tplClean) refs.tplClean.hidden = !oldDone;

      if (!list.length) {
        refs.templates.append(el('p', { class: 'template-empty', text: '还没有重复任务。每天固定要做的事（阅读、背单词）放这里，打开应用就自动进清单。' }));
        return;
      }

      for (const t of list) {
        const occ = todayOccurrence(data, t.id);
        const skipped = isTemplateSkipped(t);
        const dueToday = isTemplateDueToday(t);
        const canCreate = !occ && dueToday && !skipped;
        const periodWord = t.repeat === 'weekly' ? '本周' : '今天';
        let todayText;
        if (!t.enabled) todayText = '已暂停';
        else if (skipped) todayText = periodWord + '已跳过';
        else if (occ) todayText = periodWord + (occ.done ? '已完成' : '待完成');
        else if (canCreate) todayText = periodWord + '待生成';
        else todayText = periodWord + '无任务';
        const meta = el('p', { class: 'template-meta', text: templateRuleText(t) + (t.estPomodoros ? ' · 预计 ' + t.estPomodoros + ' 个番茄' : '') + ' · ' + todayText + ' · 下次 ' + nextTemplateText(t, occ) });
        const mainChildren = [
          el('p', { class: 'template-name', text: t.title }),
          meta,
        ];
        if (t.repeat !== 'weekly') {
          const recent = recentTemplateDays(data, t.id);
          mainChildren.push(el('div', { class: 'template-recent' }, [
            el('span', { class: 'template-recent-label', text: '近 7 天' }),
            ...recent.map(d => el('span', {
              class: 'template-dot' + (d.done ? ' is-done' : (d.has ? ' is-open' : '')),
              title: d.key + ' 周' + d.label + ' · ' + (d.done ? '已完成' : (d.has ? '有任务未完成' : '无任务')),
            })),
          ]));
        }
        const row = el('div', { class: 'template-row' + (t.enabled ? '' : ' is-off'), dataset: { id: t.id } }, [
          el('button', {
            class: 'check template-check' + (occ && occ.done ? ' is-on' : ''),
            title: occ ? (occ.done ? '撤销' + periodWord + '的完成' : '勾选' + periodWord + '这一次')
              : (canCreate ? '补上' + periodWord + '这一次' : periodWord + '没有可勾选的任务'),
            html: occ && occ.done ? icon('check') : '',
            disabled: !occ && !canCreate,
            onclick: () => toggleTemplateToday(t, occ),
          }),
          el('span', { class: 'tag tag-muted', text: t.tag || '其他' }),
          el('div', { class: 'template-main' }, mainChildren),
          el('button', {
            class: 'btn-icon template-edit',
            title: '编辑重复任务',
            html: icon('edit'),
            onclick: () => openTemplateForm(t),
          }),
          el('button', {
            class: 'btn btn-ghost btn-xs template-skip' + (skipped ? ' is-on' : ''),
            title: skipped ? '恢复' + periodWord + '的生成' : '这次不生成，下个周期自动恢复',
            text: skipped ? '恢复' + periodWord : '跳过' + periodWord,
            hidden: !t.enabled || (occ && occ.done) || (!dueToday && !skipped),
            onclick: () => toggleTemplateSkip(t, occ),
          }),
          el('label', { class: 'switch switch-sm', title: t.enabled ? '关闭后不再自动生成' : '开启' }, [
            el('input', {
              type: 'checkbox',
              checked: t.enabled,
              onchange: (e) => {
                const on = e.target.checked;
                ctx.save('template:toggle', (d) => {
                  const x = (d.taskTemplates || []).find(r => r.id === t.id);
                  if (x) x.enabled = on;
                });
                if (on) {
                  const n = spawnDueTemplates(ctx.store);
                  if (n) toast('已补上今天 / 本周的任务');
                }
              },
            }),
            el('span', { class: 'track' }),
            el('span', { class: 'knob' }),
          ]),
          el('button', {
            class: 'btn-icon template-del',
            title: '删除重复任务',
            html: icon('trash'),
            onclick: async () => {
              const ok = await ctx.confirm({
                title: '删除重复任务',
                body: '「' + t.title + '」不再自动出现。\n已经生成的任务和专注记录都会保留。',
                okText: '删除',
                danger: true,
              });
              if (!ok) return;
              ctx.save('template:del', (d) => {
                d.taskTemplates = (d.taskTemplates || []).filter(r => r.id !== t.id);
              });
              toast('已删除');
            },
          }),
        ]);
        refs.templates.append(row);
      }
    }

    /** 重复任务行上的勾选：只切换“今天这一次”，不删除模板 */
    function toggleTemplateToday(tpl, occ) {
      let created = false;
      let nowDone = false;
      let nowTitle = tpl.title;
      let skipped = false;

      // 判断和修改放进同一个事务：快速连点 / 两次点击读到同一份旧 occ 时，
      // 也不会重复补生成，第二次会正确切回未完成。
      ctx.save('template:today-toggle', (d) => {
        const tasks = writableTasks(d);
        const tplRow = (Array.isArray(d.taskTemplates) ? d.taskTemplates : []).find(r => r.id === tpl.id) || null;
        if (tplRow) nowTitle = tplRow.title || nowTitle;
        const today = dateKey();

        let task = occ ? tasks.find(x => x.id === occ.id) : null;
        if (!task) task = tasks.find(x => x.templateId === tpl.id && x.templateDate === today) || null;

        if (!task) {
          // 今天这一条没生成（被删过 / 上次生成中断）：点一下空框就补回来
          if (isTemplateSkipped(tplRow)) { skipped = true; return; }
          if (!isTemplateDueToday(tplRow)) { skipped = true; return; }
          task = makeTask({
            title: tplRow.title,
            tag: tplRow.tag,
            estPomodoros: tplRow.estPomodoros,
            templateId: tplRow.id,
            templateDate: today,
            planDate: today,
          });
          tasks.unshift(task);
          tplRow.lastSpawnKey = tplRow.repeat === 'weekly' ? isoWeekKey() : today;
          created = true;
          return;
        }

        task.done = !task.done;
        task.doneAt = task.done ? Date.now() : null;
        nowDone = task.done;
        nowTitle = task.title || nowTitle;
      });

      if (skipped) return;
      if (created) {
        toast('已补上「' + nowTitle + '」今天这一次，勾一下就算完成');
        return;
      }
      toast(nowDone
        ? '「' + nowTitle + '」' + (tpl.repeat === 'weekly' ? '本周' : '今天') + '已完成' + (tpl.repeat === 'weekly' ? '' : '，明天会自动再来')
        : '已撤销完成，可以继续专注');
    }

    /** 跳过 / 恢复当前周期：跳过后不生成任务，下一周期自动恢复 */
    function toggleTemplateSkip(tpl, occ) {
      const periodWord = tpl.repeat === 'weekly' ? '本周' : '今天';
      const wasSkipped = isTemplateSkipped(tpl);
      let removed = false;
      let key = '';

      ctx.save('template:skip', (d) => {
        const x = (d.taskTemplates || []).find(r => r.id === tpl.id);
        if (!x) return;
        key = templatePeriodKey(x);
        if (x.skipKey === key) {
          x.skipKey = '';
          x.lastSpawnKey = '';
          return;
        }
        x.skipKey = key;
        x.lastSpawnKey = '';
        // 已经生成但还没完成的这一条一起收走；完成记录和专注记录不受影响。
        // 如果正在专注这条任务就保留它，避免计时器指向一条已经被删掉的任务。
        const tasks = writableTasks(d);
        const todayTask = occ ? tasks.find(t => t.id === occ.id)
          : tasks.find(t => t.templateId === x.id && t.templateDate === dateKey());
        const activeTaskId = d.timerState && d.timerState.taskId;
        if (todayTask && !todayTask.done && activeTaskId !== todayTask.id) {
          d.tasks = tasks.filter(t => t.id !== todayTask.id);
          removed = true;
        }
      });

      if (wasSkipped) {
        const spawned = spawnDueTemplates(ctx.store);
        toast('已恢复' + periodWord + '的生成' + (spawned ? '，任务已补回' : ''));
        return;
      }
      toast('已跳过' + periodWord + (removed ? '，这一条任务已移除' : '') + '；下个周期自动恢复');
    }

    function openTemplateForm(tpl = null) {
      editingTemplateId = tpl ? tpl.id : null;
      refs.templateForm.hidden = false;
      refs.tplAdd.hidden = true;
      renderTagSelect(ctx.data);
      refs.tplTitle.value = tpl ? tpl.title : '';
      refs.tplEst.value = tpl && tpl.estPomodoros ? String(tpl.estPomodoros) : '';
      refs.tplRepeat.value = tpl && tpl.repeat === 'weekly' ? 'weekly' : 'daily';
      refs.tplWeekday.value = String(tpl ? tpl.weekday : (new Date().getDay() === 0 ? 1 : new Date().getDay()));
      if (tpl && tagsOf(ctx.data).includes(tpl.tag)) refs.tplTag.value = tpl.tag;
      refs.tplSave.textContent = tpl ? '保存修改' : '保存';
      syncWeekday();
      refs.tplTitle.focus();
    }

    function closeTemplateForm() {
      editingTemplateId = null;
      refs.templateForm.hidden = true;
      refs.tplAdd.hidden = false;
      refs.tplSave.textContent = '保存';
    }

    function syncWeekday() {
      refs.tplWeekday.hidden = refs.tplRepeat.value !== 'weekly';
    }

    function submitTemplate() {
      const title = refs.tplTitle.value.trim();
      if (!title) { refs.tplTitle.focus(); toast('先写一句要重复做的事'); return; }
      const repeat = refs.tplRepeat.value === 'weekly' ? 'weekly' : 'daily';
      const fields = {
        title,
        tag: refs.tplTag.value,
        estPomodoros: Number(refs.tplEst.value) || 0,
        repeat,
        weekday: repeat === 'weekly' ? (Number(refs.tplWeekday.value) || 0) : 0,
      };

      if (editingTemplateId) {
        const id = editingTemplateId;
        ctx.save('template:edit', (d) => {
          const x = (d.taskTemplates || []).find(t => t.id === id);
          if (!x) return;
          Object.assign(x, fields);
          // 规则可能变了，允许下一次检查重新判断；当天已有任务时 spawn 会兜底跳过
          x.lastSpawnKey = '';
          // 今天已经生成的那条同步改名，避免模板改了任务还叫旧名字
          const todayTask = (d.tasks || []).find(t => t.templateId === id && t.templateDate === dateKey());
          if (todayTask) {
            todayTask.title = fields.title;
            todayTask.tag = fields.tag;
            todayTask.estPomodoros = fields.estPomodoros;
          }
        });
        const spawned = spawnDueTemplates(ctx.store);
        closeTemplateForm();
        toast(spawned ? '已保存，规则已更新' : '已保存修改');
        return;
      }

      const tpl = makeTemplate(Object.assign({ enabled: true }, fields));
      ctx.save('template:add', (d) => {
        if (!Array.isArray(d.taskTemplates)) d.taskTemplates = [];
        d.taskTemplates.unshift(tpl);
      });
      const spawned = spawnDueTemplates(ctx.store);
      closeTemplateForm();
      toast(spawned ? '已添加，任务已放进今天的清单' : '已添加，到了设定那天会自动出现');
    }

    refs.tplAdd.addEventListener('click', () => openTemplateForm(null));
    refs.tplCancel.addEventListener('click', closeTemplateForm);
    refs.tplRepeat.addEventListener('change', syncWeekday);
    refs.tplSave.addEventListener('click', submitTemplate);
    refs.tplClean.addEventListener('click', async () => {
      const n = pruneCandidateCount(ctx.data);
      if (!n) { toast('没有 7 天前完成的重复任务'); render(); return; }
      const ok = await ctx.confirm({
        title: '清理已完成的重复任务',
        body: '会从任务列表移除 ' + n + ' 条 7 天前已完成、由重复模板生成的任务。\n专注记录、统计和小森林都不会受影响。',
        okText: '清理',
        danger: true,
      });
      if (!ok) return;
      const removed = pruneDoneTemplateTasks(ctx.store, 7);
      toast(removed ? '已清理 ' + removed + ' 条旧任务' : '没有需要清理的任务');
    });
    ctx.listen(refs.tplTitle, 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submitTemplate(); } });

    function renderTagFilter() {
      const data = ctx.data;
      const tags = tagsOf(data).slice();
      // 已经贴在旧任务上、但已被移出标签列表的，也留一个筛选项
      for (const t of tasksOf(data)) {
        const tag = t.tag || '其他';
        if (!tags.includes(tag)) tags.push(tag);
      }
      if (activeTag !== '全部' && !tags.includes(activeTag)) activeTag = '全部';

      clear(refs.tagFilter);
      for (const t of ['全部'].concat(tags)) {
        const chip = el('button', { class: 'chip chip-sm' + (activeTag === t ? ' is-active' : ''), text: t, dataset: { tag: t } });
        chip.addEventListener('click', () => { activeTag = t; ctx.ui.set({ taskTag: t }); });
        refs.tagFilter.append(chip);
      }
    }

    // ---------- 渲染列表 ----------
    function doneRangeStart() {
      if (doneRange === 'all') return 0;
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      if (doneRange === 'today') return d.getTime();
      if (doneRange === 'month') {
        d.setDate(1);
        return d.getTime();
      }
      const days = doneRange === '7' ? 7 : 30;
      return d.getTime() - (days - 1) * 86400000;
    }

    function visibleTasks(data) {
      let tasks = tasksOf(data).slice();
      if (filter === 'doing') tasks = tasks.filter(isDoingTask);
      if (filter === 'pending') tasks = tasks.filter(isOverdueTask);
      if (filter === 'done') tasks = tasks.filter(t => t.done);
      if (filter === 'done' && doneRange !== 'all') {
        const start = doneRangeStart();
        tasks = tasks.filter(t => Number(t.doneAt) >= start);
      }
      if (activeTag !== '全部') tasks = tasks.filter(t => t.tag === activeTag);
      const q = query.toLowerCase();
      if (q) {
        tasks = tasks.filter(t => (t.title || '').toLowerCase().includes(q)
          || (t.tag || '').toLowerCase().includes(q));
      }
      // 未完成尊重手动顺序；已完成按完成时间倒序归档，同一天内也按时间倒序
      const order = new Map(tasksOf(data).map((t, i) => [t.id, i]));
      tasks.sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1;
        if (a.done && b.done) {
          const at = Number(a.doneAt) || 0;
          const bt = Number(b.doneAt) || 0;
          if (at !== bt) return bt - at;
        }
        return (order.get(a.id) || 0) - (order.get(b.id) || 0);
      });
      return tasks;
    }

    /** 任务投入对比口径：本周从周一 0 点起算，全部则从最早记录起算 */
    function currentPlanWindow() {
      if (planRange !== 'week') return { from: 0, to: Infinity, label: '累计' };
      const monday = new Date();
      monday.setHours(0, 0, 0, 0);
      const back = (monday.getDay() + 6) % 7;
      monday.setDate(monday.getDate() - back);
      return { from: monday.getTime(), to: Date.now(), label: '本周' };
    }

    /** 已完成归档：按本地完成日期分组，未知时间放最后 */
    function doneGroupKey(task) {
      return task.doneAt ? dateKey(task.doneAt) : 'unknown';
    }

    function doneGroupLabel(key) {
      if (key === 'unknown') return '更早完成';
      const today = dateKey();
      const yesterday = dateKey(Date.now() - 86400000);
      if (key === today) return '今天完成';
      if (key === yesterday) return '昨天完成';
      const d = new Date(key + 'T00:00:00');
      const md = String(d.getMonth() + 1) + ' 月 ' + String(d.getDate()) + ' 日';
      return Number.isNaN(d.getTime()) ? key + ' 完成' : md + ' · 周' + WEEK_CN[d.getDay()];
    }

    function doneGroupHead(key, count) {
      return el('div', { class: 'task-group-head' }, [
        el('span', { class: 'task-group-label', text: doneGroupLabel(key) }),
        el('span', { class: 'task-group-count', text: count + ' 个' }),
      ]);
    }

    /** 已完成按月归档：当前月默认展开，旧月份默认折叠。 */
    function doneMonthKey(task) {
      const key = doneGroupKey(task);
      return key === 'unknown' ? 'unknown' : key.slice(0, 7);
    }

    function doneMonthLabel(key) {
      if (key === 'unknown') return '更早完成 · 未记录时间';
      const parts = key.split('-');
      return parts[0] + ' 年 ' + Number(parts[1]) + ' 月';
    }

    function doneMonthIsOpen(key) {
      if (query || doneRange !== 'all') return true;
      if (Object.prototype.hasOwnProperty.call(doneMonthOpen, key)) return !!doneMonthOpen[key];
      return key === dateKey().slice(0, 7);
    }

    function doneMonthHead(key, count, open) {
      const forceOpen = !!query || doneRange !== 'all';
      return el('button', {
        class: 'task-month-head' + (open ? ' is-open' : ''),
        dataset: { act: 'month', month: key },
        disabled: forceOpen,
        'aria-expanded': open ? 'true' : 'false',
        title: query ? '搜索时自动展开全部月份' : (forceOpen ? '按完成时间筛选时自动展开' : (open ? '收起这个月' : '展开这个月')),
      }, [
        el('span', { class: 'task-month-caret', 'aria-hidden': 'true' }),
        el('span', { class: 'task-month-label', text: doneMonthLabel(key) }),
        el('span', { class: 'task-month-count', text: count + ' 个' }),
        el('span', { class: 'task-month-toggle', text: forceOpen ? '自动展开' : (open ? '收起' : '展开') }),
      ]);
    }

    function doneMonthSection(key, monthTasks, data, planWindow) {
      const open = doneMonthIsOpen(key);
      const body = el('div', { class: 'task-month-body', hidden: !open });
      if (open) {
        const days = new Map();
        for (const t of monthTasks) {
          const day = doneGroupKey(t);
          if (!days.has(day)) days.set(day, []);
          days.get(day).push(t);
        }
        for (const [day, dayTasks] of days) {
          body.append(doneGroupHead(day, dayTasks.length));
          for (const t of dayTasks) body.append(taskRow(t, data, planWindow));
        }
      }
      return el('div', { class: 'task-month', dataset: { month: key } }, [
        doneMonthHead(key, monthTasks.length, open),
        body,
      ]);
    }

    function planGroupHead(key, count) {
      return el('div', { class: 'task-group-head task-plan-head', dataset: { planGroup: key } }, [
        el('span', { class: 'task-group-label', text: planGroupLabel(key) }),
        el('span', { class: 'task-group-count', text: count + ' 个' }),
      ]);
    }

    /** 批量撤销：只处理当前时间范围 / 标签 / 搜索下可见的已完成任务 */
    async function batchUndoDone() {
      const targets = visibleTasks(ctx.data).filter(t => t.done);
      if (!targets.length) { toast('当前范围没有已完成任务'); return; }
      const ok = await ctx.confirm({
        title: '撤销 ' + targets.length + ' 条完成记录？',
        body: '这些任务会回到任务列表，完成时间清空。\n原定日期已过的会进入「未完成」，今天和未来的回到「进行中」。\n专注记录、统计和小森林不会受影响。',
        okText: '撤销完成',
        danger: true,
      });
      if (!ok) return;
      const ids = new Set(targets.map(t => t.id));
      ctx.save('task:undo-batch', (d) => {
        for (const t of writableTasks(d)) {
          if (ids.has(t.id)) { t.done = false; t.doneAt = null; }
        }
      });
      toast('已撤销 ' + targets.length + ' 条完成记录');
    }

    function appendPlanGroups(target, groupTasks, archived, planWindow) {
      if (!groupTasks.length) return;
      const groups = new Map();
      for (const t of groupTasks) {
        const key = planGroupKey(t);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(t);
      }
      const entries = [...groups.entries()]
        .sort((a, b) => planGroupRank(a[0], archived) - planGroupRank(b[0], archived));
      for (const [key, items] of entries) {
        target.append(planGroupHead(key, items.length));
        for (const t of items) target.append(taskRow(t, ctx.data, planWindow));
      }
    }

    /** 已完成：先按完成月份折叠，再在展开的月份里按完成日期分组。 */
    function appendDoneArchive(target, doneTasks, planWindow) {
      if (!doneTasks.length) return;
      const months = new Map();
      for (const t of doneTasks) {
        const key = doneMonthKey(t);
        if (!months.has(key)) months.set(key, []);
        months.get(key).push(t);
      }
      for (const [key, items] of months) {
        target.append(doneMonthSection(key, items, ctx.data, planWindow));
      }
    }

    function render() {
      const data = ctx.data;
      renderTagSelect(data);
      renderTagFilter();
      renderTemplates(data);
      syncPlanBar();

      for (const b of refs.filter.children) b.classList.toggle('is-active', b.dataset.f === filter);
      for (const b of refs.planRange.children) b.classList.toggle('is-active', b.dataset.r === planRange);
      const planWindow = currentPlanWindow();

      const tasks = visibleTasks(data);
      const allTasks = tasksOf(data);
      const doneToday = allTasks.filter(t => t.done && t.doneAt && dateKey(t.doneAt) === dateKey()).length;
      const doingCount = allTasks.filter(isDoingTask).length;
      const pendingCount = allTasks.filter(isOverdueTask).length;
      const doneCount = allTasks.filter(t => t.done).length;
      const tomorrowKey = dateKey(addDays(Date.now(), 1));
      const tomorrowCount = allTasks.filter(t => isDoingTask(t) && planDateOf(t) === tomorrowKey).length;
      const archived = tasks.filter(t => t.done);

      if (refs.archiveBar) refs.archiveBar.hidden = filter !== 'done';
      if (refs.doneRange) refs.doneRange.value = doneRange;
      if (refs.doneUndo) {
        refs.doneUndo.disabled = !archived.length;
        refs.doneUndo.textContent = archived.length ? '批量撤销完成（' + archived.length + '）' : '批量撤销完成';
      }

      clear(refs.list);

      if (!tasks.length) {
        const hasQuery = !!query;
        const tagScoped = activeTag !== '全部';
        const timeScoped = filter === 'done' && doneRange !== 'all';
        let emptyTitle;
        let emptyDesc;
        if (hasQuery) {
          emptyTitle = '没有匹配的任务';
          emptyDesc = '换个关键词，或清空搜索框看看全部任务';
        } else if (tagScoped) {
          if (filter === 'done') {
            emptyTitle = '这个标签下还没有完成的任务';
            emptyDesc = '完成一个就会出现在这里' + (timeScoped ? '，或放宽完成时间范围' : '');
          } else if (filter === 'pending') {
            emptyTitle = '这个标签下没有未完成的任务';
            emptyDesc = '过了安排日期还没做完的任务会归档到这里';
          } else if (filter === 'doing') {
            emptyTitle = '这个标签下没有进行中的任务';
            emptyDesc = '过期的任务在「未完成」里，完成的任务在「已完成」里';
          } else {
            emptyTitle = '这个标签下还没有任务';
            emptyDesc = '在上面添加一条，或切到「全部」看看其它任务';
          }
        } else if (timeScoped) {
          emptyTitle = '这个时间范围没有完成的任务';
          emptyDesc = '切换到「全部时间」看看更早的完成记录';
        } else if (filter === 'pending') {
          emptyTitle = '未完成列表是空的';
          emptyDesc = '安排日期过了还没做完的任务会自动归档到这里；今天和未来的任务留在「进行中」';
        } else if (filter === 'doing') {
          emptyTitle = pendingCount ? '进行中没有任务' : (doneToday ? '今天的任务都完成了' : '还没有任务');
          emptyDesc = pendingCount
            ? '有 ' + pendingCount + ' 个过期任务已归档到「未完成」，可以切过去补做或删除'
            : (doneToday
              ? '今天已完成 ' + doneToday + ' 个；重复任务可在上方撤销勾选，切到「已完成」也能撤销'
              : '在上面输入框写一件要做的小事，回车即可添加；想提前安排就点「为明天安排」或选日期');
        } else if (filter === 'done') {
          emptyTitle = '还没有完成的任务';
          emptyDesc = '完成一个就会出现在这里，并按月份自动归档';
        } else {
          emptyTitle = '还没有任务';
          emptyDesc = '在上面输入框写一件要做的小事，回车即可添加';
        }
        refs.list.append(el('div', { class: 'empty' }, [
          el('span', { html: icon('tasks') }),
          el('strong', { text: emptyTitle }),
          el('span', { text: emptyDesc }),
        ]));
      } else {
        appendPlanGroups(refs.list, tasks.filter(isDoingTask), false, planWindow);
        appendPlanGroups(refs.list, tasks.filter(isOverdueTask), true, planWindow);
        appendDoneArchive(refs.list, tasks.filter(t => t.done), planWindow);
      }

      refs.summary.textContent = filter === 'done'
        ? '已完成 ' + doneCount + ' 个 · 按完成月份归档'
          + (query ? ' · 匹配 ' + tasks.length : '')
        : filter === 'pending'
          ? '未完成 ' + pendingCount + ' 个 · 按原定日期归档'
            + (query ? ' · 匹配 ' + tasks.length : '')
          : filter === 'all'
            ? '共 ' + allTasks.length + ' 个 · 进行中 ' + doingCount
              + ' · 未完成 ' + pendingCount + ' · 已完成 ' + doneCount
              + (query ? ' · 匹配 ' + tasks.length : '')
            : '进行中 ' + doingCount + ' 个 · 明天 ' + tomorrowCount + ' 个'
              + ' · 未完成 ' + pendingCount + ' 个 · 今日完成 ' + doneToday + ' 个'
              + (query ? ' · 匹配 ' + tasks.length : '');

      renderSide(data, doneToday);
    }

    /** 右栏：今天的三个数字 + 标签分布，避免页面下半截空着 */
    function renderSide(data, doneToday) {
      const st = todayStats(data);
      refs.todayMin.textContent = String(st.minutes);
      refs.todayPomo.textContent = String(st.count);
      refs.todayDone.textContent = String(doneToday);

      const map = new Map();
      for (const t of tasksOf(data)) {
        const tag = t.tag || '其他';
        map.set(tag, (map.get(tag) || 0) + taskMinutes(data, t.id, t.title));
      }
      const rows = [...map.entries()].filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
      clear(refs.tagBars);
      if (!rows.length) {
        refs.tagBars.append(el('p', { class: 'task-tag-empty', text: '还没有专注记录，先挑一个任务开工' }));
        return;
      }
      const max = Math.max(...rows.map(r => r[1]));
      for (const [tag, min] of rows.slice(0, 5)) {
        refs.tagBars.append(el('div', { class: 'task-tag-row' }, [
          el('div', { class: 'task-tag-head' }, [
            el('span', { class: 'tag', text: tag }),
            el('span', { class: 'task-tag-val num', text: humanDuration(min) }),
          ]),
          el('div', { class: 'task-tag-track' }, [
            el('div', { class: 'task-tag-fill', style: 'width:' + Math.max(6, Math.round((min / max) * 100)) + '%' }),
          ]),
        ]));
      }
    }

    /** 任务实际投入 / 预计投入：预计分钟按任务级规格优先，其次全局 */
    function taskFocusSpec(task, data) {
      const own = Number(task && task.focusMin);
      if (own >= 1 && own <= 999) return Math.round(own);
      const global = Number(data && data.settings && data.settings.timer && data.settings.timer.focusMin);
      return global >= 1 && global <= 999 ? Math.round(global) : 50;
    }

    function taskPlan(task, data, spent, rangeLabel) {
      const est = Number(task && task.estPomodoros) || 0;
      if (!est) return null;
      const spec = taskFocusSpec(task, data);
      const estMin = est * spec;
      const pct = Math.round((spent / estMin) * 100);
      const over = spent > estMin;
      const prefix = rangeLabel === '本周' ? '本周实际 ' : '实际 ';
      return {
        est,
        spec,
        estMin,
        over,
        pct,
        text: spent
          ? prefix + humanDuration(spent) + ' / 预计 ' + humanDuration(estMin) + ' · ' + (over ? '超出 ' + (pct - 100) + '%' : pct + '%')
          : '预计 ' + humanDuration(estMin) + ' · ' + est + ' × ' + spec + ' 分',
      };
    }

    function taskRow(task, data, planWindow) {
      const spent = taskMinutes(data, task.id, task.title, planWindow.from, planWindow.to);
      const pomos = taskPomoCount(data, task.id, task.title, planWindow.from, planWindow.to);
      const est = task.estPomodoros || 0;
      const reached = est > 0 && pomos >= est;
      const plan = taskPlan(task, data, spent, planWindow.label);
      const hasPlanDate = /^\d{4}-\d{2}-\d{2}$/.test(String(task.planDate || ''));
      const planBadge = hasPlanDate && task.planDate !== dateKey()
        ? (task.planDate < dateKey() ? '原定 ' : '安排 · ') + planDateText(task.planDate)
        : null;
      const progress = est > 0
        ? '目标 ' + pomos + '/' + est + ' 个番茄'
        : (pomos ? '已 ' + pomos + ' 个番茄' : '');
      const row = el('div', { class: 'task-row' + (task.done ? ' is-done' : ''), dataset: { id: task.id } }, [
        el('button', {
          class: 'check' + (task.done ? ' is-on' : ''),
          title: task.done ? '标记为未完成' : '标记完成',
          html: task.done ? icon('check') : '',
          dataset: { act: 'toggle' },
        }),
        el('div', { class: 'task-main' }, [
          el('p', { class: 'task-title', text: task.title }),
          el('div', { class: 'task-meta' }, [
            el('span', { class: 'tag tag-muted', text: task.tag || '其他' }),
            planBadge ? el('span', {
              class: 'meta-time task-plan-date' + (task.planDate < dateKey() ? ' is-overdue' : ''),
              text: planBadge,
            }) : null,
            task.templateId ? el('span', { class: 'meta-time template-badge', text: '重复' }) : null,
            task.done && task.doneAt ? el('span', { class: 'meta-time task-done-at', text: '完成于 ' + fmtTime(task.doneAt) }) : null,
            spent ? el('span', { class: 'meta-time', text: planWindow.label + ' ' + humanDuration(spent) }) : null,
            progress ? el('span', {
              class: 'meta-time meta-progress' + (reached ? ' is-reached' : ''),
              text: progress + (reached ? ' · 已达成' : ''),
              title: est > 0 ? '目标 ' + est + ' 个番茄，已完成 ' + pomos + ' 个' : '已完成的番茄数',
            }) : (est ? el('span', { class: 'meta-time', text: '预计 ' + est + ' 个番茄' }) : null),
            (task.focusMin || task.roundsPerLong)
              ? el('span', {
                class: 'meta-time task-rhythm',
                text: [
                  task.focusMin ? (task.focusMin + ' 分/个') : '',
                  task.roundsPerLong ? (task.roundsPerLong === 1 ? '只跑一轮' : ('每 ' + task.roundsPerLong + ' 轮长休')) : '',
                ].filter(Boolean).join(' · '),
                title: '这条任务单独覆盖了番茄钟节奏',
              })
              : null,
          ]),
          plan ? el('div', {
            class: 'task-plan' + (plan.over ? ' is-over' : ''),
            title: '预计按 ' + plan.est + ' 个番茄 × ' + plan.spec + ' 分钟计算，共 ' + humanDuration(plan.estMin),
          }, [
            el('div', { class: 'task-plan-track' }, [
              el('div', { class: 'task-plan-fill', style: 'width:' + (plan.estMin ? Math.min(100, Math.max(spent ? 4 : 0, plan.pct)) : 0) + '%' }),
            ]),
            el('span', { class: 'task-plan-val', text: plan.text }),
          ]) : null,
        ]),
        el('div', { class: 'task-acts' }, [
          task.done ? null : el('button', {
            class: 'btn btn-primary task-round-btn',
            dataset: { act: 'focus' },
            title: '开始番茄专注（' + taskFocusSpec(task, data) + ' 分钟一轮）',
            'aria-label': '开始番茄专注',
            html: icon('play'),
          }),
          task.done ? null : el('button', {
            class: 'btn task-round-btn is-countup',
            dataset: { act: 'focusCountup' },
            title: '开始正计时：不限时长，结束时按实际分钟记录',
            'aria-label': '开始正计时',
            html: icon('timer'),
          }),
          task.done ? null : el('button', { class: 'btn-icon task-move', dataset: { act: 'up' }, title: '上移一位', text: '↑' }),
          task.done ? null : el('button', { class: 'btn-icon task-move', dataset: { act: 'down' }, title: '下移一位', text: '↓' }),
          el('button', { class: 'btn-icon', dataset: { act: 'edit' }, title: '编辑任务设置', html: icon('edit') }),
          el('button', { class: 'btn-icon', dataset: { act: 'del' }, title: '删除', html: icon('trash') }),
        ]),
      ]);
      return row;
    }

    // ---------- 列表操作 ----------
    onClick(refs.list, '[data-act]', async (e, btn) => {
      const act = btn.dataset.act;

      // 已完成月份折叠：搜索时强制展开，避免结果被旧月份藏住
      if (act === 'month') {
        if (query) return;
        const key = btn.dataset.month;
        if (!key) return;
        doneMonthOpen[key] = !doneMonthIsOpen(key);
        ctx.ui.set({ taskDoneMonthOpen: doneMonthOpen });
        return;
      }

      const row = btn.closest('.task-row');
      if (!row) return;
      const id = row.dataset.id;
      const data = ctx.data;
      const task = tasksOf(data).find(t => t.id === id);
      if (!task) return;

      if (act === 'toggle') {
        let nowDone = !!task.done;
        ctx.save('task:toggle', (d) => {
          const t = writableTasks(d).find(x => x.id === id);
          if (!t) return;
          t.done = !t.done;
          t.doneAt = t.done ? Date.now() : null;
          nowDone = t.done;
        });
        const goesPending = !nowDone && planDateOf(task) < dateKey();
        if (task.templateId) {
          toast(nowDone
            ? '「' + task.title + '」今天已完成，可在重复任务里撤销'
            : '已撤销完成，「' + task.title + '」回到' + (goesPending ? '「未完成」' : '进行中'),
          2600);
        } else if (!nowDone) {
          toast('已撤销完成，「' + task.title + '」回到' + (goesPending ? '「未完成」' : '进行中'), 2200);
        }
        return;
      }

      if (act === 'focus' || act === 'focusCountup') {
        const wantCountup = act === 'focusCountup';
        const snap = ctx.timer.snapshot();
        const busy = snap.kind === 'focus' && snap.status !== 'idle';
        // 番茄轮还在跑时切正计时会打乱轮次与奖励口径，明确拒绝而不是静默沿用番茄模式
        if (wantCountup && busy && snap.mode !== 'countup') {
          toast('这一轮番茄还没结束，先结束或放弃后再开正计时', 2600);
          return;
        }
        ctx.registry.activate('pomodoro');
        const r = ctx.timer.startFocus({ taskId: id, mode: wantCountup ? 'countup' : 'pomodoro' });
        if (r && r.reused) {
          toast(r.splitMinutes
            ? '已切换到「' + task.title + '」，前面 ' + r.splitMinutes + ' 分钟已记账，计时继续'
            : (r.resumed ? '已继续「' + task.title + '」的暂停计时' : '「' + task.title + '」正在专注中，没有重置计时'));
        } else {
          toast((wantCountup ? '开始正计时：' : '开始专注：') + task.title);
        }
        return;
      }

      if (act === 'up' || act === 'down') {
        const visible = visibleTasks(data);
        const at = visible.findIndex(t => t.id === id);
        const target = visible[at + (act === 'up' ? -1 : 1)];
        if (!target) return;
        ctx.save('task:move', (d) => {
          const tasks = writableTasks(d);
          const from = tasks.findIndex(t => t.id === id);
          const to = tasks.findIndex(t => t.id === target.id);
          if (from < 0 || to < 0) return;
          const arr = tasks.slice();
          const [item] = arr.splice(from, 1);
          arr.splice(to, 0, item);
          d.tasks = arr;
        });
        return;
      }

      if (act === 'edit') {
        await openTaskEdit(task);
        return;
      }

      if (act === 'del') {
        const ok = await ctx.confirm({
          title: '删除任务',
          body: '「' + task.title + '」将被删除。\n已经记录的专注时长会保留在统计里。',
          okText: '删除',
          danger: true,
        });
        if (!ok) return;
        ctx.save('task:del', (d) => { d.tasks = writableTasks(d).filter(x => x.id !== id); });
        toast('已删除');
      }
    });

    ctx.on('data', render);
    render();
  },

  // 页面被关闭或切走时，若编辑弹窗仍开着，一并收起，避免遮罩和键盘监听留在全局。
  unmount() {
    if (closeTaskDialog) {
      const close = closeTaskDialog;
      closeTaskDialog = null;
      close(null);
      return;
    }
    const host = document.getElementById('dialog-host');
    if (host && host.querySelector('.task-edit-dialog')) {
      host.hidden = true;
      host.innerHTML = '';
    }
  },
};

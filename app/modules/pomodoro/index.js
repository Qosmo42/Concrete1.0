// 番茄钟模块（内核必备）：计时展示与操作入口，所有时间计算都交给 core/timer.js。
import { el, clear, svg, toast, onClick } from '../../core/dom.js';
import { fmtCountdownClock, fmtCountupClock, fmtTime, dateKey, humanDuration } from '../../core/time.js';
import { todayStats, streakDays, taskMinutes, taskPomoCount } from '../../core/selectors.js';
import { markBestStreak } from '../../core/challenge-core.js';
import { icon } from '../../core/icons.js';
import { defaultData, makeSession } from '../../core/model.js';
import { corpusPick } from '../../data/corpus.js';
import { initTools, buildTools } from './extras.js';

const RING_R = 104;
const RING_C = 2 * Math.PI * RING_R;

const PRESETS = [25, 45, 50, 60, 90];
const MIN_MINUTES = 1;
const MAX_MINUTES = 999;

/** 存档替换 / 恢复的瞬间 tasks 可能还不是数组，所有读取都走这里兜底 */
const tasksOf = (data) => (data && Array.isArray(data.tasks) ? data.tasks : []);

export default {
  id: 'pomodoro',
  title: '专注',
  icon: 'timer',
  order: 1,
  canDisable: false,
  styles: ['./modules/pomodoro/view.css'],

  init(ctx) {
    // 等待闹钟需要跨页面、跨最小化继续走，所以逻辑常驻在模块 init 里，而不是 mount 里。
    initTools(ctx);
  },

  mount(root, ctx) {
    const timer = ctx.timer;
    let goalAnnounced = '';
    const estimateSeen = Object.create(null);

    // 启动时先把已经达到预计数的任务标记为“已提示过”，避免每次打开都弹一遍
    for (const t of (Array.isArray(ctx.data.tasks) ? ctx.data.tasks : [])) {
      if (t.done || !t.estPomodoros) continue;
      const n = taskPomoCount(ctx.data, t.id, t.title);
      if (n >= t.estPomodoros) estimateSeen[t.id] = n;
    }

    root.append(el('div', { class: 'page pomo-page' }, [
      el('header', { class: 'page-head' }, [
        el('h1', { text: '专注' }),
        el('p', { text: '一次只做一件事。计时期间，把手机放到看不见的地方。' }),
      ]),
      el('div', { class: 'pomo-grid' }, [
        buildStage(),
        buildSide(),
      ]),
      buildTools(ctx),
    ]));

    const refs = {
      phase: root.querySelector('[data-ref="phase"]'),
      clock: root.querySelector('[data-ref="clock"]'),
      sub: root.querySelector('[data-ref="sub"]'),
      ring: root.querySelector('[data-ref="ring"]'),
      ringWrap: root.querySelector('[data-ref="ringWrap"]'),
      primary: root.querySelector('[data-ref="primary"]'),
      reset: root.querySelector('[data-ref="reset"]'),
      skip: root.querySelector('[data-ref="skip"]'),
      seg: root.querySelector('[data-ref="seg"]'),
      presets: root.querySelector('[data-ref="presets"]'),
      customMin: root.querySelector('[data-ref="customMin"]'),
      applyMin: root.querySelector('[data-ref="applyMin"]'),
      todayMin: root.querySelector('[data-ref="todayMin"]'),
      todayCount: root.querySelector('[data-ref="todayCount"]'),
      streak: root.querySelector('[data-ref="streak"]'),
      taskSelect: root.querySelector('[data-ref="taskSelect"]'),
      taskPicker: root.querySelector('[data-ref="taskPicker"]'),
      taskPickerBtn: root.querySelector('[data-ref="taskPickerBtn"]'),
      taskPickerLabel: root.querySelector('[data-ref="taskPickerLabel"]'),
      taskPickerMenu: root.querySelector('[data-ref="taskPickerMenu"]'),
      taskHint: root.querySelector('[data-ref="taskHint"]'),
      doneList: root.querySelector('[data-ref="doneList"]'),
      stageName: root.querySelector('[data-ref="stageName"]'),
      rhythm: root.querySelector('[data-ref="rhythm"]'),
      rhythmBody: root.querySelector('[data-ref="rhythmBody"]'),
      rhythmToggle: root.querySelector('[data-ref="rhythmToggle"]'),
      rhythmSummary: root.querySelector('[data-ref="rhythmSummary"]'),
      log: root.querySelector('[data-ref="log"]'),
      logSum: root.querySelector('[data-ref="logSum"]'),
      manualAdd: root.querySelector('[data-ref="manualAdd"]'),
      logEditor: root.querySelector('[data-ref="logEditor"]'),
      logDate: root.querySelector('[data-ref="logDate"]'),
      logTime: root.querySelector('[data-ref="logTime"]'),
      logMin: root.querySelector('[data-ref="logMin"]'),
      logTask: root.querySelector('[data-ref="logTaskName"]'),
      logDone: root.querySelector('[data-ref="logDone"]'),
      logDelete: root.querySelector('[data-ref="logDelete"]'),
      logCancel: root.querySelector('[data-ref="logCancel"]'),
      logSave: root.querySelector('[data-ref="logSave"]'),
    };

    let editingSessionId = null;

    let lastClock = '';
    let lastPhase = '';
    // tick 每 250ms 只读今日统计；数据没变就直接复用，避免反复扫 sessions
    let todayCache = null;
    function todayCached() {
      const day = dateKey();
      if (todayCache && todayCache.day === day && todayCache.data === ctx.data) return todayCache.stats;
      todayCache = { day, data: ctx.data, stats: todayStats(ctx.data) };
      return todayCache.stats;
    }

    // ---------- 渲染 ----------
    // tick 每 250ms 只更新时钟 / 进度环等即时状态；任务下拉与今日记录由 renderAll 重建。
    function renderLive() {
      // 窗口最小化 / 切到后台时不做 250ms 的 DOM 刷新；计时仍由 timer 内核推进
      if (document.hidden) return;
      const s = timer.snapshot();
      const isBreak = s.kind === 'break' || s.kind === 'long';
      const phaseText = s.status === 'paused'
        ? '已暂停'
        : s.status === 'running'
          ? (isBreak ? (s.kind === 'long' ? '长休息中' : '休息中') : (s.mode === 'countup' ? '正计时中' : '专注中'))
          : (isBreak ? '准备休息' : '准备专注');

      const ms = s.mode === 'countup' ? s.elapsedMs : s.remainMs;
      const clock = s.mode === 'countup' ? fmtCountupClock(ms) : fmtCountdownClock(Math.max(0, ms));

      if (clock !== lastClock) { refs.clock.textContent = clock; lastClock = clock; }
      if (phaseText !== lastPhase) { refs.phase.textContent = phaseText; lastPhase = phaseText; }

      // 副标题：番茄轮次 / 正计时分钟
      const st = todayCached();
      if (s.mode === 'countup') {
        refs.sub.textContent = '今日已专注 ' + humanDuration(st.minutes);
      } else if (s.status === 'idle') {
        refs.sub.textContent = isBreak ? '起身走两步，看看远处' : '准备好就开始';
      } else {
        refs.sub.textContent = isBreak
          ? (s.stopAfterBreak ? '这一轮结束就停 · 起身走两步' : '起身走两步，看看远处')
          : '第 ' + s.round + ' 轮 · 今日 ' + st.count + ' 个';
      }

      // 进度环
      const ratio = isBreak ? 1 - s.ratio : s.ratio;
      refs.ring.setAttribute('stroke-dasharray', String(RING_C));
      refs.ring.setAttribute('stroke-dashoffset', String(RING_C * (1 - Math.min(1, Math.max(0, s.ratio)))));
      refs.ringWrap.classList.toggle('is-break', isBreak);
      refs.ringWrap.classList.toggle('is-running', s.status === 'running');
      refs.ringWrap.classList.toggle('is-idle', s.status === 'idle');

      // 主按钮
      const primaryText = s.status === 'running' ? '暂停' : s.status === 'paused' ? '继续' : (isBreak ? '开始休息' : (s.singleRound && s.round > 1 ? '再来一轮' : '开始专注'));
      if (refs.primary.textContent !== primaryText) {
        clear(refs.primary);
        refs.primary.append(el('span', { html: icon(s.status === 'running' ? 'pause' : 'play') }), el('span', { text: primaryText }));
      }

      // 休息时两个动作：跳过休息直接开始下一轮；中止计时则结束整轮、后续全部跳过且不落记录
      const stopText = isBreak ? '中止计时' : (s.mode === 'countup' ? '结束并记录' : '放弃本轮');
      if (refs.reset.textContent !== stopText) refs.reset.textContent = stopText;
      refs.reset.hidden = s.status === 'idle';
      refs.skip.hidden = !(isBreak && s.status !== 'idle');
      // 单轮模式的休息里按下去等于结束本轮，按钮名字要说清楚，别让人以为还能接下一轮
      const skipText = s.stopAfterBreak ? '结束本轮' : '跳过本轮休息';
      if (refs.skip.textContent !== skipText) refs.skip.textContent = skipText;

      // 模式切换 & 预设可用态
      for (const b of refs.seg.children) {
        b.classList.toggle('is-active', b.dataset.mode === s.mode);
        b.disabled = s.status !== 'idle';
      }
      const isPomodoroIdle = s.mode === 'pomodoro' && s.kind === 'focus' && s.status === 'idle';
      refs.presets.hidden = s.mode === 'countup';
      for (const b of refs.presets.children) {
        b.classList.toggle('is-active', Number(b.dataset.min) * 60000 === s.targetMs && s.mode === 'pomodoro');
        b.disabled = s.status !== 'idle';
      }
      // 空闲时把当前时长写进自定义框，运行中留空（别让人误以为能改）
      if (document.activeElement !== refs.customMin) {
        refs.customMin.value = (s.status === 'idle' && s.mode === 'pomodoro')
          ? String(Math.round(s.targetMs / 60000))
          : '';
      }
      const canCustom = s.kind === 'focus' && s.mode === 'pomodoro' && s.status === 'idle';
      refs.customMin.disabled = !canCustom;
      refs.applyMin.disabled = !canCustom;

      renderRhythm();

      // 今日概览
      const goal = Math.max(1, Math.min(12, Math.round(Number(ctx.data.settings.timer.dailyGoal) || 4)));
      refs.todayMin.textContent = String(st.minutes);
      refs.todayCount.textContent = st.count + ' / ' + goal;
      refs.streak.textContent = String(streakDays(ctx.data));

      if (!goalAnnounced) {
        // 打开应用时已经达标就不补弹，只有本次真正跨过目标才提示
        if (st.count >= goal) goalAnnounced = dateKey();
      } else if (st.count >= goal && goalAnnounced !== dateKey()) {
        goalAnnounced = dateKey();
        toast('今日目标达成：' + st.count + ' 个番茄。' + corpusPick('focus.goal', dateKey()), 2600);
      }
    }

    function renderAll() {
      renderLive();
      renderTasks(timer.snapshot());
      renderLog(ctx.data);
    }

    // 旧调用点保持 render()：只有 tick 走轻量渲染
    function render() { renderAll(); }

    /** 今天的时间线：把页面下半部分的空白换成"看得见的进展" */
    function renderLog(data) {
      const list = [];
      for (const s of data.sessions) {
        if (s.kind !== 'focus') continue;
        if (dateKey(s.start) === dateKey()) list.push(s);
      }
      list.sort((a, b) => b.start - a.start);

      clear(refs.log);
      const st = todayStats(data);
      refs.logSum.textContent = list.length
        ? list.length + ' 段 · ' + humanDuration(st.minutes) + ' · ' + st.count + ' 个完成'
        : '';

      if (!list.length) {
        refs.log.append(el('p', { class: 'today-log-empty', text: corpusPick('focus.empty', dateKey()) }));
        return;
      }

      const taskById = new Map(tasksOf(data).map(t => [t.id, t]));
      for (const s of list.slice(0, 6)) {
        const task = s.taskId ? taskById.get(s.taskId) : null;
        const title = s.taskTitle || (task && task.title) || '未指定任务';
        // 正计时是用户自己按停的一段完整记录，标「正计时」，不说成中途
        const isCountup = s.mode === 'countup';
        const flag = s.manual ? '补记' : (isCountup ? '正计时' : (s.completed ? '完成' : '中途'));
        refs.log.append(el('div', {
          class: 'today-log-row' + (s.completed || isCountup ? '' : ' is-partial')
            + (isCountup ? ' is-countup' : '') + (s.manual ? ' is-manual' : ''),
          title: title,
          dataset: { id: s.id },
        }, [
          el('span', { class: 'today-log-time num', text: fmtTime(s.start) }),
          el('span', { class: 'today-log-name', text: title }),
          el('span', { class: 'today-log-min num', text: s.min + ' 分' }),
          el('span', { class: 'today-log-flag', text: flag }),
          el('button', { class: 'btn-icon today-log-edit', title: '修正这条记录', html: icon('edit'), dataset: { act: 'log-edit', id: s.id } }),
        ]));
      }
      if (list.length > 6) {
        refs.log.append(el('p', { class: 'today-log-more', text: '还有 ' + (list.length - 6) + ' 段，去「统计」看全天分布' }));
      }
    }

    function renderTasks(s) {
      const data = ctx.data;
      const allOpen = tasksOf(data).filter(t => !t.done);
      const list = allOpen;
      const currentId = s.taskId || '';
      const optionCount = allOpen.length;

      clear(refs.taskSelect);
      refs.taskSelect.append(el('option', { value: '', text: optionCount ? '不指定任务' : '暂无未完成任务' }));
      for (const t of list) {
        refs.taskSelect.append(el('option', { value: t.id, text: t.title + (t.templateId ? ' · 重复' : '') }));
      }
      refs.taskSelect.value = currentId;
      if (currentId && !list.some(t => t.id === currentId)) {
        // 当前任务已完成/被删：显示提示但保留计时归属
        const fallback = document.createElement('option');
        fallback.value = currentId;
        fallback.textContent = '（已结束的任务）';
        fallback.disabled = true;
        refs.taskSelect.append(fallback);
        refs.taskSelect.value = currentId;
      }
      syncTaskPicker();

      const cur = list.find(t => t.id === currentId);
      const doneToday = tasksOf(data)
        .filter(t => t.done && t.doneAt && dateKey(t.doneAt) === dateKey())
        .sort((a, b) => (Number(b.doneAt) || 0) - (Number(a.doneAt) || 0));
      if (s.kind === 'focus') {
        refs.stageName.textContent = cur ? cur.title : '未指定任务';
        const spent = cur ? taskMinutes(data, cur.id, cur.title) : 0;
        refs.taskHint.textContent = cur
          ? (spent ? '本次会记到这个任务上 · 已累计 ' + humanDuration(spent) : '本次专注会记到这个任务上')
          : (optionCount ? '不指定也能专注，只是统计里没有任务归属'
            : (doneToday.length ? '暂无未完成任务；今天完成的可以在下面撤销' : '不指定也能专注，只是统计里没有任务归属'));
      } else {
        refs.stageName.textContent = s.kind === 'long' ? '长休息' : '休息';
        refs.taskHint.textContent = corpusPick('focus.break', dateKey() + s.kind);
      }

      // 今天已完成的任务：在专注页就能撤销，不用再跳回任务页
      clear(refs.doneList);
      refs.doneList.hidden = !(s.kind === 'focus' && doneToday.length);
      if (!refs.doneList.hidden) {
        refs.doneList.append(el('p', { class: 'pomo-done-label', text: '今天已完成 · ' + doneToday.length + ' 个' }));
        for (const t of doneToday.slice(0, 4)) {
          refs.doneList.append(el('div', { class: 'pomo-done-row' }, [
            el('span', { class: 'pomo-done-check', html: icon('check') }),
            el('span', { class: 'pomo-done-name', text: t.title, title: t.title }),
            el('button', {
              class: 'btn btn-ghost btn-xs pomo-done-undo',
              text: '撤销',
              onclick: () => reopenTask(t),
            }),
          ]));
        }
        if (doneToday.length > 4) {
          refs.doneList.append(el('p', { class: 'pomo-done-more', text: '还有 ' + (doneToday.length - 4) + ' 个，去任务页「已完成」里撤销' }));
        }
      }
    }

    function setTaskPickerOpen(open, focusItem = false) {
      if (!refs.taskPickerMenu || !refs.taskPickerBtn) return;
      refs.taskPickerMenu.hidden = !open;
      refs.taskPickerBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (!open) return;
      requestAnimationFrame(() => {
        const active = refs.taskPickerMenu.querySelector('.task-picker-item.is-active:not(:disabled)');
        if (active) active.scrollIntoView({ block: 'nearest' });
        if (focusItem) {
          const first = active || refs.taskPickerMenu.querySelector('.task-picker-item:not(:disabled)');
          if (first) first.focus();
        }
      });
    }

    // 原生 select 只留数据和 change 事件；界面用应用自己的下拉卡片。
    function syncTaskPicker() {
      if (!refs.taskPickerMenu || !refs.taskPickerLabel) return;
      const opts = Array.from(refs.taskSelect.options);
      const selected = opts[refs.taskSelect.selectedIndex] || opts[0];
      const selectedText = selected ? selected.textContent : '不指定任务';
      refs.taskPickerLabel.textContent = selectedText;
      refs.taskPickerBtn.title = selectedText;

      clear(refs.taskPickerMenu);
      refs.taskPickerMenu.append(el('p', {
        class: 'task-picker-head',
        text: opts.length > 1 ? '选择本轮要记到的任务' : '还没有可选的进行中任务',
      }));
      for (const opt of opts) {
        const text = opt.textContent || '';
        const repeat = text.endsWith(' · 重复');
        const name = repeat ? text.replace(/ · 重复$/, '') : text;
        const current = opt.value === refs.taskSelect.value;
        const item = el('button', {
          class: 'task-picker-item'
            + (current ? ' is-active' : '')
            + (opt.disabled ? ' is-ended' : ''),
          type: 'button',
          role: 'option',
          'aria-selected': current ? 'true' : 'false',
          disabled: opt.disabled,
          dataset: { value: opt.value },
        }, [
          el('span', { class: 'task-picker-item-name', text: name }),
          repeat ? el('span', { class: 'task-picker-tag', text: '重复' }) : null,
          current ? el('span', { class: 'task-picker-check', html: icon('check') }) : null,
        ]);
        item.addEventListener('click', () => {
          if (opt.disabled) return;
          refs.taskSelect.value = opt.value;
          refs.taskSelect.dispatchEvent(new Event('change', { bubbles: true }));
          setTaskPickerOpen(false);
          refs.taskPickerBtn.focus();
        });
        refs.taskPickerMenu.append(item);
      }
    }

    function reopenTask(task) {
      if (!task || !task.done) return;
      ctx.save('task:reopen', (d) => {
        const x = (Array.isArray(d.tasks) ? d.tasks : []).find(v => v.id === task.id);
        if (!x) return;
        x.done = false;
        x.doneAt = null;
      });
      toast('已撤销「' + task.title + '」，回到进行中');
      render();
    }

    // ---------- 手动补记 / 修正记录 ----------
    // 补记的任务名改成手写输入：下拉里的「（已完成）」任务对补记没有意义，
    // 而且同名的每日副本会堆成很长一串。手写名字若正好和某个未完成任务同名，
    // 仍然沿用那个任务的 id 与标签，任务页的累计口径不变。
    function prefillLogTask(session) {
      const task = session && session.taskId ? tasksOf(ctx.data).find(t => t.id === session.taskId) : null;
      refs.logTask.value = session ? (session.taskTitle || (task && task.title) || '') : '';
    }

    function resolveLogTask(rawName) {
      const name = String(rawName || '').replace(/\s+/g, ' ').trim().slice(0, 40);
      if (!name) return { taskId: null, taskTitle: '', tag: '未指定' };
      // 只认未完成的同名任务：已完成的旧任务不该再被补记继续累加。
      const match = tasksOf(ctx.data).find(t => !t.done && String(t.title || '').replace(/\s+/g, ' ').trim() === name);
      return {
        taskId: match ? match.id : null,
        taskTitle: name,
        tag: match ? (match.tag || '其他') : '未指定',
      };
    }

    function openLogEditor(session) {
      editingSessionId = session ? session.id : null;
      const fallbackMin = Math.max(1, Math.round(timer.snapshot().targetMs / 60000) || ctx.data.settings.timer.focusMin);
      const baseAt = session ? session.start : Date.now() - fallbackMin * 60000;
      refs.logDate.max = dateKey();
      refs.logDate.value = dateKey(baseAt);
      refs.logTime.value = fmtTime(baseAt);
      refs.logMin.value = String(session ? session.min : fallbackMin);
      refs.logDone.checked = session ? !!session.completed : true;
      prefillLogTask(session);
      refs.logDelete.hidden = !session;
      refs.logEditor.hidden = false;
      refs.logMin.focus();
    }

    function closeLogEditor() {
      editingSessionId = null;
      refs.logEditor.hidden = true;
    }

    function timeToTimestamp(dateValue, timeValue) {
      const now = new Date();
      const today = dateKey();
      const dayText = /^\d{4}-\d{2}-\d{2}$/.test(String(dateValue || '')) && String(dateValue) <= today
        ? String(dateValue)
        : today;
      const [y, mo, da] = dayText.split('-').map(Number);
      const m = /^(\d{1,2}):(\d{2})$/.exec(String(timeValue || ''));
      const h = m ? Math.min(23, Number(m[1])) : now.getHours();
      const min = m ? Math.min(59, Number(m[2])) : now.getMinutes();
      const d = new Date(y, mo - 1, da, h, min, 0, 0);
      // 只补今天或更早：填到今天晚些时候就按现在算，避免把记录写到未来
      if (dayText === today && d.getTime() > now.getTime()) return now.getTime();
      return d.getTime();
    }

    function saveLogEditor() {
      const min = Math.round(Number(refs.logMin.value));
      if (!Number.isFinite(min) || min < 1 || min > 600) {
        toast('补记时长填 1–600 分钟');
        refs.logMin.focus();
        return;
      }
      const start = timeToTimestamp(refs.logDate.value, refs.logTime.value);
      const end = start + min * 60000;
      const { taskId, taskTitle, tag: taskTag } = resolveLogTask(refs.logTask.value);
      const completed = !!refs.logDone.checked;

      if (editingSessionId) {
        const ok = ctx.save('session:edit', (d) => {
          const s = (d.sessions || []).find(x => x.id === editingSessionId);
          if (!s) return;
          s.start = start;
          s.end = end;
          s.min = min;
          s.taskId = taskId;
          s.taskTitle = taskTitle;
          s.tag = taskTag;
          s.completed = completed;
          markBestStreak(d);
        });
        if (!ok) { toast('这条记录没保存成功，请再点一次保存', 2400); return; }
        toast('已修正记录');
      } else {
        const session = makeSession({
          start, end, min,
          mode: 'pomodoro',
          kind: 'focus',
          taskId,
          taskTitle,
          tag: taskTag,
          completed,
          manual: true,
        });
        const ok = ctx.save('session:manual', (d) => {
          d.sessions.push(session);
          markBestStreak(d);
        });
        if (!ok) { toast('补记没写进去，请再点一次保存', 2400); return; }
        toast(dateKey(start) === dateKey()
          ? '已补记 ' + min + ' 分钟'
          : '已补记 ' + dateKey(start) + ' · ' + min + ' 分钟，记录已写进统计');
      }
      closeLogEditor();
      render();
    }

    async function deleteLogSession() {
      if (!editingSessionId) return;
      const s = ctx.data.sessions.find(x => x.id === editingSessionId);
      if (!s) { closeLogEditor(); return; }
      const ok = await ctx.confirm({
        title: '删除这条记录',
        body: '删除后统计和任务累计会同步减少；小森林不会倒退。',
        okText: '删除',
        danger: true,
      });
      if (!ok) return;
      const removed = ctx.save('session:del', (d) => { d.sessions = (d.sessions || []).filter(x => x.id !== editingSessionId); });
      if (!removed) { toast('记录没删除成功，请再试一次', 2400); return; }
      closeLogEditor();
      render();
      toast('已删除');
    }


    let rhythmSig = '';

    function renderRhythm() {
      const st = ctx.data.settings.timer;
      const sig = JSON.stringify(st);
      if (sig === rhythmSig) return;
      rhythmSig = sig;

      refs.rhythmSummary.textContent = '专注 ' + st.focusMin + ' · 短休 ' + st.breakMin + ' · 长休 ' + st.longBreakMin
        + (st.roundsPerLong === 1 ? ' · 不循环（一枪即停）' : (' · 每 ' + st.roundsPerLong + ' 轮长休'));

      clear(refs.rhythmBody);
      refs.rhythmBody.append(el('div', { class: 'rhythm-grid' }, [
        numField('专注时长', st.focusMin, 1, 999, '分钟', (v) => setTimerSetting('focusMin', v)),
        numField('短休息', st.breakMin, 1, 120, '分钟', (v) => setTimerSetting('breakMin', v)),
        numField('长休息', st.longBreakMin, 1, 180, '分钟', (v) => setTimerSetting('longBreakMin', v)),
        numField('循环次数（每几轮长休）', st.roundsPerLong, 1, 10, '轮', (v) => setTimerSetting('roundsPerLong', v)),
        numField('每日目标', st.dailyGoal ?? 4, 1, 12, '个', (v) => setTimerSetting('dailyGoal', v)),
      ]));

      refs.rhythmBody.append(el('p', {
        class: 'hint-line',
        text: st.roundsPerLong === 1
          ? '循环次数 1 = 只跑一轮：专注结束、休息完就停下，不会自动接下一轮。'
          : '循环次数 2–10 = 每几轮一次长休息；填 1 表示只跑一轮、休息完就停。',
      }));

      refs.rhythmBody.append(toggleRow('结束后自动开始休息', st.autoStartBreak, (on) => setTimerSetting('autoStartBreak', on), '专注完成不用手动点'));
      refs.rhythmBody.append(toggleRow('休息完自动开始下一轮', st.autoStartFocus, (on) => setTimerSetting('autoStartFocus', on), '连续作战用，记得喝水'));
      refs.rhythmBody.append(toggleRow('完成提示音', st.sound, (on) => setTimerSetting('sound', on), '系统合成音，不依赖音频文件'));
      refs.rhythmBody.append(toggleRow('系统通知', st.notify, (on) => setTimerSetting('notify', on), '最小化到托盘也能收到提醒'));

      refs.rhythmBody.append(el('div', { class: 'rhythm-actions' }, [
        el('span', { class: 'hint-line', text: '正在计时的那一轮保持原时长' }),
        el('button', {
          class: 'btn btn-ghost btn-sm',
          text: '恢复默认',
          onclick: () => {
            ctx.save('settings:timer', (d) => { d.settings.timer = Object.assign({}, defaultData().settings.timer); });
            ctx.bus.emit('settings:changed');
            timer.refreshTargets();
            render();
          },
        }),
      ]));
    }

    function setTimerSetting(key, value) {
      ctx.save('settings:timer', (d) => { d.settings.timer[key] = value; });
      ctx.bus.emit('settings:changed');
    }

    function numField(label, value, min, max, unit, onCommit) {
      const input = el('input', {
        class: 'input num-input',
        type: 'number',
        min: String(min),
        max: String(max),
        step: '1',
        value: String(value),
      });
      input.addEventListener('change', () => {
        let v = Math.round(Number(input.value));
        if (!Number.isFinite(v)) v = value;
        v = Math.min(max, Math.max(min, v));
        input.value = String(v);
        onCommit(v);
      });
      return el('div', { class: 'field' }, [
        el('label', { text: label + '（' + unit + '）' }),
        input,
      ]);
    }

    function toggleRow(label, checked, onChange, desc) {
      return el('div', { class: 'rhythm-row' }, [
        el('div', { class: 'rhythm-text' }, [
          el('p', { class: 'rhythm-label', text: label }),
          desc ? el('p', { class: 'rhythm-desc', text: desc }) : null,
        ]),
        el('label', { class: 'switch' }, [
          el('input', { type: 'checkbox', checked, onchange: (e) => onChange(e.target.checked) }),
          el('span', { class: 'track' }),
          el('span', { class: 'knob' }),
        ]),
      ]);
    }

    // ---------- 交互 ----------
    function bind() {
      refs.manualAdd.addEventListener('click', () => openLogEditor(null));
      refs.logCancel.addEventListener('click', closeLogEditor);
      refs.logSave.addEventListener('click', saveLogEditor);
      refs.logDelete.addEventListener('click', deleteLogSession);
      onClick(refs.log, '[data-act="log-edit"]', (e, btn) => {
        const s = ctx.data.sessions.find(x => x.id === btn.dataset.id);
        if (s) openLogEditor(s);
      });

      refs.primary.addEventListener('click', () => {
        const s = timer.snapshot();
        if (s.status === 'idle') {
          if (s.kind === 'focus') timer.startFocus({ minutes: s.mode === 'countup' ? 0 : Math.round(s.targetMs / 60000), mode: s.mode, taskId: s.taskId });
          else timer.startBreak();
        } else {
          timer.toggle();
        }
        render();
      });

      refs.reset.addEventListener('click', async () => {
        const s = timer.snapshot();
        const mins = Math.floor(s.elapsedMs / 60000);
        const isBreak = s.kind === 'break' || s.kind === 'long';
        const ok = await ctx.confirm(isBreak ? {
          title: '中止这次计时？',
          body: '本轮番茄到此结束，后面的休息和下一轮番茄都会跳过；这次不会留下任何时间记录。',
          okText: '中止计时',
          danger: true,
        } : {
          title: s.mode === 'countup' ? '结束这次正计时？' : '结束这一轮？',
          body: mins >= 1
            ? (s.mode === 'countup'
              ? '已正计时 ' + mins + ' 分钟，会按实际时长记一条「正计时」记录（不满 1 分钟才不算），不占番茄个数。'
              : '已专注 ' + mins + ' 分钟，会按实际时长记入统计（不满 1 分钟才不算），只是不算完成一个番茄。')
            : '还没到 1 分钟，结束不会留下记录。',
          okText: mins >= 1 ? '结束并记录' : '结束',
          danger: true,
        });
        if (!ok) return;
        if (isBreak) timer.terminate();
        else timer.abandon();
        render();
      });

      refs.applyMin.addEventListener('click', applyCustom);
      ctx.listen(refs.customMin, 'keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); applyCustom(); }
      });

      function applyCustom() {
        const raw = Math.round(Number(refs.customMin.value));
        if (!Number.isFinite(raw) || raw < MIN_MINUTES) {
          refs.customMin.value = '';
          ctx.toast('自定义时长填 1–999 之间的分钟数');
          return;
        }
        const m = Math.min(MAX_MINUTES, raw);
        if (!timer.setFocusMinutes(m)) return;
        render();
      }

      refs.skip.addEventListener('click', () => {
        timer.skipBreak();
        render();
      });

      refs.rhythmToggle.addEventListener('click', () => {
        const open = refs.rhythm.classList.toggle('is-open');
        refs.rhythmBody.hidden = !open;
        refs.rhythmToggle.textContent = open ? '收起' : '调整';
      });

      for (const b of refs.seg.children) {
        b.addEventListener('click', () => {
          if (!timer.setMode(b.dataset.mode)) return;
          render();
        });
      }

      for (const b of refs.presets.children) {
        b.addEventListener('click', () => {
          const min = Number(b.dataset.min);
          if (!timer.setFocusMinutes(min)) return;
          render();
        });
      }

      refs.taskSelect.addEventListener('change', () => {
        const r = timer.setTask(refs.taskSelect.value || null);
        if (r && r.splitMinutes) toast('前面 ' + humanDuration(r.splitMinutes) + ' 已按切换点记到原任务');
        render();
      });

      // 自定义任务下拉：按钮开合、键盘上下选择、点外部收起
      refs.taskPickerBtn.addEventListener('click', () => {
        setTaskPickerOpen(refs.taskPickerMenu.hidden);
      });
      ctx.listen(refs.taskPickerBtn, 'keydown', (e) => {
        if (e.key === 'Escape' && !refs.taskPickerMenu.hidden) {
          e.preventDefault();
          setTaskPickerOpen(false);
          return;
        }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        setTaskPickerOpen(true, true);
      });
      ctx.listen(refs.taskPickerMenu, 'keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          setTaskPickerOpen(false);
          refs.taskPickerBtn.focus();
          return;
        }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        const items = Array.from(refs.taskPickerMenu.querySelectorAll('.task-picker-item:not(:disabled)'));
        if (!items.length) return;
        e.preventDefault();
        const idx = items.indexOf(document.activeElement);
        const next = e.key === 'ArrowDown'
          ? (idx < 0 ? 0 : (idx + 1) % items.length)
          : (idx < 0 ? items.length - 1 : (idx - 1 + items.length) % items.length);
        items[next].focus();
      });
      ctx.listen(document, 'pointerdown', (e) => {
        if (refs.taskPickerMenu.hidden) return;
        if (!refs.taskPicker.contains(e.target)) setTaskPickerOpen(false);
      }, true);

      // 空格开始/暂停（避免在输入框内触发）
      ctx.listen(document, 'keydown', (e) => {
        if (e.key !== ' ' && e.code !== 'Space') return;
        const t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.tagName === 'BUTTON' || t.isContentEditable)) return;
        e.preventDefault();
        refs.primary.click();
      });
    }

    ctx.on('timer:tick', renderLive);
    ctx.on('timer:state', render);
    // 从后台回来时补一次即时状态，避免时钟停在最小化前
    ctx.listen(document, 'visibilitychange', () => { if (!document.hidden) renderLive(); });
    ctx.on('data', () => { todayCache = null; render(); checkTaskEstimates(ctx.data); });
    ctx.on('settings:changed', () => { timer.refreshTargets(); render(); });

    function checkTaskEstimates(data) {
      if (!data || !Array.isArray(data.tasks)) return;
      for (const t of data.tasks) {
        if (t.done || !t.estPomodoros) continue;
        const n = taskPomoCount(data, t.id, t.title);
        if (n < t.estPomodoros) continue;
        if ((estimateSeen[t.id] || 0) >= t.estPomodoros) continue;
        estimateSeen[t.id] = n;
        toast('「' + t.title + '」已达到预计 ' + t.estPomodoros + ' 个番茄，可以回任务页收尾了', 3200);
      }
    }

    bind();
    render();
  },
};

function buildStage() {
  return el('section', { class: 'card pomo-stage' }, [
    el('div', { class: 'pomo-top' }, [
      el('div', { class: 'seg', dataset: { ref: 'seg' } }, [
        el('button', { dataset: { mode: 'pomodoro' }, text: '番茄钟' }),
        el('button', { dataset: { mode: 'countup' }, text: '正计时' }),
      ]),
      el('span', { class: 'pomo-tagline', text: '专注 50 分钟，胜过乱忙两小时' }),
    ]),

    el('div', { class: 'ring-wrap', dataset: { ref: 'ringWrap' } }, [
      svg(
        '<defs>' +
        '<linearGradient id="ringFocus" x1="0" y1="0" x2="1" y2="1">' +
        '<stop offset="0%" stop-color="#7cc78f"/><stop offset="100%" stop-color="#3f8f5b"/>' +
        '</linearGradient>' +
        '<linearGradient id="ringBreak" x1="0" y1="0" x2="1" y2="1">' +
        '<stop offset="0%" stop-color="#f0c06a"/><stop offset="100%" stop-color="#dd9a30"/>' +
        '</linearGradient>' +
        '</defs>' +
        '<circle class="ring-disc" cx="118" cy="118" r="92"/>' +
        '<circle class="ring-track" cx="118" cy="118" r="104" fill="none" stroke-width="11"/>' +
        '<circle class="ring-progress" data-ref="ring" cx="118" cy="118" r="104" fill="none" stroke-width="11" stroke-linecap="round" transform="rotate(-90 118 118)"/>',
        { class: 'ring-svg', viewBox: '0 0 236 236', 'aria-hidden': 'true' }
      ),
      el('div', { class: 'ring-center' }, [
        el('span', { class: 'ring-phase', dataset: { ref: 'phase' }, text: '准备专注' }),
        el('strong', { class: 'ring-clock num', dataset: { ref: 'clock' }, text: '50:00' }),
        el('span', { class: 'ring-sub', dataset: { ref: 'sub' }, text: '准备好就开始' }),
      ]),
    ]),

    el('div', { class: 'pomo-actions' }, [
      el('button', { class: 'btn btn-primary btn-lg', dataset: { ref: 'primary' } }, [
        el('span', { html: icon('play') }),
        el('span', { text: '开始专注' }),
      ]),
      el('button', { class: 'btn btn-ghost btn-lg', dataset: { ref: 'reset' }, hidden: true, text: '放弃本轮' }),
      el('button', { class: 'btn btn-ghost', dataset: { ref: 'skip' }, hidden: true, text: '跳过本轮休息' }),
    ]),

    el('div', { class: 'pomo-presets-row' }, [
      el('div', { class: 'pomo-presets', dataset: { ref: 'presets' } },
        PRESETS.map(m => el('button', { class: 'chip', dataset: { min: String(m) }, text: m + ' 分钟' }))
      ),
      el('div', { class: 'preset-custom' }, [
        el('span', { class: 'preset-label', text: '自定义' }),
        el('input', {
          class: 'input input-min',
          type: 'number',
          min: String(MIN_MINUTES),
          max: String(MAX_MINUTES),
          step: '1',
          dataset: { ref: 'customMin' },
        }),
        el('span', { class: 'preset-unit', text: '分钟' }),
        el('button', { class: 'btn btn-ghost btn-sm', dataset: { ref: 'applyMin' }, text: '应用' }),
      ]),
    ]),

    el('div', { class: 'today-log' }, [
      el('div', { class: 'today-log-head' }, [
        el('span', { class: 'today-log-title' }, [el('span', { html: icon('clock') }), el('span', { text: '今天记录' })]),
        el('div', { class: 'today-log-tools' }, [
          el('span', { class: 'today-log-sum', dataset: { ref: 'logSum' }, text: '' }),
          el('button', { class: 'btn btn-ghost btn-xs', dataset: { ref: 'manualAdd' }, text: '补记' }),
        ]),
      ]),
      el('div', { class: 'today-log-editor', dataset: { ref: 'logEditor' }, hidden: true }, [
        el('div', { class: 'log-edit-fields' }, [
          el('label', { class: 'log-field log-field-when' }, [
            el('span', { text: '开始' }),
            el('div', { class: 'log-when' }, [
              el('input', { class: 'input log-date', type: 'date', max: dateKey(), dataset: { ref: 'logDate' } }),
              el('input', { class: 'input log-time', type: 'time', step: '60', dataset: { ref: 'logTime' } }),
            ]),
          ]),
          el('label', { class: 'log-field' }, [
            el('span', { text: '分钟' }),
            el('input', { class: 'input log-min', type: 'number', min: '1', max: '600', step: '1', dataset: { ref: 'logMin' } }),
          ]),
          el('label', { class: 'log-field log-field-task' }, [
            el('span', { text: '任务（可自己写）' }),
            el('input', {
              class: 'input log-task',
              maxlength: '40',
              placeholder: '比如「背单词」，不填就记成未指定任务',
              dataset: { ref: 'logTaskName' },
              'aria-label': '补记任务名称',
            }),
          ]),
          el('label', { class: 'log-done' }, [
            el('input', { type: 'checkbox', dataset: { ref: 'logDone' } }),
            el('span', { text: '算作完成一个番茄' }),
          ]),
        ]),
        el('div', { class: 'log-edit-actions' }, [
          el('span', { class: 'log-edit-hint', text: '补记可填今天或更早的日期，只写入统计与任务，不改小森林' }),
          el('button', { class: 'btn btn-ghost btn-sm', dataset: { ref: 'logDelete' }, hidden: true, text: '删除' }),
          el('button', { class: 'btn btn-ghost btn-sm', dataset: { ref: 'logCancel' }, text: '取消' }),
          el('button', { class: 'btn btn-primary btn-sm', dataset: { ref: 'logSave' }, text: '保存' }),
        ]),
      ]),
      el('div', { class: 'today-log-list', dataset: { ref: 'log' } }),
    ]),
  ]);
}

function buildSide() {
  return el('aside', { class: 'pomo-side' }, [
    el('div', { class: 'card card-pad task-card' }, [
      el('div', { class: 'card-head' }, [
        el('h3', { class: 'card-title' }, [el('span', { html: icon('target') }), el('span', { text: '本轮专注' })]),
        el('span', { class: 'card-sub', text: '可随时切换' }),
      ]),
      el('p', { class: 'stage-name', dataset: { ref: 'stageName' }, text: '未指定任务' }),
      el('div', { class: 'task-picker', dataset: { ref: 'taskPicker' } }, [
        el('button', {
          class: 'task-picker-btn',
          type: 'button',
          dataset: { ref: 'taskPickerBtn' },
          'aria-haspopup': 'listbox',
          'aria-expanded': 'false',
        }, [
          el('span', { class: 'task-picker-label', dataset: { ref: 'taskPickerLabel' }, text: '不指定任务' }),
          el('span', { class: 'task-picker-caret', 'aria-hidden': 'true' }),
        ]),
        el('div', {
          class: 'task-picker-menu',
          role: 'listbox',
          dataset: { ref: 'taskPickerMenu' },
          hidden: true,
        }),
        // 保留原生 select 作为值/变更事件载体：旧 QA 与 setTask 逻辑继续复用，
        // 但不再让 Windows 画出系统下拉菜单。
        el('select', {
          class: 'select',
          dataset: { ref: 'taskSelect', uiSkip: '1' },
          'aria-hidden': 'true',
          tabindex: '-1',
          style: 'display:none',
        }),
      ]),
      el('p', { class: 'hint-line', dataset: { ref: 'taskHint' }, text: '' }),
      el('div', { class: 'pomo-done-list', dataset: { ref: 'doneList' }, hidden: true }),
    ]),

    el('div', { class: 'card card-pad today-card' }, [
      el('div', { class: 'card-head' }, [
        el('h3', { class: 'card-title' }, [el('span', { html: icon('chart') }), el('span', { text: '今日' })]),
      ]),
      el('div', { class: 'stat-row' }, [
        statBlock('专注分钟', 'todayMin'),
        statBlock('番茄 / 目标', 'todayCount'),
        statBlock('连续天数', 'streak'),
      ]),
    ]),

    el('div', { class: 'card rhythm-card', dataset: { ref: 'rhythm' } }, [
      el('div', { class: 'rhythm-head' }, [
        el('div', { class: 'rhythm-title-wrap' }, [
          el('h3', { class: 'card-title' }, [el('span', { html: icon('gear') }), el('span', { text: '节奏设置' })]),
          el('p', { class: 'rhythm-summary', dataset: { ref: 'rhythmSummary' }, text: '' }),
        ]),
        el('button', { class: 'btn btn-ghost btn-sm', dataset: { ref: 'rhythmToggle' }, text: '调整' }),
      ]),
      el('div', { class: 'rhythm-body', dataset: { ref: 'rhythmBody' }, hidden: true }),
    ]),

    el('div', { class: 'card card-pad tip-card' }, [
      el('div', { class: 'card-head' }, [
        el('h3', { class: 'card-title' }, [el('span', { html: icon('leaf') }), el('span', { text: '专注小提示' })]),
      ]),
      el('ul', { class: 'tip-list', html:
        '<li>需要读材料时用 <b>50 + 10</b>：读完 10 分钟内写下三句话总结。</li>' +
        '<li>写东西时用 <b>25 + 5</b>：先写一版粗糙初稿，比等灵感靠谱。</li>' +
        '<li>一次专注只留一个任务，切换成本比你想的高。</li>'
      }),
    ]),
  ]);
}

function statBlock(label, refName) {
  return el('div', { class: 'stat-block' }, [
    el('strong', { class: 'num', dataset: { ref: refName }, text: '0' }),
    el('span', { text: label }),
  ]);
}

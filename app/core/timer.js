// 计时引擎：全应用唯一的时间真源。
// 设计要点：
//  1) 用 baseMs(已累计) + (now - startedAt) 计算，天然抗系统休眠 / 定时器节流 / 掉帧；
//  2) 状态变化才落盘，运行中每分钟静默补存一次，崩溃后能恢复；
//  3) 完成事件只触发一次（completing 锁），避免重复记录。
import { makeSession } from './model.js';
import { markBestStreak } from './challenge-core.js';
import { chimeDone, chimeBreak, warmUpAudio } from './sound.js';
import { COUNTUP_CYCLE_MS } from './time.js';

const TICK_MS = 250;

export function createTimer({ store, bus, notifier, setKeepAwake = () => {} }) {
  const rt = {
    status: 'idle',       // idle | running | paused
    mode: 'pomodoro',     // pomodoro | countup
    kind: 'focus',        // focus | break | long
    targetMs: 0,
    baseMs: 0,
    startedAt: 0,
    sessionStartAt: 0,
    // 本轮已经因为切换任务先落过账的时长；完成/放弃时只记剩下的那一段
    splitMs: 0,
    // 暂停区间：绝对时间戳，end=0 表示现在仍处于暂停；落历史记录时用来画暂停色块
    pauses: [],
    taskId: null,
    // 任务标题快照：计时中途把任务改名 / 删除时，本轮记录仍能保留开始时的名字
    taskTitle: '',
    round: 1,
    // 循环次数 = 1 时的收尾标记：这次休息结束后不再自动开下一轮
    stopAfterBreak: false,
  };

  let loop = null;
  let completing = false;
  let lastSilentSave = 0;
  let lastTray = 0;
  let lastRestRemind = 0;
  let keepAwakeOn = false;
  let keepAwakeMode = '';

  const settings = () => store.get().settings.timer;

  /** 当前任务（td）可以是空；任务级设置缺省时回落到全局 settings.timer */
  function taskOf(taskId = rt.taskId) {
    if (!taskId) return null;
    const tasks = store.get().tasks;
    return Array.isArray(tasks) ? (tasks.find(t => t.id === taskId) || null) : null;
  }

  function taskFocusMinutes(taskId = rt.taskId) {
    const t = taskOf(taskId);
    const m = Number(t && t.focusMin);
    return Number.isFinite(m) && m >= 1 && m <= 999 ? Math.round(m) : settings().focusMin;
  }

  /** 每几轮一次长休息；1 表示不循环：专注一轮、休息一次就停下 */
  function taskRoundsPerLong(taskId = rt.taskId) {
    const t = taskOf(taskId);
    const n = Number(t && t.roundsPerLong);
    return Number.isFinite(n) && n >= 1 && n <= 10 ? Math.round(n) : settings().roundsPerLong;
  }

  /** 单轮模式：跑完这一轮、休息结束后不自动开下一轮 */
  function isSingleRound(taskId = rt.taskId) {
    return taskRoundsPerLong(taskId) === 1;
  }

  /**
   * 休息提醒：进入休息就提醒「起身活动」，不按连续坐多久去算。
   * 3 分钟内的重复触发直接吞掉（自动开始休息 + 用户手点开始休息会连着调两次）。
   * silent=true 时只广播事件（桌面通知由「专注完成」那条负责，避免一次弹两条）。
   */
  function remindRest(kind, minutes, silent) {
    const now = Date.now();
    if (now - lastRestRemind < 3 * 60000) return;
    lastRestRemind = now;
    bus.emit('rest:start', { kind, minutes });
    if (silent || !settings().notify) return;
    notifier.notify({
      title: '休息 ' + minutes + ' 分钟 · 起身活动',
      body: kind === 'long'
        ? '离开座位走 2 分钟，回来再战。'
        : '站起来走两步，看看远处，别用刷手机当休息。',
    });
  }

  function targetFor(kind) {
    const s = settings();
    if (kind === 'long') return s.longBreakMin * 60000;
    if (kind === 'break') return s.breakMin * 60000;
    return taskFocusMinutes() * 60000;
  }

  function elapsedMs() {
    const running = rt.status === 'running' && rt.startedAt ? Math.max(0, Date.now() - rt.startedAt) : 0;
    return Math.max(0, rt.baseMs + running);
  }

  /** 正计时满 100 小时：当前这一圈归零，继续从 00:00 起算（不自动结束本轮） */
  function resetCountupCycle(at = Date.now()) {
    rt.baseMs = 0;
    rt.startedAt = rt.status === 'running' ? at : 0;
    rt.sessionStartAt = at;
    rt.splitMs = 0;
    rt.pauses = [];
  }

  function cycleCountupIfNeeded(at = Date.now()) {
    if (rt.mode !== 'countup' || elapsedMs() < COUNTUP_CYCLE_MS) return false;
    resetCountupCycle(at);
    persistState();
    return true;
  }

  /** 结束仍在进行中的暂停段；重复调用不会改动已经闭合的历史段。 */
  function closeOpenPause(at = Date.now()) {
    const open = rt.pauses.findLast ? rt.pauses.findLast((p) => !p.end) : rt.pauses.slice().reverse().find((p) => !p.end);
    if (open) open.end = at;
  }

  /** 截取一段会话内的暂停区间，切换任务拆段时不能把上一段的暂停带到下一段。 */
  function pausesBetween(startAt, endAt) {
    const from = Number(startAt) || 0;
    const to = Math.max(from, Number(endAt) || 0);
    const out = [];
    for (const p of rt.pauses) {
      if (!p || !p.start) continue;
      const ps = Math.max(from, Number(p.start) || 0);
      const pe = Math.min(to, Number(p.end) || to);
      if (pe > ps) out.push({ start: ps, end: pe });
    }
    return out;
  }

  function remainMs() {
    if (rt.mode === 'countup') return 0;
    return Math.max(0, rt.targetMs - elapsedMs());
  }

  function ratio() {
    if (rt.mode === 'countup') {
      // 正计时没有固定目标：环按 60 分钟一圈推进，满圈后保持满格
      return Math.min(1, elapsedMs() / (60 * 60000));
    }
    if (!rt.targetMs) return 0;
    return Math.min(1, elapsedMs() / rt.targetMs);
  }

  function snapshot() {
    return {
      status: rt.status,
      mode: rt.mode,
      kind: rt.kind,
      targetMs: rt.targetMs,
      elapsedMs: elapsedMs(),
      remainMs: remainMs(),
      ratio: ratio(),
      taskId: rt.taskId,
      round: rt.round,
      // 循环次数 = 1：这一轮跑完休息完就停，界面可以据此提示「本轮结束」
      singleRound: isSingleRound(),
      stopAfterBreak: !!rt.stopAfterBreak,
      taskTitle: rt.taskTitle,
    };
  }

  /**
   * 本轮专注段已经积累的整分钟数：只读派生，不写存档。
   * 专注页 / 小森林拿它做「实时进度」，让植物到生长节点就换立绘；
   * 真正的落账仍然只在 recordFocus 时发生，所以不存在双计。
   */
  function liveFocusMinutes() {
    if (rt.kind !== 'focus' || rt.status === 'idle') return 0;
    const segmentMs = Math.max(0, elapsedMs() - (rt.splitMs || 0));
    return Math.floor(segmentMs / 60000);
  }

  /**
   * 某一时刻为止，当前专注段已经积累的毫秒数（暂停不计）。
   * sessionStartAt 是本段真实起点（切任务 / 重启恢复都会重置），暂停记录用来扣掉空白。
   */
  function focusSegmentMsAt(at) {
    if (rt.kind !== 'focus' || !rt.sessionStartAt) return 0;
    const to = Math.min(Number(at) || 0, Date.now());
    const from = rt.sessionStartAt;
    if (to <= from) return 0;
    let paused = 0;
    for (const p of rt.pauses) {
      if (!p || !p.start) continue;
      const ps = Math.max(from, Number(p.start) || 0);
      const pe = Math.min(to, Number(p.end) || to);
      if (pe > ps) paused += pe - ps;
    }
    return Math.max(0, to - from - paused);
  }

  /** 从 at 这一刻起累计的整分钟数：中途种下的植物只拿种下之后的分钟，不白拿前面的。 */
  function liveFocusMinutesSince(at) {
    if (rt.kind !== 'focus' || rt.status === 'idle') return 0;
    const total = Math.floor(focusSegmentMsAt(Date.now()) / 60000);
    const base = Math.floor(focusSegmentMsAt(at) / 60000);
    return Math.max(0, total - base);
  }

  /** 当前专注段起点（真实墙钟）：给「这一株是不是本段开始后才种下」做辅助判断 */
  function focusSegmentStartAt() {
    if (rt.kind !== 'focus' || rt.status === 'idle') return 0;
    return Number(rt.sessionStartAt) || 0;
  }

  /** 只有专注在跑时才阻止系统休眠；暂停、休息、空闲都释放，别影响合盖休眠 */
  function syncKeepAwake(force = false) {
    const want = rt.status === 'running' && rt.kind === 'focus';
    // 设置里打开「保持屏幕常亮」时用 prevent-display-sleep，否则只阻止应用挂起
    const mode = want && store.get().settings.app.keepDisplay ? 'display' : 'app';
    const nextMode = want ? mode : '';
    if (!force && want === keepAwakeOn && nextMode === keepAwakeMode) return;
    keepAwakeOn = want;
    keepAwakeMode = nextMode;
    try { setKeepAwake(want, nextMode || 'app'); } catch (e) { /* 主进程失败不影响计时 */ }
  }

  function statePayload() {
    return {
      status: rt.status,
      mode: rt.mode,
      kind: rt.kind,
      targetMs: rt.targetMs,
      baseMs: rt.baseMs,
      savedElapsedMs: elapsedMs(),
      startedAt: rt.startedAt,
      sessionStartAt: rt.sessionStartAt,
      splitMs: rt.splitMs,
      pauses: rt.pauses.map((p) => ({ start: Number(p.start) || 0, end: Number(p.end) || 0 })),
      taskId: rt.taskId,
      taskTitle: rt.taskTitle,
      round: rt.round,
      // 单轮模式的收尾标记跟着落盘：休息中途关应用/重启，回来也不会自动接下一轮
      stopAfterBreak: !!rt.stopAfterBreak,
    };
  }

  function persistState(reason = 'timer:state') {
    const payload = statePayload();
    store.commitSilent('timer:persist', (d) => { d.timerState = payload; });
    bus.emit('timer:state', snapshot());
    syncKeepAwake();
  }

  function startLoop() {
    if (loop) return;
    loop = setInterval(tick, TICK_MS);
  }

  function stopLoop() {
    if (loop) { clearInterval(loop); loop = null; }
  }

  function tick() {
    if (rt.status !== 'running') { stopLoop(); return; }

    const now = Date.now();

    // 正计时上限 99:59:59；满 100 小时自动归零，继续计时
    if (cycleCountupIfNeeded(now)) {
      bus.emit('timer:tick', snapshot());
      return;
    }

    if (rt.mode === 'pomodoro' && rt.targetMs > 0 && elapsedMs() >= rt.targetMs) {
      finishStage();
      return;
    }

    bus.emit('timer:tick', snapshot());

    if (now - lastTray > 10000) {
      lastTray = now;
      const s = snapshot();
      const label = s.kind === 'focus' ? '专注' : s.kind === 'long' ? '长休息' : '休息';
      notifier.trayText(
        s.mode === 'countup'
          ? 'TomaPlan · 正计时 ' + Math.floor(s.elapsedMs / 60000) + ' 分钟'
          : 'TomaPlan · ' + label + '剩 ' + Math.ceil(s.remainMs / 60000) + ' 分钟'
      );
    }

    // 运行中每 15 秒补存一次：崩溃 / 断电最多丢十几秒，重开还能接着走
    if (now - lastSilentSave > 15000) {
      lastSilentSave = now;
      const payload = statePayload();
      store.commitSilent('timer:autosave', (d) => { d.timerState = payload; });
    }
  }

  function recordFocus(minutes, completed, startAt, endAt = Date.now(), pauses = null) {
    if (!minutes || minutes <= 0) return null;
    const s = settings();
    let taskTitle = '';
    let taskTag = '未指定';
    const data = store.get();
    if (rt.taskId) {
      const tasks = Array.isArray(data.tasks) ? data.tasks : [];
      const t = tasks.find(x => x.id === rt.taskId);
      // 任务被删掉后回退到本轮开始时的标题快照，避免记录突然变成「未指定任务」
      taskTitle = t ? t.title : String(rt.taskTitle || '');
      if (t) taskTag = t.tag || '其他';
    }
    const from = Number(startAt) || Date.now() - minutes * 60000;
    const to = Math.max(from, Number(endAt) || Date.now());
    const session = makeSession({
      start: from,
      end: to,
      min: minutes,
      mode: rt.mode === 'countup' ? 'countup' : 'pomodoro',
      kind: 'focus',
      taskId: rt.taskId,
      taskTitle,
      tag: taskTag,
      completed,
      pauses: Array.isArray(pauses) ? pauses : pausesBetween(from, to),
    });

    store.commit('session:add', (d) => {
      d.sessions.push(session);
      // 任务累计专注时长不单独存字段，实时从 sessions 汇总，避免双份数据打架
      // 朝朝暮暮按历史最高连续天数领取，断档后不能被当前 streak 覆盖
      markBestStreak(d);
    });

    // 落库之后才广播：小森林靠这个事件浇灌，完成和中途放弃都会走到这里
    bus.emit('focus:recorded', { session });

    if (s.sound && completed) { try { chimeDone(); } catch (e) { /* 忽略 */ } }
    return session;
  }

  function finishStage() {
    if (completing) return;
    completing = true;
    try {
      if (rt.kind === 'focus') {
        // 切换过任务时，前面那段已经单独落账，这里只记最后一段，避免整段重复
        const totalMs = Math.max(1, rt.targetMs);
        const splitMs = Math.max(0, Math.min(totalMs, rt.splitMs || 0));
        const segmentMs = Math.max(60000, totalMs - splitMs);
        const minutes = Math.max(1, Math.round(segmentMs / 60000));
        const segmentStart = rt.sessionStartAt || Date.now() - segmentMs;
        const session = recordFocus(minutes, true, segmentStart);
        const s = settings();
        // 循环次数 = 1：不循环，这一轮用短休息收尾，休息完就停
        const single = isSingleRound();
        const isLong = !single && rt.round % taskRoundsPerLong() === 0;
        rt.round = rt.round + 1;
        rt.stopAfterBreak = single;
        const nextKind = isLong ? 'long' : 'break';
        const nextTarget = targetFor(nextKind);
        const nextMin = isLong ? s.longBreakMin : s.breakMin;

        if (s.notify) {
          notifier.notify({
            title: '专注完成 · ' + minutes + ' 分钟',
            body: single
              ? '休息 ' + nextMin + ' 分钟；循环次数是 1，休息完就停，想继续再手动开始'
              : (isLong ? '这一组结束了。' : '') + '休息 ' + nextMin + ' 分钟：起身走两步，看看远处',
          });
        }
        remindRest(nextKind, nextMin, true);
        bus.emit('focus:done', { session, minutes });

        if (s.autoStartBreak) {
          begin('pomodoro', nextKind, nextTarget, rt.taskId);
        } else {
          toIdle(nextKind, nextTarget);
          bus.emit('stage:ready', { kind: nextKind });
        }
      } else {
        const s = settings();
        // 单轮模式的收尾：休息结束后不再自动开下一个番茄，直接回到空闲
        const stopHere = !!rt.stopAfterBreak;
        rt.stopAfterBreak = false;
        if (s.sound) { try { chimeBreak(); } catch (e) { /* 忽略 */ } }
        if (s.notify) {
          notifier.notify(stopHere
            ? { title: '休息结束 · 本轮已停', body: '循环次数是 1，不再自动接下一轮；想继续就手动开始' }
            : { title: '休息结束', body: '准备好就开始下一个番茄' });
        }
        const nextTarget = targetFor('focus');
        if (stopHere) {
          toIdle('focus', nextTarget);
          bus.emit('stage:ready', { kind: 'focus', singleRoundDone: true });
        } else if (s.autoStartFocus) {
          begin('pomodoro', 'focus', nextTarget, rt.taskId);
        } else {
          toIdle('focus', nextTarget);
          bus.emit('stage:ready', { kind: 'focus' });
        }
      }
    } catch (e) {
      console.error('[timer] finish failed', e);
    } finally {
      completing = false;
    }
  }

  function toIdle(kind, target) {
    stopLoop();
    rt.status = 'idle';
    rt.kind = kind;
    rt.targetMs = target == null ? targetFor(kind) : target;
    rt.baseMs = 0;
    rt.startedAt = 0;
    rt.sessionStartAt = 0;
    rt.splitMs = 0;
    rt.pauses = [];
    if (kind === 'focus') {
      rt.mode = rt.mode === 'countup' ? 'pomodoro' : rt.mode;
      // 回到专注空闲态就意味着这一轮彻底结束：单轮停机标记必须一起清掉，
      // 并且在 persistState 之前生效，避免退出应用后又从磁盘恢复成 true。
      rt.stopAfterBreak = false;
    }
    persistState();
    notifier.trayText('TomaPlan');
  }

  function begin(mode, kind, target, taskId) {
    rt.mode = mode;
    rt.kind = kind;
    // 新的一轮专注意味着用户想继续，清掉单轮模式的收尾标记；开休息时不清，正要用它
    if (kind === 'focus') rt.stopAfterBreak = false;
    rt.targetMs = target || 0;
    rt.baseMs = 0;
    rt.startedAt = Date.now();
    rt.sessionStartAt = Date.now();
    rt.splitMs = 0;
    rt.pauses = [];
    rt.taskId = taskId || null;
    const startedTask = taskOf(rt.taskId);
    rt.taskTitle = startedTask ? startedTask.title : '';
    rt.status = 'running';
    lastSilentSave = Date.now();
    warmUpAudio();
    persistState();
    startLoop();
  }

  // ---------- 对外 API ----------
  function startFocus({ minutes, taskId = null, mode = 'pomodoro' } = {}) {
    // 已经有一轮专注在跑 / 暂停时，再点另一个任务的「专注」不能把当前段吞掉。
    // 复用现有计时：换任务按 setTask 拆段，同任务只恢复暂停，不重置目标和已累计时长。
    if (rt.kind === 'focus' && rt.status !== 'idle') {
      const wantedTask = taskId || rt.taskId;
      const switched = setTask(wantedTask);
      const resumed = rt.status === 'paused' ? (resume() || true) : false;
      return { reused: true, resumed, splitMinutes: switched.splitMinutes, snapshot: snapshot() };
    }
    const min = Number(minutes) > 0 ? Math.round(Number(minutes)) : taskFocusMinutes(taskId);
    begin(mode, 'focus', mode === 'countup' ? 0 : min * 60000, taskId);
    bus.emit('timer:started', { mode, kind: 'focus' });
    return { reused: false, resumed: false, splitMinutes: 0, snapshot: snapshot() };
  }

  function startBreak() {
    const s = settings();
    const kind = (rt.kind === 'long' || rt.kind === 'break') ? rt.kind : 'break';
    const minutes = kind === 'long' ? s.longBreakMin : s.breakMin;
    remindRest(kind, minutes);
    // 休息期间保留当前任务，休息结束后的下一轮仍记到它名下
    begin('pomodoro', kind, targetFor(kind), rt.taskId);
  }

  function pause() {
    if (rt.status !== 'running') return;
    const at = Date.now();
    cycleCountupIfNeeded(at);
    rt.baseMs = elapsedMs();
    rt.startedAt = 0;
    rt.status = 'paused';
    // 暂停开始时间一起落盘：之后无论继续还是直接放弃，时间轴都能画出这段空白
    rt.pauses.push({ start: at, end: 0 });
    stopLoop();
    persistState();
    bus.emit('timer:paused', snapshot());
  }

  function resume() {
    if (rt.status !== 'paused') return;
    const at = Date.now();
    closeOpenPause(at);
    cycleCountupIfNeeded(at);
    rt.startedAt = at;
    rt.status = 'running';
    persistState();
    startLoop();
    bus.emit('timer:resumed', snapshot());
  }

  function toggle() {
    if (rt.status === 'running') pause();
    else if (rt.status === 'paused') resume();
    else if (rt.kind === 'focus') startFocus({ minutes: rt.mode === 'countup' ? 0 : taskFocusMinutes(), taskId: rt.taskId, mode: rt.mode });
    else startBreak();
  }

  /** 放弃本轮：已专注满 1 分钟的按实际时长记为未完成 */
  function abandon(reason = '') {
    if (rt.mode === 'countup') cycleCountupIfNeeded();
    const elapsed = elapsedMs();
    const wasFocus = rt.kind === 'focus';
    // 切换任务后只算当前这一段，前面已落账的部分不能重复计
    const segmentMs = Math.max(0, elapsed - (rt.splitMs || 0));
    if (wasFocus && segmentMs >= 60000) {
      const minutes = Math.max(1, Math.floor(segmentMs / 60000));
      recordFocus(minutes, false, rt.sessionStartAt);
      bus.emit('focus:partial', { minutes });
    }
    toIdle('focus', targetFor('focus'));
    if (reason) bus.emit('timer:abandoned', { reason });
  }

  /**
   * 跳过本轮休息：不等到休息结束，直接开始下一轮番茄，保留当前任务。
   * 循环次数 = 1 时没有「下一轮」，这里等同结束本轮，直接回到空闲。
   */
  function skipBreak() {
    if (rt.kind === 'focus') return;
    if (isSingleRound()) {
      rt.stopAfterBreak = false;
      if (settings().notify) {
        notifier.notify({ title: '休息已跳过 · 本轮已停', body: '循环次数是 1，不再开下一轮；想继续就手动开始' });
      }
      toIdle('focus', targetFor('focus'));
      bus.emit('stage:ready', { kind: 'focus', singleRoundDone: true });
      return;
    }
    begin('pomodoro', 'focus', targetFor('focus'), rt.taskId);
    bus.emit('timer:started', { mode: 'pomodoro', kind: 'focus' });
    bus.emit('stage:ready', { kind: 'focus' });
  }

  /**
   * 中止计时：结束当前这一轮，不再自动接休息或下一轮番茄。
   * 与 abandon 的区别是绝不落任何时间记录，休息中按下也不会留下半段专注。
   */
  function terminate(reason = '') {
    const fromKind = rt.kind;
    // 直接清空运行态，不调用 recordFocus，也不触发 focus:recorded，森林不会被浇灌。
    // toIdle('focus') 会同时清掉 stopAfterBreak 并持久化，退出后不会恢复成旧标记。
    toIdle('focus', targetFor('focus'));
    bus.emit('timer:terminated', { fromKind, reason });
  }

  /**
   * 切换本轮任务：运行/暂停中的专注按切换点拆段，前一段先记到原任务上。
   * 满 1 分钟才落一笔；不满 1 分钟只把时长算进已拆部分，不单独记录。
   */
  function setTask(taskId) {
    if (rt.mode === 'countup') cycleCountupIfNeeded();
    const nextId = taskId || null;
    const prevId = rt.taskId;
    if (nextId === prevId) return { splitMinutes: 0, fromTaskId: prevId, toTaskId: nextId };

    const canSplit = rt.kind === 'focus' && rt.status !== 'idle';
    const elapsed = canSplit ? elapsedMs() : 0;
    const segmentMs = Math.max(0, elapsed - (rt.splitMs || 0));
    const splitMinutes = segmentMs >= 60000 ? Math.max(1, Math.floor(segmentMs / 60000)) : 0;

    if (canSplit && segmentMs > 0) {
      const at = Date.now();
      if (splitMinutes) recordFocus(splitMinutes, false, rt.sessionStartAt || at - segmentMs, at);
      rt.splitMs = (rt.splitMs || 0) + segmentMs;
      rt.sessionStartAt = at;
      // 上一段的暂停已经随会话落账，下一段从切换点重新开始记
      rt.pauses = rt.status === 'paused' ? [{ start: at, end: 0 }] : [];
    }

    rt.taskId = nextId;
    const nextTask = taskOf(nextId);
    rt.taskTitle = nextTask ? nextTask.title : '';
    // 空闲时切到带任务级规格的任务，立刻把本轮时长换成该任务的值；运行/暂停中不打断当前轮
    if (rt.status === 'idle' && rt.kind === 'focus' && rt.mode === 'pomodoro') {
      rt.targetMs = taskFocusMinutes(nextId) * 60000;
    }
    persistState();
    if (splitMinutes) bus.emit('focus:split', { minutes: splitMinutes, fromTaskId: prevId, toTaskId: nextId });
    return { splitMinutes, fromTaskId: prevId, toTaskId: nextId };
  }

  /** 空闲时修改预设时长，界面立刻反映 */
  function refreshTargets() {
    if (rt.status === 'idle') {
      rt.targetMs = targetFor(rt.kind);
      persistState();
    }
  }

  /** 空闲时修改本轮番茄时长（预设按钮用） */
  function setFocusMinutes(min) {
    if (rt.status !== 'idle' || rt.kind !== 'focus' || rt.mode !== 'pomodoro') return false;
    const m = Number(min);
    if (!Number.isFinite(m) || m <= 0 || m > 999) return false;
    rt.targetMs = Math.round(m) * 60000;
    persistState();
    return true;
  }

  function setMode(mode) {
    if (rt.status !== 'idle') return false;
    rt.mode = mode === 'countup' ? 'countup' : 'pomodoro';
    rt.kind = 'focus';
    rt.targetMs = rt.mode === 'countup' ? 0 : targetFor('focus');
    persistState();
    return true;
  }

  /** 启动时恢复上次状态 */
  function restore() {
    const snap = store.get().timerState;
    const s = settings();

    if (!snap || snap.status === 'idle') {
      toIdle('focus', targetFor('focus'));
      return;
    }

    rt.status = snap.status;
    rt.mode = snap.mode === 'countup' ? 'countup' : 'pomodoro';
    rt.kind = ['focus', 'break', 'long'].includes(snap.kind) ? snap.kind : 'focus';
    rt.targetMs = Number(snap.targetMs) || targetFor(rt.kind);
    rt.baseMs = Number(snap.baseMs) || 0;
    rt.startedAt = Number(snap.startedAt) || 0;
    rt.sessionStartAt = Number(snap.sessionStartAt) || rt.startedAt;
    rt.splitMs = Math.max(0, Number(snap.splitMs) || 0);
    rt.pauses = Array.isArray(snap.pauses)
      ? snap.pauses.map((p) => ({ start: Number(p.start) || 0, end: Number(p.end) || 0 })).filter((p) => p.start)
      : [];
    rt.taskId = snap.taskId || null;
    const restoredTask = taskOf(rt.taskId);
    rt.taskTitle = snap.taskTitle ? String(snap.taskTitle) : (restoredTask ? restoredTask.title : '');
    rt.round = Math.max(1, Number(snap.round) || 1);
    // 休息中途重启：单轮的「休息完就停」标记要一起恢复，否则会误开下一轮
    rt.stopAfterBreak = !!snap.stopAfterBreak;

    if (rt.status === 'paused') {
      cycleCountupIfNeeded(Date.now());
      if (!rt.pauses.some((p) => !p.end)) rt.pauses.push({ start: Date.now(), end: 0 });
      persistState();
      return;
    }

    // 运行中恢复会把 sessionStartAt 重新落到「现在 - 已专注时长」，
    // 旧暂停段的位置已经和新起点对不上；这一段直接丢掉，避免时间轴画出错位块。
    rt.pauses = [];

    // 运行中：只恢复上次「已经专注到」的时长，不把应用关闭/休眠的那段算进来。
    // savedElapsedMs 是 v2.1 新增字段；旧存档没有时退回旧口径，避免丢掉正在跑的那一轮。
    const hasSaved = Number.isFinite(Number(snap.savedElapsedMs)) && Number(snap.savedElapsedMs) >= 0;
    const savedElapsed = hasSaved
      ? Math.max(0, Number(snap.savedElapsedMs))
      : Math.max(0, Math.min(rt.mode === 'countup' ? COUNTUP_CYCLE_MS : (rt.targetMs || 8 * 3600000), Date.now() - rt.startedAt));

    rt.baseMs = savedElapsed;
    rt.startedAt = Date.now();
    // 继续跑的那一轮按「现在 - 当前段已专注时长」重新起算，避免跨夜后记录落到昨天。
    // splitMs 是切换任务时已经先落账的上一段，当前段起点要把这部分减掉；
    // 否则切换过任务后重启，当前段会错误地往前多算 splitMs，和上一段落账时间重叠。
    const currentSegmentSaved = Math.max(0, savedElapsed - (rt.splitMs || 0));
    rt.sessionStartAt = Date.now() - currentSegmentSaved;

    // 关闭期间正计时已经跑满一圈：恢复时直接归零，不把上一圈的时间带进来
    if (rt.mode === 'countup') cycleCountupIfNeeded(Date.now());

    if (rt.mode === 'pomodoro' && rt.targetMs > 0 && savedElapsed >= rt.targetMs) {
      // 关闭期间已经跑完：按今天结束记一笔，不按几天前的 sessionStartAt 落日期。
      // finishStage() 只记「总目标 - 已拆走」的最后一段，起点必须和最后一段等长。
      const finalSegmentMs = Math.max(60000, rt.targetMs - (rt.splitMs || 0));
      rt.sessionStartAt = Date.now() - finalSegmentMs;
      if (rt.kind === 'focus') {
        finishStage();
        notifier.notify({ title: '上次专注已完成', body: '应用关闭期间计时跑完了，已记入统计' });
      } else {
        toIdle('focus', targetFor('focus'));
      }
      return;
    }

    bus.emit('timer:state', snapshot());
    persistState();
    startLoop();
  }

  // 退出 / 最小化前强制落一次计时状态：最多只丢当前这一秒
  function flush() {
    persistState('timer:flush');
    try { store.flush(); } catch (e) { /* 忽略 */ }
  }
  window.addEventListener('beforeunload', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });

  return {
    snapshot,
    restore,
    startFocus,
    startBreak,
    pause,
    resume,
    toggle,
    abandon,
    skipBreak,
    terminate,
    setTask,
    setFocusMinutes,
    refreshTargets,
    setMode,
    stopLoop,
    flush,
    refreshKeepAwake: () => syncKeepAwake(true),
    liveFocusMinutes,
    liveFocusMinutesSince,
    focusSegmentStartAt,
  };
}

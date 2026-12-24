/* -89 专项：循环次数 = 1 表示不循环 —— 专注一轮、休息一次就停下。
   同时确认 2–10 的原有语义（每几轮长休 + 休息完自动接下一轮）没被改坏。 */
(async () => {
  const { store, timer } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  const realNow = Date.now;
  let fake = realNow();
  Date.now = () => fake;

  const baseTimer = {
    autoStartBreak: true,
    autoStartFocus: true,
    sound: false,
    notify: false,
    focusMin: 1,
    breakMin: 1,
    longBreakMin: 1,
    roundsPerLong: 4,
    dailyGoal: 4,
  };

  function seed({ tasks = [], timerExtra = {}, timerState = null, sessions = [] } = {}) {
    timer.terminate();
    store.replace({
      tasks,
      sessions,
      settings: { timer: Object.assign({}, baseTimer, timerExtra) },
      timerState: timerState || {
        status: 'idle', mode: 'pomodoro', kind: 'focus', targetMs: 60000,
        baseMs: 0, startedAt: 0, sessionStartAt: 0, splitMs: 0, pauses: [],
        taskId: null, taskTitle: '', round: 1,
      },
    }, 'qa-r89-seed');
  }

  const task = (id, roundsPerLong) => ({ id, title: '单轮测试' + id, tag: '其他', done: false, roundsPerLong, createdAt: realNow() });

  async function finishCurrentStage() {
    fake += 61 * 1000;
    await sleep(1200);
    return timer.snapshot();
  }

  try {
    // A. 任务级 1：专注结束进短休息（不是长休息），休息结束停在空闲
    seed({ tasks: [task('qa-single', 1)] });
    await sleep(60);
    timer.startFocus({ minutes: 1, taskId: 'qa-single' });
    check('A0-snapshot-singleRound', timer.snapshot().singleRound === true, timer.snapshot());
    let snap = await finishCurrentStage();
    check('A1-focus-to-short-break', snap.kind === 'break' && snap.status === 'running', snap);
    check('A2-break-marks-stop', snap.stopAfterBreak === true, snap.stopAfterBreak);
    check('A3-focus-session-completed', store.get().sessions.some((s) => s.completed && s.taskId === 'qa-single'), store.get().sessions.map((s) => s.min));

    snap = await finishCurrentStage();
    check('A4-after-break-idle', snap.status === 'idle' && snap.kind === 'focus', snap);
    check('A5-after-break-flag-cleared', snap.stopAfterBreak === false, snap.stopAfterBreak);
    await sleep(700);
    snap = timer.snapshot();
    check('A6-no-auto-focus', snap.status === 'idle', snap);

    // B. 全局 1：任务没有覆盖时同样一枪即停
    seed({ tasks: [], timerExtra: { roundsPerLong: 1 } });
    await sleep(60);
    timer.startFocus({ minutes: 1 });
    snap = await finishCurrentStage();
    check('B1-global-single-break', snap.kind === 'break' && snap.stopAfterBreak === true, snap);
    snap = await finishCurrentStage();
    check('B2-global-single-idle', snap.status === 'idle' && snap.kind === 'focus', snap);

    // C. 任务级 2：休息结束仍会自动接下一轮（原语义）
    seed({ tasks: [task('qa-two', 2)] });
    await sleep(60);
    timer.startFocus({ minutes: 1, taskId: 'qa-two' });
    snap = await finishCurrentStage();
    check('C1-two-short-break', snap.kind === 'break' && snap.stopAfterBreak === false, snap);
    snap = await finishCurrentStage();
    check('C2-two-auto-next-focus', snap.status === 'running' && snap.kind === 'focus', snap);

    // D. 第 2 轮完成仍走长休息（roundsPerLong = 2）
    seed({
      tasks: [task('qa-two', 2)],
      timerState: {
        status: 'running', mode: 'pomodoro', kind: 'focus', targetMs: 60000,
        baseMs: 0, startedAt: fake, sessionStartAt: fake, splitMs: 0, pauses: [],
        taskId: 'qa-two', taskTitle: '单轮测试qa-two', round: 2,
      },
    });
    timer.restore();
    await sleep(120);
    check('D0-restored-round', timer.snapshot().round === 2, timer.snapshot().round);
    snap = await finishCurrentStage();
    check('D1-second-round-long-break', snap.kind === 'long' && snap.stopAfterBreak === false, snap);

    // E. 单轮休息中按「结束本轮」（skipBreak）：不新开一轮，直接回空闲 —— 用户实测踩过这里
    seed({ tasks: [task('qa-single2', 1)] });
    await sleep(60);
    timer.startFocus({ minutes: 1, taskId: 'qa-single2' });
    snap = await finishCurrentStage();
    check('E1-break-before-skip', snap.kind === 'break' && snap.stopAfterBreak === true, snap);
    const eRound = snap.round;
    timer.skipBreak();
    await sleep(200);
    snap = timer.snapshot();
    check('E2-skip-stops-single', snap.status === 'idle' && snap.kind === 'focus' && snap.stopAfterBreak === false && snap.round === eRound, snap);
    await sleep(700);
    check('E3-skip-no-next-focus', timer.snapshot().status === 'idle', timer.snapshot());

    // G. 循环次数 ≥ 2 时跳过休息仍然直接接下一轮（原语义不能改坏）
    seed({ tasks: [task('qa-skip2', 2)] });
    await sleep(60);
    timer.startFocus({ minutes: 1, taskId: 'qa-skip2' });
    snap = await finishCurrentStage();
    check('G1-two-break-before-skip', (snap.kind === 'break' || snap.kind === 'long') && snap.stopAfterBreak === false, snap);
    const gRound = snap.round;
    timer.skipBreak();
    await sleep(200);
    snap = timer.snapshot();
    check('G2-two-skip-next-focus', snap.status === 'running' && snap.kind === 'focus' && snap.round === gRound, snap);

    // H. 休息中途重启应用：单轮标记从存档恢复，休息结束仍然停，不会补开下一轮
    seed({
      tasks: [task('qa-single3', 1)],
      timerState: {
        status: 'running', mode: 'pomodoro', kind: 'break', targetMs: 60000,
        baseMs: 0, startedAt: fake, sessionStartAt: fake, splitMs: 0, pauses: [],
        taskId: 'qa-single3', taskTitle: '单轮测试qa-single3', round: 2, stopAfterBreak: true,
      },
    });
    timer.restore();
    await sleep(120);
    check('H1-restore-keeps-flag', timer.snapshot().stopAfterBreak === true, timer.snapshot());
    snap = await finishCurrentStage();
    check('H2-restored-break-stops', snap.status === 'idle' && snap.kind === 'focus', snap);

    // F. 存档里 1 不会被归一化夹回 2
    timer.terminate();
    store.replace({
      tasks: [task('qa-norm', 1)],
      sessions: [],
      settings: { timer: Object.assign({}, baseTimer, { roundsPerLong: 1 }) },
    }, 'qa-r89-norm');
    await sleep(80);
    const st = store.get().settings.timer;
    const savedTask = store.get().tasks.find((t) => t.id === 'qa-norm');
    check('F1-global-1-survives', st.roundsPerLong === 1, st.roundsPerLong);
    check('F2-task-1-survives', savedTask && savedTask.roundsPerLong === 1, savedTask && savedTask.roundsPerLong);

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  } finally {
    Date.now = realNow;
    timer.terminate();
  }
  return out;
})()

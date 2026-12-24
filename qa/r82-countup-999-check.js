/* 番茄钟页：自定义分钟 999；正计时显示上限 99:59:59，满 100 小时归零。 */
(async () => {
  const ff = window.__ff;
  const { store, timer, registry } = ff;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const clockText = () => (document.querySelector('[data-ref="clock"]') || {}).textContent || '';

  try {
    // A. 番茄钟页自定义分钟：输入 999 可用，超过 999 被夹到 999。
    timer.terminate();
    store.replace({
      tasks: [],
      sessions: [],
      settings: { timer: { focusMin: 50 } },
      timerState: {
        status: 'idle', mode: 'pomodoro', kind: 'focus', targetMs: 50 * 60000,
        baseMs: 0, startedAt: 0, sessionStartAt: 0, splitMs: 0, pauses: [],
        taskId: null, taskTitle: '', round: 1,
      },
    }, 'qa-r82-custom-seed');
    registry.activate('pomodoro');
    await wait(150);

    const input = document.querySelector('[data-ref="customMin"]');
    const apply = document.querySelector('[data-ref="applyMin"]');
    if (!input || !apply) return { ok: false, step: 'custom-controls-missing' };
    check('custom-max-attr', input.max === '999', { max: input.max });

    input.value = '999';
    apply.click();
    await wait(120);
    let snap = timer.snapshot();
    check('custom-999-target', snap.targetMs === 999 * 60000, { targetMs: snap.targetMs });
    check('custom-999-clock', clockText() === '16:39:00', { clock: clockText() });

    input.value = '1000';
    apply.click();
    await wait(120);
    snap = timer.snapshot();
    check('custom-over-max-clamped', snap.targetMs === 999 * 60000, { targetMs: snap.targetMs, input: input.value });

    // B. 正计时 99:59:59 显示不溢出；再跑 1 秒到 100 小时，归零继续计时。
    timer.terminate();
    const start = Date.now();
    store.replace({
      tasks: [],
      sessions: [],
      settings: { timer: { focusMin: 50 } },
      timerState: {
        status: 'running', mode: 'countup', kind: 'focus', targetMs: 0,
        baseMs: 99 * 3600000 + 59 * 60000 + 59 * 1000, savedElapsedMs: 99 * 3600000 + 59 * 60000 + 59 * 1000,
        startedAt: start, sessionStartAt: start - (99 * 3600000 + 59 * 60000 + 59 * 1000),
        splitMs: 0, pauses: [], taskId: null, taskTitle: '', round: 1,
      },
    }, 'qa-r82-countup-boundary');
    registry.activate('pomodoro');
    timer.restore();
    await wait(80);
    check('countup-max-display', clockText() === '99:59:59', { clock: clockText() });
    await wait(1100);
    snap = timer.snapshot();
    check('countup-reset-status', snap.status === 'running' && snap.mode === 'countup', { status: snap.status, mode: snap.mode });
    check('countup-reset-elapsed', snap.elapsedMs >= 0 && snap.elapsedMs < 1500, { elapsedMs: snap.elapsedMs });
    check('countup-reset-clock', clockText() === '00:00', { clock: clockText() });

    // C. 关闭期间已经超过 100 小时，恢复时也直接归零，不把上一圈带回来。
    timer.terminate();
    store.replace({
      tasks: [],
      sessions: [],
      settings: { timer: { focusMin: 50 } },
      timerState: {
        status: 'paused', mode: 'countup', kind: 'focus', targetMs: 0,
        baseMs: 120 * 3600000, savedElapsedMs: 120 * 3600000,
        startedAt: 0, sessionStartAt: start - 120 * 3600000,
        splitMs: 0, pauses: [{ start: start, end: start + 1000 }], taskId: null, taskTitle: '', round: 1,
      },
    }, 'qa-r82-countup-restore-over');
    registry.activate('pomodoro');
    timer.restore();
    await wait(100);
    snap = timer.snapshot();
    check('countup-restore-over-elapsed', snap.elapsedMs >= 0 && snap.elapsedMs < 1000, { elapsedMs: snap.elapsedMs });
    check('countup-restore-over-clock', clockText() === '00:00', { clock: clockText() });

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  } finally {
    timer.terminate();
  }
  return out;
})()

/* -69 专项：时间轴暂停色块、10 分钟块高度、专注心得入口与不可删除。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 12000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(100);
    }
    return null;
  };
  const dk = (d) => {
    const x = new Date(d);
    return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
  };
  const today = new Date();
  today.setHours(16, 32, 0, 0);
  const todayKey = dk(today);
  const start = today.getTime();
  const shortStart = new Date(today);
  shortStart.setHours(9, 0, 0, 0);
  const oldStart = new Date(today);
  oldStart.setHours(11, 0, 0, 0);
  const base = store.get();
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };

  try {
    store.replace({
      ...base,
      sessions: [
        {
          id: 'qa-r69-paused', kind: 'focus', start, end: start + 277 * 60000, min: 10,
          taskId: '', taskTitle: '数学作业', tag: '学习', completed: false, memo: '',
          pauses: [{ start: start + 10 * 60000, end: start + 277 * 60000 }],
        },
        {
          id: 'qa-r69-short', kind: 'focus', start: shortStart.getTime(), end: shortStart.getTime() + 10 * 60000,
          min: 10, taskId: '', taskTitle: '十分钟速记', tag: '学习', completed: true, memo: '',
        },
        {
          id: 'qa-r69-inferred', kind: 'focus', start: oldStart.getTime(), end: oldStart.getTime() + 60 * 60000,
          min: 10, taskId: '', taskTitle: '旧记录推断', tag: '学习', completed: false, memo: '',
        },
      ],
      timelineNotes: { ...(base.timelineNotes || {}), [todayKey]: [
        { id: 'qa-r69-note', start: 15 * 60, end: 15 * 60 + 30, text: '整理实验记录', memo: '顺手补了参数表', color: 'amber' },
      ] },
    }, 'qa-r69-seed');
    await sleep(700);

    registry.activate('calendar');
    const page = await waitFor(() => document.querySelector('.calendar-page'), 12000);
    await sleep(800);
    check('calendar-page', !!page, '');

    const blocks = [...document.querySelectorAll('.tl-stage .tl-block.tl-focus')];
    check('focus-count', blocks.length === 3, blocks.length);
    const blockOf = (name) => blocks.find(b => (b.textContent || '').includes(name));

    const paused = blockOf('数学作业');
    const short = blockOf('十分钟速记');
    const inferred = blockOf('旧记录推断');
    check('paused-block', !!paused, '');
    check('short-block', !!short, '');
    check('inferred-block', !!inferred, '');

    const pause = paused && paused.querySelector('.tl-pause');
    const pauseHeight = pause ? pause.getBoundingClientRect().height : 0;
    const pauseOffset = pause && paused ? pause.getBoundingClientRect().top - paused.getBoundingClientRect().top : -1;
    check('paused-band-color', !!pause, pause && getComputedStyle(pause).backgroundImage);
    check('paused-band-inside', pauseOffset >= 8 && pauseOffset <= 12, pauseOffset);

    check('paused-band-tall', pauseHeight > 200, pauseHeight);
    check('paused-block-tall', paused ? paused.getBoundingClientRect().height > 250 : false, paused && paused.getBoundingClientRect().height);
    check('paused-meta', (paused && paused.textContent || '').includes('暂停 4 小时 27 分'), paused && paused.textContent);
    const pauseLabel = pause && pause.querySelector('.tl-pause-label');
    check('paused-label', !!pauseLabel && pauseLabel.textContent.includes('4 小时 27 分'), pauseLabel && pauseLabel.textContent);

    const shortHeight = short ? short.getBoundingClientRect().height : 0;
    check('ten-minute-height', shortHeight >= 27 && shortHeight <= 31, shortHeight);
    check('ten-minute-no-pause', !short || !short.querySelector('.tl-pause'), short && short.className);
    check('inferred-pause', !!inferred && !!inferred.querySelector('.tl-pause.is-inferred'), inferred && inferred.className);
    const inferredLabel = inferred && inferred.querySelector('.tl-pause-label');
    check('inferred-label', !!inferredLabel && inferredLabel.textContent.includes('50 分钟'), inferredLabel && inferredLabel.textContent);

    // 点专注块：只能写心得，没有删除按钮（时间轴改成双击才编辑）
    if (paused) {
      paused.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      await sleep(280);
      const editor = document.querySelector('.tl-editor:not([hidden])');
      const memo = editor && editor.querySelector('.tl-focus-memo');
      check('focus-editor-open', !!editor, '');
      check('focus-editor-memo', !!memo, '');
      check('focus-editor-no-delete', !!editor && !editor.querySelector('.btn-danger'), editor && editor.textContent);
      check('focus-editor-focused', !!memo && document.activeElement === memo, document.activeElement && document.activeElement.className);
      if (memo) {
        memo.value = '先推完公式，再回看第 3 步的边界条件。\n下次把草稿留在这条记录里。';
        memo.dispatchEvent(new Event('input', { bubbles: true }));
        editor.querySelector('.tl-editor-actions .btn-primary').click();
        await sleep(500);
      }
      const saved = (store.get().sessions || []).find(s => s.id === 'qa-r69-paused');
      check('focus-memo-persisted', !!saved && saved.memo.includes('边界条件') && saved.memo.includes('\n'), saved && saved.memo);
      const block2 = [...document.querySelectorAll('.tl-stage .tl-block.tl-focus')].find(b => (b.textContent || '').includes('数学作业'));
      check('focus-memo-visible', !!block2 && !!block2.querySelector('.tl-block-memo'),
        block2 && block2.querySelector('.tl-block-memo') && block2.querySelector('.tl-block-memo').textContent);
      check('focus-memo-class', !!block2 && block2.classList.contains('has-memo'), block2 && block2.className);
      check('focus-memo-tooltip', !!block2 && block2.title.includes('心得：'), block2 && block2.title);
    }

    // 便签仍然保留删除能力
    const note = document.querySelector('.tl-block.tl-note');
    if (note) {
      note.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      await sleep(260);
      const ed = document.querySelector('.tl-editor:not([hidden])');
      check('note-still-deletable', !!ed && !!ed.querySelector('.btn-danger'), ed && ed.textContent);
      const close = ed && ed.querySelector('.tl-editor-close');
      if (close) close.click();
      await sleep(120);
    }

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()

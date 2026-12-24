/* -89 专项（界面部分）：循环次数允许填 1，文案说明「1 = 只跑一轮」。
   专注页节奏摘要、节奏设置输入框、任务编辑弹窗的循环次数输入框与说明都要对得上。 */
(async () => {
  const { store, registry, timer } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };

  try {
    timer.terminate();
    store.replace({
      tasks: [{ id: 'qa-ui-task', title: '界面测试', tag: '其他', done: false, roundsPerLong: 1, estPomodoros: 5, createdAt: Date.now() }],
      sessions: [],
      settings: { timer: { roundsPerLong: 1, focusMin: 25, breakMin: 5, longBreakMin: 15 } },
    }, 'qa-r89-ui');
    await sleep(120);

    registry.activate('pomodoro');
    await sleep(500);
    const summary = document.querySelector('[data-ref="rhythmSummary"]');
    check('ui-summary-single', !!summary && summary.textContent.includes('不循环'), summary && summary.textContent);

    const rhythmBody = document.querySelector('[data-ref="rhythmBody"]');
    const inputs = rhythmBody ? [...rhythmBody.querySelectorAll('input[type="number"]')] : [];
    const roundsInput = inputs.find((i) => i.max === '10');
    check('ui-rounds-min-1', !!roundsInput && roundsInput.min === '1', roundsInput && { min: roundsInput.min, max: roundsInput.max });
    check('ui-rounds-value-1', !!roundsInput && roundsInput.value === '1', roundsInput && roundsInput.value);
    const roundLabel = roundsInput && roundsInput.parentNode;
    check('ui-rounds-label', !!roundLabel && /循环次数/.test(roundLabel.textContent), roundLabel && roundLabel.textContent.trim());
    check('ui-hint-single', !!rhythmBody && /1 = 只跑一轮/.test(rhythmBody.textContent), rhythmBody && rhythmBody.textContent.slice(0, 200));

    registry.activate('tasks');
    await sleep(600);
    const row = document.querySelector('.task-row[data-id="qa-ui-task"]');
    const meta = row && row.querySelector('.task-rhythm');
    check('ui-task-meta-single', !!meta && meta.textContent.includes('只跑一轮'), meta && meta.textContent);

    // 任务行进度改成「目标 0/5 个番茄」，不再出现「本周已」
    const prog = row && row.querySelector('.meta-progress');
    check('ui-task-progress-target', !!prog && /^目标 0\/5 个番茄/.test(prog.textContent), prog && prog.textContent);
    check('ui-task-progress-no-week', !!prog && !/本周/.test(prog.textContent), prog && prog.textContent);

    const editBtn = row && row.querySelector('[data-act="edit"]');
    check('ui-task-edit-entry', !!editBtn, editBtn && editBtn.dataset.act);
    if (editBtn) {
      editBtn.click();
      await sleep(400);
      const dialog = document.querySelector('.task-edit-form');
      const rounds = dialog ? [...dialog.querySelectorAll('input[type="number"]')].find((i) => i.max === '10') : null;
      check('ui-task-rounds-min-1', !!rounds && rounds.min === '1', rounds && { min: rounds.min, value: rounds.value });
      check('ui-task-rounds-value', !!rounds && rounds.value === '1', rounds && rounds.value);
      const label = rounds && rounds.closest('label');
      check('ui-task-rounds-label-copy', !!label && /循环次数/.test(label.textContent), label && label.textContent.trim());
      check('ui-task-rounds-placeholder', !!rounds && /1 = 只跑一轮/.test(rounds.placeholder), rounds && rounds.placeholder);
      const note = document.querySelector('.task-edit-note');
      check('ui-task-hint-single', !!note && /填 1 = 只跑一轮/.test(note.textContent), note && note.textContent.slice(0, 120));

      // 两列对齐：标签都单行，输入框顶边 / 高度一致（之前长标签折行把右侧输入框推低了）
      const focusInput = dialog ? [...dialog.querySelectorAll('input[type="number"]')].find((i) => i.max === '999') : null;
      const rows = [focusInput, rounds].filter(Boolean).map((i) => {
        const lab = i.closest('label');
        const l = lab ? lab.querySelector('.task-edit-label') : null;
        return {
          input: i.getBoundingClientRect(),
          labelH: l ? Math.round(l.getBoundingClientRect().height) : 0,
        };
      });
      check('ui-task-two-cols', rows.length === 2, rows.length);
      if (rows.length === 2) {
        check('ui-task-input-top-aligned', Math.abs(rows[0].input.top - rows[1].input.top) <= 1,
          { left: rows[0].input.top, right: rows[1].input.top });
        check('ui-task-input-height-equal', Math.abs(rows[0].input.height - rows[1].input.height) <= 1,
          { left: rows[0].input.height, right: rows[1].input.height });
        check('ui-task-labels-one-line', rows[0].labelH === rows[1].labelH && rows[1].labelH <= 24,
          { left: rows[0].labelH, right: rows[1].labelH });
      }
      const cancel = dialog && [...dialog.parentNode.querySelectorAll('button')].find((b) => b.textContent === '取消');
      if (cancel) cancel.click();
      await sleep(150);
    }

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  } finally {
    timer.terminate();
  }
  return out;
})()

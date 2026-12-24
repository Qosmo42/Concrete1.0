/* 第二轮运行时回归：
   1) confirmDialog 遮罩点击不会因为一次内部 mousedown 失效；
   2) 焦点在“取消”时按 Enter 走取消，不误确认危险操作；promptDialog 同样；
   3) promptDialog 支持遮罩点击取消；
   4) 非法日历日期被 model 拒绝，合法闰日保留；
   5) pomodoro 的 timer:tick 只走轻量渲染，不重建任务下拉。
*/
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const host = document.getElementById('dialog-host');

  try {
    const dom = await import('./core/dom.js');
    const confirmDialog = dom.confirmDialog;
    const promptDialog = dom.promptDialog;

    // 1) 先在弹窗内部按一次鼠标，再点遮罩：仍然应该取消
    {
      const p = confirmDialog({ title: 'QA 遮罩', body: '先内部点击，再点遮罩', danger: true });
      await sleep(80);
      const dlg = host.querySelector('.dialog');
      if (dlg) dlg.querySelector('h3').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await sleep(20);
      host.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      const r = await p;
      check('confirm-backdrop-after-inner-click', r === false, r);
    }

    // 2) 焦点在取消按钮时 Enter = 取消
    {
      const p = confirmDialog({ title: 'QA 键盘取消', body: '危险操作', danger: true });
      await sleep(80);
      const cancel = host.querySelector('.dialog-actions .btn-ghost');
      if (cancel) cancel.focus();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      const r = await p;
      check('confirm-enter-on-cancel', r === false, r);
    }

    // 3) 焦点在确定按钮时 Enter = 确认
    {
      const p = confirmDialog({ title: 'QA 键盘确认', body: '确认操作' });
      await sleep(80);
      const ok = host.querySelector('.dialog-actions .btn-primary');
      if (ok) ok.focus();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      const r = await p;
      check('confirm-enter-on-ok', r === true, r);
    }

    // 4) promptDialog：遮罩点击取消
    {
      const p = promptDialog({ title: 'QA 输入遮罩', value: '保留我' });
      await sleep(100);
      const input = host.querySelector('input');
      if (input) input.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      host.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      const r = await p;
      check('prompt-backdrop', r === null, r);
    }

    // 5) promptDialog：焦点在取消时 Enter 不能提交输入
    {
      const p = promptDialog({ title: 'QA 输入取消', value: '不该提交' });
      await sleep(100);
      const cancel = host.querySelector('.dialog-actions .btn-ghost');
      if (cancel) cancel.focus();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      const r = await p;
      check('prompt-enter-on-cancel', r === null, r);
    }

    // 6) promptDialog：输入框里 Enter 仍然提交
    {
      const p = promptDialog({ title: 'QA 输入提交', value: '' });
      await sleep(100);
      const input = host.querySelector('input');
      if (input) {
        input.value = 'abc';
        input.focus();
      }
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      const r = await p;
      check('prompt-enter-submit', r === 'abc', r);
    }

    // 7) 日历合法性：2026-02-31 / 2026-13-99 必须拒绝，2024-02-29 保留
    {
      const model = await import('./core/model.js');
      const bad = model.makeDeadline({ title: 'bad', date: '2026-02-31' });
      const bad2 = model.makeDeadline({ title: 'bad2', date: '2026-13-99' });
      const leap = model.makeDeadline({ title: 'leap', date: '2024-02-29' });
      check('deadline-invalid-day', bad === null, bad && bad.date);
      check('deadline-invalid-month', bad2 === null, bad2 && bad2.date);
      check('deadline-leap-day', leap && leap.date === '2024-02-29', leap && leap.date);

      const task = model.makeTask({ title: 'plan', planDate: '2026-02-31' });
      check('task-invalid-plan-date', task && task.planDate === null, task && task.planDate);

      const normalized = model.normalizeData({
        diary: {
          '2026-02-31': { mood: '🙂', note: 'bad' },
          '2026-02-28': { mood: '🙂', note: 'good' },
        },
        garden: { gift: { lastDate: '2026-02-31', lastKind: 'none' } },
      });
      check('diary-invalid-key', !normalized.data.diary['2026-02-31'] && !!normalized.data.diary['2026-02-28'], Object.keys(normalized.data.diary));
      check('gift-invalid-last-date', normalized.data.garden.gift.lastDate === '', normalized.data.garden.gift.lastDate);
    }

    // 8) tick 不重建任务下拉
    {
      const { registry, bus } = window.__ff;
      await registry.activate('pomodoro');
      for (let i = 0; i < 40; i++) {
        if (document.querySelector('[data-ref="taskSelect"]')) break;
        await sleep(120);
      }
      const before = document.querySelector('[data-ref="taskSelect"]');
      check('pomodoro-select-present', !!before, !!before);
      if (before) {
        bus.emit('timer:tick', {});
        await sleep(80);
        const after = document.querySelector('[data-ref="taskSelect"]');
        check('pomodoro-tick-keeps-select', after === before, !!after);
      }
    }

    out.ok = out.errors.length === 0;
  } catch (e) {
    out.error = e && e.message ? e.message : String(e);
  }
  return out;
})()

/* -125 工具改造专项：Lab P1 下线、计数器迁到小工具、多等待闹钟增删暂停与持久化。 */
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const waitFor = async (fn, timeout = 12000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(120);
    }
    return null;
  };
  const pageOf = () => {
    const roots = [...document.querySelectorAll('#page-host > .page-host')].filter(x => !x.classList.contains('page-keepalive'));
    return roots.length ? roots[roots.length - 1].querySelector('.page') : null;
  };

  try {
    await waitFor(() => window.__ff && window.__ff.registry, 12000);
    const { store, registry } = window.__ff;
    registry.activate('pomodoro');
    await sleep(400);
    store.replace({}, 'qa-r125-reset');
    await sleep(1600);

    registry.activate('pomodoro');
    await sleep(900);
    const pomo = await waitFor(() => pageOf() && pageOf().classList.contains('pomo-page') ? pageOf() : null, 8000);
    check('pomodoro-mounted', !!pomo, !!pomo);
    if (!pomo) throw new Error('pomodoro page not mounted');

    const text = pomo.textContent || '';
    check('lab-p1-gone', !/LAB\s*P1|实验流程模板|实验记录|仪器占用看板/i.test(text), text.match(/LAB\s*P1|实验流程模板|实验记录|仪器占用看板/i)?.[0] || '');
    check('lab-data-gone', !('lab' in (store.get().tools || {})), Object.keys(store.get().tools || {}));
    check('counter-not-in-pomodoro', !pomo.querySelector('.tools-counter') && !Array.from(pomo.querySelectorAll('.pomo-tools .card-title')).some(x => x.textContent.includes('计数器')), '');
    check('wait-card', !!pomo.querySelector('.pomo-tools'), !!pomo.querySelector('.pomo-tools'));

    let waits = () => (store.get().tools && store.get().tools.waits) || [];
    check('wait-default-one', waits().length === 1, waits().length);
    const nameInput = pomo.querySelector('.tools-name');
    const minInput = pomo.querySelector('.tools-min');
    const addWait = async (name, min) => {
      nameInput.value = name;
      minInput.value = String(min);
      pomo.querySelector('.tools-add-btn').click();
      await sleep(650);
    };
    await addWait('水浴', 1);
    await addWait('离心', 2);
    check('wait-multi-added', waits().length === 3, waits().map(w => w.name));
    check('wait-multi-dom', pomo.querySelectorAll('.tools-wait-item').length === 3, pomo.querySelectorAll('.tools-wait-item').length);
    check('wait-multi-running', waits().filter(w => w.status === 'running').length === 2 && waits()[0].status === 'idle', waits().map(w => w.status));

    await sleep(1200);
    let rows = pomo.querySelectorAll('.tools-wait-item');
    rows[1].querySelector('.tools-item-toggle').click();
    await sleep(500);
    check('wait-pause-status', waits()[1].status === 'paused', waits()[1].status);
    check('wait-pause-base', waits()[1].baseMs >= 1000, waits()[1].baseMs);
    rows = pomo.querySelectorAll('.tools-wait-item');
    check('wait-pause-ui', rows[1].classList.contains('is-paused') && rows[1].querySelector('.tools-item-toggle').textContent.includes('继续'),
      [rows[1].className, rows[1].querySelector('.tools-item-toggle').textContent]);

    rows[1].querySelector('.tools-item-toggle').click();
    await sleep(500);
    check('wait-resume-status', waits()[1].status === 'running', waits()[1].status);

    rows = pomo.querySelectorAll('.tools-wait-item');
    rows[2].querySelector('.tools-item-del').click();
    await sleep(250);
    const dialog = document.querySelector('#dialog-host .dialog');
    check('wait-delete-confirm', !!dialog, !!dialog);
    dialog && dialog.querySelector('.btn-danger')?.click();
    await sleep(600);
    check('wait-delete-saved', waits().length === 2 && !waits().some(w => w.name === '离心'), waits().map(w => w.name));
    check('wait-delete-dom', pomo.querySelectorAll('.tools-wait-item').length === 2, pomo.querySelectorAll('.tools-wait-item').length);

    // 切走再回来，列表和运行状态仍在
    registry.activate('tasks');
    await sleep(500);
    registry.activate('pomodoro');
    await sleep(900);
    const pomo2 = await waitFor(() => pageOf() && pageOf().classList.contains('pomo-page') ? pageOf() : null, 8000);
    check('wait-remount-kept', !!pomo2 && pomo2.querySelectorAll('.tools-wait-item').length === 2, pomo2 && pomo2.querySelectorAll('.tools-wait-item').length);
    check('wait-remount-running', waits().filter(w => w.status === 'running').length === 1 && waits()[0].status === 'idle', waits().map(w => w.status));

    // 两个闹钟同时到点：合并成一次结束处理，横幅显示总数；关掉声音避免 QA 真响
    store.commit('qa-r125-due', (d) => {
      d.settings.timer.sound = false;
      d.settings.timer.notify = false;
      for (const w of d.tools.waits) {
        w.status = 'running';
        w.targetMs = 300;
        w.baseMs = 0;
        w.startedAt = Date.now() - 1000;
        w.doneAt = 0;
      }
    });
    await sleep(1600);
    check('wait-multi-due-done', waits().length === 2 && waits().every(w => w.status === 'done'), waits().map(w => [w.status, w.doneAt]));
    const banner = pomo2 && pomo2.querySelector('.tools-alarm-banner');
    check('wait-multi-due-banner', !!banner && !banner.hidden && banner.textContent.includes('2 个等待结束'),
      banner && [banner.hidden, banner.textContent.trim()]);
    if (banner) banner.click();
    await sleep(300);
    check('wait-multi-due-dismiss', banner.hidden, banner.hidden);

    // 小工具页：计数器
    registry.activate('toolkit');
    await sleep(900);
    const toolkit = await waitFor(() => pageOf() && pageOf().classList.contains('toolkit-page') ? pageOf() : null, 8000);
    check('toolkit-mounted', !!toolkit, !!toolkit);
    if (!toolkit) throw new Error('toolkit page not mounted');
    const card = toolkit.querySelector('.tool-counter-card');
    const num = card && card.querySelector('.tool-counter-num');
    check('counter-after-double', card && card.previousElementSibling
      && !!card.previousElementSibling.querySelector('[data-ref="doubleBtn"]'), card && card.className);
    check('counter-zero', num && num.textContent.trim() === '0', num && num.textContent);
    card.querySelector('.tool-counter-add').click();
    await sleep(200);
    card.querySelector('.tool-counter-add').click();
    await sleep(450);
    check('counter-add-two', num.textContent.trim() === '2' && store.get().tools.counter.value === 2,
      [num.textContent, store.get().tools.counter.value]);
    card.querySelector('.tool-counter-minus').click();
    await sleep(450);
    check('counter-minus', num.textContent.trim() === '1' && store.get().tools.counter.value === 1,
      [num.textContent, store.get().tools.counter.value]);
    card.querySelector('.tool-counter-clear').click();
    await sleep(250);
    const clearDialog = document.querySelector('#dialog-host .dialog');
    check('counter-clear-confirm', !!clearDialog, !!clearDialog);
    clearDialog && clearDialog.querySelector('.btn-danger')?.click();
    await sleep(500);
    check('counter-cleared', num.textContent.trim() === '0' && store.get().tools.counter.value === 0,
      [num.textContent, store.get().tools.counter.value]);

    // 重挂小工具页，计数器仍从存档读回
    registry.activate('pomodoro');
    await sleep(400);
    registry.activate('toolkit');
    await sleep(900);
    const toolkit2 = await waitFor(() => pageOf() && pageOf().classList.contains('toolkit-page') ? pageOf() : null, 8000);
    check('counter-remount', !!toolkit2 && toolkit2.querySelector('.tool-counter-num').textContent.trim() === '0',
      toolkit2 && toolkit2.querySelector('.tool-counter-num').textContent);
    check('counter-not-focus-page', !document.querySelector('.pomo-page .tool-counter-card'), '');

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()

/* 弹窗类按钮审计：任务编辑、便签编辑、倒数日修改、专注补记、周报分享、数据备份。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const frame = () => new Promise(r => requestAnimationFrame(() => r()));
  const out = { ok: false, clicks: [], errors: [] };
  const now = () => performance.now();
  const ms = (v) => Math.round(v * 10) / 10;

  function base(mut) {
    store.replace({}, 'qa-modal-reset');
    store.commit('qa:seed', (d) => {
      d.tasks = [{
        id: 'qa_task_perf', title: '性能审计任务', tag: '默认', estPomodoros: 2, focusMin: 0,
        roundsPerLong: 0, done: false, createdAt: Date.now(), doneAt: 0, planDate: '',
        note: '', templateId: '', templateDate: '',
      }];
      d.notes = [{ id: 'qa_note_perf', text: '性能审计便签', pinned: false, createdAt: Date.now(), updatedAt: Date.now() }];
      d.deadlines = [{ id: 'qa_ddl_perf', title: '性能审计日期', date: '2026-12-01', endDate: '', note: '', annual: false, createdAt: Date.now() }];
      if (mut) mut(d);
    });
  }

  async function go(id, wait) {
    registry.activate(id);
    await sleep(wait || 900);
    return [...document.querySelectorAll('#page-host > .page-host')].filter(x => !x.classList.contains('page-keepalive')).pop();
  }
  async function hit(root, selector, label) {
    const btn = root && root.querySelector(selector);
    if (!btn) { out.errors.push(label + ' missing ' + selector); return; }
    const t0 = now(); btn.click(); const t1 = now();
    await frame();
    out.clicks.push({ label, syncMs: ms(t1 - t0), frameMs: ms(now() - t0), dialog: !document.getElementById('dialog-host')?.hidden });
    await sleep(160);
  }

  try {
    base();
    await sleep(1600);

    let root = await go('tasks', 1000);
    await hit(root, '.task-row [data-act="edit"]', '任务-编辑设置弹窗');
    document.querySelector('#dialog-host .btn')?.click();
    await sleep(200);

    root = await go('notes', 900);
    await hit(root, '[data-act="edit"]', '便签-编辑弹窗');
    document.querySelector('#dialog-host .btn-ghost')?.click();
    await sleep(200);

    root = await go('ddl', 900);
    await hit(root, '[data-act="edit"]', '倒数日-修改弹窗');
    document.querySelector('#dialog-host .btn-ghost')?.click();
    await sleep(200);

    root = await go('pomodoro', 1000);
    await hit(root, '[data-ref="manualAdd"]', '专注-补记弹窗');
    document.querySelector('[data-ref="logCancel"]')?.click();
    await sleep(200);

    root = await go('weekly', 900);
    await hit(root, '[data-act="share"]', '周报-分享卡弹窗');
    document.querySelector('.share-mask, .share-close')?.click();
    await sleep(200);

    root = await go('settings', 1000);
    await hit(root, '[data-ref="backupNow"]', '设置-立即备份');
    await sleep(500);

    out.ok = out.errors.length === 0;
  } catch (e) {
    out.error = e && e.stack ? e.stack : String(e);
  }
  return out;
})()

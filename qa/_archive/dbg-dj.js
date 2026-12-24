(async () => {
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const { store, registry } = window.__ff;
  const out = {};

  function click(elm) {
    if (!elm) return false;
    elm.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    return true;
  }

  // ---- 便签模块 ----
  registry.activate('notes');
  await wait(250);
  out.page = !!document.querySelector('.notes-page');
  out.inputExists = !!document.querySelector('.note-input');
  const input = document.querySelector('.note-input');
  input.value = '第一条便签：读文献记下的问题';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  click(document.querySelector('.note-add-card .btn-primary'));
  await wait(250);
  out.afterAdd = {
    storeNotes: (store.get().notes || []).length,
    cards: document.querySelectorAll('.note-card').length,
    hint: document.querySelector('.note-hint') ? document.querySelector('.note-hint').textContent : null,
    summary: document.querySelector('[data-ref="summary"]') ? document.querySelector('[data-ref="summary"]').textContent : null,
  };

  // 置顶
  const pinBtn = document.querySelector('.note-card [data-act="pin"]');
  click(pinBtn);
  await wait(150);
  out.pinned = document.querySelector('.note-card.is-pinned') ? true : false;

  // 搜索过滤
  const search = document.querySelector('.note-search');
  search.value = '不存在的词';
  search.dispatchEvent(new Event('input', { bubbles: true }));
  await wait(120);
  out.searchEmpty = !document.querySelector('.note-card') && !!document.querySelector('.empty');
  search.value = '第一条';
  search.dispatchEvent(new Event('input', { bubbles: true }));
  await wait(120);
  out.searchHit = document.querySelectorAll('.note-card').length;

  // 多行编辑：Ctrl+Enter 保存
  click(document.querySelector('.note-card [data-act="edit"]'));
  await wait(200);
  const ta = document.querySelector('.dialog-textarea');
  out.editDialog = !!ta;
  if (ta) {
    ta.value = '第一条便签\n第二行：补一个实验对照';
    const ev = new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true });
    document.dispatchEvent(ev);
    await wait(180);
    out.edited = (store.get().notes || [])[0];
  }
  out.dialogClosed = document.getElementById('dialog-host').hidden;

  // ---- 任务进度 ----
  store.commit('qa:task', (d) => {
    d.tasks.unshift({ id: 'qa-dj', title: '写测试章节', tag: '论文', estPomodoros: 2, done: false, createdAt: Date.now() });
    d.sessions.push({
      id: 's-dj', kind: 'focus', start: Date.now() - 3600 * 1000, end: Date.now() - 3000 * 1000,
      min: 25, completed: true, taskId: 'qa-dj', taskTitle: '写测试章节',
    });
  });
  registry.activate('tasks');
  await wait(250);
  const row = document.querySelector('.task-row[data-id="qa-dj"]');
  out.taskRow = {
    found: !!row,
    title: row && row.querySelector('.task-title') ? row.querySelector('.task-title').textContent : null,
    meta: row && row.querySelector('.meta-progress') ? row.querySelector('.meta-progress').textContent : null,
    addEstExists: !!document.querySelector('.add-est'),
  };

  // ---- 统计按任务环图 ----
  registry.activate('stats');
  await wait(300);
  click(document.querySelector('[data-gp="task"]'));
  await wait(300);
  out.donut = {
    title: document.querySelector('[data-ref="donutTitle"]') ? document.querySelector('[data-ref="donutTitle"]').textContent : null,
    segs: document.querySelectorAll('.donut-seg').length,
    legend: document.querySelectorAll('.donut-row').length,
    firstLegend: document.querySelector('.donut-row .donut-name') ? document.querySelector('.donut-row .donut-name').textContent : null,
    groupActive: document.querySelector('[data-gp="task"].is-active') ? true : false,
  };

  // ---- 设置页：备份状态 + 更新日志 + 引导 ----
  registry.activate('settings');
  await wait(400);
  out.settings = {
    logs: document.querySelectorAll('.log-entry').length,
    backupRow: document.querySelector('.backup-row') ? true : false,
    backupText: document.querySelector('[data-ref="backupText"]') ? document.querySelector('[data-ref="backupText"]').textContent : null,
    hotkeysFunc: typeof window.ff.setHotkeys,
  };
  // 重新打开引导
  click(document.querySelector('.set-row button.btn-ghost'));
  await wait(200);
  out.guide = {
    shown: !!document.querySelector('.guide-dialog'),
    steps: document.querySelectorAll('.guide-dot').length,
    title: document.querySelector('.guide-text h3') ? document.querySelector('.guide-text h3').textContent : null,
  };
  if (document.querySelector('.guide-dialog')) {
    const next = document.querySelector('.guide-actions .btn-primary');
    for (let i = 0; i < 3; i++) { click(next); await wait(120); }
    out.guide.closed = document.getElementById('dialog-host').hidden;
  }

  // 备份接口（只读状态，不实际点按钮）
  try {
    out.backupStatus = await window.ff.backupStatus();
  } catch (e) { out.backupStatus = 'err:' + e.message; }

  return out;
})();

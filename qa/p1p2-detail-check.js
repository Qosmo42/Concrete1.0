(async () => {
  const ff = window.__ff;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const now = Date.now();
  const today = (() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })();
  const mkTask = (id, title, done, doneAt) => ({
    id, title, tag: '论文', estPomodoros: 1, focusMin: 0, roundsPerLong: 0,
    done: !!done, createdAt: now - 5 * 86400000, doneAt: doneAt || null,
    note: '', templateId: null, templateDate: null,
  });

  // ---------- 1. 已完成归档：近 7 天筛选 + 批量撤销 ----------
  ff.store.commit('qa:detail-archive', (d) => {
    d.tasks = [
      mkTask('qa-detail-today', '今天完成的图', true, now - 3600000),
      mkTask('qa-detail-5d', '五天前完成的稿', true, now - 5 * 86400000),
      mkTask('qa-detail-40d', '四十天前完成的作业', true, now - 40 * 86400000),
    ];
    d.taskTemplates = [];
    d.settings.ui.taskFilter = 'done';
    d.settings.ui.taskDoneRange = 'all';
  });
  ff.registry.activate('tasks');
  await wait(450);
  document.querySelector('[data-ref="filter"] button[data-f="done"]')?.click();
  await wait(250);

  const range = document.querySelector('[data-ref="doneRange"]');
  range.value = '7';
  range.dispatchEvent(new Event('input', { bubbles: true }));
  range.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(350);
  const rows7 = Array.from(document.querySelectorAll('.task-row.is-done .task-title')).map(n => n.textContent);
  const undoText7 = document.querySelector('[data-ref="doneUndo"]')?.textContent || '';
  const archiveState = {
    select: range.value,
    stored: ff.store.get().settings.ui.taskDoneRange,
    visible: ff.store.get().tasks.filter(t => t.done).length,
    times: ff.store.get().tasks.filter(t => t.done).map(t => Math.round((now - t.doneAt) / 86400000)),
    labels: Array.from(document.querySelectorAll('.task-group-label')).map(n => n.textContent),
  };

  document.querySelector('[data-ref="doneUndo"]')?.click();
  await wait(250);
  document.querySelector('#dialog-host .dialog .btn-danger')?.click();
  await wait(300);
  const afterUndo = ff.store.get().tasks.filter(t => t.done).length;

  // ---------- 2. 重复任务：跳过 / 恢复 + 下次生成文案 ----------
  ff.store.commit('qa:detail-template', (d) => {
    d.tasks = [];
    d.taskTemplates = [{
      id: 'qa-detail-tpl', title: '每天读文献', tag: '论文', estPomodoros: 2,
      repeat: 'daily', weekday: 1, enabled: true,
      createdAt: now, lastSpawnKey: '', skipKey: '',
    }];
    d.settings.ui.taskFilter = 'all';
    d.settings.ui.taskDoneRange = 'all';
  });
  await wait(350);
  document.querySelector('[data-ref="filter"] button[data-f="all"]')?.click();
  await wait(200);
  const metaBefore = document.querySelector('.template-meta')?.textContent || '';
  document.querySelector('.template-skip')?.click();
  await wait(300);
  const skippedKey = ff.store.get().taskTemplates[0]?.skipKey;
  const skippedMeta = document.querySelector('.template-meta')?.textContent || '';
  const skippedTasks = ff.store.get().tasks.length;

  document.querySelector('.template-skip')?.click();
  await wait(350);
  const restoredTasks = ff.store.get().tasks.length;
  const restoredMeta = document.querySelector('.template-meta')?.textContent || '';

  // ---------- 3. 任务编辑弹窗：Tab 焦点陷阱 + Esc 关闭 ----------
  const rowTask = ff.store.get().tasks.find(t => !t.done);
  const editBtn = rowTask ? document.querySelector('.task-row[data-id="' + rowTask.id + '"] [data-act="edit"]') : null;
  editBtn?.click();
  await wait(350);
  const host = document.getElementById('dialog-host');
  const titleInput = host?.querySelector('input[placeholder="任务标题"]');
  const saveBtn = host?.querySelector('.btn-primary');
  saveBtn?.focus();
  const activeBefore = document.activeElement ? (document.activeElement.tagName + '.' + document.activeElement.className) : 'none';
  const focusState = {
    hostHidden: host?.hidden,
    titleFound: !!titleInput,
    saveFound: !!saveBtn,
    titleRects: titleInput ? titleInput.getClientRects().length : -1,
    saveRects: saveBtn ? saveBtn.getClientRects().length : -1,
    activeBefore,
  };
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
  const tabWrapToFirst = document.activeElement === titleInput;
  const activeAfterTab = document.activeElement ? (document.activeElement.tagName + '.' + document.activeElement.className) : 'none';
  titleInput?.focus();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }));
  const shiftTabWrapToLast = document.activeElement === saveBtn;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await wait(120);
  const dialogClosed = !!host?.hidden;

  // ---------- 4. 备份恢复：数量预览 + 保留当前页面与筛选 ----------
  ff.store.commit('qa:detail-before-restore', (d) => {
    d.settings.ui.lastPage = 'settings';
    d.settings.ui.taskFilter = 'all';
    d.settings.ui.taskTag = '论文';
    d.settings.ui.taskDoneRange = '30';
  });
  ff.registry.activate('settings');
  await wait(450);
  const importBtn = Array.from(document.querySelectorAll('.set-actions button'))
    .find(b => (b.textContent || '').includes('从备份恢复'));
  importBtn?.click();
  await wait(1500);
  const confirmText = document.querySelector('#dialog-host .dialog')?.textContent || '';
  document.querySelector('#dialog-host .dialog .btn-danger')?.click();
  await wait(700);
  const afterRestore = {
    page: ff.registry.activeId,
    filter: ff.store.get().settings.ui.taskFilter,
    tag: ff.store.get().settings.ui.taskTag,
    range: ff.store.get().settings.ui.taskDoneRange,
    tasks: ff.store.get().tasks.length,
    sessions: ff.store.get().sessions.length,
    deadlines: ff.store.get().deadlines.length,
    notes: ff.store.get().notes.length,
    collection: ff.store.get().garden.collection.length,
  };

  return {
    ok: rows7.length === 2
      && undoText7.includes('2')
      && afterUndo === 1
      && metaBefore.includes('下次 今天')
      && skippedKey === today
      && skippedMeta.includes('今天已跳过')
      && skippedMeta.includes('下次 明天')
      && skippedTasks === 0
      && restoredTasks === 1
      && restoredMeta.includes('今天待完成')
      && tabWrapToFirst && shiftTabWrapToLast && dialogClosed
      && confirmText.includes('任务 2 条')
      && confirmText.includes('专注记录 1 条')
      && confirmText.includes('倒数日 1 条')
      && confirmText.includes('便签 1 条')
      && confirmText.includes('植物 2 株')
      && confirmText.includes('恢复后当前页面和筛选会保留')
      && afterRestore.page === 'settings'
      && afterRestore.filter === 'all'
      && afterRestore.tag === '论文'
      && afterRestore.range === '30'
      && afterRestore.tasks === 2
      && afterRestore.sessions === 1
      && afterRestore.deadlines === 1
      && afterRestore.notes === 1
      && afterRestore.collection === 2,
    archive: { rows7, undoText7, afterUndo, archiveState },
    template: { metaBefore, skippedKey, skippedMeta, skippedTasks, restoredTasks, restoredMeta },
    dialog: { tabWrapToFirst, shiftTabWrapToLast, dialogClosed, focusState, activeAfterTab },
    backup: { confirmText, afterRestore },
  };
})()

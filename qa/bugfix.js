// 本轮 bug 修复的专项回归：标签筛选空态、专注页任务下拉完整、重复任务结转同步字段
(async () => {
  const R = {};
  const { store, registry, templates } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const localDate = () => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  };
  const original = JSON.parse(JSON.stringify(store.get()));
  const now = Date.now();
  const mk = (id, title, tag, done) => ({
    id, title, tag, estPomodoros: 0, done, createdAt: now - 60000,
    doneAt: done ? now : null, note: '', templateId: null, templateDate: null,
  });

  try {
    // 1) 标签下只有已完成任务：不应误报“今天的任务都完成了”
    const data = JSON.parse(JSON.stringify(original));
    data.tasks = [
      mk('qa_done', '只完成的任务', 'QA完成标签', true),
      mk('qa_open', '进行中的任务', 'QA其它标签', false),
    ];
    data.taskTemplates = [];
    data.sessions = [];
    store.replace(data, 'qa-bugfix');
    registry.activate('tasks');
    await sleep(500);

    const tagChip = document.querySelector('.tag-filter button[data-tag="QA完成标签"]');
    if (tagChip) tagChip.click();
    await sleep(250);
    const empty = document.querySelector('.tasks-page .empty, .page.tasks-page .empty') || document.querySelector('.empty');
    R.tagEmpty = {
      title: empty ? (empty.querySelector('strong') || {}).textContent : null,
      desc: empty ? (Array.from(empty.children).pop() || {}).textContent : null,
      rowCount: document.querySelectorAll('.task-row').length,
    };

    // 2) 搜索无结果时仍是“没有匹配的任务”
    const search = document.querySelector('[data-ref="search"]');
    if (search) {
      search.value = 'zzz-no-match';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(250);
    }
    const empty2 = document.querySelector('.empty');
    R.queryEmpty = { title: empty2 ? (empty2.querySelector('strong') || {}).textContent : null };

    // 3) 超过 40 个未完成任务时，专注页下拉不能只显示前 40 个
    const many = JSON.parse(JSON.stringify(original));
    many.tasks = Array.from({ length: 45 }, (_, i) => mk('qa_many_' + i, '任务 ' + (i + 1), 'QA批量', false));
    many.taskTemplates = [];
    many.sessions = [];
    store.replace(many, 'qa-bugfix-many');
    registry.activate('pomodoro');
    await sleep(500);
    const sel = document.querySelector('[data-ref="taskSelect"]');
    R.pomoSelect = {
      options: sel ? sel.options.length : null,
      hasFortyFifth: sel ? Array.from(sel.options).some(o => o.value === 'qa_many_44') : null,
      first: sel ? (sel.options[0] || {}).textContent : null,
    };

    // 4) 重复任务跨天结转：模板改了标题 / 标签 / 预计数，结转的任务要同步
    const future = new Date();
    future.setDate(future.getDate() + 1);
    future.setHours(0, 5, 0, 0);
    const carryData = JSON.parse(JSON.stringify(original));
    carryData.tasks = [
      {
        id: 'qa_carry_task', title: '旧标题', tag: '旧标签', estPomodoros: 1, done: false,
        createdAt: now - 86400000, doneAt: null, note: '',
        templateId: 'qa_tpl', templateDate: localDate(),
      },
    ];
    carryData.taskTemplates = [
      {
        id: 'qa_tpl', title: '新标题', tag: '新标签', estPomodoros: 2,
        repeat: 'daily', weekday: 0, enabled: true, createdAt: now, lastSpawnKey: '',
      },
    ];
    carryData.sessions = [];
    store.replace(carryData, 'qa-bugfix-carry');
    const spawned = templates.spawnDueTemplates(store, future.getTime());
    const carried = store.get().tasks.find(t => t.id === 'qa_carry_task');
    R.carry = {
      spawned,
      title: carried ? carried.title : null,
      tag: carried ? carried.tag : null,
      estPomodoros: carried ? carried.estPomodoros : null,
      templateDate: carried ? carried.templateDate : null,
    };
  } finally {
    store.replace(original, 'qa-bugfix-restore');
    await sleep(500);
  }

  console.log(JSON.stringify(R));
})().catch((e) => {
  console.log(JSON.stringify({ error: e && e.message ? e.message : String(e) }));
});

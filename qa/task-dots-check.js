(async () => {
  const { store, registry, theme } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // 旧 fixture 没有重复模板，这里自建一条每日模板和 5 天实例，
  // 保证专项只验证圆点样式，不依赖其它测试留下的数据。
  const seed = JSON.parse(JSON.stringify(store.get()));
  const now = Date.now();
  const pad2 = (n) => String(n).padStart(2, '0');
  const keyOf = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  const today = new Date();
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    days.push(keyOf(d));
  }
  seed.taskTemplates = [{
    id: 'qa_dot_tpl', title: '每日阅读', tag: '学习', estPomodoros: 1,
    repeat: 'daily', weekday: 1, enabled: true, createdAt: now - 30 * 86400000,
    lastSpawnKey: '', skipKey: '',
  }];
  seed.tasks = [];
  for (let i = 0; i < 5; i++) {
    const key = days[i];
    const done = i < 3;
    seed.tasks.push({
      id: 'qa_dot_' + i, title: '每日阅读 ' + key, tag: '学习', estPomodoros: 1,
      done, doneAt: done ? new Date(key + 'T20:00:00').getTime() : null,
      createdAt: now, note: '', planDate: key, templateId: 'qa_dot_tpl', templateDate: key,
    });
  }
  if (!seed.settings.ui) seed.settings.ui = {};
  seed.settings.ui.taskFilter = 'doing';
  seed.settings.ui.taskTag = '全部';
  store.replace(seed, 'qa-task-dots');
  theme.apply('dark');
  registry.activate('tasks');
  await sleep(700);
  const dots = Array.from(document.querySelectorAll('.template-dot'));
  const styleOf = (el) => {
    const s = getComputedStyle(el);
    return {
      cls: el.className,
      w: s.width,
      h: s.height,
      bg: s.backgroundColor,
      border: s.borderTopWidth + ' ' + s.borderTopColor,
      shadow: s.boxShadow,
      after: getComputedStyle(el, '::after').content,
    };
  };
  return {
    ok: dots.length === 7 && dots.filter(d => d.classList.contains('is-done')).length === 3,
    count: dots.length,
    done: dots.filter(d => d.classList.contains('is-done')).length,
    open: dots.filter(d => d.classList.contains('is-open')).length,
    none: dots.filter(d => !d.classList.contains('is-done') && !d.classList.contains('is-open')).length,
    dots: dots.map(styleOf),
    theme: document.documentElement.dataset.theme,
    rowText: (document.querySelector('.template-recent') || {}).textContent || '',
  };
})()

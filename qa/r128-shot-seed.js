(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const now = new Date();
  const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const defs = [
    ['论文复现', '论文', ['改论文第三节', '补实验对照组', '整理参考文献', '画结果图']],
    ['催化剂实验', '实验', ['做催化剂实验', '清洗反应釜', '配标准溶液']],
    ['文献阅读', '阅读', ['读光催化综述', '整理读书笔记', '看组会文献']],
    ['课程复习', '课程', ['复习材料表征', '刷课后题', '整理公式卡']],
    ['写作', '写作', ['写周报', '改摘要', '整理图表说明']],
  ];
  store.replace({}, 'qa-r128-shot-reset');
  await sleep(250);
  store.commit('qa-r128-shot-seed', (d) => {
    d.settings.ui.statsScope = window.__shotScope || (window.__shotYear ? 'year' : 'week');
    d.settings.ui.statsAnchor = window.__shotAnchor || (now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0'));
    d.settings.ui.statsHeatYear = Number(window.__shotHeatYear) || now.getFullYear();
    d.settings.ui.statsHeatHalf = window.__shotHalf || (now.getMonth() < 6 ? 'h1' : 'h2');
    d.settings.ui.statsTagFilter = '';
    d.settings.ui.statsTaskFilter = '';
    d.settings.ui.statsView = 'data';
    d.settings.ui.statsDonutGroup = 'tag';
    defs.forEach((x, i) => {
      d.tasks.push({
        id: 'qa-r128-t' + i, title: x[0], tag: x[1], done: false,
        createdAt: Date.now(), doneAt: null, estPomodoros: 8, note: '',
      });
    });
    let n = 0;
    const add = (offset, h, min, di, ti, completed) => {
      const def = defs[di];
      const start = day0 - offset * 86400000 + h * 3600000;
      d.sessions.push({
        id: 'qa-r128-s' + (n++), start, end: start + min * 60000, min,
        mode: 'pomodoro', kind: 'focus', taskId: 'qa-r128-t' + di,
        taskTitle: def[2][ti % def[2].length], tag: def[1], completed: completed !== false,
      });
    };
    for (let off = 0; off < 430; off++) {
      const dow = new Date(day0 - off * 86400000).getDay();
      if (dow === 0 || dow === 6) continue;
      if ((off * 13) % 19 < 3) continue;
      const count = 1 + ((off * 7) % 3);
      const marks = [[8, 24], [10, 22], [14, 25], [16, 21], [20, 23], [21, 19]];
      for (let k = 0; k < count; k++) {
        const slot = marks[(off + k * 2) % marks.length];
        const di = (off + k) % defs.length;
        add(off, slot[0], slot[1], di, off + k, (off + k) % 9 !== 0);
      }
    }
    add(0, 8, 50, 0, 0, true);
    add(0, 9, 25, 1, 0, true);
    add(0, 10, 50, 2, 0, true);
    add(0, 11, 25, 3, 0, true);
    add(1, 15, 50, 0, 1, true);
    add(2, 20, 25, 4, 0, false);
  });
  document.documentElement.setAttribute('data-theme', window.__shotTheme || 'light');
  // 截图前重置模块，确保统计页闭包从刚写入的 UI 状态重新初始化
  registry.setEnabled('stats', false);
  registry.setEnabled('stats', true);
  registry.activate('stats');
  await sleep(900);
  if (window.__shotYear) {
    const yb = document.querySelector('.stats-scope-seg button[data-sc="year"]');
    if (yb) yb.click();
    await sleep(450);
  }
  await sleep(200);
  const host = document.getElementById('page-host');
  if (host) {
    const anchor = window.__shotLower
      ? document.querySelector(window.__shotScrollSelector || '.trend-card')
      : null;
    if (anchor) {
      const top = anchor.getBoundingClientRect().top - host.getBoundingClientRect().top + host.scrollTop - 8;
      host.scrollTop = Math.max(0, top);
    } else {
      host.scrollTop = 0;
    }
  }
  await sleep(500);
})()

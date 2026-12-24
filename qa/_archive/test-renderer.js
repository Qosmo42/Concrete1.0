// 自动化自测：在真实渲染进程里跑一遍核心逻辑，并把关键布局尺寸一起带回来。
(async () => {
  const R = {};
  const { store, timer, registry, bus } = window.__ff;
  const restEvents = [];
  bus.on('rest:start', (p) => restEvents.push(p));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const todayKey = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

  // ---------- 布局测量 ----------
  const rect = (sel) => {
    const e = document.querySelector(sel);
    if (!e) return null;
    const b = e.getBoundingClientRect();
    return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
  };
  // 等首页装配完成再量尺寸（启动比一比一块数据时更慢）
  // 应用会恢复上次停留的页面，先明确切回番茄钟，否则布局测量会拿到 null
  registry.activate('pomodoro');
  for (let i = 0; i < 40 && !document.querySelector('.pomo-stage'); i++) await sleep(100);
  await sleep(250);
  R.rects = {
    card: rect('.pomo-stage'),
    wrap: rect('.ring-wrap'),
    svg: rect('.ring-svg'),
    actions: rect('.pomo-actions'),
    presets: rect('.pomo-presets'),
  };
  const strokeOf = (sel) => {
    const e = document.querySelector(sel);
    return e ? getComputedStyle(e).stroke : null;
  };
  R.stroke = { track: strokeOf('.ring-track'), progress: strokeOf('.ring-progress') };
  R.dash = (() => {
    const e = document.querySelector('[data-ref="ring"]');
    return e ? { arr: e.getAttribute('stroke-dasharray'), off: e.getAttribute('stroke-dashoffset') } : null;
  })();

  // ---------- 1. 重置数据（小森林应自动补上今日种子） ----------
  const bootGarden = store.get().garden;
  R.boot = {
    daily: bootGarden.daily ? { date: bootGarden.daily.date, speciesId: bootGarden.daily.speciesId, isToday: bootGarden.daily.date === todayKey() } : null,
  };

  store.replace({}, 'qa-reset');
  await sleep(300);
  const g0 = store.get().garden;
  R.reset = {
    tasks: store.get().tasks.length,
    sessions: store.get().sessions.length,
    focusMin: store.get().settings.timer.focusMin,
    daily: g0.daily,
    current: g0.current,
    collected: g0.collection.length,
    modules: Object.keys(store.get().settings.modules),
  };

  // ---------- 2. 加任务 ----------
  store.commit('qa-task', (d) => {
    d.tasks.push({ id: 'qa1', title: '改论文第三节', tag: '论文', done: false, createdAt: Date.now(), doneAt: null, estPomodoros: 2, note: '' });
  });
  R.taskCount = store.get().tasks.length;

  // ---------- 3. 种下一棵（三叶草丛，1 天 = 180 分钟） ----------
  store.commit('qa-plant', (d) => {
    d.garden.current = { speciesId: 'spring_三叶草丛', plantedAt: Date.now(), minutes: 0 };
  });
  R.planted = JSON.parse(JSON.stringify(store.get().garden.current));

  // ---------- 4. 接管时钟（快进时间），跑完一个 50 分钟番茄 ----------
  const realNow = Date.now.bind(Date);
  let offset = 0;
  Date.now = () => realNow() + offset;

  timer.startFocus({ minutes: 50, taskId: 'qa1' });
  await sleep(300);
  R.afterStart = { status: timer.snapshot().status, kind: timer.snapshot().kind, taskId: timer.snapshot().taskId };

  offset += 10 * 60000;
  await sleep(400);
  timer.pause();
  R.paused = Math.round(timer.snapshot().elapsedMs / 60000);

  offset += 5 * 60000;
  await sleep(300);
  R.pausedAfterWait = Math.round(timer.snapshot().elapsedMs / 60000);

  timer.resume();
  offset += 40 * 60000;
  await sleep(900);

  const s1 = timer.snapshot();
  const lastSession = store.get().sessions[store.get().sessions.length - 1];
  R.afterFocusDone = {
    status: s1.status,
    kind: s1.kind,
    sessions: store.get().sessions.length,
    lastMin: lastSession ? lastSession.min : null,
    lastCompleted: lastSession ? lastSession.completed : null,
    lastTaskId: lastSession ? lastSession.taskId : null,
    // 专注结束应该浇到当前这棵：0 + 50
    growingVisit: store.get().garden.current ? store.get().garden.current.minutes : null,
    collected: store.get().garden.collection.length,
    // 进入休息应广播 rest:start，并在页面上给出「起身」文案
    restEvents: restEvents.slice(),
    sub: (document.querySelector('[data-ref="sub"]') || {}).textContent || null,
  };

  // ---------- 5. 休息结束 ----------
  offset += 12 * 60000;
  await sleep(900);
  const s2 = timer.snapshot();
  R.afterBreak = { status: s2.status, kind: s2.kind, sessions: store.get().sessions.length, growingVisit: store.get().garden.current ? store.get().garden.current.minutes : null };

  // ---------- 6. 长成：再浇 130 分钟（50+130 = 180 ≥ 180，1 天档的花草） ----------
  bus.emit('focus:recorded', { session: { id: 'qa-syn', min: 130, kind: 'focus' } });
  await sleep(300);
  const g1 = store.get().garden;
  R.matured = {
    current: g1.current,
    collected: g1.collection.length,
    first: g1.collection[0] ? { speciesId: g1.collection[0].speciesId, totalMin: g1.collection[0].totalMin } : null,
  };

  // ---------- 7. 中途放弃也浇灌：种铃兰（180），跑 5 分钟后放弃 ----------
  store.commit('qa-plant-2', (d) => {
    d.garden.current = { speciesId: 'spring_铃兰', plantedAt: Date.now(), minutes: 0 };
  });
  timer.startFocus({ minutes: 25, taskId: 'qa1' });
  offset += 5 * 60000;
  await sleep(400);
  timer.abandon('qa');
  await sleep(300);
  const s3 = store.get().sessions[store.get().sessions.length - 1];
  R.abandon = {
    sessions: store.get().sessions.length,
    lastMin: s3 ? s3.min : null,
    lastCompleted: s3 ? s3.completed : null,
    status: timer.snapshot().status,
    growingVisit: store.get().garden.current ? store.get().garden.current.minutes : null,
  };

  // ---------- 8. 跨天换种子 ----------
  registry.activate('forest');
  await sleep(400);
  store.commit('qa-stale-daily', (d) => {
    d.garden.daily = { date: '2000-01-01', speciesId: 'spring_三叶草丛' };
  });
  await sleep(400);
  const g2 = store.get().garden.daily;
  R.dailyRollover = {
    date: g2 ? g2.date : null,
    isToday: !!g2 && g2.date === todayKey(),
    speciesId: g2 ? g2.speciesId : null,
    season: g2 ? g2.speciesId.split('_')[0] : null,
  };

  // ---------- 9. 统计一致性 ----------
  let minutesToday = 0;
  for (const s of store.get().sessions) {
    const d = new Date(s.start);
    const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    if (k === todayKey() && s.kind === 'focus') minutesToday += s.min;
  }
  R.statsMinutes = minutesToday;
  R.sessionsAll = store.get().sessions.map((s) => ({ min: s.min, done: s.completed, kind: s.kind }));

  // ---------- 10. 模块开关 ----------
  const navBefore = document.querySelectorAll('#nav .nav-item').length;
  registry.setEnabled('forest', false);
  await sleep(200);
  const navAfter = document.querySelectorAll('#nav .nav-item').length;
  R.toggle = { before: navBefore, after: navAfter, enabled: registry.isEnabled('forest') };
  registry.setEnabled('forest', true);
  await sleep(200);
  R.toggleBack = { nav: document.querySelectorAll('#nav .nav-item').length, enabled: registry.isEnabled('forest') };

  // ---------- 11. 页面可用性：小森林 / 图鉴 ----------
  registry.activate('forest');
  await sleep(500);
  R.forestPage = {
    active: registry.activeId,
    cards: document.querySelectorAll('.forest-page .seed-hero').length,
    hasArt: !!document.querySelector('.forest-page .hero-img'),
    name: (document.querySelector('.forest-page .hero-name') || {}).textContent || null,
    summary: document.querySelectorAll('.forest-page .sum-card').length,
  };

  registry.activate('catalog');
  await sleep(500);
  R.catalogPage = {
    active: registry.activeId,
    cards: document.querySelectorAll('.cat-card').length,
    unlocked: document.querySelectorAll('.cat-card:not(.is-locked)').length,
    tabs: document.querySelectorAll('.cat-tab').length,
    firstArt: (() => { const i = document.querySelector('.cat-art img'); return i ? i.getAttribute('src') : null; })(),
  };

  // ---------- 11b. 番茄钟：自定义分钟 ----------
  registry.activate('pomodoro');
  await sleep(400);
  const customInput = document.querySelector('[data-ref="customMin"]');
  const applyBtn = document.querySelector('[data-ref="applyMin"]');
  R.customMinutes = {
    exists: !!customInput && !!applyBtn,
    beforeMin: Math.round(timer.snapshot().targetMs / 60000),
  };
  customInput.value = '37';
  applyBtn.click();
  await sleep(200);
  R.customMinutes.afterApply = Math.round(timer.snapshot().targetMs / 60000);
  R.customMinutes.presetActive = document.querySelectorAll('.pomo-presets .chip.is-active').length;
  customInput.value = '999';
  applyBtn.click();
  await sleep(150);
  R.customMinutes.clampedHigh = Math.round(timer.snapshot().targetMs / 60000);
  customInput.value = '0';
  applyBtn.click();
  await sleep(150);
  R.customMinutes.rejectZero = Math.round(timer.snapshot().targetMs / 60000);
  timer.setFocusMinutes(50);
  await sleep(150);

  // ---------- 11c. 节奏设置搬到番茄钟页 ----------
  const rhythm = document.querySelector('.rhythm-card');
  const rhythmToggle = document.querySelector('[data-ref="rhythmToggle"]');
  const rhythmBody = document.querySelector('[data-ref="rhythmBody"]');
  R.rhythm = {
    exists: !!rhythm,
    closedByDefault: !!rhythmBody && rhythmBody.hidden,
    summary: (document.querySelector('[data-ref="rhythmSummary"]') || {}).textContent || null,
  };
  rhythmToggle.click();
  await sleep(200);
  R.rhythm.opened = {
    open: !rhythmBody.hidden,
    fields: rhythmBody.querySelectorAll('input[type="number"]').length,
    switches: rhythmBody.querySelectorAll('input[type="checkbox"]').length,
    toggleText: rhythmToggle.textContent,
    layout: {
      bodyH: Math.round(rhythmBody.getBoundingClientRect().height),
      cardH: Math.round(rhythm.getBoundingClientRect().height),
      hostScroll: document.querySelector('#page-host').scrollHeight,
      hostClient: document.querySelector('#page-host').clientHeight,
      rows: rhythmBody.querySelectorAll('.rhythm-row').length,
      overflowX: rhythmBody.scrollWidth > rhythmBody.clientWidth,
    },
  };
  const focusField = rhythmBody.querySelectorAll('input[type="number"]')[0];
  focusField.value = '40';
  focusField.dispatchEvent(new Event('change'));
  await sleep(250);
  R.rhythm.changed = {
    focusMin: store.get().settings.timer.focusMin,
    targetMin: Math.round(timer.snapshot().targetMs / 60000),
    summary: document.querySelector('[data-ref="rhythmSummary"]').textContent,
  };
  rhythmToggle.click();
  await sleep(150);
  R.rhythm.closedAgain = rhythmBody.hidden;
  timer.setFocusMinutes(50);
  await sleep(150);

  // 设置页只留「任务标签」，不再有「计时偏好」
  registry.activate('settings');
  await sleep(400);
  R.settingsPage = {
    hasTimerSec: !!document.querySelector('[data-sec="timer"]'),
    hasTagsSec: !!document.querySelector('[data-sec="tags"]'),
    tagChips: document.querySelectorAll('.tag-chip').length,
    credit: (() => {
      const node = document.querySelector('.settings-credit');
      const grid = document.querySelector('.settings-grid');
      if (!node || !grid) return null;
      const c = node.getBoundingClientRect();
      const g = grid.getBoundingClientRect();
      return {
        text: (node.textContent || '').trim(),
        belowGrid: c.top >= g.bottom - 1,
        overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    })(),
  };

  // ---------- 11d. 任务标签自定义 ----------
  registry.activate('tasks');
  await sleep(400);
  R.tags = {
    defaults: store.get().settings.tags.slice(),
    options: document.querySelectorAll('[data-ref="tag"] option').length,
  };
  store.commit('qa-tag-add', (d) => { d.settings.tags = d.settings.tags.concat('组会'); });
  await sleep(250);
  R.tags.afterAdd = {
    list: store.get().settings.tags.slice(),
    options: document.querySelectorAll('[data-ref="tag"] option').length,
    chips: document.querySelectorAll('.tag-filter .chip').length,
  };
  store.commit('qa-tag-task', (d) => {
    d.tasks.push({ id: 'qa2', title: '准备组会', tag: '组会', done: false, createdAt: Date.now(), doneAt: null, estPomodoros: 0, note: '' });
  });
  await sleep(250);
  const tagChip = [...document.querySelectorAll('.tag-filter .chip')].find((c) => c.textContent === '组会');
  R.tags.hasChip = !!tagChip;
  if (tagChip) { tagChip.click(); await sleep(250); }
  R.tags.filtered = {
    rows: document.querySelectorAll('.task-row').length,
    title: (document.querySelector('.task-row .task-title') || {}).textContent || null,
    active: (document.querySelector('.tag-filter .chip.is-active') || {}).textContent || null,
  };
  // 脏标签：启动载入时会被清洗（commit 不洗，这里走真实的载入路径）
  store.replace({ version: 3, settings: { tags: [' 大论文 ', '大论文', '', 123, '组会'] } }, 'qa-tag-dirty-load');
  await sleep(250);
  R.tags.sanitized = store.get().settings.tags.slice();
  store.replace({ version: 3, settings: { tags: [] } }, 'qa-tag-empty-load');
  await sleep(250);
  R.tags.emptyFallback = store.get().settings.tags.slice();
  store.commit('qa-tag-restore', (d) => { d.settings.tags = ['论文', '实验', '课程', '杂务', '其他']; });
  await sleep(250);
  R.tags.backToDefault = store.get().settings.tags.slice();

  // ---------- 11e. 跨天显示 + 旧进度自动结算 ----------
  registry.activate('forest');
  await sleep(400);
  store.commit('qa-cross-day', (d) => {
    d.garden.current = { speciesId: 'spring_铃兰', plantedAt: Date.now() - 3 * 86400000, minutes: 100 };
  });
  await sleep(500);
  R.crossDay = {
    minutes: store.get().garden.current ? store.get().garden.current.minutes : null,
    stillGrowing: !!document.querySelector('.forest-page .grow-bar'),
    dayTags: [...document.querySelectorAll('.forest-page .tag-type')].map((e) => e.textContent),
    pct: (document.querySelector('.forest-page .grow-pct') || {}).textContent || null,
    facts: (document.querySelector('.forest-page .hero-facts') || {}).textContent || null,
    sway: !!document.querySelector('.forest-page .hero-img.is-sway'),
    dbg: {
      active: registry.activeId,
      pages: document.querySelectorAll('.forest-page').length,
      heroChildren: document.querySelectorAll('.forest-page .hero-slot > *').length,
      heroClasses: [...document.querySelectorAll('.forest-page .hero-slot > *')].map((e) => e.className),
      daily: store.get().garden.daily,
    },
  };
  store.commit('qa-settle', (d) => {
    d.garden.current = { speciesId: 'spring_三叶草丛', plantedAt: Date.now() - 5 * 86400000, minutes: 400 };
  });
  await sleep(600);
  R.settle = {
    current: store.get().garden.current,
    collected: store.get().garden.collection.length,
    hasClover: store.get().garden.collection.some((x) => x.speciesId === 'spring_三叶草丛'),
  };

  // ---------- 11f. 正计时中途停止也记录 ----------
  timer.setMode('countup');
  await sleep(150);
  timer.startFocus({ minutes: 0, mode: 'countup', taskId: null });
  offset += 3 * 60000;
  await sleep(400);
  timer.abandon('qa-countup');
  await sleep(300);
  const cuSession = store.get().sessions[store.get().sessions.length - 1];
  R.countupStop = {
    mode: cuSession ? cuSession.mode : null,
    min: cuSession ? cuSession.min : null,
    completed: cuSession ? cuSession.completed : null,
    kind: cuSession ? cuSession.kind : null,
    status: timer.snapshot().status,
  };
  const beforeShort = store.get().sessions.length;
  timer.startFocus({ minutes: 0, mode: 'countup' });
  offset += 30000;
  await sleep(300);
  timer.abandon('qa-countup-short');
  await sleep(300);
  R.countupShort = { added: store.get().sessions.length - beforeShort, status: timer.snapshot().status };
  timer.setMode('pomodoro');
  await sleep(150);

  // ---------- 11g. 周报：本周 / 上一周 / 分享图 ----------
  const NOW = Date.now();
  const DAY = 86400000;
  const mkSession = (id, daysAgo, hour, min, taskId, completed) => {
    const start = new Date(NOW - daysAgo * DAY);
    start.setHours(hour, 0, 0, 0);
    return {
      id, start: start.getTime(), end: start.getTime() + min * 60000, min,
      mode: 'pomodoro', kind: 'focus', taskId, taskTitle: taskId === 'w1' ? '改论文第三节' : '跑对比实验', completed,
    };
  };
  store.replace({
    version: 3,
    tasks: [
      { id: 'w1', title: '改论文第三节', tag: '论文', estPomodoros: 4, done: false, createdAt: NOW - 10 * DAY, doneAt: null, note: '' },
      { id: 'w2', title: '跑对比实验三组基线', tag: '实验', estPomodoros: 6, done: false, createdAt: NOW - 10 * DAY, doneAt: null, note: '' },
    ],
    sessions: [
      mkSession('ws1', 0, 9, 50, 'w1', true),
      mkSession('ws2', 0, 14, 45, 'w2', true),
      mkSession('ws3', 1, 10, 60, 'w1', true),
      mkSession('ws4', 3, 16, 30, 'w2', false),
      mkSession('ws5', 8, 9, 50, 'w1', true),
      mkSession('ws6', 9, 10, 50, 'w2', true),
    ],
  }, 'qa-weekly');
  await sleep(200);

  registry.activate('weekly');
  for (let i = 0; i < 30 && !document.querySelector('.weekly-page .wk-hero-top'); i++) await sleep(100);
  await sleep(250);

  const wkHero = () => ({
    hours: (document.querySelector('.weekly-page .wk-big strong') || {}).textContent || null,
    pomo: (document.querySelector('.weekly-page .wk-pomo strong') || {}).textContent || null,
    delta: (document.querySelector('.weekly-page .wk-delta') || {}).textContent || null,
    metrics: [...document.querySelectorAll('.weekly-page .wk-metric-val')].map((e) => e.textContent),
    bars: document.querySelectorAll('.weekly-page .wk-bar-col').length,
    tasks: [...document.querySelectorAll('.weekly-page .wk-task-name')].map((e) => e.textContent),
    tags: [...document.querySelectorAll('.weekly-page .wk-tag-row .tag')].map((e) => e.textContent),
    summary: (document.querySelector('.weekly-page .wk-summary') || {}).textContent || null,
    pageH: Math.round((document.querySelector('.weekly-page') || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height),
    overflowX: document.querySelector('.weekly-page') ? document.querySelector('.weekly-page').scrollWidth > document.querySelector('.weekly-page').clientWidth : false,
  });
  R.weekly = { thisWeek: wkHero(), active: registry.activeId, navCount: document.querySelectorAll('#nav .nav-item').length };

  const shareBtn = document.querySelector('[data-act="share"]');
  if (shareBtn) shareBtn.click();
  await sleep(300);
  const mask = document.querySelector('.share-mask');
  const panel = document.querySelector('.share-panel');
  const canvas = document.querySelector('.share-canvas');
  let canvasPainted = false;
  if (canvas) {
    try {
      const d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let nonWhite = 0;
      for (let i = 0; i < d.length; i += 4000) { if (d[i] < 250 || d[i + 1] < 250 || d[i + 2] < 250) nonWhite++; }
      canvasPainted = nonWhite > 30;
    } catch (e) { canvasPainted = 'err:' + e.message; }
  }
  R.share = {
    mask: !!mask,
    panel: panel ? { w: Math.round(panel.getBoundingClientRect().width), h: Math.round(panel.getBoundingClientRect().height) } : null,
    canvas: canvas ? { w: canvas.width, h: canvas.height } : null,
    painted: canvasPainted,
    viewport: { w: window.innerWidth, h: window.innerHeight },
    saveApi: typeof (window.ff && window.ff.savePng) === 'function',
  };
  // 真存一次分享图：走 window.ff.savePng（FF_PNG_OUT 时主进程直接落盘，不弹对话框）
  if (canvas && window.ff && typeof window.ff.savePng === 'function') {
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const saved = await window.ff.savePng({ dataUrl, name: '研途番茄周报-' + todayKey() + '.png' });
      R.shareSave = { ok: !!saved.ok, bytes: saved.bytes || 0, path: saved.filePath || null, err: saved.error || null };
    } catch (e) { R.shareSave = { ok: false, err: e.message }; }
  }
  // 关掉分享层，别挡后面的断言
  const closeBtn = document.querySelector('.share-mask [data-a="close"]');
  if (closeBtn) closeBtn.click();
  await sleep(200);
  R.shareClosed = !document.querySelector('.share-mask');

  // 上一周：八周改造后周报用 select 切周，旧的 [data-w="1"] 按钮已不存在
  const rangeSel = document.querySelector('.weekly-page [data-ref="range"]');
  if (rangeSel) {
    rangeSel.value = '1';
    rangeSel.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(300);
    R.weekly.prevWeek = wkHero();
  }

  // 周报文字
  if (window.__ff.weeklyDebug) {
    const rep = window.__ff.weeklyDebug.report();
    R.weekly.text = window.__ff.weeklyDebug.text(rep);
  }

  // ---------- 11h. UI 留白与溢出检查（番茄钟今日记录 / 设置两栏） ----------
  const navWeekly = document.querySelector('#nav .nav-item[data-nav="weekly"]');
  registry.activate('pomodoro');
  await sleep(300);
  R.uiPolish = {
    todayLogRows: document.querySelectorAll('.pomo-stage .today-log-row').length,
    todayLogSum: (document.querySelector('.today-log-sum') || {}).textContent || '',
    stageH: Math.round((document.querySelector('.pomo-stage') || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height),
    pageScrollY: (() => { const h = document.getElementById('page-host'); return { scroll: h.scrollHeight, client: h.clientHeight, xOverflow: h.scrollWidth > h.clientWidth }; })(),
  };
  registry.activate('settings');
  await sleep(350);
  const cols = document.querySelectorAll('.settings-grid .settings-col');
  R.uiPolish.settingsCols = cols.length;
  R.uiPolish.settingsColW = cols.length === 2 ? [Math.round(cols[0].getBoundingClientRect().width), Math.round(cols[1].getBoundingClientRect().width)] : [];
  R.uiPolish.settingsOverflowX = (() => { const p = document.getElementById('page-host'); return p.scrollWidth > p.clientWidth; })();
  R.uiPolish.weeklyNav = !!navWeekly;

  // ---------- 11i. 热力图：铺满宽度 + 今天那格不被裁 ----------
  registry.activate('stats');
  await sleep(350);
  const heatGrid = document.querySelector('.heat-grid');
  const heatCard = document.querySelector('.heat-card');
  const todayCell = document.querySelector('.heat-cell.is-today');
  const gridR = heatGrid ? heatGrid.getBoundingClientRect() : null;
  const cardR = heatCard ? heatCard.getBoundingClientRect() : null;
  const todayR = todayCell ? todayCell.getBoundingClientRect() : null;
  R.heat = {
    cells: document.querySelectorAll('.heat-grid .heat-cell').length,
    cols: document.querySelectorAll('.heat-months .heat-month').length,
    dayLabels: document.querySelectorAll('.heat-days .heat-day').length,
    sumText: (document.querySelector('[data-ref="heatSum"]') || {}).textContent || '',
    gridW: gridR ? Math.round(gridR.width) : 0,
    cardW: cardR ? Math.round(cardR.width) : 0,
    fillRatio: gridR && cardR ? Math.round((gridR.width / cardR.width) * 100) / 100 : 0,
    cellSize: todayR ? [Math.round(todayR.width), Math.round(todayR.height)] : null,
    todayInsideCard: !!(todayR && cardR && todayR.left >= cardR.left && todayR.right <= cardR.right && todayR.top >= cardR.top && todayR.bottom <= cardR.bottom),
    overflowX: (() => { const p = document.getElementById('page-host'); return p.scrollWidth > p.clientWidth; })(),
  };

  // ---------- 11j. 统计增强：分类环图 / 时段分布 / 月历 + 每日一句 ----------
  const donutSegs = document.querySelectorAll('.donut-seg').length;
  const slotRows = document.querySelectorAll('.slot-row').length;
  const calCells = document.querySelectorAll('.cal-cell:not(.is-blank)').length;
  const calTitleBefore = (document.querySelector('[data-ref="calTitle"]') || {}).textContent || '';
  const calNextDisabled = document.querySelector('[data-ref="calNext"]') ? document.querySelector('[data-ref="calNext"]').disabled : null;

  const diaryFlow = { cellFound: false, opened: false, saved: false, entry: null, editorVisible: false };
  const calTodayCell = document.querySelector('.cal-cell[data-day="' + todayKey() + '"]');
  if (calTodayCell) {
    diaryFlow.cellFound = true;
    calTodayCell.click();
    await sleep(180);
    const edit = document.querySelector('[data-ref="calEdit"]');
    diaryFlow.opened = !!(edit && !edit.hidden);
    if (edit) {
      const moodBtn = edit.querySelector('button[data-mood]');
      if (moodBtn) moodBtn.click();
      await sleep(100);
      const input = edit.querySelector('.cal-note');
      input.value = '今天把第三节改完了';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const saveBtn = Array.from(edit.querySelectorAll('button')).find(b => b.textContent === '保存');
      if (saveBtn) saveBtn.click();
      await sleep(260);
      const entry = store.get().diary ? store.get().diary[todayKey()] : null;
      diaryFlow.saved = !!entry;
      diaryFlow.entry = entry || null;
      const edit2 = document.querySelector('[data-ref="calEdit"]');
      diaryFlow.editorVisible = !!(edit2 && !edit2.hidden);
      diaryFlow.moodButtons = document.querySelectorAll('.cal-mood-btn').length;
      diaryFlow.ddlDots = document.querySelectorAll('.cal-ddl').length;
    }
  }

  document.querySelector('[data-ref="calPrev"]').click();
  await sleep(180);
  const calTitlePrev = (document.querySelector('[data-ref="calTitle"]') || {}).textContent || '';
  document.querySelector('[data-ref="calNext"]').click();
  await sleep(160);

  const calDdl = document.querySelectorAll('.cal-ddl').length;

  R.statsPlus = {
    donutSegs,
    donutLegend: document.querySelectorAll('.donut-row').length,
    donutCenter: (document.querySelector('.donut-center strong') || {}).textContent || '',
    slotRows,
    slotInsight: (document.querySelector('[data-ref="slotInsight"]') || {}).textContent || '',
    calCells,
    calTitle: calTitleBefore,
    calTitlePrev,
    calNextDisabled,
    moodButtonsInEditor: diaryFlow.moodButtons || 0,
    ddlDotsInEditorDay: diaryFlow.ddlDots || 0,
    calDdl,
    calSum: (document.querySelector('[data-ref="calSum"]') || {}).textContent || '',
    diaryFlow,
    overflowX: (() => { const p = document.getElementById('page-host'); return p.scrollWidth > p.clientWidth; })(),
    pageH: Math.round(document.querySelector('.stats-page').getBoundingClientRect().height),
  };

  // ---------- 12. 数据可序列化 & 持久化字段 ----------
  let jsonOk = true;
  try {
    const text = store.snapshotText();
    const parsed = JSON.parse(text);
    R.persist = {
      ok: true, bytes: text.length, sessions: parsed.sessions.length,
      version: parsed.version, collected: parsed.garden.collection.length,
      hasGarden: !!parsed.garden, legacyForestGone: !parsed.forest,
    };
  } catch (e) {
    jsonOk = false;
    R.persist = { ok: false, err: e.message };
  }

  // ---------- 13. 脏数据清洗 ----------
  const t0 = Date.now();
  store.replace({
    version: 2,
    settings: { timer: { focusMin: 9999, breakMin: 'x' } },
    tasks: [{ title: '' }, null, { title: '正常任务', tag: '论文' }],
    sessions: [{ start: 'bad', min: 'bad' }, { start: t0 - 3600000, end: t0, min: 30, completed: true }],
    deadlines: [{ title: '答辩', date: '2026-12-20' }, { title: '坏日期', date: '20261220' }],
    garden: {
      daily: { date: '2026-13-45', speciesId: '不存在的物种' },
      current: { speciesId: 'unknown_x', minutes: 99999 },
      collection: [
        { speciesId: 'spring_铃兰', firstAt: t0, totalMin: 120 },
        { speciesId: 'spring_铃兰', firstAt: t0, totalMin: 120 },
        { speciesId: '幽灵草', firstAt: t0, totalMin: 10 },
        null,
      ],
    },
  }, 'qa-dirty');
  await sleep(300);
  const dirty = store.get();
  R.sanitize = {
    tasks: dirty.tasks.length,
    sessions: dirty.sessions.length,
    deadlines: dirty.deadlines.length,
    focusMin: dirty.settings.timer.focusMin,
    tags: dirty.settings.tags,
    daily: dirty.garden.daily,
    current: dirty.garden.current,
    collected: dirty.garden.collection.length,
    collectedId: dirty.garden.collection[0] ? dirty.garden.collection[0].speciesId : null,
  };

  // ---------- 14. 崩溃恢复：关闭期间跑完（6 小时内应结算） ----------
  timer.abandon('qa-pre');
  store.replace({}, 'qa-before-restore');
  store.commit('qa-restore-1', (d) => {
    d.timerState = {
      status: 'running', mode: 'pomodoro', kind: 'focus', targetMs: 25 * 60000,
      baseMs: 0, startedAt: Date.now() - 26 * 60000, sessionStartAt: Date.now() - 26 * 60000,
      taskId: null, round: 1,
    };
  });
  timer.restore();
  await sleep(300);
  const r1 = store.get().sessions[store.get().sessions.length - 1];
  R.restoreInWindow = {
    sessions: store.get().sessions.length,
    lastMin: r1 ? r1.min : null,
    lastCompleted: r1 ? r1.completed : null,
    status: timer.snapshot().status,
    kind: timer.snapshot().kind,
  };

  // ---------- 15. 崩溃恢复：关机过夜（>6 小时，不虚增番茄数） ----------
  timer.abandon('qa-pre-2');
  store.replace({}, 'qa-before-restore-2');
  store.commit('qa-restore-2', (d) => {
    d.timerState = {
      status: 'running', mode: 'pomodoro', kind: 'focus', targetMs: 25 * 60000,
      baseMs: 0, startedAt: Date.now() - 11 * 3600000, sessionStartAt: Date.now() - 11 * 3600000,
      taskId: null, round: 1,
    };
  });
  timer.restore();
  await sleep(300);
  const r2 = store.get().sessions[store.get().sessions.length - 1];
  R.restoreOvernight = {
    sessions: store.get().sessions.length,
    lastMin: r2 ? r2.min : null,
    lastCompleted: r2 ? r2.completed : null,
    status: timer.snapshot().status,
    kind: timer.snapshot().kind,
  };

  // ---------- 15b. 休息开始就提醒起身（事件 + 页面文案 + 重复压制） ----------
  // 事件监听在脚本开头就挂上了：afterFocusDone（专注跑完进休息）应已广播过一次
  R.restRemind = {
    events: restEvents.length,
    payload: restEvents[0] || null,
    lastPayload: restEvents[restEvents.length - 1] || null,
  };
  registry.activate('pomodoro');
  await sleep(300);
  R.restRemind.pageAtEnd = (document.querySelector('[data-ref="sub"]') || {}).textContent || null;

  // ---------- 15c. 白噪音 / Lofi：三页内嵌 webview、整页铺满 ----------
  registry.activate('noise');
  await sleep(500);
  const noiseFrame = document.querySelector('.noise-frame');
  const noiseWrap = document.querySelector('.noise-frame-wrap');
  R.noise = {
    active: registry.activeId,
    navHas: Array.from(document.querySelectorAll('#nav button')).some(b => b.textContent.includes('白噪音')),
    frameSrc: noiseFrame ? noiseFrame.getAttribute('src') : null,
    frameBox: noiseWrap ? [Math.round(noiseWrap.getBoundingClientRect().width), Math.round(noiseWrap.getBoundingClientRect().height)] : null,
    pageH: Math.round((document.querySelector('.noise-page') || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height),
    hostScroll: document.getElementById('page-host').scrollHeight,
    hostClient: document.getElementById('page-host').clientHeight,
  };

  // ---------- 16. 恢复真实时钟 ----------
  Date.now = realNow;
  timer.abandon('qa-end');
  store.replace({}, 'qa-final-clean');

  return R;
})();

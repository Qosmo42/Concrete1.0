/* 左侧导航圆点专项：今天未完成任务=红点；3 天内有倒数日=黄点（与日历 DDL 同色）。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, cases: [], checks: [], errors: [] };
  const pad = (n) => String(n).padStart(2, '0');
  const keyOf = (offset) => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + offset);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  };
  const stampOf = (offset) => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + offset);
    return d.getTime();
  };
  const base = JSON.parse(JSON.stringify(store.get()));

  try {
    registry.setEnabled('tasks', true);
    registry.setEnabled('ddl', true);
    await sleep(600);

    const apply = async (mutate) => {
      const d = JSON.parse(JSON.stringify(base));
      d.tasks = [];
      d.deadlines = [];
      if (mutate) mutate(d);
      store.replace(d, 'qa-r21-nav-badge');
      await sleep(260);
    };
    const read = (nav) => {
      const btn = document.querySelector('.nav-item[data-nav="' + nav + '"]');
      const dot = btn ? btn.querySelector('[data-nav-dot]') : null;
      return {
        btn: !!btn,
        dot: !!dot,
        shown: !!(dot && !dot.hidden && getComputedStyle(dot).display !== 'none'),
        cls: dot ? dot.className : '',
        bg: dot ? getComputedStyle(dot).backgroundColor : '',
        title: btn ? btn.title : '',
      };
    };
    const caseOf = (name, nav, expect, mutate) => {
      const t = read(nav);
      const pass = t.btn && t.dot && t.shown === expect;
      out.cases.push({ name, nav, expect, ...t, pass });
      return pass;
    };

    await apply();
    let pass = true;
    pass = caseOf('空数据：任务无点', 'tasks', false) && pass;
    pass = caseOf('空数据：倒数日无点', 'ddl', false) && pass;
    out.checks.push({ name: '空数据不显示圆点', pass, detail: '' });

    await apply((d) => { d.tasks = [{ id: 't1', title: '今天未完成', done: false, planDate: keyOf(0) }]; });
    pass = caseOf('今天有未完成任务：任务红点', 'tasks', true);
    const todayDot = read('tasks');
    const redOk = todayDot.cls.indexOf('is-ddl') < 0 && todayDot.bg === 'rgb(201, 70, 60)';
    out.checks.push({ name: '今天未完成任务显示红点', pass: pass && redOk, detail: JSON.stringify([todayDot.cls, todayDot.bg, todayDot.title]) });
    pass = caseOf('任务红点不影响倒数日', 'ddl', false) && pass;

    await apply((d) => { d.tasks = [{ id: 't2', title: '今天已完成', done: true, planDate: keyOf(0) }]; });
    out.checks.push({ name: '今天任务全部完成即收点', pass: caseOf('今天已完成：任务无点', 'tasks', false), detail: '' });

    await apply((d) => { d.tasks = [{ id: 't3', title: '昨天的任务', done: false, planDate: keyOf(-1) }]; });
    out.checks.push({ name: '昨天未完成任务不显示红点', pass: caseOf('昨天未完成：任务无点', 'tasks', false), detail: '' });

    await apply((d) => {
      d.tasks = [
        { id: 't4', title: '旧任务但今天创建', done: false, createdAt: stampOf(0) },
        { id: 't5', title: '更早创建', done: true, createdAt: stampOf(-2) },
      ];
    });
    out.checks.push({ name: '无计划日期的旧任务按创建日归档', pass: caseOf('今天创建无 planDate：红点', 'tasks', true), detail: '' });

    await apply((d) => { d.deadlines = [{ id: 'd1', title: '今天 DDL', date: keyOf(0), annual: false }]; });
    pass = caseOf('倒数日今天：黄点', 'ddl', true);
    const ddlDot = read('ddl');
    const yellowOk = ddlDot.cls.indexOf('is-ddl') >= 0 && ddlDot.bg === 'rgb(217, 171, 69)';
    out.checks.push({ name: '倒数日 0 天显示日历同色黄点', pass: pass && yellowOk, detail: JSON.stringify([ddlDot.cls, ddlDot.bg, ddlDot.title]) });

    await apply((d) => { d.deadlines = [{ id: 'd2', title: '三天后 DDL', date: keyOf(3), annual: false }]; });
    out.checks.push({ name: '倒数日 +3 天显示黄点', pass: caseOf('倒数日 +3：黄点', 'ddl', true), detail: '' });

    await apply((d) => { d.deadlines = [{ id: 'd3', title: '四天后 DDL', date: keyOf(4), annual: false }]; });
    out.checks.push({ name: '倒数日 +4 天不显示黄点', pass: caseOf('倒数日 +4：无点', 'ddl', false), detail: '' });

    await apply((d) => { d.deadlines = [{ id: 'd4', title: '昨天 DDL', date: keyOf(-1), annual: false }]; });
    out.checks.push({ name: '已过去的单日倒数日不显示黄点', pass: caseOf('昨天 DDL：无点', 'ddl', false), detail: '' });

    await apply((d) => { d.deadlines = [{ id: 'd5', title: '进行中的范围', date: keyOf(-1), endDate: keyOf(1), annual: false }]; });
    out.checks.push({ name: '进行中的倒数日范围显示黄点', pass: caseOf('范围进行中：黄点', 'ddl', true), detail: '' });

    await apply((d) => { d.deadlines = [{ id: 'd6', title: '四天后的范围', date: keyOf(4), endDate: keyOf(6), annual: false }]; });
    out.checks.push({ name: '四天后才开始的范围不显示黄点', pass: caseOf('范围 +4 开始：无点', 'ddl', false), detail: '' });

    const annualDate = '2020-' + keyOf(2).slice(5);
    await apply((d) => { d.deadlines = [{ id: 'd7', title: '每年重复', date: annualDate, annual: true }]; });
    out.checks.push({ name: '每年重复的倒数日按今年下一次判断', pass: caseOf('每年重复 +2：黄点', 'ddl', true), detail: annualDate });

    await apply((d) => {
      d.tasks = [{ id: 't6', title: '今天未完成', done: false, planDate: keyOf(0) }];
      d.deadlines = [{ id: 'd8', title: '明天 DDL', date: keyOf(1), annual: false }];
    });
    const both = read('tasks').shown && read('ddl').shown;
    out.checks.push({ name: '任务红点与倒数日黄点可同时出现', pass: both, detail: '' });

    out.ok = out.checks.every(x => x.pass);
    store.replace(base, 'qa-r21-nav-badge-restore');
    await sleep(180);
  } catch (e) {
    out.errors.push(String(e && e.stack || e));
  }
  return out;
})()

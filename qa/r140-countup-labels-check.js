/* 2.5.43 专项：正计时记录不再被说成「未完成 / 中途」，也不拉低番茄完成率。
   覆盖：时间轴块的角标与徽标、专注页「今天记录」的标记、周报的段数口径、统计页完成率。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 12000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(100);
    }
    return null;
  };
  const dk = (d) => {
    const x = new Date(d);
    return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
  };
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };

  const day = new Date();
  const todayKey = dk(day);
  const at = (h, m) => {
    const d = new Date(day);
    d.setHours(h, m, 0, 0);
    return d.getTime();
  };
  const base = store.get();

  try {
    store.replace({
      ...base,
      sessions: [
        { // 正计时：用户自己按停，60 分钟
          id: 'qa-r140-countup', kind: 'focus', mode: 'countup',
          start: at(19, 2), end: at(20, 10), min: 60,
          taskId: '', taskTitle: '课程论文', tag: '学习', completed: false, memo: '',
          pauses: [{ start: at(19, 40), end: at(19, 47) }],
        },
        { // 番茄中途放弃：30 分钟
          id: 'qa-r140-partial', kind: 'focus', mode: 'pomodoro',
          start: at(14, 0), end: at(14, 30), min: 30,
          taskId: '', taskTitle: '文献泛读', tag: '学习', completed: false, memo: '',
        },
        { // 正常完成的一个番茄
          id: 'qa-r140-done', kind: 'focus', mode: 'pomodoro',
          start: at(10, 0), end: at(10, 50), min: 50,
          taskId: '', taskTitle: '写提纲', tag: '学习', completed: true, memo: '',
        },
      ],
      timelineNotes: {},
    }, 'qa-r140-seed');
    await sleep(500);

    // ---------- 1. 日历时间轴 ----------
    registry.activate('calendar');
    await waitFor(() => document.querySelector('.calendar-page'), 12000);
    await sleep(700);
    const blockOf = (title) => [...document.querySelectorAll('.tl-stage .tl-block.tl-focus')]
      .find(b => (b.textContent || '').includes(title));
    const cu = blockOf('课程论文');
    const pt = blockOf('文献泛读');
    const dn = blockOf('写提纲');
    check('tl-countup-block', !!cu, '');
    check('tl-countup-badge', !!cu && !!cu.querySelector('.tl-block-badge')
      && cu.querySelector('.tl-block-badge').textContent === '正计时',
      cu && cu.querySelector('.tl-block-badge') && cu.querySelector('.tl-block-badge').textContent);
    check('tl-countup-not-partial', !!cu && !cu.classList.contains('is-partial'), cu && cu.className);
    check('tl-countup-class', !!cu && cu.classList.contains('is-countup'), cu && cu.className);
    check('tl-countup-no-weiwancheng', !!cu && !(cu.textContent || '').includes('未完成'), cu && cu.textContent);
    check('tl-countup-corner-label', !!cu
      && getComputedStyle(cu, '::after').content.includes('正计时'),
      cu && getComputedStyle(cu, '::after').content);
    check('tl-countup-keeps-pause', !!cu && (cu.textContent || '').includes('暂停 7 分钟'), cu && cu.textContent);
    check('tl-partial-still-marked', !!pt && pt.classList.contains('is-partial')
      && !!pt.querySelector('.tl-block-badge') && pt.querySelector('.tl-block-badge').textContent === '未完成',
      pt && pt.className);
    check('tl-done-no-badge', !!dn && !dn.querySelector('.tl-block-badge') && !dn.classList.contains('is-countup'),
      dn && dn.className);
    check('tl-countup-tooltip', !!cu && cu.title.includes('正计时'), cu && cu.title);

    // ---------- 2. 专注页「今天记录」 ----------
    registry.activate('pomodoro');
    await waitFor(() => document.querySelector('.pom-root, .pomodoro-page'), 12000);
    await sleep(600);
    const rowOf = (title) => [...document.querySelectorAll('.today-log-row')]
      .find(r => (r.textContent || '').includes(title));
    const cuRow = rowOf('课程论文');
    const ptRow = rowOf('文献泛读');
    const dnRow = rowOf('写提纲');
    check('log-countup-row', !!cuRow, '');
    check('log-countup-flag', !!cuRow && cuRow.querySelector('.today-log-flag').textContent === '正计时',
      cuRow && cuRow.querySelector('.today-log-flag') && cuRow.querySelector('.today-log-flag').textContent);
    check('log-countup-not-partial', !!cuRow && !cuRow.classList.contains('is-partial'), cuRow && cuRow.className);
    check('log-countup-no-zhongtu', !!cuRow && !(cuRow.textContent || '').includes('中途'), cuRow && cuRow.textContent);
    check('log-partial-flag', !!ptRow && ptRow.querySelector('.today-log-flag').textContent === '中途',
      ptRow && ptRow.querySelector('.today-log-flag') && ptRow.querySelector('.today-log-flag').textContent);
    check('log-done-flag', !!dnRow && dnRow.querySelector('.today-log-flag').textContent === '完成',
      dnRow && dnRow.querySelector('.today-log-flag') && dnRow.querySelector('.today-log-flag').textContent);

    // ---------- 3. 统计页：完成率只算番茄，正计时不进分母 ----------
    registry.activate('stats');
    await waitFor(() => document.querySelector('.stats-page'), 12000);
    await sleep(900);
    const rate = document.querySelector('[data-ref="kpiRate"]');
    check('stats-rate-excludes-countup', !!rate && String(rate.textContent).trim() === '50',
      rate && rate.textContent);
    const count = document.querySelector('[data-ref="kpiCount"]');
    check('stats-count-only-pomodoro', !!count && String(count.textContent).trim() === '1',
      count && count.textContent);
    const mins = document.querySelector('[data-ref="kpiMinutes"], [data-ref="kpiFocus"]');
    check('stats-minutes-keep-countup', !mins || /2\s*小时\s*20\s*分|2h20|140/.test(mins.textContent),
      mins && mins.textContent);

    store.replace(base, 'qa-r140-restore');
    await sleep(200);
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  out.ok = out.checks.length > 0 && out.checks.every((c) => c.pass);
  return out;
})()

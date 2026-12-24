/* 统计页「任务时间分布」时间范围按钮：全部 / 本周 / 本月 / 本季度 / 本年。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 12000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(120);
    }
    return null;
  };
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  try {
    await waitFor(() => registry.activeId, 15000);
    await sleep(1600);
    const base = JSON.parse(JSON.stringify(store.get()));
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const at = (yy, mm, dd) => new Date(yy, mm, dd, 10, 0, 0).getTime();
    const day = (ts) => ({ start: ts, end: ts + 60 * 60000, min: 60, kind: 'focus', taskId: null, taskTitle: '', taskTag: '' });
    const sessions = [
      day(at(y, m, 2)),
      day(at(y, m, 1)),
      day(at(y, m - 1, 10)),
      day(at(y, 1, 10)),
      day(at(y - 1, 11, 10)),
    ];
    sessions[0].taskTitle = '周任务';
    sessions[1].taskTitle = '月任务';
    sessions[2].taskTitle = '季度任务';
    sessions[3].taskTitle = '年任务';
    sessions[4].taskTitle = '去年任务';
    store.replace({ ...base, sessions }, 'qa-dist-range-seed');
    registry.activate('stats');
    await waitFor(() => document.querySelector('.dist-card'), 8000);
    await sleep(600);

    const page = () => document.querySelector('.stats-page');
    const names = () => [...document.querySelectorAll('.dist-card .dist-name')].map(x => x.textContent.trim());
    const totalText = () => (document.querySelector('.dist-card [data-ref="total"]')?.textContent || '').trim();
    const buttons = [...document.querySelectorAll('.dist-card .seg button')];
    out.buttons = buttons.map(b => b.textContent.trim());
    check('5 range buttons', buttons.length === 5 && out.buttons.join(',') === '全部,本周,本月,本季度,本年', out.buttons.join(','));
    check('default all active', buttons[0]?.classList.contains('is-active'));

    const click = async (rg) => {
      const btn = document.querySelector('.dist-card .seg button[data-rg="' + rg + '"]');
      btn.click();
      await sleep(420);
    };

    await click('week');
    check('week only current week tasks', names().sort().join(',') === '周任务,月任务', names().join(','));
    check('week total label', totalText().includes('本周累计'), totalText());
    check('week button active', document.querySelector('.dist-card .seg button[data-rg="week"]').classList.contains('is-active'));

    await click('month');
    check('month includes this month + this week', names().sort().join(',') === '周任务,月任务', names().join(','));
    check('month total label', totalText().includes('本月累计'), totalText());

    await click('quarter');
    check('quarter excludes year task', !names().includes('年任务') && names().includes('季度任务') && names().includes('月任务') && names().includes('周任务'), names().join(','));

    await click('year');
    check('year includes year task but not last year', names().includes('年任务') && !names().includes('去年任务'), names().join(','));
    check('year total label', totalText().includes('本年累计'), totalText());

    await click('all');
    check('all includes last year', names().includes('去年任务') && names().includes('年任务') && totalText().includes('累计'), names().join(',') + ' / ' + totalText());

    out.ok = out.errors.length === 0;
    store.replace(base, 'qa-dist-range-restore');
  } catch (e) {
    out.errors.push(String(e && e.stack || e));
    out.ok = false;
  }
  return out;
})()

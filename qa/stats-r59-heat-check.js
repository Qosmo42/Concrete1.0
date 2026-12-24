/* 统计页专项：热力图连续渐变 / 渐变图例 / 日历仍保留五档语义。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 15000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(120);
    }
    return null;
  };
  const out = { ok: false, cases: [], errors: [] };
  try {
    await waitFor(() => registry.activeId, 15000);
    await sleep(1600);
    registry.setEnabled('stats', true);
    registry.activate('stats');
    const page = await waitFor(() => document.querySelector('.stats-page'), 8000);
    if (!page) throw new Error('统计页没有挂载（.stats-page 不存在）');
    await sleep(900);

    const legend = page.querySelector('.heat-legend');
    const bar = legend.querySelector('.heat-legend-bar');
    out.legendBar = Boolean(bar);
    out.legendChips = legend.querySelectorAll('.heat-cell').length;
    out.legendText = (legend.textContent || '').replace(/\s+/g, '');
    out.legendGradient = bar ? getComputedStyle(bar).backgroundImage : '';
    out.legendOk = out.legendBar && out.legendChips === 0
      && /^少多/.test(out.legendText)
      && /linear-gradient/.test(out.legendGradient);

    const base = JSON.parse(JSON.stringify(store.get()));
    const now = new Date();
    // 线性口径：0h = 0%、8h = 99%，一档 96 分钟（1.6 小时）
    const cases = [
      { min: 0, lv: 0 },
      { min: 1, lv: 1 },
      { min: 60, lv: 1 },
      { min: 95, lv: 1 },
      { min: 96, lv: 2 },
      { min: 192, lv: 3 },
      { min: 240, lv: 3 },
      { min: 288, lv: 4 },
      { min: 384, lv: 5 },
      { min: 480, lv: 5 },
      { min: 720, lv: 5 },
    ];
    const start0 = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0).getTime();
    for (const c of cases) {
      const d = JSON.parse(JSON.stringify(base));
      d.sessions = c.min
        ? [{ id: 'qa-r59', start: start0, end: start0 + c.min * 60000, min: c.min, kind: 'focus', taskId: null, taskTitle: '', taskTag: '' }]
        : [];
      store.replace(d, 'qa-r59-heat-' + c.min);
      await sleep(120);
      registry.activate('stats');
      await sleep(240);
      const heatCell = document.querySelector('.heat-grid .heat-cell.is-today');
      const heatClass = heatCell ? heatCell.className : '';
      const bg = heatCell ? getComputedStyle(heatCell).backgroundColor : '';
      registry.activate('calendar');
      await waitFor(() => document.querySelector('.cal-grid'), 8000);
      await sleep(220);
      const calCell = document.querySelector('.cal-cell.is-today');
      const calLv = Number((calCell.className.match(/\blv(\d+)\b/) || [])[1]);
      out.cases.push({ min: c.min, heatClass, bg, calLv, calExpect: c.lv });
    }

    const bgColors = out.cases.map(x => x.bg);
    const rgb = (s) => (String(s).match(/\d+/g) || []).map(Number);
    const near = (s, target, tol) => {
      const v = rgb(s);
      return v.length === 3 && v.every((n, i) => Math.abs(n - target[i]) <= tol);
    };
    const min240 = out.cases.find(x => x.min === 240);
    out.noHeatClasses = out.cases.every(x => !/\blv\d+\b/.test(x.heatClass));
    out.calendarOk = out.cases.every(x => x.calLv === x.calExpect);
    out.distinctColors = new Set(bgColors).size >= 8;
    out.zeroOk = bgColors[0] === 'rgb(238, 243, 236)';
    out.lowOk = near(bgColors[1], [216, 238, 216], 3);
    // 8h = 99%：几乎到最深绿，但不是纯最深（#1f5534）
    out.highOk = near(bgColors[bgColors.length - 1], [32, 86, 53], 4);
    // 4h 正好在线性中点上：色阶第 3 个锚点 #6cb77c
    out.midOk = !!min240 && near(min240.bg, [108, 183, 124], 2);
    out.casesOk = out.noHeatClasses && out.calendarOk && out.distinctColors && out.zeroOk && out.lowOk && out.highOk && out.midOk;
    out.ok = out.legendOk && out.casesOk;
    out.checks = [
      { name: '图例是一条连续渐变条', pass: out.legendOk, detail: out.legendText + ' / ' + out.legendGradient },
      { name: '热力格不再用 lv 固定档位', pass: out.noHeatClasses, detail: JSON.stringify(out.cases.map(x => [x.min, x.heatClass])) },
      { name: '日历五档按 96 分钟线性分档', pass: out.calendarOk, detail: JSON.stringify(out.cases.map(x => [x.min, x.calLv])) },
      { name: '11 个时长产生至少 8 种颜色（多于五档）', pass: out.distinctColors, detail: new Set(bgColors).size + ' colors' },
      { name: '0 分钟中性底 / 1 分钟最浅绿', pass: out.zeroOk && out.lowOk, detail: JSON.stringify([bgColors[0], bgColors[1]]) },
      { name: '4 小时落在色阶中点', pass: out.midOk, detail: min240 && min240.bg },
      { name: '8 小时≈99% 满格（接近最深绿）', pass: out.highOk, detail: bgColors[bgColors.length - 1] },
    ];
    store.replace(base, 'qa-r59-heat-restore');
    await sleep(180);
  } catch (e) {
    out.errors.push(String(e && e.stack || e));
  }
  return out;
})()

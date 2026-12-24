/* 第三轮补充：日历年历 DOM 必须显示校正后的 2027 / 2030 月首与除夕、春节。 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, steps: [] };
  const waitFor = async (fn, timeout = 6000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(60);
    }
    return null;
  };
  const readCell = (day) => {
    const cell = document.querySelector('.cal-grid button[data-day="' + day + '"]');
    if (!cell) return null;
    const lunar = cell.querySelector('.cal-lunar');
    const fest = cell.querySelector('.cal-festival');
    return { lunar: lunar ? lunar.textContent : '', festival: fest ? fest.textContent : '', text: cell.textContent || '' };
  };
  try {
    const { registry } = window.__ff;
    registry.activate('calendar');
    const grid = await waitFor(() => document.querySelector('.cal-grid'), 8000);
    if (!grid) throw new Error('calendar grid missing');

    // 当前是 2026-11：先到下一年 2027-11，再点月份条回到 2027-02。
    document.querySelector('[data-ref="calNextYear"]').click();
    await sleep(180);
    const febBtn = document.querySelector('.cal-months button[data-m="1"]');
    if (!febBtn) throw new Error('calendar month button missing');
    febBtn.click();
    await sleep(220);
    out.steps.push({ y2027Feb5: readCell('2027-02-05'), y2027Feb6: readCell('2027-02-06') });

    // 连续下一年到 2030-02。
    document.querySelector('[data-ref="calNextYear"]').click();
    await sleep(120);
    document.querySelector('[data-ref="calNextYear"]').click();
    await sleep(120);
    document.querySelector('[data-ref="calNextYear"]').click();
    await sleep(220);
    out.steps.push({ y2030Feb2: readCell('2030-02-02'), y2030Feb3: readCell('2030-02-03') });

    out.ok = out.steps[0].y2027Feb5 && out.steps[0].y2027Feb5.lunar === '腊月廿九' && out.steps[0].y2027Feb5.festival === '除夕'
      && out.steps[0].y2027Feb6 && out.steps[0].y2027Feb6.lunar === '正月初一' && out.steps[0].y2027Feb6.festival === '春节'
      && out.steps[1].y2030Feb2 && out.steps[1].y2030Feb2.lunar === '腊月三十' && out.steps[1].y2030Feb2.festival === '除夕'
      && out.steps[1].y2030Feb3 && out.steps[1].y2030Feb3.lunar === '正月初一' && out.steps[1].y2030Feb3.festival === '春节';
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()

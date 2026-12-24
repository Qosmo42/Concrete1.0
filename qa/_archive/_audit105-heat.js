/* R105：热力图五档口径（1 / 2 / 3 / 4 / 6 小时）+ 图例渲染 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail: detail === undefined ? '' : detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const sel = await import('app://local/core/selectors.js');
  const cases = [
    [0, 0], [1, 1], [59, 1], [60, 1], [119, 1],
    [120, 2], [179, 2], [180, 3], [239, 3], [240, 4], [359, 4],
    [360, 5], [420, 5], [900, 5], [null, 0],
  ];
  const bad = cases.filter(([m, want]) => sel.heatLevel(m) !== want);
  check('heatLevel 按 1/2/3/4/6 小时分档', bad.length === 0, JSON.stringify(bad.map(([m]) => [m, sel.heatLevel(m)])));

  const { registry } = window.__ff;
  for (let i = 0; i < 20 && !document.querySelector('.heat-legend'); i++) {
    registry.activate('stats');
    await sleep(300);
  }
  await sleep(700);
  const items = [...document.querySelectorAll('.heat-legend .heat-legend-item')];
  check('图例五档', items.length === 5, items.length);
  const texts = items.map((it) => (it.querySelector('.heat-legend-text') || {}).textContent);
  check('图例小时数 1/2/3/4/6', texts.join(',') === '1h,2h,3h,4h,6h', texts.join(','));
  const tips = items.map((it) => it.getAttribute('title') || '');
  check('图例提示写清口径', tips[0].includes('不足 1 小时') && tips[4].includes('6 小时以上'), tips.join(' | '));
  const cells = [...document.querySelectorAll('.heat-grid .heat-cell')];
  check('热力格子渲染', cells.length > 50, cells.length);
  const lvClasses = new Set(cells.map((c) => [...c.classList].find((n) => /^lv[1-5]$/.test(n))).filter(Boolean));
  check('格子只用 lv1–lv5', [...lvClasses].every((n) => ['lv1', 'lv2', 'lv3', 'lv4', 'lv5'].includes(n)), [...lvClasses].join(','));
  const withLv = cells.find((c) => /lv[1-5]/.test(c.className));
  check('格子提示带「达到 Xh 档」', !withLv || /达到 \d+h 档/.test(withLv.getAttribute('title') || ''), withLv && withLv.getAttribute('title'));

  out.ok = out.errors.length === 0;
  return out;
})()

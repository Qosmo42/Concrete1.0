/* R98 纯交互核对：完全不碰 store，只用点击切园，看标签会不会自己跳回去 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry } = window.__ff;
  registry.activate('forest');
  await sleep(2600);
  const exitBtn = document.querySelector('.fm-exit');
  if (exitBtn) { exitBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); await sleep(1200); }
  const sc = () => document.querySelector('.garden-scene');
  const cls = () => (sc() ? sc().className : '');
  const sub = () => ((document.querySelector('[data-ref="gardenSub"]') || {}).textContent || '').trim();
  const next = () => document.querySelector('[data-ref="gardenNext"]').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  const samples = [['start', cls(), sub()]];
  for (let step = 1; step <= 3; step++) {
    next();
    for (let t = 0; t < 8; t++) { await sleep(400); samples.push(['c' + step + '+' + ((t + 1) * 400), cls(), sub()]); }
    await sleep(1600);
    samples.push(['c' + step + '+settled', cls(), sub()]);
  }
  return { ok: true, checks: [], samples };
})()

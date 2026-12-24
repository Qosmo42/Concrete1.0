/* 第二轮回归：挑战中心 → 详情 → 返回中心，关闭/换页后不能残留遮罩或重复弹窗。 */
(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const checks = [];
  const ok = (name, pass, extra) => checks.push({ name, ok: !!pass, extra });
  const waitFor = async (fn, timeout = 2500) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(50);
    }
    return null;
  };
  try {
    ff.store.replace({}, 'qa-challenge-nav');
    await sleep(250);
    ff.registry.activate('forest');
    await sleep(250);
    document.querySelector('[data-ref="challengeBtn"]').click();
    const center = await waitFor(() => document.querySelector('.challenge-center-dialog'));
    ok('center opens', !!center);

    for (let round = 0; round < 3; round += 1) {
      const open = document.querySelector('.challenge-center-dialog [data-challenge-open]');
      if (!open) break;
      open.click();
      const detail = await waitFor(() => document.querySelector('.challenge-detail-dialog'));
      ok('detail opens #' + round, !!detail);
      const back = document.querySelector('[data-back-center]');
      if (back) back.click();
      const centerAgain = await waitFor(() => document.querySelector('.challenge-center-dialog'));
      ok('back to center #' + round, !!centerAgain);
    }

    const detailOpen = document.querySelector('.challenge-center-dialog [data-challenge-open]');
    if (detailOpen) {
      detailOpen.click();
      await waitFor(() => document.querySelector('.challenge-detail-dialog'));
    }
    ff.registry.activate('pomodoro');
    await sleep(200);
    const host = document.getElementById('dialog-host');
    ok('page switch closes challenge dialog', !!host && host.hidden && host.childElementCount === 0);

    ff.registry.activate('forest');
    await sleep(200);
    document.querySelector('[data-ref="challengeBtn"]').click();
    await waitFor(() => document.querySelector('.challenge-center-dialog'));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(150);
    const host2 = document.getElementById('dialog-host');
    ok('escape closes center once', !!host2 && host2.hidden && host2.childElementCount === 0);
  } catch (err) {
    ok('no exception', false, err && err.stack ? err.stack : String(err));
  }
  return { ok: checks.every((c) => c.ok), checks };
})()

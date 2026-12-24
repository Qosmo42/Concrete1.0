/* 第四轮边界：共用 dialog-host 的并发。后到的确认框不能把先打开的礼物/确认框直接清掉。 */
(async () => {
  const { store, bus, registry, dailyGift, debug } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const host = document.getElementById('dialog-host');
  const title = () => {
    const h = host && host.querySelector('.dialog h3');
    return h ? h.textContent : '';
  };
  const clickPrimary = () => {
    const b = host && host.querySelector('.dialog .dialog-actions .btn-primary, .dialog .dialog-actions .btn-danger');
    if (b) b.click();
  };
  const clickGhost = () => {
    const b = host && host.querySelector('.dialog .dialog-actions .btn-ghost');
    if (b) b.click();
  };

  const original = JSON.parse(store.snapshotText());
  try {
    // A. 两个确认框连续调用：只画第一个，第一个关掉后第二个才出现。
    const p1 = debug.confirm({ title: 'QA-确认一', body: 'first', okText: '继续' });
    const p2 = debug.confirm({ title: 'QA-确认二', body: 'second', okText: '继续' });
    await sleep(120);
    check('confirm-serial-only-first', title() === 'QA-确认一' && host.querySelectorAll('.dialog').length === 1,
      { title: title(), count: host.querySelectorAll('.dialog').length });
    clickPrimary();
    const r1 = await p1;
    await sleep(140);
    check('confirm-first-resolved', r1 === true, { r1 });
    check('confirm-second-after-first', title() === 'QA-确认二' && host.querySelectorAll('.dialog').length === 1,
      { title: title(), count: host.querySelectorAll('.dialog').length });
    clickGhost();
    const r2 = await p2;
    check('confirm-second-resolved', r2 === false, { r2 });

    // B. 确认框打开时再来输入框：输入框必须排队，不能把确认框清掉。
    const p3 = debug.confirm({ title: 'QA-确认三', okText: '继续' });
    const p4 = debug.prompt({ title: 'QA-输入四', value: 'v' });
    await sleep(120);
    check('prompt-waits-for-confirm', title() === 'QA-确认三', { title: title() });
    clickPrimary();
    await p3;
    await sleep(140);
    check('prompt-shows-after-confirm', title() === 'QA-输入四', { title: title() });
    const input = host.querySelector('.dialog input');
    if (input) { input.value = 'typed'; }
    clickPrimary();
    const r4 = await p4;
    check('prompt-queued-result', r4 === 'typed', { r4 });

    // C. 每日礼物先打开：确认框不能立刻覆盖，要等礼物关掉。
    const gift = dailyGift.show({ store, registry, qa: true, force: true });
    await sleep(160);
    check('gift-opened', !!gift && gift.shown === true && !!host.querySelector('.daily-gift-dialog'), gift);
    const p5 = debug.confirm({ title: 'QA-礼物后确认', okText: '继续' });
    await sleep(150);
    check('confirm-waits-for-gift', !!host.querySelector('.daily-gift-dialog') && title() !== 'QA-礼物后确认', { title: title() });
    clickPrimary();
    await sleep(140);
    check('confirm-after-gift-closed', title() === 'QA-礼物后确认', { title: title() });
    clickPrimary();
    const r5 = await p5;
    check('confirm-after-gift-resolved', r5 === true, { r5 });

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  } finally {
    try { host.hidden = true; host.innerHTML = ''; } catch (e) { /* 忽略 */ }
    try { store.replace(original, 'qa-r74-dialog-restore'); } catch (e) { /* 忽略 */ }
    try { bus.emit('settings:changed'); } catch (e) { /* 忽略 */ }
  }
  return out;
})()

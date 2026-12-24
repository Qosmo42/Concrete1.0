/* R91 专注层全屏按钮：进入/退出全屏与图标状态 */
(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  try {
    ff.registry.activate('pomodoro');
    await sleep(600);
    document.querySelector('#sidebarFocus').click();
    await sleep(700);
    const btn = document.querySelector('.focus-mode .fm-full');
    check('full-button-exists', !!btn, !!btn);
    check('full-button-initial', btn && btn.getAttribute('aria-pressed') === 'false' && /全屏/.test(btn.title), btn && btn.title);
    btn.click();
    await sleep(900);
    check('full-enter', !!document.fullscreenElement, document.fullscreenElement && document.fullscreenElement.tagName);
    check('full-icon-compress', btn && btn.classList.contains('is-on') && /退出全屏/.test(btn.title), btn && btn.className + '/' + btn.title);
    btn.click();
    await sleep(900);
    check('full-exit', !document.fullscreenElement, document.fullscreenElement && document.fullscreenElement.tagName);
    check('full-icon-expand', btn && !btn.classList.contains('is-on') && /全屏/.test(btn.title), btn && btn.className + '/' + btn.title);
    document.querySelector('.focus-mode .fm-exit').click();
    await sleep(700);
    out.ok = out.errors.length === 0;
  } catch (e) {
    out.errors.push({ name: 'exception', detail: String(e && e.stack || e) });
  }
  console.log('EVAL_RESULT ' + JSON.stringify(out));
  if (window.ff && window.ff.qaDone) window.ff.qaDone(out);
})();

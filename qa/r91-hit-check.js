/* R91 命中测试：打开再关闭专注模式后，页面按钮是否还能收到鼠标 */
(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  const at = (elm) => {
    const r = elm.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  };
  const probe = (elm) => {
    const p = at(elm);
    const hit = document.elementFromPoint(p.x, p.y);
    return { x: p.x, y: p.y, hit: hit ? (hit.tagName + '.' + hit.className) : null, isSelf: hit === elm || elm.contains(hit) };
  };
  try {
    ff.registry.activate('pomodoro');
    await sleep(800);
    const btn25 = document.querySelector('[data-preset="25"]')
      || Array.from(document.querySelectorAll('button')).find((b) => /^\s*25\s*(分钟)?\s*$/.test(b.textContent || ''));
    check('preset-25-found', !!btn25, btn25 && btn25.outerHTML.slice(0, 80));
    check('preset-25-hit-before', !!btn25 && probe(btn25).isSelf, btn25 && probe(btn25));

    document.querySelector('#sidebarFocus').click();
    await sleep(400);
    document.querySelector('.focus-mode .fm-exit').click();
    await sleep(700);

    const shell = document.getElementById('shell');
    check('shell-inert-cleared', !shell.hasAttribute('inert'), shell.getAttribute('inert'));
    const fm = document.querySelector('.focus-mode');
    check('overlay-closed', fm.dataset.open === '0', fm.dataset.open);
    check('overlay-visibility', getComputedStyle(fm).visibility === 'hidden', getComputedStyle(fm).visibility);
    check('overlay-pointer-events', getComputedStyle(fm).pointerEvents === 'none', getComputedStyle(fm).pointerEvents);
    const p1 = probe(btn25);
    check('preset-25-hit-after', !!btn25 && p1.isSelf, p1);
    // 计时器忙碌时预设本就不可改；先回到空闲，再验证点击真的落到按钮上。
    if (ff.timer.snapshot().status !== 'idle') ff.timer.terminate();
    await sleep(200);
    btn25.click();
    await sleep(200);
    check('preset-25-click-works', Math.round((ff.timer.snapshot().targetMs || 0) / 60000) === 25, ff.timer.snapshot().targetMs);
    const p2 = probe(document.querySelector('#sidebarFocus'));
    check('sidebar-focus-hit-after', probe(document.querySelector('#sidebarFocus')).isSelf, p2);
    const p3 = probe(document.querySelector('#sidebarFull'));
    check('sidebar-full-hit-after', probe(document.querySelector('#sidebarFull')).isSelf, p3);
    out.ok = out.errors.length === 0;
  } catch (e) {
    out.errors.push({ name: 'exception', detail: String(e && e.stack || e) });
  }
  const line = 'EVAL_RESULT ' + JSON.stringify(out);
  console.log(line);
  if (window.ff && window.ff.qaDone) window.ff.qaDone(out);
})();

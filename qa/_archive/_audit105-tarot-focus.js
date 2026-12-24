/* R105 检修验证：塔罗弹层焦点陷阱（Tab 不能跑出弹层） */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry } = window.__ff;
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail: detail === undefined ? '' : detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const click = (n) => n && n.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));

  for (let i = 0; i < 20 && !document.querySelector('.toolkit-page'); i++) {
    registry.activate('toolkit');
    await sleep(300);
  }
  await sleep(600);
  const page = document.querySelector('.toolkit-page');
  check('小工具页已渲染', !!page);
  if (!page) return out;

  const overlay = document.querySelector('[data-ref="tarotOverlay"]');
  click(page.querySelector('[data-ref="tarotOpen"]'));
  await sleep(400);
  check('塔罗弹层打开', overlay.classList.contains('is-open'));

  const focusables = () => [...overlay.querySelectorAll(
    'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
  )].filter((n) => n.getClientRects().length > 0);
  const list = focusables();
  check('弹层内有可聚焦元素', list.length >= 2, list.length);

  // 末尾 Tab 应回到第一个
  const last = list[list.length - 1];
  const first = list[0];
  last.focus();
  check('焦点落在最后一个控件', document.activeElement === last);
  const e1 = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  document.dispatchEvent(e1);
  await sleep(120);
  check('末尾 Tab 被拦下并回到首控件', document.activeElement === first && e1.defaultPrevented, document.activeElement && document.activeElement.className);

  // 首控件 Shift+Tab 应跳到最后一个
  first.focus();
  const e2 = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
  document.dispatchEvent(e2);
  await sleep(120);
  check('首控件 Shift+Tab 绕到末控件', document.activeElement === last && e2.defaultPrevented, document.activeElement && document.activeElement.className);

  // 焦点跑到弹层外，Tab 应被拉回
  const outside = document.querySelector('.nav a, nav a, header a');
  if (outside) {
    outside.focus();
    check('焦点先放到弹层外', !overlay.contains(document.activeElement));
    const e3 = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(e3);
    await sleep(120);
    check('弹层外 Tab 被拉回弹层内', overlay.contains(document.activeElement) && e3.defaultPrevented, document.activeElement && document.activeElement.className);
  } else {
    document.body.focus();
    const e3 = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(e3);
    await sleep(120);
    check('弹层外 Tab 被拉回弹层内', overlay.contains(document.activeElement) && e3.defaultPrevented, document.activeElement && document.activeElement.className);
  }

  // Tab 拦截不能影响 Esc 关闭
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await sleep(300);
  check('Esc 仍能关闭弹层', !overlay.classList.contains('is-open'));

  out.ok = out.errors.length === 0;
  return out;
})()

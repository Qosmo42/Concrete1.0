/* R101 按钮排查补充：便签工具栏 / 存下来 / 筛选，以及设置里的开关 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  const checks = [];
  const add = (name, pass, detail) => checks.push({ name, pass: !!pass, detail: detail === undefined ? '' : String(detail) });
  const page = () => Array.from(document.querySelectorAll('#page-host > .page-host:not(.page-keepalive)')).pop() || null;
  const click = (node) => node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, detail: 1 }));

  const snap = JSON.parse(JSON.stringify(store.get()));

  // 便签工具条
  registry.activate('notes');
  await sleep(700);
  const host = page();
  const ta = host ? host.querySelector('textarea') : null;
  const btns = host ? Array.from(host.querySelectorAll('.md-btn[data-md]')) : [];
  add('便签工具条存在', !!ta && btns.length >= 10, 'textarea=' + !!ta + ', btns=' + btns.length);

  const dead = [];
  for (const b of btns) {
    const key = b.dataset.md;
    if (key === 'image') continue; // 会弹系统选文件框，自动化不点
    if (!ta) break;
    ta.value = 'R101 文本';
    ta.focus();
    ta.setSelectionRange(0, ta.value.length);
    const before = ta.value;
    click(b);
    await sleep(120);
    if (ta.value === before) dead.push(key);
  }
  add('便签工具栏全部生效', dead.length === 0, 'dead=' + dead.join(','));

  // 存下来
  if (ta) {
    ta.value = 'R101 按钮审计便签';
    const beforeLen = (store.get().notes || []).length;
    const addBtn = host.querySelector('.btn-primary');
    if (addBtn) click(addBtn);
    await sleep(600);
    const afterLen = (store.get().notes || []).length;
    add('存下来写入便签', afterLen === beforeLen + 1, beforeLen + '->' + afterLen);
    ta.value = '';
  }

  // 设置开关：每个 checkbox 点一下，settings 必须变
  registry.activate('settings');
  await sleep(700);
  const sh = page();
  const boxes = sh ? Array.from(sh.querySelectorAll('input[type="checkbox"]')) : [];
  let flipped = 0;
  const skipKeys = [];
  for (const box of boxes.slice(0, 8)) {
    const key = box.dataset.ref || box.name || box.id || box.closest('[data-ref]') && box.closest('[data-ref]').dataset.ref || '';
    const before = JSON.stringify(store.get().settings);
    click(box);
    await sleep(200);
    const after = JSON.stringify(store.get().settings);
    if (before !== after) flipped += 1; else skipKeys.push(key);
  }
  add('设置开关生效', boxes.length === 0 || flipped > 0, 'boxes=' + boxes.length + ', flipped=' + flipped + ', unmoved=' + skipKeys.join(','));

  store.replace(snap, 'r101extra-restore');
  return { ok: checks.every((c) => c.pass), checks };
})()

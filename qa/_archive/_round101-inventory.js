/* R101 按钮清单（只读）：逐页列出可见按钮，给后面的功能审计定范围 */
(async () => {
  const { registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: true, checks: [], errors: [], inventory: [] };
  const ids = registry.list().map((m) => m.id);
  for (const id of ids) {
    if (!registry.isEnabled(id)) continue;
    registry.activate(id);
    await sleep(id === 'whiteboard' ? 600 : 320);
    const host = document.querySelector('#page-host > .page-host');
    if (!host) { out.inventory.push({ page: id, buttons: ['(no host)'] }); continue; }
    const list = Array.from(host.querySelectorAll('button, [role="button"]')).map((b) => {
      const rect = b.getBoundingClientRect();
      const label = String(b.getAttribute('title') || b.getAttribute('aria-label') || b.textContent || '')
        .replace(/\s+/g, ' ').trim().slice(0, 24);
      return (rect.width > 2 && rect.height > 2 ? '' : '(hidden)') + (b.disabled ? '(disabled)' : '') + label;
    });
    out.inventory.push({ page: id, count: list.length, buttons: list });
    out.checks.push({ name: id, pass: true, detail: list.length });
  }
  return out;
})()

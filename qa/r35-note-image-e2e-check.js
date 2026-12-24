/* R35 补充：便签本地图片 IPC（QA 跳过人工文件框）→ 缩放 → 写盘 → 协议读取 → 插入正文。 */
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const waitFor = async (fn, timeout = 10000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(100);
    }
    return null;
  };
  try {
    const { registry } = window.__ff;
    const r = await window.ff.pickNoteImage();
    check('pick-image-ok', !!r && r.ok === true, r);
    check('pick-image-url', !!r && /^app:\/\/note-image\/note-[a-z0-9-]+\.png$/.test(r.url || ''), r && r.url);
    check('pick-image-resized-width', !!r && r.width === 1800, r && [r.width, r.height]);
    check('pick-image-resized-height', !!r && r.height === 982, r && [r.width, r.height]);
    const fileRes = r && r.url ? await fetch(r.url) : null;
    check('pick-image-protocol-load', !!fileRes && fileRes.ok && (await fileRes.blob()).size > 0, fileRes && fileRes.status);
    const img = new Image();
    const loaded = r && r.url ? await new Promise((resolve) => {
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = r.url;
      setTimeout(() => resolve(false), 3000);
    }) : false;
    check('pick-image-decode', loaded && img.naturalWidth === 1800, [loaded, img.naturalWidth, img.naturalHeight]);

    await registry.activate('notes');
    const input = await waitFor(() => document.querySelector('#page-host .page-host:not(.page-keepalive) .note-input'), 10000);
    const button = document.querySelector('#page-host .page-host:not(.page-keepalive) .md-btn[data-md="image"]');
    check('notes-input-and-image-button', !!input && !!button, !!input && !!button);
    if (input && button) {
      input.value = '';
      input.focus();
      input.setSelectionRange(0, 0);
      button.click();
      await sleep(1200);
      const okInsert = /^!\[图片\]\(app:\/\/note-image\/note-[a-z0-9-]+\.png\)$/.test(input.value);
      check('notes-image-inserted', okInsert, input.value);
      const inserted = okInsert ? input.value.match(/\((app:\/\/note-image\/[^)]+)\)/)[1] : '';
      const insertedRes = inserted ? await fetch(inserted) : null;
      check('notes-inserted-image-loads', !!insertedRes && insertedRes.ok, insertedRes && insertedRes.status);
      // 上限保护：正文只差 1 字时，不应硬插短地址把便签截断。
      input.value = 'x'.repeat(1999);
      input.setSelectionRange(1999, 1999);
      button.click();
      await sleep(1000);
      check('notes-image-maxlength-guard', input.value.length === 1999 && !input.value.includes('app://'), input.value.length);
      input.value = '';
    }
    out.ok = out.errors.length === 0;
  } catch (e) {
    out.errors.push({ name: 'exception', detail: e && e.message ? e.message : String(e) });
    out.ok = false;
  }
  console.log(JSON.stringify(out));
  return out;
})();

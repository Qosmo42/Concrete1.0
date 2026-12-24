/* 损坏 store.json 启动：主进程在 JSON.parse 失败时必须先留一份 store-corrupt 备份，
   渲染层才会启用空白数据；否则第一次自动保存会把原文件直接覆盖。 */
(async () => {
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  try {
    const meta = window.__ff.store.meta();
    check('store-readonly-not-needed', meta.ready === true, meta);
    check('load-error-mentions-corrupt', /损坏|校验失败|读取失败/.test(String(meta.loadError || '')), meta.loadError);
    const list = await window.ff.backupList();
    const files = (list && list.files) || [];
    const corrupt = files.filter(f => /^store-corrupt-/.test(f.name));
    check('corrupt-backup-exists', corrupt.length >= 1, corrupt);
    out.ok = out.errors.length === 0;
  } catch (e) {
    out.error = e && e.message ? e.message : String(e);
  }
  return out;
})()

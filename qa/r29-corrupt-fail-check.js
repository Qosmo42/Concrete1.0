/* 损坏 store.json 且备份目录不可写：不能启用可写空白数据，必须进入只读保护。 */
(async () => {
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  try {
    const meta = window.__ff.store.meta();
    check('readonly-when-backup-fails', meta.ready === false, meta);
    check('error-says-backup-failed', /备份失败/.test(String(meta.loadError || '')) && /只读/.test(String(meta.loadError || '')) , meta.loadError);
    const before = JSON.stringify(window.__ff.store.get());
    const accepted = window.__ff.store.commit('qa-readonly-probe', (d) => { d.tasks.push({ id: 'should-not-exist' }); });
    const after = JSON.stringify(window.__ff.store.get());
    check('commit-rejected-in-readonly', accepted === false && before === after, { accepted });
    out.ok = out.errors.length === 0;
  } catch (e) {
    out.error = e && e.message ? e.message : String(e);
  }
  return out;
})()

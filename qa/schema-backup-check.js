// 旧 schema 载入：主进程必须在渲染层归一化之前，先把「升级前的原始文本」留一份
// store-preupgrade 快照。否则升级出问题就没法退回。
// 需要配合：qa\run-eval.ps1 -Script schema-backup-check.js -Seed legacy-schema
(async () => {
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  try {
    const model = await import('app://local/core/model.js');
    const data = window.__ff.store.get();
    check('schema-upgraded', data.version === model.SCHEMA_VERSION, { got: data.version, want: model.SCHEMA_VERSION });
    check('legacy-task-migrated', (data.tasks || []).some(t => /QA 旧存档任务/.test(t.title || '')),
      (data.tasks || []).map(t => t.title));

    const list = await window.ff.backupList();
    const snaps = ((list && list.files) || []).filter(f => /^store-preupgrade-/.test(f.name));
    check('preupgrade-snapshot-exists', snaps.length >= 1, snaps);
    if (snaps.length) {
      const r = await window.ff.backupRead(snaps[0].name);
      let version = null;
      try { version = JSON.parse(r.text).version; } catch (e) { version = 'parse-fail'; }
      // 快照必须是「升级前」的原文（version 6），不是升级后的 8
      check('snapshot-keeps-old-version', version === 6, { version, file: snaps[0].name });
    }
    out.ok = out.errors.length === 0;
  } catch (e) {
    out.error = e && e.message ? e.message : String(e);
    out.errors.push({ name: 'exception', pass: false, detail: out.error });
  }
  return out;
})();

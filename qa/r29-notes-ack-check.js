/* 便签小窗指令回执：主窗口写入成功后才返回 ok，失败时小窗不会清空输入。
   这里直接调用 preload 的 notesMiniCommand，走同一套 ff:mini-notes -> notes:mini-ack。 */
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  try {
    const { store } = window.__ff;
    store.replace({}, 'qa-r29-mini-ack');
    await sleep(250);
    const add = await window.ff.notesMiniCommand({ op: 'add', text: 'r29 mini ack' });
    check('mini-add-ack', add && add.ok === true && !!add.id, add);
    check('mini-add-written', !!(store.get().notes || []).find(n => n.id === (add && add.id)), store.get().notes);
    if (add && add.id) {
      const pin = await window.ff.notesMiniCommand({ op: 'pin', id: add.id });
      check('mini-pin-ack', pin && pin.ok === true, pin);
      const del = await window.ff.notesMiniCommand({ op: 'del', id: add.id });
      check('mini-del-ack', del && del.ok === true, del);
      const missing = await window.ff.notesMiniCommand({ op: 'del', id: add.id });
      check('mini-missing-ack-fail', missing && missing.ok === false && !!missing.error, missing);
    }
    const empty = await window.ff.notesMiniCommand({ op: 'add', text: '   ' });
    check('mini-empty-ack-fail', empty && empty.ok === false && !!empty.error, empty);
    out.ok = out.errors.length === 0;
  } catch (e) {
    out.error = e && e.message ? e.message : String(e);
  }
  return out;
})()

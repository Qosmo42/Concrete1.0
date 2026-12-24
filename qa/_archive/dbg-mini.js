(async () => {
  const { store } = window.__ff;
  const before = store.get().notes.length;
  let open = null;
  try { open = await window.ff.setNotesMini(true); } catch (e) { open = 'err:' + e.message; }
  await new Promise(r => setTimeout(r, 1200));
  let list = null;
  try { list = await window.ff.notesMiniList(); } catch (e) { list = 'err:' + e.message; }
  const miniCount = list && list.notes ? list.notes.length : null;
  try { await window.ff.notesMiniCommand({ op: 'add', text: '来自小窗的一句话：明早九点组会。' }); } catch (e) { /* 忽略 */ }
  await new Promise(r => setTimeout(r, 1500));
  const after = store.get().notes.length;
  const top = store.get().notes.find(n => n.text.indexOf('来自小窗') === 0);
  let refresh = null;
  try { refresh = await window.ff.notesMiniList(); } catch (e) { /* 忽略 */ }
  const miniAfter = refresh && refresh.notes ? refresh.notes.length : null;
  try { await window.ff.setNotesMini(false); } catch (e) { /* 忽略 */ }
  return { before, open, miniCount, after, top: top ? top.text : null, miniAfter };
})();

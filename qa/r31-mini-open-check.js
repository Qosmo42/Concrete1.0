/* 第三轮：便签小窗加载 / Markdown 工具栏截图夹具（FF_EVAL） */
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const ff = window.__ff;
  const note = {
    id: 'r31-mini-' + Date.now(),
    text: '==小窗高亮== **加粗**\n1. 第一项\n2. 第二项',
    pinned: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  ff.store.commit('note:add', (d) => { d.notes.unshift(note); });
  await sleep(900);
  await window.ff.setNotesMini(true);
  await sleep(3200);
  const status = await window.ff.notesMiniStatus();
  const list = await window.ff.notesMiniList();
  ff.store.commit('note:del', (d) => { d.notes = (d.notes || []).filter(n => n.id !== note.id); });
  await sleep(150);
  await window.ff.setNotesMini(false);
  return { ok: !!status.open && !!(list.notes || []).find(n => n.id === note.id), open: status.open, listed: !!(list.notes || []).find(n => n.id === note.id) };
})();

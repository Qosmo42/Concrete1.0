(async () => {
  const { registry } = window.__ff;
  const defs = typeof registry.list === 'function' ? registry.list() : (registry.modules || []);
  const ids = defs.map((m) => m.id);
  const nav = Array.from(document.querySelectorAll('#nav [data-nav]')).map((n) => n.dataset.nav);
  let notes = null;
  try {
    registry.activate('notes');
    await new Promise((r) => setTimeout(r, 400));
    notes = {
      page: !!document.querySelector('.notes-page'),
      cards: document.querySelectorAll('.note-card').length,
      side: !!document.querySelector('.notes-side'),
    };
  } catch (e) { notes = 'err:' + e.message; }
  return {
    ok: ids.length === 13 && nav.length === 13 && notes.page,
    checks: [
      { name: '模块数 13', pass: ids.length === 13, detail: ids.join(',') },
      { name: '导航 13 项', pass: nav.length === 13, detail: nav.join(',') },
      { name: '便签页挂载', pass: notes.page && notes.side, detail: JSON.stringify(notes) },
    ],
    ids, nav, notes,
  };
})();

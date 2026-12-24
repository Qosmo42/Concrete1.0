/* 第三轮：打包版冒烟（FF_EVAL） */
(async () => {
  const info = await window.ff.info();
  const notesToolbar = await new Promise((resolve) => {
    setTimeout(() => {
      try {
        const ff = window.__ff;
        ff.registry.activate('notes');
        setTimeout(() => {
          const tb = document.querySelector('.notes-page .md-toolbar');
          resolve({ toolbar: !!tb, buttons: tb ? tb.querySelectorAll('.md-btn').length : 0 });
        }, 120);
      } catch (e) { resolve({ error: e && e.message }); }
    }, 300);
  });
  return { ok: true, info, notesToolbar };
})();

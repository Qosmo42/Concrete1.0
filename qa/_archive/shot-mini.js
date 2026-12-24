(async () => {
  await window.ff.setNotesMini(true);
  await new Promise(r => setTimeout(r, 8000));
  await window.ff.setNotesMini(false);
  return { ok: true };
})();

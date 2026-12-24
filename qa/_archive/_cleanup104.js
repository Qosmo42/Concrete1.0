(async () => {
  const s = window.__ff.store;
  const keep = s.get().settings;
  s.replace({ settings: keep }, 'qa104-cleanup');
  await new Promise((r) => setTimeout(r, 800));
  const d = s.get();
  return {
    ok: d.sessions.length === 0 && (d.garden.collection || []).length === 0,
    sessions: d.sessions.length,
    collection: (d.garden.collection || []).length,
  };
})()

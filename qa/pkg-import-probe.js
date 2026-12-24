(async () => {
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  await wait(300);
  const has = !!(window.ff && typeof window.ff.importRead === 'function');
  let r = null;
  try {
    r = await window.ff.importRead();
  } catch (e) {
    r = { thrown: String(e && e.message || e) };
  }
  return {
    has,
    ok: !!(r && r.ok),
    keys: r ? Object.keys(r) : [],
    len: r && typeof r.text === 'string' ? r.text.length : -1,
    filePath: r && r.filePath,
    error: r && r.error,
    canceled: r && r.canceled,
    thrown: r && r.thrown,
  };
})()

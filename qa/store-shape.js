(async () => {
  const d = window.__ff.store.get();
  const shape = {};
  for (const k of Object.keys(d)) {
    const v = d[k];
    if (Array.isArray(v)) shape[k] = { array: v.length, sample: v[0] ? Object.keys(v[0]) : [] };
    else if (v && typeof v === 'object') shape[k] = { keys: Object.keys(v), sample: JSON.stringify(v).slice(0, 280) };
    else shape[k] = v;
  }
  return shape;
})()

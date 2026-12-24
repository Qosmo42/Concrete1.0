/* R99 数据迁移：旧 decor → 按园 placed；空摆放不被重新播种 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { store } = window.__ff;
  const checks = [];
  const push = (name, pass, detail) => checks.push({ name, pass: !!pass, detail: String(detail == null ? '' : detail) });
  const now = Date.now();
  const s = store.get();
  const treeIds = ['spring_樱花', 'spring_竹子', 'spring_紫藤'];
  const col = treeIds.map((id) => ({ speciesId: id, firstAt: now - 86400000, lastAt: now, totalMin: 620, count: 30 }));
  const decor = [];
  for (const id of treeIds) for (let i = 0; i < 30; i++) decor.push(id + '#' + i); // 90 株
  const rest = { flower: [], tree: [], grove: [] };

  // ① 只有旧 decor（没有 placed）：90 株树应分成 树木花园 60 + 树林花园 30
  const g1 = { ...(s.garden || {}) };
  delete g1.placed;
  store.replace({ ...s, garden: { ...g1, collection: col, decor: decor.slice(), slots: {}, layout: {} } }, 'mig1');
  await sleep(400);
  let p = store.get().garden.placed || rest;
  push('旧 decor 90 株树 → 60 / 30', p.tree.length === 60 && p.grove.length === 30, p.tree.length + ' / ' + p.grove.length);
  push('迁移后无重复 key', new Set([...p.tree, ...p.grove]).size === 90, new Set([...p.tree, ...p.grove]).size);
  push('旧 decor 只填树木类两园', p.flower.length === 0, p.flower.length);

  // ② 明确清空（placed 三园为空 + decor 为空）：不能再被重新播种
  store.replace({ ...s, garden: { ...g1, collection: col, placed: { flower: [], tree: [], grove: [] }, decor: [], slots: {}, layout: {} } }, 'mig2');
  await sleep(400);
  p = store.get().garden.placed || rest;
  push('清空后不会被重新播种', p.flower.length + p.tree.length + p.grove.length === 0, JSON.stringify({ f: p.flower.length, t: p.tree.length, g: p.grove.length }));

  // ③ 同一株跨园并存不会被去重掉
  store.replace({ ...s, garden: { ...g1, collection: col, placed: { flower: [], tree: ['spring_樱花#0'], grove: ['spring_樱花#0'] }, decor: [], slots: {}, layout: {} } }, 'mig3');
  await sleep(400);
  p = store.get().garden.placed;
  push('同一株在两园都保留', p.tree.includes('spring_樱花#0') && p.grove.includes('spring_樱花#0'), JSON.stringify(p));

  // ④ 超出本园格数的放置会被夹到格子数
  const many = [];
  for (const id of treeIds) for (let i = 0; i < 30; i++) many.push(id + '#' + i);
  store.replace({ ...s, garden: { ...g1, collection: col, placed: { flower: [], tree: many, grove: many }, decor: [], slots: {}, layout: {} } }, 'mig4');
  await sleep(400);
  p = store.get().garden.placed;
  push('每园最多夹到 60 格', p.tree.length === 60 && p.grove.length === 60, p.tree.length + ' / ' + p.grove.length);

  return { ok: checks.every((c) => c.pass), checks };
})()

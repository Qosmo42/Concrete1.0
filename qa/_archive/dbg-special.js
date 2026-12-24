(async () => {
  const mod = await import('app://local/data/plants.js');
  let seed = 20261110;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const counts = { special: 0, spring: 0, summer: 0, autumn: 0, winter: 0 };
  let tree = 0;
  for (let i = 0; i < 20000; i++) {
    const p = mod.drawSeed('autumn', rand);
    counts[p.season] = (counts[p.season] || 0) + 1;
    if (p.type === 'tree') tree++;
  }
  return { counts, specialRate: counts.special / 20000, treeRate: tree / 20000 };
})();

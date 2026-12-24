// 演示数据：花草园 160 株、树木园 60 株，用于上限截图与切页验收。只写 qa/demo-data。
(async () => {
  const { store } = window.__ff;
  const now = Date.now();
  const day = 86400000;
  const flowerRows = [
    ['spring_三叶草丛', 30, 30],
    ['spring_铃兰', 30, 30],
    ['spring_薰衣草', 30, 30],
    ['spring_康乃馨', 30, 30],
    ['spring_仙客来', 30, 30],
    ['summer_蒲公英丛', 30, 30],
  ];
  const treeRows = [
    ['spring_竹子', 30, 20],
    ['spring_樱花树', 30, 20],
    ['autumn_苹果树', 30, 20],
  ];
  const collection = [];
  const decor = [];
  for (const [speciesId, count, placed] of flowerRows.concat(treeRows)) {
    collection.push({
      speciesId,
      firstAt: now - day,
      lastAt: now - 3600000,
      totalMin: 200,
      count,
      lastTaskTitle: '',
      lastTaskTag: '',
    });
    for (let i = 0; i < placed; i++) decor.push(speciesId + '#' + i);
  }

  store.commit('demo-garden-limits', (d) => {
    d.settings.ui.gardenTab = 'flower';
    d.garden.collection = collection;
    d.garden.decor = decor;
    d.garden.layout = {};
  });
  return {
    species: collection.length,
    flowerPlaced: flowerRows.reduce((n, x) => n + x[2], 0),
    treePlaced: treeRows.reduce((n, x) => n + x[2], 0),
    total: decor.length,
  };
})();

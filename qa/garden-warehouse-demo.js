// 演示数据：花园仓库 / 固定尺寸截图。只写 qa/demo-data，不碰真实存档。
(async () => {
  const { store } = window.__ff;
  const now = Date.now();
  const day = 86400000;
  const flowerRows = [
    ['spring_三叶草丛', 12, 6, 20],
    ['spring_铃兰', 10, 4, 16],
    ['spring_薰衣草', 8, 3, 13],
    ['spring_康乃馨', 6, 2, 9],
    ['summer_蒲公英丛', 7, 3, 7],
    ['autumn_水稻', 5, 2, 4],
  ];
  const treeRows = [
    ['spring_竹子', 8, 3, 9],
    ['spring_樱花树', 6, 2, 7],
    ['autumn_苹果树', 4, 1, 5],
  ];
  const collection = [];
  const decor = [];
  for (const [speciesId, count, placed, daysAgo] of flowerRows.concat(treeRows)) {
    collection.push({
      speciesId,
      firstAt: now - daysAgo * day,
      lastAt: now - daysAgo * day,
      totalMin: 200,
      count,
      lastTaskTitle: '',
      lastTaskTag: '',
    });
    for (let i = 0; i < placed; i++) decor.push(speciesId + '#' + i);
  }

  store.commit('demo-garden-warehouse', (d) => {
    d.settings.ui.gardenTab = 'flower';
    d.garden.collection = collection;
    d.garden.decor = decor;
    d.garden.layout = {};
  });
  return {
    species: collection.length,
    total: collection.reduce((n, x) => n + x.count, 0),
    placed: decor.length,
  };
})();

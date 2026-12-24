// 空状态演示：没有在种的树，只有今日种子（用来看「种下它」那张卡）
(async () => {
  const { store } = window.__ff;
  const now = Date.now();
  store.commit('qa-empty', (d) => {
    d.garden.current = null;
    d.garden.daily = { date: '2026-11-09', speciesId: 'autumn_秋菊' };
  });
  return { daily: store.get().garden.daily, current: store.get().garden.current, collected: store.get().garden.collection.length };
})();

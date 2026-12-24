// 数据层：旧存档没有 decor 时仍只铺前 80 株；显式 decor 按花草 160 / 树木 60 清洗，合计不超过 220。
(async () => {
  const model = await import('app://local/core/model.js');
  const plants = await import('app://local/data/plants.js');
  const flowers = plants.PLANTS.filter(p => p.type === 'flower').slice(0, 2);
  const trees = plants.PLANTS.filter(p => p.type === 'tree').slice(0, 1);

  const legacy = model.normalizeData({
    garden: {
      collection: [
        { speciesId: flowers[0].id, count: 30 },
        { speciesId: flowers[1].id, count: 30 },
        { speciesId: trees[0].id, count: 30 },
      ],
    },
  }).data.garden.decor;

  const cleared = model.normalizeData({
    garden: {
      collection: [
        { speciesId: flowers[0].id, count: 4 },
        { speciesId: trees[0].id, count: 3 },
      ],
      decor: [],
    },
  }).data.garden.decor;

  const explicit = model.normalizeData({
    garden: {
      collection: [{ speciesId: flowers[0].id, count: 4 }],
      decor: [flowers[0].id + '#2', flowers[0].id + '#2', 'missing#0', flowers[0].id + '#9'],
    },
  }).data.garden.decor;

  // 额度按园算：花草园 cells、树木花园 cells、树林花园 cells（树木多出来的落到第二座树园）
  const CAP_F = plants.GARDEN_KINDS.flower.cells;
  const CAP_T = plants.GARDEN_KINDS.tree.cells + plants.GARDEN_KINDS.grove.cells;
  const decor = [];
  for (let i = 0; i < 200; i++) decor.push(flowers[0].id + '#' + i);
  for (let i = 0; i < 200; i++) decor.push(trees[0].id + '#' + i);
  const capped = model.normalizeData({
    garden: {
      collection: [
        { speciesId: flowers[0].id, count: 200 },
        { speciesId: trees[0].id, count: 200 },
      ],
      decor,
    },
  }).data.garden.decor;
  const cappedFlower = capped.filter((key) => key.startsWith(flowers[0].id + '#')).length;
  const cappedTree = capped.filter((key) => key.startsWith(trees[0].id + '#')).length;

  const slotData = model.normalizeData({
    garden: {
      collection: [
        { speciesId: flowers[0].id, count: 4 },
        { speciesId: trees[0].id, count: 2 },
      ],
      slots: {
        flower: {
          [flowers[0].id + '#0']: 0,
          [flowers[0].id + '#1']: 1,
          [flowers[0].id + '#2']: 1,
          [flowers[0].id + '#3']: 200,
        },
        tree: {
          [flowers[0].id + '#0']: 0,
          [trees[0].id + '#0']: 10,
          [trees[0].id + '#1']: 65,
        },
      },
    },
  }).data.garden.slots;

  const aliasPair = Object.entries(plants.PLANT_ID_ALIASES)
    .map(([from, to]) => [from, plants.PLANT_ID_ALIASES[to] || to])
    .find(([from, to]) => {
      const p = plants.plantById(to);
      const legal = (s) => /^[A-Za-z0-9_\u4e00-\u9fa5-]+$/.test(s);
      return p && legal(from) && legal(to);
    });
  const aliasType = aliasPair && plants.plantById(aliasPair[1]).type;
  const aliasSlots = aliasPair ? model.normalizeData({
    garden: {
      collection: [{ speciesId: aliasPair[1], count: 2 }],
      slots: {
        [aliasType]: {
          [aliasPair[0] + '#0']: 10,
          [aliasPair[1] + '#0']: 20,
          [aliasPair[1] + '#1']: 21,
        },
      },
    },
  }).data.garden.slots[aliasType] : {};

  const result = {
    legacyLen: legacy.length,
    legacyFirst: legacy[0],
    legacyLast: legacy[legacy.length - 1],
    clearedLen: cleared.length,
    explicit,
    cappedLen: capped.length,
    cappedFlower,
    cappedTree,
    capF: CAP_F,
    capT: CAP_T,
    slots: slotData,
    alias: aliasPair ? { from: aliasPair[0], to: aliasPair[1], slots: aliasSlots } : null,
    legacyOk: legacy.length === 80,
    clearOk: cleared.length === 0,
    explicitOk: explicit.length === 1 && explicit[0] === flowers[0].id + '#2',
    flowerCapOk: cappedFlower === CAP_F,
    treeCapOk: cappedTree === CAP_T,
    totalCapOk: capped.length === CAP_F + CAP_T,
    slotsOk: Object.keys(slotData.flower).length === 2
      && slotData.flower[flowers[0].id + '#0'] === 0
      && slotData.flower[flowers[0].id + '#1'] === 1
      && Object.keys(slotData.tree).length === 1
      && slotData.tree[trees[0].id + '#0'] === 10
      && !Object.prototype.hasOwnProperty.call(slotData.tree, trees[0].id + '#1'),
    aliasOk: !aliasPair || (Object.keys(aliasSlots).length === 2
      && aliasSlots[aliasPair[1] + '#0'] === 10
      && aliasSlots[aliasPair[1] + '#1'] === 21),
  };
  result.ok = result.legacyOk && result.clearOk && result.explicitOk && result.flowerCapOk
    && result.treeCapOk && result.totalCapOk && result.slotsOk && result.aliasOk;
  return result;
})();

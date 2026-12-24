(async () => {
  const ff = window.__ff;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const now = Date.now();
  const dayKey = (ts) => {
    const d = new Date(ts);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  const today = dayKey(now);
  const yesterday = dayKey(now - 86400000);

  // 模拟「应用一直开着跨过 00:00」：昨天的 daily 占位还在，地里那棵已浇够。
  // 用 silent commit 避免 data 事件提前触发 ensureSeed。
  ff.store.commitSilent('qa:forest-midnight-seed', (d) => {
    d.garden.daily = { date: yesterday, speciesId: 'spring_三叶草丛', harvested: false };
    d.garden.current = {
      speciesId: 'spring_铃兰', plantedAt: now - 36 * 3600000, minutes: 400,
      growMin: 360, deadlineAt: now + 10 * 3600000,
      taskTitle: '跨午夜读文献', taskTag: '论文', sessions: 8,
    };
    d.garden.restUntil = 0;
    d.garden.restSpeciesId = '';
    d.settings.ui.lastPage = 'tasks';
  });

  ff.registry.activate('tasks');
  await wait(200);

  ff.registry.activate('forest');
  await wait(500);

  const daily = ff.store.get().garden.daily;
  const harvestCard = document.querySelector('.seed-hero.is-bloom');
  const harvestAction = document.querySelector('.harvest-actions [data-ref="celebrateClose"]');
  const heroName = document.querySelector('.hero-name')?.textContent || '';
  const hasPlantButton = !!document.querySelector('[data-ref="plantBtn"]');

  // 2.5.31 起收获不再锁地：跨午夜这一棵结算后，daily 是今天的新种子（未收获），
  // 收获卡照常弹，关掉卡就能直接种下一株。
  return {
    ok: !!daily
      && daily.date === today
      && daily.harvested === false
      && !!daily.speciesId
      && !!harvestCard
      && !!harvestAction
      && heroName === '铃兰'
      && !!ff.store.get().garden.collection.find((x) => x.speciesId === 'spring_铃兰'),
    yesterday,
    today,
    daily,
    harvestCard: !!harvestCard,
    harvestAction: !!harvestAction,
    heroName,
    hasPlantButton,
  };
})()

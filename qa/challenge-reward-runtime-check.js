(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const plants = await import('app://local/data/plants.js');
  const time = await import('app://local/core/time.js');
  const rewardPlant = plants.plantById('special_抹茶蛋糕花');
  const today = time.dateKey();
  const base = ff.store.get();
  const baseGarden = {
    ...base.garden,
    daily: { date: today, speciesId: 'winter_小草', harvested: false },
    current: null,
    collection: [],
    harvests: [],
    restUntil: 0,
    restSpeciesId: '',
    challenges: { completed: {}, records: {}, pending: [], bestStreak: 0, bestStreakAt: 0 },
  };
  const setState = (patch, tag) => ff.store.replace({ garden: { ...baseGarden, ...patch } }, tag);
  const now = Date.now();
  const rewardCurrent = (patch = {}) => ({
    speciesId: rewardPlant.id,
    plantedAt: now - 1000,
    minutes: 0,
    growMin: rewardPlant.growMin,
    deadlineAt: now + 3 * plants.DAY_MS,
    taskTitle: '',
    taskTag: '',
    sessions: 0,
    lastAt: now,
    mode: 'reward',
    rewardId: 'rank:2026-C:II',
    challengeId: 'rank',
    periodKey: '2026-C',
    tierId: 'II',
    ...patch,
  });

  ff.registry.activate('forest');
  setState({ current: rewardCurrent() }, 'qa-reward-growing');
  await sleep(900);
  const hero = document.querySelector('.seed-hero');
  const heroText = hero?.textContent || '';
  const growingUiOk = !!hero && hero.classList.contains('is-reward')
    && heroText.includes('挑战奖励') && heroText.includes('挑战奖励植物')
    && !heroText.includes('undefined')
    && ff.store.get().garden.current?.mode === 'reward';
  const heroClass = hero ? hero.className : '';
  const currentMode = ff.store.get().garden.current?.mode || '';

  // 长成：切到别的页面再回来，让 settle 走 finalize，不应占今天的日常种子
  ff.registry.activate('pomodoro');
  setState({ current: rewardCurrent({ minutes: rewardPlant.growMin }) }, 'qa-reward-finalize');
  ff.registry.activate('forest');
  await sleep(600);
  const afterDone = ff.store.get().garden;
  const collection = afterDone.collection.find((x) => x.speciesId === rewardPlant.id);
  const harvest = afterDone.harvests.find((x) => x.speciesId === rewardPlant.id);
  const bloomText = document.querySelector('.seed-hero')?.textContent || '';
  const doneOk = !afterDone.current && collection && collection.count === 1
    && harvest && harvest.reward === true && bloomText.includes('挑战奖励') && bloomText.includes('长成')
    && afterDone.daily?.harvested === false;

  // 失败：奖励植物不能走日常失败，要回到待种植队列
  ff.registry.activate('pomodoro');
  setState({ current: rewardCurrent({ deadlineAt: now - 1 }) }, 'qa-reward-fail');
  ff.registry.activate('forest');
  await sleep(600);
  const afterFail = ff.store.get().garden;
  const pending = afterFail.challenges.pending[0];
  const failOk = !afterFail.current && afterFail.restUntil === 0
    && pending && pending.kind === 'plant' && pending.speciesId === rewardPlant.id
    && pending.recordKey === 'rank:2026-C:II';

  return { growingUiOk, doneOk, failOk, heroText, heroClass, currentMode, bloomText, pending: pending || null };
})();

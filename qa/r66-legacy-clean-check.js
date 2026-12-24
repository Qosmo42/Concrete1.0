(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const plants = await import('app://local/data/plants.js');
  const cake = plants.PLANTS.find((p) => Number(p.challengeMonth) === 5);
  const now = Date.now();
  const base = ff.store.get();
  const baseGarden = base.garden || {};

  ff.registry.activate('forest');
  await sleep(500);

  ff.store.replace({
    ...base,
    garden: {
      ...baseGarden,
      daily: { date: new Date().toISOString().slice(0, 10), speciesId: cake.id, harvested: false },
      current: {
        speciesId: cake.id,
        plantedAt: now - 3600000,
        minutes: 20,
        growMin: cake.growMin,
        deadlineAt: now + 4 * 86400000,
        mode: 'challenge',
        taskTitle: '',
        taskTag: '',
        sessions: 0,
        lastAt: now,
      },
      collection: [],
      harvests: [{ speciesId: cake.id, at: now - 86400000, minutes: 720, count: 1, challenge: true, reward: false }],
      challenges: {
        completed: { [cake.id]: now - 86400000 },
        records: {},
        pending: [],
        bestStreak: 0,
        bestStreakAt: 0,
      },
      restUntil: 0,
      restSpeciesId: '',
    },
  }, 'qa-r66-legacy');
  await sleep(600);

  const garden = ff.store.get().garden;
  const completedGone = !('completed' in (garden.challenges || {}));
  const modeReward = garden.current && garden.current.mode === 'reward';
  const harvestReward = garden.harvests[0] && garden.harvests[0].challenge === false && garden.harvests[0].reward === true;
  const hero = document.querySelector('.seed-hero.is-growing');
  const heroText = hero?.textContent || '';
  const heroOk = !!hero && hero.classList.contains('is-reward') && heroText.includes('挑战奖励')
    && !heroText.includes('月度挑战') && !heroText.includes('蛋糕树挑战');
  const btn = document.querySelector('[data-ref="challengeBtn"]');
  const titleOk = !!btn && !btn.title.includes('蛋糕树') && !btn.title.includes('月度挑战');

  return {
    ok: completedGone && modeReward && harvestReward && heroOk && titleOk,
    completedGone, modeReward, harvestReward, heroOk, titleOk,
    mode: garden.current && garden.current.mode,
    harvest: garden.harvests[0],
    heroText: heroText.slice(0, 160),
    title: btn && btn.title,
  };
})()

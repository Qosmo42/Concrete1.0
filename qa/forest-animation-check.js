(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const plants = await import('app://local/data/plants.js');
  const time = await import('app://local/core/time.js');

  const now = Date.now();
  const today = time.dateKey();
  const season = plants.seasonOf(new Date(now));
  const flower = plants.PLANTS.find(p => p.season === season && p.type === 'flower');

  ff.store.replace({
    garden: {
      daily: { date: today, speciesId: flower.id, harvested: false },
      current: {
        speciesId: flower.id,
        plantedAt: now - 36 * 3600000,
        minutes: 180,
        growMin: 360,
        deadlineAt: now + 10 * 3600000,
        taskTitle: '动画验收',
        taskTag: '测试',
        sessions: 2,
        lastAt: now - 3600000,
      },
      collection: [],
      restUntil: 0,
      restSpeciesId: '',
    },
  }, 'qa-forest-anim');
  ff.registry.activate('forest');
  await sleep(400);

  const growingImg = document.querySelector('.hero-img.is-sway');
  const growingAnim = growingImg && growingImg.getAnimations && growingImg.getAnimations()[0];
  const growingKey = document.querySelector('.hero-slot')?.dataset.heroKey || '';
  await sleep(220);
  // 模拟一次“数据没变”的普通刷新：不能让主卡重建、动画从头开始
  ff.store.commit('qa-forest-anim-touch', (d) => { d.settings.ui.lastPage = 'forest'; });
  await sleep(140);
  const growingSame = !!growingImg && document.querySelector('.hero-img.is-sway') === growingImg;
  const growingAnimSame = growingSame && growingImg.getAnimations()[0] === growingAnim;
  const growingKeySame = growingKey === (document.querySelector('.hero-slot')?.dataset.heroKey || '');
  const growingText = document.querySelector('.grow-pct')?.textContent || '';

  // 同一阶段内进度变化也要原地更新，图片节点不能换
  ff.store.commit('qa-forest-anim-progress', (d) => { d.garden.current.minutes = 210; });
  await sleep(140);
  const progressSameImg = !!growingImg && document.querySelector('.hero-img.is-sway') === growingImg;
  const progressText = document.querySelector('.grow-pct')?.textContent || '';
  const progressUpdated = progressText !== growingText;

  // 收获卡的一次性 bloom 动画播完后，再模拟刷新，卡片也不能重播
  ff.store.commit('qa-forest-anim-mature', (d) => {
    d.garden.current = null;
    d.garden.daily = { date: today, speciesId: flower.id, harvested: true };
  });
  ff.bus.emit('garden:matured', {
    speciesId: flower.id,
    harvest: { speciesId: flower.id, count: 1, isNew: true, minutes: 360, sessions: 3, taskTitle: '', taskTag: '', maturedAt: Date.now() },
  });
  await sleep(200);
  const bloomImg = document.querySelector('.hero-img.is-blooming');
  const halo = document.querySelector('.bloom-halo');
  await sleep(1800);
  ff.store.commit('qa-forest-anim-touch2', (d) => { d.settings.ui.lastPage = 'forest'; });
  await sleep(120);
  const bloomSame = !!bloomImg && document.querySelector('.hero-img.is-blooming') === bloomImg;
  const haloSame = !!halo && document.querySelector('.bloom-halo') === halo;

  const ok = growingSame && growingAnimSame && growingKeySame
    && growingText.includes('%')
    && progressSameImg && progressUpdated
    && bloomSame && haloSame;

  return {
    ok,
    growingSame,
    growingAnimSame,
    growingKeySame,
    growingText,
    progressSameImg,
    progressUpdated,
    progressText,
    bloomSame,
    haloSame,
    growingKey,
    now: Date.now(),
  };
})()

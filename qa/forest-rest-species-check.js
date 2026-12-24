(async () => {
  const ff = window.__ff;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const pad = (n) => String(n).padStart(2, '0');
  const d = new Date();
  const today = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const now = Date.now();
  // 场景：跨天后 daily 已经是新种子「铃兰」，但地里失败的是昨天的「非洲菊」。
  // 失败卡必须显示非洲菊，不能拿今天的新种子冒充。
  ff.store.replace({
    garden: {
      daily: { date: today, speciesId: 'spring_铃兰' },
      current: {
        speciesId: 'autumn_非洲菊',
        plantedAt: now - 3 * 86400000,
        minutes: 10,
        growMin: 135,
        deadlineAt: now - 60000,
        taskTitle: '',
        taskTag: '',
        sessions: 0,
        lastAt: now,
      },
      collection: [],
      restUntil: 0,
    },
  }, 'qa-rest-species');
  ff.registry.activate('forest');
  await wait(400);
  const hero = document.querySelector('[data-ref="hero"]');
  const img = hero && hero.querySelector('img');
  const text = hero ? hero.textContent : '';
  const g = ff.store.get().garden;
  return {
    ok: !!img && img.alt === '非洲菊'
      && !!text && text.indexOf('非洲菊') >= 0
      && g.restSpeciesId === 'autumn_非洲菊'
      && g.restUntil > now,
    imgAlt: img ? img.alt : null,
    restSpeciesId: g.restSpeciesId,
    restUntil: g.restUntil,
    cardText: text.slice(0, 180),
  };
})()

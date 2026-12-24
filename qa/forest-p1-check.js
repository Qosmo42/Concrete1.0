(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const model = await import('app://local/core/model.js');
  const plants = await import('app://local/data/plants.js');
  const time = await import('app://local/core/time.js');
  const today = time.dateKey();
  const yesterday = time.dateKey(Date.now() - plants.DAY_MS);

  const now = Date.now();
  const season = plants.seasonOf(new Date(now));
  const flower = plants.PLANTS.find(p => p.season === season && p.type === 'flower');
  const otherFlower = plants.PLANTS.find(p => p.season !== season && p.season !== 'special' && p.type === 'flower');
  const otherTree = plants.PLANTS.find(p => p.season !== season && p.season !== 'special' && p.type === 'tree');
  const special = plants.PLANTS.find(p => p.season === 'special');

  const seq = (...vals) => {
    let i = 0;
    return () => vals[Math.min(i++, vals.length - 1)];
  };
  const drawCurrentFlower = plants.drawSeed(season, seq(0.10, 0.99));
  const drawCurrentTree = plants.drawSeed(season, seq(0.70, 0.99));
  const drawOtherFlower = plants.drawSeed(season, seq(0.93, 0.99));
  const drawOtherTree = plants.drawSeed(season, seq(0.97, 0.99));
  const drawSpecialFlower = plants.drawSeed(season, seq(0.995, 0.10, 0));
  const drawSpecialTree = plants.drawSeed(season, seq(0.995, 0.90, 0));

  const drawOk = drawCurrentFlower.season === season && drawCurrentFlower.type === 'flower'
    && drawCurrentTree.season === season && drawCurrentTree.type === 'tree'
    && drawOtherFlower.season !== season && drawOtherFlower.type === 'flower'
    && drawOtherTree.season !== season && drawOtherTree.type === 'tree'
    // 1% 特殊池只放仙子（现在全是树木），特殊花草不从种子里出
    && drawSpecialFlower.season === 'special' && drawSpecialTree.season === 'special';

  const deadlineOk = plants.growDays(plants.plantById('spring_三叶草丛')) === 1
    && plants.growDays(plants.plantById('spring_铃兰')) === 1
    && plants.growDays(plants.plantById('spring_文心兰')) === 2
    && plants.growDays(plants.plantById('spring_爱情树')) === 3
    && plants.growDays(plants.plantById('special_七彩花')) === 5
    && plants.growDays(plants.plantById('special_发财树')) === 6
    && plants.plantById('spring_铃兰').growMin === 120
    && plants.plantById('spring_文心兰').growMin === 195
    && plants.plantById('spring_爱情树').growMin === 540
    && plants.plantById('special_发财树').growMin === 1440;

  const legacy = model.normalizeData({
    garden: {
      collection: [{ speciesId: flower.id, firstAt: now - 5000, totalMin: 180 }],
      current: { speciesId: flower.id, plantedAt: now - 1000, minutes: 10 },
    },
  }).data.garden;
  const legacyCountOk = legacy.collection[0].count === 1
    && legacy.collection[0].lastAt === legacy.collection[0].firstAt;
  const legacyDeadlineOk = legacy.current.deadlineAt - legacy.current.plantedAt
    === plants.growDays(flower) * plants.DAY_MS;

  const baseGarden = {
    daily: { date: today, speciesId: flower.id, harvested: false },
    current: {
      speciesId: flower.id,
      plantedAt: now - 36 * 3600000,
      minutes: 180,
      growMin: 360,
      deadlineAt: now + 10 * 3600000,
      taskTitle: '旧任务',
      taskTag: '论文',
      sessions: 2,
      lastAt: now - 3600000,
    },
    collection: [{
      speciesId: flower.id,
      firstAt: now - 2 * plants.DAY_MS,
      lastAt: now - plants.DAY_MS,
      totalMin: 360,
      count: 2,
      lastTaskTitle: '旧任务',
      lastTaskTag: '论文',
    }],
    restUntil: 0,
  };

  ff.store.replace({ garden: baseGarden }, 'qa-forest-stage');
  ff.registry.activate('forest');
  await sleep(350);

  const stageSteps = document.querySelectorAll('.stage-track .stage-step');
  const stageCurrent = document.querySelector('.stage-track .stage-step.is-current .stage-label')?.textContent || '';
  const stageHead = document.querySelector('.stage-head-name')?.textContent || '';
  const stageLabels = [...stageSteps].map((s) => s.querySelector('.stage-label')?.textContent || '');
  const deadlineChip = document.querySelector('.tag-deadline');
  const deadlineLine = document.querySelector('.deadline-line');
  const trackNames = plants.stageNamesFor(plants.plantById(flower.id));
  const stageUiOk = stageSteps.length === trackNames.length
    && stageCurrent === trackNames[2]
    && stageHead.includes('第 3/' + trackNames.length + ' 阶')
    && deadlineChip && deadlineChip.textContent.includes('小时')
    && deadlineChip.classList.contains('is-urgent')
    && deadlineLine && deadlineLine.textContent.includes('最晚');

  // 长成：收获卡要带最后一段专注的任务快照、第 3 株、可关闭
  ff.store.commit('qa-forest-harvest-prep', (d) => {
    d.garden.current.minutes = 359;
    d.garden.current.growMin = 360;
    d.garden.current.deadlineAt = Date.now() + plants.DAY_MS;
  });
  await sleep(200);
  ff.bus.emit('focus:recorded', {
    session: { kind: 'focus', min: 1, taskTitle: '新任务', tag: '实验' },
  });
  await sleep(350);

  const afterHarvest = ff.store.get();
  const harvestItem = afterHarvest.garden.collection.find(x => x.speciesId === flower.id);
  const harvestCountOk = !afterHarvest.garden.current && harvestItem && harvestItem.count === 3
    && harvestItem.lastTaskTitle === '新任务' && harvestItem.lastTaskTag === '实验';
  const celebrate = document.querySelector('.seed-hero.is-bloom');
  const celebrateText = celebrate ? celebrate.textContent : '';
  const taskText = document.querySelector('.harvest-task-title')?.textContent || '';
  const tagText = document.querySelector('.harvest-task-tag')?.textContent || '';
  const harvestCardOk = !!celebrate && celebrateText.includes('图鉴第 3 株')
    && taskText === '新任务' && tagText === '实验'
    && celebrateText.includes('共 3 段专注');

  const close = document.querySelector('[data-ref="celebrateClose"]');
  if (close) close.click();
  await sleep(250);
  const cardClosed = !document.querySelector('.seed-hero.is-bloom');

  // 收获后当天（2.5.31 起）：土地立刻空出来，今日种子换成新一颗，不再等第二天
  ff.registry.activate('forest');
  await sleep(300);
  const harvestedCard = document.querySelector('.seed-hero.is-harvested');
  const harvestedOk = afterHarvest.garden.daily.harvested === false
    && !!afterHarvest.garden.daily.speciesId
    && !harvestedCard
    && !!document.querySelector('[data-ref="plantBtn"]');

  // 图鉴：株数要写进进度、卡片和详情
  ff.registry.activate('catalog');
  await sleep(350);
  const catSub = document.querySelector('[data-ref="sub"]')?.textContent || '';
  const catCard = Array.from(document.querySelectorAll('.cat-card')).find(x => x.title === flower.name);
  if (catCard) catCard.click();
  await sleep(250);
  const catMeta = document.querySelector('.detail-meta')?.textContent || '';
  const catGridOk = catSub.includes('累计 3 株') && catMeta.includes('已种 3 株');

  // 到期失败：清空地块、今天休息、图鉴株数不变
  ff.store.replace({ garden: {
    ...afterHarvest.garden,
    current: {
      ...baseGarden.current,
      minutes: 0,
      deadlineAt: now - 1000,
      taskTitle: '',
      taskTag: '',
      sessions: 0,
    },
    restUntil: 0,
  } }, 'qa-forest-fail');
  await sleep(400);

  const afterFail = ff.store.get();
  const failItem = afterFail.garden.collection.find(x => x.speciesId === flower.id);
  const failOk = !afterFail.garden.current
    && afterFail.garden.restUntil > Date.now()
    && failItem && failItem.count === 3;
  ff.registry.activate('forest');
  await sleep(300);
  const restCard = document.querySelector('.seed-hero.is-rest');
  const restText = restCard ? restCard.textContent : '';
  const noPlantButtonAfterFail = !document.querySelector('[data-ref="plantBtn"]');
  const failUiOk = !!restCard && (restText.includes('没能长成') || restText.includes('种子回到了土里')) && noPlantButtonAfterFail;

  // 没点种植，跨天自动换种子
  ff.store.replace({ garden: {
    ...baseGarden,
    daily: { date: yesterday, speciesId: flower.id },
    current: null,
    restUntil: 0,
  } }, 'qa-forest-refresh');
  await sleep(400);
  const refreshed = ff.store.get().garden.daily;
  const autoRefreshOk = refreshed && refreshed.date === today && refreshed.harvested === false
    && !!plants.plantById(refreshed.speciesId);

  return {
    drawOk,
    deadlineOk,
    legacyCountOk,
    legacyDeadlineOk,
    stageUiOk,
    harvestCountOk,
    harvestCardOk,
    cardClosed,
    harvestedOk,
    catGridOk,
    failOk,
    failUiOk,
    autoRefreshOk,
    stageDetail: { count: stageSteps.length, current: stageCurrent, head: stageHead, labels: stageLabels, species: flower.id },
    drawDetail: {
      cf: [drawCurrentFlower.season, drawCurrentFlower.type],
      ct: [drawCurrentTree.season, drawCurrentTree.type],
      of: [drawOtherFlower.season, drawOtherFlower.type],
      ot: [drawOtherTree.season, drawOtherTree.type],
      sf: [drawSpecialFlower.season, drawSpecialFlower.type],
      st: [drawSpecialTree.season, drawSpecialTree.type],
      season,
    },
    celebrateText,
    taskText,
    tagText,
    harvestItem: harvestItem ? { count: harvestItem.count, lastTaskTitle: harvestItem.lastTaskTitle, lastTaskTag: harvestItem.lastTaskTag } : null,
    catSub,
    catMeta,
    restText,
    harvestedText,
    restUntil: afterFail.garden.restUntil,
    now: Date.now(),
    ok: drawOk && deadlineOk && legacyCountOk && legacyDeadlineOk
      && stageUiOk && harvestCountOk && harvestCardOk && cardClosed && harvestedOk
      && catGridOk && failOk && failUiOk && autoRefreshOk,
  };
})()

(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(1400);
  // 2.5.31 起「今天已收获」不再锁地：老存档 harvested=true 启动时也要换新种子、直接能种。
  const card = document.querySelector('.seed-hero');
  const garden = window.__ff?.store?.get?.().garden || {};
  return {
    ok: !!card && !card.classList.contains('is-harvested') && garden.daily?.harvested !== true
      && !!document.querySelector('[data-ref="plantBtn"]'),
    cardText: card ? card.textContent : '',
    current: garden.current || null,
    harvested: garden.daily?.harvested || false,
    seedId: garden.daily?.speciesId || '',
    collectionCount: garden.collection?.find?.((x) => x.speciesId === 'autumn_非洲菊')?.count || 0,
  };
})()

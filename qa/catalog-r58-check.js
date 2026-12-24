(async () => {
  const { registry, store, bus } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const frames = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const R = {};

  const t0 = performance.now();
  registry.activate('catalog');
  await frames();
  R.mountMs = Math.round((performance.now() - t0) * 10) / 10;
  await sleep(900);

  const cards = () => [...document.querySelectorAll('.cat-card')];
  const tab = (name) => [...document.querySelectorAll('.cat-tab')].find(b => b.textContent.includes(name));
  const loaded = () => [...document.querySelectorAll('.cat-art img')]
    .filter(img => img.complete && img.naturalWidth > 8).length;
  const zicCard = () => cards().find(c => c.getAttribute('title') === '紫簇木');

  if (tab('全部')) tab('全部').click();
  await sleep(500);
  const allZic = zicCard();
  const firstAll = cards()[0];
  R.all = {
    cards: cards().length,
    imgs: document.querySelectorAll('.cat-art img').length,
    loaded: loaded(),
    zicIndex: cards().indexOf(allZic),
    zicArt: allZic?.querySelector('img')?.getAttribute('data-src') || '',
    zicName: allZic?.querySelector('.cat-name')?.textContent || '',
  };
  R.noSearch = {
    row: !!document.querySelector('.cat-search-row'),
    input: !!document.querySelector('.cat-search-input'),
    clear: !!document.querySelector('.cat-search-clear'),
    emptyStyleUsed: !!document.querySelector('.cat-empty'),
  };

  bus.emit('data');
  await sleep(100);
  R.sameNodesAfterData = !!firstAll && firstAll.isSameNode(cards()[0]);

  const last = cards()[cards().length - 1];
  if (last) last.scrollIntoView({ block: 'center' });
  await sleep(500);
  const lastImg = last?.querySelector('img');
  R.scroll = {
    loadedBefore: R.all.loaded,
    loadedAfter: loaded(),
    lastLoaded: !!(lastImg && lastImg.complete && lastImg.naturalWidth > 8),
  };

  if (tab('春')) tab('春').click();
  await sleep(450);
  const springZic = zicCard();
  R.spring = {
    cards: cards().length,
    zicIndex: cards().indexOf(springZic),
    zicArt: springZic?.querySelector('img')?.getAttribute('data-src')
      || springZic?.querySelector('img')?.getAttribute('src') || '',
    zicName: springZic?.querySelector('.cat-name')?.textContent || '',
  };
  if (springZic) springZic.click();
  await sleep(120);
  R.detail = {
    name: document.querySelector('.detail-name')?.textContent || '',
    season: [...document.querySelectorAll('.cat-detail .tag-season')].map(x => x.textContent).join('|'),
    type: [...document.querySelectorAll('.cat-detail .tag-type')].map(x => x.textContent).join('|'),
    art: document.querySelector('.detail-art img')?.getAttribute('src') || '',
  };

  if (tab('特殊')) tab('特殊').click();
  await sleep(450);
  R.special = {
    cards: cards().length,
    hasZic: !!zicCard(),
  };

  if (tab('夏')) tab('夏').click();
  await sleep(450);
  R.summer = {
    cards: cards().length,
    pepperIndex: cards().findIndex(c => c.getAttribute('title') === '辣椒丛'),
  };

  R.season = store.get().settings.ui.catalogSeason;
  R.ok = R.all.cards === 162
    && R.all.zicIndex >= 0
    && R.all.zicArt.endsWith('assets/plants/spring/紫簇木.webp')
    && !R.noSearch.row && !R.noSearch.input && !R.noSearch.clear && !R.noSearch.emptyStyleUsed
    && R.sameNodesAfterData
    && R.scroll.loadedAfter > R.scroll.loadedBefore
    && R.scroll.lastLoaded
    && R.spring.cards === 35
    && R.spring.zicIndex >= 0
    && R.spring.zicArt.endsWith('assets/plants/spring/紫簇木.webp')
    && R.detail.name === '紫簇木'
    && R.detail.season.includes('春日')
    && R.detail.type.includes('树木')
    && R.detail.art.endsWith('紫簇木.webp')
    && R.special.cards === 50
    && !R.special.hasZic
    && R.summer.cards === 28
    && R.summer.pepperIndex >= 0
    && R.season === 'summer';
  return R;
})()

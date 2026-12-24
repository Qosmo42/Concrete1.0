/* 图鉴 UI：植物铺满卡片、文字叠在图上、按季节与生长分钟排序 + 二级遮罩详情。 */
(async () => {
  const { registry } = window.__ff;
  const plants = await import('app://local/data/plants.js');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 12000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(100);
    }
    return null;
  };
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };

  try {
    const base = window.__ff.store.get();
    const firstPlant = plants.PLANTS[0];
    window.__ff.store.replace({
      ...base,
      garden: {
        ...(base.garden || {}),
        collection: [{
          speciesId: firstPlant.id,
          firstAt: Date.now(),
          lastAt: Date.now(),
          totalMin: firstPlant.growMin,
          count: 1,
        }],
      },
    }, 'qa-catalog-ui');
    registry.activate('catalog');
    await waitFor(() => document.querySelector('.catalog-page'), 12000);
    await sleep(700);

    const page = document.querySelector('.catalog-page');
    const slot = page.querySelector('[data-ref="detail"]');
    const grid = page.querySelector('.cat-grid');
    const allTab = page.querySelector('.cat-tab[data-season="all"]');
    if (allTab && !allTab.classList.contains('is-active')) {
      allTab.click();
      await sleep(500);
    }
    const cards = [...page.querySelectorAll('.cat-card')];
    check('catalog-cards', cards.length === plants.PLANTS.length, cards.length + ' / ' + plants.PLANTS.length);
    check('detail-slot-empty', slot && slot.childElementCount === 0, slot && slot.childElementCount);
    check('detail-slot-fixed', slot && getComputedStyle(slot).position === 'fixed', slot && getComputedStyle(slot).position);
    check('detail-slot-hidden', slot && getComputedStyle(slot).display === 'none', slot && getComputedStyle(slot).display);

    const seasonRank = new Map(plants.SEASONS.map((s, i) => [s.id, i]));
    const byId = new Map(plants.PLANTS.map((p) => [p.id, p]));
    let orderOk = true;
    let orderDetail = '';
    let prevSeason = -1;
    let prevMin = -1;
    for (let i = 0; i < cards.length; i++) {
      const p = byId.get(cards[i].dataset.plant);
      if (!p) { orderOk = false; orderDetail = 'missing:' + cards[i].dataset.plant; break; }
      const sr = seasonRank.has(p.season) ? seasonRank.get(p.season) : 99;
      if (sr < prevSeason || (sr === prevSeason && p.growMin < prevMin)) {
        orderOk = false;
        orderDetail = '第 ' + (i + 1) + ' 张 ' + p.name + ' season=' + p.season + ' growMin=' + p.growMin;
        break;
      }
      prevSeason = sr;
      prevMin = p.growMin;
    }
    check('sort-season-and-growmin', orderOk, orderDetail || { count: cards.length });

    const firstCard = cards[0];
    const firstArt = firstCard.querySelector('.cat-art');
    const firstImg = firstArt.querySelector('img');
    const firstMeta = firstCard.querySelector('.cat-meta');
    const cardRect = firstCard.getBoundingClientRect();
    const artRect = firstArt.getBoundingClientRect();
    const imgRect = firstImg.getBoundingClientRect();
    const metaRect = firstMeta.getBoundingClientRect();
    check('card-art-large', artRect.width >= 145, artRect.width);
    check('art-fills-card', artRect.width * artRect.height / (cardRect.width * cardRect.height) >= 0.95,
      { card: [cardRect.width, cardRect.height], art: [artRect.width, artRect.height] });
    check('plant-fills-art', imgRect.width * imgRect.height / (artRect.width * artRect.height) >= 0.90,
      { art: [artRect.width, artRect.height], img: [imgRect.width, imgRect.height] });
    check('text-over-image', getComputedStyle(firstMeta).position === 'absolute'
      && metaRect.top > cardRect.top && metaRect.bottom <= cardRect.bottom + 1,
      { top: metaRect.top, bottom: metaRect.bottom, cardBottom: cardRect.bottom });
    const gridTop = grid.getBoundingClientRect().top;

    const seededCard = cards.find((card) => card.dataset.plant === firstPlant.id) || cards[0];
    seededCard.click();
    await sleep(300);
    const detail = page.querySelector('.cat-detail');
    check('detail-opened', !!detail, '');
    check('detail-role', !!detail && detail.getAttribute('role') === 'dialog', detail && detail.getAttribute('role'));
    check('detail-card-wide', !!detail && detail.getBoundingClientRect().width >= 700, detail && detail.getBoundingClientRect().width);
    check('detail-card-compact', !!detail && detail.getBoundingClientRect().width <= 820, detail && detail.getBoundingClientRect().width);
    const detailArt = detail && detail.querySelector('.detail-art');
    check('detail-art-large', !!detailArt && detailArt.getBoundingClientRect().width >= 240,
      detailArt && detailArt.getBoundingClientRect().width);
    check('detail-plant-idle', !!detailArt && detailArt.classList.contains('is-idle'), detailArt && detailArt.className);
    check('detail-plant-sway', !!detailArt && getComputedStyle(detailArt.querySelector('img')).animationName.includes('catPlantSway'),
      detailArt && getComputedStyle(detailArt.querySelector('img')).animationName);
    check('grid-not-pushed', Math.abs(grid.getBoundingClientRect().top - gridTop) < 2,
      { before: gridTop, after: grid.getBoundingClientRect().top });

    detail.querySelector('.detail-close').click();
    await sleep(200);
    check('close-button', slot.childElementCount === 0, slot.childElementCount);

    cards[1].click();
    await sleep(250);
    check('detail-reopened', !!page.querySelector('.cat-detail'), '');
    slot.click();
    await sleep(200);
    check('close-backdrop', slot.childElementCount === 0, slot.childElementCount);

    cards[2].click();
    await sleep(250);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(200);
    check('close-escape', slot.childElementCount === 0, slot.childElementCount);

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()

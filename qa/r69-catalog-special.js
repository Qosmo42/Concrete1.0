(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const tabs = [...document.querySelectorAll('.cat-tab, .cat-season, button')];
  const special = tabs.find(b => (b.textContent || '').trim().startsWith('特殊'));
  if (special) special.click();
  await sleep(900);
  return {
    cards: document.querySelectorAll('.cat-card').length,
    challenges: document.querySelectorAll('.cat-card.is-challenge').length,
    first: document.querySelector('.cat-card')?.title || '',
  };
})()

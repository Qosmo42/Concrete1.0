(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const special = [...document.querySelectorAll('button')].find(b => (b.textContent || '').trim().startsWith('特殊'));
  if (special) special.click();
  await sleep(700);
  document.querySelector('.cat-card.is-challenge')?.click();
  await sleep(800);
  const detail = document.querySelector('.cat-detail');
  return {
    name: detail?.querySelector('.detail-name')?.textContent || '',
    tags: detail ? [...detail.querySelectorAll('.tag-type')].map(t => t.textContent) : [],
    meta: detail?.querySelector('.detail-meta')?.textContent || '',
  };
})()

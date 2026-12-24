(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  document.querySelector('[data-ref="challengeBtn"]')?.click();
  await sleep(800);
  const body = document.querySelector('.challenge-center-body');
  const card = document.querySelector('.challenge-center-card');
  if (body && card) body.scrollTop = Math.max(0, card.offsetTop - 70);
  await sleep(300);
  const open = document.querySelector('[data-challenge-open]');
  if (open) open.click();
  await sleep(800);
  return { dialog: !!document.querySelector('.challenge-detail-dialog'), guide: document.querySelector('.challenge-content-text')?.textContent || '' };
})()

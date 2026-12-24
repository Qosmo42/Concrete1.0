(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  document.querySelector('[data-ref="challengeBtn"]')?.click();
  await sleep(800);
  const body = document.querySelector('.challenge-center-body');
  const card = document.querySelector('.challenge-center-card');
  if (body && card) body.scrollTop = Math.max(0, card.offsetTop - 70);
  await sleep(500);
  return { scrollTop: body?.scrollTop, cards: document.querySelectorAll('.challenge-center-card').length };
})()

(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const btn = document.querySelector('[data-ref="challengeBtn"]');
  if (!btn) return 'no challenge btn';
  btn.click();
  await sleep(900);
  return 'challenge open';
})()

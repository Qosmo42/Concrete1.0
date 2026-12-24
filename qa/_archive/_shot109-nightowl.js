(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  ff.registry.activate('forest');
  await sleep(900);
  let card = null;
  for (let i = 0; i < 6 && !card; i += 1) {
    document.querySelector('[data-ref="challengeBtn"]')?.click();
    await sleep(450);
    card = document.querySelector('[data-challenge-open="night-owl"]');
  }
  card?.click();
  await sleep(1000);
  const shot = await window.ff.capturePage();
  const saved = shot && shot.ok ? await window.ff.savePng({ dataUrl: shot.dataUrl, name: 'bg109-nightowl.png' }) : null;
  return { ok: !!saved && saved.ok, card: !!card, saved };
})()

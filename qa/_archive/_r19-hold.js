(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  await sleep(15000);
  return { ok: true };
})()

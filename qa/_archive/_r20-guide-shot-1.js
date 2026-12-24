(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const open = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '重新打开');
  open?.click();
  await sleep(700);
  document.querySelector('.guide-dialog')?.scrollIntoView({ block: 'center' });
  await sleep(300);
  return { ok: !!document.querySelector('.guide-dialog') };
})()

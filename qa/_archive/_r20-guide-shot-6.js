(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const open = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '重新打开');
  open?.click();
  await sleep(500);
  const dlg = document.querySelector('.guide-dialog');
  for (let i = 0; i < 5; i++) {
    const next = [...dlg.querySelectorAll('button')].find((b) => /下一步|开始使用/.test(b.textContent));
    next?.click();
    await sleep(160);
  }
  dlg.scrollIntoView({ block: 'center' });
  await sleep(300);
  return { ok: true, step: dlg.querySelector('.guide-step h3')?.textContent };
})()

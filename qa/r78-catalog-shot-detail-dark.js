(async () => {
  document.documentElement.dataset.theme = 'dark';
  await new Promise((r) => setTimeout(r, 500));
  document.querySelector('.cat-tab[data-season="all"]')?.click();
  await new Promise((r) => setTimeout(r, 600));
  document.querySelector('.cat-card')?.click();
  await new Promise((r) => setTimeout(r, 600));
})()

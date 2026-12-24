(async () => {
  document.documentElement.dataset.theme = 'dark';
  await new Promise((r) => setTimeout(r, 500));
  document.querySelector('.cat-tab[data-season="all"]')?.click();
  await new Promise((r) => setTimeout(r, 700));
})()

(async () => {
  const ff = window.__ff;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  ff.theme.apply('dark');
  ff.registry.activate('settings');
  await wait(200);
  const btns = Array.from(document.querySelectorAll('.seg-theme button'));
  return btns.map((b) => {
    const s = getComputedStyle(b);
    return { text: b.textContent, cls: b.className, color: s.color, bg: s.backgroundColor, bgImage: s.backgroundImage, border: s.borderColor };
  });
})()

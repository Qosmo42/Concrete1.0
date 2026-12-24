(async () => {
  const ff = window.__ff;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  ff.theme.apply('dark');
  ff.registry.activate('tasks');
  await wait(200);
  const q = (sel) => {
    const n = document.querySelector(sel);
    if (!n) return null;
    const s = getComputedStyle(n);
    return {
      sel,
      bg: s.backgroundColor,
      bgImage: s.backgroundImage,
      color: s.color,
      scheme: s.colorScheme,
      appearance: s.appearance,
      height: s.height,
    };
  };
  return {
    attr: document.documentElement.dataset.theme,
    theme: ff.theme.current(),
    addTag: q('.add-tag'),
    addTitle: q('.task-add-title'),
    options: Array.from(document.querySelectorAll('.add-tag option')).map(o => ({ text: o.textContent, color: getComputedStyle(o).color, bg: getComputedStyle(o).backgroundColor })),
  };
})()

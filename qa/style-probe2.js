(async () => {
  const ff = window.__ff;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  ff.theme.apply('dark');
  ff.registry.activate('tasks');
  await wait(250);
  const n = document.querySelector('.add-tag');
  const s = getComputedStyle(n);
  return {
    active: document.activeElement && (document.activeElement.className || document.activeElement.tagName),
    selectFocus: n.matches(':focus'),
    bg: s.backgroundColor, bgSize: s.backgroundSize, bgPos: s.backgroundPosition, bgClip: s.backgroundClip, bgOrigin: s.backgroundOrigin,
    border: s.borderColor, outline: s.outlineColor + ' ' + s.outlineStyle,
    shadow: s.boxShadow,
    rect: n.getBoundingClientRect().toJSON(),
  };
})()

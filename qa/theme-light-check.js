(async () => {
  const ff = window.__ff;
  const out = {};
  ff.registry.activate('tasks');
  await new Promise(r => setTimeout(r, 250));
  const pick = () => ({
    attr: document.documentElement.dataset.theme,
    colorScheme: document.documentElement.style.colorScheme,
    bodyBg: getComputedStyle(document.body).backgroundColor,
    sidebarBg: getComputedStyle(document.querySelector('#sidebar')).backgroundColor,
    selectBg: getComputedStyle(document.querySelector('.select')).backgroundColor,
    dialogBg: document.querySelector('.dialog') ? getComputedStyle(document.querySelector('.dialog')).backgroundColor : null,
  });
  out.light = (ff.theme.apply('light'), await new Promise(r => setTimeout(r, 100)), pick());
  out.dark = (ff.theme.apply('dark'), await new Promise(r => setTimeout(r, 100)), pick());
  out.auto = { resolved: ff.theme.apply('auto'), attr: document.documentElement.dataset.theme, mode: ff.theme.current().mode };
  out.backLight = (ff.theme.apply('light'), await new Promise(r => setTimeout(r, 100)), pick());
  out.ok = out.light.attr === 'light' && out.dark.attr === 'dark' && out.backLight.attr === 'light';
  return out;
})();

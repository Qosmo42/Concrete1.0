(() => {
  const ff = window.__ff;
  return { hasFF: !!ff, active: ff && ff.registry ? ff.registry.activeId : null, nav: Array.from(document.querySelectorAll('.nav-item, .sidebar-nav button')).map(x => x.textContent.trim()).slice(0, 12) };
})()

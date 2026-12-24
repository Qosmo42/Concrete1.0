(() => {
  const ff = window.__ff;
  return { hasFF: !!ff, active: ff.registry.activeId, keys: Object.keys(ff.registry), hasActivate: typeof ff.registry.activate, hasGo: typeof ff.go, hasNav: typeof ff.nav };
})()

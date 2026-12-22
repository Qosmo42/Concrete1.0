(function () {
  try {
    var raw = localStorage.getItem('finflow-ui');
    var mode = raw ? JSON.parse(raw).state.theme : 'system';
    var dark =
      mode === 'dark' || (mode !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();

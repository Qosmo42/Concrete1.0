// Persistent Light/Dark theme switcher (respects OS preference on first load).
(function () {
  var STORAGE_KEY = 'vagaxcore-theme';

  function getPreferredTheme() {
    try {
      var saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch (_err) {
      // Ignore storage restrictions.
    }
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
      return 'light';
    }
    return 'dark';
  }

  function updateToggleLabel(theme) {
    var btn = document.getElementById('theme-toggle');
    if (!btn) return;
    var label = theme === 'light' ? 'Alternar para tema escuro' : 'Alternar para tema claro';
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
  }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    updateToggleLabel(theme);
  }

  window.toggleVagaXcoreTheme = function () {
    var next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch (_err) {
      // Ignore storage restrictions.
    }
    applyTheme(next);
  };

  applyTheme(getPreferredTheme());
  document.addEventListener('DOMContentLoaded', function () {
    updateToggleLabel(document.documentElement.dataset.theme || 'dark');
  });
})();

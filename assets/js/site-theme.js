// Site theme — one single default look for the whole site.
//
// There is one theme and one homepage layout, by decision: no theme
// presets, no accent picker, no alternate home layouts, no reaction
// line and no presence line (Alex, 2026-12-09). This file only carries
// the display preferences (text size, reduced motion, compact layout)
// — those are accessibility choices, not a look. They live in
// localStorage per user and sync through the question-room server so
// both browsers agree; the shell is told through a postMessage so the
// frame and the shell stay in step. Stored preferences may still carry
// the old theme / home-layout / reaction / presence fields; they are
// ignored, never read and never deleted.
//
// Loaded on every page (via the shell and the avatar bootstrap).
(function () {
  var user = localStorage.getItem('charlotte-user');
  if (!user) return;

  var STORAGE_KEY = 'charlotte-preferences-' + user;

  // The default page background: the same soft sky everywhere.
  var skyBackground = document.createElement('style');
  skyBackground.textContent = [
    ':root:not([data-quiet-days="on"]) body {',
    '  background-color: #a4deff !important;',
    '  background-image: linear-gradient(145deg, #c8edff 0%, #a4deff 55%, #8ccfff 100%) !important;',
    '}'
  ].join('\n');
  document.head.appendChild(skyBackground);

  // Apply one set of display preferences to this page, save it, and
  // tell the shell so the frame and the shell agree.
  function apply(preferences) {
    if (!preferences || typeof preferences !== 'object') return;
    var root = document.documentElement;
    root.dataset.textSize = preferences.textSize === 'large' ? 'large' : 'normal';
    root.dataset.reducedMotion = String(Boolean(preferences.reducedMotion));
    root.dataset.compactLayout = String(Boolean(preferences.compactLayout));
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences)); } catch (error) {}
    if (window.parent !== window) {
      window.parent.postMessage({ type: 'charlotte-theme', preferences: preferences }, location.origin);
    }
  }

  // Saved preferences first (instant), then the shared copy from the
  // server in the background.
  try { apply(JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')); } catch (error) {}
  fetch('/api/question-room?view=preferences&user=' + encodeURIComponent(user), { cache: 'no-store' })
    .then(function (response) { return response.json(); })
    .then(apply)
    .catch(function () {});

  // A preference change made on the other side (shell or another page) lands here.
  window.addEventListener('message', function (event) {
    if (event.origin === location.origin && event.data && event.data.type === 'charlotte-theme') {
      apply(event.data.preferences);
    }
  });
})();

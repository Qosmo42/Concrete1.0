// Site shell — the frame that holds every page.
//
// The shell is a fixed full-screen iframe plus a first-paint skeleton
// behind it. It owns: clean-URL routing (the address bar shows the
// extensionless page), the back button, the fidget-balls toggle, the
// display-preference sync with framed pages, and the login watch. Pages
// themselves never reload the shell; they ask it to navigate.
//
// Message protocol (framed page -> shell):
//   site-page-start  { path }                 a tap is about to navigate
//   site-page-ready  { path, title }          a page has arrived
//   charlotte-theme  { preferences }          display prefs changed
//   request-browser-reminders                  ask for notification permission
//   calm-dock        { away }                 hide/show the dock
// One theme only: the theme message carries display preferences, never
// a theme preset or home layout.
(function () {
  var frame = document.getElementById('siteFrame');
  var query = new URLSearchParams(location.search);
  var initialPage = query.get('page') || 'index.html';
  var currentPath = '';
  var pendingPath = '';

  // ---------- Paths ----------
  // Normalise any page reference to the clean form the shell uses:
  // same-origin, no .html, /index for the root. Anything that is not a
  // page on this site falls back to the hub.
  function safePath(value) {
    var target = new URL(value || 'index', location.origin);
    if (target.origin !== location.origin) return '/index';
    var pathname = target.pathname.replace(/\.html$/i, '');
    if (pathname === '' || pathname === '/') pathname = '/index';
    if (pathname.endsWith('/app-shell')) return '/index';
    if (/\.[a-z0-9]+$/i.test(pathname)) return '/index';
    return pathname + target.search + target.hash;
  }

  // ---------- Navigation ----------
  function startPage(path, push) {
    var next = safePath(path);
    if (next === currentPath && frame.contentWindow && frame.contentWindow.location.href) return;
    pendingPath = next;
    document.body.classList.add('is-navigating');
    if (push) history.pushState({ page: next }, '', next);
    var frameWindow = frame.contentWindow;
    if (frameWindow && frameWindow.location.href && frameWindow.location.origin === location.origin) {
      frameWindow.location.replace(new URL(next, location.origin));
    } else {
      frame.src = next;
    }
  }

  // ---------- Fidget balls ----------
  // The balls script (and its saved-state fetch) only loads when the
  // user first turns balls on. Until then the page just gets the toggle
  // button, identical to the one the script itself creates — the script
  // adopts it when it loads instead of making a second one. That saves
  // a 46 KB download and a state fetch on every page load for anyone
  // who never turns the balls on, and the toggle looks and behaves
  // exactly the same.
  function installBouncyBalls() {
    try {
      var pageDocument = frame.contentDocument;
      var pageWindow = frame.contentWindow;
      if (!pageDocument || !pageDocument.documentElement || !pageWindow) return;
      if (pageDocument.getElementById('ui-bouncy-balls-script')) return;
      if (pageDocument.getElementById('fidget-balls-toggle')) return;

      var toggle = pageDocument.createElement('button');
      toggle.id = 'fidget-balls-toggle';
      toggle.textContent = '● Fidget balls: OFF';
      toggle.setAttribute('aria-pressed', 'false');
      Object.assign(toggle.style, {
        position: 'fixed',
        right: '78px',
        bottom: '18px',
        zIndex: '2147483001',
        padding: '11px 15px',
        border: '1px solid var(--line-strong, #c3d1da)',
        borderRadius: '30px',
        background: 'var(--surface, #ffffff)',
        color: 'var(--ink, #1c3850)',
        font: "600 13px system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif",
        cursor: 'pointer',
        boxShadow: 'var(--shadow-sm, 0 1px 2px rgba(28,56,80,0.07))',
        transition: 'background .15s ease'
      });
      toggle.addEventListener('click', function () {
        // Once the balls script has loaded it owns the toggle.
        if (pageWindow.__bouncyBallsLoaded) return;
        if (pageWindow.__bouncyBallsLoading) return;
        pageWindow.__bouncyBallsLoading = true;
        // The tap that loads the script means "on".
        pageWindow.__bouncyBallsAutoEnable = true;
        var script = pageDocument.createElement('script');
        script.id = 'ui-bouncy-balls-script';
        script.src = '/assets/js/ui-bouncy-balls.js?v=3';
        script.async = true;
        script.onerror = function () { pageWindow.__bouncyBallsLoading = false; };
        (pageDocument.head || pageDocument.documentElement).appendChild(script);
      });
      pageDocument.documentElement.appendChild(toggle);
    } catch (error) {
      // Fidget balls failed to load — non-critical, silently continue.
    }
  }

  // Last-priority preload of the balls script: fetch the file once the
  // browser is idle so the first tap serves it from cache instead of
  // paying a download. Fetch only — the script still executes on tap,
  // so nobody who never turns balls on pays for the saved-state fetch
  // or the live socket, and nothing turns on by itself.
  function preloadBouncyBalls() {
    try {
      var pageDocument = frame.contentDocument;
      var pageWindow = frame.contentWindow;
      if (!pageDocument || !pageWindow) return;
      if (pageDocument.getElementById('ui-bouncy-balls-script')) return;
      if (pageDocument.getElementById('ui-bouncy-balls-preload')) return;
      if (pageWindow.__bouncyBallsLoaded || pageWindow.__bouncyBallsLoading) return;

      var link = pageDocument.createElement('link');
      link.id = 'ui-bouncy-balls-preload';
      link.rel = 'preload';
      link.as = 'script';
      link.href = '/assets/js/ui-bouncy-balls.js?v=3';
      link.setAttribute('fetchpriority', 'low');
      (pageDocument.head || pageDocument.documentElement).appendChild(link);
    } catch (error) {
      // Preload is a best-effort speed-up; a failed preload changes nothing.
    }
  }

  // Schedule the preload for when the browser is idle, so it loads
  // after everything the page itself needs. Fall back to a short delay
  // where requestIdleCallback is not available.
  function scheduleBouncyBallsPreload() {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(function () { preloadBouncyBalls(); }, { timeout: 5000 });
    } else {
      setTimeout(preloadBouncyBalls, 2000);
    }
  }

  // ---------- Frame lifecycle ----------
  frame.addEventListener('load', function () {
    installBouncyBalls();
    scheduleBouncyBallsPreload();
    document.body.classList.remove('is-navigating');
    // The framed page has painted: the shell skeleton behind it is done.
    document.body.classList.add('frame-ready');
    frame.classList.add('is-visible');
  });

  // ---------- Display preferences ----------
  // One theme only: this applies the display preferences (text size,
  // reduced motion, compact layout) and nothing else — no theme preset,
  // no accent, no home layout, no reaction or presence visibility.
  function applyDisplayPreferences(preferences) {
    var root = document.documentElement;
    root.dataset.textSize = preferences.textSize === 'large' ? 'large' : 'normal';
    root.dataset.reducedMotion = String(Boolean(preferences.reducedMotion));
    root.dataset.compactLayout = String(Boolean(preferences.compactLayout));
  }

  // ---------- Messages from the framed page ----------
  window.addEventListener('message', function (event) {
    if (event.origin !== location.origin || event.source !== frame.contentWindow || !event.data) return;

    if (event.data.type === 'request-browser-reminders') {
      var notify = window.Notification;
      if (!notify) {
        frame.contentWindow.postMessage({ type: 'browser-reminder-permission', permission: 'unsupported' }, location.origin);
        return;
      }
      notify.requestPermission().then(function (permission) {
        frame.contentWindow.postMessage({ type: 'browser-reminder-permission', permission: permission }, location.origin);
      }).catch(function () {
        frame.contentWindow.postMessage({ type: 'browser-reminder-permission', permission: 'denied' }, location.origin);
      });
      return;
    }

    if (event.data.type === 'calm-dock') {
      document.documentElement.classList.toggle('dock-away', Boolean(event.data.away));
      return;
    }

    if (event.data.type === 'charlotte-theme') {
      applyDisplayPreferences(event.data.preferences || {});
      return;
    }

    if (event.data.type === 'site-page-start') {
      var starting = safePath(event.data.path);
      pendingPath = starting;
      if (starting !== currentPath) history.pushState({ page: starting }, '', starting);
      document.body.classList.add('is-navigating');
      return;
    }

    if (event.data.type === 'site-page-ready') {
      var ready = safePath(event.data.path);
      if (pendingPath && ready !== pendingPath) return;
      if (!currentPath) history.replaceState({ page: ready }, '', ready);
      else if (ready !== currentPath && !pendingPath) history.pushState({ page: ready }, '', ready);
      currentPath = ready;
      pendingPath = '';
      if (event.data.title) document.title = event.data.title + ' · Chloe & Alex';
      document.body.classList.remove('is-navigating');
      document.body.classList.add('frame-ready');
      frame.classList.add('is-visible');
      return;
    }
  });

  // ---------- Back button and sign-out ----------
  window.addEventListener('popstate', function () {
    startPage(location.pathname + location.search + location.hash);
  });
  window.addEventListener('storage', function (event) {
    if (event.key === 'charlotte-user' && !event.newValue) location.replace('login.html');
  });

  frame.src = safePath(initialPage);
})();

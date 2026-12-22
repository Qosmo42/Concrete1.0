// Avatar bootstrap — runs on every page.
//
// It mounts the profile-picture button (top right, links to Settings),
// keeps the picture fresh from /api/profile, and loads the shared
// helpers every page needs. Pages link the single shared stylesheet
// (assets/css/site-bundle.css) themselves; this file injects no
// stylesheets any more.
//
// Helper list (Slice 2): the reaction line is gone — reactions.js was
// deleted, and presence.js is now shared music only (see that file).
// site-theme.js carries display preferences only: one theme, no presets,
// no home layout, no reaction/presence visibility.
(function () {
  const user = localStorage.getItem('charlotte-user');
  if (!user) return;

  const cacheKey = 'charlotte-avatar-' + user;
  const fallback = 'https://ui-avatars.com/api/?name=' + encodeURIComponent(user) + '&background=e8f6ff&color=2873a6&size=128';

  const style = document.createElement('style');
  style.textContent = `
    .profile-pfp {
      position: fixed;
      top: 16px;
      right: 16px;
      z-index: 20;
      display: block;
      width: 48px;
      height: 48px;
      border-radius: 50%;
      overflow: hidden;
      border: 3px solid #fff;
      background: #e8f6ff;
      box-shadow: 0 7px 20px #347eac40;
      transition: transform 0.2s ease, box-shadow 0.2s ease;
    }
    .profile-pfp:hover {
      transform: translateY(-2px);
      box-shadow: 0 10px 24px #347eac55;
    }
    .profile-pfp:focus-visible {
      outline: 3px solid #245b85;
      outline-offset: 3px;
    }
    .profile-pfp img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    @media (prefers-reduced-motion: reduce) {
      .profile-pfp { transition: none; }
    }
  `;
  document.head.appendChild(style);

  function mount() {
    if (document.getElementById('profilePfp')) return;

    const link = document.createElement('a');
    link.id = 'profilePfp';
    link.className = 'profile-pfp';
    link.href = 'profile.html';
    link.title = 'Settings';
    link.setAttribute('aria-label', 'Open settings');

    const img = document.createElement('img');
    img.alt = user + "'s profile picture";
    img.src = localStorage.getItem(cacheKey) || fallback;

    link.appendChild(img);
    document.body.appendChild(link);
  }

  // Mount profile picture
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }

  const lastFetch = Number(localStorage.getItem(cacheKey + '-time') || 0);
  if (Date.now() - lastFetch >= 5 * 60 * 1000) {
    fetch('/api/profile?user=' + encodeURIComponent(user))
      .then(res => res.json())
      .then(json => {
        const src = json.url || fallback;
        localStorage.setItem(cacheKey, src);
        localStorage.setItem(cacheKey + '-time', String(Date.now()));
        const img = document.querySelector('#profilePfp img');
        if (img) img.src = src;
      })
      .catch(() => {});
  }

  if (!document.querySelector('link[rel~="icon"]')) {
    const fav = document.createElement('link');
    fav.rel = 'icon';
    fav.href = '/assets/images/favicon.svg';
    fav.type = 'image/svg+xml';
    document.head.appendChild(fav);
  }

  ['special-dates.js', 'site-theme.js?v=4', 'site-reminders.js?v=2', 'motion.js', 'last-known.js?v=3', 'surprises.js?v=4', 'request-cache.js'].forEach(src => {
    if (document.querySelector(`script[data-site-helper="${src}"]`)) return;
    const helper = document.createElement('script');
    helper.src = '/assets/js/' + src;
    helper.async = false;
    helper.dataset.siteHelper = src;
    document.body.appendChild(helper);
  });

  const helperScript = document.createElement('script');
  helperScript.src = window.top === window.self ? '/assets/js/presence.js?v=3' : '/assets/js/site-frame.js?v=2';
  document.body.appendChild(helperScript);
})();

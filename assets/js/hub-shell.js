/* Hub shell behaviour for index.html: quiet-days banner, link prefetch, and
   pausing the hero animation while the tab is hidden. */

(function () {
  'use strict';

  /* ---------- Quiet-days banner (GET /api/apart) ---------- */
  var banner = document.getElementById('quietBanner');
  var label = document.getElementById('quietLabel');
  var detail = document.getElementById('quietDetail');
  if (banner && label && detail) {
    fetch('/api/apart')
      .then(function (response) { return response.ok ? response.json() : null; })
      .then(function (json) {
        if (!json || !Array.isArray(json.entries) || !json.entries.length) return;

        var today = new Date();
        today.setHours(0, 0, 0, 0);

        function toDate(value) {
          var parts = String(value || '').split('-').map(Number);
          return new Date(parts[0], parts[1] - 1, parts[2]);
        }

        function longDate(value) {
          return toDate(value).toLocaleDateString(undefined, {
            weekday: 'long',
            day: 'numeric',
            month: 'long'
          });
        }

        var active = json.entries
          .filter(function (entry) {
            return toDate(entry.from) <= today && today <= toDate(entry.until);
          })
          .sort(function (a, b) { return a.until.localeCompare(b.until); })[0];
        var upcoming = json.entries
          .filter(function (entry) { return toDate(entry.from) > today; })
          .sort(function (a, b) { return a.from.localeCompare(b.from); })[0];

        if (active) {
          label.textContent = 'Quiet days are on';
          detail.textContent = 'No visits until ' + longDate(active.until);
        } else if (upcoming) {
          var who = upcoming.author && upcoming.author !== 'Unknown' ? upcoming.author : 'Someone';
          label.textContent = 'Quiet days ahead';
          detail.textContent = who + "'s quiet days start " + longDate(upcoming.from);
        } else {
          return;
        }

        banner.hidden = false;
      })
      .catch(function () {
        // No API yet — leave the banner hidden.
      });
  }

  /* ---------- Prefetch links on hover and on scroll-into-view ----------
     Once a URL has been prefetched, it is not prefetched again. The three
     links to calendar.html used to fire three requests; now they make one. */
  var prefetched = new Set();

  function prefetch(link) {
    var href = link.getAttribute('href');
    if (!href || href.startsWith('#') || href.startsWith('http') || href.startsWith('mailto:')) return;
    if (prefetched.has(href)) return;
    prefetched.add(href);
    var tag = document.createElement('link');
    tag.rel = 'prefetch';
    tag.href = href;
    document.head.appendChild(tag);
  }

  document.addEventListener('mouseover', function (event) {
    var link = event.target.closest('a[href]');
    if (link) prefetch(link);
  }, { passive: true });

  if ('IntersectionObserver' in window) {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) prefetch(entry.target);
      });
    }, { rootMargin: '200px' });
    document.querySelectorAll('a[href]').forEach(function (link) {
      observer.observe(link);
    });
  }

  /* ---------- Pause hero animation while the tab is hidden ----------
     The CSS rule is html.hero-paused .page-hub .hub-hero-*. */
  document.addEventListener('visibilitychange', function () {
    document.documentElement.classList.toggle('hero-paused', document.hidden);
  });
})();

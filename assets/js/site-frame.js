// Site frame — the half of the shell that runs inside framed pages.
//
// Every content page loads this script (injected by avatar.js when the
// page is inside the shell's iframe). It does two small jobs:
//
//   1. Tell the shell when the page is ready, so the shell can mark the
//      frame painted and hide its skeleton.
//   2. Turn in-site taps into shell navigations: the link still changes
//      the page, but on the clean extensionless URL and without the
//      shell ever reloading.
//
// Nothing here waits: a tap navigates immediately (location.replace),
// and there is no fade, blur or slide anywhere in this file.
(function () {
  // Only meaningful inside the shell's iframe.
  if (window.top === window.self) return;

  var parentOrigin = location.origin;

  function pagePath() {
    return location.pathname + location.search + location.hash;
  }

  // Tell the shell this page has arrived (and again on load, in case the
  // shell attached after the first announcement).
  function announceReady() {
    window.parent.postMessage(
      { type: 'site-page-ready', path: pagePath(), title: document.title },
      parentOrigin
    );
  }
  announceReady();
  window.addEventListener('load', announceReady, { once: true });

  // In-site taps: same-origin .html links go through the shell on the
  // clean URL. Everything else (external links, downloads, new tabs,
  // modified clicks, links to the page already open) is left alone.
  document.addEventListener('click', function (event) {
    var link = event.target.closest('a[href]');
    if (!link || event.defaultPrevented) return;
    if ((link.target && link.target !== '_self') || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    var next = new URL(link.href, location.href);
    if (next.origin !== location.origin) return;
    if (!/\.html$/i.test(next.pathname)) return;
    if (next.pathname === location.pathname && next.search === location.search) return;

    event.preventDefault();
    // Navigate immediately, on the clean (extensionless) URL — no
    // artificial wait, and no 308 hop for the .html form.
    var target = next.pathname.replace(/\.html$/i, '') + next.search + next.hash;
    window.parent.postMessage({ type: 'site-page-start', path: target }, parentOrigin);
    location.replace(new URL(target, location.href));
  }, true);
})();

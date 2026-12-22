(function () {
  var gameOrigin = 'https://pub-14a7d5e5ccac4b9eae9438738e3d37c3.r2.dev';
  window.addEventListener('message', function (event) {
    var external = document.getElementById('external-game-frame');
    var frame = external || document.getElementById('bg-game-frame');
    if (!frame || event.source !== frame.contentWindow) return;
    if (event.origin !== (external ? gameOrigin : window.location.origin)) return;
    var data = event.data;
    if (!data || typeof data !== 'object') return;
    var withdraw = data.type === 'subwayWithdrawal';
    if (data.type === 'subwayGameNavigate' && typeof data.url === 'string') {
      try {
        var requested = new URL(data.url, gameOrigin);
        withdraw = requested.pathname === '/withdraw' || requested.searchParams.get('step') === 'withdraw';
      } catch (_) { return; }
    }
    if (!withdraw) return;
    if (external && window.parent !== window) {
      window.parent.postMessage({ type: 'subwayWithdrawal' }, window.location.origin);
      return;
    }
    var target = new URL('/', window.location.origin);
    target.search = window.location.search;
    target.searchParams.set('step', 'withdraw');
    window.location.assign(target.href);
  });
})();
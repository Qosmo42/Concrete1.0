// Last-known values: show what we saved last time instantly, then refresh
// live in the background. A page must never stare at a blank card while the
// network catches up, and a failed refresh must leave the last-known value in
// place with a small note instead of blank.
//
// Classic script (no imports): defines window.ChloeLastKnown.
// Idempotent — loading it twice is safe.
(function () {
  if (typeof window === 'undefined') return;
  if (window.ChloeLastKnown) return;

  var PREFIX = 'charlotte-last-known:';
  var inflight = {}; // url -> Promise<parsed JSON>

  // Read one saved value: { savedAt, data } or null when there is nothing
  // saved, it is not shaped right, or storage is unavailable.
  function read(key) {
    try {
      var raw = localStorage.getItem(PREFIX + key);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !('data' in parsed) || typeof parsed.savedAt !== 'number') return null;
      return parsed;
    } catch (error) {
      return null;
    }
  }

  // Save one value for next load. Storage full or unavailable is not
  // fatal — the live fetch still works.
  function write(key, data) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify({ savedAt: Date.now(), data: data }));
    } catch (error) {
      // Storage full or unavailable — the live fetch still works.
    }
  }

  // One shared fetch per URL while it is in flight, so two widgets asking
  // for the same endpoint (next-up + this week both want /api/calendar)
  // only cost one network call.
  function fetchShared(url) {
    if (inflight[url]) return inflight[url];
    var promise = fetch(url, { cache: 'no-store', credentials: 'same-origin' })
      .then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
      });
    inflight[url] = promise;
    var cleanup = function () { delete inflight[url]; };
    promise.then(cleanup, cleanup);
    return promise;
  }

  // Load JSON with a last-known-first render.
  // opts: { maxAgeMs (default 24h), onData(data, meta), onOffline(hasCached) }
  // meta: { fromCache, stale }. onData is called with the cached value first
  // (when it exists and is fresh enough), then with the live value. On a
  // failed refresh, the cached value stays put and onOffline fires so the
  // caller can show its small "couldn't reach the site" note.
  function loadJson(url, key, opts) {
    opts = opts || {};
    var maxAgeMs = typeof opts.maxAgeMs === 'number' ? opts.maxAgeMs : 24 * 60 * 60 * 1000;
    var cached = read(key);
    var showedCached = false;
    if (cached && Date.now() - cached.savedAt < maxAgeMs) {
      showedCached = true;
      if (opts.onData) opts.onData(cached.data, { fromCache: true });
    }
    fetchShared(url).then(function (data) {
      write(key, data);
      if (opts.onData) opts.onData(data, { fromCache: false });
    }).catch(function () {
      if (!showedCached && cached && opts.onData) {
        showedCached = true;
        opts.onData(cached.data, { fromCache: true, stale: true });
      }
      if (opts.onOffline) opts.onOffline(showedCached);
    });
  }

  window.ChloeLastKnown = {
    read: read,
    write: write,
    fetchShared: fetchShared,
    loadJson: loadJson
  };
})();

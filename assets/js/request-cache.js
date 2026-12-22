// Request cache — one shared GET cache and in-flight dedupe for API
// calls, so two widgets asking for the same endpoint only cost one
// network call and a repeat visit inside the TTL costs none.
//
// Usage: include this script, then use window.requestCache.fetch(url,
// options) exactly like fetch. POSTs, auth and vault calls are never
// cached. Responses are cloned, so callers can each read the body.
(function () {
  'use strict';

  var cache = new Map();   // cacheKey -> { data, timestamp, ttl }
  var inflight = new Map(); // cacheKey -> Promise

  // How long each endpoint stays fresh. Live rooms change fast, so
  // their TTLs are short; profile and preferences barely change.
  var TTL = {
    profile: 5 * 60 * 1000,      // 5 minutes
    bathroom: 30 * 1000,          // 30 seconds
    preferences: 5 * 60 * 1000,   // 5 minutes
    calendar: 2 * 60 * 1000,      // 2 minutes
    notes: 1 * 60 * 1000,         // 1 minute
    default: 30 * 1000            // 30 seconds default
  };

  function getTTL(url) {
    if (url.includes('/api/profile')) return TTL.profile;
    if (url.includes('/api/question-room?view=bathroom')) return TTL.bathroom;
    if (url.includes('/api/question-room?view=preferences')) return TTL.preferences;
    if (url.includes('/api/calendar')) return TTL.calendar;
    if (url.includes('/api/notes')) return TTL.notes;
    return TTL.default;
  }

  function isCacheable(url, method) {
    if (method !== 'GET') return false;
    if (url.includes('/api/auth/')) return false;
    if (url.includes('/api/vault')) return false;
    return url.includes('/api/');
  }

  function cacheKeyFor(url, options) {
    return url + (options.body ? ':' + options.body : '');
  }

  async function cachedFetch(url, options) {
    options = options || {};
    var method = (options.method || 'GET').toUpperCase();
    var cacheKey = cacheKeyFor(url, options);

    // Fresh entry: serve the saved response, no network.
    if (isCacheable(url, method)) {
      var entry = cache.get(cacheKey);
      if (entry && (Date.now() - entry.timestamp < entry.ttl)) {
        return entry.data.clone();
      }
    }

    // Same request already in flight: share its promise.
    if (inflight.has(cacheKey)) {
      return inflight.get(cacheKey).then(function (response) { return response.clone(); });
    }

    var promise = fetch(url, options).then(function (response) {
      if (response.ok && isCacheable(url, method)) {
        response.clone().json().then(function (data) {
          cache.set(cacheKey, {
            data: new Response(JSON.stringify(data), {
              status: response.status,
              headers: response.headers
            }),
            timestamp: Date.now(),
            ttl: getTTL(url)
          });
        }).catch(function () {});
      }
      return response;
    }).finally(function () {
      inflight.delete(cacheKey);
    });

    inflight.set(cacheKey, promise);
    return promise.then(function (response) { return response.clone(); });
  }

  // Drop every cached entry whose key contains the pattern.
  function invalidate(pattern) {
    for (var key of cache.keys()) {
      if (key.includes(pattern)) cache.delete(key);
    }
  }

  // Drop the whole cache.
  function clear() {
    cache.clear();
  }

  window.requestCache = { fetch: cachedFetch, invalidate: invalidate, clear: clear };
})();

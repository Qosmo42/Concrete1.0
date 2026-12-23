/*! yShabbat v1.0.0 | MIT License | https://www.journey.co.il/yshabbat */
(function () {
  'use strict';

  var VERSION = '1.0.0';
  var CREDIT_URL = 'https://www.journey.co.il/yshabbat';
  var CACHE_TTL = 24 * 60 * 60 * 1000;
  var DEFAULT_BG = '#ffffff';
  var ACCENT = '#0b6fd6';
  var CITIES = {
    'jerusalem': [31.7683, 35.2137, 'Asia/Jerusalem'],
    'tel-aviv': [32.0853, 34.7818, 'Asia/Jerusalem'],
    'telaviv': [32.0853, 34.7818, 'Asia/Jerusalem'],
    'haifa': [32.7940, 34.9896, 'Asia/Jerusalem'],
    'beer-sheva': [31.2530, 34.7915, 'Asia/Jerusalem'],
    'beersheva': [31.2530, 34.7915, 'Asia/Jerusalem'],
    'eilat': [29.5577, 34.9519, 'Asia/Jerusalem'],
    'tzfat': [32.9646, 35.4960, 'Asia/Jerusalem'],
    'safed': [32.9646, 35.4960, 'Asia/Jerusalem']
  };

  function findScript() {
    if (document.currentScript) return document.currentScript;
    var list = document.getElementsByTagName('script');
    for (var i = list.length - 1; i >= 0; i--) {
      var src = list[i].src || '';
      if (/yshabbat(\.min)?\.js(\?|#|$)/.test(src)) return list[i];
    }
    return null;
  }

  var script = findScript();
  if (!script || window.__yshabbat) return;
  window.__yshabbat = true;

  function attr(name, fallback) {
    var v = script.getAttribute('data-' + name);
    return v === null || v === '' ? fallback : v;
  }

  function pad2(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  var cityKey = attr('city', '').toLowerCase().replace(/[\s_]+/g, '-');
  var city = CITIES[cityKey] || null;
  var lat = parseFloat(attr('lat', city ? city[0] : '31.7683'));
  var lon = parseFloat(attr('lon', city ? city[1] : '35.2137'));
  var tz = attr('tz', city ? city[2] : 'Asia/Jerusalem');
  if (!isFinite(lat) || !isFinite(lon)) {
    lat = 31.7683;
    lon = 35.2137;
  }
  if (!tz) tz = 'Asia/Jerusalem';

  var isIsrael = attr('israel', tz === 'Asia/Jerusalem' ? 'true' : 'false') !== 'false';
  var havdalah = parseInt(attr('havdalah', '40'), 10);
  if (!isFinite(havdalah) || havdalah < 0 || havdalah > 180) havdalah = 40;

  var title = attr('title', 'האתר סגור בשבת');
  var message = attr('message', 'האתר ייפתח מחדש לאחר צאת השבת.');
  var bg = attr('bg', DEFAULT_BG);
  var color = attr('color', '#333333');
  var dir = attr('dir', 'rtl');
  var lang = attr('lang', 'he');

  var cacheKey = 'yshabbat:v1:' + lat.toFixed(3) + ':' + lon.toFixed(3) + ':' + tz + ':' + havdalah + ':' + (isIsrael ? 'il' : 'dy');
  var storage = null;
  try {
    storage = window.localStorage;
  } catch (e) {}

  function readCache() {
    if (!storage) return null;
    try {
      var raw = storage.getItem(cacheKey);
      if (!raw) return null;
      var c = JSON.parse(raw);
      if (!c || !Array.isArray(c.intervals) || !c.intervals.length) return null;
      return c;
    } catch (e) {
      return null;
    }
  }

  function writeCache(intervals) {
    if (!storage) return;
    try {
      storage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), intervals: intervals }));
    } catch (e) {}
  }

  function ymdInTz(date, tzid) {
    try {
      var parts = new Intl.DateTimeFormat('en-US', {
        timeZone: tzid,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).formatToParts(date);
      var y = '', m = '', d = '';
      for (var i = 0; i < parts.length; i++) {
        if (parts[i].type === 'year') y = parts[i].value;
        else if (parts[i].type === 'month') m = parts[i].value;
        else if (parts[i].type === 'day') d = parts[i].value;
      }
      if (y && m && d) return y + '-' + m + '-' + d;
    } catch (e) {}
    return date.toISOString().slice(0, 10);
  }

  function addDaysYmd(ymd, days) {
    var p = ymd.split('-');
    var d = new Date(Date.UTC(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10) + days));
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }

  function parseIntervals(items) {
    var pending = null;
    var raw = [];
    if (!items || !items.length) return raw;
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it || !it.date) continue;
      if (it.category === 'candles') {
        var start = Date.parse(it.date);
        if (isFinite(start)) pending = pending === null ? start : Math.min(pending, start);
      } else if (it.category === 'havdalah') {
        var end = Date.parse(it.date);
        if (pending !== null && isFinite(end) && end > pending) {
          raw.push([pending, end]);
          pending = null;
        }
      }
    }
    raw.sort(function (a, b) { return a[0] - b[0]; });
    var merged = [];
    for (var j = 0; j < raw.length; j++) {
      var last = merged[merged.length - 1];
      if (last && raw[j][0] <= last[1] + 60000) {
        if (raw[j][1] > last[1]) last[1] = raw[j][1];
      } else {
        merged.push([raw[j][0], raw[j][1]]);
      }
    }
    return merged;
  }

  /* Shabbat and holiday times by Hebcal.com */
  function fetchTimes(nowMs) {
    var today = ymdInTz(new Date(nowMs), tz);
    var start = addDaysYmd(today, -7);
    var end = addDaysYmd(today, 45);
    var url = 'https://www.hebcal.com/hebcal?v=1&cfg=json' +
      '&latitude=' + encodeURIComponent(lat) +
      '&longitude=' + encodeURIComponent(lon) +
      '&tzid=' + encodeURIComponent(tz) +
      '&b=' + encodeURIComponent(havdalah) +
      '&ss=on&maj=on&M=on' +
      (isIsrael ? '&i=on' : '') +
      '&start=' + start + '&end=' + end;

    return new Promise(function (resolve, reject) {
      var ctrl = null;
      var opts = {};
      if (typeof AbortController !== 'undefined') {
        ctrl = new AbortController();
        opts.signal = ctrl.signal;
      }
      var timer = setTimeout(function () {
        if (ctrl) {
          try { ctrl.abort(); } catch (e) {}
        }
        reject(new Error('timeout'));
      }, 10000);

      fetch(url, opts).then(function (r) {
        if (!r.ok) throw new Error('http ' + r.status);
        return r.json();
      }).then(function (data) {
        clearTimeout(timer);
        var intervals = parseIntervals(data && data.items);
        if (!intervals.length) throw new Error('no intervals');
        resolve(intervals);
      }).catch(function (err) {
        clearTimeout(timer);
        reject(err);
      });
    });
  }

  function formatTime(ms) {
    try {
      return new Intl.DateTimeFormat('he-IL', {
        timeZone: tz,
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
      }).format(new Date(ms));
    } catch (e) {
      var d = new Date(ms);
      return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }
  }

  var intervals = [];
  var overlayEl = null;
  var savedOverflow = null;
  var tickTimer = null;
  var refreshTimer = null;

  function buildOverlay() {
    var d = document.createElement('div');
    d.id = 'yshabbat-overlay';
    d.setAttribute('data-nosnippet', '');
    d.setAttribute('role', 'dialog');
    d.setAttribute('aria-modal', 'true');
    d.setAttribute('aria-label', title);
    d.setAttribute('dir', dir);
    d.setAttribute('lang', lang);
    d.style.cssText = [
      'position:fixed',
      'inset:0',
      'width:100vw',
      'height:100vh',
      'z-index:2147483647',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'box-sizing:border-box',
      'padding:24px',
      'text-align:center',
      'font-family:Arial,Helvetica,sans-serif',
      'direction:' + dir,
      'background:' + bg,
      'color:' + color,
      '-webkit-font-smoothing:antialiased',
      'overflow:auto'
    ].join(';');

    var card = document.createElement('div');
    card.style.cssText = 'display:flex;flex-direction:column;width:100%;max-width:400px;box-sizing:border-box;background:#ffffff;border:2px solid ' + ACCENT + ';border-radius:8px;overflow:hidden;margin:auto;font-family:Arial,Helvetica,sans-serif;text-align:center;';

    var titleEl = document.createElement('div');
    titleEl.textContent = title;
    titleEl.style.cssText = 'display:block;width:100%;box-sizing:border-box;font-family:Arial,Helvetica,sans-serif;font-size:20px;line-height:1.3;font-weight:bold;background:' + ACCENT + ';color:#ffffff;padding:11px 16px;margin:0;text-align:center;';
    card.appendChild(titleEl);

    var content = document.createElement('div');
    content.style.cssText = 'flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;box-sizing:border-box;width:100%;padding:20px 18px 22px;font-family:Arial,Helvetica,sans-serif;';

    var msgEl = document.createElement('div');
    msgEl.textContent = message;
    msgEl.style.cssText = 'font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;margin:0 0 8px;color:' + color + ';';
    content.appendChild(msgEl);

    var reopenEl = document.createElement('div');
    reopenEl.setAttribute('data-yshabbat-reopen', '');
    reopenEl.style.cssText = 'font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;font-weight:bold;margin:0 0 14px;color:' + color + ';';
    content.appendChild(reopenEl);

    var credit = document.createElement('a');
    credit.href = CREDIT_URL;
    credit.target = '_blank';
    credit.rel = 'noopener';
    credit.textContent = 'yShabbat - כלי חינמי לשמירת שבת באתר';
    credit.style.cssText = 'font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.4;font-weight:normal;color:' + ACCENT + ';text-decoration:underline;';
    content.appendChild(credit);

    card.appendChild(content);
    d.appendChild(card);
    return d;
  }

  function showOverlay(endMs) {
    if (!document.body) return;
    if (!overlayEl) {
      overlayEl = buildOverlay();
      document.body.appendChild(overlayEl);
      savedOverflow = {
        html: document.documentElement.style.overflow,
        body: document.body.style.overflow
      };
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
    }
    var reopenEl = overlayEl.querySelector('[data-yshabbat-reopen]');
    if (reopenEl) reopenEl.textContent = 'האתר ייפתח מחדש בשעה ' + formatTime(endMs);
  }

  function hideOverlay() {
    if (!overlayEl) return;
    if (overlayEl.parentNode) overlayEl.parentNode.removeChild(overlayEl);
    overlayEl = null;
    if (savedOverflow) {
      document.documentElement.style.overflow = savedOverflow.html;
      document.body.style.overflow = savedOverflow.body;
      savedOverflow = null;
    }
  }

  function activeInterval(nowMs) {
    for (var i = 0; i < intervals.length; i++) {
      if (intervals[i][0] <= nowMs && nowMs < intervals[i][1]) return intervals[i];
    }
    return null;
  }

  function tick() {
    try {
      var nowMs = Date.now();
      var active = activeInterval(nowMs);
      if (active) showOverlay(active[1]);
      else hideOverlay();
      scheduleTick(nowMs);
    } catch (e) {}
  }

  function clearTick() {
    if (tickTimer) {
      clearTimeout(tickTimer);
      tickTimer = null;
    }
  }

  function scheduleTick(nowMs) {
    clearTick();
    var next = Infinity;
    for (var i = 0; i < intervals.length; i++) {
      var iv = intervals[i];
      if (iv[0] > nowMs && iv[0] < next) next = iv[0];
      if (iv[1] > nowMs && iv[1] < next) next = iv[1];
    }
    var delay = 30 * 60 * 1000;
    if (next !== Infinity) {
      delay = Math.min(delay, Math.max(1000, next - nowMs + 350));
    }
    tickTimer = setTimeout(tick, delay);
  }

  function scheduleRefresh(ms) {
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(function () {
      refreshTimer = null;
      loadTimes();
    }, Math.max(1000, ms));
  }

  function loadTimes() {
    if (refreshTimer) {
      clearTimeout(refreshTimer);
      refreshTimer = null;
    }
    var cached = readCache();
    var nowMs = Date.now();
    if (cached) {
      intervals = cached.intervals;
      tick();
      var age = nowMs - (cached.ts || 0);
      if (age < CACHE_TTL) {
        scheduleRefresh(CACHE_TTL - age);
        return;
      }
    }
    fetchTimes(nowMs).then(function (list) {
      writeCache(list);
      intervals = list;
      tick();
      scheduleRefresh(CACHE_TTL);
    }).catch(function () {
      if (!intervals.length) {
        scheduleRefresh(10 * 60 * 1000);
        tick();
      } else {
        scheduleRefresh(30 * 60 * 1000);
      }
    });
  }

  function start() {
    var cached = readCache();
    if (cached) {
      intervals = cached.intervals;
      tick();
      if (Date.now() - (cached.ts || 0) < CACHE_TTL) {
        scheduleRefresh(CACHE_TTL - (Date.now() - cached.ts));
        return;
      }
      loadTimes();
      return;
    }
    loadTimes();
  }

  function init() {
    try {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
      } else {
        start();
      }
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) return;
        tick();
        var cached = readCache();
        if (!cached || Date.now() - (cached.ts || 0) >= CACHE_TTL) {
          loadTimes();
        }
      });
    } catch (e) {}
  }

  init();
  window.yShabbat = { version: VERSION };
})();

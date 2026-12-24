/* ======== 公開識別碼設定（LIFF 建好後填入 LIFF_ID；Google OAuth Web Client ID 選填） ======== */
var LIFF_ID = '2012412693-gxXVcDPK';
var GOOGLE_CLIENT_ID = '621805463743-3sfeujr6gs6rghdpt8l6c91qo4jk5ikh.apps.googleusercontent.com';
var API_URL = '/api';
/* ============================================================================================ */

/** 更新紀錄：新的放最上面；版本號顯示在每頁最下面。[版本, 日期, 中文, English] */
var CHANGELOG = [
  ['1.1.0', '2026/12/22', '三張 LINE 圖卡（邀請卡、名單卡、提醒卡）底部新增「↗ 轉傳給其他群組或朋友」按鈕，點擊後直接開啟 LINE 轉傳挑選器', 'Added a "↗ Forward to Others" button at the bottom of all three LINE Flex cards (invitation, roster, reminder), which opens the LINE share target picker directly'],
  ['1.0.1', '2026/12/21', '填入 Google OAuth Client ID，啟用選擇連動 Google 日曆', 'Added the Google OAuth Client ID to enable Google Calendar sync'],
  ['1.0.0', '2026/12/20', '第一版：白話文／聊天紀錄／網址／海報辨識建立活動（支援多活動批次匯入）、選擇連動 Google 日曆（含 LINE 內建瀏覽器一次性交接與免授權備案／.ics 下載）、LINE 圖卡分享與回覆名單、後台管理、中英文介面、PWA、使用教學', 'Initial release: natural-language and poster recognition (with batch import), Google Calendar sync with LINE external-browser handoff plus link/.ics fallbacks, LINE Flex cards and RSVPs, admin dashboard, bilingual UI, PWA, and user guide'],
];
var APP_VERSION = CHANGELOG[0][0];

var PARAMS = readParams();
var DEMO = LIFF_ID.indexOf('請填') === 0 || PARAMS.has('demo');
var DEMO_MODE = PARAMS.get('demo') || '';

/* ================= 語言 ================= */
var LANG = (function () {
  var q = PARAMS.get('lang'); if (q === 'en' || q === 'zh') return q;
  try { var s = localStorage.getItem('lc.lang'); if (s === 'en' || s === 'zh') return s; } catch (e) { }
  var ls = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'zh'];
  return ls.some(function (l) { return /^zh(?:-|$)/i.test(l); }) ? 'zh' : 'en';
})();
CAL_LANG = LANG;
function T(zh, a) {
  var s = LANG === 'en' && EN[zh] != null ? EN[zh] : zh;
  return a ? s.replace(/\{(\w+)\}/g, function (_, k) { return a[k] == null ? '' : a[k]; }) : s;
}
function appName() { return T('LINE 活動行事曆平台'); }
function setLang(l) {
  LANG = CAL_LANG = l;
  try { localStorage.setItem('lc.lang', l); } catch (e) { }
  document.documentElement.lang = l === 'en' ? 'en' : 'zh-Hant';
  document.title = appName();
  route();
}
document.documentElement.lang = LANG === 'en' ? 'en' : 'zh-Hant';

var TOUR_VERSION = 1;
var $app = document.getElementById('app');
function $(id) { return document.getElementById(id); }
function $$(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
var toastTimer;
function toast(msg) { var t = $('toast'); if (!t) return; t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2800); }
function loading() { return '<div class="loading" role="status" aria-label="' + T('載入中') + '"><span class="dot"></span><span class="dot"></span><span class="dot"></span></div>'; }
function setBrand(ev) {
  var th = calThemeOf(ev);
  document.documentElement.style.setProperty('--brand', ev ? th.c : '#2B5C8A');
  document.documentElement.style.setProperty('--soft', ev ? th.soft : '#E6EFF7');
}
function footer() {
  return '<div class="app-ver">' + esc(appName()) + ' <button type="button" id="ver">v' + APP_VERSION + '（' + CHANGELOG[0][1] + '）</button></div>';
}
function bindFooter() {
  var b = $('ver'); if (!b) return;
  b.onclick = function () {
    modal('<h2>' + T('更新紀錄') + '</h2>' + CHANGELOG.map(function (c) {
      return '<p><b>v' + c[0] + '</b>（' + c[1] + '）<br><span class="muted">' + esc(LANG === 'en' ? c[3] : c[2]) + '</span></p>';
    }).join('') + '<button class="ghost" data-close>' + T('關閉') + '</button>');
  };
}
function view(html, keepScroll) {
  var y = window.scrollY;
  $app.oninput = null;
  $app.innerHTML = html + footer();
  if (keepScroll) window.scrollTo(0, y); else window.scrollTo(0, 0);
  bindFooter();
}
function modal(html) {
  var m = document.createElement('div');
  m.className = 'modal';
  m.innerHTML = '<div class="panel" role="dialog" aria-modal="true">' + html + '</div>';
  document.body.appendChild(m);
  m.addEventListener('click', function (e) { if (e.target === m || e.target.closest('[data-close]')) m.remove(); });
  return m;
}
function confirmBox(title, text, ok) {
  return new Promise(function (res) {
    var m = modal('<h2>' + esc(title) + '</h2>' + (text ? '<p class="muted">' + esc(text) + '</p>' : '') +
      '<div class="two"><button class="plain" data-r="0">' + T('取消') + '</button><button class="big" style="margin-top:9px;font-size:16px;padding:11px" data-r="1">' + esc(ok || T('確定')) + '</button></div>');
    m.addEventListener('click', function (e) {
      var b = e.target.closest('[data-r]');
      if (b) { m.remove(); res(b.dataset.r === '1'); } else if (e.target === m) res(false);
    });
  });
}
function liffUrl(q) {
  if (DEMO || LIFF_ID.indexOf('請填') === 0) return location.origin + location.pathname + (q ? '?' + q : '');
  return 'https://liff.line.me/' + LIFF_ID + (q ? '?' + q : '');
}
function readParams() {
  var q = new URLSearchParams(location.search), st = q.get('liff.state');
  if (st) {
    try {
      var s2 = decodeURIComponent(st), i = s2.indexOf('?');
      new URLSearchParams(i >= 0 ? s2.slice(i + 1) : s2).forEach(function (v, k) { q.set(k, v); });
    } catch (e) { }
    q.delete('liff.state');
  }
  return q;
}
function go(q) {
  var keepDemo = DEMO && !/(^|&)demo(=|&|$)/.test(q || '') && PARAMS.has('demo');
  var full = q ? (keepDemo ? 'demo&' + q : q) : (keepDemo ? 'demo' : '');
  try { history.pushState(null, '', full ? '?' + full : location.pathname); PARAMS = readParams(); }
  catch (e) { PARAMS = new URLSearchParams(full); }
  route();
}
window.onpopstate = function () { PARAMS = readParams(); route(); };
function copyText(text) {
  var done = function () { toast(T('已複製，可以貼到 LINE')); };
  var fb = function () {
    var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast(T('複製失敗')); }
    ta.remove();
  };
  try { navigator.clipboard.writeText(text).then(done, fb); } catch (e) { fb(); }
}

/* ================= 快取 ================= */
function cacheGet(k) { try { var v = JSON.parse(localStorage.getItem('lc.c.' + k) || 'null'); return v && v.t > Date.now() - 14 * 864e5 ? v.d : null; } catch (e) { return null; } }
function cachePut(k, d) { try { localStorage.setItem('lc.c.' + k, JSON.stringify({ t: Date.now(), d: d })); } catch (e) { } }
function cacheDrop(k) { try { localStorage.removeItem('lc.c.' + k); } catch (e) { } }

/* ================= LIFF 與 60 天通行證 ================= */
var liffReady = null;
function loadLiff() {
  if (DEMO) return Promise.resolve(false);
  if (liffReady) return liffReady;
  liffReady = new Promise(function (res, rej) {
    if (window.liff) return res();
    var s = document.createElement('script');
    s.src = 'https://static.line-scdn.net/liff/edge/2/sdk.js';
    s.charset = 'utf-8';
    s.onload = res;
    s.onerror = function () { rej(new Error(T('LINE 元件載入失敗，請檢查網路'))); };
    document.head.appendChild(s);
  }).then(function () { return liff.init({ liffId: LIFF_ID }); }).then(function () {
    var s = getSession(), dec = liff.isLoggedIn() && liff.getDecodedIDToken ? liff.getDecodedIDToken() : null;
    if (s && dec && s.uid && s.uid !== dec.sub) { setSession(null); location.reload(); }
    return true;
  });
  return liffReady;
}
var SESSION_KEY = 'lc.session';
function getSession() { try { var s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); return s && s.token && s.expires > Date.now() + 60000 ? s : null; } catch (e) { return null; } }
function setSession(s) { try { if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s)); else localStorage.removeItem(SESSION_KEY); } catch (e) { } }
function post(body) {
  return fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
    .then(function (r) { return r.json(); });
}
function login(ho) {
  return loadLiff().then(function () {
    if (!liff.isLoggedIn()) { liff.login({ redirectUri: location.href }); return new Promise(function () { }); }
    var idToken = liff.getIDToken();
    if (!idToken) { liff.login({ redirectUri: location.href }); return new Promise(function () { }); }
    return post({ action: 'session', idToken: idToken, ho: ho || '' });
  }).then(function (j) {
    if (!j.ok) {
      if (j.error === 'TOKEN_EXPIRED') { liff.logout(); liff.login({ redirectUri: location.href }); return new Promise(function () { }); }
      throw new Error(j.error);
    }
    var p = liff.getDecodedIDToken ? liff.getDecodedIDToken() : null;
    setSession({ token: j.session, expires: j.expires, uid: p && p.sub });
    return j;
  });
}
function api(action, extra) {
  if (DEMO) return demoApi(action, extra || {});
  var s = getSession();
  var run = function (tok) {
    var body = { action: action, session: tok };
    for (var k in extra || {}) body[k] = extra[k];
    return post(body);
  };
  var p = s ? run(s.token) : login().then(function (j) { return run(j.session); });
  return p.then(function (j) {
    if (!j.ok && j.error === 'SESSION_EXPIRED') { setSession(null); return login().then(function (k) { return run(k.session); }); }
    return j;
  }).then(function (j) { if (!j.ok) throw new Error(T(j.error || '發生錯誤')); return j; });
}

/* ================= 路由 ================= */
var S = null; // 目前活動狀態
var HOME_TAB = 'upcoming';
function route() {
  if (TOUR) endTour();
  if (PARAMS.has('install')) return renderInstall();
  if (PARAMS.get('page') === 'admin') return renderAdmin();
  if (PARAMS.get('page') === 'mydata') return renderMyData();
  if (PARAMS.get('page') === 'guide') return renderGuide();
  if (PARAMS.get('page') === 'gcal' || (PARAMS.has('gcal') && !PARAMS.get('e'))) return renderGcalSettings();
  if (PARAMS.has('new')) return renderCreate();
  var eid = PARAMS.get('e');
  if (eid) return loadEvent(eid);
  return renderHome();
}
function fail(e) {
  view('<div class="card center"><h2>' + T('出了點狀況') + '</h2><p class="muted">' + esc((e && e.message) || e) + '</p>' +
    '<button class="ghost" onclick="location.reload()">' + T('重新整理') + '</button><button class="plain" id="toHome">' + T('回首頁') + '</button></div>');
  if ($('toHome')) $('toHome').onclick = function () { go(''); };
}
function langBtn() { return '<button class="lang" id="lang" aria-label="' + T('切換語言') + '">' + (LANG === 'en' ? '中文' : 'EN') + '</button>'; }
function topBar(opts) {
  opts = opts || {};
  if (opts.back) return '<div class="top"><button class="back" id="back" aria-label="' + T('返回') + '">‹</button><div class="grow"><div class="t">' + esc(opts.title) + '</div>' + (opts.sub ? '<div class="s">' + esc(opts.sub) + '</div>' : '') + '</div>' + (opts.right || '') + langBtn() + '</div>';
  return '<div class="top"><img class="logo" src="icons/icon-192.png" alt=""><div class="grow"><div class="t">' + esc(appName()) + '</div><div class="s">' + T('白話文／海報建活動・LINE 圖卡邀約・Google 日曆連動') + '</div></div>' + langBtn() + '</div>';
}
function bindTop(to) {
  if ($('back')) $('back').onclick = function () { if (history.length > 1 && !to) history.back(); else go(to || ''); };
  if ($('lang')) $('lang').onclick = function () { setLang(LANG === 'en' ? 'zh' : 'en'); };
}

/* ================= 首頁（即將到來／我建立的／我回覆的） ================= */
function renderHome() {
  setBrand(null);
  var cached = cacheGet('home');
  if (cached) homeView(cached); else { view(topBar() + loading()); bindTop(''); }
  api('home').then(function (j) {
    cachePut('home', j);
    if (PARAMS.get('e') || PARAMS.has('new') || PARAMS.get('page')) return;
    if (!cached || JSON.stringify(cached) !== JSON.stringify(j)) homeView(j, !!cached);
  }).catch(function (e) { if (!cached) fail(e); else toast(e.message); });
}

function statusChip(st) {
  if (st === 'yes') return '<span class="chip ok">' + T('✅ 參加') + '</span>';
  if (st === 'maybe') return '<span class="chip warn">' + T('🤔 待定') + '</span>';
  if (st === 'no') return '<span class="chip gray">' + T('❌ 不參加') + '</span>';
  return '';
}

function eventCardHtml(c, today) {
  var th = calThemeOf(c), isPast = (c.endDate || c.date) < today;
  var meta = [];
  if (c.location) meta.push('📍 ' + esc(c.location));
  if (c.onlineUrl) meta.push((ONLINE_META[c.onlineType] || ONLINE_META.other).icon + ' ' + esc(onlineLabelOf(c.onlineType) || T('線上聚會')));
  if (c.audience) meta.push('👥 ' + esc(c.audience));
  return '<button class="ev-card ' + (isPast ? 'past' : '') + '" style="--pc:' + th.c + '" data-ev="' + esc(c.id) + '">' +
    '<div class="ev-top"><span class="ev-when">📅 ' + esc(calWhenLabel(c)) + '</span>' + statusChip(c.myStatus) + '</div>' +
    '<div class="ev-title">' + esc(c.title) + '</div>' +
    (meta.length ? '<div class="ev-meta"><span>' + meta.join('</span><span>') + '</span></div>' : '') +
    '<div class="ev-foot">' +
    '<span>' + T('✅ {n} 人參加', { n: c.yesHeads }) + '</span>' +
    (c.maybeCount ? '<span>· ' + T('待定 {n}', { n: c.maybeCount }) + '</span>' : '') +
    (c.mine ? '<span class="chip">' + T('我建立') + '</span>' : '') +
    (c.synced ? '<span class="chip ok">' + T('已同步日曆') + '</span>' : '') +
    (!c.open ? '<span class="chip gray">' + T('已關閉回覆') + '</span>' : '') +
    '</div></button>';
}

function homeView(j, keepScroll) {
  var today = j.today || calTaipeiToday();
  var upcoming = (j.events || []).filter(function (e) { return (e.endDate || e.date) >= today; });
  var list = HOME_TAB === 'created' ? (j.created || []) : HOME_TAB === 'responded' ? (j.responded || []) : upcoming;
  var html = topBar();
  html += '<button class="big" id="newEv" style="margin-top:0;margin-bottom:12px">' + T('＋ 建立活動（白話文／海報辨識）') + '</button>';
  html += '<div class="tabs" role="tablist">' +
    [['upcoming', T('即將到來 {n}', { n: upcoming.length })],
     ['created', T('我建立的 {n}', { n: (j.created || []).length })],
     ['responded', T('我回覆的 {n}', { n: (j.responded || []).length })]].map(function (t) {
      return '<button role="tab" data-ht="' + t[0] + '" class="' + (HOME_TAB === t[0] ? 'on' : '') + '">' + t[1] + '</button>';
    }).join('') + '</div>';

  if (!list.length) {
    html += '<div class="card empty"><div class="e">📅</div><h2>' + (HOME_TAB === 'upcoming' ? T('還沒有即將到來的活動') : T('這裡還沒有活動')) + '</h2>' +
      '<p class="muted">' + T('貼一段白話文、群組聊天紀錄或海報圖片，快速建立活動並發 LINE 圖卡邀約大家。') + '</p></div>';
  } else {
    html += list.map(function (c) { return eventCardHtml(c, today); }).join('');
  }

  var calTxt = j.prefs && j.prefs.calendarName ? T('預設日曆：{n}', { n: j.prefs.calendarName }) : (GOOGLE_CLIENT_ID || DEMO ? T('選擇要同步的 Google 日曆') : T('Google 日曆連動（尚未設定）'));
  html += '<div class="card" style="padding:12px 14px"><div class="row" style="padding:2px 0"><div><b>📅 ' + T('Google 日曆設定') + '</b><div class="muted small">' + esc(calTxt) + '</div></div><button class="mini" id="gcalCfg">' + T('設定') + '</button></div></div>';

  if (j.all && j.all.length) {
    html += '<details class="card"><summary><b>' + T('平台上所有活動（{n}）', { n: j.all.length }) + '</b><span class="muted">' + T('・平台管理員') + '</span></summary>' +
      j.all.map(function (e) {
        return '<div class="row"><div><b>' + esc(e.title) + '</b><div class="muted small">' + esc([calWhenLabel(e), e.location, e.creator, T('{n} 人參加', { n: e.yesHeads })].filter(Boolean).join(' · ')) + '</div></div><button class="mini" data-ev="' + esc(e.id) + '">' + T('開啟') + '</button></div>';
      }).join('') + '</details>';
  }

  var canAdmin = (j.me && j.me.isAdmin) || (j.created && j.created.length > 0);
  html += '<div class="two">' + (canAdmin ? '<button class="plain" id="adminBtn">' + T('🛠 後台管理') + '</button>' : '<button class="plain" id="guideBtn">' + T('📖 使用教學') + '</button>') +
    (isStandalone() ? '<button class="plain" id="guideBtn2">' + T('📖 使用教學') + '</button>' : '<button class="plain" id="installApp">' + T('📲 安裝到主畫面') + '</button>') + '</div>';
  html += '<button class="link" id="mydata">' + T('我的個人資料') + '</button>' +
    (canAdmin && !isStandalone() ? '<button class="link" id="guideLink">' + T('使用教學與導覽') + '</button>' : '<button class="link" id="tourBtn">' + T('畫面導覽') + '</button>');

  view(html, keepScroll);
  bindTop('');
  $('newEv').onclick = function () { C_DRAFTS = null; go('new=1'); };
  $('gcalCfg').onclick = function () { go('page=gcal'); };
  $('mydata').onclick = function () { go('page=mydata'); };
  if ($('adminBtn')) $('adminBtn').onclick = function () { go('page=admin'); };
  if ($('guideBtn')) $('guideBtn').onclick = function () { go('page=guide'); };
  if ($('guideBtn2')) $('guideBtn2').onclick = function () { go('page=guide'); };
  if ($('guideLink')) $('guideLink').onclick = function () { go('page=guide'); };
  if ($('tourBtn')) $('tourBtn').onclick = tourHere;
  if ($('installApp')) $('installApp').onclick = function () { startInstall(null); };
  $$('[data-ht]').forEach(function (b) { b.onclick = function () { HOME_TAB = b.dataset.ht; homeView(j, true); }; });
  $$('[data-ev]').forEach(function (b) { b.onclick = function () { go('e=' + b.dataset.ev); }; });
  autoTour('home');
}

/* ================= 活動詳情、回覆、日曆同步、分享 ================= */
var SHARE_OPENING = false;
function loadEvent(eid) {
  var cached = cacheGet('ev.' + eid), shown = false;
  if (S && S.event.id === eid) { renderEventRoute(); shown = true; }
  else if (cached) { S = cached; renderEventRoute(); shown = true; }
  else view(loading());
  api('event', { eventId: eid }).then(function (j) {
    cachePut('ev.' + eid, j);
    if (PARAMS.get('e') !== eid) return;
    var changed = !S || S.event.id !== eid || JSON.stringify(S) !== JSON.stringify(j);
    S = j;
    if (!shown || (changed && !editingNow())) renderEventRoute(shown);
    // 若由外部瀏覽器交接回來且帶 ?gcal=1，自動觸發 Google 日曆同步
    if (PARAMS.has('gcal')) {
      PARAMS.delete('gcal');
      try { history.replaceState(null, '', '?e=' + encodeURIComponent(eid) + (DEMO ? '&demo' : '')); } catch (e) { }
      setTimeout(function () { handleGoogleSync(); }, 350);
    }
    // 由圖卡「轉傳」按鈕開啟（?share=invite|roster|remind）：直接開 LINE 轉傳挑選器，每次開啟只觸發一次
    if (PARAMS.has('share')) {
      var kind = PARAMS.get('share');
      PARAMS.delete('share');
      try { history.replaceState(null, '', PARAMS.toString() ? '?' + PARAMS.toString() : location.pathname); } catch (e) { }
      if (!SHARE_OPENING) {
        SHARE_OPENING = true;
        var build = kind === 'roster' ? buildRosterFlex : kind === 'remind' ? buildReminderFlex : buildInviteFlex;
        var msg = build(S.event, S.rsvps, flexOpts());
        setTimeout(function () {
          pickFlex(msg).then(function () { SHARE_OPENING = false; }, function () { SHARE_OPENING = false; });
        }, 350);
      }
    }
  }).catch(function (e) { if (!S || S.event.id !== eid) fail(e); else toast(e.message); });
}
function editingNow() { var a = document.activeElement; return (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) || PARAMS.get('page') === 'edit'; }
function renderEventRoute(keepScroll) {
  setBrand(S.event);
  if (PARAMS.get('page') === 'edit') return S.me.canManage ? renderEditEvent(S.event) : renderEvent(keepScroll);
  renderEvent(keepScroll);
}

var RSVP_FORM = null;
function defaultCover(theme) { return location.origin + '/img/cover-' + (CAL_THEMES[theme] ? theme : 'sky') + '.jpg'; }
function coverUrl(ev) {
  if (DEMO && ev._coverData) return ev._coverData;
  return ev && ev.coverV ? location.origin + '/cover?e=' + encodeURIComponent(ev.id) + '&v=' + ev.coverV : defaultCover(ev && ev.theme);
}

function renderEvent(keepScroll) {
  var ev = S.event, sm = S.summary || summarizeRsvps(S.rsvps), me = S.me, my = S.myRsvp;
  if (!RSVP_FORM || RSVP_FORM._for !== ev.id) {
    RSVP_FORM = { _for: ev.id, status: my ? my.status : 'yes', guests: my ? my.guests : 0, note: my ? my.note : '', name: (my && my.name) || me.name || me.lineName || '' };
  }
  var right = me.canManage ? '<button class="mini" id="toEdit">' + T('編輯') + '</button>' : '';
  var html = topBar({ back: true, title: ev.title, sub: calWhenLabel(ev), right: right });

  // 活動資訊主卡
  html += '<div class="ev-hero">';
  if (ev.coverV || ev._coverData) html += '<img class="ev-cover" src="' + esc(coverUrl(ev)) + '" alt="">';
  html += '<div class="ev-band">' +
    (ev.tag ? '<div class="tag">' + esc(ev.tag) + '</div>' : '') +
    '<h1>' + esc(ev.title) + '</h1>' +
    '<div class="when">📅 ' + esc(calFullDateLabel(ev.date)) + (ev.endDate && ev.endDate > ev.date ? ' – ' + esc(calFullDateLabel(ev.endDate)) : '') + ' · ' + esc(calTimeRangeLabel(ev)) + '</div>' +
    '</div><div class="ev-body">';
  if (ev.location) {
    html += '<div class="info-line"><span class="ic">📍</span><div class="val"><b>' + esc(ev.location) + '</b>' +
      (ev.mapUrl ? '<div class="info-acts"><a class="mini" href="' + esc(ev.mapUrl) + '" target="_blank" rel="noopener">🗺️ ' + T('開啟 Google 地圖') + '</a></div>' : '') + '</div></div>';
  }
  if (ev.onlineUrl) {
    var om = ONLINE_META[ev.onlineType] || ONLINE_META.other;
    html += '<div class="info-line"><span class="ic">' + om.icon + '</span><div class="val"><b>' + esc(onlineLabelOf(ev.onlineType) || T('線上聚會')) + '</b>' +
      '<div class="info-acts"><a class="mini" href="' + esc(ev.onlineUrl) + '" target="_blank" rel="noopener">' + T('進入線上會議') + '</a><button class="mini" id="copyOnline">' + T('複製連結') + '</button></div></div></div>';
  }
  if (ev.audience) html += '<div class="info-line"><span class="ic">👥</span><div class="val"><span class="muted">' + T('對象：') + '</span>' + esc(ev.audience) + '</div></div>';
  if (ev.organizer) html += '<div class="info-line"><span class="ic">🙋</span><div class="val"><span class="muted">' + T('主辦：') + '</span>' + esc(ev.organizer) + '</div></div>';
  if (ev.note) html += '<div class="note-block">' + esc(ev.note) + '</div>';
  html += '</div></div>';

  // 一鍵加入日曆卡（GSI 連動 + 免授權備案 + .ics）
  var prefName = S.prefs && S.prefs.calendarName;
  var activeLink = (S.gcalLinks || []).filter(function (x) { return !S.prefs.calendarId || x.calendarId === S.prefs.calendarId; })[0] || (S.gcalLinks || [])[0];
  var needsUpdate = activeLink && ev.updated && activeLink.updated && ev.updated > activeLink.updated;
  var gcalConfigured = !!GOOGLE_CLIENT_ID || DEMO;
  var gcalBtnLabel = !gcalConfigured ? T('📅 Google 日曆連動（尚未設定）') :
    needsUpdate ? T('🔄 活動已修改，更新 Google 日曆') :
    activeLink ? T('✅ 已加入 Google 日曆（再次同步更新）') :
    T('📅 一鍵加入我的 Google 日曆');
  var tplUrl = buildGoogleCalendarTemplateUrl(ev, liffUrl('e=' + ev.id));

  html += '<div class="card gcal-card"><h2>📅 ' + T('加入日曆') + '</h2>' +
    '<div class="gcal-status"><span>' + (prefName ? T('預設日曆：{n}', { n: esc(prefName) }) : (gcalConfigured ? T('尚未選擇預設日曆') : T('尚未設定 Google Client ID（可使用下方免授權方式）'))) + '</span>' +
    (gcalConfigured ? '<button class="mini" id="pickCal">' + T('選擇日曆') + '</button>' : '') + '</div>' +
    '<button class="big" id="gcalSync" style="margin-top:0"' + (gcalConfigured ? '' : ' disabled') + '>' + gcalBtnLabel + '</button>' +
    '<div class="two" style="margin-top:4px">' +
    '<a class="plain" href="' + esc(tplUrl) + '" target="_blank" rel="noopener">🗓️ ' + T('Google 日曆連結') + '</a>' +
    '<button class="plain" id="dlIcs">📥 ' + T('下載 .ics 檔') + '</button>' +
    '</div>' +
    '<div class="hint">' + T('免授權連結與 .ics 檔案適用於 Google、Apple 日曆與 Outlook。') + '</div></div>';

  // 回覆（RSVP）卡
  html += '<div class="card" id="rsvpCard"><h2>🙋 ' + T('回覆參加狀態') + (my ? ' ' + statusChip(my.status) : '') + '</h2>';
  if (!ev.open && !me.canManage) {
    html += '<div class="info-banner">' + T('這個活動已關閉回覆') + '</div>';
  } else {
    html += '<div class="rsvp-seg">' +
      [['yes', T('✅ 參加')], ['maybe', T('🤔 待定')], ['no', T('❌ 不參加')]].map(function (x) {
        return '<button type="button" data-st="' + x[0] + '" class="' + (RSVP_FORM.status === x[0] ? 'on' : '') + '">' + x[1] + '</button>';
      }).join('') + '</div>';
    html += '<div class="two"><div><label class="f" style="margin-top:4px" for="rName">' + T('顯示名稱') + '</label><input id="rName" maxlength="20" value="' + esc(RSVP_FORM.name) + '"></div>';
    if (RSVP_FORM.status !== 'no') {
      html += '<div><label class="f" style="margin-top:4px" for="rGuests">' + T('同行人數（不含本人）') + '</label><input id="rGuests" type="number" inputmode="numeric" min="0" max="20" value="' + RSVP_FORM.guests + '"></div>';
    } else {
      html += '<div></div>';
    }
    html += '</div><label class="f" for="rNote">' + T('留言（選填）') + '</label><input id="rNote" maxlength="120" placeholder="' + T('例：會晚十分鐘到、帶一道點心') + '" value="' + esc(RSVP_FORM.note) + '">' +
      '<button class="big" id="rSubmit">' + (my ? T('更新我的回覆') : T('送出回覆')) + '</button>' +
      (my ? '<button class="link" id="rCancel">' + T('取消我的回覆') + '</button>' : '');
  }
  html += '</div>';

  // 名單卡
  html += '<div class="card" id="rosterCard"><h2>📋 ' + T('回覆名單') + ' <span class="muted">' + T('參加 {y} 人・待定 {m} 人・不參加 {n} 人', { y: sm.yesHeads, m: sm.maybeHeads, n: sm.noCount }) + '</span></h2>';
  if (!S.rsvps.length) {
    html += '<p class="muted">' + T('還沒有人回覆，歡迎搶先回覆或發邀請卡到群組！') + '</p>';
  } else {
    var renderGroup = function (label, cls, list) {
      if (!list.length) return '';
      return '<div class="roster-group"><div class="roster-head"><span class="chip ' + cls + '">' + label + '</span></div>' +
        list.map(function (r) {
          return '<div class="roster-item"><div><b>' + esc(r.name || '—') + (r.userId === me.userId ? T('（我）') : '') + '</b>' +
            (r.guests > 0 ? ' <span class="chip">+' + r.guests + '</span>' : '') +
            (r.note ? '<span class="roster-note">💬 ' + esc(r.note) + '</span>' : '') + '</div>' +
            '<span class="muted small">' + esc((r.updated || '').slice(5, 16)) + '</span></div>';
        }).join('') + '</div>';
    };
    html += renderGroup(T('✅ 參加（{n} 人）', { n: sm.yesHeads }), 'ok', sm.yes);
    html += renderGroup(T('🤔 待定（{n} 人）', { n: sm.maybeHeads }), 'warn', sm.maybe);
    html += renderGroup(T('❌ 不參加（{n} 人）', { n: sm.noCount }), 'gray', sm.no);
  }
  html += '</div>';

  // 分享與工具
  html += '<div class="card"><h2>💌 ' + T('分享到 LINE 與邀請') + '</h2>' +
    '<button class="ghost" style="margin-top:0" id="shareInvite">' + T('💌 發送活動邀請卡') + '</button>' +
    '<div class="two"><button class="plain" id="shareRoster">' + T('📋 分享名單卡') + '</button><button class="plain" id="shareRemind">' + T('⏰ 發送提醒卡') + '</button></div>' +
    '<div class="three"><button class="plain" id="webShare">' + T('📤 分享文字') + '</button><button class="plain" id="copyEv">' + T('📋 複製連結') + '</button><button class="plain" id="qrEv">' + T('📱 QR 碼') + '</button></div>' +
    '<button class="plain" id="installEv">' + T('📲 把這個活動加到手機主畫面') + '</button></div>';

  view(html, keepScroll);
  bindTop('');
  if ($('toEdit')) $('toEdit').onclick = function () { EF = null; go('e=' + ev.id + '&page=edit'); };
  if ($('copyOnline')) $('copyOnline').onclick = function () { copyText(ev.onlineUrl); };
  if ($('gcalSync')) $('gcalSync').onclick = handleGoogleSync;
  if ($('pickCal')) $('pickCal').onclick = function () { openCalendarPickerFlow(ev.id); };
  $('dlIcs').onclick = function () { downloadEventIcs(ev); };

  $$('[data-st]').forEach(function (b) {
    b.onclick = function () {
      if ($('rName')) RSVP_FORM.name = $('rName').value;
      if ($('rGuests')) RSVP_FORM.guests = Math.max(0, Math.min(20, parseInt($('rGuests').value, 10) || 0));
      if ($('rNote')) RSVP_FORM.note = $('rNote').value;
      RSVP_FORM.status = b.dataset.st;
      renderEvent(true);
    };
  });
  if ($('rSubmit')) $('rSubmit').onclick = function () {
    var btn = this;
    var name = ($('rName') ? $('rName').value : '').trim();
    var guests = RSVP_FORM.status === 'no' ? 0 : Math.max(0, Math.min(20, parseInt($('rGuests') ? $('rGuests').value : 0, 10) || 0));
    var note = ($('rNote') ? $('rNote').value : '').trim();
    if (!name) { toast(T('請輸入顯示名稱')); return; }
    RSVP_FORM.name = name; RSVP_FORM.guests = guests; RSVP_FORM.note = note;
    btn.disabled = true;
    api('rsvp', { eventId: ev.id, status: RSVP_FORM.status, guests: guests, note: note, name: name }).then(function (j) {
      S = j; cachePut('ev.' + ev.id, j); cacheDrop('home');
      renderEvent(true);
      toast(T('已送出回覆 🙌'));
    }).catch(function (e) { btn.disabled = false; toast(e.message); });
  };
  if ($('rCancel')) $('rCancel').onclick = function () {
    confirmBox(T('取消這個活動的回覆？'), '', T('取消回覆')).then(function (ok) {
      if (!ok) return;
      api('cancelRsvp', { eventId: ev.id }).then(function (j) {
        S = j; RSVP_FORM = null; cachePut('ev.' + ev.id, j); cacheDrop('home');
        renderEvent(true); toast(T('已取消回覆'));
      }).catch(function (e) { toast(e.message); });
    });
  };

  $('shareInvite').onclick = function () { shareFlex(buildInviteFlex(ev, S.rsvps, flexOpts())); };
  $('shareRoster').onclick = function () { shareFlex(buildRosterFlex(ev, S.rsvps, flexOpts())); };
  $('shareRemind').onclick = function () { shareFlex(buildReminderFlex(ev, S.rsvps, flexOpts())); };
  $('webShare').onclick = function () { shareEventText(ev, S.rsvps); };
  $('copyEv').onclick = function () { copyText(eventShareSummary(ev, S.rsvps)); };
  $('qrEv').onclick = function () { showQr(ev); };
  $('installEv').onclick = function () { startInstall(ev); };

  if (PARAMS.get('justCreated')) {
    PARAMS.delete('justCreated');
    try { history.replaceState(null, '', '?e=' + encodeURIComponent(ev.id) + (DEMO ? '&demo' : '')); } catch (e) { }
    var m = modal('<div class="center" style="font-size:48px">🎉</div><h2 class="center">' + T('活動建立好了！') + '</h2><p class="muted center">' + T('立刻發送邀請圖卡到 LINE 群組，讓大家回覆參加並一鍵加入日曆。') + '</p>' +
      '<button class="big" id="nInv">' + T('💌 發送活動邀請卡') + '</button><button class="plain" id="nCal">' + T('📅 加入我的日曆') + '</button><button class="link" data-close>' + T('稍後再說') + '</button>');
    m.querySelector('#nInv').onclick = function () { m.remove(); shareFlex(buildInviteFlex(ev, S.rsvps, flexOpts())); };
    m.querySelector('#nCal').onclick = function () { m.remove(); handleGoogleSync(); };
  } else {
    autoTour('event');
  }
}

function downloadEventIcs(ev) {
  if (DEMO) {
    var ics = buildIcs(ev, { url: liffUrl('e=' + ev.id) });
    var blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    var url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'event-' + ev.id + '.ics';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
    toast(T('已下載 .ics 行事曆檔'));
    return;
  }
  location.href = '/ics?e=' + encodeURIComponent(ev.id);
}

/* ================= 建立活動（白話文／聊天紀錄／網址／海報辨識＋多活動批次匯入） ================= */
var C_TEXT = '', C_IMG = '', C_NOTE = '', C_DRAFTS = null, C_THEME = 'sky';
function blankEventDraft() {
  var t = DEMO ? DEMO_TODAY : calTaipeiToday();
  return {
    checked: true, title: '', date: t, endDate: '', startTime: '19:30', endTime: '', allDay: false,
    location: '', mapUrl: '', onlineUrl: '', onlineType: '', audience: '', organizer: '', note: '', tag: '', theme: C_THEME
  };
}

function renderCreate() {
  setBrand({ theme: C_THEME });
  if (!C_DRAFTS) C_DRAFTS = [blankEventDraft()];
  var html = topBar({ back: true, title: T('建立活動'), sub: T('貼文字、聊天紀錄、網址或海報') });

  html += '<div class="card quick"><h2>' + T('✨ 白話文／海報快速辨識') + '</h2>' +
    '<p class="muted small" style="margin:-4px 0 8px">' + T('輸入白話文、貼上群組聊天紀錄或活動網址，或上傳海報／截圖；可一次辨識多個活動，確認修改後批次建立。') + '</p>' +
    '<textarea id="qText" rows="4" aria-label="' + T('活動內容') + '" placeholder="' + esc(T('例：下週六晚上7點半在會所三樓愛筵，邀大專弟兄姊妹 https://meet.google.com/xxx\n\n也可以一次貼多個活動或群組聊天紀錄')) + '">' + esc(C_TEXT) + '</textarea>' +
    '<div id="qImg" class="qimg"' + (C_IMG ? '' : ' hidden') + '>' + (C_IMG ? '<img src="' + C_IMG + '" alt=""><span>' + T('已選海報／截圖') + '</span><button type="button" id="qImgX" aria-label="' + T('移除圖片') + '">✕</button>' : '') + '</div>' +
    '<div class="two" style="margin-top:8px"><label class="plain qpick" style="margin-top:0">' + T('📷 上傳海報／截圖') + '<input id="qFile" type="file" accept="image/*" hidden></label>' +
    '<button type="button" class="big" id="qGo" style="margin-top:0;padding:11px;font-size:15.5px">' + T('✨ 自動辨識') + '</button></div>' +
    (C_NOTE ? '<div class="hint">' + esc(C_NOTE) + '</div>' : '') + '</div>';

  // 多活動預覽與編輯清單
  var checkedCount = C_DRAFTS.filter(function (d) { return d.checked !== false; }).length;
  html += '<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><h2 style="margin:0">' +
    (C_DRAFTS.length > 1 ? T('辨識結果（共 {n} 個，已勾選 {c} 個）', { n: C_DRAFTS.length, c: checkedCount }) : T('活動內容')) + '</h2>' +
    '<button type="button" class="mini" id="addDraft">' + T('＋ 新增一筆') + '</button></div>';

  html += C_DRAFTS.map(function (d, idx) {
    var on = d.checked !== false;
    return '<div class="draft-card ' + (on ? 'checked' : '') + '" data-di="' + idx + '">' +
      '<div class="draft-head">' +
      (C_DRAFTS.length > 1 ? '<input type="checkbox" data-chk="' + idx + '"' + (on ? ' checked' : '') + ' aria-label="' + T('勾選匯入') + '">' : '') +
      '<b>' + (C_DRAFTS.length > 1 ? T('活動 #{n}', { n: idx + 1 }) : T('填寫或微調活動細節')) + '</b>' +
      (C_DRAFTS.length > 1 ? '<button type="button" class="mini danger" data-rmd="' + idx + '">' + T('移除') + '</button>' : '') +
      '</div>' +
      '<label class="f" style="margin-top:2px">' + T('活動標題') + ' *</label><input data-f="title" maxlength="80" placeholder="' + T('例：會所三樓愛筵') + '" value="' + esc(d.title) + '">' +
      '<div class="two"><div><label class="f">' + T('開始日期') + ' *</label><input type="date" data-f="date" value="' + esc(d.date) + '"></div>' +
      '<div><label class="f">' + T('結束日期') + ' <span class="muted">' + T('選填') + '</span></label><input type="date" data-f="endDate" value="' + esc(d.endDate) + '"></div></div>' +
      '<label class="check-inline"><input type="checkbox" data-f="allDay"' + (d.allDay ? ' checked' : '') + '> ' + T('全天活動') + '</label>' +
      (d.allDay ? '' : '<div class="two"><div><label class="f">' + T('開始時間') + '</label><input type="time" data-f="startTime" value="' + esc(d.startTime) + '"></div>' +
        '<div><label class="f">' + T('結束時間') + ' <span class="muted">' + T('選填') + '</span></label><input type="time" data-f="endTime" value="' + esc(d.endTime) + '"></div></div>') +
      '<label class="f">' + T('地點') + '</label><input data-f="location" maxlength="120" placeholder="' + T('例：會所三樓（留空自動不附地圖）') + '" value="' + esc(d.location) + '">' +
      '<label class="f">' + T('Google 地圖連結') + ' <span class="muted">' + T('留空將依地點自動產生') + '</span></label><input data-f="mapUrl" inputmode="url" placeholder="https://www.google.com/maps/..." value="' + esc(d.mapUrl) + '">' +
      '<label class="f">' + T('線上聚會連結') + ' <span class="muted">' + T('自動判斷 Zoom / Meet / Teams / LINE') + '</span></label><input data-f="onlineUrl" inputmode="url" placeholder="https://meet.google.com/..." value="' + esc(d.onlineUrl) + '">' +
      '<div class="two"><div><label class="f">' + T('對象') + '</label><input data-f="audience" maxlength="80" placeholder="' + T('例：大專弟兄姊妹') + '" value="' + esc(d.audience) + '"></div>' +
      '<div><label class="f">' + T('主辦人') + '</label><input data-f="organizer" maxlength="60" placeholder="' + T('例：陳弟兄') + '" value="' + esc(d.organizer) + '"></div></div>' +
      '<label class="f">' + T('群組／標籤') + ' <span class="muted">' + T('選填') + '</span></label><input data-f="tag" maxlength="40" placeholder="' + T('例：大專區') + '" value="' + esc(d.tag) + '">' +
      '<label class="f">' + T('備註') + '</label><textarea data-f="note" rows="2" placeholder="' + T('例：請自備環保餐具') + '">' + esc(d.note) + '</textarea>' +
      '<label class="f">' + T('主題色') + '</label><div class="chips">' + CAL_THEME_KEYS.map(function (k) {
        return '<button type="button" class="swatch ' + ((d.theme || C_THEME) === k ? 'on' : '') + '" data-dth="' + idx + '" data-t="' + k + '" title="' + CAL_THEMES[k][LANG] + '" aria-label="' + CAL_THEMES[k][LANG] + '" style="background:' + CAL_THEMES[k].c + '"></button>';
      }).join('') + '</div></div>';
  }).join('') + '</div>';

  html += '<div class="sticky-go"><button class="big" id="saveAll" style="margin-top:0">' +
    (C_DRAFTS.length > 1 ? T('批次建立已勾選的 {n} 個活動', { n: checkedCount }) : T('建立活動並分享圖卡')) + '</button></div>';

  view(html);
  bindTop('');

  function collectDrafts() {
    if ($('qText')) C_TEXT = $('qText').value;
    $$('.draft-card').forEach(function (card) {
      var i = +card.dataset.di, d = C_DRAFTS[i];
      if (!d) return;
      card.querySelectorAll('[data-f]').forEach(function (el) {
        var f = el.dataset.f;
        if (f === 'allDay') d.allDay = el.checked;
        else d[f] = el.value;
      });
      if (!d.mapUrl && d.location) d.mapUrl = buildGoogleMapsUrl(d.location);
      if (d.onlineUrl) d.onlineType = detectOnlineMeeting(d.onlineUrl).type || 'other';
      else d.onlineType = '';
    });
  }

  $$('[data-chk]').forEach(function (c) { c.onchange = function () { collectDrafts(); C_DRAFTS[+c.dataset.chk].checked = c.checked; renderCreate(); }; });
  $$('[data-f="allDay"]').forEach(function (c) { c.onchange = function () { collectDrafts(); renderCreate(); }; });
  $$('[data-rmd]').forEach(function (b) { b.onclick = function () { collectDrafts(); C_DRAFTS.splice(+b.dataset.rmd, 1); if (!C_DRAFTS.length) C_DRAFTS = [blankEventDraft()]; renderCreate(); }; });
  $$('[data-dth]').forEach(function (b) { b.onclick = function () { collectDrafts(); var i = +b.dataset.dth; C_DRAFTS[i].theme = b.dataset.t; C_THEME = b.dataset.t; renderCreate(); }; });
  $('addDraft').onclick = function () { collectDrafts(); C_DRAFTS.push(blankEventDraft()); renderCreate(); };

  if ($('qFile')) $('qFile').onchange = function () {
    var file = this.files && this.files[0]; if (!file) return;
    shrinkImage(file, 1280).then(function (url) { collectDrafts(); C_IMG = url; renderCreate(); }).catch(function () { toast(T('讀不到這張圖片')); });
  };
  if ($('qImgX')) $('qImgX').onclick = function () { collectDrafts(); C_IMG = ''; renderCreate(); };
  $('qGo').onclick = function () {
    collectDrafts();
    var text = C_TEXT.trim(), btn = this;
    if (!text && !C_IMG) { toast(T('請貼上活動文字、聊天紀錄、網址，或上傳海報圖片')); return; }
    btn.disabled = true; btn.textContent = T('辨識中…');
    api('aiParse', { text: text, image: C_IMG || '' }).then(function (j) {
      var evs = j.events || [];
      if (!evs.length) {
        C_NOTE = T('沒有辨識到明確活動，請直接填寫下方欄位') + (j.note ? '（' + j.note + '）' : '');
        renderCreate(); toast(T('沒有辨識到活動')); return;
      }
      C_DRAFTS = evs.map(function (e) { return Object.assign(blankEventDraft(), e, { checked: true, theme: C_THEME }); });
      C_NOTE = T('辨識到 {n} 個活動，請逐筆確認與修改', { n: C_DRAFTS.length }) + (j.note ? '（' + j.note + '）' : '');
      renderCreate();
      toast(T('辨識完成，請確認內容'));
    }).catch(function (e) { btn.disabled = false; btn.textContent = T('✨ 自動辨識'); toast(e.message); });
  };

  $('saveAll').onclick = function () {
    collectDrafts();
    var picked = C_DRAFTS.filter(function (d) { return d.checked !== false; });
    if (!picked.length) { toast(T('請至少勾選一個活動')); return; }
    for (var i = 0; i < picked.length; i++) {
      if (!picked[i].title.trim()) { toast(T('請填寫活動標題')); return; }
      if (!calD(picked[i].date)) { toast(T('請選擇正確的活動日期')); return; }
    }
    var btn = this; btn.disabled = true; btn.textContent = T('建立中…');
    var req = picked.length === 1 ? api('createEvent', { event: picked[0] }) : api('createEvents', { events: picked });
    req.then(function (j) {
      C_TEXT = ''; C_IMG = ''; C_NOTE = ''; C_DRAFTS = null;
      cacheDrop('home');
      if (picked.length === 1) {
        S = null; go('e=' + j.eventId + '&justCreated=1');
      } else {
        toast(T('已成功建立 {n} 個活動 🎉', { n: j.count || picked.length }));
        go('');
      }
    }).catch(function (e) { btn.disabled = false; btn.textContent = T('建立活動並分享圖卡'); toast(e.message); });
  };
  autoTour('create');
}

/* ================= 編輯活動（建立者／管理員） ================= */
var EF = null;
function renderEditEvent(ev) {
  setBrand(ev);
  if (!EF || EF._for !== ev.id) {
    EF = Object.assign({ _for: ev.id, _cover: undefined }, JSON.parse(JSON.stringify(ev)));
  }
  var f = EF;
  var html = topBar({ back: true, title: T('編輯活動'), sub: ev.title });
  html += '<div class="card">' +
    '<label class="f" style="margin-top:0">' + T('活動標題') + ' *</label><input id="eTitle" maxlength="80" value="' + esc(f.title) + '">' +
    '<div class="two"><div><label class="f">' + T('開始日期') + ' *</label><input id="eDate" type="date" value="' + esc(f.date) + '"></div>' +
    '<div><label class="f">' + T('結束日期') + '</label><input id="eEndDate" type="date" value="' + esc(f.endDate) + '"></div></div>' +
    '<label class="check-inline"><input id="eAllDay" type="checkbox"' + (f.allDay ? ' checked' : '') + '> ' + T('全天活動') + '</label>' +
    (f.allDay ? '' : '<div class="two"><div><label class="f">' + T('開始時間') + '</label><input id="eStart" type="time" value="' + esc(f.startTime) + '"></div>' +
      '<div><label class="f">' + T('結束時間') + '</label><input id="eEnd" type="time" value="' + esc(f.endTime) + '"></div></div>') +
    '<label class="f">' + T('地點') + '</label><input id="eLoc" maxlength="120" value="' + esc(f.location) + '">' +
    '<label class="f">' + T('Google 地圖連結') + '</label><input id="eMap" inputmode="url" value="' + esc(f.mapUrl) + '">' +
    '<label class="f">' + T('線上聚會連結') + '</label><input id="eOnline" inputmode="url" value="' + esc(f.onlineUrl) + '">' +
    '<div class="two"><div><label class="f">' + T('對象') + '</label><input id="eAud" maxlength="80" value="' + esc(f.audience) + '"></div>' +
    '<div><label class="f">' + T('主辦人') + '</label><input id="eOrg" maxlength="60" value="' + esc(f.organizer) + '"></div></div>' +
    '<label class="f">' + T('群組／標籤') + '</label><input id="eTag" maxlength="40" value="' + esc(f.tag) + '">' +
    '<label class="f">' + T('備註') + '</label><textarea id="eNote" rows="3">' + esc(f.note) + '</textarea>' +
    '<label class="f">' + T('主題色') + '</label><div class="chips" id="eTheme">' + CAL_THEME_KEYS.map(function (k) {
      return '<button type="button" class="swatch ' + (f.theme === k ? 'on' : '') + '" data-t="' + k + '" title="' + CAL_THEMES[k][LANG] + '" aria-label="' + CAL_THEMES[k][LANG] + '" style="background:' + CAL_THEMES[k].c + '"></button>';
    }).join('') + '</div>' +
    '<label class="f">' + T('活動封面圖') + ' <span class="muted">' + T('顯示於邀請圖卡與活動頁上方') + '</span></label>' +
    '<div class="cover-pick"><img id="coverImg" src="' + esc(f._cover !== undefined ? (f._cover || defaultCover(f.theme)) : coverUrl(ev)) + '" alt=""><div><label class="plain qpick" style="margin-top:0">' + T('🖼️ 上傳封面圖') + '<input id="coverFile" type="file" accept="image/*" hidden></label><button type="button" class="link" id="coverReset">' + T('用預設圖') + '</button></div></div>' +
    '</div>';
  html += '<div class="sticky-go"><button class="big" id="eSave" style="margin-top:0">' + T('儲存修改') + '</button></div>' +
    '<button class="plain" id="eToggle">' + (ev.open ? T('關閉回覆（不再接受新回覆）') : T('重新開放回覆')) + '</button>' +
    '<button class="link danger" id="eDel">' + T('刪除這個活動') + '</button>';

  view(html);
  bindTop('e=' + ev.id);

  function collectEdit() {
    f.title = $('eTitle').value; f.date = $('eDate').value; f.endDate = $('eEndDate').value;
    f.allDay = $('eAllDay').checked;
    if (!f.allDay) { f.startTime = $('eStart').value; f.endTime = $('eEnd').value; }
    f.location = $('eLoc').value; f.mapUrl = $('eMap').value.trim(); f.onlineUrl = $('eOnline').value.trim();
    f.audience = $('eAud').value; f.organizer = $('eOrg').value; f.tag = $('eTag').value; f.note = $('eNote').value;
  }
  $('eAllDay').onchange = function () { collectEdit(); renderEditEvent(ev); };
  $$('#eTheme [data-t]').forEach(function (b) {
    b.onclick = function () {
      f.theme = b.dataset.t;
      $$('#eTheme .swatch').forEach(function (x) { x.classList.toggle('on', x === b); });
      setBrand({ theme: f.theme });
      var ci = $('coverImg');
      if (ci && (f._cover === '' || (f._cover === undefined && !ev.coverV))) ci.src = defaultCover(f.theme);
    };
  });
  $('coverFile').onchange = function () {
    var file = this.files && this.files[0]; if (!file) return;
    shrinkImage(file, 1040).then(function (url) { f._cover = url; $('coverImg').src = url; }).catch(function () { toast(T('讀不到這張圖片')); });
  };
  $('coverReset').onclick = function () { f._cover = ''; $('coverImg').src = defaultCover(f.theme); };
  $('eSave').onclick = function () {
    collectEdit();
    if (!f.title.trim()) { toast(T('請填寫活動標題')); return; }
    var btn = this; btn.disabled = true; btn.textContent = T('儲存中…');
    api('updateEvent', { eventId: ev.id, event: f }).then(function (j) {
      if (f._cover === undefined) return j;
      return api('setCover', { eventId: ev.id, image: f._cover }).catch(function (e) { toast(e.message); return j; });
    }).then(function (j) {
      EF = null; S = j; cachePut('ev.' + ev.id, j); cacheDrop('home');
      go('e=' + ev.id); toast(T('已儲存'));
    }).catch(function (e) { btn.disabled = false; btn.textContent = T('儲存修改'); toast(e.message); });
  };
  $('eToggle').onclick = function () {
    api('setOpen', { eventId: ev.id, open: !ev.open }).then(function (j) {
      S = j; EF = null; cachePut('ev.' + ev.id, j); cacheDrop('home');
      renderEditEvent(S.event); toast(S.event.open ? T('已開放回覆') : T('已關閉回覆'));
    }).catch(function (e) { toast(e.message); });
  };
  $('eDel').onclick = function () {
    confirmBox(T('刪除「{n}」？', { n: ev.title }), T('所有回覆名單也會一起刪除，不能復原。'), T('刪除')).then(function (ok) {
      if (!ok) return;
      api('deleteEvent', { eventId: ev.id }).then(function () {
        cacheDrop('ev.' + ev.id); cacheDrop('home'); S = null; EF = null;
        go(''); toast(T('已刪除'));
      }).catch(function (e) { toast(e.message); });
    });
  };
}

function shrinkImage(file, max) {
  return new Promise(function (res, rej) {
    var img = new Image(), url = URL.createObjectURL(file);
    img.onload = function () {
      var k = Math.min(1, max / Math.max(img.width, img.height)), cv = document.createElement('canvas');
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      var g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url); res(cv.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('bad image')); };
    img.src = url;
  });
}

/* ================= LINE 分享與備案（Web Share / 複製 / QR） ================= */
function flexOpts() { return { liffId: LIFF_ID, origin: location.origin, lang: LANG }; }
function inChat() {
  if (DEMO || !window.liff || !liff.isInClient || !liff.isInClient()) return false;
  var ctx = liff.getContext ? liff.getContext() : null;
  return !!(ctx && /^(group|room|utou|square_chat)$/.test(ctx.type));
}
function eventShareSummary(ev, rsvps) {
  var sm = summarizeRsvps(rsvps);
  var lines = ['📅 ' + ev.title, calWhenLabel(ev)];
  if (ev.location) lines.push('📍 ' + ev.location);
  if (ev.onlineUrl) lines.push((onlineLabelOf(ev.onlineType) || T('線上聚會')) + '：' + ev.onlineUrl);
  if (ev.audience) lines.push(T('對象：') + ev.audience);
  if (sm.yesHeads > 0) lines.push(T('✅ 目前 {n} 人參加', { n: sm.yesHeads }));
  lines.push(liffUrl('e=' + ev.id));
  return lines.join('\n');
}
function shareEventText(ev, rsvps) {
  var txt = eventShareSummary(ev, rsvps), url = liffUrl('e=' + ev.id);
  if (navigator.share) {
    navigator.share({ title: ev.title, text: txt, url: url }).catch(function () { });
  } else {
    copyText(txt);
  }
}
function shareFlex(msg) {
  if (DEMO) { console.log(JSON.stringify(msg)); toast(T('（預覽模式）LINE 圖卡已產生')); return Promise.resolve(); }
  if (inChat()) {
    return loadLiff().then(function () { return liff.sendMessages([msg]); }).then(function () { toast(T('已經發到聊天室了 🙌')); })
      .catch(function () { toast(T('發送失敗，改用選擇群組')); return pickFlex(msg); });
  }
  return pickFlex(msg);
}
function pickFlex(msg) {
  return loadLiff().then(function () {
    if (!liff.isLoggedIn() || !liff.isApiAvailable('shareTargetPicker')) {
      if (S && S.event) shareEventText(S.event, S.rsvps);
      else toast(T('非 LINE 環境，已改用文字分享'));
      return;
    }
    return liff.shareTargetPicker([msg], { isMultiple: true }).then(function (res) {
      if (res) toast(T('分享出去了 🙌'));
    });
  }).catch(function () {
    if (S && S.event) shareEventText(S.event, S.rsvps);
  });
}

/* ================= 我的個人資料 ================= */
function renderMyData() {
  setBrand(null);
  view(topBar({ back: true, title: T('我的個人資料') }) + loading());
  bindTop('');
  api('myData').then(function (j) {
    var html = topBar({ back: true, title: T('我的個人資料') }) + '<div class="card">' +
      '<p>' + T('LINE 名稱：') + esc(j.lineName) + '<br>' +
      T('平台顯示名稱：') + esc(j.name || T('（未設定）')) + '<br>' +
      T('預設 Google 日曆：') + esc((j.prefs && j.prefs.calendarName) || T('（未設定）')) + '<br>' +
      T('已同步 Google 日曆活動：{n} 筆', { n: j.gcalCount || 0 }) + '</p>' +
      '<h2>' + T('我回覆的活動（{n}）', { n: (j.rsvps || []).length }) + '</h2>' +
      ((j.rsvps || []).length ? j.rsvps.map(function (x) {
        return '<div class="row"><span>' + esc(x.title || x.id) + ' <span class="muted small">' + esc(x.date || '') + '</span></span>' + statusChip(x.status) + '</div>';
      }).join('') : '<p class="muted">' + T('沒有') + '</p>') +
      '<h2 style="margin-top:14px">' + T('我建立的活動（{n}）', { n: (j.created || []).length }) + '</h2>' +
      ((j.created || []).length ? j.created.map(function (x) {
        return '<div class="row"><span>' + esc(x.title) + '</span><span class="muted small">' + esc(x.date || '') + '</span></div>';
      }).join('') : '<p class="muted">' + T('沒有') + '</p>') +
      '<p class="muted small" style="margin-top:14px">' + T('刪除後，你的回覆紀錄、日曆設定、同步紀錄、個人資料與登入通行證都會刪除；你建立的活動請到活動編輯頁或後台刪除。') + '</p>' +
      '<button class="plain danger" id="delAll">' + T('刪除我的資料') + '</button></div>';
    view(html);
    bindTop('');
    $('delAll').onclick = function () {
      confirmBox(T('刪除我的資料？'), T('回覆紀錄、日曆設定與登入通行證都會刪除，不能復原。'), T('刪除')).then(function (ok) {
        if (!ok) return;
        api('deleteMyData').then(function () {
          setSession(null);
          try { Object.keys(localStorage).filter(function (x) { return x.indexOf('lc.c.') === 0; }).forEach(function (x) { localStorage.removeItem(x); }); } catch (e) { }
          toast(T('已刪除')); go('');
        }).catch(function (e) { toast(e.message); });
      });
    };
  }).catch(fail);
}

/* ================= 啟動（支援 ?ho= 一次性交接換回登入狀態） ================= */
function boot() {
  document.title = appName();
  if (DEMO) { demoInit(); route(); return; }
  setTimeout(checkUpdate, 4000);
  var ho = PARAMS.get('ho');
  if (ho) {
    view('<div class="card center" style="padding:36px 16px">' + loading() + '<p class="muted">' + T('正在恢復登入狀態…') + '</p></div>');
    post({ action: 'handoff', id: ho }).then(function (j) {
      if (j && j.ok && j.session && j.session.token) {
        setSession({ token: j.session.token, expires: j.session.expires, uid: j.session.userId });
        PARAMS.delete('ho');
        try { history.replaceState(null, '', PARAMS.toString() ? '?' + PARAMS.toString() : location.pathname); } catch (e) { }
        toast(T('已成功從 LINE 接續登入'));
        route();
      } else {
        throw new Error(T('交接碼已失效或已使用過，請回到 LINE 重新操作'));
      }
    }).catch(fail);
    return;
  }
  if (PARAMS.has('install') || PARAMS.get('page') === 'guide') { route(); return; }
  if (getSession()) { route(); loadLiff().catch(function () { }); return; }
  loadLiff().then(function () {
    if (!liff.isLoggedIn()) { liff.login({ redirectUri: location.href }); return; }
    PARAMS = readParams();
    route();
  }).catch(fail);
}
if ('serviceWorker' in navigator && !DEMO) navigator.serviceWorker.register('sw.js').catch(function () { });

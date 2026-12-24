/* ============================================================
   進階功能：Google 日曆 GSI 連動（含 LINE 內建瀏覽器交接）、後台管理、
             安裝到手機主畫面、QR Code、使用教學頁、聚焦式導覽、新版提醒
   ============================================================ */

/* ================= Google 日曆連動（GSI Token Client，前端短期 token 不存伺服器） ================= */
var GCAL_SCOPES = 'https://www.googleapis.com/auth/calendar.calendarlist.readonly https://www.googleapis.com/auth/calendar.events';
var GOOGLE_TOKEN = null; // { accessToken, expiresAt } 僅存記憶體，離開頁面即消失
var GSI_READY = null;

function isLineBrowser() {
  if (DEMO) return false;
  if (window.liff && liff.isInClient && liff.isInClient()) return true;
  return /\bLine\//i.test(navigator.userAgent || '');
}

function loadGsi() {
  if (window.google && window.google.accounts && window.google.accounts.oauth2) return Promise.resolve();
  return GSI_READY || (GSI_READY = new Promise(function (res, rej) {
    var s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = function () { res(); };
    s.onerror = function () { GSI_READY = null; rej(new Error(T('Google 登入元件載入失敗，請檢查網路'))); };
    document.head.appendChild(s);
  }));
}

function requestGoogleToken(promptMode) {
  if (DEMO) return Promise.resolve('demo-google-token');
  if (!GOOGLE_CLIENT_ID) return Promise.reject(new Error(T('尚未設定 Google Client ID')));
  if (GOOGLE_TOKEN && GOOGLE_TOKEN.expiresAt > Date.now() + 60000) return Promise.resolve(GOOGLE_TOKEN.accessToken);
  return loadGsi().then(function () {
    return new Promise(function (res, rej) {
      var client = google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: GCAL_SCOPES,
        callback: function (resp) {
          if (resp.error) return rej(new Error(resp.error_description || resp.error));
          GOOGLE_TOKEN = { accessToken: resp.access_token, expiresAt: Date.now() + (Number(resp.expires_in) || 3500) * 1000 };
          res(resp.access_token);
        },
        error_callback: function (err) { rej(new Error((err && err.message) || T('已取消 Google 授權'))); }
      });
      client.requestAccessToken({ prompt: promptMode || '' });
    });
  });
}

function fetchWritableCalendars(token) {
  if (DEMO) {
    return Promise.resolve([
      { id: 'primary', summary: T('我的主要日曆'), primary: true, accessRole: 'owner', backgroundColor: '#2B5C8A' },
      { id: 'group-demo@group.calendar.google.com', summary: T('共同活動日曆'), primary: false, accessRole: 'writer', backgroundColor: '#3A6B5C' },
      { id: 'family-demo@group.calendar.google.com', summary: T('家庭行事曆'), primary: false, accessRole: 'owner', backgroundColor: '#9A6B22' },
    ]);
  }
  return fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=writer', {
    headers: { Authorization: 'Bearer ' + token }
  }).then(function (r) {
    if (!r.ok) throw new Error(T('讀取 Google 日曆清單失敗（{s}）', { s: r.status }));
    return r.json();
  }).then(function (j) {
    return (j.items || []).filter(function (c) { return c.accessRole === 'owner' || c.accessRole === 'writer'; });
  });
}

/** LINE 內建瀏覽器不允許 Google OAuth：用一次性交接碼跳到外部瀏覽器 */
function openLineExternalGcalHandoff(eventId) {
  toast(T('產生外部瀏覽器交接連結中…'));
  api('createHandoff').then(function (j) {
    var qs = 'gcal=1&ho=' + encodeURIComponent(j.ho) + (eventId ? '&e=' + encodeURIComponent(eventId) : '');
    var url = location.origin + location.pathname + '?' + qs;
    var m = modal('<h2>🌐 ' + T('請用外部瀏覽器完成 Google 授權') + '</h2>' +
      '<p class="muted">' + T('Google 安全政策會阻擋 LINE 內建瀏覽器登入。點下方按鈕用 Safari / Chrome 開啟，系統會自動帶入你的登入狀態（一次性交接碼 15 分鐘內有效）。') + '</p>' +
      '<button class="big" id="hoOpen">' + T('用外部瀏覽器開啟') + '</button>' +
      '<button class="plain" id="hoCopy">' + T('複製連結自行貼到瀏覽器') + '</button>' +
      '<button class="link" data-close>' + T('取消') + '</button>');
    m.querySelector('#hoOpen').onclick = function () {
      m.remove();
      if (window.liff && liff.isInClient && liff.isInClient()) liff.openWindow({ url: url, external: true });
      else window.open(url, '_blank');
    };
    m.querySelector('#hoCopy').onclick = function () { copyText(url); };
  }).catch(function (e) { toast(e.message); });
}

function openCalendarPickerFlow(eventId, onPicked) {
  if (!GOOGLE_CLIENT_ID && !DEMO) { toast(T('尚未設定 Google Client ID，可使用免授權連結或 .ics 檔')); return; }
  if (isLineBrowser()) { openLineExternalGcalHandoff(eventId); return; }
  toast(T('正在連接 Google 日曆…'));
  requestGoogleToken('select_account').then(fetchWritableCalendars).then(function (list) {
    if (!list.length) { toast(T('找不到可寫入的 Google 日曆')); return; }
    var html = '<h2>📅 ' + T('選擇要寫入的 Google 日曆') + '</h2><p class="muted small">' + T('只列出你有編輯權限（owner / writer）的日曆；選擇後會記住為預設，之後一鍵同步。') + '</p>';
    html += list.map(function (c, i) {
      return '<button class="plain" style="text-align:left;display:flex;align-items:center;gap:10px" data-ci="' + i + '">' +
        '<span style="width:14px;height:14px;border-radius:50%;flex:none;background:' + esc(c.backgroundColor || '#2B5C8A') + '"></span>' +
        '<span style="flex:1"><b>' + esc(c.summary) + '</b>' + (c.primary ? ' <span class="chip">' + T('主要') + '</span>' : '') + '</span></button>';
    }).join('') + '<button class="link" data-close>' + T('取消') + '</button>';
    var m = modal(html);
    m.querySelectorAll('[data-ci]').forEach(function (b) {
      b.onclick = function () {
        var cal = list[+b.dataset.ci];
        m.remove();
        api('savePrefs', { calendarId: cal.id, calendarName: cal.summary }).then(function (res) {
          cacheDrop('home');
          if (S) { S.prefs = res.prefs; cachePut('ev.' + S.event.id, S); }
          toast(T('已設定預設日曆：{n}', { n: cal.summary }));
          if (onPicked) onPicked(res.prefs);
          else if (S && PARAMS.get('e')) renderEvent(true);
          else if (PARAMS.get('page') === 'gcal') renderGcalSettings();
        }).catch(function (e) { toast(e.message); });
      };
    });
  }).catch(function (e) { toast(e.message); });
}

function writeGoogleEvent(token, calendarId, existingGoogleId, body) {
  if (DEMO) return Promise.resolve({ id: existingGoogleId || ('gcal_demo_' + Date.now()), updated: true });
  var base = 'https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(calendarId) + '/events';
  var sendPost = function () {
    return fetch(base, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) { if (!r.ok) throw new Error(T('寫入 Google 日曆失敗（{s}）', { s: r.status })); return r.json(); });
  };
  if (!existingGoogleId) return sendPost();
  return fetch(base + '/' + encodeURIComponent(existingGoogleId), {
    method: 'PATCH',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }).then(function (r) {
    if (r.status === 404 || r.status === 410) return sendPost();
    if (!r.ok) throw new Error(T('更新 Google 日曆失敗（{s}）', { s: r.status }));
    return r.json();
  });
}

function handleGoogleSync() {
  if (!S || !S.event) return;
  var ev = S.event;
  if (!GOOGLE_CLIENT_ID && !DEMO) { toast(T('尚未設定 Google Client ID，請使用下方免授權連結或 .ics 檔')); return; }
  if (isLineBrowser()) { openLineExternalGcalHandoff(ev.id); return; }
  var doSync = function (prefs) {
    toast(T('同步到「{n}」中…', { n: prefs.calendarName || prefs.calendarId }));
    requestGoogleToken('').then(function (token) {
      var existing = (S.gcalLinks || []).filter(function (x) { return x.calendarId === prefs.calendarId; })[0];
      var body = buildGoogleCalendarEventBody(ev, liffUrl('e=' + ev.id));
      return writeGoogleEvent(token, prefs.calendarId, existing ? existing.googleEventId : '', body).then(function (gEv) {
        return api('saveGcalLink', { eventId: ev.id, calendarId: prefs.calendarId, googleEventId: gEv.id }).then(function (r) {
          S.gcalLinks = r.gcalLinks;
          cachePut('ev.' + ev.id, S); cacheDrop('home');
          renderEvent(true);
          toast(existing ? T('✅ 已更新 Google 日曆中的活動') : T('✅ 已加入「{n}」', { n: prefs.calendarName || prefs.calendarId }));
        });
      });
    }).catch(function (e) { toast(e.message); });
  };
  if (S.prefs && S.prefs.calendarId) doSync(S.prefs);
  else openCalendarPickerFlow(ev.id, doSync);
}

function renderGcalSettings() {
  setBrand(null);
  view(topBar({ back: true, title: T('Google 日曆設定') }) + loading());
  bindTop('');
  api('getPrefs').then(function (j) {
    var pr = j.prefs || {}, configured = !!GOOGLE_CLIENT_ID || DEMO;
    var html = topBar({ back: true, title: T('Google 日曆設定') }) + '<div class="card gcal-card">' +
      '<h2>📅 ' + T('連動你的 Google 日曆') + '</h2>' +
      '<p class="muted">' + T('授權後可列出你有寫入權限的日曆並記住預設，之後在任何活動頁一鍵加入或更新，不會重複建立。伺服器不保存任何 Google 權杖。') + '</p>' +
      '<div class="gcal-status"><span>' + T('目前預設日曆：') + '<b>' + esc(pr.calendarName || T('尚未選擇')) + '</b></span></div>' +
      (configured
        ? '<button class="big" id="pickGcal">' + (pr.calendarId ? T('更換預設 Google 日曆') : T('連接並選擇 Google 日曆')) + '</button>' +
          (pr.calendarId ? '<button class="plain" id="clearGcal">' + T('清除預設日曆設定') + '</button>' : '')
        : '<div class="warn-banner">' + T('尚未設定 Google Client ID（GOOGLE_CLIENT_ID）。請管理員於前端填入公開 Web Client ID；設定前仍可使用免授權 Google 日曆連結與 .ics 下載。') + '</div>') +
      '</div>';
    view(html);
    bindTop('');
    if ($('pickGcal')) $('pickGcal').onclick = function () { openCalendarPickerFlow(''); };
    if ($('clearGcal')) $('clearGcal').onclick = function () {
      api('savePrefs', { calendarId: '', calendarName: '' }).then(function () {
        cacheDrop('home'); toast(T('已清除預設日曆')); renderGcalSettings();
      }).catch(function (e) { toast(e.message); });
    };
  }).catch(fail);
}

/* ================= 後台管理 ================= */
var ADM = { tab: 'events', q: '', filter: 'all', sel: {}, data: null, users: null, uq: '' };
function renderAdmin() {
  setBrand(null);
  view(topBar({ back: true, title: T('後台管理') }) + loading());
  bindTop('');
  api('adminEvents').then(function (j) { ADM.data = j; ADM.sel = {}; adminView(); }).catch(fail);
}
function normQ(s) { return String(s || '').toLowerCase().replace(/\s+/g, ''); }
function adminView(keepScroll) {
  var j = ADM.data;
  var html = topBar({ back: true, title: T('後台管理'), sub: j.admin ? T('平台管理員：可管理所有活動與使用者') : T('管理你建立的活動') });
  if (j.stats) {
    var st = j.stats;
    html += '<div class="adm-stats">' + [[st.events, T('活動')], [st.upcoming, T('即將到來')], [st.users, T('使用者')], [st.rsvps, T('回覆筆數')], [st.gcalSyncs, T('日曆同步')]]
      .map(function (x) { return '<div><b>' + x[0] + '</b><span>' + x[1] + '</span></div>'; }).join('') + '</div>';
  }
  if (j.admin) {
    html += '<div class="tabs" role="tablist"><button data-at="events" class="' + (ADM.tab === 'events' ? 'on' : '') + '">' + T('活動') + '</button>' +
      '<button data-at="users" class="' + (ADM.tab === 'users' ? 'on' : '') + '">' + T('使用者與管理員') + '</button></div>';
  }
  html += ADM.tab === 'users' && j.admin ? adminUsersHtml() : adminEventsHtml();
  view(html, keepScroll);
  bindTop('');
  $$('[data-at]').forEach(function (b) {
    b.onclick = function () {
      ADM.tab = b.dataset.at;
      if (ADM.tab === 'users' && !ADM.users) { api('adminUsers').then(function (u) { ADM.users = u; adminView(); }).catch(function (e) { toast(e.message); }); }
      adminView();
    };
  });
  if (ADM.tab === 'users' && j.admin) bindAdminUsers(); else bindAdminEvents();
}
function admStatusMap() { return { upcoming: T('即將到來'), past: T('已結束'), closed: T('已關閉回覆') }; }
function adminFiltered() {
  var q = normQ(ADM.q);
  return ADM.data.events.filter(function (e) {
    if (ADM.filter !== 'all' && e.status !== ADM.filter) return false;
    return !q || normQ([e.title, e.tag, e.location, e.creator].join(' ')).indexOf(q) >= 0;
  });
}
function adminEventsHtml() {
  var list = adminFiltered(), st = admStatusMap(), selN = Object.keys(ADM.sel).length;
  var html = '<div class="card"><div class="adm-tools"><input id="admQ" type="search" placeholder="' + T('搜尋活動名稱、地點、建立者') + '" value="' + esc(ADM.q) + '">' +
    '<div class="chips" id="admF">' + [['all', T('全部')], ['upcoming', st.upcoming], ['past', st.past], ['closed', st.closed]].map(function (f) {
      var n = f[0] === 'all' ? ADM.data.events.length : ADM.data.events.filter(function (e) { return e.status === f[0]; }).length;
      return '<button type="button" data-f="' + f[0] + '" class="' + (ADM.filter === f[0] ? 'on' : '') + '">' + f[1] + ' ' + n + '</button>';
    }).join('') + '</div></div>';
  if (!list.length) html += '<p class="muted center">' + T('沒有符合的活動') + '</p>';
  else html += '<label class="adm-all"><input type="checkbox" id="admAll"' + (list.every(function (e) { return ADM.sel[e.id]; }) ? ' checked' : '') + '> ' + T('全選（{n}）', { n: list.length }) + '</label>';
  html += list.map(function (e) {
    var th = calThemeOf(e);
    return '<div class="adm-row" style="--pc:' + th.c + '"><input type="checkbox" data-sel="' + esc(e.id) + '"' + (ADM.sel[e.id] ? ' checked' : '') + ' aria-label="' + esc(e.title) + '">' +
      '<div class="adm-main"><button class="adm-title" data-go="' + esc(e.id) + '">' + esc(e.title) + '</button>' +
      '<div class="muted small">' + esc([calWhenLabel(e), e.location, e.creator].filter(Boolean).join(' · ')) + '</div>' +
      '<div class="adm-meta"><span class="chip ' + (e.status === 'upcoming' ? 'ok' : 'gray') + '">' + st[e.status] + '</span><span>' + T('參加 {n} 人', { n: e.yesHeads }) + '</span><span>' + T('回覆 {n} 筆', { n: e.rsvps }) + '</span><span>' + T('同步 {n}', { n: e.gcalSyncs }) + '</span></div>' +
      '<div class="adm-acts"><button class="mini" data-go="' + esc(e.id) + '">' + T('開啟') + '</button><button class="mini" data-edit="' + esc(e.id) + '">' + T('編輯') + '</button>' +
      '<button class="mini" data-one="' + (e.open ? 'close' : 'open') + '" data-id="' + esc(e.id) + '">' + (e.open ? T('關閉回覆') : T('開放回覆')) + '</button>' +
      '<button class="mini danger" data-one="delete" data-id="' + esc(e.id) + '" data-n="' + esc(e.title) + '">' + T('刪除') + '</button></div></div></div>';
  }).join('');
  html += '<button class="plain" id="admCopy">' + T('📋 複製活動清單（可貼到試算表）') + '</button></div>';
  if (selN) html += '<div class="adm-bar"><b>' + T('已選 {n} 個', { n: selN }) + '</b><button data-b="open">' + T('開放回覆') + '</button><button data-b="close">' + T('關閉回覆') + '</button><button data-b="delete" class="danger">' + T('刪除') + '</button><button data-b="clear">' + T('取消選取') + '</button></div>';
  return html;
}
function bindAdminEvents() {
  var q = $('admQ');
  if (q) q.oninput = function () { ADM.q = q.value; var pos = q.selectionStart; adminView(true); var q2 = $('admQ'); q2.focus(); try { q2.setSelectionRange(pos, pos); } catch (e) { } };
  $$('#admF [data-f]').forEach(function (b) { b.onclick = function () { ADM.filter = b.dataset.f; adminView(true); }; });
  if ($('admAll')) $('admAll').onchange = function () { var on = this.checked; adminFiltered().forEach(function (e) { if (on) ADM.sel[e.id] = 1; else delete ADM.sel[e.id]; }); adminView(true); };
  $$('[data-sel]').forEach(function (c) { c.onchange = function () { if (c.checked) ADM.sel[c.dataset.sel] = 1; else delete ADM.sel[c.dataset.sel]; adminView(true); }; });
  $$('[data-go]').forEach(function (b) { b.onclick = function () { S = null; go('e=' + b.dataset.go); }; });
  $$('[data-edit]').forEach(function (b) { b.onclick = function () { S = null; EF = null; go('e=' + b.dataset.edit + '&page=edit'); }; });
  $$('[data-one]').forEach(function (b) { b.onclick = function () { adminDo([b.dataset.id], b.dataset.one, b.dataset.n); }; });
  $$('[data-b]').forEach(function (b) { b.onclick = function () { if (b.dataset.b === 'clear') { ADM.sel = {}; adminView(true); } else adminDo(Object.keys(ADM.sel), b.dataset.b); }; });
  if ($('admCopy')) $('admCopy').onclick = function () {
    var st = admStatusMap(), rows = [[T('活動標題'), T('日期時間'), T('地點'), T('建立者'), T('狀態'), T('參加人數'), T('網址')].join('\t')];
    adminFiltered().forEach(function (e) { rows.push([e.title, calWhenLabel(e), e.location, e.creator, st[e.status], e.yesHeads, liffUrl('e=' + e.id)].join('\t')); });
    copyText(rows.join('\n'));
  };
}
function adminDo(ids, op, name) {
  if (!ids.length) return;
  var title = op === 'delete' ? (ids.length === 1 && name ? T('刪除「{n}」？', { n: name }) : T('刪除選取的 {n} 個活動？', { n: ids.length }))
    : op === 'close' ? T('關閉 {n} 個活動的回覆？', { n: ids.length }) : T('開放 {n} 個活動的回覆？', { n: ids.length });
  confirmBox(title, op === 'delete' ? T('所有回覆名單也會一起刪除，不能復原。') : '', op === 'delete' ? T('刪除') : T('確定')).then(function (ok) {
    if (!ok) return;
    api('adminBatch', { ids: ids, op: op }).then(function (r) {
      toast(T('完成 {n} 個', { n: r.done })); cacheDrop('home');
      ids.forEach(function (id) { cacheDrop('ev.' + id); });
      return api('adminEvents');
    }).then(function (j) { ADM.data = j; ADM.sel = {}; adminView(true); }).catch(function (e) { toast(e.message); });
  });
}
function adminUsersHtml() {
  if (!ADM.users) return loading();
  var q = normQ(ADM.uq), list = ADM.users.users.filter(function (u) { return !q || normQ(u.name + ' ' + u.lineName).indexOf(q) >= 0; });
  return '<div class="card"><input id="admUQ" type="search" placeholder="' + T('搜尋名字') + '" value="' + esc(ADM.uq) + '">' +
    '<p class="muted small">' + T('共 {n} 位使用者；管理員可以看到、編輯、刪除所有活動。', { n: ADM.users.users.length }) + '</p>' +
    list.map(function (u) {
      return '<div class="row"><div><b>' + esc(u.name || u.lineName || '—') + '</b>' + (u.admin ? ' <span class="chip">' + T('管理員') + '</span>' : '') +
        '<div class="muted small">' + esc([u.name && u.lineName && u.name !== u.lineName ? 'LINE：' + u.lineName : '', T('建立 {n}', { n: u.created }), T('回覆 {n}', { n: u.rsvps }), T('同步 {n}', { n: u.gcal })].filter(Boolean).join(' · ')) + '</div></div>' +
        (u.fixedAdmin ? '<span class="muted small">' + T('網站設定') + '</span>' : u.userId === ADM.users.me ? '' :
          '<button class="mini" data-adm="' + esc(u.userId) + '" data-on="' + (u.admin ? 0 : 1) + '" data-n="' + esc(u.name || u.lineName) + '">' + (u.admin ? T('取消管理員') : T('設為管理員')) + '</button>') + '</div>';
    }).join('') + '</div>';
}
function bindAdminUsers() {
  var q = $('admUQ');
  if (q) q.oninput = function () { ADM.uq = q.value; var pos = q.selectionStart; adminView(true); var q2 = $('admUQ'); q2.focus(); try { q2.setSelectionRange(pos, pos); } catch (e) { } };
  $$('[data-adm]').forEach(function (b) {
    b.onclick = function () {
      var on = b.dataset.on === '1';
      confirmBox(on ? T('把「{n}」設為平台管理員？', { n: b.dataset.n }) : T('取消「{n}」的管理員？', { n: b.dataset.n }), '', T('確定')).then(function (ok) {
        if (ok) api('setAdmin', { userId: b.dataset.adm, on: on }).then(function (u) { ADM.users = u; adminView(true); toast(T('已更新')); }).catch(function (e) { toast(e.message); });
      });
    };
  });
}

/* ================= 安裝到手機主畫面（PWA） ================= */
var installPrompt = null;
addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installPrompt = e; });
function isStandalone() { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; }
function isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
function installUrl(ev) { return location.origin + location.pathname + '?install=1' + (ev ? '&e=' + encodeURIComponent(ev.id) + '&n=' + encodeURIComponent(String(ev.title || '').slice(0, 40)) : ''); }
function startInstall(ev) {
  var url = installUrl(ev);
  if (DEMO) { go(url.split('?')[1]); return; }
  loadLiff().then(function () { if (liff.isInClient()) liff.openWindow({ url: url, external: true }); else location.href = url; }).catch(function () { location.href = url; });
}
function renderInstall() {
  var eid = PARAMS.get('e'), name = (PARAMS.get('n') || '').slice(0, 40);
  if (eid && isStandalone()) { location.replace(location.pathname + '?e=' + encodeURIComponent(eid) + '&pwa=1'); return; }
  setBrand(null);
  document.title = eid ? name || appName() : appName();
  var steps = isIOS() ? [T('用 Safari 打開這一頁'), T('按下方的「分享」按鈕'), T('選「加入主畫面」，再按「新增」')] : [T('按下面的「安裝」'), T('沒有出現「安裝」時：按右上角「⋮」→「加到主畫面」或「安裝應用程式」')];
  view(topBar({ back: true, title: T('安裝到主畫面') }) + '<section class="card center"><img src="icons/icon-192.png" alt="" width="84" height="84" style="border-radius:20px"><h1>' + esc(eid ? name || appName() : appName()) + '</h1>' +
    '<p class="muted">' + (eid ? T('把「{t}」加到手機主畫面，點圖示就直接開啟活動詳情。', { t: esc(name) }) : T('把平台加到手機主畫面，像 App 一樣快速開啟。')) + '</p>' +
    (isStandalone() ? '<div class="done-banner">' + T('已經安裝好了 👍') + '</div>' : (isIOS() ? '' : '<button class="big" id="doInstall">' + T('📲 安裝') + '</button>') + '<ol class="install-steps">' + steps.map(function (s) { return '<li>' + s + '</li>'; }).join('') + '</ol>') +
    '<button class="plain" id="goIn">' + (eid ? T('進入這個活動') : T('進入平台')) + '</button></section>');
  bindTop('');
  if ($('doInstall')) $('doInstall').onclick = function () {
    if (!installPrompt) { toast(T('請按右上角「⋮」→「加到主畫面」')); return; }
    installPrompt.prompt();
    installPrompt.userChoice.then(function (r) { installPrompt = null; toast(r && r.outcome === 'accepted' ? T('安裝好了，可以從主畫面打開') : T('已取消')); }).catch(function () { });
  };
  $('goIn').onclick = function () { go(eid ? 'e=' + encodeURIComponent(eid) : ''); };
}

/* ================= QR Code ================= */
var QR_LIB = null;
function loadQrLib() {
  if (window.qrcode) return Promise.resolve(window.qrcode);
  return QR_LIB || (QR_LIB = new Promise(function (res, rej) {
    var s = document.createElement('script'); s.src = 'lib/qrcode-generator.js';
    s.onload = function () { window.qrcode ? res(window.qrcode) : rej(new Error('QR')); };
    s.onerror = function () { QR_LIB = null; rej(new Error(T('QR 碼工具載入失敗'))); };
    document.head.appendChild(s);
  }));
}
function showQr(ev) {
  var url = liffUrl('e=' + ev.id);
  loadQrLib().then(function (qrcode) {
    var q = qrcode(0, 'M'); q.addData(url); q.make();
    var m = modal('<div class="qr-box center"><div class="muted small">' + esc(calWhenLabel(ev)) + '</div><h2>' + esc(ev.title) + '</h2>' +
      '<div class="qr">' + q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }) + '</div>' +
      '<p class="muted small">' + T('用手機相機或 LINE 掃描，開啟活動回覆並加入日曆') + '</p></div>' +
      '<button class="plain" id="qrCopy">' + T('複製活動連結') + '</button><button class="link" data-close>' + T('關閉') + '</button>');
    m.querySelector('#qrCopy').onclick = function () { copyText(url); };
  }).catch(function (e) { toast(e.message); });
}

/* ================= 使用教學頁 ================= */
function renderGuide() {
  setBrand(null);
  var items = [
    [T('1. 白話文或海報快速建立活動'), T('按首頁「建立活動」，直接輸入一句白話文（例：「下週六晚上7點半在會所三樓愛筵，邀大專弟兄姊妹」）、貼上群組聊天紀錄、活動網址，或上傳活動海報截圖。系統會先以中文日期規則解析，並用 AI 補全地點地圖、線上會議平台（Zoom / Google Meet / Teams / LINE）與對象；一次包含多個活動也能勾選批次建立。')],
    [T('2. 發送 LINE 圖卡邀約與回覆名單'), T('活動建立後點「發送活動邀請卡」，在聊天室裡會直接發到該群組，外部則可選擇好友或群組；非 LINE 環境也能分享文字、複製連結或出示 QR Code。大家點卡片即可回覆「參加／待定／不參加」、填同行人數與留言，並隨時分享最新名單卡或提醒卡。')],
    [T('3. 選擇連動 Google 日曆（含免授權備案）'), T('在活動頁或首頁「Google 日曆設定」中，選擇你有編輯權限的 Google 日曆並記住為預設，一鍵寫入並記錄活動編號；之後若活動修改，再次點擊會自動更新而不重複建立。若在 LINE 內建瀏覽器點選，系統會產生 15 分鐘一次性交接碼帶你用外部瀏覽器完成授權。不授權也可直接點「Google 日曆連結」或下載 `.ics` 檔（支援 Apple 日曆／Outlook）。')],
    [T('4. 隱私、個人資料與後台管理'), T('本平台僅在瀏覽器使用短期 Google access token，不在伺服器保存任何 Google 權杖。你可以在「我的個人資料」檢視並一鍵刪除自己的資料；建立者與平台管理員可在「後台管理」集中管理活動。')],
  ];
  var html = topBar({ back: true, title: T('使用教學') });
  html += items.map(function (it, i) {
    return '<div class="card"><div class="guide-step"><div class="guide-num">' + (i + 1) + '</div><div><h2 style="margin-bottom:4px">' + it[0].replace(/^\d+\.\s*/, '') + '</h2><p class="muted" style="margin:0">' + it[1] + '</p></div></div></div>';
  }).join('');
  html += '<button class="big" id="gTry">' + T('立即建立第一個活動') + '</button><button class="plain" id="gHome">' + T('回首頁') + '</button>';
  view(html);
  bindTop('');
  $('gTry').onclick = function () { C_DRAFTS = null; go('new=1'); };
  $('gHome').onclick = function () { go(''); };
}

/* ================= 新版提醒與聚焦式導覽 ================= */
function checkUpdate() {
  if (DEMO) return;
  fetch('version.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
    if (j && j.v && j.v.replace(/^v/, '') !== APP_VERSION) {
      notice(T('有新版本 v{v}', { v: j.v.replace(/^v/, '') }), T('更新'), function () { location.reload(); });
    }
  }).catch(function () { });
}
function notice(text, action, fn) {
  var old = document.querySelector('.notice'); if (old) old.remove();
  var n = document.createElement('div'); n.className = 'notice'; n.setAttribute('role', 'status');
  n.innerHTML = '<span>' + esc(text) + '</span><button class="mini" id="nGo">' + esc(action) + '</button><button class="nx" aria-label="' + T('關閉') + '">✕</button>';
  document.body.appendChild(n);
  n.querySelector('#nGo').onclick = function () { n.remove(); fn(); };
  n.querySelector('.nx').onclick = function () { n.remove(); };
  setTimeout(function () { if (n.parentNode) n.remove(); }, 15000);
}

var TOUR = null;
var TOUR_KEY = 'lc.tour.';
function tourDefs() {
  return [
    { where: 'home', sel: '#newEv', t: T('快速建立活動'), d: T('貼白話文、聊天紀錄、網址或上傳海報，自動解析日期、時間、地點與線上連結。') },
    { where: 'home', sel: '.tabs', t: T('活動分類'), d: T('快速切換即將到來、我建立的、我回覆的活動。') },
    { where: 'home', sel: '#gcalCfg', t: T('Google 日曆設定'), d: T('選擇要同步的 Google 日曆並記住為預設，支援更新不重複。') },
    { where: 'event', sel: '.gcal-card', t: T('一鍵加入日曆'), d: T('同步到你選擇的 Google 日曆，或用免授權連結與 .ics 檔加入 Apple / Outlook。') },
    { where: 'event', sel: '#rsvpCard', t: T('回覆參加與同行人數'), d: T('選擇參加、待定或不參加，可填同行人數與留言。') },
    { where: 'event', sel: '#shareInvite', t: T('發送 LINE 邀請卡'), d: T('直接發圖卡到 LINE 群組或朋友，也能用 QR Code 當面分享。') },
    { where: 'create', sel: '.quick', t: T('白話文／海報辨識'), d: T('支援一次貼上多個活動，辨識後逐筆確認勾選批次建立。') },
  ];
}
function tourSeen(w) { try { return +localStorage.getItem(TOUR_KEY + w) || 0; } catch (e) { return TOUR_VERSION; } }
function markTour(w) { try { localStorage.setItem(TOUR_KEY + w, String(TOUR_VERSION)); } catch (e) { } }
function autoTour(w) {
  if (PARAMS.has('notour') || TOUR || tourSeen(w) >= TOUR_VERSION) return;
  var steps = tourDefs().filter(function (s) { return s.where === w && document.querySelector(s.sel); });
  if (steps.length) setTimeout(function () { startTour(steps, w); }, 450);
}
function tourHere() {
  var w = PARAMS.has('new') ? 'create' : PARAMS.get('e') ? 'event' : 'home';
  var steps = tourDefs().filter(function (s) { return s.where === w && document.querySelector(s.sel); });
  if (steps.length) startTour(steps, w);
}
function startTour(steps, w) {
  if (TOUR || !steps.length) return;
  markTour(w);
  var el = document.createElement('div'); el.className = 'tour';
  el.innerHTML = '<div class="tour-catch"></div><div class="tour-hole" aria-hidden="true"></div><div class="tour-bubble" role="dialog" aria-modal="true" aria-labelledby="tourT">' +
    '<div class="tour-head"><h2 id="tourT"></h2><span class="tour-count"></span></div><p id="tourD"></p>' +
    '<div class="tour-btns"><button type="button" class="tour-skip">' + T('略過') + '</button><button type="button" class="tour-prev">' + T('上一步') + '</button><button type="button" class="tour-next"></button></div></div>';
  document.body.appendChild(el);
  TOUR = { el: el, steps: steps, i: -1 };
  el.querySelector('.tour-catch').addEventListener('click', function (e) { e.stopPropagation(); });
  el.querySelector('.tour-skip').onclick = endTour;
  el.querySelector('.tour-prev').onclick = function () { tourGo(TOUR.i - 1); };
  el.querySelector('.tour-next').onclick = function () { tourGo(TOUR.i + 1); };
  addEventListener('keydown', tourKey, true); addEventListener('resize', placeTour); addEventListener('scroll', placeTour, true);
  requestAnimationFrame(function () { el.classList.add('on'); });
  tourGo(0);
}
function tourKey(e) { if (TOUR && e.key === 'Escape') { e.preventDefault(); endTour(); } }
function tourGo(i) {
  var t = TOUR; if (!t || i < 0) return;
  if (i >= t.steps.length) return endTour();
  var s = t.steps[i], target = document.querySelector(s.sel);
  if (!target) return tourGo(i + 1);
  t.i = i; t.target = target;
  target.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  t.el.querySelector('#tourT').textContent = s.t;
  t.el.querySelector('#tourD').textContent = s.d;
  t.el.querySelector('.tour-count').textContent = (i + 1) + ' / ' + t.steps.length;
  t.el.querySelector('.tour-prev').disabled = i === 0;
  t.el.querySelector('.tour-next').textContent = i === t.steps.length - 1 ? T('開始使用') : T('下一步');
  placeTour(); setTimeout(placeTour, 360);
}
function placeTour() {
  var t = TOUR; if (!t || !t.target) return;
  var PAD = 6, GAP = 14, EDGE = 12, r = t.target.getBoundingClientRect();
  var x = Math.max(r.left - PAD, 4), y = Math.max(r.top - PAD, 4), w = Math.min(r.right + PAD, innerWidth - 4) - x;
  var h = Math.min(Math.min(r.bottom + PAD, innerHeight - 4) - y, Math.round(innerHeight * 0.45));
  var hole = t.el.querySelector('.tour-hole');
  hole.style.width = Math.max(0, w) + 'px'; hole.style.height = Math.max(0, h) + 'px'; hole.style.transform = 'translate(' + x + 'px,' + y + 'px)';
  var b = t.el.querySelector('.tour-bubble'), bw = b.offsetWidth, bh = b.offsetHeight, by;
  if (innerHeight - (y + h) - GAP - EDGE >= bh) by = y + h + GAP;
  else if (y - GAP - EDGE >= bh) by = y - GAP - bh;
  else by = innerHeight - EDGE - bh;
  var bx = Math.min(Math.max(x + w / 2 - bw / 2, EDGE), innerWidth - EDGE - bw);
  b.style.transform = 'translate(' + bx + 'px,' + Math.max(EDGE, by) + 'px)';
}
function endTour() {
  var t = TOUR; if (!t) return;
  TOUR = null;
  removeEventListener('keydown', tourKey, true); removeEventListener('resize', placeTour); removeEventListener('scroll', placeTour, true);
  t.el.classList.remove('on'); setTimeout(function () { t.el.remove(); }, 220);
}

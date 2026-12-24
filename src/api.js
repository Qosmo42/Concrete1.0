/* ============================================================
   LINE 活動行事曆平台 — Cloudflare Pages Function 後端（/api）
   build.sh 會把 src/shared.js＋這個檔案組成 functions/api.js
   D1 綁定：DB（結構見 migrations/0001_init.sql）
   Workers AI 綁定：AI（沒有綁定時仍可用文字規則運作）
   環境變數：LINE_CHANNEL_ID（預設 2012412693）、ADMIN_LINE_USER_IDS、ALLOWED_ORIGINS
   ============================================================ */
var SESSION_DAYS = 60;
var HANDOFF_TTL_MS = 15 * 60 * 1000;
var BASE_ORIGINS = ['https://line-calendar.pages.dev', 'http://localhost:5173', 'http://localhost:8788'];
var AI_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';
var RSVP_STATUSES = ['yes', 'maybe', 'no'];

function taipeiNow() { return new Date(Date.now() + 8 * 3600e3); }
function todayStr() { return taipeiNow().toISOString().slice(0, 10); }
function stamp() { return taipeiNow().toISOString().replace('T', ' ').slice(0, 19).replace(/-/g, '/'); }
function str(v, n) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').trim().slice(0, n || 200); }
function multilineStr(v, n) { return String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').trim().slice(0, n || 500); }
function ymdOf(v) { var s = str(v, 10); return calD(s) ? s : ''; }
function hmOf(v) { var s = str(v, 5); return calValidTime(s) ? s : ''; }
function cleanUrl(v) { var u = str(v, 600); return /^https:\/\/[^\s"'<>]+$/.test(u) ? u : ''; }
function randId(n, chars) {
  var a = new Uint8Array(n);
  crypto.getRandomValues(a);
  chars = chars || 'abcdefghjkmnpqrstuvwxyz23456789';
  var s = '';
  for (var i = 0; i < n; i++) s += chars[a[i] % chars.length];
  return s;
}
function bad(msg) { var e = new Error(msg); e.expose = true; return e; }

/* ---------- 身分與通行證（60 天）＋一次性交接碼（15 分鐘） ---------- */
async function verifyIdToken(env, idToken) {
  if (!idToken) throw bad('缺少登入資訊，請在 LINE 中重新開啟');
  var res = await fetch('https://api.line.me/oauth2/v2.1/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ id_token: idToken, client_id: env.LINE_CHANNEL_ID || '2012412693' })
  });
  var d = await res.json().catch(function () { return {}; });
  if (!res.ok) {
    var m = d.error_description || '驗證失敗';
    throw bad(/expired/i.test(m) ? 'TOKEN_EXPIRED' : 'LINE 身分驗證失敗：' + m);
  }
  return { userId: d.sub, displayName: d.name || '' };
}

async function createSession(env, user, ho) {
  var token = randId(48, 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789');
  var now = Date.now(), exp = now + SESSION_DAYS * 864e5;
  var stmts = [
    env.DB.prepare('DELETE FROM sessions WHERE expires < ?').bind(now),
    env.DB.prepare('INSERT INTO sessions (token, uid, line_name, expires, created) VALUES (?,?,?,?,?)').bind(token, user.userId, user.displayName, exp, now),
    env.DB.prepare("INSERT INTO people (uid, name, line_name, updated) VALUES (?, '', ?, ?) ON CONFLICT(uid) DO UPDATE SET line_name = excluded.line_name, updated = excluded.updated").bind(user.userId, user.displayName, stamp()),
  ];
  if (/^[A-Za-z0-9]{16,40}$/.test(String(ho || ''))) {
    stmts.push(env.DB.prepare('DELETE FROM handoffs WHERE created < ?').bind(now - HANDOFF_TTL_MS));
    stmts.push(env.DB.prepare('INSERT OR REPLACE INTO handoffs (ho, token, expires, uid, line_name, created) VALUES (?,?,?,?,?,?)').bind(String(ho), token, exp, user.userId, user.displayName, now));
  }
  await env.DB.batch(stmts);
  return { session: token, expires: exp };
}

/** 由已登入使用者產生一次性交接碼（15 分鐘有效，供 LINE 內建瀏覽器跳外部瀏覽器做 Google 授權） */
async function createHandoff(env, user) {
  var ho = randId(24, 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789');
  var token = randId(48, 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789');
  var now = Date.now(), exp = now + SESSION_DAYS * 864e5;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM handoffs WHERE created < ?').bind(now - HANDOFF_TTL_MS),
    env.DB.prepare('INSERT INTO sessions (token, uid, line_name, expires, created) VALUES (?,?,?,?,?)').bind(token, user.userId, user.displayName, exp, now),
    env.DB.prepare('INSERT INTO handoffs (ho, token, expires, uid, line_name, created) VALUES (?,?,?,?,?,?)').bind(ho, token, exp, user.userId, user.displayName, now),
  ]);
  return { ho: ho, expiresIn: Math.floor(HANDOFF_TTL_MS / 1000) };
}

/** 取用交接碼：拿到一次立刻作廢 */
async function takeHandoff(env, id) {
  var code = String(id || '');
  if (!/^[A-Za-z0-9]{16,40}$/.test(code)) return { session: null };
  var minCreated = Date.now() - HANDOFF_TTL_MS;
  var r = await env.DB.prepare('SELECT * FROM handoffs WHERE ho = ? AND created > ?').bind(code, minCreated).first();
  if (!r) return { session: null };
  var del = await env.DB.prepare('DELETE FROM handoffs WHERE ho = ?').bind(code).run();
  if (del && del.meta && typeof del.meta.changes === 'number' && del.meta.changes === 0) return { session: null };
  return { session: { token: r.token, expires: r.expires, userId: r.uid, displayName: r.line_name || '' } };
}

async function userFromSession(env, token) {
  var r = await env.DB.prepare('SELECT uid, line_name FROM sessions WHERE token = ? AND expires > ?').bind(String(token || ''), Date.now()).first();
  if (!r) throw bad('SESSION_EXPIRED');
  return { userId: r.uid, displayName: r.line_name || '' };
}

/* ---------- 管理員權限（WeakMap 依 DB 實例隔離快取） ---------- */
var ADMIN_CACHE_MAP = new WeakMap();
function envAdmins(env) { return String(env.ADMIN_LINE_USER_IDS || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); }
function clearAdminCache(env) { if (env && env.DB) ADMIN_CACHE_MAP.delete(env.DB); }
async function isAdmin(env, uid) {
  if (envAdmins(env).indexOf(uid) >= 0) return true;
  var cache = ADMIN_CACHE_MAP.get(env.DB);
  if (!cache) { cache = {}; ADMIN_CACHE_MAP.set(env.DB, cache); }
  var hit = cache[uid];
  if (hit && hit.t > Date.now() - 60e3) return hit.v;
  var v = !!(await env.DB.prepare('SELECT 1 FROM admins WHERE uid = ?').bind(uid).first());
  cache[uid] = { v: v, t: Date.now() };
  return v;
}
async function nameOf(env, uid) { var r = await env.DB.prepare('SELECT name FROM people WHERE uid = ?').bind(uid).first(); return r ? r.name || '' : ''; }
async function meOf(env, user) { return { userId: user.userId, displayName: user.displayName, name: await nameOf(env, user.userId), isAdmin: await isAdmin(env, user.userId) }; }
async function canManage(env, user, ev) { return ev.creatorId === user.userId || await isAdmin(env, user.userId); }
async function needManage(env, user, ev) { if (!(await canManage(env, user, ev))) throw bad('只有建立這個活動的人或管理員可以修改'); }

/* ---------- 活動 CRUD ---------- */
function cleanEventInput(input) {
  input = input || {};
  var title = str(input.title, 80);
  if (!title) throw bad('請輸入活動名稱');
  var date = ymdOf(input.date);
  if (!date) throw bad('請選擇正確的活動日期');
  var endDate = ymdOf(input.endDate != null ? input.endDate : input.end_date);
  if (endDate && endDate < date) throw bad('結束日期不能早於開始日期');
  var allDay = !!(input.allDay != null ? input.allDay : input.all_day);
  var startTime = allDay ? '' : hmOf(input.startTime != null ? input.startTime : input.start_time);
  var endTime = allDay ? '' : hmOf(input.endTime != null ? input.endTime : input.end_time);
  var location = str(input.location, 120);
  var mapUrl = cleanUrl(input.mapUrl != null ? input.mapUrl : input.map_url);
  if (!mapUrl && location) mapUrl = buildGoogleMapsUrl(location);
  var onlineUrl = cleanUrl(input.onlineUrl != null ? input.onlineUrl : input.online_url);
  var onlineType = str(input.onlineType != null ? input.onlineType : input.online_type, 20);
  if (onlineUrl && (!onlineType || !(onlineType in ONLINE_META))) {
    onlineType = detectOnlineMeeting(onlineUrl).type || 'other';
  }
  if (!onlineUrl) onlineType = '';
  var theme = CAL_THEME_KEYS.indexOf(input.theme) >= 0 ? input.theme : 'sky';
  return {
    title: title, date: date, endDate: endDate || '', startTime: startTime, endTime: endTime, allDay: allDay ? 1 : 0,
    location: location, mapUrl: mapUrl, onlineUrl: onlineUrl, onlineType: onlineType,
    audience: str(input.audience, 80), organizer: str(input.organizer, 60),
    note: multilineStr(input.note, 500), tag: str(input.tag, 40), theme: theme
  };
}

function rowToEvent(r) {
  return {
    id: r.id, title: r.title, date: r.date, endDate: r.end_date || '',
    startTime: r.start_time || '', endTime: r.end_time || '', allDay: !!r.all_day,
    location: r.location || '', mapUrl: r.map_url || '',
    onlineUrl: r.online_url || '', onlineType: r.online_type || '',
    audience: r.audience || '', organizer: r.organizer || '',
    note: r.note || '', tag: r.tag || '',
    theme: CAL_THEME_KEYS.indexOf(r.theme) >= 0 ? r.theme : 'sky',
    coverV: r.cover_v || 0, open: !!r.open,
    creator: r.creator || '', creatorId: r.creator_id || '',
    created: r.created || '', updated: r.updated || ''
  };
}

function rowToRsvp(r) {
  return {
    eventId: r.event_id, userId: r.uid, name: r.name || '',
    status: r.status, guests: Math.max(0, parseInt(r.guests, 10) || 0),
    note: r.note || '', updated: r.updated || ''
  };
}

async function findEvent(env, id) {
  var eid = str(id, 40);
  if (!eid) throw bad('缺少活動代碼');
  var r = await env.DB.prepare('SELECT * FROM events WHERE id = ?').bind(eid).first();
  if (!r) throw bad('找不到這個活動，可能已經被刪除');
  return rowToEvent(r);
}

async function getPrefs(env, uid) {
  var r = await env.DB.prepare('SELECT google_calendar_id, google_calendar_name FROM user_prefs WHERE uid = ?').bind(uid).first();
  return { calendarId: r ? r.google_calendar_id || '' : '', calendarName: r ? r.google_calendar_name || '' : '' };
}

async function savePrefs(env, uid, calendarId, calendarName) {
  var cid = str(calendarId, 200), cname = str(calendarName, 120);
  await env.DB.prepare('INSERT INTO user_prefs (uid, google_calendar_id, google_calendar_name, updated) VALUES (?,?,?,?) ON CONFLICT(uid) DO UPDATE SET google_calendar_id = excluded.google_calendar_id, google_calendar_name = excluded.google_calendar_name, updated = excluded.updated')
    .bind(uid, cid, cname, stamp()).run();
  return { calendarId: cid, calendarName: cname };
}

async function createEvent(env, user, input, myName) {
  var v = cleanEventInput(input), id = 'e' + randId(8), now = stamp();
  var name = str(myName, 20) || await nameOf(env, user.userId) || user.displayName || '我';
  var organizer = v.organizer || name;
  var stmts = [
    env.DB.prepare('INSERT INTO events (id, title, date, end_date, start_time, end_time, all_day, location, map_url, online_url, online_type, audience, organizer, note, tag, theme, cover_v, open, creator, creator_id, created, updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,1,?,?,?,?)')
      .bind(id, v.title, v.date, v.endDate, v.startTime, v.endTime, v.allDay, v.location, v.mapUrl, v.onlineUrl, v.onlineType, v.audience, organizer, v.note, v.tag, v.theme, name, user.userId, now, now),
    env.DB.prepare("UPDATE people SET name = ? WHERE uid = ? AND (name IS NULL OR name = '')").bind(name, user.userId),
  ];
  if (input.autoRsvp !== false) {
    stmts.push(env.DB.prepare("INSERT OR IGNORE INTO rsvps (event_id, uid, name, status, guests, note, updated) VALUES (?,?,?,'yes',0,'',?)").bind(id, user.userId, name, now));
  }
  await env.DB.batch(stmts);
  return id;
}

async function createEventsBatch(env, user, list, myName) {
  if (!Array.isArray(list) || !list.length) throw bad('請至少勾選一個活動');
  if (list.length > 30) throw bad('一次最多匯入 30 個活動');
  var name = str(myName, 20) || await nameOf(env, user.userId) || user.displayName || '我';
  var now = stamp(), ids = [], stmts = [];
  for (var i = 0; i < list.length; i++) {
    var v = cleanEventInput(list[i]);
    var id = 'e' + randId(8);
    ids.push(id);
    var organizer = v.organizer || name;
    stmts.push(env.DB.prepare('INSERT INTO events (id, title, date, end_date, start_time, end_time, all_day, location, map_url, online_url, online_type, audience, organizer, note, tag, theme, cover_v, open, creator, creator_id, created, updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,1,?,?,?,?)')
      .bind(id, v.title, v.date, v.endDate, v.startTime, v.endTime, v.allDay, v.location, v.mapUrl, v.onlineUrl, v.onlineType, v.audience, organizer, v.note, v.tag, v.theme, name, user.userId, now, now));
    if (list[i].autoRsvp !== false) {
      stmts.push(env.DB.prepare("INSERT OR IGNORE INTO rsvps (event_id, uid, name, status, guests, note, updated) VALUES (?,?,?,'yes',0,'',?)").bind(id, user.userId, name, now));
    }
  }
  stmts.push(env.DB.prepare("UPDATE people SET name = ? WHERE uid = ? AND (name IS NULL OR name = '')").bind(name, user.userId));
  await env.DB.batch(stmts);
  return ids;
}

async function updateEvent(env, id, input) {
  var v = cleanEventInput(input);
  await env.DB.prepare('UPDATE events SET title=?, date=?, end_date=?, start_time=?, end_time=?, all_day=?, location=?, map_url=?, online_url=?, online_type=?, audience=?, organizer=?, note=?, tag=?, theme=?, updated=? WHERE id=?')
    .bind(v.title, v.date, v.endDate, v.startTime, v.endTime, v.allDay, v.location, v.mapUrl, v.onlineUrl, v.onlineType, v.audience, v.organizer, v.note, v.tag, v.theme, stamp(), id).run();
}

async function setCover(env, eid, image) {
  image = String(image || '');
  if (!image) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM covers WHERE event_id = ?').bind(eid),
      env.DB.prepare('UPDATE events SET cover_v = 0 WHERE id = ?').bind(eid),
    ]);
    return;
  }
  var m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(image);
  if (!m) throw bad('圖片格式不對');
  if (m[2].length > 1400000) throw bad('圖片太大，請換小一點的圖');
  var v = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO covers (event_id, mime, data, updated) VALUES (?,?,?,?) ON CONFLICT(event_id) DO UPDATE SET mime = excluded.mime, data = excluded.data, updated = excluded.updated').bind(eid, m[1], m[2], v),
    env.DB.prepare('UPDATE events SET cover_v = ? WHERE id = ?').bind(v, eid),
  ]);
}

/* ---------- 回覆（RSVP） ---------- */
async function submitRsvp(env, user, ev, req) {
  if (!ev.open && !(await canManage(env, user, ev))) throw bad('這個活動已關閉回覆');
  var status = str(req.status, 10);
  if (RSVP_STATUSES.indexOf(status) < 0) throw bad('回覆狀態不正確');
  var guests = status === 'no' ? 0 : Math.max(0, Math.min(20, parseInt(req.guests, 10) || 0));
  var note = str(req.note, 120);
  var nm = str(req.name, 20) || await nameOf(env, user.userId) || user.displayName || '我';
  var now = stamp();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO rsvps (event_id, uid, name, status, guests, note, updated) VALUES (?,?,?,?,?,?,?) ON CONFLICT(event_id, uid) DO UPDATE SET name = excluded.name, status = excluded.status, guests = excluded.guests, note = excluded.note, updated = excluded.updated')
      .bind(ev.id, user.userId, nm, status, guests, note, now),
    env.DB.prepare("UPDATE people SET name = ? WHERE uid = ? AND (name IS NULL OR name = '')").bind(nm, user.userId),
  ]);
}

/* ---------- 回傳給前端的狀態 ---------- */
async function eventState(env, user, ev) {
  var rs = await env.DB.batch([
    env.DB.prepare('SELECT event_id, uid, name, status, guests, note, updated FROM rsvps WHERE event_id = ? ORDER BY updated DESC').bind(ev.id),
    env.DB.prepare('SELECT calendar_id, google_event_id, updated FROM gcal_links WHERE uid = ? AND event_id = ?').bind(user.userId, ev.id),
    env.DB.prepare('SELECT name FROM people WHERE uid = ?').bind(user.userId),
    env.DB.prepare('SELECT google_calendar_id, google_calendar_name FROM user_prefs WHERE uid = ?').bind(user.userId),
  ]);
  var rsvps = (rs[0].results || []).map(rowToRsvp);
  var gcalLinks = (rs[1].results || []).map(function (x) { return { calendarId: x.calendar_id, googleEventId: x.google_event_id, updated: x.updated || '' }; });
  var myName = rs[2].results && rs[2].results[0] ? rs[2].results[0].name || '' : '';
  var pr = rs[3].results && rs[3].results[0] ? rs[3].results[0] : null;
  var myRsvp = rsvps.filter(function (r) { return r.userId === user.userId; })[0] || null;
  var admin = await isAdmin(env, user.userId);
  return {
    today: todayStr(),
    event: ev,
    rsvps: rsvps,
    summary: summarizeRsvps(rsvps),
    myRsvp: myRsvp,
    gcalLinks: gcalLinks,
    prefs: { calendarId: pr ? pr.google_calendar_id || '' : '', calendarName: pr ? pr.google_calendar_name || '' : '' },
    me: {
      userId: user.userId, lineName: user.displayName,
      name: (myRsvp && myRsvp.name) || myName || user.displayName,
      canManage: ev.creatorId === user.userId || admin, isAdmin: admin
    }
  };
}

function summarizeEventCard(ev, rsvps, uid, gcalLinks) {
  var sm = summarizeRsvps(rsvps);
  var myRsvp = rsvps.filter(function (r) { return r.userId === uid; })[0] || null;
  return {
    id: ev.id, title: ev.title, date: ev.date, endDate: ev.endDate,
    startTime: ev.startTime, endTime: ev.endTime, allDay: ev.allDay,
    location: ev.location, mapUrl: ev.mapUrl, onlineUrl: ev.onlineUrl, onlineType: ev.onlineType,
    audience: ev.audience, organizer: ev.organizer, tag: ev.tag, theme: ev.theme,
    open: ev.open, creator: ev.creator, creatorId: ev.creatorId, updated: ev.updated,
    mine: ev.creatorId === uid,
    yesHeads: sm.yesHeads, yesCount: sm.yesCount, maybeCount: sm.maybeCount, noCount: sm.noCount,
    myStatus: myRsvp ? myRsvp.status : '', myGuests: myRsvp ? myRsvp.guests : 0,
    synced: (gcalLinks || []).length > 0
  };
}

async function homeData(env, user) {
  var uid = user.userId, today = todayStr();
  var sub = 'SELECT id FROM events WHERE creator_id = ?1 OR id IN (SELECT event_id FROM rsvps WHERE uid = ?1)';
  var rs = await env.DB.batch([
    env.DB.prepare('SELECT * FROM events WHERE id IN (' + sub + ')').bind(uid),
    env.DB.prepare('SELECT event_id, uid, name, status, guests, note, updated FROM rsvps WHERE event_id IN (' + sub + ')').bind(uid),
    env.DB.prepare('SELECT event_id, calendar_id, google_event_id, updated FROM gcal_links WHERE uid = ?').bind(uid),
    env.DB.prepare('SELECT google_calendar_id, google_calendar_name FROM user_prefs WHERE uid = ?').bind(uid),
  ]);
  var byEvR = {}, byEvG = {};
  (rs[1].results || []).forEach(function (r) { (byEvR[r.event_id] = byEvR[r.event_id] || []).push(rowToRsvp(r)); });
  (rs[2].results || []).forEach(function (g) { (byEvG[g.event_id] = byEvG[g.event_id] || []).push(g); });
  var pr = rs[3].results && rs[3].results[0] ? rs[3].results[0] : null;
  var cards = (rs[0].results || []).map(rowToEvent).map(function (ev) {
    return summarizeEventCard(ev, byEvR[ev.id] || [], uid, byEvG[ev.id] || []);
  });
  var sortEv = function (a, b) {
    var pa = (a.endDate || a.date) < today ? 1 : 0, pb = (b.endDate || b.date) < today ? 1 : 0;
    if (pa !== pb) return pa - pb;
    return pa === 0 ? (a.date + a.startTime).localeCompare(b.date + b.startTime) : (b.date + b.startTime).localeCompare(a.date + a.startTime);
  };
  cards.sort(sortEv);
  var admin = await isAdmin(env, uid), all = null;
  if (admin) {
    var ar = await env.DB.prepare("SELECT e.*, (SELECT COALESCE(SUM(1 + r.guests), 0) FROM rsvps r WHERE r.event_id = e.id AND r.status = 'yes') AS yes_heads FROM events e ORDER BY e.date DESC, e.created DESC LIMIT 200").all();
    all = (ar.results || []).map(function (x) {
      var e = rowToEvent(x);
      return { id: e.id, title: e.title, date: e.date, startTime: e.startTime, allDay: e.allDay, location: e.location, creator: e.creator, yesHeads: x.yes_heads || 0, open: e.open };
    });
  }
  return {
    today: today,
    me: await meOf(env, user),
    prefs: { calendarId: pr ? pr.google_calendar_id || '' : '', calendarName: pr ? pr.google_calendar_name || '' : '' },
    events: cards,
    created: cards.filter(function (c) { return c.mine; }),
    responded: cards.filter(function (c) { return !!c.myStatus; }),
    all: all
  };
}

async function saveGcalLink(env, user, req) {
  var ev = await findEvent(env, req.eventId);
  var calendarId = str(req.calendarId, 200);
  var googleEventId = str(req.googleEventId, 200);
  if (!calendarId || !googleEventId) throw bad('缺少日曆同步資訊');
  await env.DB.prepare('INSERT INTO gcal_links (uid, event_id, calendar_id, google_event_id, updated) VALUES (?,?,?,?,?) ON CONFLICT(uid, event_id, calendar_id) DO UPDATE SET google_event_id = excluded.google_event_id, updated = excluded.updated')
    .bind(user.userId, ev.id, calendarId, googleEventId, stamp()).run();
  var r = await env.DB.prepare('SELECT calendar_id, google_event_id, updated FROM gcal_links WHERE uid = ? AND event_id = ?').bind(user.userId, ev.id).all();
  return (r.results || []).map(function (x) { return { calendarId: x.calendar_id, googleEventId: x.google_event_id, updated: x.updated || '' }; });
}

/* ---------- 後台管理 ---------- */
async function adminEvents(env, user) {
  var admin = await isAdmin(env, user.userId), today = todayStr();
  var sel = "SELECT e.*, (SELECT COUNT(*) FROM rsvps r WHERE r.event_id = e.id) AS rcount, " +
    "(SELECT COALESCE(SUM(1 + r.guests), 0) FROM rsvps r WHERE r.event_id = e.id AND r.status = 'yes') AS yes_heads, " +
    "(SELECT COUNT(*) FROM gcal_links g WHERE g.event_id = e.id) AS gcount FROM events e";
  var r = admin
    ? await env.DB.prepare(sel + ' ORDER BY e.date DESC, e.created DESC').all()
    : await env.DB.prepare(sel + ' WHERE e.creator_id = ? ORDER BY e.date DESC, e.created DESC').bind(user.userId).all();
  var events = (r.results || []).map(function (x) {
    var e = rowToEvent(x);
    var status = !e.open ? 'closed' : (e.endDate || e.date) < today ? 'past' : 'upcoming';
    return {
      id: e.id, title: e.title, tag: e.tag, date: e.date, endDate: e.endDate,
      startTime: e.startTime, endTime: e.endTime, allDay: e.allDay,
      location: e.location, creator: e.creator, creatorId: e.creatorId,
      open: e.open, theme: e.theme, rsvps: x.rcount || 0, yesHeads: x.yes_heads || 0,
      gcalSyncs: x.gcount || 0, status: status, created: e.created
    };
  });
  var stats = null;
  if (admin) {
    var rs = await env.DB.batch([
      env.DB.prepare('SELECT COUNT(*) AS n FROM people'),
      env.DB.prepare('SELECT COUNT(*) AS n FROM rsvps'),
      env.DB.prepare('SELECT COUNT(*) AS n FROM gcal_links'),
    ]);
    var n = function (i) { return rs[i].results && rs[i].results[0] ? rs[i].results[0].n : 0; };
    stats = {
      events: events.length,
      upcoming: events.filter(function (e) { return e.status === 'upcoming'; }).length,
      users: n(0), rsvps: n(1), gcalSyncs: n(2)
    };
  }
  return { admin: admin, events: events, stats: stats, today: today };
}

async function adminBatch(env, user, ids, op) {
  if (!Array.isArray(ids) || !ids.length) throw bad('請先勾選活動');
  if (['open', 'close', 'delete'].indexOf(op) < 0) throw bad('未知的動作');
  var done = 0;
  for (var i = 0; i < Math.min(ids.length, 200); i++) {
    var ev = await findEvent(env, ids[i]);
    await needManage(env, user, ev);
    if (op === 'delete') {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM covers WHERE event_id = ?').bind(ev.id),
        env.DB.prepare('DELETE FROM rsvps WHERE event_id = ?').bind(ev.id),
        env.DB.prepare('DELETE FROM gcal_links WHERE event_id = ?').bind(ev.id),
        env.DB.prepare('DELETE FROM events WHERE id = ?').bind(ev.id),
      ]);
    } else {
      await env.DB.prepare('UPDATE events SET open = ? WHERE id = ?').bind(op === 'open' ? 1 : 0, ev.id).run();
    }
    done++;
  }
  return done;
}

async function adminUsers(env, user) {
  if (!(await isAdmin(env, user.userId))) throw bad('只有平台管理員可以看');
  var rs = await env.DB.batch([
    env.DB.prepare('SELECT p.uid, p.name, p.line_name, p.updated, (SELECT COUNT(*) FROM events e WHERE e.creator_id = p.uid) AS created, (SELECT COUNT(*) FROM rsvps r WHERE r.uid = p.uid) AS rsvps, (SELECT COUNT(*) FROM gcal_links g WHERE g.uid = p.uid) AS gcal FROM people p ORDER BY p.updated DESC'),
    env.DB.prepare('SELECT uid FROM admins'),
  ]);
  var table = (rs[1].results || []).map(function (x) { return x.uid; }), fixed = envAdmins(env);
  return {
    me: user.userId,
    users: (rs[0].results || []).map(function (x) {
      return {
        userId: x.uid, name: x.name || '', lineName: x.line_name || '',
        created: x.created || 0, rsvps: x.rsvps || 0, gcal: x.gcal || 0, seen: x.updated || '',
        admin: fixed.indexOf(x.uid) >= 0 || table.indexOf(x.uid) >= 0,
        fixedAdmin: fixed.indexOf(x.uid) >= 0
      };
    })
  };
}

async function setAdmin(env, user, uid, on) {
  if (!(await isAdmin(env, user.userId))) throw bad('只有平台管理員可以設定');
  uid = str(uid, 60);
  if (!uid) throw bad('缺少使用者');
  if (!on && envAdmins(env).indexOf(uid) >= 0) throw bad('這位管理員寫在網站設定裡，要在 Cloudflare 改');
  if (!on && uid === user.userId) throw bad('不能取消自己的管理員');
  if (on) {
    var p = await env.DB.prepare('SELECT name, line_name FROM people WHERE uid = ?').bind(uid).first();
    if (!p) throw bad('找不到這位使用者');
    await env.DB.prepare('INSERT OR REPLACE INTO admins (uid, name) VALUES (?, ?)').bind(uid, p.name || p.line_name || '').run();
  } else {
    await env.DB.prepare('DELETE FROM admins WHERE uid = ?').bind(uid).run();
  }
  clearAdminCache(env);
}

/* ---------- 我的個人資料 ---------- */
async function myData(env, user) {
  var uid = user.userId;
  var rs = await env.DB.batch([
    env.DB.prepare('SELECT e.id, e.title, e.date, r.status, r.guests, r.name FROM rsvps r LEFT JOIN events e ON e.id = r.event_id WHERE r.uid = ? ORDER BY e.date DESC').bind(uid),
    env.DB.prepare('SELECT id, title, date FROM events WHERE creator_id = ? ORDER BY date DESC').bind(uid),
    env.DB.prepare('SELECT COUNT(*) AS n FROM gcal_links WHERE uid = ?').bind(uid),
  ]);
  return {
    userId: uid, lineName: user.displayName, name: await nameOf(env, uid),
    prefs: await getPrefs(env, uid),
    rsvps: rs[0].results || [],
    created: rs[1].results || [],
    gcalCount: rs[2].results && rs[2].results[0] ? rs[2].results[0].n : 0
  };
}

async function deleteMyData(env, user) {
  var u = user.userId;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM rsvps WHERE uid = ?').bind(u),
    env.DB.prepare('DELETE FROM user_prefs WHERE uid = ?').bind(u),
    env.DB.prepare('DELETE FROM gcal_links WHERE uid = ?').bind(u),
    env.DB.prepare('DELETE FROM people WHERE uid = ?').bind(u),
    env.DB.prepare('DELETE FROM sessions WHERE uid = ?').bind(u),
    env.DB.prepare('DELETE FROM handoffs WHERE uid = ?').bind(u),
  ]);
}

/* ---------- AI 快速建立（文字／聊天紀錄／網址／海報圖片 → 多活動草稿清單） ---------- */
function htmlToText(h) {
  return String(h || '')
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t\r\f\v]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}

async function readEventPage(url) {
  var res = await fetch(url, {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; LineCalendarBot/1.0)', 'accept-language': 'zh-TW,zh;q=0.9' },
    redirect: 'follow', signal: AbortSignal.timeout(10000)
  });
  if (!res.ok) throw bad('打不開這個網址（' + res.status + '）');
  var html = (await res.text()).slice(0, 600000);
  var title = htmlToText((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || '');
  return { title: title, text: htmlToText(html).slice(0, 6000) };
}

function pickJson(s) {
  if (s && typeof s === 'object') return s;
  s = String(s || '');
  var a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch (e) { } }
  var a2 = s.indexOf('['), b2 = s.lastIndexOf(']');
  if (a2 >= 0 && b2 > a2) { try { return { events: JSON.parse(s.slice(a2, b2 + 1)) }; } catch (e) { } }
  return null;
}

function normalizeAiEvent(o, fallback) {
  o = o || {};
  var fb = fallback || {};
  var ev = {
    title: str(o.title, 80) || fb.title || '',
    date: ymdOf(o.date) || fb.date || '',
    endDate: ymdOf(o.endDate || o.end_date) || fb.endDate || '',
    startTime: hmOf(o.startTime || o.start_time) || fb.startTime || '',
    endTime: hmOf(o.endTime || o.end_time) || fb.endTime || '',
    allDay: o.allDay != null ? !!o.allDay : (o.all_day != null ? !!o.all_day : !!fb.allDay),
    location: str(o.location, 120) || fb.location || '',
    mapUrl: cleanUrl(o.mapUrl || o.map_url) || fb.mapUrl || '',
    onlineUrl: cleanUrl(o.onlineUrl || o.online_url) || fb.onlineUrl || '',
    onlineType: str(o.onlineType || o.online_type, 20) || fb.onlineType || '',
    audience: str(o.audience, 80) || fb.audience || '',
    organizer: str(o.organizer, 60) || fb.organizer || '',
    note: multilineStr(o.note, 500) || fb.note || '',
    tag: str(o.tag, 40) || fb.tag || ''
  };
  if (ev.allDay) { ev.startTime = ''; ev.endTime = ''; }
  if (ev.endDate && ev.date && ev.endDate < ev.date) ev.endDate = '';
  if (!ev.mapUrl && ev.location) ev.mapUrl = buildGoogleMapsUrl(ev.location);
  if (ev.onlineUrl && (!ev.onlineType || !(ev.onlineType in ONLINE_META))) {
    ev.onlineType = detectOnlineMeeting(ev.onlineUrl).type || 'other';
  }
  return ev;
}

var AI_EVENT_PROMPT = '你是「LINE 活動行事曆」的整理助手。請從使用者的白話文字、聊天紀錄、網頁內容或海報圖片中，抽出所有活動，只回傳一個 JSON 物件：{"events":[...] }，不要其他說明文字。\n' +
  '每個活動物件欄位：\n' +
  '- title：活動標題（精簡清楚，例如「大專愛筵」「戶外踏青」）\n' +
  '- date：開始日期 YYYY-MM-DD（時區 Asia/Taipei，務必依據今天日期正確推算相對日期如明天／下週六）\n' +
  '- endDate：結束日期 YYYY-MM-DD（單日活動給 ""）\n' +
  '- startTime：開始時間 HH:MM（24 小時制，全天給 ""）\n' +
  '- endTime：結束時間 HH:MM（沒提到給 ""）\n' +
  '- allDay：布林值（是否全天活動）\n' +
  '- location：實體地點（沒提到給 ""）\n' +
  '- mapUrl：若原文有 Google 地圖網址則填入，否則給 ""\n' +
  '- onlineUrl：線上會議連結（Zoom / Google Meet / Teams / LINE 會議等），沒有給 ""\n' +
  '- audience：邀請或參加對象（例：大專弟兄姊妹），沒有給 ""\n' +
  '- organizer：主辦人或主辦單位，沒有給 ""\n' +
  '- note：備註或注意事項，沒有給 ""\n' +
  '- tag：群組或分類標籤，沒有給 ""\n' +
  '若內容包含多個活動，請依序拆成陣列中的多個物件。';

async function aiParse(env, req) {
  var today = todayStr(), raw = String(req.text || '').slice(0, 10000).trim(), image = String(req.image || '');
  var url = cleanUrl(req.url) || (/^https?:\/\/\S+$/.test(raw) ? cleanUrl(raw.replace(/^http:/, 'https:')) : '');
  if (image && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)) throw bad('圖片格式不對');
  if (image.length > 2400000) throw bad('圖片太大，請換小一點的圖');
  if (!raw && !image && !url) throw bad('請貼上活動文字、聊天紀錄、網址，或上傳海報圖片');

  var page = null;
  if (url) page = await readEventPage(url);
  var combined = [url ? '' : raw, page ? page.title + '\n' + page.text.slice(0, 3000) : ''].filter(Boolean).join('\n');
  var localEvents = parseMultipleEvents(combined, today);
  if (page && url && localEvents.length === 1 && !localEvents[0].note) {
    localEvents[0].note = url;
  }

  if (!env.AI) {
    return { events: localEvents, ai: false, note: '目前用文字規則辨識（AI 還沒開啟）' };
  }

  var promptText = '今天是 ' + today + '（星期' + calWdName(today) + '，時區 Asia/Taipei）。\n';
  if (raw && !url) promptText += '使用者輸入的文字：\n' + raw + '\n';
  if (page) promptText += '活動網址：' + url + '\n網頁標題：' + page.title + '\n網頁內容：\n' + page.text.slice(0, 5000) + '\n';
  if (image) promptText += '（另附一張活動海報或截圖，請一併辨識圖片中的活動資訊）\n';
  var msgs = [
    { role: 'system', content: AI_EVENT_PROMPT },
    { role: 'user', content: image ? [{ type: 'text', text: promptText }, { type: 'image_url', image_url: { url: image } }] : promptText }
  ];

  try {
    var r = await env.AI.run(AI_MODEL, { messages: msgs, max_tokens: 2500, temperature: 0.1 });
    var parsed = pickJson(r && (r.response !== undefined ? r.response : r));
    var arr = parsed && Array.isArray(parsed.events) ? parsed.events : (parsed && parsed.title ? [parsed] : []);
    if (arr.length) {
      var merged = arr.slice(0, 30).map(function (item, idx) {
        return normalizeAiEvent(item, arr.length === localEvents.length ? localEvents[idx] : (idx === 0 ? localEvents[0] : null));
      }).filter(function (e) { return e.title || e.date || e.location || e.onlineUrl; });
      if (merged.length) return { events: merged, ai: true, note: '' };
    }
    return { events: localEvents, ai: true, note: localEvents.length ? 'AI 未回傳完整格式，改用文字規則補齊' : '' };
  } catch (e) {
    return { events: localEvents, ai: false, note: 'AI 暫時無法使用，改用文字規則辨識' };
  }
}

/* ---------- HTTP 入口（支援 Cloudflare Pages Functions 與測試直接 import onRequest） ---------- */
function corsHeaders(request, env) {
  var origin = request.headers.get('Origin') || '';
  var allow = BASE_ORIGINS.concat(String((env && env.ALLOWED_ORIGINS) || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean));
  var h = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
  if (origin && (allow.indexOf(origin) >= 0 || /^https:\/\/[a-z0-9-]+\.line-calendar\.pages\.dev$/.test(origin))) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Vary'] = 'Origin';
    h['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Content-Type';
  }
  return h;
}

export async function onRequestOptions(ctx) {
  return new Response(null, { status: 204, headers: corsHeaders(ctx.request, ctx.env) });
}

export async function onRequestGet(ctx) {
  return new Response(JSON.stringify({ ok: true, msg: 'LINE 活動行事曆平台運作中' }), { headers: corsHeaders(ctx.request, ctx.env) });
}

export async function onRequestPost(ctx) {
  var env = ctx.env || {}, out;
  try {
    if (!env.DB) throw bad('後端資料庫還沒設定（D1 綁定 DB）');
    var req = await ctx.request.json().catch(function () { return {}; });
    if (req.action === 'handoff') {
      out = Object.assign({ ok: true }, await takeHandoff(env, req.id));
    } else {
      var user = req.session && req.action !== 'session'
        ? await userFromSession(env, req.session)
        : await verifyIdToken(env, req.idToken);
      var E = function () { return findEvent(env, req.eventId); }, ev;
      switch (req.action) {
        case 'session':
          out = Object.assign({ ok: true }, await createSession(env, user, req.ho), { me: await meOf(env, user) });
          break;
        case 'createHandoff':
          out = Object.assign({ ok: true }, await createHandoff(env, user));
          break;
        case 'home':
          out = Object.assign({ ok: true }, await homeData(env, user));
          break;
        case 'event':
          out = Object.assign({ ok: true }, await eventState(env, user, await E()));
          break;
        case 'createEvent':
          var newId = await createEvent(env, user, req.event || {}, req.name);
          out = { ok: true, eventId: newId, event: await findEvent(env, newId) };
          break;
        case 'createEvents':
          var newIds = await createEventsBatch(env, user, req.events || [], req.name);
          out = { ok: true, eventIds: newIds, count: newIds.length };
          break;
        case 'updateEvent':
          ev = await E(); await needManage(env, user, ev);
          await updateEvent(env, ev.id, req.event || {});
          out = Object.assign({ ok: true }, await eventState(env, user, await E()));
          break;
        case 'setOpen':
          ev = await E(); await needManage(env, user, ev);
          await env.DB.prepare('UPDATE events SET open = ? WHERE id = ?').bind(req.open ? 1 : 0, ev.id).run();
          out = Object.assign({ ok: true }, await eventState(env, user, await E()));
          break;
        case 'setCover':
          ev = await E(); await needManage(env, user, ev);
          await setCover(env, ev.id, req.image);
          out = Object.assign({ ok: true }, await eventState(env, user, await E()));
          break;
        case 'deleteEvent':
          ev = await E(); await needManage(env, user, ev);
          await env.DB.batch([
            env.DB.prepare('DELETE FROM covers WHERE event_id = ?').bind(ev.id),
            env.DB.prepare('DELETE FROM rsvps WHERE event_id = ?').bind(ev.id),
            env.DB.prepare('DELETE FROM gcal_links WHERE event_id = ?').bind(ev.id),
            env.DB.prepare('DELETE FROM events WHERE id = ?').bind(ev.id),
          ]);
          out = { ok: true };
          break;
        case 'rsvp':
          ev = await E();
          await submitRsvp(env, user, ev, req);
          out = Object.assign({ ok: true }, await eventState(env, user, ev));
          break;
        case 'cancelRsvp':
          ev = await E();
          await env.DB.prepare('DELETE FROM rsvps WHERE event_id = ? AND uid = ?').bind(ev.id, user.userId).run();
          out = Object.assign({ ok: true }, await eventState(env, user, ev));
          break;
        case 'getPrefs':
          out = { ok: true, prefs: await getPrefs(env, user.userId) };
          break;
        case 'savePrefs':
          out = { ok: true, prefs: await savePrefs(env, user.userId, req.calendarId, req.calendarName) };
          break;
        case 'saveGcalLink':
          out = { ok: true, gcalLinks: await saveGcalLink(env, user, req) };
          break;
        case 'deleteGcalLink':
          await env.DB.prepare('DELETE FROM gcal_links WHERE uid = ? AND event_id = ? AND calendar_id = ?').bind(user.userId, str(req.eventId, 40), str(req.calendarId, 200)).run();
          out = { ok: true };
          break;
        case 'aiParse':
          out = Object.assign({ ok: true }, await aiParse(env, req));
          break;
        case 'adminEvents':
          out = Object.assign({ ok: true }, await adminEvents(env, user));
          break;
        case 'adminBatch':
          out = { ok: true, done: await adminBatch(env, user, req.ids, req.op) };
          break;
        case 'adminUsers':
          out = Object.assign({ ok: true }, await adminUsers(env, user));
          break;
        case 'setAdmin':
          await setAdmin(env, user, req.userId, !!req.on);
          out = Object.assign({ ok: true }, await adminUsers(env, user));
          break;
        case 'myData':
          out = Object.assign({ ok: true }, await myData(env, user));
          break;
        case 'deleteMyData':
          await deleteMyData(env, user);
          out = { ok: true };
          break;
        default:
          throw bad('未知的動作');
      }
    }
  } catch (err) {
    out = { ok: false, error: err && err.expose ? err.message : '伺服器錯誤：' + String((err && err.message) || err) };
  }
  return new Response(JSON.stringify(out), { headers: corsHeaders(ctx.request, env) });
}

export async function onRequest(ctx) {
  var method = (ctx.request && ctx.request.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') return onRequestOptions(ctx);
  if (method === 'GET') return onRequestGet(ctx);
  if (method === 'POST') return onRequestPost(ctx);
  return new Response(JSON.stringify({ ok: false, error: 'Method Not Allowed' }), { status: 405, headers: corsHeaders(ctx.request, ctx.env) });
}

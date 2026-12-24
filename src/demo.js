/* ================= 預覽模式（?demo）：用假資料展示所有畫面，不需登入 =================
   ?demo（首頁）、?demo=event（活動頁）、?demo=new（建立與辨識）、?demo=edit（編輯）、
   ?demo=gcal（Google 日曆設定）、?demo=admin（後台管理）、?demo=mydata（個人資料）、
   ?demo=guide（使用教學）、?demo=install（安裝到主畫面）；加 &notour 跳過導覽 */
var DEMO_TODAY = '2026-12-20';
var DEMO_DB = null;

function demoInit() {
  var ev1 = {
    id: 'edemo1', title: '會所三樓愛筵', date: '2026-12-26', endDate: '', startTime: '19:30', endTime: '21:30', allDay: false,
    location: '會所三樓', mapUrl: buildGoogleMapsUrl('會所三樓'),
    onlineUrl: 'https://meet.google.com/abc-defg-hij', onlineType: 'meet',
    audience: '大專弟兄姊妹', organizer: '陳品旭', note: '歡迎帶一道點心或飲料一起分享，線上同步開啟！',
    tag: '大專區', theme: 'sky', coverV: 0, open: true, creator: '簡晨光', creatorId: 'Ume',
    created: '2026/12/20 09:00:00', updated: '2026/12/20 09:00:00'
  };
  var ev2 = {
    id: 'edemo2', title: '線上讀書與年度計畫交流', date: '2026-12-29', endDate: '', startTime: '20:00', endTime: '21:30', allDay: false,
    location: '', mapUrl: '',
    onlineUrl: 'https://us02web.zoom.us/j/81234567890', onlineType: 'zoom',
    audience: '社青小組', organizer: '林詩婷', note: '請先準備三個明年的小目標。',
    tag: '社青小組', theme: 'sage', coverV: 0, open: true, creator: '林詩婷', creatorId: 'U2',
    created: '2026/12/19 18:20:00', updated: '2026/12/19 18:20:00'
  };
  var ev3 = {
    id: 'edemo3', title: '陽明山冬日健行', date: '2027-01-02', endDate: '', startTime: '', endTime: '', allDay: true,
    location: '陽明山冷水坑遊客服務站', mapUrl: buildGoogleMapsUrl('陽明山冷水坑遊客服務站'),
    onlineUrl: '', onlineType: '',
    audience: '全員及親友', organizer: '簡晨光', note: '全天活動，建議攜帶保暖外套與水壺。',
    tag: '戶外聯誼', theme: 'ochre', coverV: 0, open: true, creator: '簡晨光', creatorId: 'Ume',
    created: '2026/12/18 14:10:00', updated: '2026/12/18 14:10:00'
  };
  DEMO_DB = {
    prefs: { calendarId: 'primary', calendarName: '我的主要日曆' },
    gcalLinks: { edemo1: [{ calendarId: 'primary', googleEventId: 'gcal_demo_1', updated: '2026/12/20 09:05:00' }] },
    events: {
      edemo1: {
        ev: ev1,
        rsvps: [
          { eventId: 'edemo1', userId: 'Ume', name: '簡晨光', status: 'yes', guests: 1, note: '會帶水果茶！', updated: '2026/12/20 09:10:00' },
          { eventId: 'edemo1', userId: 'U1', name: '王志豪', status: 'yes', guests: 2, note: '帶兩位新朋友一起來', updated: '2026/12/20 09:30:00' },
          { eventId: 'edemo1', userId: 'U2', name: '林詩婷', status: 'maybe', guests: 0, note: '下班後趕過去', updated: '2026/12/20 10:00:00' },
          { eventId: 'edemo1', userId: 'U3', name: '張家瑋', status: 'no', guests: 0, note: '當天剛好出差，下次再聚', updated: '2026/12/20 10:15:00' },
        ]
      },
      edemo2: {
        ev: ev2,
        rsvps: [
          { eventId: 'edemo2', userId: 'U2', name: '林詩婷', status: 'yes', guests: 0, note: '', updated: '2026/12/19 18:20:00' },
          { eventId: 'edemo2', userId: 'Ume', name: '簡晨光', status: 'yes', guests: 0, note: '準時上線', updated: '2026/12/19 20:00:00' },
        ]
      },
      edemo3: {
        ev: ev3,
        rsvps: [
          { eventId: 'edemo3', userId: 'Ume', name: '簡晨光', status: 'yes', guests: 0, note: '', updated: '2026/12/18 14:10:00' },
        ]
      }
    }
  };
  var q = {
    event: 'e=edemo1', 'new': 'new=1', ai: 'new=1', edit: 'e=edemo1&page=edit',
    admin: 'page=admin', mydata: 'page=mydata', gcal: 'page=gcal',
    guide: 'page=guide', install: 'install=1&e=edemo1&n=會所三樓愛筵'
  }[DEMO_MODE];
  if (q) {
    var keep = PARAMS.has('notour') ? '&notour' : '';
    try { history.replaceState(null, '', '?demo=' + DEMO_MODE + keep + '&' + q); PARAMS = new URLSearchParams(location.search); }
    catch (e) { PARAMS = new URLSearchParams(q + keep); }
  }
}

function demoEventState(eid) {
  var box = DEMO_DB.events[eid];
  if (!box) throw new Error(T('找不到這個活動，可能已經被刪除'));
  var myRsvp = box.rsvps.filter(function (r) { return r.userId === 'Ume'; })[0] || null;
  return JSON.parse(JSON.stringify({
    ok: true, today: DEMO_TODAY, event: box.ev, rsvps: box.rsvps,
    summary: summarizeRsvps(box.rsvps), myRsvp: myRsvp,
    gcalLinks: DEMO_DB.gcalLinks[eid] || [], prefs: DEMO_DB.prefs,
    me: { userId: 'Ume', lineName: '簡晨光', name: (myRsvp && myRsvp.name) || '簡晨光', canManage: true, isAdmin: true }
  }));
}

function demoCard(box) {
  var ev = box.ev, sm = summarizeRsvps(box.rsvps);
  var my = box.rsvps.filter(function (r) { return r.userId === 'Ume'; })[0] || null;
  return {
    id: ev.id, title: ev.title, date: ev.date, endDate: ev.endDate, startTime: ev.startTime, endTime: ev.endTime, allDay: ev.allDay,
    location: ev.location, mapUrl: ev.mapUrl, onlineUrl: ev.onlineUrl, onlineType: ev.onlineType,
    audience: ev.audience, organizer: ev.organizer, tag: ev.tag, theme: ev.theme, open: ev.open,
    creator: ev.creator, creatorId: ev.creatorId, updated: ev.updated, mine: ev.creatorId === 'Ume',
    yesHeads: sm.yesHeads, yesCount: sm.yesCount, maybeCount: sm.maybeCount, noCount: sm.noCount,
    myStatus: my ? my.status : '', myGuests: my ? my.guests : 0, synced: (DEMO_DB.gcalLinks[ev.id] || []).length > 0
  };
}

function demoApi(action, x) {
  return new Promise(function (res, rej) {
    setTimeout(function () {
      try {
        var keys = Object.keys(DEMO_DB.events);
        switch (action) {
          case 'home': {
            var cards = keys.map(function (k) { return demoCard(DEMO_DB.events[k]); });
            return res({
              ok: true, today: DEMO_TODAY, me: { userId: 'Ume', displayName: '簡晨光', name: '簡晨光', isAdmin: true },
              prefs: DEMO_DB.prefs, events: cards,
              created: cards.filter(function (c) { return c.mine; }),
              responded: cards.filter(function (c) { return !!c.myStatus; }),
              all: cards
            });
          }
          case 'event': return res(demoEventState(x.eventId));
          case 'createEvent': {
            var id = 'edemo' + Date.now();
            var e = Object.assign({ id: id, open: true, coverV: 0, creator: '簡晨光', creatorId: 'Ume', created: '2026/12/20 12:00:00', updated: '2026/12/20 12:00:00' }, x.event);
            if (!e.mapUrl && e.location) e.mapUrl = buildGoogleMapsUrl(e.location);
            DEMO_DB.events[id] = { ev: e, rsvps: [{ eventId: id, userId: 'Ume', name: '簡晨光', status: 'yes', guests: 0, note: '', updated: '2026/12/20 12:00:00' }] };
            return res({ ok: true, eventId: id, event: e });
          }
          case 'createEvents': {
            var ids = [];
            (x.events || []).forEach(function (item, idx) {
              var id = 'edemo' + Date.now() + '_' + idx;
              var e = Object.assign({ id: id, open: true, coverV: 0, creator: '簡晨光', creatorId: 'Ume', created: '2026/12/20 12:00:00', updated: '2026/12/20 12:00:00' }, item);
              if (!e.mapUrl && e.location) e.mapUrl = buildGoogleMapsUrl(e.location);
              DEMO_DB.events[id] = { ev: e, rsvps: [{ eventId: id, userId: 'Ume', name: '簡晨光', status: 'yes', guests: 0, note: '', updated: '2026/12/20 12:00:00' }] };
              ids.push(id);
            });
            return res({ ok: true, eventIds: ids, count: ids.length });
          }
          case 'updateEvent': {
            var b = DEMO_DB.events[x.eventId];
            Object.assign(b.ev, x.event, { updated: '2026/12/20 15:00:00' });
            return res(demoEventState(x.eventId));
          }
          case 'setOpen': DEMO_DB.events[x.eventId].ev.open = !!x.open; return res(demoEventState(x.eventId));
          case 'setCover': DEMO_DB.events[x.eventId].ev._coverData = x.image || ''; DEMO_DB.events[x.eventId].ev.coverV = x.image ? Date.now() : 0; return res(demoEventState(x.eventId));
          case 'deleteEvent': delete DEMO_DB.events[x.eventId]; return res({ ok: true });
          case 'rsvp': {
            var box = DEMO_DB.events[x.eventId];
            box.rsvps = box.rsvps.filter(function (r) { return r.userId !== 'Ume'; });
            box.rsvps.unshift({ eventId: x.eventId, userId: 'Ume', name: x.name || '簡晨光', status: x.status, guests: x.guests || 0, note: x.note || '', updated: '2026/12/20 12:30:00' });
            return res(demoEventState(x.eventId));
          }
          case 'cancelRsvp': {
            var box2 = DEMO_DB.events[x.eventId];
            box2.rsvps = box2.rsvps.filter(function (r) { return r.userId !== 'Ume'; });
            return res(demoEventState(x.eventId));
          }
          case 'getPrefs': return res({ ok: true, prefs: DEMO_DB.prefs });
          case 'savePrefs': DEMO_DB.prefs = { calendarId: x.calendarId || '', calendarName: x.calendarName || '' }; return res({ ok: true, prefs: DEMO_DB.prefs });
          case 'saveGcalLink': {
            var arr = (DEMO_DB.gcalLinks[x.eventId] = (DEMO_DB.gcalLinks[x.eventId] || []).filter(function (g) { return g.calendarId !== x.calendarId; }));
            arr.push({ calendarId: x.calendarId, googleEventId: x.googleEventId, updated: '2026/12/20 16:00:00' });
            return res({ ok: true, gcalLinks: arr });
          }
          case 'createHandoff': return res({ ok: true, ho: 'DEMO_HANDOFF_CODE_123456', expiresIn: 900 });
          case 'aiParse': {
            var evs = parseMultipleEvents(x.text || '', DEMO_TODAY);
            return res({ ok: true, events: evs, ai: false, note: x.image ? T('預覽模式使用文字規則，正式環境由 Workers AI 辨識海報圖片') : T('預覽模式使用文字規則辨識') });
          }
          case 'adminEvents': {
            var list = keys.map(function (k) {
              var box3 = DEMO_DB.events[k], ev = box3.ev, sm = summarizeRsvps(box3.rsvps);
              return { id: ev.id, title: ev.title, tag: ev.tag, date: ev.date, endDate: ev.endDate, startTime: ev.startTime, endTime: ev.endTime, allDay: ev.allDay, location: ev.location, creator: ev.creator, creatorId: ev.creatorId, open: ev.open, theme: ev.theme, rsvps: box3.rsvps.length, yesHeads: sm.yesHeads, gcalSyncs: (DEMO_DB.gcalLinks[ev.id] || []).length, status: !ev.open ? 'closed' : ev.date < DEMO_TODAY ? 'past' : 'upcoming', created: ev.created };
            });
            return res({ ok: true, admin: true, today: DEMO_TODAY, stats: { events: list.length, upcoming: list.filter(function (e) { return e.status === 'upcoming'; }).length, users: 4, rsvps: 7, gcalSyncs: 1 }, events: list });
          }
          case 'adminBatch': {
            (x.ids || []).forEach(function (id) {
              if (!DEMO_DB.events[id]) return;
              if (x.op === 'delete') delete DEMO_DB.events[id];
              else DEMO_DB.events[id].ev.open = x.op === 'open';
            });
            return res({ ok: true, done: (x.ids || []).length });
          }
          case 'adminUsers': case 'setAdmin':
            return res({ ok: true, me: 'Ume', users: [
              { userId: 'Ume', name: '簡晨光', lineName: '簡晨光', created: 2, rsvps: 3, gcal: 1, admin: true, fixedAdmin: true },
              { userId: 'U2', name: '林詩婷', lineName: '林詩婷', created: 1, rsvps: 2, gcal: 0, admin: !!(x.on && x.userId === 'U2'), fixedAdmin: false },
              { userId: 'U1', name: '王志豪', lineName: '王志豪', created: 0, rsvps: 1, gcal: 0, admin: !!(x.on && x.userId === 'U1'), fixedAdmin: false },
            ] });
          case 'myData': {
            var myR = [], myC = [];
            keys.forEach(function (k) {
              var ev = DEMO_DB.events[k].ev;
              if (ev.creatorId === 'Ume') myC.push({ id: ev.id, title: ev.title, date: ev.date });
              DEMO_DB.events[k].rsvps.forEach(function (r) { if (r.userId === 'Ume') myR.push({ id: ev.id, title: ev.title, date: ev.date, status: r.status, guests: r.guests }); });
            });
            return res({ ok: true, userId: 'Ume', lineName: '簡晨光', name: '簡晨光', prefs: DEMO_DB.prefs, rsvps: myR, created: myC, gcalCount: Object.keys(DEMO_DB.gcalLinks).length });
          }
          case 'deleteMyData': return res({ ok: true });
        }
        rej(new Error(T('未知的動作')));
      } catch (e) { rej(e); }
    }, 100);
  });
}

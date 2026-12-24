import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../functions/api.js';
import { createMockD1, callApi } from './helpers.js';

/** 幫指定使用者透過 mock LINE verify API 取得 60 天 session */
async function loginAs(env, uid, name, ho = '') {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('api.line.me/oauth2/v2.1/verify')) {
      return new Response(JSON.stringify({ sub: uid, name }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    throw new Error('Unexpected fetch: ' + url);
  };
  try {
    const r = await callApi(onRequest, { action: 'session', idToken: 'mock-id-token-' + uid, ho }, env);
    assert.equal(r.json.ok, true);
    return r.json.session;
  } finally {
    globalThis.fetch = origFetch;
  }
}

test('GET /api 健康檢查與 OPTIONS CORS', async () => {
  const env = { DB: createMockD1() };
  const getRes = await callApi(onRequest, null, env, { method: 'GET' });
  assert.equal(getRes.status, 200);
  assert.equal(getRes.json.ok, true);

  const optRes = await callApi(onRequest, null, env, {
    method: 'OPTIONS',
    headers: { Origin: 'https://line-calendar.pages.dev' }
  });
  assert.equal(optRes.status, 204);
  assert.equal(optRes.headers.get('Access-Control-Allow-Origin'), 'https://line-calendar.pages.dev');
});

test('活動建立、讀取、批次建立、回覆名單與首頁清單', async () => {
  const env = { DB: createMockD1(), LINE_CHANNEL_ID: '2012412693' };
  const sAlice = await loginAs(env, 'U_alice', '愛麗絲');
  const sBob = await loginAs(env, 'U_bob', '鮑伯');

  // 建立活動
  const cr = await callApi(onRequest, {
    action: 'createEvent',
    session: sAlice,
    event: {
      title: '會所三樓愛筵',
      date: '2026-12-26',
      startTime: '19:30',
      endTime: '21:30',
      location: '會所三樓',
      onlineUrl: 'https://meet.google.com/abc-defg-hij',
      audience: '大專弟兄姊妹',
      theme: 'sky'
    }
  }, env);
  assert.equal(cr.json.ok, true);
  const eventId = cr.json.eventId;
  assert.ok(eventId.startsWith('e'));
  assert.equal(cr.json.event.onlineType, 'meet');
  assert.ok(cr.json.event.mapUrl.includes('google.com/maps'));

  // 鮑伯讀取活動並回覆參加（攜帶 2 位同行）
  const rsvpRes = await callApi(onRequest, {
    action: 'rsvp',
    session: sBob,
    eventId,
    status: 'yes',
    guests: 2,
    note: '帶兩位朋友來',
    name: '鮑伯'
  }, env);
  assert.equal(rsvpRes.json.ok, true);
  // 愛麗絲建立時自動回覆參加（1 人）+ 鮑伯（1 + 2 人）= 4 人
  assert.equal(rsvpRes.json.summary.yesHeads, 4);
  assert.equal(rsvpRes.json.summary.yesCount, 2);

  // 首頁清單：愛麗絲在 created；鮑伯在 responded
  const hAlice = await callApi(onRequest, { action: 'home', session: sAlice }, env);
  assert.equal(hAlice.json.created.length, 1);
  const hBob = await callApi(onRequest, { action: 'home', session: sBob }, env);
  assert.equal(hBob.json.created.length, 0);
  assert.equal(hBob.json.responded.length, 1);
  assert.equal(hBob.json.responded[0].myGuests, 2);

  // 批次建立多個活動
  const batchRes = await callApi(onRequest, {
    action: 'createEvents',
    session: sAlice,
    events: [
      { title: '活動一', date: '2026-12-27', allDay: true },
      { title: '活動二', date: '2026-12-28', startTime: '14:00' }
    ]
  }, env);
  assert.equal(batchRes.json.ok, true);
  assert.equal(batchRes.json.count, 2);
  assert.equal(batchRes.json.eventIds.length, 2);
});

test('權限控管：非建立者不得編輯／刪除，平台管理員可管理全部', async () => {
  const env = { DB: createMockD1(), ADMIN_LINE_USER_IDS: 'U_admin' };
  const sCreator = await loginAs(env, 'U_creator', '主辦人');
  const sOther = await loginAs(env, 'U_other', '路人');
  const sAdmin = await loginAs(env, 'U_admin', '管理員');

  const cr = await callApi(onRequest, {
    action: 'createEvent',
    session: sCreator,
    event: { title: '原標題', date: '2026-12-26', startTime: '19:00' }
  }, env);
  const eventId = cr.json.eventId;

  // 非建立者無法編輯與刪除
  const denyEdit = await callApi(onRequest, {
    action: 'updateEvent', session: sOther, eventId,
    event: { title: '被竄改', date: '2026-12-26', startTime: '19:00' }
  }, env);
  assert.equal(denyEdit.json.ok, false);

  const denyDel = await callApi(onRequest, { action: 'deleteEvent', session: sOther, eventId }, env);
  assert.equal(denyDel.json.ok, false);

  // 非管理員無法查 adminUsers
  const denyUsers = await callApi(onRequest, { action: 'adminUsers', session: sOther }, env);
  assert.equal(denyUsers.json.ok, false);

  // 建立者關閉回覆後，一般使用者無法回覆
  await callApi(onRequest, { action: 'setOpen', session: sCreator, eventId, open: false }, env);
  const closedRsvp = await callApi(onRequest, { action: 'rsvp', session: sOther, eventId, status: 'yes' }, env);
  assert.equal(closedRsvp.json.ok, false);

  // 平台管理員可以修改與刪除他人的活動，並提拔其他管理員
  const admEdit = await callApi(onRequest, {
    action: 'updateEvent', session: sAdmin, eventId,
    event: { title: '管理員修正標題', date: '2026-12-26', startTime: '20:00' }
  }, env);
  assert.equal(admEdit.json.ok, true);
  assert.equal(admEdit.json.event.title, '管理員修正標題');

  const promote = await callApi(onRequest, { action: 'setAdmin', session: sAdmin, userId: 'U_other', on: true }, env);
  assert.equal(promote.json.ok, true);
  const promotedCanSee = await callApi(onRequest, { action: 'adminUsers', session: sOther }, env);
  assert.equal(promotedCanSee.json.ok, true);

  const admDel = await callApi(onRequest, { action: 'deleteEvent', session: sAdmin, eventId }, env);
  assert.equal(admDel.json.ok, true);
});

test('一次性交接碼（handoffs）：首次有效、第二次作廢、過期無效', async () => {
  const env = { DB: createMockD1() };
  const sUser = await loginAs(env, 'U_handoff', '交接測試');

  const hoRes = await callApi(onRequest, { action: 'createHandoff', session: sUser }, env);
  assert.equal(hoRes.json.ok, true);
  const ho = hoRes.json.ho;
  assert.ok(ho.length >= 16);

  // 第一次取用成功並拿到可用通行證
  const take1 = await callApi(onRequest, { action: 'handoff', id: ho }, env);
  assert.equal(take1.json.ok, true);
  assert.ok(take1.json.session && take1.json.session.token);
  assert.equal(take1.json.session.userId, 'U_handoff');

  // 新拿到的通行證可以存取 API
  const homeRes = await callApi(onRequest, { action: 'home', session: take1.json.session.token }, env);
  assert.equal(homeRes.json.ok, true);

  // 第二次取用同一個交接碼必為 null（一次性）
  const take2 = await callApi(onRequest, { action: 'handoff', id: ho }, env);
  assert.equal(take2.json.ok, true);
  assert.equal(take2.json.session, null);

  // 模擬過期（超過 15 分鐘）
  const hoRes2 = await callApi(onRequest, { action: 'createHandoff', session: sUser }, env);
  env.DB._raw.prepare('UPDATE handoffs SET created = ? WHERE ho = ?').run(Date.now() - 20 * 60 * 1000, hoRes2.json.ho);
  const takeExpired = await callApi(onRequest, { action: 'handoff', id: hoRes2.json.ho }, env);
  assert.equal(takeExpired.json.ok, true);
  assert.equal(takeExpired.json.session, null);
});

test('Google 日曆設定（user_prefs）與同步紀錄去重（gcal_links）', async () => {
  const env = { DB: createMockD1() };
  const sUser = await loginAs(env, 'U_gcal', '日曆測試');

  const prefSave = await callApi(onRequest, {
    action: 'savePrefs', session: sUser,
    calendarId: 'team@group.calendar.google.com', calendarName: '小組共用日曆'
  }, env);
  assert.equal(prefSave.json.ok, true);
  assert.equal(prefSave.json.prefs.calendarName, '小組共用日曆');

  const cr = await callApi(onRequest, {
    action: 'createEvent', session: sUser,
    event: { title: '同步測試', date: '2026-12-26', startTime: '19:30' }
  }, env);
  const eid = cr.json.eventId;

  // 寫入兩次同一個日曆：應 upsert 而非重複兩筆
  await callApi(onRequest, { action: 'saveGcalLink', session: sUser, eventId: eid, calendarId: 'team@group.calendar.google.com', googleEventId: 'gev_1' }, env);
  const link2 = await callApi(onRequest, { action: 'saveGcalLink', session: sUser, eventId: eid, calendarId: 'team@group.calendar.google.com', googleEventId: 'gev_1_updated' }, env);
  assert.equal(link2.json.ok, true);
  assert.equal(link2.json.gcalLinks.length, 1);
  assert.equal(link2.json.gcalLinks[0].googleEventId, 'gev_1_updated');
});

test('我的個人資料檢視與刪除（deleteMyData 清除所有個人資料與通行證）', async () => {
  const env = { DB: createMockD1() };
  const sUser = await loginAs(env, 'U_privacy', '隱私測試');

  const cr = await callApi(onRequest, {
    action: 'createEvent', session: sUser,
    event: { title: '測試活動', date: '2026-12-26', startTime: '18:00' }
  }, env);
  await callApi(onRequest, { action: 'savePrefs', session: sUser, calendarId: 'primary', calendarName: '主要日曆' }, env);
  await callApi(onRequest, { action: 'saveGcalLink', session: sUser, eventId: cr.json.eventId, calendarId: 'primary', googleEventId: 'gev_p1' }, env);

  const myBefore = await callApi(onRequest, { action: 'myData', session: sUser }, env);
  assert.equal(myBefore.json.ok, true);
  assert.equal(myBefore.json.rsvps.length, 1);
  assert.equal(myBefore.json.gcalCount, 1);
  assert.equal(myBefore.json.prefs.calendarName, '主要日曆');

  const delRes = await callApi(onRequest, { action: 'deleteMyData', session: sUser }, env);
  assert.equal(delRes.json.ok, true);

  // 舊通行證應立刻失效
  const afterDel = await callApi(onRequest, { action: 'home', session: sUser }, env);
  assert.equal(afterDel.json.ok, false);
  assert.equal(afterDel.json.error, 'SESSION_EXPIRED');

  // 資料庫裡所有個人資料皆已清空
  const rsvpLeft = env.DB._raw.prepare('SELECT COUNT(*) AS n FROM rsvps WHERE uid = ?').get('U_privacy');
  const prefLeft = env.DB._raw.prepare('SELECT COUNT(*) AS n FROM user_prefs WHERE uid = ?').get('U_privacy');
  const gcalLeft = env.DB._raw.prepare('SELECT COUNT(*) AS n FROM gcal_links WHERE uid = ?').get('U_privacy');
  const personLeft = env.DB._raw.prepare('SELECT COUNT(*) AS n FROM people WHERE uid = ?').get('U_privacy');
  assert.equal(rsvpLeft.n, 0);
  assert.equal(prefLeft.n, 0);
  assert.equal(gcalLeft.n, 0);
  assert.equal(personLeft.n, 0);
});

test('aiParse：無 AI binding 時改用文字規則；有 AI binding 時補全活動', async () => {
  const envNoAi = { DB: createMockD1() };
  const sUser = await loginAs(envNoAi, 'U_ai', '測試者');

  const ruleRes = await callApi(onRequest, {
    action: 'aiParse', session: sUser,
    text: '12/26 晚上7點半在會所三樓愛筵，邀大專弟兄姊妹 https://meet.google.com/xxx'
  }, envNoAi);
  assert.equal(ruleRes.json.ok, true);
  assert.equal(ruleRes.json.ai, false);
  assert.equal(ruleRes.json.events.length, 1);
  assert.equal(ruleRes.json.events[0].location, '會所三樓');
  assert.equal(ruleRes.json.events[0].onlineType, 'meet');

  // 模擬 Workers AI 回傳
  const envWithAi = {
    DB: envNoAi.DB,
    AI: {
      async run() {
        return {
          response: JSON.stringify({
            events: [{
              title: '大專愛筵', date: '2026-12-26', startTime: '19:30', endTime: '21:30',
              allDay: false, location: '會所三樓', onlineUrl: 'https://meet.google.com/xxx',
              audience: '大專弟兄姊妹', organizer: '大專服事團', note: '準時入場'
            }]
          })
        };
      }
    }
  };
  const aiRes = await callApi(onRequest, {
    action: 'aiParse', session: sUser,
    text: '下週六晚上7點半在會所三樓愛筵'
  }, envWithAi);
  assert.equal(aiRes.json.ok, true);
  assert.equal(aiRes.json.ai, true);
  assert.equal(aiRes.json.events[0].title, '大專愛筵');
  assert.equal(aiRes.json.events[0].onlineType, 'meet');
  assert.ok(aiRes.json.events[0].mapUrl.includes('google.com/maps'));
});

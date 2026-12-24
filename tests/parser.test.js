import test from 'node:test';
import assert from 'node:assert/strict';
import { loadShared } from './helpers.js';

const S = loadShared();

test('解析題目範例：下週六晚上7點半在會所三樓愛筵，邀大專弟兄姊妹 https://meet.google.com/xxx', () => {
  // 2026-12-20 是星期日（本週為 12/14~12/20，下週一為 12/21，下週六為 12/26）
  const ev = S.parseEventText(
    '下週六晚上7點半在會所三樓愛筵，邀大專弟兄姊妹 https://meet.google.com/xxx',
    '2026-12-20'
  );
  assert.equal(ev.date, '2026-12-26');
  assert.equal(ev.startTime, '19:30');
  assert.equal(ev.allDay, false);
  assert.equal(ev.location, '會所三樓');
  assert.equal(ev.title, '愛筵');
  assert.equal(ev.audience, '大專弟兄姊妹');
  assert.equal(ev.onlineUrl, 'https://meet.google.com/xxx');
  assert.equal(ev.onlineType, 'meet');
  assert.equal(ev.mapUrl, 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('會所三樓'));
});

test('相對日期與星期解析（今天／明天／後天／週幾／本週X／下週X／下下週X）', () => {
  // 2026-12-16 是星期三
  const base = '2026-12-16';
  assert.equal(S.parseEventText('今天晚上8點禱告聚會', base).date, '2026-12-16');
  assert.equal(S.parseEventText('明天下午3點讀書會', base).date, '2026-12-17');
  assert.equal(S.parseEventText('後天早上9點出發', base).date, '2026-12-18');
  assert.equal(S.parseEventText('週五晚上7點聚餐', base).date, '2026-12-18');
  assert.equal(S.parseEventText('本週六上午10點排球', base).date, '2026-12-19');
  assert.equal(S.parseEventText('下週六晚上7點半愛筵', base).date, '2026-12-26');
  assert.equal(S.parseEventText('下下週一上午9點開會', base).date, '2026-12-28');
  assert.equal(S.parseEventText('主日上午9點半聚會', base).date, '2026-12-20');
  assert.equal(S.parseEventText('下主日上午9點半聚會', base).date, '2026-12-27');
});

test('明確日期、跨日範圍與跨年補齊', () => {
  const base = '2026-12-20';
  const e1 = S.parseEventText('12月25日 19:30 歲末感恩餐會', base);
  assert.equal(e1.date, '2026-12-25');
  assert.equal(e1.startTime, '19:30');

  const e2 = S.parseEventText('1/5 下午三點 新年茶會', base);
  assert.equal(e2.date, '2027-01-05');
  assert.equal(e2.startTime, '15:00');

  const e3 = S.parseEventText('12/26-12/28 全天 冬季相調', base);
  assert.equal(e3.date, '2026-12-26');
  assert.equal(e3.endDate, '2026-12-28');
  assert.equal(e3.allDay, true);
  assert.equal(e3.startTime, '');
});

test('中文與數字時間格式（晚上7點半、19:30、下午三點、時間區間、全天）', () => {
  const base = '2026-12-20';
  assert.equal(S.parseEventText('明天晚上7點半 聚會', base).startTime, '19:30');
  assert.equal(S.parseEventText('明天 19:30-21:00 聚會', base).startTime, '19:30');
  assert.equal(S.parseEventText('明天 19:30-21:00 聚會', base).endTime, '21:00');
  assert.equal(S.parseEventText('明天下午三點 茶敘', base).startTime, '15:00');
  const range = S.parseEventText('明天下午2點半到4點半 分享會', base);
  assert.equal(range.startTime, '14:30');
  assert.equal(range.endTime, '16:30');
  assert.equal(S.parseEventText('明天上午9點15分 集合', base).startTime, '09:15');
  assert.equal(S.parseEventText('今晚7點 線上聚會', base).startTime, '19:00');
  const allDay = S.parseEventText('明天全天 陽明山健行', base);
  assert.equal(allDay.allDay, true);
  assert.equal(allDay.startTime, '');
});

test('線上會議種類判斷（Zoom / Google Meet / Teams / LINE 會議），不誤判 Google 地圖', () => {
  assert.equal(S.detectOnlineMeeting('加入 https://us02web.zoom.us/j/123456').type, 'zoom');
  assert.equal(S.detectOnlineMeeting('線上連結 https://meet.google.com/abc-defg-hij').type, 'meet');
  assert.equal(S.detectOnlineMeeting('開會 https://teams.microsoft.com/l/meetup-join/xyz').type, 'teams');
  assert.equal(S.detectOnlineMeeting('LINE https://line.me/R/meeting/abc123').type, 'line');
  assert.equal(S.detectOnlineMeeting('位置 https://maps.app.goo.gl/abcdef').url, '');

  const ev = S.parseEventText('12/24 20:00 聚餐 https://maps.app.goo.gl/abc123 https://us02web.zoom.us/j/999', '2026-12-20');
  assert.equal(ev.mapUrl, 'https://maps.app.goo.gl/abc123');
  assert.equal(ev.onlineUrl, 'https://us02web.zoom.us/j/999');
  assert.equal(ev.onlineType, 'zoom');
});

test('多活動拆分（編號清單、多行日期、空白行分段、聊天紀錄）', () => {
  const base = '2026-12-20';
  const multi1 = `1. 12/24 晚上7點 在台北餐廳聚餐
2. 12/26 上午10點 在大安森林公園野餐
3. 12/29 20:00 線上分享 https://meet.google.com/aaa-bbbb-ccc`;
  const list1 = S.parseMultipleEvents(multi1, base);
  assert.equal(list1.length, 3);
  assert.equal(list1[0].date, '2026-12-24');
  assert.equal(list1[0].startTime, '19:00');
  assert.equal(list1[1].date, '2026-12-26');
  assert.equal(list1[1].startTime, '10:00');
  assert.equal(list1[2].onlineType, 'meet');

  const chatLog = `2026/12/20（日）
下午2:30\t王弟兄\t12/25 晚上7點半 在會所三樓愛筵
下午2:35\t林姊妹\t12/28 全天 戶外踏青`;
  const list2 = S.parseMultipleEvents(chatLog, base);
  assert.equal(list2.length, 2);
  assert.equal(list2[0].date, '2026-12-25');
  assert.equal(list2[0].startTime, '19:30');
  assert.equal(list2[1].date, '2026-12-28');
  assert.equal(list2[1].allDay, true);
});

test('Google 日曆免授權範本連結正確產生', () => {
  const url = S.buildGoogleCalendarTemplateUrl(
    { title: '會所三樓愛筵', date: '2026-12-26', startTime: '19:30', endTime: '21:30', location: '會所三樓' },
    'https://liff.line.me/123?e=e1'
  );
  assert.ok(url.startsWith('https://calendar.google.com/calendar/render?action=TEMPLATE'));
  assert.ok(url.includes('dates=20261226T193000%2F20261226T213000'));
  assert.ok(url.includes('ctz=Asia/Taipei'));

  const allDayUrl = S.buildGoogleCalendarTemplateUrl(
    { title: '健行', date: '2026-12-26', allDay: true },
    ''
  );
  assert.ok(allDayUrl.includes('dates=20261226%2F20261227'));
});

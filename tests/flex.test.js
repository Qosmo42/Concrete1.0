import test from 'node:test';
import assert from 'node:assert/strict';
import { loadShared } from './helpers.js';

const S = loadShared();

const sampleEvent = {
  id: 'e_flex1',
  title: '會所三樓愛筵',
  date: '2026-12-26',
  startTime: '19:30',
  endTime: '21:30',
  allDay: false,
  location: '會所三樓',
  mapUrl: 'https://www.google.com/maps/search/?api=1&query=%E6%9C%83%E6%89%80%E4%B8%89%E6%A8%93',
  onlineUrl: 'https://meet.google.com/abc-defg-hij',
  onlineType: 'meet',
  audience: '大專弟兄姊妹',
  organizer: '陳弟兄',
  note: '歡迎帶點心來分享',
  tag: '大專區',
  theme: 'sage',
  coverV: 0
};

const sampleRsvps = [
  { userId: 'U1', name: '王弟兄', status: 'yes', guests: 2, note: '準時到' },
  { userId: 'U2', name: '林姊妹', status: 'maybe', guests: 0, note: '' },
  { userId: 'U3', name: '張弟兄', status: 'no', guests: 0, note: '' }
];

const opts = { liffId: '2012412693-TESTLIFF', origin: 'https://line-calendar.pages.dev', lang: 'zh' };

function assertValidFlex(flex) {
  assert.equal(flex.type, 'flex');
  assert.ok(typeof flex.altText === 'string' && flex.altText.length > 0 && flex.altText.length <= 400);
  assert.equal(flex.contents.type, 'bubble');
  assert.ok(flex.contents.body && flex.contents.body.type === 'box');
  assert.ok(flex.contents.footer && flex.contents.footer.type === 'box');
  for (const btn of flex.contents.footer.contents) {
    if (btn.type === 'button') {
      assert.ok(btn.action.label.length <= 20, `Button label too long: ${btn.action.label}`);
      assert.ok(/^https:\/\//.test(btn.action.uri), `Invalid URI: ${btn.action.uri}`);
    }
  }
}

test('活動邀請卡（buildInviteFlex）結構、主題色與 LIFF 連結正確', () => {
  const flex = S.buildInviteFlex(sampleEvent, sampleRsvps, opts);
  assertValidFlex(flex);
  // 主題色為 sage (#3A6B5C)
  assert.equal(flex.contents.header.backgroundColor, '#3A6B5C');
  assert.equal(flex.contents.hero.url, 'https://line-calendar.pages.dev/img/cover-sage.jpg');
  // 連結指向 LIFF 網址 ?e=<id>
  const primaryBtn = flex.contents.footer.contents[0];
  assert.equal(primaryBtn.action.uri, 'https://liff.line.me/2012412693-TESTLIFF?e=e_flex1');
  assert.equal(primaryBtn.color, '#3A6B5C');
});

test('名單卡（buildRosterFlex）正確統計參加／待定／不參加與同行人數', () => {
  const flex = S.buildRosterFlex(sampleEvent, sampleRsvps, opts);
  assertValidFlex(flex);
  const jsonStr = JSON.stringify(flex);
  assert.ok(jsonStr.includes('王弟兄 +2'));
  assert.ok(jsonStr.includes('參加 3 人'));
  assert.ok(jsonStr.includes('待定 1 人'));
  assert.ok(jsonStr.includes('不參加 1 人'));
  assert.equal(flex.contents.footer.contents[0].action.uri, 'https://liff.line.me/2012412693-TESTLIFF?e=e_flex1');
});

test('提醒卡（buildReminderFlex）含線上聚會連結與無線上連結時改放地圖按鈕', () => {
  const flexOnline = S.buildReminderFlex(sampleEvent, sampleRsvps, opts);
  assertValidFlex(flexOnline);
  assert.equal(flexOnline.contents.footer.contents.length, 3);
  assert.equal(flexOnline.contents.footer.contents[1].action.uri, sampleEvent.onlineUrl);

  const offlineEv = Object.assign({}, sampleEvent, { onlineUrl: '', onlineType: '' });
  const flexMap = S.buildReminderFlex(offlineEv, sampleRsvps, opts);
  assertValidFlex(flexMap);
  assert.equal(flexMap.contents.footer.contents.length, 3);
  assert.equal(flexMap.contents.footer.contents[1].action.uri, sampleEvent.mapUrl);
});

test('三張圖卡底部都有「轉傳」按鈕，連結帶 share 參數', () => {
  const cards = [
    ['buildInviteFlex', 'invite'],
    ['buildRosterFlex', 'roster'],
    ['buildReminderFlex', 'remind']
  ];
  for (const [fn, kind] of cards) {
    for (const [lang, label] of [['zh', '↗ 轉傳給其他群組或朋友'], ['en', '↗ Forward to Others']]) {
      const flex = S[fn](sampleEvent, sampleRsvps, Object.assign({}, opts, { lang }));
      assertValidFlex(flex);
      const foot = flex.contents.footer.contents;
      const last = foot[foot.length - 1];
      assert.equal(last.type, 'button');
      assert.equal(last.action.label, label);
      assert.equal(last.action.uri, 'https://liff.line.me/2012412693-TESTLIFF?e=e_flex1&share=' + kind);
      assert.equal(foot.filter((b) => /[?&]share=/.test(b.action.uri)).length, 1, `${fn} 應只有一個轉傳按鈕`);
    }
  }
});

test('英文語系 Flex 圖卡正確產出', () => {
  const flexEn = S.buildInviteFlex(sampleEvent, sampleRsvps, Object.assign({}, opts, { lang: 'en' }));
  assertValidFlex(flexEn);
  assert.ok(flexEn.altText.includes('Invitation:'));
  assert.equal(flexEn.contents.footer.contents[0].action.label, 'RSVP / Details');
});

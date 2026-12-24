import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../functions/ics.js';
import { createMockD1, loadShared } from './helpers.js';

const S = loadShared();

test('/ics?e=<id> 產生標準 RFC 5545 VCALENDAR（含 Asia/Taipei、跳脫與 75-octet 折行）', async () => {
  const db = createMockD1();
  db._raw.prepare(
    `INSERT INTO events (id, title, date, end_date, start_time, end_time, all_day, location, map_url, online_url, online_type, audience, organizer, note, tag, theme, cover_v, open, creator, creator_id, created, updated)
     VALUES (?, ?, ?, '', ?, ?, 0, ?, ?, ?, 'meet', ?, ?, ?, '', 'sky', 0, 1, '主辦', 'U1', '2026/12/20 10:00:00', '2026/12/20 10:00:00')`
  ).run(
    'e_ics1',
    '會所三樓愛筵, 歡迎; 備註\\測試',
    '2026-12-26',
    '19:30',
    '21:30',
    '台北市信義區會所三樓, 大廳',
    'https://www.google.com/maps/search/?api=1&query=test',
    'https://meet.google.com/abc-defg-hij',
    '大專弟兄姊妹',
    '陳弟兄',
    '第一行備註：這是一段很長的中文說明文字，用來驗證 RFC 5545 的 75 位元組折行絕對不會把多位元組 UTF-8 中文字從中間切斷。\n第二行：含逗號,分號;反斜線\\'
  );

  const req = new Request('https://line-calendar.pages.dev/ics?e=e_ics1');
  const res = await onRequest({ request: req, env: { DB: db } });
  assert.equal(res.status, 200);
  assert.ok(res.headers.get('content-type').includes('text/calendar'));
  assert.ok(res.headers.get('content-disposition').includes('event-e_ics1.ics'));

  const body = await res.text();
  // CRLF 換行
  assert.ok(body.includes('\r\n'));
  assert.ok(body.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(body.endsWith('END:VCALENDAR\r\n'));

  // 檢查每一折行不超過 75 UTF-8 octets，且沒有替換字元（沒有切斷 UTF-8）
  const rawLines = body.split('\r\n');
  for (const line of rawLines) {
    assert.ok(Buffer.byteLength(line, 'utf8') <= 75, `Line exceeds 75 bytes (${Buffer.byteLength(line, 'utf8')}): ${line}`);
    assert.ok(!line.includes('\uFFFD'));
  }

  // 展開折行後檢查關鍵欄位與跳脫
  const unfolded = body.replace(/\r\n /g, '');
  assert.ok(unfolded.includes('BEGIN:VTIMEZONE\r\nTZID:Asia/Taipei'));
  assert.ok(unfolded.includes('DTSTART;TZID=Asia/Taipei:20261226T193000'));
  assert.ok(unfolded.includes('DTEND;TZID=Asia/Taipei:20261226T213000'));
  assert.ok(unfolded.includes('SUMMARY:會所三樓愛筵\\, 歡迎\\; 備註\\\\測試'));
  assert.ok(unfolded.includes('LOCATION:台北市信義區會所三樓\\, 大廳'));
  assert.ok(unfolded.includes('\\n第二行：含逗號\\,分號\\;反斜線\\\\'));
});

test('/ics 全天活動使用 VALUE=DATE 且結束日為次日（exclusive）', async () => {
  const db = createMockD1();
  db._raw.prepare(
    `INSERT INTO events (id, title, date, end_date, start_time, end_time, all_day, location, map_url, online_url, online_type, audience, organizer, note, tag, theme, cover_v, open, creator, creator_id, created, updated)
     VALUES ('e_allday', '陽明山健行', '2026-12-26', '2026-12-27', '', '', 1, '陽明山', '', '', '', '', '', '', '', 'sage', 0, 1, '主辦', 'U1', '', '')`
  ).run();

  const res = await onRequest({ request: new Request('https://line-calendar.pages.dev/ics?e=e_allday'), env: { DB: db } });
  assert.equal(res.status, 200);
  const body = (await res.text()).replace(/\r\n /g, '');
  assert.ok(body.includes('DTSTART;VALUE=DATE:20261226'));
  assert.ok(body.includes('DTEND;VALUE=DATE:20261228'));
});

test('/ics 缺少參數回 400、查無活動回 404', async () => {
  const db = createMockD1();
  const r400 = await onRequest({ request: new Request('https://line-calendar.pages.dev/ics'), env: { DB: db } });
  assert.equal(r400.status, 400);

  const r404 = await onRequest({ request: new Request('https://line-calendar.pages.dev/ics?e=nope123'), env: { DB: db } });
  assert.equal(r404.status, 404);
});

test('foldIcsLine 單元驗證多位元組邊界', () => {
  const longZh = 'SUMMARY:' + '活'.repeat(40);
  const folded = S.foldIcsLine(longZh);
  const parts = folded.split('\r\n');
  assert.ok(parts.length >= 2);
  for (const p of parts) {
    assert.ok(Buffer.byteLength(p, 'utf8') <= 75);
  }
  assert.equal(folded.replace(/\r\n /g, ''), longZh);
});

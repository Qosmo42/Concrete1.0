import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet as coverGet } from '../functions/cover.js';
import { onRequestGet as manifestGet } from '../functions/app-manifest.js';
import { createMockD1 } from './helpers.js';

test('/cover?e=<id> 無自訂圖時導向預設封面，有圖時回傳正確二進位與 Content-Type', async () => {
  const db = createMockD1();
  const r1 = await coverGet({ request: new Request('https://line-calendar.pages.dev/cover?e=no_cover'), env: { DB: db } });
  assert.equal(r1.status, 302);
  assert.equal(r1.headers.get('location'), 'https://line-calendar.pages.dev/img/cover-sky.jpg');

  const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  db._raw.prepare('INSERT INTO covers (event_id, mime, data, updated) VALUES (?, ?, ?, ?)').run('e_c1', 'image/png', pngBase64, Date.now());
  const r2 = await coverGet({ request: new Request('https://line-calendar.pages.dev/cover?e=e_c1&v=1'), env: { DB: db } });
  assert.equal(r2.status, 200);
  assert.equal(r2.headers.get('content-type'), 'image/png');
  const buf = new Uint8Array(await r2.arrayBuffer());
  assert.ok(buf.length > 0);
});

test('/app-manifest?e=<id>&n=<名稱> 產出有效單一活動 PWA manifest', async () => {
  const res = manifestGet({ request: new Request('https://line-calendar.pages.dev/app-manifest?e=e123&n=%E6%9C%83%E6%89%80%E6%84%9B%E7%AD%B5') });
  assert.equal(res.status, 200);
  assert.ok(res.headers.get('content-type').includes('application/manifest+json'));
  const m = await res.json();
  assert.equal(m.name, '會所愛筵');
  assert.equal(m.start_url, './?e=e123&pwa=1');
  assert.equal(m.theme_color, '#2B5C8A');
  assert.equal(m.background_color, '#FAF6EE');
  assert.equal(m.icons.length, 3);
});

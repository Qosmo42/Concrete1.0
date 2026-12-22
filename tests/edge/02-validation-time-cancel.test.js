const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { FAR_DATE, PROJECT_ROOT, startTestServer, api, rawHttp } = require('./helper');

describe('4. INPUT VALIDATION', () => {
  let ctx;
  before(async () => {
    ctx = await startTestServer(':memory:');
  });
  after(async () => ctx.close());
  beforeEach(() => ctx.resetDb());

  it('IV-01: Missing body, empty body, invalid JSON, wrong Content-Type, array/primitive instead of object', async () => {
    const cases = [
      ['missing body', undefined, {}],
      ['empty body w/ json ct', '', { 'content-type': 'application/json' }],
      ['invalid JSON', '{bad json', { 'content-type': 'application/json' }],
      [
        'wrong Content-Type',
        JSON.stringify({ room_id: 1, date: FAR_DATE, start_time: '10:00', booked_by: 'Siva' }),
        { 'content-type': 'text/plain' },
      ],
      ['array body []', '[]', { 'content-type': 'application/json' }],
      ['array body [1,2]', '[1, 2]', { 'content-type': 'application/json' }],
      ['null JSON', 'null', { 'content-type': 'application/json' }],
      ['number JSON', '123', { 'content-type': 'application/json' }],
      ['string JSON', '"hello"', { 'content-type': 'application/json' }],
    ];
    for (const [label, body, headers] of cases) {
      const res = await rawHttp(ctx.base, 'POST', '/bookings', headers, body);
      assert.equal(res.status, 400, `${label}: expected 400, got ${res.status} ${res.text}`);
      assert.equal(typeof res.body?.error, 'string');
    }
  });

  it('IV-02: room_id validation (missing, null, string, float, negative, 0, 4, huge, SQLi)', async () => {
    const bad400 = [undefined, null, '1', 'abc', 1.5, -1, 0, 1e20, '1; DROP TABLE bookings'];
    for (const room_id of bad400) {
      const payload = { date: FAR_DATE, start_time: '10:00', booked_by: 'Siva' };
      if (room_id !== undefined) payload.room_id = room_id;
      const res = await api(ctx.base, 'POST', '/bookings', payload);
      assert.equal(res.status, 400, `room_id=${String(room_id)}: expected 400, got ${res.status} ${res.text}`);
    }
    const missing404 = await api(ctx.base, 'POST', '/bookings', {
      room_id: 4,
      date: FAR_DATE,
      start_time: '10:00',
      booked_by: 'Siva',
    });
    assert.equal(missing404.status, 404);
  });

  it('IV-03: date validation (bad formats, invalid calendar dates, leap day 2096 valid vs 2099 invalid)', async () => {
    const invalidDates = [
      undefined,
      '2099-02-30',
      '2099-13-01',
      '15-06-2099',
      '2099/06/15',
      '2099-6-5',
      '',
      null,
      20990615,
      '2099-02-29',
      '2100-02-29',
    ];
    for (const date of invalidDates) {
      const payload = { room_id: 1, start_time: '10:00', booked_by: 'Siva' };
      if (date !== undefined) payload.date = date;
      const res = await api(ctx.base, 'POST', '/bookings', payload);
      assert.equal(res.status, 400, `date=${String(date)}: expected 400, got ${res.status} ${res.text}`);
    }

    const leapOk = await api(ctx.base, 'POST', '/bookings', {
      room_id: 1,
      date: '2096-02-29',
      start_time: '10:00',
      booked_by: 'LeapUser',
    });
    assert.equal(leapOk.status, 201);
  });

  it('IV-04: start_time validation (half-hour, seconds, >24, negative, text, missing colon, null, boundaries)', async () => {
    const invalidTimes = ['10:30', '10:00:00', '25:00', '-1:00', 'abc', '10', null, '08:00', '18:00', '00:00'];
    for (const start_time of invalidTimes) {
      const res = await api(ctx.base, 'POST', '/bookings', {
        room_id: 1,
        date: FAR_DATE,
        start_time,
        booked_by: 'Siva',
      });
      assert.equal(res.status, 400, `start_time=${String(start_time)}: expected 400, got ${res.status} ${res.text}`);
    }

    const lastSlot = await api(ctx.base, 'POST', '/bookings', {
      room_id: 1,
      date: FAR_DATE,
      start_time: '17:00',
      booked_by: 'LastSlot',
    });
    assert.equal(lastSlot.status, 201);
    assert.equal(lastSlot.body.end_time, '18:00');
  });

  it('IV-05: booked_by validation (missing, empty, whitespace, 10k chars, unicode/emoji, HTML/script tags)', async () => {
    for (const bad of [undefined, '', '   \t\n  ', 'a'.repeat(10000)]) {
      const payload = { room_id: 1, date: FAR_DATE, start_time: '10:00' };
      if (bad !== undefined) payload.booked_by = bad;
      const res = await api(ctx.base, 'POST', '/bookings', payload);
      assert.equal(res.status, 400, `booked_by len=${String(bad).length}: expected 400, got ${res.status}`);
    }

    const unicode = await api(ctx.base, 'POST', '/bookings', {
      room_id: 1,
      date: FAR_DATE,
      start_time: '10:00',
      booked_by: 'Siva 🚀 தமிழ் 日本語',
    });
    assert.equal(unicode.status, 201);
    assert.equal(unicode.body.booked_by, 'Siva 🚀 தமிழ் 日本語');

    const xssPayload = "<script>alert('xss')</script>";
    const xss = await api(ctx.base, 'POST', '/bookings', {
      room_id: 2,
      date: FAR_DATE,
      start_time: '10:00',
      booked_by: xssPayload,
    });
    assert.equal(xss.status, 201);
    assert.match(xss.headers.get('content-type') || '', /^application\/json/);
    assert.equal(xss.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(!xss.text.includes('<script>'), `Raw <script> tag must be JSON-escaped in wire response: ${xss.text}`);
    assert.equal(xss.body.booked_by, xssPayload);
  });

  it('IV-06: Extra unknown fields & client-supplied id/status are rejected consistently (400)', async () => {
    const withId = await api(ctx.base, 'POST', '/bookings', {
      room_id: 1,
      date: FAR_DATE,
      start_time: '11:00',
      booked_by: 'Siva',
      id: 999,
    });
    assert.equal(withId.status, 400);

    const withStatus = await api(ctx.base, 'POST', '/bookings', {
      room_id: 1,
      date: FAR_DATE,
      start_time: '11:00',
      booked_by: 'Siva',
      status: 'cancelled',
    });
    assert.equal(withStatus.status, 400);

    const withExtra = await api(ctx.base, 'POST', '/bookings', {
      room_id: 1,
      date: FAR_DATE,
      start_time: '11:00',
      booked_by: 'Siva',
      extraField: 'unexpected',
    });
    assert.equal(withExtra.status, 400);

    const count = ctx.db.prepare('SELECT COUNT(*) AS cnt FROM bookings').get().cnt;
    assert.equal(count, 0);
  });

  it('IV-07: GET /slots with missing/invalid date, bad room_id, room_id=abc, room_id=999', async () => {
    assert.equal((await api(ctx.base, 'GET', '/slots')).status, 400);
    assert.equal((await api(ctx.base, 'GET', '/slots?date=2099-02-30')).status, 400);
    assert.equal((await api(ctx.base, 'GET', `/slots?date=${FAR_DATE}&room_id=abc`)).status, 400);
    assert.equal((await api(ctx.base, 'GET', `/slots?date=${FAR_DATE}&room_id=-1`)).status, 400);
    assert.equal((await api(ctx.base, 'GET', `/slots?date=${FAR_DATE}&room_id=0`)).status, 400);
    assert.equal((await api(ctx.base, 'GET', `/slots?date=${FAR_DATE}&room_id=1.5`)).status, 400);
    assert.equal((await api(ctx.base, 'GET', `/slots?date=${FAR_DATE}&room_id=${'9'.repeat(30)}`)).status, 400);
    assert.equal((await api(ctx.base, 'GET', `/slots?date=${FAR_DATE}&room_id=999`)).status, 404);
  });
});

describe('5. TIME RULES', () => {
  it('TM-01 & TM-02: Slot already started & starting exactly now rejected (400); 1ms before allowed (201)', async (t) => {
    const ctx = await startTestServer(':memory:');
    try {
      const targetNow = new Date(2099, 5, 15, 10, 0, 0, 0).getTime();
      t.mock.timers.enable({ apis: ['Date'], now: targetNow - 1 }); // 09:59:59.999
      const justBefore = await api(ctx.base, 'POST', '/bookings', {
        room_id: 1,
        date: '2099-06-15',
        start_time: '10:00',
        booked_by: 'JustInTime',
      });
      assert.equal(justBefore.status, 201);

      t.mock.timers.setTime(targetNow); // 10:00:00.000 exactly
      const exactNow = await api(ctx.base, 'POST', '/bookings', {
        room_id: 2,
        date: '2099-06-15',
        start_time: '10:00',
        booked_by: 'ExactNow',
      });
      assert.equal(exactNow.status, 400);

      t.mock.timers.setTime(targetNow + 15 * 60 * 1000); // 10:15:00
      const started = await api(ctx.base, 'POST', '/bookings', {
        room_id: 3,
        date: '2099-06-15',
        start_time: '10:00',
        booked_by: 'Late',
      });
      assert.equal(started.status, 400);

      const slots = await api(ctx.base, 'GET', '/slots?date=2099-06-15&room_id=2');
      assert.equal(slots.body.rooms[0].free_slots[0].start_time, '11:00');
      assert.equal(slots.body.rooms[0].free_slots.length, 7);
    } finally {
      t.mock.timers.reset();
      await ctx.close();
    }
  });

  it('TM-03..TM-05: Past dates rejected; very far future works; outside working hours never listed/bookable', async () => {
    const ctx = await startTestServer(':memory:');
    try {
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      assert.equal(
        (await api(ctx.base, 'POST', '/bookings', { room_id: 1, date: '2000-01-01', start_time: '10:00', booked_by: 'Past' })).status,
        400
      );
      assert.equal(
        (await api(ctx.base, 'POST', '/bookings', { room_id: 1, date: yesterday, start_time: '10:00', booked_by: 'Yest' })).status,
        400
      );
      const pastSlots = await api(ctx.base, 'GET', '/slots?date=2000-01-01');
      assert.equal(pastSlots.status, 200);
      pastSlots.body.rooms.forEach((r) => assert.equal(r.free_slots.length, 0));

      const farFuture = await api(ctx.base, 'POST', '/bookings', {
        room_id: 1,
        date: '2999-12-31',
        start_time: '10:00',
        booked_by: 'Future',
      });
      assert.equal(farFuture.status, 201);

      for (const h of ['00:00', '08:00', '18:00', '23:00']) {
        assert.equal(
          (await api(ctx.base, 'POST', '/bookings', { room_id: 1, date: FAR_DATE, start_time: h, booked_by: 'OffHours' })).status,
          400
        );
      }
      const futureSlots = await api(ctx.base, 'GET', `/slots?date=${FAR_DATE}`);
      futureSlots.body.rooms.forEach((r) => {
        const starts = r.free_slots.map((s) => s.start_time);
        assert.ok(!starts.includes('08:00') && !starts.includes('18:00') && !starts.includes('00:00'));
      });
    } finally {
      await ctx.close();
    }
  });

  it('TM-06: Timezone independence (UTC vs Asia/Kolkata), midnight boundary, and both DST transition days', () => {
    const script = `
      const assert = require('node:assert/strict');
      const { createDb } = require(${JSON.stringify(path.join(PROJECT_ROOT, 'src/db.js'))});
      const { createApp } = require(${JSON.stringify(path.join(PROJECT_ROOT, 'src/app.js'))});

      let fakeMs = Date.parse('2099-06-15T18:29:59Z'); // 23:59:59 IST, 18:29:59 UTC
      const RealDate = Date;
      global.Date = class extends RealDate {
        constructor(...a) { super(...(a.length ? a : [fakeMs])); }
        static now() { return fakeMs; }
      };

      async function run() {
        const db = createDb(':memory:');
        const app = createApp(db, { openHour: 0, closeHour: 24 });
        const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
        const base = 'http://127.0.0.1:' + srv.address().port;

        const post = (p, b) => fetch(base + p, { method: 'POST', headers: {'content-type':'application/json'}, body: JSON.stringify(b) });

        // 1. Server TZ=UTC vs Asia/Kolkata does not shift slots on 2099-06-15
        const b1 = await post('/bookings', { room_id: 1, date: '2099-06-15', start_time: '19:00', booked_by: 'TZ' });
        assert.equal(b1.status, 201);
        const booked = await b1.json();
        assert.equal(booked.start_time, '19:00');
        assert.equal(booked.date, '2099-06-15');

        // 2. Midnight transition in server local TZ (UTC): 23:59:59 -> 00:00:00
        fakeMs = Date.parse('2099-06-15T23:59:59Z');
        assert.equal((await post('/bookings', { room_id: 2, date: '2099-06-16', start_time: '00:00', booked_by: 'Mid1' })).status, 201);
        fakeMs = Date.parse('2099-06-16T00:00:00Z');
        assert.equal((await post('/bookings', { room_id: 3, date: '2099-06-16', start_time: '00:00', booked_by: 'Mid2' })).status, 400);

        // 3. DST Spring Forward in America/New_York: 2026-03-08 (01:59 EST -> 03:00 EDT)
        process.env.TZ = 'America/New_York';
        fakeMs = Date.parse('2026-03-08T06:30:00Z'); // 01:30 EST
        assert.equal((await post('/bookings', { room_id: 1, date: '2026-03-08', start_time: '01:00', booked_by: 'DST' })).status, 400);
        assert.equal((await post('/bookings', { room_id: 1, date: '2026-03-08', start_time: '03:00', booked_by: 'DST' })).status, 201);
        fakeMs = Date.parse('2026-03-08T07:00:00Z'); // 03:00 EDT
        assert.equal((await post('/bookings', { room_id: 2, date: '2026-03-08', start_time: '03:00', booked_by: 'DST' })).status, 400);

        // 4. DST Fall Back in America/New_York: 2026-11-01 (01:00 happens twice: 05:00Z EDT & 06:00Z EST)
        fakeMs = Date.parse('2026-11-01T04:59:00Z'); // 00:59 EDT
        assert.equal((await post('/bookings', { room_id: 1, date: '2026-11-01', start_time: '01:00', booked_by: 'FB0' })).status, 201);
        fakeMs = Date.parse('2026-11-01T05:30:00Z'); // 01:30 EDT (first 1 AM)
        assert.equal((await post('/bookings', { room_id: 2, date: '2026-11-01', start_time: '01:00', booked_by: 'FB1' })).status, 400);
        assert.equal((await post('/bookings', { room_id: 2, date: '2026-11-01', start_time: '02:00', booked_by: 'FB1b' })).status, 201);
        fakeMs = Date.parse('2026-11-01T06:30:00Z'); // 01:30 EST (second 1 AM)
        assert.equal((await post('/bookings', { room_id: 3, date: '2026-11-01', start_time: '01:00', booked_by: 'FB2' })).status, 400);
        assert.equal((await post('/bookings', { room_id: 3, date: '2026-11-01', start_time: '02:00', booked_by: 'FB2b' })).status, 201);

        srv.close();
        db.close();
      }
      run().catch((e) => { console.error(e); process.exit(1); });
    `;
    const res = spawnSync(process.execPath, ['-e', script], {
      env: { ...process.env, TZ: 'UTC' },
      encoding: 'utf8',
    });
    assert.equal(res.status, 0, `TZ/DST child failed:\\nstdout: ${res.stdout}\\nstderr: ${res.stderr}`);
  });
});

describe('6. CANCELLATION', () => {
  let ctx;
  before(async () => {
    ctx = await startTestServer(':memory:');
  });
  after(async () => ctx.close());
  beforeEach(() => ctx.resetDb());

  it('CN-01..CN-05: Cancel existing -> 200, twice -> 409, bad/unknown ids -> 400/404, hidden from GETs, DB history kept', async () => {
    const created = await api(ctx.base, 'POST', '/bookings', {
      room_id: 1,
      date: FAR_DATE,
      start_time: '10:00',
      booked_by: 'HistoryUser',
    });
    assert.equal(created.status, 201);
    const id = created.body.id;

    const del1 = await api(ctx.base, 'DELETE', `/bookings/${id}`);
    assert.equal(del1.status, 200);

    const del2 = await api(ctx.base, 'DELETE', `/bookings/${id}`);
    assert.equal(del2.status, 409);

    assert.equal((await api(ctx.base, 'DELETE', '/bookings/99999')).status, 404);
    for (const badId of ['0', '-1', 'abc', '99999999999999999999999999', '1.5', encodeURIComponent('1 OR 1=1')]) {
      const r = await api(ctx.base, 'DELETE', `/bookings/${badId}`);
      assert.ok([400, 404].includes(r.status), `DELETE /bookings/${badId}: expected 400/404, got ${r.status}`);
    }

    const list = await api(ctx.base, 'GET', `/bookings?date=${FAR_DATE}`);
    assert.equal(list.status, 200);
    assert.equal(list.body.length, 0);

    assert.equal((await api(ctx.base, 'GET', `/bookings/${id}`)).status, 404);

    const slots = await api(ctx.base, 'GET', `/slots?date=${FAR_DATE}&room_id=1`);
    assert.ok(slots.body.rooms[0].free_slots.some((s) => s.start_time === '10:00'));

    const dbRow = ctx.db.prepare('SELECT status, cancelled_at FROM bookings WHERE id = ?').get(id);
    assert.equal(dbRow.status, 'cancelled');
    assert.ok(dbRow.cancelled_at);
  });
});

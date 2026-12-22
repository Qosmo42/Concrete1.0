const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createDb } = require('../../src/db');
const { createApp } = require('../../src/app');
const {
  FAR_DATE,
  FAR_DATE_2,
  startTestServer,
  api,
  makeTempDir,
  cleanupDir,
} = require('./helper');

describe('1. HAPPY PATH', () => {
  let ctx;
  before(async () => {
    ctx = await startTestServer(':memory:');
  });
  after(async () => ctx.close());
  beforeEach(() => ctx.resetDb());

  it('HP-01: GET /rooms returns exactly 3 rooms with expected names and ids', async () => {
    const res = await api(ctx.base, 'GET', '/rooms');
    assert.equal(res.status, 200);
    assert.equal(res.body.length, 3);
    assert.deepEqual(res.body, [
      { id: 1, name: 'Room A' },
      { id: 2, name: 'Room B' },
      { id: 3, name: 'Room C' },
    ]);
  });

  it('HP-02: Fresh day shows all 9 slots (09:00-18:00) free for every room', async () => {
    const res = await api(ctx.base, 'GET', `/slots?date=${FAR_DATE}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.date, FAR_DATE);
    assert.equal(res.body.rooms.length, 3);
    for (const r of res.body.rooms) {
      assert.equal(r.free_slots.length, 9);
      assert.equal(r.free_slots[0].start_time, '09:00');
      assert.equal(r.free_slots[0].end_time, '10:00');
      assert.equal(r.free_slots[8].start_time, '17:00');
      assert.equal(r.free_slots[8].end_time, '18:00');
    }
  });

  it('HP-03..HP-06: Book -> 201, disappears only for that room, cancel -> free, rebook works', async () => {
    const created = await api(ctx.base, 'POST', '/bookings', {
      room_id: 2,
      date: FAR_DATE,
      start_time: '14:00',
      booked_by: 'Siva',
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.room_id, 2);
    assert.equal(created.body.room_name, 'Room B');
    assert.equal(created.body.date, FAR_DATE);
    assert.equal(created.body.start_time, '14:00');
    assert.equal(created.body.end_time, '15:00');
    assert.equal(created.body.booked_by, 'Siva');
    assert.ok(Number.isInteger(created.body.id));

    const slotsAfterBook = await api(ctx.base, 'GET', `/slots?date=${FAR_DATE}`);
    const r1 = slotsAfterBook.body.rooms.find((r) => r.room_id === 1);
    const r2 = slotsAfterBook.body.rooms.find((r) => r.room_id === 2);
    const r3 = slotsAfterBook.body.rooms.find((r) => r.room_id === 3);
    assert.equal(r1.free_slots.length, 9);
    assert.equal(r2.free_slots.length, 8);
    assert.ok(!r2.free_slots.some((s) => s.start_time === '14:00'));
    assert.equal(r3.free_slots.length, 9);

    const fetched = await api(ctx.base, 'GET', `/bookings/${created.body.id}`);
    assert.equal(fetched.status, 200);
    assert.equal(fetched.body.id, created.body.id);

    const cancelled = await api(ctx.base, 'DELETE', `/bookings/${created.body.id}`);
    assert.equal(cancelled.status, 200);

    const slotsAfterCancel = await api(ctx.base, 'GET', `/slots?date=${FAR_DATE}&room_id=2`);
    assert.equal(slotsAfterCancel.body.rooms[0].free_slots.length, 9);
    assert.ok(slotsAfterCancel.body.rooms[0].free_slots.some((s) => s.start_time === '14:00'));

    const rebooked = await api(ctx.base, 'POST', '/bookings', {
      room_id: 2,
      date: FAR_DATE,
      start_time: '14:00',
      booked_by: 'Priya',
    });
    assert.equal(rebooked.status, 201);
    assert.notEqual(rebooked.body.id, created.body.id);
    assert.equal(rebooked.body.booked_by, 'Priya');
  });
});

describe('2. DOUBLE BOOKING (core requirement)', () => {
  let ctx;
  before(async () => {
    ctx = await startTestServer(':memory:');
  });
  after(async () => ctx.close());
  beforeEach(() => ctx.resetDb());

  it('DB-01: Same room/date/hour twice -> second gets 409', async () => {
    const first = await api(ctx.base, 'POST', '/bookings', {
      room_id: 1,
      date: FAR_DATE,
      start_time: '10:00',
      booked_by: 'Alice',
    });
    assert.equal(first.status, 201);

    const second = await api(ctx.base, 'POST', '/bookings', {
      room_id: 1,
      date: FAR_DATE,
      start_time: '10:00',
      booked_by: 'Bob',
    });
    assert.equal(second.status, 409);
  });

  it('DB-02 & DB-03: Same hour different room allowed; same room adjacent hours allowed', async () => {
    const a = await api(ctx.base, 'POST', '/bookings', {
      room_id: 1,
      date: FAR_DATE,
      start_time: '10:00',
      booked_by: 'Alice',
    });
    const b = await api(ctx.base, 'POST', '/bookings', {
      room_id: 2,
      date: FAR_DATE,
      start_time: '10:00',
      booked_by: 'Bob',
    });
    const c = await api(ctx.base, 'POST', '/bookings', {
      room_id: 1,
      date: FAR_DATE,
      start_time: '09:00',
      booked_by: 'Carol',
    });
    const d = await api(ctx.base, 'POST', '/bookings', {
      room_id: 1,
      date: FAR_DATE,
      start_time: '11:00',
      booked_by: 'Dave',
    });
    assert.equal(a.status, 201);
    assert.equal(b.status, 201);
    assert.equal(c.status, 201);
    assert.equal(d.status, 201);
  });

  it('DB-04 & DB-05: Same slot written differently ("9:00" vs "09:00", extra whitespace, casing of booked_by) counts as same slot', async () => {
    const first = await api(ctx.base, 'POST', '/bookings', {
      room_id: 1,
      date: FAR_DATE,
      start_time: '09:00',
      booked_by: 'Siva',
    });
    assert.equal(first.status, 201);

    const shortHour = await api(ctx.base, 'POST', '/bookings', {
      room_id: 1,
      date: FAR_DATE,
      start_time: '9:00',
      booked_by: 'SIVA',
    });
    assert.equal(shortHour.status, 409);

    const extraWhitespace = await api(ctx.base, 'POST', '/bookings', {
      room_id: 1,
      date: FAR_DATE,
      start_time: ' 09:00 ',
      booked_by: '  siva  ',
    });
    assert.equal(extraWhitespace.status, 409);

    const trimmedFresh = await api(ctx.base, 'POST', '/bookings', {
      room_id: 1,
      date: FAR_DATE,
      start_time: ' 10:00 ',
      booked_by: '  Alice  ',
    });
    assert.equal(trimmedFresh.status, 201);
    assert.equal(trimmedFresh.body.start_time, '10:00');
    assert.equal(trimmedFresh.body.booked_by, 'Alice');
  });

  it('DB-06: Book -> cancel -> book by someone else -> cancel -> book again works', async () => {
    const b1 = await api(ctx.base, 'POST', '/bookings', {
      room_id: 3,
      date: FAR_DATE,
      start_time: '12:00',
      booked_by: 'User1',
    });
    assert.equal(b1.status, 201);
    assert.equal((await api(ctx.base, 'DELETE', `/bookings/${b1.body.id}`)).status, 200);

    const b2 = await api(ctx.base, 'POST', '/bookings', {
      room_id: 3,
      date: FAR_DATE,
      start_time: '12:00',
      booked_by: 'User2',
    });
    assert.equal(b2.status, 201);
    assert.equal((await api(ctx.base, 'DELETE', `/bookings/${b2.body.id}`)).status, 200);

    const b3 = await api(ctx.base, 'POST', '/bookings', {
      room_id: 3,
      date: FAR_DATE,
      start_time: '12:00',
      booked_by: 'User3',
    });
    assert.equal(b3.status, 201);

    const counts = ctx.db
      .prepare(
        "SELECT status, COUNT(*) AS cnt FROM bookings WHERE room_id = 3 AND date = ? AND hour = 12 GROUP BY status ORDER BY status"
      )
      .all(FAR_DATE);
    assert.deepEqual(counts, [
      { status: 'active', cnt: 1 },
      { status: 'cancelled', cnt: 2 },
    ]);
  });

  it('DB-07 & DB-08: Raw SQL duplicate active INSERT fails with constraint error; duplicate cancelled INSERT allowed', () => {
    const insertRaw = ctx.db.prepare(
      'INSERT INTO bookings (room_id, date, hour, booked_by, status) VALUES (?, ?, ?, ?, ?)'
    );
    insertRaw.run(1, FAR_DATE, 13, 'Raw1', 'active');

    assert.throws(
      () => insertRaw.run(1, FAR_DATE, 13, 'Raw2', 'active'),
      (err) => err.code === 'SQLITE_CONSTRAINT_UNIQUE'
    );

    insertRaw.run(1, FAR_DATE, 13, 'Raw3', 'cancelled');
    insertRaw.run(1, FAR_DATE, 13, 'Raw4', 'cancelled');

    const rows = ctx.db
      .prepare('SELECT status, COUNT(*) AS cnt FROM bookings WHERE room_id = 1 AND date = ? AND hour = 13 GROUP BY status ORDER BY status')
      .all(FAR_DATE);
    assert.deepEqual(rows, [
      { status: 'active', cnt: 1 },
      { status: 'cancelled', cnt: 2 },
    ]);
  });
});

describe('3. CONCURRENCY / RACE CONDITIONS', () => {
  let ctx;
  before(async () => {
    ctx = await startTestServer(':memory:');
  });
  after(async () => ctx.close());
  beforeEach(() => ctx.resetDb());

  it('CC-01: 50 simultaneous POSTs for same slot -> exactly ONE 201, 49x 409, zero 500s, 1 active DB row', async () => {
    const results = await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        api(ctx.base, 'POST', '/bookings', {
          room_id: 1,
          date: FAR_DATE,
          start_time: '15:00',
          booked_by: `racer-${i}`,
        })
      )
    );
    assert.equal(results.filter((r) => r.status === 201).length, 1);
    assert.equal(results.filter((r) => r.status === 409).length, 49);
    assert.equal(results.filter((r) => r.status >= 500).length, 0);

    const active = ctx.db
      .prepare("SELECT COUNT(*) AS cnt FROM bookings WHERE room_id = 1 AND date = ? AND hour = 15 AND status = 'active'")
      .get(FAR_DATE);
    assert.equal(active.cnt, 1);
  });

  it('CC-02: Simultaneous bookings for 50 different slots -> all 50 succeed, no lost writes', async () => {
    const payloads = [];
    for (const date of [FAR_DATE, FAR_DATE_2]) {
      for (const room_id of [1, 2, 3]) {
        for (let h = 9; h < 18; h++) {
          payloads.push({
            room_id,
            date,
            start_time: `${String(h).padStart(2, '0')}:00`,
            booked_by: `user-${date}-${room_id}-${h}`,
          });
        }
      }
    }
    const batch = payloads.slice(0, 50);
    const results = await Promise.all(batch.map((p) => api(ctx.base, 'POST', '/bookings', p)));
    assert.equal(results.filter((r) => r.status === 201).length, 50);
    assert.equal(results.filter((r) => r.status >= 500).length, 0);

    const total = ctx.db.prepare("SELECT COUNT(*) AS cnt FROM bookings WHERE status = 'active'").get();
    assert.equal(total.cnt, 50);
  });

  it('CC-03: Concurrent cancel of same booking x20 -> one 200, 19x 409, zero 500s', async () => {
    const created = await api(ctx.base, 'POST', '/bookings', {
      room_id: 2,
      date: FAR_DATE,
      start_time: '11:00',
      booked_by: 'Canceller',
    });
    assert.equal(created.status, 201);

    const results = await Promise.all(
      Array.from({ length: 20 }, () => api(ctx.base, 'DELETE', `/bookings/${created.body.id}`))
    );
    assert.equal(results.filter((r) => r.status === 200).length, 1);
    assert.equal(results.filter((r) => r.status === 409).length, 19);
    assert.equal(results.filter((r) => r.status >= 500).length, 0);
  });

  it('CC-04 & CC-05: Simultaneous book + cancel and cancel + rebook race -> consistent final state, never 2 active rows, zero 500s', async () => {
    for (let i = 0; i < 10; i++) {
      ctx.resetDb();
      const created = await api(ctx.base, 'POST', '/bookings', {
        room_id: 3,
        date: FAR_DATE,
        start_time: '16:00',
        booked_by: `Init-${i}`,
      });
      assert.equal(created.status, 201);

      const ops = [
        api(ctx.base, 'DELETE', `/bookings/${created.body.id}`),
        ...Array.from({ length: 10 }, (_, j) =>
          api(ctx.base, 'POST', '/bookings', {
            room_id: 3,
            date: FAR_DATE,
            start_time: '16:00',
            booked_by: `Rebook-${i}-${j}`,
          })
        ),
      ];
      const results = await Promise.all(ops);
      assert.equal(results.filter((r) => r.status >= 500).length, 0);
      assert.equal(results[0].status, 200);
      const createdWins = results.slice(1).filter((r) => r.status === 201).length;
      assert.ok(createdWins <= 1, `Expected at most 1 rebook win, got ${createdWins}`);

      const active = ctx.db
        .prepare("SELECT COUNT(*) AS cnt FROM bookings WHERE room_id = 3 AND date = ? AND hour = 16 AND status = 'active'")
        .get(FAR_DATE);
      assert.equal(active.cnt, createdWins);
    }
  });

  it('CC-06: Multi-connection WAL concurrency on file-backed DB (2 app instances racing)', async () => {
    const tmpDir = makeTempDir('room-wal-');
    const dbFile = path.join(tmpDir, 'race.db');
    const db1 = createDb(dbFile);
    const db2 = createDb(dbFile);
    const s1 = await new Promise((r) => {
      const srv = createApp(db1).listen(0, '127.0.0.1', () => r(srv));
    });
    const s2 = await new Promise((r) => {
      const srv = createApp(db2).listen(0, '127.0.0.1', () => r(srv));
    });
    const b1 = `http://127.0.0.1:${s1.address().port}`;
    const b2 = `http://127.0.0.1:${s2.address().port}`;

    try {
      const posts = Array.from({ length: 30 }, (_, i) =>
        api(i % 2 === 0 ? b1 : b2, 'POST', '/bookings', {
          room_id: 1,
          date: FAR_DATE,
          start_time: '17:00',
          booked_by: `multi-${i}`,
        })
      );
      const res = await Promise.all(posts);
      assert.equal(res.filter((r) => r.status >= 500).length, 0, `Unexpected 500s: ${JSON.stringify(res.filter((r) => r.status >= 500))}`);
      assert.equal(res.filter((r) => r.status === 201).length, 1);
      assert.equal(res.filter((r) => r.status === 409).length, 29);

      const winner = res.find((r) => r.status === 201).body;
      const cancels = await Promise.all(
        Array.from({ length: 20 }, (_, i) => api(i % 2 === 0 ? b1 : b2, 'DELETE', `/bookings/${winner.id}`))
      );
      assert.equal(cancels.filter((r) => r.status >= 500).length, 0);
      assert.equal(cancels.filter((r) => r.status === 200).length, 1);
      assert.equal(cancels.filter((r) => r.status === 409).length, 19);
    } finally {
      await new Promise((r) => s1.close(r));
      await new Promise((r) => s2.close(r));
      if (db1.open) db1.close();
      if (db2.open) db2.close();
      cleanupDir(tmpDir);
    }
  });
});

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createDb } = require('../../src/db');
const {
  FAR_DATE,
  PROJECT_ROOT,
  startTestServer,
  api,
  rawHttp,
  makeTempDir,
  cleanupDir,
} = require('./helper');

describe('7. SQL INJECTION & SECURITY', () => {
  let ctx;
  before(async () => {
    ctx = await startTestServer(':memory:');
  });
  after(async () => ctx.close());
  beforeEach(() => ctx.resetDb());

  it('SC-01: SQL injection payloads in params, query strings, and body fields leave DB intact', async () => {
    const payloads = ["' OR 1=1 --", "'; DROP TABLE bookings;--", "' UNION SELECT 1,2,3--", "admin'\u0000--"];
    for (const p of payloads) {
      const enc = encodeURIComponent(p);
      assert.ok([400, 404].includes((await api(ctx.base, 'GET', `/bookings/${enc}`)).status));
      assert.ok([400, 404].includes((await api(ctx.base, 'DELETE', `/bookings/${enc}`)).status));
      assert.equal((await api(ctx.base, 'GET', `/slots?date=${enc}&room_id=${enc}`)).status, 400);
      assert.equal((await api(ctx.base, 'GET', `/bookings?date=${enc}&room_id=${enc}`)).status, 400);
      assert.equal((await api(ctx.base, 'POST', '/bookings', { room_id: p, date: p, start_time: p, booked_by: p })).status, 400);
    }

    const safeText = await api(ctx.base, 'POST', '/bookings', {
      room_id: 1,
      date: FAR_DATE,
      start_time: '09:00',
      booked_by: "'; DROP TABLE bookings;--",
    });
    assert.equal(safeText.status, 201);
    assert.equal(safeText.body.booked_by, "'; DROP TABLE bookings;--");

    const roomsCount = ctx.db.prepare('SELECT COUNT(*) AS cnt FROM rooms').get().cnt;
    const bookingsCount = ctx.db.prepare('SELECT COUNT(*) AS cnt FROM bookings').get().cnt;
    assert.equal(roomsCount, 3);
    assert.equal(bookingsCount, 1);
  });

  it('SC-02: All SQL queries in src/ are parameterized (no string interpolation/concatenation)', () => {
    const files = fs.readdirSync(path.join(PROJECT_ROOT, 'src')).map((f) => path.join(PROJECT_ROOT, 'src', f));
    for (const file of files) {
      const src = fs.readFileSync(file, 'utf8');
      const prepareCalls = src.match(/db\.(prepare|exec)\([\s\S]*?\)/g) || [];
      for (const call of prepareCalls) {
        assert.ok(!/\$\{/.test(call), `Template interpolation in SQL in ${file}: ${call}`);
        assert.ok(!/(['"`])\s*\+\s*\w/.test(call), `String concatenation in SQL in ${file}: ${call}`);
      }
    }
  });

  it('SC-03: Oversized JSON body (>100kb) returns 413 (not 500)', async () => {
    const res = await api(ctx.base, 'POST', '/bookings', {
      room_id: 1,
      date: FAR_DATE,
      start_time: '10:00',
      booked_by: 'a'.repeat(200_000),
    });
    assert.equal(res.status, 413);
    assert.equal(typeof res.body?.error, 'string');
  });

  it('SC-04: Prototype pollution payloads leave Object.prototype untouched', async () => {
    const r1 = await rawHttp(
      ctx.base,
      'POST',
      '/bookings',
      { 'content-type': 'application/json' },
      '{"room_id":1,"date":"2099-06-15","start_time":"10:00","booked_by":"siva","__proto__":{"polluted":true}}'
    );
    const r2 = await rawHttp(
      ctx.base,
      'POST',
      '/bookings',
      { 'content-type': 'application/json' },
      '{"room_id":1,"date":"2099-06-15","start_time":"11:00","booked_by":"siva","constructor":{"prototype":{"polluted2":true}}}'
    );
    assert.ok(r1.status < 500);
    assert.ok(r2.status < 500);
    assert.equal(({}).polluted, undefined);
    assert.equal(({}).polluted2, undefined);
  });

  it('SC-05: Error responses (including malformed URL encoding) never return 500 or leak stack/SQL internals', async () => {
    const probes = [
      () => rawHttp(ctx.base, 'GET', '/bookings/%E0%A4%A'),
      () => rawHttp(ctx.base, 'POST', '/bookings', { 'content-type': 'application/json' }, '{bad'),
      () => rawHttp(ctx.base, 'GET', '/slots?date=bad'),
      () => rawHttp(ctx.base, 'DELETE', '/bookings/99999'),
    ];
    for (const send of probes) {
      const res = await send();
      assert.ok(res.status >= 400 && res.status < 500, `Expected 4xx, got ${res.status} ${res.text}`);
      assert.ok(!/SQLITE_|at\s+\w+\s+\(|node_modules/.test(res.text), `Error leaked internals: ${res.text}`);
    }
  });
});

describe('8. HTTP BEHAVIOUR', () => {
  let ctx;
  before(async () => {
    ctx = await startTestServer(':memory:');
  });
  after(async () => ctx.close());
  beforeEach(() => ctx.resetDb());

  it('HT-01..HT-03: Unknown route 404 JSON; wrong method 404/405; consistent JSON error shape', async () => {
    const unk = await api(ctx.base, 'GET', '/does-not-exist');
    assert.equal(unk.status, 404);
    assert.equal(typeof unk.body?.error, 'string');
    assert.match(unk.headers.get('content-type') || '', /^application\/json/);

    for (const [m, p] of [
      ['PUT', '/bookings'],
      ['PATCH', '/bookings/1'],
      ['POST', '/rooms'],
      ['DELETE', '/slots'],
      ['POST', '/health'],
    ]) {
      const r = await api(ctx.base, m, p);
      assert.ok([404, 405].includes(r.status), `${m} ${p}: expected 404/405, got ${r.status}`);
      assert.equal(typeof r.body?.error, 'string');
    }
  });

  it('HT-04: Trailing slashes, uppercase paths, duplicate query params, array-style query params', async () => {
    assert.equal((await api(ctx.base, 'GET', '/rooms/')).status, 200);
    assert.equal((await api(ctx.base, 'GET', '/ROOMS')).status, 200);
    assert.equal((await api(ctx.base, 'GET', `/SLOTS?date=${FAR_DATE}`)).status, 200);

    // Duplicate query params
    assert.equal((await api(ctx.base, 'GET', `/slots?date=${FAR_DATE}&date=2099-06-16`)).status, 400);
    assert.equal((await api(ctx.base, 'GET', `/slots?date=${FAR_DATE}&room_id=1&room_id=2`)).status, 400);
    assert.equal((await api(ctx.base, 'GET', `/bookings?date=${FAR_DATE}&date=2099-06-16`)).status, 400);
    assert.equal((await api(ctx.base, 'GET', `/bookings?room_id=1&room_id=2`)).status, 400);

    // Array-style query params
    assert.equal((await api(ctx.base, 'GET', `/slots?date[]=${FAR_DATE}`)).status, 400);
    assert.equal((await api(ctx.base, 'GET', `/slots?date=${FAR_DATE}&room_id[]=1`)).status, 400);
    assert.equal((await api(ctx.base, 'GET', `/bookings?date[]=${FAR_DATE}`)).status, 400);
    assert.equal((await api(ctx.base, 'GET', `/bookings?room_id[]=1`)).status, 400);
  });
});

describe('9. DATABASE INTEGRITY & PERSISTENCE', () => {
  it('DI-01..DI-03, DI-05..DI-07: Constraints, FK, idempotent seed, schema/indexes, rollback, EXPLAIN uses index', () => {
    const tmpDir = makeTempDir('room-di-');
    const dbFile = path.join(tmpDir, 'integrity.db');
    let db = createDb(dbFile);
    try {
      // DI-01: CHECK constraints
      const ins = db.prepare('INSERT INTO bookings (room_id, date, hour, booked_by, status) VALUES (?, ?, ?, ?, ?)');
      assert.throws(() => ins.run(1, FAR_DATE, -1, 'a', 'active'), (e) => e.code === 'SQLITE_CONSTRAINT_CHECK');
      assert.throws(() => ins.run(1, FAR_DATE, 24, 'a', 'active'), (e) => e.code === 'SQLITE_CONSTRAINT_CHECK');
      assert.throws(() => ins.run(1, FAR_DATE, 10, 'a', 'pending'), (e) => e.code === 'SQLITE_CONSTRAINT_CHECK');
      assert.throws(() => ins.run(1, FAR_DATE, 10, '   ', 'active'), (e) => e.code === 'SQLITE_CONSTRAINT_CHECK');

      // DI-02: Foreign key
      assert.throws(() => ins.run(999, FAR_DATE, 10, 'a', 'active'), (e) => e.code === 'SQLITE_CONSTRAINT_FOREIGNKEY');

      // DI-03: Idempotent seed
      db.close();
      db = createDb(dbFile);
      assert.equal(db.prepare('SELECT COUNT(*) AS cnt FROM rooms').get().cnt, 3);

      // DI-05: Schema & indexes
      const objects = db
        .prepare("SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY type, name")
        .all();
      assert.ok(objects.some((o) => o.type === 'table' && o.name === 'rooms'));
      assert.ok(objects.some((o) => o.type === 'table' && o.name === 'bookings'));
      assert.ok(objects.some((o) => o.type === 'index' && o.name === 'uniq_active_slot'));

      // DI-06: Failed transaction rollback leaves zero orphan rows
      const insAfterReopen = db.prepare('INSERT INTO bookings (room_id, date, hour, booked_by, status) VALUES (?, ?, ?, ?, ?)');
      const beforeCount = db.prepare('SELECT COUNT(*) AS cnt FROM bookings').get().cnt;
      const txn = db.transaction(() => {
        insAfterReopen.run(1, FAR_DATE, 10, 'TxnUser', 'active');
        insAfterReopen.run(999, FAR_DATE, 11, 'BadFK', 'active');
      });
      assert.throws(() => txn(), (e) => e.code === 'SQLITE_CONSTRAINT_FOREIGNKEY');
      const afterCount = db.prepare('SELECT COUNT(*) AS cnt FROM bookings').get().cnt;
      assert.equal(afterCount, beforeCount);

      // DI-07: EXPLAIN QUERY PLAN on slot query uses SEARCH with index on date
      const plan = db
        .prepare("EXPLAIN QUERY PLAN SELECT room_id, hour, id, booked_by FROM bookings WHERE date = ? AND status = 'active'")
        .all(FAR_DATE);
      const details = plan.map((p) => p.detail).join(' | ');
      assert.match(details, /SEARCH bookings USING (?:COVERING )?INDEX .*date=\?/i, `Expected SEARCH index lookup, got: ${details}`);
    } finally {
      if (db.open) db.close();
      cleanupDir(tmpDir);
    }
  });

  it('DI-04: Persistence across full server + DB shutdown and restart', async () => {
    const tmpDir = makeTempDir('room-persist-');
    const dbFile = path.join(tmpDir, 'persist.db');

    const startProc = (port) =>
      new Promise((resolve, reject) => {
        const child = spawn(process.execPath, ['src/server.js'], {
          cwd: PROJECT_ROOT,
          env: { ...process.env, PORT: String(port), DB_FILE: dbFile },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        let out = '';
        const timer = setTimeout(() => reject(new Error(`Server start timeout: ${out}`)), 5000);
        child.stdout.on('data', (d) => {
          out += d.toString();
          if (out.includes('listening')) {
            clearTimeout(timer);
            resolve(child);
          }
        });
        child.stderr.on('data', (d) => {
          out += d.toString();
        });
      });

    const getFreePort = async () => {
      const s = await startTestServer(':memory:');
      const p = s.server.address().port;
      await s.close();
      return p;
    };

    try {
      const port1 = await getFreePort();
      const child1 = await startProc(port1);
      const base1 = `http://127.0.0.1:${port1}`;
      const booked = await api(base1, 'POST', '/bookings', {
        room_id: 1,
        date: FAR_DATE,
        start_time: '12:00',
        booked_by: 'PersistUser',
      });
      assert.equal(booked.status, 201);
      child1.kill();
      await new Promise((r) => child1.once('exit', r));

      const port2 = await getFreePort();
      const child2 = await startProc(port2);
      const base2 = `http://127.0.0.1:${port2}`;
      const fetched = await api(base2, 'GET', `/bookings/${booked.body.id}`);
      assert.equal(fetched.status, 200);
      assert.equal(fetched.body.booked_by, 'PersistUser');

      const slots = await api(base2, 'GET', `/slots?date=${FAR_DATE}&room_id=1`);
      assert.ok(!slots.body.rooms[0].free_slots.some((s) => s.start_time === '12:00'));

      child2.kill();
      await new Promise((r) => child2.once('exit', r));
    } finally {
      cleanupDir(tmpDir);
    }
  });
});

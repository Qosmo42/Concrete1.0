const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createDb } = require('../../src/db');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sql-proofs-'));
const dbFile = path.join(tmpDir, 'proof.db');
let db = createDb(dbFile);

const results = [];
function proof(id, sql, expected, fn) {
  try {
    const actual = fn();
    results.push({ id, sql, expected, actual: JSON.stringify(actual), status: 'PASS' });
  } catch (err) {
    results.push({ id, sql, expected, actual: `${err.code || err.name}: ${err.message}`, status: 'FAIL' });
  }
}

proof('SQL-01', "SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL", 'rooms, bookings, uniq_active_slot, idx_bookings_date_active', () => {
  const rows = db.prepare("SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY type, name").all();
  assert.ok(rows.some((r) => r.name === 'rooms'));
  assert.ok(rows.some((r) => r.name === 'bookings'));
  assert.ok(rows.some((r) => r.name === 'uniq_active_slot'));
  assert.ok(rows.some((r) => r.name === 'idx_bookings_date_active'));
  return rows.map((r) => `${r.type}:${r.name}`);
});

proof('SQL-02', 'SELECT COUNT(*) AS cnt FROM rooms (after 2x createDb)', '3 rooms idempotent', () => {
  db.close();
  db = createDb(dbFile);
  const cnt = db.prepare('SELECT COUNT(*) AS cnt FROM rooms').get().cnt;
  assert.equal(cnt, 3);
  return { rooms: db.prepare('SELECT id, name FROM rooms ORDER BY id').all(), count: cnt };
});

proof('SQL-03', "INSERT duplicate active slot (1, '2099-06-15', 10, 'A', 'active')", 'SQLITE_CONSTRAINT_UNIQUE on 2nd insert', () => {
  const ins = db.prepare('INSERT INTO bookings (room_id, date, hour, booked_by, status) VALUES (?, ?, ?, ?, ?)');
  ins.run(1, '2099-06-15', 10, 'A', 'active');
  let errCode = null;
  try {
    ins.run(1, '2099-06-15', 10, 'B', 'active');
  } catch (e) {
    errCode = e.code;
  }
  assert.equal(errCode, 'SQLITE_CONSTRAINT_UNIQUE');
  return { secondInsertError: errCode };
});

proof('SQL-04', "INSERT duplicate cancelled rows for same slot (1, '2099-06-15', 10, 'C', 'cancelled')", 'Allowed alongside active row', () => {
  const ins = db.prepare('INSERT INTO bookings (room_id, date, hour, booked_by, status) VALUES (?, ?, ?, ?, ?)');
  ins.run(1, '2099-06-15', 10, 'C', 'cancelled');
  ins.run(1, '2099-06-15', 10, 'D', 'cancelled');
  return db.prepare("SELECT status, COUNT(*) AS cnt FROM bookings WHERE room_id = 1 AND date = '2099-06-15' AND hour = 10 GROUP BY status ORDER BY status").all();
});

proof('SQL-05', "CHECK constraints (hour=-1, hour=24, status='pending', booked_by='   ')", 'All fail with SQLITE_CONSTRAINT_CHECK', () => {
  const ins = db.prepare('INSERT INTO bookings (room_id, date, hour, booked_by, status) VALUES (?, ?, ?, ?, ?)');
  const errors = [];
  for (const args of [
    [1, '2099-06-15', -1, 'u', 'active'],
    [1, '2099-06-15', 24, 'u', 'active'],
    [1, '2099-06-15', 11, 'u', 'pending'],
    [1, '2099-06-15', 11, '   ', 'active'],
  ]) {
    let code = null;
    try {
      ins.run(...args);
    } catch (e) {
      code = e.code;
    }
    assert.equal(code, 'SQLITE_CONSTRAINT_CHECK', `Expected SQLITE_CONSTRAINT_CHECK for ${JSON.stringify(args)}, got ${code}`);
    errors.push({ args, code });
  }
  return errors;
});

proof('SQL-06', "FOREIGN KEY constraint (room_id=999)", 'SQLITE_CONSTRAINT_FOREIGNKEY', () => {
  let code = null;
  try {
    db.prepare('INSERT INTO bookings (room_id, date, hour, booked_by) VALUES (999, ?, 12, ?)').run('2099-06-15', 'u');
  } catch (e) {
    code = e.code;
  }
  assert.equal(code, 'SQLITE_CONSTRAINT_FOREIGNKEY');
  return { error: code };
});

proof('SQL-07', "ROLLBACK on failed multi-row transaction", 'Zero orphan rows left', () => {
  const before = db.prepare('SELECT COUNT(*) AS cnt FROM bookings').get().cnt;
  const txn = db.transaction(() => {
    db.prepare('INSERT INTO bookings (room_id, date, hour, booked_by) VALUES (2, ?, 12, ?)').run('2099-06-15', 'txn');
    db.prepare('INSERT INTO bookings (room_id, date, hour, booked_by) VALUES (999, ?, 13, ?)').run('2099-06-15', 'bad');
  });
  let code = null;
  try {
    txn();
  } catch (e) {
    code = e.code;
  }
  const after = db.prepare('SELECT COUNT(*) AS cnt FROM bookings').get().cnt;
  assert.equal(after, before);
  return { before, after, error: code };
});

proof('SQL-08', "EXPLAIN QUERY PLAN SELECT room_id, hour, id, booked_by FROM bookings WHERE date = ? AND status = 'active'", 'Uses SEARCH index on date', () => {
  const plan = db.prepare("EXPLAIN QUERY PLAN SELECT room_id, hour, id, booked_by FROM bookings WHERE date = ? AND status = 'active'").all('2099-06-15');
  assert.match(plan.map((p) => p.detail).join(' '), /SEARCH bookings USING (?:COVERING )?INDEX .*date=\?/i);
  return plan;
});

if (db.open) db.close();
fs.rmSync(tmpDir, { recursive: true, force: true });

console.log(JSON.stringify(results, null, 2));
if (results.some((r) => r.status === 'FAIL')) process.exit(1);

const Database = require('better-sqlite3');

const ROOMS = ['Room A', 'Room B', 'Room C'];

function createDb(file = ':memory:') {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS rooms (
      id   INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      room_id    INTEGER NOT NULL REFERENCES rooms(id),
      date       TEXT    NOT NULL CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
      hour       INTEGER NOT NULL CHECK (hour BETWEEN 0 AND 23), -- slot start hour
      booked_by  TEXT    NOT NULL CHECK (length(trim(booked_by)) > 0),
      status     TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
      created_at TEXT    NOT NULL DEFAULT (datetime('now')),
      cancelled_at TEXT
    );

    -- The double-booking guard. The database itself refuses a second ACTIVE
    -- booking for the same room/date/hour, so it holds even under concurrent
    -- requests. Cancelled rows are kept for history and free the slot again.
    CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_slot
      ON bookings (room_id, date, hour) WHERE status = 'active';

    -- Covering index for date-scoped active slot lookups in GET /slots and GET /bookings.
    CREATE INDEX IF NOT EXISTS idx_bookings_date_active
      ON bookings (date, room_id, hour) WHERE status = 'active';
  `);

  const insert = db.prepare('INSERT OR IGNORE INTO rooms (id, name) VALUES (?, ?)');
  ROOMS.forEach((name, i) => insert.run(i + 1, name));
  return db;
}

module.exports = { createDb, ROOMS };

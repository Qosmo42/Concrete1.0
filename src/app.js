const express = require('express');

const pad = (n) => String(n).padStart(2, '0');
const hourLabel = (h) => `${pad(h)}:00`;
const MAX_BOOKED_BY_LENGTH = 100;
const ALLOWED_BOOKING_FIELDS = new Set(['room_id', 'date', 'start_time', 'booked_by']);

class DatabaseUnavailableError extends Error {
  constructor(message = 'Database unavailable') {
    super(message);
    this.status = 503;
  }
}

function prepareStatements(db) {
  return {
    health: db.prepare('SELECT 1'),
    rooms: db.prepare('SELECT id, name FROM rooms ORDER BY id'),
    room: db.prepare('SELECT id, name FROM rooms WHERE id = ?'),
    activeForDate: db.prepare(
      "SELECT room_id, hour, id, booked_by FROM bookings WHERE date = ? AND status = 'active'"
    ),
    insert: db.prepare(
      'INSERT INTO bookings (room_id, date, hour, booked_by) VALUES (?, ?, ?, ?)'
    ),
    byId: db.prepare(
      `SELECT b.id, b.room_id, r.name AS room_name, b.date, b.hour, b.booked_by, b.status
       FROM bookings b JOIN rooms r ON r.id = b.room_id WHERE b.id = ?`
    ),
    list: db.prepare(
      `SELECT b.id, b.room_id, r.name AS room_name, b.date, b.hour, b.booked_by
       FROM bookings b JOIN rooms r ON r.id = b.room_id
       WHERE b.status = 'active' AND (@date IS NULL OR b.date = @date) AND (@room IS NULL OR b.room_id = @room)
       ORDER BY b.date, b.hour, b.room_id`
    ),
    cancel: db.prepare(
      "UPDATE bookings SET status = 'cancelled', cancelled_at = datetime('now') WHERE id = ? AND status = 'active'"
    ),
  };
}

function createApp(dbOrProvider, opts = {}) {
  const openHour = opts.openHour ?? 9;    // first slot starts 09:00
  const closeHour = opts.closeHour ?? 18; // last slot ends 18:00
  const allowPast = opts.allowPast ?? false;
  const nowFn = opts.now ?? (() => new Date());
  const getDbInstance = typeof dbOrProvider === 'function' ? dbOrProvider : () => dbOrProvider;

  const stmtCache = new WeakMap();
  const getContext = () => {
    let db;
    try {
      db = getDbInstance();
    } catch {
      throw new DatabaseUnavailableError();
    }
    if (!db || !db.open) throw new DatabaseUnavailableError();
    let q = stmtCache.get(db);
    if (!q) {
      q = prepareStatements(db);
      stmtCache.set(db, q);
    }
    return { db, q };
  };

  const app = express();
  app.disable('x-powered-by');
  app.set('json escape', true);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });
  app.use(express.json());

  const fail = (res, status, message) => res.status(status).json({ error: message });

  const isValidDate = (s) => {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  };

  // Positive safe integer (from body number or route/query string)
  const parsePositiveInt = (val) => {
    if (typeof val === 'number') {
      return Number.isSafeInteger(val) && val >= 1 ? val : null;
    }
    if (typeof val === 'string' && /^[1-9]\d*$/.test(val)) {
      const n = Number(val);
      return Number.isSafeInteger(n) ? n : null;
    }
    return null;
  };

  // Reject array-style query keys like ?date[]=... or ?room_id[0]=...
  const hasMalformedQueryKeys = (query) =>
    Object.keys(query).some((k) => k.includes('[') || k.includes(']'));

  // "HH:00" or "H:00" (with optional surrounding whitespace) -> hour 0..23, otherwise null
  const parseStart = (s) => {
    if (typeof s !== 'string') return null;
    const m = /^(\d{1,2}):00$/.exec(s.trim());
    if (!m) return null;
    const h = Number(m[1]);
    return h >= 0 && h <= 23 ? h : null;
  };

  const isPast = (date, hour) => {
    const now = nowFn();
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    if (date < today) return true;
    if (date > today) return false;
    return hour <= now.getHours();
  };

  const toBooking = (b) => ({
    id: b.id,
    room_id: b.room_id,
    room_name: b.room_name,
    date: b.date,
    start_time: hourLabel(b.hour),
    end_time: hourLabel(b.hour + 1),
    booked_by: b.booked_by,
  });

  const methodNotAllowed = (allow) => (_req, res) => {
    res.setHeader('Allow', allow);
    return fail(res, 405, 'Method not allowed');
  };

  app.get('/health', (_req, res) => {
    try {
      const { q } = getContext();
      q.health.get();
      return res.json({ status: 'ok' });
    } catch {
      return fail(res, 503, 'Database unavailable');
    }
  });
  app.all('/health', methodNotAllowed('GET, HEAD'));

  app.get('/rooms', (_req, res) => {
    const { q } = getContext();
    res.json(q.rooms.all());
  });
  app.all('/rooms', methodNotAllowed('GET, HEAD'));

  // GET /slots?date=YYYY-MM-DD[&room_id=1] -> free slots per room
  app.get('/slots', (req, res) => {
    if (hasMalformedQueryKeys(req.query)) {
      return fail(res, 400, 'Malformed query parameter');
    }
    const { date, room_id } = req.query;
    if (!isValidDate(date)) return fail(res, 400, 'Query param "date" is required, format YYYY-MM-DD');

    const { q } = getContext();
    let rooms;
    if (room_id !== undefined) {
      const parsedRoomId = typeof room_id === 'string' ? parsePositiveInt(room_id) : null;
      if (parsedRoomId === null) return fail(res, 400, '"room_id" must be a positive integer');
      const room = q.room.get(parsedRoomId);
      if (!room) return fail(res, 404, `Room ${parsedRoomId} not found`);
      rooms = [room];
    } else {
      rooms = q.rooms.all();
    }

    const taken = new Set(q.activeForDate.all(date).map((b) => `${b.room_id}:${b.hour}`));
    const result = rooms.map((room) => {
      const free_slots = [];
      for (let h = openHour; h < closeHour; h++) {
        if (taken.has(`${room.id}:${h}`)) continue;
        if (!allowPast && isPast(date, h)) continue;
        free_slots.push({ start_time: hourLabel(h), end_time: hourLabel(h + 1) });
      }
      return { room_id: room.id, room_name: room.name, free_slots };
    });
    res.json({ date, rooms: result });
  });
  app.all('/slots', methodNotAllowed('GET, HEAD'));

  // POST /bookings { room_id, date, start_time, booked_by }
  app.post('/bookings', (req, res) => {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return fail(res, 400, 'Request body must be a JSON object');
    }

    const unexpected = Object.keys(req.body).filter((k) => !ALLOWED_BOOKING_FIELDS.has(k));
    if (unexpected.length > 0) {
      return fail(res, 400, `Unexpected field(s): ${unexpected.join(', ')}`);
    }

    const { room_id, date, start_time, booked_by } = req.body;

    if (typeof room_id !== 'number' || parsePositiveInt(room_id) === null) {
      return fail(res, 400, '"room_id" must be a positive integer');
    }
    if (!isValidDate(date)) return fail(res, 400, '"date" must be a valid date, format YYYY-MM-DD');
    const hour = parseStart(start_time);
    if (hour === null) return fail(res, 400, '"start_time" must be on the hour, e.g. "14:00"');
    if (typeof booked_by !== 'string' || !booked_by.trim()) {
      return fail(res, 400, '"booked_by" is required (non-empty string)');
    }
    const trimmedBookedBy = booked_by.trim();
    if (trimmedBookedBy.length > MAX_BOOKED_BY_LENGTH) {
      return fail(res, 400, `"booked_by" must be at most ${MAX_BOOKED_BY_LENGTH} characters`);
    }
    if (hour < openHour || hour >= closeHour) {
      return fail(res, 400, `Slots run ${hourLabel(openHour)}-${hourLabel(closeHour)}; start_time must be between ${hourLabel(openHour)} and ${hourLabel(closeHour - 1)}`);
    }

    const { q } = getContext();
    if (!q.room.get(room_id)) return fail(res, 404, `Room ${room_id} not found`);
    if (!allowPast && isPast(date, hour)) return fail(res, 400, 'Cannot book a slot that has already started');

    try {
      const info = q.insert.run(room_id, date, hour, trimmedBookedBy);
      return res.status(201).json(toBooking(q.byId.get(info.lastInsertRowid)));
    } catch (err) {
      if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        return fail(res, 409, 'That slot is already booked');
      }
      throw err;
    }
  });

  // GET /bookings?date=YYYY-MM-DD&room_id=1  (both optional)
  app.get('/bookings', (req, res) => {
    if (hasMalformedQueryKeys(req.query)) {
      return fail(res, 400, 'Malformed query parameter');
    }
    const { date, room_id } = req.query;
    if (date !== undefined && !isValidDate(date)) return fail(res, 400, '"date" must be YYYY-MM-DD');

    let parsedRoomId = null;
    if (room_id !== undefined) {
      parsedRoomId = typeof room_id === 'string' ? parsePositiveInt(room_id) : null;
      if (parsedRoomId === null) return fail(res, 400, '"room_id" must be a positive integer');
    }

    const { q } = getContext();
    const rows = q.list.all({ date: date ?? null, room: parsedRoomId });
    res.json(rows.map(toBooking));
  });
  app.all('/bookings', methodNotAllowed('GET, HEAD, POST'));

  app.get('/bookings/:id', (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (id === null) return fail(res, 400, 'Booking id must be a positive integer');
    const { q } = getContext();
    const b = q.byId.get(id);
    if (!b || b.status !== 'active') return fail(res, 404, 'Booking not found');
    res.json(toBooking(b));
  });

  // DELETE /bookings/:id  -> cancels, slot becomes free again
  app.delete('/bookings/:id', (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (id === null) return fail(res, 400, 'Booking id must be a positive integer');

    const { db, q } = getContext();
    const outcome = db.transaction(() => {
      const existing = q.byId.get(id);
      if (!existing) return { status: 404, error: 'Booking not found' };
      if (existing.status === 'cancelled') return { status: 409, error: 'Booking is already cancelled' };
      const info = q.cancel.run(id);
      if (info.changes === 0) return { status: 409, error: 'Booking is already cancelled' };
      return { status: 200, booking: existing };
    })();

    if (outcome.status !== 200) return fail(res, outcome.status, outcome.error);
    res.json({ message: 'Booking cancelled', booking: toBooking(outcome.booking) });
  });
  app.all('/bookings/:id', methodNotAllowed('GET, HEAD, DELETE'));

  app.use((_req, res) => fail(res, 404, 'Route not found'));

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.too.large' || err.status === 413) {
      return fail(res, 413, 'Request body too large');
    }
    if (err.type === 'entity.parse.failed') {
      return fail(res, 400, 'Invalid JSON body');
    }
    if (err instanceof URIError || err.status === 400 || err.statusCode === 400) {
      return fail(res, 400, 'Malformed request');
    }
    if (err instanceof DatabaseUnavailableError || !getDbInstance()?.open) {
      return fail(res, 503, 'Database unavailable');
    }
    console.error(err);
    return fail(res, 500, 'Internal server error');
  });

  return app;
}

module.exports = { createApp, DatabaseUnavailableError };

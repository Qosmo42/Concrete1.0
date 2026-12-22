import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { BOOKS } from "./src/js/data.js";

/**
 * Opens (and initializes/seeds if empty) the SQLite database.
 * @param {string} dbPath
 * @returns {DatabaseSync}
 */
export function openDatabase(dbPath) {
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS books (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      t TEXT NOT NULL,
      a TEXT NOT NULL,
      c TEXT NOT NULL,
      p INTEGER NOT NULL,
      s INTEGER NOT NULL,
      c1 TEXT NOT NULL,
      pub TEXT DEFAULT '',
      pages INTEGER DEFAULT 0,
      year INTEGER DEFAULT 2024,
      d TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS bookings (
      code TEXT PRIMARY KEY,
      delivery_type TEXT NOT NULL DEFAULT 'pickup',
      store INTEGER NOT NULL DEFAULT 0,
      date TEXT DEFAULT '',
      slot TEXT DEFAULT '',
      address TEXT DEFAULT '',
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT DEFAULT '',
      note TEXT DEFAULT '',
      voucher_code TEXT DEFAULT '',
      subtotal INTEGER NOT NULL DEFAULT 0,
      discount INTEGER NOT NULL DEFAULT 0,
      shipping_fee INTEGER NOT NULL DEFAULT 0,
      total INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS booking_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_code TEXT NOT NULL REFERENCES bookings(code) ON DELETE CASCADE,
      book_id INTEGER NOT NULL REFERENCES books(id),
      qty INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      author TEXT NOT NULL,
      rating INTEGER NOT NULL,
      comment TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS newsletter (
      email TEXT PRIMARY KEY,
      created_at TEXT NOT NULL
    );
  `);

  const countRow = db.prepare("SELECT COUNT(*) AS cnt FROM books").get();
  if (countRow.cnt === 0) {
    const insertBookStmt = db.prepare(
      "INSERT INTO books (id, t, a, c, p, s, c1, pub, pages, year, d) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    );
    const insertReviewStmt = db.prepare(
      "INSERT INTO reviews (book_id, author, rating, comment, created_at) VALUES (?, ?, ?, ?, ?)"
    );

    db.exec("BEGIN");
    try {
      for (const b of BOOKS) {
        insertBookStmt.run(b.id, b.t, b.a, b.c, b.p, b.s, b.c1, b.pub || "", b.pages || 0, b.year || 2024, b.d || "");
      }
      insertReviewStmt.run(1, "Minh Anh", 5, "Sách in đẹp, đặt giữ chỗ xong đến quầy nhận rất nhanh.", "2026-12-01T09:00:00.000Z");
      insertReviewStmt.run(3, "Quốc Bảo", 5, "Cuốn sách rất đáng đọc để hiểu lịch sử nhân loại.", "2026-12-05T14:30:00.000Z");
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

  return db;
}

export function getAllBooks(db) {
  return db.prepare("SELECT * FROM books ORDER BY id ASC").all().map((row) => ({ ...row }));
}

export function getReviewsByBookId(db, bookId) {
  return db
    .prepare("SELECT author, rating, comment, created_at AS createdAt FROM reviews WHERE book_id = ? ORDER BY id DESC")
    .all(bookId)
    .map((row) => ({ ...row }));
}

export function getAllReviewsMap(db) {
  const rows = db
    .prepare("SELECT book_id, author, rating, comment, created_at AS createdAt FROM reviews ORDER BY id DESC")
    .all();
  const map = {};
  for (const r of rows) {
    if (!map[r.book_id]) map[r.book_id] = [];
    map[r.book_id].push({ author: r.author, rating: r.rating, comment: r.comment, createdAt: r.createdAt });
  }
  return map;
}

export function getAllBookings(db) {
  const rows = db.prepare("SELECT * FROM bookings ORDER BY created_at ASC").all();
  const itemsStmt = db.prepare("SELECT book_id AS id, qty FROM booking_items WHERE booking_code = ?");
  return rows.map((r) => ({
    code: r.code,
    deliveryType: r.delivery_type,
    store: r.store,
    date: r.date,
    slot: r.slot,
    address: r.address,
    name: r.name,
    phone: r.phone,
    email: r.email,
    note: r.note,
    voucherCode: r.voucher_code,
    subtotal: r.subtotal,
    discount: r.discount,
    shippingFee: r.shipping_fee,
    total: r.total,
    status: r.status,
    createdAt: r.created_at,
    items: itemsStmt.all(r.code).map((it) => ({ id: it.id, qty: it.qty }))
  }));
}

export function insertBooking(db, booking) {
  const insertBk = db.prepare(`
    INSERT INTO bookings (
      code, delivery_type, store, date, slot, address,
      name, phone, email, note, voucher_code,
      subtotal, discount, shipping_fee, total, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertItem = db.prepare("INSERT INTO booking_items (booking_code, book_id, qty) VALUES (?, ?, ?)");

  db.exec("BEGIN");
  try {
    insertBk.run(
      booking.code,
      booking.deliveryType,
      booking.store,
      booking.date,
      booking.slot,
      booking.address,
      booking.name,
      booking.phone,
      booking.email,
      booking.note,
      booking.voucherCode,
      booking.subtotal,
      booking.discount,
      booking.shippingFee,
      booking.total,
      booking.status,
      booking.createdAt
    );
    for (const item of booking.items) {
      insertItem.run(booking.code, item.id, item.qty);
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function cancelBooking(db, code) {
  const row = db.prepare("SELECT status FROM bookings WHERE code = ?").get(code);
  if (!row) return { error: "Không tìm thấy đơn đặt chỗ.", status: 404 };
  if (row.status !== "active") {
    return { error: "Chỉ có thể hủy đơn đang ở trạng thái hoạt động.", status: 400 };
  }
  db.prepare("UPDATE bookings SET status = 'cancelled' WHERE code = ?").run(code);
  return { ok: true };
}

export function completeBooking(db, code) {
  const row = db.prepare("SELECT status FROM bookings WHERE code = ?").get(code);
  if (!row) return { error: "Không tìm thấy đơn đặt chỗ.", status: 404 };
  if (row.status !== "active") {
    return { error: "Chỉ có thể xác nhận giao sách cho đơn đang hoạt động.", status: 400 };
  }

  const items = db.prepare("SELECT book_id, qty FROM booking_items WHERE booking_code = ?").all(code);
  const decStmt = db.prepare("UPDATE books SET s = MAX(0, s - ?) WHERE id = ?");

  db.exec("BEGIN");
  try {
    for (const it of items) {
      decStmt.run(it.qty, it.book_id);
    }
    db.prepare("UPDATE bookings SET status = 'completed' WHERE code = ?").run(code);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return { ok: true };
}

export function insertReview(db, bookId, review) {
  db.prepare("INSERT INTO reviews (book_id, author, rating, comment, created_at) VALUES (?, ?, ?, ?, ?)").run(
    bookId,
    review.author,
    review.rating,
    review.comment,
    review.createdAt
  );
}

export function insertBook(db, book) {
  const res = db
    .prepare("INSERT INTO books (t, a, c, p, s, c1, pub, pages, year, d) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run(
      book.t,
      book.a,
      book.c,
      book.p,
      book.s,
      book.c1 || "#1f4a3d",
      book.pub || "NXB Gáy Xanh",
      book.pages || 200,
      book.year || 2026,
      book.d || ""
    );
  return db.prepare("SELECT * FROM books WHERE id = ?").get(res.lastInsertRowid);
}

export function updateBook(db, id, { p, s }) {
  const existing = db.prepare("SELECT * FROM books WHERE id = ?").get(id);
  if (!existing) return null;
  const nextP = p !== undefined ? Math.max(1000, Number(p) || existing.p) : existing.p;
  const nextS = s !== undefined ? Math.max(0, Number(s) || 0) : existing.s;
  db.prepare("UPDATE books SET p = ?, s = ? WHERE id = ?").run(nextP, nextS, id);
  return { ...db.prepare("SELECT * FROM books WHERE id = ?").get(id) };
}

export function insertNewsletter(db, email) {
  db.prepare("INSERT OR IGNORE INTO newsletter (email, created_at) VALUES (?, ?)").run(
    email,
    new Date().toISOString()
  );
}

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { VOUCHERS, CAP, MAXB, ADMIN_PIN } from "./src/js/data.js";
import {
  getAvailableStock,
  applyVoucher,
  validateBookingInput,
  validateReviewInput,
  createBooking,
  computeAdminStats
} from "./src/js/logic.js";
import {
  openDatabase,
  getAllBooks,
  getReviewsByBookId,
  getAllReviewsMap,
  getAllBookings,
  insertBooking,
  cancelBooking,
  completeBooking,
  insertReview,
  insertBook,
  updateBook,
  insertNewsletter
} from "./db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.join(__dirname, "src");
const DEFAULT_DB_PATH = path.join(__dirname, "data", "gayxanh.db");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) {
        reject(new Error("Payload too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function isAdminAuthorized(req, adminPin) {
  return req.headers["x-admin-pin"] === adminPin;
}

export function createApp({ dbPath = DEFAULT_DB_PATH, adminPin = ADMIN_PIN } = {}) {
  const db = openDatabase(dbPath);

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://localhost");
    const pathname = url.pathname;
    const method = req.method || "GET";

    try {
      // API: GET /api/books
      if (method === "GET" && pathname === "/api/books") {
        const rawBooks = getAllBooks(db);
        const bookings = getAllBookings(db);
        const reviewsMap = getAllReviewsMap(db);
        const books = rawBooks.map((b) => ({
          ...b,
          available: getAvailableStock(b, bookings),
          reviews: reviewsMap[b.id] || []
        }));
        return sendJson(res, 200, { books, vouchers: VOUCHERS });
      }

      // API: POST /api/books (Admin: add book)
      if (method === "POST" && pathname === "/api/books") {
        if (!isAdminAuthorized(req, adminPin)) {
          return sendJson(res, 401, { error: "Yêu cầu mã PIN nhân viên hợp lệ." });
        }
        const body = await readJsonBody(req);
        if (!body.t || !body.a || !body.c || Number(body.p) < 1000) {
          return sendJson(res, 400, { error: "Vui lòng nhập đầy đủ Tên sách, Tác giả, Thể loại và Giá hợp lệ." });
        }
        const book = insertBook(db, {
          t: String(body.t).trim(),
          a: String(body.a).trim(),
          c: String(body.c).trim(),
          p: Number(body.p),
          s: Math.max(0, Number(body.s) || 0),
          c1: body.c1 || "#1f4a3d",
          pub: body.pub ? String(body.pub).trim() : "NXB Gáy Xanh",
          pages: Number(body.pages) || 200,
          year: Number(body.year) || 2026,
          d: body.d ? String(body.d).trim() : ""
        });
        return sendJson(res, 201, { book });
      }

      // API: PATCH /api/books/:id (Admin: update price/stock)
      const bookPatchMatch = pathname.match(/^\/api\/books\/(\d+)$/);
      if (method === "PATCH" && bookPatchMatch) {
        if (!isAdminAuthorized(req, adminPin)) {
          return sendJson(res, 401, { error: "Yêu cầu mã PIN nhân viên hợp lệ." });
        }
        const bookId = Number(bookPatchMatch[1]);
        const body = await readJsonBody(req);
        const updated = updateBook(db, bookId, { p: body.p, s: body.s });
        if (!updated) return sendJson(res, 404, { error: "Không tìm thấy sách." });
        return sendJson(res, 200, { book: updated });
      }

      // API: POST /api/books/:id/reviews
      const reviewMatch = pathname.match(/^\/api\/books\/(\d+)\/reviews$/);
      if (method === "POST" && reviewMatch) {
        const bookId = Number(reviewMatch[1]);
        const books = getAllBooks(db);
        if (!books.some((b) => b.id === bookId)) {
          return sendJson(res, 404, { error: "Không tìm thấy sách." });
        }

        const body = await readJsonBody(req);
        const check = validateReviewInput(body);
        if (!check.ok) return sendJson(res, 400, { error: check.error });

        const review = {
          author: body.author.trim(),
          rating: Number(body.rating),
          comment: body.comment.trim(),
          createdAt: new Date().toISOString()
        };
        insertReview(db, bookId, review);
        return sendJson(res, 201, { review, reviews: getReviewsByBookId(db, bookId) });
      }

      // API: POST /api/vouchers/validate
      if (method === "POST" && pathname === "/api/vouchers/validate") {
        const body = await readJsonBody(req);
        const result = applyVoucher(body.code, Number(body.subtotal) || 0, VOUCHERS);
        return sendJson(res, result.ok ? 200 : 400, result);
      }

      // API: GET /api/bookings
      if (method === "GET" && pathname === "/api/bookings") {
        return sendJson(res, 200, { bookings: getAllBookings(db) });
      }

      // API: POST /api/bookings
      if (method === "POST" && pathname === "/api/bookings") {
        const body = await readJsonBody(req);
        const form = body.form || {};
        const items = Array.isArray(body.items) ? body.items : [];
        const books = getAllBooks(db);
        const bookings = getAllBookings(db);

        const check = validateBookingInput(form, items, books, bookings, {
          cap: CAP,
          maxBooks: MAXB,
          vouchers: VOUCHERS
        });
        if (!check.ok) {
          return sendJson(res, 400, { error: check.error });
        }

        const booking = createBooking(form, items, {
          subtotal: check.subtotal,
          discount: check.discount,
          shippingFee: check.shippingFee,
          total: check.total
        });
        insertBooking(db, booking);
        return sendJson(res, 201, { booking });
      }

      // API: PATCH /api/bookings/:code/cancel
      const cancelMatch = pathname.match(/^\/api\/bookings\/([A-Za-z0-9-]+)\/cancel$/);
      if (method === "PATCH" && cancelMatch) {
        const code = cancelMatch[1];
        const result = cancelBooking(db, code);
        if (!result.ok) return sendJson(res, result.status, { error: result.error });
        const updated = getAllBookings(db).find((b) => b.code === code);
        return sendJson(res, 200, { booking: updated });
      }

      // API: PATCH /api/bookings/:code/complete (Admin)
      const completeMatch = pathname.match(/^\/api\/bookings\/([A-Za-z0-9-]+)\/complete$/);
      if (method === "PATCH" && completeMatch) {
        if (!isAdminAuthorized(req, adminPin)) {
          return sendJson(res, 401, { error: "Yêu cầu mã PIN nhân viên hợp lệ." });
        }
        const code = completeMatch[1];
        const result = completeBooking(db, code);
        if (!result.ok) return sendJson(res, result.status, { error: result.error });
        const updated = getAllBookings(db).find((b) => b.code === code);
        return sendJson(res, 200, { booking: updated });
      }

      // API: POST /api/admin/login
      if (method === "POST" && pathname === "/api/admin/login") {
        const body = await readJsonBody(req);
        if (String(body.pin || "") !== adminPin) {
          return sendJson(res, 401, { error: "Mã PIN không đúng." });
        }
        return sendJson(res, 200, { ok: true });
      }

      // API: GET /api/admin/stats
      if (method === "GET" && pathname === "/api/admin/stats") {
        if (!isAdminAuthorized(req, adminPin)) {
          return sendJson(res, 401, { error: "Yêu cầu mã PIN nhân viên hợp lệ." });
        }
        const stats = computeAdminStats(getAllBooks(db), getAllBookings(db));
        return sendJson(res, 200, { stats });
      }

      // API: POST /api/newsletter
      if (method === "POST" && pathname === "/api/newsletter") {
        const body = await readJsonBody(req);
        const email = String(body.email || "").trim().toLowerCase();
        if (!/^\S+@\S+\.\S+$/.test(email)) {
          return sendJson(res, 400, { error: "Email chưa đúng định dạng." });
        }
        insertNewsletter(db, email);
        return sendJson(res, 201, { ok: true, email });
      }

      if (pathname.startsWith("/api/")) {
        return sendJson(res, 404, { error: "API endpoint not found" });
      }

      // Static file serving
      const safePath = path.normalize(pathname === "/" ? "/index.html" : pathname).replace(/^(\.\.[/\\])+/, "");
      const filePath = path.join(SRC_DIR, safePath);

      if (!filePath.startsWith(SRC_DIR)) {
        res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("403 Forbidden");
        return;
      }

      fs.readFile(filePath, (err, content) => {
        if (err) {
          res.writeHead(err.code === "ENOENT" ? 404 : 500, { "Content-Type": "text/plain; charset=utf-8" });
          res.end(err.code === "ENOENT" ? "404 Not Found" : "500 Internal Server Error");
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
        res.end(content);
      });
    } catch (err) {
      sendJson(res, 400, { error: err.message || "Bad Request" });
    }
  });

  server.on("close", () => {
    try {
      db.close();
    } catch {
      // ignore
    }
  });

  return server;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const PORT = process.env.PORT || 3000;
  const server = createApp();
  server.listen(PORT, () => {
    console.log(`Hiệu sách Gáy Xanh đang chạy tại: http://localhost:${PORT}`);
  });
}

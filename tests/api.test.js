import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createApp } from "../server.js";

describe("SQLite REST API Integration Tests", () => {
  let server;
  let baseUrl;
  let tempDir;

  before(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "gayxanh-sqlite-test-"));
    const dbPath = path.join(tempDir, "gayxanh.db");
    server = createApp({ dbPath, adminPin: "1234" });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("GET /api/books returns 30 seeded books from SQLite and vouchers", async () => {
    const res = await fetch(`${baseUrl}/api/books`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.books.length, 30);
    assert.ok(Array.isArray(data.vouchers) && data.vouchers.length >= 3);
  });

  it("POST /api/bookings creates pickup & delivery orders, and cancel restores stock", async () => {
    const futureDate = "2099-12-31";
    const createRes = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [{ id: 9, qty: 1 }], // s: 1
        form: {
          deliveryType: "pickup",
          store: 0,
          date: futureDate,
          slot: "14:00",
          name: "Trần Thị B",
          phone: "0905123456"
        }
      })
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.booking.status, "active");

    // Second booking for Book #9 must fail
    const failRes = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [{ id: 9, qty: 1 }],
        form: { deliveryType: "delivery", address: "123 Lê Duẩn", name: "Lê Văn C", phone: "0905999888" }
      })
    });
    assert.equal(failRes.status, 400);

    // Cancel first booking -> stock returns to 1
    const cancelRes = await fetch(`${baseUrl}/api/bookings/${created.booking.code}/cancel`, { method: "PATCH" });
    assert.equal(cancelRes.status, 200);

    // Now delivery booking succeeds with shipping fee 20.000đ
    const delivRes = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [{ id: 9, qty: 1 }],
        form: { deliveryType: "delivery", address: "123 Lê Duẩn, Hải Châu", name: "Lê Văn C", phone: "0905999888" }
      })
    });
    assert.equal(delivRes.status, 201);
    const delivData = await delivRes.json();
    assert.equal(delivData.booking.shippingFee, 20000);
    assert.equal(delivData.booking.total, 115000);
  });

  it("Admin endpoints require PIN, complete orders (decrementing stock), and manage books", async () => {
    const unauth = await fetch(`${baseUrl}/api/admin/stats`);
    assert.equal(unauth.status, 401);

    const loginOk = await fetch(`${baseUrl}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin: "1234" })
    });
    assert.equal(loginOk.status, 200);

    // Create a pickup order for book #1 (s: 6), qty 2 -> complete it -> book #1 s becomes 4
    const orderRes = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [{ id: 1, qty: 2 }],
        form: { deliveryType: "pickup", store: 0, date: "2099-12-30", slot: "10:00", name: "Khách D", phone: "0905111222" }
      })
    });
    const orderData = await orderRes.json();

    const compRes = await fetch(`${baseUrl}/api/bookings/${orderData.booking.code}/complete`, {
      method: "PATCH",
      headers: { "x-admin-pin": "1234" }
    });
    assert.equal(compRes.status, 200);

    const booksRes = await fetch(`${baseUrl}/api/books`);
    const booksData = await booksRes.json();
    const book1 = booksData.books.find((b) => b.id === 1);
    assert.equal(book1.s, 4);
    assert.equal(book1.available, 4);

    // Add a new book as admin
    const addBookRes = await fetch(`${baseUrl}/api/books`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-admin-pin": "1234" },
      body: JSON.stringify({ t: "Sách Test Mới", a: "Tác giả X", c: "Văn học", p: 99000, s: 5 })
    });
    assert.equal(addBookRes.status, 201);

    const statsRes = await fetch(`${baseUrl}/api/admin/stats`, {
      headers: { "x-admin-pin": "1234" }
    });
    assert.equal(statsRes.status, 200);
    const statsData = await statsRes.json();
    assert.ok(statsData.stats.completedOrders >= 1);
  });

  it("POST /api/books/:id/reviews, /api/vouchers/validate & /api/newsletter work properly", async () => {
    const res = await fetch(`${baseUrl}/api/books/1/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ author: "Hoàng Nam", rating: 5, comment: "Sách truyền cảm hứng rất mạnh mẽ." })
    });
    assert.equal(res.status, 201);

    const vRes = await fetch(`${baseUrl}/api/vouchers/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: "GAYXANH10", subtotal: 200000 })
    });
    assert.equal(vRes.status, 200);

    const nRes = await fetch(`${baseUrl}/api/newsletter`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "reader@example.com" })
    });
    assert.equal(nRes.status, 201);
  });
});

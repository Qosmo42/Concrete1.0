import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { BOOKS, BEST, NEW, CAP, MAXB, VOUCHERS } from "../src/js/data.js";
import {
  escapeHtml,
  formatVnd,
  normalizeText,
  filterBooks,
  getActiveBookings,
  getAvailableStock,
  getSlotUsed,
  getNextDays,
  isSlotPast,
  getCartTotalQty,
  getCartSubtotal,
  toggleCartItem,
  updateCartQty,
  toggleFavoriteItem,
  applyVoucher,
  calculateShippingFee,
  validateBookingInput,
  validateReviewInput,
  generateQrSvg,
  createBooking,
  cancelBookingByCode,
  computeAdminStats
} from "../src/js/logic.js";

describe("Text & Formatting helpers", () => {
  it("escapes HTML special characters to prevent XSS", () => {
    assert.equal(
      escapeHtml(`<script>alert("x")</script> & 'test'`),
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;test&#39;"
    );
  });

  it("normalizes Vietnamese diacritics and đ/Đ", () => {
    assert.equal(normalizeText("Nguyễn Nhật Ánh - Đắc Nhân Tâm"), "nguyen nhat anh - dac nhan tam");
  });

  it("formats VND currency properly", () => {
    assert.equal(formatVnd(79000), "79.000đ");
  });

  it("generates deterministic SVG QR markup for a booking code", () => {
    const svg1 = generateQrSvg("GX-ABC12");
    const svg2 = generateQrSvg("GX-ABC12");
    assert.equal(svg1, svg2);
    assert.ok(svg1.startsWith("<svg "));
    assert.ok(svg1.includes("GX-ABC12"));
  });
});

describe("Catalog search, category filtering & sorting", () => {
  it("filters by exact category", () => {
    const techBooks = filterBooks(BOOKS, { cat: "Công nghệ" });
    assert.ok(techBooks.length > 0);
    assert.ok(techBooks.every((b) => b.c === "Công nghệ"));
  });

  it("filters by Bán chạy, Sách mới, and Khuyến mãi", () => {
    assert.equal(filterBooks(BOOKS, { cat: "Bán chạy", bestIds: BEST }).length, BEST.length);
    assert.equal(filterBooks(BOOKS, { cat: "Sách mới", newIds: NEW }).length, NEW.length);
    assert.ok(filterBooks(BOOKS, { cat: "Khuyến mãi" }).every((b) => b.id % 2 === 0));
  });

  it("searches accent-insensitively across title, author, and description", () => {
    const res = filterBooks(BOOKS, { q: "nguyen nhat anh" });
    assert.ok(res.length >= 4);
    assert.ok(res.every((b) => b.a === "Nguyễn Nhật Ánh"));
  });

  it("filters in-stock only and sorts by price ascending/descending", () => {
    const inStock = filterBooks(BOOKS, { inStockOnly: true });
    assert.equal(inStock.some((b) => b.id === 11), false); // id 11 has s: 0

    const asc = filterBooks(BOOKS, { sort: "price-asc" });
    assert.ok(asc[0].p <= asc[1].p);

    const desc = filterBooks(BOOKS, { sort: "price-desc" });
    assert.ok(desc[0].p >= desc[1].p);
  });
});

describe("Stock & Slot capacity management", () => {
  const sampleBookings = [
    { code: "GX-11111", items: [{ id: 1, qty: 2 }, { id: 3, qty: 1 }], store: 0, date: "2026-12-20", slot: "09:00", status: "active" },
    { code: "GX-22222", ids: [1], store: 0, date: "2026-12-20", slot: "09:00", status: "active" },
    { code: "GX-33333", items: [{ id: 1, qty: 1 }], store: 0, date: "2026-12-20", slot: "09:00", status: "cancelled" }
  ];

  it("counts only active bookings", () => {
    assert.equal(getActiveBookings(sampleBookings).length, 2);
  });

  it("computes available stock subtracting quantities of active reservations", () => {
    const book1 = BOOKS.find((b) => b.id === 1); // s: 6, reserved: 2 + 1 = 3
    assert.equal(getAvailableStock(book1, sampleBookings), 3);
  });

  it("counts slot usage per store, date, and time slot", () => {
    assert.equal(getSlotUsed(sampleBookings, 0, "2026-12-20", "09:00"), 2);
    assert.equal(getSlotUsed(sampleBookings, 1, "2026-12-20", "09:00"), 0);
  });

  it("detects past slots for today only", () => {
    const now = new Date(2026, 11, 13, 11, 15, 0);
    assert.equal(isSlotPast("2026-12-13", "09:00", now), true);
    assert.equal(isSlotPast("2026-12-13", "14:00", now), false);
    assert.equal(isSlotPast("2026-12-14", "09:00", now), false);
  });

  it("generates 7 consecutive days", () => {
    const now = new Date(2026, 11, 13, 10, 0, 0);
    const days = getNextDays(7, now);
    assert.equal(days.length, 7);
    assert.equal(days[0].iso, "2026-12-13");
  });
});

describe("Cart quantities, Favorites & Vouchers", () => {
  it("adds, increments, decrements, and enforces MAXB and stock limits", () => {
    let cart = [];
    const r1 = toggleCartItem(cart, 1, MAXB, 6);
    assert.equal(r1.added, true);
    cart = r1.cart;

    const r2 = updateCartQty(cart, 1, 1, 6, MAXB);
    assert.equal(r2.cart[0].qty, 2);

    const overStock = updateCartQty(cart, 1, 1, 1, MAXB);
    assert.ok(overStock.error);

    const r3 = updateCartQty(r2.cart, 1, -2, 6, MAXB);
    assert.equal(r3.cart.length, 0);
  });

  it("calculates subtotal and validates voucher codes", () => {
    const cart = [{ id: 6, qty: 1 }]; // Clean Code: 350.000đ
    const subtotal = getCartSubtotal(cart, BOOKS);
    assert.equal(subtotal, 350000);
    assert.equal(getCartTotalQty(cart), 1);

    const v1 = applyVoucher("GAYXANH10", subtotal, VOUCHERS); // 10% = 35.000đ (<= 50.000đ)
    assert.equal(v1.ok, true);
    assert.equal(v1.discount, 35000);

    const vLow = applyVoucher("GIAM30K", 100000, VOUCHERS); // min 250.000đ
    assert.equal(vLow.ok, false);

    const vBad = applyVoucher("KHONGCO", subtotal, VOUCHERS);
    assert.equal(vBad.ok, false);
  });

  it("toggles favorites on and off", () => {
    const r1 = toggleFavoriteItem([], 5);
    assert.deepEqual(r1, { favs: [5], added: true });
    const r2 = toggleFavoriteItem(r1.favs, 5);
    assert.deepEqual(r2, { favs: [], added: false });
  });
});

describe("Booking validation, Reviews & Cancellation", () => {
  const now = new Date(2026, 11, 13, 10, 0, 0);
  const baseForm = {
    store: 0,
    date: "2026-12-14",
    slot: "14:00",
    name: "Nguyễn Văn A",
    phone: "0905123456",
    email: "a@example.com",
    note: "Gói quà giúp mình",
    voucherCode: "SINHVIEN"
  };

  it("accepts a valid reservation with voucher discount", () => {
    const items = [{ id: 1, qty: 2 }]; // 158.000đ >= 100.000đ
    const check = validateBookingInput(baseForm, items, BOOKS, [], { cap: CAP, maxBooks: MAXB, now });
    assert.equal(check.ok, true);
    assert.equal(check.subtotal, 158000);
    assert.equal(check.discount, 20000);
    assert.equal(check.total, 138000);
  });

  it("rejects invalid phone, past slot, over-capacity slot, or insufficient stock", () => {
    assert.equal(validateBookingInput({ ...baseForm, phone: "123" }, [{ id: 1, qty: 1 }], BOOKS, [], { now }).ok, false);
    assert.equal(validateBookingInput({ ...baseForm, date: "2026-12-13", slot: "09:00" }, [{ id: 1, qty: 1 }], BOOKS, [], { now }).ok, false);
    assert.equal(validateBookingInput(baseForm, [{ id: 11, qty: 1 }], BOOKS, [], { now }).ok, false);
  });

  it("validates reader review input", () => {
    assert.equal(validateReviewInput({ author: "Lan", rating: 5, comment: "Rất hay và bổ ích!" }).ok, true);
    assert.equal(validateReviewInput({ author: "A", rating: 5, comment: "Hay quá" }).ok, false);
    assert.equal(validateReviewInput({ author: "Lan", rating: 6, comment: "Hay quá đi" }).ok, false);
  });

  it("creates an active booking and cancels it by code", () => {
    const booking = createBooking(baseForm, [{ id: 1, qty: 2 }], { subtotal: 158000, discount: 20000, total: 138000 }, () => "GX-TEST1");
    assert.equal(booking.code, "GX-TEST1");
    assert.equal(booking.status, "active");
    assert.equal(booking.total, 138000);

    const updated = cancelBookingByCode([booking], "GX-TEST1");
    assert.equal(updated[0].status, "cancelled");
  });
});

describe("Delivery, Shipping Fee & Admin Stats", () => {
  it("calculates shipping fee (20.000đ below 200.000đ, free above or pickup)", () => {
    assert.equal(calculateShippingFee("pickup", 50000), 0);
    assert.equal(calculateShippingFee("delivery", 150000), 20000);
    assert.equal(calculateShippingFee("delivery", 200000), 0);
  });

  it("validates delivery address and computes total with shipping", () => {
    const items = [{ id: 1, qty: 1 }]; // 79.000đ
    const bad = validateBookingInput(
      { deliveryType: "delivery", address: "abc", name: "An", phone: "0905123456" },
      items,
      BOOKS,
      []
    );
    assert.equal(bad.ok, false);

    const good = validateBookingInput(
      { deliveryType: "delivery", address: "123 Lê Duẩn, Hải Châu", name: "An", phone: "0905123456" },
      items,
      BOOKS,
      []
    );
    assert.equal(good.ok, true);
    assert.equal(good.shippingFee, 20000);
    assert.equal(good.total, 99000);
  });

  it("computes admin statistics across active, completed, and cancelled orders", () => {
    const bookings = [
      { code: "GX-1", items: [{ id: 1, qty: 2 }], total: 158000, status: "active" },
      { code: "GX-2", items: [{ id: 3, qty: 1 }], total: 189000, status: "completed" },
      { code: "GX-3", items: [{ id: 2, qty: 1 }], total: 68000, status: "cancelled" }
    ];
    const stats = computeAdminStats(BOOKS, bookings);
    assert.equal(stats.totalOrders, 3);
    assert.equal(stats.activeOrders, 1);
    assert.equal(stats.completedOrders, 1);
    assert.equal(stats.cancelledOrders, 1);
    assert.equal(stats.estimatedRevenue, 347000);
    assert.equal(stats.topBooks[0].id, 1);
    assert.equal(stats.topBooks[0].qty, 2);
  });
});

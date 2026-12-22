import { CAP, MAXB, BEST, NEW, VOUCHERS, SHIPPING_FEE, FREE_SHIP_MIN } from "./data.js";

/**
 * Escapes HTML special characters to prevent XSS when rendering user input.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[ch]));
}

/**
 * Formats an integer amount in Vietnamese Dong.
 * @param {number} amount
 * @returns {string}
 */
export function formatVnd(amount) {
  return Number(amount || 0).toLocaleString("vi-VN") + "đ";
}

/**
 * Normalizes Vietnamese text (lowercase, trims, strips diacritics) for accent-insensitive search.
 * @param {string} text
 * @returns {string}
 */
export function normalizeText(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .trim();
}

/**
 * Returns only active bookings.
 * @param {Array} bookings
 * @returns {Array}
 */
export function getActiveBookings(bookings) {
  return bookings.filter((b) => b.status === "active");
}

/**
 * Normalizes booking items to [{ id, qty }], supporting legacy `ids: number[]` format.
 * @param {object} booking
 * @returns {Array<{id: number, qty: number}>}
 */
export function getBookingItems(booking) {
  if (Array.isArray(booking.items)) {
    return booking.items.map((it) => ({ id: Number(it.id), qty: Math.max(1, Number(it.qty) || 1) }));
  }
  if (Array.isArray(booking.ids)) {
    const counts = new Map();
    for (const id of booking.ids) {
      counts.set(Number(id), (counts.get(Number(id)) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([id, qty]) => ({ id, qty }));
  }
  return [];
}

/**
 * Computes remaining available stock for a book after subtracting active reservations.
 * @param {object} book
 * @param {Array} bookings
 * @returns {number}
 */
export function getAvailableStock(book, bookings) {
  let reserved = 0;
  for (const b of getActiveBookings(bookings)) {
    for (const item of getBookingItems(b)) {
      if (item.id === book.id) {
        reserved += item.qty;
      }
    }
  }
  return Math.max(0, book.s - reserved);
}

/**
 * Filters and sorts books by category, search query, stock availability, and sort order.
 * @param {Array} books
 * @param {object} options
 * @returns {Array}
 */
export function filterBooks(
  books,
  {
    q = "",
    cat = "Tất cả",
    sort = "default",
    inStockOnly = false,
    bookings = [],
    bestIds = BEST,
    newIds = NEW
  } = {}
) {
  let list = [...books];

  if (cat === "Bán chạy") {
    list = bestIds.map((id) => books.find((b) => b.id === id)).filter(Boolean);
  } else if (cat === "Sách mới") {
    list = newIds.map((id) => books.find((b) => b.id === id)).filter(Boolean);
  } else if (cat === "Khuyến mãi") {
    list = list.filter((b) => b.id % 2 === 0);
  } else if (cat && cat !== "Tất cả") {
    list = list.filter((b) => b.c === cat);
  }

  const keyword = normalizeText(q);
  if (keyword) {
    list = list.filter((b) => {
      const haystack = normalizeText(`${b.t} ${b.a} ${b.c} ${b.d} ${b.pub || ""}`);
      return haystack.includes(keyword);
    });
  }

  if (inStockOnly) {
    list = list.filter((b) => getAvailableStock(b, bookings) > 0);
  }

  if (sort === "price-asc") {
    list.sort((a, b) => a.p - b.p);
  } else if (sort === "price-desc") {
    list.sort((a, b) => b.p - a.p);
  } else if (sort === "title-asc") {
    list.sort((a, b) => a.t.localeCompare(b.t, "vi"));
  }

  return list;
}

/**
 * Counts how many active pickup reservations occupy a given store, date, and time slot.
 * @param {Array} bookings
 * @param {number} storeIndex
 * @param {string} dateIso
 * @param {string} slot
 * @returns {number}
 */
export function getSlotUsed(bookings, storeIndex, dateIso, slot) {
  return getActiveBookings(bookings).filter(
    (x) => (x.deliveryType || "pickup") === "pickup" && x.store === storeIndex && x.date === dateIso && x.slot === slot
  ).length;
}

/**
 * Generates the next N days starting from `now` with ISO date and Vietnamese weekday label.
 * @param {number} count
 * @param {Date} now
 * @returns {Array<{iso: string, lbl: string}>}
 */
export function getNextDays(count = 7, now = new Date()) {
  const out = [];
  const weekdays = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  for (let i = 0; i < count; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() + i);
    const iso =
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0");
    const lbl =
      weekdays[d.getDay()] +
      " " +
      String(d.getDate()).padStart(2, "0") +
      "/" +
      String(d.getMonth() + 1).padStart(2, "0");
    out.push({ iso, lbl });
  }
  return out;
}

/**
 * Checks whether a time slot on `dateIso` is already in the past relative to `now`.
 * @param {string} dateIso
 * @param {string} slot
 * @param {Date} now
 * @returns {boolean}
 */
export function isSlotPast(dateIso, slot, now = new Date()) {
  const todayIso = getNextDays(1, now)[0].iso;
  if (dateIso !== todayIso) {
    return false;
  }
  const hour = Number(slot.slice(0, 2));
  return hour <= now.getHours();
}

/**
 * Formats an ISO date string into a readable label.
 * @param {string} iso
 * @param {Date} now
 * @returns {string}
 */
export function formatDate(iso, now = new Date()) {
  if (!iso) return "";
  const found = getNextDays(7, now).find((x) => x.iso === iso);
  return found ? found.lbl : iso.split("-").reverse().join("/");
}

/**
 * Computes total quantity of books in cart [{ id, qty }].
 * @param {Array<{id: number, qty: number}>} cart
 * @returns {number}
 */
export function getCartTotalQty(cart) {
  return cart.reduce((sum, item) => sum + item.qty, 0);
}

/**
 * Computes subtotal price of cart items.
 * @param {Array<{id: number, qty: number}>} cart
 * @param {Array} books
 * @returns {number}
 */
export function getCartSubtotal(cart, books) {
  return cart.reduce((sum, item) => {
    const book = books.find((b) => b.id === item.id);
    return sum + (book ? book.p * item.qty : 0);
  }, 0);
}

/**
 * Calculates shipping fee based on delivery type and subtotal.
 * @param {string} deliveryType
 * @param {number} subtotal
 * @param {number} fee
 * @param {number} freeMin
 * @returns {number}
 */
export function calculateShippingFee(deliveryType, subtotal, fee = SHIPPING_FEE, freeMin = FREE_SHIP_MIN) {
  if (deliveryType !== "delivery") return 0;
  return subtotal >= freeMin ? 0 : fee;
}

/**
 * Toggles a book in/out of cart [{ id, qty }], enforcing MAXB total books.
 * @param {Array<{id: number, qty: number}>} cart
 * @param {number} bookId
 * @param {number} maxBooks
 * @param {number} availableStock
 * @returns {{cart: Array<{id: number, qty: number}>, added: boolean, error: string|null}}
 */
export function toggleCartItem(cart, bookId, maxBooks = MAXB, availableStock = Infinity) {
  const exists = cart.some((item) => item.id === bookId);
  if (exists) {
    return { cart: cart.filter((item) => item.id !== bookId), added: false, error: null };
  }
  if (availableStock <= 0) {
    return { cart, added: false, error: "Sách hiện đã hết hàng." };
  }
  if (getCartTotalQty(cart) >= maxBooks) {
    return { cart, added: false, error: `Mỗi lần đặt tối đa ${maxBooks} cuốn sách.` };
  }
  return { cart: [...cart, { id: bookId, qty: 1 }], added: true, error: null };
}

/**
 * Updates quantity of a book in cart by delta (+1 or -1), respecting stock and MAXB.
 * @param {Array<{id: number, qty: number}>} cart
 * @param {number} bookId
 * @param {number} delta
 * @param {number} availableStock
 * @param {number} maxBooks
 * @returns {{cart: Array<{id: number, qty: number}>, error: string|null}}
 */
export function updateCartQty(cart, bookId, delta, availableStock, maxBooks = MAXB) {
  const target = cart.find((item) => item.id === bookId);
  if (!target) return { cart, error: null };

  const nextQty = target.qty + delta;
  if (nextQty <= 0) {
    return { cart: cart.filter((item) => item.id !== bookId), error: null };
  }
  if (delta > 0 && getCartTotalQty(cart) + delta > maxBooks) {
    return { cart, error: `Mỗi lần đặt tối đa ${maxBooks} cuốn sách.` };
  }
  if (nextQty > availableStock) {
    return { cart, error: `Chỉ còn ${availableStock} cuốn khả dụng trong kho.` };
  }
  return {
    cart: cart.map((item) => (item.id === bookId ? { ...item, qty: nextQty } : item)),
    error: null
  };
}

/**
 * Toggles a book ID in the favorites list.
 * @param {Array<number>} favs
 * @param {number} bookId
 * @returns {{favs: Array<number>, added: boolean}}
 */
export function toggleFavoriteItem(favs, bookId) {
  const added = !favs.includes(bookId);
  const next = added ? [...favs, bookId] : favs.filter((id) => id !== bookId);
  return { favs: next, added };
}

/**
 * Validates and calculates discount for a voucher code given an order subtotal.
 * @param {string} code
 * @param {number} subtotal
 * @param {Array} vouchers
 * @returns {{ok: boolean, voucher?: object, discount: number, error?: string}}
 */
export function applyVoucher(code, subtotal, vouchers = VOUCHERS) {
  const clean = String(code || "").trim().toUpperCase();
  if (!clean) {
    return { ok: false, discount: 0, error: "Vui lòng nhập mã giảm giá." };
  }
  const voucher = vouchers.find((v) => v.code === clean);
  if (!voucher) {
    return { ok: false, discount: 0, error: "Mã giảm giá không tồn tại." };
  }
  if (subtotal < voucher.minOrder) {
    return {
      ok: false,
      discount: 0,
      error: `Mã ${voucher.code} áp dụng cho đơn từ ${formatVnd(voucher.minOrder)}.`
    };
  }
  let discount = voucher.type === "percent" ? Math.round((subtotal * voucher.value) / 100) : voucher.value;
  discount = Math.min(discount, voucher.maxDiscount, subtotal);
  return { ok: true, voucher, discount };
}

/**
 * Validates reservation/delivery form data, slot capacity/time, book stock, and optional voucher.
 * @param {object} form
 * @param {Array<{id: number, qty: number}>} cartItems
 * @param {Array} books
 * @param {Array} bookings
 * @param {object} options
 * @returns {{ok: boolean, subtotal?: number, discount?: number, shippingFee?: number, total?: number, error?: string}}
 */
export function validateBookingInput(
  form,
  cartItems,
  books,
  bookings,
  { cap = CAP, maxBooks = MAXB, vouchers = VOUCHERS, now = new Date() } = {}
) {
  if (!cartItems || cartItems.length === 0) {
    return { ok: false, error: "Giỏ giữ sách đang trống." };
  }
  const totalQty = getCartTotalQty(cartItems);
  if (totalQty > maxBooks) {
    return { ok: false, error: `Mỗi lần đặt tối đa ${maxBooks} cuốn sách.` };
  }

  const deliveryType = form.deliveryType === "delivery" ? "delivery" : "pickup";
  if (deliveryType === "pickup") {
    if (!form.date || !form.slot) {
      return { ok: false, error: "Vui lòng chọn ngày và giờ hẹn." };
    }
    if (isSlotPast(form.date, form.slot, now)) {
      return { ok: false, error: "Khung giờ này đã qua. Vui lòng chọn khung giờ khác." };
    }
    if (getSlotUsed(bookings, form.store, form.date, form.slot) >= cap) {
      return { ok: false, error: "Khung giờ này vừa hết chỗ. Vui lòng chọn giờ khác." };
    }
  } else {
    if (!form.address || form.address.trim().length < 5) {
      return { ok: false, error: "Vui lòng nhập địa chỉ giao hàng chi tiết (ít nhất 5 ký tự)." };
    }
  }

  if (!form.name || form.name.trim().length < 2) {
    return { ok: false, error: "Vui lòng nhập họ và tên." };
  }
  const cleanPhone = String(form.phone || "").replace(/[\s.-]/g, "");
  if (!/^(0|\+84)\d{9,10}$/.test(cleanPhone)) {
    return { ok: false, error: "Số điện thoại chưa hợp lệ. Ví dụ: 0905123456." };
  }
  if (form.email && !/^\S+@\S+\.\S+$/.test(form.email.trim())) {
    return { ok: false, error: "Email chưa đúng định dạng." };
  }

  for (const item of cartItems) {
    const book = books.find((b) => b.id === item.id);
    const avail = book ? getAvailableStock(book, bookings) : 0;
    if (!book || avail < item.qty) {
      return {
        ok: false,
        error: `Sách "${book ? book.t : "#" + item.id}" chỉ còn ${avail} cuốn khả dụng.`
      };
    }
  }

  const subtotal = getCartSubtotal(cartItems, books);
  let discount = 0;
  if (form.voucherCode && String(form.voucherCode).trim()) {
    const vRes = applyVoucher(form.voucherCode, subtotal, vouchers);
    if (!vRes.ok) {
      return { ok: false, error: vRes.error };
    }
    discount = vRes.discount;
  }

  const shippingFee = calculateShippingFee(deliveryType, subtotal);
  const total = Math.max(0, subtotal - discount) + shippingFee;

  return { ok: true, subtotal, discount, shippingFee, total };
}

/**
 * Validates a reader review submission.
 * @param {object} review
 * @returns {{ok: boolean, error?: string}}
 */
export function validateReviewInput({ author, rating, comment }) {
  if (!author || author.trim().length < 2) {
    return { ok: false, error: "Vui lòng nhập tên của bạn (ít nhất 2 ký tự)." };
  }
  const r = Number(rating);
  if (!Number.isInteger(r) || r < 1 || r > 5) {
    return { ok: false, error: "Số sao đánh giá phải từ 1 đến 5." };
  }
  if (!comment || comment.trim().length < 5) {
    return { ok: false, error: "Nội dung nhận xét cần ít nhất 5 ký tự." };
  }
  return { ok: true };
}

/**
 * Generates a reservation code like "GX-A1B2C".
 * @returns {string}
 */
export function generateBookingCode() {
  return "GX-" + Math.random().toString(36).slice(2, 7).toUpperCase();
}

/**
 * Generates a deterministic SVG QR-like matrix for a reservation code.
 * @param {string} code
 * @returns {string}
 */
export function generateQrSvg(code) {
  const size = 21;
  const cells = Array.from({ length: size }, () => Array(size).fill(false));

  const drawFinder = (r0, c0) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const border = r === 0 || r === 6 || c === 0 || c === 6;
        const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        cells[r0 + r][c0 + c] = border || inner;
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < code.length; i++) {
    hash ^= code.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) continue;
      hash ^= (r * 31 + c * 17) & 0xff;
      hash = Math.imul(hash, 16777619);
      cells[r][c] = (hash >>> 0) % 2 === 0;
    }
  }

  const rects = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (cells[r][c]) {
        rects.push(`<rect x="${c}" y="${r}" width="1" height="1" fill="currentColor"/>`);
      }
    }
  }

  return `<svg viewBox="0 0 ${size} ${size}" width="112" height="112" role="img" aria-label="Mã QR ${escapeHtml(code)}" class="qr-svg">${rects.join("")}</svg>`;
}

/**
 * Builds a new active booking record from validated form data and cart items.
 * @param {object} form
 * @param {Array<{id: number, qty: number}>} cartItems
 * @param {object} totals
 * @param {Function} codeFn
 * @returns {object}
 */
export function createBooking(form, cartItems, totals = {}, codeFn = generateBookingCode) {
  const deliveryType = form.deliveryType === "delivery" ? "delivery" : "pickup";
  return {
    code: codeFn(),
    deliveryType,
    items: cartItems.map((it) => ({ id: it.id, qty: it.qty })),
    store: deliveryType === "pickup" ? Number(form.store) || 0 : 0,
    date: deliveryType === "pickup" ? form.date : "",
    slot: deliveryType === "pickup" ? form.slot : "",
    address: deliveryType === "delivery" ? (form.address || "").trim() : "",
    name: form.name.trim(),
    phone: form.phone.trim(),
    email: (form.email || "").trim(),
    note: (form.note || "").trim(),
    voucherCode: (form.voucherCode || "").trim().toUpperCase(),
    subtotal: totals.subtotal || 0,
    discount: totals.discount || 0,
    shippingFee: totals.shippingFee || 0,
    total: totals.total || 0,
    createdAt: new Date().toISOString(),
    status: "active"
  };
}

/**
 * Marks a booking as cancelled by its code, returning a new bookings array.
 * @param {Array} bookings
 * @param {string} code
 * @returns {Array}
 */
export function cancelBookingByCode(bookings, code) {
  return bookings.map((b) => (b.code === code ? { ...b, status: "cancelled" } : b));
}

/**
 * Computes summary statistics for the Admin Dashboard.
 * @param {Array} books
 * @param {Array} bookings
 * @returns {object}
 */
export function computeAdminStats(books, bookings) {
  let activeOrders = 0;
  let completedOrders = 0;
  let cancelledOrders = 0;
  let estimatedRevenue = 0;
  const bookCounts = new Map();

  for (const b of bookings) {
    if (b.status === "active") activeOrders++;
    else if (b.status === "completed") completedOrders++;
    else if (b.status === "cancelled") cancelledOrders++;

    if (b.status === "active" || b.status === "completed") {
      estimatedRevenue += Number(b.total) || 0;
      for (const it of getBookingItems(b)) {
        bookCounts.set(it.id, (bookCounts.get(it.id) || 0) + it.qty);
      }
    }
  }

  const topBooks = Array.from(bookCounts.entries())
    .map(([id, qty]) => ({
      id,
      title: books.find((x) => x.id === id)?.t || `#${id}`,
      qty
    }))
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 5);

  return {
    totalOrders: bookings.length,
    activeOrders,
    completedOrders,
    cancelledOrders,
    estimatedRevenue,
    topBooks
  };
}

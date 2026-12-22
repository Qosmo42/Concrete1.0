import {
  BOOKS as FALLBACK_BOOKS,
  STORES,
  SLOTS,
  CAP,
  MAXB,
  BEST,
  NEW,
  CATS,
  VOUCHERS,
  SHIPPING_FEE,
  FREE_SHIP_MIN
} from "./data.js";
import {
  escapeHtml,
  formatVnd,
  filterBooks,
  getActiveBookings,
  getBookingItems,
  getAvailableStock,
  getSlotUsed,
  getNextDays,
  isSlotPast,
  formatDate,
  getCartTotalQty,
  getCartSubtotal,
  calculateShippingFee,
  toggleCartItem,
  updateCartQty,
  toggleFavoriteItem,
  applyVoucher,
  generateQrSvg
} from "./logic.js";

const $ = (selector) => document.querySelector(selector);

const INFO_PAGES = {
  return: {
    title: "Chính sách đổi trả",
    body: `<p>Hiệu sách Gáy Xanh hỗ trợ <b>đổi trả miễn phí trong vòng 7 ngày</b> kể từ ngày nhận sách nếu sản phẩm bị lỗi in ấn, rách bìa, thiếu trang hoặc giao nhầm đầu sách.</p>
           <p>Sách đổi trả cần còn nguyên tem nhãn, không bị viết vẽ hoặc thấm nước. Quý khách vui lòng mang theo mã đơn đặt hoặc liên hệ hotline <b>0236 123 4567</b>.</p>`
  },
  guide: {
    title: "Hướng dẫn đặt giữ & nhận sách",
    body: `<ol>
             <li>Chọn sách từ danh mục hoặc thanh tìm kiếm, bấm <b>Đặt giữ sách</b> (tối đa ${MAXB} cuốn/đơn).</li>
             <li>Mở <b>Giỏ sách</b>, điều chỉnh số lượng và áp mã giảm giá (nếu có).</li>
             <li>Chọn <b>Nhận tại chi nhánh</b> (miễn phí, giữ sách 3 ngày) hoặc <b>Giao hàng tận nơi</b> (freeship từ ${formatVnd(FREE_SHIP_MIN)}).</li>
             <li>Xác nhận đơn để nhận mã đặt chỗ <b>GX-XXXXX</b> kèm mã QR.</li>
           </ol>`
  },
  faq: {
    title: "Câu hỏi thường gặp (FAQ)",
    body: `<p><b>1. Đặt giữ sách có mất phí cọc không?</b><br>Hoàn toàn miễn phí. Bạn chỉ thanh toán khi đến nhận sách tại quầy hoặc khi nhận hàng.</p>
           <p><b>2. Tôi có thể hủy đơn sau khi đặt không?</b><br>Có. Vào mục <b>Đơn đặt</b> và bấm <b>Hủy đặt chỗ</b> bất cứ lúc nào.</p>
           <p><b>3. Mã giảm giá nào đang áp dụng?</b><br>Bạn có thể dùng <code>GAYXANH10</code>, <code>SINHVIEN</code> hoặc <code>GIAM30K</code> tùy giá trị đơn hàng.</p>`
  },
  about: {
    title: "Về Hiệu sách Gáy Xanh",
    body: `<p>Thành lập tại Đà Nẵng, <b>Hiệu sách Gáy Xanh</b> mang đến không gian chọn sách trực tuyến tiện lợi kết hợp trải nghiệm đọc và nhận sách trực tiếp tại hai chi nhánh Hải Châu và Sơn Trà.</p>`
  },
  careers: {
    title: "Tuyển dụng",
    body: `<p>Gáy Xanh thường xuyên tuyển dụng nhân viên bán hàng part-time/full-time yêu sách tại cơ sở Bạch Đằng và Võ Nguyên Giáp. Gửi CV về email <b>tuyendung@gayxanh.vn</b>.</p>`
  },
  contact: {
    title: "Liên hệ",
    body: `<p><b>Chi nhánh 1:</b> 12 Bạch Đằng, Hải Châu, Đà Nẵng<br><b>Chi nhánh 2:</b> 88 Võ Nguyên Giáp, Sơn Trà, Đà Nẵng<br><b>Hotline:</b> 0236 123 4567 (8:30–21:00 mỗi ngày)<br><b>Email:</b> hotro@gayxanh.vn</p>`
  },
  social: {
    title: "Kết nối cùng Gáy Xanh",
    body: `<p>Theo dõi <b>@hieusachgayxanh</b> trên Facebook, Instagram và TikTok để cập nhật lịch ra mắt sách mới, workshop đọc sách cuối tuần và mã ưu đãi hàng tháng.</p>`
  }
};

const state = {
  books: FALLBACK_BOOKS,
  vouchers: VOUCHERS,
  reviews: {},
  view: "shop",
  q: "",
  cat: "Tất cả",
  sort: "default",
  inStockOnly: false,
  favs: [],
  cart: [],
  bookings: [],
  modalBookId: null,
  adminPin: sessionStorage.getItem("gx-admin-pin") || "",
  adminTab: "orders",
  adminStatusFilter: "all",
  adminStats: null,
  f: { deliveryType: "pickup", store: 0, date: "", slot: "", address: "", name: "", phone: "", email: "", note: "", voucherCode: "" },
  appliedVoucher: null,
  voucherMsg: "",
  err: "",
  done: null
};

function initTheme() {
  const saved = localStorage.getItem("gx-theme");
  if (saved === "dark" || saved === "light") {
    document.documentElement.dataset.theme = saved;
  }
  updateThemeButton();
}

function updateThemeButton() {
  const btn = $("#theme-btn");
  if (!btn) return;
  const current = document.documentElement.dataset.theme;
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = current ? current === "dark" : prefersDark;
  btn.textContent = isDark ? "☀️" : "🌙";
  btn.title = isDark ? "Chuyển sang giao diện Sáng" : "Chuyển sang giao diện Tối";
}

function toggleTheme() {
  const current = document.documentElement.dataset.theme;
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = current ? current === "dark" : prefersDark;
  const next = isDark ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  localStorage.setItem("gx-theme", next);
  updateThemeButton();
}

try {
  state.favs = JSON.parse(localStorage.getItem("gx-favs") || "[]");
} catch {
  state.favs = [];
}

try {
  const savedCart = JSON.parse(localStorage.getItem("gx-cart") || "[]");
  state.cart = Array.isArray(savedCart)
    ? savedCart.map((x) => (typeof x === "number" ? { id: x, qty: 1 } : { id: Number(x.id), qty: Number(x.qty) || 1 }))
    : [];
} catch {
  state.cart = [];
}

function saveFavs() {
  try {
    localStorage.setItem("gx-favs", JSON.stringify(state.favs));
  } catch {
    // ignore
  }
}

function saveCart() {
  try {
    localStorage.setItem("gx-cart", JSON.stringify(state.cart));
  } catch {
    // ignore
  }
}

let toastTimer;
function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("on"), 2600);
}

async function syncFromServer() {
  try {
    const reqs = [fetch("/api/books"), fetch("/api/bookings")];
    if (state.adminPin) {
      reqs.push(fetch("/api/admin/stats", { headers: { "x-admin-pin": state.adminPin } }));
    }
    const [booksRes, bookingsRes, statsRes] = await Promise.all(reqs);
    if (booksRes.ok) {
      const data = await booksRes.json();
      if (Array.isArray(data.books)) {
        state.books = data.books;
        const revMap = {};
        for (const b of data.books) {
          revMap[b.id] = b.reviews || [];
        }
        state.reviews = revMap;
      }
      if (Array.isArray(data.vouchers)) state.vouchers = data.vouchers;
    }
    if (bookingsRes.ok) {
      const data = await bookingsRes.json();
      if (Array.isArray(data.bookings)) state.bookings = data.bookings;
    }
    if (statsRes && statsRes.ok) {
      const data = await statsRes.json();
      state.adminStats = data.stats;
    }
  } catch {
    // Fallback gracefully if offline
  }
  render();
}

function getBookReviews(bookId) {
  return state.reviews[bookId] || [];
}

function getAverageRating(bookId) {
  const revs = getBookReviews(bookId);
  if (!revs.length) return (4.5 + (bookId % 5) * 0.1).toFixed(1);
  const avg = revs.reduce((s, r) => s + r.rating, 0) / revs.length;
  return avg.toFixed(1);
}

function renderCard(b) {
  const avail = getAvailableStock(b, state.bookings);
  const inCart = state.cart.some((item) => item.id === b.id);
  const isSale = b.id % 2 === 0;
  const isFav = state.favs.includes(b.id);
  const stockLabel =
    avail === 0
      ? `<span class="low">Hết sách</span>`
      : avail <= 2
      ? `<span class="low">Còn ${avail} cuốn</span>`
      : `Còn ${avail} cuốn`;
  const oldPrice = Math.round((b.p * 1.18) / 1000) * 1000;
  const revs = getBookReviews(b.id);

  return `<article class="book">
    <div class="cwrap">
      <div class="cover" data-detail="${b.id}" role="button" tabindex="0" aria-label="Xem chi tiết ${escapeHtml(b.t)}" style="background:linear-gradient(160deg,${b.c1},#000a 190%),${b.c1}">
        <span>${escapeHtml(b.a)}</span>
        <h3>${escapeHtml(b.t)}</h3>
      </div>
      ${isSale ? `<span class="badge">-15%</span>` : ""}
      <button class="heart" data-fav="${b.id}" aria-pressed="${isFav}" aria-label="${isFav ? "Bỏ yêu thích" : "Thêm vào yêu thích"}">${isFav ? "♥" : "♡"}</button>
    </div>
    <button class="book-title-link" data-detail="${b.id}">${escapeHtml(b.t)}</button>
    <div class="stars" aria-label="${getAverageRating(b.id)} sao">★ ${getAverageRating(b.id)} <span style="color:var(--mute);font-size:12px">(${revs.length || 1} đánh giá)</span></div>
    <div class="meta">
      <span class="price">${formatVnd(b.p)}${isSale ? `<span class="old">${formatVnd(oldPrice)}</span>` : ""}</span>
      <span>${stockLabel}</span>
    </div>
    <div style="font-size:15px;color:var(--mute)">${escapeHtml(b.d)}</div>
    <button class="btn ${inCart ? "alt" : ""}" data-add="${b.id}" ${avail === 0 && !inCart ? "disabled" : ""}>
      ${inCart ? "Bỏ khỏi giỏ giữ sách" : avail === 0 ? "Tạm hết" : "Đặt giữ sách"}
    </button>
  </article>`;
}

function renderGrid(ids) {
  return `<div class="grid">${ids
    .map((id) => state.books.find((b) => b.id === id))
    .filter(Boolean)
    .map(renderCard)
    .join("")}</div>`;
}

function renderCatalogPage() {
  const list = filterBooks(state.books, {
    q: state.q,
    cat: state.cat,
    sort: state.sort,
    inStockOnly: state.inStockOnly,
    bookings: state.bookings,
    bestIds: BEST,
    newIds: NEW
  });
  const title = state.q ? `Kết quả cho "${escapeHtml(state.q)}"` : escapeHtml(state.cat);
  const subtitle = `${list.length} đầu sách${state.cat === "Khuyến mãi" ? " đang giảm 15%" : ""}${
    state.q && state.cat !== "Tất cả" ? ` trong mục ${escapeHtml(state.cat)}` : ""
  }`;

  $("#main").innerHTML = `
    <section class="hero">
      <h1 class="ph">${title}</h1>
      <div class="search-meta">
        <p class="sans" style="color:var(--mute)">${subtitle}</p>
        ${state.q ? `<button class="btn alt sm" id="clear-search">Xóa tìm kiếm</button>` : ""}
      </div>
    </section>
    <div class="chips" role="group" aria-label="Thể loại">
      ${["Tất cả", "Bán chạy", "Sách mới", "Khuyến mãi", ...CATS]
        .map((c) => `<button class="chip" data-cat="${c}" aria-pressed="${c === state.cat}">${c}</button>`)
        .join("")}
    </div>
    <div class="filter-bar">
      <label class="chk">
        <input type="checkbox" id="chk-stock" ${state.inStockOnly ? "checked" : ""}>
        Chỉ hiện sách còn hàng
      </label>
      <div class="sans" style="display:flex;align-items:center;gap:8px;font-size:14px">
        <span>Sắp xếp:</span>
        <select id="sort-select" aria-label="Sắp xếp sách">
          <option value="default" ${state.sort === "default" ? "selected" : ""}>Mặc định</option>
          <option value="price-asc" ${state.sort === "price-asc" ? "selected" : ""}>Giá: Thấp → Cao</option>
          <option value="price-desc" ${state.sort === "price-desc" ? "selected" : ""}>Giá: Cao → Thấp</option>
          <option value="title-asc" ${state.sort === "title-asc" ? "selected" : ""}>Tên sách: A → Z</option>
        </select>
      </div>
    </div>
    ${list.length ? renderGrid(list.map((b) => b.id)) : `<div class="empty">Không tìm thấy sách phù hợp.</div>`}
  `;

  $("#chk-stock").onchange = (e) => {
    state.inStockOnly = e.target.checked;
    render();
  };
  $("#sort-select").onchange = (e) => {
    state.sort = e.target.value;
    render();
  };
}

function renderShop() {
  if (state.cat !== "Tất cả" || state.q.trim() !== "" || state.sort !== "default" || state.inStockOnly) {
    renderCatalogPage();
    return;
  }

  const trioCovers = [1, 3, 5]
    .map((id) => state.books.find((b) => b.id === id))
    .filter(Boolean)
    .map((b) => `<div class="cover" style="background:${b.c1}"><span>${escapeHtml(b.a)}</span><h3>${escapeHtml(b.t)}</h3></div>`)
    .join("");

  const otherIds = state.books.filter((b) => !BEST.includes(b.id) && !NEW.includes(b.id)).map((b) => b.id);

  $("#main").innerHTML = `
    <section class="banner">
      <div>
        <h1>Chọn sách hôm nay, nhận tại quầy hoặc giao tận nơi.</h1>
        <p>Đặt giữ sách miễn phí, chọn chi nhánh và giờ hẹn hoặc giao tận nhà (freeship từ ${formatVnd(FREE_SHIP_MIN)}).</p>
        <button class="btn" id="cta">Chọn sách để đặt giữ</button>
      </div>
      <div class="trio" aria-hidden="true">${trioCovers}</div>
    </section>
    <div class="cats">${CATS.map((c) => `<a href="#" data-cat="${c}">${c}</a>`).join("")}</div>
    <div class="sh" id="best"><h2>Sách bán chạy</h2><a href="#" data-cat="Bán chạy">Xem tất cả</a></div>
    ${renderGrid(BEST)}
    <div class="promo">
      <div><b>Giữ sách hoặc Giao tận nơi</b>Linh hoạt nhận tại quầy hoặc giao hàng nội thành.</div>
      <div><b>Hai chi nhánh</b>Hải Châu và Sơn Trà, mở cửa 8:30–21:00.</div>
      <div><b>Mã QR & Voucher</b>Nhận mã QR nhanh gọn và ưu đãi tại quầy.</div>
    </div>
    <div class="sh"><h2>Sách mới về</h2><a href="#" data-cat="Sách mới">Xem tất cả</a></div>
    ${renderGrid(NEW)}
    <div class="sh"><h2>Thêm sách để khám phá</h2></div>
    ${renderGrid(otherIds)}
    <form class="news" id="news-form">
      <div>
        <h2>Nhận tin sách mới mỗi tuần</h2>
        <span style="color:var(--mute)">Gợi ý đọc và ưu đãi dành cho bạn đọc Gáy Xanh.</span>
      </div>
      <div>
        <input id="news-email" type="email" placeholder="Email của bạn" aria-label="Email nhận tin" required>
        <button class="btn" type="submit">Đăng ký</button>
      </div>
    </form>
  `;

  $("#news-form").onsubmit = async (e) => {
    e.preventDefault();
    const email = $("#news-email").value.trim();
    try {
      const res = await fetch("/api/newsletter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email })
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || "Đăng ký chưa thành công.");
        return;
      }
      $("#news-email").value = "";
      toast("Đã đăng ký nhận tin sách mới thành công!");
    } catch {
      toast("Không kết nối được máy chủ.");
    }
  };
}

function renderFavs() {
  const list = state.favs.filter((id) => state.books.some((b) => b.id === id));
  $("#main").innerHTML = `
    <section class="hero">
      <h1 class="ph">Sách yêu thích</h1>
      <p class="sans" style="color:var(--mute)">Những cuốn bạn đã lưu. Bấm Đặt giữ sách để hẹn giờ nhận.</p>
    </section>
    ${
      list.length
        ? renderGrid(list)
        : `<div class="empty">Bạn chưa lưu cuốn nào. Bấm ♡ trên bìa sách để lưu lại.<br><br><button class="btn" style="width:auto" data-cat="Tất cả">Xem tất cả sách</button></div>`
    }
  `;
}

function statusBadge(status) {
  if (status === "completed") return `<span class="tag done">Đã giao sách</span>`;
  if (status === "cancelled") return `<span class="tag x2">Đã hủy</span>`;
  return `<span class="tag">Đang xử lý / Giữ sách</span>`;
}

function renderMine() {
  const list = [...state.bookings].reverse();
  $("#main").innerHTML = `
    <section class="hero" style="grid-template-columns:1fr">
      <div>
        <h1>Đơn đặt của tôi</h1>
        <p>Đưa mã đặt chỗ hoặc mã QR cho nhân viên khi đến nhận sách. Bạn có thể hủy bất cứ lúc nào khi đơn chưa giao.</p>
      </div>
    </section>
    ${
      list.length
        ? list
            .map((b) => {
              const itemsText = getBookingItems(b)
                .map((it) => {
                  const book = state.books.find((x) => x.id === it.id);
                  return `${escapeHtml(book?.t || "#" + it.id)} (×${it.qty})`;
                })
                .join(", ");
              const deliveryInfo =
                b.deliveryType === "delivery"
                  ? `Giao tận nơi: ${escapeHtml(b.address)} · Phí ship: ${b.shippingFee ? formatVnd(b.shippingFee) : "Miễn phí"}`
                  : `${formatDate(b.date)} lúc ${escapeHtml(b.slot)} · ${STORES[b.store]}`;
              const priceLine = b.total
                ? `<div class="sans" style="font-size:14px">Tổng thanh toán: <b>${formatVnd(b.total)}</b>${
                    b.discount ? ` <span style="color:var(--ok)">(Đã giảm ${formatVnd(b.discount)} - ${escapeHtml(b.voucherCode)})</span>` : ""
                  }</div>`
                : "";
              return `<div class="bk">
                <div style="display:flex;justify-content:space-between;align-items:center">
                  <span class="code">${escapeHtml(b.code)}</span>
                  ${statusBadge(b.status)}
                </div>
                <div>${itemsText}</div>
                ${priceLine}
                <div class="sans" style="font-size:15px;color:var(--mute)">
                  ${deliveryInfo}<br>
                  ${escapeHtml(b.name)} · ${escapeHtml(b.phone)}${b.note ? "<br>Ghi chú: " + escapeHtml(b.note) : ""}
                </div>
                ${
                  b.status === "active"
                    ? `<div class="qr-box">
                        ${generateQrSvg(b.code)}
                        <div class="sans" style="font-size:13px;color:var(--mute)">
                          ${b.deliveryType === "delivery" ? "Mã QR đối chiếu khi nhận hàng." : `Quét mã tại quầy chi nhánh <b>${STORES[b.store]}</b>.`}<br><br>
                          <button class="btn danger" data-cancel="${escapeHtml(b.code)}">Hủy đơn</button>
                        </div>
                      </div>`
                    : ""
                }
              </div>`;
            })
            .join("")
        : `<div class="empty">Bạn chưa có đơn đặt nào.<br><br><button class="btn" style="width:auto" id="go">Chọn sách ngay</button></div>`
    }
  `;

  document.querySelectorAll("[data-cancel]").forEach((btn) => {
    btn.onclick = async () => {
      const code = btn.dataset.cancel;
      if (!confirm(`Hủy đơn ${code}? Sách sẽ được trả về kho cho khách khác.`)) return;
      try {
        const res = await fetch(`/api/bookings/${encodeURIComponent(code)}/cancel`, { method: "PATCH" });
        const data = await res.json();
        if (!res.ok) {
          toast(data.error || "Không thể hủy đơn.");
          return;
        }
        await syncFromServer();
        toast(`Đã hủy đơn ${code}.`);
      } catch {
        toast("Không kết nối được máy chủ.");
      }
    };
  });

  const goBtn = $("#go");
  if (goBtn) {
    goBtn.onclick = () => {
      state.view = "shop";
      render();
    };
  }
}

function renderAdmin() {
  if (!state.adminPin) {
    $("#main").innerHTML = `
      <div class="pin-box">
        <h1 style="margin:0 0 8px;font-size:28px">Quản trị Gáy Xanh</h1>
        <p class="sans" style="color:var(--mute);font-size:14px">Nhập mã PIN nhân viên để quản lý đơn hàng và kho sách (mặc định: <code>1234</code>).</p>
        <form id="admin-login-form" style="display:grid;gap:10px;margin-top:16px">
          <input id="admin-pin-input" type="password" inputmode="numeric" placeholder="Nhập mã PIN" required>
          <button class="btn" type="submit">Đăng nhập quản trị</button>
        </form>
      </div>
    `;
    $("#admin-login-form").onsubmit = async (e) => {
      e.preventDefault();
      const pin = $("#admin-pin-input").value.trim();
      try {
        const res = await fetch("/api/admin/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pin })
        });
        if (!res.ok) {
          toast("Mã PIN không đúng.");
          return;
        }
        state.adminPin = pin;
        sessionStorage.setItem("gx-admin-pin", pin);
        await syncFromServer();
        toast("Đã đăng nhập chế độ Quản trị.");
      } catch {
        toast("Không kết nối được máy chủ.");
      }
    };
    return;
  }

  const stats = state.adminStats || { totalOrders: 0, activeOrders: 0, completedOrders: 0, estimatedRevenue: 0, topBooks: [] };
  const filteredBookings = [...state.bookings]
    .reverse()
    .filter((b) => state.adminStatusFilter === "all" || b.status === state.adminStatusFilter);

  $("#main").innerHTML = `
    <section class="hero" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
      <div>
        <h1 class="ph">Quản trị cửa hàng</h1>
        <p class="sans" style="color:var(--mute)">Theo dõi đơn đặt, giao hàng và tồn kho SQLite theo thời gian thực.</p>
      </div>
      <button class="btn alt sm" id="admin-logout">Đăng xuất</button>
    </section>

    <div class="admin-stats">
      <div class="stat-card"><small>Tổng đơn hàng</small><b>${stats.totalOrders}</b></div>
      <div class="stat-card"><small>Đang giữ / Chờ giao</small><b>${stats.activeOrders}</b></div>
      <div class="stat-card"><small>Đã giao thành công</small><b>${stats.completedOrders}</b></div>
      <div class="stat-card"><small>Doanh thu ước tính</small><b>${formatVnd(stats.estimatedRevenue)}</b></div>
    </div>

    <div class="admin-tabs">
      <button class="chip" data-atab="orders" aria-pressed="${state.adminTab === "orders"}">Quản lý đơn (${state.bookings.length})</button>
      <button class="chip" data-atab="inventory" aria-pressed="${state.adminTab === "inventory"}">Kho sách (${state.books.length})</button>
    </div>

    ${
      state.adminTab === "orders"
        ? `
      <div class="chips" style="margin-bottom:14px">
        <button class="chip" data-afilter="all" aria-pressed="${state.adminStatusFilter === "all"}">Tất cả</button>
        <button class="chip" data-afilter="active" aria-pressed="${state.adminStatusFilter === "active"}">Đang giữ / Chờ giao</button>
        <button class="chip" data-afilter="completed" aria-pressed="${state.adminStatusFilter === "completed"}">Đã giao</button>
        <button class="chip" data-afilter="cancelled" aria-pressed="${state.adminStatusFilter === "cancelled"}">Đã hủy</button>
      </div>
      ${
        filteredBookings.length
          ? filteredBookings
              .map((b) => {
                const itemsText = getBookingItems(b)
                  .map((it) => `${escapeHtml(state.books.find((x) => x.id === it.id)?.t || "#" + it.id)} ×${it.qty}`)
                  .join(", ");
                const methodText =
                  b.deliveryType === "delivery"
                    ? `Giao tận nơi: ${escapeHtml(b.address)}`
                    : `Tại quầy: ${STORES[b.store]} (${formatDate(b.date)} ${escapeHtml(b.slot)})`;
                return `<div class="bk">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                    <span class="code">${escapeHtml(b.code)} · ${formatVnd(b.total)}</span>
                    ${statusBadge(b.status)}
                  </div>
                  <div>${itemsText}</div>
                  <div class="sans" style="font-size:14px;color:var(--mute)">${methodText} · ${escapeHtml(b.name)} (${escapeHtml(b.phone)})</div>
                  ${
                    b.status === "active"
                      ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">
                          <button class="btn sm" data-acomplete="${escapeHtml(b.code)}">✓ Xác nhận đã giao</button>
                          <button class="btn danger sm" data-acancel="${escapeHtml(b.code)}">Hủy đơn</button>
                        </div>`
                      : ""
                  }
                </div>`;
              })
              .join("")
          : `<div class="empty">Chưa có đơn nào trong mục này.</div>`
      }`
        : `
      <div class="admin-panel">
        <h3 style="margin:0 0 12px">Thêm sách mới vào kho</h3>
        <form id="add-book-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px">
          <input id="nb-t" placeholder="Tên sách *" required>
          <input id="nb-a" placeholder="Tác giả *" required>
          <select id="nb-c">${CATS.map((c) => `<option value="${c}">${c}</option>`).join("")}</select>
          <input id="nb-p" type="number" min="1000" step="1000" placeholder="Giá (VNĐ) *" required>
          <input id="nb-s" type="number" min="0" placeholder="Tồn kho *" required>
          <button class="btn" type="submit">+ Thêm sách</button>
        </form>
      </div>
      <div class="admin-panel">
        <h3 style="margin:0 0 12px">Cập nhật giá & tồn kho</h3>
        ${state.books
          .map(
            (b) => `<div class="inv-row">
              <div><b>${escapeHtml(b.t)}</b><br><small class="sans" style="color:var(--mute)">${escapeHtml(b.a)} · ${escapeHtml(b.c)}</small></div>
              <input type="number" min="1000" step="1000" value="${b.p}" data-inv-p="${b.id}" aria-label="Giá ${escapeHtml(b.t)}">
              <input type="number" min="0" value="${b.s}" data-inv-s="${b.id}" aria-label="Tồn kho ${escapeHtml(b.t)}">
              <button class="btn alt sm" data-inv-save="${b.id}">Lưu</button>
            </div>`
          )
          .join("")}
      </div>`
    }
  `;

  $("#admin-logout").onclick = () => {
    state.adminPin = "";
    sessionStorage.removeItem("gx-admin-pin");
    render();
  };
  document.querySelectorAll("[data-atab]").forEach((btn) => {
    btn.onclick = () => {
      state.adminTab = btn.dataset.atab;
      render();
    };
  });
  document.querySelectorAll("[data-afilter]").forEach((btn) => {
    btn.onclick = () => {
      state.adminStatusFilter = btn.dataset.afilter;
      render();
    };
  });
  document.querySelectorAll("[data-acomplete]").forEach((btn) => {
    btn.onclick = async () => {
      const code = btn.dataset.acomplete;
      const res = await fetch(`/api/bookings/${encodeURIComponent(code)}/complete`, {
        method: "PATCH",
        headers: { "x-admin-pin": state.adminPin }
      });
      const data = await res.json();
      if (!res.ok) return toast(data.error || "Thao tác thất bại.");
      await syncFromServer();
      toast(`Đã xác nhận giao đơn ${code}.`);
    };
  });
  document.querySelectorAll("[data-acancel]").forEach((btn) => {
    btn.onclick = async () => {
      const code = btn.dataset.acancel;
      const res = await fetch(`/api/bookings/${encodeURIComponent(code)}/cancel`, { method: "PATCH" });
      const data = await res.json();
      if (!res.ok) return toast(data.error || "Thao tác thất bại.");
      await syncFromServer();
      toast(`Đã hủy đơn ${code}.`);
    };
  });

  const addBookForm = $("#add-book-form");
  if (addBookForm) {
    addBookForm.onsubmit = async (e) => {
      e.preventDefault();
      const res = await fetch("/api/books", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-admin-pin": state.adminPin },
        body: JSON.stringify({
          t: $("#nb-t").value,
          a: $("#nb-a").value,
          c: $("#nb-c").value,
          p: Number($("#nb-p").value),
          s: Number($("#nb-s").value)
        })
      });
      const data = await res.json();
      if (!res.ok) return toast(data.error || "Không thêm được sách.");
      await syncFromServer();
      toast(`Đã thêm sách "${data.book.t}".`);
    };
  }

  document.querySelectorAll("[data-inv-save]").forEach((btn) => {
    btn.onclick = async () => {
      const id = Number(btn.dataset.invSave);
      const p = Number(document.querySelector(`[data-inv-p="${id}"]`).value);
      const s = Number(document.querySelector(`[data-inv-s="${id}"]`).value);
      const res = await fetch(`/api/books/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-admin-pin": state.adminPin },
        body: JSON.stringify({ p, s })
      });
      if (!res.ok) return toast("Không cập nhật được.");
      await syncFromServer();
      toast("Đã cập nhật kho sách.");
    };
  });
}

function render() {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.setAttribute("aria-current", String(tab.dataset.v === state.view));
  });
  $("#cc").textContent = getCartTotalQty(state.cart);
  const activeCount = getActiveBookings(state.bookings).length;
  $("#mc").textContent = activeCount ? `(${activeCount})` : "";
  $("#fc").textContent = state.favs.length ? `(${state.favs.length})` : "";

  if (state.view === "shop") renderShop();
  else if (state.view === "favs") renderFavs();
  else if (state.view === "mine") renderMine();
  else renderAdmin();
}

function openInfoModal(key) {
  const info = INFO_PAGES[key];
  if (!info) return;
  state.modalBookId = null;
  $("#book-modal").innerHTML = `
    <button class="x" id="modal-close" aria-label="Đóng" style="float:right;font-size:28px">×</button>
    <h2 id="modal-title" style="margin:0 0 12px">${info.title}</h2>
    <div>${info.body}</div>
  `;
  $("#modal-close").onclick = closeBookModal;
  $("#modal-scrim").classList.add("on");
  $("#modal-scrim").setAttribute("aria-hidden", "false");
}

function openBookModal(bookId) {
  state.modalBookId = bookId;
  renderBookModal();
  $("#modal-scrim").classList.add("on");
  $("#modal-scrim").setAttribute("aria-hidden", "false");
}

function closeBookModal() {
  state.modalBookId = null;
  $("#modal-scrim").classList.remove("on");
  $("#modal-scrim").setAttribute("aria-hidden", "true");
}

function renderBookModal() {
  const b = state.books.find((x) => x.id === state.modalBookId);
  if (!b) return;
  const avail = getAvailableStock(b, state.bookings);
  const inCart = state.cart.some((it) => it.id === b.id);
  const revs = getBookReviews(b.id);

  $("#book-modal").innerHTML = `
    <button class="x" id="modal-close" aria-label="Đóng" style="float:right;font-size:28px">×</button>
    <div class="modal-top">
      <div class="cover" style="background:linear-gradient(160deg,${b.c1},#000a 190%),${b.c1}">
        <span>${escapeHtml(b.a)}</span>
        <h3>${escapeHtml(b.t)}</h3>
      </div>
      <div>
        <h2 id="modal-title" style="margin:0 0 4px">${escapeHtml(b.t)}</h2>
        <div class="sans" style="color:var(--mute);margin-bottom:8px">Tác giả: <b>${escapeHtml(b.a)}</b> · ★ ${getAverageRating(b.id)}</div>
        <div class="price" style="font-size:22px">${formatVnd(b.p)}</div>
        <div class="specs">
          <span>Thể loại: <b>${escapeHtml(b.c)}</b></span>
          <span>Tình trạng: <b>${avail > 0 ? `Còn ${avail} cuốn` : "Hết sách"}</b></span>
          <span>NXB: <b>${escapeHtml(b.pub || "Đang cập nhật")}</b></span>
          <span>Số trang: <b>${b.pages || "—"} (${b.year || "—"})</b></span>
        </div>
        <p style="margin:0 0 14px">${escapeHtml(b.d)}</p>
        <button class="btn ${inCart ? "alt" : ""}" id="modal-add" ${avail === 0 && !inCart ? "disabled" : ""}>
          ${inCart ? "Bỏ khỏi giỏ giữ sách" : avail === 0 ? "Tạm hết" : "Đặt giữ sách"}
        </button>
      </div>
    </div>
    <div class="reviews-sec">
      <h3 style="margin:0 0 8px">Đánh giá từ bạn đọc (${revs.length})</h3>
      ${
        revs.length
          ? revs
              .map(
                (r) => `<div class="review-item">
                  <div class="sans" style="display:flex;justify-content:space-between;font-size:14px">
                    <b>${escapeHtml(r.author)}</b>
                    <span style="color:var(--gold)">${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}</span>
                  </div>
                  <div style="font-size:15px;margin-top:4px">${escapeHtml(r.comment)}</div>
                </div>`
              )
              .join("")
          : `<div class="sans" style="color:var(--mute);font-size:14px">Chưa có nhận xét nào. Hãy là người đầu tiên đánh giá cuốn sách này!</div>`
      }
      <form class="review-form" id="review-form">
        <b class="sans" style="font-size:14px">Viết nhận xét của bạn</b>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <input id="rv-author" placeholder="Tên của bạn" style="flex:1 1 160px" required>
          <select id="rv-rating" style="width:auto">
            <option value="5">5 ★ Tuyệt vời</option>
            <option value="4">4 ★ Rất hay</option>
            <option value="3">3 ★ Tạm ổn</option>
            <option value="2">2 ★ Chưa ưng</option>
            <option value="1">1 ★ Kém</option>
          </select>
        </div>
        <textarea id="rv-comment" rows="2" placeholder="Cảm nhận của bạn về cuốn sách…" required></textarea>
        <button class="btn" type="submit" style="width:auto">Gửi đánh giá</button>
      </form>
    </div>
  `;

  $("#modal-close").onclick = closeBookModal;
  $("#modal-add").onclick = () => {
    handleToggleCart(b.id);
    renderBookModal();
  };
  $("#review-form").onsubmit = async (e) => {
    e.preventDefault();
    const author = $("#rv-author").value.trim();
    const rating = Number($("#rv-rating").value);
    const comment = $("#rv-comment").value.trim();
    try {
      const res = await fetch(`/api/books/${b.id}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ author, rating, comment })
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || "Không thể gửi đánh giá.");
        return;
      }
      state.reviews[b.id] = data.reviews;
      renderBookModal();
      render();
      toast("Cảm ơn bạn đã gửi đánh giá!");
    } catch {
      toast("Không kết nối được máy chủ.");
    }
  };
}

function keepFormValues() {
  const getVal = (id) => ($("#" + id) || {}).value;
  if ($("#nm")) {
    state.f.name = getVal("nm") || "";
    state.f.phone = getVal("ph") || "";
    state.f.email = getVal("em") || "";
    state.f.note = getVal("nt") || "";
  }
  if ($("#addr")) {
    state.f.address = getVal("addr") || "";
  }
  if ($("#vc-input")) {
    state.f.voucherCode = getVal("vc-input") || "";
  }
}

function renderDrawer() {
  const drawer = $("#drawer");
  if (state.done) {
    const b = state.done;
    const itemsHtml = getBookingItems(b)
      .map((it) => {
        const bk = state.books.find((x) => x.id === it.id);
        return `• ${escapeHtml(bk?.t || "#" + it.id)} × ${it.qty}`;
      })
      .join("<br>");
    const deliveryHtml =
      b.deliveryType === "delivery"
        ? `Giao tận nơi: ${escapeHtml(b.address)}<br>Phí ship: ${b.shippingFee ? formatVnd(b.shippingFee) : "Miễn phí"}<br>`
        : `${formatDate(b.date)} lúc ${escapeHtml(b.slot)}<br>${STORES[b.store]}<br>`;

    drawer.innerHTML = `
      <button class="x" id="cl" aria-label="Đóng" style="float:right;font-size:28px">×</button>
      <h2>Đặt đơn thành công</h2>
      <p class="sans" style="color:var(--mute)">Cảm ơn ${escapeHtml(b.name)}. Hãy giữ mã đơn và mã QR để đối chiếu khi nhận sách.</p>
      <div class="ticket">
        <div class="code">${escapeHtml(b.code)}</div>
        <div class="sans">
          ${itemsHtml}<br><br>
          ${deliveryHtml}
          ${b.discount ? `Giảm giá (${escapeHtml(b.voucherCode)}): -${formatVnd(b.discount)}<br>` : ""}
          <b>Tổng thanh toán: ${formatVnd(b.total)}</b>
        </div>
        <div class="qr-box">
          ${generateQrSvg(b.code)}
          <span class="sans" style="font-size:13px;color:var(--mute)">Mã QR nhận sách</span>
        </div>
      </div>
      <button class="btn" id="mine2">Xem đơn đặt của tôi</button>
      <div style="height:8px"></div>
      <button class="btn alt" id="cl2">Tiếp tục chọn sách</button>
    `;
    $("#cl").onclick = $("#cl2").onclick = closeDrawer;
    $("#mine2").onclick = () => {
      closeDrawer();
      state.view = "mine";
      render();
    };
    return;
  }

  const cartLines = state.cart
    .map((item) => ({ item, book: state.books.find((b) => b.id === item.id) }))
    .filter((x) => x.book);
  const totalQty = getCartTotalQty(state.cart);
  const subtotal = getCartSubtotal(state.cart, state.books);

  let discount = 0;
  if (state.f.voucherCode) {
    const vCheck = applyVoucher(state.f.voucherCode, subtotal, state.vouchers);
    if (vCheck.ok) {
      discount = vCheck.discount;
      state.appliedVoucher = vCheck.voucher;
    } else {
      state.appliedVoucher = null;
    }
  }
  const f = state.f;
  const shippingFee = calculateShippingFee(f.deliveryType, subtotal, SHIPPING_FEE, FREE_SHIP_MIN);
  const finalTotal = Math.max(0, subtotal - discount) + shippingFee;
  const ds = getNextDays(7);

  drawer.innerHTML = `
    <button class="x" id="cl" aria-label="Đóng" style="float:right;font-size:28px">×</button>
    <h2>Giỏ giữ sách</h2>
    <div class="sans" style="color:var(--mute);font-size:14px">Thanh toán khi nhận sách (tối đa ${MAXB} cuốn)</div>
    ${
      cartLines.length
        ? cartLines
            .map(({ item, book }) => {
              const avail = getAvailableStock(book, state.bookings);
              return `<div class="line">
                <span>${escapeHtml(book.t)}<br><small class="sans" style="color:var(--mute)">${formatVnd(book.p)} · Còn ${avail}</small></span>
                <div class="qty-ctrl">
                  <button type="button" data-qty="${book.id}" data-d="-1" aria-label="Giảm số lượng">−</button>
                  <span>${item.qty}</span>
                  <button type="button" data-qty="${book.id}" data-d="1" aria-label="Tăng số lượng">+</button>
                </div>
                <button class="x" data-rm="${book.id}" aria-label="Bỏ ${escapeHtml(book.t)}">×</button>
              </div>`;
            })
            .join("") +
          `
          <div class="voucher-box">
            <div class="sans" style="font-size:13px;font-weight:700;margin-bottom:6px">Mã giảm giá (Voucher)</div>
            <div class="voucher-row">
              <input id="vc-input" placeholder="Nhập mã (vd: GAYXANH10)" value="${escapeHtml(f.voucherCode)}">
              <button type="button" class="btn alt" id="vc-apply">Áp dụng</button>
            </div>
            <div class="voucher-hints">
              ${state.vouchers.map((v) => `<button type="button" data-vc="${v.code}" title="${escapeHtml(v.label)}">${v.code}</button>`).join("")}
            </div>
            ${state.voucherMsg ? `<div class="sans" style="font-size:13px;margin-top:6px;color:${discount ? "var(--ok)" : "var(--err)"}">${escapeHtml(state.voucherMsg)}</div>` : ""}
          </div>
          <div class="line sans"><span>Tạm tính (${totalQty} cuốn)</span><span>${formatVnd(subtotal)}</span></div>
          ${discount ? `<div class="line sans" style="color:var(--ok)"><span>Giảm giá (${escapeHtml(state.appliedVoucher.code)})</span><span>-${formatVnd(discount)}</span></div>` : ""}
          ${f.deliveryType === "delivery" ? `<div class="line sans"><span>Phí giao hàng</span><span>${shippingFee ? formatVnd(shippingFee) : "Miễn phí"}</span></div>` : ""}
          <div class="line sans"><span><b>Tổng thanh toán</b></span><b>${formatVnd(finalTotal)}</b></div>`
        : `<div class="empty">Giỏ đang trống. Thêm sách từ danh mục để bắt đầu.</div>`
    }
    ${
      cartLines.length
        ? `
      <div class="sec">Hình thức nhận sách</div>
      <div class="chips">
        <button class="chip" data-del="pickup" aria-pressed="${f.deliveryType === "pickup"}">Nhận tại cửa hàng (Miễn phí)</button>
        <button class="chip" data-del="delivery" aria-pressed="${f.deliveryType === "delivery"}">Giao tận nơi (${subtotal >= FREE_SHIP_MIN ? "Freeship" : formatVnd(SHIPPING_FEE)})</button>
      </div>
      ${
        f.deliveryType === "pickup"
          ? `
        <div class="sec">Chi nhánh nhận sách</div>
        <div class="chips">${STORES.map((s, i) => `<button class="chip" data-st="${i}" aria-pressed="${f.store === i}">${s}</button>`).join("")}</div>
        <div class="sec">Ngày hẹn</div>
        <div class="chips">${ds.map((x) => `<button class="chip" data-dt="${x.iso}" aria-pressed="${f.date === x.iso}">${x.lbl}</button>`).join("")}</div>
        <div class="sec">Giờ hẹn</div>
        ${
          f.date
            ? `<div class="slots">${SLOTS.map((sl) => {
                const left = CAP - getSlotUsed(state.bookings, f.store, f.date, sl);
                const off = left <= 0 || isSlotPast(f.date, sl);
                return `<button class="slot" data-sl="${sl}" aria-pressed="${f.slot === sl}" ${off ? "disabled" : ""}>${sl}<small>${
                  off ? (left <= 0 ? "Đã đầy" : "Đã qua") : `Còn ${left} chỗ`
                }</small></button>`;
              }).join("")}</div>`
            : `<div class="sans" style="color:var(--mute);font-size:14px">Chọn ngày để xem các khung giờ còn trống.</div>`
        }`
          : `
        <div class="sec">Địa chỉ giao hàng</div>
        <div class="fld"><label for="addr">Địa chỉ nhận sách (Đà Nẵng)</label><input id="addr" placeholder="Số nhà, đường, phường/quận…" value="${escapeHtml(f.address)}"></div>`
      }
      <div class="sec">Thông tin liên hệ</div>
      <div class="fld"><label for="nm">Họ và tên</label><input id="nm" autocomplete="name" value="${escapeHtml(f.name)}"></div>
      <div class="fld"><label for="ph">Số điện thoại</label><input id="ph" type="tel" inputmode="tel" autocomplete="tel" value="${escapeHtml(f.phone)}"></div>
      <div class="fld"><label for="em">Email (không bắt buộc)</label><input id="em" type="email" autocomplete="email" value="${escapeHtml(f.email)}"></div>
      <div class="fld"><label for="nt">Ghi chú (không bắt buộc)</label><textarea id="nt" rows="2">${escapeHtml(f.note)}</textarea></div>
      <div class="err" role="alert">${escapeHtml(state.err)}</div>
      <button class="btn" id="ok">Xác nhận đặt đơn</button>`
        : ""
    }
  `;

  $("#cl").onclick = closeDrawer;
  drawer.querySelectorAll("[data-rm]").forEach((b) => {
    b.onclick = () => handleToggleCart(Number(b.dataset.rm));
  });
  drawer.querySelectorAll("[data-qty]").forEach((b) => {
    b.onclick = () => handleUpdateQty(Number(b.dataset.qty), Number(b.dataset.d));
  });
  drawer.querySelectorAll("[data-del]").forEach((b) => {
    b.onclick = () => {
      keepFormValues();
      f.deliveryType = b.dataset.del;
      renderDrawer();
    };
  });
  drawer.querySelectorAll("[data-vc]").forEach((b) => {
    b.onclick = () => {
      keepFormValues();
      f.voucherCode = b.dataset.vc;
      handleApplyVoucher(subtotal);
    };
  });
  const vcApply = $("#vc-apply");
  if (vcApply) {
    vcApply.onclick = () => {
      keepFormValues();
      handleApplyVoucher(subtotal);
    };
  }
  drawer.querySelectorAll("[data-st]").forEach((b) => {
    b.onclick = () => {
      keepFormValues();
      f.store = Number(b.dataset.st);
      f.slot = "";
      renderDrawer();
    };
  });
  drawer.querySelectorAll("[data-dt]").forEach((b) => {
    b.onclick = () => {
      keepFormValues();
      f.date = b.dataset.dt;
      f.slot = "";
      renderDrawer();
    };
  });
  drawer.querySelectorAll("[data-sl]").forEach((b) => {
    b.onclick = () => {
      keepFormValues();
      f.slot = b.dataset.sl;
      renderDrawer();
    };
  });
  const okBtn = $("#ok");
  if (okBtn) okBtn.onclick = submitBooking;
}

function handleApplyVoucher(subtotal) {
  const code = state.f.voucherCode.trim().toUpperCase();
  if (!code) {
    state.appliedVoucher = null;
    state.voucherMsg = "";
    renderDrawer();
    return;
  }
  const res = applyVoucher(code, subtotal, state.vouchers);
  if (res.ok) {
    state.appliedVoucher = res.voucher;
    state.voucherMsg = `Áp dụng ${res.voucher.code}: giảm ${formatVnd(res.discount)}`;
  } else {
    state.appliedVoucher = null;
    state.voucherMsg = res.error;
  }
  renderDrawer();
}

function openDrawer() {
  state.err = "";
  state.done = null;
  renderDrawer();
  $("#drawer").classList.add("on");
  $("#drawer").setAttribute("aria-hidden", "false");
  $("#scrim").classList.add("on");
}

function closeDrawer() {
  $("#drawer").classList.remove("on");
  $("#drawer").setAttribute("aria-hidden", "true");
  $("#scrim").classList.remove("on");
}

async function submitBooking() {
  keepFormValues();
  try {
    const res = await fetch("/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ form: state.f, items: state.cart })
    });
    const data = await res.json();
    if (!res.ok) {
      state.err = data.error || "Không thể đặt đơn.";
      renderDrawer();
      const errEl = $("#drawer .err");
      if (errEl) errEl.scrollIntoView({ block: "center" });
      return;
    }
    state.cart = [];
    saveCart();
    state.f.slot = "";
    state.f.note = "";
    state.f.voucherCode = "";
    state.appliedVoucher = null;
    state.voucherMsg = "";
    state.err = "";
    state.done = data.booking;
    await syncFromServer();
    renderDrawer();
  } catch {
    state.err = "Không kết nối được máy chủ.";
    renderDrawer();
  }
}

function handleToggleCart(bookId) {
  const book = state.books.find((b) => b.id === bookId);
  const avail = book ? getAvailableStock(book, state.bookings) : 0;
  const result = toggleCartItem(state.cart, bookId, MAXB, avail);
  if (result.error) {
    toast(result.error);
    return;
  }
  state.cart = result.cart;
  saveCart();
  render();
  if ($("#drawer").classList.contains("on")) {
    renderDrawer();
  }
}

function handleUpdateQty(bookId, delta) {
  keepFormValues();
  const book = state.books.find((b) => b.id === bookId);
  const avail = book ? getAvailableStock(book, state.bookings) : 0;
  const result = updateCartQty(state.cart, bookId, delta, avail, MAXB);
  if (result.error) {
    toast(result.error);
    return;
  }
  state.cart = result.cart;
  saveCart();
  render();
  renderDrawer();
}

function handleToggleFav(bookId) {
  const result = toggleFavoriteItem(state.favs, bookId);
  state.favs = result.favs;
  saveFavs();
  render();
  toast(result.added ? "Đã thêm vào yêu thích" : "Đã bỏ khỏi yêu thích");
}

// Event bindings
document.querySelectorAll(".tab").forEach((tab) => {
  tab.onclick = () => {
    state.view = tab.dataset.v;
    render();
    scrollTo(0, 0);
  };
});

$("#theme-btn").onclick = toggleTheme;

$("#logo").onclick = () => {
  state.cat = "Tất cả";
  state.q = "";
  state.sort = "default";
  state.inStockOnly = false;
  $("#search-input").value = "";
  state.view = "shop";
  render();
  scrollTo(0, 0);
};

$("#search-form").addEventListener("submit", (e) => {
  e.preventDefault();
  state.q = $("#search-input").value.trim();
  state.view = "shop";
  render();
  scrollTo(0, 0);
});

$("#search-input").addEventListener("input", (e) => {
  if (e.target.value === "" && state.q !== "") {
    state.q = "";
    if (state.view === "shop") render();
  }
});

document.addEventListener("click", (e) => {
  if (e.target.id === "clear-search") {
    state.q = "";
    $("#search-input").value = "";
    render();
    return;
  }

  const infoEl = e.target.closest("[data-info]");
  if (infoEl) {
    e.preventDefault();
    openInfoModal(infoEl.dataset.info);
    return;
  }

  const detailEl = e.target.closest("[data-detail]");
  if (detailEl) {
    openBookModal(Number(detailEl.dataset.detail));
    return;
  }

  const target = e.target.closest("[data-add],#cta,[data-cat],[data-fav]");
  if (!target) return;

  if (target.dataset.add) {
    handleToggleCart(Number(target.dataset.add));
    return;
  }
  if (target.dataset.fav) {
    handleToggleFav(Number(target.dataset.fav));
    return;
  }
  if (target.dataset.cat) {
    e.preventDefault();
    state.cat = target.dataset.cat;
    state.view = "shop";
    render();
    scrollTo(0, 0);
    return;
  }
  if (target.id === "cta") {
    $("#best")?.scrollIntoView({ behavior: "smooth" });
    return;
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeDrawer();
    closeBookModal();
  }
});

$("#cartbtn").onclick = openDrawer;
$("#scrim").onclick = closeDrawer;
$("#modal-scrim").onclick = (e) => {
  if (e.target.id === "modal-scrim") closeBookModal();
};

initTheme();
syncFromServer();

# Tài liệu Yêu cầu & Thiết kế (Requirement & Design) – Phiên bản v3.0.0

**Đề tài:** Xây dựng mô-đun thương mại điện tử – **Hiệu sách Gáy Xanh**

---

## 1. Tổng quan & Mục tiêu
Hệ thống **Hiệu sách Gáy Xanh** là mô-đun thương mại điện tử hoàn chỉnh hỗ trợ cả hai hình thức **Đặt giữ tại chi nhánh (Click & Collect)** và **Giao hàng tận nơi**, kết hợp phân hệ **Quản trị cửa hàng (Admin Dashboard)** trên nền tảng **Client–Server** với **Node.js REST API** và cơ sở dữ liệu quan hệ **SQLite (`node:sqlite`)**.

---

## 2. Yêu cầu chức năng (Functional Requirements)

| Mã | Tên chức năng | Mô tả chi tiết |
| :--- | :--- | :--- |
| **FR-01** | Danh mục & Chi tiết sách | Hiển thị danh sách sách, modal chi tiết (NXB, số trang, năm xuất bản, tồn kho, đánh giá sao) và gửi nhận xét mới. |
| **FR-02** | Tìm kiếm, Sắp xếp & Lọc | Tìm kiếm không phân biệt dấu tiếng Việt; lọc danh mục, lọc sách còn hàng và sắp xếp theo giá / tên sách. |
| **FR-03** | Yêu thích & Giao diện | Lưu sách yêu thích (`localStorage`), chuyển đổi nhanh giao diện **Sáng / Tối** và xem đầy đủ thông tin hỗ trợ ở Footer. |
| **FR-04** | Giỏ sách, Số lượng & Voucher | Tăng/giảm số lượng từng cuốn (tối đa 5 cuốn/đơn), áp dụng mã giảm giá (`GAYXANH10`, `SINHVIEN`, `GIAM30K`). |
| **FR-05** | Nhận tại quầy & Giao tận nơi | Chọn **Nhận tại chi nhánh** (chọn ngày, giờ hẹn, tối đa 3 đơn/khung giờ) hoặc **Giao tận nơi** (phí ship 20.000đ, freeship từ 200.000đ). |
| **FR-06** | Mã QR & Quản lý đơn | Sinh mã đơn `GX-XXXXX` kèm **mã QR (SVG)**, xem lịch sử và hủy đơn khi chưa giao. |
| **FR-07** | Phân hệ Quản trị (Admin) | Đăng nhập bằng mã PIN (`1234`), xem thống kê doanh thu/đơn hàng, xác nhận đã giao sách (trừ tồn kho thật), thêm sách mới và cập nhật giá/tồn kho. |

---

## 3. Thiết kế kiến trúc & Cơ sở dữ liệu SQLite

```mermaid
flowchart TD
    UI["Frontend (index.html, styles.css, app.js)"] -->|"HTTP/JSON REST API"| API["Backend Server (server.js)"]
    API --> LOGIC["Pure Business Logic (src/js/logic.js)"]
    API --> DB_LAYER["SQLite Data Layer (db.js)"]
    DB_LAYER --> SQLITE[("SQLite Database (data/gayxanh.db)")]
    UT["Unit Tests (tests/logic.test.js)"] --> LOGIC
    IT["API Integration Tests (tests/api.test.js)"] --> API
```

### Lược đồ CSDL quan hệ (`data/gayxanh.db`)
- **`books`**: `id` (PK), `t`, `a`, `c`, `p`, `s`, `c1`, `pub`, `pages`, `year`, `d`
- **`bookings`**: `code` (PK), `delivery_type`, `store`, `date`, `slot`, `address`, `name`, `phone`, `email`, `note`, `voucher_code`, `subtotal`, `discount`, `shipping_fee`, `total`, `status`, `created_at`
- **`booking_items`**: `id` (PK), `booking_code` (FK → `bookings.code`), `book_id` (FK → `books.id`), `qty`
- **`reviews`**: `id` (PK), `book_id` (FK → `books.id`), `author`, `rating`, `comment`, `created_at`
- **`newsletter`**: `email` (PK), `created_at`

### Danh sách REST API (`server.js`)
- `GET /api/books`, `POST /api/books` (Admin), `PATCH /api/books/:id` (Admin)
- `POST /api/books/:id/reviews`
- `POST /api/vouchers/validate`
- `GET /api/bookings`, `POST /api/bookings`, `PATCH /api/bookings/:code/cancel`, `PATCH /api/bookings/:code/complete` (Admin)
- `POST /api/admin/login`, `GET /api/admin/stats`
- `POST /api/newsletter`

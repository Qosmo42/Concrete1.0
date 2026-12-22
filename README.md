# Hiệu sách Gáy Xanh – Mô-đun Thương mại Điện tử (v3.0.0)

Ứng dụng web đặt giữ sách tại chi nhánh (**Click & Collect**) và giao hàng tận nơi, sử dụng **HTML/CSS/ES Modules** ở phía Client kết hợp **Node.js REST API** và **SQLite (`node:sqlite`)** ở phía Server.

---

## Gói sản phẩm cuối kỳ

| Hạng mục | Đường dẫn | Mô tả |
| :--- | :--- | :--- |
| **1. Requirement & Design** | [docs/Requirement_and_Design.md](docs/Requirement_and_Design.md) | Phân tích yêu cầu chức năng (`FR-01`→`FR-07`), kiến trúc hệ thống, lược đồ 5 bảng SQLite và đặc tả REST API. |
| **2. Source Code** | [src/](src/), [db.js](db.js), [server.js](server.js) | Giao diện người dùng, logic nghiệp vụ thuần, tầng truy vấn SQLite và máy chủ HTTP/REST API. |
| **3. Unit & Integration Test** | [tests/logic.test.js](tests/logic.test.js), [tests/api.test.js](tests/api.test.js) | Bộ kiểm thử đơn vị và kiểm thử tích hợp API SQLite chạy bằng `node --test` (**27/27 pass**). |
| **4. Release Notes** | [RELEASE_NOTES.md](RELEASE_NOTES.md) | Thông tin nhóm (phân công & % đóng góp), các tính năng mới và hướng dẫn chạy. |

---

## Hướng dẫn chạy nhanh

### Yêu cầu môi trường
- **Node.js `>= 22.5`** (khuyến nghị Node.js `v24+` để sử dụng `node:sqlite` ổn định; không cần cài `node_modules`).

### 1. Chạy ứng dụng Web
```powershell
cd GayXanh_Bookstore
node server.js
```
Truy cập trình duyệt tại: `http://localhost:3000`  
*(Nếu cổng `3000` đang bận, đổi cổng bằng `$env:PORT=3123; node server.js`.)*

### 2. Chạy toàn bộ Unit Test & API Integration Test
```powershell
node --test
```

---

## Thông tin dùng thử (Demo)
- **Mã giảm giá (Voucher):** `GAYXANH10` (giảm 10% tối đa 50.000đ, đơn từ 150.000đ), `SINHVIEN` (giảm 20.000đ, đơn từ 100.000đ), `GIAM30K` (giảm 30.000đ, đơn từ 250.000đ).
- **Quản trị cửa hàng (Tab *Quản lý*):** Mã PIN mặc định **`1234`**.

# Release Notes – Hiệu sách Gáy Xanh (v3.0.0)

## 1. Thông tin nhóm & Phân công công việc

| STT | Họ và tên | MSSV | Vai trò & Công việc đảm nhận | % Đóng góp |
| :---: | :--- | :---: | :--- | :---: |
| 1 | Trương Gia Thịnh | 3120224138 | Thiết kế yêu cầu (Requirement & Design), kiến trúc hệ thống & lược đồ CSDL SQLite (`db.js`) | 20% |
| 2 | Lê Xuân Quốc Tịnh | 3120224146 | Giao diện HTML/CSS, Dark/Light mode, modal chi tiết sách & các trang Footer (`index.html`, `styles.css`) | 20% |
| 3 | Võ Trọng Thủy | 3120224141 | Nghiệp vụ giỏ hàng, giao tận nơi/tại quầy, voucher & mã QR (`logic.js`, `data.js`) | 20% |
| 4 | Nguyễn Quốc Trung | 3120224163 | Xây dựng REST API (`server.js`), phân hệ Quản trị Admin & tích hợp Frontend (`app.js`) | 20% |
| 5 | Lê Nguyễn Gia Nhân | 3120224105 | Viết Unit Test (`logic.test.js`), SQLite API Integration Test (`api.test.js`) & Release Notes | 20% |
| **Tổng** | | | | **100%** |

---

## 2. Nâng cấp nổi bật ở phiên bản v3.0.0
1. **Cơ sở dữ liệu quan hệ SQLite (`node:sqlite`):** Thay thế file JSON bằng 5 bảng quan hệ (`books`, `bookings`, `booking_items`, `reviews`, `newsletter`) trong `data/gayxanh.db` với khóa ngoại và transaction an toàn.
2. **Phân hệ Quản trị (Admin Dashboard):** Tab **Quản lý** (mã PIN mặc định: `1234`) hỗ trợ xem thống kê doanh thu/đơn hàng, xác nhận đã giao sách, hủy đơn, thêm sách mới và cập nhật giá/tồn kho.
3. **Giao hàng tận nơi song song Nhận tại quầy:** Cho chọn hình thức nhận hàng, nhập địa chỉ giao hàng và tự động tính phí ship (`20.000đ`, miễn phí cho đơn từ `200.000đ`).
4. **Hoàn thiện UX:** Thêm nút chuyển đổi giao diện **Sáng / Tối** trên header và hoàn thiện toàn bộ các trang thông tin tĩnh ở Footer.

---

## 3. Hướng dẫn chạy Source Code & Kiểm thử

### Yêu cầu môi trường
- **Node.js** phiên bản `>= 22.5` (khuyến nghị Node.js `v24+` để dùng `node:sqlite` ổn định, không cần cài `node_modules`).

### A. Chạy ứng dụng
```powershell
cd d:\UED\GayXanh_Bookstore
node server.js
```
*(Nếu cổng `3000` đang bận, chạy `$env:PORT=3123; node server.js` rồi mở `http://localhost:3123`.)*

### B. Chạy toàn bộ Unit Test & Integration Test
```powershell
node --test
```

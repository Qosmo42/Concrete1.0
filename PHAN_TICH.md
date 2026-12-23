# Phân tích và thiết kế: thẻ thành viên WinMart

## 1. Input / Output

| Chức năng | Dữ liệu nhập (kiểu) | Kết quả in ra khi hợp lệ | Thông báo trong các bẫy |
|---|---|---|---|
| Menu chính | Lựa chọn `"1"`–`"6"` (`str`, tự `strip()`) | Điều hướng tới chức năng tương ứng; `"6"` -> `Đang có <n> thành viên. Tạm biệt!` rồi thoát | Nhập sai (`"7"`, `"x"`) -> `Lựa chọn không hợp lệ, vui lòng nhập số từ 1 đến 6.` (tiếp tục chạy) |
| `1. Tra điểm` | Số điện thoại (`str`, hỗ trợ dấu cách/chấm như `"0912 345 678"`, `"0912.345.678"`) | `Thành viên <số chuẩn>: <điểm> điểm` | **Bẫy 2 (sai dạng):** 9/11 chữ số, không bắt đầu `"0"`, có chữ, rỗng -> `Lỗi: Số điện thoại phải gồm 10 chữ số, bắt đầu bằng 0`; **Bẫy 4 (đã hủy/không có):** `Lỗi: Không có thành viên <số chuẩn>` |
| `2. Đăng ký thành viên` | Số điện thoại (`str`, 10 chữ số bắt đầu `"0"` sau chuẩn hóa) | Tạo thẻ với `0` điểm, in `Đã đăng ký <số chuẩn>, điểm: 0` | **Bẫy 1 (trùng định dạng khác):** `"0912 345 678"` / `"0912.345.678"` trùng `"0912345678"` -> `Lỗi: Số điện thoại đã là thành viên`; **Bẫy 2:** báo lỗi sai dạng |
| `3. Tích điểm theo hóa đơn` | Số điện thoại (`str`) và Số tiền (`str` đổi `int >= 1000`) | Cộng `amount // 1000` điểm, in `Cộng <k> điểm. Tổng: <tổng> điểm` | **Bẫy 3:** dưới `1000` (`"999"`), âm (`"-5000"`), thập phân (`"12.5"`), chữ/rỗng -> `Lỗi: Số tiền phải là số nguyên từ 1000 trở lên`; **Bẫy 4:** không có thành viên -> `Lỗi: Không có thành viên <số chuẩn>` |
| `4. Đổi điểm` | Số điện thoại (`str`) và Số điểm (`str` đổi `int >= 1`) | Trừ điểm, in `Đổi điểm thành công. Còn lại: <còn lại> điểm` | **Bẫy 3:** `<= 0` hoặc chữ -> `Lỗi: Số điểm đổi phải là số nguyên dương`; lớn hơn điểm hiện có -> `Lỗi: Không đủ điểm (hiện có <điểm>)` (không đổi điểm) |
| `5. Hủy thẻ` | Số điện thoại (`str`) | Xóa khỏi `dict` (`pop`), in `Đã hủy thẻ <số chuẩn> (<điểm> điểm bị hủy)` | **Bẫy 4:** hủy thẻ không tồn tại hoặc đã hủy -> `Lỗi: Không có thành viên <số chuẩn>` |

## 2. Luồng chương trình

```text
KHỞI TẠO members = make_members()   # 4 thành viên mẫu (dict: phone -> points)

LẶP VÔ HẠN:
    HIỂN THỊ show_menu()
    ĐỌC choice = input().strip()    # EOFError -> THOÁT

    THỬ:
        - "1": ĐỌC phone_text -> pts = find_member(members, phone_text)
               IN f"Thành viên {normalize_phone(phone_text)}: {pts} điểm"
        - "2": ĐỌC phone_text -> phone = register(members, phone_text)
               IN f"Đã đăng ký {phone}, điểm: 0"
        - "3": ĐỌC phone_text, amount_text -> added, total = add_points(members, phone_text, amount_text)
               IN f"Cộng {added} điểm. Tổng: {total} điểm"
        - "4": ĐỌC phone_text, pts_text -> rem = redeem(members, phone_text, pts_text)
               IN f"Đổi điểm thành công. Còn lại: {rem} điểm"
        - "5": ĐỌC phone_text -> cancelled_pts = cancel(members, phone_text)
               IN f"Đã hủy thẻ {normalize_phone(phone_text)} ({cancelled_pts} điểm bị hủy)"
        - "6": IN f"Đang có {len(members)} thành viên. Tạm biệt!" rồi THOÁT
        - Khác: IN "Lựa chọn không hợp lệ, vui lòng nhập số từ 1 đến 6."
    NẾU ValueError err:
        IN f"Lỗi: {err}"
```

Mọi hàm nghiệp vụ trong `the_thanh_vien.py` đều chuẩn hóa bằng `normalize_phone(text)` rồi kiểm tra bằng `check_phone(phone)` trước khi tra/cập nhật trực tiếp trên `dict` (không dùng vòng lặp duyệt danh sách).

## 3. Dict hay list

- **Độ phức tạp mỗi lần tra:**
  - **`dict` (bảng băm):** tra khóa `phone in members` và `members[phone]` có độ phức tạp trung bình **$O(1)$** (chỉ tính hàm băm của số điện thoại rồi nhảy thẳng tới ô tương ứng).
  - **`list` tìm tuần tự:** mỗi lần tra phải so sánh lần lượt từ phần tử đầu tới khi gặp hoặc hết danh sách, tốn **$O(N)$** (với $N$ là số thành viên).
- **Ước lượng số phép so sánh cho $M = 100.000$ lần tra trên $N = 200.000$ thành viên:**
  - **Với `dict`:** trung bình ~`1` phép so sánh khóa cho mỗi lần tra -> tổng cộng khoảng **`100.000`** phép so sánh (**$O(M)$**). Đo thực tế trên máy chỉ mất **`0.0811s`**.
  - **Với `list`:** nếu các số tra nằm đều trong danh sách, mỗi lần tra mất trung bình $N / 2 = 100.000$ phép so sánh (hoặc $200.000$ nếu không tìm thấy) -> tổng cộng khoảng **`10.000.000.000` ($10^{10}$) đến `20.000.000.000`** phép so sánh, khiến quầy thu ngân bị chậm rõ rệt trong giờ cao điểm.

## 4. Chuẩn hóa số điện thoại

- Trước khi tra hay ghi vào `dict`, phải gọi `normalize_phone(text)` để xóa toàn bộ dấu cách `" "` và dấu chấm `"."` về dạng chuẩn 10 chữ số liền nhau (`"0912345678"`).
- **Điều gì xảy ra nếu bỏ bước này?** Trong `dict`, hai chuỗi `"0912 345 678"` và `"0912345678"` có giá trị băm và nội dung khác nhau, nên bị coi là **hai khóa hoàn toàn riêng biệt**:
  1. Thu ngân gõ có dấu cách khi tra điểm sẽ báo `"Không có thành viên"` dù khách đã có thẻ.
  2. Khi đăng ký, cùng một khách sẽ bị tạo **hai thẻ thành viên riêng** với hai quỹ điểm tách rời, vi phạm quy định mỗi số điện thoại chỉ có một thẻ.

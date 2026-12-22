# PHÂN TÍCH VÀ THIẾT KẾ: THỨ TỰ LẤY HÀNG

## 1. Input / Output

| **Hàm** | **Đầu vào (kiểu dữ liệu)** | **Trả về khi hợp lệ** | **Trả về trong các bẫy** |
|---|---|---|---|
| `priority_rank` | `label`: chuỗi (`str`) | Số nguyên: Hỏa tốc = 0, Nhanh = 1, Tiêu chuẩn = 2 | Trả về `-1` nếu nhãn không hợp lệ hoặc không phải chuỗi. Không phân biệt chữ hoa, chữ thường và bỏ khoảng trắng thừa. |
| `time_to_minutes` | `text`: chuỗi thời gian dạng `HH:MM` | Số nguyên từ 0 đến 1439, tương ứng số phút tính từ 00:00 | Trả về `-1` nếu sai định dạng, giờ ngoài 00–23 hoặc phút ngoài 00–59. |
| `dispatch_order` | `orders`: danh sách các tuple `(code, priority, time)` | Danh sách chuỗi chứa các đơn hợp lệ đã được sắp xếp theo thứ tự ưu tiên, giờ đặt và mã đơn | Đơn không hợp lệ được chuyển thành dòng `Bỏ qua ...` theo thứ tự nhận ban đầu. Danh sách rỗng trả về `["Không có đơn"]`. Không làm thay đổi danh sách đầu vào. |

## 2. Dữ liệu dùng để so sánh hai đơn

Mỗi đơn hàng được tạo khóa so sánh gồm 3 thành phần:

`(priority_rank, time_to_minutes, code)`

Thứ tự so sánh:

1. **Mức ưu tiên:** Hỏa tốc trước, Nhanh tiếp theo, Tiêu chuẩn cuối cùng.
2. **Giờ đặt:** Nếu cùng mức ưu tiên thì đơn có giờ đặt sớm hơn được lấy trước.
3. **Mã đơn:** Nếu cùng mức ưu tiên và cùng giờ đặt thì so sánh mã đơn theo thứ tự từ điển tăng dần.

Ví dụ, hai đơn `LZ1006` và `LZ0999` cùng mức Hỏa tốc, cùng giờ 08:40. Vì vậy, `LZ0999` đứng trước `LZ1006`.

## 3. Chọn thuật toán

| **Thuật toán** | **Số phép so sánh ước lượng (Bẫy 5)** | **Nhận xét** |
|---|---:|---|
| Selection Sort | Khoảng 12.512.503 | Luôn phải tìm phần tử nhỏ nhất trong phần chưa sắp xếp. Không tận dụng được việc danh sách gần như đã có thứ tự. |
| Bubble Sort (có cờ) | Gần 12,5 triệu | Có thể dừng sớm khi không còn hoán đổi, nhưng mỗi lượt chỉ đưa phần tử nhỏ nhất tiến về đầu danh sách một vị trí. Ba đơn Hỏa tốc nằm cuối nên cần rất nhiều lượt. |
| Insertion Sort | Khoảng 15.003 | Tận dụng danh sách gần như đã sắp xếp. Ba đơn Hỏa tốc mới được chèn vào đầu danh sách, mỗi đơn cần dịch chuyển khoảng 5.000 đơn cũ. |

**Lựa chọn: Insertion Sort (Sắp xếp chèn).**

Lý do: Phần lớn đơn hàng đã được sắp xếp từ trước, chỉ có một số đơn ưu tiên cao được thêm vào cuối. Insertion Sort phù hợp vì chỉ cần chèn các đơn mới vào đúng vị trí, không phải sắp xếp lại toàn bộ danh sách từ đầu.

*Lưu ý: Số phép so sánh là ước lượng cho dữ liệu Bẫy 5; số thực tế phụ thuộc thứ tự khóa của các đơn.*

## 4. Giải thuật từng bước và lưu đồ

### Các bước thực hiện

- **Bước 1:** Nhận danh sách đơn hàng.
- **Bước 2:** Kiểm tra danh sách có rỗng không. Nếu rỗng, trả về `["Không có đơn"]`.
- **Bước 3:** Duyệt từng đơn hàng trong danh sách.
- **Bước 4:** Kiểm tra mức ưu tiên bằng hàm `priority_rank`.
- **Bước 5:** Nếu mức ưu tiên không hợp lệ, tạo thông báo bỏ qua và chuyển sang đơn tiếp theo.
- **Bước 6:** Kiểm tra giờ đặt bằng hàm `time_to_minutes`. Nếu giờ không hợp lệ, tạo thông báo bỏ qua.
- **Bước 7:** Với đơn hợp lệ, tạo khóa so sánh gồm mức ưu tiên, số phút và mã đơn.
- **Bước 8:** Sử dụng Insertion Sort để chèn từng đơn vào đúng vị trí.
- **Bước 9:** Nối các thông báo bỏ qua vào cuối danh sách kết quả theo đúng thứ tự nhận ban đầu và trả về kết quả.

### Lưu đồ

```mermaid
flowchart TD
    A([Bắt đầu]) --> B[Nhận danh sách orders]
    B --> C{Danh sách rỗng?}
    C -- Có --> D[Trả về Không có đơn]
    C -- Không --> E[Duyệt từng đơn hàng]
    E --> F[Kiểm tra mức ưu tiên]
    F --> G{Ưu tiên hợp lệ?}
    G -- Không --> H[Thêm thông báo bỏ qua]
    G -- Có --> I[Kiểm tra giờ đặt]
    I --> J{Giờ hợp lệ?}
    J -- Không --> H
    J -- Có --> K[Tạo khóa so sánh]
    K --> L[Thêm đơn vào danh sách hợp lệ]
    H --> M{Còn đơn tiếp theo?}
    L --> M
    M -- Có --> E
    M -- Không --> N[Insertion Sort danh sách hợp lệ]
    N --> O[Nối các thông báo bỏ qua]
    O --> P[Trả về kết quả]
    P --> Q([Kết thúc])
```

## 5. Chạy tay kịch bản

### Dữ liệu đầu vào

```python
orders = [
    ("LZ1001", "Tiêu chuẩn", "08:05"),
    ("LZ1002", "Nhanh", "08:20"),
    ("LZ1003", " hỏa tốc ", "08:40"),
    ("LZ1004", "Nhanh", "07:55"),
    ("LZ1005", "Siêu tốc", "08:00"),
    ("LZ1006", "Hỏa tốc", "08:40"),
    ("LZ1007", "Nhanh", "25:10"),
    ("LZ0999", "Hỏa tốc", "08:40")
]
```

### Phân loại đơn hàng

| Mã đơn | Mức ưu tiên | Giờ đặt | Kết quả kiểm tra |
|---|---|---|---|
| LZ1001 | Tiêu chuẩn | 08:05 | Hợp lệ |
| LZ1002 | Nhanh | 08:20 | Hợp lệ |
| LZ1003 | Hỏa tốc | 08:40 | Hợp lệ |
| LZ1004 | Nhanh | 07:55 | Hợp lệ |
| LZ1005 | Siêu tốc | 08:00 | Không hợp lệ về mức ưu tiên |
| LZ1006 | Hỏa tốc | 08:40 | Hợp lệ |
| LZ1007 | Nhanh | 25:10 | Không hợp lệ về giờ |
| LZ0999 | Hỏa tốc | 08:40 | Hợp lệ |

### Thứ tự sau khi sắp xếp

| Thứ tự | Mã đơn | Lý do |
|---:|---|---|
| 1 | LZ0999 | Hỏa tốc, 08:40, mã nhỏ nhất |
| 2 | LZ1003 | Hỏa tốc, 08:40 |
| 3 | LZ1006 | Hỏa tốc, 08:40 |
| 4 | LZ1004 | Nhanh, 07:55 |
| 5 | LZ1002 | Nhanh, 08:20 |
| 6 | LZ1001 | Tiêu chuẩn, 08:05 |

### Kết quả in ra

```text
LZ0999 | Hỏa tốc | 08:40
LZ1003 | Hỏa tốc | 08:40
LZ1006 | Hỏa tốc | 08:40
LZ1004 | Nhanh | 07:55
LZ1002 | Nhanh | 08:20
LZ1001 | Tiêu chuẩn | 08:05
Bỏ qua LZ1005: mức ưu tiên 'Siêu tốc' không hợp lệ
Bỏ qua LZ1007: giờ '25:10' không hợp lệ
['Không có đơn']
```

## 6. Bộ dữ liệu thử

| **Đầu vào** | **Kết quả mong đợi** | **Kết quả chạy thật** |
|---|---|---|
| `priority_rank(" NHANH ")` | `1` | `1` |
| `priority_rank("Siêu tốc")` | `-1` | `-1` |
| `time_to_minutes("08:05")` | `485` | `485` |
| `time_to_minutes("25:10")` | `-1` | `-1` |
| Các đơn khác mức ưu tiên | Hỏa tốc → Nhanh → Tiêu chuẩn | Đúng thứ tự |
| Các đơn cùng mức ưu tiên và giờ | Mã đơn tăng dần | Đúng thứ tự |
| Đơn có ưu tiên sai hoặc giờ sai | Thông báo bỏ qua theo thứ tự nhận | Đúng thứ tự |
| `dispatch_order([])` | `["Không có đơn"]` | `["Không có đơn"]` |
| 5.000 đơn gần xếp xong và 3 đơn Hỏa tốc thêm cuối | Ba đơn Hỏa tốc được đưa lên đầu; tổng cộng 5.003 đơn | Đạt kiểm tra trong giới hạn 1 giây |

Bộ kiểm thử gồm 5 hàm kiểm thử chính:

1. Kiểm tra mức ưu tiên và giờ đặt.
2. Kiểm tra thứ tự lấy hàng.
3. Kiểm tra mã đơn khi cùng mức ưu tiên và giờ.
4. Kiểm tra đơn không hợp lệ, danh sách rỗng và việc không sửa dữ liệu đầu vào.
5. Kiểm tra hiệu năng với 5.003 đơn hàng.

## 7. Độ phức tạp

Gọi `n` là số đơn hợp lệ cần sắp xếp.

| Trường hợp | Độ phức tạp | Giải thích |
|---|---|---|
| Tốt nhất | O(n) | Danh sách đã được sắp xếp đúng thứ tự, mỗi đơn chỉ cần so sánh một lần với đơn trước. |
| Trung bình | O(n²) | Các đơn cần dịch chuyển nhiều vị trí để về đúng thứ tự. |
| Xấu nhất | O(n²) | Danh sách đang theo thứ tự ngược lại, mỗi lần chèn phải dịch chuyển nhiều phần tử. |

- **Bộ nhớ phụ:** O(n) để lưu danh sách đơn hợp lệ và các thông báo bỏ qua.
- **Không gian sắp xếp:** Insertion Sort thực hiện trực tiếp trên danh sách đơn hợp lệ, không cần tạo thêm một danh sách sắp xếp khác.
- **Không làm thay đổi dữ liệu đầu vào:** Các đơn được đưa vào danh sách hợp lệ riêng trước khi sắp xếp.

**Kết luận:** Insertion Sort là lựa chọn phù hợp cho bài toán lấy hàng của kho Lazada vì dữ liệu thường đã gần được sắp xếp và chỉ có một số đơn mới cần chèn vào đúng vị trí. Thuật toán giúp giảm đáng kể số phép so sánh trong Bẫy 5 so với Selection Sort và Bubble Sort.

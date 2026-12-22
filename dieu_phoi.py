"""Thứ tự lấy hàng cho kho Lazada theo mức ưu tiên và giờ đặt."""

LABELS = ["Hỏa tốc", "Nhanh", "Tiêu chuẩn"]


def priority_rank(label):
    """Trả về hạng ưu tiên; nhãn sai thì trả về -1."""
    if not isinstance(label, str):
        return -1

    normalized = label.strip().lower()
    priorities = {
        "hỏa tốc": 0,
        "nhanh": 1,
        "tiêu chuẩn": 2
    }
    return priorities.get(normalized, -1)


def time_to_minutes(text):
    """Đổi HH:MM thành số phút từ 00:00; sai định dạng thì trả về -1."""
    if not isinstance(text, str):
        return -1

    if (
        len(text) != 5
        or text[2] != ":"
        or not all("0" <= char <= "9" for char in text[:2])
        or not all("0" <= char <= "9" for char in text[3:])
    ):
        return -1

    hour = int(text[:2])
    minute = int(text[3:])

    if hour < 0 or hour > 23 or minute < 0 or minute > 59:
        return -1

    return hour * 60 + minute


def dispatch_order(orders):
    """Sắp xếp đơn hợp lệ; nối các thông báo bỏ qua theo thứ tự nhận."""
    if not orders:
        return ["Không có đơn"]

    valid_orders = []
    skipped_orders = []

    for code, priority, time_text in orders:
        rank = priority_rank(priority)

        # Kiểm tra mức ưu tiên trước, sau đó mới kiểm tra giờ.
        if rank == -1:
            skipped_orders.append(
                f"Bỏ qua {code}: mức ưu tiên '{priority}' không hợp lệ"
            )
            continue

        minutes = time_to_minutes(time_text)
        if minutes == -1:
            skipped_orders.append(
                f"Bỏ qua {code}: giờ '{time_text}' không hợp lệ"
            )
            continue

        key = (rank, minutes, code)
        valid_orders.append((key, code, rank, time_text))

    # Insertion Sort: chèn từng đơn vào đúng vị trí theo khóa so sánh.
    for i in range(1, len(valid_orders)):
        current = valid_orders[i]
        j = i - 1

        while j >= 0 and current[0] < valid_orders[j][0]:
            valid_orders[j + 1] = valid_orders[j]
            j -= 1

        valid_orders[j + 1] = current

    result = []
    for item in valid_orders:
        code = item[1]
        rank = item[2]
        time_text = item[3]
        result.append(f"{code} | {LABELS[rank]} | {time_text}")

    result.extend(skipped_orders)

    if not result:
        return ["Không có đơn"]

    return result


if __name__ == "__main__":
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

    for line in dispatch_order(orders):
        print(line)

    print(dispatch_order([]))

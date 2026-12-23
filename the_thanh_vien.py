"""Thẻ thành viên WinMart: tra, đăng ký, tích điểm, đổi điểm, hủy thẻ theo số điện thoại."""


def normalize_phone(text):
    """Có sẵn. Bỏ khoảng trắng và dấu chấm trong số điện thoại."""
    return text.replace(" ", "").replace(".", "")


def make_members():
    """Có sẵn. Dữ liệu mẫu: số điện thoại -> điểm."""
    return {"0912345678": 120, "0987654321": 35, "0901112223": 0, "0933444555": 480}


def check_phone(phone):
    """Số đã chuẩn hóa: 10 chữ số, bắt đầu bằng 0; sai thì ValueError."""
    if not isinstance(phone, str) or len(phone) != 10 or not (phone.isascii() and phone.isdigit()) or phone[0] != "0":
        raise ValueError("Số điện thoại phải gồm 10 chữ số, bắt đầu bằng 0")
    return phone


def _parse_int(text, min_value, error_message):
    """Đổi chuỗi thành số nguyên >= min_value, không nhận số thập phân hoặc chữ."""
    if isinstance(text, int) and not isinstance(text, bool):
        value = text
    elif isinstance(text, str):
        raw = text.strip()
        digits = raw[1:] if raw.startswith(("+", "-")) else raw
        if not (digits.isascii() and digits.isdigit()):
            raise ValueError(error_message)
        value = int(raw)
    else:
        raise ValueError(error_message)

    if value < min_value:
        raise ValueError(error_message)
    return value


def find_member(members, text):
    """Điểm của thành viên; không có thì ValueError("Không có thành viên <số>")."""
    phone = check_phone(normalize_phone(text))
    if phone not in members:
        raise ValueError(f"Không có thành viên {phone}")
    return members[phone]


def register(members, text):
    """Đăng ký thành viên mới với 0 điểm; trả số đã chuẩn hóa."""
    phone = check_phone(normalize_phone(text))
    if phone in members:
        raise ValueError("Số điện thoại đã là thành viên")
    members[phone] = 0
    return phone


def add_points(members, text, amount_text):
    """Tích điểm: mỗi 1.000 đồng hóa đơn được 1 điểm; trả (điểm cộng, tổng điểm)."""
    phone = check_phone(normalize_phone(text))
    if phone not in members:
        raise ValueError(f"Không có thành viên {phone}")
    amount = _parse_int(amount_text, 1000, "Số tiền phải là số nguyên từ 1000 trở lên")
    added = amount // 1000
    members[phone] += added
    return (added, members[phone])


def redeem(members, text, points_text):
    """Đổi điểm; trả số điểm còn lại."""
    phone = check_phone(normalize_phone(text))
    if phone not in members:
        raise ValueError(f"Không có thành viên {phone}")
    points = _parse_int(points_text, 1, "Số điểm đổi phải là số nguyên dương")
    current_points = members[phone]
    if points > current_points:
        raise ValueError(f"Không đủ điểm (hiện có {current_points})")
    members[phone] = current_points - points
    return members[phone]


def cancel(members, text):
    """Hủy thẻ; trả số điểm bị hủy theo thẻ."""
    phone = check_phone(normalize_phone(text))
    if phone not in members:
        raise ValueError(f"Không có thành viên {phone}")
    return members.pop(phone)

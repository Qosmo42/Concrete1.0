"""Chương trình menu dòng lệnh thẻ thành viên WinMart. Chạy: python main.py"""
from the_thanh_vien import make_members, find_member, register, add_points, redeem, cancel, normalize_phone


def show_menu():
    """Có sẵn. In menu chính."""
    print()
    print("===== WINMART - THẺ THÀNH VIÊN =====")
    print("1. Tra điểm")
    print("2. Đăng ký thành viên")
    print("3. Tích điểm theo hóa đơn")
    print("4. Đổi điểm")
    print("5. Hủy thẻ")
    print("6. Thoát")


def main():
    """Vòng lặp menu: đọc lựa chọn 1-6; lỗi dữ liệu in "Lỗi: <thông báo>"."""
    members = make_members()
    while True:
        show_menu()
        try:
            choice = input("Chọn chức năng (1-6): ").strip()
        except EOFError:
            break

        try:
            if choice == "1":
                raw_phone = input("Số điện thoại: ")
                points = find_member(members, raw_phone)
                print(f"Thành viên {normalize_phone(raw_phone)}: {points} điểm")
            elif choice == "2":
                raw_phone = input("Số điện thoại: ")
                phone = register(members, raw_phone)
                print(f"Đã đăng ký {phone}, điểm: 0")
            elif choice == "3":
                raw_phone = input("Số điện thoại: ")
                raw_amount = input("Số tiền hóa đơn: ")
                added, total = add_points(members, raw_phone, raw_amount)
                print(f"Cộng {added} điểm. Tổng: {total} điểm")
            elif choice == "4":
                raw_phone = input("Số điện thoại: ")
                raw_points = input("Số điểm muốn đổi: ")
                remaining = redeem(members, raw_phone, raw_points)
                print(f"Đổi điểm thành công. Còn lại: {remaining} điểm")
            elif choice == "5":
                raw_phone = input("Số điện thoại: ")
                cancelled_points = cancel(members, raw_phone)
                print(f"Đã hủy thẻ {normalize_phone(raw_phone)} ({cancelled_points} điểm bị hủy)")
            elif choice == "6":
                print(f"Đang có {len(members)} thành viên. Tạm biệt!")
                break
            else:
                print("Lựa chọn không hợp lệ, vui lòng nhập số từ 1 đến 6.")
        except ValueError as err:
            print(f"Lỗi: {err}")


if __name__ == "__main__":
    main()

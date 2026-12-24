import re

OPERATOR_CODES = {
    "33", "50", "55", "77", "88",
    "90", "91", "93", "94", "95",
    "97", "98", "99"
}

OPERATOR_NAMES = {
    "90": "Beeline",
    "91": "Beeline",
    "93": "Ucell",
    "94": "Ucell",
    "97": "Mobiuz",
    "98": "Perfectum",
    "99": "Uzmobile",
    "88": "Mobiuz",
    "77": "Uzmobile",
    "50": "Ucell",
    "33": "Humans",
    "55": "Uzmobile",
}


def normalize_phone(number):
    if not isinstance(number, str) or not number.strip():
        raise ValueError("Telefon raqami kiritilmadi")

    digits = re.sub(r"\D", "", number)

    if len(digits) == 9:
        digits = "998" + digits

    if len(digits) != 12:
        raise ValueError("Telefon raqami 9 ta raqamdan iborat bo'lishi kerak")

    if not digits.startswith("998"):
        raise ValueError("O'zbekiston kodi noto'g'ri. 998 bo'lishi kerak")

    operator_code = digits[3:5]

    if operator_code not in OPERATOR_CODES:
        raise ValueError("Operator kodi tanilmadi")

    return "+" + digits


def format_phone(number):
    digits = normalize_phone(number)[1:]
    return f"+{digits[:3]} {digits[3:5]} {digits[5:8]} {digits[8:10]} {digits[10:12]}"


def get_operator_code(number):
    digits = normalize_phone(number)[1:]
    return digits[3:5]


def get_operator_name(number):
    code = get_operator_code(number)
    name = OPERATOR_NAMES.get(code)

    if name is None:
        return "Noma'lum operator"

    return name + " (prefiks bo'yicha)"


if __name__ == "__main__":
    phone = input("Telefon raqamini kiriting: ")

    try:
        print("Standart format:", normalize_phone(phone))
        print("Chiroyli format:", format_phone(phone))
        print("Operator kodi:", get_operator_code(phone))
        print("Operator nomi (kod bo'yicha):", get_operator_name(phone))
    except ValueError as error:
        print("Xatolik:", error)

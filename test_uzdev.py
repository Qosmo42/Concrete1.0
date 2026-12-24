import unittest
from uzdev import normalize_phone, format_phone, get_operator_code, get_operator_name


class TestPhoneTools(unittest.TestCase):

    def test_nine_digit_number(self):
        self.assertEqual(normalize_phone("901234567"), "+998901234567")

    def test_full_number(self):
        self.assertEqual(normalize_phone("+998 90 123 45 67"), "+998901234567")

    def test_invalid_number(self):
        with self.assertRaises(ValueError):
            normalize_phone("12345")

    def test_invalid_operator(self):
        with self.assertRaises(ValueError):
            normalize_phone("921234567")

    def test_pretty_format(self):
        self.assertEqual(format_phone("901234567"), "+998 90 123 45 67")


    def test_operator_name(self):
        self.assertEqual(get_operator_name("901234567"), "Beeline (prefiks bo'yicha)")

    def test_operator_code(self):
        self.assertEqual(get_operator_code("901234567"), "90")



    def test_empty_number(self):
        with self.assertRaisesRegex(ValueError, "Telefon raqami kiritilmadi"):
            normalize_phone("")

    def test_wrong_country_code(self):
        with self.assertRaisesRegex(ValueError, "O'zbekiston kodi noto'g'ri"):
            normalize_phone("123901234567")

    def test_unknown_operator(self):
        with self.assertRaisesRegex(ValueError, "Operator kodi tanilmadi"):
            normalize_phone("921234567")


if __name__ == "__main__":
    unittest.main()

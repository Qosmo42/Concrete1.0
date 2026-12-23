import importlib.machinery
import importlib.util
import pathlib
import unittest

path = pathlib.Path(__file__).resolve().parents[1] / "bin" / "f5m-scan"
loader = importlib.machinery.SourceFileLoader("scanner", str(path))
spec = importlib.util.spec_from_loader(loader.name, loader)
scanner = importlib.util.module_from_spec(spec)
loader.exec_module(scanner)

EAN = bytes.fromhex("00 60 00 0d 35 30 30 30 33 39 34 32 30 33 38 32 32 62 1c 21")
QR = bytes.fromhex("00 60 00 5b 68 74 74 70 73 3a 2f 2f 65 63 61 74 61 6c 6f 67 73 2e 70 6c 79 74 69 78 2e 63 6f 6d 2f 36 31 34 39 66 63 31 34 39 38 61 38 30 39 35 34 37 31 31 66 66 65 63 62 2f 70 72 6f 64 75 63 74 5f 70 61 67 65 2f 36 30 64 66 32 30 32 39 36 35 32 63 37 32 37 65 61 34 39 34 38 32 35 65 62 e0 63")
URL = b"https://ecatalogs.plytix.com/6149fc1498a80954711ffecb/product_page/60df2029652c727ea494825e"

class ProtocolTests(unittest.TestCase):
    def test_commands(self):
        self.assertEqual(scanner.command(0, bytes.fromhex("20 40 01"), 0x68),
                         bytes.fromhex("02 00 42 20 40 01 68 10 42 f4 03"))
        self.assertEqual(scanner.command(1, bytes.fromhex("20 40 00"), 0x61),
                         bytes.fromhex("02 01 42 20 40 00 61 10 42 f1 03"))

    def test_ean(self):
        self.assertEqual(scanner.barcode(EAN), b"5000394203822")

    def test_qr(self):
        self.assertEqual(scanner.barcode(QR), URL)
        self.assertEqual(len(URL), 91)

    def test_control_is_not_data(self):
        for value in ("00 06 00", "00 61 20 21 68 02 8e",
                      "00 51 00 61 01 54", "00 61 20 22 63 02 8b"):
            self.assertIsNone(scanner.barcode(bytes.fromhex(value)))

    def test_checksum_failure(self):
        self.assertIsNone(scanner.barcode(EAN[:-1] + b'\x00'))

    def test_length_failure(self):
        body = EAN[:3] + b'\x01' + EAN[4:-2]
        self.assertIsNone(scanner.barcode(body + scanner.checksum(body)))

    def test_escaping_and_fragmentation(self):
        parser = scanner.Parser()
        raw = bytes.fromhex("02 03 10 42")
        stream = scanner.frame(raw) + scanner.frame(EAN) + scanner.frame(QR)
        output = []
        for byte in stream:
            output.extend(parser.feed(bytes([byte])))
        self.assertEqual(output, [raw, EAN, QR])

    def test_ack_frame(self):
        self.assertEqual(scanner.frame(b'\x00\x06\x00'),
                         bytes.fromhex("02 00 06 00 03"))

if __name__ == "__main__":
    unittest.main()

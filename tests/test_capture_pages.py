"""Tests of scripts/capture_pages.py (PNG codec, crop to the report canvas, reading the CLI answer).

They need neither Power BI Desktop nor any picture file: the images are built here, pixel by pixel.
"""
import os
import struct
import sys
import tempfile
import unittest
import zlib

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import capture_pages as cp  # noqa: E402

BAND = (31, 58, 95)
FRAME = (200, 200, 200)
CANVAS = (242, 244, 248)


def png_bytes(width, height, bpp, rows, filter_type):
    """Encode with one chosen PNG filter, so the decoder is exercised on every filter the spec defines."""
    def paeth(a, b, c):
        p = a + b - c
        pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
        return a if pa <= pb and pa <= pc else (b if pb <= pc else c)

    out = bytearray()
    prev = bytearray(width * bpp)
    for row in rows:
        out.append(filter_type)
        for i, v in enumerate(row):
            left = row[i - bpp] if i >= bpp else 0
            up = prev[i]
            ul = prev[i - bpp] if i >= bpp else 0
            pred = {0: 0, 1: left, 2: up, 3: (left + up) >> 1, 4: paeth(left, up, ul)}[filter_type]
            out.append((v - pred) & 255)
        prev = row

    def chunk(kind, body):
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body) & 0xFFFFFFFF)

    ctype = 2 if bpp == 3 else 6
    return cp.PNG_SIG + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, ctype, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(bytes(out))) + chunk(b"IEND", b"")


def picture(bpp=3, frame=10, top=4, canvas_w=160, canvas_h=90, extra_bottom=30):
    """A window screenshot: grey frame, then the canvas whose first 8 rows are the header band."""
    width, height = canvas_w + 2 * frame, top + canvas_h + extra_bottom
    rows = []
    for y in range(height):
        row = bytearray()
        for x in range(width):
            inside = frame <= x < frame + canvas_w and top <= y < top + canvas_h
            colour = (BAND if y < top + 8 else CANVAS) if inside else FRAME
            row += bytes(colour) + (b"\xff" if bpp == 4 else b"")
        rows.append(row)
    return width, height, bpp, rows


class TestPngCodec(unittest.TestCase):
    def test_every_filter_decodes_to_the_same_pixels(self):
        w, h, bpp, rows = picture()
        for bpp_ in (3, 4):
            w, h, bpp, rows = picture(bpp=bpp_)
            for ft in range(5):
                with tempfile.TemporaryDirectory() as tmp:
                    p = os.path.join(tmp, "a.png")
                    with open(p, "wb") as fh:
                        fh.write(png_bytes(w, h, bpp, rows, ft))
                    got = cp.read_png(p)
                    self.assertEqual((got[0], got[1], got[2]), (w, h, bpp), f"bpp={bpp_} filter={ft}")
                    self.assertEqual([bytes(r) for r in got[3]], [bytes(r) for r in rows], f"bpp={bpp_} filter={ft}")

    def test_roundtrip(self):
        w, h, bpp, rows = picture(bpp=4)
        with tempfile.TemporaryDirectory() as tmp:
            p = os.path.join(tmp, "a.png")
            cp.write_png(p, w, h, bpp, rows)
            got = cp.read_png(p)
            self.assertEqual([bytes(r) for r in got[3]], [bytes(r) for r in rows])

    def test_unsupported_pictures_are_refused_not_misread(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = os.path.join(tmp, "a.png")
            with open(p, "wb") as fh:
                fh.write(b"not a png")
            with self.assertRaises(ValueError):
                cp.read_png(p)
            body = struct.pack(">IIBBBBB", 2, 2, 16, 2, 0, 0, 0)  # 16-bit: not supported
            ihdr = struct.pack(">I", len(body)) + b"IHDR" + body + struct.pack(">I", zlib.crc32(b"IHDR" + body) & 0xFFFFFFFF)
            with open(p, "wb") as fh:
                fh.write(cp.PNG_SIG + ihdr)
            with self.assertRaises(ValueError):
                cp.read_png(p)


class TestCrop(unittest.TestCase):
    def test_crops_to_the_canvas_found_by_the_band(self):
        w, h, bpp, rows = picture()
        with tempfile.TemporaryDirectory() as tmp:
            src, dst = os.path.join(tmp, "s.png"), os.path.join(tmp, "d.png")
            cp.write_png(src, w, h, bpp, rows)
            box = cp.crop_to_canvas(src, dst, BAND, 90 / 160)
            self.assertEqual(box, (10, 4, 160, 90))
            cw, ch, _, out = cp.read_png(dst)
            self.assertEqual((cw, ch), (160, 90))
            self.assertEqual(tuple(out[0][:3]), BAND)          # starts on the band: no frame left
            self.assertEqual(tuple(out[-1][:3]), CANVAS)
            self.assertEqual(tuple(out[40][-3:]), CANVAS)      # right edge is canvas, not frame

    def test_crop_is_limited_by_the_picture_height(self):
        w, h, bpp, rows = picture(extra_bottom=0, canvas_h=60)  # the window is shorter than the canvas should be
        with tempfile.TemporaryDirectory() as tmp:
            src, dst = os.path.join(tmp, "s.png"), os.path.join(tmp, "d.png")
            cp.write_png(src, w, h, bpp, rows)
            x, y, cw, ch = cp.crop_to_canvas(src, dst, BAND, 90 / 160)
            self.assertEqual((x, y, cw, ch), (10, 4, 160, 60))

    def test_without_the_band_the_picture_is_copied_not_guessed(self):
        w, h, bpp, rows = picture()
        with tempfile.TemporaryDirectory() as tmp:
            src, dst = os.path.join(tmp, "s.png"), os.path.join(tmp, "d.png")
            cp.write_png(src, w, h, bpp, rows)
            self.assertIsNone(cp.crop_to_canvas(src, dst, (1, 2, 3), 0.5625))
            with open(src, "rb") as a, open(dst, "rb") as b:
                self.assertEqual(a.read(), b.read())


class TestCliAnswer(unittest.TestCase):
    def test_finds_captures_wherever_the_envelope_puts_them(self):
        a = {"pageId": "1", "outputPath": "x/1.png"}
        b = {"pageId": "2", "outputPath": "x/2.png"}
        self.assertEqual(cp.find_captures({"status": "ok", "data": {"captures": [a, b], "failures": []}}), [a, b])
        self.assertEqual(cp.find_captures([a, {"nested": {"deep": [b]}}]), [a, b])
        self.assertEqual(cp.find_captures({"failures": []}), [])

    def test_hex_colour(self):
        self.assertEqual(cp.hex_rgb("#1F3A5F"), BAND)


if __name__ == "__main__":
    unittest.main()

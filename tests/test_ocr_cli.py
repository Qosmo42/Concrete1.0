"""Tests for extras/bin/ocr (image/PDF OCR CLI)."""

import json
import os
import shutil
import subprocess
import unittest
from pathlib import Path

from tests.utils import TempEnv

_REPO = Path(__file__).resolve().parent.parent
_SCRIPT = _REPO / "extras" / "bin" / "ocr"
_TESSDATA = Path("/usr/share/tessdata")
_REAL_HOME = Path(os.environ.get("HOME", ""))
_REAL_DSH_TESSDATA = _REAL_HOME / ".local" / "share" / "dsh-pdf-ocr" / "tessdata"

_HAS_TESSERACT = shutil.which("tesseract") is not None
_HAS_ENG = _HAS_TESSERACT and (_TESSDATA / "eng.traineddata").is_file()
_HAS_PDF = all(shutil.which(cmd) for cmd in ("pdfinfo", "pdftotext", "pdftoppm"))
_FONT_CANDIDATES = (
    "/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/TTF/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
)


def _font_path() -> str | None:
    for candidate in _FONT_CANDIDATES:
        if os.path.isfile(candidate):
            return candidate
    return None


def _make_image(path: Path, text: str, size=(1100, 220), font_size=64) -> bool:
    try:
        from PIL import Image, ImageDraw, ImageFont
    except Exception:
        return False
    font_path = _font_path()
    if font_path is None:
        return False
    font = ImageFont.truetype(font_path, font_size)
    image = Image.new("RGB", size, "white")
    ImageDraw.Draw(image).text((30, (size[1] - font_size) // 2), text, font=font, fill="black")
    image.save(path, format="PNG")
    return True


def _escape_pdf_text(text: str) -> str:
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _make_text_pdf(path: Path, pages: list[list[str]]) -> None:
    """Write a tiny valid PDF with a real Helvetica text layer."""
    objects: dict[int, bytes] = {}
    font_id = 3 + 2 * len(pages)
    kids = " ".join(f"{3 + 2 * i} 0 R" for i in range(len(pages)))
    objects[1] = b"<< /Type /Catalog /Pages 2 0 R >>"
    objects[2] = f"<< /Type /Pages /Kids [{kids}] /Count {len(pages)} >>".encode()
    for index, lines in enumerate(pages):
        page_id = 3 + 2 * index
        content_id = page_id + 1
        stream = ["BT", "/F1 18 Tf", "72 720 Td", "24 TL"]
        for line_index, line in enumerate(lines):
            if line_index:
                stream.append("T*")
            stream.append(f"({_escape_pdf_text(line)}) Tj")
        stream.append("ET")
        data = "\n".join(stream).encode("latin-1")
        objects[page_id] = (
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            f"/Resources << /Font << /F1 {font_id} 0 R >> >> /Contents {content_id} 0 R >>"
        ).encode()
        objects[content_id] = (
            f"<< /Length {len(data)} >>\nstream\n".encode() + data + b"\nendstream"
        )
    objects[font_id] = b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"

    out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets: dict[int, int] = {}
    for object_id in range(1, font_id + 1):
        offsets[object_id] = len(out)
        out += f"{object_id} 0 obj\n".encode() + objects[object_id] + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {font_id + 1}\n".encode()
    out += b"0000000000 65535 f \n"
    for object_id in range(1, font_id + 1):
        out += f"{offsets[object_id]:010d} 00000 n \n".encode()
    out += (
        f"trailer\n<< /Size {font_id + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    )
    path.write_bytes(out)


@unittest.skipUnless(_HAS_ENG and _font_path() is not None, "requires tesseract + eng + font")
class TestOcrCli(unittest.TestCase):
    def setUp(self):
        self._ctx = TempEnv()
        self._ctx.__enter__()
        self.home = self._ctx.home
        self.work = self.home / "work"
        self.work.mkdir()
        self.tmpdir = self.home / "tmp"
        self.tmpdir.mkdir()
        self.env = os.environ.copy()
        self.env["TMPDIR"] = str(self.tmpdir)
        self._home_before = self._snapshot()

    def tearDown(self):
        self._ctx.__exit__(None, None, None)

    def _snapshot(self) -> set[str]:
        return {
            str(path.relative_to(self.home))
            for path in self.home.rglob("*")
            if path.relative_to(self.home).parts[:1] not in (("work",), ("tmp",))
        }

    def _run(self, *args: object, input_bytes: bytes | None = None):
        return subprocess.run(
            [str(_SCRIPT), *map(str, args)],
            input=input_bytes,
            capture_output=True,
            env=self.env,
            timeout=120,
        )

    def test_help_lists_exit_codes_and_formats(self):
        proc = self._run("--help")
        self.assertEqual(proc.returncode, 0)
        out = proc.stdout.decode("utf-8")
        self.assertIn("退出码", out)
        self.assertIn("## Page", out)
        self.assertIn("dsh-pdf-ocr", out)
        self.assertIn("HEIC", out)

    def test_errors_exit_2(self):
        missing = self._run(self.work / "nope.pdf")
        self.assertEqual(missing.returncode, 2)
        self.assertIn("文件不存在", missing.stderr.decode("utf-8"))

        unsupported = self.work / "note.txt"
        unsupported.write_text("hello", encoding="utf-8")
        proc = self._run(unsupported)
        self.assertEqual(proc.returncode, 2)
        self.assertIn("不支持", proc.stderr.decode("utf-8"))

        image = self.work / "sample.png"
        self.assertTrue(_make_image(image, "HELLO OCR"))
        for bad_args in (("--psm", "99"), ("--dpi", "50"), ("--tessdata-dir", self.work)):
            proc = self._run(image, *bad_args)
            self.assertEqual(proc.returncode, 2, bad_args)
            self.assertTrue(proc.stderr)

        empty = self._run("-", input_bytes=b"")
        self.assertEqual(empty.returncode, 2)
        garbage = self._run("-", input_bytes=b"not an image")
        self.assertEqual(garbage.returncode, 2)

    def test_magic_image_json_boxes_and_special_path(self):
        weird_dir = self.work / "目录 空格 #?"
        weird_dir.mkdir()
        # 扩展名 .dat 不存在；靠 PNG 魔数识别。路径里有空格/中文/#/?。
        image = weird_dir / "图 1#?.dat"
        self.assertTrue(_make_image(image, "HELLO OCR 12345"))

        proc = self._run(image, "--lang", "eng", "--psm", "6")
        self.assertEqual(proc.returncode, 0, proc.stderr.decode("utf-8"))
        self.assertIn("HELLO", proc.stdout.decode("utf-8"))
        self.assertIn("12345", proc.stdout.decode("utf-8"))

        proc_json = self._run(image, "--lang", "eng", "--psm", "6", "--json")
        self.assertEqual(proc_json.returncode, 0)
        payload = json.loads(proc_json.stdout.decode("utf-8"))
        self.assertEqual(payload["source"], "ocr")
        self.assertIn("HELLO", payload["text"])
        self.assertEqual(len(payload["pages"]), 1)
        page = payload["pages"][0]
        self.assertEqual(page["page"], 1)
        self.assertEqual(page["source"], "ocr")
        self.assertTrue(page["lines"])
        line = page["lines"][0]
        self.assertIn("HELLO", line["text"])
        self.assertIsInstance(line["confidence"], (int, float))
        self.assertEqual(set(line["box"]), {"left", "top", "width", "height"})
        self.assertGreater(line["box"]["width"], 0)
        self.assertGreater(line["box"]["height"], 0)

        # stdin 图片
        proc_stdin = self._run("-", "--lang", "eng", "--psm", "6", input_bytes=image.read_bytes())
        self.assertEqual(proc_stdin.returncode, 0)
        self.assertIn("HELLO", proc_stdin.stdout.decode("utf-8"))

        # 不写缓存、临时文件清干净
        self.assertEqual(self._snapshot(), self._home_before)
        self.assertEqual(list(self.tmpdir.glob("ocr-*")), [])

    def test_multiframe_gif_and_tiff(self):
        try:
            from PIL import Image, ImageDraw, ImageFont
        except Exception:
            self.skipTest("Pillow not available")
        font = ImageFont.truetype(_font_path(), 64)
        frames = []
        for text in ("FIRST FRAME", "SECOND FRAME"):
            frame = Image.new("RGB", (900, 220), "white")
            ImageDraw.Draw(frame).text((30, 70), text, font=font, fill="black")
            frames.append(frame)
        gif = self.work / "multi.gif"
        tiff = self.work / "multi.tiff"
        frames[0].save(gif, save_all=True, append_images=frames[1:], duration=100, loop=0)
        frames[0].save(tiff, save_all=True, append_images=frames[1:])

        proc = self._run(gif, "--lang", "eng", "--psm", "6")
        self.assertEqual(proc.returncode, 0, proc.stderr.decode("utf-8"))
        out = proc.stdout.decode("utf-8")
        self.assertIn("FIRST", out)
        self.assertIn("SECOND", out)
        self.assertNotIn("## Page", out)

        proc_json = self._run(tiff, "--lang", "eng", "--psm", "6", "--json")
        self.assertEqual(proc_json.returncode, 0)
        payload = json.loads(proc_json.stdout.decode("utf-8"))
        self.assertEqual([page["page"] for page in payload["pages"]], [1, 2])
        self.assertIn("FIRST", payload["pages"][0]["text"])
        self.assertIn("SECOND", payload["pages"][1]["text"])

    def test_blank_image_exit_3(self):
        try:
            from PIL import Image
        except Exception:
            self.skipTest("Pillow not available")
        blank = self.work / "blank.png"
        Image.new("RGB", (300, 150), "white").save(blank)
        proc = self._run(blank, "--lang", "eng")
        self.assertEqual(proc.returncode, 3)
        self.assertEqual(proc.stdout, b"")
        proc_json = self._run(blank, "--lang", "eng", "--json")
        self.assertEqual(proc_json.returncode, 3)
        payload = json.loads(proc_json.stdout.decode("utf-8"))
        self.assertEqual(payload["text"], "")

    @unittest.skipUnless(_HAS_PDF, "requires poppler (pdfinfo/pdftotext/pdftoppm)")
    def test_pdf_text_layer_pages_json_and_output(self):
        pdf = self.work / "text layer #1.pdf"
        _make_text_pdf(
            pdf,
            [
                ["Hello PDF text layer page one", "This page has enough text characters."],
                ["Second page text layer line", "More text for page two here."],
            ],
        )
        proc = self._run(pdf)
        self.assertEqual(proc.returncode, 0, proc.stderr.decode("utf-8"))
        out = proc.stdout.decode("utf-8")
        self.assertIn("## Page 1", out)
        self.assertIn("## Page 2", out)
        self.assertIn("Hello PDF text layer page one", out)
        self.assertNotIn("\f", out)
        self.assertNotIn("\n\n\n", out)

        one_page = self._run(pdf, "--pages", "2", "--mode", "text")
        self.assertEqual(one_page.returncode, 0)
        out = one_page.stdout.decode("utf-8")
        self.assertIn("Second page text layer line", out)
        self.assertNotIn("Hello PDF text layer page one", out)
        self.assertNotIn("## Page", out)

        proc_json = self._run(pdf, "--mode", "text", "--json")
        self.assertEqual(proc_json.returncode, 0)
        payload = json.loads(proc_json.stdout.decode("utf-8"))
        self.assertEqual(payload["source"], "text")
        self.assertEqual([p["page"] for p in payload["pages"]], [1, 2])
        self.assertTrue(all(p["source"] == "text" for p in payload["pages"]))
        self.assertTrue(all("lines" not in p for p in payload["pages"]))

        out_file = self.work / "输出 结果 #1?.txt"
        written = self._run(pdf, "--mode", "text", "-o", out_file)
        self.assertEqual(written.returncode, 0)
        self.assertEqual(written.stdout, b"")
        self.assertIn("## Page 2", out_file.read_text(encoding="utf-8"))

        bad_pages = self._run(pdf, "--pages", "3")
        self.assertEqual(bad_pages.returncode, 2)
        bad_dpi = self._run(pdf, "--dpi", "601")
        self.assertEqual(bad_dpi.returncode, 2)

    @unittest.skipUnless(_HAS_PDF, "requires poppler (pdfinfo/pdftotext/pdftoppm)")
    def test_scanned_pdf_auto_ocr_fallback(self):
        try:
            from PIL import Image, ImageDraw, ImageFont
        except Exception:
            self.skipTest("Pillow not available")
        font = ImageFont.truetype(_font_path(), 64)
        image = Image.new("RGB", (1300, 260), "white")
        ImageDraw.Draw(image).text((30, 80), "SCANNED PDF HELLO 2026", font=font, fill="black")
        pdf = self.work / "scan.pdf"
        image.save(pdf, "PDF", resolution=100.0)

        text_only = self._run(pdf, "--mode", "text")
        self.assertEqual(text_only.returncode, 3)
        self.assertEqual(text_only.stdout, b"")

        proc = self._run(pdf, "--lang", "eng", "--psm", "6")
        self.assertEqual(proc.returncode, 0, proc.stderr.decode("utf-8"))
        out = proc.stdout.decode("utf-8")
        self.assertIn("SCANNED", out)
        self.assertNotIn("## Page", out)

        proc_json = self._run(pdf, "--lang", "eng", "--psm", "6", "--json")
        self.assertEqual(proc_json.returncode, 0)
        payload = json.loads(proc_json.stdout.decode("utf-8"))
        self.assertEqual(payload["source"], "ocr")
        self.assertEqual(payload["pages"][0]["source"], "ocr")
        self.assertTrue(payload["pages"][0]["lines"])


@unittest.skipUnless(
    _HAS_TESSERACT
    and _font_path() is not None
    and (_REAL_DSH_TESSDATA / "chi_sim.traineddata").is_file(),
    "requires tesseract + chi_sim traineddata + CJK font",
)
class TestOcrCliChinese(unittest.TestCase):
    def test_chinese_image(self):
        with TempEnv() as ctx:
            home = ctx.home
            image = home / "中文测试.png"
            self.assertTrue(_make_image(image, "你好世界 2026"))
            env = os.environ.copy()
            proc = subprocess.run(
                [
                    str(_SCRIPT),
                    str(image),
                    "--lang",
                    "chi_sim+eng",
                    "--psm",
                    "6",
                    "--tessdata-dir",
                    str(_REAL_DSH_TESSDATA),
                ],
                capture_output=True,
                env=env,
                timeout=120,
            )
            self.assertEqual(proc.returncode, 0, proc.stderr.decode("utf-8"))
            out = proc.stdout.decode("utf-8")
            self.assertIn("你好", out)
            self.assertIn("2026", out)


if __name__ == "__main__":
    unittest.main()

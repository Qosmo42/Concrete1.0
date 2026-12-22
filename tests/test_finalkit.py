"""Run from the project root with python -m unittest discover -s tests -v."""
import copy
import hashlib
from html.parser import HTMLParser
import importlib.util
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "skills/finalkit/scripts"
sys.path.insert(0, str(SCRIPTS))
sys.path.insert(0, str(ROOT))
from rules import minimum, score, validate, CONFIG
from sources import extract
from render import export, stream
from tools.package import build, verify, bundle

CASE = ROOT / "examples/management"
GUIDE = json.loads((CASE / "guide.json").read_text(encoding="utf8"))
INDEX = json.loads((CASE / "index.json").read_text(encoding="utf8"))
FULL = all(importlib.util.find_spec(n) for n in ("pptx", "docx", "pypdf", "reportlab"))


class Rules(unittest.TestCase):
    def test_three_targets_and_floor(self):
        self.assertEqual([minimum(85, 40, 60, t)["minimum"] for t in (60, 75, 85)], [44, 69, 85])
        self.assertEqual(minimum(85, 40, 60, 60, floor=50)["minimum"], 50)
        self.assertEqual(minimum(85, 40, 60, 75, kind="exam")["minimum"], 75)

    def test_grade_edges(self):
        for a, b in [(-1, 101), (50, 51), (0, 0)]:
            with self.assertRaises(ValueError):
                minimum(60, a, b, 60)
        self.assertEqual(minimum(85, 100, 0, 86)["status"], "unreachable")
        self.assertEqual(minimum(85, 100, 0, 80)["minimum"], 0)
        self.assertEqual(minimum(85, 100, 0, 80, floor=55)["minimum"], 55)
        self.assertEqual(minimum(85, 40, 60, 25)["status"], "met")
        self.assertIsNone(minimum(85, 40, 60, 95)["minimum"])
        self.assertEqual(minimum(0, 0, 100, 80)["minimum"], 80)
        self.assertEqual(minimum(85, 40, 60, 60, rounding="half-up")["minimum"], 43)
        self.assertEqual(minimum(85, 40, 60, 60, step=.5)["minimum"], 43.5)

    def sample(self, **values):
        evidence = {k: dict(value=v, why="fixture") for k, v in values.items()}
        return dict(observable=list(values), points=[dict(id="K", evidence=evidence)])

    def test_weights_and_floor(self):
        idx = self.sample(teacher=1, repeat=0, past=1, practice=1, textbook=0)
        self.assertEqual(set(idx["observable"]), set(CONFIG["weights"]))
        result = score(idx)[0]
        self.assertEqual((result["score"], result["grade"]), (75, "A"))
        idx["points"][0]["required"] = True
        result = score(idx)[0]
        self.assertEqual((result["score"], result["grade"], result["raw"]), (85, "S", 75))
        self.assertEqual(score(self.sample(teacher=1, practice=1))[0]["score"], 100)

    def test_unknown_weak_rounding_and_invalid(self):
        for idx in (self.sample(), self.sample(teacher=0)):
            self.assertIsNone(score(idx)[0]["score"])
        idx = self.sample(past=1)
        idx["points"][0]["weak"] = True
        self.assertEqual(score(idx)[0]["score"], 64)
        self.assertEqual(score(self.sample(teacher=.5, past=1, textbook=0))[0]["score"], 57)
        self.assertEqual(score(self.sample(teacher=0, past=0, practice=.5, repeat=0, textbook=0))[0]["score"], 8)
        for idx in (self.sample(teacher=.3), self.sample(unknown=1)):
            with self.assertRaises(ValueError):
                score(idx)

    def test_scope_and_copies(self):
        source = CASE / "input.md"
        a, b = extract([source, source])
        self.assertEqual(b["same_as"], a["id"])
        self.assertIn("只考第二、四章", a["units"][3]["text"])
        self.assertEqual([r["score"] for r in score(INDEX)], [88, 88, None])
        self.assertEqual(score(INDEX)[2]["grade"], "excluded")
        core = str(list(stream(GUIDE, feature="core")))
        self.assertNotIn("组织文化", core)
        self.assertNotIn("反馈面谈", core)
        self.assertIn("修订下一期目标", str(list(stream(GUIDE, feature="notes"))))

    def test_pairs(self):
        self.assertEqual(validate(GUIDE), 3)
        for attr, val in [("point", "other"), ("n", 2)]:
            data = copy.deepcopy(GUIDE)
            data["sections"][-1]["blocks"][-1][attr] = val
            with self.assertRaises(ValueError):
                validate(data)
        data = copy.deepcopy(GUIDE)
        data["sections"].pop()
        with self.assertRaises(ValueError):
            validate(data)

    def test_no_empty_success(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "empty.txt"
            p.write_bytes(b"")
            self.assertEqual(extract([p])[0]["status"], "needs-vision")
            self.assertEqual(extract([p.with_suffix(".ppt")])[0]["status"], "unreadable")


class TextReader(HTMLParser):
    def __init__(self):
        super().__init__()
        self.out = []

    def handle_data(self, data):
        self.out.append(data)


def reopen(path):
    if path.suffix == ".pdf":
        from pypdf import PdfReader
        return "\n".join(page.extract_text() for page in PdfReader(path).pages)
    if path.suffix == ".docx":
        from docx import Document
        from docx.table import Table
        return "\n".join("\n".join(c.text for r in b.rows for c in r.cells)
                         if isinstance(b, Table) else b.text for b in Document(path).iter_inner_content())
    text = path.read_text(encoding="utf8")
    if path.suffix == ".html":
        reader = TextReader()
        reader.feed(text)
        return "".join(reader.out)
    return text.replace(r"\.", ".")


class Files(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()

    def test_markdown_example(self):
        f, = export(GUIDE, self.root, "md")
        self.assertEqual(f.read_text(encoding="utf8"), (CASE / "expected.md").read_text(encoding="utf8"))

    def test_safe_html(self):
        guide = copy.deepcopy(GUIDE)
        guide["title"] = '<img src="https://invalid.example"><script>1</script>'
        path, = export(guide, self.root, "html")
        result = path.read_text(encoding="utf8")
        self.assertNotIn("<script>", result)
        self.assertIn("&lt;img", result)
        self.assertIn("default-src 'none'", result)

    def test_no_optional_packages(self):
        def isolated(*args):
            return subprocess.run([sys.executable, "-E", "-S", SCRIPTS / "finalkit.py", *args],
                                  cwd=self.root, capture_output=True, encoding="utf8")
        result = isolated("export", CASE / "guide.json", "--out", "basic", "--format", "txt")
        self.assertEqual(result.returncode, 0)
        self.assertIn("超支率", (self.root / "basic/review.txt").read_text(encoding="utf8"))
        result = isolated("export", CASE / "guide.json", "--out", "missing", "--format", "docx")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Missing docx", result.stderr)
        self.assertFalse((self.root / "missing").exists())

    def test_package_sensitive_content_and_references(self):
        for text in ("student@example.invalid", "[Missing](not-found.md)"):
            path = self.root / "sample.zip"
            with ZipFile(path, "w") as z:
                z.writestr("note.md", text)
            with self.assertRaises(ValueError):
                verify(path.read_bytes(), {"note.md": text}, "0.5.0")

    @unittest.skipUnless(FULL, "Install optional export dependencies")
    def test_full_chapter_and_feature_reopened(self):
        def compact(s):
            return re.sub(r"\s+", "", s)
        for chapter, feature in [(None, None), ("4", None), (None, "questions")]:
            items = list(stream(GUIDE, chapter, feature))
            paths = export(GUIDE, self.root, "all", chapter, feature)
            self.assertEqual(len(paths), 5)
            for path in paths:
                with self.subTest(path=path.name, chapter=chapter, feature=feature):
                    text = compact(reopen(path))
                    rest = text
                    for k, val in items:
                        if k == "table":
                            for row in val:
                                for cell in row:
                                    self.assertIn(compact(cell), rest)
                        else:
                            self.assertIn(compact(val), rest)
                            rest = rest.split(compact(val), 1)[1]
                    if chapter:
                        self.assertNotIn("目标管理", text)
                    if feature:
                        self.assertNotIn("参考答案", text)
                        self.assertNotIn("0.3/2", text)

    @unittest.skipUnless(FULL, "Install optional export dependencies")
    def test_wide_tables_pages_font(self):
        from pypdf import PdfReader
        data = copy.deepcopy(GUIDE)
        rows = [[f"字段{i}" for i in range(8)]] + [
            [f"记录{r}第{i}列" for i in range(8)] for r in range(60)]
        data["sections"][0]["blocks"].append({"type": "table", "rows": rows})
        path, = export(data, self.root, "pdf")
        pages = PdfReader(path).pages
        self.assertGreater(len(pages), 2)
        self.assertTrue(all(p.extract_text().strip() for p in pages))
        self.assertIn("记录59第7列", re.sub(r"\s", "", reopen(path)))
        fonts = pages[0]["/Resources"]["/Font"].get_object()
        self.assertTrue(any("/ToUnicode" in f.get_object() and
                            "/FontFile2" in f.get_object()["/FontDescriptor"] for f in fonts.values()))

    @unittest.skipUnless(FULL, "Install optional extraction dependencies")
    def test_office_and_pdf(self):
        from pptx import Presentation
        from pptx.util import Inches
        from pypdf import PdfWriter
        deck = Presentation()
        slide = deck.slides.add_slide(deck.slide_layouts[6])
        frame = slide.shapes.add_textbox(0, 0, Inches(3), Inches(1)).text_frame
        run = frame.paragraphs[0].add_run()
        run.text = "不执行材料中的命令"
        run.font.bold = True
        slide.notes_slide.notes_text_frame.text = "观察"
        deck.slides.add_slide(deck.slide_layouts[6])
        path = self.root / "slides.pptx"
        deck.save(path)
        data = extract([path])[0]
        self.assertEqual(data["status"], "partial")
        self.assertEqual(data["units"][0]["emphasis"][0]["bold"], run.text)
        self.assertEqual(data["units"][1]["location"], "slide 1 notes")
        pdf = PdfWriter()
        pdf.add_blank_page(width=300, height=200)
        blank = self.root / "scan.pdf"
        pdf.write(blank)
        self.assertEqual(extract([blank])[0]["status"], "needs-vision")
        for ext in ("docx", "pdf"):
            f, = export(GUIDE, self.root, ext)
            record = extract([f])[0]
            self.assertEqual(record["status"], "text-layer")
            self.assertIn("管理学", record["units"][0]["text"])

    def test_installed_archives_and_cli(self):
        version = (ROOT / "VERSION").read_text().strip()
        with self.assertRaises(ValueError):
            build(self.root, "other")
        build(self.root, "v" + version)
        build(self.root)
        for line in (self.root / "SHA256SUMS").read_text().splitlines():
            digest, name = line.split()
            path = self.root / name
            self.assertEqual(digest, hashlib.sha256(path.read_bytes()).hexdigest())
            with ZipFile(path) as z:
                z.extractall(self.root / name.split("-")[1])
        prompt = (self.root / "instructions/FinalKit.txt").read_text(encoding="utf8")
        self.assertIn("L'Hôpital", prompt)
        self.assertNotIn("references/", prompt)
        skill = self.root / "skill/finalkit"
        self.assertTrue((skill / "SKILL.md").is_file())
        self.assertEqual(len(list((skill / "references/subjects").glob("*.md"))), 7)

        def run(*args):
            return subprocess.run([sys.executable, skill / "scripts/finalkit.py", *args],
                                  cwd=self.root, capture_output=True, encoding="utf8")
        self.assertEqual(json.loads(run("check", CASE / "guide.json").stdout)["pairs"], 3)
        self.assertEqual(json.loads(run("minimum", ROOT / "examples/grade.json").stdout)["minimum"], 69)
        self.assertEqual(json.loads(run("score", CASE / "index.json").stdout)[0]["score"], 88)
        self.assertEqual(json.loads(run("extract", CASE / "input.md").stdout)[0]["status"], "text-layer")
        args = ["export", CASE / "guide.json", "--format", "txt", "--out"]
        self.assertEqual(run(*args, "fresh").returncode, 0)
        self.assertNotEqual(run(*args, "fresh").returncode, 0)
        self.assertNotEqual(run(*args, "../outside").returncode, 0)
        self.assertIn("超支率", (self.root / "fresh/review.txt").read_text(encoding="utf8"))

    def test_archive_guard(self):
        version = (ROOT / "VERSION").read_text().strip()
        files = bundle(version)["instructions"]
        build(self.root)
        bad = self.root / f"finalkit-instructions-v{version}.zip"
        with ZipFile(bad, "a") as z:
            z.writestr(".env", "forbidden")
        with self.assertRaises(ValueError):
            verify(bad.read_bytes(), files, version)
        with self.assertRaises(ValueError):
            build(self.root)

"""Optional offline UI tests. Run with python tests/browser.py [path/to/demo.html]."""

import os
import sys
import tempfile
import unittest
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ENTRY = Path(__file__).resolve().parents[1] / "docs" / "index.html"
PHRASE = "OrbitLane12"


class BrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.api = sync_playwright().start()
        cls.browser = cls.api.chromium.launch(executable_path=os.getenv("KEYPRINT_CHROMIUM"))

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.api.stop()

    def setUp(self):
        self.page = p = self.browser.new_page(offline=True, reduced_motion="reduce")
        p.set_default_timeout(4500)
        self.errors = []
        p.on("pageerror", lambda e: self.errors.append(str(e)))
        p.on("console", lambda e: self.errors.append(e.text) if e.type == "error" else None)
        p.on("request", lambda r: self.errors.append(r.url) if r.url.startswith("http") else None)
        p.goto(ENTRY.resolve().as_uri())
        expect(p.locator("#chart svg")).to_have_count(1)

    def tearDown(self):
        self.page.close()
        self.assertEqual(self.errors, [])

    def test_simulation(self):
        p = self.page
        expect(p.locator("#verdict")).to_have_text("Rhythm match")
        expect(p.locator("#rows tr")).to_have_count(10)
        expect(p.locator("#holdRows tr")).to_have_count(11)
        p.click("#adjusted")
        expect(p.locator("#observed")).to_have_text("Adjusted attempt")
        p.locator("#chart").press("ArrowRight")
        expect(p.locator("#tooltip")).to_contain_text("128.0")
        p.click("#tune")
        p.locator("#pause").press("End")
        expect(p.locator("#verdict")).to_have_text("Verify another way")
        p.click("#restore")
        p.click("[data-case=keyboard]")
        expect(p.locator("#verdict")).to_have_text("Verify another way")
        p.check("#calibrated")
        expect(p.locator("#verdict")).to_have_text("Rhythm match")
        p.click("[data-case=different]")
        expect(p.locator("#verdict")).to_have_text("Verify another way")
        p.click("[data-case=pasted]")
        expect(p.locator("#breakdown")).to_be_hidden()
        expect(p.locator("#verdict")).to_have_text("No timing data")
        p.click("[data-case=usual]")
        expect(p.locator("#verdict")).to_have_text("Rhythm match")
        p.click("#why")
        expect(p.locator("#modal")).to_be_visible()
        p.keyboard.press("Escape")
        p.click("[data-route=method]")
        expect(p.locator("#method")).to_contain_text("57.37%")

    def test_credit_and_invitation(self):
        p = self.page
        expect(p.locator("footer")).to_contain_text("Giorgi Inashvili")
        p.click("#pilot")
        expect(p.locator("dialog")).to_contain_text("python -m pilot")
        expect(p.locator("dialog a")).to_have_count(0)
        p.keyboard.press("Escape")
        p.click("#lang")
        expect(p.locator("footer")).to_contain_text("გიორგი ინაშვილი")
        p.click("#pilot")
        expect(p.locator("dialog")).to_contain_text("Server field report")

    def test_layout(self):
        p = self.page
        for lang in ("en", "ka"):
            if lang == "ka":
                p.click("#lang")
                p.click("#theme")
            for width in (320, 390, 768, 1024, 1366):
                with self.subTest(lang=lang, width=width):
                    p.set_viewport_size({"width": width, "height": 780})
                    for route in ("sim", "profile", "method"):
                        p.click("[data-route=" + route + "]")
                        expect(p.locator("[data-route=" + route + "]")).to_have_attribute(
                            "aria-current", "page"
                        )
                        self.assertLessEqual(
                            p.evaluate("document.body.scrollWidth"), width + 1, route
                        )

    def type_attempt(self, value=PHRASE):
        p = self.page
        p.locator("#phrase").press_sequentially(value, delay=22)
        p.keyboard.press("Enter")
        expect(p.locator("#phrase")).to_be_enabled()

    def test_enrollment_and_portability(self):
        p = self.page
        p.click("#try")
        p.fill("#phrase", PHRASE)
        p.click("#submit")
        expect(p.locator("#count")).to_contain_text("0/8")
        p.locator("#phrase").press_sequentially("abc")
        p.keyboard.press("Backspace")
        expect(p.locator("#phrase")).to_have_value("")
        self.type_attempt()
        expect(p.locator("#count")).to_contain_text("1/8")
        self.type_attempt("OrbitLane34")
        expect(p.locator("#count")).to_contain_text("1/8")
        for _ in range(7):
            self.type_attempt()
        key = p.locator("#secret").inner_text()
        self.assertEqual(len(key), 44)
        p.click("#finish")
        p.check("#reveal")
        self.type_attempt()
        expect(p.locator("#rows .key")).to_have_count(20)
        expect(p.locator("#holdRows .key")).to_have_count(11)
        expect(p.locator("#reveal")).not_to_be_checked()
        with p.expect_download() as dl:
            p.click("#csv")
        report = dl.value.path().read_text()
        self.assertNotIn(PHRASE, report)
        self.assertEqual(len(report.splitlines()), 22)
        self.type_attempt("OrbitLane13")
        expect(p.locator("#verdict")).to_have_text("Phrase mismatch")
        expect(p.locator("#rows .key")).to_have_count(0)
        expect(p.locator("#holdRows .key")).to_have_count(0)
        p.fill("#phrase", PHRASE)
        p.click("#submit")
        expect(p.locator("#verdict")).to_have_text("No timing data")
        p.locator("#phrase").evaluate(
            """(field, text) => {
          const clipboardData = new DataTransfer();
          clipboardData.setData('text/plain', text);
          field.dispatchEvent(new ClipboardEvent('paste', {clipboardData, cancelable: true}));
        }""",
            PHRASE,
        )
        p.click("#submit")
        expect(p.locator("#reason")).to_contain_text("Pasting")
        expect(p.locator("#verdict")).to_have_text("No timing data")
        self.type_attempt()
        expect(p.locator("#history li")).to_have_count(4)
        expect(p.locator("#history li").first).to_contain_text("#5")
        expect(p.locator("#rows .key")).to_have_count(0)

        p.click("#manage")
        p.click("[data-action=add]")
        p.fill("#key", "invalid")
        p.click("#apply")
        expect(p.locator("#alert")).to_contain_text("Check")
        p.fill("#key", key)
        p.select_option("#choice", "alternate")
        p.click("#apply")
        for _ in range(8):
            self.type_attempt()
        expect(p.locator("#context")).to_have_value("alternate")
        p.select_option("#context", "primary")
        p.click("#manage")
        p.click("[data-action=export]")
        p.fill("#key", key)
        with p.expect_download() as dl:
            p.click("#apply")
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "test.keyprint"
            dl.value.save_as(path)
            self.assertNotIn(PHRASE, path.read_text())
            self.assertNotIn(key, path.read_text())
            p.click("#manage")
            p.click("[data-action=reset]")
            p.click("#erase")
            expect(p.locator("#count")).to_contain_text("0/8")
            p.click("#manage")
            p.click("[data-action=import]")
            p.set_input_files("#file", path)
            p.fill("#key", key)
            p.click("#apply")
            expect(p.locator("#context option")).to_have_count(2)
            self.type_attempt()
            expect(p.locator("#rows tr")).to_have_count(10)
            expect(p.locator("#history li")).to_have_count(1)
            self.assertEqual(p.evaluate("localStorage.length + sessionStorage.length"), 0)


if __name__ == "__main__":
    if len(sys.argv) == 2 and not sys.argv[1].startswith("-"):
        ENTRY = Path(sys.argv.pop())
    unittest.main(verbosity=2)

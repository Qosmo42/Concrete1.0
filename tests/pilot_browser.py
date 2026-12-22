"""Check real HTTP and the dedicated field together, without touching a live login."""

import os
import socket
import threading
import time
import unittest

import uvicorn
from fastapi import FastAPI
from playwright.sync_api import expect, sync_playwright

from pilot.__main__ import HOST, local_participant
from pilot.routes import create_router
from pilot.session import PHRASE


class PilotBrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        sock = socket.socket()
        sock.bind((HOST, 0))
        cls.addClassCleanup(sock.close)
        cls.origin = f"http://{HOST}:{sock.getsockname()[1]}"
        app = FastAPI()
        app.include_router(create_router(origin=cls.origin, participant=local_participant))
        server = uvicorn.Server(uvicorn.Config(app, access_log=False, log_level="error"))
        thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        cls.addClassCleanup(thread.join, 5)
        cls.addClassCleanup(setattr, server, "should_exit", True)
        for _ in range(250):
            if server.started:
                break
            time.sleep(0.02)
        else:
            raise RuntimeError("Server startup failed")
        api = sync_playwright().start()
        cls.addClassCleanup(api.stop)
        cls.browser = api.chromium.launch(executable_path=os.getenv("KEYPRINT_CHROMIUM"))
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = p = self.browser.new_page()
        self.addCleanup(p.close)
        p.set_default_timeout(7000)
        self.sent = []
        self.errors = []

        def record(request):
            if not request.url.startswith(self.origin + "/keyprint/"):
                self.errors.append(request.url)
            if request.method == "POST":
                self.sent.append(request.post_data_json)

        p.on("request", record)
        p.on("pageerror", lambda err: self.errors.append(str(err)))
        p.goto(self.origin + "/keyprint/")

    def tearDown(self):
        self.assertEqual(self.errors, [])

    def type_attempt(self):
        self.page.locator("#typed").press_sequentially(PHRASE, delay=20)
        self.page.keyboard.press("Enter")
        expect(self.page.locator("#typed")).to_be_enabled()

    def test_consent_enrollment_and_deletion(self):
        p = self.page
        expect(p.locator("#start")).to_be_disabled()
        self.assertEqual(self.sent, [])
        p.check("#consent")
        p.click("#start")
        p.fill("#typed", PHRASE)
        p.click("#send")
        expect(p.locator("#status")).to_contain_text("No sample sent")
        self.assertEqual(self.sent, [{"consent": True}])
        for i in range(8):
            self.type_attempt()
            if i < 7:
                expect(p.locator("#done")).to_contain_text(str(i + 1) + " / 8")
        expect(p.locator("#summary")).to_be_disabled()
        for mode in ("usual", "keyboard", "slower", "guest"):
            p.select_option("#mode", mode)
            if mode == "guest":
                expect(p.locator("#typed")).to_be_disabled()
                p.check("#guest")
            self.type_attempt()
        expect(p.locator("#sequence")).to_be_visible()
        expect(p.locator("#firstThree li:first-child")).not_to_contain_text("—")
        p.select_option("#mode", "keyboard")
        for _ in range(2):
            self.type_attempt()
        expect(p.locator("#firstThree")).not_to_contain_text("—")
        p.click("#summary")
        report = p.input_value("#text")
        self.assertIn("Different typist", report)
        self.assertNotIn(PHRASE, report)
        self.assertEqual(report.count(" | 1\n"), 3)
        self.assertIn(" | 3\n", report)
        self.assertEqual(len(self.sent), 15)
        for step, body in enumerate(self.sent[1:]):
            self.assertEqual(set(body), {"gaps", "holds", "step", "condition"})
            self.assertEqual(body["step"], step)
            self.assertNotIn(PHRASE, str(body))
        p.keyboard.press("Escape")
        p.click("#end")
        expect(p.locator("#status")).to_have_text("Trial deleted from the server.")
        expect(p.locator("#start")).to_be_disabled()
        expect(p.locator("#sequence")).to_be_hidden()
        self.assertEqual(self.sent[-1], {})
        self.assertEqual(p.input_value("#text"), "")
        self.assertEqual(p.evaluate("localStorage.length+sessionStorage.length"), 0)

    def test_small_screens_and_language_switch(self):
        p = self.page
        for language in ("en", "ka"):
            if language == "ka":
                p.click("#language")
                expect(p.locator("footer")).to_contain_text("გიორგი ინაშვილი")
            for width in (320, 390, 768, 1280):
                p.set_viewport_size({"width": width, "height": 800})
                self.assertLessEqual(p.evaluate("document.body.scrollWidth"), width + 1)
        self.assertEqual(self.sent, [])

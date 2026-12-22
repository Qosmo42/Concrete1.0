"""Optional offline integration tests. Invoke from a checkout with Playwright and a browser installed."""

import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def cli(*args):
    result = subprocess.run(
        [sys.executable, "-B", "-m", "cue_direct", *map(str, args)],
        check=True,
        capture_output=True,
        encoding="utf8",
    )
    return json.loads(result.stdout)


def check(page, work, engine):
    demo = work / "demo test"
    cli("demo", "--portable", demo)
    link = (demo / "subtitles/review.html").as_uri()
    errors = []
    external = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on(
        "request", lambda req: external.append(req.url) if req.url.startswith(("http:", "https:")) else None
    )
    page.route(re.compile(r"^https?://"), lambda route: route.abort())
    page.goto(link)
    expect(page.locator("video")).to_have_js_property("duration", 9.25)
    assert page.locator("#sample option").count() == 2
    assert page.locator("#reference").inner_text() == "你干吗不肯承认"
    assert page.locator("#caption").inner_text() == "你怎么就不肯承认"
    page.locator("#scrub").evaluate("(el)=>{el.value=2350; el.dispatchEvent(new Event('input'))}")
    assert "机械手" in page.locator("#reference").inner_text()
    assert not page.locator("#caption").inner_text()
    page.locator("#scrub").evaluate("(el)=>{el.value=6200; el.dispatchEvent(new Event('input'))}")
    assert not page.locator("#reference").inner_text()
    assert not page.locator("#caption").inner_text()
    page.locator("#cue0").click()
    page.locator('[data-mode="blind"]').click()
    assert page.locator("#compare").is_hidden() and not page.locator("#list").is_visible()
    assert not page.locator("video").is_visible()
    page.locator('[data-mode="both"]').click()
    page.locator("#language").click()
    assert page.locator("#aLabel").inner_text() == "Audio only"
    assert page.locator("#bLabel").inner_text() == "Audio + frames"
    assert page.locator("#quality").inner_text() == "Unsure"
    assert page.locator("#caption").inner_text() == "你怎么就不肯承认"
    page.locator("#language").click()
    assert page.locator("video").evaluate("(v)=>v.muted && v.paused")
    assert page.locator(".row").count() == 5
    for width, height in ((1440, 900), (1024, 768), (768, 1024), (390, 844), (320, 640)):
        page.set_viewport_size({"width": width, "height": height})
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"), (
            "horizontal overflow",
            width,
        )
        assert page.locator("#download").bounding_box()["x"] > 0
        if os.environ.get("CUE_SCREENSHOTS") and width in (1440, 390):
            page.screenshot(
                path=str(Path(os.environ["CUE_SCREENSHOTS"]) / f"{engine}-{width}.png"), full_page=True
            )
    page.set_viewport_size({"width": 1280, "height": 800})
    page.locator("#issues").click()
    assert page.locator(".row").count() == 2
    page.locator("#all").click()
    page.locator("#cue2").click()
    page.locator("#listen").click()
    expect(page.locator("#scrub")).to_have_value("5859")
    expect(page.locator("video")).to_have_js_property("paused", True)
    assert page.locator("#text").input_value() == "我、我才没被吓到，它……"
    page.locator("#end").fill("7.80")
    assert page.locator("#download").is_disabled()
    assert "重叠" in page.locator("#invalid").inner_text()
    assert page.locator("#sample").is_disabled()
    assert page.locator('[data-mode="blind"]').is_disabled()
    page.locator("#reset").click()
    page.locator("#uncertain").check()
    page.locator("#text").fill("改一下\n马上来 &lt;")
    assert "改一下" in page.locator("#caption").inner_text()
    for fmt in ("SRT", "VTT", "JSON"):
        page.locator("#format").select_option(label=fmt)
        with page.expect_download() as download:
            page.locator("#download").click()
        path = work / download.value.suggested_filename
        download.value.save_as(path)
        data = path.read_text(encoding="utf8")
        if fmt == "JSON":
            assert json.loads(data)["cues"][2]["text"] == "改一下\n马上来 &lt;"
        else:
            assert ("WEBVTT" in data) == (fmt == "VTT") and "改一下\n马上来" in data
            assert ("&amp;lt;" if fmt == "VTT" else "&lt;") in data
    assert "我才没被吓到" in (demo / "subtitles/zh-cn.srt").read_text(encoding="utf8")
    page.locator("#doubts").click()
    assert page.locator(".row").count() == 1
    page.locator("#search").fill("没有的关键词")
    assert page.locator(".row").count() == 0
    page.locator("#search").fill("")
    page.locator("#all").click()
    assert page.locator(".row").count() == 5

    page.locator("#sample").select_option("1")
    expect(page.locator("video")).to_have_js_property("duration", 8)
    assert page.locator(".row").count() == 3
    assert page.locator("video").evaluate("v=>v.paused && v.muted")
    assert "Houston" in page.locator("#reference").inner_text()
    assert "休斯敦" in page.locator("#caption").inner_text()
    page.locator("#full").click()
    expect(page.locator("video")).to_have_js_property("paused", False)
    expect(page.locator("#scrub")).not_to_have_value("0")
    assert page.locator("video").evaluate("v=>v.muted && !v.paused")
    page.locator("#sample").select_option("0")
    expect(page.locator("video")).to_have_js_property("paused", True)
    expect(page.locator("video")).to_have_js_property("muted", True)
    page.locator("#cue2").click()
    assert "改一下" in page.locator("#text").input_value()
    assert "改一下" not in page.locator("#reference").inner_text()
    job = work / "offset"
    cli("prepare", demo / "blind.wav", job, "--start", 1.25, "--duration", 5)
    src = work / "answer.json"
    src.write_text(
        json.dumps({"cues": [dict(start_ms=500, end_ms=1500, text="开始 2026", uncertain=False)]}),
        encoding="utf8",
    )
    cli("finish", job, src)
    page.goto((job / "subtitles" / "review.html").as_uri())
    expect(page.locator("video")).to_have_js_property("duration", 5)
    expect(page.locator("#examples")).to_be_hidden()
    page.locator('[data-mode="both"]').click()
    page.locator("#text").fill("修订稿")
    assert page.locator("#reference").inner_text() == "开始 2026"
    assert page.locator("#caption").inner_text() == "修订稿"
    page.locator("#reset").click()
    assert page.locator("video").evaluate("(v)=>v.muted && v.paused")
    bad = work / "unplayable.mp4"
    bad.write_bytes(b"plain text instead of media")
    page.locator("#local").set_input_files(bad)
    expect(page.locator("#notice")).to_contain_text("已回到片段原声")
    expect(page.locator("video")).to_have_js_property("currentTime", 0.5)
    clip = work / "clock.webm"
    subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-n",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=160x90:rate=12:duration=7",
            "-c:v",
            "libvpx",
            "-an",
            str(clip),
        ],
        check=True,
    )
    page.locator("#local").set_input_files(clip)
    if engine == "webkit" and sys.platform == "win32":
        # The Windows Playwright WebKit build can reject file-origin blob media.
        expect(page.locator("#notice")).to_contain_text("已回到片段原声")
        expect(page.locator("video")).to_have_js_property("duration", 5)
        print("WebKit Windows: blob video unavailable, verified audio fallback only.")
    else:
        expect(page.locator("video")).to_have_js_property("currentTime", 1.75)
        expect(page.locator("video")).to_have_js_property("videoWidth", 160)
        for width in (1280, 390):
            page.set_viewport_size({"width": width, "height": 800})
            frame = page.locator("video").bounding_box()
            caption = page.locator("#caption").bounding_box()
            assert frame["y"] + frame["height"] <= caption["y"] + 1
        page.locator("#back").click()
        expect(page.locator("video")).to_have_js_property("currentTime", 0.5)
    assert page.locator("video").evaluate("(v)=>v.muted && v.paused")
    page.locator("#clock").select_option("1")
    for fmt in ("SRT", "VTT"):
        page.locator("#format").select_option(label=fmt)
        with page.expect_download() as download:
            page.locator("#download").click()
        saved = work / download.value.suggested_filename
        download.value.save_as(saved)
        assert saved.read_bytes() == (job / f"subtitles/zh-cn.source.{fmt.lower()}").read_bytes()
    cli("checks", job)
    page.goto((job / "checks/index.html").as_uri())
    assert page.locator("audio").count() == 1
    assert page.locator("audio").first.evaluate("(a)=>a.paused && a.muted")
    assert not page.locator("details p").first.is_visible()
    page.locator("summary").first.click()
    assert "2026" in page.locator("details p").first.inner_text()
    if engine != "webkit":
        page.goto((demo / "standalone.html").as_uri())
        page.locator("#sample").select_option("1")
        expect(page.locator("video")).to_have_js_property("duration", 8)
        page.locator("#scrub").evaluate("(el)=>{el.value=5750; el.dispatchEvent(new Event('input'))}")
        expect(page.locator("video")).to_have_js_property("currentTime", 5.75)
        assert "Houston" in page.locator("#reference").inner_text()
        assert "休斯敦" in page.locator("#caption").inner_text()
    assert not errors and not external, (errors, external)
    print(engine, "PASS", flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        for engine in sys.argv[1:] or ["chromium"]:
            with tempfile.TemporaryDirectory() as folder:
                browser = (
                    pw.chromium.launch(headless=True, channel="chrome", args=["--mute-audio"])
                    if engine == "chrome"
                    else getattr(pw, engine).launch(headless=True)
                )
                try:
                    page = browser.new_page(offline=engine != "webkit", accept_downloads=True)
                    page.set_default_timeout(6000)
                    check(page, Path(folder), engine)
                finally:
                    browser.close()

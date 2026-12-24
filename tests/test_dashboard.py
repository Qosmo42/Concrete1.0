"""Check the running dashboard on desktop and mobile."""

import os

import pytest
from playwright.sync_api import expect, sync_playwright

from anirank.settings import DASHBOARD, DOCUMENTS
from tools.browser import browser_for


@pytest.fixture(scope="module")
def browser():
    if os.getenv("RUN_BROWSER_TESTS") != "1":
        pytest.skip("Start Streamlit and set RUN_BROWSER_TESTS=1")
    with sync_playwright() as p:
        chromium = browser_for(p)
        yield chromium
        chromium.close()


@pytest.mark.parametrize("width,motion", [(1240, "no-preference"), (390, "reduce")])
def test_dashboard(browser, width, motion):
    page = browser.new_page(
        viewport={"width": width, "height": 1050}, reduced_motion=motion
    )
    page.set_default_timeout(15000)
    page.goto(os.getenv("DASHBOARD_URL", DASHBOARD["url"]))
    app = page.frame_locator("iframe").first
    cards = app.locator("li")
    expect(cards).to_have_count(10)
    assert app.locator("li b").evaluate_all("els=>els.every(e=>e.clientHeight < 60)")
    if width == 390:
        expect(app.locator(".float")).to_have_css("animation-play-state", "paused")
    else:
        app.get_by_label("Pause motion").click()
    assert app.locator("body").evaluate("b=>b.scrollWidth<=b.clientWidth")
    if os.getenv("SAVE_SCREENSHOTS") == "1":
        page.screenshot(path=DOCUMENTS / f"dashboard-{width}.png")
    before = cards.all_text_contents()
    app.locator("select").select_option(index=1)
    expect(app.locator("select")).not_to_have_value(
        app.locator("option").first.get_attribute("value")
    )
    app.get_by_text("ALS", exact=True).click()
    assert before != cards.all_text_contents()
    app.get_by_text("Model lab").click()
    expect(app.locator("tbody tr")).to_have_count(4)
    if width == 1240 and os.getenv("SAVE_SCREENSHOTS") == "1":
        page.screenshot(path=DOCUMENTS / "comparison.png")
    page.close()

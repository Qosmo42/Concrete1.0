"""Standalone tour, stock and outdoor editing. Run after npm run build."""

import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=os.environ.get("CHROME"), args=["--no-sandbox"]
    )
    page = browser.new_page(viewport=dict(width=1340, height=865))
    page.set_default_timeout(20000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(Path("dist/index.html").resolve().as_uri())

    def click(name):
        page.get_by_role("button", name=name, exact=True).first.click()

    def field(label):
        return page.get_by_label(label, exact=True)

    click("Run 400-guest demo")
    expect(page.locator(".tour")).to_contain_text("100 seated")
    expect(page.locator(".floor:visible .heater")).to_have_count(14)
    expect(page.locator(".floor:visible [data-section]")).to_have_count(4)
    expect(page.locator(".tour")).to_contain_text("400 seated · 0 moved", timeout=60000)
    print("Autoplay OK", flush=True)
    click("Restart wedding demo")
    click("Pause")
    click("Next")
    expect(page.locator(".tour")).to_contain_text("110 seated")
    click("Seat all 400")
    expect(page.locator(".tour")).to_contain_text("400 seated · 0 moved")
    page.set_viewport_size(dict(width=390, height=844))
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.set_viewport_size(dict(width=1340, height=865))
    click("Edit venue")
    field("Heaters available").fill("0")
    expect(page.locator(".heatLine")).to_contain_text("400 cold")
    field("Venue roof").select_option("Roofed")
    expect(page.locator(".heatLine")).to_have_count(0)
    page.get_by_text("Describe your venue").click()
    field("Venue description").fill(
        "Roofless, 3 heaters, 4 round tables and 2 square tables"
    )
    click("Apply description")
    expect(page.locator(".natural[open]")).to_contain_text("Draft updated")
    expect(page.locator(".floor:visible .heater")).to_have_count(3)
    expect(page.locator(".floor:visible .table")).to_have_count(6)
    expect(field("Venue roof")).to_have_value("Roofless")
    click("Cancel")
    click("Lock and return home")
    click("Create event")
    field("Event name").fill("Stock test")
    field("Venue").fill("Garden")
    field("Expected guests").fill("80")
    click("Continue")
    click("Continue")
    field("Venue roof").select_option("Roofless")
    field("Heaters available").fill("2")
    field("Seating arrangement").select_option("Mixed")
    field("Square").check()
    field("Section direction").select_option("Left to right")
    click("Move Square earlier")
    field("Square tables available").fill("1")
    field("Round tables available").fill("2")
    field("Rows available").fill("2")
    field("Chairs available").fill("40")
    expect(page.locator(".warn").first).to_contain_text("Short by 40")
    click("Set passcode")
    expect(page.locator(".sectionKey")).to_contain_text("40/40 chairs")
    field("Event passcode").fill("example-test")
    click("Create and open event")
    expect(page.locator(".sectionChips")).to_contain_text("40/40 chairs")
    expect(page.locator(".floor:visible .heater")).to_have_count(2)
    expect(page.locator(".floor:visible [data-section]")).to_have_count(3)
    assert not errors, errors
    print(
        "Tour controls, mobile, roof, descriptions, mixed supply and event creation OK"
    )
    browser.close()

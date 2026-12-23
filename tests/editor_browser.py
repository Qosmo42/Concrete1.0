"""Practice swaps, heat controls, private reservations and guest-facing exports."""

import os, tempfile, csv
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    b = pw.chromium.launch(
        executable_path=os.environ.get("CHROME"), args=["--no-sandbox"]
    )
    p = b.new_page(viewport={"width": 1420, "height": 950})
    p.set_default_timeout(15000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(Path("dist/index.html").resolve().as_uri())

    def click(t):
        p.get_by_role("button", name=t, exact=True).first.click()

    def field(t):
        return p.get_by_label(t, exact=True)

    def shot(t):
        if os.getenv("CAPTURE"):
            p.screenshot(path="/tmp/" + t + ".png")

    click("Run 400-guest demo")
    click("Pause")
    click("Edit venue")
    floor = p.locator(".editor .floor")

    def table(i):
        return floor.locator(".table").nth(i)

    def pos(el):
        return el.get_attribute("transform")

    a, b1 = pos(table(0)), pos(table(1))
    click("Swap")
    table(0).click()
    table(1).click()
    assert pos(table(0)) == b1 and pos(table(1)) == a
    click("Undo")
    assert pos(table(0)) == a
    click("Sections")
    shot("section4")
    click("Swap sections")
    assert pos(table(0)) != a, p.locator("body").inner_text()[:700]
    field("Section name").fill("Orchard")
    field("Units in section").fill("15")
    click("Apply section changes")
    expect(p.locator(".sectionChips")).to_contain_text("Orchard")
    expect(floor.locator(".table")).to_have_count(39)
    click("Undo")
    click("Undo")
    print("Swaps, section edits, undo passed", flush=True)
    heater = floor.locator(".heater").first
    old = pos(heater)

    def drag(src, dst):
        src.scroll_into_view_if_needed()
        x, y = src.bounding_box(), dst.bounding_box()
        p.mouse.move(x["x"] + x["width"] / 2, x["y"] + x["height"] / 2)
        p.mouse.down()
        p.mouse.move(y["x"] + y["width"] / 2, y["y"] + y["height"] / 2, steps=5)
        p.mouse.up()

    drag(heater, table(0))
    expect(p.get_by_role("alert")).to_contain_text("Moved back")
    assert pos(heater) == old
    box = heater.bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    p.mouse.move(x, y)
    p.mouse.down()
    p.mouse.move(x + 3, y, steps=4)
    p.mouse.up()
    assert pos(heater) != old
    placed = pos(heater)
    shot("heater4")
    click("Review layout")
    click("Approve plan")
    expect(p.locator(".canvas .heater").first).to_have_attribute("transform", placed)
    print("Heater rollback, drag, approval passed", flush=True)
    click("Private reservations")
    shot("private4")
    field("Minimum senior seats").fill("5")
    click("Review senior seats")
    expect(p.get_by_role("dialog")).to_contain_text("5 protected senior seats")
    click("Approve plan")
    click("Private reservations")
    field("First guest").select_option("G111")
    field("Second guest").select_option("G112")
    click("Reserve separate seats")
    click("Approve plan")
    click("Private reservations")
    expect(p.locator(".privateBlock").first).to_contain_text("5 warm places")
    expect(p.get_by_role("button", name="Release", exact=True)).to_have_count(4)
    click("Close")
    click("Export")
    with p.expect_download() as event:
        click("Public seating list")
    with open(event.value.path()) as f:
        r = csv.DictReader(f)
        assert r.fieldnames == ["Name", "Seat"] and len(list(r)) == 100
    click("Close")
    click("Guests")
    p.get_by_placeholder("Search name, family, table or ID").fill("G003")
    click("Rajesh Sharma")
    assert "separat" not in p.locator(".print").inner_text().lower()
    assert "reserv" not in p.locator("a[href^='mailto:']").get_attribute("href").lower()
    click("Edit guest")
    assert field("Private seat reservation").input_value()
    p.set_viewport_size({"width": 390, "height": 844})
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors
    print(
        "Senior reservations, two pending guests, neutral exports and mobile passed",
        flush=True,
    )
    b.close()

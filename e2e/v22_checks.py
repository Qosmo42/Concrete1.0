"""v2.2 checks at 375x667 and 390x844: delete in Assign picker clears the day,
calendar re-tap hides/shows the day plan, no Rest Timer, Cardio in Add Exercise, zero overflow.
Usage: python3 e2e/v22_checks.py <base_url> [preview_dir]"""
import os, re, sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1]
PREVIEW = sys.argv[2] if len(sys.argv) > 2 else None
src = open(os.path.join(os.path.dirname(__file__), "v21_polish.py")).read()
SEED = eval(re.search(r"SEED = (\{.*?\n\})\n", src, re.S).group(1), {"True": True, "False": False, "None": None})

errs, bad = [], []

def no_overflow(pg, label):
    sw, iw = pg.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
    assert sw <= iw, f"{label}: {sw} > {iw}"

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, executable_path="/usr/bin/google-chrome")
    for vw, vh in [(375, 667), (390, 844)]:
        ctx = b.new_context(viewport={"width": vw, "height": vh}, device_scale_factor=2, has_touch=True, is_mobile=True)
        pg = ctx.new_page()
        pg.on("dialog", lambda d: d.accept())
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("response", lambda r: bad.append((r.status, r.url)) if r.status >= 400 else None)
        pg.goto(BASE, wait_until="networkidle")
        pg.evaluate("(d) => localStorage.setItem('kcal_lift_data_v1', JSON.stringify(d))", SEED)
        pg.reload(wait_until="networkidle")

        pg.tap("nav button:has-text('Gym')")
        pg.wait_for_selector("[data-testid='day-plan']", timeout=4000)
        assert pg.locator("text=Rest Timer").count() == 0, "Rest Timer still present"
        no_overflow(pg, f"gym {vw}")

        # Re-tap the selected day (Sunday 20) hides, tap again shows
        day = pg.locator("button[aria-label^='Sunday 20']")
        day.tap(); pg.wait_for_timeout(150)
        assert pg.locator("[data-testid='day-plan']").count() == 0, "plan not hidden"
        day.tap(); pg.wait_for_timeout(150)
        assert pg.locator("[data-testid='day-plan']").count() == 1, "plan not restored"

        # Delete in Assign picker clears the day
        pg.tap("[data-testid='day-plan'] button:has-text('Assign')")
        pg.wait_for_selector("button[aria-label='Delete Legs / Abs / Cardio']", timeout=3000)
        no_overflow(pg, f"assign {vw}")
        if PREVIEW and vw == 390:
            pg.screenshot(path=f"{PREVIEW}/14-assign-delete.png")
        pg.tap("button[aria-label='Delete Legs / Abs / Cardio']")
        pg.wait_for_timeout(200)
        assert pg.locator("button[aria-label='Delete Legs / Abs / Cardio']").count() == 0
        assert pg.locator("button[aria-label^='Sunday 20'][aria-label$='Off Day']").count() == 1, "Sunday not cleared"
        assert pg.locator("button[aria-label^='Monday 14'][aria-label$='Off Day']").count() == 1, "Monday not cleared"
        pg.reload(wait_until="networkidle")
        pg.tap("nav button:has-text('Gym')")
        pg.wait_for_selector("button[aria-label^='Sunday 20'][aria-label$='Off Day']", timeout=3000)

        # Cardio in Add Exercise
        pg.tap("button:has-text('Add Exercise')")
        pg.wait_for_selector("input[placeholder*='Search or type']", timeout=4000)
        pg.locator("div.fixed button", has_text="Cardio").first.tap()
        pg.wait_for_selector("div.fixed >> text=StairMaster", timeout=3000)
        pg.wait_for_selector("div.fixed >> text=Air / Assault Bike", timeout=3000)
        fs = pg.evaluate("getComputedStyle(document.querySelector(\"input[placeholder*='Search or type']\")).fontSize")
        assert fs == "16px", fs
        no_overflow(pg, f"add exercise cardio {vw}")
        if PREVIEW and vw == 390:
            pg.wait_for_timeout(250)
            pg.screenshot(path=f"{PREVIEW}/15-cardio-picker.png")
        ctx.close()
        print(f"V22_{vw}x{vh}_OK")
    b.close()
print("ERRORS:", errs, "HTTP>=400:", bad)
assert not errs and not bad
print("V22_OK")

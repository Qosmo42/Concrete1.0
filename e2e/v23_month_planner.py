"""v2.3: DAYZERO brand + Month planner synced to Gym calendar. 375x667 and 390x844.
Usage: python3 e2e/v23_month_planner.py <base_url> [preview_dir]"""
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

def plan(pg, date, pill):
    pg.locator(f"button[aria-label^='{date}']").tap()
    pg.locator("[data-testid='plan-day'] button").filter(has_text=re.compile('^' + re.escape(pill) + '$')).first.tap()
    pg.wait_for_timeout(120)

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, executable_path="/usr/bin/google-chrome")
    for vw, vh in [(375, 667), (390, 844)]:
        ctx = b.new_context(viewport={"width": vw, "height": vh}, device_scale_factor=2, has_touch=True, is_mobile=True)
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        pg.on("response", lambda r: bad.append((r.status, r.url)) if r.status >= 400 else None)
        pg.goto(BASE, wait_until="networkidle")
        pg.evaluate("(d) => localStorage.setItem('kcal_lift_data_v1', JSON.stringify(d))", SEED)
        pg.reload(wait_until="networkidle")
        assert pg.title() == "DAYZERO", pg.title()
        assert pg.locator("text=DAYZERO").count() >= 1

        pg.tap("nav button:has-text('Month')")
        pg.wait_for_selector("[data-testid='plan-day']", timeout=4000)
        plan(pg, "2026-12-22", "Upper Strength")
        plan(pg, "2026-12-23", "Off Day")
        plan(pg, "2026-12-24", "Sparring")
        plan(pg, "2026-12-26", "Cardio")
        plan(pg, "2026-12-29", "Legs / Abs / Cardio")
        no_overflow(pg, f"month planner {vw}")
        for d, lab in [("2026-12-22", "Upper Strength"), ("2026-12-23", "Off Day"), ("2026-12-24", "Legs / Abs / Cardio · Sparring"), ("2026-12-26", "Cardio")]:
            assert pg.locator(f"button[aria-label='{d} {lab}']").count() == 1, (d, lab)

        # Clear falls back to the weekly default (Tue 29 weekly = none -> Off Day)
        pg.locator("button[aria-label^='2026-12-29']").tap()
        pg.tap("[data-testid='plan-day'] button:has-text('Clear')")
        assert pg.locator("button[aria-label='2026-12-29 Off Day']").count() == 1

        pg.reload(wait_until="networkidle")
        pg.tap("nav button:has-text('Month')")
        pg.wait_for_selector("button[aria-label='2026-12-24 Legs / Abs / Cardio · Sparring']", timeout=4000)

        if PREVIEW and vw == 390:
            pg.locator("button[aria-label^='2026-12-22']").tap()
            pg.evaluate("window.scrollTo(0, document.querySelector('[data-testid=plan-day]').getBoundingClientRect().bottom + window.scrollY - window.innerHeight + 96)")
            pg.wait_for_timeout(250)
            pg.screenshot(path=f"{PREVIEW}/16-dayzero-month-planner.png")

        # Jump to Gym for Dec 22 and check weekly calendar sync
        pg.locator("button[aria-label^='2026-12-22']").tap()
        pg.locator("section button:text-is('Gym')").first.tap()
        pg.wait_for_selector("button[aria-label='Tuesday 22 Upper Strength']", timeout=4000)
        assert pg.locator("button[aria-label='Wednesday 23 Off Day']").count() == 1
        assert pg.locator("button[aria-label='Thursday 24 Legs / Abs / Cardio · Sparring']").count() == 1
        assert pg.locator("button[aria-label='Saturday 26 Cardio']").count() == 1
        dp = pg.locator("[data-testid='day-plan']")
        assert "Upper Strength" in dp.inner_text() and "This date" in dp.inner_text()
        dp.locator("button:has-text('Upper Strength')").first.tap()
        pg.locator("button[aria-label='Mark Bench Press done']").tap()
        pg.wait_for_selector("text=1/3 done", timeout=3000)
        no_overflow(pg, f"gym synced {vw}")
        ctx.close()
        print(f"V23_{vw}x{vh}_OK")
    b.close()
print("ERRORS:", errs, "HTTP>=400:", bad)
assert not errs and not bad
print("V23_OK")

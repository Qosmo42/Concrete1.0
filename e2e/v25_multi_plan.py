"""v2.5: several planned activities on one date (Month tab), synced to Gym. 375x667 and 390x844.
Usage: python3 e2e/v25_multi_plan.py <base_url> [preview_dir]"""
import os, re, sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1]
PREVIEW = sys.argv[2] if len(sys.argv) > 2 else None
src = open(os.path.join(os.path.dirname(__file__), "v21_polish.py")).read()
SEED = eval(re.search(r"SEED = (\{.*?\n\})\n", src, re.S).group(1), {"True": True, "False": False, "None": None})
errs, bad = [], []
MULTI = "Legs / Abs / Cardio · Cardio · Sparring"
MULTI2 = "Legs / Abs / Cardio · Sparring · Cardio"  # Cardio re-added last

def no_overflow(pg, label):
    sw, iw = pg.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
    assert sw <= iw, f"{label}: {sw} > {iw}"

def pill(pg, text):
    pg.locator("[data-testid='plan-day'] button").filter(has_text=re.compile("^" + re.escape(text) + "$")).first.tap()
    pg.wait_for_timeout(100)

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
        pg.tap("nav button:has-text('Month')")
        pg.wait_for_selector("[data-testid='plan-day']", timeout=4000)

        pg.locator("button[aria-label^='2026-12-22']").tap()
        for t in ["Legs / Abs / Cardio", "Cardio", "Sparring"]:
            pill(pg, t)
        assert pg.locator(f"button[aria-label='2026-12-22 {MULTI}']").count() == 1
        assert pg.inner_text("[data-testid='plan-summary']").startswith(MULTI)
        bg = pg.locator("button[aria-label^='2026-12-22']").evaluate("e => getComputedStyle(e).backgroundImage")
        assert "linear-gradient" in bg, bg
        no_overflow(pg, f"multi {vw}")

        # toggle Cardio off and back on
        pill(pg, "Cardio")
        assert pg.locator("button[aria-label='2026-12-22 Legs / Abs / Cardio · Sparring']").count() == 1
        pill(pg, "Cardio")

        # Off Day clears everything; a training item clears Off Day
        pg.locator("button[aria-label^='2026-12-26']").tap()
        pill(pg, "Gym"); pill(pg, "Bag Work")
        assert pg.locator("button[aria-label='2026-12-26 Gym · Bag Work']").count() == 1
        pill(pg, "Off Day")
        assert pg.locator("button[aria-label='2026-12-26 Off Day']").count() == 1
        pill(pg, "Cardio")
        assert pg.locator("button[aria-label='2026-12-26 Cardio']").count() == 1

        pg.reload(wait_until="networkidle")
        pg.tap("nav button:has-text('Month')")
        pg.wait_for_selector(f"button[aria-label='2026-12-22 {MULTI2}']", timeout=4000)
        pg.locator("button[aria-label^='2026-12-22']").tap()
        if PREVIEW and vw == 390:
            pg.evaluate("window.scrollTo(0, document.querySelector('[data-testid=plan-day]').getBoundingClientRect().bottom + window.scrollY - window.innerHeight + 96)")
            pg.wait_for_timeout(250)
            pg.screenshot(path=f"{PREVIEW}/19-month-multi-plan.png")

        pg.locator("section button:text-is('Gym')").first.tap()
        pg.wait_for_selector(f"button[aria-label='Tuesday 22 {MULTI2}']", timeout=4000)
        dp = pg.locator("[data-testid='day-plan']").inner_text()
        assert "Legs / Abs / Cardio" in dp and MULTI2 in dp and "This date" in dp, dp
        no_overflow(pg, f"gym multi {vw}")
        ctx.close()
        print(f"V25_{vw}x{vh}_OK")
    b.close()
print("ERRORS:", errs, "HTTP>=400:", bad)
assert not errs and not bad
print("V25_OK")

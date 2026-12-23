"""v2.4: eaten-vs-goal card + Calories Only mode. 375x667 and 390x844.
Usage: python3 e2e/v24_food_card.py <base_url> [preview_dir]"""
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
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        pg.on("response", lambda r: bad.append((r.status, r.url)) if r.status >= 400 else None)
        pg.goto(BASE, wait_until="networkidle")
        pg.evaluate("(d) => localStorage.setItem('kcal_lift_data_v1', JSON.stringify(d))", SEED)
        pg.reload(wait_until="networkidle")
        card = pg.locator("[data-testid='intake-card']")
        t = card.inner_text()
        # Dec 20 seed: 2390 eaten, training target 2500 kcal, P 168/170 C 265/280 F 71/75
        assert "2,390" in t and "/ 2,500 kcal" in t, t
        assert pg.inner_text("[data-testid='kcal-status']") == "On target"
        assert "168" in t and "/ 170g" in t and "Hit" in t, t
        no_overflow(pg, f"food macros {vw}")
        if PREVIEW and vw == 390:
            pg.screenshot(path=f"{PREVIEW}/17-food-card-macros.png")

        pg.tap("nav button:has-text('Settings')")
        pg.tap("button[role='radio']:has-text('Calories Only')")
        assert pg.locator("text=Protein (g)").count() == 0
        assert pg.locator("text=Prot g").count() == 0
        no_overflow(pg, f"settings cal-only {vw}")
        pg.reload(wait_until="networkidle")
        pg.tap("nav button:has-text('Food')")
        t = pg.locator("[data-testid='intake-card']").inner_text()
        assert "/ 170g" not in t and "Hit" not in t, t
        assert "Logged: P 168g" in pg.inner_text("[data-testid='macro-ref']")
        no_overflow(pg, f"food cal-only {vw}")
        if PREVIEW and vw == 390:
            pg.screenshot(path=f"{PREVIEW}/18-food-card-calories-only.png")
        ctx.close()
        print(f"V24_{vw}x{vh}_OK")
    b.close()
print("ERRORS:", errs, "HTTP>=400:", bad)
assert not errs and not bad
print("V24_OK")

"""E2E v3.6: piece logging. Usage: python3 e2e/v36_units.py <base_url> [shot_path]"""
import json, re, sys, os
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; SHOT = sys.argv[2] if len(sys.argv) > 2 else None
_src = open(os.path.join(os.path.dirname(__file__), "v21_polish.py")).read()
SEED = eval(re.search(r"SEED = (\{.*?\n\})\n", _src, re.S).group(1), {"True": True, "False": False, "None": None})
errs, bad = [], []
def no_overflow(pg, label):
    assert not pg.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth"), label + " overflow"
    assert not pg.evaluate("() => { const m = document.querySelector('.fixed .overflow-y-auto'); return m ? m.scrollWidth > m.clientWidth : false }"), label + " modal overflow"
def inputs16(pg, label):
    s = pg.evaluate("() => Array.from(document.querySelectorAll('input, textarea, select')).filter(e => e.offsetParent !== null && e.type !== 'checkbox' && e.type !== 'file').map(e => parseFloat(getComputedStyle(e).fontSize))")
    assert all(x >= 16 for x in s), f"{label}: {s}"
NAME = "input[placeholder*='raw chicken breast']"
PREV = "[data-testid=portion-preview]"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for vw, vh in [(375, 667), (390, 844)]:
        pg = b.new_context(viewport={"width": vw, "height": vh}, device_scale_factor=2, has_touch=True, is_mobile=True).new_page()
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        pg.on("response", lambda r: bad.append((r.status, r.url)) if r.status >= 400 else None)
        pg.goto(BASE, wait_until="networkidle")
        pg.evaluate("(d) => localStorage.setItem('kcal_lift_data_v1', JSON.stringify(d))", SEED)
        pg.reload(wait_until="networkidle")
        pg.locator("button:has-text('Add Food')").first.tap()
        pg.fill(NAME, "egg")
        pg.locator("[data-testid=wholefood-matches] button:has-text('Boiled Egg')").first.tap()
        assert pg.locator("[data-testid=units-input]").input_value() == "2", "default 2 eggs"
        assert "eggs" in pg.inner_text("[data-testid=unit-toggle]")
        pg.locator("[data-testid=unit-chip-3]").tap()
        pv = pg.inner_text(PREV)
        assert "3 eggs (165g)" in pv and "kcal" in pv and "P " in pv, pv
        pg.locator("[data-testid=unit-toggle] button:text-is('g')").tap()
        assert pg.locator("input[aria-label=Grams]").input_value() == "165", "g = 165"
        pg.locator("[data-testid=unit-toggle] button:has-text('eggs')").tap()
        pg.fill("[data-testid=units-input]", "2,5")
        assert "2.5 eggs (137.5g)" in pg.inner_text(PREV), pg.inner_text(PREV)
        pg.locator("[data-testid=unit-chip-3]").tap()
        no_overflow(pg, f"{vw} eggs"); inputs16(pg, f"{vw} eggs")
        if SHOT and vw == 390: pg.screenshot(path=SHOT)
        pg.locator("button:has-text('Log Food')").tap()
        pg.wait_for_selector("text=Boiled Egg (3 eggs)", timeout=3000)
        # custom food in pcs with editable g / pc
        pg.locator("button:has-text('Add Food')").first.tap()
        pg.fill(NAME, "Mamas pierogi")
        pg.locator("label:text-is('Calories (kcal)') + input").fill("250")
        pg.locator("[data-testid=unit-toggle] button:has-text('pcs')").tap()
        pg.fill("[data-testid=g-per-unit]", "42,5")
        pg.locator("[data-testid=unit-chip-2]").tap()
        pv = pg.inner_text(PREV)
        assert "2 pcs (85g)" in pv and "213 kcal" in pv, pv
        no_overflow(pg, f"{vw} custom"); inputs16(pg, f"{vw} custom")
        pg.locator("button:has-text('Log Food')").tap()
        pg.wait_for_selector("text=Mamas pierogi (2 pcs)", timeout=3000)
        # close control
        pg.locator("button:has-text('Add Food')").first.tap()
        pg.locator("button[aria-label=Close]").first.tap()
        assert pg.locator(NAME).count() == 0, "modal closes"
        no_overflow(pg, f"{vw} log")
        print(vw, "ok")
    b.close()
print("errors:", errs, "bad:", bad)

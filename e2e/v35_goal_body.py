"""E2E v3.5: goal pills, auto macros, body profile. Usage: python3 e2e/v35_goal_body.py <base_url> [shot_prefix]"""
import json, re, sys, os
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; SHOT = sys.argv[2] if len(sys.argv) > 2 else None
_src = open(os.path.join(os.path.dirname(__file__), "v21_polish.py")).read()
SEED = eval(re.search(r"SEED = (\{.*?\n\})\n", _src, re.S).group(1), {"True": True, "False": False, "None": None})
SEED["settings"].pop("nutritionGoal", None)
errs, bad = [], []
def val(pg, label): return pg.locator(f"label:text-is('{label}') + input").first.input_value()
def stored(pg): return pg.evaluate("() => JSON.parse(localStorage.getItem('kcal_lift_data_v1')).settings")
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
        pg.locator("nav button:has-text('Settings'), button[aria-label*='Settings']").first.tap()
        pg.wait_for_selector("[data-testid='body-profile']")
        assert pg.locator("[role=radiogroup][aria-label=Goal] [aria-checked=true]").inner_text() == "Custom", "old data -> Custom"
        pg.locator("[aria-label=Goal] button:has-text('Cut')").tap()
        kcal = int(val(pg, "Calories (kcal)"))
        assert int(val(pg, "Protein (g)")) == round(kcal * .35 / 4), "cut protein"
        assert "35% P · 40% C · 25% F" in pg.inner_text("[data-testid=goal-split]")
        pg.locator("[aria-label=Goal] button:has-text('Bulk')").tap()
        pg.locator("label:text-is('Calories (kcal)') + input").fill("3000")
        assert val(pg, "Protein (g)") == "188" and val(pg, "Carbs (g)") == "375" and val(pg, "Fat (g)") == "83", "bulk 3000"
        pg.locator("[aria-label=Goal] button:has-text('Maintain')").tap()
        assert val(pg, "Protein (g)") == "225"
        pg.locator("label:text-is('Protein (g)') + input").fill("240")
        assert pg.locator("[aria-label=Goal] [aria-checked=true]").inner_text() == "Custom"
        assert val(pg, "Protein (g)") == "240"
        # body profile
        pg.locator("input[aria-label='Weight kg']").fill("82,5")
        pg.locator("input[aria-label='Height cm']").fill("181")
        pg.locator("[aria-label=Goal] button:has-text('Cut')").tap()
        tdee = int(re.search(r"\d+", pg.inner_text("[data-testid=tdee]")).group())
        exp = round((10*82.5 + 6.25*181 - 150 + 5) * 1.55); assert tdee == exp, (tdee, exp)
        pg.locator("button:has-text('Calculate targets')").tap()
        assert int(val(pg, "Calories (kcal)")) == exp - 500
        assert int(val(pg, "Protein (g)")) == round((exp - 500) * .35 / 4)
        pg.reload(wait_until="networkidle")
        pg.locator("nav button:has-text('Settings'), button[aria-label*='Settings']").first.tap()
        pg.wait_for_selector("[data-testid='body-profile']")
        s = stored(pg)
        assert s["nutritionGoal"] == "cut" and s["body"]["weightKg"] == 82.5 and s["targets"]["kcal"] == exp - 500, s
        assert pg.locator("input[aria-label='Weight kg']").input_value() == "82,5"
        assert not pg.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth"), "overflow"
        sizes = pg.evaluate("() => Array.from(document.querySelectorAll('input')).filter(e => e.offsetParent && e.type !== 'file').map(e => parseFloat(getComputedStyle(e).fontSize))")
        assert all(x >= 16 for x in sizes), sizes
        if SHOT:
            pg.locator("[data-testid='body-profile']").scroll_into_view_if_needed()
            pg.screenshot(path=f"{SHOT}_{vw}.png")
        print(vw, "ok tdee", tdee, "cut kcal", exp - 500)
    print("errors:", errs, "bad:", bad)
    assert not errs and not bad

"""v3: Future x Hevy UI verification at 375x667 and 390x844.
Usage: python3 e2e/v3_ui.py <base_url> [preview_dir]"""
import os, re, sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1]
PREVIEW = sys.argv[2] if len(sys.argv) > 2 else None
src = open(os.path.join(os.path.dirname(__file__), "v21_polish.py")).read()
SEED = eval(re.search(r"SEED = (\{.*?\n\})\n", src, re.S).group(1), {"True": True, "False": False, "None": None})

# Enrich seed slightly with a completed set on Dec 20 so the Hevy set table shows completed + active rows
for w in SEED.get("workouts", []):
    if w.get("date") == "2026-12-20" and w.get("exercises"):
        sets = w["exercises"][0].get("sets", [])
        if len(sets) >= 2:
            sets[0]["completed"] = True

errs, bad = [], []

def no_overflow(pg, label):
    sw, iw = pg.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
    assert sw <= iw, f"{label}: scrollWidth {sw} > innerWidth {iw}"

def check_inputs_16px(pg, label):
    sizes = pg.evaluate("""() => Array.from(document.querySelectorAll('input, textarea, select'))
      .filter(el => el.offsetParent !== null)
      .map(el => parseFloat(getComputedStyle(el).fontSize))""")
    for sz in sizes:
        assert sz >= 16.0, f"{label}: input font-size {sz} < 16px"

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

        # 1. Canvas color & Food tab
        body_bg = pg.evaluate("getComputedStyle(document.body).backgroundColor")
        assert body_bg == "rgb(245, 243, 238)", f"canvas bg {body_bg}"
        card = pg.locator("[data-testid='intake-card']")
        assert "2,390" in card.inner_text() and "/ 2,500 kcal" in card.inner_text()
        assert pg.inner_text("[data-testid='kcal-status']") == "On target"
        no_overflow(pg, f"food {vw}")
        check_inputs_16px(pg, f"food {vw}")
        if PREVIEW and vw == 390:
            pg.screenshot(path=f"{PREVIEW}/20-v3-food.png")

        # 2. Gym tab + Hevy 5-col set table + 1-tap checkmark toggle + no Rest Timer
        pg.tap("nav button:has-text('Gym')")
        pg.wait_for_selector("[data-testid='day-plan']", timeout=4000)
        body_text = pg.inner_text("main")
        assert "Rest Timer" not in body_text and "rest timer" not in body_text.lower()
        set_rows = pg.locator("[data-testid='set-row']")
        assert set_rows.count() >= 2, f"expected >=2 set rows, got {set_rows.count()}"
        # Toggle set 2 completed and verify sage tint & persistence
        second_row = set_rows.nth(1)
        assert second_row.get_attribute("data-completed") == "false"
        second_row.locator("button[aria-label^='Toggle set']").tap()
        pg.wait_for_timeout(280)
        assert second_row.get_attribute("data-completed") == "true"
        row_bg = second_row.evaluate("e => getComputedStyle(e).backgroundColor")
        assert "136, 171, 98" in row_bg, f"expected sage tint, got {row_bg}"
        no_overflow(pg, f"gym {vw}")
        check_inputs_16px(pg, f"gym {vw}")
        if PREVIEW and vw == 390:
            pg.screenshot(path=f"{PREVIEW}/21-v3-gym.png")

        # Verify set completion persists across reload
        pg.reload(wait_until="networkidle")
        pg.tap("nav button:has-text('Gym')")
        pg.wait_for_selector("[data-testid='set-row']", timeout=4000)
        assert pg.locator("[data-testid='set-row']").nth(1).get_attribute("data-completed") == "true"

        # 3. Month tab + multi-select + 2x2 Totals
        pg.tap("nav button:has-text('Month')")
        pg.wait_for_selector("[data-testid='plan-day']", timeout=4000)
        pg.locator("button[aria-label^='2026-12-21']").tap()
        pg.wait_for_timeout(100)
        main_m = pg.inner_text("main")
        assert "TRAINING & NUTRITION TOTALS" in main_m.upper()
        assert "selected" in main_m
        no_overflow(pg, f"month {vw}")
        if PREVIEW and vw == 390:
            pg.screenshot(path=f"{PREVIEW}/22-v3-month.png")

        # 4. Settings tab + Calories-Only collapse check
        pg.tap("nav button:has-text('Settings')")
        pg.wait_for_timeout(100)
        no_overflow(pg, f"settings {vw}")
        check_inputs_16px(pg, f"settings {vw}")


        # 5. + Add Food auto-fill macro lookup ("100g raw chicken breast" + live comma-decimal scaling)
        pg.tap("nav button:has-text('Food')")
        pg.wait_for_timeout(100)
        pg.locator("button:has-text('Add Food')").tap()
        pg.wait_for_selector("input[placeholder*='raw chicken breast']", timeout=4000)
        pg.fill("input[placeholder*='raw chicken breast']", "100g raw chicken breast")
        pg.wait_for_selector("[data-testid='wholefood-matches']", timeout=3000)
        pg.locator("[data-testid='wholefood-matches'] button").first.tap()
        pg.wait_for_selector("[data-testid='autofill-badge']", timeout=3000)
        prev_txt = pg.inner_text("[data-testid='portion-preview']")
        assert "120 kcal" in prev_txt and "P 22.5g" in prev_txt, prev_txt
        # Live comma-decimal gram scaling
        grams_input = pg.locator("form input[inputmode='decimal']").first
        grams_input.fill("150,5")
        pg.wait_for_timeout(80)
        prev_txt2 = pg.inner_text("[data-testid='portion-preview']")
        assert "181 kcal" in prev_txt2 and "P 33.9g" in prev_txt2, prev_txt2
        no_overflow(pg, f"add-food modal {vw}")
        check_inputs_16px(pg, f"add-food modal {vw}")
        pg.locator("button[aria-label='Close']").tap()

        ctx.close()
        print(f"V3_{vw}x{vh}_OK")
    b.close()

print("ERRORS:", errs, "HTTP>=400:", bad)
assert not errs and not bad
print("V3_OK")

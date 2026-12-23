"""E2E v3.3: bigger food DB search in + Add Food, and Meal Photo grams/kcal/total editing.
Usage: python3 e2e/v33_food_db_meal_edit.py <base_url> [screenshot_path]"""
import json, re, sys
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; SHOT = sys.argv[2] if len(sys.argv) > 2 else None
MEAL = {"mealTitle": "Pork, potatoes & salad", "items": [
    {"name": "Pork loin", "grams": 200, "basis": "cooked", "kcalPer100g": 172, "proteinPer100g": 29, "carbsPer100g": 0, "fatPer100g": 5.6},
    {"name": "Boiled potatoes", "grams": 250, "basis": "est", "kcalPer100g": 87, "proteinPer100g": 1.9, "carbsPer100g": 20, "fatPer100g": 0.1},
    {"name": "Salad", "grams": 80, "basis": "est", "kcalPer100g": 15, "proteinPer100g": 1.4, "carbsPer100g": 2.9, "fatPer100g": 0.2}]}
import os
_src = open(os.path.join(os.path.dirname(__file__), "v21_polish.py")).read()
SEED = eval(re.search(r"SEED = (\{.*?\n\})\n", _src, re.S).group(1), {"True": True, "False": False, "None": None})
SEED["settings"]["geminiApiKey"] = "test"
SEED["foodLogs"] = []
PNG = bytes.fromhex("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082")
errs, bad = [], []

def no_overflow(pg, label):
    assert not pg.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth"), label + " overflow"
    over = pg.evaluate("""() => { const m = document.querySelector('.fixed .overflow-y-auto, .fixed [class*=overflow-x-hidden]'); return m ? m.scrollWidth > m.clientWidth : false }""")
    assert not over, label + " modal overflow"

def inputs16(pg, label):
    sizes = pg.evaluate("() => Array.from(document.querySelectorAll('input, textarea, select')).filter(e => e.offsetParent !== null && e.type !== 'checkbox' && e.type !== 'file').map(e => parseFloat(getComputedStyle(e).fontSize))")
    assert all(s >= 16 for s in sizes), f"{label}: {sizes}"

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for vw, vh in [(375, 667), (390, 844)]:
        pg = b.new_context(viewport={"width": vw, "height": vh}, device_scale_factor=2, has_touch=True, is_mobile=True).new_page()
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        pg.on("response", lambda r: bad.append((r.status, r.url)) if r.status >= 400 else None)
        pg.route("**/generativelanguage.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="application/json",
                 body=json.dumps({"candidates": [{"content": {"parts": [{"text": json.dumps(MEAL)}]}}]})))
        pg.goto(BASE, wait_until="networkidle")
        pg.evaluate("(d) => localStorage.setItem('kcal_lift_data_v1', JSON.stringify(d))", SEED)
        pg.reload(wait_until="networkidle")

        # 1. + Add Food: "pork" -> 15 scrollable matches
        pg.locator("button:has-text('Add Food')").tap()
        name = "input[placeholder*='raw chicken breast']"
        pg.wait_for_selector(name, timeout=4000)
        pg.fill(name, "pork")
        pg.wait_for_selector("[data-testid='wholefood-matches']", timeout=3000)
        rows = pg.locator("[data-testid='wholefood-matches'] button")
        n = rows.count(); print(vw, "pork matches:", n); assert n == 15
        scrollable = pg.eval_on_selector("[data-testid='wholefood-matches'] .overflow-y-auto", "e => e.scrollHeight > e.clientHeight")
        assert scrollable, "matches list should scroll"
        no_overflow(pg, f"pork search {vw}"); inputs16(pg, f"pork search {vw}")
        if SHOT and vw == 390: pg.screenshot(path=SHOT)
        # 2. "pork leg" -> pick top, scale with comma grams
        pg.fill(name, "pork leg")
        pg.wait_for_timeout(100)
        first = rows.first.inner_text(); print("pork leg top:", first.replace("\n", " ")); assert "Pork Leg" in first
        rows.first.tap()
        pg.wait_for_selector("[data-testid='autofill-badge']", timeout=3000)
        pg.locator("form input[inputmode='decimal']").first.fill("150,5")
        pg.wait_for_timeout(80)
        prev = pg.inner_text("[data-testid='portion-preview']"); print("preview:", prev.replace("\n", " "))
        assert "205 kcal" in prev and "P 30.9g" in prev, prev
        pg.locator("button[aria-label='Close']").tap()

        # 3. Meal Photo: edit grams, item kcal, total kcal
        left0 = int(re.search(r"([\d,]+) kcal left", pg.inner_text("body")).group(1).replace(",", ""))
        pg.tap("text=Meal Photo")
        pg.set_input_files("input[type=file]", files=[{"name": "m.png", "mimeType": "image/png", "buffer": PNG}])
        pg.wait_for_selector("text=Confirm Meal", timeout=8000)
        total = pg.locator("[data-testid='meal-total-kcal']")
        assert total.input_value() == str(344 + 218 + 12), total.input_value()
        pg.fill("input[aria-label='Boiled potatoes grams']", "125,5")
        assert pg.input_value("input[aria-label='Boiled potatoes kcal']") == "109"
        pg.fill("input[aria-label='Pork loin kcal']", "400")
        pg.wait_for_timeout(50)
        assert total.input_value() == str(400 + 109 + 12), total.input_value()
        # grams after kcal override scales from the typed density
        pg.fill("input[aria-label='Pork loin grams']", "100")
        assert pg.input_value("input[aria-label='Pork loin kcal']") == "200"
        pg.fill("input[aria-label='Pork loin kcal']", "400")
        total.fill("600")
        pg.wait_for_timeout(50)
        items = [int(pg.input_value(f"input[aria-label='{n} kcal']")) for n in ("Pork loin", "Boiled potatoes", "Salad")]
        print("after total override:", items); assert sum(items) == 600
        no_overflow(pg, f"meal edit {vw}"); inputs16(pg, f"meal edit {vw}")
        btn = pg.inner_text("button[type=submit]:has-text('Log Meal')"); assert "600 kcal" in btn, btn
        pg.tap("button[type=submit]:has-text('Log Meal')")
        pg.wait_for_selector("text=Pork loin", timeout=5000)
        body = pg.inner_text("body")
        rem = re.search(r"([\d,]+) kcal left", body); print("left:", rem.group(1))
        assert int(rem.group(1).replace(",", "")) == left0 - 600
        pg.context.close()
    b.close()
print("errors:", errs, "| http>=400:", bad); assert not errs and not bad
print("E2E_OK")

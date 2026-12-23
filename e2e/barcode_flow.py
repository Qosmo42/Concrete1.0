"""E2E: barcode lookup (mocked Open Food Facts) -> change grams (decimal comma) -> Log -> entry in Food Log.
Usage: python3 e2e/barcode_flow.py <base_url>"""
import json, re, sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1]
PROD = {"status": 1, "product": {"code": "7038010069307", "product_name": "Lettmelk", "brands": "Tine",
        "nutriments": {"energy-kcal_100g": "46", "proteins_100g": "3,5", "carbohydrates_100g": 4.5, "fat_100g": "1,2"}}}
errs, bad = [], []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    pg = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, has_touch=True, is_mobile=True).new_page()
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("response", lambda r: bad.append((r.status, r.url)) if r.status >= 400 else None)
    pg.route("**/world.openfoodfacts.org/**", lambda r: r.fulfill(status=200, content_type="application/json",
             body=json.dumps(PROD), headers={"access-control-allow-origin": "*"}))
    pg.goto(BASE, wait_until="networkidle")
    pg.evaluate("localStorage.clear()"); pg.reload(wait_until="networkidle")
    before = pg.inner_text("section")
    pg.tap("text=Barcode")
    pg.fill('input[placeholder*="EAN"]', "7038010069307"); pg.keyboard.press("Enter")
    pg.wait_for_selector("text=Confirm Scanned Food", timeout=8000)
    grams = pg.locator('input[inputmode="decimal"]').first
    grams.fill("250,5")
    btn = pg.locator("button[type=submit]:has-text('Log ')")
    label = btn.inner_text()
    assert not btn.is_disabled(), "Log button disabled"
    btn.tap()
    pg.wait_for_selector("text=Tine Lettmelk", timeout=5000)
    body = pg.inner_text("body")
    assert "250.5g" in body, "grams not saved"
    rem = re.search(r"([\d,]+) kcal left", body)
    print("log_button:", label, "| remaining kcal:", rem.group(1) if rem else None)
    assert rem and int(rem.group(1).replace(",", "")) == 2200 - 115
    assert "+10" not in body
    b.close()
print("console/page errors:", errs, "| http>=400:", bad)
assert not errs and not bad
print("E2E_OK")
